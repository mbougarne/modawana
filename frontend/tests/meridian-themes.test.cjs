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
  url: 'http://localhost/en/admin/themes',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
global.fetch = async (url) => ({
  ok: true,
  status: 200,
  json: async () =>
    url.includes('theme-gallery')
      ? { items: [{ id: 'classic' }, { id: 'folio' }, { id: 'studio' }], store_available: false }
      : { items: [] },
});
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MeridianThemes } = require('../.test-output/frontend/src/meridian/Themes');
const L = (key) => DEFAULT_LABELS[key].en;
const site = { public_theme: 'classic', primary: '#2B44C4', secondary: '#F2B33D', menu_icons: {} };

test('Meridian Themes stages a theme and its profile option for saving', async () => {
  let working;
  function Host() {
    const [value, setValue] = React.useState(site);
    working = value;
    const config = {
      page: 'themes',
      kind: 'settings',
      base: { version: 1, snapshot: site },
      working: value,
      setWorking: setValue,
      csrf: '',
      setCSRF() {},
      busy: false,
      notice: '',
      setNotice() {},
      issues: [],
      setIssues() {},
      setPreview() {},
      confirmed: false,
      setConfirmed() {},
      history: [],
      nextHistory: '',
      generation: 0,
      setGeneration() {},
      uploads: 0,
      setUploads() {},
      catalogVersion: 0,
      setCatalogVersion() {},
      dirty: JSON.stringify(value) !== JSON.stringify(site),
      sitePage: false,
      changed: [],
      edit: setValue,
      validate: async () => undefined,
      run: async (fn) => fn(),
      save: async () => {},
      showHistory: async () => {},
      load: async () => {},
      cancel: () => setValue(site),
    };
    return React.createElement(MeridianThemes, { config });
  }
  const router = createMemoryRouter([{ path: '*', element: React.createElement(Host) }], {
    initialEntries: ['/en/admin/themes'],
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
  try {
    const tiles = el.querySelectorAll('.m-tile');
    assert.equal(tiles.length, 3);
    assert.match(tiles[0].textContent, new RegExp(L('meridian.live')));
    const use = [...tiles[1].querySelectorAll('button')].find(
      (button) => button.textContent.trim() === L('meridian.useTheme'),
    );
    await act(async () => use.click());
    assert.equal(working.public_theme, 'folio');
    assert.ok(el.querySelectorAll('.m-tile')[1].hasAttribute('data-active'));
    const profile = el.querySelector('[role="switch"]');
    assert.equal(profile.getAttribute('aria-checked'), 'false');
    await act(async () => profile.click());
    assert.deepEqual(working.theme_profile, { folio: true });
    assert.equal(el.querySelector('details'), null);
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
