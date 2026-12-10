package content

import (
	"testing"

	"github.com/mbougarne/modawana/backend/internal/resource"
)

func TestPluginLinkWithinNestedGroupsAndColumns(t *testing.T) {
	body := []byte(`{
		"version":1,"blocks":[{"id":"outer","type":"core.columns","version":1,"properties":{
			"columns":[[{"id":"inner","type":"core.columns","version":1,"properties":{
				"columns":[[{"id":"feature","type":"sampler.feature","version":2,"properties":{
					"groups":[{"items":[{"destination":{"$type":"link","resource":{"kind":"article","key":"reference"}}}]}]
				}}],[]]
			}}],[]]
		}}]
	}`)
	_, refs, err := parsePageBlocks(body, nil)
	if err != nil {
		t.Fatal(err)
	}
	want := resource.Reference{Kind: "article", Key: "reference"}
	if ref := refs.resources[pluginPlacement("feature/groups/0/items/0/destination")]; ref != want {
		t.Fatalf("got nested resource %+v, want %+v", ref, want)
	}
}
