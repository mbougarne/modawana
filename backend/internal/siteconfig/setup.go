package siteconfig

import (
	"encoding/json"
	"strings"
)

func (p Public) SetupIdentity() bool {
	var baseline Site
	_ = json.Unmarshal(defaults("site"), &baseline)
	customLogo := p.Site.LogoMode == "image" && p.Site.LogoID != "" ||
		p.Site.LogoMode == "wordmark" && p.Site.Wordmark != baseline.Wordmark ||
		p.Site.LogoMode == "monogram" && p.Site.Monogram != baseline.Monogram
	return customLogo || strings.TrimSpace(p.Effective["name"].Text) != ""
}

// SetupHome accepts either a published standalone Home or the built-in
// Home with an authored introduction or main action.
func (p Public) SetupHome(locale string) bool {
	return p.Site.FrontPages[locale] != "" || strings.TrimSpace(p.Effective["headline"].Text+p.Effective["bio"].Text) != "" ||
		p.Profile.MainAction != nil
}
