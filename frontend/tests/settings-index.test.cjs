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
  url: 'http://localhost/en/admin/settings',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const {
  SettingsIndex,
  changedSections,
} = require('../.test-output/frontend/src/features/configuration/SettingsIndex');
const L = (key) => DEFAULT_LABELS[key].en;

async function mount(child) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(React.createElement(I18nProvider, { locale: 'en' }, child)));
  return {
    el,
    cleanup: async () => {
      await act(async () => root.unmount());
      el.remove();
    },
  };
}

test('Changed settings are grouped by the section that edits them', () => {
  const saved = {
    primary: '#000000',
    secondary: '#ffffff',
    wordmark: 'A',
    redirects: [],
    public_locales: ['en'],
  };
  assert.deepEqual(changedSections(saved, saved), []);
  assert.deepEqual(
    changedSections({ ...saved, wordmark: 'B', primary: '#111111' }, saved).map(
      (section) => section.id,
    ),
    ['identity', 'colours'],
  );
  assert.deepEqual(
    changedSections({ ...saved, redirects: [{ from: '/en/a', to: '/en/b' }] }, saved).map(
      (section) => section.id,
    ),
    ['redirects'],
  );
});

test('The settings index marks unsaved sections and moves to a section', async () => {
  for (const id of ['languages', 'redirects', 'identity', 'colours', 'history']) {
    const section = document.createElement('section');
    section.id = 'settings-' + id;
    section.innerHTML = '<h2 tabindex="-1">' + id + '</h2>';
    section.scrollIntoView = () => {
      section.dataset.scrolled = 'true';
    };
    document.body.append(section);
  }
  const m = await mount(React.createElement(SettingsIndex, { changed: ['colours'] }));
  try {
    const links = [...m.el.querySelectorAll('.config-section-index a')];
    assert.deepEqual(
      links.map((link) => link.querySelector('span').textContent),
      [
        'config.publicLanguages',
        'seo.redirects',
        'config.identity',
        'config.colours',
        'config.history',
      ].map(L),
    );
    assert.equal(links[0].getAttribute('aria-current'), 'true');
    assert.deepEqual(
      links.map((link) => !!link.querySelector('.config-section-dirty')),
      [false, false, false, true, false],
    );
    await act(async () => links[3].click());
    assert.equal(document.getElementById('settings-colours').dataset.scrolled, 'true');
    assert.equal(document.activeElement.textContent, 'colours');
    assert.equal(links[3].getAttribute('aria-current'), 'true');
  } finally {
    await m.cleanup();
  }
});
