import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { FieldIssue } from '../features/auth/api';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import type { ConfigDocument } from '../api/configuration';
import { call } from '../features/auth/api';
import { dirOf } from '../../../ui/src/i18n/locales';
import type { ConfigState } from '../features/configuration/ConfigPage';
import { FieldIssues, focusIssue, useIssueText } from '../features/configuration/ValidationIssues';
import { UploadActivity } from '../features/configuration/controls';
import { MButton } from './parts';

const badNotices = ['config.invalid', 'config.conflict', 'config.signIn'];

/** Page heading, save state, notices, issues and review for a Meridian settings screen. */
export function MConfigFrame({
  config,
  title,
  description,
  saveLabel,
  bar,
  preview: sitePreview = true,
  children,
}: {
  config: ConfigState;
  title: string;
  description: string;
  saveLabel: string;
  /** Shows the Site preview link; interface labels have no site preview. */
  preview?: boolean;
  /** With a message, saving moves to a bar that appears while there are changes. */
  bar?: string;
  children: ReactNode;
}) {
  const { t, locale } = useI18n();
  const { base, busy, dirty, notice, issues, preview, confirmed, uploads, run } = config;
  const reviewNeeded = !!preview?.required_reviews.length && !confirmed;
  return (
    <div className="m-config">
      <div className="m-page-head">
        <div>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        <div className="m-quick">
          <span className="m-save-state" data-saved={!dirty} role="status">
            {t(dirty ? 'config.unsaved' : 'config.current')}
          </span>
          {sitePreview && (
            <Link className="m-btn m-btn-quiet" to={`/${locale}/admin/site-preview`}>
              {t('sitePreview.title')}
            </Link>
          )}
          {!bar && dirty && (
            <MButton disabled={busy} onClick={() => config.cancel()}>
              {t('config.cancel')}
            </MButton>
          )}
          {!bar && (
            <MButton
              tone="primary"
              icon="check"
              disabled={busy || uploads > 0 || !base || reviewNeeded}
              onClick={() => void run(config.save)}
            >
              {saveLabel}
            </MButton>
          )}
        </div>
      </div>
      {notice && notice !== 'config.unsaved' && !issues.length && (
        <p
          className="m-notice"
          role="status"
          data-tone={
            notice === 'config.saved'
              ? 'ok'
              : notice.startsWith('request.') || badNotices.includes(notice)
                ? 'bad'
                : undefined
          }
        >
          {t(notice)}{' '}
          {notice === 'config.conflict' && (
            <MButton size="sm" onClick={() => void run(config.load)}>
              {t('config.reload')}
            </MButton>
          )}
          {notice === 'config.signIn' && <a href={'/' + locale + '/login'}>{t('auth.title')}</a>}
        </p>
      )}
      <MIssues config={config} />
      {preview && (preview.required_reviews.length > 0 || preview.stale_reviews.length > 0) && (
        <section className="m-widget m-review" aria-labelledby="m-review-title">
          <header className="m-w-head">
            <h2 id="m-review-title">{t('config.review')}</h2>
          </header>
          <div className="m-w-body">
            <p className="m-muted-line">{t('config.reviewHelp')}</p>
            {preview.stale_reviews.length > 0 && (
              <p className="m-muted-line">{t('config.staleHelp')}</p>
            )}
            <ul className="m-list m-list-compact">
              {[...preview.required_reviews, ...preview.stale_reviews].map((review) => (
                <li key={review.path + review.locale}>
                  <span className="m-lang-badge">{review.locale.toUpperCase()}</span>
                  <div>
                    <strong>
                      <bdi dir="ltr">{review.path}</bdi>
                    </strong>
                    <small lang={review.locale} dir={dirOf(review.locale)}>
                      {typeof review.value === 'string'
                        ? review.value
                        : JSON.stringify(review.value)}
                    </small>
                  </div>
                </li>
              ))}
            </ul>
            <label className="m-check-row">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(event) => config.setConfirmed(event.target.checked)}
              />
              <span>{t('config.confirmReview')}</span>
            </label>
          </div>
        </section>
      )}
      {base && config.working ? (
        <FieldIssues.Provider value={config.issues}>
          <UploadActivity.Provider
            value={(delta) => config.setUploads((n) => Math.max(0, n + delta))}
          >
            <fieldset key={config.generation} className="m-config-fields" disabled={busy}>
              {children}
            </fieldset>
          </UploadActivity.Provider>
        </FieldIssues.Provider>
      ) : (
        !notice && <p role="status">{t('auth.busy')}</p>
      )}
      {bar && dirty && (
        <div className="m-savebar" role="region" aria-label={t('config.unsaved')}>
          <span>{bar}</span>
          <MButton size="sm" disabled={busy} onClick={() => config.cancel()}>
            {t('config.cancel')}
          </MButton>
          <MButton
            size="sm"
            tone="primary"
            disabled={busy || uploads > 0 || reviewNeeded}
            onClick={() => void run(config.save)}
          >
            {saveLabel}
          </MButton>
        </div>
      )}
    </div>
  );
}

function MIssues({ config }: { config: ConfigState }) {
  return <MIssueList issues={config.issues} />;
}

/** Field issues with links that focus each field, within an optional scope. */
export function MIssueList({
  issues,
  scope,
}: {
  issues: FieldIssue[];
  scope?: RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  const { fieldName, reason } = useIssueText();
  const summary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (issues.length) {
      summary.current?.focus();
    }
  }, [issues]);
  if (!issues.length) {
    return null;
  }
  return (
    <section className="m-issues" ref={summary} tabIndex={-1} role="alert">
      <h2>{t('validation.title')}</h2>
      <ul>
        {issues.map((issue, index) => (
          <li id={'config-error-' + issue.path} key={issue.path + index}>
            <button type="button" onClick={() => focusIssue(issue.path, scope?.current)}>
              {fieldName(issue.path)}
            </button>{' '}
            {reason(issue)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Saved revisions with restore, more and reset to defaults. */
export function MHistory({ config }: { config: ConfigState }) {
  const { t, date } = useI18n();
  const { history, nextHistory, run, busy, uploads, base, csrf, kind } = config;
  return (
    <>
      {history.length ? (
        <ul className="m-list m-list-compact">
          {history.map((item, index) => (
            <li key={item.revision_id}>
              <span className="m-ico" data-tone={index === 0 ? 'accent' : undefined}>
                <Icon name="layout" size={16} />
              </span>
              <div>
                <strong>
                  <time dateTime={item.created_at}>
                    {date(item.created_at, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: 'numeric',
                    })}
                  </time>
                </strong>
                <small>
                  <bdi dir="ltr">{item.revision_id}</bdi>
                </small>
              </div>
              <MButton
                size="sm"
                onClick={() =>
                  void run(async () => {
                    const document = await call<ConfigDocument>(
                      '/' + kind + '/restore',
                      'POST',
                      { expected_version: base!.version, revision_id: item.revision_id },
                      csrf,
                    );
                    config.edit(document.snapshot);
                  })
                }
              >
                {t('config.restore')}
              </MButton>
            </li>
          ))}
        </ul>
      ) : (
        <MButton size="sm" onClick={() => void run(() => config.showHistory())}>
          {t('config.loadHistory')}
        </MButton>
      )}
      <div className="m-row-actions m-history-actions">
        {nextHistory && (
          <MButton
            size="sm"
            tone="quiet"
            onClick={() => void run(() => config.showHistory(nextHistory))}
          >
            {t('config.more')}
          </MButton>
        )}
        <MButton
          size="sm"
          disabled={busy || uploads > 0}
          onClick={() =>
            void run(async () => {
              const document = await call<ConfigDocument>('/' + kind + '/defaults');
              config.edit(document.snapshot);
            })
          }
        >
          {t('config.resetAll')}
        </MButton>
      </div>
      <p className="m-muted-line">{t('meridian.revisionsHelp')}</p>
    </>
  );
}
