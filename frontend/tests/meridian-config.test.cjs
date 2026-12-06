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
  url: 'http://localhost/en/admin/menus',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) });
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MeridianMenus } = require('../.test-output/frontend/src/meridian/Menus');
const { MeridianSettings } = require('../.test-output/frontend/src/meridian/Settings');
const L = (key) => DEFAULT_LABELS[key].en;

const site = {
  primary: '#2B44C4',
  secondary: '#F2B33D',
  logo_mode: 'wordmark',
  wordmark: 'Atlas',
  monogram: 'A',
  logo_media_id: '',
  favicon_media_id: '',
  redirects: [],
  public_locales: ['en', 'ar', 'fr'],
  menu_icons: { home: 'menu', writing: 'code' },
};

async function mount(Screen) {
  const calls = { saved: 0 };
  function Host() {
    const [working, setWorking] = React.useState(site);
    const config = {
      page: 'menus',
      kind: 'settings',
      base: { version: 3, snapshot: site },
      working,
      setWorking,
      csrf: 'csrf',
      setCSRF() {},
      busy: false,
      notice: '',
      setNotice() {},
      issues: [],
      setIssues() {},
      preview: undefined,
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
      dirty: JSON.stringify(working) !== JSON.stringify(site),
      sitePage: false,
      changed: [],
      edit: setWorking,
      validate: async () => undefined,
      run: async (fn) => fn(),
      save: async () => {
        calls.saved++;
      },
      showHistory: async () => {},
      load: async () => {},
      cancel: () => setWorking(site),
    };
    calls.working = working;
    return React.createElement(Screen, { config });
  }
  const router = createMemoryRouter([{ path: '*', element: React.createElement(Host) }], {
    initialEntries: ['/en/admin/menus'],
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
  return {
    el,
    calls,
    button: (label) =>
      [...el.querySelectorAll('button')].find((item) => item.textContent.trim() === label),
    cleanup: async () => {
      await act(async () => root.unmount());
      el.remove();
    },
  };
}

function setValue(field, value) {
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(
    field,
    value,
  );
  field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

test('Meridian Menus edits the header structure and turns an item into a custom link', async () => {
  const m = await mount(MeridianMenus);
  try {
    assert.equal(m.el.querySelector('details'), null);
    assert.equal(m.el.querySelectorAll('.m-tree-item').length, 4);
    await act(async () => m.button(L('config.footerMenu')).click());
    assert.equal(m.el.querySelectorAll('.m-tree-item').length, 3);
    await act(async () => m.button(L('config.headerMenu')).click());
    await act(async () => m.button(L('meridian.linkKind.custom')).click());
    assert.equal(m.calls.working.header_menu[0].target, 'custom');
    const url = m.el.querySelector('.m-item-form input[dir="ltr"]');
    await act(async () => setValue(url, '/en/shop'));
    assert.equal(m.calls.working.header_menu[0].url, '/en/shop');
    const english = m.el.querySelector('.m-lang-input input[lang="en"]');
    await act(async () => setValue(english, 'Shop'));
    assert.equal(m.calls.working.header_menu[0].label.en, 'Shop');
    assert.match(m.el.querySelector('.m-nav-preview').textContent, /Shop/);
    await act(async () => m.button(L('meridian.saveMenus')).click());
    assert.equal(m.calls.saved, 1);
  } finally {
    await m.cleanup();
  }
});

test('Meridian Settings marks the edited section and saves from the bar', async () => {
  const m = await mount(MeridianSettings);
  try {
    assert.equal(m.el.querySelector('details'), null);
    assert.equal(m.el.querySelectorAll('.m-set-nav a').length, 5);
    assert.equal(m.el.querySelector('.m-savebar'), null);
    const wordmark = [...m.el.querySelectorAll('input')].find((input) => input.value === 'Atlas');
    await act(async () => setValue(wordmark, 'Atlas Editions'));
    assert.equal(m.calls.working.wordmark, 'Atlas Editions');
    const brand = m.el.querySelector('.m-set-nav a[href="#set-brand"]');
    assert.ok(brand.querySelector('.m-dirty-dot'));
    assert.match(m.el.querySelector('.m-savebar').textContent, /Brand/);
    await act(async () => m.button(L('seo.addRedirect')).click());
    assert.equal(m.calls.working.redirects.length, 1);
    await act(async () => m.button(L('config.save')).click());
    assert.equal(m.calls.saved, 1);
    await act(async () => m.button(L('config.cancel')).click());
    assert.equal(m.calls.working.wordmark, 'Atlas');
  } finally {
    await m.cleanup();
  }
});
