import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Tag, useI18n } from '@ui';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { localized } from './PluginDirectory';
import type { PluginManifest } from './PluginConfiguration';
import './plugin-change-review.css';

export type ChangeAction = 'install' | 'disable' | 'remove';

export type ReviewBinding = {
  install_id: string;
  expected_version: number;
  candidate_checksum?: string;
};

export type Review = ReviewBinding & {
  current: PluginManifest;
  current_checksum: string;
  candidate?: PluginManifest;
  settings_revisions: number[];
  applied_migrations: number;
  migration_conflict: boolean;
  requires_backup: boolean;
};

export const actionLabels = {
  install: { review: 'pluginReview.update', apply: 'plugins.reapprove' },
  disable: { review: 'plugins.reviewDisable', apply: 'plugins.disable' },
  remove: { review: 'pluginReview.remove', apply: 'pluginReview.removeApproval' },
};

export function PluginChangeReview({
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
  const resource = useResource<Review>(`/api/v1/plugin-change-review/${slug}?action=${action}`);
  const heading = useRef<HTMLHeadingElement>(null);
  const data = resource.data;
  const labels = actionLabels[action];
  useEffect(() => {
    heading.current?.focus();
  }, []);

  return (
    <section className="plugin-change-review" aria-labelledby={`plugin-change-${slug}`}>
      <h3 id={`plugin-change-${slug}`} tabIndex={-1} ref={heading}>
        {t(labels.review)}
      </h3>
      <ResourceState resource={resource} />
      {data && (
        <>
          <div className="plugin-change-versions">
            <PluginReviewVersion
              heading="pluginReview.current"
              manifest={data.current}
              checksum={data.current_checksum}
              applied={data.applied_migrations}
            />
            {data.candidate && (
              <PluginReviewVersion
                heading="pluginReview.candidate"
                manifest={data.candidate}
                checksum={data.candidate_checksum}
                applied={data.migration_conflict ? undefined : data.applied_migrations}
              />
            )}
          </div>
          <PluginPageImpact slug={slug} />
          {data.settings_revisions.length > 0 && (
            <div>
              <h4>{t('pluginReview.settingsRevisions')}</h4>
              <p>
                {data.settings_revisions.map((version) => (
                  <Tag key={version}>{version}</Tag>
                ))}
              </p>
            </div>
          )}
          <div>
            <h4>{t('pluginReview.recovery')}</h4>
            <p>{t('pluginReview.recovery.' + action)}</p>
            {(data.migration_conflict || data.requires_backup) && (
              <p className="workspace-alert" data-tone="warning">
                {t(
                  data.migration_conflict
                    ? 'pluginReview.migrationConflict'
                    : 'pluginReview.backupRequired',
                )}
              </p>
            )}
          </div>
        </>
      )}
      <div className="owner-fields">
        {stale ? (
          <Button
            disabled={busy || resource.loading}
            onClick={() => {
              onRefresh();
              resource.retry();
            }}
          >
            {t('pluginReview.refresh')}
          </Button>
        ) : (
          data &&
          !data.migration_conflict &&
          !data.requires_backup && (
            <Button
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
            </Button>
          )
        )}
        <Button variant="quiet" disabled={busy} onClick={onCancel}>
          {t('pluginReview.cancel')}
        </Button>
      </div>
    </section>
  );
}

function PluginReviewVersion({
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
    <div className="plugin-change-version">
      <h4>
        {t(heading)} <bdi>{manifest.version}</bdi>
      </h4>
      <p className="vb-meta plugin-candidate-checksum">
        {t('pluginReview.checksum')} <bdi dir="ltr">{checksum}</bdi>
      </p>
      <dl>
        <dt>{t('plugins.capabilities')}</dt>
        <dd>
          {manifest.capabilities?.length
            ? manifest.capabilities.map((name) => <Tag key={name}>{name}</Tag>)
            : t('pluginReview.none')}
        </dd>
        <dt>{t('plugins.httpsHosts')}</dt>
        <dd>
          {manifest.https_hosts?.length
            ? manifest.https_hosts.map((name) => <Tag key={name}>{name}</Tag>)
            : t('pluginReview.none')}
        </dd>
        <dt>{t('plugins.contributions')}</dt>
        <dd>
          {manifest.contributions?.length ? (
            <ul>
              {manifest.contributions.map((entry) => {
                const label = localized(entry.label, locale);
                const content = localized(entry.text, locale);
                return (
                  <li key={entry.kind + '.' + entry.key}>
                    <bdi lang={label?.language}>{label?.value}</bdi>{' '}
                    <Tag>{t('plugins.kind.' + entry.kind)}</Tag>{' '}
                    <bdi className="vb-meta">
                      {entry.key} · v{entry.version} · {entry.target}
                    </bdi>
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
            <ol>
              {manifest.migrations.map((step, index) => (
                <li key={step.name}>
                  <bdi>{step.name}</bdi>{' '}
                  {applied !== undefined && (
                    <Tag>
                      {t(index < applied ? 'pluginReview.applied' : 'pluginReview.pending')}
                    </Tag>
                  )}
                  <p className="vb-meta plugin-candidate-checksum">
                    <bdi dir="ltr">{step.checksum}</bdi>
                  </p>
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

export type PageUse = {
  key: string;
  locale: string;
  title: string;
  draft: boolean;
  published: boolean;
  preview_revision: string;
};

/** Pages that use a plugin's blocks, one cursor page at a time. */
export function usePageImpact(slug: string) {
  const [cursors, setCursors] = useState(['']);
  const cursor = cursors[cursors.length - 1];
  const resource = useResource<{ items: PageUse[]; next?: string }>(
    `/api/v1/plugin-usage/${slug}?cursor=${encodeURIComponent(cursor)}`,
  );
  return { cursors, setCursors, cursor, resource, page: resource.data, next: resource.data?.next };
}

export function PluginPageImpact({ slug }: { slug: string }) {
  const { locale, t } = useI18n();
  const { cursors, setCursors, cursor, resource, page, next } = usePageImpact(slug);
  return (
    <div>
      <h3>{t('plugins.affectedPages')}</h3>
      <ResourceState resource={resource} />
      {page && (
        <>
          {page.items.length === 0 ? (
            <p>{t(page.next || cursor ? 'plugins.noPageUsesBatch' : 'plugins.noPageUses')}</p>
          ) : (
            <ul>
              {page.items.map((item) => (
                <li key={item.key + ':' + item.locale}>
                  <Link to={`/${locale}/admin/editor/${item.key}/${item.locale}`}>
                    <bdi>{item.title}</bdi>
                  </Link>{' '}
                  <Tag>{item.locale}</Tag> {item.draft && <Tag>{t('plugins.pageDraft')}</Tag>}{' '}
                  {item.published && <Tag>{t('plugins.pagePublished')}</Tag>}{' '}
                  <a
                    className="vb-link"
                    href={`/${locale}/admin/page-preview/${encodeURIComponent(item.key)}/${item.locale}/${item.preview_revision}`}
                  >
                    {t('pluginReview.previewPage', { title: item.title })}
                  </a>
                </li>
              ))}
            </ul>
          )}
          {cursors.length > 1 && (
            <Button variant="quiet" onClick={() => setCursors(cursors.slice(0, -1))}>
              {t('plugins.previousPageUses')}
            </Button>
          )}
          {next && (
            <Button variant="quiet" onClick={() => setCursors([...cursors, next])}>
              {t('plugins.nextPageUses')}
            </Button>
          )}
        </>
      )}
    </div>
  );
}
