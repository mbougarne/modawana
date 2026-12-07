package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"github.com/mbougarne/modawana/backend/internal/analytics"
	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/learning"
	"github.com/mbougarne/modawana/backend/internal/operations"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/mbougarne/modawana/backend/internal/access"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/dashboard"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/editorial"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/forms"
	httpserver "github.com/mbougarne/modawana/backend/internal/http"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/outbox"
	"github.com/mbougarne/modawana/backend/internal/paypal"
	"github.com/mbougarne/modawana/backend/internal/plugin"
	"github.com/mbougarne/modawana/backend/internal/publisher"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/social"
	"github.com/mbougarne/modawana/backend/internal/storage"
	"github.com/mbougarne/modawana/backend/internal/store"
	"github.com/mbougarne/modawana/backend/internal/theme"
	"github.com/mbougarne/modawana/backend/internal/webhook"
)

// maintenanceJobs registers the hourly cleanup batch, formerly an ad-hoc
// goroutine, as the first built-in job on the extension host.
type maintenanceJobs struct {
	db    *sql.DB
	files *storage.Store
}

func (*maintenanceJobs) Slug() string { return "maintenance" }

func (m *maintenanceJobs) Register(r *extension.Registrar) error {
	return r.Job(extension.Job{Name: "cleanup", Every: time.Hour, Timeout: 10 * time.Minute, Run: func(ctx context.Context) error {
		// Storage errors can carry data-root file paths, which the logging
		// policy keeps out of logs; record a stable reason instead.
		if _, err := operations.Cleanup(ctx, m.db, m.files); err != nil {
			return errors.New("maintenance batch failed")
		}
		if err := (&forms.Service{DB: m.db}).Prune(ctx); err != nil {
			return errors.New("lead retention cleanup failed")
		}
		return nil
	}})
}

func main() { os.Exit(run()) }
func run() int {
	logger := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	cwd, err := os.Getwd()
	if err != nil {
		logger.Error("working directory unavailable")
		return 1
	}
	cfg, err := config.Load(os.Getenv, cwd)
	if err != nil {
		logger.Error("configuration rejected", "reason", err.Error())
		return 1
	}
	if len(os.Args) > 1 && os.Args[1] == "extension" {
		if err := extensionCommand(cfg, os.Args[2:], os.Stdout); err != nil {
			logger.Error("extension operation failed", "reason", err.Error())
			return 1
		}
		return 0
	}
	if len(os.Args) > 1 && os.Args[1] == "backup-receipt" {
		if err := backupReceiptCommand(context.Background(), cfg.DataRoot, os.Args[2:]); err != nil {
			logger.Error("backup receipt rejected", "reason", err.Error())
			return 1
		}
		return 0
	}
	command, archive, err := operationArgs(os.Args[1:])
	if err != nil {
		logger.Error(err.Error())
		return 1
	}
	if command == "ready" {
		if err = readiness(cfg.ListenAddr); err != nil {
			return 1
		}
		return 0
	}
	if command == "seed" && cfg.Environment != "development" {
		logger.Error("sample content is only for development; set BLOG_ENV=development or use node scripts/project.mjs seed")
		return 1
	}
	local := command != ""
	if command == "restore" {
		if err = operations.Restore(context.Background(), archive, cfg.DataRoot); err != nil {
			logger.Error("restore rejected", "reason", err.Error())
			return 1
		}
		fmt.Fprintln(os.Stdout, "Restored in maintenance mode. Re-enroll and test a passkey, then run blog resume.")
		return 0
	}
	if os.Getenv("TMPDIR") == filepath.Join(cfg.DataRoot, "tmp") {
		if err = os.MkdirAll(os.Getenv("TMPDIR"), 0700); err != nil {
			logger.Error("temporary directory unavailable")
			return 1
		}
	}
	var assets *httpserver.Assets
	if !local {
		assets, err = httpserver.LoadAssets(cfg.FrontendDist)
		if err != nil {
			logger.Error("frontend build rejected")
			return 1
		}
	}
	var files *storage.Store
	if !local {
		if err = os.MkdirAll(cfg.DataRoot, 0700); err != nil {
			logger.Error("data directory unavailable")
			return 1
		}
		files, err = storage.Open(cfg.DataRoot)
		if err != nil {
			logger.Error("storage initialization failed")
			return 1
		}
		defer files.Close()
		lease, err := files.Lease()
		if err != nil {
			logger.Error("another server already owns this data directory")
			return 1
		}
		defer lease.Close()
	}
	startup, cancelStartup := context.WithTimeout(context.Background(), 30*time.Second)
	database, err := db.Open(startup, cfg.DataRoot)
	cancelStartup()
	if err != nil {
		logger.Error("database initialization failed; verify migration history, private directory permissions and backup compatibility")
		return 1
	}
	defer database.Close()
	if local && command != "bootstrap" && command != "recover" && command != "cleanup-learning" {
		if err = operate(context.Background(), command, archive, cfg.DataRoot, database); err != nil {
			logger.Error("operation failed", "reason", err.Error())
			return 1
		}
		return 0
	}
	if local && command == "cleanup-learning" {
		identities := learning.NewIdentity(database, cfg.LearningIdleDays, cfg.LearningMaxIdentities)
		for {
			n, e := identities.Cleanup(context.Background())
			if e != nil {
				logger.Error("learning cleanup failed")
				return 1
			}
			if n == 0 {
				break
			}
		}
		fmt.Fprintln(os.Stdout, "Learning cleanup complete.")
		return 0
	}
	authentication := auth.New(database, cfg)
	if local {
		grant, e := authentication.Grant(context.Background(), command == "recover")
		if e != nil {
			if command == "bootstrap" && errors.Is(e, auth.ErrConflict) {
				logger.Error("owner already exists; use local recover with the same data root to finish enrollment or replace a lost factor")
				return 1
			}
			logger.Error("local grant failed")
			return 1
		}
		fmt.Fprintln(os.Stdout, grant)
		return 0
	}
	policy := &access.Live{DB: database}
	contents := &content.Service{DB: database, Files: files, Access: policy}
	contents.Membership = contents.AttachMember
	contents.PublicationHook = contents.CheckPublicationPlan
	policy.Gates = contents.LessonAccess
	settings := &siteconfig.Service{DB: database, Files: files, Themes: &theme.Service{DB: database, DataRoot: cfg.DataRoot}}
	policy.ProfileEnabled = settings.ProfileEnabledIn
	settings.ResourceDestination = contents.ResourceDestinationIn
	settings.SectionContent = contents.SectionContentIn
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	identities := learning.NewIdentity(database, cfg.LearningIdleDays, cfg.LearningMaxIdentities)
	host := extension.NewHost(logger)
	contents.Extensions = host
	runtime, err := plugin.NewRuntime(ctx, database)
	if err != nil {
		logger.Error("plugin runtime initialization failed")
		return 1
	}
	defer runtime.Close(context.Background())
	runtime.SetKeySource(cfg.ReadAuthKey)
	plugins := &plugin.Service{DB: database, Dir: filepath.Join(cfg.DataRoot, "plugins"), Host: host, Runtime: runtime, Logger: logger, Maintenance: func() bool { return operations.Maintenance(cfg.DataRoot) }}
	leadForms := &forms.Service{DB: database}
	adapter, err := social.NewMastodon(social.MastodonConfig{
		Instance: os.Getenv("BLOG_MASTODON_ORIGIN"), ClientID: os.Getenv("BLOG_MASTODON_CLIENT_ID"),
		ClientSecretFile: os.Getenv("BLOG_MASTODON_CLIENT_SECRET_FILE"),
	}, cfg.BaseURL, cfg.DataRoot)
	if err != nil {
		logger.Error("social publishing configuration rejected")
		return 1
	}
	adapters := []social.Provider{adapter}
	for _, entry := range []struct{ key, prefix, target, version string }{
		{"facebook", "FACEBOOK", "PAGE_ID", "API_VERSION"},
		{"x", "X", "", ""},
		{"instagram", "INSTAGRAM", "", "API_VERSION"},
		{"linkedin-profile", "LINKEDIN_PROFILE", "", ""},
		{"linkedin-page", "LINKEDIN_PAGE", "ORGANIZATION_ID", "API_VERSION"},
	} {
		prefix := "BLOG_SOCIAL_" + entry.prefix + "_"
		app := social.AppConfig{
			ClientID: os.Getenv(prefix + "CLIENT_ID"), ClientSecretFile: os.Getenv(prefix + "CLIENT_SECRET_FILE"),
		}
		if entry.target != "" {
			app.TargetID = os.Getenv(prefix + entry.target)
		}
		if entry.version != "" {
			app.APIVersion = os.Getenv(prefix + entry.version)
		}
		adapter, err := social.NewRemote(entry.key, app, cfg.BaseURL, cfg.DataRoot)
		if err != nil {
			logger.Error("social provider configuration rejected", "provider", entry.key)
			return 1
		}
		adapters = append(adapters, adapter)
	}
	socialPublishing, err := social.Open(cfg, database, contents, adapters...)
	if err != nil {
		logger.Error("social publishing requires the installation auth key")
		return 1
	}
	deliveries := &outbox.Worker{DB: database, Paused: plugins.Maintenance, Logger: logger,
		Handle: func(ctx context.Context, job outbox.Delivery) (outbox.Effect, error) {
			if job.PluginID == "" && job.Event.Name == outbox.LeadCaptured {
				return forms.PrepareNotification(ctx, job)
			}
			if job.PluginID == "" && (job.Event.Name == outbox.OrderPaid || job.Event.Name == outbox.OrderShipped) {
				return store.PrepareNotice(ctx, job)
			}
			if job.PluginID == "" && job.Event.Name == outbox.SocialScheduled {
				if !host.Installed(social.Slug) {
					return nil, outbox.ErrUnavailable
				}
				return socialPublishing.Prepare(ctx, job)
			}
			return plugins.PrepareEvent(ctx, job)
		}}
	webhooks, err := webhook.Open(ctx, database, cfg.DataRoot, os.Getenv("BLOG_WEBHOOK_CONNECTIONS"))
	if err != nil {
		logger.Error("webhook connection configuration rejected")
		return 1
	}
	siteAnalytics, err := analytics.Open(ctx, database)
	if err != nil {
		logger.Error("analytics settings unavailable")
		return 1
	}
	editorialAI := editorial.New(database, contents, cfg.BaseURL, cfg.ReadAuthKey, editorial.NewOpenAI())
	catalog := &store.Service{DB: database, Paused: plugins.Maintenance, PaymentAmount: paypal.Payable}
	payments, err := paypal.New(ctx, catalog, cfg, os.Getenv("BLOG_PAYPAL_CONNECTIONS"), plugins.Maintenance)
	if err != nil {
		logger.Error("PayPal merchant configuration rejected")
		return 1
	}
	catalog.PaymentConnection = payments.Active
	policy.StoreImage = catalog.ImageVisible
	domain := &httpserver.Domain{Store: catalog, PayPal: payments, Editorial: editorialAI, Analytics: siteAnalytics, Social: socialPublishing, Forms: leadForms, Learning: identities, SiteConfig: settings, Content: contents, Auth: authentication, Media: media.New(database, files, policy), Extensions: host, Plugins: plugins, PluginCatalogRoot: cfg.DataRoot, Deliveries: deliveries, Webhooks: webhooks, Dashboard: &dashboard.Service{DB: database}, Maintenance: plugins.Maintenance, LessonStateDir: os.Getenv("BLOG_LESSON_STATE_DIR")}
	publishing, err := publisher.Extensions(cfg.BaseURL, os.Getenv, plugins.Maintenance)
	if err != nil {
		logger.Error("publisher extension configuration rejected", "reason", err.Error())
		return 1
	}
	// Register built-ins before approved plugins.
	builtins := append([]extension.Extension{&maintenanceJobs{db: database, files: files}}, domain.Builtins()...)
	for _, builtin := range append(builtins, publishing...) {
		if err = host.Install(builtin); err != nil {
			logger.Error("built-in extension registration failed", "extension", builtin.Slug(), "reason", err.Error())
			return 1
		}
	}
	// Owner-approved plugins load after the built-ins; a plugin that fails
	// verification is skipped with a logged reason, never a fatal start.
	if err = plugins.LoadEnabled(ctx); err != nil {
		logger.Error("plugin startup load failed", "reason", err.Error())
		return 1
	}
	jobsDone := make(chan struct{})
	deliveriesDone := make(chan struct{})
	webhooksDone := make(chan struct{})
	go func() {
		defer close(webhooksDone)
		webhooks.Run(ctx, plugins.Maintenance, logger)
	}()
	go func() {
		defer close(deliveriesDone)
		deliveries.Run(ctx)
	}()
	go func() {
		defer close(jobsDone)
		host.RunJobs(ctx)
	}()
	defer func() {
		stop()
		<-jobsDone
		<-deliveriesDone
		<-webhooksDone
	}()
	if cfg.Environment == "production" && len(cfg.TrustedProxies) == 0 {
		logger.Warn("no trusted proxies configured; reverse-proxy deployments must set BLOG_TRUSTED_PROXIES to observed proxy peers for per-client throttling")
	}
	handler := httpserver.New(httpserver.Options{Analytics: siteAnalytics, Maintenance: plugins.Maintenance, SiteConfig: settings, Config: cfg, Assets: assets, Logger: logger, Extensions: host, Ready: database.PingContext, Auth: authentication, Domain: domain})
	srv := &http.Server{Addr: cfg.ListenAddr, Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 << 10, ErrorLog: slog.NewLogLogger(logger.Handler(), slog.LevelError)}
	done := make(chan error, 1)
	go func() { done <- srv.ListenAndServe() }()
	select {
	case err = <-done:
		if !errors.Is(err, http.ErrServerClosed) {
			logger.Error("HTTP server stopped")
			return 1
		}
	case <-ctx.Done():
		shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if srv.Shutdown(shutdown) != nil {
			_ = srv.Close()
			logger.Error("HTTP shutdown timed out")
			return 1
		}
	}
	flushCtx, cancelFlush := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancelFlush()
	if err := siteAnalytics.Flush(flushCtx); err != nil {
		logger.Warn("analytics batch could not be flushed")
	}
	return 0
}
