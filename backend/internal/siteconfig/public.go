package siteconfig

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"slices"

	locales "github.com/mbougarne/modawana/backend/internal/locale"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

type Effective struct {
	Text     string `json:"text"`
	Locale   string `json:"locale"`
	Fallback bool   `json:"fallback"`
	Stale    bool   `json:"stale"`
}
type Public struct {
	Sections       *Sections            `json:"-"`
	Theme          theme.Appearance     `json:"-"`
	Palette        Palette              `json:"palette"`
	Site           Site                 `json:"site"`
	Profile        Profile              `json:"profile"`
	ProfileEnabled bool                 `json:"profile_enabled"`
	ThemeSlideshow bool                 `json:"theme_has_slideshow,omitempty"`
	Effective      map[string]Effective `json:"effective"`
	Labels         Labels               `json:"labels"`
	AboutURL       string               `json:"about_url"`
	Versions       map[string]int64     `json:"versions"`
	MenuPages      map[string]MenuPage  `json:"-"`
}

func (s *Service) Public(ctx context.Context, locale string) (Public, error) {
	return s.public(ctx, locale, nil)
}

func (s *Service) PublicForTheme(ctx context.Context, locale string, appearance theme.Appearance) (Public, error) {
	return s.public(ctx, locale, &appearance)
}

func (s *Service) ProfileEnabledIn(ctx context.Context, tx *sql.Tx) (bool, error) {
	doc, err := get(ctx, tx, "site")
	if err != nil {
		return false, err
	}
	var site Site
	if err := json.Unmarshal(doc.Snapshot, &site); err != nil {
		return false, err
	}
	appearance, _, err := s.Themes.Appearance(ctx, tx, site.PublicTheme)
	return site.ProfileEnabled(appearance), err
}

func (s *Service) public(ctx context.Context, locale string, appearance *theme.Appearance) (Public, error) {
	out := Public{Versions: map[string]int64{}, Effective: map[string]Effective{}}
	if !locales.Valid(locale) {
		return out, ErrInvalid
	}
	tx, e := s.DB.BeginTx(ctx, nil)
	if e != nil {
		return out, e
	}
	defer tx.Rollback()
	a, e := get(ctx, tx, "site")
	if e != nil {
		return out, e
	}
	p, e := get(ctx, tx, "profile")
	if e != nil {
		return out, e
	}
	l, e := get(ctx, tx, "labels")
	if e != nil {
		return out, e
	}
	proposal, preview := visibleSite(ctx)
	if preview {
		// Clone through the snapshot projection before filtering menu fields.
		_ = json.Unmarshal(raw(proposal.Site), &out.Site)
		p, l.Snapshot = proposal.Profile, proposal.Labels
	} else {
		_ = json.Unmarshal(a.Snapshot, &out.Site)
	}
	out.Site.Redirects = nil
	for selectedLocale := range out.Site.FrontPages {
		key, _, err := FrontPage(ctx, tx, selectedLocale)
		if err != nil {
			return out, err
		}
		if key == "" || !slices.Contains(out.Site.visibleLocales(), selectedLocale) {
			delete(out.Site.FrontPages, selectedLocale)
		}
	}
	out.MenuPages, e = projectMenuPages(ctx, tx, &out.Site, locale)
	if e != nil {
		return out, e
	}
	if e = s.projectMenuResources(ctx, tx, &out.Site, locale); e != nil {
		return out, e
	}
	if appearance != nil {
		out.Theme = *appearance
	} else if preview {
		out.Theme = proposal.Theme
	} else {
		out.Theme, _, e = s.Themes.Appearance(ctx, tx, out.Site.PublicTheme)
		if e != nil {
			return out, e
		}
	}
	out.Site.PublicTheme = out.Theme.ID
	out.ProfileEnabled = out.Site.ProfileEnabled(out.Theme)
	out.ThemeSlideshow = len(out.Theme.HomeSlides) > 0
	_ = json.Unmarshal(l.Snapshot, &out.Labels)
	out.Palette, e = Derive(out.Site.Primary, out.Site.Secondary)
	if e != nil {
		return out, e
	}
	out.Versions = map[string]int64{"site": a.Version, "profile": p.Version, "labels": l.Version}
	if out.Site.LogoMode != "image" {
		out.Site.LogoID = ""
	}
	if out.ProfileEnabled {
		if e := out.projectProfile(ctx, tx, p, locale); e != nil {
			return out, e
		}
	} else {
		_ = json.Unmarshal(defaults("profile"), &out.Profile)
	}
	if s.SectionContent != nil {
		sections, err := s.SectionContent(ctx, tx, locale)
		if err != nil {
			return out, err
		}
		sections.About = out.AboutURL != "" || out.hasPublicAbout(locale)
		for _, section := range out.Site.EmptySections {
			if section != "about" || out.ProfileEnabled {
				sections.enable(section)
			}
		}
		if !out.Site.LearningShown(out.Theme) {
			sections.Learning = false
		}
		out.Sections = &sections
	}
	return out, nil
}

func (out *Public) projectProfile(ctx context.Context, tx *sql.Tx, p Document, locale string) error {
	_ = json.Unmarshal(p.Snapshot, &out.Profile)
	old, e := reviews(ctx, tx, p.RevisionID)
	if e != nil {
		return e
	}
	if !out.Profile.BannerEnabled {
		out.Profile.BannerID = ""
		out.Profile.BannerAlt = Localized{}
	}
	visible := []Link{}
	for _, l := range out.Profile.Links {
		if l.Visible {
			visible = append(visible, l)
		}
	}
	out.Profile.Links = visible
	if out.Profile.MainAction != nil && !out.Profile.MainAction.Visible {
		out.Profile.MainAction = nil
	}
	if !out.Profile.ShowNow {
		out.Profile.Now = []NowRow{}
	}
	if out.Profile.AboutKey != "" && slices.Contains(out.Site.visibleLocales(), locale) {
		var slug string
		err := tx.QueryRowContext(ctx, `SELECT v.slug FROM content_items i JOIN content_versions v ON v.item_id=i.id WHERE i.key=? AND i.kind='doc' AND v.locale=? AND v.published_revision_id IS NOT NULL`, out.Profile.AboutKey, locale).Scan(&slug)
		if err == nil {
			out.AboutURL = "/api/v1/public/content/" + locale + "/" + slug
		}
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
	}
	out.Profile.AboutKey = ""
	for path, v := range translations("profile", raw(out.Profile)) {
		en, text := "", ""
		_ = json.Unmarshal(v["en"], &en)
		_ = json.Unmarshal(v[locale], &text)
		actual := locale
		if text == "" {
			text = en
			actual = "en"
		}
		r := old[path+"/"+locale]
		out.Effective[path] = Effective{text, actual, actual != locale, r.SourceHash != "" && r.SourceHash != digest(v["en"])}
	}
	return nil
}
