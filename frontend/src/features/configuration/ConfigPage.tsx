import { dirOf } from '../../../../ui/src/i18n/locales';
import { useOwnerLeaveGuard } from '../owner/useOwnerLeaveGuard';
import { FieldIssues, ValidationIssues } from './ValidationIssues';
import { redirectOwnerToLogin } from '../auth/navigation';
import { type FieldIssue, call, AuthError, requestErrorKey, type State } from '../auth/api';
import { OwnerWorkspace, OwnerPageHeading } from '../owner/OwnerWorkspace';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Button, Label, useI18n, type LabelOverrides } from '@ui';
import type {
  ConfigKind,
  ConfigDocument,
  ConfigPreview,
  Snapshot,
  SiteSettings,
  ProfileSettings,
} from '../../api/configuration';
import { SettingsForm } from '../../pages/admin/settings/SettingsForm';
import { PublicThemeSettings } from '../../pages/admin/settings/PublicThemeSettings';
import { ThemeComparison } from '../../pages/admin/settings/ThemeComparison';
import { MenuSettings } from '../../pages/admin/settings/MenuSettings';
import { useResource } from '../../pages/public/api';
import { ProfileForm } from '../../pages/admin/profile/ProfileForm';
import { LabelsForm } from '../../pages/admin/labels/LabelsForm';
import { usePublicConfiguration } from './PublicConfiguration';
import './configuration.css';
import { UploadActivity } from './controls';
import { SettingsIndex, changedSections } from './SettingsIndex';
import { useAdminTheme } from '../owner/OwnerAppearance';
import { MeridianMenus } from '../../meridian/Menus';
import { MeridianSettings } from '../../meridian/Settings';
import { MeridianThemes } from '../../meridian/Themes';
import { MeridianProfile } from '../../meridian/Profile';
import { MeridianLabels } from '../../meridian/Labels';

export function ConfigPage({ page }: { page: ConfigKind | 'themes' | 'menus' }) {
  const kind = page === 'themes' || page === 'menus' ? 'settings' : page;
  const { t, locale } = useI18n();
  const { refresh } = usePublicConfiguration();
  const [query] = useSearchParams();
  const historicalRevision = page === 'menus' ? query.get('revision') : null;
  const historical = useResource<SiteSettings>(
    historicalRevision
      ? '/api/v1/settings/history/' + encodeURIComponent(historicalRevision)
      : undefined,
  );
  const [base, setBase] = useState<ConfigDocument>();
  const [working, setWorking] = useState<Snapshot>();
  const [csrf, setCSRF] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const [preview, setPreview] = useState<ConfigPreview>();
  const [confirmed, setConfirmed] = useState(false);
  const [history, setHistory] = useState<{ revision_id: string; created_at: string }[]>([]);
  const [nextHistory, setNextHistory] = useState('');
  const [generation, setGeneration] = useState(0);
  const [uploads, setUploads] = useState(0);
  const [catalogVersion, setCatalogVersion] = useState(0);
  function error(e: unknown) {
    setIssues(e instanceof AuthError ? e.fields : []);
    setNotice(
      e instanceof AuthError && e.code === 'revision_conflict'
        ? 'config.conflict'
        : e instanceof AuthError && e.code === 'unauthenticated'
          ? 'config.signIn'
          : requestErrorKey(e),
    );
  }
  async function load() {
    setGeneration((n) => n + 1);
    setBusy(true);
    try {
      const session = await call<State>('/session');
      if (session.state !== 'owner') {
        redirectOwnerToLogin();
        throw new AuthError('unauthenticated');
      }
      const d = await call<ConfigDocument>('/' + kind);
      setCSRF(session.csrf!);
      setBase(d);
      setWorking(structuredClone(d.snapshot));
      setPreview(undefined);
      setConfirmed(false);
      setNotice('');
      setIssues([]);
      setHistory([]);
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, [kind]);
  const dirty = !!base && JSON.stringify(working) !== JSON.stringify(base.snapshot);
  const sitePage = page === 'settings';
  const changed =
    sitePage && base && working
      ? changedSections(working as SiteSettings, base.snapshot as SiteSettings)
      : [];
  // Settings shows its revisions without an extra click.
  useEffect(() => {
    if (sitePage && base && !history.length) {
      void call<{ items: typeof history; next_cursor: string }>('/settings/history?cursor=')
        .then((h) => {
          setHistory(h.items);
          setNextHistory(h.next_cursor);
        })
        .catch(() => {});
    }
    // A loaded document starts with its first page of revisions.
  }, [sitePage, base]);
  useOwnerLeaveGuard(dirty);
  function edit(v: Snapshot) {
    setIssues([]);
    setWorking(v);
    setPreview(undefined);
    setConfirmed(false);
    setNotice('config.unsaved');
  }
  async function validate(snapshot: unknown = working) {
    if (!base) {
      return;
    }
    const out = await call<ConfigPreview>(
      '/' + kind + '/preview',
      'POST',
      { expected_version: base.version, snapshot },
      csrf,
    );
    setIssues([]);
    setPreview(out);
    setConfirmed(false);
    setNotice('config.previewReady');
    return out;
  }
  async function run(fn: () => Promise<void>) {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (!base) {
      return;
    }
    const out = preview ?? (await validate());
    if (!out) {
      return;
    }
    if (out.required_reviews.length && !confirmed) {
      return;
    }
    const d = await call<ConfigDocument>(
      '/' + kind,
      'PUT',
      {
        expected_version: base.version,
        snapshot: out.snapshot,
        reviews: (confirmed ? [...out.required_reviews, ...out.stale_reviews] : []).map(
          ({ value, ...r }) => r,
        ),
      },
      csrf,
    );
    setBase(d);
    setWorking(structuredClone(d.snapshot));
    setPreview(undefined);
    setConfirmed(false);
    setHistory([]);
    setNotice('config.saved');
    try {
      await refresh();
    } catch {
      setNotice('config.savedRefreshFailed');
    }
  }
  async function showHistory(cursor = '') {
    const h = await call<{ items: typeof history; next_cursor: string }>(
      '/' + kind + '/history?cursor=' + cursor,
    );
    setHistory((old) => (cursor ? [...old, ...h.items] : h.items));
    setNextHistory(h.next_cursor);
  }
  if (historicalRevision) {
    return (
      <OwnerWorkspace
        current="menus"
        csrf={csrf}
        busy={historical.loading}
        mainId="configuration"
        className="config-page"
        languagePath="/admin/menus"
      >
        <OwnerPageHeading title={t('resource.menuRevision')} />
        <p>
          <bdi>{historicalRevision}</bdi>
        </p>
        <a href={`/${locale}/admin/menus`}>{t('owner.menus')}</a>
        {historical.loading && <p role="status">{t('public.loading')}</p>}
        {historical.error && <p role="alert">{t('request.unavailable')}</p>}
        {historical.data && (
          <fieldset disabled>
            <MenuSettings value={historical.data} onChange={() => {}} />
          </fieldset>
        )}
      </OwnerWorkspace>
    );
  }
  function cancel() {
    if (!base) {
      return;
    }
    setGeneration((n) => n + 1);
    setWorking(structuredClone(base.snapshot));
    setPreview(undefined);
    setConfirmed(false);
    setNotice('config.cancelled');
    setIssues([]);
  }
  const config = {
    cancel,
    page,
    kind,
    base,
    working,
    setWorking,
    csrf,
    setCSRF,
    busy,
    notice,
    setNotice,
    issues,
    setIssues,
    preview,
    setPreview,
    confirmed,
    setConfirmed,
    history,
    nextHistory,
    generation,
    setGeneration,
    uploads,
    setUploads,
    catalogVersion,
    setCatalogVersion,
    dirty,
    sitePage,
    changed,
    edit,
    validate,
    run,
    save,
    showHistory,
    load,
  };
  return (
    <OwnerWorkspace
      current={page}
      csrf={csrf}
      busy={busy}
      mainId="configuration"
      className={`config-page${kind === 'labels' ? ' labels-page' : ''}`}
      languagePath={'/admin/' + page}
    >
      <ConfigScreen config={config} />
    </OwnerWorkspace>
  );
}

export type ConfigState = {
  page: ConfigKind | 'themes' | 'menus';
  kind: ConfigKind;
  base?: ConfigDocument;
  working?: Snapshot;
  setWorking: (value: Snapshot) => void;
  csrf: string;
  setCSRF: (value: string) => void;
  busy: boolean;
  notice: string;
  setNotice: (value: string) => void;
  issues: FieldIssue[];
  setIssues: (value: FieldIssue[]) => void;
  preview?: ConfigPreview;
  setPreview: (value: ConfigPreview | undefined) => void;
  confirmed: boolean;
  setConfirmed: (value: boolean) => void;
  history: { revision_id: string; created_at: string }[];
  nextHistory: string;
  generation: number;
  setGeneration: (update: (n: number) => number) => void;
  uploads: number;
  setUploads: (update: (n: number) => number) => void;
  catalogVersion: number;
  setCatalogVersion: (update: (n: number) => number) => void;
  dirty: boolean;
  sitePage: boolean;
  changed: ReturnType<typeof changedSections>;
  edit: (value: Snapshot) => void;
  validate: (snapshot?: unknown) => Promise<ConfigPreview | undefined>;
  run: (fn: () => Promise<void>) => Promise<void>;
  save: () => Promise<void>;
  showHistory: (cursor?: string) => Promise<void>;
  load: () => Promise<void>;
  cancel: () => void;
};

/** The settings screen for the admin theme; the working copy lives in ConfigPage. */
function ConfigScreen({ config }: { config: ConfigState }) {
  const meridian = useAdminTheme() === 'meridian';
  if (meridian && config.page === 'menus') {
    return <MeridianMenus config={config} />;
  }
  if (meridian && config.page === 'profile') {
    return <MeridianProfile config={config} />;
  }
  if (meridian && config.page === 'themes') {
    return <MeridianThemes config={config} />;
  }
  if (meridian && config.page === 'settings') {
    return <MeridianSettings config={config} />;
  }
  if (meridian && config.kind === 'labels') {
    return <MeridianLabels config={config} />;
  }
  return <ClassicConfig config={config} />;
}

function ClassicConfig({ config }: { config: ConfigState }) {
  const { t, locale, date } = useI18n();
  const {
    page,
    kind,
    base,
    working,
    setWorking,
    csrf,
    setCSRF,
    busy,
    notice,
    setNotice,
    issues,
    setIssues,
    preview,
    setPreview,
    confirmed,
    setConfirmed,
    history,
    nextHistory,
    generation,
    setGeneration,
    uploads,
    setUploads,
    catalogVersion,
    setCatalogVersion,
    dirty,
    sitePage,
    changed,
    edit,
    validate,
    run,
    save,
    showHistory,
    load,
  } = config;
  return (
    <>
      <OwnerPageHeading
        title={t(page === 'themes' || page === 'menus' ? 'owner.' + page : 'config.' + kind)}
        description={t(kind === 'labels' ? 'labels.description' : 'workspace.' + page + 'Help')}
      >
        {kind !== 'labels' && (
          <Link className="vb-btn vb-btn-secondary" to={`/${locale}/admin/site-preview`}>
            {t('sitePreview.title')}
          </Link>
        )}
      </OwnerPageHeading>
      {notice && !issues.length && (
        <p
          role="status"
          className="config-notice workspace-alert"
          data-tone={
            notice === 'config.saved'
              ? 'success'
              : ['config.unsaved', 'config.savedRefreshFailed'].includes(notice)
                ? 'warning'
                : notice.startsWith('request.') ||
                    ['config.invalid', 'config.conflict', 'config.signIn'].includes(notice)
                  ? 'error'
                  : 'info'
          }
        >
          <Label name={notice} />
          {notice === 'config.conflict' && (
            <Button onClick={() => run(load)}>
              <Label name="config.reload" />
            </Button>
          )}
          {notice === 'config.signIn' && (
            <a href={'/' + locale + '/login'}>
              <Label name="auth.title" />
            </a>
          )}
        </p>
      )}
      <ValidationIssues issues={issues} />
      {base && working && (
        <div className={sitePage ? 'config-settings-page' : 'config-page-body'}>
          {sitePage && <SettingsIndex changed={changed.map((section) => section.id)} />}
          <div className="config-settings-main">
            <FieldIssues.Provider value={issues}>
              <UploadActivity.Provider value={(delta) => setUploads((n) => Math.max(0, n + delta))}>
                <fieldset key={generation} className="config-fields" disabled={busy}>
                  {page === 'themes' ? (
                    <>
                      <ThemeComparison
                        catalogVersion={catalogVersion}
                        onCatalogChange={() => setCatalogVersion((version) => version + 1)}
                        site={working as SiteSettings}
                        version={base.version}
                        applied={(base.snapshot as SiteSettings).public_theme ?? 'classic'}
                        staged={(working as SiteSettings).public_theme ?? 'classic'}
                        csrf={csrf}
                        onStage={(appearance) =>
                          edit({ ...(working as SiteSettings), ...appearance })
                        }
                      />
                      <PublicThemeSettings
                        catalogVersion={catalogVersion}
                        onPacksChange={() => setCatalogVersion((version) => version + 1)}
                        value={(working as SiteSettings).public_theme}
                        saved={(base.snapshot as SiteSettings).public_theme}
                        profile={(working as SiteSettings).theme_profile}
                        onProfileChange={(theme_profile) =>
                          edit({ ...(working as SiteSettings), theme_profile })
                        }
                        onCSRF={setCSRF}
                        onChange={(public_theme) =>
                          edit({ ...(working as SiteSettings), public_theme })
                        }
                      />
                    </>
                  ) : page === 'menus' ? (
                    <MenuSettings value={working as SiteSettings} onChange={edit} />
                  ) : kind === 'settings' ? (
                    <SettingsForm value={working as SiteSettings} onChange={edit} csrf={csrf} />
                  ) : kind === 'profile' ? (
                    <ProfileForm value={working as ProfileSettings} onChange={edit} csrf={csrf} />
                  ) : (
                    <LabelsForm
                      value={working as LabelOverrides}
                      saved={base.snapshot as LabelOverrides}
                      onChange={edit}
                      onImport={(v) =>
                        run(async () => {
                          const out = await validate(v);
                          if (out) {
                            setWorking(out.snapshot);
                            setPreview(out);
                          }
                        })
                      }
                    />
                  )}
                </fieldset>
              </UploadActivity.Provider>
            </FieldIssues.Provider>
            {page !== 'themes' && page !== 'menus' && (
              <section className="config-panel config-history-panel" id="settings-history">
                <h2 tabIndex={-1}>
                  <Label name="config.history" />
                </h2>
                <Button
                  disabled={busy || uploads > 0}
                  onClick={() =>
                    run(async () => {
                      const d = await call<ConfigDocument>('/' + kind + '/defaults');
                      edit(d.snapshot);
                    })
                  }
                >
                  <Label name="config.resetAll" />
                </Button>
                <Button onClick={() => run(() => showHistory())}>
                  <Label name="config.loadHistory" />
                </Button>
                {history.map((h) => (
                  <div className="config-history" key={h.revision_id}>
                    <time dateTime={h.created_at}>
                      {date(h.created_at, {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: 'numeric',
                        second: 'numeric',
                      })}
                    </time>
                    <Button
                      onClick={() =>
                        run(async () => {
                          const d = await call<ConfigDocument>(
                            '/' + kind + '/restore',
                            'POST',
                            { expected_version: base.version, revision_id: h.revision_id },
                            csrf,
                          );
                          edit(d.snapshot);
                        })
                      }
                    >
                      <Label name="config.restore" />
                    </Button>
                  </div>
                ))}
                {nextHistory && (
                  <Button onClick={() => run(() => showHistory(nextHistory))}>
                    <Label name="config.more" />
                  </Button>
                )}
              </section>
            )}
            {preview && (
              <section className="config-panel" aria-label={t('config.review')}>
                <h2>
                  <Label name="config.review" />
                </h2>
                {preview.required_reviews.length || preview.stale_reviews.length ? (
                  <>
                    <p>
                      <Label name="config.reviewHelp" />
                    </p>
                    {preview.stale_reviews.length > 0 && (
                      <p>
                        <Label name="config.staleHelp" />
                      </p>
                    )}
                    <ul>
                      {[...preview.required_reviews, ...preview.stale_reviews].map((r) => (
                        <li key={r.path + r.locale}>
                          <bdi>{r.path}</bdi> · {t('language.' + r.locale)}
                          <p lang={r.locale} dir={dirOf(r.locale)}>
                            {typeof r.value === 'string' ? r.value : JSON.stringify(r.value)}
                          </p>
                        </li>
                      ))}
                    </ul>
                    <label className="config-check">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                      />
                      <Label name="config.confirmReview" />
                    </label>
                  </>
                ) : (
                  <p>
                    <Label name="config.noReview" />
                  </p>
                )}
              </section>
            )}
            <footer className="config-save" data-dirty={dirty}>
              <span>
                {changed.length && !changed.every((section) => section.id === 'history') ? (
                  t('config.unsavedIn', {
                    sections: changed.map((section) => t(section.label)).join(', '),
                  })
                ) : (
                  <Label name={dirty ? 'config.unsaved' : 'config.current'} />
                )}
              </span>
              <Button
                disabled={busy || uploads > 0}
                onClick={() =>
                  run(async () => {
                    await validate();
                  })
                }
              >
                <Label name="config.preview" />
              </Button>
              <Button
                variant="primary"
                disabled={busy || uploads > 0 || (!!preview?.required_reviews.length && !confirmed)}
                onClick={() => run(save)}
              >
                <Label name="config.save" />
              </Button>
              <Button
                disabled={busy}
                onClick={() => {
                  setGeneration((n) => n + 1);
                  setWorking(structuredClone(base.snapshot));
                  setPreview(undefined);
                  setConfirmed(false);
                  setNotice('config.cancelled');
                  setIssues([]);
                }}
              >
                <Label name="config.cancel" />
              </Button>
            </footer>
          </div>
        </div>
      )}
      {!base && !notice && (
        <p role="status">
          <Label name="auth.busy" />
        </p>
      )}
    </>
  );
}
