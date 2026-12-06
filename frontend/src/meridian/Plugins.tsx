import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { useResource } from '../pages/public/api';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { localizedContribution } from '../features/owner/ExtensionCatalog';
import type { PluginItem, PluginsState } from '../features/owner/Plugins';
import { pluginDeliveryLink } from '../features/owner/PluginWorkflows';
import { inventoryState, localized, useDirectory } from '../features/owner/PluginDirectory';
import type { InstallRequest } from '../features/owner/PluginInstallRequests';
import {
  useDeliveryHistory,
  useDeliveryOptions,
  type Delivery,
} from '../features/owner/PluginDeliveries';
import {
  usePluginConfiguration,
  type Configuration,
  type PluginManifest,
} from '../features/owner/PluginConfiguration';
import {
  actionLabels,
  usePageImpact,
  type ChangeAction,
  type Review as ReviewData,
  type ReviewBinding,
} from '../features/owner/PluginChangeReview';
import { MButton, MChip, MField, MSwitch } from './parts';

type Tone = 'ok' | 'warn' | 'bad' | 'info' | undefined;

function stateTone(item: PluginItem): Tone {
  if (item.running) {
    return 'ok';
  }
  return item.state === 'changed'
    ? 'warn'
    : item.state === 'invalid' || item.state === 'missing'
      ? 'bad'
      : 'info';
}

/** Plugins in Meridian: installed list, requests, details, directory and deliveries. */
export function MeridianPlugins({ csrf, plugins }: { csrf: string; plugins: PluginsState }) {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('owner.plugins') }]);
  const { hash } = useLocation();
  const { resource, requests, items, feedback } = plugins;
  const [selected, select] = useState('');
  const directory = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!resource.data || !hash.startsWith('#extension-')) {
      return;
    }
    const target = decodeURIComponent(hash.slice(1));
    select(target.slice('extension-'.length).split(':')[0]);
    requestAnimationFrame(() => document.getElementById(target)?.focus());
  }, [resource.data, hash]);
  const item = items.find((entry) => entry.slug === selected);
  const waiting = !!requests.error || !!requests.data?.items.length;
  const open = (slug: string) => {
    select(slug);
    requestAnimationFrame(() => document.getElementById('extension-' + slug)?.focus());
  };
  return (
    <div className="m-plugins">
      <div className="m-page-head">
        <div>
          <h1>{t('owner.plugins')}</h1>
          <p>{t('workspace.pluginsHelp')}</p>
        </div>
        <div className="m-quick">
          <MButton icon="search" onClick={() => directory.current?.focus()}>
            {t('meridian.browseDirectory')}
          </MButton>
        </div>
      </div>
      {resource.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}{' '}
          <MButton size="sm" onClick={resource.retry}>
            {t('public.retry')}
          </MButton>
        </p>
      )}
      {resource.data &&
        feedback?.label === 'plugins.saved' &&
        !items.some((entry) => entry.slug === feedback.slug) && (
          <p className="m-notice" data-tone="ok" role="status">
            {t(feedback.label)}
          </p>
        )}
      <div className="m-grid">
        <section
          className="m-widget"
          data-size={waiting ? 'wide' : undefined}
          aria-labelledby="m-plugins-installed"
        >
          <header className="m-w-head">
            <h2 id="m-plugins-installed">
              <Icon name="plug" size={18} />
              {t('meridian.installed')}
            </h2>
          </header>
          {resource.data && items.length === 0 && <p className="m-empty">{t('plugins.empty')}</p>}
          <ul className="m-list">
            {items.map((entry) => (
              <Installed
                key={entry.slug}
                item={entry}
                plugins={plugins}
                chosen={entry.slug === selected}
                open={() => open(entry.slug)}
              />
            ))}
          </ul>
        </section>
        {waiting && <Requests plugins={plugins} />}
        {item && <Details key={item.slug} item={item} plugins={plugins} close={() => select('')} />}
        {resource.data && (
          <Directory
            heading={directory}
            inventory={items}
            hostAPI={resource.data.host_api_version}
            catalog={resource.data.catalog}
          />
        )}
        <Deliveries csrf={csrf} plugins={plugins.deliveryPlugins} />
      </div>
    </div>
  );
}

function Installed({
  item,
  plugins,
  chosen,
  open,
}: {
  item: PluginItem;
  plugins: PluginsState;
  chosen: boolean;
  open: () => void;
}) {
  const { t } = useI18n();
  const { busy, act, startReview } = plugins;
  const name = item.name || item.slug;
  return (
    <li data-selected={chosen || undefined}>
      <span className="m-ico" data-tone={stateTone(item)}>
        <Icon name="plug" size={16} />
      </span>
      <div>
        <strong>
          <bdi>{name}</bdi> <MChip tone={stateTone(item)}>{t(inventoryState(item))}</MChip>
        </strong>
        <small>
          {item.version && <bdi>{item.version}</bdi>}
          {item.version && ' · '}
          <bdi>{item.slug}</bdi>
          {item.enabled !== undefined && item.row_version
            ? ' · ' +
              t(
                item.enabled
                  ? item.running
                    ? 'plugins.running'
                    : 'plugins.stopped'
                  : 'plugins.disabled',
              )
            : ''}
        </small>
      </div>
      <span className="m-row-actions">
        <MButton size="sm" aria-label={t('pluginDirectory.manageNamed', { name })} onClick={open}>
          {t('meridian.manage')}
        </MButton>
        {item.state === 'available' && (
          <MButton size="sm" tone="primary" disabled={!!busy} onClick={() => act(item, 'install')}>
            {t('plugins.install')}
          </MButton>
        )}
        {item.state !== 'available' && item.state !== 'invalid' && (
          <MSwitch
            checked={!!item.enabled}
            disabled={!!busy || (!item.enabled && item.state !== 'installed')}
            label={t('meridian.enablePlugin', { name })}
            onChange={() => {
              if (item.enabled) {
                open();
                startReview(item.slug, 'disable');
              } else {
                void act(item, 'enable');
              }
            }}
          />
        )}
      </span>
    </li>
  );
}

function Requests({ plugins }: { plugins: PluginsState }) {
  const { t, locale } = useI18n();
  const { requests } = plugins;
  return (
    <section className="m-widget" data-size="narrow" aria-labelledby="m-plugin-requests">
      <header className="m-w-head">
        <h2 id="m-plugin-requests">
          <Icon name="alert" size={18} />
          {t('pluginRequests.title')}
        </h2>
        <MButton size="sm" disabled={requests.loading} onClick={requests.retry}>
          {t('pluginRequests.refresh')}
        </MButton>
      </header>
      {requests.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      <ul className="m-list m-plugin-requests">
        {requests.data?.items.map((item) => (
          <li key={item.id}>
            <span className="m-ico" data-tone={requestTone(item)}>
              <Icon name="plug" size={16} />
            </span>
            <div>
              <strong>
                <Link
                  to={`/${locale}/admin/plugins/catalog/${item.slug}/v-${encodeURIComponent(item.version)}/${item.sha256}`}
                >
                  <bdi>
                    {item.slug} · {item.version}
                  </bdi>
                </Link>
              </strong>
              <RequestNote item={item} />
            </div>
            <span role="status">
              <MChip tone={requestTone(item)}>{t('pluginRequests.state.' + item.state)}</MChip>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function requestTone(item: InstallRequest): Tone {
  return item.state === 'installed'
    ? 'ok'
    : item.state === 'failed'
      ? 'bad'
      : item.state === 'declined'
        ? undefined
        : 'warn';
}

function RequestNote({ item }: { item: InstallRequest }) {
  const { t, locale } = useI18n();
  const staged = item.state === 'waiting' && !!item.candidate_checksum;
  const note = staged
    ? 'staged'
    : item.state === 'failed'
      ? (item.failure ?? 'installation_failed')
      : item.state;
  return (
    <>
      <small className="m-wrap">
        {t(note === 'waiting' ? 'pluginPackage.askOperator' : 'pluginRequests.next.' + note)}
      </small>
      <small>
        {t('pluginRequests.id')} <bdi>{item.id}</bdi>
      </small>
      {staged && (
        <small className="m-checksum">
          {t('pluginRequests.candidate')} <bdi dir="ltr">{item.candidate_checksum}</bdi>
        </small>
      )}
      {(staged || item.state === 'installed') && (
        <Link
          className="m-link"
          to={`/${locale}/admin/plugins#extension-${encodeURIComponent(item.slug)}`}
        >
          {t(staged ? 'pluginRequests.manageStaged' : 'pluginDirectory.manage')}
        </Link>
      )}
    </>
  );
}

function Chips({ label, values }: { label: string; values?: ReactNode[] }) {
  const { t } = useI18n();
  return (
    <>
      <dt>{label}</dt>
      <dd className="m-chips">{values?.length ? values : t('pluginReview.none')}</dd>
    </>
  );
}

function Details({
  item,
  plugins,
  close,
}: {
  item: PluginItem;
  plugins: PluginsState;
  close: () => void;
}) {
  const { t, locale } = useI18n();
  const { catalog, busy, feedback, setFeedback, review, setReview, impact, setImpact } = plugins;
  const { act, startReview, resource } = plugins;
  const activeReview = review?.slug === item.slug ? review : undefined;
  const message = feedback?.slug === item.slug ? feedback.label : undefined;
  const manifest = item.next_manifest || item.manifest;
  const approved = item.manifest;
  const contributions = catalog.filter((entry) => entry.extension === item.slug);
  const settings = contributions.find((entry) => entry.kind === 'settings');
  const sectionID = 'extension-' + item.slug;
  const configuration = approved && !!(approved.settings?.length || approved.secrets?.length);
  const pages = approved?.contributions?.some((c) => c.kind === 'builder_block');
  const workspace = item.running && approved?.workspace;
  const events = !!approved?.events?.length;
  const jobs = (item.manifest || item.next_manifest)?.jobs;
  const root = `/${locale}/admin/plugins`;
  return (
    <section className="m-widget m-plugin-details" aria-labelledby={sectionID + '-title'}>
      <header className="m-w-head">
        <h2 id={sectionID + '-title'}>
          <Icon name="plug" size={18} />
          <span id={sectionID} tabIndex={-1}>
            <bdi>{item.name || item.slug}</bdi>
          </span>
          {item.version && <MChip>{item.version}</MChip>}
          <MChip tone={stateTone(item)}>{t(inventoryState(item))}</MChip>
        </h2>
        <MButton size="sm" tone="quiet" onClick={close}>
          {t('meridian.closeDetails')}
        </MButton>
      </header>
      <div className="m-w-body m-plugin-body">
        {message && (
          <p
            className="m-notice"
            role="status"
            data-tone={message === 'plugins.saved' ? 'ok' : 'warn'}
          >
            {t(activeReview && message === 'plugins.conflict' ? 'pluginReview.stale' : message)}
          </p>
        )}
        {item.added_capabilities && item.added_capabilities.length > 0 && (
          <p className="m-notice" data-tone="warn" role="alert">
            {t('plugins.addedCapabilities')}:{' '}
            {item.added_capabilities.map((capability) => (
              <MChip key={capability} tone="warn">
                {capability}
              </MChip>
            ))}
          </p>
        )}
        {activeReview ? (
          <Review
            key={activeReview.action}
            slug={item.slug}
            action={activeReview.action}
            busy={!!busy}
            stale={message === 'plugins.conflict'}
            onRefresh={() => setFeedback(undefined)}
            onCancel={() => {
              setReview(undefined);
              setFeedback(undefined);
              document.getElementById(sectionID)?.focus();
            }}
            onApply={(binding) => act(item, activeReview.action, binding)}
          />
        ) : (
          <div className="m-row-actions">
            {workspace && (
              <Link
                className="m-btn m-btn-sm m-btn-primary"
                to={`${root}/local/${encodeURIComponent(item.slug)}/workspace`}
              >
                {t('pluginWorkspace.open')}
              </Link>
            )}
            {(item.state === 'available' || item.state === 'changed') && (
              <MButton
                size="sm"
                tone="primary"
                disabled={!!busy}
                onClick={() =>
                  item.state === 'available'
                    ? act(item, 'install')
                    : startReview(item.slug, 'install')
                }
              >
                {t(item.state === 'available' ? 'plugins.install' : 'pluginReview.update')}
              </MButton>
            )}
            {item.state !== 'available' && item.state !== 'invalid' && (
              <>
                <MButton
                  size="sm"
                  disabled={!!busy || (!item.enabled && item.state !== 'installed')}
                  onClick={() =>
                    item.enabled ? startReview(item.slug, 'disable') : act(item, 'enable')
                  }
                >
                  {t(item.enabled ? 'plugins.reviewDisable' : 'plugins.enable')}
                </MButton>
                <MButton
                  size="sm"
                  tone="danger"
                  disabled={!!busy}
                  onClick={() => startReview(item.slug, 'remove')}
                >
                  {t('pluginReview.remove')}
                </MButton>
              </>
            )}
            {events && (
              <Link className="m-btn m-btn-sm" to={pluginDeliveryLink(locale, item.slug)}>
                {t('plugins.deliveries')}
              </Link>
            )}
            {(pages || (!item.enabled && item.state !== 'available')) && impact !== item.slug && (
              <MButton size="sm" tone="quiet" onClick={() => setImpact(item.slug)}>
                {t('plugins.affectedPages')}
              </MButton>
            )}
          </div>
        )}
        <dl className="m-facts m-plugin-facts">
          <dt>{t('meridian.key')}</dt>
          <dd>
            <bdi dir="ltr">{item.slug}</bdi>
          </dd>
          <dt>{t('meridian.status')}</dt>
          <dd>
            {t('plugins.state.' + item.state)}
            {item.enabled !== undefined && item.row_version
              ? ' · ' + t(item.enabled ? 'plugins.enabled' : 'plugins.disabled')
              : ''}
          </dd>
          {item.api_version ? (
            <>
              <dt>{t('plugins.hostAPI')}</dt>
              <dd>{item.api_version}</dd>
            </>
          ) : null}
          {item.candidate_checksum && (
            <>
              <dt>{t('pluginRequests.candidate')}</dt>
              <dd className="m-checksum">
                <bdi dir="ltr">{item.candidate_checksum}</bdi>
              </dd>
            </>
          )}
          <Chips
            label={t('plugins.capabilities')}
            values={item.capabilities?.map((capability) => (
              <MChip key={capability}>{capability}</MChip>
            ))}
          />
          {manifest?.mcp_tools?.length ? (
            <Chips
              label={t('plugins.mcpTools')}
              values={manifest.mcp_tools.map((tool) => (
                <MChip key={tool.name}>
                  {item.slug}__{tool.name}
                </MChip>
              ))}
            />
          ) : null}
          {manifest?.events?.length ? (
            <Chips
              label={t('plugins.eventSubscriptions')}
              values={manifest.events.map((event) => (
                <MChip key={event.name}>
                  <bdi>
                    {event.name} v{event.version}
                  </bdi>
                </MChip>
              ))}
            />
          ) : null}
          {manifest?.https_hosts?.length ? (
            <Chips
              label={t('plugins.httpsHosts')}
              values={manifest.https_hosts.map((host) => (
                <MChip key={host}>{host}</MChip>
              ))}
            />
          ) : null}
        </dl>
        {manifest?.contributions?.length ? (
          <Block title={t('plugins.contributions')}>
            <ul className="m-list m-list-compact">
              {manifest.contributions.map((c) => (
                <li key={c.kind + '.' + c.key}>
                  <span className="m-ico">
                    <Icon name="layout" size={16} />
                  </span>
                  <div>
                    <strong>
                      <bdi>{localizedContribution(c.label, locale)}</bdi>
                    </strong>
                    <small>
                      <bdi>
                        {item.slug}.{c.key} · v{c.version}
                      </bdi>
                    </small>
                  </div>
                  <MChip>{t('plugins.kind.' + c.kind)}</MChip>
                </li>
              ))}
            </ul>
          </Block>
        ) : null}
        {contributions
          .filter((c) => c.kind === 'widget' && c.text)
          .map((c) => (
            <Block key={c.key} title={localizedContribution(c.label, locale)}>
              {c.text && <p dir="auto">{localizedContribution(c.text, locale)}</p>}
            </Block>
          ))}
        {approved?.routes?.length || approved?.hooks?.length ? (
          <Block title={t('plugins.integrationDetails')}>
            <ul className="m-code-list">
              {approved.routes?.map((route) => (
                <li key={route.method + ':' + route.path + ':' + !!route.public}>
                  <code dir="ltr">
                    {route.method} {route.public ? '/plugins/' : '/api/v1/plugins/'}
                    {item.slug}
                    {route.path}
                  </code>
                  <MChip tone={route.public ? 'warn' : undefined}>
                    {t(route.public ? 'plugins.routePublic' : 'plugins.routePrivate')}
                  </MChip>
                </li>
              ))}
              {approved.hooks?.map((hook) => (
                <li key={hook.name + ':' + hook.version}>
                  <code dir="ltr">
                    {hook.name} v{hook.version}
                  </code>
                  <MChip>{t('plugins.hook')}</MChip>
                </li>
              ))}
            </ul>
          </Block>
        ) : null}
        {jobs?.length ? (
          <Block title={t('plugins.jobs')}>
            <ul className="m-list m-list-compact">
              {jobs.map((job) => {
                const status = item.job_status?.find((entry) => entry.name === job.name);
                return (
                  <li key={job.name}>
                    <span
                      className="m-ico"
                      data-tone={status?.consecutive_failures ? 'bad' : undefined}
                    >
                      <Icon name="calendar" size={16} />
                    </span>
                    <div>
                      <strong>
                        <bdi>{job.name}</bdi>
                      </strong>
                      <small>
                        {status?.next_run_at && (
                          <time dateTime={status.next_run_at}>
                            {new Date(status.next_run_at).toLocaleString(locale)}
                          </time>
                        )}
                        {status &&
                          status.consecutive_failures > 0 &&
                          ' · ' + t('plugins.job.failures', { n: status.consecutive_failures })}
                      </small>
                    </div>
                    {status && <MChip>{t('plugins.job.' + status.state)}</MChip>}
                  </li>
                );
              })}
            </ul>
          </Block>
        ) : null}
        {configuration && (
          <div id={sectionID + ':settings'} tabIndex={-1} className="m-plugin-block">
            <h3 dir="auto">
              {settings ? localizedContribution(settings.label, locale) : t('plugins.settings')}
            </h3>
            <PluginSettings slug={item.slug} manifest={approved} onUpdate={resource.retry} />
          </div>
        )}
        {impact === item.slug && !activeReview && <Impact slug={item.slug} />}
        {item.reason && <p className="m-muted-line">{item.reason}</p>}
      </div>
    </section>
  );
}

function Block({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="m-plugin-block">
      <h3 dir="auto">{title}</h3>
      {children}
    </div>
  );
}

function Review({
  slug,
  action,
  busy,
  stale,
  onRefresh,
  onCancel,
  onApply,
}: {
  slug: string;
  action: ChangeAction;
  busy: boolean;
  stale: boolean;
  onRefresh: () => void;
  onCancel: () => void;
  onApply: (binding: ReviewBinding) => void;
}) {
  const { t } = useI18n();
  const resource = useResource<ReviewData>(`/api/v1/plugin-change-review/${slug}?action=${action}`);
  const heading = useRef<HTMLHeadingElement>(null);
  const data = resource.data;
  const labels = actionLabels[action];
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <section className="m-plugin-review" aria-labelledby={`m-plugin-change-${slug}`}>
      <h3 id={`m-plugin-change-${slug}`} tabIndex={-1} ref={heading}>
        <Icon name="shield" size={18} />
        {t(labels.review)}
      </h3>
      {resource.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      {data && (
        <>
          <div className="m-plugin-versions">
            <Version
              heading="pluginReview.current"
              manifest={data.current}
              checksum={data.current_checksum}
              applied={data.applied_migrations}
            />
            {data.candidate && (
              <Version
                heading="pluginReview.candidate"
                manifest={data.candidate}
                checksum={data.candidate_checksum}
                applied={data.migration_conflict ? undefined : data.applied_migrations}
              />
            )}
          </div>
          <Impact slug={slug} />
          {data.settings_revisions.length > 0 && (
            <Block title={t('pluginReview.settingsRevisions')}>
              <p className="m-chips">
                {data.settings_revisions.map((version) => (
                  <MChip key={version}>{version}</MChip>
                ))}
              </p>
            </Block>
          )}
          <Block title={t('pluginReview.recovery')}>
            <p>{t('pluginReview.recovery.' + action)}</p>
            {(data.migration_conflict || data.requires_backup) && (
              <p className="m-notice" data-tone="warn">
                {t(
                  data.migration_conflict
                    ? 'pluginReview.migrationConflict'
                    : 'pluginReview.backupRequired',
                )}
              </p>
            )}
          </Block>
        </>
      )}
      <div className="m-row-actions">
        {stale ? (
          <MButton
            size="sm"
            disabled={busy || resource.loading}
            onClick={() => {
              onRefresh();
              resource.retry();
            }}
          >
            {t('pluginReview.refresh')}
          </MButton>
        ) : (
          data &&
          !data.migration_conflict &&
          !data.requires_backup && (
            <MButton
              size="sm"
              tone={action === 'install' ? 'primary' : 'danger'}
              disabled={busy || resource.loading}
              onClick={() =>
                onApply({
                  install_id: data.install_id,
                  expected_version: data.expected_version,
                  candidate_checksum: data.candidate_checksum,
                })
              }
            >
              {t(labels.apply)}
            </MButton>
          )
        )}
        <MButton size="sm" tone="quiet" disabled={busy} onClick={onCancel}>
          {t('pluginReview.cancel')}
        </MButton>
      </div>
    </section>
  );
}

function Version({
  heading,
  manifest,
  checksum,
  applied,
}: {
  heading: string;
  manifest: PluginManifest;
  checksum?: string;
  applied?: number;
}) {
  const { t, locale } = useI18n();
  return (
    <div className="m-plugin-version">
      <h4>
        {t(heading)} <bdi>{manifest.version}</bdi>
      </h4>
      <p className="m-checksum">
        {t('pluginReview.checksum')} <bdi dir="ltr">{checksum}</bdi>
      </p>
      <dl className="m-facts">
        <Chips
          label={t('plugins.capabilities')}
          values={manifest.capabilities?.map((name) => (
            <MChip key={name}>{name}</MChip>
          ))}
        />
        <Chips
          label={t('plugins.httpsHosts')}
          values={manifest.https_hosts?.map((name) => (
            <MChip key={name}>{name}</MChip>
          ))}
        />
        <dt>{t('plugins.contributions')}</dt>
        <dd>
          {manifest.contributions?.length ? (
            <ul className="m-plain-list">
              {manifest.contributions.map((entry) => {
                const label = localized(entry.label, locale);
                const content = localized(entry.text, locale);
                return (
                  <li key={entry.kind + '.' + entry.key}>
                    <bdi lang={label?.language}>{label?.value}</bdi>{' '}
                    <MChip>{t('plugins.kind.' + entry.kind)}</MChip>{' '}
                    <small>
                      <bdi>
                        {entry.key} · v{entry.version} · {entry.target}
                      </bdi>
                    </small>
                    {content?.value && (
                      <p dir="auto" lang={content.language}>
                        {content.value}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            t('pluginReview.none')
          )}
        </dd>
        <dt>{t('pluginReview.migrations')}</dt>
        <dd>
          {manifest.migrations?.length ? (
            <ol className="m-plain-list">
              {manifest.migrations.map((step, index) => (
                <li key={step.name}>
                  <bdi>{step.name}</bdi>{' '}
                  {applied !== undefined && (
                    <MChip tone={index < applied ? 'ok' : 'warn'}>
                      {t(index < applied ? 'pluginReview.applied' : 'pluginReview.pending')}
                    </MChip>
                  )}
                  <small className="m-checksum">
                    <bdi dir="ltr">{step.checksum}</bdi>
                  </small>
                </li>
              ))}
            </ol>
          ) : (
            t('pluginReview.none')
          )}
        </dd>
      </dl>
    </div>
  );
}

function Impact({ slug }: { slug: string }) {
  const { locale, t } = useI18n();
  const { cursors, setCursors, cursor, resource, page, next } = usePageImpact(slug);
  return (
    <Block title={t('plugins.affectedPages')}>
      {resource.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      {page &&
        (page.items.length === 0 ? (
          <p className="m-muted-line">
            {t(page.next || cursor ? 'plugins.noPageUsesBatch' : 'plugins.noPageUses')}
          </p>
        ) : (
          <ul className="m-list m-list-compact">
            {page.items.map((item) => (
              <li key={item.key + ':' + item.locale}>
                <span className="m-lang-badge">{item.locale.toUpperCase()}</span>
                <div>
                  <strong>
                    <Link to={`/${locale}/admin/editor/${item.key}/${item.locale}`}>
                      <bdi>{item.title}</bdi>
                    </Link>
                  </strong>
                  <small>
                    {item.draft && t('plugins.pageDraft')}
                    {item.draft && item.published && ' · '}
                    {item.published && t('plugins.pagePublished')}
                  </small>
                </div>
                <a
                  className="m-btn m-btn-sm"
                  href={`/${locale}/admin/page-preview/${encodeURIComponent(item.key)}/${item.locale}/${item.preview_revision}`}
                >
                  {t('pluginReview.previewPage', { title: item.title })}
                </a>
              </li>
            ))}
          </ul>
        ))}
      {(cursors.length > 1 || next) && (
        <div className="m-row-actions">
          {cursors.length > 1 && (
            <MButton size="sm" onClick={() => setCursors(cursors.slice(0, -1))}>
              {t('plugins.previousPageUses')}
            </MButton>
          )}
          {next && (
            <MButton size="sm" onClick={() => setCursors([...cursors, next])}>
              {t('plugins.nextPageUses')}
            </MButton>
          )}
        </div>
      )}
    </Block>
  );
}

function PluginSettings({
  slug,
  manifest,
  onUpdate,
}: {
  slug: string;
  manifest: PluginManifest;
  onUpdate: () => void;
}) {
  const { t } = useI18n();
  const path = `/api/v1/plugin-configuration/${slug}`;
  const resource = useResource<Configuration>(path);
  return (
    <>
      {resource.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      {resource.data && (
        <SettingsForm
          key={resource.data.version}
          data={resource.data}
          manifest={manifest}
          path={path}
          onUpdate={() => {
            resource.retry();
            onUpdate();
          }}
        />
      )}
    </>
  );
}

function SettingsForm({
  data,
  manifest,
  path,
  onUpdate,
}: {
  data: Configuration;
  manifest: PluginManifest;
  path: string;
  onUpdate: () => void;
}) {
  const { t } = useI18n();
  const form = usePluginConfiguration({ data, path, onUpdate });
  const { values, setValues, busy, displayLabel } = form;
  return (
    <div className="m-plugin-settings">
      {!!manifest.settings?.length && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void form.save(path, { values });
          }}
        >
          <fieldset className="m-fieldset m-plugin-fields" disabled={busy}>
            {manifest.settings.map((field) =>
              field.type === 'boolean' ? (
                <div key={field.name} className="m-switch-row">
                  <strong>{displayLabel(field)}</strong>
                  <MSwitch
                    checked={values[field.name] === true}
                    label={displayLabel(field)}
                    onChange={(on) => setValues({ ...values, [field.name]: on })}
                  />
                </div>
              ) : (
                <MField key={field.name} label={displayLabel(field)}>
                  {(control) => (
                    <input
                      {...control}
                      type={field.type === 'integer' ? 'number' : 'text'}
                      value={String(values[field.name] ?? '')}
                      required={field.type === 'integer'}
                      min={field.type === 'integer' ? -2147483648 : undefined}
                      max={field.type === 'integer' ? 2147483647 : undefined}
                      maxLength={field.type === 'string' ? 1024 : undefined}
                      onChange={(event) => {
                        const input = event.currentTarget;
                        setValues({
                          ...values,
                          [field.name]:
                            field.type === 'integer' && input.value !== ''
                              ? input.valueAsNumber
                              : input.value,
                        });
                      }}
                    />
                  )}
                </MField>
              ),
            )}
            <div className="m-row-actions">
              <MButton type="submit" size="sm" tone="primary">
                {t('plugins.saveSettings')}
              </MButton>
            </div>
            {data.history.length > 0 && (
              <div className="m-plugin-restore">
                <MField label={t('plugins.settingsHistory')}>
                  {(control) => (
                    <select
                      {...control}
                      value={form.revision}
                      onChange={(event) => form.setRevision(event.target.value)}
                    >
                      <option value="">{t('plugins.selectRevision')}</option>
                      {data.history.map((version) => (
                        <option key={version}>{version}</option>
                      ))}
                    </select>
                  )}
                </MField>
                <MButton
                  size="sm"
                  disabled={!form.revision}
                  onClick={() => form.save(path, { restore_version: Number(form.revision) })}
                >
                  {t('plugins.restoreSettings')}
                </MButton>
              </div>
            )}
          </fieldset>
        </form>
      )}
      {manifest.secrets?.map((secret) => (
        <form
          key={secret.name}
          className="m-plugin-secret"
          onSubmit={(event) => form.submitSecret(secret.name, event)}
        >
          <MField label={displayLabel(secret)}>
            {(control) => (
              <input
                {...control}
                name="secret"
                type="password"
                maxLength={4096}
                autoComplete="new-password"
                required
              />
            )}
          </MField>
          <div className="m-row-actions">
            <MButton type="submit" size="sm" disabled={busy}>
              {t('plugins.saveSecret')}
            </MButton>
            {data.secrets[secret.name] && (
              <MButton
                size="sm"
                tone="quiet"
                disabled={busy}
                onClick={() => form.save(`${path}/secrets/${secret.name}`, { value: null })}
              >
                {t('plugins.removeSecret')}
              </MButton>
            )}
          </div>
        </form>
      ))}
      {form.error && (
        <p className="m-field-error" role="alert">
          {t(form.error)}
        </p>
      )}
    </div>
  );
}

function Directory({
  heading,
  ...props
}: Parameters<typeof useDirectory>[0] & { heading: RefObject<HTMLHeadingElement | null> }) {
  const { t, locale } = useI18n();
  const { catalog } = props;
  const directory = useDirectory(props);
  const { entries } = directory;
  return (
    <section className="m-widget" id="plugin-directory" aria-labelledby="m-plugin-directory">
      <header className="m-w-head">
        <h2 id="m-plugin-directory" tabIndex={-1} ref={heading}>
          <Icon name="search" size={18} />
          {t('pluginDirectory.title')}
        </h2>
        <small className="m-muted-line" role="status">
          {entries.length
            ? t('pluginDirectory.results', { n: entries.length })
            : t('pluginDirectory.noResults')}
        </small>
      </header>
      <div className="m-toolbar">
        <label className="m-search-field">
          <Icon name="search" size={16} />
          <input
            type="search"
            aria-label={t('pluginDirectory.search')}
            placeholder={t('pluginDirectory.search')}
            value={directory.query}
            maxLength={160}
            onChange={(event) => directory.setQuery(event.target.value)}
          />
        </label>
        <label className="m-check-row">
          <input
            type="checkbox"
            checked={directory.compatibleOnly}
            onChange={(event) => directory.setCompatibleOnly(event.target.checked)}
          />
          <span>{t('pluginDirectory.compatibleOnly')}</span>
        </label>
        <span className="m-plugin-catalog">
          {catalog.state === 'verified' ? (
            <MChip tone="ok">
              {t('pluginDirectory.verified')} <bdi>{catalog.key_id}</bdi>
            </MChip>
          ) : catalog.state === 'unconfigured' ? (
            <small className="m-muted-line">{t('pluginDirectory.catalog.' + catalog.state)}</small>
          ) : (
            <MChip tone="warn">{t('pluginDirectory.catalog.' + catalog.state)}</MChip>
          )}
        </span>
      </div>
      <ul className="m-list">
        {entries.map((entry) => (
          <li key={entry.key}>
            <span className="m-ico" data-tone={entry.compatible ? 'accent' : undefined}>
              <Icon name="plug" size={16} />
            </span>
            <div>
              <strong>
                <bdi lang={entry.title.language}>{entry.title.value}</bdi>{' '}
                <MChip tone={entry.compatible ? undefined : 'warn'}>{t(entry.status)}</MChip>
              </strong>
              <small>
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
                ) : null}{' '}
                · {t(entry.local ? 'pluginDirectory.local' : 'pluginDirectory.signed')}
                {entry.stagedUpdate && ' · ' + t('pluginDirectory.updateStaged')}
              </small>
              {entry.purpose?.value && (
                <small className="m-wrap" dir="auto" lang={entry.purpose.language}>
                  {entry.purpose.value}
                </small>
              )}
              {entry.categories?.value && (
                <small dir="auto" lang={entry.categories.language}>
                  {entry.categories.value.join(' · ')}
                </small>
              )}
            </div>
            <span className="m-row-actions">
              <Link
                className="m-btn m-btn-sm"
                to={`/${locale}/admin/plugins/${entry.detailsPath}`}
                aria-label={t('pluginPackage.detailsNamed', {
                  name: entry.title.value || entry.id,
                })}
              >
                {t('pluginPackage.details')}
              </Link>
              {entry.local && (
                <Link
                  className="m-btn m-btn-sm"
                  to={{ hash: '#extension-' + entry.id }}
                  aria-label={t('pluginDirectory.manageNamed', {
                    name: entry.title.value || entry.id,
                  })}
                >
                  {t('pluginDirectory.manage')}
                </Link>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const deliveryTones: Record<Delivery['state'], Tone> = {
  pending: 'info',
  running: 'info',
  succeeded: 'ok',
  failed: 'bad',
  paused: 'warn',
};

function Deliveries({
  csrf,
  plugins,
}: {
  csrf: string;
  plugins: { slug: string; name?: string }[];
}) {
  const { t } = useI18n();
  const { hash } = useLocation();
  const [params, setParams] = useSearchParams();
  const plugin = params.get('plugin') ?? '';
  const heading = useRef<HTMLHeadingElement>(null);
  const options = useDeliveryOptions(plugins, plugin);
  useEffect(() => {
    if (hash === '#plugin-deliveries') {
      heading.current?.focus();
    }
  }, [hash]);
  return (
    <section className="m-widget" id="plugin-deliveries" aria-labelledby="m-plugin-deliveries">
      <header className="m-w-head">
        <h2 id="m-plugin-deliveries" tabIndex={-1} ref={heading}>
          <Icon name="share" size={18} />
          {t('plugins.deliveries')}
        </h2>
        <select
          className="m-toolbar-select"
          aria-label={t('plugins.deliveries.subscriber')}
          value={plugin}
          onChange={(event) => {
            const next = new URLSearchParams(params);
            if (event.target.value) {
              next.set('plugin', event.target.value);
            } else {
              next.delete('plugin');
            }
            setParams(next);
          }}
        >
          <option value="">{t('owner.all')}</option>
          {[...options].map(([slug, name]) => (
            <option key={slug} value={slug} dir="auto">
              {name}
            </option>
          ))}
        </select>
      </header>
      <DeliveryTable key={plugin} csrf={csrf} plugin={plugin} />
    </section>
  );
}

function DeliveryTable({ csrf, plugin }: { csrf: string; plugin: string }) {
  const { t, locale } = useI18n();
  const { cursors, setCursors, retrying, notice, resource, next, retry } = useDeliveryHistory(
    csrf,
    plugin,
  );
  const when = (value: string) => new Date(value).toLocaleString(locale);
  const items = resource.data?.items ?? [];
  return (
    <>
      {resource.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      {notice && (
        <p
          className="m-notice"
          role="status"
          data-tone={notice === 'plugins.failed' ? 'bad' : 'ok'}
        >
          {t(notice)}
        </p>
      )}
      {resource.data && !items.length && <p className="m-empty">{t('plugins.deliveries.empty')}</p>}
      {items.length > 0 && (
        <div className="m-table-wrap">
          <table className="m-table">
            <thead>
              <tr>
                <th scope="col">{t('meridian.event')}</th>
                <th scope="col">{t('meridian.plugin')}</th>
                <th scope="col">{t('meridian.result')}</th>
                <th scope="col">{t('meridian.attempts')}</th>
                <th scope="col">{t('meridian.when')}</th>
                <th scope="col">
                  <span className="m-sr-only">{t('meridian.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <code dir="ltr">{item.event}</code>
                    {item.last_error && (
                      <small className="m-cell-note">
                        {t('plugins.deliveries.error.' + item.last_error)}
                      </small>
                    )}
                    {item.next_attempt && (
                      <small className="m-cell-note">
                        {t('plugins.deliveries.nextAttempt')}{' '}
                        <time dateTime={item.next_attempt}>{when(item.next_attempt)}</time>
                      </small>
                    )}
                  </td>
                  <td>
                    <bdi>{item.plugin}</bdi>
                  </td>
                  <td>
                    <MChip tone={deliveryTones[item.state]}>
                      {t('plugins.deliveries.' + item.state)}
                    </MChip>
                  </td>
                  <td>{item.attempts}</td>
                  <td>
                    <time dateTime={item.updated_at}>{when(item.updated_at)}</time>
                  </td>
                  <td>
                    {item.can_retry && (
                      <MButton size="sm" disabled={!!retrying} onClick={() => void retry(item)}>
                        {t('plugins.deliveries.retry')}
                      </MButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="m-table-foot">
        <MButton size="sm" tone="quiet" disabled={resource.loading} onClick={resource.retry}>
          {t('plugins.deliveries.refresh')}
        </MButton>
        {cursors.length > 1 && (
          <MButton size="sm" onClick={() => setCursors(cursors.slice(0, -1))}>
            {t('plugins.deliveries.previous')}
          </MButton>
        )}
        {next && (
          <MButton size="sm" onClick={() => setCursors([...cursors, next])}>
            {t('plugins.deliveries.more')}
          </MButton>
        )}
      </div>
    </>
  );
}
