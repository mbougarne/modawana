package httpserver

import (
	"context"
	"net/http"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/store"
)

type productCatalog struct {
	enabled bool
	filter  store.Filter
}

func (c *productCatalog) StoreEnabled(context.Context) bool { return c.enabled }

func (*productCatalog) Handle(http.ResponseWriter, *http.Request) bool { return false }

func (c *productCatalog) StoreCatalog(_ context.Context, f store.Filter) (store.PublicPage, error) {
	c.filter = f
	return store.PublicPage{Currency: "USD", Digits: 2, Products: []store.PublicProduct{
		{Title: "Atlas print", URL: "/en/store/atlas-print", PriceMinor: 2400, Images: []store.Image{{ID: "image-1", Alt: "Print"}}},
		{Title: "Notebook", URL: "/en/store/notebook", PriceMinor: 1200},
	}}, nil
}

func TestProductsBlockReadsThePublishedCatalog(t *testing.T) {
	catalog := &productCatalog{enabled: true}
	s := &Server{options: Options{Domain: catalog}}
	ctx := context.WithValue(context.Background(), publicLocalesKey{}, []string{"en"})
	got, err := s.pageBlockProducts(ctx, "en", "prints", 1)
	if err != nil {
		t.Fatal(err)
	}
	if catalog.filter != (store.Filter{Locale: "en", Category: "prints", Limit: 1}) {
		t.Fatalf("catalog filter %+v", catalog.filter)
	}
	if len(got) != 1 || got[0].Title != "Atlas print" || got[0].Price != "USD 24.00" || got[0].Image != "/media/image-1" || got[0].Alt != "Print" {
		t.Fatalf("products %+v", got)
	}
	if got, _ = s.pageBlockProducts(ctx, "ar", "", 3); got != nil {
		t.Fatal("a hidden locale must not list products", got)
	}
	catalog.enabled = false
	if got, _ = s.pageBlockProducts(ctx, "en", "", 3); got != nil {
		t.Fatal("a disabled store must not list products", got)
	}
}
