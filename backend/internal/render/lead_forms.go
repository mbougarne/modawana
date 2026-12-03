package render

import (
	"bytes"
	"regexp"
	"strconv"

	"github.com/mbougarne/modawana/backend/internal/forms"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/text"
)

var leadFormMarker = regexp.MustCompile(`^\{\{lead-form ([a-z][a-z0-9_-]{0,63}) ([1-9][0-9]{0,18})\}\}$`)

const MaxLeadForms = 16

func leadPlacement(node ast.Node, source []byte) (string, forms.Reference, bool) {
	if node.Kind() != ast.KindParagraph || node.Parent().Kind() != ast.KindDocument || node.Lines().Len() != 1 {
		return "", forms.Reference{}, false
	}
	line := node.Lines().At(0)
	match := leadFormMarker.FindSubmatch(bytes.TrimSpace(line.Value(source)))
	if match == nil {
		return "", forms.Reference{}, false
	}
	version, err := strconv.ParseInt(string(match[2]), 10, 64)
	ref := forms.Reference{Key: string(match[1]), Version: version}
	return "markdown-" + strconv.Itoa(line.Start), ref, err == nil
}

// LeadForms uses the same paragraph boundaries as the public renderer.
// Markers in code, lists, quotes and multiline prose are literal text.
func LeadForms(markdown []byte) map[string]forms.Reference {
	if !bytes.Contains(markdown, []byte("{{lead-form ")) {
		return nil
	}
	doc := newMarkdown(Options{}).Parser().Parse(text.NewReader(markdown))
	out := map[string]forms.Reference{}
	for n := doc.FirstChild(); n != nil; n = n.NextSibling() {
		if id, ref, ok := leadPlacement(n, markdown); ok {
			out[id] = ref
			if len(out) > MaxLeadForms {
				break
			}
		}
	}
	return out
}
