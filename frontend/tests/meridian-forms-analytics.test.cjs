const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const original = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return original.call(
    this,
    request === '@ui'
      ? path.resolve(__dirname, '../.test-output/ui/src/index.js')
      : request.startsWith('@ui/')
        ? path.resolve(__dirname, '../.test-output/ui/src', request.slice(4))
        : request,
    ...args,
  );
};
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/en/admin/forms',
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
const { MeridianForms } = require('../.test-output/frontend/src/meridian/Forms');
const { MeridianAnalytics } = require('../.test-output/frontend/src/meridian/Analytics');
const L = (key) => DEFAULT_LABELS[key].en;
const response = (json) => ({ ok: true, status: 200, json: async () => json });

async function mount(element, url) {
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [url] });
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
  return {
    el,
    button: (label) =>
      [...el.querySelectorAll('button')].find((item) => item.textContent.trim() === label),
    cleanup: async () => {
      await act(async () => root.unmount());
      el.remove();
    },
  };
}

test('Meridian Forms shows a lead and saves its status', async () => {
  const requests = [];
  global.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body && JSON.parse(options.body),
    });
    if (url.startsWith('/api/v1/owner/leads') && !options.method) {
      return response({
        items: [
          {
            id: 'l1',
            form_key: 'contact',
            form_version: 2,
            locale: 'en',
            page_key: 'about',
            status: 'new',
            tags: [],
            consent: '',
            values: { name: 'Ana', message: 'A print please' },
            created_at: 1765000000,
            notified_at: 0,
          },
        ],
      });
    }
    if (url.startsWith('/api/v1/owner/forms')) {
      return response([]);
    }
    return response({});
  };
  const m = await mount(React.createElement(MeridianForms, { csrf: 'csrf' }), '/en/admin/forms');
  try {
    assert.equal(m.el.querySelector('details'), null);
    assert.match(m.el.querySelector('.m-lead-detail').textContent, /A print please/);
    const status = m.el.querySelector('.m-lead-detail select');
    await act(async () => {
      status.value = 'contacted';
      status.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    await act(async () => m.button(L('forms.save')).click());
    const patch = requests.find((r) => r.method === 'PATCH');
    assert.equal(patch.url, '/api/v1/owner/leads/l1');
    assert.equal(patch.body.status, 'contacted');
  } finally {
    await m.cleanup();
  }
});

test('Meridian Analytics saves the visitor choice from its segment', async () => {
  const requests = [];
  global.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body && JSON.parse(options.body),
    });
    return response({
      settings: {
        version: 4,
        enabled: true,
        consent: 'opt_in',
        retention_days: 30,
        exclusions: [],
      },
      totals: { page_views: 10, leads: 1 },
      days: [
        { day: '2026-12-01', page_views: 4, leads: 0 },
        { day: '2026-12-02', page_views: 6, leads: 1 },
      ],
      pages: [{ path: '/en/', page_views: 10, leads: 1 }],
    });
  };
  const m = await mount(
    React.createElement(MeridianAnalytics, { csrf: 'csrf' }),
    '/en/admin/analytics',
  );
  try {
    assert.equal(m.el.querySelectorAll('.m-table tbody tr').length, 2);
    await act(async () => m.button(L('analytics.mode.unlessDeclined')).click());
    await act(async () => m.button(L('analytics.save')).click());
    const put = requests.find((r) => r.method === 'PUT');
    assert.equal(put.body.consent, 'unless_declined');
    assert.equal(put.body.version, 4);
  } finally {
    await m.cleanup();
  }
});
