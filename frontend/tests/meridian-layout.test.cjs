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
  url: 'http://localhost/en/admin/layout',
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
const { ThemeProvider } = require('../.test-output/ui/src/theme/ThemeProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const {
  DashboardLayoutSettings,
} = require('../.test-output/frontend/src/features/owner/DashboardScreens');
const {
  DashboardLayoutContext,
} = require('../.test-output/frontend/src/features/owner/DashboardLayout');
const {
  OwnerAppearanceContext,
} = require('../.test-output/frontend/src/features/owner/OwnerAppearance');
const L = (key, values = {}) =>
  DEFAULT_LABELS[key].en.replace(/\{(\w+)\}/g, (_, name) => values[name]);

test('Meridian Dashboard layout hides, moves and renames items, then saves the personal layout', async () => {
  const requests = [];
  let reloads = 0;
  global.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body && JSON.parse(options.body),
    });
    return { ok: true, status: 200, json: async () => ({}) };
  };
  const state = {
    site: { version: 1, layout: null },
    personal: { version: 4, layout: null },
    registry: {
      navigation: [{ id: 'posts' }, { id: 'media' }, { id: 'social' }],
      widgets: [{ id: 'content' }, { id: 'plugins' }],
    },
  };
  const router = createMemoryRouter(
    [{ path: '*', element: React.createElement(DashboardLayoutSettings, { csrf: 'csrf' }) }],
    { initialEntries: ['/en/admin/layout'] },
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
          ThemeProvider,
          { initial: 'light' },
          React.createElement(
            DashboardLayoutContext.Provider,
            { value: { state, reload: () => reloads++ } },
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
      ),
    ),
  );
  try {
    assert.equal(el.querySelector('details'), null);
    assert.equal(el.querySelector('.owner-panel'), null);
    const items = el.querySelectorAll(
      '.m-widget[aria-labelledby="m-layout-navigation"] .m-layout-item',
    );
    assert.equal(items.length, 3);
    const media = L('owner.media');
    const show = el.querySelector(
      `[role="switch"][aria-label="${L('meridian.showItem', { name: media })}"]`,
    );
    await act(async () => show.click());
    const up = el.querySelector(`[aria-label="${L('ownerLayout.up', { name: media })}"]`);
    await act(async () => up.click());
    const rename = el.querySelector(
      `[aria-label="${L('meridian.renameItem', { name: L('owner.social') })}"]`,
    );
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(
      rename,
      'Share',
    );
    await act(async () => rename.dispatchEvent(new window.Event('input', { bubbles: true })));
    const compact = [...el.querySelectorAll('[role="radio"]')].find(
      (item) => item.textContent.trim() === L('ownerLayout.compact'),
    );
    await act(async () => compact.click());
    assert.equal(compact.getAttribute('aria-checked'), 'true');
    const save = [...el.querySelectorAll('button')].find(
      (item) => item.textContent.trim() === L('ownerLayout.save'),
    );
    await act(async () => save.click());
    const put = requests.find((item) => item.method === 'PUT');
    assert.equal(put.body.scope, 'personal');
    assert.equal(put.body.expected_version, 4);
    assert.deepEqual(
      put.body.layout.navigation.map((item) => item.id),
      ['media', 'posts', 'social'],
    );
    assert.equal(put.body.layout.navigation[0].hidden, true);
    assert.deepEqual(put.body.layout.navigation[2].rename, { en: 'Share' });
    assert.equal(put.body.layout.appearance.density, 'compact');
    assert.equal(reloads, 1);
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
