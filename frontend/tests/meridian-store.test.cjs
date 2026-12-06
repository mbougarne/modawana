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
  url: 'http://localhost/en/admin/store',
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
const { MeridianStore } = require('../.test-output/frontend/src/meridian/Store');
const L = (key) => DEFAULT_LABELS[key].en;
const response = (json) => ({ ok: true, status: 200, json: async () => json });

test('Meridian Store lists products and switches to orders through the address', async () => {
  global.fetch = async (url) =>
    url.startsWith('/api/v1/owner/store/orders')
      ? response({
          orders: [{ reference: 'R-1', created_at: 1765000000, expires_at: 0, status: 'paid' }],
        })
      : response({
          settings: { currency: 'USD', digits: 2, version: 1 },
          categories: [],
          products: [
            { key: 'contour', title: 'Contour', localized: true, published: true },
            { key: 'notes', title: '', localized: false, published: false },
          ],
        });
  const router = createMemoryRouter(
    [{ path: '*', element: React.createElement(MeridianStore, { csrf: 'csrf' }) }],
    { initialEntries: ['/en/admin/store'] },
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
    const rows = el.querySelectorAll('.m-table tbody tr');
    assert.equal(rows.length, 2);
    assert.equal(
      rows[0].querySelector('a').getAttribute('href'),
      '/en/admin/store/products/contour/en',
    );
    assert.match(rows[1].textContent, new RegExp(L('store.missingLocale')));
    const orders = [...el.querySelectorAll('.m-tabs button')].find(
      (button) => button.textContent === L('checkout.orders'),
    );
    await act(async () => orders.click());
    assert.equal(router.state.location.search, '?view=orders');
    assert.match(el.querySelector('.m-orders').textContent, /R-1/);
    assert.equal(el.querySelector('details'), null);
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
