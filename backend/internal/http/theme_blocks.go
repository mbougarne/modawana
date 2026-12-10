package httpserver

import (
	"context"
	"html/template"

	"github.com/mbougarne/modawana/backend/internal/access"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/mbougarne/modawana/backend/internal/resource"
	"github.com/mbougarne/modawana/backend/internal/store"
)

func (s *Server) themePageBlocks(ctx context.Context, c *content.PublicContent, head *headData, label func(string) string) (template.HTML, error) {
	listContext := access.WithPrincipal(ctx, access.Principal{})
	cache := map[string][]content.PageBlockLink{}
	resolved := map[resource.Reference]resource.Destination{}
	var unavailableExtension func(string) string
	if head.PrivatePreview || head.SitePreview {
		unavailableExtension = func(slug string) string {
			return interpolate(label("pageBlocks.pluginUnavailable"), map[string]string{"plugin": slug})
		}
	}
	html, code, err := c.RenderBlocks(content.PageBlockRenderOptions{
		Locale:               c.Locale,
		ExtensionBlock:       s.extensions().RenderBlock,
		PluginSchema:         s.extensions().BuilderSchema,
		DesignControls:       s.extensions().DesignControl,
		UnavailableExtension: unavailableExtension,
		Form: func(id string, ref forms.Reference) (template.HTML, error) {
			return s.themeLeadForm(ctx, c, head, label, id, ref)
		},
		Media: c.Media, Unavailable: label("pageBlocks.unavailable"), Empty: label("pageBlocks.emptyList"),
		Incomplete: label("meridian.blocks.completeBlock"),
		Resource: func(ref resource.Reference) (resource.Destination, error) {
			if dest, exists := resolved[ref]; exists {
				return dest, nil
			}
			domain, ok := s.options.Domain.(*Domain)
			if !ok || domain.Content == nil {
				return resource.Destination{}, nil
			}
			dest, err := domain.Content.ResourceDestination(listContext, ref, c.Locale)
			if err == nil {
				resolved[ref] = dest
			}
			return dest, err
		},
		Markdown: func(markdown string) (template.HTML, error) {
			projection := *c
			projection.Markdown = markdown
			return s.themeMarkdown(&projection, c.Locale, head, label)
		},
		Products: func(category string, limit int) ([]content.PageBlockProduct, error) {
			return s.pageBlockProducts(listContext, c.Locale, category, limit)
		},
		Links: func(section string, limit int) ([]content.PageBlockLink, error) {
			if hiddenLocale(ctx, c.Locale) {
				return nil, nil
			}
			links, ok := cache[section]
			if !ok {
				var err error
				links, err = s.pageBlockLinks(listContext, c, section)
				if err != nil {
					return nil, err
				}
				cache[section] = links
			}
			return links[:min(limit, len(links))], nil
		},
	})
	head.PageCode = code
	return html, err
}

func (s *Server) pageBlockLinks(ctx context.Context, c *content.PublicContent, section string) ([]content.PageBlockLink, error) {
	const limit = 12
	var links []content.PageBlockLink
	switch section {
	case "writing", "pages":
		source, ok := s.options.Domain.(discoveryResolver)
		if !ok {
			return nil, errThemeUnavailable
		}
		kind := "article"
		if section == "pages" {
			kind = "page"
		}
		page, err := source.PublicDiscovery(ctx, content.Filter{Locale: c.Locale, Kind: kind, Limit: limit + 1})
		if err != nil {
			return nil, err
		}
		for _, item := range page.Items {
			if item.Key != c.Key && !item.Locked && item.URL != "" {
				links = append(links, content.PageBlockLink{Title: item.Title, URL: item.URL})
			}
		}
	case "learning", "docs":
		source, ok := s.options.Domain.(interface {
			PublicCollections(context.Context, string, string, string, int) (content.CollectionPage, error)
		})
		if !ok {
			return nil, errThemeUnavailable
		}
		page, err := source.PublicCollections(ctx, c.Locale, section, "", limit)
		if err != nil {
			return nil, err
		}
		for _, item := range page.Items {
			links = append(links, content.PageBlockLink{Title: item.Title, URL: item.URL})
		}
	}
	return links, nil
}

// pageBlockProducts lists published products with an active variant. A
// disabled store, a hidden locale or a missing category shows the empty notice.
func (s *Server) pageBlockProducts(ctx context.Context, locale, category string, limit int) ([]content.PageBlockProduct, error) {
	resolver, ok := s.options.Domain.(catalogResolver)
	if !ok || hiddenLocale(ctx, locale) || !resolver.StoreEnabled(ctx) {
		return nil, nil
	}
	page, err := resolver.StoreCatalog(ctx, store.Filter{Locale: locale, Category: category, Limit: limit})
	if err != nil {
		return nil, err
	}
	out := make([]content.PageBlockProduct, 0, len(page.Products))
	for _, item := range page.Products {
		product := content.PageBlockProduct{Title: item.Title, URL: item.URL, Price: displayPrice(item.PriceMinor, page.Currency, page.Digits)}
		if len(item.Images) > 0 {
			product.Image, product.Alt = "/media/"+item.Images[0].ID, item.Images[0].Alt
		}
		out = append(out, product)
		if len(out) == limit {
			break
		}
	}
	return out, nil
}
