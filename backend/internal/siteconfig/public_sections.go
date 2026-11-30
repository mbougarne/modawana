package siteconfig

import "strings"

type Sections struct {
	Writing, Learning, Docs, About bool
}

var publicSectionNames = []string{"writing", "learning", "docs", "about"}

func (s *Sections) enable(section string) {
	switch section {
	case "writing":
		s.Writing = true
	case "learning":
		s.Learning = true
	case "docs":
		s.Docs = true
	case "about":
		s.About = true
	}
}

func (s *Sections) Allows(section string) bool {
	if s == nil {
		return true
	}
	switch section {
	case "writing":
		return s.Writing
	case "learning":
		return s.Learning
	case "docs":
		return s.Docs
	case "about":
		return s.About
	default:
		return true
	}
}

func (p Public) hasPublicAbout(locale string) bool {
	if p.Effective["bio"].Text != "" || p.Effective["location"].Text != "" ||
		p.Profile.PublicEmail != "" || p.Profile.MainAction != nil || len(p.Profile.Links) != 0 {
		return true
	}
	for _, row := range p.Profile.Experience {
		if strings.TrimSpace(row.Role[locale]+row.Role["en"]+row.Organization[locale]+row.Organization["en"]) != "" {
			return true
		}
	}
	return false
}
