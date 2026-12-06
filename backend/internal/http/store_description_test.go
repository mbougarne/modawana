package httpserver

import (
	"strings"
	"testing"
)

func TestStoreDescriptionFallsBackToPlainText(t *testing.T) {
	html, text := storeDescription("**Signed** print\n\n- A3", "en")
	if !strings.Contains(string(html), "<strong>Signed</strong>") || text != "Signed print A3" {
		t.Fatal("markdown description", html, text)
	}
	html, text = storeDescription("<script>alert(1)</script> *print*", "en")
	if html != "" || text != "<script>alert(1)</script> *print*" {
		t.Fatal("raw HTML must stay plain text for the template to escape", html, text)
	}
	if summary := storeSummary("First *line*\nstill first\n\nSecond", "fr"); summary != "First line still first" {
		t.Fatal("summary", summary)
	}
}
