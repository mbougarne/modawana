package content

import (
	"bytes"
	"encoding/json"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/mbougarne/modawana/backend/internal/bundle"
	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/render"
	"github.com/mbougarne/modawana/backend/internal/resource"
)

const (
	BlockBodyFormat    = "blocks"
	MarkdownBodyFormat = "markdown"
	MaxPageBlockBytes  = 256 << 10
	maxPageBlocks      = 100
	maxBlockDepth      = 3
	// A typed resource inside two nested plugin groups can use this many JSON
	// levels when its block is placed in the deepest core column.
	maxBlockJSONDepth = 18
)

var blockType = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,31}\.[a-z][a-z0-9_-]{0,31}$`)
var blockID = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`)

type pageBlockDocument struct {
	Version int         `json:"version"`
	Blocks  []pageBlock `json:"blocks"`
	Code    *pageCode   `json:"code,omitempty"`
	Theme   *pageTheme  `json:"theme,omitempty"`
	head    PageCodeHead
}

type pageBlock struct {
	ID         string          `json:"id"`
	Type       string          `json:"type"`
	Version    int             `json:"version"`
	Properties json.RawMessage `json:"properties"`
	Advanced   *blockAdvanced  `json:"advanced,omitempty"`
	Design     *blockDesign    `json:"design,omitempty"`
	incomplete bool
}

type blockReferences struct {
	forms           map[string]forms.Reference
	resources       map[string]resource.Reference
	media           map[string]bool
	images          map[string]bool
	pluginForms     map[string]forms.Reference
	extensionBlocks []pageBlock
}

type blockValidation struct {
	refs         blockReferences
	ids          map[string]bool
	anchors      map[string]bool
	rewriteMedia map[string]string
	rewrites     int
	preview      bool
}

// blockStyle selects one of the host-owned presentations for a core block.
// Both members are optional and are checked against blockVariants and
// blockSurfaces, so stored documents can only name styles the host renders.
type blockStyle struct {
	Variant string `json:"variant,omitempty"`
	Surface string `json:"surface,omitempty"`
}

var blockVariants = map[string][]string{
	"core.hero":           {"split", "cover", "centered", "text", "band", "poster", "editorial"},
	"core.markdown":       {"centered", "lede", "columns", "dropcap", "narrow"},
	"core.heading":        {"ruled", "centered", "display", "accent"},
	"core.image":          {"wide", "portrait", "framed", "bleed", "caption-side", "arch"},
	"core.button":         {"centered", "band", "card"},
	"core.call_to_action": {"centered", "band", "card", "ticket", "split"},
	"core.content_list":   {"numbered", "cards", "two-column", "headlines"},
	"core.columns":        {"framed", "tinted", "ruled", "wide-start", "wide-end"},
	"core.form":           {"centered", "band", "card", "ticket"},
	"core.quote":          {"centered", "large", "card", "pull"},
	"core.media_text":     {"media-end", "card", "wide-media"},
	"core.features":       {"cards", "numbered", "compact"},
	"core.products":       {"cards", "compact", "featured"},
	"core.faq":            {"boxed", "ruled"},
	"core.divider":        {"line", "ornament", "space"},
}

var blockSurfaces = []string{"tinted", "outlined", "accent", "inverted"}

func (s blockStyle) valid(kind string) bool {
	return (s.Variant == "" || slices.Contains(blockVariants[kind], s.Variant)) &&
		(s.Surface == "" || slices.Contains(blockSurfaces, s.Surface))
}

type markdownBlock struct {
	Markdown string `json:"markdown"`
	blockStyle
}
type headingBlock struct {
	Text  string `json:"text"`
	Level int    `json:"level"`
	blockStyle
}
type imageBlock struct {
	MediaID string `json:"media_id"`
	Alt     string `json:"alt"`
	Caption string `json:"caption,omitempty"`
	blockStyle
}
type buttonBlock struct {
	Label    string              `json:"label"`
	Href     string              `json:"href,omitempty"`
	Resource *resource.Reference `json:"resource,omitempty"`
	blockStyle
}
type columnsBlock struct {
	Columns [][]pageBlock `json:"columns"`
	blockStyle
}
type heroBlock struct {
	Heading   string      `json:"heading"`
	Eyebrow   string      `json:"eyebrow,omitempty"`
	Text      string      `json:"text,omitempty"`
	MediaID   string      `json:"media_id,omitempty"`
	Alt       string      `json:"alt,omitempty"`
	Primary   *heroAction `json:"primary,omitempty"`
	Secondary *heroAction `json:"secondary,omitempty"`
	blockStyle
}
type heroAction struct {
	Label    string              `json:"label"`
	Href     string              `json:"href,omitempty"`
	Resource *resource.Reference `json:"resource,omitempty"`
}

func (a heroAction) button() buttonBlock {
	return buttonBlock{Label: a.Label, Href: a.Href, Resource: a.Resource}
}

type formBlock struct {
	forms.Reference
	blockStyle
}
type callToActionBlock struct {
	Heading string `json:"heading"`
	Text    string `json:"text,omitempty"`
	buttonBlock
}
type contentListBlock struct {
	Section string `json:"section"`
	Limit   int    `json:"limit"`
	blockStyle
}
type quoteBlock struct {
	Text string `json:"text"`
	Cite string `json:"cite,omitempty"`
	blockStyle
}
type mediaTextBlock struct {
	Heading  string              `json:"heading"`
	Text     string              `json:"text,omitempty"`
	MediaID  string              `json:"media_id"`
	Alt      string              `json:"alt"`
	Label    string              `json:"label,omitempty"`
	Href     string              `json:"href,omitempty"`
	Resource *resource.Reference `json:"resource,omitempty"`
	blockStyle
}
type featureItem struct {
	Title string `json:"title"`
	Text  string `json:"text,omitempty"`
}
type featuresBlock struct {
	Heading string        `json:"heading,omitempty"`
	Items   []featureItem `json:"items"`
	blockStyle
}
type productsBlock struct {
	Heading  string `json:"heading,omitempty"`
	Category string `json:"category,omitempty"`
	Limit    int    `json:"limit"`
	blockStyle
}
type faqItem struct {
	Question string `json:"question"`
	Answer   string `json:"answer"`
}
type faqBlock struct {
	Heading string    `json:"heading,omitempty"`
	Items   []faqItem `json:"items"`
	blockStyle
}
type dividerBlock struct {
	blockStyle
}

var storeCategory = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,63}$`)

func draftBlockReferences(in DraftInput) (blockReferences, error) {
	switch in.BodyFormat {
	case "", MarkdownBodyFormat:
		if len(in.PageBlocks) == 0 {
			return blockReferences{}, nil
		}
	case BlockBodyFormat:
		if in.Kind == "page" && in.Markdown == "" {
			_, refs, err := parsePageBlocks(in.PageBlocks, nil)
			return refs, err
		}
	}
	return blockReferences{}, ErrInvalid
}

func parsePageBlocks(body []byte, remap map[string]string) (pageBlockDocument, blockReferences, error) {
	return decodePageBlocks(body, remap, false)
}

func decodePageBlocks(body []byte, remap map[string]string, preview bool) (pageBlockDocument, blockReferences, error) {
	var doc pageBlockDocument
	if len(body) > MaxPageBlockBytes || !utf8.Valid(body) || !uniqueBlockJSON(json.NewDecoder(bytes.NewReader(body)), 0) ||
		bundle.Decode(body, &doc) != nil || doc.Version != 1 || doc.Blocks == nil {
		return doc, blockReferences{}, ErrInvalid
	}
	doc.head = doc.Code.compile()
	if !preview && len(doc.head.Issues) > 0 {
		return doc, blockReferences{}, typeIssue("page_blocks.code", doc.head.Issues[0])
	}
	w := blockValidation{
		refs:         blockReferences{media: map[string]bool{}, images: map[string]bool{}},
		ids:          map[string]bool{},
		anchors:      map[string]bool{},
		rewriteMedia: remap,
		preview:      preview,
	}
	if !doc.Theme.valid() {
		return doc, blockReferences{}, ErrInvalid
	}
	if err := w.walk(doc.Blocks, 1); err != nil {
		return doc, blockReferences{}, err
	}
	return doc, w.refs, nil
}

// Keep ambiguous member names and unbounded nesting out of stored documents.
// The typed decoders check the allowed members and their values separately.
func uniqueBlockJSON(decoder *json.Decoder, depth int) bool {
	if depth > maxBlockJSONDepth {
		return false
	}
	token, err := decoder.Token()
	if err != nil || token == nil {
		return false
	}
	if token != json.Delim('{') && token != json.Delim('[') {
		return true
	}
	var seen map[string]bool
	if token == json.Delim('{') {
		seen = map[string]bool{}
	}
	for decoder.More() {
		if seen != nil {
			member, err := decoder.Token()
			name, ok := member.(string)
			if err != nil || !ok || name != strings.ToLower(name) || seen[name] {
				return false
			}
			seen[name] = true
		}
		if !uniqueBlockJSON(decoder, depth+1) {
			return false
		}
	}
	_, err = decoder.Token()
	return err == nil
}

// ValidatePageBlocks checks the schema of a stored block artifact independently of SQLite.
func ValidatePageBlocks(body []byte) error {
	_, _, err := parsePageBlocks(body, nil)
	return err
}

// RemapPageBlockMedia imports a document while preserving its block IDs and order.
// Only managed media references change when the destination assigns new media IDs.
func RemapPageBlockMedia(body []byte, ids map[string]string) (json.RawMessage, error) {
	if len(ids) == 0 {
		return body, ValidatePageBlocks(body)
	}
	doc, refs, err := parsePageBlocks(body, ids)
	if err != nil {
		return nil, err
	}
	if len(refs.media) == 0 {
		return body, nil
	}
	return encodeBlockJSON(doc)
}

func encodeBlockJSON(value any) (json.RawMessage, error) {
	var output bytes.Buffer
	encoder := json.NewEncoder(&output)
	encoder.SetEscapeHTML(false)
	if err := encoder.Encode(value); err != nil {
		return nil, err
	}
	return bytes.TrimSuffix(output.Bytes(), []byte{'\n'}), nil
}

func (w *blockValidation) walk(blocks []pageBlock, depth int) error {
	if depth > maxBlockDepth || len(blocks) > maxPageBlocks-len(w.ids) {
		return ErrInvalid
	}
	for i := range blocks {
		b := &blocks[i]
		props := bytes.TrimSpace(b.Properties)
		if b.Version < 1 || b.Version > 65535 || !blockType.MatchString(b.Type) || !blockID.MatchString(b.ID) || w.ids[b.ID] || len(w.ids) == maxPageBlocks ||
			len(props) == 0 || props[0] != '{' {
			return ErrInvalid
		}
		w.ids[b.ID] = true
		if !b.Advanced.valid(w.anchors) {
			if !w.preview {
				return typeIssue("page_blocks.advanced", "pageBlocks.invalidAdvanced")
			}
			b.Advanced = nil
		}
		if err := w.design(b.Design); err != nil {
			if !w.preview {
				return typeIssue("page_blocks.design", "pageBlocks.invalidDesign")
			}
			b.Design = nil
		}
		if b.Version != 1 || !knownPageBlock(b.Type) {
			if b.Version >= 2 && !strings.HasPrefix(b.Type, "core.") {
				updated, err := w.pluginValue(b.Properties, b.ID)
				if err != nil {
					if w.preview {
						b.incomplete = true
						continue
					}
					return ErrInvalid
				}
				if updated != nil {
					b.Properties = updated
					w.rewrites++
				}
			}
			w.refs.extensionBlocks = append(w.refs.extensionBlocks, *b)
			continue
		}
		var style blockStyle
		if json.Unmarshal(props, &style) != nil || !style.valid(b.Type) {
			return ErrInvalid
		}
		if b.Type == "core.form" {
			var form formBlock
			if bundle.Decode(props, &form) != nil || !form.Valid() {
				if w.preview {
					b.incomplete = true
					continue
				}
				return ErrInvalid
			}
			if w.refs.forms == nil {
				w.refs.forms = map[string]forms.Reference{}
			}
			w.refs.forms[b.ID] = form.Reference
			continue
		}
		updated, err := w.properties(b.Type, b.ID, props, depth)
		if err != nil {
			if w.preview && b.Type != "core.columns" {
				b.incomplete = true
				continue
			}
			return err
		}
		if updated != nil {
			b.Properties = updated
			w.rewrites++
		}
	}
	return nil
}

func knownPageBlock(kind string) bool {
	switch kind {
	case "core.form", "core.markdown", "core.heading", "core.image", "core.button", "core.columns", "core.hero", "core.call_to_action", "core.content_list",
		"core.quote", "core.media_text", "core.features", "core.products", "core.faq", "core.divider":
		return true
	}
	return false
}

func (w *blockValidation) properties(kind, id string, raw []byte, depth int) (json.RawMessage, error) {
	switch kind {
	case "core.markdown":
		var p markdownBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Markdown, 64<<10, false) || len(p.Markdown) > 64<<10 {
			return nil, ErrInvalid
		}
		rewritten, err := w.markdown(p.Markdown)
		if err != nil {
			return nil, err
		}
		return replaceBlockString(raw, "markdown", p.Markdown, rewritten)
	case "core.heading":
		var p headingBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Text, 200, false) || p.Level < 2 || p.Level > 6 {
			return nil, ErrInvalid
		}
		return nil, nil
	case "core.image":
		var p imageBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Alt, 400, false) || !strOK(p.Caption, 500, true) {
			return nil, ErrInvalid
		}
		id, err := w.reference(p.MediaID, true)
		if err != nil {
			return nil, err
		}
		return replaceBlockString(raw, "media_id", p.MediaID, id)
	case "core.button":
		var p buttonBlock
		if bundle.Decode(raw, &p) != nil {
			return nil, ErrInvalid
		}
		return w.button(id, raw, p)
	case "core.columns":
		var p columnsBlock
		if bundle.Decode(raw, &p) != nil || len(p.Columns) < 2 || len(p.Columns) > 3 {
			return nil, ErrInvalid
		}
		before := w.rewrites
		for _, column := range p.Columns {
			if column == nil {
				return nil, ErrInvalid
			}
			if err := w.walk(column, depth+1); err != nil {
				return nil, err
			}
		}
		if before != w.rewrites {
			return encodeBlockJSON(p)
		}
		return nil, nil
	case "core.hero":
		return w.hero(id, raw)
	case "core.call_to_action":
		var p callToActionBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Heading, 200, false) || !strOK(p.Text, 1000, true) {
			return nil, ErrInvalid
		}
		if w.preview && p.Label == "" && p.Href == "" && p.Resource == nil {
			return nil, nil
		}
		return w.button(id, raw, p.buttonBlock)
	case "core.content_list":
		var p contentListBlock
		if bundle.Decode(raw, &p) != nil || p.Limit < 1 || p.Limit > 12 {
			return nil, ErrInvalid
		}
		switch p.Section {
		case "writing", "pages", "learning", "docs":
			return nil, nil
		}
	case "core.quote":
		var p quoteBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Text, 1000, false) || !strOK(p.Cite, 200, true) {
			return nil, ErrInvalid
		}
		return nil, nil
	case "core.media_text":
		var p mediaTextBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Heading, 200, false) || !strOK(p.Text, 2000, true) || !strOK(p.Alt, 400, w.preview) {
			return nil, ErrInvalid
		}
		updated, err := w.optionalButton(id, raw, buttonBlock{Label: p.Label, Href: p.Href, Resource: p.Resource})
		if err != nil {
			return nil, err
		}
		if updated != nil {
			raw = updated
		}
		if w.preview && p.MediaID == "" {
			return updated, nil
		}
		media, err := w.reference(p.MediaID, true)
		if err != nil {
			return nil, err
		}
		if out, err := replaceBlockString(raw, "media_id", p.MediaID, media); out != nil || err != nil {
			return out, err
		}
		return updated, nil
	case "core.features":
		var p featuresBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Heading, 200, true) || len(p.Items) < 1 || len(p.Items) > 12 {
			return nil, ErrInvalid
		}
		for _, item := range p.Items {
			if !strOK(item.Title, 120, false) || !strOK(item.Text, 500, true) {
				return nil, ErrInvalid
			}
		}
		return nil, nil
	case "core.products":
		var p productsBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Heading, 200, true) || p.Limit < 1 || p.Limit > 12 ||
			(p.Category != "" && !storeCategory.MatchString(p.Category)) {
			return nil, ErrInvalid
		}
		return nil, nil
	case "core.faq":
		var p faqBlock
		if bundle.Decode(raw, &p) != nil || !strOK(p.Heading, 200, true) || len(p.Items) < 1 || len(p.Items) > 30 {
			return nil, ErrInvalid
		}
		for _, item := range p.Items {
			if !strOK(item.Question, 200, false) || !strOK(item.Answer, 2000, false) {
				return nil, ErrInvalid
			}
		}
		return nil, nil
	case "core.divider":
		var p dividerBlock
		if bundle.Decode(raw, &p) != nil {
			return nil, ErrInvalid
		}
		return nil, nil
	}
	return nil, ErrInvalid
}

func (w *blockValidation) hero(id string, raw []byte) (json.RawMessage, error) {
	var p heroBlock
	if bundle.Decode(raw, &p) != nil || !strOK(p.Heading, 200, false) || !strOK(p.Eyebrow, 80, true) || !strOK(p.Text, 1000, true) {
		return nil, ErrInvalid
	}
	changed := false
	if p.MediaID != "" || (!w.preview && p.Alt != "") {
		if !strOK(p.Alt, 400, w.preview) {
			return nil, ErrInvalid
		}
		mediaID, err := w.reference(p.MediaID, true)
		if err != nil {
			return nil, err
		}
		changed = p.MediaID != mediaID
		p.MediaID = mediaID
	}
	for _, action := range []struct {
		name  string
		value **heroAction
	}{{"primary", &p.Primary}, {"secondary", &p.Secondary}} {
		button := *action.value
		if button == nil {
			continue
		}
		encoded, err := encodeBlockJSON(button)
		if err != nil {
			return nil, err
		}
		updated, err := w.button(id+"/"+action.name, encoded, button.button())
		if err != nil {
			if !w.preview {
				return nil, err
			}
			*action.value = nil
			changed = true
		} else if updated != nil {
			if err := json.Unmarshal(updated, button); err != nil {
				return nil, err
			}
			changed = true
		}
	}
	if changed {
		return encodeBlockJSON(p)
	}
	return nil, nil
}

// optionalButton accepts a block without a link, or a complete button link.
func (w *blockValidation) optionalButton(id string, raw []byte, p buttonBlock) (json.RawMessage, error) {
	if p.Label == "" && p.Href == "" && p.Resource == nil {
		return nil, nil
	}
	return w.button(id, raw, p)
}

func (w *blockValidation) markdown(body string) (string, error) {
	source := []byte(body)
	edits := map[*byte]string{}
	err := walkMarkdownReferences(source, func(id string, destination []byte) error {
		next, err := w.reference(id, false)
		if err == nil && next != id {
			edits[&destination[0]] = "/media/" + next
		}
		return err
	})
	if err != nil || len(edits) == 0 {
		return body, err
	}
	// Goldmark supplies canonical destinations as slices of the parsed source.
	// Match their starts so identical text in prose and code stays intact.
	for i := range source {
		if replacement, ok := edits[&source[i]]; ok {
			copy(source[i:], replacement)
			delete(edits, &source[i])
		}
	}
	if len(edits) != 0 {
		return "", ErrInvalid
	}
	return string(source), nil
}

func replaceBlockString(raw []byte, key, original, updated string) (json.RawMessage, error) {
	if original == updated {
		return nil, nil
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(raw, &fields); err != nil {
		return nil, err
	}
	value, err := encodeBlockJSON(updated)
	if err != nil {
		return nil, err
	}
	fields[key] = value
	return encodeBlockJSON(fields)
}

func (w *blockValidation) reference(id string, image bool) (string, error) {
	if !media.ID.MatchString(id) {
		return "", ErrInvalid
	}
	if w.rewriteMedia != nil {
		id = w.rewriteMedia[id]
		if !media.ID.MatchString(id) {
			return "", ErrInvalid
		}
	}
	w.refs.media[id] = true
	if image {
		w.refs.images[id] = true
	}
	return id, nil
}

func (w *blockValidation) button(id string, raw []byte, p buttonBlock) (json.RawMessage, error) {
	if !strOK(p.Label, 80, false) {
		return nil, ErrInvalid
	}
	if p.Resource != nil {
		if p.Href != "" || !p.Resource.Valid() {
			return nil, ErrInvalid
		}
		if w.refs.resources == nil {
			w.refs.resources = map[string]resource.Reference{}
		}
		w.refs.resources[id] = *p.Resource
		return nil, nil
	}
	if !strOK(p.Href, 2048, false) {
		return nil, ErrInvalid
	}
	if _, ok := render.SafeLink(p.Href); !ok {
		return nil, ErrInvalid
	}
	target, err := url.Parse(p.Href)
	if err != nil {
		return nil, ErrInvalid
	}
	if target.Scheme == "" && target.Host == "" && strings.HasPrefix(target.Path, "/media/") {
		id, err := w.reference(strings.TrimPrefix(target.Path, "/media/"), false)
		if err != nil || target.RawQuery != "" || target.ForceQuery || target.Fragment != "" || target.RawPath != "" {
			return nil, ErrInvalid
		}
		return replaceBlockString(raw, "href", p.Href, "/media/"+id)
	}
	return nil, nil
}
