import { interfaceLocaleCodes } from '../../../../ui/src/i18n/locales';
import { Logo } from '@ui';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ownerReturnTarget } from './navigation';
import { usePublicConfiguration } from '../configuration/PublicConfiguration';
import { siteBrand } from '../../pages/admin/settings/siteBrand';
import { ValidationIssues } from '../configuration/ValidationIssues';
import { OAuthConnections, type OAuthConnection } from './OAuthConnections';
import { PublisherTokens } from './PublisherTokens';
import type { PublisherToken } from './PublishingAccess';
import { StaffManagement } from './StaffManagement';
import { RecoveryChecklist } from './RecoveryChecklist';
import { OwnerWorkspace, OwnerPageHeading } from '../owner/OwnerWorkspace';
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { Label, Button, Field, TextInput, useI18n, type LabelKey, DEFAULT_LABELS } from '@ui';
import {
  call,
  AuthError,
  requestErrorKey,
  type FieldIssue,
  type State,
  type Key,
  type Session,
  type Factors,
  type Audit,
} from './api';
import {
  creationOptions,
  requestOptions,
  credentialJSON,
  type CreationJSON,
  type RequestJSON,
} from './webauthn';
import { useResource, type Resource } from '../../pages/public/api';
import { useAdminTheme } from '../owner/OwnerAppearance';
import { MeridianSecurity } from '../../meridian/Security';
import { dashboardURL, ownerStartScreen, type DashboardState } from '../owner/DashboardLayout';
import styles from './auth.module.css';

type Mode = 'passkey' | 'password' | 'otp' | 'recovery' | 'grant' | 'enroll';

/** The signed-in owner's security state and actions, shared by every admin theme. */
export interface OwnerSecurity {
  state: State;
  busy: boolean;
  ceremonyPending: boolean;
  cancelCeremony: () => void;
  notice: string | null;
  issues: FieldIssue[];
  validationScope: RefObject<HTMLElement | null>;
  message: RefObject<HTMLDivElement | null>;
  heading: RefObject<HTMLHeadingElement | null>;
  keys: Key[];
  sessions: Session[];
  factors: Factors | null;
  events: Audit[];
  codes: string[];
  hideCodes: () => void;
  seed: string;
  code: string;
  setCode: (code: string) => void;
  password: string;
  setPassword: (password: string) => void;
  visible: boolean;
  setVisible: (visible: boolean) => void;
  label: string;
  setLabel: (label: string) => void;
  confirm: string;
  setConfirm: (id: string) => void;
  reauthenticate: () => void;
  addPasskey: () => void;
  testPasskey: (id: string) => void;
  renamePasskey: (id: string, value: FormDataEntryValue | null) => Promise<void>;
  revokePasskey: (id: string) => Promise<void>;
  passwordOption: () => void;
  startTotp: () => Promise<void>;
  verifyTotp: () => Promise<void>;
  disableTotp: () => Promise<void>;
  generateCodes: () => Promise<void>;
  revokeSession: (id?: string) => Promise<void>;
  publishingTokens: Resource<PublisherToken[]>;
  oauthConnections: Resource<OAuthConnection[]>;
  refreshPublishingAccess: () => void;
  setState: (state: State) => void;
}

function SecurityView({ classic, security }: { classic: ReactNode; security: OwnerSecurity }) {
  return useAdminTheme() === 'meridian' ? <MeridianSecurity security={security} /> : classic;
}

export function AuthPage() {
  const { t, locale, dir, date } = useI18n();
  const navigate = useNavigate();
  const { data: configuration } = usePublicConfiguration();
  const [ceremonyPending, setCeremonyPending] = useState(false);
  const [enrolledHere, setEnrolledHere] = useState(false);
  const [state, setState] = useState<State>({ state: 'loading' });
  const [mode, setMode] = useState<Mode>('passkey');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<LabelKey | string | null>(null);
  const [issues, setIssues] = useState<FieldIssue[]>([]);
  const validationScope = useRef<HTMLElement | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [code, setCode] = useState('');
  const [grant, setGrant] = useState('');
  const [label, setLabel] = useState('');
  const [keys, setKeys] = useState<Key[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [factors, setFactors] = useState<Factors | null>(null);
  const [events, setEvents] = useState<Audit[]>([]);
  const [codes, setCodes] = useState<string[]>([]);
  const [seed, setSeed] = useState('');
  const [confirm, setConfirm] = useState('');
  const message = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const controller = useRef<AbortController | null>(null);
  const owner = state.state === 'owner';
  const adminRoot = useLocation().pathname.replace(/\/$/, '') === `/${locale}/admin`;
  const landing = useResource<DashboardState>(owner && adminRoot ? dashboardURL : undefined);
  const publishingTokens = useResource<PublisherToken[]>(
    owner ? `/api/v1/security/publisher-tokens?locale=${locale}` : undefined,
  );
  const oauthConnections = useResource<OAuthConnection[]>(
    owner ? `/api/v1/security/oauth?locale=${locale}` : undefined,
  );
  const home = ownerStartScreen(landing.data);
  useEffect(() => {
    if (adminRoot && landing.data && home !== 'security') {
      navigate(`/${locale}/admin/${home}`, { replace: true });
    }
  }, [adminRoot, home, landing.data, locale, navigate]);
  function refreshPublishingAccess() {
    publishingTokens.retry();
    oauthConnections.retry();
  }
  function error(e: unknown) {
    setIssues(e instanceof AuthError ? e.fields : []);
    if (e instanceof AuthError) {
      setNotice(
        e.code === 'rate_limited'
          ? 'auth.rate'
          : e.code === 'forbidden'
            ? 'auth.fresh'
            : e.code === 'revision_conflict'
              ? 'auth.conflict'
              : e.code === 'unauthenticated'
                ? owner
                  ? 'request.session'
                  : 'auth.failed'
                : requestErrorKey(e),
      );
    } else if (
      e instanceof DOMException &&
      (e.name === 'NotSupportedError' || e.name === 'SecurityError')
    ) {
      setNotice('auth.unsupported');
    } else if (
      e instanceof DOMException &&
      (e.name === 'NotAllowedError' || e.name === 'AbortError')
    ) {
      setNotice('auth.cancelled');
    } else {
      setNotice('auth.network');
    }
  }
  async function refresh() {
    const current = await call<State>('/session');
    setState(current);
    if (current.state === 'owner') {
      const [k, s, f, a] = await Promise.all([
        call<Key[]>('/security/passkeys'),
        call<Session[]>('/security/sessions'),
        call<Factors>('/security/factors'),
        call<Audit[]>('/security/events'),
      ]);
      setKeys(k);
      setSessions(s);
      setFactors(f);
      setEvents(a);
      setEmail(f.login_email);
    } else if (current.state === 'bootstrap' || current.state === 'recovery') {
      setMode('enroll');
    } else if (current.state === 'password') {
      setMode('otp');
    } else {
      setMode('passkey');
    }
  }
  useEffect(() => {
    refresh().catch(error);
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    if (notice) {
      message.current?.focus();
    }
  }, [notice]);
  useEffect(() => {
    heading.current?.focus();
    if (!owner) {
      setCodes([]);
      setSeed('');
    }
  }, [mode, owner]);
  async function run(fn: () => Promise<void>) {
    if (busy) {
      return;
    }
    validationScope.current = document.activeElement?.closest('form') || null;
    setIssues([]);
    setBusy(true);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      error(e);
    } finally {
      controller.current = null;
      setCeremonyPending(false);
      setBusy(false);
    }
  }
  async function finishLogin() {
    const target = ownerReturnTarget(new URLSearchParams(window.location.search).get('return'));
    if (target) {
      window.location.assign(target);
      return;
    }
    let screen = 'security';
    if (!enrolledHere) {
      try {
        screen = ownerStartScreen(await call<DashboardState>('/dashboard-layout'));
      } catch {
        // A layout lookup failure still leaves the authenticated owner in Security.
      }
    }
    void navigate(`/${locale}/admin/${screen}`, { replace: true });
  }
  async function start() {
    const next = await call<State>('/auth/start', 'POST', {}, undefined, { 'X-Blog-Request': '1' });
    return next.csrf!;
  }
  async function passkey(register = false, keyID?: string) {
    if (
      !window.PublicKeyCredential ||
      !navigator.credentials ||
      typeof navigator.credentials.create !== 'function' ||
      typeof navigator.credentials.get !== 'function' ||
      !window.isSecureContext
    ) {
      setNotice('auth.unsupported');
      return;
    }
    const token =
      register && (state.state === 'bootstrap' || state.state === 'recovery')
        ? state.csrf!
        : await start();
    const base = '/auth/passkeys/' + (register ? 'register' : keyID ? 'test' : 'login');
    controller.current = new AbortController();
    setCeremonyPending(true);
    const options = await call<{ publicKey: CreationJSON & RequestJSON }>(
      base + '/options',
      'POST',
      keyID ? { passkey_id: keyID } : {},
      token,
    );
    const credential = (await (register
      ? navigator.credentials.create({
          publicKey: creationOptions(options.publicKey),
          signal: controller.current.signal,
        })
      : navigator.credentials.get({
          publicKey: requestOptions(options.publicKey),
          signal: controller.current.signal,
        }))) as PublicKeyCredential | null;
    if (!credential) {
      throw new DOMException('Cancelled', 'NotAllowedError');
    }
    setCeremonyPending(false);
    await call<State>(
      base + '/verify',
      'POST',
      credentialJSON(credential),
      token,
      register ? { 'X-Passkey-Label': encodeURIComponent(label) } : {},
    );
    if (register) {
      setLabel('');
      if (owner) {
        await refresh();
        setNotice('auth.testRegistered');
      } else {
        setEnrolledHere(true);
        setNotice('auth.testNew');
        setMode('passkey');
        setState({ state: 'anonymous' });
        setCodes([]);
        setSeed('');
      }
    } else {
      await refresh();
      if (keyID) {
        setNotice('auth.passkeyVerified');
      } else {
        await finishLogin();
      }
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    await run(async () => {
      if (mode === 'enroll') {
        await passkey(true);
        return;
      }
      if (mode === 'grant') {
        const token = await start();
        const next = await call<State>('/auth/grant', 'POST', { grant, email }, token);
        setGrant('');
        setState({ ...next, state: 'bootstrap' });
        setMode('enroll');
        return;
      }
      if (mode === 'password') {
        const token = await start();
        const next = await call<State>('/session', 'POST', { email, password }, token);
        setPassword('');
        setState(next);
        setMode('otp');
        return;
      }
      const token = state.csrf || (await start());
      const next = await call<State>(
        mode === 'otp' ? '/session/totp' : '/session/recovery',
        'POST',
        { code },
        token,
      );
      setCode('');
      setState(next);
      if (next.state === 'owner') {
        await refresh();
        await finishLogin();
      } else {
        setMode('enroll');
      }
    });
  }
  function back() {
    setMode('passkey');
    setPassword('');
    setCode('');
    setGrant('');
    setNotice(null);
    setState({ state: 'anonymous' });
  }
  async function signout() {
    await call('/session', 'DELETE', {}, state.csrf);
    setCodes([]);
    setSeed('');
    setPassword('');
    setState({ state: 'anonymous' });
    setMode('passkey');
    void navigate(`/${locale}/login`, { replace: true });
  }
  async function mutate(path: string, method: string, body?: unknown) {
    await call(path, method, body, state.csrf);
    await refresh();
    setNotice('auth.saved');
  }
  function passwordOption() {
    setState({ state: 'anonymous' });
    setMode('password');
    setCodes([]);
    setSeed('');
  }
  function renamePasskey(id: string, value: FormDataEntryValue | null) {
    return run(() => mutate('/security/passkeys', 'PATCH', { id, label: value }));
  }
  function revokePasskey(id: string) {
    return run(async () => {
      await mutate('/security/passkeys', 'DELETE', { id });
      setConfirm('');
      setMode('passkey');
    });
  }
  function verifyTotp() {
    return run(async () => {
      await call('/security/totp/verify', 'POST', { code }, state.csrf);
      setSeed('');
      setCode('');
      setMode('passkey');
      await refresh();
      setNotice('auth.saved');
    });
  }
  function startTotp() {
    return run(async () => {
      const result = await call<{ secret: string }>(
        '/security/totp/options',
        'POST',
        { password },
        state.csrf,
      );
      setPassword('');
      setSeed(result.secret);
      setCode('');
    });
  }
  function disableTotp() {
    return run(async () => {
      await mutate('/security/totp', 'DELETE', {});
      setMode('passkey');
    });
  }
  function generateCodes() {
    return run(async () => {
      const result = await call<{ codes: string[] }>(
        '/security/recovery-codes',
        'POST',
        {},
        state.csrf,
      );
      setCodes(result.codes);
      await refresh();
      setNotice('auth.saved');
    });
  }
  function revokeSession(id?: string) {
    return run(() => mutate('/security/sessions', 'DELETE', id ? { id } : {}));
  }
  const passwordField = (
    <>
      <Field label={t(owner ? 'auth.newPassword' : 'auth.password')}>
        <TextInput
          data-testid="password"
          data-config-path="security.password"
          type={visible ? 'text' : 'password'}
          autoComplete={owner ? 'new-password' : 'current-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={owner ? 12 : undefined}
          maxLength={1024}
        />
      </Field>
      <Button aria-pressed={visible} onClick={() => setVisible(!visible)}>
        {t(visible ? 'auth.hidePassword' : 'auth.showPassword')}
      </Button>
    </>
  );
  const otpField = (
    <Field label={t('auth.code')}>
      <TextInput
        data-testid="otp"
        data-config-path="security.code"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        dir="ltr"
      />
    </Field>
  );
  const content = (
    <>
      {owner ? (
        <OwnerPageHeading
          title={t('auth.security')}
          description={t('workspace.securityHelp')}
          headingRef={heading}
        >
          <Link to={`/${locale}/admin/dashboard`} className="vb-btn vb-btn-secondary">
            {t('owner.dashboard')}
          </Link>
        </OwnerPageHeading>
      ) : (
        <h1 ref={heading} tabIndex={-1} className="ds-title">
          {t('auth.title')}
        </h1>
      )}
      {notice && !issues.length && (
        <div ref={message} tabIndex={-1} role="status" className={styles.notice}>
          {t(notice)}
        </div>
      )}
      <ValidationIssues issues={issues} scope={validationScope} />
      {busy && (
        <div role="status">
          <Label name="auth.busy" />{' '}
          {ceremonyPending && (
            <Button onClick={() => controller.current?.abort()}>
              <Label name="auth.cancel" />
            </Button>
          )}
        </div>
      )}
      {state.state === 'loading' ? (
        <p>
          <Label name="auth.busy" />
        </p>
      ) : owner ? (
        <>
          <RecoveryChecklist />
          <div className="owner-security-grid">
            <section className={styles.panel}>
              <h2>
                <Label name="auth.recoveryReadiness" />
              </h2>
              <p className={styles.help}>
                <Label name="auth.backupHelp" />
              </p>
              {factors && (
                <ul className={styles.checklist}>
                  <li>
                    <a href="#owner-passkeys">
                      {t(
                        keys.filter((key) => key.tested_at).length >= 2
                          ? 'auth.backupCheckReady'
                          : 'auth.backupCheckNeeded',
                      )}
                    </a>
                  </li>
                  <li>
                    <a href="#offline-recovery-codes">
                      {t(
                        factors.recovery_codes_remaining > 0
                          ? 'auth.codesCheckStore'
                          : 'auth.codesCheckNeeded',
                      )}
                    </a>
                  </li>
                </ul>
              )}
              <div className={styles.actions}>
                <Button disabled={busy} onClick={() => run(() => passkey())}>
                  <Label name="auth.reauth" />
                </Button>
                <Button disabled={busy} onClick={passwordOption}>
                  <Label name="auth.passwordOption" />
                </Button>
              </div>
            </section>
            <section
              id="owner-passkeys"
              className={styles.panel}
              data-config-path="security.passkeys"
              tabIndex={-1}
            >
              <h2>
                <Label name="auth.keys" />
              </h2>
              <ul className={styles.list}>
                {keys.map((key) => (
                  <li className={styles.item} key={key.id}>
                    <form
                      className={styles.form}
                      onSubmit={(e) => {
                        e.preventDefault();
                        void renamePasskey(key.id, new FormData(e.currentTarget).get('label'));
                      }}
                    >
                      <Field label={t('auth.keyLabel')}>
                        <TextInput
                          data-config-path="security.label"
                          name="label"
                          defaultValue={key.label}
                          maxLength={120}
                          required
                        />
                      </Field>
                      <p className={styles.help}>
                        {t(key.tested_at ? 'auth.tested' : 'auth.untested')} ·{' '}
                        {t('auth.created', { date: date(key.created_at) })}
                        {key.last_used_at && (
                          <> · {t('auth.lastUsed', { date: date(key.last_used_at) })}</>
                        )}
                      </p>
                      <div className={styles.actions}>
                        <Button
                          disabled={busy}
                          aria-label={t('auth.testPasskeyName', { name: key.label })}
                          onClick={() => run(() => passkey(false, key.id))}
                        >
                          <Label name="auth.testPasskey" />
                        </Button>
                        <Button type="submit" disabled={busy}>
                          <Label name="auth.rename" />
                        </Button>
                        <Button disabled={busy} onClick={() => setConfirm(key.id)}>
                          <Label name="auth.revoke" />
                        </Button>
                      </div>
                    </form>
                    {confirm === key.id && (
                      <div className={styles.actions}>
                        <Button disabled={busy} onClick={() => revokePasskey(key.id)}>
                          <Label name="auth.confirmRevoke" />
                        </Button>
                        <Button onClick={() => setConfirm('')}>
                          <Label name="auth.cancel" />
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              <form
                className={styles.form}
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => passkey(true));
                }}
              >
                <Field label={t('auth.keyLabel')}>
                  <TextInput
                    data-config-path="security.label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    maxLength={120}
                    required
                  />
                </Field>
                <Button data-testid="add-passkey" disabled={busy} type="submit">
                  <Label name="auth.addKey" />
                </Button>
              </form>
            </section>
            <section className={styles.panel}>
              <h2>
                <Label name="auth.fallback" />
              </h2>
              <p>
                <Label name="auth.email" />: <bdi>{factors?.login_email}</bdi>
              </p>
              <p className={styles.help}>
                <Label name="auth.emailHelp" /> <Label name="auth.fallbackHelp" />
              </p>
              <p>{t(factors?.totp_enabled ? 'auth.enabled' : 'auth.disabled')}</p>
              {!factors?.totp_available ? (
                <p>
                  <Label name="auth.keyMissing" />
                </p>
              ) : seed ? (
                <form
                  className={styles.form}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void verifyTotp();
                  }}
                >
                  <p>
                    <Label name="auth.seedHelp" />
                  </p>
                  <p className={styles.secret} data-testid="totp-secret" dir="ltr">
                    {seed}
                  </p>
                  {otpField}
                  <Button type="submit" disabled={busy}>
                    <Label name="auth.verify" />
                  </Button>
                </form>
              ) : (
                <form
                  className={styles.form}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void startTotp();
                  }}
                >
                  {passwordField}
                  <Button type="submit" disabled={busy}>
                    <Label name="auth.enable" />
                  </Button>
                </form>
              )}
              {factors?.totp_enabled && (
                <Button disabled={busy} onClick={() => disableTotp()}>
                  <Label name="auth.disable" />
                </Button>
              )}
            </section>
            <section id="offline-recovery-codes" className={styles.panel} tabIndex={-1}>
              <h2>
                <Label name="auth.codes" />
              </h2>
              <p className={styles.help}>
                <Label name="auth.codesHelp" />
              </p>
              <p className={styles.help}>
                <Label
                  name={factors?.totp_enabled ? 'auth.codesWithPassword' : 'auth.codesEnrollment'}
                />
              </p>
              <p>{t('auth.remaining', { n: factors?.recovery_codes_remaining || 0 })}</p>
              <Button disabled={busy} onClick={() => generateCodes()}>
                <Label name="auth.generate" />
              </Button>
              {codes.length > 0 && (
                <>
                  <ul data-testid="recovery-codes" className={styles.secret} dir="ltr">
                    {codes.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                  <Button onClick={() => setCodes([])}>
                    <Label name="auth.hideCodes" />
                  </Button>
                </>
              )}
            </section>
            <section className={styles.panel}>
              <h2>
                <Label name="auth.sessions" />
              </h2>
              <ul className={styles.list}>
                {sessions.map((session) => (
                  <li className={styles.item} key={session.id}>
                    <span>
                      {session.id === state.session?.id
                        ? t('auth.current')
                        : t('auth.created', { date: date(session.created_at) })}
                    </span>
                    <Button disabled={busy} onClick={() => revokeSession(session.id)}>
                      <Label name="auth.revoke" />
                    </Button>
                  </li>
                ))}
              </ul>
              <Button disabled={busy} onClick={() => revokeSession()}>
                <Label name="auth.revokeAll" />
              </Button>
            </section>
            <PublisherTokens
              csrf={state.csrf!}
              resource={publishingTokens}
              onChange={refreshPublishingAccess}
            />
            <StaffManagement onSession={setState} />
            <OAuthConnections
              csrf={state.csrf!}
              resource={oauthConnections}
              onChange={refreshPublishingAccess}
            />
            <section className={styles.panel}>
              <h2>
                <Label name="auth.events" />
              </h2>
              <ul data-testid="security-events" className={styles.list}>
                {events.slice(0, 20).map((e, i) => (
                  <li key={i}>
                    {t(
                      'securityEvent.' + e.event in DEFAULT_LABELS
                        ? (('securityEvent.' + e.event) as LabelKey)
                        : 'auth.event',
                    )}{' '}
                    · {date(e.created_at)}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      ) : (
        <>
          <p className={styles.help}>
            <Label name="auth.guidance" />
          </p>
          {mode === 'passkey' ? (
            <section className={styles.panel}>
              <Button
                data-testid="passkey-login"
                variant="primary"
                disabled={busy}
                onClick={() => run(() => passkey())}
              >
                <Label name="auth.passkey" />
              </Button>
              <Button disabled={busy} onClick={() => setMode('password')}>
                <Label name="auth.passwordOption" />
              </Button>
              <Button disabled={busy} onClick={() => setMode('recovery')}>
                <Label name="auth.recoveryOption" />
              </Button>
              <Button disabled={busy} onClick={() => setMode('grant')}>
                <Label name="auth.setupOption" />
              </Button>
            </section>
          ) : (
            <form className={styles.panel} onSubmit={submit}>
              {(mode === 'password' || mode === 'grant') && (
                <Field label={t('auth.email')} help={t('auth.emailHelp')}>
                  <TextInput
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    maxLength={254}
                    required
                    dir="ltr"
                  />
                </Field>
              )}
              {mode === 'password' && passwordField}
              {mode === 'otp' && otpField}
              {mode === 'recovery' && (
                <Field label={t('auth.recoveryCode')}>
                  <TextInput
                    value={code}
                    onChange={(e) => setCode(e.target.value.trim())}
                    autoComplete="off"
                    required
                    dir="ltr"
                  />
                </Field>
              )}
              {mode === 'grant' && (
                <Field label={t('auth.grant')} help={t('auth.grantHelp')}>
                  <TextInput
                    value={grant}
                    onChange={(e) => setGrant(e.target.value.trim())}
                    autoComplete="off"
                    required
                    dir="ltr"
                  />
                </Field>
              )}
              {mode === 'enroll' && (
                <>
                  <p>
                    <Label name="auth.restricted" />
                  </p>
                  <Field label={t('auth.keyLabel')}>
                    <TextInput
                      value={label}
                      onChange={(e) => setLabel(e.target.value)}
                      maxLength={120}
                      required
                    />
                  </Field>
                </>
              )}
              <Button type="submit" variant="primary" disabled={busy}>
                {t(
                  mode === 'enroll'
                    ? 'auth.enroll'
                    : mode === 'otp'
                      ? 'auth.verify'
                      : 'auth.continue',
                )}
              </Button>
              {mode === 'otp' && (
                <Button
                  disabled={busy}
                  onClick={() => {
                    setMode('recovery');
                    setCode('');
                  }}
                >
                  <Label name="auth.recoveryOption" />
                </Button>
              )}
              <Button disabled={busy} onClick={back}>
                <Label name="auth.back" />
              </Button>
            </form>
          )}
          <p className={styles.help}>
            <Label name="auth.backupHelp" />
          </p>
          <a
            href={
              configuration?.site.public_locales?.includes(locale) === false ? '/' : `/${locale}`
            }
          >
            <Label name="auth.viewSite" />
          </a>
        </>
      )}
    </>
  );
  return owner ? (
    <OwnerWorkspace
      current="security"
      csrf={state.csrf}
      busy={busy}
      mainId="content"
      className="owner-security"
      languagePath="/admin/security"
      onSignOut={() => run(signout)}
    >
      <SecurityView
        classic={content}
        security={{
          state,
          busy,
          ceremonyPending,
          cancelCeremony: () => controller.current?.abort(),
          notice,
          issues,
          validationScope,
          message,
          heading,
          keys,
          sessions,
          factors,
          events,
          codes,
          hideCodes: () => setCodes([]),
          seed,
          code,
          setCode,
          password,
          setPassword,
          visible,
          setVisible,
          label,
          setLabel,
          confirm,
          setConfirm,
          reauthenticate: () => void run(() => passkey()),
          addPasskey: () => void run(() => passkey(true)),
          testPasskey: (id) => void run(() => passkey(false, id)),
          renamePasskey,
          revokePasskey,
          passwordOption,
          startTotp,
          verifyTotp,
          disableTotp,
          generateCodes,
          revokeSession,
          publishingTokens,
          oauthConnections,
          refreshPublishingAccess,
          setState,
        }}
      />
    </OwnerWorkspace>
  ) : (
    <div className={`vb vb-login ${styles.page} ${styles.login}`} lang={locale} dir={dir}>
      <a className="vb-skip" href="#content">
        <Label name="nav.skip" />
      </a>
      <header className={`vb-login-top ${styles.header}`}>
        {configuration && <Logo brand={siteBrand(configuration.site)} href={'/' + locale} />}
        <nav className={styles.nav} aria-label={t('nav.language')}>
          {interfaceLocaleCodes.map((l) => (
            <a
              key={l}
              href={`/${l}/login`}
              lang={l}
              aria-label={t(`language.${l}`)}
              aria-current={l === locale ? 'page' : undefined}
            >
              {l === 'ar' ? 'ع' : l.toUpperCase()}
            </a>
          ))}
        </nav>
      </header>
      <main id="content" className={`vb-login-card ${styles.main}`} aria-busy={busy}>
        {content}
      </main>
    </div>
  );
}
