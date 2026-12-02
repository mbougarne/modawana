package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"io"
	"os"
	"path/filepath"
	"time"

	"github.com/mbougarne/modawana/backend/internal/catalog"
	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/operations"
	"github.com/mbougarne/modawana/backend/internal/plugin"
	"github.com/mbougarne/modawana/backend/internal/storage"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

func extensionCommand(cfg config.Config, args []string, out io.Writer) error {
	const usage = "usage: blog extension requests | decline --request ID | preview|install|link-staged --catalog PATH --signature PATH --keyring PATH --bundle PATH [--request ID | --kind plugin|theme --id ID --version VERSION] [--approve REVIEW_SHA256] [--backup-file /absolute/archive.zip]"
	if len(args) == 0 {
		return errors.New(usage)
	}
	action := args[0]
	var req catalog.Request
	flags := flag.NewFlagSet(action, flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	flags.StringVar(&req.Index, "catalog", "", "signed index")
	flags.StringVar(&req.Signature, "signature", "", "signature envelope")
	flags.StringVar(&req.Keyring, "keyring", "", "operator-trusted keys")
	flags.StringVar(&req.Bundle, "bundle", "", "extension bundle")
	flags.StringVar(&req.Kind, "kind", "", "extension kind")
	flags.StringVar(&req.ID, "id", "", "extension slug or theme ID")
	flags.StringVar(&req.Version, "version", "", "catalog version")
	flags.StringVar(&req.RequestID, "request", "", "owner installation request ID")
	approval := flags.String("approve", "", "preview SHA-256")
	backup := flags.String("backup-file", "", "create a matching backup before a plugin update with new migrations")
	if flags.Parse(args[1:]) != nil || flags.NArg() != 0 {
		return errors.New(usage)
	}
	switch action {
	case "requests", "decline":
		if (action == "requests" && flags.NFlag() != 0) || (action == "decline" && (flags.NFlag() != 1 || req.RequestID == "")) {
			return errors.New(usage)
		}
	case "preview", "install", "link-staged":
		req.LinkStaged = action == "link-staged"
		if req.Index == "" || req.Signature == "" || req.Keyring == "" || req.Bundle == "" ||
			(req.RequestID == "" && (req.Kind == "" || req.ID == "" || req.Version == "" || req.LinkStaged)) ||
			(req.RequestID != "" && (req.Kind != "" || req.ID != "" || req.Version != "")) ||
			(action == "preview" && *approval != "") || (action != "preview" && len(*approval) != 64) ||
			(*backup != "" && (action != "install" || req.Kind == "theme" || !filepath.IsAbs(*backup))) {
			return errors.New(usage)
		}
	default:
		return errors.New(usage)
	}
	if err := os.MkdirAll(cfg.DataRoot, 0700); err != nil {
		return errors.New("extension data directory unavailable")
	}
	files, err := storage.Open(cfg.DataRoot)
	if err != nil {
		return err
	}
	defer files.Close()
	lease, err := files.Lease()
	if err != nil {
		return errors.New("stop the server before reviewing or installing an extension")
	}
	defer lease.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	database, err := db.Open(ctx, cfg.DataRoot)
	if err != nil {
		return err
	}
	defer database.Close()
	encoder := json.NewEncoder(out)
	encoder.SetIndent("", "  ")
	if action == "requests" || action == "decline" {
		return files.Exclusive(ctx, func() error {
			plugins := &plugin.Service{DB: database}
			if action == "decline" {
				request, err := plugins.DeclineInstallRequest(ctx, req.RequestID)
				if err != nil {
					return err
				}
				return encoder.Encode(request)
			}
			items, err := plugins.InstallRequests(ctx)
			if err != nil {
				return err
			}
			return encoder.Encode(items)
		})
	}
	runtime, err := plugin.NewRuntime(ctx, database)
	if err != nil {
		return err
	}
	defer runtime.Close(context.Background())
	runtime.SetKeySource(cfg.ReadAuthKey)
	installer := catalog.Installer{
		Root:    cfg.DataRoot,
		Plugins: &plugin.Service{DB: database, Dir: filepath.Join(cfg.DataRoot, "plugins"), Host: extension.NewHost(nil), Runtime: runtime},
		Themes:  &theme.Service{DB: database, DataRoot: cfg.DataRoot},
	}
	if *backup != "" {
		installer.BackupPluginUpgrade = func(ctx context.Context, review plugin.CatalogReview) error {
			return writeOperationArchive(cfg.DataRoot, *backup, func(out io.Writer) error {
				return operations.BackupPluginUpgrade(ctx, database, files, cfg.DataRoot, out, review)
			})
		}
	}
	return files.Exclusive(ctx, func() error {
		review, err := installer.Run(ctx, req, *approval, time.Now())
		if err != nil {
			return err
		}
		return encoder.Encode(review)
	})
}
