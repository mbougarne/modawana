import { useEffect, useRef, useState, type RefObject } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { isLocale, localeCodes } from '../../../ui/src/i18n/locales';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import {
  accountName,
  failureReasons,
  useSocialComposer,
  type ComposerProps,
  type ScheduledPost,
  type SocialPublishingState,
} from '../features/owner/SocialPublishing';
import { MButton, MChip, MField } from './parts';

const tones: Record<string, 'ok' | 'warn' | 'bad' | 'info' | undefined> = {
  scheduled: 'info',
  sending: 'info',
  retrying: 'warn',
  sent: 'ok',
  blocked: 'bad',
  cancelled: undefined,
  uncertain: 'warn',
  failed: 'bad',
};

/** Social publishing in Meridian: accounts, scheduled posts and the composer. */
export function MeridianSocial({ social }: { social: SocialPublishingState }) {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('owner.social') }]);
  const { account, history, destinations, connected, busy, notice, oauth, cursor } = social;
  const [composing, setComposing] = useState(!!social.initialText);
  const heading = useRef<HTMLHeadingElement>(null);
  const message =
    notice ||
    (oauth === 'connected'
      ? 'social.connected'
      : oauth === 'failed'
        ? 'social.connectionFailed'
        : '');
  useEffect(() => {
    if (composing) {
      heading.current?.focus();
    }
  }, [composing]);
  return (
    <div className="m-social">
      <div className="m-page-head">
        <div>
          <h1>{t('owner.social')}</h1>
          <p>{t('social.help')}</p>
        </div>
        <div className="m-quick">
          <MButton
            tone="primary"
            icon="plus"
            disabled={!connected.length}
            onClick={() => {
              setComposing(true);
              heading.current?.focus();
            }}
          >
            {t('meridian.newPost')}
          </MButton>
        </div>
      </div>
      {account.loading && !cursor && (
        <p className="m-notice" role="status">
          {t('social.loading')}
        </p>
      )}
      {(account.error || history.error) && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('social.failedRequest')}
        </p>
      )}
      {message && (
        <p
          className="m-notice"
          data-tone={
            message === 'social.connectionFailed' || message === 'social.failedRequest'
              ? 'bad'
              : 'ok'
          }
          role="status"
        >
          {t(message)}
        </p>
      )}
      <div className="m-grid">
        {account.data && (
          <section className="m-widget" data-size="narrow" aria-labelledby="m-social-accounts">
            <header className="m-w-head">
              <h2 id="m-social-accounts">
                <Icon name="share" size={18} />
                {t('social.accounts')}
              </h2>
            </header>
            {destinations.length === 0 ? (
              <p className="m-empty">{t('social.unconfigured')}</p>
            ) : (
              <ul className="m-list">
                {destinations.map((destination) => {
                  const { connection, provider } = destination;
                  return (
                    <li key={provider}>
                      <span className="m-ico" data-tone={connection ? 'ok' : undefined}>
                        <Icon name="share" size={16} />
                      </span>
                      <div>
                        <strong>{t('social.provider.' + provider)}</strong>
                        <small>
                          {connection ? (
                            <bdi>{accountName({ ...destination, connection })}</bdi>
                          ) : (
                            t('meridian.notConnected')
                          )}
                        </small>
                      </div>
                      <MButton
                        size="sm"
                        tone={connection ? 'quiet' : undefined}
                        disabled={busy}
                        onClick={() =>
                          void social.accountAction(connection ? 'disconnect' : 'connect', provider)
                        }
                      >
                        {t(connection ? 'social.disconnect' : 'social.connect')}
                      </MButton>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}
        <section className="m-widget" data-size="wide" aria-labelledby="m-social-history">
          <header className="m-w-head">
            <h2 id="m-social-history">
              <Icon name="calendar" size={18} />
              {t('social.history')}
            </h2>
            <MButton size="sm" onClick={social.refresh}>
              {t('social.refresh')}
            </MButton>
          </header>
          {history.data?.items.length === 0 && <p className="m-empty">{t('social.empty')}</p>}
          <ul className="m-list">
            {history.data?.items.map((post) => (
              <Post
                key={post.id}
                post={post}
                busy={busy}
                cancel={() => void social.cancel(post.id)}
              />
            ))}
          </ul>
          {(cursor || history.data?.next) && (
            <div className="m-table-foot">
              {cursor && (
                <MButton size="sm" onClick={() => social.setCursor('')}>
                  {t('social.newer')}
                </MButton>
              )}
              {history.data?.next && (
                <MButton size="sm" onClick={() => social.setCursor(history.data?.next || '')}>
                  {t('social.older')}
                </MButton>
              )}
            </div>
          )}
        </section>
        {composing && connected.length > 0 && (
          <Composer
            heading={heading}
            close={() => setComposing(false)}
            destinations={connected}
            csrf={social.csrf}
            refresh={social.refresh}
            initialText={social.initialText}
          />
        )}
      </div>
    </div>
  );
}

function Post({ post, busy, cancel }: { post: ScheduledPost; busy: boolean; cancel: () => void }) {
  const { t, date } = useI18n();
  return (
    <li className="m-social-post">
      <span className="m-ico" data-tone={tones[post.status]}>
        <Icon name="share" size={16} />
      </span>
      <div>
        <strong className="m-social-body" lang={post.locale} dir="auto">
          {post.body}
        </strong>
        <small>
          {t('social.provider.' + post.provider)} · <bdi>{post.destination}</bdi> ·{' '}
          <time dateTime={post.scheduled_at}>
            {date(post.scheduled_at, { dateStyle: 'medium', timeStyle: 'short' })}
          </time>
        </small>
        {post.reason && (
          <small className="m-social-reason">
            {t(
              failureReasons.has(post.reason)
                ? 'social.reason.' + post.reason
                : 'social.failedRequest',
            )}
          </small>
        )}
        {post.status === 'uncertain' && (
          <small className="m-social-reason">{t('social.uncertainHelp')}</small>
        )}
      </div>
      <span className="m-row-actions">
        <MChip tone={tones[post.status]}>{t('social.status.' + post.status)}</MChip>
        {post.remote_url ? (
          <a className="m-btn m-btn-sm" href={post.remote_url} target="_blank" rel="noreferrer">
            {t('social.viewPost')}
          </a>
        ) : post.remote_id ? (
          <bdi className="m-social-id">{post.remote_id}</bdi>
        ) : null}
        {post.can_cancel && (
          <MButton size="sm" tone="quiet" disabled={busy} onClick={cancel}>
            {t('social.cancel')}
          </MButton>
        )}
      </span>
    </li>
  );
}

function Composer({
  heading,
  close,
  ...props
}: ComposerProps & { heading: RefObject<HTMLHeadingElement | null>; close: () => void }) {
  const { t, date } = useI18n();
  const composer = useSocialComposer(props);
  const { destination, review, content, text, busy, candidates } = composer;
  const reset = () => composer.setReview(undefined);
  const shown = review && review.connection_id === destination.connection.id ? review : undefined;
  return (
    <>
      <form
        className="m-widget"
        data-size="wide"
        aria-labelledby="m-social-compose"
        onSubmit={(event) => {
          event.preventDefault();
          void composer.preview();
        }}
      >
        <header className="m-w-head">
          <h2 id="m-social-compose" ref={heading} tabIndex={-1}>
            <Icon name="article" size={18} />
            {t('social.compose')}
          </h2>
          <MButton size="sm" tone="quiet" onClick={close}>
            {t('config.cancel')}
          </MButton>
        </header>
        <fieldset className="m-w-body m-fieldset" disabled={busy}>
          <div className="m-form-grid">
            <MField label={t('social.destination')}>
              {(control) => (
                <select
                  {...control}
                  value={destination.connection.id}
                  onChange={(event) => {
                    composer.selectConnection(event.target.value);
                    reset();
                  }}
                >
                  {props.destinations.map((item) => (
                    <option value={item.connection.id} key={item.connection.id}>
                      {t('social.provider.' + item.provider)} · {accountName(item)}
                    </option>
                  ))}
                </select>
              )}
            </MField>
            <MField label={t('social.language')}>
              {(control) => (
                <select
                  {...control}
                  value={composer.language}
                  onChange={(event) => {
                    if (isLocale(event.target.value)) {
                      composer.setLanguage(event.target.value);
                      composer.setCursor('');
                      composer.select('');
                      reset();
                    }
                  }}
                >
                  {localeCodes.map((code) => (
                    <option key={code} value={code}>
                      {t('language.' + code)}
                    </option>
                  ))}
                </select>
              )}
            </MField>
          </div>
          {destination.requires_image && (
            <p className="m-notice" data-tone="warn">
              {t('social.coverRequired')}
            </p>
          )}
          <MField label={t('social.content')}>
            {(control) => (
              <select
                {...control}
                required
                value={composer.selected}
                onChange={(event) => {
                  composer.select(event.target.value);
                  reset();
                }}
              >
                <option value="">{t('social.chooseContent')}</option>
                {candidates.data?.items.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.title}
                  </option>
                ))}
              </select>
            )}
          </MField>
          {candidates.error && (
            <p className="m-notice" data-tone="bad" role="alert">
              {t('social.failedRequest')}
            </p>
          )}
          {candidates.data?.items.length === 0 && (
            <p className="m-empty">{t('social.noContent')}</p>
          )}
          {(composer.cursor || candidates.data?.next) && (
            <div className="m-row-actions">
              {composer.cursor && (
                <MButton
                  size="sm"
                  onClick={() => {
                    composer.setCursor('');
                    composer.select('');
                    reset();
                  }}
                >
                  {t('social.newer')}
                </MButton>
              )}
              {candidates.data?.next && (
                <MButton
                  size="sm"
                  onClick={() => {
                    composer.setCursor(candidates.data?.next || '');
                    composer.select('');
                    reset();
                  }}
                >
                  {t('social.moreContent')}
                </MButton>
              )}
            </div>
          )}
          <MField
            label={t('social.text')}
            counter={`${text.length}/${destination.text_limit}`}
            over={text.length > destination.text_limit}
          >
            {(control) => (
              <textarea
                {...control}
                required
                rows={5}
                dir="auto"
                maxLength={destination.text_limit}
                value={text}
                onChange={(event) => {
                  composer.setText(event.target.value);
                  reset();
                }}
              />
            )}
          </MField>
          <MField label={t('social.date')}>
            {(control) => (
              <input
                {...control}
                type="datetime-local"
                value={composer.when}
                onChange={(event) => {
                  composer.setWhen(event.target.value);
                  reset();
                }}
              />
            )}
          </MField>
          <div className="m-row-actions">
            <MButton type="submit" tone="primary" size="sm" disabled={!content || !text.trim()}>
              {t('social.preview')}
            </MButton>
          </div>
          {composer.notice && (
            <p
              className="m-notice"
              data-tone={composer.notice === 'social.queued' ? 'ok' : 'bad'}
              role="status"
            >
              {t(composer.notice)}
            </p>
          )}
        </fieldset>
      </form>
      <section className="m-widget" data-size="narrow" aria-labelledby="m-social-preview">
        <header className="m-w-head">
          <h2 id="m-social-preview">
            <Icon name="eye" size={18} />
            {t('social.preview')}
          </h2>
        </header>
        <div className="m-w-body">
          {shown ? (
            <>
              <div className="m-social-card">
                {shown.image && <img src={shown.image} alt={t('social.cover')} />}
                <div>
                  <small dir="ltr">
                    <bdi>{shown.destination}</bdi>
                  </small>
                  <p className="m-social-body" dir="auto" lang={shown.locale}>
                    {shown.body}
                  </p>
                </div>
              </div>
              {shown.scheduled_at && (
                <p className="m-muted-line">
                  <time dateTime={shown.scheduled_at}>
                    {date(shown.scheduled_at, { dateStyle: 'medium', timeStyle: 'short' })}
                  </time>
                </p>
              )}
              <MButton
                tone="primary"
                size="sm"
                disabled={busy}
                onClick={() => void composer.schedule()}
              >
                {t(shown.scheduled_at ? 'social.schedule' : 'social.send')}
              </MButton>
            </>
          ) : (
            <p className="m-muted-line">{t('meridian.socialPreviewHelp')}</p>
          )}
        </div>
      </section>
    </>
  );
}
