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
  url: 'http://localhost/en/admin/posts',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
dom.window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
dom.window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { OwnerPosts } = require('../.test-output/frontend/src/features/owner/OwnerPosts');
const {
  OwnerAppearanceContext,
} = require('../.test-output/frontend/src/features/owner/OwnerAppearance');
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
const L = (key) => DEFAULT_LABELS[key].en;
const entry = (key, status) => ({
  key,
  kind: 'article',
  locale: 'en',
  source_locale: 'en',
  title: 'Title ' + key,
  slug: key,
  status,
  version: 2,
  draft_revision_id: 'draft-' + key,
  published_revision_id: status === 'draft' ? '' : 'live-' + key,
});

test('Meridian Writing filters by status, selects rows and confirms a bulk publish without details', async () => {
  const requests = [];
  const previous = global.fetch;
  global.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body && JSON.parse(options.body),
    });
    if (url.startsWith('/api/v1/content/bulk-publication')) {
      return response({ changed: 2, unchanged: 0 });
    }
    if (url.startsWith('/api/v1/content?')) {
      return response({ items: [entry('a', 'draft'), entry('b', 'changed')], next_cursor: '' });
    }
    return response({});
  };
  const router = createMemoryRouter(
    [{ path: '*', element: React.createElement(OwnerPosts, { csrf: 'test' }) }],
    { initialEntries: ['/en/admin/posts'] },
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
    assert.ok(el.querySelector('.m-content-list'));
    assert.equal(el.querySelector('details'), null);
    assert.equal(el.querySelectorAll('.m-content-table tbody tr').length, 2);
    await act(async () => button(L('owner.draft')).click());
    assert.equal(router.state.location.search, '?status=draft');
    assert.ok(requests.some((r) => r.url.includes('status=draft')));
    assert.equal(el.querySelector('.m-bulk'), null);
    const boxes = el.querySelectorAll('.m-content-table tbody input[type="checkbox"]');
    await act(async () => boxes[0].click());
    await act(async () => boxes[1].click());
    assert.match(el.querySelector('.m-bulk [role="status"]').textContent, /2/);
    await act(async () => button(L('owner.publish')).click());
    const dialog = el.querySelector('dialog.m-modal');
    assert.equal(dialog.open, true);
    assert.equal(dialog.querySelectorAll('.m-check-list li').length, 2);
    await act(async () => button(L('bulk.confirmApply')).click());
    const bulk = requests.find((r) => r.url.startsWith('/api/v1/content/bulk-publication'));
    assert.equal(bulk.body.operation, 'publish');
    assert.deepEqual(
      bulk.body.items.map((item) => item.revision_id),
      ['draft-a', 'draft-b'],
    );
    assert.equal(dialog.open, false);
    assert.match(el.querySelector('.m-notice[role="status"]').textContent, /2/);
  } finally {
    await act(async () => root.unmount());
    el.remove();
    global.fetch = previous;
  }
});
