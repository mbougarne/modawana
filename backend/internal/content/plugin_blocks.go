package content

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"html/template"
	"strconv"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/bundle"
	"github.com/mbougarne/modawana/backend/internal/extension"
	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/mbougarne/modawana/backend/internal/resource"
)

type pluginMarkdown struct {
	Type string `json:"$type"`
	Text string `json:"text"`
}

type pluginImage struct {
	Type    string `json:"$type"`
	MediaID string `json:"media_id"`
	Alt     string `json:"alt"`
}

type pluginLink struct {
	Type     string              `json:"$type"`
	Href     string              `json:"href,omitempty"`
	Resource *resource.Reference `json:"resource,omitempty"`
}

type pluginForm struct {
	Type string `json:"$type"`
	forms.Reference
}

func pluginPlacement(path string) string {
	sum := sha256.Sum256([]byte(path))
	return "pform-" + hex.EncodeToString(sum[:16])
}

// A tagged value is recognizable even on an import target without the
// plugin. This makes private media collection and archive ID remapping
// independent of whichever schemas happen to be installed.
func (w *blockValidation) pluginValue(raw json.RawMessage, path string) (json.RawMessage, error) {
	raw = bytes.TrimSpace(raw)
	switch raw[0] {
	case '{':
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(raw, &fields); err != nil {
			return nil, err
		}
		if tag, ok := fields["$type"]; ok {
			return w.pluginReference(raw, fieldString(tag), path)
		}
		changed := false
		for key, value := range fields {
			next, err := w.pluginValue(value, path+"/"+key)
			if err != nil {
				return nil, err
			}
			if next != nil {
				fields[key], changed = next, true
			}
		}
		if changed {
			return encodeBlockJSON(fields)
		}
	case '[':
		var items []json.RawMessage
		if err := json.Unmarshal(raw, &items); err != nil {
			return nil, err
		}
		changed := false
		for i, value := range items {
			next, err := w.pluginValue(value, path+"/"+strconv.Itoa(i))
			if err != nil {
				return nil, err
			}
			if next != nil {
				items[i], changed = next, true
			}
		}
		if changed {
			return encodeBlockJSON(items)
		}
	}
	return nil, nil
}

func (w *blockValidation) pluginReference(raw json.RawMessage, kind, path string) (json.RawMessage, error) {
	switch kind {
	case "image":
		var v pluginImage
		if bundle.Decode(raw, &v) != nil || !strOK(v.Alt, 400, false) {
			return nil, ErrInvalid
		}
		id, err := w.reference(v.MediaID, true)
		if err != nil {
			return nil, err
		}
		return replaceBlockString(raw, "media_id", v.MediaID, id)
	case "markdown":
		var v pluginMarkdown
		if bundle.Decode(raw, &v) != nil {
			return nil, ErrInvalid
		}
		body, err := w.markdown(v.Text)
		if err != nil {
			return nil, err
		}
		return replaceBlockString(raw, "text", v.Text, body)
	case "link":
		var v pluginLink
		if bundle.Decode(raw, &v) != nil {
			return nil, ErrInvalid
		}
		return w.button(pluginPlacement(path), raw, buttonBlock{Label: "link", Href: v.Href, Resource: v.Resource})
	case "form":
		var v pluginForm
		if bundle.Decode(raw, &v) != nil || !v.Valid() {
			return nil, ErrInvalid
		}
		if w.refs.pluginForms == nil {
			w.refs.pluginForms = map[string]forms.Reference{}
		}
		w.refs.pluginForms[pluginPlacement(path)] = v.Reference
		return nil, nil
	}
	return nil, ErrInvalid
}

func fieldString(raw json.RawMessage) string {
	var value string
	_ = json.Unmarshal(raw, &value)
	return value
}

func (s *Service) checkPluginDraft(in *DraftInput, refs blockReferences, migrate bool) (bool, error) {
	updated := map[string]pageBlock{}
	for _, block := range refs.extensionBlocks {
		schema, known := s.Extensions.BuilderSchema(block.Type, block.Version)
		if migrate {
			if current, ok := s.Extensions.BuilderSchema(block.Type, 0); ok && current.Version > block.Version {
				migratable := known
				if block.Version == 1 {
					_, migratable = s.Extensions.RenderBlock(block.Type, block.Version, block.Properties)
				}
				if migratable {
					if raw, changed := current.Schema.Migrate(block.Version, block.Properties); changed {
						block.Version, block.Properties = current.Version, raw
						updated[block.ID] = block
						schema, known = current, true
					}
				}
			}
		}
		if known {
			if _, valid := schema.Schema.Properties(block.Properties); !valid {
				return false, typeIssue("page_blocks", "page_block_schema")
			}
		}
	}
	if len(updated) == 0 {
		return false, nil
	}
	doc, _, err := parsePageBlocks(in.PageBlocks, nil)
	if err != nil {
		return false, err
	}
	if err := replacePluginBlocks(doc.Blocks, updated); err != nil {
		return false, err
	}
	in.PageBlocks, err = encodeBlockJSON(doc)
	return true, err
}

func replacePluginBlocks(blocks []pageBlock, updated map[string]pageBlock) error {
	for i := range blocks {
		b := &blocks[i]
		if replacement, ok := updated[b.ID]; ok {
			*b = replacement
		}
		if b.Type == "core.columns" && b.Version == 1 {
			var value columnsBlock
			_ = json.Unmarshal(b.Properties, &value)
			for _, column := range value.Columns {
				if err := replacePluginBlocks(column, updated); err != nil {
					return err
				}
			}
			raw, err := encodeBlockJSON(value)
			if err != nil {
				return err
			}
			b.Properties = raw
		}
	}
	return nil
}

type pluginNode struct {
	renderedBlock
	Children []pluginNode
	Rows     [][]pluginNode
}

func listEntries(value json.RawMessage) []map[string]json.RawMessage {
	var entries []map[string]json.RawMessage
	_ = json.Unmarshal(value, &entries)
	return entries
}

func pluginField(fields []extension.BlockField, key string) extension.BlockField {
	for _, f := range fields {
		if f.Key == key {
			return f
		}
	}
	return extension.BlockField{}
}

func (r pageBlockRenderer) pluginLayout(n extension.BlockLayout, fields []extension.BlockField, values map[string]json.RawMessage, scope string) (pluginNode, error) {
	view := pluginNode{renderedBlock: renderedBlock{Kind: n.Kind, Variant: n.Variant, Surface: n.Surface}}
	if n.When != "" && !bytes.Equal(bytes.TrimSpace(values[n.When]), []byte("true")) {
		view.Kind = ""
		return view, nil
	}
	raw := values[n.Field]
	if n.Field != "" && raw == nil {
		view.Kind = ""
		return view, nil
	}
	switch n.Kind {
	case "media":
		var v pluginImage
		_ = json.Unmarshal(raw, &v)
		r.image(&view.renderedBlock, v.MediaID, v.Alt)
	case "markdown":
		var v pluginMarkdown
		_ = json.Unmarshal(raw, &v)
		var err error
		if r.Markdown != nil {
			err = r.block(&view.renderedBlock, pluginMarkdownBody(v.Text))
		}
		return view, err
	case "button":
		label := fieldString(values[n.Label])
		if strings.TrimSpace(label) == "" {
			view.Kind = ""
			return view, nil
		}
		var v pluginLink
		_ = json.Unmarshal(raw, &v)
		err := r.button(&view.renderedBlock, buttonBlock{
			Label: label, Resource: v.Resource, Href: v.Href,
		})
		return view, err
	case "form":
		if r.Form != nil {
			var v pluginForm
			_ = json.Unmarshal(raw, &v)
			html, err := r.Form(pluginPlacement(scope+"/"+n.Field), v.Reference)
			view.HTML = html
			if html == "" {
				view.Fallback = r.Unavailable
			}
			return view, err
		}
	case "list":
		field := pluginField(fields, n.Field)
		if len(n.Children) > 0 {
			for i, entry := range listEntries(raw) {
				children, err := r.pluginChildren(n.Children, field.Fields, entry, scope+"/"+n.Field+"/"+strconv.Itoa(i))
				if err != nil {
					return view, err
				}
				view.Rows = append(view.Rows, children)
			}
			return view, nil
		}
		var err error
		if field.Type == "section" && r.Links != nil {
			view.Links, err = r.Links(fieldString(raw), 6)
		} else if field.Type == "category" && r.Products != nil {
			view.Products, err = r.Products(fieldString(raw), 6)
		}
		if len(view.Links)+len(view.Products) == 0 {
			view.Fallback = r.Empty
		}
		return view, err
	case "text", "heading", "details":
		view.Text = fieldString(raw)
		if len(raw) > 0 && raw[0] != '"' {
			view.Text = string(raw)
		}
		for _, choice := range pluginField(fields, n.Field).Choices {
			if choice.Value == view.Text {
				view.Text = choice.Label.For(r.Locale)
				break
			}
		}
	}
	children, err := r.pluginChildren(n.Children, fields, values, scope)
	view.Children = children
	return view, err
}

func pluginMarkdownBody(text string) json.RawMessage {
	raw, _ := json.Marshal(markdownBlock{Markdown: text})
	return raw
}

func (r pageBlockRenderer) pluginChildren(layout []extension.BlockLayout, fields []extension.BlockField, values map[string]json.RawMessage, scope string) ([]pluginNode, error) {
	var out []pluginNode
	for _, n := range layout {
		view, err := r.pluginLayout(n, fields, values, scope)
		if err != nil {
			return nil, err
		}
		if view.Kind != "" {
			out = append(out, view)
		}
	}
	return out, nil
}

// Form submissions prove a live, currently enabled binding as well as the
// exact page revision. A stored but hidden declaration cannot accept leads.
func (s *Service) checkPluginForm(ctx context.Context, refs blockReferences, in forms.Submission) bool {
	if refs.pluginForms[in.Block] != in.Reference || ctx.Err() != nil {
		return false
	}
	matched := false
	renderer := pageBlockRenderer{PageBlockRenderOptions: PageBlockRenderOptions{
		Form: func(id string, ref forms.Reference) (template.HTML, error) {
			matched = matched || id == in.Block && ref == in.Reference
			return "", nil
		},
	}}
	for _, b := range refs.extensionBlocks {
		if schema, ok := s.Extensions.BuilderSchema(b.Type, b.Version); ok {
			if values, valid := schema.Schema.Properties(b.Properties); valid {
				_, _ = renderer.pluginLayout(schema.Schema.Layout, schema.Schema.Fields, values, b.ID)
			}
			if matched {
				return true
			}
		}
	}
	return false
}
