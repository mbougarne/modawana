package publisher

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/content"
)

func TestScheduledLessonReceiptAndRecovery(t *testing.T) {
	ctx := context.Background()
	dir := t.TempDir()
	if err := os.Chmod(dir, 0700); err != nil {
		t.Fatal(err)
	}
	zero := int64(0)
	in := Delivery{
		Key: "curriculum-001", Locale: "en", SourceRevision: "source-1",
		NotionParent: strings.Repeat("c", 32),
		Draft: content.DraftInput{
			ExpectedVersion: &zero, Kind: "lesson", SourceLocale: "en", CollectionKey: "course",
			Title: "Saved lesson", Markdown: "private manuscript",
		},
	}
	if err := saveRunnerJSON(filepath.Join(dir, generationFile(in.Key)), generationRecord{Manifest: &in}); err != nil {
		t.Fatal(err)
	}
	blogWrites, notionCreates, notionRequests := 0, 0, 0
	revoked := false
	revision, pageID := strings.Repeat("a", 32), strings.Repeat("b", 32)
	blog := newTestServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet && r.URL.Path == "/api/v1/publisher/session" {
			if revoked {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{"authorized":true}`))
			return
		}
		blogWrites++
		if r.Method != "PUT" || r.Header.Get("Idempotency-Key") == "" {
			t.Error("expected an idempotent draft write")
		}
		_ = json.NewEncoder(w).Encode(content.Result{RevisionID: revision, Version: 1})
	}))
	client, err := New(blog.URL, "blog-test-token", nil)
	if err != nil {
		t.Fatal(err)
	}
	client.HTTP.Transport = blog
	existingPage := false
	marker := "Delivery key: curriculum-001/en; source revision: source-1; payload: " + fingerprint(in.Draft)
	notionServer := newTestServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		notionRequests++
		if r.Method == "POST" {
			notionCreates++
			w.WriteHeader(http.StatusGatewayTimeout)
			return
		}
		if strings.HasSuffix(r.URL.Path, "/markdown") {
			_ = json.NewEncoder(w).Encode(map[string]any{"markdown": marker + "\n\n" + in.Draft.Markdown, "truncated": false})
			return
		}
		rows := []any{}
		if existingPage {
			rows = append(rows, map[string]any{
				"id": pageID, "type": "child_page",
				"child_page": map[string]string{"title": "Saved lesson [curriculum-001/en]"},
			})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"results": rows, "has_more": false})
	}))
	notion := NewNotion("notion-test-token")
	notion.Base, notion.HTTP.Transport = notionServer.URL, notionServer

	receipt := func() LessonDeliveryReceipt {
		t.Helper()
		result, err := LessonReceipts(ctx, dir, blog.URL, "")
		if err != nil || !result.Configured || len(result.Items) != 1 || result.NextCursor != "" {
			t.Fatalf("expected one receipt, got %+v, %v", result, err)
		}
		return result.Items[0]
	}
	resume := func(revision string) error {
		t.Helper()
		_, err := ResumeScheduled(ctx, client, notion, dir, in.Key, in.Locale, revision)
		return err
	}
	if first := receipt(); first.Recovery != "wait" || first.Blog.Status != "pending" || first.Notion.Status != "pending" {
		t.Fatal(first)
	}
	if err := resume(in.SourceRevision); err == nil || blogWrites != 0 || notionCreates != 0 {
		t.Fatal("resume must require an existing checkpoint", err)
	}
	if _, err := Deliver(ctx, client, notion, dir, in); err == nil {
		t.Fatal("uncertain Notion delivery must report an unfinished run")
	}
	first := receipt()
	if first.SourceRevision != in.SourceRevision || first.Review != "owner" || first.Recovery != "reconcile" ||
		first.Blog.Outcome != "draft_saved" || first.Blog.ID != revision || first.Blog.Version != 1 || first.Blog.ConfirmedAt == "" ||
		first.Notion.Status != "uncertain" || first.Notion.Outcome != "" {
		t.Fatalf("incorrect split outcome: %+v", first)
	}
	if err := resume("different-source"); err == nil {
		t.Fatal("unexpectedly resumed another source revision")
	}
	if err := resume(in.SourceRevision); err == nil || notionCreates != 1 || blogWrites != 1 {
		t.Fatal("an absent page must leave delivery uncertain without repeating either write", err, notionCreates, blogWrites)
	}
	existingPage = true
	revoked = true
	before := notionRequests
	if err := resume(in.SourceRevision); err == nil || notionRequests != before || receipt() != first {
		t.Fatal("revoked grant resumed an uncertain delivery or changed its receipt", err)
	}
	revoked = false
	if err := resume(in.SourceRevision); err != nil || notionCreates != 1 || blogWrites != 1 {
		t.Fatal("matching Notion page should reconcile without another write", err, notionCreates, blogWrites)
	}
	confirmed := receipt()
	if confirmed.Recovery != "complete" || confirmed.Blog != first.Blog || confirmed.Notion.Outcome != "page_confirmed" ||
		confirmed.Notion.ID != pageID || confirmed.Notion.URL != "https://www.notion.so/"+pageID || confirmed.Notion.ConfirmedAt == "" {
		t.Fatalf("incorrect reconciled receipt: %+v", confirmed)
	}
	checkpoint := filepath.Join(dir, in.Key+"-"+in.Locale+".json")
	var state DeliveryState
	if err := readPrivateJSON(checkpoint, &state); err != nil {
		t.Fatal(err)
	}
	state.Blog.ConfirmedAt = ""
	state.Blog.Error = "private-provider-detail"
	state.Notion.URL = "https://notion.invalid/?private-provider-detail"
	if err := saveDelivery(checkpoint, state); err != nil {
		t.Fatal(err)
	}
	legacy := receipt()
	wire, err := json.Marshal(legacy)
	if err != nil || legacy.Blog.ConfirmedAt != "" || legacy.Notion.URL != confirmed.Notion.URL ||
		legacy.Blog.Outcome != "draft_saved" || strings.Contains(string(wire), "private") ||
		strings.Contains(string(wire), in.NotionParent) || strings.Contains(string(wire), dir) {
		t.Fatalf("legacy receipt lost its outcome or exposed raw details: %s, %v", wire, err)
	}
	lock := filepath.Join(dir, in.Key+"-"+in.Locale+".lock")
	if err := os.WriteFile(lock, nil, 0600); err != nil {
		t.Fatal(err)
	}
	if got := receipt(); got.Recovery != "locked" || got.Notion != confirmed.Notion {
		t.Fatal(got)
	}
	if err := resume(in.SourceRevision); err == nil {
		t.Fatal("active delivery lock must prevent recovery")
	}
	if err := os.Remove(lock); err != nil {
		t.Fatal(err)
	}
	state.Notion = Destination{State: "pending", ID: pageID}
	if err := saveDelivery(checkpoint, state); err != nil {
		t.Fatal(err)
	}
	if got := receipt(); got.Recovery != "inspect_checkpoint" || got.Notion.ID != "" {
		t.Fatal(got)
	}
	if err := resume(in.SourceRevision); err == nil || notionCreates != 1 || blogWrites != 1 {
		t.Fatal("invalid checkpoint must stop recovery before a destination write", err, notionCreates, blogWrites)
	}
}
