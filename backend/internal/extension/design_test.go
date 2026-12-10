package extension

import (
	"errors"
	"testing"
)

func TestBuilderDesignControls(t *testing.T) {
	label := LocalizedText{"en": "Block styles"}
	for _, c := range []Contribution{
		{Kind: BuilderDesign, Key: "styles", Version: 2, Target: "block_styles", Label: label},
		{Kind: BuilderDesign, Key: "styles", Version: 1, Target: "fonts", Label: label},
		{Kind: BuilderDesign, Key: "styles", Version: 1, Target: "page_styles", Label: label, Text: label},
	} {
		if err := ValidateContributions("pro", []Contribution{c}); !errors.Is(err, ErrInvalid) {
			t.Errorf("invalid design control was accepted: %+v", c)
		}
	}
	enabled := true
	h := NewHost(nil)
	if h.DesignControl("block_styles") {
		t.Fatal("an empty host reported a design control")
	}
	err := h.Install(declared{"pro", func(r *Registrar) error {
		return r.Contribution(Contribution{Kind: BuilderDesign, Key: "styles", Version: 1, Target: "block_styles", Label: label},
			func() bool { return enabled })
	}})
	if err != nil {
		t.Fatal(err)
	}
	if !h.DesignControl("block_styles") || h.DesignControl("page_styles") {
		t.Fatal("design controls do not follow the declaration")
	}
	enabled = false
	if h.DesignControl("block_styles") {
		t.Fatal("a disabled plugin still unlocks its design control")
	}
	var missing *Host
	if missing.DesignControl("block_styles") {
		t.Fatal("a nil host reported a design control")
	}
}
