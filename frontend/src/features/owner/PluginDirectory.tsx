import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Tag, useI18n, type Locale } from '@ui';
import { localeCodes } from '../../../../ui/src/i18n/locales';
import type { PluginManifest } from './PluginConfiguration';
import './plugin-directory.css';

type Localized<T> = Partial<Record<Locale, T>>;

export type Discovery = {
  title?: Localized<string>;
  purpose?: Localized<string>;
  categories?: Localized<string[]>;
};

export type PluginCatalog = {
  state: 'unconfigured' | 'invalid' | 'expired' | 'verified';
  expires_at?: string;
  key_id?: string;
  items: {
    id: string;
    version: string;
    api_version: number;
    sha256: string;
    compatible: boolean;
    discovery?: Discovery;
  }[];
};

export type InventoryItem = {
  slug: string;
  name?: string;
  version?: string;
  api_version?: number;
  state: 'available' | 'installed' | 'changed' | 'missing' | 'invalid';
  running?: boolean;
  manifest?: PluginManifest;
  next_manifest?: PluginManifest;
};

export function localized<T>(values: Localized<T> | undefined, locale: Locale) {
  const language = [locale, 'en' as const, ...localeCodes].find((code) => values?.[code] != null);
  return language ? { value: values?.[language], language } : undefined;
}

function searchable(text: string) {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '');
}

export function inventoryState(item: Pick<InventoryItem, 'running' | 'state'>) {
  if (item.running) {
    return 'pluginDirectory.active';
  }
  switch (item.state) {
    case 'available':
      return 'pluginDirectory.staged';
    case 'changed':
      return 'pluginDirectory.updateStaged';
    default:
      return 'plugins.state.' + item.state;
  }
}

export interface DirectoryProps {
  inventory: InventoryItem[];
  catalog: PluginCatalog;
  hostAPI: number;
}

/** Searchable local and signed catalog entries, shared by every admin theme. */
export function useDirectory({ inventory, catalog, hostAPI }: DirectoryProps) {
  const { locale } = useI18n();
  const [query, setQuery] = useState('');
  const [compatibleOnly, setCompatibleOnly] = useState(false);
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);
  const entries = [
    ...inventory.map((item) => {
      const manifest = item.manifest ?? item.next_manifest;
      const api = item.api_version;
      const compatible = api != null && api > 0 && api <= hostAPI;
      return {
        key: 'local:' + item.slug,
        id: item.slug,
        title: { value: item.name || item.slug, language: undefined },
        purpose: { value: manifest?.description, language: undefined },
        categories: undefined,
        version: item.version,
        api,
        status: api && api > hostAPI ? 'pluginDirectory.incompatible' : inventoryState(item),
        stagedUpdate: item.running && item.state === 'changed',
        compatible,
        local: true,
        detailsPath: 'local/' + encodeURIComponent(item.slug),
        text: [
          item.slug,
          item.name,
          item.version,
          manifest?.description,
          ...(manifest?.contributions ?? []).flatMap((c) => Object.values(c.label)),
        ],
      };
    }),
    ...catalog.items.map((item) => {
      const d = item.discovery;
      return {
        key: 'catalog:' + item.id + ':' + item.version,
        id: item.id,
        title: localized(d?.title, locale) ?? { value: item.id, language: undefined },
        purpose: localized(d?.purpose, locale),
        categories: localized(d?.categories, locale),
        version: item.version,
        api: item.api_version,
        status: item.compatible ? 'pluginDirectory.available' : 'pluginDirectory.incompatible',
        stagedUpdate: false,
        compatible: item.compatible,
        local: false,
        detailsPath: `catalog/${encodeURIComponent(item.id)}/v-${encodeURIComponent(item.version)}/${item.sha256}`,
        text: [
          item.id,
          item.version,
          ...Object.values(d?.title ?? {}),
          ...Object.values(d?.purpose ?? {}),
          ...Object.values(d?.categories ?? {}).flat(),
        ],
      };
    }),
  ].filter((entry) => {
    if (compatibleOnly && !entry.compatible) {
      return false;
    }
    const content = searchable(entry.text.join(' '));
    return terms.every((term) => content.includes(term));
  });
  return { query, setQuery, compatibleOnly, setCompatibleOnly, entries };
}

export function PluginDirectory(props: DirectoryProps) {
  const { t, locale } = useI18n();
  const { catalog } = props;
  const { query, setQuery, compatibleOnly, setCompatibleOnly, entries } = useDirectory(props);
  return (
    <section className="owner-panel plugin-directory" aria-labelledby="plugin-directory-title">
      <h2 id="plugin-directory-title">{t('pluginDirectory.title')}</h2>
      <div className="plugin-directory-filters">
        <label className="config-field">
          <span>{t('pluginDirectory.search')}</span>
          <input
            type="search"
            value={query}
            maxLength={160}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="config-check">
          <input
            type="checkbox"
            checked={compatibleOnly}
            onChange={(event) => setCompatibleOnly(event.target.checked)}
          />
          {t('pluginDirectory.compatibleOnly')}
        </label>
      </div>
      {catalog.state === 'verified' ? (
        <p className="vb-meta">
          {t('pluginDirectory.verified')} <bdi>{catalog.key_id}</bdi>
        </p>
      ) : (
        <p
          className="workspace-alert"
          data-tone={catalog.state === 'unconfigured' ? undefined : 'warning'}
        >
          {t('pluginDirectory.catalog.' + catalog.state)}
        </p>
      )}
      <p role="status" className="vb-meta">
        {entries.length
          ? t('pluginDirectory.results', { n: entries.length })
          : t('pluginDirectory.noResults')}
      </p>
      {entries.length > 0 && (
        <ul className="plugin-directory-list">
          {entries.map((entry) => (
            <li key={entry.key} className="plugin-directory-entry">
              <div className="plugin-directory-entry-heading">
                <h3 dir="auto" lang={entry.title.language}>
                  {entry.title.value}
                </h3>
                <Tag>{t(entry.status)}</Tag>
              </div>
              <p className="vb-meta">
                <bdi>{entry.id}</bdi>
                {entry.version && (
                  <>
                    {' '}
                    · <bdi>{entry.version}</bdi>
                  </>
                )}
                {entry.api ? (
                  <>
                    {' '}
                    · {t('plugins.hostAPI')} <bdi>{entry.api}</bdi>
                  </>
                ) : null}
              </p>
              {entry.purpose?.value && (
                <p dir="auto" lang={entry.purpose.language}>
                  {entry.purpose.value}
                </p>
              )}
              {entry.categories?.value && (
                <p className="vb-meta" dir="auto" lang={entry.categories.language}>
                  {entry.categories.value.join(' · ')}
                </p>
              )}
              {entry.stagedUpdate && <p className="vb-meta">{t('pluginDirectory.updateStaged')}</p>}
              <p className="vb-meta">
                {t(entry.local ? 'pluginDirectory.local' : 'pluginDirectory.signed')}
              </p>
              <div className="plugin-directory-actions">
                <Link
                  className="vb-link"
                  to={`/${locale}/admin/plugins/${entry.detailsPath}`}
                  aria-label={t('pluginPackage.detailsNamed', {
                    name: entry.title.value || entry.id,
                  })}
                >
                  {t('pluginPackage.details')}
                </Link>
                {entry.local && (
                  <Link
                    className="vb-link"
                    to={{ hash: '#extension-' + entry.id }}
                    aria-label={t('pluginDirectory.manageNamed', {
                      name: entry.title.value || entry.id,
                    })}
                  >
                    {t('pluginDirectory.manage')}
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
