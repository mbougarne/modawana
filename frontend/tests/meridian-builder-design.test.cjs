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
  url: 'http://localhost/en/admin/editor/atlas/en',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const {
  BlockDesignFields,
  PageStylesPanel,
} = require('../.test-output/frontend/src/meridian/BlockDesign');
const { QuickInsert } = require('../.test-output/frontend/src/meridian/BuilderOverlays');
const L = (key) => DEFAULT_LABELS[key].en;

async function mount(element) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () =>
    root.render(React.createElement(I18nProvider, { initialLocale: 'en' }, element)),
  );
  return {
    container,
    rerender: (next) =>
      act(async () =>
        root.render(React.createElement(I18nProvider, { initialLocale: 'en' }, next)),
      ),
    unmount: () => act(async () => root.unmount()),
  };
}

const radio = (scope, name) =>
  [...scope.querySelectorAll('[role="radio"]')].find((node) => node.textContent === name);
const click = (node) =>
  act(async () => node.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })));

test('block design fields store core choices and gate style overrides', async () => {
  let block = { id: 'a', type: 'core.heading', version: 1, properties: { text: 'Hi', level: 2 } };
  const props = (blockStyles) => ({
    block,
    kind: 'heading',
    blockStyles,
    pickImage() {},
    change: (design) => {
      block = { ...block, design };
    },
  });
  const view = await mount(React.createElement(BlockDesignFields, props(false)));
  await click(radio(view.container, L('meridian.design.width.full')));
  assert.deepEqual(block.design, { width: 'full' });
  await view.rerender(React.createElement(BlockDesignFields, props(false)));
  await click(radio(view.container, L('meridian.design.alignCenter')));
  await view.rerender(React.createElement(BlockDesignFields, props(false)));
  await click(radio(view.container, L('meridian.design.width.normal')));
  assert.deepEqual(block.design, { align: 'center' });
  assert.ok(!view.container.textContent.includes(L('meridian.design.blockStyles')));

  block = { ...block, design: { style: { accent: '#1f5f5b' } } };
  await view.rerender(React.createElement(BlockDesignFields, props(false)));
  assert.ok(view.container.textContent.includes(L('meridian.design.stylesKept')));

  await view.rerender(React.createElement(BlockDesignFields, props(true)));
  const toggle = view.container.querySelector('.m-block-styles-toggle');
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  await click(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  const swatch = view.container.querySelector('[data-swatch="#2b44c4"]');
  await click(swatch);
  assert.equal(block.design.style.accent, '#2b44c4');
  await view.rerender(React.createElement(BlockDesignFields, props(true)));
  const reset = [...view.container.querySelectorAll('button')].find(
    (node) => node.textContent === L('meridian.design.reset'),
  );
  await click(reset);
  assert.equal(block.design, undefined);
  await view.unmount();
});

test('page styles apply a preset as editable values', async () => {
  let theme;
  const view = await mount(
    React.createElement(PageStylesPanel, { theme, change: (next) => (theme = next) }),
  );
  const harbor = view.container.querySelector('[data-preset="harbor"]');
  await click(harbor);
  assert.equal(theme.preset, 'harbor');
  assert.equal(theme.background, '#faf8f4');
  assert.equal(theme.accent, '#1f5f5b');
  await view.unmount();
});

test('quick insert filters, picks with the keyboard and closes on Escape', async () => {
  const picked = [];
  let closed = 0;
  const options = [
    { key: 'core:heading', label: 'Heading', description: 'A section title', icon: 'article' },
    { key: 'core:quote', label: 'Quote', description: 'A quotation', icon: 'quote' },
    { key: 'core:form', label: 'Form', description: 'A form', icon: 'forms', disabled: true },
  ];
  document.body.classList.add('owner-workspace');
  const view = await mount(
    React.createElement(QuickInsert, {
      anchor: { top: 10, left: 10 },
      options,
      pick: (key) => picked.push(key),
      close: () => closed++,
    }),
  );
  const input = document.querySelector('.m-quick-insert input');
  assert.equal(document.querySelectorAll('.m-quick-insert [role="option"]').length, 2);
  await act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(
      input,
      'quo',
    );
    input.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
  });
  assert.deepEqual(
    [...document.querySelectorAll('.m-quick-insert [role="option"]')].map((n) =>
      n.id.split('-').pop(),
    ),
    ['core:quote'],
  );
  const key = (name) =>
    act(async () =>
      input.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: name, bubbles: true })),
    );
  await key('Enter');
  assert.deepEqual(picked, ['core:quote']);
  await key('Escape');
  assert.equal(closed, 1);
  await view.unmount();
});
