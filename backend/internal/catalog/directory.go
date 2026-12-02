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
	index, keyID, state := readCatalog(dataRoot, now)
	out := Directory{State: state, KeyID: keyID, ExpiresAt: index.ExpiresAt, Items: []DirectoryEntry{}}
	if out.State != "verified" {
		return out
	}
	for _, entry := range index.Entries {
		if entry.Kind == "plugin" {
			entry.Details = nil
			out.Items = append(out.Items, DirectoryEntry{Entry: entry, Compatible: compatible(entry)})
		}
	}
	return out
}

func openCatalog(dataRoot string) (*os.Root, error) {
	if dataRoot == "" {
		return nil, os.ErrNotExist
	}
	root, err := os.OpenRoot(dataRoot)
	if err != nil {
		return nil, ErrVerification
	}
	defer root.Close()
	const folder = "extension-catalog"
	info, err := root.Lstat(folder)
	if os.IsNotExist(err) {
		return nil, os.ErrNotExist
	}
	if err != nil || !info.IsDir() {
		return nil, ErrVerification
	}
	return root.OpenRoot(folder)
}

func readCatalogFile(dir *os.Root, name string, limit int64) ([]byte, error) {
	f, err := dir.OpenFile(name, os.O_RDONLY|syscall.O_NONBLOCK|syscall.O_NOFOLLOW, 0)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return readRegular(f, limit)
}

func readCatalog(dataRoot string, now time.Time) (index, string, string) {
	dir, err := openCatalog(dataRoot)
	if os.IsNotExist(err) {
		return index{}, "", "unconfigured"
	}
	if err != nil {
		return index{}, "", "invalid"
	}
	defer dir.Close()
	raw, err1 := readCatalogFile(dir, "catalog.json", maxCatalog)
	signed, err2 := readCatalogFile(dir, "catalog.sig.json", 4096)
	trusted, err3 := readCatalogFile(dir, "trusted-keys.json", maxCatalog)
	if err1 != nil || err2 != nil || err3 != nil {
		return index{}, "", "invalid"
	}
	verified, keyID, err := verifyIndex(raw, signed, trusted)
	if err != nil {
		return index{}, "", "invalid"
	}
	if !now.Before(verified.expires) {
		return verified, keyID, "expired"
	}
	return verified, keyID, "verified"
}
