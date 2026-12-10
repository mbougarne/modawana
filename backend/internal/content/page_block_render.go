package content

import (
	"bytes"
	"encoding/json"
	"html/template"
	"slices"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/mbougarne/modawana/backend/internal/resource"
)

type PageBlockLink struct {
	Title string
	URL   string
}

// PageBlockProduct is a published store product shown by a products block.
type PageBlockProduct struct {
	Title, URL, Price, Image, Alt string
}

type PageBlockRenderOptions struct {
	Locale               string
	Form                 func(string, forms.Reference) (template.HTML, error)
	Media                []PublicMedia
	Unavailable          string
	Incomplete           string
	UnavailableExtension func(string) string
	Empty                string
	Markdown             func(string) (template.HTML, error)
	Links                func(section string, limit int) ([]PageBlockLink, error)
	Products             func(category string, limit int) ([]PageBlockProduct, error)
	Resource             func(resource.Reference) (resource.Destination, error)
	ExtensionBlock       func(string, int, json.RawMessage) (extension.TextPanel, bool)
	PluginSchema         func(string, int) (extension.Contribution, bool)
	// DesignControls reports whether an enabled plugin declares a design control.
	DesignControls func(string) bool
}

type renderedBlock struct {
	ID, Kind, Text, Heading, Caption, Alt, Label, Href string
	HrefLocale, Variant, Surface                       string
	Level                                              int
	Media                                              *PublicMedia
	HTML                                               template.HTML
	Columns                                            [][]renderedBlock
	Links                                              []PageBlockLink
	Items                                              []renderedItem
	Products                                           []PageBlockProduct
	Cite                                               string
	Fallback                                           string
	Plugin                                             *pluginNode
	Eyebrow                                            string
	Primary, Secondary                                 *renderedBlock
	Anchor, Classes                                    string
	HideDesktop, HideTablet, HidePhone                 bool
	Width, Space, Align, Tone                          string
	BackgroundImage                                    bool
}

type renderedItem struct {
	Title, Text string
}

var pageBlockHTML = template.Must(template.New("page-blocks").Parse(`
<div class="page-blocks" data-page-block-content>{{template "blocks" .}}</div>
{{define "blocks"}}{{range .}}
<div class="page-block page-block-{{.Kind}}{{if .Plugin}} page-block-plugin{{end}}{{.Classes}}" data-block-id="{{.ID}}" id="{{.Anchor}}"{{if .Variant}} data-variant="{{.Variant}}"{{end}}{{if .Surface}} data-surface="{{.Surface}}"{{end}}{{if .HideDesktop}} data-hide-desktop{{end}}{{if .HideTablet}} data-hide-tablet{{end}}{{if .HidePhone}} data-hide-phone{{end}}{{if .Width}} data-width="{{.Width}}"{{end}}{{if .Space}} data-space="{{.Space}}"{{end}}{{if .Align}} data-align="{{.Align}}"{{end}}{{if .Tone}} data-tone="{{.Tone}}"{{end}}{{if .BackgroundImage}} data-bg-image{{end}}>
{{if .Fallback}}<p class="public-notice">{{.Fallback}}</p>
{{else if .Plugin}}{{template "plugin-node" .Plugin}}
{{else if eq .Kind "form"}}{{.HTML}}
{{else if eq .Kind "markdown"}}{{.HTML}}
{{else if eq .Kind "heading"}}
{{if eq .Level 2}}<h2 dir="auto">{{.Text}}</h2>{{else if eq .Level 3}}<h3 dir="auto">{{.Text}}</h3>{{else if eq .Level 4}}<h4 dir="auto">{{.Text}}</h4>{{else if eq .Level 5}}<h5 dir="auto">{{.Text}}</h5>{{else}}<h6 dir="auto">{{.Text}}</h6>{{end}}
{{else if eq .Kind "image"}}<figure>{{template "image" .}}{{if .Caption}}<figcaption dir="auto">{{.Caption}}</figcaption>{{end}}</figure>
{{else if eq .Kind "button"}}{{template "button" .}}
{{else if eq .Kind "columns"}}{{range .Columns}}<div class="page-block-column">{{template "blocks" .}}</div>{{end}}
{{else if eq .Kind "hero"}}<section>{{if eq .Variant "split"}}<div class="page-hero-copy">{{template "hero-copy" .}}</div>{{else}}{{template "hero-copy" .}}{{end}}{{if .Media}}{{template "image" .}}{{end}}</section>
{{else if eq .Kind "call_to_action"}}<section><h2 dir="auto">{{.Heading}}</h2>{{if .Text}}<p dir="auto">{{.Text}}</p>{{end}}{{template "button" .}}</section>
{{else if eq .Kind "extension_text"}}<section>{{if .Heading}}<h2 dir="auto">{{.Heading}}</h2>{{end}}<p dir="auto">{{.Text}}</p></section>
{{else if eq .Kind "content_list"}}<ul>{{range .Links}}<li><a href="{{.URL}}"><bdi>{{.Title}}</bdi></a></li>{{end}}</ul>
{{else if eq .Kind "quote"}}<figure><blockquote dir="auto"><p>{{.Text}}</p></blockquote>{{if .Cite}}<figcaption dir="auto">{{.Cite}}</figcaption>{{end}}</figure>
{{else if eq .Kind "media_text"}}<section>{{if .Media}}<div class="page-block-media">{{template "image" .}}</div>{{end}}<div class="page-block-body"><h2 dir="auto">{{.Heading}}</h2>{{if .Text}}<p dir="auto">{{.Text}}</p>{{end}}{{template "button" .}}</div></section>
{{else if eq .Kind "features"}}<section>{{if .Heading}}<h2 dir="auto">{{.Heading}}</h2>{{end}}<ul class="page-block-items">{{range .Items}}<li><h3 dir="auto">{{.Title}}</h3>{{if .Text}}<p dir="auto">{{.Text}}</p>{{end}}</li>{{end}}</ul></section>
{{else if eq .Kind "products"}}<section>{{if .Heading}}<h2 dir="auto">{{.Heading}}</h2>{{end}}<ul class="page-block-product-list">{{range .Products}}<li><a href="{{.URL}}">{{if .Image}}<img src="{{.Image}}" alt="{{.Alt}}" loading="lazy" decoding="async">{{end}}<span class="page-block-product-title" dir="auto">{{.Title}}</span><bdi class="page-block-product-price">{{.Price}}</bdi></a></li>{{end}}</ul></section>
{{else if eq .Kind "faq"}}<section>{{if .Heading}}<h2 dir="auto">{{.Heading}}</h2>{{end}}{{range .Items}}<details><summary dir="auto">{{.Title}}</summary><p dir="auto">{{.Text}}</p></details>{{end}}</section>
{{else if eq .Kind "divider"}}<hr>
{{end}}</div>{{end}}{{end}}
{{define "image"}}<img src="{{.Media.URL}}" alt="{{.Alt}}" width="{{.Media.Width}}" height="{{.Media.Height}}" loading="lazy" decoding="async">{{end}}
{{define "button"}}{{if .Href}}<a class="vb-btn" href="{{.Href}}" dir="auto"{{if .HrefLocale}} hreflang="{{.HrefLocale}}"{{end}}>{{.Label}}</a>{{end}}{{end}}
{{define "hero-copy"}}{{if .Eyebrow}}<p class="page-hero-eyebrow" dir="auto">{{.Eyebrow}}</p>{{end}}<h2 dir="auto">{{.Heading}}</h2>{{if .Text}}<p class="page-hero-text" dir="auto">{{.Text}}</p>{{end}}{{if or .Primary .Secondary}}<div class="page-hero-actions">{{with .Primary}}{{template "button" .}}{{end}}{{with .Secondary}}{{template "button" .}}{{end}}</div>{{end}}{{end}}
{{define "plugin-node"}}{{if .Kind}}
<div class="page-block-primitive page-block-primitive-{{.Kind}}"{{if .Variant}} data-variant="{{.Variant}}"{{end}}{{if .Surface}} data-surface="{{.Surface}}"{{end}}>
{{if .Fallback}}<p class="public-notice">{{.Fallback}}</p>
{{else if eq .Kind "heading"}}<h2 dir="auto">{{.Text}}</h2>
{{else if eq .Kind "text"}}<p dir="auto">{{.Text}}</p>
{{else if eq .Kind "markdown" "form"}}{{.HTML}}
{{else if eq .Kind "media"}}{{if .Media}}{{template "image" .}}{{end}}
{{else if eq .Kind "button"}}{{template "button" .}}
{{else if eq .Kind "details"}}<details><summary dir="auto">{{.Text}}</summary>{{range .Children}}{{template "plugin-node" .}}{{end}}</details>
{{else if eq .Kind "list"}}<ul role="list">
{{range .Rows}}<li>{{range .}}{{template "plugin-node" .}}{{end}}</li>{{end}}
{{range .Links}}<li><a href="{{.URL}}"><bdi>{{.Title}}</bdi></a></li>{{end}}
{{range .Products}}<li><a href="{{.URL}}"><bdi>{{.Title}}</bdi> <bdi>{{.Price}}</bdi></a></li>{{end}}
</ul>
{{else}}{{range .Children}}{{template "plugin-node" .}}{{end}}{{end}}
</div>{{end}}{{end}}
`))

// RenderPageBlocks renders validated blocks through host-owned HTML.
func RenderPageBlocks(body []byte, options PageBlockRenderOptions) (template.HTML, error) {
	doc, _, err := parsePageBlocks(body, nil)
	if err != nil {
		return "", err
	}
	return renderPageBlockDocument(doc, options)
}

// RenderBlocks uses the same renderer for stored revisions and working drafts.
func (c *PublicContent) RenderBlocks(options PageBlockRenderOptions) (template.HTML, PageCodeHead, error) {
	doc := c.workingBlocks
	if doc == nil {
		stored, _, err := parsePageBlocks(c.PageBlocks, nil)
		if err != nil {
			return "", PageCodeHead{}, err
		}
		doc = &stored
	}
	html, err := renderPageBlockDocument(*doc, options)
	head := doc.head
	head.DesignCSS = template.CSS(designCSS(*doc, mediaIndex(options.Media), options.DesignControls))
	return html, head, err
}

func mediaIndex(list []PublicMedia) map[string]PublicMedia {
	out := make(map[string]PublicMedia, len(list))
	for _, m := range list {
		out[m.ID] = m
	}
	return out
}

func renderPageBlockDocument(doc pageBlockDocument, options PageBlockRenderOptions) (template.HTML, error) {
	r := pageBlockRenderer{options, mediaIndex(options.Media)}
	blocks, err := r.blocks(doc.Blocks)
	if err != nil {
		return "", err
	}
	var html bytes.Buffer
	if err := pageBlockHTML.Execute(&html, blocks); err != nil {
		return "", err
	}
	return template.HTML(html.String()), nil
}

type pageBlockRenderer struct {
	PageBlockRenderOptions
	media map[string]PublicMedia
}

func (r pageBlockRenderer) blocks(blocks []pageBlock) ([]renderedBlock, error) {
	out := make([]renderedBlock, 0, len(blocks))
	for _, b := range blocks {
		view := renderedBlock{ID: b.ID, Kind: "unavailable", Anchor: "page-block-" + b.ID, Classes: " page-id-" + b.ID}
		if a := b.Advanced; a != nil {
			if a.Anchor != "" {
				view.Anchor = "block-" + a.Anchor
			}
			for _, class := range a.Classes {
				view.Classes += " page-class-" + class
			}
			view.HideDesktop = slices.Contains(a.Hidden, "desktop")
			view.HideTablet = slices.Contains(a.Hidden, "tablet")
			view.HidePhone = slices.Contains(a.Hidden, "phone")
		}
		if d := b.Design; d != nil {
			view.Width, view.Space, view.Align, view.Tone = d.Width, d.Space, d.Align, d.Tone
			_, view.BackgroundImage = r.media[d.Image]
		}
		if b.incomplete {
			view.Kind, view.Fallback = "incomplete", r.Incomplete
			out = append(out, view)
			continue
		}
		if b.Version != 1 || !knownPageBlock(b.Type) {
			view.Fallback = r.Unavailable
			if r.PluginSchema != nil {
				if declaration, ok := r.PluginSchema(b.Type, b.Version); ok {
					if values, valid := declaration.Schema.Properties(b.Properties); valid {
						node, err := r.pluginLayout(declaration.Schema.Layout, declaration.Schema.Fields, values, b.ID)
						if err != nil {
							return nil, err
						}
						view.Kind, view.Plugin, view.Fallback = b.Type, &node, ""
						view.Variant, view.Surface = node.Variant, node.Surface
					}
				}
			}
			if r.ExtensionBlock != nil {
				if panel, ok := r.ExtensionBlock(b.Type, b.Version, b.Properties); ok {
					view.Kind, view.Heading, view.Text, view.Fallback = "extension_text", panel.Heading, panel.Text, ""
				}
			}
			namespace, _, _ := strings.Cut(b.Type, ".")
			if view.Fallback != "" && namespace != "core" && r.UnavailableExtension != nil {
				view.Fallback = r.UnavailableExtension(namespace)
			}
		} else {
			view.Kind = strings.TrimPrefix(b.Type, "core.")
			var style blockStyle
			_ = json.Unmarshal(b.Properties, &style)
			view.Variant, view.Surface = style.Variant, style.Surface
			if err := r.block(&view, b.Properties); err != nil {
				return nil, err
			}
		}
		out = append(out, view)
	}
	return out, nil
}

func (r pageBlockRenderer) block(v *renderedBlock, props json.RawMessage) error {
	// All property shapes were checked by parsePageBlocks above.
	switch v.Kind {
	case "form":
		var ref forms.Reference
		_ = json.Unmarshal(props, &ref)
		if r.Form == nil {
			v.Fallback = r.Unavailable
			return nil
		}
		var err error
		v.HTML, err = r.Form(v.ID, ref)
		if v.HTML == "" {
			v.Fallback = r.Unavailable
		}
		return err
	case "markdown":
		var p markdownBlock
		_ = json.Unmarshal(props, &p)
		if err := walkMarkdownReferences([]byte(p.Markdown), func(id string, _ []byte) error {
			if _, ok := r.media[id]; !ok {
				v.Fallback = r.Unavailable
			}
			return nil
		}); err != nil {
			return err
		}
		if v.Fallback == "" {
			var err error
			v.HTML, err = r.Markdown(p.Markdown)
			return err
		}
	case "heading":
		var p headingBlock
		_ = json.Unmarshal(props, &p)
		v.Text, v.Level = p.Text, p.Level
	case "image":
		var p imageBlock
		_ = json.Unmarshal(props, &p)
		v.Caption = p.Caption
		r.image(v, p.MediaID, p.Alt)
	case "button":
		var p buttonBlock
		_ = json.Unmarshal(props, &p)
		return r.button(v, p)
	case "columns":
		var p columnsBlock
		_ = json.Unmarshal(props, &p)
		for _, col := range p.Columns {
			blocks, err := r.blocks(col)
			if err != nil {
				return err
			}
			v.Columns = append(v.Columns, blocks)
		}
	case "hero":
		var p heroBlock
		_ = json.Unmarshal(props, &p)
		v.Heading, v.Text, v.Eyebrow = p.Heading, p.Text, p.Eyebrow
		if p.MediaID != "" {
			r.image(v, p.MediaID, p.Alt)
		}
		for _, action := range []struct {
			input  *heroAction
			output **renderedBlock
		}{{p.Primary, &v.Primary}, {p.Secondary, &v.Secondary}} {
			if action.input != nil {
				button := &renderedBlock{}
				if err := r.button(button, action.input.button()); err != nil {
					return err
				}
				if button.Href != "" {
					*action.output = button
				}
			}
		}
	case "call_to_action":
		var p callToActionBlock
		_ = json.Unmarshal(props, &p)
		v.Heading, v.Text = p.Heading, p.Text
		return r.button(v, p.buttonBlock)
	case "content_list":
		var p contentListBlock
		_ = json.Unmarshal(props, &p)
		links, err := r.Links(p.Section, p.Limit)
		if err != nil {
			return err
		}
		v.Links = links
		if len(links) == 0 {
			v.Fallback = r.Empty
		}
	case "quote":
		var p quoteBlock
		_ = json.Unmarshal(props, &p)
		v.Text, v.Cite = p.Text, p.Cite
	case "media_text":
		var p mediaTextBlock
		_ = json.Unmarshal(props, &p)
		v.Heading, v.Text = p.Heading, p.Text
		if p.MediaID != "" {
			r.image(v, p.MediaID, p.Alt)
		}
		if v.Fallback == "" && p.Label != "" {
			return r.button(v, buttonBlock{Label: p.Label, Href: p.Href, Resource: p.Resource})
		}
	case "features":
		var p featuresBlock
		_ = json.Unmarshal(props, &p)
		v.Heading = p.Heading
		for _, item := range p.Items {
			v.Items = append(v.Items, renderedItem{item.Title, item.Text})
		}
	case "products":
		var p productsBlock
		_ = json.Unmarshal(props, &p)
		v.Heading = p.Heading
		if r.Products != nil {
			products, err := r.Products(p.Category, p.Limit)
			if err != nil {
				return err
			}
			v.Products = products
		}
		if len(v.Products) == 0 {
			v.Fallback = r.Empty
		}
	case "faq":
		var p faqBlock
		_ = json.Unmarshal(props, &p)
		v.Heading = p.Heading
		for _, item := range p.Items {
			v.Items = append(v.Items, renderedItem{item.Question, item.Answer})
		}
	}
	return nil
}

func (r pageBlockRenderer) image(v *renderedBlock, id, alt string) {
	m, ok := r.media[id]
	if !ok || m.Kind != "image" {
		v.Fallback = r.Unavailable
		return
	}
	v.Media, v.Alt = &m, alt
}

func (r pageBlockRenderer) button(v *renderedBlock, p buttonBlock) error {
	if p.Resource != nil {
		if r.Resource == nil {
			return nil
		}
		dest, err := r.Resource(*p.Resource)
		v.Label, v.Href, v.HrefLocale = p.Label, dest.URL, dest.Locale
		return err
	}
	if id, managed := strings.CutPrefix(p.Href, "/media/"); managed {
		if _, ok := r.media[id]; !ok {
			v.Fallback = r.Unavailable
			return nil
		}
	}
	v.Label, v.Href = p.Label, p.Href
	return nil
}
