package siteconfig

import (
	"context"
	"encoding/json"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/mbougarne/modawana/backend/internal/config"
	"github.com/mbougarne/modawana/backend/internal/render"
	"github.com/mbougarne/modawana/backend/internal/theme"
)

var menuPageKey = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,119}$`)

func siteIssues(s Site) []FieldIssue {
	issues := []FieldIssue{}
	add := func(path, code string) { issues = append(issues, FieldIssue{path, code}) }
	if _, ok := theme.Lookup(s.PublicTheme); !ok && !theme.IsPack(s.PublicTheme) && !theme.IsVariant(s.PublicTheme) {
		add("public_theme", "public_theme")
	}
	for _, option := range []struct {
		field  string
		values map[string]bool
	}{{"theme_profile", s.ThemeProfile}, {"theme_learning", s.ThemeLearning}, {"theme_slideshow", s.ThemeSlideshow}} {
		for id := range option.values {
			if _, ok := theme.Lookup(id); !ok && !theme.IsPack(id) && !theme.IsVariant(id) {
				add(option.field, "public_theme")
				break
			}
		}
	}
	seenSections := map[string]bool{}
	for _, section := range s.EmptySections {
		if !slices.Contains(publicSectionNames, section) || seenSections[section] {
			add("empty_sections", "reference")
			break
		}
		seenSections[section] = true
	}
	if !validRedirects(s.Redirects) {
		add("redirects", "redirects")
	}
	if !validPublicLocales(s.PublicLocales) {
		add("public_locales", "public_locales")
	} else if !s.validPublicLanguageSettings() {
		add("public_default_locale", "public_locales")
	}
	if s.LogoMode != "wordmark" && s.LogoMode != "monogram" && s.LogoMode != "image" {
		add("logo_mode", "logo_mode")
	}
	if !textOK(s.Wordmark, 80) || strings.TrimSpace(s.Wordmark) == "" {
		add("wordmark", "wordmark")
	}
	clusters := 0
	valid := true
	for _, r := range s.Monogram {
		if unicode.IsLetter(r) || unicode.IsNumber(r) {
			clusters++
		} else if !unicode.IsMark(r) || clusters == 0 {
			valid = false
		}
	}
	if !valid || clusters < 1 || clusters > 3 || len(s.Monogram) > 64 {
		add("monogram", "monogram")
	}
	for _, colour := range []struct{ path, value string }{{"primary", s.Primary}, {"secondary", s.Secondary}} {
		if !hexColour.MatchString(colour.value) {
			add(colour.path, "colour")
		}
	}
	if hexColour.MatchString(s.Primary) && hexColour.MatchString(s.Secondary) {
		if _, err := Derive(s.Primary, s.Secondary); err != nil {
			add("primary", "contrast")
			add("secondary", "contrast")
		}
	}
	for slot, icon := range s.MenuIcons {
		if !strings.Contains("|home|writing|learning|docs|about|", "|"+slot+"|") || !icons[icon] {
			add("menu_icons."+slot, "icon")
		}
	}
	for _, menu := range []struct {
		path  string
		items *[]MenuItem
	}{{"header_menu", s.HeaderMenu}, {"footer_menu", s.FooterMenu}} {
		if menu.items != nil {
			issues = append(issues, menuIssues(menu.path, *menu.items)...)
		}
	}
	for locale, key := range s.FrontPages {
		if !slices.Contains(config.SupportedLocales(), locale) || !menuPageKey.MatchString(key) {
			add("front_pages."+locale, "menu_page")
		}
	}
	if s.LogoMode == "image" && s.LogoID == "" {
		add("logo_media_id", "logo_image")
	}
	return issues
}

func menuIssues(path string, items []MenuItem) []FieldIssue {
	if len(items) > 12 {
		return []FieldIssue{{path, "limit"}}
	}
	var issues []FieldIssue
	seen := map[string]bool{}
	targets := map[string]bool{}
	count := 0
	var visit func(string, []MenuItem, int)
	visit = func(path string, items []MenuItem, level int) {
		if len(items) > 12 || (level > 2 && len(items) != 0) {
			issues = append(issues, FieldIssue{path, "limit"})
			return
		}
		for i, item := range items {
			count++
			if count > 12 {
				issues = append(issues, FieldIssue{path, "limit"})
				return
			}
			row := path + "." + strconv.Itoa(i)
			if !stableID.MatchString(item.ID) || seen[item.ID] {
				issues = append(issues, FieldIssue{row + ".id", "id"})
			}
			seen[item.ID] = true
			if item.Target != "resource" && item.Resource != nil {
				issues = append(issues, FieldIssue{row + ".target", "menu_target"})
			}
			switch item.Target {
			case "home", "writing", "learning", "docs", "about":
				if targets[item.Target] || item.URL != "" || len(item.Label) != 0 || item.PageKey != "" {
					issues = append(issues, FieldIssue{row + ".target", "menu_target"})
				}
				targets[item.Target] = true
			case "custom":
				if item.PageKey != "" {
					issues = append(issues, FieldIssue{row + ".target", "menu_target"})
				}
				if _, ok := render.SafeLink(item.URL); !ok || !safeURL(item.URL) {
					issues = append(issues, FieldIssue{row + ".url", "url"})
				}
				if strings.TrimSpace(item.Label["en"]) == "" {
					issues = append(issues, FieldIssue{row + ".label.en", "required"})
				} else if !localized(item.Label, 80) {
					issues = append(issues, FieldIssue{row + ".label", "text"})
				}
			case "page":
				if !menuPageKey.MatchString(item.PageKey) {
					issues = append(issues, FieldIssue{row + ".page_key", "menu_page"})
				}
				if item.URL != "" || len(item.Label) != 0 {
					issues = append(issues, FieldIssue{row + ".target", "menu_target"})
				}
			case "resource":
				if item.Resource == nil || !item.Resource.Valid() {
					issues = append(issues, FieldIssue{row + ".resource", "menu_resource"})
				}
				if item.URL != "" || item.PageKey != "" || len(item.Label) != 0 {
					issues = append(issues, FieldIssue{row + ".target", "menu_target"})
				}
			default:
				issues = append(issues, FieldIssue{row + ".target", "menu_target"})
			}
			if len(item.Children) > 0 {
				visit(row+".children", item.Children, level+1)
			}
		}
	}
	visit(path, items, 1)
	return issues
}

func (s *Service) validateTheme(ctx context.Context, q theme.Query, kind string, snapshot json.RawMessage) error {
	if kind != "site" {
		return nil
	}
	var site Site
	if err := json.Unmarshal(snapshot, &site); err != nil {
		return err
	}
	_, ok, err := s.Themes.Appearance(ctx, q, site.PublicTheme)
	if err != nil {
		return err
	}
	if !ok {
		return invalidField("public_theme", "public_theme")
	}
	return nil
}
