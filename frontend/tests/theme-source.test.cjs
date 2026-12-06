const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const os = require('node:os');
const fs = require('node:fs');
// Stylesheets are bundled by webpack; in Node they load as empty modules.
const emptyStyles = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'styles-')), 'empty.css');
fs.writeFileSync(emptyStyles, '');
require.extensions['.css'] = (module) => {
  module.exports = {};
};
const original = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (request.endsWith('.css')) {
    return emptyStyles;
  }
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
  url: 'http://localhost/en/admin/themes',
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
  ThemeSourceExplorer,
} = require('../.test-output/frontend/src/pages/admin/settings/ThemeSourceExplorer');
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
const L = (key, values = {}) =>
  Object.entries(values).reduce(
    (text, [name, value]) => text.replace('{' + name + '}', value),
    DEFAULT_LABELS[key].en,
  );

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

const source = {
  digest: 'a'.repeat(64),
  base_digest: 'a'.repeat(64),
  layout_origin: 'host',
  slots: ['header', 'content', 'footer'],
  branding: { primary: '#2B44C4', secondary: '#F2B33D' },
  files: [
    {
      path: 'styles/folio.css',
      content: '.folio {\n  color: red;\n}\n.folio main { gap: 1rem; }\n',
    },
    {
      path: 'templates/page.tmpl',
      content: '<body>\n<main id="content">{{.Body}}</main>\n</body>\n',
    },
    {
      path: 'templates/article.tmpl',
      content: '{{define "article"}}<article>{{.Title}}</article>{{end}}\n',
    },
  ],
};

test('Theme code is read-only, grouped by folder, numbered, searchable and copyable', async () => {
  const originalFetch = global.fetch;
  const copied = [];
  global.fetch = async () => response(source);
  Object.defineProperty(globalThis.navigator, 'clipboard', {
    configurable: true,
    value: { writeText: async (text) => copied.push(text) },
  });
  const props = {
    id: 'folio',
    name: 'Folio',
    initialView: 'home',
    storeAvailable: false,
    version: 1,
    catalogVersion: 1,
    onClose() {},
  };
  const m = await mount(React.createElement(ThemeSourceExplorer, props));
  const button = (label) =>
    [...m.el.querySelectorAll('button')].find(
      (item) => item.textContent.trim() === label || item.getAttribute('aria-label') === label,
    );
  try {
    await act(async () => {});
    const files = m.el.querySelector('.theme-source-files');
    assert.deepEqual(
      [...files.querySelectorAll('.theme-source-folder')].map((folder) => folder.textContent),
      ['styles/', 'templates/'],
    );
    assert.equal(m.el.querySelector('textarea, [contenteditable]'), null);
    assert.equal(
      m.el.querySelector('.theme-source-readonly').textContent,
      L('themeSource.readOnly'),
    );
    assert.equal(m.el.querySelectorAll('.theme-source-gutter li').length, 4);
    const find = m.el.querySelector('.theme-source-find input');
    await act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(
        find,
        'main',
      );
      find.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    assert.equal(m.el.querySelector('mark').textContent, '.folio main { gap: 1rem; }');
    assert.ok(m.el.textContent.includes(L('themeSource.match', { n: 1, total: 1 })));
    const counts = [...files.querySelectorAll('button')].map(
      (item) => item.querySelector('.theme-source-count')?.textContent ?? '',
    );
    assert.deepEqual(counts, ['1', '1', '']);
    await act(async () => files.querySelectorAll('button')[1].click());
    assert.equal(files.querySelectorAll('button')[1].getAttribute('aria-current'), 'true');
    assert.equal(m.el.querySelector('mark').textContent, '<main id="content">{{.Body}}</main>');
    assert.equal(m.el.querySelector('.theme-source-gutter [data-current]').textContent, '2');
    await act(async () => button(L('themeSource.copy')).click());
    assert.deepEqual(copied, [source.files[1].content]);
    assert.ok(button(L('themeSource.copied')));
    assert.ok(m.el.textContent.includes(L('themeSource.previewHelp')));
  } finally {
    await m.cleanup();
    global.fetch = originalFetch;
  }
  global.fetch = async () => response(source);
  const framed = await mount(
    React.createElement(ThemeSourceExplorer, {
      ...props,
      previewSrc: '/en/admin/site-preview/x/desktop/frame/compare/folio/light/en',
    }),
  );
  try {
    await act(async () => {});
    const frame = framed.el.querySelector('.theme-source-preview iframe');
    assert.equal(
      frame.getAttribute('src'),
      '/en/admin/site-preview/x/desktop/frame/compare/folio/light/en',
    );
    assert.equal(framed.el.querySelector('.theme-source-workspace').dataset.preview, 'true');
  } finally {
    await framed.cleanup();
    global.fetch = originalFetch;
  }
});
