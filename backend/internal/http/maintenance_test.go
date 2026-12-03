package httpserver

import (
	"net/http/httptest"
	"strings"
	"testing"
)

func TestMaintenanceBlocksPublicPublisherAndReady(t *testing.T) {
	h := New(Options{Maintenance: func() bool { return true }})
	for _, path := range []string{"/readyz", "/en", "/media/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", "/api/v1/public/content/en/test", "/api/v1/publisher/content/test/en"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 503 {
			t.Fatal(path, w.Code)
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/healthz", nil))
	if w.Code != 200 {
		t.Fatal(w.Code)
	}
}

func TestMaintenanceNegotiatesLocalizedDocuments(t *testing.T) {
	h := New(Options{Maintenance: func() bool { return true }})
	for _, tc := range []struct{ path, language, dir, title string }{
		{"/", "en", "ltr", "Site maintenance"},
		{"/en/articles/test", "en", "ltr", "Site maintenance"},
		{"/ar/learn/test", "ar", "rtl", "صيانة الموقع"},
		{"/fr", "fr", "ltr", "Maintenance du site"},
	} {
		for _, method := range []string{"GET", "HEAD"} {
			r := httptest.NewRequest(method, tc.path, nil)
			r.Header.Set("Accept", "text/html,application/xhtml+xml")
			r.Header.Set("Sec-Fetch-Dest", "document")
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			if w.Code != 503 || w.Header().Get("Retry-After") != "60" || w.Header().Get("Content-Type") != "text/html; charset=utf-8" ||
				w.Header().Get("Content-Language") != tc.language || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatal(tc.path, w.Code, w.Header())
			}
			if method == "HEAD" && w.Body.Len() != 0 {
				t.Fatal("HTML HEAD contained a body")
			}
			if method == "GET" {
				for _, fragment := range []string{`lang="` + tc.language + `" dir="` + tc.dir + `"`, "<h1>" + tc.title + "</h1>", `role="status"`} {
					if !strings.Contains(w.Body.String(), fragment) {
						t.Fatalf("%s: missing %q", tc.path, fragment)
					}
				}
			}
		}
	}
	for _, tc := range []struct{ method, path, dest, accept string }{
		{"GET", "/api/v1/public/site", "document", "text/html"},
		{"GET", "/api/v1/publisher/session", "", "*/*"},
		{"GET", "/ar/feed.xml", "document", "text/html"},
		{"GET", "/readyz", "document", "text/html"},
		{"GET", "/media/image", "image", "text/html"},
		{"GET", "/ar", "empty", "text/html"},
		{"GET", "/ar", "", "text/html;q=0"},
		{"POST", "/ar", "document", "text/html"},
	} {
		r := httptest.NewRequest(tc.method, tc.path, nil)
		r.Header.Set("Accept", tc.accept)
		r.Header.Set("Sec-Fetch-Dest", tc.dest)
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != 503 || !strings.Contains(w.Body.String(), `"code":"unavailable"`) {
			t.Fatal(tc, w.Code, w.Body.String())
		}
	}
}
