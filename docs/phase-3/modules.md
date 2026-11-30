# Phase 3 · Discovery, growth and commerce

[العربية](modules.ar.md) · [Phase 3 backlog](backlog.md)

These proposed tickets extend the public publishing core and optional first-party modules. The first customer is a multilingual publisher or small organization, with physical goods from one merchant per installation as the initial commerce scope. Optional modules keep separate activation and acceptance. A ticket with no prerequisite starts from the Phase 2 baseline.

Public SEO and product data use Go’s visitor-visible projection. Provider connections keep separate consent, credentials and delivery history. Staff permissions still apply inside the Store workspace. A payment ledger, a public page view and a private order receipt are separate records with different access and retention rules. The site inspector can read the decisions made by P3-301 and P3-305. Campaign rehearsal consumes those decisions privately and produces zero real events, leads, messages, reservations or payments.

P3-306 and P3-307 each require real test-property verification before their connector is promoted. P3-308 is conditional on a demonstrated provider need and operator review. P3-320 and P3-321 gate the public merchant checkout launch independently of the publishing release. A working checkout switch or inert sandbox credentials are insufficient evidence.

[Search and sharing](../cms-site-tools.md) · [Analytics](../integrations/analytics.md) · [Social publishing](../integrations/social-publishing.md) · [Editorial AI](../integrations/editorial-ai.md) · [Store and PayPal](../integrations/store.md) · [Commerce recovery](../operations/recovery.md#commerce-recovery-and-launch)

## Search visibility

<a id="p3-301"></a>

### P3-301 — Inspect search and sharing for one localized URL

**Owner outcome** — An owner can explain why a page appears in the sitemap, how it will be shared, and where to change its metadata.

**Scope** — Use the public route resolver and SEO renderer to provide the effective canonical, alternates, robots directive, sitemap and feed eligibility, social card, and structured data. Identify the supplying default, revision or override. Expose a separate, authorized candidate view for the site inspector.

**Accept when** — For a published French page and a draft edit the owner can compare both outputs, open the correct field, and verify the public HTML and sitemap agree with the live view. A gated lesson exposes only its permitted public metadata. The report labels search-engine indexing status as unknown until supplied by that engine.

**Depends on** — [P3-004](backlog.md#p3-004), [P3-005](backlog.md#p3-005).

<a id="p3-302"></a>

### P3-302 — Resolve search issues across languages

**Owner outcome** — An owner can find pages needing attention across the site and set suitable search defaults for a language and content type.

**Scope** — List affected URLs and the reason for duplicate effective titles, missing share images, broken internal links or missing intended translations. Preview revisioned title/image defaults and preserve explicit item overrides.

**Accept when** — The owner filters French results, corrects one duplicate, previews the affected URLs of a default change, and sees the issue clear after publication. An explicit Arabic item override survives the change.

**Depends on** — [P3-301](modules.md#p3-301).

<a id="p3-303"></a>

### P3-303 — Move a public URL and inspect its incoming links

**Owner outcome** — An owner can retire a campaign URL, choose a permanent or temporary move, and repair references still pointing to the old page.

**Scope** — Keep published slugs fixed in the ordinary editor. Give an authorized owner a separate version-checked URL move. In one transaction, reserve the new localized path for the same stable item and locale, set its canonical route and convert the former path to a chosen 307 or 308 redirect. Keep historical revisions and existing 307 rules intact. Report incoming literal links to repair. Stable internal references resolve to the new canonical.

**Accept when** — Move an existing published French campaign. The old URL redirects with the chosen status. The new URL serves the same published revision, and its canonical, language alternatives and sitemap use the new route. A conflicting path, stale version, loop, chain or ineligible target leaves both route and redirect untouched and identifies the reason. An older rule still returns 307.

**Depends on** — [P3-004](backlog.md#p3-004), [P3-301](modules.md#p3-301).

<a id="p3-304"></a>

### P3-304 — Preview the actual offer attached to a product

**Owner outcome** — A merchant can see which prices and availability a search service can read for a published product.

**Scope** — Derive Product and Offer output from the public storefront projection, including eligible active variants, currency, price and public availability. Use the same projection for preview and HTML. Exact inventory, hidden variants and draft translations stay private.

**Accept when** — After an eligible variant changes price or sells out, the merchant can verify matching amounts and availability in the localized public product, JSON-LD and inspector. Disabled storefronts and inaccessible products emit no offers.

**Depends on** — [P3-301](modules.md#p3-301).

## Measurement destinations

<a id="p3-305"></a>

### P3-305 — Configure named measurement destinations and see where each applies

**Owner outcome** — An owner can keep local counts, configure destinations independently, and ask what each would do on one page before and after consent.

**Scope** — Each connection records provider, environment, public ID or secret reference, declared event and field allowlist, consent purpose, eligible routes/locales, and supported delivery mode. Browser tags declare supported head, body-start or body-end positions. Server events have no HTML slot. Expose a private, read-only decision with inclusion or suppression reason. External connections require affirmative consent and honor GPC/DNT. Keep the native collector independent.

**Accept when** — Two destinations on the same French page can have different outcomes under the same choice. Decline, privacy signals, staff/admin, previews and protected reads suppress external delivery. Diagnostics contain no lead values, order/customer data, queries or credentials. Saving or inspecting a connection generates zero measurement events.

**Depends on** — [P3-003](backlog.md#p3-003), [P3-004](backlog.md#p3-004).

<a id="p3-306"></a>

### P3-306 — Verify a Plausible destination for one public campaign

**Owner outcome** — An owner can connect a named Plausible destination, test it separately from production, and verify a permitted campaign event.

**Scope** — Make Plausible the first optional server-side connector. Agree its required transport fields against the disclosure and consent model before activation. Dispatch approved events after commit and retain bounded, redacted per-destination status. Use stable internal event identity and be explicit when a provider cannot resolve an uncertain delivery.

**Accept when** — With a real test property, one signed-out opted-in page view and one accepted form lead reach the selected destination. Replaying the form creates no second dispatch. Declined or excluded activity sends nothing. If the provider requires data outside the approved policy, activation stays closed with the reason shown.

**Depends on** — [P3-002](backlog.md#p3-002), [P3-305](modules.md#p3-305).

<a id="p3-307"></a>

### P3-307 — Place and verify a reviewed GA4 browser tag

**Owner outcome** — An owner can use a GA4 measurement ID on specific public pages, see its actual insertion position, and verify it on a test property.

**Scope** — Support a host-reviewed browser recipe with the provider’s permitted position, expected origins, consent gate and approved event fields. Show scope per locale and environment. Support multiple named connections and flag duplicate property/scope combinations. Derive the page’s content security policy from applicable reviewed connections.

**Accept when** — On an eligible page, the opted-in browser loads the tag once at the displayed location and a real test property confirms the expected event. A declined visit makes zero analytics requests. Admin pages, gated material and URLs carrying excluded data stay outside the connector. The owner can disable GA4 while retaining native counts.

**Depends on** — [P3-305](modules.md#p3-305).

<a id="p3-308"></a>

### P3-308 — Request a reviewed custom measurement recipe

**Owner outcome** — An owner whose provider has no built-in connector can submit its official tag and placement instructions to the operator and track the decision.

**Scope** — Conditional extension after the supported connectors prove useful. Accept a named vendor recipe with declared public parameters, origins, event fields, purpose, supported slots and site scope. Provider-supplied code remains inert at submission. The operator reviews the versioned recipe and grants only the approved operations. The owner can disable or revert an approved version.

**Accept when** — A submitted tag cannot run until its recipe is approved and consent is present. A requested unsupported slot, origin or data field gets a reason. Approval, denial, testing and withdrawal are visible independently of the other destinations.

**Depends on** — [P3-305](modules.md#p3-305), [P3-307](modules.md#p3-307).

## Social publishing and editorial AI

<a id="p3-309"></a>

### P3-309 — Connect a social channel with an actionable setup check

**Owner outcome** — An owner can see the supported destinations, identify missing installation setup, connect the intended account and understand when reconnection is due.

**Scope** — Expose setup and readiness per supported channel, including its operator-owned app configuration, required permissions, connected account, credential expiry or revocation, and last verified destination. Keep secrets on the server and require fresh owner authentication for connection changes.

**Accept when** — A fresh site shows a concrete next step per channel. A connected owner verifies the actual destination and sees which step failed after revocation. Each channel advertised as verified has its own real test-account receipt. Locally simulated providers are marked as such.

**Depends on** — Phase 2 baseline.

<a id="p3-310"></a>

### P3-310 — Schedule and reconcile a multilingual social campaign

**Owner outcome** — An owner can see exactly which revision, locale and message will go to each channel, then identify what was delivered, cancelled or remains uncertain.

**Scope** — Group existing revision-pinned social jobs by campaign. Preview each destination’s copy and eligible media, preserve its stable delivery identity, and check connection and public revision at dispatch. Record retryability, receipt and uncertainty separately. Rehearsal reads the preview without queuing work.

**Accept when** — The owner schedules French and Arabic copies to distinct test destinations, cancels one before dispatch and sees a verifiable outcome on the other. A changed public revision is reported. An uncertain send is reconciled with the remote account before any replacement is authorized.

**Depends on** — [P3-004](backlog.md#p3-004), [P3-309](modules.md#p3-309).

<a id="p3-311"></a>

### P3-311 — Review AI suggestions with their exact public inputs and quota

**Owner outcome** — An owner can diagnose the AI connection, see precisely which published fields would leave the site and approve or discard a suggestion in the right draft.

**Scope** — Differentiate missing installation key, missing provider credential, exhausted quota and provider failure. Extend the existing explicit public-context preview with the source revision, locale, destination draft and remaining quota. Suggestions for SEO, media, social and translations remain owner-editable through normal revision review.

**Accept when** — A missing credential points to the right control. Rehearsal spends zero quota and sends no request. In an authorized provider test the owner selects public fields, edits a suggestion, saves it privately and sees translation review still required. Private drafts, order/lead data and quiz answers are excluded from inputs.

**Depends on** — Phase 2 baseline.

## Store and merchant operations

<a id="p3-312"></a>

### P3-312 — Build localized product variants and see when prices go live

**Owner outcome** — A merchant can define size and finish, generate the intended SKU combinations, enter a price in the store currency, and see the public effect before confirming.

**Scope** — Add reusable attribute options and controlled variant generation over the existing SKU ledger. Support translated labels, stable SKUs, currency-aware input and a summary of immediate changes to price, availability and stock. Localized product copy retains its draft/publish flow.

**Accept when** — The merchant generates two sizes in two finishes, resolves a duplicate SKU and sees which four prices will go live. An existing SKU keeps its inventory history after labels change. A draft product description stays private after a confirmed price change.

**Depends on** — Phase 2 baseline.

<a id="p3-313"></a>

### P3-313 — Apply a reviewed bulk catalog import or edit

**Owner outcome** — A merchant can prepare a bilingual catalog outside the dashboard, preview exactly which rows will change, resolve errors and apply it once.

**Scope** — Support an explicit product/locale/SKU mapping, decoded currency amounts, row-level validation and a versioned plan for import or bulk edits. Show draft-copy and live-price effects separately. Check versions again before apply, retain a batch result and route stock changes through reasoned inventory adjustments.

**Accept when** — A 40-design file flags the precise duplicate SKU and leaves data untouched during preview. A corrected plan applies as reviewed. A stale plan identifies the conflict without partial updates, and retrying a committed batch cannot duplicate products or inventory adjustments.

**Depends on** — [P3-312](modules.md#p3-312).

<a id="p3-314"></a>

### P3-314 — Feature selected products on a campaign page

**Owner outcome** — An owner can pick three real catalog items, order them on a bilingual landing page, and display the current public price and availability without duplicating product copy.

**Scope** — Add a Store source to the curated content picker. Store stable product keys and card options in the page revision. Resolve product visibility, language, permitted media, price and availability through the public storefront on each render. Explain missing references and module state in private preview.

**Accept when** — After publication the three cards keep their chosen order and link to the correct localized products. A price change refreshes the card. Disabling Store or hiding a translation suppresses ineligible cards and purchase links while retaining saved references. Re-enabling the module recovers the eligible cards.

**Depends on** — [P3-004](backlog.md#p3-004), [P3-005](backlog.md#p3-005), [P3-102](editorial.md#p3-102).

<a id="p3-315"></a>

### P3-315 — Work stock exceptions and trace every correction

**Owner outcome** — A merchant can start the day with the SKUs that need attention and explain what is on hand, reserved, sold or returned.

**Scope** — Provide searchable low-stock and unavailable views with merchant-defined thresholds and links from each SKU to its audited adjustments. Reuse existing transactional holds, releases and return limits. Preserve separate actions for payments, refunds, fulfillment and stock corrections.

**Accept when** — An authorized Store Manager finds a low-stock item, sees the reason and records a correction once. Cancelling its unpaid order releases the hold. A payment refund alone adds no physical units. A public product page exposes availability, while exact counts remain in the workspace.

**Depends on** — [P3-312](modules.md#p3-312).

<a id="p3-316"></a>

### P3-316 — Model a delivery promotion and preview the customer’s quote

**Owner outcome** — A merchant can offer free shipping above a threshold or a coupon for eligible products, and explain the total a customer will see.

**Scope** — Extend existing country zones and fixed/percentage coupons with explicit thresholds, product eligibility and validity windows. Display money and rates in merchant units. Use one Go quote calculation for merchant simulation and guest checkout, with the same rounding and revisioned rules.

**Accept when** — For two Moroccan carts on either side of the threshold, the simulated and guest totals match line by line, including discount, shipping and tax. An expired coupon displays its reason. Changing a rule prompts the guest to review a fresh quote and preserves prior order snapshots.

**Depends on** — Phase 2 baseline.

<a id="p3-317"></a>

### P3-317 — Find paid orders awaiting dispatch and work exceptions

**Owner outcome** — An owner or Store Manager can find what must ship today, look up an order and resolve the next permitted action from a work queue.

**Scope** — Add order search, date filters and queues for paid/unshipped, awaiting verification, cancelled and refund review. Use existing order, payment, refund and fulfillment states. Keep contact details inside authorized order views and enforce installation-owner approval with fresh authentication for refunds.

**Accept when** — Given a mixture of unpaid, paid, shipped and uncertain orders, the Store Manager sees only eligible paid orders in the dispatch queue and can record tracking once. The owner can investigate an uncertain payment using its original reference. A Store Manager cannot initiate a refund.

**Depends on** — Phase 2 baseline.

<a id="p3-318"></a>

### P3-318 — Give a buyer a private receipt and tracking on a second device

**Owner outcome** — A merchant can help a guest who lost their original browser obtain a limited receipt or shipment update for precisely one order.

**Scope** — Add an optional verified transactional delivery destination and a short-lived, revocable, single-order claim. Validate the recipient against the order’s private contact record before issuance, and retain the original browser lookup. Expose only the necessary buyer receipt/status fields. Isolate the delivery queue and credentials from marketing, analytics and content portability.

**Accept when** — On a second device the intended buyer can claim the receipt and read updated tracking. Expired or revoked claims give no order data. Repeating the shipment event creates one delivery job. An uncertain delivery is visible to the merchant and restored claims cannot reopen access.

**Depends on** — [P3-317](modules.md#p3-317).

## Checkout and independent payment acceptance

<a id="p3-319"></a>

### P3-319 — See whether checkout can take a real payment

**Owner outcome** — The owner can distinguish a visible catalog, open reservations, configured provider credentials, a verified provider connection and a checkout ready for buyers.

**Scope** — Show the effective public checkout state, active merchant and sandbox/live environment, latest successful verification step/time, open recovery holds and the next corrective action. Redact secrets. Test-merchant verification is bound to its environment, merchant identity and connection.

**Accept when** — An inert sandbox configuration yields configured status only. With the checkout switch enabled and a missing prerequisite, the owner sees the same closed state as the buyer and can locate the blocker. Switching environment or merchant invalidates the prior readiness claim.

**Depends on** — Phase 2 baseline.

<a id="p3-320"></a>

### P3-320 — Prove the payment lifecycle in the provider sandbox

**Owner outcome** — The owner can decide whether the merchant checkout can be enabled using evidence from a real test purchase and refund.

**Scope** — Run a production-like HTTPS PayPal Sandbox exercise with a dedicated test merchant and buyer. Keep stable operation IDs, frozen amounts and explicit payment, refund, shipment and stock boundaries. Record the verified stage, connection identity and date in the private readiness view.

**Accept when** — Record approval, capture, duplicate/out-of-order webhook handling, cancellation, last-unit contention, uncertain capture reconciliation, a partial refund and a full refund. The ledger matches provider evidence and stock changes as intended. Local simulations remain a separately labeled result.

**Depends on** — [P3-319](modules.md#p3-319).

<a id="p3-321"></a>

### P3-321 — Reconcile a restored store before reopening checkout

**Owner outcome** — An owner can recover a merchant site, find externally settled transactions that the restored database missed and decide when to reopen checkout.

**Scope** — Use the off-host backup and return-to-service procedure with a test merchant. Keep payment writes, unverified refunds, stale transactional claims and external message replay disabled across restore. Reconnect to the original environment and reconcile provider operations from the backup cutoff using immutable references.

**Accept when** — A provider capture or refund after the snapshot is found without charging, refunding or mailing twice. The owner resolves or records an explicit hold on every exception and signs off before checkout reopens. A sandbox drill certifies the sandbox procedure only.

**Depends on** — [P3-214](platform.md#p3-214), [P3-215](platform.md#p3-215), [P3-320](modules.md#p3-320).
