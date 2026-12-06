import { useEffect, useRef, useState } from 'react';
import { Button, useI18n } from '@ui';
import { useResource } from '../../public/api';
import { highlightThemeSource } from './theme-source-syntax';
import './theme-source.css';

type View = 'home' | 'article' | 'page' | 'store' | 'product';
type ThemeSource = {
  api_version?: number;
  digest: string;
  base_digest: string;
  layout_origin: 'host' | 'default' | 'view';
  slots: string[];
  banner_url?: string;
  content_width?: { value: string; rule: string; path: string; key: string };
  branding: { primary: string; secondary: string };
  assets?: { name: string; url: string }[];
  files: { path: string; content: string }[];
};

const viewLabels: Record<View, string> = {
  home: 'slot.home',
  article: 'themeSource.article',
  page: 'themeSource.page',
  store: 'page.store',
  product: 'themeSource.product',
};

const shell = 'templates/page.tmpl';

export function ThemeSourceExplorer({
  id,
  name,
  initialView,
  storeAvailable,
  version,
  catalogVersion,
  onClose,
  onFork,
  previewSrc,
}: {
  id: string;
  name: string;
  initialView: View;
  storeAvailable: boolean;
  version: number;
  catalogVersion: number;
  onClose: () => void;
  onFork?: (digest: string) => void;
  /** The open comparison preview of this theme, shown beside its code. */
  previewSrc?: string;
}) {
  const { t } = useI18n();
  const [selectedView, setView] = useState(initialView);
  const [selection, setSelection] = useState<{ path: string; find?: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const code = useRef<HTMLDivElement>(null);
  const views: View[] = storeAvailable
    ? ['home', 'article', 'page', 'store', 'product']
    : ['home', 'article', 'page'];
  const view = views.includes(selectedView) ? selectedView : 'home';
  const resource = useResource<ThemeSource>(
    '/api/v1/settings/theme-gallery/' +
      encodeURIComponent(id) +
      '/source?' +
      new URLSearchParams({ view, version: String(version), catalog: String(catalogVersion) }),
  );
  const source = resource.data;
  const variant = id.startsWith('variant-');
  const width = source?.content_width;
  const file = source?.files.find((item) => item.path === selection?.path) ?? source?.files[0];
  const [query, setQuery] = useState('');
  const [hit, setHit] = useState(0);
  const [copied, setCopied] = useState(false);
  const term = query.trim().toLowerCase();
  const lines = file ? file.content.replace(/\n$/, '').split('\n') : [];
  const matches = (content: string) =>
    term
      ? content
          .split('\n')
          .flatMap((value, index) => (value.toLowerCase().includes(term) ? [index] : []))
      : [];
  const hits = file ? matches(file.content) : [];
  const current = hits.length ? Math.min(hit, hits.length - 1) : 0;
  // A typed search wins; otherwise a manifest or template link marks its line.
  const find = selection?.find;
  const marked = term
    ? (hits[current] ?? -1)
    : find
      ? lines.findIndex((value) => value.includes(find))
      : -1;
  const before = marked >= 0 ? lines.slice(0, marked).join('\n') + (marked ? '\n' : '') : '';
  const line = marked >= 0 ? lines[marked] : undefined;
  const after = marked >= 0 ? '\n' + lines.slice(marked + 1).join('\n') : '';
  const groups = Object.entries(
    (source?.files ?? []).reduce<Record<string, string[]>>((all, item) => {
      const folder = item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : '';
      (all[folder] ||= []).push(item.path);
      return all;
    }, {}),
  );
  function move(step: number) {
    if (hits.length) {
      setHit((current + step + hits.length) % hits.length);
    }
  }

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    const mark = code.current?.querySelector('mark');
    if (mark && code.current) {
      code.current.scrollTop = Math.max(0, mark.offsetTop - code.current.clientHeight / 3);
      if (!term) {
        code.current.focus();
      }
    }
  }, [selection, file, term, current]);

  useEffect(() => {
    setHit(0);
    setCopied(false);
  }, [term, file?.path]);

  return (
    <section className="theme-source" id="theme-source" aria-labelledby="theme-source-title">
      <div className="theme-source-heading">
        <h3 id="theme-source-title" tabIndex={-1} ref={heading}>
          {t('themeSource.title', { theme: name })}
        </h3>
        <Button variant="quiet" onClick={onClose}>
          {t('themeSource.close')}
        </Button>
      </div>
      <label className="config-field">
        <span id="theme-source-view-label">{t('themeSource.view')}</span>
        <select
          aria-labelledby="theme-source-view-label"
          value={view}
          onChange={(event) => {
            setView(event.target.value as View);
            setSelection(undefined);
          }}
        >
          {views.map((value) => (
            <option key={value} value={value}>
              {t(viewLabels[value])}
            </option>
          ))}
        </select>
      </label>
      {resource.loading && <p role="status">{t('public.loading')}</p>}
      {resource.error && (
        <p role="alert">
          {t(resource.error === 404 ? 'themeSource.unavailable' : 'public.error')}{' '}
          <Button variant="quiet" onClick={resource.retry}>
            {t('public.retry')}
          </Button>
        </p>
      )}
      {source && file && (
        <>
          <p className="theme-source-digest vb-meta">
            {t(
              variant
                ? 'themeVariant.digest'
                : source.api_version
                  ? 'themeSource.packDigest'
                  : 'themeSource.hostDigest',
            )}{' '}
            <code dir="ltr">{source.digest}</code>
          </p>
          <dl className="theme-source-summary">
            <div>
              <dt>{t('themeSource.content')}</dt>
              <dd>
                {width && (
                  <>
                    <p>
                      <code dir="ltr">
                        {width.key}: {width.value}
                      </code>
                    </p>
                    <p>
                      <code dir="ltr">{width.rule}</code>
                    </p>
                    <Button
                      variant="quiet"
                      onClick={() =>
                        setSelection({ path: width.path, find: '"' + width.key + '"' })
                      }
                    >
                      {t(
                        width.path === 'variant.json'
                          ? 'themeVariant.openDefinition'
                          : 'themeSource.openManifest',
                      )}
                    </Button>
                  </>
                )}
                <Button
                  variant="quiet"
                  onClick={() => setSelection({ path: shell, find: '<main id="content"' })}
                >
                  {t('themeSource.openTemplate')}
                </Button>
              </dd>
            </div>
            <div>
              <dt>{t('themeSource.layout')}</dt>
              <dd>
                <p>{t('themeCompare.layout.' + source.layout_origin)}</p>
                <code dir="ltr">{source.slots.join(' / ')}</code>
              </dd>
            </div>
            <div>
              <dt>{t('themeSource.brand')}</dt>
              <dd>
                <p>{t('themeSource.brandOrigin')}</p>
                <code dir="ltr">
                  {source.branding.primary} / {source.branding.secondary}
                </code>
              </dd>
            </div>
          </dl>
          {!!source.assets?.length && (
            <div>
              <h4>{t('themeSource.assets')}</h4>
              <ul className="theme-source-assets">
                {source.assets.map((asset) => (
                  <li key={asset.name}>
                    <a className="vb-link" href={asset.url} target="_blank" rel="noreferrer">
                      <bdi>{asset.name}</bdi>
                    </a>{' '}
                    {asset.url === source.banner_url && (
                      <span>{t('themeSource.activeBanner')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="theme-source-workspace" data-preview={!!previewSrc}>
            <nav className="theme-source-files" aria-label={t('themeSource.files')}>
              <ul>
                {groups.map(([folder, paths]) => (
                  <li key={folder}>
                    {folder && (
                      <span className="theme-source-folder" dir="ltr">
                        {folder}/
                      </span>
                    )}
                    <ul>
                      {paths.map((path) => {
                        const count = matches(
                          source.files.find((item) => item.path === path)?.content ?? '',
                        ).length;
                        return (
                          <li key={path}>
                            <button
                              type="button"
                              aria-current={path === file.path ? 'true' : undefined}
                              onClick={() => setSelection({ path })}
                            >
                              <bdi dir="ltr">{path.slice(path.lastIndexOf('/') + 1)}</bdi>
                              {count > 0 && <span className="theme-source-count">{count}</span>}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="theme-source-file">
              <div className="theme-source-toolbar">
                <code dir="ltr">{file.path}</code>
                <span className="theme-source-readonly">{t('themeSource.readOnly')}</span>
                <span className="vb-meta">{t('themeSource.lines', { n: lines.length })}</span>
                <label className="theme-source-find">
                  <span className="vb-visually-hidden">{t('themeSource.find')}</span>
                  <input
                    type="search"
                    dir="ltr"
                    value={query}
                    placeholder={t('themeSource.find')}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        move(event.shiftKey ? -1 : 1);
                      }
                    }}
                  />
                </label>
                <span className="vb-meta" aria-live="polite">
                  {term &&
                    (hits.length
                      ? t('themeSource.match', { n: current + 1, total: hits.length })
                      : t('themeSource.noMatch'))}
                </span>
                <Button
                  variant="quiet"
                  disabled={!hits.length}
                  aria-label={t('themeSource.previous')}
                  onClick={() => move(-1)}
                >
                  ↑
                </Button>
                <Button
                  variant="quiet"
                  disabled={!hits.length}
                  aria-label={t('themeSource.next')}
                  onClick={() => move(1)}
                >
                  ↓
                </Button>
                <Button
                  variant="quiet"
                  onClick={() =>
                    void navigator.clipboard
                      ?.writeText(file.content)
                      .then(() => setCopied(true))
                      .catch(() => setCopied(false))
                  }
                >
                  {t(copied ? 'themeSource.copied' : 'themeSource.copy')}
                </Button>
              </div>
              <div
                className="theme-source-code"
                ref={code}
                tabIndex={0}
                aria-label={file.path}
                dir="ltr"
                key={file.path}
              >
                <ol className="theme-source-gutter" aria-hidden="true">
                  {lines.map((_, index) => (
                    <li
                      key={index}
                      data-hit={hits.includes(index) || undefined}
                      data-current={index === marked || undefined}
                    >
                      {index + 1}
                    </li>
                  ))}
                </ol>
                <pre>
                  <code>
                    {line !== undefined ? (
                      <>
                        {highlightThemeSource(file.path, before)}
                        <mark>{highlightThemeSource(file.path, line)}</mark>
                        {highlightThemeSource(file.path, after)}
                      </>
                    ) : (
                      highlightThemeSource(file.path, file.content)
                    )}
                  </code>
                </pre>
              </div>
            </div>
            {previewSrc ? (
              <div className="theme-source-preview">
                <h4>{t('themeSource.livePreview')}</h4>
                <iframe
                  title={t('themeSource.livePreviewOf', { theme: name })}
                  src={previewSrc}
                  sandbox="allow-same-origin allow-scripts"
                />
              </div>
            ) : (
              <p className="theme-source-preview-help vb-help">{t('themeSource.previewHelp')}</p>
            )}
          </div>
          {onFork && (
            <div>
              <Button onClick={() => onFork(source.base_digest)}>{t('themeVariant.fork')}</Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
