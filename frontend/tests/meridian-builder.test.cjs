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
  url: 'http://localhost/en/admin/editor/atlas/fr',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MeridianBlockEditor } = require('../.test-output/frontend/src/meridian/BlockEditor');
const { locateBlock, prepareDrop } = require('../.test-output/frontend/src/meridian/canvasBlocks');
const L = (key) => DEFAULT_LABELS[key].en;
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });

function type(field, value) {
  const proto =
    field.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement : dom.window.HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(field, value);
  field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

test('the Meridian builder starts from a template, adds, moves, duplicates and styles blocks', async () => {
  const originalFetch = global.fetch;
  global.fetch = async () => response({ items: [], next_cursor: '' });
  let doc = { version: 1, blocks: [] };
  function Host() {
    const [value, setValue] = React.useState(doc);
    doc = value;
    return React.createElement(MeridianBlockEditor, {
      value,
      title: 'Atlas',
      summary: 'Notes',
      locale: 'fr',
      csrf: 'test',
      onChange: setValue,
    });
  }
  const router = createMemoryRouter([{ path: '*', element: React.createElement(Host) }]);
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
  const tile = (label) =>
    [...el.querySelectorAll('.m-blocks-tile')].find(
      (item) => item.querySelector('strong').textContent === label,
    );
  const toggles = () => [...el.querySelectorAll('.m-block-toggle')];
  const actions = (index) =>
    el.querySelectorAll('.m-block')[index].querySelectorAll('.m-block-actions button');
  try {
    assert.equal(el.querySelector('details'), null);
    // An empty page opens the templates; a template fills the page in the content language.
    await act(async () => tile(L('pageBlocks.tpl.landing')).click());
    assert.deepEqual(
      doc.blocks.map((block) => block.type),
      [
        'core.hero',
        'core.features',
        'core.heading',
        'core.content_list',
        'core.quote',
        'core.call_to_action',
      ],
    );
    assert.equal(doc.blocks[0].properties.heading, 'Atlas');
    // Starter copy is in the content language and links stay on the site.
    assert.equal(doc.blocks[0].properties.eyebrow, DEFAULT_LABELS['pageBlocks.starter.eyebrow'].fr);
    assert.equal(doc.blocks[0].properties.primary.href, '/fr');
    assert.equal(doc.blocks[1].properties.heading, DEFAULT_LABELS['pageBlocks.tpl.find'].fr);
    assert.equal(toggles()[0].getAttribute('aria-expanded'), 'true');
    assert.equal(document.activeElement, toggles()[0]);
    assert.equal(el.querySelector('.m-blocks-library'), null);

    await act(async () => el.querySelector('.m-blocks-head button').click());
    await act(async () => tile(L('pageBlocks.quote')).click());
    assert.equal(doc.blocks[6].type, 'core.quote');
    assert.equal(doc.blocks[6].properties.text, DEFAULT_LABELS['pageBlocks.starter.quote'].fr);
    const body = el.querySelector('.m-block[data-open] .m-block-body');
    await act(async () => type(body.querySelector('textarea'), 'Écrire'));
    assert.equal(doc.blocks[6].properties.text, 'Écrire');
    const pull = [...body.querySelectorAll('.m-block-variant')].find((item) =>
      item.textContent.includes(L('pageBlocks.variant.pull')),
    );
    await act(async () => pull.click());
    assert.equal(doc.blocks[6].properties.variant, 'pull');
    assert.equal(pull.getAttribute('aria-checked'), 'true');

    await act(async () => actions(6)[0].click());
    assert.equal(doc.blocks[5].properties.text, 'Écrire');
    assert.equal(document.activeElement, toggles()[5]);
    await act(async () => actions(5)[2].click());
    assert.equal(doc.blocks.length, 8);
    assert.equal(doc.blocks[6].properties.text, 'Écrire');
    assert.notEqual(doc.blocks[6].id, doc.blocks[5].id);
    await act(async () => actions(6)[3].click());
    assert.deepEqual(
      doc.blocks.map((block) => block.type),
      [
        'core.hero',
        'core.features',
        'core.heading',
        'core.content_list',
        'core.quote',
        'core.quote',
        'core.call_to_action',
      ],
    );
  } finally {
    await act(async () => root.unmount());
    el.remove();
    global.fetch = originalFetch;
  }
});

test('canvas drops preserve block identity and reject cycles and excess column depth', () => {
  const heading = {
    id: 'heading',
    type: 'core.heading',
    version: 1,
    properties: { text: 'Hello', level: 2 },
  };
  const columns = {
    id: 'columns',
    type: 'core.columns',
    version: 1,
    properties: { columns: [[heading], []] },
  };
  const page = [columns];
  assert.equal(
    prepareDrop(page, { id: 'columns' }, { parent: 'columns', column: 1, index: 0 }),
    undefined,
  );
  const moved = prepareDrop(
    page,
    { id: 'heading' },
    { parent: 'columns', column: 1, index: 0 },
  ).apply();
  assert.equal(locateBlock(moved, 'heading').block, heading);
  assert.equal(locateBlock(moved, 'heading').column, 1);
  assert.equal(locateBlock(page, 'heading').column, 0);

  const nested = { ...columns, id: 'nested', properties: { columns: [[], []] } };
  const withNested = prepareDrop(
    page,
    { blocks: [nested] },
    { parent: 'columns', column: 1, index: 0 },
  ).apply();
  const tooDeep = { ...nested, id: 'too-deep' };
  assert.equal(
    prepareDrop(withNested, { blocks: [tooDeep] }, { parent: 'nested', column: 0, index: 0 }),
    undefined,
  );
});
