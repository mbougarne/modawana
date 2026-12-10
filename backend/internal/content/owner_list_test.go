package content

import (
	"context"
	"encoding/json"
	"testing"
)

func TestOwnerListStatusAndPublishedSlug(t *testing.T) {
	s, o := fixture(t)
	ctx := context.Background()
	r, e := s.Save(ctx, o, "owner-list", "en", "", input())
	if e != nil {
		t.Fatal(e)
	}
	check := func(status string, n int) {
		t.Helper()
		rows, _, e := s.OwnerList(ctx, "en", "article", status, "First", "")
		if e != nil || len(rows) != n {
			t.Fatal(rows, e)
		}
	}
	check("draft", 1)
	check("published", 0)
	p, e := s.ChangePublication(ctx, o, "owner-list", "en", "", "publish", Action{ExpectedVersion: number(r.Version), RevisionID: r.RevisionID})
	if e != nil {
		t.Fatal(e)
	}
	check("published", 1)
	in := input()
	in.ExpectedVersion = number(p.Version)
	in.Markdown = "Unpublished edit"
	r, e = s.Save(ctx, o, "owner-list", "en", "", in)
	if e != nil {
		t.Fatal(e)
	}
	check("changed", 1)
	_, e = s.ChangePublication(ctx, o, "owner-list", "en", "", "unpublish", Action{ExpectedVersion: number(r.Version), RevisionID: p.RevisionID})
	if e != nil {
		t.Fatal(e)
	}
	d, e := s.Draft(ctx, "owner-list", "en")
	if e != nil || !d.SlugLocked {
		t.Fatal(d, e)
	}
	if _, _, e = s.OwnerList(ctx, "xx", "", "", "", ""); e != ErrInvalid {
		t.Fatal(e)
	}
}

func TestOwnerListDescribesPages(t *testing.T) {
	s, o := fixture(t)
	ctx := context.Background()
	in := input()
	in.Kind, in.PageTemplate = "page", "standard"
	if _, e := s.Save(ctx, o, "plain-page", "en", "", in); e != nil {
		t.Fatal(e)
	}
	in.PageTemplate, in.BodyFormat, in.Markdown = "landing", BlockBodyFormat, ""
	in.PageBlocks = json.RawMessage(`{"version":1,"blocks":[{"id":"intro","type":"core.heading","version":1,"properties":{"text":"Welcome","level":2}}]}`)
	if _, e := s.Save(ctx, o, "built-page", "en", "", in); e != nil {
		t.Fatal(e)
	}
	rows, _, e := s.OwnerList(ctx, "en", "page", "", "", "")
	if e != nil || len(rows) != 2 {
		t.Fatal(rows, e)
	}
	built, plain := rows[0], rows[1]
	if built.BodyFormat != "blocks" || built.PageTemplate != "landing" || plain.BodyFormat != "markdown" ||
		plain.PageTemplate != "standard" || built.UpdatedAt == "" ||
		len(built.Translations) != 1 || built.Translations[0] != (OwnerTranslation{"en", "draft"}) {
		t.Fatalf("unexpected page rows: %+v", rows)
	}
}

func TestDraftReportsLanguageStates(t *testing.T) {
	s, o := fixture(t)
	ctx := context.Background()
	source, e := s.Save(ctx, o, "states", "en", "", input())
	if e != nil {
		t.Fatal(e)
	}
	published, e := s.ChangePublication(ctx, o, "states", "en", "", "publish", Action{ExpectedVersion: number(source.Version), RevisionID: source.RevisionID})
	if e != nil {
		t.Fatal(e)
	}
	fr := input()
	fr.Slug, fr.SourceRevisionID = "states-fr", source.RevisionID
	if _, e = s.Save(ctx, o, "states", "fr", "", fr); e != nil {
		t.Fatal(e)
	}
	d, e := s.Draft(ctx, "states", "fr")
	if e != nil || len(d.Translations) != 2 || d.Translations[0] != (OwnerTranslation{"en", "published"}) || d.Translations[1] != (OwnerTranslation{"fr", "draft"}) {
		t.Fatal(d.Translations, e)
	}
	// A newer published source makes the French draft outdated.
	en := input()
	en.ExpectedVersion, en.Markdown = number(published.Version), "Changed"
	changed, e := s.Save(ctx, o, "states", "en", "", en)
	if e != nil {
		t.Fatal(e)
	}
	if _, e = s.ChangePublication(ctx, o, "states", "en", "", "publish", Action{ExpectedVersion: number(changed.Version), RevisionID: changed.RevisionID}); e != nil {
		t.Fatal(e)
	}
	if d, e = s.Draft(ctx, "states", "fr"); e != nil || d.Translations[1] != (OwnerTranslation{"fr", "outdated"}) {
		t.Fatal(d.Translations, e)
	}
}
