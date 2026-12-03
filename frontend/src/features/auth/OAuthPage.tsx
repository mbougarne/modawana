import { useState } from 'react';
import { Button, Field, useI18n } from '@ui';
import { call, requestErrorKey, type State } from './api';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { PublishingAccessDetails, type PublisherToken } from './PublishingAccess';
import styles from './auth.module.css';

export function OAuthPage() {
  const { t, locale } = useI18n();
  const id = new URLSearchParams(window.location.search).get('id') || '';
  const request = useResource<{ redirect_uri: string; maximum_expires_at: string }>(
    '/api/v1/security/oauth?id=' + encodeURIComponent(id),
  );
  const tokens = useResource<PublisherToken[]>(
    `/api/v1/security/publisher-tokens?locale=${locale}`,
  );
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const token = tokens.data?.find((item) => item.id === selected);
  async function decide(approve: boolean) {
    setBusy(true);
    setError('');
    try {
      const session = await call<State>('/session');
      const result = await call<{ redirect: string }>(
        '/security/oauth',
        'POST',
        { id, token_id: selected, approve },
        session.csrf,
      );
      const target = new URL(result.redirect);
      if (
        target.origin !== 'https://chatgpt.com' ||
        !/^\/(connector_platform_oauth_redirect|connector\/oauth\/[A-Za-z0-9_-]+)$/.test(
          target.pathname,
        )
      ) {
        throw new Error();
      }
      window.location.assign(target.href);
    } catch (failure) {
      setError(requestErrorKey(failure));
      setBusy(false);
    }
  }
  return (
    <main className={`${styles.main} ${styles.consent}`}>
      <h1>{t('oauth.title')}</h1>
      <p>{t('oauth.help')}</p>
      <a href={`/${locale}/admin/security`}>{t('publisher.title')}</a>
      <ResourceState resource={request} />
      <ResourceState resource={tokens} />
      {error && <p role="alert">{t(error)}</p>}
      {request.data && tokens.data && (
        <section className={styles.panel}>
          <dl className={styles.accessDetails}>
            <div>
              <dt>{t('oauth.destination')}</dt>
              <dd>
                <bdi>{request.data.redirect_uri}</bdi>
              </dd>
            </div>
          </dl>
          <Field label={t('oauth.parentToken')}>
            <select
              value={selected}
              disabled={busy}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">{t('oauth.choose')}</option>
              {tokens.data.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </Field>
          {token && (
            <PublishingAccessDetails
              access={token}
              expires={
                token.expires_at < request.data.maximum_expires_at
                  ? token.expires_at
                  : request.data.maximum_expires_at
              }
            />
          )}
          <p>{t('oauth.revoke')}</p>
          <div className={styles.actions}>
            <Button disabled={busy || !token} onClick={() => void decide(true)}>
              {t('oauth.allow')}
            </Button>
            <Button disabled={busy} onClick={() => void decide(false)}>
              {t('oauth.deny')}
            </Button>
          </div>
        </section>
      )}
    </main>
  );
}
