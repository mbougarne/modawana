package devseed

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/access"
	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/storage"
	"github.com/mbougarne/modawana/backend/internal/store"
)

func services(t *testing.T, owner bool) Services {
	t.Helper()
	root := t.TempDir()
	if err := os.Chmod(root, 0700); err != nil {
		t.Fatal(err)
	}
	d, err := db.Open(context.Background(), root)
	if err != nil {
		t.Fatal(err)
	}
	files, err := storage.Open(root)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { files.Close(); d.Close() })
	if owner {
		id, _ := db.NewID()
		if _, err = d.Exec("INSERT INTO owner(id) VALUES(?)", id); err != nil {
			t.Fatal(err)
		}
	}
	policy := &access.Live{DB: d}
	contents := &content.Service{DB: d, Files: files, Access: policy}
	contents.Membership = contents.AttachMember
	contents.PublicationHook = contents.CheckPublicationPlan
	policy.Gates = contents.LessonAccess
	return Services{DB: d, Content: contents, Media: media.New(d, files, policy), Store: &store.Service{DB: d}}
}

func TestSeedPublishesSampleContentOnce(t *testing.T) {
	s := services(t, true)
	ctx := context.Background()
	out, err := Run(ctx, s)
	if err != nil {
		t.Fatal(err)
	}
	want := Summary{Articles: 4, Pages: 2, Lessons: 3, Products: 3, Translation: 6, Images: 7}
	if out != want {
		t.Fatalf("summary %+v, want %+v", out, want)
	}
	anonymous := access.Principal{Audience: access.Anonymous}
	for _, read := range []struct{ locale, slug string }{
		{"en", "offline-first-reading-list"},
		{"ar", "offline-first-reading-list"},
		{"fr", "about"},
		{"en", "values-and-types"},
	} {
		page, err := s.Content.Public(ctx, read.locale, read.slug, anonymous)
		if err != nil || page.Markdown == "" {
			t.Fatalf("%s/%s is not public: %v", read.locale, read.slug, err)
		}
	}
	for _, language := range []string{"en", "ar"} {
		product, err := s.Store.PublicProduct(ctx, language, "atlas-print")
		if err != nil || product.Product == nil {
			t.Fatalf("%s product not public: %+v %v", language, product, err)
		}
	}
	if _, err = Run(ctx, s); !errors.Is(err, ErrSeeded) {
		t.Fatalf("second run: %v", err)
	}
}

func TestSeedNeedsTheOwner(t *testing.T) {
	if _, err := Run(context.Background(), services(t, false)); !errors.Is(err, ErrNoOwner) {
		t.Fatal(err)
	}
}
