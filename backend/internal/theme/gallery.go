package theme

import (
	"context"
	"errors"
)

type GalleryEntry struct {
	ID         string            `json:"id"`
	Name       string            `json:"name,omitempty"`
	APIVersion int               `json:"api_version,omitempty"`
	Variant    bool              `json:"variant,omitempty"`
	Layouts    map[string]string `json:"layouts"`
}

func (a Appearance) layoutOrigin(kind string) string {
	if _, ok := a.views[layoutView(kind)]; ok {
		return "view"
	}
	if len(a.Layout) != 0 {
		return "default"
	}
	return "host"
}

func galleryEntry(a Appearance, name string, version int) GalleryEntry {
	views := []string{"home", "article", "page", "store", "product"}
	layouts := make(map[string]string, len(views))
	for _, view := range views {
		layouts[view] = a.layoutOrigin(view)
	}
	return GalleryEntry{ID: a.ID, Name: name, APIVersion: version, Layouts: layouts}
}

func (s *Service) Gallery(ctx context.Context, q Query) ([]GalleryEntry, error) {
	out := make([]GalleryEntry, 0, 3)
	for _, id := range []string{Classic, Folio, Studio} {
		appearance, _ := Lookup(id)
		out = append(out, galleryEntry(appearance, "", 0))
	}
	if s == nil {
		return out, nil
	}
	approvals, err := Approvals(ctx, q)
	if err != nil {
		return nil, err
	}
	for _, approval := range approvals {
		pack, err := ReadVerifiedPack(s.DataRoot, approval.ID, approval.Checksum)
		if errors.Is(err, ErrPack) || errors.Is(err, ErrPackFiles) || errors.Is(err, ErrPackChanged) {
			continue
		}
		if err != nil {
			return nil, err
		}
		out = append(out, galleryEntry(pack.Appearance, pack.Name, pack.APIVersion))
	}
	variants, err := s.Variants(ctx, q)
	if err != nil {
		return nil, err
	}
	bases := make(map[string]GalleryEntry, len(out))
	for _, row := range out {
		bases[row.ID] = row
	}
	for _, variant := range variants {
		if base, ok := bases[variant.BaseID]; ok && variant.Available {
			out = append(out, GalleryEntry{ID: variant.ID, Name: variant.Name, Variant: true, Layouts: base.Layouts})
		}
	}
	return out, nil
}
