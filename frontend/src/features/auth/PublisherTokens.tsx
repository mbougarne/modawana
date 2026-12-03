import { ValidationIssues } from '../configuration/ValidationIssues';
import { useState } from 'react';
import { Button, Field, useI18n } from '@ui';
import { call, AuthError, requestErrorKey, type FieldIssue } from './api';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { ReferencePicker } from '../owner/ReferencePicker';
import {
  PublishingAccessDetails,
  type PublishingCollection,
  type PublisherToken,
} from './PublishingAccess';
import styles from './auth.module.css';

export function PublisherTokens({ csrf }: { csrf: string }) {
  const { t, locale } = useI18n();
  const resource = useResource<PublisherToken[]>(
    `/api/v1/security/publisher-tokens?locale=${locale}`,
  );
  const [label, setLabel] = useState('');
  const [collections, setCollections] = useState<PublishingCollection[]>([]);
  const [articles, setArticles] = useState(false);
  const [days, setDays] = useState('90');
  const [scopes, setScopes] = useState(['draft']);
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    setIssues([]);
    try {
      await action();
      resource.retry();
    } catch (error) {
      setError(requestErrorKey(error));
      setIssues(error instanceof AuthError ? error.fields : []);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={styles.panel}>
      <h2>{t('publisher.title')}</h2>
      <p>{t('publisher.help')}</p>
      <ResourceState resource={resource} />
      <fieldset className={styles.form} disabled={busy}>
        <Field label={t('publisher.label')}>
          <input
            data-config-path="security.token_label"
            value={label}
            maxLength={120}
            onChange={(e) => setLabel(e.target.value)}
          />
        </Field>
        <ReferencePicker
          label={t('publisher.collections')}
          help={t('publisher.collectionHelp')}
          path="security.token_collections"
          kind="publishing_collection"
          locale={locale}
          value=""
          selectionOnly
          clearOnSelect
          excludeKeys={collections.map((collection) => collection.key)}
          disabled={busy || collections.length >= 50}
          onChange={(_, choice) => {
            if (choice) {
              setCollections((old) => [...old, choice]);
            }
          }}
        />
        {collections.length > 0 && (
          <ul className={styles.list}>
            {collections.map((collection) => (
              <li key={collection.key} className={styles.actions}>
                <bdi>{collection.title || collection.key}</bdi>
                <Button
                  type="button"
                  variant="quiet"
                  aria-label={t('publisher.removeCollection', {
                    name: collection.title || collection.key,
                  })}
                  onClick={() =>
                    setCollections((old) => old.filter((item) => item.key !== collection.key))
                  }
                >
                  {t('publisher.removeDestination')}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Field label={t('publisher.lifetime')}>
          <input
            type="number"
            min={1}
            max={365}
            step={1}
            data-config-path="security.token_days"
            value={days}
            onChange={(event) => setDays(event.target.value)}
          />
        </Field>
        <label>
          <input
            type="checkbox"
            checked={articles}
            onChange={(e) => setArticles(e.target.checked)}
          />
          {t('publisher.articles')}
        </label>
        {['draft', 'media', 'quiz', 'publish', 'plugin_tools'].map((scope) => (
          <label key={scope} className={styles.actions}>
            <input
              type="checkbox"
              checked={scopes.includes(scope)}
              onChange={(e) =>
                setScopes((old) =>
                  e.target.checked ? [...old, scope] : old.filter((s) => s !== scope),
                )
              }
            />
            {t('publisher.' + scope)}
          </label>
        ))}
        <Button
          disabled={
            !label.trim() ||
            !scopes.length ||
            !Number.isInteger(Number(days)) ||
            Number(days) < 1 ||
            Number(days) > 365 ||
            (!collections.length && !articles && scopes.some((scope) => scope !== 'plugin_tools'))
          }
          onClick={() =>
            void run(async () => {
              const result = await call<PublisherToken>(
                '/security/publisher-tokens',
                'POST',
                {
                  label,
                  scopes,
                  collections: collections.map((collection) => collection.key),
                  allow_articles: articles,
                  days: Number(days),
                },
                csrf,
              );
              setSecret(result.secret || '');
            })
          }
        >
          {t('publisher.create')}
        </Button>
      </fieldset>
      {secret && (
        <div>
          <p>{t('publisher.once')}</p>
          <Field label={t('publisher.secret')}>
            <textarea readOnly value={secret} dir="ltr" autoComplete="off" />
          </Field>
          <Button onClick={() => setSecret('')}>{t('publisher.dismiss')}</Button>
        </div>
      )}
      {issues.length ? (
        <ValidationIssues issues={issues} />
      ) : (
        error && <p role="alert">{t(error)}</p>
      )}
      <ul className={styles.list}>
        {resource.data?.map((token) => (
          <li key={token.id} className={styles.item}>
            <div>
              <h3>
                <bdi>{token.label}</bdi>
              </h3>
              <PublishingAccessDetails access={token} expires={token.expires_at} />
              {token.active_connections > 0 && (
                <p>{t('publisher.connectedCount', { n: token.active_connections })}</p>
              )}
            </div>
            <Button
              disabled={busy}
              onClick={() => {
                const next = window.prompt(t('publisher.label'), token.label);
                if (next?.trim()) {
                  void run(async () => {
                    await call(
                      '/security/publisher-tokens',
                      'PATCH',
                      { id: token.id, label: next },
                      csrf,
                    );
                  });
                }
              }}
            >
              {t('publisher.rename')}
            </Button>
            <Button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await call('/security/publisher-tokens', 'DELETE', { id: token.id }, csrf);
                })
              }
            >
              {t('publisher.revoke')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}
