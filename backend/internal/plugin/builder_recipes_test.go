package plugin

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/extension"
)

func TestBuilderRecipeManifest(t *testing.T) {
	const slug = "builder-sampler"
	const example = `{"version":1,"blocks":[
		{"id":"intro","type":"core.heading","version":1,"properties":{"text":"Intro","level":2}},
		{"id":"story","type":"builder-sampler.feature","version":2,"properties":{"title":"A story"}}
	]}`
	source := fixtureFile(t, "../../../examples/plugins/builder-sampler/manifest.json")
	recipeManifest := func(t *testing.T, body string) Manifest {
		t.Helper()
		manifest, err := ParseManifest(source, slug)
		if err != nil {
			t.Fatal(err)
		}
		manifest.HostAPIVersion = 9
		manifest.Contributions = append(manifest.Contributions, extension.Contribution{
			Kind: extension.BuilderRecipe, Key: "story-template", Target: "template", Version: 1,
			Label: extension.LocalizedText{"en": "Story template"},
			Recipe: &extension.Recipe{Description: extension.LocalizedText{"en": "An introductory story."},
				Documents: map[string]json.RawMessage{"en": json.RawMessage(body)}},
		})
		return manifest
	}
	verify := func(t *testing.T, manifest Manifest, valid bool) {
		t.Helper()
		raw, err := json.Marshal(manifest)
		if err != nil {
			t.Fatal(err)
		}
		_, err = ParseManifest(raw, slug)
		if valid && err != nil || !valid && !errors.Is(err, ErrManifest) {
			t.Fatalf("valid=%v: %v", valid, err)
		}
	}
	verify(t, recipeManifest(t, example), true)
	oldHost := recipeManifest(t, example)
	oldHost.HostAPIVersion = 8
	verify(t, oldHost, false)
	unknownLocale := recipeManifest(t, example)
	unknownLocale.Contributions[2].Recipe.Documents["zz"] = json.RawMessage(example)
	verify(t, unknownLocale, false)
	for _, invalid := range []string{
		`{"version":1,"blocks":[]}`,
		`{"version":2,"blocks":[{"id":"story","type":"builder-sampler.feature","version":2,"properties":{"title":"A story"}}]}`,
		`{"version":1,"blocks":[{"id":"story","type":"builder-sampler.feature","version":2,"properties":{}}]}`,
		`{"version":1,"blocks":[{"id":"story","type":"builder-sampler.feature","version":3,"properties":{"title":"A story"}}]}`,
		`{"version":1,"blocks":[{"id":"story","type":"unrelated.feature","version":2,"properties":{"title":"A story"}}]}`,
		`{"version":1,"blocks":[{"id":"story","type":"not-a-core-block","version":1,"properties":{"text":"Intro","level":2}}]}`,
		`{"version":1,"blocks":[{"id":"image","type":"core.image","version":1,"properties":{"media_id":"0123456789abcdef0123456789abcdef","alt":"Photo"}}]}`,
		`{"version":1,"blocks":[{"id":"lead","type":"core.form","version":1,"properties":{"form_key":"signup","form_version":1}}]}`,
		`{"version":1,"blocks":[{"id":"link","type":"core.button","version":1,"properties":{"label":"Learn more","resource":{"kind":"article","key":"local-story"}}}]}`,
		`{"version":1,"blocks":[{"id":"intro","type":"core.heading","version":1,"properties":{"text":"A","level":2}},{"id":"intro","type":"core.heading","version":1,"properties":{"text":"B","level":2}}]}`,
	} {
		verify(t, recipeManifest(t, invalid), false)
	}
}

func TestBuilderDesignManifest(t *testing.T) {
	const slug = "builder-sampler"
	source := fixtureFile(t, "../../../examples/plugins/builder-sampler/manifest.json")
	for _, api := range []int{9, 10} {
		manifest, err := ParseManifest(source, slug)
		if err != nil {
			t.Fatal(err)
		}
		manifest.HostAPIVersion = api
		manifest.Contributions = append(manifest.Contributions, extension.Contribution{
			Kind: extension.BuilderDesign, Key: "block-styles", Target: "block_styles", Version: 1,
			Label: extension.LocalizedText{"en": "Block styles"},
		})
		raw, err := json.Marshal(manifest)
		if err != nil {
			t.Fatal(err)
		}
		_, err = ParseManifest(raw, slug)
		if api == 10 && err != nil || api == 9 && !errors.Is(err, ErrManifest) {
			t.Fatalf("host API %d: %v", api, err)
		}
	}
}
