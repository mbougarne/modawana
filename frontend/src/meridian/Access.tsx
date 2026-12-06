import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import type { State } from '../features/auth/api';
import type { Resource } from '../pages/public/api';
import { ReferencePicker } from '../features/owner/ReferencePicker';
import type { PublishingAccess, PublisherToken } from '../features/auth/PublishingAccess';
import { publisherScopes, usePublisherTokens } from '../features/auth/PublisherTokens';
import { staffRoles, useStaffManagement, type Role } from '../features/auth/StaffManagement';
import { useOAuthRevoke, type OAuthConnection } from '../features/auth/OAuthConnections';
import { MIssueList } from './ConfigParts';
import { MButton, MChip, MField, MSwitch } from './parts';

function AccessFacts({ access, expires }: { access: PublishingAccess; expires: string }) {
  const { t, date } = useI18n();
  return (
    <dl className="m-facts m-access-facts">
      <dt>{t('publisher.destinations')}</dt>
      <dd>
        {access.collection_destinations.map((collection) => (
          <span key={collection.key} className="m-access-destination">
            <bdi lang={collection.locale}>{collection.title}</bdi>
            {collection.title !== collection.key && (
              <small>
                <bdi>{collection.key}</bdi>
              </small>
            )}
          </span>
        ))}
        {access.allow_articles && (
          <span className="m-access-destination">{t('publisher.standaloneArticles')}</span>
        )}
        {!access.collection_destinations.length &&
          !access.allow_articles &&
          t('publisher.noDestinations')}
      </dd>
      <dt>{t('publisher.permissions')}</dt>
      <dd className="m-chips">
        {access.scopes.map((scope) => (
          <MChip key={scope}>{t('publisher.' + scope)}</MChip>
        ))}
      </dd>
      <dt>{t('publisher.expiry')}</dt>
      <dd>{date(expires, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
    </dl>
  );
}

/** Publishing tokens in Meridian: the token list beside the new-token form. */
export function MeridianPublisherTokens({
  csrf,
  resource,
  onChange,
}: {
  csrf: string;
  resource: Resource<PublisherToken[]>;
  onChange: () => void;
}) {
  const { t, locale } = useI18n();
  const tokens = usePublisherTokens({ csrf, onChange });
  const { busy, collections, scopes } = tokens;
  const [renaming, setRenaming] = useState('');
  return (
    <>
      <section className="m-widget" data-size="wide" aria-labelledby="m-publisher-tokens">
        <header className="m-w-head">
          <h2 id="m-publisher-tokens">
            <Icon name="key" size={18} />
            {t('publisher.title')}
          </h2>
        </header>
        {resource.error && (
          <p className="m-notice" data-tone="bad" role="alert">
            {t('public.error')}{' '}
            <MButton size="sm" onClick={resource.retry}>
              {t('public.retry')}
            </MButton>
          </p>
        )}
        {resource.data?.length === 0 && <p className="m-empty">{t('meridian.noTokens')}</p>}
        <ul className="m-list m-access-list">
          {resource.data?.map((token) => (
            <li key={token.id}>
              <span className="m-ico" data-tone="accent">
                <Icon name="key" size={16} />
              </span>
              <div>
                {renaming === token.id ? (
                  <form
                    className="m-inline-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const next = String(new FormData(event.currentTarget).get('label') ?? '');
                      if (next.trim()) {
                        void tokens.rename(token.id, next).then(() => setRenaming(''));
                      }
                    }}
                  >
                    <input
                      className="m-inline-input"
                      name="label"
                      aria-label={t('publisher.label')}
                      defaultValue={token.label}
                      maxLength={120}
                      required
                      autoFocus
                    />
                    <MButton type="submit" size="sm" tone="primary" disabled={busy}>
                      {t('publisher.rename')}
                    </MButton>
                    <MButton size="sm" tone="quiet" onClick={() => setRenaming('')}>
                      {t('auth.cancel')}
                    </MButton>
                  </form>
                ) : (
                  <strong>
                    <bdi>{token.label}</bdi>
                    {token.active_connections > 0 && (
                      <>
                        {' '}
                        <MChip tone="info">
                          {t('publisher.connectedCount', { n: token.active_connections })}
                        </MChip>
                      </>
                    )}
                  </strong>
                )}
                <AccessFacts access={token} expires={token.expires_at} />
              </div>
              <span className="m-row-actions">
                <MButton
                  size="sm"
                  disabled={busy}
                  aria-label={t('meridian.renameItem', { name: token.label })}
                  onClick={() => setRenaming(token.id)}
                >
                  {t('publisher.rename')}
                </MButton>
                <MButton
                  size="sm"
                  tone="danger"
                  disabled={busy}
                  aria-label={t('meridian.revokeNamed', { name: token.label })}
                  onClick={() => void tokens.revoke(token.id)}
                >
                  {t('publisher.revoke')}
                </MButton>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="m-widget" data-size="narrow" aria-labelledby="m-new-token">
        <header className="m-w-head">
          <h2 id="m-new-token">
            <Icon name="plus" size={18} />
            {t('publisher.create')}
          </h2>
        </header>
        <fieldset className="m-w-body m-fieldset m-token-form" disabled={busy}>
          <p className="m-muted-line">{t('publisher.help')}</p>
          <MField label={t('publisher.label')}>
            {(control) => (
              <input
                {...control}
                data-config-path="security.token_label"
                value={tokens.label}
                maxLength={120}
                onChange={(event) => tokens.setLabel(event.target.value)}
              />
            )}
          </MField>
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
                tokens.setCollections((old) => [...old, choice]);
              }
            }}
          />
          {collections.length > 0 && (
            <ul className="m-chips m-token-collections">
              {collections.map((collection) => (
                <li key={collection.key}>
                  <MChip>
                    <bdi>{collection.title || collection.key}</bdi>
                    <button
                      type="button"
                      aria-label={t('publisher.removeCollection', {
                        name: collection.title || collection.key,
                      })}
                      onClick={() =>
                        tokens.setCollections((old) =>
                          old.filter((item) => item.key !== collection.key),
                        )
                      }
                    >
                      ×
                    </button>
                  </MChip>
                </li>
              ))}
            </ul>
          )}
          <MField label={t('publisher.lifetime')}>
            {(control) => (
              <input
                {...control}
                type="number"
                min={1}
                max={365}
                step={1}
                data-config-path="security.token_days"
                value={tokens.days}
                onChange={(event) => tokens.setDays(event.target.value)}
              />
            )}
          </MField>
          <div className="m-switch-row">
            <strong>{t('publisher.articles')}</strong>
            <MSwitch
              checked={tokens.articles}
              label={t('publisher.articles')}
              onChange={tokens.setArticles}
            />
          </div>
          <div className="m-field">
            <span className="m-field-label">{t('publisher.permissions')}</span>
            {publisherScopes.map((scope) => (
              <label key={scope} className="m-check-row">
                <input
                  type="checkbox"
                  checked={scopes.includes(scope)}
                  onChange={(event) => tokens.toggleScope(scope, event.target.checked)}
                />
                <span>{t('publisher.' + scope)}</span>
              </label>
            ))}
          </div>
          <MButton
            tone="primary"
            size="sm"
            disabled={!tokens.valid}
            onClick={() => void tokens.create()}
          >
            {t('publisher.create')}
          </MButton>
          {tokens.secret && (
            <div className="m-token-secret">
              <p className="m-notice" data-tone="warn">
                {t('publisher.once')}
              </p>
              <MField label={t('publisher.secret')}>
                {(control) => (
                  <textarea
                    {...control}
                    readOnly
                    value={tokens.secret}
                    dir="ltr"
                    autoComplete="off"
                    rows={3}
                  />
                )}
              </MField>
              <MButton size="sm" onClick={() => tokens.setSecret('')}>
                {t('publisher.dismiss')}
              </MButton>
            </div>
          )}
          {tokens.issues.length ? (
            <MIssueList issues={tokens.issues} />
          ) : (
            tokens.error && (
              <p className="m-field-error" role="alert">
                {t(tokens.error)}
              </p>
            )
          )}
        </fieldset>
      </section>
    </>
  );
}

const roleTones: Record<Role, 'info' | 'warn' | undefined> = {
  owner: 'warn',
  editor: 'info',
  store_manager: 'info',
};

/** Staff access in Meridian: members and invitations beside the invite form. */
export function MeridianStaff({ onSession }: { onSession: (state: State) => void }) {
  const { t } = useI18n();
  const staff = useStaffManagement(onSession);
  const { directory, busy } = staff;
  return (
    <section className="m-widget" data-size="half" aria-labelledby="m-staff">
      <header className="m-w-head">
        <h2 id="m-staff">
          <Icon name="user" size={18} />
          {t('staff.management')}
        </h2>
      </header>
      <form className="m-w-body m-staff-invite" onSubmit={staff.create}>
        <MField label={t('staff.name')}>
          {(control) => (
            <input
              {...control}
              maxLength={80}
              value={staff.name}
              onChange={(event) => staff.setName(event.target.value)}
              required
            />
          )}
        </MField>
        <MField label={t('staff.role')}>
          {(control) => (
            <select
              {...control}
              value={staff.role}
              onChange={(event) => staff.setRole(event.target.value as Role)}
            >
              {staffRoles.map((value) => (
                <option value={value} key={value}>
                  {t('staff.role.' + value)}
                </option>
              ))}
            </select>
          )}
        </MField>
        <MButton type="submit" size="sm" tone="primary" disabled={busy || !staff.name.trim()}>
          {t('staff.invite')}
        </MButton>
      </form>
      {staff.link && (
        <div className="m-w-body m-staff-link">
          <MField label={t('staff.inviteLink')}>
            {(control) => (
              <input
                {...control}
                dir="ltr"
                value={staff.link}
                readOnly
                onFocus={(event) => event.target.select()}
              />
            )}
          </MField>
        </div>
      )}
      {staff.notice && (
        <p
          className="m-notice"
          role="status"
          data-tone={staff.notice === 'staff.failed' ? 'bad' : 'ok'}
        >
          {t(staff.notice)}
        </p>
      )}
      {directory.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      <ul className="m-list">
        {staff.invitations.map((invite) => (
          <li key={invite.id}>
            <span className="m-ico" data-tone="warn">
              <Icon name="mail" size={16} />
            </span>
            <div>
              <strong>
                <bdi>{invite.name}</bdi>
              </strong>
              <small>
                {t('staff.role.' + invite.role)} · {t('staff.pending')}
              </small>
            </div>
            <MButton
              size="sm"
              tone="quiet"
              disabled={busy}
              aria-label={t('meridian.revokeNamed', { name: invite.name })}
              onClick={() => void staff.change('/invitations/' + invite.id + '/revoke')}
            >
              {t('staff.revoke')}
            </MButton>
          </li>
        ))}
        {directory.data?.members.map((member) => (
          <li key={member.id}>
            <span className="m-ico" data-tone={member.revoked_at ? undefined : 'ok'}>
              <Icon name="user" size={16} />
            </span>
            <div>
              <strong>
                <bdi>{member.name}</bdi>{' '}
                <MChip tone={roleTones[member.role]}>{t('staff.role.' + member.role)}</MChip>
              </strong>
              {member.revoked_at && <small>{t('staff.revoked')}</small>}
            </div>
            {!member.revoked_at && (
              <MButton
                size="sm"
                tone="quiet"
                disabled={busy}
                aria-label={t('meridian.revokeNamed', { name: member.name })}
                onClick={() => void staff.change('/members/' + member.id + '/revoke')}
              >
                {t('staff.revoke')}
              </MButton>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Connected publishing apps (OAuth) in Meridian. */
export function MeridianOAuth({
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
    <section className="m-widget" data-size="half" aria-labelledby="m-oauth">
      <header className="m-w-head">
        <h2 id="m-oauth">
          <Icon name="share" size={18} />
          {t('oauth.connections')}
        </h2>
      </header>
      {resource.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('public.error')}
        </p>
      )}
      {error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t(error)}
        </p>
      )}
      {resource.data?.length === 0 && <p className="m-empty">{t('oauth.none')}</p>}
      <ul className="m-list m-access-list">
        {resource.data?.map((grant) => (
          <li key={grant.id}>
            <span className="m-ico" data-tone="info">
              <Icon name="share" size={16} />
            </span>
            <div>
              <strong>{t('oauth.mcpConnection')}</strong>
              <dl className="m-facts m-access-facts">
                <dt>{t('oauth.parentToken')}</dt>
                <dd>
                  <bdi>{grant.label}</bdi>
                </dd>
                <dt>{t('oauth.parentExpiry')}</dt>
                <dd>{date(grant.token_expires_at, { dateStyle: 'medium', timeStyle: 'short' })}</dd>
                <dt>{t('oauth.destination')}</dt>
                <dd>
                  <bdi dir="ltr">{grant.redirect_uri}</bdi>
                </dd>
              </dl>
              <AccessFacts access={grant} expires={grant.expires_at} />
            </div>
            <MButton size="sm" tone="danger" disabled={busy} onClick={() => void revoke(grant.id)}>
              {t('oauth.disconnect')}
            </MButton>
          </li>
        ))}
      </ul>
    </section>
  );
}
