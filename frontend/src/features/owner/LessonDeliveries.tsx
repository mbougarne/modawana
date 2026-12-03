import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Button, Tag, useI18n } from '@ui';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { OwnerPageHeading } from './OwnerWorkspace';
import './lesson-deliveries.css';

type Destination = {
  status?: 'pending' | 'draft' | 'failed' | 'uncertain' | 'attempting' | 'done';
  confirmed_outcome?: 'draft_saved' | 'published' | 'page_confirmed';
  id?: string;
  version?: number;
  url?: string;
  confirmed_at?: string;
};

type Receipt = {
  key: string;
  locale?: string;
  collection_key?: string;
  source_revision?: string;
  review?: 'owner' | 'policy';
  recovery: 'wait' | 'resume' | 'reconcile' | 'locked' | 'inspect_checkpoint' | 'complete';
  blog: Destination;
  notion: Destination;
};

type ReceiptPage = { configured: boolean; items: Receipt[]; next_cursor?: string };

function LessonDeliveries() {
  const { locale, t } = useI18n();
  const [cursors, setCursors] = useState(['']);
  const cursor = cursors[cursors.length - 1];
  const resource = useResource<ReceiptPage>(
    '/api/v1/lesson-deliveries?cursor=' + encodeURIComponent(cursor),
  );
  const next = resource.data?.next_cursor;
  return (
    <>
      <OwnerPageHeading title={t('lessonDelivery.title')} description={t('lessonDelivery.help')}>
        <Link className="vb-btn vb-btn-secondary" to={`/${locale}/admin/plugins`}>
          {t('owner.plugins')}
        </Link>
        <Button variant="quiet" onClick={resource.retry} disabled={resource.loading}>
          {t('plugins.deliveries.refresh')}
        </Button>
      </OwnerPageHeading>
      <ResourceState resource={resource} />
      {resource.data?.items.length === 0 && (
        <p className="owner-panel">
          {t(resource.data.configured ? 'lessonDelivery.empty' : 'lessonDelivery.unconfigured')}
        </p>
      )}
      {resource.data?.items.map((item) => (
        <LessonReceipt key={item.key} item={item} />
      ))}
      {(cursors.length > 1 || next) && (
        <div className="owner-fields">
          {cursors.length > 1 && (
            <Button variant="quiet" onClick={() => setCursors(cursors.slice(0, -1))}>
              {t('lessonDelivery.previousPage')}
            </Button>
          )}
          {next && (
            <Button variant="quiet" onClick={() => setCursors([...cursors, next])}>
              {t('lessonDelivery.nextPage')}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function LessonReceipt({ item }: { item: Receipt }) {
  const { locale, t } = useI18n();
  const canResume = item.recovery === 'resume' || item.recovery === 'reconcile';
  return (
    <article className="owner-panel lesson-receipt">
      <h2>
        <bdi>{item.key}</bdi>
        {item.locale && (
          <>
            {' '}
            · <bdi>{item.locale}</bdi>
          </>
        )}
      </h2>
      {item.source_revision && (
        <dl>
          <dt>{t('lessonDelivery.sourceRevision')}</dt>
          <dd>
            <code>
              <bdi>{item.source_revision}</bdi>
            </code>
          </dd>
          <dt>{t('owner.collectionKey')}</dt>
          <dd>
            <bdi>{item.collection_key}</bdi>
          </dd>
          <dt>{t('lessonDelivery.review')}</dt>
          <dd>{t('lessonDelivery.review.' + item.review)}</dd>
        </dl>
      )}
      <div className="lesson-receipt-destinations">
        <ReceiptDestination
          title="Modawana"
          destination={item.blog}
          idLabel={t('lessonDelivery.revision')}
          link={
            item.blog.id &&
            item.locale && (
              <Link to={`/${locale}/admin/editor/${item.key}/${item.locale}`}>
                {t('lessonDelivery.editor')}
              </Link>
            )
          }
        />
        <ReceiptDestination
          title="Notion"
          destination={item.notion}
          idLabel={t('lessonDelivery.pageId')}
          link={item.notion.url && <a href={item.notion.url}>{t('lessonDelivery.openNotion')}</a>}
        />
      </div>
      <section>
        <h3>{t('lessonDelivery.recovery')}</h3>
        <p>{t('lessonDelivery.recovery.' + item.recovery)}</p>
        {canResume && item.source_revision && item.locale && (
          <p dir="ltr" className="lesson-receipt-command">
            <code>{`publisher resume --state-dir "$BLOG_LESSON_STATE_DIR" --key ${item.key} --locale ${item.locale} --revision ${item.source_revision}`}</code>
          </p>
        )}
      </section>
    </article>
  );
}

function ReceiptDestination({
  title,
  destination,
  idLabel,
  link,
}: {
  title: string;
  destination: Destination;
  idLabel: string;
  link?: ReactNode;
}) {
  const { locale, t } = useI18n();
  const { status, confirmed_outcome, id, version, confirmed_at } = destination;
  const statusLabel =
    status === 'done' && confirmed_outcome
      ? t('lessonDelivery.outcome.' + confirmed_outcome)
      : t('lessonDelivery.status.' + (status ?? 'unavailable'));
  return (
    <section>
      <h3>{title}</h3>
      <Tag>{statusLabel}</Tag>
      {confirmed_outcome && (
        <dl>
          {status !== 'done' && status !== 'draft' && (
            <>
              <dt>{t('lessonDelivery.lastConfirmed')}</dt>
              <dd>{t('lessonDelivery.outcome.' + confirmed_outcome)}</dd>
            </>
          )}
          <dt>{idLabel}</dt>
          <dd>
            <code>
              <bdi>{id}</bdi>
            </code>
          </dd>
          {version && (
            <>
              <dt>{t('lessonDelivery.version')}</dt>
              <dd>{version}</dd>
            </>
          )}
          {confirmed_at && (
            <>
              <dt>{t('lessonDelivery.confirmedAt')}</dt>
              <dd>
                <time dateTime={confirmed_at}>{new Date(confirmed_at).toLocaleString(locale)}</time>
              </dd>
            </>
          )}
        </dl>
      )}
      {link && <p>{link}</p>}
    </section>
  );
}

export { LessonDeliveries };
