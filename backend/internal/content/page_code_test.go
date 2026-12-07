package content

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestPageCodeAndAdvancedValidation(t *testing.T) {
	blocks := json.RawMessage(`[{"id":"hero","type":"core.heading","version":1,"properties":{"text":"Example","level":2},"advanced":{"anchor":"intro","classes":["brand"],"hidden":["tablet"]}}]`)
	body, err := json.Marshal(map[string]any{
		"version": 1,
		"blocks":  blocks,
		"code": pageCode{
			Head:       `<meta name="author" content="A &amp; B">`,
			CSS:        "#block-intro, .page-class-brand h2 { color: rgb(1, 2, 3); }",
			JavaScript: `console.log("only in the sandbox");`,
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	doc, _, err := parsePageBlocks(body, nil)
	if err != nil {
		t.Fatal(err)
	}
	if len(doc.head.Meta) != 1 || doc.head.Meta[0].Content != "A & B" ||
		!strings.Contains(string(doc.head.CSS), "[data-page-block-content] #block-intro,[data-page-block-content] .page-class-brand h2") {
		t.Fatalf("unexpected compiled head: %+v", doc.head)
	}
	for _, input := range []pageCode{
		{Head: `<meta http-equiv="refresh" content="0; url=https://example.test/">`},
		{Head: `<meta name="robots" content="index">`},
		{Head: `<meta name="author" content="A"><meta name="AUTHOR" content="B">`},
		{Head: `<meta name="author"`},
		{Head: `<link rel="stylesheet" href="https://example.test"> `},
		{CSS: `@import "https://example.test";`},
		{CSS: `h2 {font-family:url(https://example.test)}`},
		{CSS: `h2 {color:red}</style><script>{color:red}`},
		{JavaScript: strings.Repeat("a", 16<<10+1)},
	} {
		bytes, err := json.Marshal(map[string]any{"version": 1, "blocks": blocks, "code": input})
		if err != nil {
			t.Fatal(err)
		}
		if err := ValidatePageBlocks(bytes); err == nil {
			t.Errorf("invalid code was accepted: %.100s", bytes)
		}
		preview, _, err := decodePageBlocks(bytes, nil, true)
		if err != nil || len(preview.head.Issues) != 1 || preview.head.CSS != "" || len(preview.head.Meta) != 0 {
			t.Errorf("preview should omit invalid code: %+v %v", preview.head, err)
		}
	}
	duplicate := strings.ReplaceAll(string(body), string(blocks), "["+
		string(blocks[1:len(blocks)-1])+","+strings.Replace(string(blocks[1:len(blocks)-1]), `"id":"hero"`, `"id":"another"`, 1)+"]")
	if err := ValidatePageBlocks([]byte(duplicate)); err == nil {
		t.Error("duplicate anchors were accepted")
	}
}
