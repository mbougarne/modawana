# Shared UI contracts

[العربية](ui-contracts.ar.md) · [Documentation](README.md)

Shared UI includes self-hosted fonts, generated tokens, ThemeProvider, BrandStyle and I18nProvider. It does not seed an owner or content.

`QuizQuestion` contains only question/option IDs, type and localized text. `QuizForReader` adds locale, pass mark and exact quiz/content/path/epoch versions. Correct options and explanations exist only in `QuizResult.feedback`, returned after server grading. `QuizSubmission` carries versions, answers and an idempotency key; the component reuses that key after an uncertain network failure. The server owns grading, persistence and access enforcement.

Loading, load failure, submission failure, rate limits and stale versions are explicit states. Pending inputs are disabled; duplicate submission is suppressed. Network failure retains choices; retry after a failed grade clears them and uses a fresh key. A changed version or locale remounts the attempt and ignores obsolete responses. A stale result cannot expose a next-action link; reload is required. Only a server-supplied successful local next-action URL is rendered. LockedLesson takes an explicitly public teaser string, never a protected body or arbitrary component.

`pick(value, 'profile')` and `pick(value, 'label')` permit fallback only for those string domains. Published content is a separate locale-specific model; taxonomy labels are already resolved strings. Missing article/doc/lesson/quiz translations require explicit available-language navigation. `resolveLabel()` distinguishes an absent override from an explicitly empty one: empty FR/AR uses effective English, while removing an override restores shipped translations. Count labels use Intl.PluralRules, including Arabic zero/one/two/few/many/other. `label()` and the `Label` component expose actual language/direction when fallback is displayed.

Profile contracts include separate portrait/media identity, localized link labels with stable IDs, visibility and allowlisted icons, a main action, optional banner/alt/focal point, ordered experience with year-month values, About document key, public contact/footer fields and section visibility/counts. Empty Now sections are hidden. No hardcoded profile is imported by the application; test fixtures remain separate from production content.

From the root:

```sh
node scripts/project.mjs check
node scripts/project.mjs build
node frontend/tests/visual.cjs
```

The visual check requires Playwright Chromium (`cd frontend && npx playwright install --with-deps chromium` on a supported CI host). It renders built assets for EN/AR/FR at 320/1280px in light/dark mode, checks language/direction/overflow and captures screenshots for inspection. DOM tests exercise the quiz failure/retry/version behavior and label rules. Neither simulated quiz fixtures nor browser screenshots prove server grading, WebAuthn or hardware compatibility.

## Admin appearance

Choose Classic, Slate or Meridian in **Dashboard layout → Admin appearance**, or
from **Appearance** in the workspace header. Meridian is the default when neither
this browser nor a saved layout names a theme. This browser choice applies
immediately. Use the **Site default** and **My layout** selectors
to save a shared default and a personal preference. Both admin themes expose
**Themes** for public site appearance and **Menus** for public navigation.
Slate and Meridian group their default desktop links into Content, Site, and
Operations. Slate uses a dark rail. Meridian has its own frame: the sidebar shows
the site, **Search or jump to…**, the navigation and the owner with **Sign out**;
the top bar shows the current page, the language and **Appearance** menus,
**View site** and **New**. Press Ctrl+K (⌘K on a Mac) or choose **Search or jump
to…** to open a list of admin pages and things to create; type to filter, use the
arrow keys and Enter to open, and Escape to close and return focus. The arrow next
to **New** lists an article, a page, a collection or a product. Changing the admin
theme keeps the open page and its unsaved edits. On phones every theme uses a
**Menu** button, and Escape closes the menu and returns focus to its button.

In Meridian, **Security**, **Dashboard layout**, **Interface labels** and
**Import and export** are tabs of **Settings** beside **General**, not sidebar
links. Each keeps its own address, the breadcrumb reads **Settings** first, and
**Search or jump to…** still opens them directly.

**Appearance** in the workspace header also sets the colour mode: **Light**,
**Dark** or **Match system**, which follows the device setting. Escape closes it
and returns focus to its button. Every admin theme follows the chosen mode.
Meridian's **Appearance** button shows the current mode's icon and opens a panel
with the colour mode (**Light**, **Dark** or **System**), the dashboard theme
cards and **All options**, which opens **Dashboard layout**.

In Slate, **New content** is in the header on desktop and mobile; Meridian uses **New**.
Meridian's **Dashboard** greets you and shows page views (when analytics is on),
published items, new leads and orders; the content pipeline by status; what needs
attention (new leads, plugin requests, recovery codes, a missing authenticator
app); audience with top pages; site health checks; recent drafts and orders.
**Customize** opens **Dashboard layout**. Meridian's **Content** and **Pages** lists
use status tabs, a title search and a type filter. Select rows to show a bar with
**Publish**, **Unpublish** and **Select all matching**; a dialog lists the
selection before anything changes, and Escape closes it.

In Meridian, **Menus** shows the header or footer structure with move and nest
buttons, the selected item's settings (**Links to** a section, page, content or
link, with a label per language), a preview and the menu icons; **Save menus**
saves. **Settings** has a section index and Brand, Public languages, Home and
sections (front pages and empty sections), Public redirects and Saved history;
changes show a bar naming the edited sections with **Cancel** and **Save**.
Meridian's **Media** filters by kind, accepts dropped or chosen files, shows a
grid and the selected file's details (size, dimensions, uses, date) with **Open
file**, **Copy link** and **Remove**; the editor's media tab uses the same view.
Meridian's **Collections** lists collections as cards; **Manage** or **New
collection** opens an editor with the type, title, address, summary, visibility,
ordered contents with per-language announcements, and the ordering plan.
**Categories and tags** lists categories and a tag cloud; choose one, or **New
category** or **New tag**, to edit its label and address in the chosen language.
Meridian's **Themes** shows each public theme as a card marked **Live** or
**Chosen**, with **Use this theme** (**Selected** on the chosen card, so the cards
keep their layout), **Preview** and **Read code**; the profile
option for the chosen theme; and theme pack approvals. **Save theme** applies it.
Meridian's **Full site preview** (under **Themes**) lists the proposal's parts
beside it: public theme and profile option, brand, languages, home, redirects,
profile, menus, saved drafts to include, and saved history. **Prepare site
preview** shows the changes, a preview language, **Desktop preview** and **Phone
preview** in a new tab, any translations to review, and **Apply to public site**.
Meridian's **Profile** edits one language at a time (choose it in the panel
heading) across the introduction, portrait and banner, Now, links and main
action, experience, contact and home sections, with a live preview beside it.
Meridian's **Store** shows key numbers, then **Products** (a table in the chosen
catalog language), **Orders** (choose one for its summary, operations, payment
tools and history) and **Checkout settings**.
Meridian's **Forms and leads** lists forms beside an inbox: choose a lead to read
its answers and change its status or tags; **New form** or **Edit** opens the form
editor with a field table, versions and placements. **Analytics** shows key
numbers, a chart with top pages, daily counts and the collection settings.
Meridian's **Editorial AI** shows the provider connection with a usage bar for
today, the key status, the daily limit and switches to enable suggestions or
remove the key, beside **What it may read**. **Import and export** downloads the
content bundle, imports an archive as drafts into an empty installation, and
keeps the backup receipt and blog export archives in their own panels.
Meridian's **Social publishing** lists each provider as connected or not, with
**Connect** or **Disconnect**, beside the delivery history with status, reasons
and **Cancel post**. **New post** opens the composer (destination, language,
published revision, text with a character count, time) and a preview panel where
you send the post now or schedule it.
Meridian's **Interface labels** shows a matrix of label keys with each language's
state (Default, Custom, Unsaved, Missing or English). Search, filter by section or
show missing translations only; choose a key to edit its text per language beside
the matrix, with **Use effective English** and **Reset locale override** for each language. Custom labels,
JSON import and export, and saved history have their own panels.
Meridian's **Plugins** lists installed plugins with their state, **Manage** and an
enable switch (turning one off opens the disable review first), beside install
requests waiting for an operator. **Manage** opens the plugin's details:
capabilities, hosts, events, contributions, routes and hooks, jobs, settings and
secrets, affected pages, and the update, disable or remove review with its recovery
note. The directory and event deliveries (filter, retry, paging) follow.
Meridian's **Security** shows **Your passkeys** as a table (status, added, last
used) with **Test passkey**, **Rename** and **Revoke** (revoking asks to confirm)
and a field to add a passkey. Below it are active sessions, the optional
password + TOTP, **Publishing tokens** and **Create token** (the secret shows
once). A side column holds **Prepare for lost access**, **Offline recovery
codes**, recent security events, **Staff access** with invitations, and
**Connected publishing apps**. The actions are the same as in Classic and
Slate. Expand **Set up
your site** on the dashboard to continue an unfinished setup, or use **Recently
saved** in the content widget to reopen a draft. When changing publication status
for a selection, inspect the titles in the review dialog. Escape returns focus
to the action that opened it.

The **Plugins** widget opens plugin management, delivery history and any running
plugin workspaces. Use **Dashboard layout** to move or hide the widget.

Admin navigation switches screens without a document reload. The editor and configuration pages confirm before leaving when they contain unsaved changes.

### Dashboard layout preferences

Use **Dashboard layout** to rename, group, hide, and reorder optional screen
links, choose a start screen, arrange dashboard widgets, and save named
appearance presets. Reordering uses keyboard-operable buttons with the item
name in their accessible label. Display names use the current interface
language and can be set independently in English, Arabic, and French.

In Meridian, choose **My layout** or **Site default** beside **Reset layout** and
**Save layout**. Each navigation and widget row has a rename field, a group
(navigation only), move buttons and a **Show** switch; the start screen cannot be
hidden. The **Admin appearance** panel applies the dashboard theme and colour mode
in this browser at once, and edits the saved density, saved theme, start screen
and presets.

The site default and personal layout have independent revisions. A saved
personal layout takes precedence as a whole. Resetting it returns to the site
default, or to the built-in layout when a site layout is absent. Classic, Slate
and Meridian browser selections continue to apply until a personal layout is saved
or reset. Account, security, dashboard, and layout controls stay available.

Only registered screens and widgets can appear. Extensions contribute through
the existing owner-approved catalog. Layout properties affect presentation
and the start page. Route and API authorization stays with the underlying Go
handlers.
