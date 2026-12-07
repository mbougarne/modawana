import { useEffect, useState, type ReactNode } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { dirOf } from '../../../ui/src/i18n/locales';
import type { PublicThemeID, SiteSettings } from '../api/configuration';
import type { SitePreview } from '../features/configuration/SitePreviewPage';
import { configFieldLabel, FieldIssues } from '../features/configuration/ValidationIssues';
import { UploadActivity } from '../features/configuration/controls';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { ReferencePicker } from '../features/owner/ReferencePicker';
import { useResource } from '../pages/public/api';
import { MIssueList } from './ConfigParts';
import { MenusBody, type MenuPath } from './Menus';
import { ProfileBody } from './Profile';
import { Brand, Home, Languages, Redirects, type Change } from './Settings';
import { MButton, MChip, MSwitch } from './parts';

type Theme = { id: PublicThemeID; name?: string; variant?: boolean };

const parts: { id: string; icon: IconName; title: string; help: string }[] = [
  {
    id: 'theme',
    icon: 'palette',
    title: 'config.publicAppearance',
    help: 'sitePreview.themeHelp',
  },
  { id: 'brand', icon: 'builder', title: 'meridian.set.brand', help: 'meridian.set.brandHelp' },
  {
    id: 'languages',
    icon: 'translate',
    title: 'config.publicLanguages',
    help: 'config.publicLanguagesHelp',
  },
  { id: 'home', icon: 'home', title: 'meridian.set.home', help: 'meridian.set.homeHelp' },
  { id: 'redirects', icon: 'transfer', title: 'seo.redirects', help: 'seo.redirectHelp' },
  { id: 'profile', icon: 'user', title: 'owner.profile', help: 'workspace.profileHelp' },
  { id: 'menus', icon: 'menu', title: 'owner.menus', help: 'workspace.menusHelp' },
  { id: 'content', icon: 'article', title: 'sitePreview.content', help: 'sitePreview.contentHelp' },
  { id: 'history', icon: 'layout', title: 'config.history', help: 'sitePreview.historyHelp' },
];

/** Full site preview in Meridian: edit a proposal, prepare it, then review and apply it. */
export function MeridianSitePreview({ preview }: { preview: SitePreview }) {
  const { t, locale } = useI18n();
  useMeridianCrumbs([
    { label: t('owner.themes'), href: `/${locale}/admin/themes` },
    { label: t('sitePreview.title') },
  ]);
  const { shown, candidate, notice, issues, busy, uploads, run } = preview;
  const editing = !!shown && !candidate;
  return (
    <div className="m-config m-site-preview">
      <div className="m-page-head">
        <div>
          <h1>{t('sitePreview.title')}</h1>
          <p>{t('sitePreview.help')}</p>
        </div>
        {editing && (
          <div className="m-quick">
            {notice === 'sitePreview.conflict' && (
              <MButton disabled={busy} onClick={() => void run(() => preview.load(null))}>
                {t('config.reload')}
              </MButton>
            )}
            <MButton
              tone="primary"
              icon="eye"
              disabled={busy || uploads > 0}
              onClick={() => void run(preview.create)}
            >
              {t('sitePreview.create')}
            </MButton>
          </div>
        )}
      </div>
      {notice && (
        <p
          className="m-notice"
          role="status"
          data-tone={
            notice === 'sitePreview.applied'
              ? 'ok'
              : notice.startsWith('request.') || notice === 'sitePreview.conflict'
                ? 'bad'
                : undefined
          }
        >
          {t(notice)}
        </p>
      )}
      <MIssueList issues={issues} />
      {shown && candidate && <Review preview={preview} />}
      {editing && (
        <FieldIssues.Provider value={issues}>
          <UploadActivity.Provider
            value={(delta) => preview.setUploads((n) => Math.max(0, n + delta))}
          >
            <fieldset className="m-config-fields" disabled={busy}>
              <Proposal preview={preview} />
            </fieldset>
          </UploadActivity.Provider>
        </FieldIssues.Provider>
      )}
    </div>
  );
}

/** The prepared candidate: what changes, private previews, reviews and apply. */
function Review({ preview }: { preview: SitePreview }) {
  const { t } = useI18n();
  const { candidate, shown, busy, confirmed, reviews, needsReview, hasChanges, run } = preview;
  if (!candidate || !shown) {
    return null;
  }
  const changes = [...candidate.site_changes, ...candidate.profile_changes];
  const leave = () => {
    if (
      preview.working &&
      !preview.candidateID &&
      !candidate.applied &&
      preview.notice !== 'sitePreview.conflict'
    ) {
      preview.setCandidate(undefined);
      return;
    }
    void run(() => preview.load(null));
  };
  return (
    <section className="m-widget m-sp-review" aria-labelledby="m-sp-review-title">
      <header className="m-w-head">
        <h2 id="m-sp-review-title">
          <Icon name={candidate.applied ? 'check' : 'eye'} size={18} />
          {t(candidate.applied ? 'sitePreview.applied' : 'sitePreview.review')}
        </h2>
      </header>
      <div className="m-w-body m-sp-review-body">
        {candidate.theme_fallback && (
          <p className="m-notice" role="status">
            {t('sitePreview.fallback', {
              theme: candidate.theme_fallback,
              fallback: t('publicTheme.classic'),
            })}
          </p>
        )}
        {hasChanges ? (
          <ul className="m-list m-list-compact">
            {changes.map((key) => (
              <li key={key}>
                <span className="m-ico">
                  <Icon name="settings" size={16} />
                </span>
                <div>
                  <strong>{t(configFieldLabel(key))}</strong>
                </div>
              </li>
            ))}
            {shown.selections.map((item) => (
              <li key={item.revision_id}>
                <span className="m-ico">
                  <Icon name="article" size={16} />
                </span>
                <div>
                  <strong>
                    <bdi>{item.title}</bdi>
                  </strong>
                  <small>{t('language.' + item.locale)}</small>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-empty" role="status">
            {t('sitePreview.empty')}
          </p>
        )}
        {!candidate.applied && (
          <>
            <div className="m-sp-open">
              <span className="m-sp-label" id="m-sp-language">
                {t('sitePreview.previewLanguage')}
              </span>
              <div className="m-seg" role="radiogroup" aria-labelledby="m-sp-language">
                {preview.visible.map((code) => (
                  <button
                    key={code}
                    type="button"
                    role="radio"
                    className="m-seg-button"
                    aria-checked={preview.chosenPreviewLocale === code}
                    lang={code}
                    onClick={() => preview.setPreviewLocale(code)}
                  >
                    {t('language.' + code)}
                  </button>
                ))}
              </div>
              <div className="m-row-actions">
                {(['desktop', 'phone'] as const).map((viewport) => (
                  <a
                    key={viewport}
                    className="m-btn m-btn-sm"
                    href={preview.destination + '/' + viewport + '/' + preview.chosenPreviewLocale}
                    target="_blank"
                    rel="noopener"
                  >
                    <Icon name="external" size={16} />
                    {t('sitePreview.' + viewport)}
                  </a>
                ))}
              </div>
            </div>
            {reviews.length > 0 && (
              <div className="m-sp-reviews">
                <p className="m-muted-line">{t('config.reviewHelp')}</p>
                <ul className="m-list m-list-compact">
                  {reviews.map((review) => (
                    <li key={review.path + '/' + review.locale}>
                      <span className="m-lang-badge">{review.locale.toUpperCase()}</span>
                      <div>
                        <strong>
                          <bdi dir="ltr">{review.path}</bdi>
                        </strong>
                        <small lang={review.locale} dir={dirOf(review.locale)}>
                          {typeof review.value === 'string'
                            ? review.value
                            : JSON.stringify(review.value)}
                        </small>
                      </div>
                    </li>
                  ))}
                </ul>
                <label className="m-check-row">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => preview.setConfirmed(event.target.checked)}
                  />
                  <span>{t('config.confirmReview')}</span>
                </label>
              </div>
            )}
          </>
        )}
        <div className="m-row-actions">
          {!candidate.applied && (
            <MButton
              tone="primary"
              icon="check"
              disabled={busy || !hasChanges || (needsReview && !confirmed)}
              onClick={() => void run(preview.apply)}
            >
              {t('sitePreview.apply')}
            </MButton>
          )}
          <MButton disabled={busy} onClick={leave}>
            {t(
              candidate.applied || preview.candidateID || preview.notice === 'sitePreview.conflict'
                ? 'config.reload'
                : 'sitePreview.edit',
            )}
          </MButton>
        </div>
      </div>
    </section>
  );
}

/** The proposal being edited, as sections with an index like Settings. */
function Proposal({ preview }: { preview: SitePreview }) {
  const { t } = useI18n();
  const [current, setCurrent] = useState(parts[0].id);
  const [menu, setMenu] = useState<MenuPath>('header_menu');
  const shown = preview.shown!;
  const site = shown.site;
  const setSite = (next: SiteSettings) => preview.setWorking({ ...shown, site: next });
  const change: Change = (next) => setSite({ ...site, ...next });
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const first = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (first) {
          setCurrent(first.target.id.replace('sp-', ''));
        }
      },
      { rootMargin: '-80px 0px -60% 0px' },
    );
    for (const part of parts) {
      const element = document.getElementById('sp-' + part.id);
      if (element) {
        observer.observe(element);
      }
    }
    return () => observer.disconnect();
  }, []);
  return (
    <div className="m-settings">
      <nav className="m-set-nav" aria-label={t('config.settingsSections')}>
        {parts.map((part) => (
          <a
            key={part.id}
            href={'#sp-' + part.id}
            aria-current={current === part.id ? 'true' : undefined}
            onClick={(event) => {
              event.preventDefault();
              const target = document.getElementById('sp-' + part.id);
              target?.scrollIntoView({ block: 'start' });
              target?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
              setCurrent(part.id);
            }}
          >
            <Icon name={part.icon} size={16} />
            <span>{t(part.title)}</span>
          </a>
        ))}
      </nav>
      <div className="m-set-main">
        <Part id="theme">
          <ThemeChoice preview={preview} />
        </Part>
        <Part id="brand">
          <Brand value={site} change={change} csrf={preview.csrf} />
        </Part>
        <Part id="languages">
          <Languages value={site} change={change} />
        </Part>
        <Part id="home">
          <Home value={site} change={change} />
        </Part>
        <Part id="redirects">
          <Redirects value={site} change={change} />
        </Part>
        <Part id="profile">
          <ProfileBody
            p={shown.profile}
            csrf={preview.csrf}
            onChange={(profile) => preview.setWorking({ ...shown, profile })}
          />
        </Part>
        <Part id="menus">
          <MenusBody key={menu} menu={menu} setMenu={setMenu} value={site} onChange={setSite} />
        </Part>
        <Part id="content">
          <ContentChoice preview={preview} />
        </Part>
        <Part id="history">
          <History preview={preview} />
        </Part>
      </div>
    </div>
  );
}

function Part({ id, children }: { id: string; children: ReactNode }) {
  const { t } = useI18n();
  const part = parts.find((item) => item.id === id)!;
  return (
    <section className="m-set-sec" id={'sp-' + id} aria-labelledby={'sp-' + id + '-title'}>
      <header>
        <h2 id={'sp-' + id + '-title'} tabIndex={-1}>
          {t(part.title)}
        </h2>
        <p>{t(part.help)}</p>
      </header>
      <div className="m-set-body">{children}</div>
    </section>
  );
}

/** The public theme to preview, and whether it shows the profile. */
function ThemeChoice({ preview }: { preview: SitePreview }) {
  const { t } = useI18n();
  const shown = preview.shown!;
  const site = shown.site;
  const gallery = useResource<{ items: Theme[] }>('/api/v1/settings/theme-gallery?version=0');
  const selected = site.public_theme ?? 'classic';
  const name = (theme: Theme) => theme.name || t('publicTheme.' + theme.id);
  const kind = (theme: Theme) =>
    theme.variant
      ? t('meridian.themeVariant')
      : theme.id.startsWith('pack-')
        ? t('meridian.themePack')
        : t('meridian.themeBuiltin');
  const setSite = (next: SiteSettings) => preview.setWorking({ ...shown, site: next });
  return (
    <>
      {gallery.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      <div
        className="m-theme-picks m-sp-themes"
        role="radiogroup"
        aria-label={t('config.publicTheme')}
      >
        {(gallery.data?.items ?? []).map((theme) => (
          <button
            key={theme.id}
            type="button"
            role="radio"
            className="m-theme-pick"
            aria-checked={theme.id === selected}
            onClick={() => setSite({ ...site, public_theme: theme.id })}
          >
            <span className="m-theme-art m-sp-art" aria-hidden="true" data-theme={theme.id}>
              <span>{name(theme).slice(0, 1)}</span>
            </span>
            <span>
              <strong dir="auto">{name(theme)}</strong>
              <small>{kind(theme)}</small>
            </span>
            {theme.id === selected && <MChip tone="info">{t('meridian.themeSelected')}</MChip>}
          </button>
        ))}
      </div>
      <div className="m-switch-row">
        <div>
          <strong>{t('themeProfile.enable')}</strong>
          <small>{t('themeProfile.help')}</small>
        </div>
        <MSwitch
          checked={site.theme_profile?.[selected] ?? selected === 'classic'}
          label={t('themeProfile.enable')}
          onChange={(on) =>
            setSite({ ...site, theme_profile: { ...site.theme_profile, [selected]: on } })
          }
        />
      </div>
    </>
  );
}

/** Saved drafts to show in the preview, at most twelve. */
function ContentChoice({ preview }: { preview: SitePreview }) {
  const { t } = useI18n();
  const shown = preview.shown!;
  const contentLocale = preview.chosenContentLocale;
  return (
    <>
      <div className="m-sp-open">
        <span className="m-sp-label" id="m-sp-content-language">
          {t('sitePreview.contentLanguage')}
        </span>
        <div className="m-seg" role="radiogroup" aria-labelledby="m-sp-content-language">
          {preview.visible.map((code) => (
            <button
              key={code}
              type="button"
              role="radio"
              className="m-seg-button"
              aria-checked={contentLocale === code}
              lang={code}
              onClick={() => preview.setContentLocale(code)}
            >
              {t('language.' + code)}
            </button>
          ))}
        </div>
      </div>
      <ReferencePicker
        key={contentLocale}
        value=""
        kind="site_candidate"
        locale={contentLocale}
        label={t('sitePreview.choose')}
        selectionOnly
        clearOnSelect
        excludeKeys={shown.selections
          .filter((item) => item.locale === contentLocale)
          .map((item) => item.key)}
        disabled={shown.selections.length >= 12}
        onChange={(key, item) => {
          if (item?.revision_id) {
            preview.setWorking({
              ...shown,
              selections: [
                ...shown.selections,
                {
                  key,
                  locale: contentLocale,
                  revision_id: item.revision_id,
                  expected_version: item.version,
                  title: item.title,
                  kind: item.kind,
                },
              ],
            });
          }
        }}
      />
      {shown.selections.length > 0 && (
        <ul className="m-list m-list-compact">
          {shown.selections.map((item) => (
            <li key={item.revision_id}>
              <span className="m-lang-badge">{item.locale.toUpperCase()}</span>
              <div>
                <strong>
                  <bdi>{item.title}</bdi>
                </strong>
                <small>{t('language.' + item.locale)}</small>
              </div>
              <MButton
                size="sm"
                tone="quiet"
                onClick={() =>
                  preview.setWorking({
                    ...shown,
                    selections: shown.selections.filter(
                      (selected) => selected.revision_id !== item.revision_id,
                    ),
                  })
                }
              >
                {t('owner.remove')}
              </MButton>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Saved site settings revisions that can seed the proposal. */
function History({ preview }: { preview: SitePreview }) {
  const { t, date } = useI18n();
  const { history, historyCursor, run } = preview;
  const shown = preview.shown!;
  return (
    <>
      {history?.length ? (
        <ul className="m-list m-list-compact">
          {history.map((item, index) => (
            <li key={item.revision_id}>
              <span className="m-ico" data-tone={index === 0 ? 'accent' : undefined}>
                <Icon name="layout" size={16} />
              </span>
              <div>
                <strong>
                  <time dateTime={item.created_at}>
                    {date(item.created_at, { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>
                </strong>
                <small>
                  <bdi dir="ltr">{item.revision_id}</bdi>
                </small>
              </div>
              <MButton
                size="sm"
                onClick={() =>
                  void run(async () => {
                    const site = await preview.loadRevision(item.revision_id);
                    preview.setWorking({ ...shown, site });
                  })
                }
              >
                {t('sitePreview.useHistory')}
              </MButton>
            </li>
          ))}
        </ul>
      ) : (
        <MButton size="sm" onClick={() => void run(() => preview.loadHistory())}>
          {t('config.loadHistory')}
        </MButton>
      )}
      {historyCursor && (
        <div className="m-row-actions m-history-actions">
          <MButton
            size="sm"
            tone="quiet"
            onClick={() => void run(() => preview.loadHistory(historyCursor))}
          >
            {t('config.more')}
          </MButton>
        </div>
      )}
    </>
  );
}
