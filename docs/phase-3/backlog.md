# Phase 3 delivery plan and owner tickets

[العربية](backlog.ar.md) · [Architecture decisions](architecture.md) · [Documentation index](../README.md)

**67 proposed tickets.** Each ticket names one owner-visible outcome, its delivery boundary, a testable result and its hard prerequisites. Numbers are stable within a workstream. They do not imply that tickets run in numeric order. The program has a self-hosted release floor, product milestones and separately gated options. It carries no calendar or staffing estimate.

| Tickets | What an owner gains | Full tickets |
| --- | --- | --- |
| P3-001–011 | Publish a first site, keep forms working, honor consent, link resources, preview proposed changes, inspect and rehearse a campaign | [Shared site workflows below](#shared) |
| P3-101–117 | Compose reusable pages, collaborate in multiple languages, manage media, search, documentation, courses and leads, and move a site | [Editorial and content](editorial.md) |
| P3-201–218 | Inspect and customize themes, acquire and operate plugins, delegate publishing, recover the site and optionally move into or out of managed hosting | [Themes, plugins and operations](platform.md) |
| P3-301–321 | Diagnose search visibility, configure measurement by provider, operate social and AI workflows, merchandise products and run dispatch, payments and recovery | [Growth and commerce](modules.md) |

## Delivery order

| Milestone | Tickets and dependency path | Owner demonstration and release decision |
| --- | --- | --- |
| Repair public publishing and consent | Begin P3-001 and P3-003 independently. P3-002 uses P3-001 for the public form. P3-004, P3-105 and the operator release work can start in parallel. | On a clean package, publish a standard and a block page, select a localized Home, update one form while both published versions still accept the intended registrations, and honor a browser decline. Keep analytics disabled until the consent check passes. |
| Self-hosted publisher release | Minimum product set P3-001, 002, 004, 005, 006, 010 and 011, plus packaged install, independent recovery factor, encrypted off-host restore and maintenance P3-212–215. Include P3-003 if local analytics ships enabled. Apply the [release checklist](../release-readiness.md) to the exact candidate. | A new owner launches and edits a working bilingual site, a visitor registers once, and the operator restores it and reopens it after fresh sign-in. This is a release of the self-hosted publisher. Public repository visibility has its own review. |
| Editorial and multilingual operations | P3-101–115. Start revision history and course usability independently. The picker and usage index feed pages, media, public search and import batches. Team review precedes the translation queue. | An editor hands a precise revision to a reviewer. The owner resolves one stale translation, republishes a selected shared section and safely replaces its image. A second owner imports linked pages and can relaunch them. Activate lead-handler permissions and team access only after their role tests. |
| Appearance and extensions | P3-201–209. Theme comparison uses P3-005. A trusted directory feeds package details, acquisition and candidate review. A host-rendered workspace and a reference plugin prove the operating model. | An owner inspects the file behind an Arabic layout, tries a site-owned change and applies it. They also discover a booking extension, get it installed, handle a request and review an update. Sign off operator and owner responsibilities before advertising self-service extensions. |
| Discoverability and growth | P3-301–303 and P3-305–311. P3-304 adds store offers. P3-210–211 cover publishing grants and scheduled delivery. Activate each external connection on its own evidence. | An owner diagnoses a French URL, selects a permanent move and fixes the affected links. A named provider receives only its permitted event; the owner can explain placement and suppression. Social, AI and scheduled publication each require a real provider/runner check for the capability offered. |
| Merchant operations | P3-312–319. Curated product cards P3-314 use P3-102. Run P3-320 and P3-321 before accepting payments; the latter also uses the P3-214–215 restore path. | A merchant imports a bilingual catalog, features three live products, quotes an offer, dispatches a paid order and issues a private receipt. A real PayPal sandbox exercise covers callbacks and refunds; an isolated restore reconciles the provider window before checkout reopens. |
| Cross-feature sign-off | P3-007 combines the preview, resource, theme, SEO and measurement read models. P3-008 adds the localized form and merchandise projection. Reapply P3-010 to advertised features. | Rehearse a bilingual campaign, identify each difference from the live site, then deliberately publish it. A rehearsal produces zero real submissions, payments, queued deliveries or measurement events. |
| Conditional expansion | P3-009 starter sites after author trials, P3-116 after validating WordPress migration demand, P3-117 after confirming cross-device course demand, P3-308 after operator approval and provider need. P3-216–218 require a managed-hosting pilot decision. | Use representative source material, a named audience and an agreed success scenario before scheduling these tickets. For hosting, prove two isolated sites, a failed canary and an independent customer exit. No optional branch delays the self-hosted publishing floor. |

**Gate ownership.** The product owner signs off the publisher, editorial and appearance journeys. The site operator records release, hardware, restore and installation evidence. The integration owner verifies each real external destination. The merchant verifies the catalog, shipping, tax examples, settlement and recovery for their environment. A feature flag or successful local test is evidence of implementation only. Failed external, merchant or managed gates keep that particular capability unavailable. Previous local exercises were on disposable installations. These gates are future acceptance work.

## Next increments for Meridian and the page builder

Meridian is the default owner workspace. Classic and Slate remain supported. Core already provides 15 page blocks, three page templates, an outline with nested columns, and per-theme block styling. A published block page can be selected as Home for each language. The [page-builder ADR](../decisions/0003-page-builder.md) governs the next builder stages.

| Order | Remaining work | Acceptance |
| --- | --- | --- |
| 1. Verify the default owner journey | Make Meridian the main path through the EN/AR/FR browser smoke suite and keep targeted Classic and Slate coverage. On a development site, set block pages as localized Home in Harbor and Mercer. Check the actual Mercer catalog and product URLs with seeded products. Review each public theme at phone width in Arabic and have native speakers review the new Arabic and French labels and Arabic documentation. | Publish and preview a page from a template, operate the outline by keyboard, and check Home, navigation and reader output in all three languages. Check available and sold-out products in the signed-out Mercer storefront. Use [P3-010](#p3-010) for physical phone and screen-reader acceptance. |
| 2. Deliver declarative plugin blocks | Implement ADR 0003 Stage 2 and an open-source sample plugin. Use host-generated forms, typed properties, versioned schemas and host-rendered layouts. | Install, edit, publish, disable, re-enable, upgrade and export/import the sample. Verify existing `text_panel` blocks, older revisions and imports with a missing plugin. Test HTML escaping, resource access and both the Meridian and shared block editors. |
| 3. Complete the Full site preview workflow | Embed the private candidate preview in Meridian and style its shared content picker. Reuse the authorized frame route and retain the new-tab links. This extends [P3-005](#p3-005). | Follow links in a prepared candidate with desktop and phone sizing. Keep the chosen locale and candidate during navigation. Signed-out requests cannot read the candidate, and preview interactions leave live forms, checkout and analytics untouched. |
| 4. Close the remaining Meridian UI gaps | Adapt the shared quiz builder, theme comparison and variant workflows, and plugin workflow shortcuts to Meridian. Reuse existing quiz review, theme pinning, and plugin review and permission rules. See [P3-112](editorial.md#p3-112), [P3-201–203](platform.md#p3-201) and [P3-204–209](platform.md#p3-204). | Edit and review a translated quiz, compare and save a site-owned variant on the same Arabic content, and find the relevant plugin workflow from Plugins. |
| 5. Extend the core editorial workflow | [P3-101](editorial.md#p3-101) still needs keyboard moves between columns and draft undo/redo. [P3-102](editorial.md#p3-102) and [P3-314](modules.md#p3-314) still need explicit selection and ordering. The core Products block uses the public catalog, category and limit. | Move a block across columns and undo the move. Publish selected articles and products in the chosen order, with locale, visibility and availability resolved by the host. |

Start Stage 2 alongside the Meridian verification once the publish-and-preview browser path is established. Stage 3 follows Stage 2 as a separate managed-hosting plugin. A direct-edit canvas, third-party embeds and plugin-computed block data each require their own decision. Additional Mercer features such as an announcement bar, wishlist, ratings, a quantity stepper and a cart panel depend on their underlying store behavior. Paid checkout still requires [P3-320](modules.md#p3-320) and [P3-321](modules.md#p3-321).

Use curated content and the [long-form reader workflow](#p3-011) to evaluate richer editorial home and article layouts.

Qualify the exact self-hosted candidate independently. The [upgrade and recovery workflows](platform.md#p3-212) provide the procedures and owner controls. Record physical-factor recovery, the encrypted off-host restore, accessible maintenance and reopening, and any enabled external destinations on the [release checklist](../release-readiness.md).

## From audit finding to ticket

| Observed problem or missing owner task | Owning tickets |
| --- | --- |
| Pages saved privately but could not become the live homepage. A form label edit made the host page lose the form. | [P3-001](backlog.md#p3-001) · [P3-002](backlog.md#p3-002) · [P3-113](editorial.md#p3-113) |
| Theme preview lost the proposed appearance on navigation. Owners could not inspect the installed design source. | [P3-005](backlog.md#p3-005) · [P3-201](platform.md#p3-201) · [P3-202](platform.md#p3-202) · [P3-203](platform.md#p3-203) |
| An update showed the old plugin version. Owners could neither search a trusted catalog nor run a records-based job in a plugin’s own workspace. | [P3-204](platform.md#p3-204) · [P3-205](platform.md#p3-205) · [P3-206](platform.md#p3-206) · [P3-207](platform.md#p3-207) · [P3-208](platform.md#p3-208) · [P3-209](platform.md#p3-209) |
| Three published products could be found in the store but could only be linked from a campaign. Reusing sections needed a deliberate copy or shared update. | [P3-101](editorial.md#p3-101) · [P3-102](editorial.md#p3-102) · [P3-103](editorial.md#p3-103) · [P3-104](editorial.md#p3-104) · [P3-314](modules.md#p3-314) |
| Mobile navigation obscured daily actions. Custom links kept an English target in Arabic. Renaming a navigation label changed a schema label. | [P3-004](backlog.md#p3-004) · [P3-006](backlog.md#p3-006) · [P3-010](backlog.md#p3-010) · [P3-108](editorial.md#p3-108) |
| An editor could save without requesting review. Two same-day revisions were indistinguishable. Admin search followed the interface language. | [P3-105](editorial.md#p3-105) · [P3-106](editorial.md#p3-106) · [P3-107](editorial.md#p3-107) |
| A media count gave no list of using pages. Reader search missed a body-only phrase. A locked learner saw a language name as the prerequisite. | [P3-109](editorial.md#p3-109) · [P3-110](editorial.md#p3-110) · [P3-111](editorial.md#p3-111) · [P3-112](editorial.md#p3-112) |
| A Notion import succeeded but lost its review batch; an owner could not identify the broken target or prepare a verified cutover. | [P3-115](editorial.md#p3-115) · [P3-116](editorial.md#p3-116) · [P3-303](modules.md#p3-303) |
| SEO settings worked per page. There was no site-wide diagnosis, permanent move workflow, or complete store offer markup. | [P3-301](modules.md#p3-301) · [P3-302](modules.md#p3-302) · [P3-303](modules.md#p3-303) · [P3-304](modules.md#p3-304) |
| Consent failed in the browser. Native counts had no provider destinations, code placement or dispatch evidence. | [P3-003](backlog.md#p3-003) · [P3-305](modules.md#p3-305) · [P3-306](modules.md#p3-306) · [P3-307](modules.md#p3-307) · [P3-308](modules.md#p3-308) |
| Growth services lacked actionable setup and independent delivery or quota verification. | [P3-210](platform.md#p3-210) · [P3-211](platform.md#p3-211) · [P3-309](modules.md#p3-309) · [P3-310](modules.md#p3-310) · [P3-311](modules.md#p3-311) |
| Catalog pricing changed before draft copy. The merchant lacked dispatch filters and checkout could look ready while visitors saw it closed. | [P3-312](modules.md#p3-312) · [P3-313](modules.md#p3-313) · [P3-315](modules.md#p3-315) · [P3-316](modules.md#p3-316) · [P3-317](modules.md#p3-317) · [P3-318](modules.md#p3-318) · [P3-319](modules.md#p3-319) · [P3-320](modules.md#p3-320) · [P3-321](modules.md#p3-321) |
| A real local restore preserved a private draft, but maintenance showed JSON; off-host recovery and physical-factor proof remained outstanding. | [P3-212](platform.md#p3-212) · [P3-213](platform.md#p3-213) · [P3-214](platform.md#p3-214) · [P3-215](platform.md#p3-215) |

## How to deliver each ticket

Use the hard dependencies in each ticket when selecting work. “None” means the ticket can start on the Phase 2 baseline. Changes to one owner outcome may use several small reviewed PRs. Each increment keeps the current entry points working and records the evidence appropriate to its boundary. If the ticket changes a public projection, include an anonymous check and an unauthorized or unavailable case. If it changes state, include stale-version, retry and recovery cases as applicable. Every ticket closes on its owner demonstration in the stated environment. No implementation or tracker publication is part of this plan.

<a id="shared"></a>

## Shared site workflows

<a id="p3-001"></a>

### P3-001 — Publish a standalone page as the localized homepage

**Owner outcome** — A new owner can create and publish a normal page or landing page, choose it as Home, and open the live result.

**Scope** — Generate the stable key from the ordinary creation flow. Apply collection-plan rules to lessons and documents where applicable. Validate Home against the published, visible locale. Distinguish selected, fallback and unavailable states. Render one primary headline.

**Accept when** — In a clean packaged install, publish both formats from the editor, set a published Arabic page as Home and open it signed out. A draft-only translation cannot appear as live Home. The owner sees the exact offending field on failure and retains the draft. Verify ordinary articles and gated lessons still publish under their existing rules.

**Depends on** — None.

<a id="p3-002"></a>

### P3-002 — Edit a form without losing registrations on published pages

**Owner outcome** — The owner can correct a form or its wording, decide which pages adopt the revision and immediately withdraw a form when needed.

**Scope** — Save an immutable definition and consent version. Accept the version bound to the exact published placement until explicitly upgraded or withdrawn. Show affected published locales and a version label in the picker. Keep disabled pages, stale submissions from replaced page revisions and forced-withdrawal cases distinct.

**Accept when** — Publish two pages with v1. Rename the form, upgrade only one page to v2, submit once to each and retry the submissions. The inbox records one lead per submission with the correct consent text and version. Withdrawing v1 stops its submissions and leaves v2 available.

**Depends on** — [P3-001](backlog.md#p3-001).

<a id="p3-003"></a>

### P3-003 — Honor the visitor’s analytics choice

**Owner outcome** — The owner can enable local analytics confident that a visitor’s explicit refusal takes effect on the next visit.

**Scope** — Repair native consent submission on actual public HTML while preserving same-origin write protection. Retain both consent modes, path exclusions, existing privacy signals, retention and the private-surface exclusion.

**Accept when** — In an unmodified browser click Allow and Decline under each mode. Each returns to the same eligible page and persists across reload. After the reporting interval the expected allowed visit counts, refusal and excluded paths add zero, and an explicit privacy signal takes precedence.

**Depends on** — None.

<a id="p3-004"></a>

### P3-004 — Link to the right translation and see where a resource is used

**Owner outcome** — The owner can link a menu or button to a site item by title and inspect which pages and languages would be affected by a change.

**Scope** — Introduce typed resource references and an access-filtered usage report. Classify draft, live and historical references with a source link. Keep external and legacy literal links supported. Give an editor an explicit choice for a missing destination translation. Other modules add their own resource projections in their tickets.

**Accept when** — Link an English and an Arabic menu to one stable item, change its public address and verify both localized destinations. Hide one translation and see the prescribed fallback and its reason. Public and unauthorized staff views reveal no private draft titles or gated metadata.

**Depends on** — None.

<a id="p3-005"></a>

### P3-005 — Preview and apply the whole proposed site change

**Owner outcome** — The owner can review a theme, brand, profile, menu and selected revision together while following links across their own site.

**Scope** — Use a private candidate tied to exact base revisions and approved theme artifacts. Preserve the banner, locale, viewport selection and preview boundary during navigation. Show the changed settings and fallback when restoring an older appearance. Reuse the public renderer with private, authorized projections.

**Accept when** — Change the wordmark, color, menu and theme together. Follow Home → article → campaign in the private preview at desktop and Arabic phone width. The signed-out view stays live until Apply. A concurrent change stops stale Apply, and consent, form and checkout actions in preview cause no public effects.

**Depends on** — [P3-001](backlog.md#p3-001), [P3-004](backlog.md#p3-004).

<a id="p3-006"></a>

### P3-006 — Finish first-site setup and return to daily work

**Owner outcome** — An owner moves from enrollment to identity, a useful homepage, navigation, first publication and View site. On their next visit they land in their chosen workspace.

**Scope** — Expose Meridian, Classic and Slate and the personal/site layout choices. Keep a clear mobile menu and role-appropriate shortcuts, and distinguish public appearance from admin appearance. Show empty Writing, Learning, Docs and About destinations only when the owner has chosen useful content or deliberately enabled an empty section.

**Accept when** — A first-time owner completes the path in Meridian with no sample data and reopens their saved start screen. Themes and Menus are reachable in Meridian, Classic and Slate. At 375 px navigation does not push all daily actions below several rows. Hiding a shortcut cannot change authorization or remove access to security/recovery.

**Depends on** — [P3-001](backlog.md#p3-001).

<a id="p3-007"></a>

### P3-007 — Inspect what one URL shows and why

**Owner outcome** — From a public page an authorized owner can open an inspector, compare live and proposed output and jump to the cause of a missing item or unexpected label.

**Scope** — Combine revision, locale, theme/slot origin, dependencies, SEO and measurement eligibility from their owning services. Report disabled modules, unavailable translations, blocked destinations and last verification when known. Include authorized “edit this locale” and “view published” actions.

**Accept when** — For one Arabic campaign, identify an English literal link, a missing share image and why a destination would be suppressed before consent. Follow each permitted correction to its exact item and locale. A public visitor and a staff member without the relevant capability cannot open restricted diagnostics.

**Depends on** — [P3-004](backlog.md#p3-004), [P3-005](backlog.md#p3-005), [P3-202](platform.md#p3-202), [P3-301](modules.md#p3-301), [P3-305](modules.md#p3-305).

<a id="p3-008"></a>

### P3-008 — Rehearse a campaign before launch

**Owner outcome** — An owner can try a proposed campaign as an Arabic or French visitor and check what would happen to a signup, product card and measurement destination.

**Scope** — Build a private simulation on the resolved candidate and the inspector. Use synthetic inputs and read-only quote, form and consent decisions. Show the affected pages and distinguish simulated from provider-verified results.

**Accept when** — Rehearse a translated campaign with three real product references and an embedded signup. Toggle consent, try an unavailable variant and submit a sample registration. The result explains each branch; counts of leads, queued sends, reservations, payments and analytics are unchanged.

**Depends on** — [P3-007](backlog.md#p3-007), [P3-113](editorial.md#p3-113), [P3-314](modules.md#p3-314).

<a id="p3-009"></a>

### P3-009 — Try a starter site using existing content

**Owner outcome** — A publisher can audition a publication, club or shop starting point and adopt selected pieces on an existing or empty site.

**Scope** — Conditional on publisher trials showing a repeated setup need. A recipe names versioned theme settings, independent patterns and optional extension requirements. Apply stays selective and private until confirmed. Adding a recipe cannot install a plugin, enroll an identity or publish sample content.

**Accept when** — Preview a club recipe against an empty site and one with Arabic articles. Adopt only its homepage pattern; the domain, public content, other settings and installed plugins stay as the owner selected. Missing assets and packages are identified with a next action.

**Depends on** — [P3-005](backlog.md#p3-005), [P3-103](editorial.md#p3-103), [P3-201](platform.md#p3-201), [P3-205](platform.md#p3-205).

<a id="p3-010"></a>

### P3-010 — Verify the site with keyboard, screen reader and real phone

**Owner outcome** — The owner can verify that visitors and staff can complete the advertised journeys in the supported interface languages and report a reproducible failure.

**Scope** — Use shared tokens and generated CSS, logical layout and translated UI. Check landmarks, role names, visible focus, error announcements, text scale, contrast, reduced motion and narrow layouts through signup, editing, navigation and the enabled feature paths. Repeat for each newly enabled module.

**Accept when** — Record EN/AR/FR results on desktop and physical phone using keyboard and a screen reader. Publish and find a page, recover from a required-field error, use an RTL menu and submit its form once. Record exact environment and observed result; repeat the relevant journeys on the release candidate.

**Depends on** — [P3-001](backlog.md#p3-001), [P3-002](backlog.md#p3-002), [P3-006](backlog.md#p3-006).

<a id="p3-011"></a>

### P3-011 — Publish a readable long-form article and return to its source

**Owner outcome** — A publisher can check the reading experience for a technical article on desktop and phone, then return directly to the exact language revision to correct it.

**Scope** — Review a saved article in the active theme. Use the existing Markdown contract for headings, code, figures, tables, citations and math. Provide a navigable section outline on desktop and a compact accessible outline on phone. Share the authorization and locale-aware edit/view links with the inspector.

**Accept when** — Compare a technical article with code and a wide table in private preview and public output. Follow a section in Arabic on a small screen, navigate back and edit the same locale as owner. A signed-out visitor receives a readable page with no private edit action.

**Depends on** — [P3-005](backlog.md#p3-005).
