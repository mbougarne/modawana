package httpserver

import (
	"bytes"
	"database/sql"
	"errors"
	"io"
	"mime"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/mbougarne/modawana/backend/internal/access"
	"github.com/mbougarne/modawana/backend/internal/analytics"
	"github.com/mbougarne/modawana/backend/internal/auth"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/dashboard"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/editorial"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/mbougarne/modawana/backend/internal/learning"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/outbox"
	"github.com/mbougarne/modawana/backend/internal/paypal"
	"github.com/mbougarne/modawana/backend/internal/plugin"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/social"
	"github.com/mbougarne/modawana/backend/internal/store"
	"github.com/mbougarne/modawana/backend/internal/webhook"
)

var uploadHTTPGate = make(chan struct{}, 1)

type Domain struct {
	Store       *store.Service
	PayPal      *paypal.Service
	Editorial   *editorial.Service
	Analytics   *analytics.Service
	Social      *social.Service
	Forms       *forms.Service
	Learning    *learning.IdentityService
	SiteConfig  *siteconfig.Service
	Content     *content.Service
	Auth        *auth.Service
	Media       *media.Service
	Extensions  *extension.Host
	Plugins     *plugin.Service
	Deliveries  *outbox.Worker
	Webhooks    *webhook.Inbox
	Dashboard   *dashboard.Service
	Maintenance func() bool

	PluginCatalogRoot string
	LessonStateDir    string

	builtinOnce sync.Once
}

// Builtins returns the HTTP layer's built-in extensions for the server main
// to install eagerly, before the job runner starts: the runner only picks up
// jobs registered before it runs.
func (d *Domain) Builtins() []extension.Extension {
	modules := []extension.Extension{socialCards{}, publisherTools{domain: d}}
	if d.Social != nil {
		modules = append(modules, d.Social)
	}
	if d.Analytics != nil {
		modules = append(modules, d.Analytics)
	}
	if d.Editorial != nil {
		modules = append(modules, d.Editorial)
	}
	if d.Store != nil {
		modules = append(modules, d.Store)
	}
	if d.PayPal != nil {
		modules = append(modules, d.PayPal)
	}
	return modules
}

// extensions installs the built-in publisher MCP tools exactly once when the
// caller did not install Builtins eagerly — a convenience for tests that
// construct Domain directly.
func (d *Domain) extensions() *extension.Host {
	d.builtinOnce.Do(func() {
		if d.Extensions == nil {
			d.Extensions = extension.NewHost(nil)
		}
		if !d.Extensions.Installed("publisher-mcp") {
			// Registration only fails on a malformed built-in declaration, a
			// programming error; the tests pin the list.
			_ = d.Extensions.Install(publisherTools{domain: d})
		}
	})
	return d.Extensions
}

func domainError(w http.ResponseWriter, e error) {
	var validation *siteconfig.ValidationError
	var conversion *content.TypeChangeError
	if errors.As(e, &conversion) {
		validation = &siteconfig.ValidationError{Fields: []siteconfig.FieldIssue{{Path: conversion.Path, Code: conversion.Code}}}
	}
	if validation == nil && errors.Is(e, learning.ErrReview) {
		validation = &siteconfig.ValidationError{Fields: []siteconfig.FieldIssue{{Path: "quiz", Code: "assessment_review"}}}
	}
	if errors.Is(e, siteconfig.ErrReview) {
		validation = &siteconfig.ValidationError{Fields: []siteconfig.FieldIssue{{Path: "reviews", Code: "translation_review"}}}
	}
	if validation != nil || errors.As(e, &validation) {
		writeJSON(w, 422, map[string]any{"error": map[string]any{"code": "invalid_fields", "message": messages[InvalidFields], "request_id": w.Header().Get("X-Request-ID"), "fields": validation.Fields}})
		return
	}
	switch {
	case errors.Is(e, content.ErrLocked):
		writeError(w, LessonLocked)
	case errors.Is(e, learning.ErrIdentity):
		writeError(w, Unauthenticated)
	case errors.Is(e, learning.ErrLimited):
		writeError(w, RateLimited)
	case errors.Is(e, auth.ErrAuth):
		writeError(w, Unauthenticated)
	case errors.Is(e, auth.ErrForbidden):
		writeError(w, Forbidden)
	case errors.Is(e, sql.ErrNoRows):
		writeError(w, NotFound)
	case errors.Is(e, db.ErrVersionConflict):
		writeError(w, RevisionConflict)
	case errors.Is(e, content.ErrIdempotency), errors.Is(e, media.ErrIdempotency):
		writeError(w, IdempotencyConflict)
	case errors.Is(e, learning.ErrInvalid), errors.Is(e, learning.ErrReview), errors.Is(e, siteconfig.ErrInvalid), errors.Is(e, siteconfig.ErrReview), errors.Is(e, content.ErrInvalid), errors.Is(e, content.ErrReview), errors.Is(e, media.ErrInvalid):
		writeError(w, InvalidFields)
	case errors.Is(e, media.ErrTooLarge):
		writeError(w, TooLarge)
	case errors.Is(e, media.ErrReferenced):
		writeError(w, RevisionConflict)
	default:
		writeError(w, InternalError)
	}
}
func (d *Domain) Handle(w http.ResponseWriter, r *http.Request) bool {
	if r.URL.Path == "/api/v1/lesson-deliveries" {
		d.lessonDeliveries(w, r)
		return true
	}
	if d.PayPal != nil && d.paypalRoutes(w, r) {
		return true
	}
	if d.Store != nil && (d.checkoutRoutes(w, r) || d.storeRoutes(w, r)) {
		return true
	}
	if d.Editorial != nil && d.editorialRoutes(w, r) {
		return true
	}
	if d.Analytics != nil && d.analyticsRoutes(w, r) {
		return true
	}
	if d.Social != nil && d.socialRoutes(w, r) {
		return true
	}
	if d.Forms != nil && d.formRoutes(w, r) {
		return true
	}
	if d.Content != nil && d.staffContentRoutes(w, r) {
		return true
	}
	if d.Dashboard != nil && d.dashboardRoutes(w, r) {
		return true
	}
	if d.Webhooks != nil && d.webhookRoutes(w, r) {
		return true
	}
	if d.Content != nil && d.mcpRoutes(w, r) {
		return true
	}
	if d.Content != nil && (d.recoveryChecklistRoute(w, r) || d.backupReceiptRoute(w, r) || d.publisherRoutes(w, r) || d.portabilityRoutes(w, r)) {
		return true
	}
	if d.Learning != nil && (d.learningRoutes(w, r) || d.Content != nil && d.attemptRoutes(w, r)) {
		return true
	}
	if d.SiteConfig != nil && d.Content != nil && d.Auth != nil && d.siteCandidateRoutes(w, r) {
		return true
	}
	if d.SiteConfig != nil && (d.themeVariantRoutes(w, r) || d.themeRoutes(w, r) || d.configurationRoutes(w, r)) {
		return true
	}
	if d.Deliveries != nil && d.deliveryRoutes(w, r) {
		return true
	}
	if d.Plugins != nil && d.pluginRoutes(w, r) {
		return true
	}
	if d.Content != nil && (d.referenceRoutes(w, r) || d.pageRoutes(w, r) || d.contentRoutes(w, r) || d.discoveryRoutes(w, r) || d.collectionRoutes(w, r)) {
		return true
	}
	p := r.URL.Path
	if strings.HasPrefix(p, "/media/") {
		if r.Method != "GET" && r.Method != "HEAD" {
			writeError(w, MethodNotAllowed)
			return true
		}
		principal := d.readerPrincipal(r)
		if owner, e := d.Auth.OwnerRequest(r); e == nil {
			principal = access.Principal{Audience: access.Owner, ID: owner}
		}
		if e := d.Media.Serve(w, r, strings.TrimPrefix(p, "/media/"), principal); e != nil {
			domainError(w, e)
		}
		return true
	}
	if p != "/api/v1/media" && !strings.HasPrefix(p, "/api/v1/media/") {
		return false
	}
	owner, e := d.Auth.OwnerRequest(r)
	if e != nil {
		domainError(w, e)
		return true
	}
	if p == "/api/v1/media" && r.Method == "GET" {
		items, next, e := d.Media.List(r.Context(), r.URL.Query().Get("kind"), r.URL.Query().Get("cursor"))
		if e != nil {
			domainError(w, e)
		} else {
			writeJSON(w, 200, map[string]any{"items": items, "next_cursor": next})
		}
		return true
	}
	if p == "/api/v1/media" && r.Method == "POST" {
		return d.uploadMedia(w, r, owner, false)
	}
	if strings.HasPrefix(p, "/api/v1/media/") && r.Method == "DELETE" {
		e := d.Media.Delete(r.Context(), strings.TrimPrefix(p, "/api/v1/media/"))
		if e != nil {
			domainError(w, e)
		} else {
			writeJSON(w, 200, map[string]bool{"ok": true})
		}
		return true
	}
	writeError(w, MethodNotAllowed)
	return true
}

func (d *Domain) uploadMedia(w http.ResponseWriter, r *http.Request, owner string, catalog bool) bool {
	select {
	case uploadHTTPGate <- struct{}{}:
		defer func() { <-uploadHTTPGate }()
	default:
		writeError(w, RateLimited)
		return true
	}
	controller := http.NewResponseController(w)
	_ = controller.SetReadDeadline(time.Now().Add(2 * time.Minute))
	_ = controller.SetWriteDeadline(time.Now().Add(3 * time.Minute))
	r.Body = http.MaxBytesReader(w, r.Body, (50<<20)+(64<<10))
	defer r.Body.Close()
	mr, e := r.MultipartReader()
	if e != nil {
		writeError(w, BadRequest)
		return true
	}
	part, e := mr.NextPart()
	if e != nil || part.FormName() != "file" || part.FileName() == "" {
		writeError(w, BadRequest)
		return true
	}
	declared, _, _ := mime.ParseMediaType(part.Header.Get("Content-Type"))
	purpose := r.URL.Query().Get("purpose")
	if purpose == "" {
		purpose = "content"
	}
	// Consume the complete bounded multipart before committing: cancellation or
	// extra fields cannot produce a successful partial upload.
	b, e := io.ReadAll(io.LimitReader(part, (50<<20)+1))
	if e != nil {
		writeError(w, BadRequest)
		return true
	}
	if len(b) > 50<<20 {
		writeError(w, TooLarge)
		return true
	}
	if _, e = mr.NextPart(); e != io.EOF {
		writeError(w, BadRequest)
		return true
	}
	var m media.Record
	if catalog {
		m, e = d.Media.UploadStoreImage(r.Context(), owner, part.FileName(), declared, bytes.NewReader(b), r.Header.Get("Idempotency-Key"))
	} else {
		m, e = d.Media.UploadWithKey(r.Context(), owner, part.FileName(), declared, purpose, bytes.NewReader(b), r.Header.Get("Idempotency-Key"))
	}
	if e != nil {
		domainError(w, e)
	} else {
		writeJSON(w, 201, m)
	}
	return true
}
