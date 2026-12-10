package content

import (
	"html/template"
	"io"
	"regexp"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/theme"
	"golang.org/x/net/html"
)

type pageCode struct {
	Head       string `json:"head,omitempty"`
	CSS        string `json:"css,omitempty"`
	JavaScript string `json:"javascript,omitempty"`
}

type blockAdvanced struct {
	Anchor  string   `json:"anchor,omitempty"`
	Classes []string `json:"classes,omitempty"`
	Hidden  []string `json:"hidden,omitempty"`
}

type PageMeta struct{ Name, Content string }

type PageCodeHead struct {
	CSS template.CSS
	// DesignCSS is written by the host from validated design choices.
	DesignCSS template.CSS
	Meta      []PageMeta
	Issues    []string
}

var blockStyleName = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,47}$`)

func (code *pageCode) compile() PageCodeHead {
	var result PageCodeHead
	if code == nil {
		return result
	}
	meta, valid := parsePageMeta(code.Head)
	if valid {
		result.Meta = meta
	} else {
		result.Issues = append(result.Issues, "pageBlocks.invalidHead")
	}
	css, err := theme.CompilePageCSS(code.CSS)
	if err == nil {
		result.CSS = template.CSS(css)
	} else {
		result.Issues = append(result.Issues, "pageBlocks.invalidCSS")
	}
	if len(code.JavaScript) > 16<<10 {
		result.Issues = append(result.Issues, "pageBlocks.invalidJavaScript")
	}
	return result
}

func parsePageMeta(source string) ([]PageMeta, bool) {
	if len(source) > 4<<10 {
		return nil, false
	}
	var result []PageMeta
	seen := map[string]bool{}
	tokenizer := html.NewTokenizer(strings.NewReader(source))
	for {
		switch tokenizer.Next() {
		case html.ErrorToken:
			// Unfinished tags can reach EOF without yielding a token.
			return result, tokenizer.Err() == io.EOF && len(tokenizer.Raw()) == 0
		case html.TextToken:
			if strings.TrimSpace(string(tokenizer.Text())) != "" {
				return nil, false
			}
		case html.StartTagToken, html.SelfClosingTagToken:
			token := tokenizer.Token()
			if token.Data != "meta" || len(token.Attr) != 2 || len(result) == 12 {
				return nil, false
			}
			var meta PageMeta
			for _, attr := range token.Attr {
				switch attr.Key {
				case "name":
					meta.Name = strings.ToLower(attr.Val)
				case "content":
					meta.Content = attr.Val
				default:
					return nil, false
				}
			}
			switch meta.Name {
			case "charset", "viewport", "description", "robots", "csp-nonce", "referrer", "color-scheme":
				return nil, false
			}
			if !blockStyleName.MatchString(meta.Name) || meta.Content == "" || len(meta.Content) > 400 || seen[meta.Name] {
				return nil, false
			}
			seen[meta.Name] = true
			result = append(result, meta)
		default:
			return nil, false
		}
	}
}

func (a *blockAdvanced) valid(anchors map[string]bool) bool {
	if a == nil {
		return true
	}
	if len(a.Classes) > 8 || len(a.Hidden) > 3 ||
		a.Anchor != "" && (!blockStyleName.MatchString(a.Anchor) || anchors[a.Anchor]) {
		return false
	}
	seen := map[string]bool{}
	for _, class := range a.Classes {
		if !blockStyleName.MatchString(class) || seen[class] {
			return false
		}
		seen[class] = true
	}
	for _, device := range a.Hidden {
		if (device != "desktop" && device != "tablet" && device != "phone") || seen["."+device] {
			return false
		}
		seen["."+device] = true
	}
	if a.Anchor != "" {
		anchors[a.Anchor] = true
	}
	return true
}
