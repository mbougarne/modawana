package siteconfig

import (
	"context"
	"encoding/json"

	"github.com/mbougarne/modawana/backend/internal/theme"
)

type previewConfig struct {
	Site    Site
	Profile Document
	Labels  json.RawMessage
	Pages   map[string]map[string]MenuPage
	Theme   theme.Appearance
}

type previewConfigKey struct{}

// WithPreviewConfig is used only after candidate ownership has been checked.
func WithPreviewConfig(ctx context.Context, site Site, profile Document, labels json.RawMessage, appearance theme.Appearance, pages map[string]map[string]MenuPage) context.Context {
	value := previewConfig{Site: site, Profile: profile, Labels: labels, Theme: appearance, Pages: pages}
	return context.WithValue(ctx, previewConfigKey{}, value)
}

func visibleSite(ctx context.Context) (previewConfig, bool) {
	value, ok := ctx.Value(previewConfigKey{}).(previewConfig)
	return value, ok
}

func CurrentIn(ctx context.Context, tx query, kind string) (Document, error) {
	return get(ctx, tx, kind)
}
