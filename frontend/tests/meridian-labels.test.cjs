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
  url: 'http://localhost/en/admin/labels',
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
const { MeridianLabels } = require('../.test-output/frontend/src/meridian/Labels');
const L = (key, values = {}) =>
  DEFAULT_LABELS[key].en.replace(/\{(\w+)\}/g, (_, name) => values[name]);

test('Meridian interface labels filter the matrix and edit the chosen label per language', async () => {
  const saved = { 'owner.media': { fr: 'Médias du site' } };
  let latest;
  function Host() {
    const [working, setWorking] = React.useState(saved);
    latest = working;
    const config = {
      page: 'labels',
      kind: 'labels',
      base: { version: 2, snapshot: saved },
      working,
      setWorking,
      csrf: 'csrf',
      busy: false,
      notice: '',
      issues: [],
      preview: undefined,
      setPreview() {},
      confirmed: false,
      setConfirmed() {},
      history: [],
      nextHistory: '',
      generation: 0,
      uploads: 0,
      setUploads() {},
      dirty: JSON.stringify(working) !== JSON.stringify(saved),
      edit: setWorking,
      validate: async () => undefined,
      run: async (fn) => fn(),
      save: async () => {},
      showHistory: async () => {},
      load: async () => {},
      cancel: () => setWorking(saved),
    };
    return React.createElement(MeridianLabels, { config });
  }
  const router = createMemoryRouter([{ path: '*', element: React.createElement(Host) }], {
    initialEntries: ['/en/admin/labels'],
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
    assert.equal(el.querySelector('details'), null);
    const search = el.querySelector(`input[type="search"]`);
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(
      search,
      'owner.media',
    );
    await act(async () => search.dispatchEvent(new window.Event('input', { bubbles: true })));
    const row = [...el.querySelectorAll('.m-matrix tbody tr')].find(
      (item) => item.querySelector('code').textContent === 'owner.media',
    );
    assert.ok(row);
    const states = [...row.querySelectorAll('.m-state')].map((item) => item.dataset.state);
    assert.equal(states[0], 'current');
    assert.equal(states[1], 'custom');
    await act(async () => row.querySelector('button').click());
    assert.equal(el.querySelector('#m-label-editor code').textContent, 'owner.media');
    const arabic = el.querySelector(
      `[role="switch"][aria-label="${L('meridian.useEnglishIn', { language: 'العربية' })}"]`,
    );
    await act(async () => arabic.click());
    assert.equal(latest['owner.media'].ar, '');
    assert.equal(latest['owner.media'].fr, 'Médias du site');
    const updated = [...el.querySelectorAll('.m-matrix tbody tr')].find(
      (item) => item.querySelector('code').textContent === 'owner.media',
    );
    assert.ok(
      [...updated.querySelectorAll('.m-state')].some((item) => item.dataset.state === 'changed'),
    );
    const resets = [...el.querySelectorAll('.m-label-options button')].filter(
      (item) => item.textContent.trim() === L('labels.reset'),
    );
    await act(async () => resets.find((item) => !item.disabled).click());
    assert.equal(latest['owner.media'].fr, undefined);
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
