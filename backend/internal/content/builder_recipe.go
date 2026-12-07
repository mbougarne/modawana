package content

import (
	"fmt"
	"maps"
	"slices"

	"github.com/mbougarne/modawana/backend/internal/extension"
)

// ValidateBuilderRecipe checks pack content with the same document parser as
// a saved page. A distributable recipe is independent of tenant records and
// can only depend on core blocks and schemas included in its own package.
func ValidateBuilderRecipe(slug string, contributions []extension.Contribution, recipe *extension.Recipe) error {
	schemas := map[string]extension.Contribution{}
	for _, c := range contributions {
		if c.Schema != nil {
			schemas[slug+"."+c.Key] = c
		}
	}
	for _, locale := range slices.Sorted(maps.Keys(recipe.Documents)) {
		doc, refs, err := parsePageBlocks(recipe.Documents[locale], nil)
		if err != nil || len(doc.Blocks) == 0 {
			return fmt.Errorf("%s: invalid page block document", locale)
		}
		if len(refs.media)+len(refs.forms)+len(refs.pluginForms)+len(refs.resources) != 0 {
			return fmt.Errorf("%s: recipes cannot bind site-specific media, forms or resources", locale)
		}
		for _, block := range refs.extensionBlocks {
			schema, ok := schemas[block.Type]
			if !ok || schema.Version != block.Version {
				return fmt.Errorf("%s: undeclared block %s v%d", locale, block.Type, block.Version)
			}
			if _, valid := schema.Schema.Properties(block.Properties); !valid {
				return fmt.Errorf("%s: invalid properties for %s", locale, block.Type)
			}
		}
	}
	return nil
}
