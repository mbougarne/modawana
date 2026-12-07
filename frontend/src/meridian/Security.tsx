import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { DEFAULT_LABELS } from '../../../ui/src/i18n/labels';
import type { OwnerSecurity } from '../features/auth/AuthPage';
import { recoveryServiceKeys, useRecoveryChecklist } from '../features/auth/RecoveryChecklist';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { MIssueList } from './ConfigParts';
import { MeridianNewToken, MeridianOAuth, MeridianPublisherTokens, MeridianStaff } from './Access';
import { usePublisherTokens } from '../features/auth/PublisherTokens';
import { MButton, MChip, MField } from './parts';

/** Owner security in Meridian: passkeys, recovery codes, fallback, sessions and events. */
export function MeridianSecurity({ security }: { security: OwnerSecurity }) {
  const { t, locale } = useI18n();
  useMeridianCrumbs([{ label: t('auth.security') }]);
  const { busy, notice, issues } = security;
  const tokens = usePublisherTokens({
    csrf: security.state.csrf!,
    onChange: security.refreshPublishingAccess,
  });
  return (
    <div className="m-security">
      <div className="m-page-head">
        <div>
          <h1 ref={security.heading} tabIndex={-1}>
            {t('auth.security')}
          </h1>
          <p>{t('workspace.securityHelp')}</p>
        </div>
        <div className="m-quick">
          <Link className="m-btn m-btn-quiet" to={`/${locale}/admin/dashboard`}>
            {t('owner.dashboard')}
          </Link>
          <MButton
            tone="primary"
            icon="plus"
            disabled={busy}
            onClick={() => document.getElementById('m-new-passkey')?.focus()}
          >
            {t('auth.addKey')}
          </MButton>
        </div>
      </div>
      {notice && !issues.length && (
        <div ref={security.message} tabIndex={-1} role="status" className="m-notice">
          {t(notice)}
        </div>
      )}
      <MIssueList issues={issues} scope={security.validationScope} />
      {busy && (
        <p className="m-notice" role="status">
          {t('auth.busy')}{' '}
          {security.ceremonyPending && (
            <MButton size="sm" onClick={security.cancelCeremony}>
              {t('auth.cancel')}
            </MButton>
          )}
        </p>
      )}
      <Restore />
      <div className="m-columns">
        <div className="m-column">
          <Passkeys security={security} />
          <Sessions security={security} />
          <Fallback security={security} />
          <MeridianPublisherTokens tokens={tokens} resource={security.publishingTokens} />
          <MeridianNewToken tokens={tokens} />
        </div>
        <div className="m-column">
          <Readiness security={security} />
          <Codes security={security} />
          <Events security={security} />
          <MeridianStaff onSession={security.setState} />
          <MeridianOAuth
            csrf={security.state.csrf!}
            resource={security.oauthConnections}
            onChange={security.refreshPublishingAccess}
          />
        </div>
      </div>
    </div>
  );
}

function Readiness({ security }: { security: OwnerSecurity }) {
  const { t } = useI18n();
  const { busy, keys, factors } = security;
  const tested = keys.filter((key) => key.tested_at).length;
  return (
    <section className="m-widget" data-size="half" aria-labelledby="m-readiness">
      <header className="m-w-head">
        <h2 id="m-readiness">
          <Icon name="shield" size={18} />
          {t('auth.recoveryReadiness')}
        </h2>
      </header>
      <div className="m-w-body">
        <p className="m-muted-line">{t('auth.backupHelp')}</p>
        {factors && (
          <ul className="m-checks">
            <Check ok={tested >= 2} href="#owner-passkeys">
              {t(tested >= 2 ? 'auth.backupCheckReady' : 'auth.backupCheckNeeded')}
            </Check>
            <Check ok={factors.recovery_codes_remaining > 0} href="#offline-recovery-codes">
              {t(
                factors.recovery_codes_remaining > 0
                  ? 'auth.codesCheckStore'
                  : 'auth.codesCheckNeeded',
              )}
            </Check>
          </ul>
        )}
        <div className="m-row-actions">
          <MButton size="sm" disabled={busy} onClick={security.reauthenticate}>
            {t('auth.reauth')}
          </MButton>
          <MButton size="sm" tone="quiet" disabled={busy} onClick={security.passwordOption}>
            {t('auth.passwordOption')}
          </MButton>
        </div>
      </div>
    </section>
  );
}

function Check({ ok, href, children }: { ok: boolean; href: string; children: string }) {
  return (
    <li data-ok={ok ? 'true' : 'false'}>
      <Icon name={ok ? 'check' : 'alert'} size={16} />
      <a href={href}>{children}</a>
    </li>
  );
}

function Restore() {
  const { t } = useI18n();
  const { data, error, retry } = useRecoveryChecklist();
  if (!error && !data) {
    return null;
  }
  return (
    <section className="m-widget" aria-labelledby="m-recovery-checklist">
      <header className="m-w-head">
        <h2 id="m-recovery-checklist">
          <Icon name="alert" size={18} />
          {t('maintenance.checklist')}
        </h2>
        {data && (
          <MChip tone={data.maintenance ? 'warn' : 'ok'}>
            <span role="status">
              {t(data.maintenance ? 'maintenance.paused' : 'maintenance.resumed')}
            </span>
          </MChip>
        )}
      </header>
      <div className="m-w-body">
        {error ? (
          <p className="m-notice" data-tone="bad" role="alert">
            {t('public.error')}{' '}
            <MButton size="sm" onClick={retry}>
              {t('public.retry')}
            </MButton>
          </p>
        ) : (
          data && (
            <ul className="m-checks">
              <li>
                <Icon name="key" size={16} />
                <a href="#owner-passkeys">{t('maintenance.owner')}</a>
              </li>
              <li>
                <Icon name="lock" size={16} />
                <a href="#offline-recovery-codes">{t('auth.codesCheckStore')}</a>
              </li>
              {data.maintenance && (
                <li>
                  <Icon name="alert" size={16} />
                  <span>
                    {t('maintenance.resumeCommand')} <code dir="ltr">blog resume</code>
                  </span>
                </li>
              )}
              {recoveryServiceKeys(data).map((key) => (
                <li key={key}>
                  <Icon name="settings" size={16} />
                  <span>{t(key)}</span>
                </li>
              ))}
            </ul>
          )
        )}
      </div>
    </section>
  );
}

function Passkeys({ security }: { security: OwnerSecurity }) {
  const { t, date } = useI18n();
  const { busy, keys, confirm, setConfirm } = security;
  const [renaming, setRenaming] = useState('');
  return (
    <section
      id="owner-passkeys"
      className="m-widget"
      data-size="wide"
      data-config-path="security.passkeys"
      tabIndex={-1}
      aria-labelledby="m-passkeys"
    >
      <header className="m-w-head">
        <h2 id="m-passkeys">
          <Icon name="key" size={18} />
          {t('auth.keys')}
        </h2>
      </header>
      <div className="m-table-wrap">
        <table className="m-table m-passkeys">
          <thead>
            <tr>
              <th scope="col">{t('auth.keyLabel')}</th>
              <th scope="col">{t('meridian.status')}</th>
              <th scope="col">{t('meridian.added')}</th>
              <th scope="col">{t('meridian.lastUsed')}</th>
              <th scope="col">
                <span className="m-sr-only">{t('meridian.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => (
              <tr key={key.id}>
                <td>
                  {renaming === key.id ? (
                    <form
                      className="m-inline-form"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void security
                          .renamePasskey(key.id, new FormData(event.currentTarget).get('label'))
                          .then(() => setRenaming(''));
                      }}
                    >
                      <input
                        className="m-inline-input"
                        data-config-path="security.label"
                        name="label"
                        aria-label={t('auth.keyLabel')}
                        defaultValue={key.label}
                        maxLength={120}
                        required
                        autoFocus
                      />
                      <MButton type="submit" size="sm" tone="primary" disabled={busy}>
                        {t('auth.rename')}
                      </MButton>
                      <MButton size="sm" tone="quiet" onClick={() => setRenaming('')}>
                        {t('auth.cancel')}
                      </MButton>
                    </form>
                  ) : (
                    <strong>
                      <bdi>{key.label}</bdi>
                    </strong>
                  )}
                </td>
                <td>
                  <MChip tone={key.tested_at ? 'ok' : 'warn'}>
                    {t(key.tested_at ? 'auth.tested' : 'auth.untested')}
                  </MChip>
                </td>
                <td>{date(key.created_at)}</td>
                <td>{key.last_used_at ? date(key.last_used_at) : '—'}</td>
                <td>
                  {confirm === key.id ? (
                    <span className="m-row-actions">
                      <MButton
                        size="sm"
                        tone="danger"
                        disabled={busy}
                        onClick={() => void security.revokePasskey(key.id)}
                      >
                        {t('auth.confirmRevoke')}
                      </MButton>
                      <MButton size="sm" tone="quiet" onClick={() => setConfirm('')}>
                        {t('auth.cancel')}
                      </MButton>
                    </span>
                  ) : (
                    <span className="m-row-actions">
                      <MButton
                        size="sm"
                        disabled={busy}
                        aria-label={t('auth.testPasskeyName', { name: key.label })}
                        onClick={() => security.testPasskey(key.id)}
                      >
                        {t('auth.testPasskey')}
                      </MButton>
                      <MButton
                        size="sm"
                        disabled={busy}
                        aria-label={t('meridian.renameItem', { name: key.label })}
                        onClick={() => setRenaming(key.id)}
                      >
                        {t('auth.rename')}
                      </MButton>
                      <MButton
                        size="sm"
                        tone="quiet"
                        disabled={busy}
                        aria-label={t('meridian.revokeNamed', { name: key.label })}
                        onClick={() => setConfirm(key.id)}
                      >
                        {t('auth.revoke')}
                      </MButton>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="m-muted-line m-passkey-note">{t('meridian.passkeyNote')}</p>
      <form
        className="m-w-body m-passkey-add"
        onSubmit={(event) => {
          event.preventDefault();
          security.addPasskey();
        }}
      >
        <MField label={t('auth.keyLabel')} id="m-new-passkey">
          {(control) => (
            <input
              {...control}
              data-config-path="security.label"
              value={security.label}
              onChange={(event) => security.setLabel(event.target.value)}
              maxLength={120}
              required
            />
          )}
        </MField>
        <MButton type="submit" tone="primary" size="sm" disabled={busy} data-testid="add-passkey">
          {t('auth.addKey')}
        </MButton>
      </form>
    </section>
  );
}

function Codes({ security }: { security: OwnerSecurity }) {
  const { t } = useI18n();
  const { busy, factors, codes } = security;
  const remaining = factors?.recovery_codes_remaining || 0;
  return (
    <section
      id="offline-recovery-codes"
      className="m-widget"
      data-size="narrow"
      tabIndex={-1}
      aria-labelledby="m-codes"
    >
      <header className="m-w-head">
        <h2 id="m-codes">
          <Icon name="lock" size={18} />
          {t('auth.codes')}
        </h2>
      </header>
      <div className="m-w-body m-codes">
        <div className="m-codes-state" data-tone={remaining > 2 ? 'ok' : 'warn'}>
          <Icon name={remaining > 2 ? 'check' : 'alert'} size={18} />
          <div>
            <strong>{t('auth.remaining', { n: remaining })}</strong>
            <small>{t('auth.codesHelp')}</small>
          </div>
        </div>
        <p className="m-muted-line">
          {t(factors?.totp_enabled ? 'auth.codesWithPassword' : 'auth.codesEnrollment')}
        </p>
        <MButton
          tone="primary"
          size="sm"
          disabled={busy}
          onClick={() => void security.generateCodes()}
        >
          {t('auth.generate')}
        </MButton>
        {codes.length > 0 && (
          <>
            <ol data-testid="recovery-codes" className="m-recovery-codes" dir="ltr">
              {codes.map((code) => (
                <li key={code}>{code}</li>
              ))}
            </ol>
            <MButton size="sm" onClick={security.hideCodes}>
              {t('auth.hideCodes')}
            </MButton>
          </>
        )}
      </div>
    </section>
  );
}

function Fallback({ security }: { security: OwnerSecurity }) {
  const { t } = useI18n();
  const { busy, factors, seed, code, password, visible } = security;
  const otp = (
    <MField label={t('auth.code')}>
      {(control) => (
        <input
          {...control}
          data-testid="otp"
          data-config-path="security.code"
          value={code}
          onChange={(event) => security.setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          dir="ltr"
        />
      )}
    </MField>
  );
  return (
    <section className="m-widget" data-size="half" aria-labelledby="m-fallback">
      <header className="m-w-head">
        <h2 id="m-fallback">
          <Icon name="shield" size={18} />
          {t('auth.fallback')}
        </h2>
        <MChip tone={factors?.totp_enabled ? 'ok' : undefined}>
          {t(factors?.totp_enabled ? 'auth.enabled' : 'auth.disabled')}
        </MChip>
      </header>
      <div className="m-w-body m-fallback">
        <dl className="m-facts">
          <dt>{t('auth.email')}</dt>
          <dd>
            <bdi>{factors?.login_email}</bdi>
          </dd>
        </dl>
        <p className="m-muted-line">
          {t('auth.emailHelp')} {t('auth.fallbackHelp')}
        </p>
        {!factors?.totp_available ? (
          <p className="m-notice" data-tone="warn">
            {t('auth.keyMissing')}
          </p>
        ) : seed ? (
          <form
            className="m-fallback-form"
            onSubmit={(event) => {
              event.preventDefault();
              void security.verifyTotp();
            }}
          >
            <p>{t('auth.seedHelp')}</p>
            <p className="m-secret" data-testid="totp-secret" dir="ltr">
              {seed}
            </p>
            {otp}
            <MButton type="submit" tone="primary" size="sm" disabled={busy}>
              {t('auth.verify')}
            </MButton>
          </form>
        ) : (
          <form
            className="m-fallback-form"
            onSubmit={(event) => {
              event.preventDefault();
              void security.startTotp();
            }}
          >
            <MField label={t('auth.newPassword')}>
              {(control) => (
                <span className="m-password">
                  <input
                    {...control}
                    data-testid="password"
                    data-config-path="security.password"
                    type={visible ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={password}
                    onChange={(event) => security.setPassword(event.target.value)}
                    required
                    minLength={12}
                    maxLength={1024}
                  />
                  <MButton
                    size="sm"
                    tone="quiet"
                    aria-pressed={visible}
                    onClick={() => security.setVisible(!visible)}
                  >
                    {t(visible ? 'auth.hidePassword' : 'auth.showPassword')}
                  </MButton>
                </span>
              )}
            </MField>
            <div className="m-row-actions">
              <MButton type="submit" size="sm" disabled={busy}>
                {t('auth.enable')}
              </MButton>
              {factors?.totp_enabled && (
                <MButton
                  size="sm"
                  tone="danger"
                  disabled={busy}
                  onClick={() => void security.disableTotp()}
                >
                  {t('auth.disable')}
                </MButton>
              )}
            </div>
          </form>
        )}
      </div>
    </section>
  );
}

function Sessions({ security }: { security: OwnerSecurity }) {
  const { t, date } = useI18n();
  const { busy, sessions, state } = security;
  return (
    <section className="m-widget" data-size="half" aria-labelledby="m-sessions">
      <header className="m-w-head">
        <h2 id="m-sessions">
          <Icon name="globe" size={18} />
          {t('auth.sessions')}
        </h2>
        <MButton
          size="sm"
          tone="quiet"
          disabled={busy}
          onClick={() => void security.revokeSession()}
        >
          {t('auth.revokeAll')}
        </MButton>
      </header>
      <ul className="m-list">
        {sessions.map((session) => {
          const current = session.id === state.session?.id;
          return (
            <li key={session.id}>
              <span className="m-ico" data-tone={current ? 'ok' : undefined}>
                <Icon name="globe" size={16} />
              </span>
              <div>
                <strong>{current ? t('auth.current') : t('meridian.otherSession')}</strong>
                <small>
                  {t('auth.created', { date: date(session.created_at) })}
                  {session.method &&
                    ' · ' + t('meridian.signInMethod.' + methodKey(session.method))}
                </small>
              </div>
              <MButton
                size="sm"
                disabled={busy}
                onClick={() => void security.revokeSession(session.id)}
              >
                {t('auth.revoke')}
              </MButton>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function methodKey(method: string) {
  return method === 'passkey' || method === 'password_totp' ? method : 'other';
}

const eventIcons: Record<string, IconName> = {
  login: 'key',
  passkey: 'key',
  recovery: 'alert',
  totp: 'shield',
  session: 'globe',
};

function Events({ security }: { security: OwnerSecurity }) {
  const { t, date } = useI18n();
  return (
    <section className="m-widget" data-size="half" aria-labelledby="m-security-events">
      <header className="m-w-head">
        <h2 id="m-security-events">
          <Icon name="shield" size={18} />
          {t('auth.events')}
        </h2>
      </header>
      <ul data-testid="security-events" className="m-list">
        {security.events.slice(0, 20).map((event, index) => {
          const key = 'securityEvent.' + event.event;
          const icon =
            Object.entries(eventIcons).find(([prefix]) => event.event.includes(prefix))?.[1] ??
            'shield';
          return (
            <li key={index}>
              <span className="m-ico" data-tone={icon === 'alert' ? 'warn' : 'info'}>
                <Icon name={icon} size={16} />
              </span>
              <div>
                <strong>{t(key in DEFAULT_LABELS ? key : 'auth.event')}</strong>
                <small>
                  <bdi dir="ltr">{event.request_id}</bdi>
                </small>
              </div>
              <time dateTime={event.created_at}>{date(event.created_at)}</time>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
