import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Tag, useI18n, type Locale } from '@ui';
import { ResourceState } from '../../pages/public/ResourceState';
import { useResource } from '../../pages/public/api';
import { PackageInstallRequest, type InstallRequest } from './PluginInstallRequests';
import { localized, inventoryState, type Discovery, type InventoryItem } from './PluginDirectory';
import './plugin-package.css';

type Translation = Partial<Record<Locale, string>>;
type Example = {
  title?: Translation;
  description?: Translation;
  image?: { name: string; alt: Translation };
};
type CatalogRelease = {
  id: string;
  version: string;
  sha256: string;
  api_version: number;
  compatible: boolean;
  key_id: string;
  discovery?: Discovery;
  details?: {
    publisher?: string;
    maintainer?: string;
    license?: string;
    support?: string;
    instructions?: Translation;
    release_notes?: Translation;
    permissions?: string[];
    examples?: Example[];
  };
};
type LocalRelease = Pick<
  InventoryItem,
  'state' | 'running' | 'name' | 'version' | 'api_version'
> & {
  id: string;
  description?: string;
  permissions?: string[];
  host_api_version: number;
  workspace?: boolean;
};
type Detail =
  { catalog: CatalogRelease; install_request?: InstallRequest } | { local: LocalRelease };

const knownCapabilities = new Set([
  'hooks',
  'routes',
  'storage',
  'settings',
  'jobs',
  'http_fetch',
  'secrets',
  'mcp_tools',
  'contributions',
  'events',
  'workspace',
]);

function ExamplePreview({ src, alt, language }: { src: string; alt: string; language?: Locale }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  return failed ? (
    <p role="status">{t('pluginPackage.imageUnavailable')}</p>
  ) : (
    <img src={src} alt={alt} lang={language} loading="lazy" onError={() => setFailed(true)} />
  );
}

export function PluginPackage({ csrf }: { csrf: string }) {
  const { slug, release, digest } = useParams();
  const { t, locale } = useI18n();
  const requestPath = `/plugin-packages/${
    release && digest
      ? `catalog/${encodeURIComponent(slug ?? '')}/${encodeURIComponent(release)}/${encodeURIComponent(digest)}`
      : `local/${encodeURIComponent(slug ?? '')}`
  }`;
  const path = '/api/v1' + requestPath;
  const resource = useResource<Detail>(path, false, false, true);
  const data = resource.data;
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (data) {
      heading.current?.focus();
    }
  }, [data]);

  const directory = `/${locale}/admin/plugins`;
  const back = (
    <Link className="vb-link" to={directory}>
      {t('pluginPackage.back')}
    </Link>
  );
  if (!data) {
    return (
      <section className="owner-panel plugin-package-section">
        {back}
        {resource.error === 404 ? (
          <p role="alert">{t('pluginPackage.unavailable')}</p>
        ) : (
          <ResourceState resource={resource} />
        )}
      </section>
    );
  }

  const catalog = 'catalog' in data ? data.catalog : undefined;
  const local = 'local' in data ? data.local : undefined;
  const details = catalog?.details;
  const id = catalog?.id ?? local?.id;
  const name = localized(catalog?.discovery?.title, locale);
  const purpose = localized(catalog?.discovery?.purpose, locale);
  const instructions = localized(details?.instructions, locale);
  const notes = localized(details?.release_notes, locale);
  const permissions = details?.permissions ?? local?.permissions;
  const api = catalog?.api_version ?? local?.api_version;
  const compatible =
    catalog?.compatible ?? (api && local ? api <= local.host_api_version : undefined);
  const version = catalog?.version ?? local?.version;
  const unknown = t('pluginPackage.unknown');
  const rows: [string, ReactNode][] = [
    ['pluginPackage.identity', <bdi>{id}</bdi>],
    ['pluginPackage.version', version ? <bdi>{version}</bdi> : unknown],
    ['pluginPackage.publisher', details?.publisher ? <bdi>{details.publisher}</bdi> : unknown],
    ['pluginPackage.maintainer', details?.maintainer ? <bdi>{details.maintainer}</bdi> : unknown],
    ['pluginPackage.license', details?.license ? <bdi>{details.license}</bdi> : unknown],
    [
      'pluginPackage.support',
      details?.support ? (
        <a className="vb-link" href={details.support} target="_blank" rel="noreferrer">
          {t('pluginPackage.supportLink')}
        </a>
      ) : (
        unknown
      ),
    ],
    [
      'pluginPackage.compatibility',
      compatible === undefined
        ? unknown
        : t(compatible ? 'pluginPackage.compatible' : 'pluginDirectory.incompatible'),
    ],
    ['plugins.hostAPI', api ? <bdi>{api}</bdi> : unknown],
    [
      'pluginPackage.provenance',
      catalog ? t('pluginDirectory.signed') : t('pluginDirectory.local'),
    ],
  ];
  if (catalog) {
    rows.push(['pluginPackage.signer', <bdi>{catalog.key_id}</bdi>]);
    rows.push(['pluginPackage.checksum', <code dir="ltr">{catalog.sha256}</code>]);
  }

  return (
    <div className="plugin-package">
      {back}
      <div className="owner-page-heading">
        <div className="vb-pagehead">
          <h1 ref={heading} tabIndex={-1} dir="auto" lang={name?.language}>
            {name?.value ?? (local?.name || id)}
          </h1>
          {(purpose?.value || local?.description) && (
            <p dir="auto" lang={purpose?.language}>
              {purpose?.value ?? local?.description}
            </p>
          )}
        </div>
        <Tag>
          {t(
            catalog
              ? catalog.compatible
                ? 'pluginDirectory.available'
                : 'pluginDirectory.incompatible'
              : local
                ? inventoryState(local)
                : 'pluginPackage.unknown',
          )}
        </Tag>
      </div>
      {local?.workspace && (
        <Link className="vb-link" to="workspace">
          {t('pluginWorkspace.open')}
        </Link>
      )}
      <div className="plugin-package-layout">
        <section
          className="owner-panel plugin-package-section"
          aria-labelledby="plugin-package-identity"
        >
          <h2 id="plugin-package-identity">{t('pluginPackage.identityHeading')}</h2>
          <dl className="plugin-package-fields">
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{t(label)}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {local ? (
            <Link
              className="vb-btn vb-btn-secondary"
              to={`${directory}#extension-${encodeURIComponent(local.id)}`}
            >
              {t('pluginDirectory.manage')}
            </Link>
          ) : 'catalog' in data && (compatible || data.install_request) ? (
            <PackageInstallRequest
              key={path}
              initial={data.install_request}
              path={requestPath}
              csrf={csrf}
              onRefresh={resource.retry}
            />
          ) : (
            <div className="plugin-package-next">
              <h3>{t('pluginPackage.next')}</h3>
              <p>{t('pluginPackage.findCompatible')}</p>
            </div>
          )}
        </section>
        <div className="plugin-package-content">
          <section
            className="owner-panel plugin-package-section"
            aria-labelledby="plugin-package-access"
          >
            <h2 id="plugin-package-access">{t('pluginPackage.permissions')}</h2>
            {permissions?.length ? (
              <ul>
                {permissions.map((permission) => (
                  <li key={permission}>
                    {knownCapabilities.has(permission) ? (
                      t('pluginPackage.permission.' + permission)
                    ) : (
                      <>
                        {t('pluginPackage.unrecognizedPermission')} <bdi>{permission}</bdi>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p>{permissions ? t('pluginPackage.noPermissions') : unknown}</p>
            )}
          </section>
          <section
            className="owner-panel plugin-package-section"
            aria-labelledby="plugin-package-instructions"
          >
            <h2 id="plugin-package-instructions">{t('pluginPackage.instructions')}</h2>
            <p className="plugin-package-prose" dir="auto" lang={instructions?.language}>
              {instructions?.value ?? unknown}
            </p>
          </section>
          {!!details?.examples?.length && (
            <section
              className="owner-panel plugin-package-section"
              aria-labelledby="plugin-package-examples"
            >
              <h2 id="plugin-package-examples">{t('pluginPackage.examples')}</h2>
              {details.examples.map((example, index) => {
                const title = localized(example.title, locale);
                const text = localized(example.description, locale);
                const alt = localized(example.image?.alt, locale);
                const src =
                  example.image && path + '/media/' + encodeURIComponent(example.image.name);
                return (
                  <div className="plugin-package-example" key={example.image?.name ?? index}>
                    {title?.value && (
                      <h3 dir="auto" lang={title.language}>
                        {title.value}
                      </h3>
                    )}
                    {text?.value && (
                      <p className="plugin-package-prose" dir="auto" lang={text.language}>
                        {text.value}
                      </p>
                    )}
                    {src && alt?.value && (
                      <ExamplePreview key={src} src={src} alt={alt.value} language={alt.language} />
                    )}
                  </div>
                );
              })}
            </section>
          )}
          <section
            className="owner-panel plugin-package-section"
            aria-labelledby="plugin-package-notes"
          >
            <h2 id="plugin-package-notes">{t('pluginPackage.releaseNotes')}</h2>
            <p className="plugin-package-prose" dir="auto" lang={notes?.language}>
              {notes?.value ?? unknown}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
