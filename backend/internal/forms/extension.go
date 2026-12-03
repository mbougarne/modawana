package forms

import "github.com/mbougarne/modawana/backend/internal/extension"

func (*Service) Slug() string { return "lead-forms" }

func (*Service) Register(r *extension.Registrar) error {
	return r.Contribution(extension.Contribution{
		Kind: extension.EditorPanel, Key: "placement", Version: 1,
		Target: extension.LeadFormsEditor,
		Label:  extension.LocalizedText{"en": "Lead forms", "ar": "نماذج العملاء المحتملين", "fr": "Formulaires de contact"},
	}, nil)
}
