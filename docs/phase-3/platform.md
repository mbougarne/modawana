# Themes, extensions and site operations

[العربية](platform.ar.md) · [Phase 3 backlog](backlog.md)

These tickets propose owner-visible workflows. Today the owner can apply a built-in theme, approve a staged theme pack, activate a staged plugin, grant publishing access and recover a backed-up site. The signed installer already verifies packages. Site operators control package trust, files, deployment and recovery. A self-hoster may perform both roles. The managed-service tickets at the end require a separate pilot decision. [Theme formats](../public-pages.md#theme-pack-api-2) · [Extension contracts](../plugins.md) · [Distribution](../self-hosted-release.md) · [Recovery](../operations/recovery.md)

## Appearance

<a id="p3-201"></a>

### P3-201 — Compare themes on the site you run

**Owner outcome** — Choose a design after seeing the same real article, page or storefront in each candidate.

**Scope** — A gallery of built-ins and approved packs exposes compatibility, supported views and inherited layouts. Compare the same content, locale, viewport, light/dark choice and proposed branding using the shared private preview.

**Accept when** — Switch two themes while reading the same Arabic article at phone width, follow a menu link within the preview, and return to the theme choice. An anonymous visitor keeps seeing the applied version.

**Depends on** — [P3-005](backlog.md#p3-005).

<a id="p3-202"></a>

### P3-202 — Inspect the source behind a theme element

**Owner outcome** — Discover which file, layout and value set the width of an article or the appearance of a storefront.

**Scope** — Present the installed pack’s actual manifest, scoped CSS where applicable, named assets and inherited host slots. For built-ins show the packaged template and style source matching the installed release. Report the origin of effective values, including site branding. Restrict the explorer to reviewed public presentation assets.

**Accept when** — Selecting the narrow example’s content column leads to its actual `theme.json` value and host template. An older-format pack shows its scoped CSS. Each view identifies the inspected release or package digest.

**Depends on** — [P3-201](platform.md#p3-201).

<a id="p3-203"></a>

### P3-203 — Customize and export a site-owned theme variant

**Owner outcome** — Widen article text or change the presentation of product cards and take that design to another installation.

**Scope** — Fork an inspected version into a site-owned draft. Start with approved token values and named host layout variants, including a product-card treatment. Keep the signed original immutable. Record the base digest, display changes, check compatibility on import and offer restore as a new draft. Go retains control of the document head, access notices, forms and checkout.

**Accept when** — Create a wider article and alternate storefront card layout, compare both privately, apply, export and import on a compatible clean site. The original pack still matches its checksum. An unavailable base is identified before activation.

**Depends on** — [P3-202](platform.md#p3-202), [P3-005](backlog.md#p3-005).

## Plugins and packages

<a id="p3-204"></a>

### P3-204 — Find an extension by the job it does

**Owner outcome** — Search for a capability such as booking requests and see which packages can be used on this site.

**Scope** — Build a read-only directory from the operator’s verified catalog and local inventory. Index localized titles, purpose, categories and compatibility. Identify available, staged, installed, active and incompatible entries. Preserve access to legacy local packages and identify the provenance actually known.

**Accept when** — Search by purpose, filter to compatible plugins and find an approved catalog entry alongside an already installed local item. An expired catalog is identified and cannot authorize acquisition.

**Depends on** — None.

<a id="p3-205"></a>

### P3-205 — Read a plugin’s own details before choosing it

**Owner outcome** — Open a stable package page and understand what it does, who supplies it and what access it requests.

**Scope** — Show available examples, maintainer, license, instructions, support, compatibility, permissions in plain language, provenance and release notes. Bind catalog metadata and media to the reviewed version. Offer available actions according to the installation policy. Identify missing metadata on older packages.

**Accept when** — Open an uninstalled catalog plugin by link, understand what it can access, and see the next action. A legacy package without publisher or release notes reports those details as unknown.

**Depends on** — [P3-204](platform.md#p3-204).

<a id="p3-206"></a>

### P3-206 — Add a trusted package or track the operator’s installation

**Owner outcome** — Start installation from the package page and know when the plugin is ready to enable.

**Scope** — Record requests by site, package, version and digest. A self-hosting operator fulfills a request with the existing signed installer or consciously stages a local artifact for checksum approval. Show waiting, failed, declined and installed states with the next action. Operator trust keys, package files and any required maintenance window stay under operator control.

**Accept when** — A repeated request yields one installation. A changed digest requires fresh review. A newly installed plugin remains disabled until the owner enables it, and failure leaves the active version usable.

**Depends on** — [P3-205](platform.md#p3-205).

<a id="p3-207"></a>

### P3-207 — Predict and recover from an extension change

**Owner outcome** — Decide whether to update, disable or remove a plugin after seeing the consequences for content, access and data.

**Scope** — Bind review to the installed revision and exact candidate digest. Compare versions, capabilities, network destinations, contributions, migrations and pages using them. Distinguish disabling, removing approval and removing operator-staged files. Show settings revisions and the supported recovery path. An irreversible data migration requires a matching pre-upgrade backup or a compatible forward repair.

**Accept when** — A staged update displays both versions and the changed widget text before approval. A stale review cannot apply. Disabling identifies a dependent page and its private preview names the unavailable plugin. Re-enabling restores the saved text. The recovery instructions reflect migration compatibility.

**Depends on** — [P3-205](platform.md#p3-205), [P3-206](platform.md#p3-206), [P3-004](backlog.md#p3-004).

<a id="p3-208"></a>

### P3-208 — Work with plugin records inside the dashboard

**Owner outcome** — Open an installed plugin’s own workspace, filter its records and perform an authorized action.

**Scope** — Add a versioned host-rendered contribution for namespaced list, detail and typed actions. Go owns schemas, localization, resource authorization, action validation, optimistic versions and exact retry. Link to the workspace from the package page. Keep existing text panels, settings, widgets and Wasm contracts readable.

**Accept when** — An authorized owner can select a record and apply a state change once across an exact retry. A stale edit requires review, permission changes apply to direct navigation and writes, and disabling removes operational access while retaining the records. An older plugin still works.

**Depends on** — [P3-205](platform.md#p3-205).

<a id="p3-209"></a>

### P3-209 — Manage a booking request with a reference plugin

**Owner outcome** — Discover, install and use an extension for a complete everyday task.

**Scope** — Supply an optional reviewed booking-request reference package. In its workspace the owner records an incoming request, filters pending requests, opens one and confirms or declines it. This first example uses owner-entered requests and the plugin’s own records. Public registration and access to stored form submissions are separate product decisions.

**Accept when** — Starting with an empty site, find the package by purpose, obtain it under site policy, enter one request, confirm it and see the record leave the pending queue. Disable and re-enable it and verify the same record. Packaging creates no demo records or identities.

**Depends on** — [P3-206](platform.md#p3-206), [P3-207](platform.md#p3-207), [P3-208](platform.md#p3-208).

## Publishing connections

<a id="p3-210"></a>

### P3-210 — Authorize a publishing tool for a named collection

**Owner outcome** — Choose a collection by title, connect an editorial tool and see precisely what it may draft or publish.

**Scope** — Surface effective collection, scope, expiry and parent-grant information in publishing-token and MCP/OAuth consent and management. Keep direct CLI bearer tokens distinct from MCP grants, and retain review gates, per-action scope checks and revocation of dependent access.

**Accept when** — A draft-only CLI grant creates one authorized private revision across an exact retry. A separately consented MCP client sees its permitted destination and cannot publish with draft-only scope. Disconnecting a grant or revoking its parent removes the corresponding access.

**Depends on** — None.

<a id="p3-211"></a>

### P3-211 — See where a scheduled lesson was delivered

**Owner outcome** — Follow a scheduled lesson to its blog and Notion destinations and recover a partial delivery without duplicating the successful one.

**Scope** — Expose sanitized destination receipts from the existing publisher runner and per-destination checkpoints. Show the exact source revision, review requirement, last confirmed outcome and recovery action for uncertain delivery. Retain runner-held credentials and operator-controlled scheduling.

**Accept when** — Exercise success at one destination and an uncertain result at the other. The owner can tell them apart, reconcile the uncertain delivery and resume the same revision. Real dual-destination acceptance on the intended runner is required before advertising that integration.

**Depends on** — [P3-210](platform.md#p3-210).

## Self-hosted release

<a id="p3-212"></a>

### P3-212 — Install and safely upgrade a self-hosted site

**Owner outcome** — An owner operating their own server can identify the running release and upgrade it while preserving the site.

**Scope** — Qualify a clean, identified native/container candidate and the supported previous release. Use the old release for the pre-migration snapshot, verify signatures or published checksums as applicable, stop the previous writer and record readiness and recovery results. Preserve notices. Making the repository public is a separate release-manager decision after checking history, branches, issues, build artifacts and third-party licenses.

**Accept when** — A fresh packaged install and an upgrade of an existing site preserve public URLs, revisions, assets and approved extensions. A failed candidate can be recovered with the matching old release and snapshot. Publish the tested upgrade pair and remaining environment limits.

**Depends on** — None.

<a id="p3-213"></a>

### P3-213 — Verify independent access and recovery on real devices

**Owner outcome** — The owner can change computers or lose a daily sign-in device and recover control with a tested independent method.

**Scope** — Guide the owner through adding and testing an independent backup, offline code storage and restricted recovery. Reuse the original-owner passkey and optional password-plus-TOTP rules, the last-factor safeguard and existing staff revocation. Record support by actual OS/browser/provider combination.

**Accept when** — Complete phone-assisted sign-in and physical security-key enrollment/sign-in on the supported matrix. Redeem an offline code once and test a replacement before removing the old factor. Record unverified combinations. A virtual authenticator alone cannot close this ticket.

**Depends on** — None.

<a id="p3-214"></a>

### P3-214 — Verify an encrypted backup can restore the site

**Owner outcome** — See when the latest off-host backup and independent restore were verified and which data the site could lose.

**Scope** — Let operators record a sanitized receipt for encryption, off-host completion, release, backup age and isolated restore drill, including timings and required reconnections. Keep archive locations, private keys, customer data and credentials out of the owner receipt. Distinguish a completed copy from a tested restore.

**Accept when** — Restore a real encrypted off-host copy into a clean isolated destination with its matching release. Compare content hashes, draft/live state and approved packages. Credentials and restored reader progress follow the documented invalidation policy. The owner can see the last successful drill, a stale copy and an untested backup.

**Depends on** — [P3-212](platform.md#p3-212), [P3-213](platform.md#p3-213).

<a id="p3-215"></a>

### P3-215 — Reopen the right services after maintenance

**Owner outcome** — Show visitors a localized maintenance page and know which services can be resumed after recovery.

**Scope** — Serve minimal localized HTML with HTTP 503 for human navigations, retain API responses and owner login, and keep readiness at 503 during maintenance. Show an owner checklist for re-enrollment, staff reconnects, provider reconnection and payment reconciliation where applicable. Restored external delivery stays paused until its own prerequisites pass.

**Accept when** — On a restored site, EN/AR/FR visitors get the appropriate maintenance view and screen-reader announcement. The owner can sign in and resume the public site. A prior store still needs separate settlement review and explicit checkout activation; a scheduled publisher cannot resume using a revoked grant.

**Depends on** — [P3-214](platform.md#p3-214).

## Conditional managed-service pilot

P3-216 through P3-218 apply if managed hosting is separately approved. The self-hosted release has its own gate. The pilot reuses the same application and protects one local database and data root per customer installation. [Managed-hosting baseline](../cms-platform-architecture.md#open-source-distribution-and-managed-hosting)

<a id="p3-216"></a>

### P3-216 — Bring a verified customer domain online

**Owner outcome** — A hosted owner can claim a domain, complete private owner enrollment and open an isolated site at its final HTTPS origin.

**Scope** — The operator control plane owns domain verification, placement, quotas, release pin and lifecycle receipts. Allocate an independent runtime, volume, database and key per site. Fix the canonical origin and passkey RP ID before enrollment. Limit control-plane records to operational metadata and scope support access.

**Accept when** — Provision two sites, retry one operation, and get exactly two isolated installations. Unverified hosts are not routed. Each owner sees only their site, and maintenance on one leaves the other serving normally.

**Depends on** — [P3-212](platform.md#p3-212), [P3-213](platform.md#p3-213), [P3-214](platform.md#p3-214), [P3-215](platform.md#p3-215).

<a id="p3-217"></a>

### P3-217 — Upgrade and restore one hosted site at a time

**Owner outcome** — A hosted owner can see their maintenance window, release health and restore point while other customers continue operating.

**Scope** — Canary rollout by pinned image and installation, old-release snapshot, stop-before-start, isolation checks, quotas, health, egress containment and auditable recovery. Scope operational credentials and restore targets per site.

**Accept when** — A failed canary stops rollout, returns the affected site to a verified working snapshot and leaves its neighbor available. A restore drill reports its data-loss window and elapsed recovery time with external deliveries suppressed.

**Depends on** — [P3-216](platform.md#p3-216), [P3-214](platform.md#p3-214).

<a id="p3-218"></a>

### P3-218 — Leave managed hosting with a usable site

**Owner outcome** — A hosted owner can suspend and resume service or move the site to independent hosting with their records.

**Scope** — Separate reversible suspension from explicit permanent offboarding. Provide content export and a coordinated operational archive, plus documented transfer coverage for forms, orders, media, plugins and themes. Define cutoff, secure handover, domain/RP changes, separate credential setup and retention/deletion acknowledgement.

**Accept when** — Resume a suspended pilot site with data intact. Rehearse a separate exit to an independent host, verify public content and private business records with their owner, reconnect factors/providers, and record the deletion decision after acknowledging the handover.

**Depends on** — [P3-216](platform.md#p3-216), [P3-214](platform.md#p3-214).
