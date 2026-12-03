import { useI18n } from '@ui';
import styles from './auth.module.css';

export type PublishingCollection = { key: string; title: string; locale?: string };

export type PublishingAccess = {
  scopes: string[];
  collection_destinations: PublishingCollection[];
  allow_articles: boolean;
};

export type PublisherToken = PublishingAccess & {
  id: string;
  label: string;
  expires_at: string;
  active_connections: number;
  secret?: string;
};

export function PublishingAccessDetails({
  access,
  expires,
}: {
  access: PublishingAccess;
  expires: string;
}) {
  const { t, date } = useI18n();
  return (
    <dl className={styles.accessDetails}>
      <div>
        <dt>{t('publisher.destinations')}</dt>
        <dd>
          {access.collection_destinations.length > 0 && (
            <ul>
              {access.collection_destinations.map((collection) => (
                <li key={collection.key}>
                  <bdi lang={collection.locale}>{collection.title}</bdi>{' '}
                  {collection.title !== collection.key && (
                    <small>
                      <bdi>{collection.key}</bdi>
                    </small>
                  )}
                </li>
              ))}
            </ul>
          )}
          {access.allow_articles && <p>{t('publisher.standaloneArticles')}</p>}
          {!access.collection_destinations.length &&
            !access.allow_articles &&
            t('publisher.noDestinations')}
        </dd>
      </div>
      <div>
        <dt>{t('publisher.permissions')}</dt>
        <dd>{access.scopes.map((scope) => t('publisher.' + scope)).join(' · ')}</dd>
      </div>
      <div>
        <dt>{t('publisher.expiry')}</dt>
        <dd>{date(expires, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
      </div>
    </dl>
  );
}
