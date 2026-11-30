# Phase 3 · Publishing and editorial work

[العربية](editorial.ar.md) · [Phase 3 backlog](backlog.md)

These tickets cover the work of building pages, editing with a team and maintaining the published site. P3-116 and P3-117 have explicit audience decisions before implementation.

## Pages and reusable sections

<a id="p3-101"></a>

### P3-101 — Edit a nested page layout by keyboard

**Owner outcome** — An editor can understand the outline of a landing page, duplicate a block, move it between columns and undo a mistake.

**Scope** — Provide an outline for the existing typed blocks and authorized plugin blocks. Keep stable IDs on moves, give duplicates fresh IDs and keep focus on the affected block. Undo and redo act on the working draft. The existing revision and conflict rules govern Save.

**Accept when** — Using only a keyboard, move a heading and image between columns, duplicate the image, undo, redo and save. Reload the draft and confirm its order and placement in the themed preview. Confirm the current published page is still intact.

**Depends on** — [P3-001](backlog.md#p3-001).

<a id="p3-102"></a>

### P3-102 — Feature chosen content on a campaign page

**Owner outcome** — The owner can select specific articles or guides and show them in the order a campaign needs.

**Scope** — Extend the existing content list with manual selection and category or tag filters where supported. Reference each item by stable identity. Resolve cards under the active locale and public access policy. Offer a useful empty state and flag unavailable targets in the editor. The separate merchandising ticket P3-314 adds products to this picker and supplies their commercial fields.

**Accept when** — Publish three field notes and choose two in reverse publication order. The public campaign shows those two cards in that order, and unpublishing one removes its public card. An Arabic page identifies missing Arabic targets privately to its editor. A category-filtered article list returns only eligible published items.

**Depends on** — [P3-001](backlog.md#p3-001), [P3-004](backlog.md#p3-004).

<a id="p3-103"></a>

### P3-103 — Save and reuse an independent section pattern

**Owner outcome** — An owner can save a working group of blocks as a named pattern and use it on another page.

**Scope** — Add an owner-managed pattern library with names, search, previews and block requirements. Inserting a pattern copies its blocks with fresh IDs into the destination draft, retaining typed references and reporting unavailable dependencies.

**Accept when** — Copy one registration section to two drafts, edit one copy and verify the other is unchanged. Editing or retiring the library pattern leaves previously inserted copies and published pages intact.

**Depends on** — [P3-101](editorial.md#p3-101).

<a id="p3-104"></a>

### P3-104 — Roll out a shared section to selected pages

**Owner outcome** — An owner can update a shared campaign notice, review every affected page and language, and apply the change only where intended.

**Scope** — Offer a linked section with immutable, localized versions. Each page revision pins its selected version. Preview differences for the chosen pages, then publish the reviewed set in one transaction after checking rights, current versions and translation reviews for every selection. Disallow cyclic inclusion and preserve historical rendering.

**Accept when** — Two published pages use version one. Apply version two to only one and verify the other still renders version one. In a separate grouped promotion, change one selected page or let its translation approval become stale after preview. The whole group keeps its previous live revisions, and the owner sees which selection needs review. Retrying a successful promotion creates no extra revisions.

**Depends on** — [P3-004](backlog.md#p3-004), [P3-005](backlog.md#p3-005), [P3-103](editorial.md#p3-103).

## People, languages and assets

<a id="p3-105"></a>

### P3-105 — Compare changes before restoring a revision

**Owner outcome** — An owner can identify which revision changed a paragraph, a block or an SEO field and restore the intended version.

**Scope** — Display author when known, precise time, locale, revision identity and live or draft status. Compare Markdown text, block moves and supported metadata. Show older imported revisions with unknown authorship explicitly.

**Accept when** — Two same-day revisions share a title but differ in body text. The owner identifies the right one from its difference, restores it into a new draft and confirms the published revision stays live until explicitly republished. A concurrent edit leaves a recoverable conflict.

**Depends on** — None.

<a id="p3-106"></a>

### P3-106 — Hand a specific draft to an editor or reviewer

**Owner outcome** — The owner can assign work and receive a review request for the exact revision a staff editor intends to publish.

**Scope** — Support authorized Markdown and block drafts, an assigned reviewer, requested changes and a review queue. Bind decisions to the immutable revision, actor and locale. Keep the permitted publish action separate from editorial review. Recheck current capability when acting on a request.

**Accept when** — An invited editor submits a block-page revision, receives feedback, edits and resubmits. The reviewer sees the new changes and publishes that exact revision if permitted. A previously reviewed revision cannot authorize a later edit. A revoked invitation or membership grants no further access.

**Depends on** — [P3-001](backlog.md#p3-001), [P3-105](editorial.md#p3-105).

<a id="p3-107"></a>

### P3-107 — Find and review every affected translation

**Owner outcome** — From an English dashboard, the owner can find an Arabic draft, see what changed in its source and assign it for review.

**Scope** — Separate the workspace language from content filters. Show a matrix of missing, draft, source-changed, reviewed and published translations tied to exact source and target revisions. Preserve the independently published translation and its URL until its replacement is reviewed and published.

**Accept when** — Change the English source of a bilingual article. The Arabic translation enters the review queue and its current public version remains readable. Compare the source change, review the Arabic draft and publish it without changing French availability or the editor’s dashboard language.

**Depends on** — [P3-105](editorial.md#p3-105), [P3-106](editorial.md#p3-106).

<a id="p3-108"></a>

### P3-108 — See what each public language and interface label will show

**Owner outcome** — The owner can decide whether a language is ready for visitors, identify where a label appears and hide empty homepage sections.

**Scope** — Show public-language coverage for content, profile and interface labels separately. Preview sample pages in the selected language, including RTL and explicit fallback. Resolve internal destinations per locale. Keep navigation wording independent from schema-type terminology. Offer visibility controls for empty optional sections and their default links.

**Accept when** — Renaming Writing in navigation leaves the Article schema choice intact. An Arabic menu resolves a published Arabic target, and a missing translation follows the documented explicit alternative. The owner previews Spanish fallback coverage and sees the consequence of enabling it. Hiding an empty section produces the expected homepage and default navigation.

**Depends on** — [P3-004](backlog.md#p3-004), [P3-005](backlog.md#p3-005).

<a id="p3-109"></a>

### P3-109 — Find a media asset and replace selected uses

**Owner outcome** — An owner can search for an old photograph, see which pages and locales use it and replace it in just the selected drafts.

**Scope** — Add filename and type search and a usage list distinguishing draft, published, configuration and retained historical references. Show alt text and captions per placement and language. Upload the replacement as a new immutable file, retain historical references and show the existing public-reuse warning before use in protected content.

**Accept when** — A photograph appears in an article and a translated page. Replace only the selected placement, verify its localized alt text, and publish that draft. The untouched page and retained historical revision still use the old asset. Public media visibility continues to follow actual live access across all references.

**Depends on** — [P3-004](backlog.md#p3-004).

<a id="p3-110"></a>

### P3-110 — Reorganize a documentation guide without breaking its links

**Owner outcome** — The owner can group related material, review an ordered guide in each language and understand what happens to links after a move.

**Scope** — Extend collection and taxonomy management with a localized outline, usage counts and an impact preview for reordering, conversion and relabeling. Keep collection membership distinct from discovery categories and tags. A change to an active learning plan retains its explicit review and gate rules.

**Accept when** — Convert two linked published articles to a documentation guide and reorder them. Their localized sequence is correct, original public links still reach the same content, and category filters return the intended items. A move affecting a gated path identifies the required plan action before anything changes.

**Depends on** — [P3-004](backlog.md#p3-004).

<a id="p3-111"></a>

### P3-111 — Let visitors find eligible published content by its body text

**Owner outcome** — An owner can make a public article discoverable using a phrase readers remember from its text and verify what visitors can find.

**Scope** — Maintain a rebuildable locale-specific search projection of accessible published titles, summaries and eligible body text in local SQLite. Resolve current public access before returning results, snippets or counts. Index protected lessons by explicitly public teaser fields only. Refresh on publication, unpublication, access, taxonomy and locale-visibility changes.

**Accept when** — A body-only phrase finds the intended public article in its language. A phrase unique to protected or draft text yields no title, snippet or hit count attributable to that text. Unpublishing or hiding a locale stops matches immediately, including during an index rebuild.

**Depends on** — [P3-004](backlog.md#p3-004).

## Learning, forms and transfer

<a id="p3-112"></a>

### P3-112 — Publish a course with a clear route through its prerequisites

**Owner outcome** — A course owner can see which lessons are ready, why a learner is locked and where a returning or finished learner goes next.

**Scope** — Show publication, translation, quiz review, active path and homepage placement together with available actions. Name prerequisite lessons and link to the appropriate language. Offer resume and completion actions keyed to the existing browser-scoped progress and active plan.

**Accept when** — A learner starts an ordered two-lesson path, sees the named prerequisite, fails a quiz, retries and passes, resumes after reload, and reaches a completion action after lesson two. A fresh visitor receives only an allowed teaser, and the server continues to grade and unlock lessons.

**Depends on** — None.

<a id="p3-113"></a>

### P3-113 — Publish one registration form in multiple languages

**Owner outcome** — The owner can offer the same workshop in Arabic and French with session choices and the correct consent wording for each language.

**Scope** — Introduce localized titles, field labels, choices and consent on immutable form versions, with stable field and option IDs. Add select, checkbox and date fields alongside existing text types. Preserve submissions’ field meanings, originating page, locale and exact consent wording.

**Accept when** — Both languages submit to one form with the right session ID and their respective consent strings. A repeated submission produces one lead. Editing a translation privately leaves the currently published binding usable, and explicit withdrawal immediately stops new submissions to the withdrawn version.

**Depends on** — [P3-002](backlog.md#p3-002).

<a id="p3-114"></a>

### P3-114 — Assign and follow up on a lead from the private inbox

**Owner outcome** — The owner can find registrations for one campaign, assign a staff member and export the selected records for follow-up.

**Scope** — Filter by form, campaign page, locale, status, assignee and tags. Add narrowly scoped lead-handling permissions, separate private lead values from analytics and retain the form’s retention policy. Export stable field IDs with human-readable column names and include locale and consent context.

**Accept when** — Assign a French registration, mark it contacted and export the matching selection. A staff member without lead permission cannot read or export it. Expired records are absent from inbox, search and CSV. The anonymous analytics count contains no contact or consent text.

**Depends on** — [P3-113](editorial.md#p3-113).

<a id="p3-115"></a>

### P3-115 — Review an import batch and repair its links before launch

**Owner outcome** — An owner can identify the drafts imported from one archive, repair a broken source link and see what still needs publication.

**Scope** — Extend native ZIP and Notion Markdown imports with a private batch of source locations, unresolved targets, destination items and media, proposed URLs and review states. For native transfers, offer a versioned dependency manifest with an explicit option to include non-sensitive shared-section and form definitions. Remap chosen exact versions, locales, field IDs and consent text. List missing definitions, catalog products and unapproved extensions for review, and preserve unknown block data. Keep old archives readable and require an empty native destination. Keep submissions, private leads, orders, credentials, grants and provider activation outside the content transfer.

**Accept when** — A two-page Notion import names a broken target and, once corrected, creates two drafts and one image. Retrying adds no duplicates and the review list contains only that batch. Import a native campaign into a fresh site. Its shared section and form resolve to their selected versions or the owner sees the exact missing reference and affected locale. Re-export preserves an unknown block. The campaign and its links require explicit review and publication, and the import creates no active external connection.

**Depends on** — [P3-004](backlog.md#p3-004).

<a id="p3-116"></a>

### P3-116 — Migrate a reviewed WordPress export

**Owner outcome** — A site owner moving from WordPress can see what will transfer, what needs replacement and which old URLs will still work.

**Scope** — Conditional on choosing existing WordPress publishers as a migration audience. Add a WXR dry run for supported posts, pages, terms and local attachment mappings. Give unsupported blocks or shortcodes and unresolved assets precise reasons. Prepare redirects for review and reuse the private import-batch and publication flows.

**Accept when** — Rehearse a representative export with supplied assets, connected articles, taxonomy and a legacy permalink. The owner can reconcile counts, resolve or acknowledge each unsupported item, retry without duplicates, and validate old URLs after deliberate publication.

**Depends on** — [P3-115](editorial.md#p3-115).

<a id="p3-117"></a>

### P3-117 — Carry anonymous learning progress to another device

**Owner outcome** — A course owner can offer a learner a way to continue a course on a second device while retaining anonymous participation.

**Scope** — Conditional on choosing courses as a primary audience and confirming cross-device need. Support an explicit, short-lived, single-use handover initiated by the active learner. Show what will transfer, allow cancellation, and apply current plan and epoch rules. Owner credentials and quiz answer keys never enter the handover.

**Accept when** — Starting on a phone, a learner explicitly authorizes a laptop to resume at the earned lesson. Expired, cancelled or consumed handovers cannot be reused. A course reset or changed gate keeps its current effect and the handover sends no personal identity to an analytics provider.

**Depends on** — [P3-112](editorial.md#p3-112).
