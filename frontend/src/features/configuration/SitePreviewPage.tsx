import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, Label, useI18n, type Locale } from '@ui';
import { dirOf, publicLocaleDefaults } from '../../../../ui/src/i18n/locales';
import type {
  ConfigDocument,
  ConfigPreview,
  ProfileSettings,
  SiteSettings,
} from '../../api/configuration';
import { ProfileForm } from '../../pages/admin/profile/ProfileForm';
import { MenuSettings } from '../../pages/admin/settings/MenuSettings';
import { PublicThemeSettings } from '../../pages/admin/settings/PublicThemeSettings';
import { SettingsForm } from '../../pages/admin/settings/SettingsForm';
import { AuthError, call, requestErrorKey, type FieldIssue, type State } from '../auth/api';
import { redirectOwnerToLogin } from '../auth/navigation';
import { useAdminTheme } from '../owner/OwnerAppearance';
import { OwnerPageHeading, OwnerWorkspace } from '../owner/OwnerWorkspace';
import { MeridianSitePreview } from '../../meridian/SitePreview';
import { ReferencePicker } from '../owner/ReferencePicker';
import { useOwnerLeaveGuard } from '../owner/useOwnerLeaveGuard';
import { Section, UploadActivity } from './controls';
import { usePublicConfiguration } from './PublicConfiguration';
import { configFieldLabel, FieldIssues, ValidationIssues } from './ValidationIssues';
import './configuration.css';

type Selection = {
  key: string;
  locale: Locale;
  revision_id: string;
  expected_version: number;
  kind: string;
  title: string;
};
type Candidate = {
  id: string;
  site: ConfigPreview<SiteSettings>;
  profile: ConfigPreview<ProfileSettings>;
  selections: (Selection & { published: boolean })[];
  site_changes: string[];
  profile_changes: string[];
  theme_fallback?: string;
  applied: boolean;
};
type Working = { site: SiteSettings; profile: ProfileSettings; selections: Selection[] };
type History = { revision_id: string; created_at: string };

const candidates = '/owner/site-candidates';

/** The working copy, prepared candidate and actions behind Full site preview. */
export function useSitePreview() {
  const { locale } = useI18n();
  const { refresh } = usePublicConfiguration();
  const [query] = useSearchParams();
  const candidateID = query.get('candidate');
  const [base, setBase] = useState<{
    site: ConfigDocument<SiteSettings>;
    profile: ConfigDocument<ProfileSettings>;
  }>();
  const [working, setWorking] = useState<Working>();
  const [candidate, setCandidate] = useState<Candidate>();
  const [csrf, setCSRF] = useState('');
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState('');
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [contentLocale, setContentLocale] = useState<Locale>(locale);
  const [previewLocale, setPreviewLocale] = useState<Locale>(locale);
  const [history, setHistory] = useState<History[]>();
  const [historyCursor, setHistoryCursor] = useState('');

  function report(error: unknown) {
    setIssues(error instanceof AuthError ? error.fields : []);
    setNotice(
      error instanceof AuthError && error.code === 'revision_conflict'
        ? 'sitePreview.conflict'
        : requestErrorKey(error),
    );
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    setIssues([]);
    try {
      await action();
    } catch (error) {
      report(error);
    } finally {
      setBusy(false);
    }
  }
  async function load(id: string | null) {
    const session = await call<State>('/session');
    if (session.state !== 'owner') {
      redirectOwnerToLogin();
      return;
    }
    const [site, profile] = await Promise.all([
      call<ConfigDocument<SiteSettings>>('/settings'),
      call<ConfigDocument<ProfileSettings>>('/profile'),
    ]);
    setCSRF(session.csrf || '');
    setBase({ site, profile });
    setWorking({ site: site.snapshot, profile: profile.snapshot, selections: [] });
    setCandidate(undefined);
    setConfirmed(false);
    if (id) {
      const saved = await call<Candidate>(candidates + '/' + encodeURIComponent(id));
      setCandidate(saved);
    }
  }
  useEffect(() => {
    void run(() => load(candidateID));
  }, [candidateID]);

  const dirty = !!(
    working &&
    base &&
    !candidate &&
    (working.selections.length ||
      working.site !== base.site.snapshot ||
      working.profile !== base.profile.snapshot)
  );
  useOwnerLeaveGuard(dirty);
  const shown = candidate
    ? {
        site: candidate.site.snapshot,
        profile: candidate.profile.snapshot,
        selections: candidate.selections,
      }
    : working;
  const visible = shown?.site.public_locales ?? publicLocaleDefaults;
  const fallbackLocale = shown?.site.public_default_locale ?? visible[0] ?? 'en';
  const chosenContentLocale = visible.includes(contentLocale) ? contentLocale : fallbackLocale;
  const chosenPreviewLocale = visible.includes(previewLocale) ? previewLocale : fallbackLocale;
  const reviews = candidate
    ? [candidate.site, candidate.profile].flatMap((doc) => [
        ...doc.required_reviews,
        ...doc.stale_reviews,
      ])
    : [];
  const needsReview =
    !!candidate &&
    !!(candidate.site.required_reviews.length + candidate.profile.required_reviews.length);
  const hasChanges =
    !!candidate &&
    !!(
      candidate.site_changes.length +
      candidate.profile_changes.length +
      candidate.selections.length
    );
  const destination = `/${locale}/admin/site-preview/${candidate?.id}`;

  async function create() {
    if (!base || !working) {
      return;
    }
    setCandidate(
      await call<Candidate>(
        candidates,
        'POST',
        {
          site: { expected_version: base.site.version, snapshot: working.site },
          profile: { expected_version: base.profile.version, snapshot: working.profile },
          selections: working.selections.map(({ key, locale, revision_id, expected_version }) => ({
            key,
            locale,
            revision_id,
            expected_version,
          })),
        },
        csrf,
      ),
    );
    setConfirmed(false);
  }

  async function apply() {
    if (!candidate) {
      return;
    }
    const result = await call<Candidate>(
      candidates + '/' + candidate.id + '/apply',
      'POST',
      { confirm_reviews: confirmed },
      csrf,
    );
    setCandidate(result);
    setNotice('sitePreview.applied');
    try {
      await refresh();
    } catch {
      setNotice('config.savedRefreshFailed');
    }
  }

  async function loadHistory(cursor = '') {
    const result = await call<{ items: History[]; next_cursor: string }>(
      '/settings/history?cursor=' + encodeURIComponent(cursor),
    );
    setHistory(cursor ? [...(history ?? []), ...result.items] : result.items);
    setHistoryCursor(result.next_cursor);
  }

  function loadRevision(id: string) {
    return call<SiteSettings>('/settings/history/' + id);
  }

  return {
    candidateID,
    base,
    working,
    setWorking,
    candidate,
    setCandidate,
    csrf,
    setCSRF,
    busy,
    notice,
    issues,
    confirmed,
    setConfirmed,
    uploads,
    setUploads,
    shown,
    visible,
    chosenContentLocale,
    setContentLocale,
    chosenPreviewLocale,
    setPreviewLocale,
    reviews,
    needsReview,
    hasChanges,
    destination,
    history,
    historyCursor,
    run,
    load,
    create,
    apply,
    loadHistory,
    loadRevision,
  };
}

export type SitePreview = ReturnType<typeof useSitePreview>;

export function SitePreviewPage() {
  const { t } = useI18n();
  const preview = useSitePreview();
  return (
    <OwnerWorkspace
      current="site-preview"
      csrf={preview.csrf}
      busy={preview.busy}
      mainId="site-preview"
      className="config-page"
      languagePath="/admin/site-preview"
    >
      <SitePreviewScreen preview={preview} />
      {preview.busy && !preview.shown && <p role="status">{t('auth.busy')}</p>}
    </OwnerWorkspace>
  );
}

/** Full site preview for the admin theme in use. */
function SitePreviewScreen({ preview }: { preview: SitePreview }) {
  if (useAdminTheme() === 'meridian') {
    return <MeridianSitePreview preview={preview} />;
  }
  return <ClassicSitePreview preview={preview} />;
}

function ClassicSitePreview({ preview }: { preview: SitePreview }) {
  const { t, date } = useI18n();
  const {
    candidateID,
    working,
    setWorking,
    candidate,
    setCandidate,
    setCSRF,
    csrf,
    busy,
    notice,
    issues,
    confirmed,
    setConfirmed,
    uploads,
    setUploads,
    shown,
    visible,
    chosenContentLocale,
    setContentLocale,
    chosenPreviewLocale,
    setPreviewLocale,
    reviews,
    needsReview,
    hasChanges,
    destination,
    history,
    historyCursor,
    run,
    load,
    create,
    apply,
    loadHistory,
  } = preview;
  return (
    <>
      <OwnerPageHeading title={t('sitePreview.title')} description={t('sitePreview.help')} />
      <ValidationIssues issues={issues} />
      {notice && (
        <p className="config-notice workspace-alert" role="status">
          {t(notice)}
        </p>
      )}
      {shown && candidate && (
        <Section name={candidate.applied ? 'sitePreview.applied' : 'sitePreview.review'}>
          {candidate.theme_fallback && (
            <p role="status">
              {t('sitePreview.fallback', {
                theme: candidate.theme_fallback,
                fallback: t('publicTheme.classic'),
              })}
            </p>
          )}
          {(candidate.site_changes.length > 0 || candidate.profile_changes.length > 0) && (
            <ul>
              {[...candidate.site_changes, ...candidate.profile_changes].map((key) => (
                <li key={key}>{t(configFieldLabel(key))}</li>
              ))}
            </ul>
          )}
          {shown.selections.length > 0 && (
            <ul>
              {shown.selections.map((item) => (
                <li key={item.revision_id}>
                  <bdi>{item.title}</bdi> · {t('language.' + item.locale)}
                </li>
              ))}
            </ul>
          )}
          {!hasChanges && <p role="status">{t('sitePreview.empty')}</p>}
          {!candidate.applied && (
            <>
              <div className="config-field">
                <label htmlFor="candidate-preview-language">
                  {t('sitePreview.previewLanguage')}
                </label>
                <select
                  id="candidate-preview-language"
                  value={chosenPreviewLocale}
                  onChange={(event) => setPreviewLocale(event.target.value as Locale)}
                >
                  {visible.map((code) => (
                    <option value={code} key={code}>
                      {t('language.' + code)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="owner-fields">
                {(['desktop', 'phone'] as const).map((viewport) => (
                  <a
                    key={viewport}
                    className="vb-btn vb-btn-secondary"
                    href={destination + '/' + viewport + '/' + chosenPreviewLocale}
                    target="_blank"
                    rel="noopener"
                  >
                    {t('sitePreview.' + viewport)}
                  </a>
                ))}
              </div>
              {reviews.length > 0 && (
                <>
                  <p>{t('config.reviewHelp')}</p>
                  <ul>
                    {reviews.map((review) => (
                      <li key={review.path + '/' + review.locale}>
                        <bdi>{review.path}</bdi> · {t('language.' + review.locale)}
                        <p lang={review.locale} dir={dirOf(review.locale)}>
                          {typeof review.value === 'string'
                            ? review.value
                            : JSON.stringify(review.value)}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <label className="config-check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(event) => setConfirmed(event.target.checked)}
                    />
                    <Label name="config.confirmReview" />
                  </label>
                </>
              )}
            </>
          )}
          <div className="owner-fields">
            {!candidate.applied && (
              <Button
                variant="primary"
                disabled={busy || !hasChanges || (needsReview && !confirmed)}
                onClick={() => run(apply)}
              >
                {t('sitePreview.apply')}
              </Button>
            )}
            <Button
              disabled={busy}
              onClick={() => {
                if (
                  working &&
                  !candidateID &&
                  !candidate.applied &&
                  notice !== 'sitePreview.conflict'
                ) {
                  setCandidate(undefined);
                  return;
                }
                void run(() => load(null));
              }}
            >
              {t(
                candidate.applied || candidateID || notice === 'sitePreview.conflict'
                  ? 'config.reload'
                  : 'sitePreview.edit',
              )}
            </Button>
          </div>
        </Section>
      )}
      {shown && !candidate && (
        <FieldIssues.Provider value={issues}>
          <UploadActivity.Provider value={(delta) => setUploads((n) => Math.max(0, n + delta))}>
            <fieldset className="config-fields" disabled={busy}>
              <PublicThemeSettings
                sitePreview
                value={shown.site.public_theme}
                profile={shown.site.theme_profile}
                onProfileChange={(theme_profile) =>
                  setWorking({ ...shown, site: { ...shown.site, theme_profile } })
                }
                onCSRF={setCSRF}
                onChange={(public_theme) =>
                  setWorking({ ...shown, site: { ...shown.site, public_theme } })
                }
              />
              <details className="config-panel" open>
                <summary>{t('config.settings')}</summary>
                <SettingsForm
                  sitePreview
                  value={shown.site}
                  csrf={csrf}
                  onChange={(site) => setWorking({ ...shown, site })}
                />
              </details>
              <details className="config-panel">
                <summary>{t('owner.profile')}</summary>
                <ProfileForm
                  value={shown.profile}
                  csrf={csrf}
                  onChange={(profile) => setWorking({ ...shown, profile })}
                />
              </details>
              <details className="config-panel">
                <summary>{t('owner.menus')}</summary>
                <MenuSettings
                  value={shown.site}
                  onChange={(site) => setWorking({ ...shown, site })}
                />
              </details>
              <Section name="sitePreview.content">
                <div className="config-field">
                  <label htmlFor="candidate-content-language">
                    {t('sitePreview.contentLanguage')}
                  </label>
                  <select
                    id="candidate-content-language"
                    value={chosenContentLocale}
                    onChange={(event) => setContentLocale(event.target.value as Locale)}
                  >
                    {visible.map((code) => (
                      <option key={code} value={code}>
                        {t('language.' + code)}
                      </option>
                    ))}
                  </select>
                </div>
                <ReferencePicker
                  key={chosenContentLocale}
                  value=""
                  kind="site_candidate"
                  locale={chosenContentLocale}
                  label={t('sitePreview.choose')}
                  selectionOnly
                  clearOnSelect
                  excludeKeys={shown.selections
                    .filter((item) => item.locale === chosenContentLocale)
                    .map((item) => item.key)}
                  disabled={shown.selections.length >= 12}
                  onChange={(key, item) => {
                    if (item?.revision_id) {
                      setWorking({
                        ...shown,
                        selections: [
                          ...shown.selections,
                          {
                            key,
                            locale: chosenContentLocale,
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
                <ul>
                  {shown.selections.map((item) => (
                    <li key={item.revision_id}>
                      <bdi>{item.title}</bdi> · {t('language.' + item.locale)}{' '}
                      <Button
                        variant="quiet"
                        onClick={() =>
                          setWorking({
                            ...shown,
                            selections: shown.selections.filter(
                              (selected) => selected.revision_id !== item.revision_id,
                            ),
                          })
                        }
                      >
                        {t('owner.remove')}
                      </Button>
                    </li>
                  ))}
                </ul>
              </Section>
              <details className="config-panel">
                <summary>{t('config.history')}</summary>
                <Button onClick={() => run(() => loadHistory())}>{t('config.loadHistory')}</Button>
                {history?.map((item) => (
                  <div className="config-history" key={item.revision_id}>
                    <time dateTime={item.created_at}>
                      {date(item.created_at, { dateStyle: 'medium', timeStyle: 'short' })}
                    </time>
                    <Button
                      onClick={() =>
                        run(async () => {
                          const site = await call<SiteSettings>(
                            '/settings/history/' + item.revision_id,
                          );
                          setWorking({ ...shown, site });
                        })
                      }
                    >
                      {t('sitePreview.useHistory')}
                    </Button>
                  </div>
                ))}
                {historyCursor && (
                  <Button onClick={() => run(() => loadHistory(historyCursor))}>
                    {t('config.more')}
                  </Button>
                )}
              </details>
            </fieldset>
            <footer className="config-save">
              <Button variant="primary" disabled={busy || uploads > 0} onClick={() => run(create)}>
                {t('sitePreview.create')}
              </Button>
              {notice === 'sitePreview.conflict' && (
                <Button disabled={busy} onClick={() => run(() => load(null))}>
                  {t('config.reload')}
                </Button>
              )}
            </footer>
          </UploadActivity.Provider>
        </FieldIssues.Provider>
      )}
    </>
  );
}
