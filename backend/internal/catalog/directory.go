package catalog

import (
	"os"
	"strings"
	"syscall"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/mbougarne/modawana/backend/internal/locale"
)

// Discovery is optional signed display metadata for a specific plugin version.
type Discovery struct {
	Title      map[string]string   `json:"title,omitempty"`
	Purpose    map[string]string   `json:"purpose,omitempty"`
	Categories map[string][]string `json:"categories,omitempty"`
}

func displayText(text string, limit int) bool {
	return text != "" && strings.TrimSpace(text) == text && utf8.RuneCountInString(text) <= limit &&
		!strings.ContainsFunc(text, unicode.IsControl)
}

func (d Discovery) valid() bool {
	if len(d.Title)+len(d.Purpose)+len(d.Categories) == 0 {
		return false
	}
	for code, title := range d.Title {
		if !locale.Valid(code) || !displayText(title, 120) {
			return false
		}
	}
	for code, purpose := range d.Purpose {
		if !locale.Valid(code) || !displayText(purpose, 320) {
			return false
		}
	}
	for code, categories := range d.Categories {
		if !locale.Valid(code) || len(categories) == 0 || len(categories) > 8 {
			return false
		}
		for _, category := range categories {
			if !displayText(category, 48) {
				return false
			}
		}
	}
	return true
}

type DirectoryEntry struct {
	Entry
	Compatible bool `json:"compatible"`
}

type Directory struct {
	State     string           `json:"state"`
	ExpiresAt string           `json:"expires_at,omitempty"`
	KeyID     string           `json:"key_id,omitempty"`
	Items     []DirectoryEntry `json:"items"`
}

// PluginDirectory reads the operator's local index. Only a current, verified
// index supplies entries. Neither looking up nor displaying an entry installs it.
func PluginDirectory(dataRoot string, now time.Time) Directory {
	out := Directory{State: "unconfigured", Items: []DirectoryEntry{}}
	if dataRoot == "" {
		return out
	}
	root, err := os.OpenRoot(dataRoot)
	if err != nil {
		out.State = "invalid"
		return out
	}
	defer root.Close()
	const folder = "extension-catalog"
	info, err := root.Lstat(folder)
	if os.IsNotExist(err) {
		return out
	}
	out.State = "invalid"
	if err != nil || !info.IsDir() {
		return out
	}
	dir, err := root.OpenRoot(folder)
	if err != nil {
		return out
	}
	defer dir.Close()
	read := func(name string, limit int64) ([]byte, error) {
		f, err := dir.OpenFile(name, os.O_RDONLY|syscall.O_NONBLOCK|syscall.O_NOFOLLOW, 0)
		if err != nil {
			return nil, err
		}
		defer f.Close()
		return readRegular(f, limit)
	}
	raw, err1 := read("catalog.json", maxCatalog)
	signed, err2 := read("catalog.sig.json", 4096)
	trusted, err3 := read("trusted-keys.json", maxCatalog)
	if err1 != nil || err2 != nil || err3 != nil {
		return out
	}
	index, keyID, err := verifyIndex(raw, signed, trusted)
	if err != nil {
		return out
	}
	out.ExpiresAt, out.KeyID = index.ExpiresAt, keyID
	if !now.Before(index.expires) {
		out.State = "expired"
		return out
	}
	out.State = "verified"
	for _, entry := range index.Entries {
		if entry.Kind == "plugin" {
			out.Items = append(out.Items, DirectoryEntry{Entry: entry, Compatible: compatible(entry)})
		}
	}
	return out
}
