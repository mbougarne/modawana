package catalog

import (
	"bytes"
	"image/png"
	"net/url"
	"path"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/mbougarne/modawana/backend/internal/locale"
)

const maxExampleImageBytes = 2 << 20

var exampleNamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}\.png$`)
var permissionPattern = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)

type PackageDetails struct {
	Publisher    string            `json:"publisher,omitempty"`
	Maintainer   string            `json:"maintainer,omitempty"`
	License      string            `json:"license,omitempty"`
	Support      string            `json:"support,omitempty"`
	Instructions map[string]string `json:"instructions,omitempty"`
	ReleaseNotes map[string]string `json:"release_notes,omitempty"`
	Permissions  *[]string         `json:"permissions,omitempty"`
	Examples     []Example         `json:"examples,omitempty"`
}

type Example struct {
	Title       map[string]string `json:"title,omitempty"`
	Description map[string]string `json:"description,omitempty"`
	Image       *ExampleImage     `json:"image,omitempty"`
}

type ExampleImage struct {
	Name   string            `json:"name"`
	SHA256 string            `json:"sha256"`
	Bytes  int64             `json:"bytes"`
	Alt    map[string]string `json:"alt"`
}

func localizedText(values map[string]string, limit int, multiline bool) bool {
	for code, text := range values {
		if !locale.Valid(code) || text == "" || strings.TrimSpace(text) != text || utf8.RuneCountInString(text) > limit ||
			strings.ContainsFunc(text, func(r rune) bool { return unicode.IsControl(r) && !(multiline && r == '\n') }) {
			return false
		}
	}
	return true
}

func (d PackageDetails) valid() bool {
	if (d.Publisher != "" && !displayText(d.Publisher, 120)) || (d.Maintainer != "" && !displayText(d.Maintainer, 120)) ||
		(d.License != "" && !displayText(d.License, 100)) ||
		!localizedText(d.Instructions, 4000, true) || !localizedText(d.ReleaseNotes, 4000, true) || len(d.Examples) > 4 {
		return false
	}
	if d.Support != "" {
		support, err := url.Parse(d.Support)
		if err != nil || !displayText(d.Support, 512) || support.Scheme != "https" || support.Hostname() == "" || support.User != nil || strings.Contains(d.Support, "\\") {
			return false
		}
	}
	if d.Permissions != nil {
		if len(*d.Permissions) > 24 {
			return false
		}
		seen := map[string]bool{}
		for _, name := range *d.Permissions {
			if seen[name] || !permissionPattern.MatchString(name) {
				return false
			}
			seen[name] = true
		}
	}
	images := map[string]bool{}
	for _, example := range d.Examples {
		if (len(example.Title)+len(example.Description) == 0 && example.Image == nil) ||
			!localizedText(example.Title, 120, false) || !localizedText(example.Description, 1200, true) {
			return false
		}
		if image := example.Image; image != nil {
			if images[image.Name] || !exampleNamePattern.MatchString(image.Name) || !digestPattern.MatchString(image.SHA256) ||
				image.Bytes < 1 || image.Bytes > maxExampleImageBytes || len(image.Alt) == 0 || !localizedText(image.Alt, 240, false) {
				return false
			}
			images[image.Name] = true
		}
	}
	return true
}

type Package struct {
	DirectoryEntry
	KeyID     string `json:"key_id"`
	ExpiresAt string `json:"expires_at"`
}

func PluginPackage(dataRoot, id, version, checksum string, now time.Time) (Package, bool) {
	if !identityPattern.MatchString(id) || !versionPattern.MatchString(version) || !digestPattern.MatchString(checksum) {
		return Package{}, false
	}
	index, keyID, state := readCatalog(dataRoot, now)
	if state != "verified" {
		return Package{}, false
	}
	for _, entry := range index.Entries {
		if entry.Kind == "plugin" && entry.ID == id && entry.Version == version && entry.SHA256 == checksum {
			return Package{DirectoryEntry: DirectoryEntry{Entry: entry, Compatible: compatible(entry)}, KeyID: keyID, ExpiresAt: index.ExpiresAt}, true
		}
	}
	return Package{}, false
}

func (p Package) ExampleImage(dataRoot, name string) ([]byte, error) {
	if p.Details == nil || !digestPattern.MatchString(p.SHA256) || !exampleNamePattern.MatchString(name) {
		return nil, ErrVerification
	}
	i := slices.IndexFunc(p.Details.Examples, func(example Example) bool { return example.Image != nil && example.Image.Name == name })
	if i < 0 {
		return nil, ErrVerification
	}
	image := p.Details.Examples[i].Image
	dir, err := openCatalog(dataRoot)
	if err != nil {
		return nil, ErrVerification
	}
	defer dir.Close()
	data, err := readCatalogFile(dir, path.Join("media", p.SHA256, name), image.Bytes)
	if err != nil || int64(len(data)) != image.Bytes || digest(data) != image.SHA256 {
		return nil, ErrVerification
	}
	size, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || size.Width < 1 || size.Height < 1 || size.Width > 1920 || size.Height > 1080 {
		return nil, ErrVerification
	}
	return data, nil
}
