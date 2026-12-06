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
  url: 'http://localhost/en/admin/profile',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ items: [] }) });
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MeridianProfile } = require('../.test-output/frontend/src/meridian/Profile');
const L = (key) => DEFAULT_LABELS[key].en;
const localized = () => ({ en: '', fr: '', ar: '' });
const profile = {
  name: { en: 'Hiba', fr: '', ar: '' },
  headline: localized(),
  bio: localized(),
  sticker: localized(),
  portrait_media_id: '',
  portrait_alt: localized(),
  banner_media_id: '',
  banner_alt: localized(),
  banner_enabled: false,
  banner_x: 50,
  banner_y: 50,
  now: [],
  updated_month: '',
  links: [],
  main_action: null,
  experience: [],
  public_email: '',
  location: localized(),
  copyright: localized(),
  footer: localized(),
  about_key: '',
  show_now: true,
  show_writing: true,
  show_learning: true,
  writing_limit: 5,
  learning_limit: 5,
};

function setValue(field, value) {
  Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(
    field,
    value,
  );
  field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

test('Meridian Profile edits one language at a time and adds rows', async () => {
  let working;
  function Host() {
    const [value, setValue] = React.useState(profile);
    working = value;
    const config = {
      page: 'profile',
      kind: 'profile',
      base: { version: 1, snapshot: profile },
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
      dirty: false,
      sitePage: false,
      changed: [],
      edit: setValue,
      validate: async () => undefined,
      run: async (fn) => fn(),
      save: async () => {},
      showHistory: async () => {},
      load: async () => {},
      cancel: () => {},
    };
    return React.createElement(MeridianProfile, { config });
  }
  const router = createMemoryRouter([{ path: '*', element: React.createElement(Host) }], {
    initialEntries: ['/en/admin/profile'],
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
  const button = (label) =>
    [...el.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  try {
    assert.equal(el.querySelector('details'), null);
    await act(async () => button(L('language.fr')).click());
    const name = el.querySelector('input[lang="fr"]');
    await act(async () => setValue(name, 'Hiba M.'));
    assert.deepEqual(working.name, { en: 'Hiba', fr: 'Hiba M.', ar: '' });
    await act(async () => button(L('config.addRow')).click());
    assert.equal(working.now.length, 1);
    await act(async () => button(L('config.addLink')).click());
    assert.equal(working.links.length, 1);
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
