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
  url: 'http://localhost/en/admin/new',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
window.requestAnimationFrame = (callback) => setTimeout(callback, 0);
global.requestAnimationFrame = window.requestAnimationFrame;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { EditorPage } = require('../.test-output/frontend/src/pages/admin/editor/EditorPage');
const {
  OwnerAppearanceContext,
} = require('../.test-output/frontend/src/features/owner/OwnerAppearance');
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
const L = (key) => DEFAULT_LABELS[key].en;

function setValue(field, value) {
  const proto =
    field.tagName === 'TEXTAREA'
      ? dom.window.HTMLTextAreaElement.prototype
      : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, value);
  field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

function themed(theme, child) {
  return React.createElement(
    OwnerAppearanceContext.Provider,
    {
      value: {
        theme,
        selectTheme() {},
        clearTheme() {},
        menuOpen: false,
        setMenuOpen() {},
      },
    },
    child,
  );
}

async function mount(element) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(React.createElement(I18nProvider, { locale: 'en' }, element)));
  return {
    el,
    cleanup: async () => {
      await act(async () => root.unmount());
      el.remove();
    },
  };
}

function editorRouter() {
  return createMemoryRouter(
    [
      { path: '/en/admin/new', element: React.createElement(EditorPage, { csrf: 'test' }) },
      {
        path: '/en/admin/editor/:key/:contentLocale',
        element: React.createElement(EditorPage, { csrf: 'test' }),
      },
    ],
    { initialEntries: ['/en/admin/new'] },
  );
}

test('Meridian writes a new article in its own editor and saves it', async () => {
  const requests = [];
  const previous = global.fetch;
  let saved;
  global.fetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    const body = options.body ? JSON.parse(options.body) : undefined;
    requests.push({ url, method, body });
    if (url.startsWith('/api/v1/taxonomy/tag/') && method === 'PUT') {
      return response({ key: url.split('/')[4], kind: 'tag', label: body.label, slug: body.slug });
    }
    if (url.startsWith('/api/v1/content/') && method === 'PUT') {
      saved = body;
      return response({ revision_id: 'r1', version: 1 });
    }
    if (url.startsWith('/api/v1/content/') && saved) {
      return response({
        key: url.split('/')[4],
        kind: 'article',
        source_locale: 'en',
        locale: 'en',
        version: 1,
        revision: { ...saved, revision_id: 'r1', media: [] },
      });
    }
    return response({ items: [], next_cursor: '' });
  };
  const m = await mount(
    themed('meridian', React.createElement(RouterProvider, { router: editorRouter() })),
  );
  const button = (label, scope = m.el) =>
    [...scope.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  try {
    assert.ok(m.el.querySelector('.m-editor'));
    assert.equal(m.el.querySelector('.content-editor'), null);
    assert.equal(m.el.querySelector('details'), null);
    await act(async () => setValue(m.el.querySelector('.m-ed-title'), 'Winter edition'));
    assert.equal(m.el.querySelector('.m-slug-box input').value, 'winter-edition');
    await act(async () => setValue(m.el.querySelector('.m-md-input'), '## Plates'));
    await act(async () => button(L('editor.split')).click());
    assert.equal(m.el.querySelector('#panel-write').hidden, false);
    assert.equal(m.el.querySelector('#panel-preview').hidden, false);
    assert.equal(
      m.el.querySelector('#tab-split').getAttribute('aria-controls'),
      'panel-write panel-preview',
    );
    assert.equal(m.el.querySelector('#panel-preview h2').textContent, 'Plates');

    const tag = m.el.querySelector('.m-tag-input input');
    await act(async () => setValue(tag, 'linocut'));
    await act(async () =>
      tag.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    );
    const created = requests.find((r) => r.url.startsWith('/api/v1/taxonomy/tag/'));
    assert.equal(created.body.label, 'linocut');
    assert.equal(m.el.querySelectorAll('.m-tag-chip').length, 1);

    await act(async () => button(L('owner.save')).click());
    assert.equal(saved.title, 'Winter edition');
    assert.equal(saved.slug, 'winter-edition');
    assert.equal(saved.markdown, '## Plates');
    assert.equal(saved.tag_keys.length, 1);
  } finally {
    await m.cleanup();
    global.fetch = previous;
  }
});

test('The content draft survives a change of admin theme', async () => {
  const previous = global.fetch;
  global.fetch = async () => response({ items: [], next_cursor: '' });
  const router = editorRouter();
  let flip;
  function Switcher() {
    const [theme, setTheme] = React.useState('meridian');
    flip = setTheme;
    return themed(theme, React.createElement(RouterProvider, { router }));
  }
  const m = await mount(React.createElement(Switcher));
  try {
    await act(async () => setValue(m.el.querySelector('.m-ed-title'), 'Unsaved title'));
    await act(async () => flip('classic'));
    assert.equal(m.el.querySelector('.m-editor'), null);
    assert.equal(m.el.querySelector('.editor-title').value, 'Unsaved title');
    await act(async () => flip('meridian'));
    assert.equal(m.el.querySelector('.m-ed-title').value, 'Unsaved title');
  } finally {
    await m.cleanup();
    global.fetch = previous;
  }
});
