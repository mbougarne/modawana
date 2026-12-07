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
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const {
  MeridianNewToken,
  MeridianPublisherTokens,
  MeridianStaff,
  MeridianOAuth,
} = require('../.test-output/frontend/src/meridian/Access');
const {
  usePublisherTokens,
} = require('../.test-output/frontend/src/features/auth/PublisherTokens');

// Security owns the token state and places the list and the form in different columns.
function Tokens({ resource }) {
  const tokens = usePublisherTokens({ csrf: 'csrf', onChange() {} });
  return React.createElement(
    React.Fragment,
    null,
    React.createElement(MeridianPublisherTokens, { tokens, resource }),
    React.createElement(MeridianNewToken, { tokens }),
  );
}
const L = (key, values = {}) =>
  DEFAULT_LABELS[key].en.replace(/\{(\w+)\}/g, (_, name) => values[name]);
const json = (body) => ({ ok: true, status: 200, json: async () => body });

const access = {
  scopes: ['draft'],
  collection_destinations: [{ key: 'notes', title: 'Field notes' }],
  allow_articles: false,
};

test('Meridian publishing tokens, staff and OAuth send the shared requests', async () => {
  const requests = [];
  global.fetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    requests.push({ url, method, body: options.body && JSON.parse(options.body) });
    if (url === '/api/v1/session') {
      return json({ csrf: 'csrf' });
    }
    if (url === '/api/v1/security/publisher-tokens' && method === 'POST') {
      return json({ secret: 'pub_secret_value' });
    }
    if (url.startsWith('/api/v1/staff/management/invitations') && method === 'POST') {
      return json({ token: 'invite-token' });
    }
    if (url.startsWith('/api/v1/staff/management')) {
      return json({ members: [{ id: 'm1', name: 'Amal', role: 'editor' }], invitations: [] });
    }
    return json({});
  };
  const tokens = {
    data: [
      {
        ...access,
        id: 't1',
        label: 'Desk app',
        expires_at: '2027-01-01T00:00:00Z',
        active_connections: 1,
      },
    ],
    loading: false,
    retry() {},
  };
  const grants = {
    data: [
      {
        ...access,
        id: 'g1',
        label: 'Desk app',
        expires_at: '2027-01-01T00:00:00Z',
        token_expires_at: '2027-01-01T00:00:00Z',
        redirect_uri: 'https://client.example.test/callback',
      },
    ],
    loading: false,
    retry() {},
  };
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: React.createElement(
          'div',
          null,
          React.createElement(Tokens, { resource: tokens }),
          React.createElement(MeridianStaff, { onSession() {} }),
          React.createElement(MeridianOAuth, { csrf: 'csrf', resource: grants, onChange() {} }),
        ),
      },
    ],
    { initialEntries: ['/en/admin/security'] },
  );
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
  const button = (label, scope = el) =>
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
    assert.match(
      el.querySelector('[aria-labelledby="m-publisher-tokens"]').textContent,
      /Field notes/,
    );
    const form = el.querySelector('[aria-labelledby="m-new-token"]');
    await act(async () =>
      setValue(form.querySelector('[data-config-path="security.token_label"]'), 'Phone'),
    );
    await act(async () =>
      el.querySelector(`[role="switch"][aria-label="${L('publisher.articles')}"]`).click(),
    );
    await act(async () => button(L('publisher.create'), form).click());
    const created = requests.find(
      (item) => item.url === '/api/v1/security/publisher-tokens' && item.method === 'POST',
    );
    assert.deepEqual(created.body, {
      label: 'Phone',
      scopes: ['draft'],
      collections: [],
      allow_articles: true,
      days: 90,
    });
    assert.equal(form.querySelector('textarea').value, 'pub_secret_value');
    await act(async () => button(L('meridian.revokeNamed', { name: 'Desk app' })).click());
    assert.deepEqual(requests.at(-1).body, { id: 't1' });
    const staff = el.querySelector('[aria-labelledby="m-staff"]');
    await act(async () => setValue(staff.querySelector('input'), 'Sami'));
    await act(async () => button(L('staff.invite'), staff).click());
    const invited = requests.find(
      (item) => item.url === '/api/v1/staff/management/invitations' && item.method === 'POST',
    );
    assert.deepEqual(invited.body, { name: 'Sami', role: 'editor' });
    assert.match(staff.querySelector('input[readonly]').value, /\/en\/staff#invite=invite-token$/);
    const oauth = el.querySelector('[aria-labelledby="m-oauth"]');
    await act(async () => button(L('oauth.disconnect'), oauth).click());
    const disconnected = requests.find((item) => item.url === '/api/v1/security/oauth');
    assert.deepEqual(disconnected.body, { id: 'g1' });
    assert.equal(disconnected.method, 'DELETE');
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
