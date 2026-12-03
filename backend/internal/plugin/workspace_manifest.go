package plugin

import (
	"fmt"
	"net/mail"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/mbougarne/modawana/backend/internal/extension"
)

// Workspace is a host-rendered contribution. Its key is the storage namespace
// within one approved installation. Actions declare state transitions.
type Workspace struct {
	Version      int                     `json:"version"`
	Key          string                  `json:"key"`
	Label        extension.LocalizedText `json:"label"`
	TitleField   string                  `json:"title_field"`
	InitialState string                  `json:"initial_state"`
	Fields       []WorkspaceField        `json:"fields"`
	States       []WorkspaceState        `json:"states"`
	Actions      []WorkspaceAction       `json:"actions"`
}

type WorkspaceField struct {
	Key      string                  `json:"key"`
	Label    extension.LocalizedText `json:"label"`
	Type     string                  `json:"type"`
	Required bool                    `json:"required,omitempty"`
}

type WorkspaceState struct {
	Key   string                  `json:"key"`
	Label extension.LocalizedText `json:"label"`
}

type WorkspaceAction struct {
	Key   string                  `json:"key"`
	Label extension.LocalizedText `json:"label"`
	From  []string                `json:"from"`
	To    string                  `json:"to"`
}

func (m Manifest) validateWorkspace() error {
	if m.Capability("workspace") != (m.Workspace != nil) || (m.Workspace != nil && m.HostAPIVersion < 7) {
		return fmt.Errorf("%w: a workspace requires host API 7 and the workspace capability", ErrManifest)
	}
	if m.Workspace != nil && !m.Workspace.valid() {
		return fmt.Errorf("%w: invalid workspace declaration", ErrManifest)
	}
	return nil
}

func (w Workspace) valid() bool {
	if w.Version != 1 || !capabilityName.MatchString(w.Key) || !validLabels(w.Label) ||
		len(w.Fields) < 1 || len(w.Fields) > 8 || len(w.States) < 2 || len(w.States) > 8 ||
		len(w.Actions) < 1 || len(w.Actions) > 12 {
		return false
	}
	fields := make(map[string]WorkspaceField, len(w.Fields))
	for _, field := range w.Fields {
		if _, taken := fields[field.Key]; taken || !capabilityName.MatchString(field.Key) ||
			!validLabels(field.Label) || (field.Type != "text" && field.Type != "email") {
			return false
		}
		fields[field.Key] = field
	}
	if title := fields[w.TitleField]; title.Type != "text" || !title.Required {
		return false
	}
	states := make(map[string]bool, len(w.States))
	for _, state := range w.States {
		if states[state.Key] || !capabilityName.MatchString(state.Key) || !validLabels(state.Label) {
			return false
		}
		states[state.Key] = true
	}
	if !states[w.InitialState] {
		return false
	}
	actions := map[string]bool{"create": true}
	for _, action := range w.Actions {
		if !capabilityName.MatchString(action.Key) || actions[action.Key] || !validLabels(action.Label) ||
			!states[action.To] || len(action.From) == 0 {
			return false
		}
		actions[action.Key] = true
		taken := map[string]bool{action.To: true}
		for _, from := range action.From {
			if taken[from] || !states[from] {
				return false
			}
			taken[from] = true
		}
	}
	return true
}

const workspaceFieldLimit = 200

func (w Workspace) normalize(fields map[string]string) (map[string]string, bool) {
	out := make(map[string]string, len(fields))
	for _, field := range w.Fields {
		raw, provided := fields[field.Key]
		value := strings.TrimSpace(raw)
		if (field.Required && value == "") || !boundedText(raw, workspaceFieldLimit*utf8.UTFMax) ||
			!utf8.ValidString(raw) || utf8.RuneCountInString(raw) > workspaceFieldLimit {
			return nil, false
		}
		if field.Type == "email" && value != "" {
			addr, err := mail.ParseAddress(value)
			if err != nil || addr.Address != value {
				return nil, false
			}
		}
		if provided {
			out[field.Key] = value
		}
	}
	return out, len(out) == len(fields)
}

func (w Workspace) transition(action, from string) (string, bool) {
	for _, candidate := range w.Actions {
		if candidate.Key == action && slices.Contains(candidate.From, from) {
			return candidate.To, true
		}
	}
	return "", false
}
