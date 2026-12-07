package plugin

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/mbougarne/modawana/backend/internal/extension"
)

func TestBuilderSchemaManifestBounds(t *testing.T) {
	const slug = "builder-sampler"
	raw := fixtureFile(t, "../../../examples/plugins/builder-sampler/manifest.json")
	for _, tc := range []struct {
		name   string
		change func(*Manifest)
	}{
		{"old-host", func(m *Manifest) { m.HostAPIVersion = 7 }},
		{"legacy-contract", func(m *Manifest) { m.Contributions[0].Version = 1 }},
		{"unknown-icon", func(m *Manifest) { m.Contributions[0].Schema.Icon = "remote" }},
		{"unknown-primitive", func(m *Manifest) { m.Contributions[0].Schema.Layout.Kind = "html" }},
		{"untyped-binding", func(m *Manifest) { m.Contributions[0].Schema.Layout.Children[0].Field = "cover" }},
		{"untyped-condition", func(m *Manifest) { m.Contributions[0].Schema.Layout.Children[0].When = "title" }},
		{"duplicate-field", func(m *Manifest) {
			schema := m.Contributions[0].Schema
			schema.Fields = append(schema.Fields, schema.Fields[0])
		}},
		{"unbounded-layout", func(m *Manifest) {
			schema := m.Contributions[0].Schema
			list := &schema.Layout.Children[6]
			for len(list.Children) < 28 {
				list.Children = append(list.Children, list.Children[0])
			}
		}},
		{"invalid-migration-default", func(m *Manifest) {
			m.Contributions[0].Version = 3
			m.Contributions[0].Schema.Migrations = []extension.BlockMigration{
				{From: 2, Default: map[string]json.RawMessage{"minutes": json.RawMessage(`"three"`)}},
			}
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			manifest, err := ParseManifest(raw, slug)
			if err != nil {
				t.Fatal(err)
			}
			tc.change(&manifest)
			bad, err := json.Marshal(manifest)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := ParseManifest(bad, slug); !errors.Is(err, ErrManifest) {
				t.Fatal("invalid schema was accepted", err)
			}
		})
	}
}
