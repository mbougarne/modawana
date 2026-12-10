# ADR 0003: Page builder in core, pro builder as a plugin

[العربية](0003-page-builder.ar.md) · [Decisions](README.md) · [Architecture](../architecture.md)

- Status: accepted
- Date: 2026-12-07
- Decider: owner (Mourad Bougarne)

## Context

Modawana is open source and will also be offered as managed hosting. The
open-source edition needs a page builder that can make a complete site, and
the managed edition should offer a richer builder without forking the
product. The owner prefers the richer builder to be a plugin.

A block builder already exists:

- `body_format: "blocks"` stores a page as a versioned block document inside
  the same immutable revision as Markdown pages
  (`backend/internal/content/page_blocks.go`). The host validates it: at most
  100 blocks, nesting depth 3, 256 KiB per document.
- Nine core blocks: `core.hero`, `core.markdown`, `core.heading`,
  `core.image`, `core.button`, `core.call_to_action`, `core.content_list`,
  `core.columns` and `core.form`. Each has host-owned style variants and four
  surfaces, checked against an allowlist.
- Go `html/template` renders blocks server-side with stable classes
  (`page-block-{kind}`, `data-variant`, `data-surface`)
  (`page_block_render.go`). Media, links, resources and forms resolve through
  the host.
- The content editor has a block editor with add, reorder, remove, columns,
  variants and surfaces (`frontend/src/pages/admin/editor/PageBlockEditor.tsx`).
- `front_pages` can make any page the home page for a language, so a block
  page can already be the home page.
- Plugins can contribute a `builder_block` (ADR 0001), but only with the
  `text_panel` target: a heading and a paragraph, at most 8 KiB of
  properties. A disabled or missing plugin block renders a notice
  instead of failing the page.

The gaps:

- The new design's builder (`build/modawana-html-preview/next/builder.html`)
  has fifteen blocks. Core covers eight of them: hero, heading, text, media,
  posts, call to action, form, and section through columns. It lacks quote,
  media & text, features, products, FAQ, divider and embed. It also has no
  page templates.
- Blocks get shared base styles from the public stylesheet
  (`frontend/src/pages/public/public.css`). Among the theme styles, only the
  Folio Editorial and Studio Portfolio variants add their own block styles.
  Harbor and Mercer show their design-only sections (hero, services, best
  sellers, testimonials, newsletter) only as static mockups.
- A plugin cannot describe a block's fields or its layout, so a richer
  builder cannot be a plugin today.

## Decision

1. **The builder engine and a complete basic builder stay in core.** The
   block document, validation, rendering, storage in revisions, export,
   translation and the editor belong to the host. With core alone, an owner
   can build any page and the home page.
2. **The pro builder is a plugin.** It adds speed and design range: more
   block types, a section and template library, saved sections and finer
   design controls. It removes nothing from core. The open-source edition is
   not a demo.
3. **Plugin blocks become declarative.** `builder_block` gains a version 2
   target, `schema`. The plugin declares typed fields and a layout made of
   host primitives. The host builds the editing form, validates properties
   and renders the HTML. Plugins never send HTML, CSS or admin JavaScript.
4. **The host contains no licence checks.** Managed hosting installs the pro
   plugin; its distribution and terms are commercial matters outside the
   open-source code.

## Core and plugin boundary

| Side | Owns |
| --- | --- |
| Host (core) | Block document format and limits, validation, revisions, export/import, translation review, access checks on referenced content, server rendering, the primitive vocabulary, theme hooks (classes, variants, surfaces), the block editor and its generated forms |
| Basic library (core) | The nine existing blocks, plus quote, media & text, features, products (from the store), FAQ and divider, and a few page templates (landing, about, shop home) |
| Pro plugin | Additional block schemas such as pricing, gallery, tabs, comparison and testimonials carousel, a section and template library, saved sections, per-block design presets, and any later productivity features that fit the contract |
| Themes (ADR 0002) | CSS for `page-block-*`, variants and surfaces; no block markup |

Embeds (third-party iframes and scripts) are excluded. They need their own
decision on providers, consent and the Content Security Policy.

## Declarative block contract (`builder_block` v2)

A plugin declares each block in its manifest contribution:

- **Identity:** `type` (`{plugin}.{key}`), a block `version`, a localized
  label, a group and an icon chosen from the host icon set.
- **Fields:** a fixed vocabulary of field types:
  - text and long text (with length limits);
  - Markdown, rendered by the host renderer;
  - an image, as an owner media reference with alt text;
  - a link or a site resource;
  - a number with a range, a boolean, or a choice from a list;
  - a repeatable group of these fields, with a maximum count;
  - a data source the host resolves: a content section, a store category,
    or a form.

  Every text field is localized in the editor like core blocks.
- **Layout:** a tree of host primitives (stack, grid, media, heading, text,
  Markdown, button, list, and a details/summary pair for FAQ-style content)
  bound to fields by name. Each layout may name host variants and surfaces.
  Depth and size limits match core blocks.

At save the host validates properties against the declared schema. At
render it walks the layout with `html/template`. Rendering is a pure host
function of the schema and the properties. It does not call into
WebAssembly, so pages stay cacheable and a slow plugin cannot slow a page.
A later version may add a Wasm hook for derived values, behind ADR 0001
capabilities.

Version 1 `text_panel` blocks keep working and render as today.

## Design controls (amendment, 2026-12-10)

Every block accepts host-owned design choices in core: background image with
dimming, text tone, content width, vertical spacing and alignment.

The pro builder's finer design controls stay in the host, because plugins
cannot ship admin code. A plugin unlocks them by declaring a `builder_design`
contribution (host API 10) with target `block_styles` (per-block font, colour,
button and corner overrides) or `page_styles` (the page Styles panel). The
declaration carries no CSS or values. Stored choices are allow-listed values,
and the host writes the CSS. While no enabled plugin declares a target, its
stored choices stay in revisions and are not rendered. This follows decision 4:
the host checks a declaration, not a licence.

## Pro canvas delivery (amendment, 2026-12-10)

The visual canvas editor is the Pro Builder's editing surface, not part of the
open-source admin. It lives in the Pro Builder repository as an admin module
that a managed build compiles into Modawana's frontend
(`MODAWANA_BUILDER_EXTENSION`). The open-source build registers no module and
edits block pages with the outline builder.

The host keeps everything that protects pages and readers: the block document,
validation, revisions, rendering, the working-draft canvas endpoint, page code
compilation and design CSS. The core admin exposes a small extension point
(`frontend/src/builder/extension.ts`) and reusable editor parts, so the module
needs no fork. This is a build-time choice rather than a licence check:
self-hosted sites can build with or without the module from the source they
have. Runtime plugins still cannot ship admin code; the declarative
`builder_design` contribution continues to decide whether Pro styles render.

## Lifecycle

- **Disable or remove:** stored blocks stay in their revisions untouched.
  The public page shows the existing unavailable notice, and the editor shows
  the block locked with its fields read-only. Re-enabling restores rendering.
- **Upgrade:** a new block version needs a new schema. The host keeps every
  installed schema version it has blocks for and renders each block with its
  own version. A plugin may declare simple field migrations (rename, default,
  drop) that the editor applies on the next save. The host never rewrites
  published revisions.
- **Export and import:** block documents travel with the page. Importing a
  page whose plugin is missing keeps the blocks with the unavailable notice.

## Security model

- Plugins contribute data and declarations, never markup or scripts. The
  admin keeps `script-src 'self'` with a nonce and no plugin JavaScript.
- Every property is validated against its schema and size limits. Text is
  escaped by `html/template`. Links and resources go through the existing
  URL and resource checks. Images must be owner media.
- Data sources go through the same access checks as the public routes, so a
  block cannot show a gated lesson or an unpublished product.
- Schemas are part of the checksummed plugin package and need owner approval
  at install and on change, like other ADR 0001 contributions.

## Themes

Blocks render as host markup with stable hooks: `page-block-{kind}`,
`data-variant`, `data-surface`, and primitive classes for plugin blocks.
Each built-in theme gains its own block styles on top of the shared base,
including Harbor's and Mercer's section designs, as a theme pack would. No theme ships block markup, and no
CSS or layout is copied from one theme to another.

## Migration path from the current code

- `page_blocks.go` gains the new core block types and their variants. The
  host reports supported versions, so stored documents stay valid.
- `extension.Contribution` accepts `Target: "schema"` with `Version: 2`.
  `RenderBlock` dispatches on the declared layout instead of `TextPanel`.
- `PageBlockEditor` moves to Meridian with an insert library, page
  templates and generated forms for schema blocks. Classic keeps a plain
  form editor.
- Built-in theme CSS gains `page-block-*` styles.

## Staged delivery plan

1. **Basic builder (core):** new core blocks, page templates, block styles
   for every built-in theme, the Meridian block editor, and a block-built
   home page for Harbor and Mercer. Acceptance: the fifteen-block design
   library minus embed can be built from core alone, in EN/AR/FR, without
   JavaScript on the public page.
2. **Contract (core):** `builder_block` v2 with field types, primitives,
   validation, rendering, lifecycle rules and an open-source sample plugin.
   Acceptance: a sample block is installed, edited, published, disabled,
   re-enabled and exported, with access and escaping tests.
3. **Pro plugin (separate repository):** pro blocks and the section and
   template library on the v2 contract. Acceptance: no host changes needed
   beyond the contract.
4. **Later, separate decisions:** a visual canvas, embeds, and Wasm-derived
   block data. Admin pages already allow same-origin frames (`frame-src
   'self'`), as the editor's page preview uses, so a canvas can build on
   embedded previews; its editing model still needs its own decision.

## Alternatives considered

- **The whole builder as a plugin:** pages would depend on a plugin for
  their format. Disabling it would break stored pages, and open-source
  installs would lack a builder. Rejected.
- **Plugin-supplied HTML templates:** flexible, but plugin output would then
  need sanitizing and themes would have no stable markup to style. Rejected.
- **Plugin JavaScript in the admin:** the easiest way to build a rich
  editor, but it breaks the admin CSP and adds supply-chain risk. Rejected
  for now; a sandboxed frame could be a later decision.
- **Pro features in core behind a licence flag:** an open core with hidden
  code paths is confusing and invites forks. Rejected.

## Consequences and risks

- Positive:
  - Open-source users get a real builder, and Harbor and Mercer get their
    full home pages from blocks.
  - The pro builder ships on a public contract, so third parties can build
    blocks too.
  - Rendering stays in Go and stays escaped.
- Costs:
  - The field and primitive vocabulary is a public contract to keep stable.
  - The editor must generate good forms from schemas.
  - Every built-in theme needs block styles.
- Risks:
  - A primitive vocabulary that is too small pushes pro blocks toward
    requests for raw HTML. It is mitigated by starting from the fifteen
    design blocks and the pro list above, and growing the vocabulary through
    follow-up records.
  - Schema versioning mistakes could hide content. This is bounded by
    rendering each block with its own stored version and never rewriting
    published revisions.
