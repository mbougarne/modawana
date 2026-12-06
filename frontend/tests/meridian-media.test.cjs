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
  url: 'http://localhost/en/admin/media',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MeridianMediaLibrary } = require('../.test-output/frontend/src/meridian/MediaLibrary');
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
const L = (key) => DEFAULT_LABELS[key].en;
const record = (id, kind, filename) => ({
  id,
  url: '/media/' + id,
  kind,
  mime_type: kind === 'image' ? 'image/png' : 'application/pdf',
  byte_size: 2048,
  filename,
  purpose: 'content',
  width: kind === 'image' ? 320 : 0,
  height: kind === 'image' ? 200 : 0,
  created_at: '2026-12-01T10:00:00Z',
  retained_references: 2,
});

test('Meridian media filters by kind, shows the chosen file and deletes it', async () => {
  const requests = [];
  const previous = global.fetch;
  global.fetch = async (url, options = {}) => {
    requests.push({ url, method: options.method || 'GET' });
    if (url.startsWith('/api/v1/media?')) {
      return response({
        items: [record('a', 'image', 'ridge.png'), record('b', 'pdf', 'notes.pdf')],
        next_cursor: '',
      });
    }
    return response({});
  };
  window.confirm = () => true;
  const picked = [];
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: React.createElement(MeridianMediaLibrary, {
          csrf: 'csrf',
          page: true,
          onSelect: (item) => picked.push(item.id),
        }),
      },
    ],
    { initialEntries: ['/en/admin/media'] },
  );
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
    const tiles = el.querySelectorAll('.m-media-item');
    assert.equal(tiles.length, 2);
    assert.equal(tiles[0].getAttribute('aria-pressed'), 'true');
    await act(async () => tiles[1].click());
    assert.match(el.querySelector('.m-media-detail .m-facts').textContent, /notes\.pdf/);
    await act(async () => button(L('owner.select')).click());
    assert.deepEqual(picked, ['b']);
    await act(async () => button(L('owner.pdf')).click());
    assert.ok(requests.some((r) => r.url.includes('kind=pdf')));
    await act(async () => button(L('config.remove')).click());
    assert.ok(requests.some((r) => r.method === 'DELETE' && r.url.endsWith('/media/b')));
  } finally {
    await act(async () => root.unmount());
    el.remove();
    global.fetch = previous;
  }
});
