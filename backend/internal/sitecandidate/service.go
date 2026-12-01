package sitecandidate

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"slices"
	"sort"
	"time"

	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/siteconfig"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

const lifetime = 2 * time.Hour

type Service struct {
	Config  *siteconfig.Service
	Content *content.Service
}

type Input struct {
	Site          siteconfig.Input        `json:"site"`
	Profile       siteconfig.Input        `json:"profile"`
	Selections    []content.SiteSelection `json:"selections"`
	CompareThemes []string                `json:"compare_themes,omitempty"`
}

type Candidate struct {
	ID             string                 `json:"id"`
	Site           siteconfig.Preview     `json:"site"`
	Profile        siteconfig.Preview     `json:"profile"`
	Selections     []content.SiteRevision `json:"selections"`
	SiteChanges    []string               `json:"site_changes"`
	ProfileChanges []string               `json:"profile_changes"`
	CompareThemes  []theme.GalleryEntry   `json:"compare_themes,omitempty"`
	ThemeFallback  string                 `json:"theme_fallback,omitempty"`
	ExpiresAt      int64                  `json:"expires_at"`
	Applied        bool                   `json:"applied"`
}

type proposal struct {
	Candidate
	Comparisons    map[string]string `json:"comparison_artifacts,omitempty"`
	Artifact       string            `json:"artifact"`
	LabelsRevision string            `json:"labels_revision"`
	LabelsSnapshot json.RawMessage   `json:"labels_snapshot"`
}

func changes(before, after json.RawMessage) []string {
	var previous, next map[string]json.RawMessage
	_ = json.Unmarshal(before, &previous)
	_ = json.Unmarshal(after, &next)
	fields := []string{}
	for key, value := range next {
		// Older documents can omit fields whose defaults the editor supplies.
		if !bytes.Equal(previous[key], value) {
			fields = append(fields, key)
		}
	}
	sort.Strings(fields)
	return fields
}

func (s Service) Create(ctx context.Context, owner string, in Input) (Candidate, error) {
	var c Candidate
	if len(in.Selections) > 12 || len(in.CompareThemes) == 1 || len(in.CompareThemes) > 8 {
		return c, siteconfig.ErrInvalid
	}
	tx, err := s.Config.DB.BeginTx(ctx, nil)
	if err != nil {
		return c, err
	}
	defer tx.Rollback()
	baseSite, err := siteconfig.CurrentIn(ctx, tx, "site")
	if err != nil {
		return c, err
	}
	baseProfile, err := siteconfig.CurrentIn(ctx, tx, "profile")
	if err != nil {
		return c, err
	}
	labels, err := siteconfig.CurrentIn(ctx, tx, "labels")
	if err != nil {
		return c, err
	}
	var proposedSite siteconfig.Site
	if json.Unmarshal(in.Site.Snapshot, &proposedSite) != nil {
		return c, siteconfig.ErrInvalid
	}
	themeID := proposedSite.PublicTheme
	if themeID == "" {
		themeID = theme.Classic
	}
	artifact, _, available, err := s.Config.Themes.Artifact(ctx, tx, themeID)
	if err != nil {
		return c, err
	}
	if !available && (theme.IsPack(themeID) || theme.IsVariant(themeID)) {
		c.ThemeFallback = themeID
		var fields map[string]json.RawMessage
		_ = json.Unmarshal(in.Site.Snapshot, &fields)
		fields["public_theme"], _ = json.Marshal(theme.Classic)
		in.Site.Snapshot, _ = json.Marshal(fields)
		artifact = theme.Classic
	}

	comparisons := map[string]string{}
	if len(in.CompareThemes) > 0 {
		gallery, err := s.Config.Themes.Gallery(ctx, tx)
		if err != nil {
			return c, err
		}
		for _, id := range in.CompareThemes {
			index := slices.IndexFunc(gallery, func(entry theme.GalleryEntry) bool { return entry.ID == id })
			if index == -1 || comparisons[id] != "" {
				return c, siteconfig.ErrInvalid
			}
			digest, _, available, err := s.Config.Themes.Artifact(ctx, tx, id)
			if err != nil {
				return c, err
			}
			if !available {
				return c, db.ErrVersionConflict
			}
			comparisons[id] = digest
			c.CompareThemes = append(c.CompareThemes, gallery[index])
		}
	}

	c.Selections = []content.SiteRevision{}
	seen := map[string]bool{}
	for _, selection := range in.Selections {
		key := selection.Key + "/" + selection.Locale
		if seen[key] {
			return c, siteconfig.ErrInvalid
		}
		seen[key] = true
		if !proposedSite.LocaleVisible(selection.Locale) {
			return c, &siteconfig.ValidationError{Fields: []siteconfig.FieldIssue{{Path: "selections", Code: "reference"}}}
		}
		item, err := s.Content.SiteRevisionIn(ctx, tx, selection)
		if err != nil {
			return c, err
		}
		c.Selections = append(c.Selections, item)
	}
	c.Site, err = s.Config.PreviewIn(ctx, tx, "site", in.Site)
	if err != nil {
		return c, err
	}
	c.Profile, err = s.Config.PreviewIn(ctx, tx, "profile", in.Profile)
	if err != nil {
		return c, err
	}
	c.SiteChanges = changes(baseSite.Snapshot, c.Site.Snapshot)
	c.ProfileChanges = changes(baseProfile.Snapshot, c.Profile.Snapshot)
	c.ID, err = db.NewID()
	if err != nil {
		return c, err
	}
	now := time.Now()
	c.ExpiresAt = now.Add(lifetime).Unix()
	encoded, err := json.Marshal(proposal{Candidate: c, Artifact: artifact, Comparisons: comparisons, LabelsRevision: labels.RevisionID, LabelsSnapshot: labels.Snapshot})
	if err != nil {
		return c, err
	}
	if _, err = tx.ExecContext(ctx, "DELETE FROM site_candidates WHERE expires_at<=?", now.Unix()); err != nil {
		return c, err
	}
	if _, err = tx.ExecContext(ctx, "INSERT INTO site_candidates(id,owner_id,proposal,expires_at) VALUES(?,?,?,?)", c.ID, owner, string(encoded), c.ExpiresAt); err != nil {
		return c, err
	}
	return c, tx.Commit()
}

func (s Service) load(ctx context.Context, q theme.Query, owner, id string) (proposal, error) {
	var p proposal
	if !media.ID.MatchString(id) {
		return p, sql.ErrNoRows
	}
	var encoded string
	var applied bool
	err := q.QueryRowContext(ctx, "SELECT proposal,applied FROM site_candidates WHERE id=? AND owner_id=? AND expires_at>?",
		id, owner, time.Now().Unix()).Scan(&encoded, &applied)
	if err != nil {
		return p, err
	}
	err = json.Unmarshal([]byte(encoded), &p)
	p.Applied = applied
	return p, err
}

func (s Service) Get(ctx context.Context, owner, id string) (Candidate, error) {
	p, err := s.load(ctx, s.Config.DB, owner, id)
	return p.Candidate, err
}

func (s Service) appearance(ctx context.Context, tx *sql.Tx, id, expected string) (theme.Appearance, error) {
	artifact, appearance, available, err := s.Config.Themes.Artifact(ctx, tx, id)
	if err == nil && (!available || artifact != expected) {
		err = db.ErrVersionConflict
	}
	return appearance, err
}

func (s Service) Open(ctx context.Context, owner, id, comparison string) (context.Context, Candidate, siteconfig.Site, error) {
	var site siteconfig.Site
	tx, err := s.Config.DB.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return ctx, Candidate{}, site, err
	}
	defer tx.Rollback()
	p, err := s.load(ctx, tx, owner, id)
	if err != nil {
		return ctx, Candidate{}, site, err
	}
	if err = json.Unmarshal(p.Site.Snapshot, &site); err != nil {
		return ctx, Candidate{}, site, err
	}
	expected := p.Artifact
	if len(p.Comparisons) > 0 {
		expected = p.Comparisons[comparison]
		site.PublicTheme = comparison
	}
	if expected == "" || (len(p.Comparisons) == 0 && comparison != "") {
		return ctx, Candidate{}, site, sql.ErrNoRows
	}
	appearance, err := s.appearance(ctx, tx, site.PublicTheme, expected)
	if err != nil {
		return ctx, Candidate{}, site, err
	}
	pages := map[string]map[string]siteconfig.MenuPage{}
	for _, item := range p.Selections {
		if item.Kind == "page" {
			if pages[item.Locale] == nil {
				pages[item.Locale] = map[string]siteconfig.MenuPage{}
			}
			pages[item.Locale][item.Key] = siteconfig.MenuPage{Title: item.Title, Slug: item.Slug}
		}
	}
	ctx = siteconfig.WithPreviewConfig(ctx, site, p.Profile.Document, p.LabelsSnapshot, appearance, pages)
	return content.WithSiteSelections(ctx, site, p.Selections), p.Candidate, site, nil
}

func (s Service) Apply(ctx context.Context, owner, id string, confirmed bool) (Candidate, error) {
	var result Candidate
	err := s.Config.Files.Exclusive(ctx, func() error {
		tx, err := s.Config.DB.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		defer tx.Rollback()
		p, err := s.load(ctx, tx, owner, id)
		if err != nil {
			return err
		}
		result = p.Candidate
		if len(p.Comparisons) > 0 {
			return siteconfig.ErrInvalid
		}
		if result.Applied {
			return nil
		}
		baseSite, err := siteconfig.CurrentIn(ctx, tx, "site")
		if err != nil {
			return err
		}
		baseProfile, err := siteconfig.CurrentIn(ctx, tx, "profile")
		if err != nil {
			return err
		}
		labels, err := siteconfig.CurrentIn(ctx, tx, "labels")
		if err != nil {
			return err
		}
		if baseSite.RevisionID != p.Site.RevisionID || baseProfile.RevisionID != p.Profile.RevisionID || labels.RevisionID != p.LabelsRevision {
			return db.ErrVersionConflict
		}
		var site siteconfig.Site
		if err = json.Unmarshal(p.Site.Snapshot, &site); err != nil {
			return err
		}
		if _, err = s.appearance(ctx, tx, site.PublicTheme, p.Artifact); err != nil {
			return err
		}
		if !confirmed && (len(p.Site.Required)+len(p.Profile.Required) > 0) {
			return siteconfig.ErrReview
		}
		items := slices.Clone(p.Selections)
		// Validate translated selections against the source that will be live.
		sort.SliceStable(items, func(i, j int) bool {
			return items[i].Locale == items[i].Source && items[j].Locale != items[j].Source
		})
		for _, item := range items {
			if err = s.Content.PublishSiteRevisionIn(ctx, tx, owner, item); err != nil {
				return err
			}
		}
		for _, doc := range []struct {
			Preview siteconfig.Preview
			Changes []string
		}{{p.Site, p.SiteChanges}, {p.Profile, p.ProfileChanges}} {
			if len(doc.Changes) == 0 {
				continue
			}
			in := siteconfig.Input{ExpectedVersion: &doc.Preview.Version, Snapshot: doc.Preview.Snapshot}
			for _, required := range doc.Preview.Required {
				in.Reviews = append(in.Reviews, required.Review)
			}
			if confirmed {
				for _, reviewed := range doc.Preview.Stale {
					in.Reviews = append(in.Reviews, reviewed.Review)
				}
			}
			if _, err = s.Config.ApplyIn(ctx, tx, owner, doc.Preview.Kind, in); err != nil {
				return err
			}
		}
		if _, err = tx.ExecContext(ctx, "UPDATE site_candidates SET applied=1 WHERE id=?", id); err != nil {
			return err
		}
		if err = tx.Commit(); err != nil {
			return err
		}
		result.Applied = true
		return nil
	})
	return result, err
}
