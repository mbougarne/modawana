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
}: {
  id: string;
  name: string;
  initialView: View;
  storeAvailable: boolean;
  version: number;
  catalogVersion: number;
  onClose: () => void;
  onFork?: (digest: string) => void;
}) {
  const { t } = useI18n();
  const [selectedView, setView] = useState(initialView);
  const [selection, setSelection] = useState<{ path: string; find?: string }>();
  const heading = useRef<HTMLHeadingElement>(null);
  const code = useRef<HTMLPreElement>(null);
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
  const find = selection?.find;
  const line = find ? file?.content.split('\n').find((value) => value.includes(find)) : undefined;
  const offset = line ? (file?.content.indexOf(line) ?? -1) : -1;

  useEffect(() => {
    heading.current?.focus();
  }, []);

  useEffect(() => {
    const mark = code.current?.querySelector('mark');
    if (mark && code.current) {
      code.current.scrollTop = mark.offsetTop;
      code.current.focus();
    }
  }, [selection, file]);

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
          <label className="config-field">
            <span id="theme-source-file-label">{t('themeSource.file')}</span>
            <select
              aria-labelledby="theme-source-file-label"
              value={file.path}
              onChange={(event) => setSelection({ path: event.target.value })}
            >
              {source.files.map((item) => (
                <option key={item.path} value={item.path} dir="ltr">
                  {item.path}
                </option>
              ))}
            </select>
          </label>
          <pre ref={code} tabIndex={0} aria-label={file.path} dir="ltr" key={file.path}>
            <code>
              {line && offset >= 0 ? (
                <>
                  {highlightThemeSource(file.path, file.content.slice(0, offset))}
                  <mark>{highlightThemeSource(file.path, line)}</mark>
                  {highlightThemeSource(file.path, file.content.slice(offset + line.length))}
                </>
              ) : (
                highlightThemeSource(file.path, file.content)
              )}
            </code>
          </pre>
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
