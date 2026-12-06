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
  url: 'http://localhost/en/admin/editorial',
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
const { MeridianEditorial } = require('../.test-output/frontend/src/meridian/Editorial');
const L = (key) => DEFAULT_LABELS[key].en;

test('Meridian Editorial AI saves the switch and daily limit', async () => {
  const requests = [];
  global.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body && JSON.parse(options.body),
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        version: 3,
        enabled: false,
        configured: true,
        key_available: true,
        daily_limit: 20,
        used: 5,
      }),
    };
  };
  const router = createMemoryRouter(
    [{ path: '*', element: React.createElement(MeridianEditorial) }],
    { initialEntries: ['/en/admin/editorial'] },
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
  try {
    const enable = [...el.querySelectorAll('[role="switch"]')].find(
      (item) => item.getAttribute('aria-label') === L('editorial.enabled'),
    );
    await act(async () => enable.click());
    const save = [...el.querySelectorAll('button')].find(
      (item) => item.textContent.trim() === L('editorial.saveSettings'),
    );
    await act(async () => save.click());
    const put = requests.find((r) => r.method === 'PUT');
    assert.equal(put.body.enabled, true);
    assert.equal(put.body.daily_limit, 20);
    assert.equal(put.body.version, 3);
    assert.equal(el.querySelector('details'), null);
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
