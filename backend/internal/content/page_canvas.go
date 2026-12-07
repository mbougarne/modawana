package content

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"strings"

	"github.com/mbougarne/modawana/backend/internal/media"
)

type PageCanvasInput struct {
	Key           string          `json:"key"`
	Locale        string          `json:"locale"`
	Title         string          `json:"title"`
	Summary       string          `json:"summary"`
	PageTemplate  string          `json:"page_template"`
	CoverID       string          `json:"cover_media_id"`
	Presentations []Presentation  `json:"media_presentations"`
	PageBlocks    json.RawMessage `json:"page_blocks"`
}

func (c *PublicContent) CanvasCodeIssues() []string {
	if c.workingBlocks == nil {
		return nil
	}
	return c.workingBlocks.head.Issues
}

// PreviewPageCanvas projects an in-memory working draft for an authorized owner.
// It never creates a revision, attaches media, or changes publication state.
func (s *Service) PreviewPageCanvas(ctx context.Context, in PageCanvasInput) (PageRoute, error) {
	if !localeOK(in.Locale) || (in.Key != "" && !keyPattern.MatchString(in.Key)) ||
		!strOK(in.Title, 200, true) || !strOK(in.Summary, 500, true) ||
		(in.PageTemplate != "" && in.PageTemplate != "standard" && in.PageTemplate != "landing") ||
		(in.CoverID != "" && !media.ID.MatchString(in.CoverID)) || len(in.Presentations) > 100 {
		return PageRoute{}, ErrInvalid
	}
	doc, refs, err := decodePageBlocks(in.PageBlocks, nil, true)
	if err != nil {
		return PageRoute{}, err
	}
	out := PublicContent{Key: in.Key, Locale: in.Locale, Kind: "page", Title: strings.TrimSpace(in.Title),
		Summary: in.Summary, PageTemplate: in.PageTemplate, CoverID: in.CoverID, workingBlocks: &doc, BodyFormat: BlockBodyFormat}
	if in.CoverID != "" {
		refs.media[in.CoverID] = true
	}
	for _, p := range in.Presentations {
		if !refs.media[p.MediaID] || !strOK(p.Caption, 2000, true) || !strOK(p.Transcript, 20000, true) ||
			(p.PosterID != "" && !media.ID.MatchString(p.PosterID)) || (p.TrackID != "" && !media.ID.MatchString(p.TrackID)) {
			continue
		}
		out.Presentations = append(out.Presentations, p)
		for _, id := range []string{p.PosterID, p.TrackID} {
			if id != "" {
				refs.media[id] = true
			}
		}
	}
	for id := range refs.media {
		m, err := media.Get(ctx, s.DB, id)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return PageRoute{}, err
		}
		if s.Files.UploadPresent(m.File) {
			out.Media = append(out.Media, PublicMedia{m.ID, m.URL, m.Kind, m.MIME, m.Width, m.Height})
		}
	}
	return PageRoute{Kind: "page", Locale: in.Locale, Title: out.Title, Summary: out.Summary, Content: &out}, nil
}
