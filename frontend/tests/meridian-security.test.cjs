const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const fs = require('node:fs');
const os = require('node:os');
const emptyStyles = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'styles-')), 'empty.css');
fs.writeFileSync(emptyStyles, '');
require.extensions['.css'] = () => {};
const original = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return original.call(
    this,
    request === '@ui'
      ? path.resolve(__dirname, '../.test-output/ui/src/index.js')
      : request.startsWith('@ui/')
        ? path.resolve(__dirname, '../.test-output/ui/src', request.slice(4))
        : request.endsWith('.css')
          ? emptyStyles
          : request,
    ...args,
  );
};
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/en/admin/security',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
global.FormData = window.FormData;
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MeridianSecurity } = require('../.test-output/frontend/src/meridian/Security');
const L = (key, values = {}) =>
  DEFAULT_LABELS[key].en.replace(/\{(\w+)\}/g, (_, name) => values[name]);

test('Meridian Security routes passkey, code, TOTP and session actions to the shared handlers', async () => {
  global.fetch = async (url) => ({
    ok: true,
    status: 200,
    json: async () => (String(url).includes('staff') ? { members: [], invitations: [] } : null),
  });
  const calls = [];
  const record =
    (name) =>
    async (...args) => {
      calls.push([name, ...args]);
    };
  function Host() {
    const [confirm, setConfirm] = React.useState('');
    const [codes, setCodes] = React.useState([]);
    const [password, setPassword] = React.useState('');
    const [label, setLabel] = React.useState('');
    const security = {
      state: { state: 'owner', csrf: 'csrf', session: { id: 's1' } },
      busy: false,
      ceremonyPending: false,
      cancelCeremony() {},
      notice: null,
      issues: [],
      validationScope: { current: null },
      message: { current: null },
      heading: { current: null },
      keys: [
        {
          id: 'k1',
          label: 'Laptop',
          created_at: '2026-10-03T10:00:00Z',
          last_used_at: null,
          tested_at: '2026-10-03T10:00:00Z',
        },
      ],
      sessions: [
        {
          id: 's1',
          method: 'passkey',
          authenticated_at: '',
          created_at: '2026-12-01T10:00:00Z',
          expires_at: '',
        },
        {
          id: 's2',
          method: 'password_totp',
          authenticated_at: '',
          created_at: '2026-12-02T10:00:00Z',
          expires_at: '',
        },
      ],
      factors: {
        totp_enabled: false,
        totp_available: true,
        login_email: 'owner@example.test',
        recovery_codes_remaining: 2,
      },
      events: [{ event: 'login_passkey', created_at: '2026-12-01T10:00:00Z', request_id: 'r1' }],
      codes,
      hideCodes: () => setCodes([]),
      seed: '',
      code: '',
      setCode() {},
      password,
      setPassword,
      visible: false,
      setVisible() {},
      label,
      setLabel,
      confirm,
      setConfirm,
      reauthenticate: () => calls.push(['reauthenticate']),
      addPasskey: () => calls.push(['addPasskey', label]),
      testPasskey: (id) => calls.push(['testPasskey', id]),
      renamePasskey: record('renamePasskey'),
      revokePasskey: record('revokePasskey'),
      passwordOption: () => calls.push(['passwordOption']),
      startTotp: record('startTotp'),
      verifyTotp: record('verifyTotp'),
      disableTotp: record('disableTotp'),
      generateCodes: async () => {
        calls.push(['generateCodes']);
        setCodes(['aaaa-bbbb', 'cccc-dddd']);
      },
      revokeSession: record('revokeSession'),
      publishingTokens: { data: [], loading: false, retry() {} },
      oauthConnections: { data: [], loading: false, retry() {} },
      refreshPublishingAccess() {},
      setState() {},
    };
    return React.createElement(MeridianSecurity, { security });
  }
  const router = createMemoryRouter([{ path: '*', element: React.createElement(Host) }], {
    initialEntries: ['/en/admin/security'],
  });
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      React.createElement(
        I18nProvider,
        { locale: 'en' },
        React.createElement(RouterProvider, { router }),
      ),
    ),
  );
  const byLabel = (label, scope = el) =>
    [...scope.querySelectorAll('button')].find(
      (item) => item.getAttribute('aria-label') === label || item.textContent.trim() === label,
    );
  const setValue = (input, value) => {
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(
      input,
      value,
    );
    input.dispatchEvent(new window.Event('input', { bubbles: true }));
  };
  try {
    assert.equal(el.querySelector('details'), null);
    const passkeys = el.querySelector('#owner-passkeys');
    await act(async () => byLabel(L('auth.testPasskeyName', { name: 'Laptop' })).click());
    assert.deepEqual(calls.at(-1), ['testPasskey', 'k1']);
    await act(async () => byLabel(L('meridian.renameItem', { name: 'Laptop' })).click());
    const rename = passkeys.querySelector('input[name="label"]');
    await act(async () => setValue(rename, 'Work laptop'));
    await act(async () => rename.form.requestSubmit());
    assert.deepEqual(calls.at(-1), ['renamePasskey', 'k1', 'Work laptop']);
    await act(async () => byLabel(L('meridian.revokeNamed', { name: 'Laptop' })).click());
    await act(async () => byLabel(L('auth.confirmRevoke')).click());
    assert.deepEqual(calls.at(-1), ['revokePasskey', 'k1']);
    await act(async () => setValue(el.querySelector('#m-new-passkey'), 'Security key'));
    await act(async () => el.querySelector('[data-testid="add-passkey"]').click());
    assert.deepEqual(calls.at(-1), ['addPasskey', 'Security key']);
    await act(async () => byLabel(L('auth.generate')).click());
    assert.match(el.querySelector('[data-testid="recovery-codes"]').textContent, /aaaa-bbbb/);
    await act(async () =>
      setValue(el.querySelector('[data-testid="password"]'), 'correct horse battery'),
    );
    await act(async () => byLabel(L('auth.enable')).click());
    assert.deepEqual(calls.at(-1), ['startTotp']);
    const other = [...el.querySelectorAll('[aria-labelledby="m-sessions"] li')][1];
    assert.match(other.textContent, new RegExp(L('meridian.signInMethod.password_totp')));
    await act(async () => byLabel(L('auth.revoke'), other).click());
    assert.deepEqual(calls.at(-1), ['revokeSession', 's2']);
    assert.match(
      el.querySelector('[data-testid="security-events"]').textContent,
      new RegExp(L('securityEvent.login_passkey')),
    );
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
