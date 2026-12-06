# Design and shared UI

[العربية](design.ar.md) · [Documentation](README.md)

The interface uses a personal home header, compact writing lists, readable content,
and a private editing workspace. Branding comes from saved settings, not a hardcoded
identity. Keep one consistent logo/navigation control; the profile portrait is a
separate role. Layouts support English, Arabic RTL, French, light and dark themes.

## Source layout

`ui/src` is application source imported through `@ui`, not a separate application.
It contains shared components, fonts, models, providers, and labels. `design-system/`
contains the canonical token JSON, generator, and component stylesheet. These files
are required to reproduce builds and must remain tracked. Design documentation lives here.

| Source | Use |
| --- | --- |
| `design-system/tokens.json` | Colours, typography, spacing, radii and font families |
| `ui/src/styles/index.css` | Shared style entry point |
| `ui/src/theme` | ThemeProvider and CSP-aware BrandStyle |
| `ui/src/i18n` | I18nProvider, typed labels, plural rules and controlled fallback |
| `ui/src/fonts` | Self-hosted WOFF2 fonts and original OFL licenses |
| `ui/src/components`, `ui/src/editor` | Reusable reading, editing and form controls |

Edit tokens in JSON, then regenerate from the repository root:

```sh
node design-system/scripts/build-tokens.mjs
node ui/scripts/build-tokens.mjs
node scripts/build-label-registry.mjs
node scripts/build-palette-vectors.mjs
```

The label command is needed after label-default changes; palette vectors after
palette-algorithm changes. `--check` verifies generated files. Keep
`design-system/components.css` and `ui/src/styles/components.css` identical.

## Colour and type

Use semantic CSS variables: `paper`, `surface`, `ink`, `ink-muted`, `majorelle`,
`sun`, and `rose`. The default primary is Majorelle blue and the secondary is yellow;
owner settings derive accessible light/dark shades from two chosen colours.
Use the shared derivation algorithm rather than arbitrary overrides. Branding styles
must preserve the response nonce required by the Content Security Policy.

Bricolage Grotesque is the display face, IBM Plex Sans the text face, IBM Plex Mono
code/metadata, and IBM Plex Sans Arabic Arabic text. Preserve the font notices.
Keep reading width bounded, body-text contrast at least 4.5:1, visible focus,
44px touch targets, and reduced-motion support.

## Languages and interaction

Every interface label uses `t()` with EN/AR/FR entries. Use logical CSS properties,
page `lang`/`dir`, and isolated LTR code/identifiers. Do not apply letter spacing to
Arabic. Profile and interface labels allow documented fallback; article, lesson,
documentation and quiz bodies require explicit translation availability.

Forms connect visible labels, errors and help to inputs. Keep saving, failure,
conflict, empty and loading states explicit. The editor provides writing, preview,
media, quiz and details controls. Saved and published state must remain distinct.

Locked lessons receive only public teasers. Quiz components never grade locally or
receive answer keys in reader payloads. See [UI contracts](ui-contracts.md),
[Markdown](markdown-reader.md), and [learning API](api/learning.md).

## Editor and reader

The editor uses a separate title and summary card with the address under the
summary. Cards below the text hold the cover image, search, sharing,
translations and revisions, and Editorial AI is first in the sidebar. The dashboard lists recently saved drafts by language. Stable
integration keys are generated during creation and can be copied from saved
content and organization records. [Writing and managing content](owner-tools.md)

The Classic reader uses a wider layout for code, figures and tables and shows a
section outline. Published articles show links to available languages and a
citation. An owner can preview a saved article in the active theme and return
to its language editor from the preview. [Public pages](public-pages.md)

Folio, Studio, Harbor and Mercer have their own home layouts. Each theme can enable the
built-in Profile module independently. [Profile by theme](public-pages.md#profile-by-theme)

Slate groups the default owner navigation by task on a dark rail. The dashboard
places recent drafts alongside site and plugin shortcuts. The setup checklist
expands on demand. Saved navigation and widget order take precedence over these defaults.

Meridian has its own frame with a light sidebar, a sticky top bar with
breadcrumbs, and a compact type scale: page titles 26px in the display face,
section titles 16px, body 14px and secondary text 13px, with nothing below 12px.
Its controls are 36px tall for mouse and trackpad and keep the 44px target on
touch screens. Meridian screens have their own markup and styles in
`frontend/src/meridian` (classes start with `m-`); they share data and save logic
with the other admin themes through hooks, so a draft survives a theme change.
Screens without a Meridian version yet show their earlier layout inside the frame. All three admin themes take every colour
from the design tokens, so light, dark and system colour modes apply without a
separate palette.

Folio uses a ruled masthead, serif story titles and a single reading column.
Its lead story pairs a published cover with the headline and summary. Studio
uses a navigation rail on wide screens and gives the lead image a gallery-style
display above the headline. Both show the headline and summary when the lead
story has no cover. Landing page blocks take on the active theme’s styling.
Folio sets dates, tags and section labels in small mono capitals, gives
summaries an italic serif and opens Latin-script articles with a drop cap and
centered pull quotes. Studio places covers and store images on a warm wall tone
with a soft shadow, uses the mono face for dates and prices, and rounds actions.
Harbor sets headlines in the editorial serif on warm paper, uses pill-shaped
navigation and buttons, and shows posts, courses and products as rounded cards
with a soft shadow. On wide screens its lead story places the cover beside the
headline; on narrow screens the cover sits above it.
Mercer is shop-first: product tiles sit on a warm ground with the price beside
the title, the product page places the gallery beside the title, description
and variant cards on wide screens, and the home lead becomes a tinted banner
with its cover. Headings use the display face and prices the mono face.
Block layouts and backgrounds come from the host stylesheet, so they behave the
same in every theme and in right-to-left pages.
