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
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MenuSettings } = require('../.test-output/frontend/src/pages/admin/settings/MenuSettings');
const {
  FieldIssues,
} = require('../.test-output/frontend/src/features/configuration/ValidationIssues');
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
const L = (key, values = {}) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace('{' + name + '}', value),
    DEFAULT_LABELS[key].en,
  );
global.fetch = async () => response({ items: [] });
let uuid = 0;
Object.defineProperty(globalThis.crypto, 'randomUUID', {
  configurable: true,
  value: () => 'new-' + ++uuid,
});

function Harness({ initial, issues = [] }) {
  const [value, setValue] = React.useState(initial);
  Harness.value = value;
  return React.createElement(
    FieldIssues.Provider,
    { value: issues },
    React.createElement(MenuSettings, { value, onChange: setValue }),
  );
}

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

const site = { menu_icons: {}, empty_sections: [] };

test('Menus show a compact structure, edit the selected item and keep two levels', async () => {
  const m = await mount(React.createElement(Harness, { initial: site }));
  const header = () => m.el.querySelectorAll('.config-menu-editor')[0];
  const rows = () => [...header().querySelectorAll('.config-menu-row')];
  const names = () =>
    rows().map((row) => row.querySelector('strong').textContent + ':' + row.dataset.depth);
  const press = (row, label) =>
    act(async () =>
      [...row.querySelectorAll('button')]
        .find((b) => b.getAttribute('aria-label') === label)
        .click(),
    );
  try {
    assert.deepEqual(
      names(),
      ['Writing:0', 'Learning:0', 'Docs:0', 'About:0'].map((name) => {
        const [slot] = name.split(':');
        return DEFAULT_LABELS['slot.' + slot.toLowerCase()].en + ':0';
      }),
    );
    assert.equal(rows()[0].dataset.selected, 'true');
    assert.equal(
      header().querySelector('.config-menu-item legend').textContent,
      L('config.menuItemSettings'),
    );
    const learning = DEFAULT_LABELS['slot.learning'].en;
    await press(rows()[1], L('config.nestItem', { item: learning }));
    assert.deepEqual(
      Harness.value.header_menu.map((item) => item.target),
      ['writing', 'docs', 'about'],
    );
    assert.deepEqual(
      Harness.value.header_menu[0].children.map((item) => item.target),
      ['learning'],
    );
    assert.equal(rows()[1].dataset.depth, '1');
    const writing = DEFAULT_LABELS['slot.writing'].en;
    assert.equal(
      [...rows()[0].querySelectorAll('button')].find(
        (b) => b.getAttribute('aria-label') === L('config.nestItem', { item: writing }),
      ).disabled,
      true,
    );
    await press(rows()[1], L('config.unnestItem', { item: learning }));
    assert.deepEqual(
      Harness.value.header_menu.map((item) => item.target),
      ['writing', 'learning', 'docs', 'about'],
    );
    await press(rows()[3], L('config.moveItemUp', { item: DEFAULT_LABELS['slot.about'].en }));
    assert.deepEqual(
      Harness.value.header_menu.map((item) => item.target),
      ['writing', 'learning', 'about', 'docs'],
    );
    const add = [...header().querySelectorAll('button')].find(
      (b) => b.textContent.trim() === L('config.addLink'),
    );
    await act(async () => add.click());
    assert.equal(rows().at(-1).dataset.selected, 'true');
    assert.equal(Harness.value.header_menu.at(-1).target, 'custom');
    assert.ok(header().textContent.includes(L('config.menuCapacity', { n: 5 })));
    const preview = header().querySelector('.config-menu-preview nav');
    assert.equal(preview.querySelectorAll(':scope > ul > li').length, 5);
  } finally {
    await m.cleanup();
  }
});

test('A validation issue selects the menu item that holds it', async () => {
  const initial = {
    ...site,
    header_menu: [
      { id: 'a', target: 'writing' },
      {
        id: 'b',
        target: 'custom',
        url: 'nope',
        label: { en: 'Shop' },
        children: [{ id: 'c', target: 'custom', url: '', label: {} }],
      },
    ],
  };
  const m = await mount(
    React.createElement(Harness, {
      initial,
      issues: [{ path: 'header_menu.1.children.0.url', code: 'url' }],
    }),
  );
  try {
    const header = m.el.querySelectorAll('.config-menu-editor')[0];
    const selected = header.querySelector('.config-menu-row[data-selected]');
    assert.equal(selected.dataset.depth, '1');
    assert.equal(selected.dataset.invalid, 'true');
    assert.equal(
      header
        .querySelector('[data-config-path="header_menu.1.children.0.url"]')
        .getAttribute('aria-invalid'),
      'true',
    );
  } finally {
    await m.cleanup();
  }
});
