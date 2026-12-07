package extension

import (
	"encoding/json"

	"github.com/mbougarne/modawana/backend/internal/locale"
)

// Recipe is an approved library entry. Each locale contains an existing page
// block document. Inserting it creates independent, editable draft blocks.
type Recipe struct {
	Description LocalizedText              `json:"description"`
	Documents   map[string]json.RawMessage `json:"documents"`
}

func (r *Recipe) valid() bool {
	if r == nil || !validLocalized(r.Description, 240) || len(r.Documents["en"]) == 0 {
		return false
	}
	for lang, doc := range r.Documents {
		if !locale.Valid(lang) || len(doc) == 0 || len(doc) > 24<<10 || !json.Valid(doc) {
			return false
		}
	}
	return true
}
