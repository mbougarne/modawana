import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Tag, useI18n } from '@ui';
import { call, requestErrorKey } from '../auth/api';
import type { Resource } from '../../pages/public/api';
import './plugin-install-requests.css';

export type InstallRequest = {
  id: string;
  slug: string;
  version: string;
  sha256: string;
  state: 'waiting' | 'failed' | 'declined' | 'installed';
  failure?: 'review_required' | 'installation_failed';
  candidate_checksum?: string;
};

function RequestStatus({ item }: { item: InstallRequest }) {
  const { t, locale } = useI18n();
  const staged = item.state === 'waiting' && !!item.candidate_checksum;
  const note = staged
    ? 'staged'
    : item.state === 'failed'
      ? (item.failure ?? 'installation_failed')
      : item.state;
  const manage = staged || item.state === 'installed';
  return (
    <div className="plugin-install-request-status">
      <div className="plugin-install-request-label">
        <span role="status">
          <Tag>{t('pluginRequests.state.' + item.state)}</Tag>
        </span>
        <span className="vb-meta">
          {t('pluginRequests.id')} <bdi>{item.id}</bdi>
        </span>
      </div>
      <p>{t(note === 'waiting' ? 'pluginPackage.askOperator' : 'pluginRequests.next.' + note)}</p>
      {staged && (
        <p className="vb-meta">
          {t('pluginRequests.candidate')} <bdi>{item.candidate_checksum}</bdi>
        </p>
      )}
      {manage && (
        <Link
          className="vb-link"
          to={`/${locale}/admin/plugins#extension-${encodeURIComponent(item.slug)}`}
        >
          {t(staged ? 'pluginRequests.manageStaged' : 'pluginDirectory.manage')}
        </Link>
      )}
    </div>
  );
}

export function PackageInstallRequest({
  initial,
  path,
  csrf,
  onRefresh,
}: {
  initial?: InstallRequest;
  path: string;
  csrf: string;
  onRefresh: () => void;
}) {
  const { t } = useI18n();
  const [submitted, setSubmitted] = useState<InstallRequest>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = initial ?? submitted;

  async function submit() {
    setBusy(true);
    setError('');
    try {
      setSubmitted(await call<InstallRequest>(path + '/request', 'POST', {}, csrf));
    } catch (error) {
      setError(requestErrorKey(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="plugin-package-next">
      <h3>{t('pluginRequests.heading')}</h3>
      {request ? (
        <>
          <RequestStatus item={request} />
          <div>
            <Button size="sm" variant="quiet" onClick={onRefresh}>
              {t('pluginRequests.refresh')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p>{t('pluginRequests.help')}</p>
          <div>
            <Button variant="primary" disabled={busy} onClick={() => void submit()}>
              {t('pluginRequests.request')}
            </Button>
          </div>
        </>
      )}
      {error && <p role="alert">{t(error)}</p>}
    </div>
  );
}

export function PluginInstallRequests({
  resource,
}: {
  resource: Resource<{ items: InstallRequest[] }>;
}) {
  const { t, locale } = useI18n();
  if (!resource.error && !resource.data?.items.length) {
    return null;
  }
  return (
    <section
      className="owner-panel plugin-install-requests"
      aria-labelledby="plugin-install-requests-title"
    >
      <div className="plugin-install-request-label">
        <h2 id="plugin-install-requests-title">{t('pluginRequests.title')}</h2>
        <Button size="sm" variant="quiet" disabled={resource.loading} onClick={resource.retry}>
          {t('pluginRequests.refresh')}
        </Button>
      </div>
      {resource.error && <p role="alert">{t('public.error')}</p>}
      {resource.data && (
        <ul className="plugin-install-request-list">
          {resource.data.items.map((item) => (
            <li key={item.id}>
              <Link
                className="vb-link"
                to={`/${locale}/admin/plugins/catalog/${item.slug}/v-${encodeURIComponent(item.version)}/${item.sha256}`}
              >
                <bdi>
                  {item.slug} · {item.version}
                </bdi>
              </Link>
              <RequestStatus item={item} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
