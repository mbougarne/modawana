package resource

import (
	"regexp"

	"github.com/mbougarne/modawana/backend/internal/locale"
)

var contentKey = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,119}$`)

// Reference keeps the destination identity separate from its current URL.
type Reference struct {
	Kind     string `json:"kind"`
	Key      string `json:"key"`
	Fallback string `json:"fallback_locale,omitempty"`
}

func (r Reference) Valid() bool {
	switch r.Kind {
	case "page", "article", "doc", "lesson":
		return contentKey.MatchString(r.Key) && (r.Fallback == "" || locale.Valid(r.Fallback))
	default:
		return false
	}
}

type Destination struct {
	Title  string `json:"title,omitempty"`
	URL    string `json:"url,omitempty"`
	Locale string `json:"locale,omitempty"`
	Reason string `json:"reason,omitempty"`
}
