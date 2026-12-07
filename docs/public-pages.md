# Public pages

[العربية](public-pages.ar.md) · [API](api/README.md)

The public site uses applied settings and published revisions. Go renders Home,
About, Writing, Search, collection indexes, outlines, and readers from the
selected built-in theme. Published text and navigation are available without
JavaScript. React powers the owner dashboard and interactive reader controls.
The same Go resolver supplies metadata, canonical URLs and published language
alternatives for every theme.

## Routes and visibility

Replace `en` with `ar` or `fr` for the other explicit language routes.

| Route | Content |
| --- | --- |
| `/en` | Applied introduction, portrait/banner, Now, writing and learning summaries |
| `/en/about` | Applied professional profile/contact and optional published About Markdown |
| `/en/writing`, `/en/search` | Published metadata, URL filters and cursor pagination |
| `/en/articles/{slug}` | Published article |
| `/en/pages/{slug}` | Published standalone page using its saved template |
| `/en/learn`, `/en/docs` | Nonempty visible active learning paths or documentation guides |
| `/en/learn/{path}`, `/en/docs/{guide}` | Ordered active public outline |
| `/en/learn/{path}/{slug}`, `/en/docs/{guide}/{slug}` | Published member with previous/next navigation |
| `/en/doc/{slug}` | Published document whose localized guide is not active/visible yet |

A document's standalone path is valid only while no localized active guide path
exists; the guide path becomes canonical when available. A wrong kind, wrong
collection, unpublished member, missing locale or unknown page returns a real
404. Arabic slugs are percent-encoded in canonical links. Encoded separators,
backslashes and dot traversal are rejected. Canonicals use `BLOG_BASE_URL`, never
forwarded Host headers. Private owner routes retain authentication and noindex.

**Settings → Public languages** controls the language picker, automatic translation
links, public content endpoints, feeds and sitemap. Hidden language paths return
404 until enabled again. The home page at `/` and default feed use the first
enabled language in English, Arabic, French order. The picker is omitted when
only one language is public. Owner login, editing and translation tools support
all three languages. Media URLs keep their own access rules.

`GET /api/v1/public/page?path=/en/articles/{slug}` uses the same resolver as HTML.
It returns `kind`, `locale`, `url`, `title`, `summary`, `alternatives`, and optional
`content`/`collection`. A locked lesson returns 403 with this safe page projection,
without Markdown/media, and noindex. HTML does likewise. This page endpoint's
403 shape differs from the older content endpoint's `{error,teaser}` shape.
Missing/corrupt files produce an error (HTML 503/API 500), never blank success or
a draft fallback. Owner cookies do not change a public page into a preview.

Public alternatives and collection-entry URLs now point to canonical pages;
existing content JSON endpoints remain available. Only published locale versions
with a resolvable public path are alternatives. Missing translations offer
explicit site-language choices; content is never silently replaced by English.
Profile and interface-label fallback remains allowed and marked with language and
direction where profile text is rendered.

`GET /api/v1/public/collections?locale=en&kind=learning&limit=20&cursor=…`
returns `{items,next_cursor}`. Kind is `learning` or `docs`; limit is 1–20.
The stable key cursor excludes empty/inactive/private outlines. Cards and outlines
show published/announced counts and server-backed completion. Soon entries are text
without key, slug, URL or draft title. Public positions hide private gaps. Open/locked
states, grading and completion are server decisions. `ReaderLearning` connects
quizzes, prerequisite links, mark-as-read and browser-progress reset to the
[learning API](api/learning.md); an explicit interaction creates the browser identity.

Published standalone pages appear in Search and the sitemap. Writing archives
and RSS list posts and other dated content. Page templates share the site's theme.
In **Menus → Front pages**, select a published standalone page for each public
language. The page title is the primary headline, and top-level Markdown
headings in the body are rendered as section headings. If the selected page is
unpublished later, visitors see the default home until the page is available
again or you change the selection.

## Server-rendered public pages

The [built-in themes](decisions/0002-server-rendered-themes.md) use embedded Go
templates. The HTTP host supplies public view models for profile
details, writing and learning summaries, archive results, and article or About
Markdown sanitized by the Go renderer. About uses the published document in
the current language. Locked discovery results show a safe summary and lock
indicator without a link to the body.

Built-in Writing, Learning, Docs and About menu destinations appear when their
section has public content in that language. In **Menus → Empty public sections**,
select any section you want to keep visible when empty. Direct addresses and
custom links continue to work.

Open **Themes → Public appearance** to choose **Classic** (the original layout),
**Folio** (serif headings and editorial lists), **Studio** (a centered hero
and cards), **Harbor** (serif headlines, rounded cards and a featured lead
for studios, writers and small organisations), or **Mercer** (a shop-first
layout with product tiles and a two-column product page). **Preview theme** opens the homepage in a private tab using
published content and applied branding. Apply the settings revision to make
the theme active in all public languages. Restoring a revision and applying it
also restores its theme. Revisions that predate the picker use Classic.

Go serves all public routes, including localized 404 and 503 pages, using the
applied theme. The React application serves the owner and sign-in routes.

Classic articles use a centered masthead and a prose column with extra room
for figures, code and tables. The section outline stays in view on desktop
and opens from a compact Contents control on narrow screens. Section links
work without JavaScript in either direction of text.

The server renders the complete reading and navigation layout. Search uses a GET
form, and archive filters and pagination use ordinary links. The `public-controls`
island debounces live searches, cancels obsolete requests, and progressively
enhances appearance, menus, About email copying, and article citation copying.
Articles render the complete page without JavaScript and follow the stored or
system appearance preference. Articles with math
load the manifest-listed KaTeX island; About, lessons, and documents add it when
needed. If the KaTeX bundle is unavailable, the underlying TeX stays readable.

Learning paths and guides render their current server-resolved outline. Open
members link to their readers. Locked and announced members appear as text.
A locked lesson returns HTTP 403 with a public summary, available prerequisite
links, and `noindex`. Its Markdown, media, and quiz questions stay behind the
same access decision as the public APIs.

The `reader-learning` island mounts the shared quiz and browser-progress
controls. It reads quiz state through the existing learning API. Grading and
mark-as-read use their existing server endpoints. Progress changes refresh
the outline and neighboring links while retaining the current quiz result.
Without the reader bundle, published text, outlines, and access notices remain readable.
The documentation index also links to published guides and allows a published
document to be selected with `?doc=…`.

## Archive and reading

Kind/category/tag/query combine with AND. URLs retain `kind`, `category`, `tag`,
`q` and `cursor`; Back restores them. Clicking a selected tag clears it. Requests
are aborted and obsolete responses ignored; failures offer retry and empty
filtered results offer reset. Search matches SQLite published titles/summaries,
not Markdown bodies. Lists include publication date/year, kind, localized
category/tags, safe lock metadata and an optional reading estimate.

Migration 0007 stores an estimated duration when a revision is written, using
whitespace-separated Markdown words at 200 per minute, rounded up. Older
immutable revisions retain 0 (unknown), so discovery omits their estimate.
Locked discovery omits it too. Reading pages can derive it from the authorized
body. Discovery never reads files to calculate it. This is an estimate, not a
promise about reading speed.

Readers use the same sanitized Markdown/media pipeline as preview. The takeaway
is authored Markdown, never generated prose. Author/profile facts come from
applied settings. Guide dates reflect the last publication. No unpublished
content, illustrative UI-kit examples or credentials are seeded.

## Verification

Run `node scripts/project.mjs check`, `go -C backend test -race ./...`, and
`node scripts/project.mjs build`. After installing Playwright Chromium, run
`node scripts/smoke-production.mjs` and `node scripts/smoke-auth.mjs`.
The latter invokes the public and learning smoke tests with temporary fixtures.
It loads the themed indexes and a lesson with JavaScript disabled, submits a
Search form, and exercises quiz submission, lesson unlock, and progress reset.

Go tests cover canonical kind/membership checks, Unicode slugs, published-only
metadata, locked/noindex behavior, private draft isolation and corrupted files.
The browser checks cover empty installations at 320/390/1280px in EN/AR/FR and
both themes; configured profile/readers/outlines; menu Escape/focus; query filters,
Back and delayed obsolete requests; retry and missing translations. They also
load the server-rendered article directly at 320/390/1280px in EN/AR/FR and
both themes. Plain articles omit the SPA bundle and reader islands. The math
article fixture loads the KaTeX island. Screenshots
are written to `frontend/test-results/` for local review. Virtual
WebAuthn remains simulation; verify on real target devices.

## Header

The public header reuses the Version B shared pill navigation and circular tools. Section links contain text only. The wordmark, monogram or uploaded image is a plain home link without a menu, chevron or pill background. Tools appear in search, language, theme order; a separate menu button provides phone navigation. The language button opens EN/AR/FR choices, focuses the first choice and supports Escape with focus return. Content language availability remains enforced. Authenticated owners can reach the dashboard from the footer.  for comparison sources and verification limits.

## Home and profile

Public pages reuse the shared kit for primary action/social/RSS links, Now rows, year-grouped writing and Everything, full-card learning links, rounded live search, portrait/experience About columns with email and links, author card, lesson sidebar and navigation. State remains server-derived; no locked bodies, private announcements or invented progress are rendered.

## Reader metadata

Writing shows category/tag filters without an additional search form; use the header Search button. Article and lesson headers use the category/type sticker, title, summary, portrait/name and publication date with the existing approximate reading time (saved Markdown words / 200, rounded up; no AI). Omit the Updated prefix and bottom language links; the header language menu retains explicit published-language availability. Progress cards have space above and below, including beside Mark as read. Configured Profile → Contact → Footer text replaces the default contact sentence; clear it to restore the default email-linked call to action. No saved profile values are changed.

## Footer destinations

Footer navigation links to localized Writing, Learning and Docs, then the first safe visible configured profile link for each GitHub, LinkedIn and RSS icon. The footer uses the built-in feed for the active language when no RSS destination is configured. GitHub and LinkedIn links are omitted when their destinations are missing. Owner navigation remains restricted by session state. Primary Home/About styling follows Profile Main action; symbols do not select button color. [Owner setup](owner-tools.md#quizzes-and-lesson-gates).

## RSS and sitemap

Subscribe at `/en/feed.xml`, `/ar/feed.xml`, or `/fr/feed.xml`. The shortcut
`/feed.xml` redirects to the default-language feed. Public pages advertise
their localized feed in the HTML head. Each RSS 2.0 channel lists up to 30
recent articles, documents, and lessons readable without signing in. Entries
include the published title, summary, canonical link, and latest publication
date. An entry keeps its ID across updates to the same language version.

`/sitemap.xml` lists canonical Home, About, Writing, Learn, and Docs pages in
all visible languages, plus anonymously readable content and collection
outlines with at least one readable published member. `/robots.txt` advertises
the sitemap. Public URLs use `BLOG_BASE_URL`, including encoded slugs. The
sitemap follows the protocol's single-file limits and returns 503 if the
generated document exceeds those limits. [Sitemaps protocol](https://www.sitemaps.org/protocol.html)

Feeds and the sitemap use anonymous access even when the request carries an
owner session or a learning identity. Locked lessons, planned entries, and
drafts are excluded. Feed summaries come from published revisions and are
escaped as text. Both XML endpoints support GET and HEAD and use `no-store`
so publication and access changes appear on subsequent requests.

## Profile by theme

Classic enables the built-in Profile module by default. Folio, Studio, Harbor
and Mercer use their own home layouts and start with Profile off. In **Themes → Public
appearance**, enable or disable Profile for the selected theme, then use the
existing preview and apply workflow. The preference is saved with site settings
for that theme. When Profile is off, its public About route, profile-only media
and dashboard menu entry are unavailable. Saved Profile revisions are retained.
Use **Edit saved profile** from Themes to edit them even while Profile is off.

## Compare themes

Open **Themes → Compare themes** and include at least two built-in themes or
approved packs. The gallery identifies the pack format and whether the current
view uses the host layout, the pack default, or a layout specific to that view.
Choose Home, a saved article or page, or the Store when enabled. Select a public
language, viewport and color mode. You can also try different brand colors.

**Prepare comparison** opens a private view of the same content. Switch themes
in the gallery or the preview banner. Internal navigation keeps the comparison,
theme, viewport and color mode. **Use this appearance** stages the selected
theme and brand colors for **Save and apply**. The comparison itself never
changes public settings or publishes the content it previews.

## Inspect theme source

In **Themes → Compare themes**, open **Inspect source** on a theme and choose a
view. The source panel lists layout slots and their origin, saved site brand
colors, and the public templates for that view. Built-in views identify
their embedded source with a SHA-256 digest. Approved packs show the verified
package digest, exact `theme.json`, applied scoped CSS, and the names of any
pack images. The panel identifies the banner selected for that view.

For the example narrow theme, choose **Article**. Under **Content column**, use
**Show manifest value** to find `content_width` in `theme.json` and **Show host
template** to find the `<main>` that the rule styles. The source panel reads the
approved appearance and saved site settings.

The code is read only and uses syntax colors in JSON, CSS and host Go
templates.

- **Files.** They are listed by folder, and the code has line numbers.
- **Find.** **Find in theme files** searches the view's files. Each file shows
  its match count, the current match is marked, and Enter, Shift+Enter or the
  arrow buttons move between matches.
- **Copy file.** It copies the whole file.
- **Marked lines.** The selected line stays marked when you open a value or the
  host content column.
- **Live preview.** When this theme is in an open comparison preview, the
  preview appears beside the code. To change a theme, create a variant.

## Customize and transfer a theme variant

Open **Inspect source** for a built-in theme or an approved pack, then choose
**Create variant from this theme**. Name the variant and choose an article width,
a list treatment for storefront product cards, or both. **Save variant draft**
records the overrides and their exact base digest and selects the variant and
base for comparison. Compare a saved article or storefront, then use **Use this
appearance** and **Save and apply** to make the variant live.

Use **Export variant** to download its JSON definition. **Import variant file**
creates a draft on an installation that has the same built-in or approved pack
digest. **Restore as new draft** opens a saved definition for review and creates
a separate draft when saved. If the exact base is unavailable, the variant is
unavailable for activation and an already applied variant uses the Classic
fallback. Variant files contain the selected options and the base digest.

Sites using Folio or Studio directly pick up the current theme on upgrade.
Variants pinned to retained Folio or Studio revisions keep their original
stylesheets, home templates and overrides in previews and on the live site.
Variants pinned to a Classic, Folio or Studio revision from before product
descriptions became Markdown keep the product template they were pinned with.
You can also import an export pinned to a retained revision. To adopt the new design with
the same options, inspect the current Folio or Studio base, create a new
variant, compare it with the saved variant, and apply your choice. Prepare a
fresh preview when upgrading with a pending Folio or Studio preview prepared
against the previous built-in theme.

Folio, Studio, Harbor and Mercer style page blocks in their own look: Harbor
with rounded shadowed cards and editorial headings, Mercer with warm tiles, dark
buttons and mono prices, Folio with double rules and ruled lists, and Studio
with accent bars and sunk panels. Classic uses the shared block styles. Variants
pinned to Folio, Studio, Harbor or Mercer before these styles keep the
stylesheets they recorded. To build a home page from blocks, publish a block
page and choose it as the home page for each language in **Settings → Home and
sections**.

## Installable theme packs

Stage a pack as `themes/pack-editorial/theme.json` under the external data root.
The pack ID is its directory name. It starts with `pack-`, followed by a
lowercase letter and up to 30 lowercase letters, digits, or hyphens. A pack has
one JSON file. The service user needs read access to that file and its directory.

```json
{
  "api_version": 1,
  "name": "Editorial",
  "layout": "{{template \"header\" .}} {{template \"content\" .}} {{template \"footer\" .}}",
  "css": ".vb-shell { max-inline-size: 72rem; } .vb-title { letter-spacing: 0.02em; }"
}
```

The layout arranges the host's `header`, `content`, and `footer` partials, each
exactly once. An optional base64 `banner_png` field adds a decorative image and
requires one `{{template "banner" .}}` slot. The PNG is limited to 96 KiB and
1600 × 800 pixels. The complete JSON is limited to 192 KiB. The host supplies
the document head, locale, reader content, and interactive controls.

The optional CSS accepts comma-separated tag or class selectors with descendant
combinators, a [list of presentation properties](../backend/internal/theme/pack_css.go),
and up to 24 KiB of source. Every selector is scoped to the pack. CSS functions
are limited to design tokens, arithmetic, colours, and grid sizing. The pack
format accepts layout slots, scoped CSS, and the optional local PNG. The host
handles scripts, routes, and access decisions.

In **Themes → Public appearance**, review the candidate name and checksum,
then choose **Approve pack**. Use a fresh owner session to approve or remove a
pack. Approved packs appear in the public theme picker and support the same
private preview and settings revision workflow as built-in themes. The picker
remembers the pack ID across revisions.

Editing a pack requires a new approval. The site uses Classic while the active
pack is missing, changed, or invalid, and Settings shows the fallback. Approving
an update to the selected pack makes the update live. **Remove approval** keeps
the staged file and uses Classic if the pack was selected. Coordinated backups
retain approved matching pack files and restore verifies their checksums again.
Content transfer carries the settings reference. Stage and approve the pack at
the destination before applying that revision.

### Theme pack API 2

API 2 replaces the single layout with a `layouts` object keyed by `home`,
`page`, `article`, or `storefront`. Each layout has a `slots` array with one
`header`, `content`, and `footer`. It can include one `banner` and select a
PNG filename through the `banner` field. Views without an entry use the host
layout. The storefront slot contract is available for the store module.

```json
{
  "api_version": 2,
  "name": "Editorial",
  "layouts": {
    "home": { "slots": ["header", "content", "footer"] },
    "article": { "slots": ["header", "content", "footer"] }
  },
  "tokens": { "content_width": "wide", "typeface": "serif" }
}
```

Choose from the host tokens `content_width` (narrow, standard, wide),
`section_spacing` (compact, comfortable, spacious), `radius` (square, soft,
round), `typeface` (system, serif), and `surface` (paper, surface). API 2
accepts up to four named base64 PNGs in the optional `assets` object, within
the same per-image and manifest limits. The approval checksum pins the
layouts, tokens, and image bytes together. The host owns the full document
and serves approved images at their checksum-qualified URLs.

The private theme preview defaults to the current home for its language.
Add a URL-encoded `path` query parameter for a published page or article in
that language to inspect its layout with the proposed pack. The preview and
versioned Apply workflow work with both pack API versions.
