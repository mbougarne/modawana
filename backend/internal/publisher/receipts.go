package publisher

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/mbougarne/modawana/backend/internal/locale"
)

const receiptPageSize = 20

var ErrReceiptCursor = errors.New("invalid receipt cursor")
var blogRevisionID = regexp.MustCompile(`^[a-f0-9]{32}$`)

type LessonReceiptPage struct {
	Configured bool                    `json:"configured"`
	Items      []LessonDeliveryReceipt `json:"items"`
	NextCursor string                  `json:"next_cursor,omitempty"`
}

type LessonDeliveryReceipt struct {
	Key            string             `json:"key"`
	Locale         string             `json:"locale,omitempty"`
	Collection     string             `json:"collection_key,omitempty"`
	SourceRevision string             `json:"source_revision,omitempty"`
	Review         string             `json:"review,omitempty"`
	Recovery       string             `json:"recovery"`
	Blog           DestinationReceipt `json:"blog"`
	Notion         DestinationReceipt `json:"notion"`
}

type DestinationReceipt struct {
	Status      string `json:"status,omitempty"`
	Outcome     string `json:"confirmed_outcome,omitempty"`
	ID          string `json:"id,omitempty"`
	Version     int64  `json:"version,omitempty"`
	URL         string `json:"url,omitempty"`
	ConfirmedAt string `json:"confirmed_at,omitempty"`
}

func openReceiptState(dir string) (*os.Root, error) {
	if !filepath.IsAbs(dir) {
		return nil, errors.New("runner state directory must be absolute")
	}
	info, err := os.Lstat(dir)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() || info.Mode()&0077 != 0 {
		return nil, errors.New("runner state directory must be private and not a symlink")
	}
	root, err := os.OpenRoot(dir)
	if err != nil {
		return nil, err
	}
	opened, err := root.Stat(".")
	if err != nil || !os.SameFile(info, opened) {
		root.Close()
		return nil, errors.New("runner state directory changed while opening")
	}
	return root, nil
}

func generationFile(key string) string { return "generation-" + key + ".json" }

func scheduledManifest(root *os.Root, key string) (*Delivery, error) {
	var record generationRecord
	if err := readRunnerJSON(root, generationFile(key), &record); err != nil {
		return nil, err
	}
	in := record.Manifest
	if in != nil && (in.Key != key || !locale.Valid(in.Locale) || !sourceKey.MatchString(in.SourceRevision) ||
		!pageID.MatchString(in.NotionParent) || !deliveryKey.MatchString(in.Draft.CollectionKey) ||
		in.Draft.Kind != "lesson" || in.Draft.ExpectedVersion == nil) {
		return nil, errors.New("invalid saved lesson manifest")
	}
	return in, nil
}

// ResumeScheduled retries only the named manifest and requires its existing
// checkpoint under Deliver's exclusive lock. A missing checkpoint may conceal
// an earlier ambiguous create, so resuming cannot initialize new state.
func ResumeScheduled(ctx context.Context, client *Client, notion NotionDelivery, dir, key, language, revision string) (DeliveryState, error) {
	if !deliveryKey.MatchString(key) || !locale.Valid(language) || !sourceKey.MatchString(revision) {
		return DeliveryState{}, errors.New("valid key, locale and source revision are required")
	}
	root, err := openReceiptState(dir)
	if err != nil {
		return DeliveryState{}, err
	}
	defer root.Close()
	in, err := scheduledManifest(root, key)
	if err != nil || in == nil || in.Locale != language || in.SourceRevision != revision {
		return DeliveryState{}, errors.New("saved lesson does not match the requested source revision and locale")
	}
	return deliver(ctx, client, notion, dir, *in, true)
}

// LessonReceipts projects only scheduled checkpoints for the current blog.
// Operator files stay in place. The response omits manifests, provider output,
// private filesystem paths, and raw error strings.
func LessonReceipts(ctx context.Context, dir, origin, cursor string) (LessonReceiptPage, error) {
	out := LessonReceiptPage{Configured: dir != "", Items: []LessonDeliveryReceipt{}}
	if cursor != "" && !deliveryKey.MatchString(cursor) {
		return out, ErrReceiptCursor
	}
	if dir == "" {
		return out, nil
	}
	root, err := openReceiptState(dir)
	if os.IsNotExist(err) {
		return out, nil
	}
	if err != nil {
		return out, err
	}
	defer root.Close()
	f, err := root.Open(".")
	if err != nil {
		return out, err
	}
	entries, err := f.ReadDir(-1)
	f.Close()
	if err != nil {
		return out, err
	}
	keys := make([]string, 0, len(entries))
	for _, entry := range entries {
		key, ok := strings.CutPrefix(entry.Name(), "generation-")
		if !ok {
			continue
		}
		key, ok = strings.CutSuffix(key, ".json")
		if ok && deliveryKey.MatchString(key) && (cursor == "" || key < cursor) {
			keys = append(keys, key)
		}
	}
	sort.Sort(sort.Reverse(sort.StringSlice(keys)))
	if len(keys) > receiptPageSize {
		keys = keys[:receiptPageSize]
		out.NextCursor = keys[len(keys)-1]
	}
	for _, key := range keys {
		if err := ctx.Err(); err != nil {
			return out, err
		}
		in, err := scheduledManifest(root, key)
		if err != nil {
			out.Items = append(out.Items, LessonDeliveryReceipt{Key: key, Recovery: "inspect_checkpoint"})
			continue
		}
		if in != nil {
			out.Items = append(out.Items, lessonReceipt(root, strings.TrimSuffix(origin, "/"), *in))
		}
	}
	return out, nil
}

func lessonReceipt(root *os.Root, origin string, in Delivery) LessonDeliveryReceipt {
	out := LessonDeliveryReceipt{Key: in.Key, Locale: in.Locale, SourceRevision: in.SourceRevision,
		Collection: in.Draft.CollectionKey, Review: "owner", Recovery: "wait",
		Blog: DestinationReceipt{Status: "pending"}, Notion: DestinationReceipt{Status: "pending"}}
	if in.AutoPublish {
		out.Review = "policy"
	}
	var state DeliveryState
	checkpoint := in.Key + "-" + in.Locale
	err := readRunnerJSON(root, checkpoint+".json", &state)
	if err == nil && checkpointMatches(state, in, fingerprint(in), origin) {
		out.Blog = projectBlog(state.Blog, in.AutoPublish)
		out.Notion = projectNotion(state.Notion)
		out.Recovery = "resume"
		if state.Blog.ReviewRequired {
			out.Review = "owner"
		}
		if state.Blog.State == "done" && state.Notion.State == "done" {
			out.Recovery = "complete"
		} else if out.Notion.Status == "uncertain" || out.Notion.Status == "attempting" {
			out.Recovery = "reconcile"
		}
	} else if !os.IsNotExist(err) {
		out.Blog, out.Notion = DestinationReceipt{}, DestinationReceipt{}
		out.Recovery = "inspect_checkpoint"
	}
	if _, err := root.Lstat(checkpoint + ".lock"); err == nil {
		out.Recovery = "locked"
	} else if !os.IsNotExist(err) {
		out.Recovery = "inspect_checkpoint"
	}
	return out
}

func receiptStatus(value string) string {
	switch value {
	case "pending", "draft", "failed", "uncertain", "attempting", "done":
		return value
	default:
		return "unavailable"
	}
}

func receiptTime(value string) string {
	t, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		return ""
	}
	return t.UTC().Format(time.RFC3339Nano)
}

func projectBlog(d Destination, autoPublish bool) DestinationReceipt {
	out := DestinationReceipt{Status: receiptStatus(d.State)}
	if blogRevisionID.MatchString(d.ID) && d.Version > 0 {
		out.ID, out.Version, out.ConfirmedAt = d.ID, d.Version, receiptTime(d.ConfirmedAt)
		out.Outcome = "draft_saved"
		if d.State == "done" && autoPublish {
			out.Outcome = "published"
		}
	}
	return out
}

func projectNotion(d Destination) DestinationReceipt {
	out := DestinationReceipt{Status: receiptStatus(d.State)}
	if d.State == "done" && pageID.MatchString(d.ID) {
		out.ID, out.ConfirmedAt = strings.ToLower(strings.ReplaceAll(d.ID, "-", "")), receiptTime(d.ConfirmedAt)
		out.Outcome = "page_confirmed"
		out.URL = "https://www.notion.so/" + out.ID
	}
	return out
}
