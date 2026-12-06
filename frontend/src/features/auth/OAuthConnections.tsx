import { useState } from 'react';
import { Button, useI18n } from '@ui';
import { call, requestErrorKey } from './api';
import type { Resource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { PublishingAccessDetails, type PublishingAccess } from './PublishingAccess';
import styles from './auth.module.css';

export type OAuthConnection = PublishingAccess & {
  id: string;
  label: string;
  expires_at: string;
  token_expires_at: string;
  redirect_uri: string;
};

/** Disconnects an OAuth publishing connection. */
export function useOAuthRevoke(csrf: string, onChange: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function revoke(id: string) {
    setBusy(true);
    setError('');
    try {
      await call('/security/oauth', 'DELETE', { id }, csrf);
      onChange();
    } catch (failure) {
      setError(requestErrorKey(failure));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, revoke };
}

export function OAuthConnections({
  csrf,
  resource,
  onChange,
}: {
  csrf: string;
  resource: Resource<OAuthConnection[]>;
  onChange: () => void;
}) {
  const { t, date } = useI18n();
  const { busy, error, revoke } = useOAuthRevoke(csrf, onChange);
  return (
    <section className={styles.panel}>
      <h2>{t('oauth.connections')}</h2>
      <ResourceState resource={resource} />
      {error && <p role="alert">{t(error)}</p>}
      {resource.data?.length === 0 && <p>{t('oauth.none')}</p>}
      <ul className={styles.list}>
        {resource.data?.map((grant) => (
          <li key={grant.id} className={styles.item}>
            <h3>{t('oauth.mcpConnection')}</h3>
            <dl className={styles.accessDetails}>
              <div>
                <dt>{t('oauth.parentToken')}</dt>
                <dd>
                  <bdi>{grant.label}</bdi>
                </dd>
              </div>
              <div>
                <dt>{t('oauth.parentExpiry')}</dt>
                <dd>{date(grant.token_expires_at, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
              </div>
              <div>
                <dt>{t('oauth.destination')}</dt>
                <dd>
                  <bdi>{grant.redirect_uri}</bdi>
                </dd>
              </div>
            </dl>
            <PublishingAccessDetails access={grant} expires={grant.expires_at} />
            <div>
              <Button disabled={busy} onClick={() => void revoke(grant.id)}>
                {t('oauth.disconnect')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
