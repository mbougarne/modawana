import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button, useI18n, type Locale } from '@ui';
import { BrandColourField } from '../../../../../ui/src/components/BrandColourField';
import { publicLocaleDefaults } from '../../../../../ui/src/i18n/locales';
import type {
  ConfigDocument,
  ProfileSettings,
  PublicThemeID,
  SiteSettings,
  ThemeVariantDefinition,
} from '../../../api/configuration';
import { call, requestErrorKey } from '../../../features/auth/api';
import { ReferencePicker } from '../../../features/owner/ReferencePicker';
import { useResource } from '../../public/api';
import { ThemeSourceExplorer } from './ThemeSourceExplorer';
import { ThemeVariants } from './ThemeVariants';
import './theme-comparison.css';

type View = 'home' | 'content' | 'store';
type Viewport = 'desktop' | 'phone';
type Color = 'light' | 'dark';
type LayoutOrigin = 'host' | 'default' | 'view';
type Theme = {
  id: PublicThemeID;
  name?: string;
  api_version?: number;
  variant?: boolean;
  layouts: Partial<Record<'home' | 'article' | 'page' | 'store' | 'product', LayoutOrigin>>;
};
type Selection = { key: string; locale: Locale; revision_id: string; expected_version: number };
type Candidate = {
  id: string;
  site: ConfigDocument<SiteSettings>;
  selections: (Selection & { kind: string; slug: string })[];
  compare_themes: Theme[];
};
type Preview = {
  candidate: Candidate;
  theme: PublicThemeID;
  viewport: Viewport;
  color: Color;
  path: string;
};

const candidateAPI = '/owner/site-candidates';
const initialThemes: PublicThemeID[] = ['classic', 'folio', 'studio', 'harbor', 'mercer'];
const maxComparisonThemes = 8;

function candidatePath(candidate: Candidate, locale: Locale, view: View) {
  const item = candidate.selections[0];
  if (view === 'content' && item) {
    if (item.kind === 'page' && candidate.site.snapshot.front_pages?.[item.locale] === item.key) {
      return '/' + item.locale;
    }
    return (
      '/' +
      item.locale +
      (item.kind === 'article' ? '/articles/' : '/pages/') +
      encodeURIComponent(item.slug)
    );
  }
  return '/' + locale + (view === 'store' ? '/store' : '');
}

function restoredPath(path: string | null, fallback: string) {
  return path &&
    /^\/(en|fr|ar|es)(\/|\?|$)/.test(path) &&
    !path.includes('\\') &&
    !path.includes('//')
    ? path
    : fallback;
}

export function ThemeComparison({
  site,
  version,
  staged,
  applied,
  csrf,
  onStage,
  catalogVersion,
  onCatalogChange,
}: {
  site: SiteSettings;
  version: number;
  staged: PublicThemeID;
  applied: PublicThemeID;
  csrf: string;
  catalogVersion: number;
  onCatalogChange: () => void;
  onStage: (appearance: Pick<SiteSettings, 'public_theme' | 'primary' | 'secondary'>) => void;
}) {
  const { t, locale } = useI18n();
  const resource = useResource<{ items: Theme[]; store_available: boolean }>(
    '/api/v1/settings/theme-gallery?version=' + catalogVersion,
  );
  const [query] = useSearchParams();
  const id = query.get('comparison');
  const saved = useResource<Candidate>(
    id ? '/api/v1' + candidateAPI + '/' + encodeURIComponent(id) : undefined,
  );
  const [preview, setPreview] = useState<Preview>();
  const [choices, setChoices] = useState<PublicThemeID[]>(initialThemes);
  const [draftLocale, setLocale] = useState<Locale>(locale);
  const [view, setView] = useState<View>('home');
  const [selection, setSelection] = useState<Selection & { kind: string }>();
  const [viewport, setViewport] = useState<Viewport>('desktop');
  const [color, setColor] = useState<Color>('light');
  const [primary, setPrimary] = useState(site.primary);
  const [secondary, setSecondary] = useState(site.secondary);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [position, setPosition] = useState<Pick<Preview, 'path' | 'theme' | 'color'>>();
  const [inspection, setInspection] = useState<{ id: PublicThemeID; trigger: HTMLElement }>();
  const [fork, setFork] = useState<ThemeVariantDefinition>();
  const gallery = resource.data?.items ?? [];
  const visible = site.public_locales ?? publicLocaleDefaults;
  const chosenLocale = visible.includes(draftLocale)
    ? draftLocale
    : (site.public_default_locale ?? visible[0] ?? 'en');
  const chosen = gallery.filter((item) => choices.includes(item.id));
  const names = (item: Theme) => item.name || t('publicTheme.' + item.id);
  const sourceTheme = gallery.find((item) => item.id === inspection?.id);
  const comparedView =
    view === 'content' ? (selection?.kind === 'page' ? 'page' : 'article') : view;

  useEffect(() => {
    const candidate = saved.data;
    if (!candidate?.compare_themes?.length) {
      return;
    }
    const selected =
      candidate.compare_themes.find((item) => item.id === query.get('theme')) ??
      candidate.compare_themes[0];
    const mode = query.get('color') === 'dark' ? 'dark' : 'light';
    const size = query.get('viewport') === 'phone' ? 'phone' : 'desktop';
    const path = restoredPath(
      query.get('path'),
      candidatePath(candidate, chosenLocale, candidate.selections.length ? 'content' : 'home'),
    );
    setChoices(candidate.compare_themes.map((item) => item.id));
    setViewport(size);
    setColor(mode);
    setPreview({ candidate, theme: selected.id, viewport: size, color: mode, path });
    setPosition({ path, theme: selected.id, color: mode });
    setLocale(path.split(/[/?]/)[1] as Locale);
    setView(candidate.selections.length ? 'content' : path.includes('/store') ? 'store' : 'home');
    setSelection(candidate.selections[0]);
    setPrimary(candidate.site.snapshot.primary);
    setSecondary(candidate.site.snapshot.secondary);
  }, [saved.data, query]);

  function setMode(size: Viewport, appearance: Color) {
    setViewport(size);
    setColor(appearance);
    if (preview) {
      const next = { ...preview, ...position, viewport: size, color: appearance };
      setPosition(next);
      setPreview(next);
    }
  }

  async function prepare() {
    setBusy(true);
    setNotice('');
    try {
      const profile = await call<ConfigDocument<ProfileSettings>>('/profile');
      const candidate = await call<Candidate>(
        candidateAPI,
        'POST',
        {
          site: { expected_version: version, snapshot: { ...site, primary, secondary } },
          profile: { expected_version: profile.version, snapshot: profile.snapshot },
          selections:
            view === 'content' && selection
              ? [
                  {
                    key: selection.key,
                    locale: selection.locale,
                    revision_id: selection.revision_id,
                    expected_version: selection.expected_version,
                  },
                ]
              : [],
          compare_themes: chosen.map((item) => item.id),
        },
        csrf,
      );
      const theme = chosen.find((item) => item.id === staged)?.id ?? chosen[0].id;
      const path = candidatePath(candidate, chosenLocale, view);
      setPosition({ path, theme, color });
      setPreview({ candidate, viewport, color, theme, path });
    } catch (error) {
      setNotice(requestErrorKey(error));
    } finally {
      setBusy(false);
    }
  }

  const prefix =
    preview && `/${locale}/admin/site-preview/${preview.candidate.id}/${preview.viewport}`;
  const framed = prefix && prefix + '/frame/compare/';
  const full = prefix && prefix + '/compare/';
  const suffix = preview && `${preview.theme}/${preview.color}${preview.path}`;
  const current = preview && { ...preview, ...position };
  const fullSuffix = current && `${current.theme}/${current.color}${current.path}`;

  function rememberFrame(frame: HTMLIFrameElement) {
    if (!preview || !framed) {
      return;
    }
    try {
      const location = frame.contentWindow?.location;
      if (!location?.pathname.startsWith(framed)) {
        return;
      }
      const [id, mode, ...path] = location.pathname.slice(framed.length).split('/');
      if (
        preview.candidate.compare_themes.some((item) => item.id === id) &&
        (mode === 'light' || mode === 'dark')
      ) {
        setPosition({
          theme: id as PublicThemeID,
          color: mode,
          path: '/' + path.join('/') + location.search,
        });
        setColor(mode);
      }
    } catch {
      // An external destination opens separately and carries no preview state.
    }
  }

  return (
    <section className="config-panel theme-comparison" aria-labelledby="theme-comparison-title">
      <h2 id="theme-comparison-title">{t('themeCompare.title')}</h2>
      <p>{t('themeCompare.help')}</p>
      {(resource.loading || saved.loading) && <p role="status">{t('public.loading')}</p>}
      {resource.error && (
        <p role="alert">
          {t('public.error')}{' '}
          <Button variant="quiet" onClick={resource.retry}>
            {t('public.retry')}
          </Button>
        </p>
      )}
      {saved.error && <p role="status">{t('themeCompare.expired')}</p>}
      <div className="theme-gallery">
        {gallery.map((item) => {
          const checked = choices.includes(item.id);
          const origin = item.layouts[comparedView];
          return (
            <article
              key={item.id}
              className="theme-gallery-card"
              data-chosen={checked}
              data-choice={item.id}
            >
              <div className="theme-gallery-sample" aria-hidden="true">
                <span />
                <span />
                <span />
                <span />
              </div>
              <div className="theme-gallery-card-body">
                <h3 dir="auto">{names(item)}</h3>
                <p className="vb-meta">
                  {item.variant
                    ? t('themeVariant.kind')
                    : item.api_version
                      ? t('themeCompare.pack', { n: item.api_version })
                      : t('themeCompare.builtin')}
                </p>
                <p className="vb-meta">{t('themeCompare.layout.' + origin)}</p>
                {item.id === applied && <p className="vb-meta">{t('themeCompare.live')}</p>}
                <label className="config-check">
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={busy || (!checked && choices.length >= maxComparisonThemes)}
                    onChange={() =>
                      setChoices((selected) =>
                        checked ? selected.filter((id) => id !== item.id) : [...selected, item.id],
                      )
                    }
                    aria-label={t('themeCompare.include', { theme: names(item) })}
                  />
                  {t('themeCompare.includeShort')}
                </label>
                <Button
                  variant="quiet"
                  aria-label={t('themeSource.inspectNamed', { theme: names(item) })}
                  aria-expanded={sourceTheme?.id === item.id}
                  aria-controls={sourceTheme?.id === item.id ? 'theme-source' : undefined}
                  onClick={(event) => {
                    if (inspection?.id === item.id) {
                      document.getElementById('theme-source-title')?.focus();
                      return;
                    }
                    setInspection({ id: item.id, trigger: event.currentTarget });
                  }}
                >
                  {t('themeSource.inspect')}
                </Button>
              </div>
            </article>
          );
        })}
      </div>
      {sourceTheme && inspection && (
        <ThemeSourceExplorer
          key={sourceTheme.id}
          id={sourceTheme.id}
          name={names(sourceTheme)}
          initialView={comparedView}
          storeAvailable={!!resource.data?.store_available}
          version={version}
          catalogVersion={catalogVersion}
          onFork={
            sourceTheme.variant
              ? undefined
              : (base_digest) =>
                  setFork({ format: 1, name: '', base_id: sourceTheme.id, base_digest })
          }
          onClose={() => {
            inspection.trigger.focus();
            setInspection(undefined);
          }}
          previewSrc={
            framed &&
            current &&
            preview.candidate.compare_themes.some((item) => item.id === sourceTheme.id)
              ? `${framed}${sourceTheme.id}/${current.color}${current.path}`
              : undefined
          }
        />
      )}
      <ThemeVariants
        fork={fork}
        catalogVersion={catalogVersion}
        applied={applied}
        csrf={csrf}
        onCreated={(variant) => {
          setChoices([variant.base_id, variant.id]);
          setInspection(undefined);
          onCatalogChange();
        }}
      />
      {gallery.length > 1 && (
        <div className="theme-comparison-controls">
          <div className="owner-fields">
            <label className="config-field">
              <span>{t('sitePreview.previewLanguage')}</span>
              <select
                value={chosenLocale}
                onChange={(event) => {
                  setLocale(event.target.value as Locale);
                  setSelection(undefined);
                }}
              >
                {visible.map((code) => (
                  <option key={code} value={code}>
                    {t('language.' + code)}
                  </option>
                ))}
              </select>
            </label>
            <label className="config-field">
              <span>{t('themeCompare.view')}</span>
              <select value={view} onChange={(event) => setView(event.target.value as View)}>
                <option value="home">{t('slot.home')}</option>
                <option value="content">{t('themeCompare.content')}</option>
                {resource.data?.store_available && <option value="store">{t('page.store')}</option>}
              </select>
            </label>
            <label className="config-field">
              <span>{t('themeCompare.viewport')}</span>
              <select
                value={viewport}
                onChange={(event) =>
                  setMode(event.target.value as Viewport, position?.color ?? color)
                }
              >
                <option value="desktop">{t('sitePreview.desktop')}</option>
                <option value="phone">{t('sitePreview.phone')}</option>
              </select>
            </label>
            <label className="config-field">
              <span>{t('themeCompare.colors')}</span>
              <select
                value={color}
                onChange={(event) => setMode(viewport, event.target.value as Color)}
              >
                <option value="light">{t('config.light')}</option>
                <option value="dark">{t('config.dark')}</option>
              </select>
            </label>
          </div>
          {view === 'content' && (
            <ReferencePicker
              key={chosenLocale}
              label={t('themeCompare.findContent')}
              value={selection?.key ?? ''}
              kind="site_candidate"
              locale={chosenLocale}
              selectionOnly
              onChange={(key, item) => {
                if (item?.revision_id) {
                  setSelection({
                    key,
                    locale: chosenLocale,
                    revision_id: item.revision_id,
                    expected_version: item.version,
                    kind: item.kind,
                  });
                }
              }}
            />
          )}
          <details>
            <summary>{t('themeCompare.brand')}</summary>
            <div className="owner-fields">
              <BrandColourField role="primary" value={primary} onChange={setPrimary} />
              <BrandColourField role="secondary" value={secondary} onChange={setSecondary} />
            </div>
          </details>
          <Button
            variant="primary"
            disabled={busy || chosen.length < 2 || (view === 'content' && !selection)}
            onClick={() => void prepare()}
          >
            {t('themeCompare.open')}
          </Button>
          {notice && <p role="alert">{t(notice)}</p>}
        </div>
      )}
      {preview && current && framed && full && suffix && fullSuffix && (
        <div className="theme-comparison-preview">
          <div className="owner-fields">
            <label className="config-field">
              <span>{t('themeCompare.switch')}</span>
              <select
                value={current.theme}
                onChange={(event) => {
                  const next = { ...current, theme: event.target.value as PublicThemeID };
                  setPosition(next);
                  setPreview(next);
                }}
              >
                {preview.candidate.compare_themes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {names(item)}
                  </option>
                ))}
              </select>
            </label>
            <Button
              disabled={
                current.theme === staged &&
                preview.candidate.site.snapshot.primary === site.primary &&
                preview.candidate.site.snapshot.secondary === site.secondary
              }
              onClick={() =>
                onStage({
                  public_theme: current.theme,
                  primary: preview.candidate.site.snapshot.primary,
                  secondary: preview.candidate.site.snapshot.secondary,
                })
              }
            >
              {t('themeCompare.stage')}
            </Button>
            <a className="vb-link" href={full + fullSuffix} target="_blank" rel="noopener">
              {t('themeCompare.openTab')}
            </a>
          </div>
          <div className="theme-comparison-frame" data-viewport={preview.viewport}>
            <iframe
              src={framed + suffix}
              title={t('themeCompare.private')}
              onLoad={(event) => rememberFrame(event.currentTarget)}
              sandbox="allow-same-origin allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation"
            />
          </div>
        </div>
      )}
    </section>
  );
}
