import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Button, Field, Tag, useI18n } from '@ui';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { call } from '../auth/api';

export type Delivery = {
  id: string;
  plugin: string;
  event: string;
  state: 'pending' | 'running' | 'succeeded' | 'failed' | 'paused';
  attempts: number;
  updated_at: string;
  next_attempt?: string;
  last_error?: string;
  can_retry: boolean;
};

export function PluginDeliveries({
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
    <section
      id="plugin-deliveries"
      className="owner-panel owner-form"
      aria-labelledby="plugin-delivery-heading"
    >
      <h2 id="plugin-delivery-heading" tabIndex={-1} ref={heading}>
        {t('plugins.deliveries')}
      </h2>
      <div className="plugin-delivery-filter">
        <Field label={t('plugins.deliveries.subscriber')}>
          <select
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
        </Field>
      </div>
      <PluginDeliveryHistory key={plugin} csrf={csrf} plugin={plugin} />
    </section>
  );
}

/** One page of plugin and built-in deliveries with paging and retry. */
export function useDeliveryHistory(csrf: string, plugin: string) {
  const [cursors, setCursors] = useState(['']);
  const [retrying, setRetrying] = useState('');
  const [notice, setNotice] = useState('');
  const cursor = cursors[cursors.length - 1];
  const resource = useResource<{ items: Delivery[]; next?: string }>(
    '/api/v1/plugin-deliveries?' + new URLSearchParams({ cursor, ...(plugin && { plugin }) }),
  );
  const next = resource.data?.next;

  async function retry(item: Delivery) {
    setRetrying(item.id);
    setNotice('');
    try {
      await call('/plugin-deliveries/' + item.id + '/retry', 'POST', undefined, csrf);
      setNotice('plugins.deliveries.requeued');
      setCursors(['']);
    } catch {
      setNotice('plugins.failed');
    } finally {
      setRetrying('');
      resource.retry();
    }
  }
  return { cursors, setCursors, retrying, notice, resource, next, retry };
}

/** The subscribers a delivery filter offers: built-in workflows and plugins with events. */
export function useDeliveryOptions(plugins: { slug: string; name?: string }[], plugin: string) {
  const { t } = useI18n();
  const options = new Map([
    ['forms', t('owner.forms')],
    ['social', t('owner.social')],
    ['store', t('owner.store')],
    ...plugins.map(({ slug, name }) => [slug, name || slug] as const),
  ]);
  if (plugin && !options.has(plugin)) {
    options.set(plugin, plugin);
  }
  return options;
}

function PluginDeliveryHistory({ csrf, plugin }: { csrf: string; plugin: string }) {
  const { locale, t } = useI18n();
  const { cursors, setCursors, retrying, notice, resource, next, retry } = useDeliveryHistory(
    csrf,
    plugin,
  );
  const date = (value: string) => new Date(value).toLocaleString(locale);
  return (
    <>
      <div className="owner-fields">
        <Button variant="quiet" onClick={resource.retry} disabled={resource.loading}>
          {t('plugins.deliveries.refresh')}
        </Button>
      </div>
      <ResourceState resource={resource} />
      {notice && <p role="status">{t(notice)}</p>}
      {resource.data?.items.length === 0 && <p>{t('plugins.deliveries.empty')}</p>}
      {resource.data?.items.map((item) => (
        <section key={item.id}>
          <h3>
            <bdi>{item.plugin}</bdi> · <bdi>{item.event}</bdi>
          </h3>
          <p>
            <Tag>{t('plugins.deliveries.' + item.state)}</Tag>{' '}
            {t('plugins.deliveries.attempts', { n: item.attempts })}{' '}
            <time dateTime={item.updated_at}>{date(item.updated_at)}</time>
          </p>
          <p className="vb-meta">
            <bdi>{item.id}</bdi>
          </p>
          {item.next_attempt && (
            <p>
              {t('plugins.deliveries.nextAttempt')}{' '}
              <time dateTime={item.next_attempt}>{date(item.next_attempt)}</time>
            </p>
          )}
          {item.last_error && <p>{t('plugins.deliveries.error.' + item.last_error)}</p>}
          {item.can_retry && (
            <Button variant="quiet" onClick={() => void retry(item)} disabled={!!retrying}>
              {t('plugins.deliveries.retry')}
            </Button>
          )}
        </section>
      ))}
      <div className="owner-fields">
        {cursors.length > 1 && (
          <Button variant="quiet" onClick={() => setCursors(cursors.slice(0, -1))}>
            {t('plugins.deliveries.previous')}
          </Button>
        )}
        {next && (
          <Button variant="quiet" onClick={() => setCursors([...cursors, next])}>
            {t('plugins.deliveries.more')}
          </Button>
        )}
      </div>
    </>
  );
}
