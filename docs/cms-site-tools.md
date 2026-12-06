# Languages, forms, and search metadata

[العربية](cms-site-tools.ar.md) · [Documentation](README.md)

## Public languages

In **Settings → Public languages**, enable the languages visitors can use and
choose a visible default for the site root and unlocalized feed. Existing
installations default to English, Arabic and French in their existing order.
Spanish is available to editors and becomes public when enabled. Interface
labels without a Spanish value use English. Content still requires an explicit
translation and the normal publication review.

To ship another two-letter locale, add it to the built-in packs under
backend/internal/locale/packs.json and to SQLite with an append-only migration.
Update OpenAPI, run the label registry generator, and verify content, visibility,
links, feeds and migration from an existing site.

## Links to site content

In **Menus**, choose **Site content** to search by title and link to a page,
article, document or lesson. The same option is available in **Button** and
**Call to action** blocks. The link follows the current published URL and
language, including when a page becomes the localized Home. External and
literal URLs remain available.

Choose what to do when the visitor’s language has no available translation.
**Hide the link** is the default. Selecting a fallback language links to that
language only while its destination is published and accessible to signed-out
visitors. **Check links and usage** shows the destination and reason in each
language. It also lists draft, live and historical placements, with links to
their saved revisions. This report requires an owner session.

## Forms and leads

Open **Forms and leads** in the owner dashboard. Define fields and a retention
period from one to 365 days. To require consent, supply the text to display.
Submissions must explicitly agree and retain the exact wording. Enable the form,
add its current version as a **Lead form** block, and publish the page. The saved
page preview shows the form with submission disabled.

Each save creates an immutable version. Published pages keep the version they
selected, including its fields, consent wording and retention period. To adopt
a newer version, select it in the block picker and republish the page.
**Form versions** shows the published page languages and versions using the form.
Withdraw a specific version to permanently stop new submissions for all its
placements. Disable the form to pause all versions. Unpublishing a page or
hiding its locale also stops new submissions for that placement.

The server checks the exact published page revision and block ID. If the page
has been republished, reload it before submitting. For seven days, exact retries
return the original acknowledgement and create one lead and one notification in
total. The inbox shows which version collected each lead.

The owner can review, tag, edit the status of, export or delete lead records.
The durable notification marks a new submission in the private inbox.
Expired leads disappear from the inbox and CSV immediately and are removed by
maintenance cleanup. The selected retention period applies to new submissions.
Database backups include form definitions and leads. Content portability exports
retain the page block reference alone.

## Search and sharing

Below a draft's text, **Search engines** edits its search title, description,
indexing preference and structured data, with counters and a search result
preview. **Social sharing** previews the link card. It uses the cover image
unless you pick **Share image** for an image in **Media**; **Use the cover image**
returns to the cover. Publishing the saved revision updates the public metadata.
Empty overrides use the metadata derived from the content. Pages can emit WebPage
structured data and articles can emit Article structured data. Standalone product
pages support Product markup with a SKU and an optional brand. Index exclusion
adds a robots directive and removes the canonical URL from the sitemap.

Use **Public redirects** in site settings to map retired localized paths to
published public paths. Enter the decoded local path spelling, including the
language prefix and omitting queries and fragments. Reserved routes, duplicate
sources, live path collisions and chained redirects are rejected. The rule
operates while the target is publicly accessible and uses its canonical URL.
