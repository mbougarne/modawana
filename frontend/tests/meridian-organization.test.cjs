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
  url: 'http://localhost/en/admin/taxonomy',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
global.crypto = global.crypto || require('node:crypto').webcrypto;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { Organization } = require('../.test-output/frontend/src/features/owner/Organization');
const {
  OwnerAppearanceContext,
} = require('../.test-output/frontend/src/features/owner/OwnerAppearance');
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
const L = (key) => DEFAULT_LABELS[key].en;

function setValue(field, value) {
  const proto =
    field.tagName === 'TEXTAREA'
      ? dom.window.HTMLTextAreaElement.prototype
      : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, value);
  field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

async function mount(page, requests) {
  global.fetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    requests.push({ url, method, body: options.body && JSON.parse(options.body) });
    if (url.startsWith('/api/v1/taxonomy?')) {
      return response({
        items: [
          { key: 'c1', kind: 'category', label: 'Studio', slug: 'studio', version: 2 },
          { key: 't1', kind: 'tag', label: 'linocut', slug: 'linocut', version: 1 },
        ],
      });
    }
    if (url.startsWith('/api/v1/collections?')) {
      return response({ items: [{ key: 'path', kind: 'learning', title: 'Field path' }] });
    }
    if (method === 'PUT') {
      return response({ version: 3 });
    }
    return response({ items: [] });
  };
  const router = createMemoryRouter(
    [{ path: '*', element: React.createElement(Organization, { csrf: 'csrf', page }) }],
    { initialEntries: ['/en/admin/' + page] },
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

test('Meridian categories and tags edit a term in place without details', async () => {
  const requests = [];
  const m = await mount('taxonomy', requests);
  try {
    assert.equal(m.el.querySelector('details'), null);
    assert.equal(m.el.querySelectorAll('.m-list li').length, 1);
    assert.equal(m.el.querySelectorAll('.m-tag').length, 1);
    await act(async () => m.el.querySelector('.m-tag').click());
    const label = [...m.el.querySelectorAll('input')].find((input) => input.value === 'linocut');
    await act(async () => setValue(label, 'lino'));
    await act(async () => m.button(L('owner.saveTerm')).click());
    const saved = requests.find((r) => r.method === 'PUT');
    assert.equal(saved.url, '/api/v1/taxonomy/tag/t1/en');
    assert.deepEqual(saved.body, { expected_version: 1, label: 'lino', slug: 'linocut' });
  } finally {
    await m.cleanup();
  }
});

test('Meridian collections open an editor and save a new collection', async () => {
  const requests = [];
  const m = await mount('collections', requests);
  try {
    assert.equal(m.el.querySelectorAll('.m-tile').length, 1);
    await act(async () => m.button(L('meridian.newCollection')).click());
    const title = m.el.querySelector('.m-org-editor input, .m-fieldset input');
    await act(async () => setValue(title, 'Paper and ink'));
    await act(async () => m.button(L('collection.save')).click());
    const saved = requests.find((r) => r.method === 'PUT' && r.url.includes('/workspace'));
    assert.equal(saved.body.title, 'Paper and ink');
    assert.equal(saved.body.slug, 'paper-and-ink');
    assert.equal(saved.body.kind, 'learning');
  } finally {
    await m.cleanup();
  }
});
