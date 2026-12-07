package extension

import (
	"bytes"
	"encoding/json"
	"maps"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const (
	MaxSchemaBlockBytes = 256 << 10
	maxSchemaNodes      = 100
	maxSchemaDepth      = 3
)

// BlockSchema contains only host vocabulary. Field names are local to their
// group. A layout inside a repeated list sees the fields of one entry.
type BlockSchema struct {
	Group      string           `json:"group"`
	Icon       string           `json:"icon"`
	Fields     []BlockField     `json:"fields"`
	Layout     BlockLayout      `json:"layout"`
	Migrations []BlockMigration `json:"migrations,omitempty"`
}

type BlockField struct {
	Key       string        `json:"key"`
	Type      string        `json:"type"`
	Label     LocalizedText `json:"label"`
	Required  bool          `json:"required,omitempty"`
	MaxLength int           `json:"max_length,omitempty"`
	Min       *int          `json:"min,omitempty"`
	Max       *int          `json:"max,omitempty"`
	Choices   []BlockChoice `json:"choices,omitempty"`
	MaxItems  int           `json:"max_items,omitempty"`
	Fields    []BlockField  `json:"fields,omitempty"`
}

type BlockChoice struct {
	Value string        `json:"value"`
	Label LocalizedText `json:"label"`
}

type BlockLayout struct {
	Kind     string        `json:"kind"`
	Field    string        `json:"field,omitempty"`
	Label    string        `json:"label,omitempty"`
	When     string        `json:"when,omitempty"`
	Variant  string        `json:"variant,omitempty"`
	Surface  string        `json:"surface,omitempty"`
	Children []BlockLayout `json:"children,omitempty"`
}

type BlockMigration struct {
	From    int                        `json:"from"`
	Rename  map[string]string          `json:"rename,omitempty"`
	Default map[string]json.RawMessage `json:"default,omitempty"`
	Drop    []string                   `json:"drop,omitempty"`
}

func fieldIndex(fields []BlockField) map[string]BlockField {
	index := make(map[string]BlockField, len(fields))
	for _, field := range fields {
		index[field.Key] = field
	}
	return index
}

func validBlockFields(fields []BlockField, depth int) bool {
	if depth > maxSchemaDepth || len(fields) == 0 || len(fields) > 24 || len(fieldIndex(fields)) != len(fields) {
		return false
	}
	for _, f := range fields {
		if !BlockNamespace.MatchString(f.Key) || !validLocalized(f.Label, 80) {
			return false
		}
		if (f.Type != "text" && f.Type != "long_text" && f.Type != "markdown" && f.MaxLength != 0) ||
			(f.Type != "number" && (f.Min != nil || f.Max != nil)) ||
			(f.Type != "choice" && f.Choices != nil) ||
			(f.Type != "group" && (f.Fields != nil || f.MaxItems != 0)) {
			return false
		}
		switch f.Type {
		case "text", "long_text", "markdown":
			if f.MaxLength < 1 || f.MaxLength > 32_000 || f.Type == "text" && f.MaxLength > 2_000 {
				return false
			}
		case "number":
			if f.Min == nil || f.Max == nil || *f.Min > *f.Max || *f.Min < -1_000_000 || *f.Max > 1_000_000 {
				return false
			}
		case "choice":
			if len(f.Choices) == 0 || len(f.Choices) > 24 {
				return false
			}
			seen := map[string]bool{}
			for _, choice := range f.Choices {
				if !BlockNamespace.MatchString(choice.Value) || seen[choice.Value] || !validLocalized(choice.Label, 80) {
					return false
				}
				seen[choice.Value] = true
			}
		case "group":
			if f.MaxItems < 1 || f.MaxItems > 12 || !validBlockFields(f.Fields, depth+1) {
				return false
			}
		case "image", "link", "boolean", "section", "category", "form":
		default:
			return false
		}
	}
	return true
}

func (n BlockLayout) valid(fields map[string]BlockField, depth, copies int, count *int) bool {
	*count += copies
	if depth > maxSchemaDepth || *count > maxSchemaNodes ||
		n.When != "" && fields[n.When].Type != "boolean" ||
		n.Variant != "" && !slices.Contains([]string{"centered", "compact", "cards"}, n.Variant) ||
		n.Surface != "" && !slices.Contains([]string{"tinted", "outlined", "accent", "inverted"}, n.Surface) {
		return false
	}
	f := fields[n.Field]
	isText := func(f BlockField) bool { return f.Type == "text" || f.Type == "long_text" }
	leaf := len(n.Children) == 0
	if n.Kind != "button" && n.Label != "" {
		return false
	}
	switch n.Kind {
	case "stack", "grid":
		if n.Field != "" || leaf {
			return false
		}
	case "details":
		if !isText(f) || leaf {
			return false
		}
	case "list":
		if f.Type == "section" || f.Type == "category" {
			return leaf
		}
		if f.Type != "group" || leaf {
			return false
		}
		fields = fieldIndex(f.Fields)
		copies *= f.MaxItems
	case "heading":
		return leaf && isText(f)
	case "text":
		return leaf && (isText(f) || f.Type == "number" || f.Type == "choice")
	case "media":
		return leaf && f.Type == "image"
	case "markdown", "form":
		return leaf && f.Type == n.Kind
	case "button":
		return leaf && f.Type == "link" && isText(fields[n.Label])
	default:
		return false
	}
	for _, child := range n.Children {
		if !child.valid(fields, depth+1, copies, count) {
			return false
		}
	}
	return true
}

func (s *BlockSchema) valid(version int) bool {
	if s == nil || !slices.Contains([]string{"showcase", "text", "media", "content", "engage", "structure"}, s.Group) ||
		!slices.Contains([]string{"layout", "article", "image", "ul", "forms", "sparkle", "quote", "link"}, s.Icon) ||
		!validBlockFields(s.Fields, 1) {
		return false
	}
	index := fieldIndex(s.Fields)
	if !s.Layout.valid(index, 1, 1, new(int)) || len(s.Migrations) > 16 {
		return false
	}
	seen := map[int]bool{}
	for _, m := range s.Migrations {
		if m.From < 1 || m.From >= version || seen[m.From] || !m.valid(index) {
			return false
		}
		seen[m.From] = true
	}
	return true
}

func (m BlockMigration) valid(fields map[string]BlockField) bool {
	if len(m.Rename)+len(m.Default)+len(m.Drop) == 0 || len(m.Rename)+len(m.Default)+len(m.Drop) > 32 {
		return false
	}
	dest := map[string]bool{}
	sources := maps.Clone(m.Rename)
	for from, to := range m.Rename {
		if !BlockNamespace.MatchString(from) || from == to || fields[to].Key == "" || dest[to] || sources[to] != "" {
			return false
		}
		dest[to] = true
	}
	dropped := map[string]bool{}
	for _, key := range m.Drop {
		if !BlockNamespace.MatchString(key) || dest[key] || m.Rename[key] != "" || dropped[key] {
			return false
		}
		dropped[key] = true
	}
	for key, raw := range m.Default {
		if f, ok := fields[key]; !ok || dropped[key] || !f.validValue(raw) {
			return false
		}
	}
	return true
}

// Properties checks declared keys and returns an object for the host renderer.
// Managed references are checked by the content service with the same rules as core blocks.
func (s *BlockSchema) Properties(raw json.RawMessage) (map[string]json.RawMessage, bool) {
	if len(raw) > MaxSchemaBlockBytes {
		return nil, false
	}
	return blockValues(s.Fields, raw)
}

func blockValues(fields []BlockField, raw json.RawMessage) (map[string]json.RawMessage, bool) {
	var values map[string]json.RawMessage
	if json.Unmarshal(raw, &values) != nil || values == nil {
		return nil, false
	}
	for _, field := range fields {
		value, exists := values[field.Key]
		if !exists && field.Required || exists && !field.validValue(value) {
			return nil, false
		}
	}
	for key := range values {
		if !slices.ContainsFunc(fields, func(field BlockField) bool { return field.Key == key }) {
			return nil, false
		}
	}
	return values, true
}

func (f BlockField) validValue(value json.RawMessage) bool {
	if bytes.Equal(bytes.TrimSpace(value), []byte("null")) {
		return false
	}
	switch f.Type {
	case "number":
		var n int
		return json.Unmarshal(value, &n) == nil && n >= *f.Min && n <= *f.Max
	case "boolean":
		var flag bool
		return json.Unmarshal(value, &flag) == nil
	case "group":
		var entries []json.RawMessage
		if json.Unmarshal(value, &entries) != nil || len(entries) > f.MaxItems || f.Required && len(entries) == 0 {
			return false
		}
		for _, entry := range entries {
			if _, ok := blockValues(f.Fields, entry); !ok {
				return false
			}
		}
		return true
	case "image", "link", "markdown", "form":
		var tag struct {
			Type string `json:"$type"`
		}
		if json.Unmarshal(value, &tag) != nil || tag.Type != f.Type {
			return false
		}
		if f.Type != "markdown" {
			return true
		}
		var v struct {
			Text *string `json:"text"`
		}
		return json.Unmarshal(value, &v) == nil && v.Text != nil && f.validText(*v.Text)
	}
	var str string
	if json.Unmarshal(value, &str) != nil {
		return false
	}
	switch f.Type {
	case "text", "long_text":
		return f.validText(str)
	case "choice":
		return slices.ContainsFunc(f.Choices, func(choice BlockChoice) bool { return choice.Value == str })
	case "section":
		return slices.Contains([]string{"writing", "pages", "learning", "docs"}, str)
	case "category":
		return len(str) <= 64 && strings.IndexFunc(str, func(r rune) bool {
			return !(r >= 'a' && r <= 'z' || r >= '0' && r <= '9' || r == '-' || r == '_')
		}) < 0 && (str == "" && !f.Required || str != "" && str[0] != '-' && str[0] != '_')
	}
	return false
}

func (f BlockField) validText(s string) bool {
	return utf8.RuneCountInString(s) <= f.MaxLength && (!f.Required || strings.TrimSpace(s) != "") &&
		!strings.ContainsFunc(s, func(r rune) bool {
			return unicode.IsControl(r) && (f.Type == "text" || r != '\n' && r != '\r' && r != '\t')
		})
}

// Migrate applies a declared, direct upgrade to a new draft only.
func (s *BlockSchema) Migrate(from int, raw json.RawMessage) (json.RawMessage, bool) {
	for _, m := range s.Migrations {
		if m.From != from {
			continue
		}
		var values map[string]json.RawMessage
		if json.Unmarshal(raw, &values) != nil || values == nil {
			return nil, true
		}
		for old, key := range m.Rename {
			if value, exists := values[old]; exists {
				if _, conflict := values[key]; conflict {
					return nil, true
				}
				values[key] = value
				delete(values, old)
			}
		}
		for _, key := range m.Drop {
			delete(values, key)
		}
		for key, value := range m.Default {
			if _, exists := values[key]; !exists {
				values[key] = value
			}
		}
		out, _ := json.Marshal(values)
		return out, true
	}
	return raw, false
}
