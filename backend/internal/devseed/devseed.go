// Package devseed fills a development data root with sample content so each
// public theme can be previewed with posts, pages, a course and products.
// It writes through the same services as the admin, never in production.
package devseed

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"

	"github.com/mbougarne/modawana/backend/internal/content"
	"github.com/mbougarne/modawana/backend/internal/db"
	"github.com/mbougarne/modawana/backend/internal/media"
	"github.com/mbougarne/modawana/backend/internal/store"
)

// Prefix marks every key the seed creates, so sample items are easy to find.
const Prefix = "sample-"

// ErrSeeded reports that the sample content is already present.
var ErrSeeded = errors.New("sample content already exists in this data directory")

// ErrNoOwner reports that the owner must be set up before seeding.
var ErrNoOwner = errors.New("set up the owner first: node scripts/project.mjs bootstrap")

// Services are the write paths the seed uses.
type Services struct {
	DB      *sql.DB
	Content *content.Service
	Media   *media.Service
	Store   *store.Service
}

// Summary counts what the seed created.
type Summary struct {
	Articles    int `json:"articles"`
	Pages       int `json:"pages"`
	Lessons     int `json:"lessons"`
	Products    int `json:"products"`
	Translation int `json:"translations"`
	Images      int `json:"images"`
}

type text struct{ en, fr, ar string }

type entry struct {
	key, kind, slug, category string
	tags                      []string
	title, summary, body      text
	cover                     [2]color.RGBA
	translated                bool
}

var (
	ink    = color.RGBA{0x1d, 0x1f, 0x23, 0xff}
	blue   = color.RGBA{0x2b, 0x44, 0xc4, 0xff}
	amber  = color.RGBA{0xf2, 0xb3, 0x3d, 0xff}
	green  = color.RGBA{0x2f, 0x7d, 0x5b, 0xff}
	coral  = color.RGBA{0xe0, 0x6c, 0x4f, 0xff}
	paper  = color.RGBA{0xf4, 0xf1, 0xea, 0xff}
	violet = color.RGBA{0x6a, 0x4c, 0xb8, 0xff}
)

var terms = []struct {
	kind, key, slug string
	label           text
}{
	{"category", Prefix + "engineering", "engineering", text{"Engineering", "Ingénierie", "الهندسة"}},
	{"category", Prefix + "notes", "notes", text{"Field notes", "Notes de terrain", "ملاحظات ميدانية"}},
	{"tag", Prefix + "go", "go", text{"Go", "Go", "Go"}},
	{"tag", Prefix + "react", "react", text{"React", "React", "React"}},
	{"tag", Prefix + "design-systems", "design-systems", text{"Design systems", "Systèmes de design", "أنظمة التصميم"}},
	{"tag", Prefix + "streaming", "streaming", text{"Streaming", "Streaming", "البث"}},
}

var articles = []entry{
	{
		key: Prefix + "offline-first", kind: "article", slug: "offline-first-reading-list",
		category: Prefix + "engineering", tags: []string{Prefix + "go", Prefix + "react"},
		title: text{
			"Building an offline-first reading list",
			"Construire une liste de lecture hors ligne d’abord",
			"بناء قائمة قراءة تعمل دون اتصال أولًا",
		},
		summary: text{
			"Keeping a small reading app useful on a train with no signal.",
			"Garder une petite application de lecture utile dans un train sans réseau.",
			"كيف تبقى تطبيقة قراءة صغيرة مفيدة في قطار بلا تغطية.",
		},
		body: text{
			"Most of my reading happens on trains, and most trains lose signal between stations. " +
				"This post walks through the small decisions that made a reading list work offline first.\n\n" +
				"## Store before you fetch\n\nEvery saved link is written to local storage before any request leaves the device. " +
				"The network becomes a way to enrich an entry, not a requirement for keeping it.\n\n" +
				"## Sync as a queue\n\nChanges are appended to a queue with a stable identifier, so retries are safe and the server can ignore duplicates.\n\n" +
				"```go\ntype Change struct {\n\tID   string\n\tKind string\n\tAt   time.Time\n}\n```\n\n" +
				"## What I would change\n\nI would measure storage use earlier. Cached articles grow faster than you expect.",
			"Je lis surtout dans le train, et le réseau disparaît souvent entre deux gares. " +
				"Voici les petites décisions qui ont rendu une liste de lecture utilisable hors ligne.\n\n" +
				"## Enregistrer avant de charger\n\nChaque lien est écrit localement avant toute requête. Le réseau enrichit une entrée ; il n’est pas nécessaire pour la garder.\n\n" +
				"## Synchroniser par file\n\nLes changements rejoignent une file avec un identifiant stable : les nouvelles tentatives sont sûres.",
			"أقرأ غالبًا في القطار، والتغطية تنقطع كثيرًا بين المحطات. " +
				"هذه القرارات الصغيرة التي جعلت قائمة القراءة تعمل دون اتصال أولًا.\n\n" +
				"## الحفظ قبل الجلب\n\nيُحفظ كل رابط محليًا قبل أي طلب. الشبكة تُثري المدخل ولا تشترط وجوده.\n\n" +
				"## المزامنة عبر طابور\n\nتُضاف التغييرات إلى طابور بمعرّف ثابت، فتصبح إعادة المحاولة آمنة.",
		},
		cover:      [2]color.RGBA{blue, amber},
		translated: true,
	},
	{
		key: Prefix + "design-tokens", kind: "article", slug: "design-tokens-naming",
		category: Prefix + "notes", tags: []string{Prefix + "design-systems"},
		title: text{
			"What design tokens taught us about naming",
			"Ce que les jetons de design nous ont appris sur le nommage",
			"ما علّمتنا إياه رموز التصميم عن التسمية",
		},
		summary: text{
			"Names that describe intent survive redesigns; names that describe colour do not.",
			"Les noms qui décrivent l’intention survivent aux refontes ; ceux qui décrivent la couleur, non.",
			"الأسماء التي تصف الغرض تصمد أمام إعادة التصميم، أما أسماء الألوان فلا.",
		},
		body: text{
			"Our first token file had names like `blue-500`. Six months later, the brand colour was green and every name was a lie.\n\n" +
				"## Name the job\n\nWe renamed tokens after what they do: `accent`, `surface`, `hairline`. A redesign now changes values, not names.\n\n" +
				"## Keep a small vocabulary\n\nFewer than forty tokens cover every screen. When someone asks for a new one, we first look for the job it repeats.\n\n" +
				"> A token is a promise about meaning, not a paint chip.",
			"Notre premier fichier de jetons contenait des noms comme `blue-500`. Six mois plus tard, la marque était verte.\n\n" +
				"## Nommer la fonction\n\nNous nommons désormais les jetons selon leur rôle : `accent`, `surface`, `hairline`.",
			"احتوى ملف الرموز الأول على أسماء مثل `blue-500`. وبعد ستة أشهر صار لون الهوية أخضر.\n\n" +
				"## سمِّ الوظيفة\n\nصرنا نسمي الرموز بحسب دورها: `accent` و`surface` و`hairline`.",
		},
		cover:      [2]color.RGBA{violet, paper},
		translated: true,
	},
	{
		key: Prefix + "stream-latency", kind: "article", slug: "measuring-stream-latency",
		category: Prefix + "engineering", tags: []string{Prefix + "streaming"},
		title:   text{en: "Measuring latency in a live stream"},
		summary: text{en: "Glass-to-glass numbers, and why the player is usually the slowest part."},
		body: text{en: "Latency is easy to argue about and hard to measure. We started with a clock on camera and a phone recording the screen.\n\n" +
			"## The budget\n\n| Stage | Time |\n| --- | --- |\n| Capture and encode | 0.4 s |\n| Packaging | 2.0 s |\n| Player buffer | 6.0 s |\n\n" +
			"The player buffer dominated. Shorter segments helped less than a smaller target buffer."},
		cover: [2]color.RGBA{green, ink},
	},
	{
		key: Prefix + "slow-week", kind: "article", slug: "notes-from-a-slow-week",
		category: Prefix + "notes",
		title:    text{en: "Notes from a slow week"},
		summary:  text{en: "Three small things worth writing down."},
		body: text{en: "1. Reading code aloud finds bugs that reading silently misses.\n" +
			"2. A checklist beats a memory, even for a two-step release.\n" +
			"3. The best meeting this week was the one we cancelled."},
	},
}

var pages = []entry{
	{
		key: Prefix + "about", kind: "page", slug: "about",
		title:   text{"About this site", "À propos de ce site", "عن هذا الموقع"},
		summary: text{"Who writes here and why.", "Qui écrit ici, et pourquoi.", "من يكتب هنا ولماذا."},
		body: text{
			"This is a sample page created for theme previews. It shows headings, a list and a quote.\n\n" +
				"## What you will find\n\n- Notes on building software\n- Short courses\n- A small shop\n\n> Write things down; future you is a different person.",
			"Ceci est une page d’exemple pour prévisualiser les thèmes.\n\n## Ce que vous trouverez\n\n- Des notes sur le logiciel\n- De courts cours\n- Une petite boutique",
			"هذه صفحة نموذجية لمعاينة السمات.\n\n## ما ستجده هنا\n\n- ملاحظات عن بناء البرمجيات\n- دورات قصيرة\n- متجر صغير",
		},
		cover:      [2]color.RGBA{coral, paper},
		translated: true,
	},
	{
		key: Prefix + "uses", kind: "page", slug: "uses",
		title:   text{en: "Uses"},
		summary: text{en: "Tools on the desk this year."},
		body:    text{en: "## Software\n\n- An editor with few plugins\n- A terminal multiplexer\n\n## Hardware\n\n- A laptop, a notebook and a pencil"},
	},
}

var lessons = []entry{
	{key: Prefix + "go-lesson-1", slug: "values-and-types", title: text{en: "Values and types"},
		summary: text{en: "Variables, constants and the zero value."},
		body:    text{en: "Every Go type has a zero value.\n\n```go\nvar count int // 0\nvar name string // \"\"\n```\n\nPrefer the zero value to explicit initialisation when it reads clearly."}},
	{key: Prefix + "go-lesson-2", slug: "functions-and-errors", title: text{en: "Functions and errors"},
		summary: text{en: "Multiple results and handling errors where they happen."},
		body:    text{en: "Functions can return an error as their last result.\n\n```go\nf, err := os.Open(name)\nif err != nil {\n\treturn err\n}\n```"}},
	{key: Prefix + "go-lesson-3", slug: "slices-and-maps", title: text{en: "Slices and maps"},
		summary: text{en: "Growing collections and looking values up."},
		body:    text{en: "A slice is a view over an array; `append` may allocate a new one.\n\nMaps return a second value that reports whether the key was present."}},
}

var products = []struct {
	key, sku, slug string
	title, desc    text
	price          int64
	stock          int64
	colours        [2]color.RGBA
}{
	{Prefix + "atlas-print", "SAMPLE-PRINT", "atlas-print",
		text{"Atlas print", "Affiche Atlas", "ملصق الأطلس"},
		text{"A3 print of the Atlas mountains at dawn, on matte paper.", "Tirage A3 de l’Atlas à l’aube, papier mat.", "طبعة A3 لجبال الأطلس عند الفجر على ورق مطفأ."},
		2400, 12, [2]color.RGBA{coral, amber}},
	{Prefix + "notebook", "SAMPLE-NOTEBOOK", "dot-grid-notebook",
		text{"Dot-grid notebook", "Carnet pointillé", "دفتر منقّط"},
		text{"A5, 120 pages, lies flat.", "A5, 120 pages, s’ouvre à plat.", "مقاس A5، 120 صفحة، ينفتح بشكل مسطح."},
		1200, 30, [2]color.RGBA{ink, paper}},
	{Prefix + "sticker-pack", "SAMPLE-STICKERS", "sticker-pack",
		text{"Sticker pack", "Lot d’autocollants", "حزمة ملصقات"},
		text{"Six vinyl stickers for laptops and water bottles.", "Six autocollants vinyle.", "ستة ملصقات فينيل."},
		600, 50, [2]color.RGBA{blue, green}},
}

// Run creates the sample content once. A second run returns ErrSeeded.
func Run(ctx context.Context, s Services) (Summary, error) {
	var out Summary
	var owner string
	if err := s.DB.QueryRowContext(ctx, "SELECT id FROM owner").Scan(&owner); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return out, ErrNoOwner
		}
		return out, err
	}
	var seeded bool
	if err := s.DB.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM content_items WHERE key=?)", articles[0].key).Scan(&seeded); err != nil {
		return out, err
	}
	if seeded {
		return out, ErrSeeded
	}
	for _, term := range terms {
		version := int64(0)
		for _, loc := range []string{"en", "fr", "ar"} {
			saved, err := s.Content.SaveTerm(ctx, term.kind, term.key, loc, content.TaxonomyInput{ExpectedVersion: &version, Label: term.label.get(loc), Slug: term.slug})
			if err != nil {
				return out, fmt.Errorf("%s %s: %w", term.kind, term.key, err)
			}
			version = saved.Version
		}
	}
	for _, item := range append(append([]entry{}, articles...), pages...) {
		cover := ""
		if item.cover[0] != (color.RGBA{}) {
			record, err := s.upload(ctx, owner, item.key, 1600, 900, item.cover, false)
			if err != nil {
				return out, err
			}
			cover = record
			out.Images++
		}
		n, err := s.publish(ctx, owner, item, cover, "", 0)
		if err != nil {
			return out, err
		}
		out.Translation += n
		if item.kind == "page" {
			out.Pages++
		} else {
			out.Articles++
		}
	}
	if err := s.course(ctx, owner); err != nil {
		return out, err
	}
	out.Lessons = len(lessons)
	n, err := s.shop(ctx, owner)
	out.Products = n
	out.Images += n
	return out, err
}

func (t text) get(loc string) string {
	switch {
	case loc == "fr" && t.fr != "":
		return t.fr
	case loc == "ar" && t.ar != "":
		return t.ar
	}
	return t.en
}

// publish saves and publishes the English revision, then reviewed translations.
func (s Services) publish(ctx context.Context, owner string, item entry, cover, collection string, position int) (int, error) {
	zero := int64(0)
	in := content.DraftInput{
		ExpectedVersion: &zero, Kind: item.kind, SourceLocale: "en", Slug: item.slug,
		Title: item.title.en, Summary: item.summary.en, Markdown: item.body.en,
		CategoryKey: item.category, TagKeys: item.tags, CoverMediaID: cover,
		CollectionKey: collection, Position: position,
	}
	saved, err := s.Content.Save(ctx, owner, item.key, "en", "", in)
	if err != nil {
		return 0, fmt.Errorf("%s: %w", item.key, err)
	}
	if _, err = s.Content.ChangePublication(ctx, owner, item.key, "en", "", "publish", content.Action{ExpectedVersion: &saved.Version, RevisionID: saved.RevisionID}); err != nil {
		return 0, fmt.Errorf("publish %s: %w", item.key, err)
	}
	if !item.translated {
		return 0, nil
	}
	for _, loc := range []string{"fr", "ar"} {
		draft := in
		draft.Title, draft.Summary, draft.Markdown = item.title.get(loc), item.summary.get(loc), item.body.get(loc)
		draft.SourceRevisionID = saved.RevisionID
		draft.ExpectedVersion = &zero
		translation, err := s.Content.Save(ctx, owner, item.key, loc, "", draft)
		if err != nil {
			return 0, fmt.Errorf("%s %s: %w", item.key, loc, err)
		}
		reviewed, err := s.Content.ChangePublication(ctx, owner, item.key, loc, "", "review", content.Action{ExpectedVersion: &translation.Version, RevisionID: translation.RevisionID, SourceRevisionID: saved.RevisionID})
		if err != nil {
			return 0, fmt.Errorf("review %s %s: %w", item.key, loc, err)
		}
		if _, err = s.Content.ChangePublication(ctx, owner, item.key, loc, "", "publish", content.Action{ExpectedVersion: &reviewed.Version, RevisionID: translation.RevisionID}); err != nil {
			return 0, fmt.Errorf("publish %s %s: %w", item.key, loc, err)
		}
	}
	return 2, nil
}

// course creates a visible learning collection with ordered, published lessons.
func (s Services) course(ctx context.Context, owner string) error {
	key := Prefix + "go-basics"
	zero := int64(0)
	collection, err := s.Content.SaveCollection(ctx, key, "en", content.CollectionInput{
		ExpectedVersion: &zero, Kind: "learning", Slug: "go-basics",
		Title: "Go in three short lessons", Summary: "A gentle start: values, functions and collections.", Visible: true,
	})
	if err != nil {
		return fmt.Errorf("collection: %w", err)
	}
	members := []content.PlanMember{}
	for i, lesson := range lessons {
		lesson.kind = "lesson"
		if _, err = s.publish(ctx, owner, lesson, "", key, i+1); err != nil {
			return err
		}
		members = append(members, content.PlanMember{Key: lesson.key})
	}
	current, err := s.Content.Collection(ctx, key)
	if err != nil {
		return err
	}
	collection.Version = current.Version
	plan, err := s.Content.SavePlan(ctx, owner, key, content.PlanInput{ExpectedVersion: &collection.Version, Members: members})
	if err != nil {
		return fmt.Errorf("plan: %w", err)
	}
	if _, err = s.Content.ApplyPlan(ctx, key, content.ApplyPlanInput{ExpectedVersion: &plan.Version, PlanID: plan.PlanID}); err != nil {
		return fmt.Errorf("apply plan: %w", err)
	}
	return nil
}

// shop enables the store and publishes products with prices, stock and images.
func (s Services) shop(ctx context.Context, owner string) (int, error) {
	settings, err := s.Store.Settings(ctx)
	if err != nil {
		return 0, err
	}
	if _, err = s.Store.SaveSettings(ctx, store.SettingsInput{Version: settings.Version, Enabled: true, Currency: settings.Currency}); err != nil {
		return 0, fmt.Errorf("store settings: %w", err)
	}
	category := Prefix + "goods"
	for _, loc := range []string{"en", "fr", "ar"} {
		title := text{"Goods", "Articles", "منتجات"}.get(loc)
		if _, err = s.Store.SaveCategory(ctx, store.Category{Key: category, Locale: loc, Title: title}); err != nil {
			return 0, fmt.Errorf("store category: %w", err)
		}
	}
	for _, product := range products {
		image, err := s.upload(ctx, owner, product.key, 800, 800, product.colours, true)
		if err != nil {
			return 0, err
		}
		drafts := map[string]int64{}
		for _, loc := range []string{"en", "fr", "ar"} {
			draft, err := s.Store.SaveDraft(ctx, product.key, loc, store.DraftInput{
				Slug: product.slug, Title: product.title.get(loc), Description: product.desc.get(loc),
				Category: category, Images: []store.Image{{ID: image, Alt: product.title.get(loc)}},
			})
			if err != nil {
				return 0, fmt.Errorf("%s %s: %w", product.key, loc, err)
			}
			drafts[loc] = draft.Version
		}
		if _, err = s.Store.SaveVariant(ctx, product.key, product.sku, store.VariantInput{PriceMinor: product.price, Active: true}); err != nil {
			return 0, fmt.Errorf("%s variant: %w", product.key, err)
		}
		adjustment, err := db.NewID()
		if err != nil {
			return 0, err
		}
		if _, err = s.Store.Adjust(ctx, owner, product.sku, store.AdjustmentInput{ID: adjustment, Delta: product.stock, Reason: "sample stock"}); err != nil {
			return 0, fmt.Errorf("%s stock: %w", product.key, err)
		}
		for _, loc := range []string{"en", "fr", "ar"} {
			if _, err = s.Store.Publication(ctx, product.key, loc, drafts[loc], true); err != nil {
				return 0, fmt.Errorf("publish %s %s: %w", product.key, loc, err)
			}
		}
	}
	return len(products), nil
}

// upload stores a generated gradient image through the media service.
func (s Services) upload(ctx context.Context, owner, key string, w, h int, colours [2]color.RGBA, product bool) (string, error) {
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	from, to := colours[0], colours[1]
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			t := float64(x+y) / float64(w+h)
			img.Set(x, y, color.RGBA{mix(from.R, to.R, t), mix(from.G, to.G, t), mix(from.B, to.B, t), 0xff})
		}
	}
	var body bytes.Buffer
	if err := png.Encode(&body, img); err != nil {
		return "", err
	}
	name := key + ".png"
	var record media.Record
	var err error
	if product {
		record, err = s.Media.UploadStoreImage(ctx, owner, name, "image/png", &body, "")
	} else {
		record, err = s.Media.Upload(ctx, owner, name, "image/png", "content", &body)
	}
	if err != nil {
		return "", fmt.Errorf("image %s: %w", key, err)
	}
	return record.ID, nil
}

func mix(a, b uint8, t float64) uint8 {
	return uint8(float64(a)*(1-t) + float64(b)*t)
}
