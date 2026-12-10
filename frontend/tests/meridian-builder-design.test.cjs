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
const { BlockDesignFields } = require('../.test-output/frontend/src/meridian/BlockDesign');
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

test('block design fields store core choices and keep extension styles', async () => {
  let block = { id: 'a', type: 'core.heading', version: 1, properties: { text: 'Hi', level: 2 } };
  const props = (styles) => ({
    block,
    kind: 'heading',
    visual: false,
    styles,
    pickImage() {},
    change: (design) => {
      block = { ...block, design };
    },
  });
  const view = await mount(React.createElement(BlockDesignFields, props()));
  await click(radio(view.container, L('meridian.design.width.full')));
  assert.deepEqual(block.design, { width: 'full' });
  await view.rerender(React.createElement(BlockDesignFields, props()));
  await click(radio(view.container, L('meridian.design.alignCenter')));
  await view.rerender(React.createElement(BlockDesignFields, props()));
  await click(radio(view.container, L('meridian.design.width.normal')));
  assert.deepEqual(block.design, { align: 'center' });
  assert.ok(!view.container.textContent.includes(L('meridian.design.stylesKept')));

  // Stored style overrides stay without a builder extension and are explained.
  block = { ...block, design: { style: { accent: '#1f5f5b' } } };
  await view.rerender(React.createElement(BlockDesignFields, props()));
  assert.ok(view.container.textContent.includes(L('meridian.design.stylesKept')));
  await view.rerender(
    React.createElement(BlockDesignFields, props(React.createElement('p', null, 'extension'))),
  );
  assert.ok(view.container.textContent.includes('extension'));
  assert.ok(!view.container.textContent.includes(L('meridian.design.stylesKept')));
  await view.unmount();
});
