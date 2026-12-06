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
  url: 'http://localhost/en/admin/plugins',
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
const { Plugins } = require('../.test-output/frontend/src/features/owner/Plugins');
const {
  OwnerAppearanceContext,
} = require('../.test-output/frontend/src/features/owner/OwnerAppearance');
const L = (key, values = {}) =>
  DEFAULT_LABELS[key].en.replace(/\{(\w+)\}/g, (_, name) => values[name]);
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });
global.requestAnimationFrame = (fn) => setTimeout(fn, 0);
window.requestAnimationFrame = global.requestAnimationFrame;

const manifest = {
  version: '1.4.0',
  capabilities: ['forms.read'],
  https_hosts: ['api.example.test'],
  events: [{ name: 'lead.created', version: 1 }],
  settings: [{ name: 'limit', label: { en: 'Daily limit' }, type: 'integer' }],
};

test('Meridian Plugins lists plugins, requests and deliveries, and disables after review', async () => {
  const requests = [];
  global.fetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    requests.push({ url, method, body: options.body && JSON.parse(options.body) });
    if (url === '/api/v1/session') {
      return json({ csrf: 'csrf' });
    }
    if (url.startsWith('/api/v1/plugins/bookings/disable')) {
      return json({});
    }
    if (url.startsWith('/api/v1/plugins')) {
      return json({
        host_api_version: 2,
        catalog: { state: 'unconfigured', items: [] },
        items: [
          {
            slug: 'bookings',
            name: 'Booking requests',
            version: '1.4.0',
            api_version: 1,
            state: 'installed',
            enabled: true,
            running: true,
            row_version: 7,
            capabilities: ['forms.read'],
            manifest,
          },
          { slug: 'sitemap', name: 'Sitemap extras', version: '1.0.1', state: 'available' },
        ],
      });
    }
    if (url.startsWith('/api/v1/plugin-requests')) {
      return json({
        items: [{ id: 'r1', slug: 'notes', version: '2.0.0', sha256: 'abc', state: 'waiting' }],
      });
    }
    if (url.startsWith('/api/v1/plugin-deliveries')) {
      return json({
        items: [
          {
            id: 'd1',
            plugin: 'bookings',
            event: 'lead.created',
            state: 'failed',
            attempts: 3,
            updated_at: '2026-12-01T10:00:00Z',
            can_retry: true,
          },
        ],
      });
    }
    if (url.startsWith('/api/v1/plugin-change-review/bookings')) {
      return json({
        install_id: 'i1',
        expected_version: 7,
        current: manifest,
        current_checksum: 'c0ffee',
        settings_revisions: [],
        applied_migrations: 0,
        migration_conflict: false,
        requires_backup: false,
      });
    }
    if (url.startsWith('/api/v1/plugin-usage/')) {
      return json({ items: [] });
    }
    if (url.startsWith('/api/v1/plugin-configuration/')) {
      return json({ version: 1, values: { limit: 5 }, history: [], secrets: {} });
    }
    return json({});
  };
  const router = createMemoryRouter(
    [{ path: '*', element: React.createElement(Plugins, { csrf: 'csrf' }) }],
    { initialEntries: ['/en/admin/plugins'] },
  );
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      React.createElement(
        I18nProvider,
        { locale: 'en' },
        React.createElement(
          OwnerAppearanceContext.Provider,
          {
            value: {
              theme: 'meridian',
              selectTheme() {},
              clearTheme() {},
              menuOpen: false,
              setMenuOpen() {},
            },
          },
          React.createElement(RouterProvider, { router }),
        ),
      ),
    ),
  );
  const button = (label) =>
    [...el.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  try {
    assert.equal(el.querySelector('details'), null);
    assert.equal(el.querySelector('.owner-panel'), null);
    const installed = el.querySelectorAll('[aria-labelledby="m-plugins-installed"] .m-list > li');
    assert.equal(installed.length, 2);
    assert.ok(button(L('plugins.install')));
    assert.match(
      el.querySelector('[aria-labelledby="m-plugin-requests"]').textContent,
      /notes · 2\.0\.0/,
    );
    const delivery = el.querySelector('[aria-labelledby="m-plugin-deliveries"] tbody tr');
    assert.match(delivery.textContent, /lead\.created/);
    assert.ok(button(L('plugins.deliveries.retry')));
    const toggle = el.querySelector(
      `[role="switch"][aria-label="${L('meridian.enablePlugin', { name: 'Booking requests' })}"]`,
    );
    await act(async () => toggle.click());
    await act(async () => new Promise((resolve) => setTimeout(resolve, 5)));
    const review = el.querySelector('.m-plugin-review');
    assert.ok(review);
    assert.match(review.textContent, new RegExp(L('pluginReview.recovery.disable').slice(0, 30)));
    assert.ok(el.querySelector('.m-plugin-details input[type="number"]'));
    await act(async () => button(L('plugins.disable')).click());
    const post = requests.find((item) => item.url === '/api/v1/plugins/bookings/disable');
    assert.deepEqual(post.body, { install_id: 'i1', expected_version: 7 });
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
