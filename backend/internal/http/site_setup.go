package httpserver

import "net/http"

type siteSetupStatus struct {
	Identity   bool   `json:"identity"`
	Home       bool   `json:"home"`
	Navigation bool   `json:"navigation"`
	Published  bool   `json:"published"`
	Completed  bool   `json:"completed"`
	SiteURL    string `json:"site_url"`
}

func (d *Domain) siteSetup(w http.ResponseWriter, r *http.Request, owner string) {
	if d.SiteConfig == nil || d.Content == nil {
		writeError(w, NotFound)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodPost {
		w.Header().Set("Allow", "GET, POST")
		writeError(w, MethodNotAllowed)
		return
	}
	ctx := r.Context()
	completed, err := d.Dashboard.SiteSetupComplete(ctx, owner)
	if err != nil {
		domainError(w, err)
		return
	}
	visible, err := d.SiteConfig.VisibleLocales(ctx)
	if err != nil {
		domainError(w, err)
		return
	}
	locale := visible[0]
	out := siteSetupStatus{Completed: completed, SiteURL: "/" + locale}
	if completed {
		out.Identity, out.Home, out.Navigation, out.Published = true, true, true, true
		writeJSON(w, http.StatusOK, out)
		return
	}
	settings, err := d.SiteConfig.Public(ctx, locale)
	if err != nil {
		domainError(w, err)
		return
	}
	out.Identity = settings.SetupIdentity()
	out.Home = settings.SetupHome(locale)
	out.Navigation = settings.Site.FrontPages[locale] != "" || settings.Site.HeaderMenu != nil || settings.Site.FooterMenu != nil || len(settings.Site.EmptySections) > 0 ||
		settings.Sections != nil && (settings.Sections.Writing || settings.Sections.Learning || settings.Sections.Docs || settings.Sections.About)
	out.Published, err = d.Content.HasPublicSitePublication(ctx, visible)
	if err != nil {
		domainError(w, err)
		return
	}
	if r.Method == http.MethodPost {
		if !out.Identity || !out.Home || !out.Navigation || !out.Published {
			writeError(w, RevisionConflict)
			return
		}
		if err = d.Dashboard.FinishSiteSetup(ctx, owner); err != nil {
			domainError(w, err)
			return
		}
		out.Completed = true
	}
	writeJSON(w, http.StatusOK, out)
}
