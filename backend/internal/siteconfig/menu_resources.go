package siteconfig

import (
	"context"
	"database/sql"
	"slices"

	"github.com/mbougarne/modawana/backend/internal/resource"
)

// Resource references belong to the private snapshot. Public menus only carry
// a safe destination and its published label, or omit the entry entirely.
func (s *Service) projectMenuResources(ctx context.Context, tx *sql.Tx, site *Site, locale string) error {
	visible := slices.Contains(site.visibleLocales(), locale)
	resolved := map[resource.Reference]resource.Destination{}
	var project func([]MenuItem) ([]MenuItem, error)
	project = func(items []MenuItem) ([]MenuItem, error) {
		out := make([]MenuItem, 0, len(items))
		for _, item := range items {
			if item.Target == "resource" {
				if !visible || item.Resource == nil || s.ResourceDestination == nil {
					continue
				}
				dest, ok := resolved[*item.Resource]
				if !ok {
					var err error
					dest, err = s.ResourceDestination(ctx, tx, *item.Resource, locale)
					if err != nil {
						return nil, err
					}
					resolved[*item.Resource] = dest
				}
				if dest.URL == "" {
					continue
				}
				item.Target, item.Resource, item.URL = "custom", nil, dest.URL
				item.Label, item.ResourceLanguage = Localized{dest.Locale: dest.Title}, dest.Locale
			}
			if len(item.Children) > 0 {
				var err error
				item.Children, err = project(item.Children)
				if err != nil {
					return nil, err
				}
			}
			out = append(out, item)
		}
		return out, nil
	}
	for _, menu := range []*[]MenuItem{site.HeaderMenu, site.FooterMenu} {
		if menu != nil {
			var err error
			*menu, err = project(*menu)
			if err != nil {
				return err
			}
		}
	}
	return nil
}
