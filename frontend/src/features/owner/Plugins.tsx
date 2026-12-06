import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Button, Tag, useI18n } from '@ui';
import { OwnerPageHeading } from './OwnerWorkspace';
import { useAdminTheme } from './OwnerAppearance';
import { MeridianPlugins } from '../../meridian/Plugins';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { authenticatedTransfer } from '../auth/reauthenticate';
import { PluginConfiguration, type PluginManifest } from './PluginConfiguration';
import { localizedContribution, useExtensionCatalog } from './ExtensionCatalog';
import { PluginDeliveries } from './PluginDeliveries';
import { PluginDirectory, type PluginCatalog } from './PluginDirectory';
import { PluginInstallRequests, type InstallRequest } from './PluginInstallRequests';
import { PluginWorkflows, pluginDeliveryLink } from './PluginWorkflows';
import {
  PluginChangeReview,
  PluginPageImpact,
  type ChangeAction,
  type ReviewBinding,
} from './PluginChangeReview';

export type PluginItem = {
  slug: string;
  name?: string;
  version?: string;
  api_version?: number;
  job_status?: {
    name: string;
    state: 'idle' | 'scheduled' | 'running' | 'backoff';
    next_run_at?: string;
    consecutive_failures: number;
  }[];
  enabled?: boolean;
  row_version?: number;
  state: 'available' | 'installed' | 'changed' | 'missing' | 'invalid';
  running?: boolean;
  capabilities?: string[];
  added_capabilities?: string[];
  reason?: string;
  manifest?: PluginManifest;
  next_manifest?: PluginManifest;
  candidate_checksum?: string;
};

export function Plugins({ csrf }: { csrf: string }) {
  const theme = useAdminTheme();
  const plugins = usePlugins();
  return theme === 'meridian' ? (
    <MeridianPlugins csrf={csrf} plugins={plugins} />
  ) : (
    <ClassicPlugins csrf={csrf} plugins={plugins} />
  );
}

/** Inventory, install requests and reviewed plugin actions, shared by every admin theme. */
export function usePlugins() {
  const { items: catalog, refresh } = useExtensionCatalog();
  const resource = useResource<{
    items: PluginItem[];
    host_api_version: number;
    catalog: PluginCatalog;
  }>('/api/v1/plugins');
  const requests = useResource<{ items: InstallRequest[] }>(
    '/api/v1/plugin-requests',
    false,
    false,
    true,
  );
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState<{ slug: string; label: string }>();
  const [review, setReview] = useState<{ slug: string; action: ChangeAction }>();
  const [impact, setImpact] = useState('');
  async function act(item: PluginItem, action: ChangeAction | 'enable', binding?: ReviewBinding) {
    if (busy) {
      return;
    }
    setBusy(item.slug + ':' + action);
    setFeedback(undefined);
    try {
      const response = await authenticatedTransfer(`/api/v1/plugins/${item.slug}/${action}`, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          binding ?? {
            expected_version: item.row_version || 0,
            candidate_checksum: action === 'install' ? item.candidate_checksum : undefined,
          },
        ),
      });
      setFeedback({
        slug: item.slug,
        label: response.ok
          ? 'plugins.saved'
          : response.status === 401 || response.status === 403
            ? 'plugins.reauth'
            : response.status === 409
              ? 'plugins.conflict'
              : 'plugins.failed',
      });
      if (response.ok) {
        setReview(undefined);
        if (action === 'disable') {
          setImpact(item.slug);
        }
        if (binding) {
          document.getElementById('extension-' + item.slug)?.focus();
        }
        resource.retry();
        requests.retry();
        refresh();
      }
    } catch (error) {
      setFeedback({
        slug: item.slug,
        label: error instanceof DOMException ? 'plugins.reauth' : 'plugins.failed',
      });
    } finally {
      setBusy('');
    }
  }
  function startReview(slug: string, action: ChangeAction) {
    setFeedback(undefined);
    setImpact('');
    setReview({ slug, action });
  }

  const items = resource.data?.items || [];
  const deliveryPlugins = items.filter((item) => item.manifest?.events?.length);
  return {
    catalog,
    resource,
    requests,
    busy,
    feedback,
    setFeedback,
    review,
    setReview,
    impact,
    setImpact,
    act,
    startReview,
    items,
    deliveryPlugins,
  };
}

export type PluginsState = ReturnType<typeof usePlugins>;

function ClassicPlugins({ csrf, plugins }: { csrf: string; plugins: PluginsState }) {
  const { t, locale } = useI18n();
  const { hash } = useLocation();
  const {
    catalog,
    resource,
    requests,
    busy,
    feedback,
    setFeedback,
    review,
    setReview,
    impact,
    setImpact,
    act,
    startReview,
    items,
    deliveryPlugins,
  } = plugins;
  useEffect(() => {
    if (resource.data && hash.startsWith('#extension-')) {
      document.getElementById(hash.slice(1))?.focus();
    }
  }, [resource.data, hash]);
  const root = `/${locale}/admin/plugins`;
  return (
    <>
      <OwnerPageHeading title={t('owner.plugins')} description={t('workspace.pluginsHelp')} />
      <PluginWorkflows />
      <ResourceState resource={resource} />
      {resource.data && (
        <PluginDirectory
          inventory={items}
          hostAPI={resource.data.host_api_version}
          catalog={resource.data.catalog}
        />
      )}
      <PluginInstallRequests resource={requests} />
      {resource.data && items.length === 0 && <p>{t('plugins.empty')}</p>}
      {items.map((item) => {
        const activeReview = review?.slug === item.slug ? review : undefined;
        const message = feedback?.slug === item.slug ? feedback.label : undefined;
        const manifest = item.next_manifest || item.manifest;
        const contributions = catalog.filter((entry) => entry.extension === item.slug);
        const settings = contributions.find((entry) => entry.kind === 'settings');
        const approved = item.manifest;
        const sectionID = 'extension-' + item.slug;
        const configuration = approved && !!(approved.settings?.length || approved.secrets?.length);
        const pages = approved?.contributions?.some((c) => c.kind === 'builder_block');
        const workspace = item.running && approved?.workspace;
        const events = !!approved?.events?.length;
        const jobs = (item.manifest || item.next_manifest)?.jobs;
        return (
          <section key={item.slug} id={sectionID} tabIndex={-1} className="owner-panel owner-form">
            <h2>
              {item.name || item.slug}{' '}
              {item.version && <span className="vb-meta">{item.version}</span>}
            </h2>
            <p className="vb-meta">
              {item.slug} · {t('plugins.state.' + item.state)}
              {item.api_version ? (
                <>
                  {' '}
                  · {t('plugins.hostAPI')} {item.api_version}
                </>
              ) : null}
              {item.enabled !== undefined && item.row_version ? (
                <> · {t(item.enabled ? 'plugins.enabled' : 'plugins.disabled')}</>
              ) : null}
              {item.enabled && <Tag>{t(item.running ? 'plugins.running' : 'plugins.stopped')}</Tag>}
            </p>
            {(workspace || configuration || events || pages) && (
              <div className="owner-fields">
                {workspace && (
                  <Link
                    className="vb-btn vb-btn-primary"
                    to={`${root}/local/${encodeURIComponent(item.slug)}/workspace`}
                  >
                    {t('pluginWorkspace.open')}
                  </Link>
                )}
                {configuration && (
                  <Link className="vb-btn vb-btn-secondary" to={`${root}#${sectionID}:settings`}>
                    {t('plugins.settings')}
                  </Link>
                )}
                {events && (
                  <Link
                    className="vb-btn vb-btn-secondary"
                    to={pluginDeliveryLink(locale, item.slug)}
                  >
                    {t('plugins.deliveries')}
                  </Link>
                )}
                {pages && impact !== item.slug && (
                  <Button variant="quiet" onClick={() => setImpact(item.slug)}>
                    {t('plugins.affectedPages')}
                  </Button>
                )}
              </div>
            )}
            {item.candidate_checksum && (
              <p className="vb-meta plugin-candidate-checksum">
                {t('pluginRequests.candidate')} <bdi>{item.candidate_checksum}</bdi>
              </p>
            )}
            {manifest?.mcp_tools?.length ? (
              <p>
                {t('plugins.mcpTools')}{' '}
                {manifest.mcp_tools.map((tool) => (
                  <Tag key={tool.name}>
                    {item.slug}__{tool.name}
                  </Tag>
                ))}
              </p>
            ) : null}
            {manifest?.contributions?.length ? (
              <div>
                <h3>{t('plugins.contributions')}</h3>
                <ul>
                  {manifest.contributions.map((c) => (
                    <li key={c.kind + '.' + c.key}>
                      <bdi>{localizedContribution(c.label, locale)}</bdi>{' '}
                      <Tag>{t('plugins.kind.' + c.kind)}</Tag>{' '}
                      <bdi className="vb-meta">
                        {item.slug}.{c.key} · v{c.version}
                      </bdi>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {contributions
              .filter((c) => c.kind === 'widget' && c.text)
              .map((c) => (
                <section key={c.key}>
                  <h3 dir="auto">{localizedContribution(c.label, locale)}</h3>
                  {c.text && <p dir="auto">{localizedContribution(c.text, locale)}</p>}
                </section>
              ))}
            {item.capabilities && item.capabilities.length > 0 && (
              <p>
                {t('plugins.capabilities')}:{' '}
                {item.capabilities.map((capability) => (
                  <Tag key={capability}>{capability}</Tag>
                ))}
              </p>
            )}
            {item.added_capabilities && item.added_capabilities.length > 0 && (
              <p role="alert" className="workspace-alert" data-tone="warning">
                {t('plugins.addedCapabilities')}:{' '}
                {item.added_capabilities.map((capability) => (
                  <Tag key={capability}>{capability}</Tag>
                ))}
              </p>
            )}
            {manifest?.events?.length ? (
              <p>
                {t('plugins.eventSubscriptions')}{' '}
                {manifest.events.map((event) => (
                  <Tag key={event.name}>
                    <bdi>
                      {event.name} v{event.version}
                    </bdi>
                  </Tag>
                ))}
              </p>
            ) : null}
            {manifest?.https_hosts?.length ? (
              <p>
                {t('plugins.httpsHosts')}{' '}
                {manifest.https_hosts.map((host) => (
                  <Tag key={host}>{host}</Tag>
                ))}
              </p>
            ) : null}
            {approved?.routes?.length || approved?.hooks?.length ? (
              <details className="owner-form plugin-integration-details">
                <summary>{t('plugins.integrationDetails')}</summary>
                {!!approved.routes?.length && (
                  <ul>
                    {approved.routes.map((route) => (
                      <li key={route.method + ':' + route.path + ':' + !!route.public}>
                        <code dir="ltr">
                          {route.method} {route.public ? '/plugins/' : '/api/v1/plugins/'}
                          {item.slug}
                          {route.path}
                        </code>{' '}
                        <Tag>
                          {t(route.public ? 'plugins.routePublic' : 'plugins.routePrivate')}
                        </Tag>
                      </li>
                    ))}
                  </ul>
                )}
                {!!approved.hooks?.length && (
                  <ul>
                    {approved.hooks.map((hook) => (
                      <li key={hook.name + ':' + hook.version}>
                        <code dir="ltr">
                          {hook.name} v{hook.version}
                        </code>{' '}
                        <Tag>{t('plugins.hook')}</Tag>
                      </li>
                    ))}
                  </ul>
                )}
              </details>
            ) : null}
            {jobs?.length ? (
              <div>
                <h3>{t('plugins.jobs')}</h3>
                <ul>
                  {jobs.map((job) => {
                    const status = item.job_status?.find((entry) => entry.name === job.name);
                    return (
                      <li key={job.name}>
                        <bdi>{job.name}</bdi>{' '}
                        {status && (
                          <>
                            <Tag>{t('plugins.job.' + status.state)}</Tag>{' '}
                            {status.next_run_at && (
                              <time dateTime={status.next_run_at}>
                                {new Date(status.next_run_at).toLocaleString(locale)}
                              </time>
                            )}{' '}
                            {status.consecutive_failures > 0 &&
                              t('plugins.job.failures', { n: status.consecutive_failures })}
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {configuration && (
              <div id={sectionID + ':settings'} tabIndex={-1}>
                {settings && <h3 dir="auto">{localizedContribution(settings.label, locale)}</h3>}
                <PluginConfiguration
                  slug={item.slug}
                  manifest={approved}
                  onUpdate={resource.retry}
                />
              </div>
            )}
            {impact === item.slug && <PluginPageImpact slug={item.slug} />}
            {item.reason && <p className="vb-meta">{item.reason}</p>}
            {activeReview ? (
              <PluginChangeReview
                key={activeReview.action}
                slug={item.slug}
                action={activeReview.action}
                busy={!!busy}
                stale={message === 'plugins.conflict'}
                onRefresh={() => setFeedback(undefined)}
                onCancel={() => {
                  setReview(undefined);
                  setFeedback(undefined);
                  document.getElementById('extension-' + item.slug)?.focus();
                }}
                onApply={(binding) => act(item, activeReview.action, binding)}
              />
            ) : (
              <div className="owner-fields">
                {(item.state === 'available' || item.state === 'changed') && (
                  <Button
                    disabled={!!busy}
                    onClick={() =>
                      item.state === 'available'
                        ? act(item, 'install')
                        : startReview(item.slug, 'install')
                    }
                  >
                    {t(item.state === 'available' ? 'plugins.install' : 'pluginReview.update')}
                  </Button>
                )}
                {item.state !== 'available' && item.state !== 'invalid' && (
                  <>
                    <Button
                      disabled={!!busy || (!item.enabled && item.state !== 'installed')}
                      onClick={() =>
                        item.enabled ? startReview(item.slug, 'disable') : act(item, 'enable')
                      }
                    >
                      {t(item.enabled ? 'plugins.reviewDisable' : 'plugins.enable')}
                    </Button>
                    {!item.enabled && !pages && impact !== item.slug && (
                      <Button variant="quiet" onClick={() => setImpact(item.slug)}>
                        {t('plugins.affectedPages')}
                      </Button>
                    )}
                    <Button
                      variant="quiet"
                      disabled={!!busy}
                      onClick={() => startReview(item.slug, 'remove')}
                    >
                      {t('pluginReview.remove')}
                    </Button>
                  </>
                )}
              </div>
            )}
            {message && (
              <p
                role="status"
                className="workspace-alert"
                data-tone={message === 'plugins.saved' ? 'success' : 'warning'}
              >
                {t(activeReview && message === 'plugins.conflict' ? 'pluginReview.stale' : message)}
              </p>
            )}
          </section>
        );
      })}
      <PluginDeliveries csrf={csrf} plugins={deliveryPlugins} />
      {resource.data &&
        feedback?.label === 'plugins.saved' &&
        !items.some((item) => item.slug === feedback.slug) && (
          <p role="status" className="workspace-alert" data-tone="success">
            {t(feedback.label)}
          </p>
        )}
    </>
  );
}
