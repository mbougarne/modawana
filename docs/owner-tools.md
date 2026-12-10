# Writing and managing content

[العربية](owner-tools.ar.md) · [Documentation](README.md)

Sign in at `/{locale}/login` and use the owner dashboard. The interface supports
English, Arabic and French. All owner routes require a full session; browser writes
also require the same origin and CSRF protection.

## Set up the first site

After signing in with your new passkey and reviewing **Security**, open
**Dashboard → Set up your site**. Add a site identity, write a Home introduction
in **Profile** or select a published Home in **Menus**, review navigation, and
publish an article or page in a public language. The checklist follows applied
settings and published content. **Finish setup and view site** opens the site in
its default public language and records completion.

Every admin appearance offers **Themes** for the public site theme, **Menus** for
public navigation, and **Dashboard layout** for your workspace. In **Dashboard
layout**, save a start screen in **My layout** or set a **Site default**.
A specific admin link retains its destination when it asks you to sign in.

## Write and publish

1. Open **Content** and create an Article, Lesson or Doc. Give it a title and choose
   the content language. New titles suggest slugs; use **Edit permalink** before
   publication. Published slugs stay fixed, even after unpublishing.
2. Use **Write**, **Preview**, **Media**, **Quiz** and **Details** to edit the
   same draft. Docs do not have quizzes. Below the text, cards hold the **Cover
   image**, **Search engines**, **Social sharing**, **Translations** and
   **Revision history**. **Editorial AI** is first in the sidebar, or above the
   title on phones. Save an article or page
   and open its preview in the active theme from **Preview**. The preview
   shows the saved revision privately and links to its exact language editor.
   In the Meridian admin theme the bar above the editor holds the back link, the
   save state, the languages, **Assist** (when Editorial AI is on), **Write**,
   **Split** (text and preview side by side), **Preview**, **Media** and **Quiz**,
   **Save draft** and **Save and publish**. In **Organize**, press Enter in **Add a
   tag** to add a matching tag or create a new one, and add a category inline.
3. Choose, paste or drop media, or select an existing library file. Add alternative
   text, insert its stable `/media/{id}` reference, and optionally choose a cover.
   Videos can use an uploaded image poster, VTT captions and a plain-text transcript.
4. **Save draft** creates an immutable revision. **Save and publish** first saves
   the current work, then publishes that exact revision/version. A cancelled or failed
   save never publishes an older revision. You can start another item with **New content**.

Publish/unpublish and history restoration check versions. Restoring history creates
a new draft and leaves the live revision unchanged. After a conflict, export the
unsaved draft before reloading; the editor never silently overwrites newer work.
Retrying an unchanged save reuses the same operation key.

Translations record their source revision and require review before publishing.
For quiz translations, **Use current source assessment** refreshes canonical quiz
structure while retaining text for matching IDs; review the whole translation again.

The content list filters language, type, publication status and text with pagination.
Bulk publication shows a confirmation and uses exact selected versions. A stale,
inaccessible or unreviewed selection is rejected by the server.

The dashboard lists recently saved drafts across languages. Open **Integration key**
on a saved article, collection, category or tag to copy its stable ID for MCP.
Modawana generates IDs when you create items and keeps the saved IDs across edits.
Published articles link to available languages, include a copyable citation, and
provide an **Edit this content** link for a signed-in owner.

## Standalone pages

Open **Pages → New page** and enter a title and Markdown. In **Details**, choose
**Standard** for a reading page or **Landing** for a centered introduction and
wider content. The template is saved with the draft and takes effect when that
revision is published. Pages support media, translations and revision history.

Choose **Use page builder** to add blocks or **Start with Landing preset**
to copy a hero and content list into a new page. **Convert Markdown to blocks**
places existing Markdown in a new draft. The published revision stays live
until you publish the new draft. Open **Section library** to append an introduction,
side-by-side writing and learning lists, or an enabled lead form. You can edit
each inserted block independently. Use the **Move block up** and **Move block down**
buttons to reorder with the keyboard. A focused block also accepts
**Alt+Up** and **Alt+Down**. Open **Presentation** on a block to pick a
**Layout** from the sketches and a **Background**. Arrow keys move between the
choices, and **Theme default** or **None** removes the choice. Save the draft, then open **Preview**. Switch between
**Full width** and **Phone preview** to see the saved revision in the active public
theme. **Open saved page preview** opens that revision in its own tab.
Translations still need review against their published source revision.

Blocks include hero, media and text, features, heading, Markdown, quote, image,
content list, products, call to action, button, lead form, questions and
answers, columns and divider. **Section library** also offers three templates:
**Landing page**, **About page** and **Shop home**. Their starting text is in
the page's language; edit it before publishing.

New standalone pages in Meridian open in **Canvas**. Click a library item to
add it, or drag it between blocks or into a column. Select a block to show its
move, duplicate, layout and remove controls. Drag its handle in the canvas or
move it from **Layers**. Double-click a heading, quote or other editable text to
edit it in place. The **Content** and **Design** tabs hold fields and layouts
for the selected block. **Undo** and **Redo** work on block edits in the current
draft. A split hero supports an eyebrow, an image and two linked buttons.

**Page settings** opens the title, summary and URL. **Preview** shows the
working draft in the active public theme, including its header and footer, at
desktop, tablet or phone sizes. Scroll the page inside Canvas and open
**Details** for publishing settings, cover, search and revision history.
**Outline** opens the linear editor. Use **Saved preview** after saving to
open the revision separately. To start an empty page in Markdown, choose
**Write in Markdown** in its page settings.

In a block's **Advanced** tab, set a unique anchor, choose which devices show
the block, and add CSS classes. The canvas dims blocks hidden on the selected
device. Preview and publication hide them. Use the displayed selector after
`#` in page links, for example `#block-about`. **Save as template** stores the
block in this browser's **Templates** library. Duplicate and template insertion
assign new block IDs and clear copied anchors.

A block's **Design** tab sets its layout and background, plus a background
image with dimming, text colour, content width, vertical spacing and, for text
blocks, alignment. These choices apply in every theme. With the Pro Builder
plugin enabled, **Block styles** overrides fonts, colours, buttons and corners
for one block, and the rail's **Styles** panel sets them for the whole page.
Styles stay in the revision when the plugin is disabled and apply again when
it returns.

Point at the edge of a block and choose **Add block**, or press `/`, to search
the block library and insert at that place. **Layers** hides or shows a block
on the selected device. Removing a block or replacing the page from
**Templates** shows **Undo**. Press `?` or choose **Keys** for the keyboard
shortcuts.

The **Code** panel saves page code with each revision. **Head** accepts
metadata such as `<meta name="author" content="Ada">`. **CSS** applies live
and in the published page, scoped to its blocks. Start a rule from a selector
in **Code** or **Advanced**. Use simple ID, class and element selectors with
presentation properties. **Run JavaScript in Preview** runs the saved input
only on demand in the isolated Canvas preview and shows messages in its
console. Published pages and saved-revision previews serve without the script.

**View published page** opens the localized URL. In **Menus**, choose **Add
link** in the header or footer, set the destination to **Page**, and search by
title or key. Choose the page and select **Save and apply**. You can select a
draft. The link appears in each enabled language once its version is published,
using that version’s published title and URL.

## Preview and apply the full site

1. Open **Full site preview** from Settings, Themes, Menus or Profile. Edit the
   site's theme, identity, colours, profile and navigation in one proposal.
2. Under **Saved articles and pages**, choose the content language and add the
   saved revisions you want to include. Use **History** to start with an earlier
   set of site settings. The review identifies any unavailable theme and shows
   the Classic appearance used in its place.
3. Choose **Prepare site preview** and review the changed settings and revisions.
   Choose a site language and open **Desktop preview** or **Phone preview**.
   Follow internal links to review pages in context. The banner switches viewport
   for the current page and links back to the review.
4. Confirm required translations and choose **Apply to public site**. One
   operation applies the settings and publishes the selected article and page
   revisions. If the live settings, approved theme or a selected revision
   changed during review, reload and prepare a new proposal.

The preview requires an owner session and expires after two hours. Visitors see
the applied site until Apply succeeds. Unselected content uses its public version.
The preview disables analytics consent, form submission and checkout.

## Collections, categories and tags

Create or open a collection, set its localized details, search by content title,
select a result and click **Add**. Repeat, reorder, then **Save collection**.
Selected articles become lessons or docs for the collection kind after confirmation.
Published content stays published; drafts stay private. Save commits details, order,
plan and activation together. Advanced controls expose separate plan/version/progress
operations. Published members cannot silently move or disappear.

For a lesson, choose a learning collection in Details and save. **Publish with path
plan** can publish the lesson and activate its matching plan atomically. If a plan is
missing, the workflow prepares a private ordered plan after confirmation. Publication
alone does not activate a plan. Enable both the collection's localized visibility
and **Profile → Show learning paths** to show it on the home page.

A roadmap entry may explicitly announce a private lesson as “Soon”; leaving its
announcement empty keeps it private. A teaser never grants access to the body.

Categories and tags have stable keys and localized labels/slugs. Create them from
the taxonomy screen or the editor's pickers. Fixed keys have no generator control.
Changing an item's type uses the owner editor's saved conversion and confirmation;
server publication, collection and quiz constraints still apply.

## Quizzes and lesson gates

Article/lesson quizzes support 1–20 single-choice, multiple-choice or true/false
questions, 2–8 options, one point per question, an integer pass mark and unlimited
retries. Stable question/option IDs preserve meaning through reordering and translation.
The quiz is bound to the exact content revision; editing a draft does not replace a live quiz.

**Save and try quiz** grades the saved quiz privately on Go without recording learner
progress. **Save and review assessment** confirms that exact assessment. To gate later
lessons, order at least two lessons, review the earlier quiz, enable its draft unlock
rule and publish with the matching path plan after confirming the impact. A quiz
lesson does not lock itself. Article quizzes are practice and cannot create path gates.
Resetting a path for all readers is a separate fresh-authentication operation.

Reader identities are created only on explicit interaction, not page visits.
Progress is scoped to the browser and can expire or be reset. Correct answers and
explanations appear only after server grading when feedback is enabled.

## Media and site settings

The media library filters images, videos, PDFs and VTT captions. A file referenced
by content, configuration or retained history cannot be deleted. If another public
reference already exposes a file, attaching it to a gated lesson does not make the
same URL private. Review the public-reuse warning before sharing protected material.

Use **Settings** for colours and logo, **Profile** for introduction, portrait, Now,
experience and links, and **Labels** for interface text. Preview/Cancel does not change
the public site; save and apply the reviewed version. In **Settings**, the section
index jumps to languages, redirects, identity, colours and history. It marks
sections with unsaved changes, and the save bar names them. Recent revisions are
listed under **History** with **Restore**. The profile's **Main action**
controls the primary Home/About button; choosing an icon only changes its symbol.
Visible configured GitHub, LinkedIn and RSS links also populate the footer. Footer
contact text can replace the default email-linked call to action.

Use **Menus** in Slate or Meridian, or **Settings** in Classic to edit the public **Header
menu** and **Footer menu**. Each menu lists its items; select one to edit its
destination and label below **Item settings**, or remove it. The arrow buttons
move an item up or down, put it under the item above, or return it to the top
level. A menu holds up to 12 items on two levels, and **Menu preview** shows the
result. Header entries are shared with the mobile menu. Footer
entries appear alongside configured profile and feed links. Use **Use default
links** to restore the default navigation for one placement.

In **Settings → Public languages**, select the languages visitors can browse and
choose **Save and apply**. Keep at least one visible. Hidden translations stay
available in the dashboard and return to their public URLs when re-enabled.

Use **Transfer** for [draft-only import/export](api/portability.md), and **Security**
for [passkeys/recovery](owner-security.md), publisher tokens and connected publishing apps.
Technical details: [content API](api/content.md), [learning](api/learning.md),
[configuration](api/configuration.md), and [verification](../CONTRIBUTING.md).
