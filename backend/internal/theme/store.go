package theme

import "html/template"

type StoreView struct {
	Title, URL, Back, BackURL                                               string
	Search, SearchLabel, Submit, CategoryLabel, Empty, Next, NextURL, Error string
	CartLabel, CartURL, AddLabel, AddedLabel, CartFull, CartFailed          string
	Checkout                                                                bool
	Categories                                                              []Choice
	Products                                                                []StoreProduct
	Product                                                                 *StoreProduct
}

type StoreProduct struct {
	Title, Description, URL, Price string
	// DescriptionHTML is sanitized renderer output; empty means plain text.
	DescriptionHTML template.HTML
	Images          []StoreImage
	Variants        []StoreVariant
}

type StoreImage struct{ URL, Alt string }

type StoreVariant struct {
	SKU, Name, Price, Availability string
	InStock                        bool
}
