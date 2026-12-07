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
  url: 'http://localhost/en/admin/editor/landing/en',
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
const {
  PageBlockEditor,
} = require('../.test-output/frontend/src/pages/admin/editor/PageBlockEditor');
const L = (key) => DEFAULT_LABELS[key].en;
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });

function type(field, value) {
  const proto =
    field.tagName === 'TEXTAREA' ? dom.window.HTMLTextAreaElement : dom.window.HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(field, value);
  field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

function pick(select, value) {
  select.value = value;
  select.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
}

test('the basic builder adds quote, media and text, features, products, FAQ and divider blocks', async () => {
  const originalFetch = global.fetch;
  global.fetch = async (url) =>
    String(url).startsWith('/api/v1/owner/store')
      ? response({
          settings: {},
          products: [],
          categories: [{ key: 'prints', title: 'Prints', locale: 'en', version: 1 }],
        })
      : response({ items: [], next_cursor: '' });
  let doc = { version: 1, blocks: [] };
  function Host() {
    const [value, setValue] = React.useState(doc);
    doc = value;
    return React.createElement(PageBlockEditor, {
      value,
      title: 'Home',
      summary: '',
      locale: 'en',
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
  const button = (label, scope = el) =>
    [...scope.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  const add = async (kind) => {
    const list = el.querySelector('.block-editor-list > .block-editor-actions');
    await act(async () => pick(list.querySelector('select'), kind));
    await act(async () => button(L('pageBlocks.add'), list).click());
    return [...el.querySelectorAll('.block-editor-items > li > .block-editor-card')].at(-1);
  };
  try {
    for (const kind of ['quote', 'media_text', 'features', 'products', 'faq', 'divider']) {
      assert.ok(
        [...el.querySelectorAll('.block-editor-list > .block-editor-actions option')].some(
          (option) => option.value === kind && option.textContent === L('pageBlocks.' + kind),
        ),
        kind + ' is offered',
      );
    }
    const quote = await add('quote');
    await act(async () => type(quote.querySelector('textarea'), 'Write it down'));
    const features = await add('features');
    await act(async () => type(features.querySelector('.block-editor-item input'), 'Fast'));
    await act(async () => button(L('pageBlocks.addItem'), features).click());
    assert.equal(features.querySelectorAll('.block-editor-item').length, 2);
    const items = features.querySelectorAll('.block-editor-item');
    await act(async () => button(L('pageBlocks.removeItem'), items[0]).click());
    const products = await add('products');
    await act(async () => pick(products.querySelector('select'), 'prints'));
    const faq = await add('faq');
    await act(async () => type(faq.querySelector('.block-editor-item input'), 'Shipping?'));
    await act(async () => type(faq.querySelector('.block-editor-item textarea'), 'Two days.'));
    await add('divider');
    const media = await add('media_text');
    assert.ok(button(L('pageBlocks.chooseImage'), media));

    const [q, f, p, a, d, m] = doc.blocks;
    assert.deepEqual(q.properties, { text: 'Write it down' });
    assert.equal(q.type, 'core.quote');
    assert.deepEqual(f.properties.items, [{ title: '', text: '' }]);
    assert.deepEqual(p.properties, { limit: 3, category: 'prints' });
    assert.deepEqual(a.properties.items, [{ question: 'Shipping?', answer: 'Two days.' }]);
    assert.deepEqual(d.properties, {});
    assert.equal(m.type, 'core.media_text');
  } finally {
    await act(async () => root.unmount());
    el.remove();
    global.fetch = originalFetch;
  }
});
