const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const Module = require('node:module');
const fs = require('node:fs');
const os = require('node:os');
const emptyStyles = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'styles-')), 'empty.css');
fs.writeFileSync(emptyStyles, '');
require.extensions['.css'] = () => {};
const original = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return original.call(
    this,
    request === '@ui'
      ? path.resolve(__dirname, '../.test-output/ui/src/index.js')
      : request.startsWith('@ui/')
        ? path.resolve(__dirname, '../.test-output/ui/src', request.slice(4))
        : request.endsWith('.css')
          ? emptyStyles
          : request,
    ...args,
  );
};
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><html><body></body></html>', {
  url: 'http://localhost/en/admin/social',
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
const {
  SocialPublishing,
} = require('../.test-output/frontend/src/features/owner/SocialPublishing');
const {
  OwnerAppearanceContext,
} = require('../.test-output/frontend/src/features/owner/OwnerAppearance');
const L = (key) => DEFAULT_LABELS[key].en;
const response = (json) => ({ ok: true, status: 200, json: async () => json });
global.crypto = global.crypto || require('node:crypto').webcrypto;

function button(el, label) {
  return [...el.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
}

function change(control, value) {
  const proto =
    control.tagName === 'SELECT'
      ? window.HTMLSelectElement.prototype
      : control.tagName === 'TEXTAREA'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(control, value);
  control.dispatchEvent(
    new window.Event(control.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }),
  );
}

test('Meridian Social lists accounts and history, then previews and sends a post', async () => {
  const requests = [];
  global.fetch = async (url, options = {}) => {
    requests.push({
      url,
      method: options.method || 'GET',
      body: options.body && JSON.parse(options.body),
    });
    if (url.startsWith('/api/v1/owner/social/connection')) {
      return response({
        destinations: [
          {
            provider: 'mastodon',
            instance: 'https://example.social',
            text_limit: 500,
            requires_image: false,
            connection: { id: 'c1', instance: 'https://example.social', account: 'atlas', url: '' },
          },
          { provider: 'x', instance: '', text_limit: 280, requires_image: false },
        ],
      });
    }
    if (url.startsWith('/api/v1/owner/social/content')) {
      return response({ items: [{ key: 'ridge', revision_id: 'r1', title: 'Ridge notes' }] });
    }
    if (url === '/api/v1/owner/social/preview') {
      return response({
        body: 'Walking the ridge https://example.test/ridge',
        path: '/en/ridge',
        destination: 'atlas@example.social',
      });
    }
    if (url === '/api/v1/owner/social/schedule') {
      return response({});
    }
    return response({
      items: [
        {
          id: 'p1',
          provider: 'mastodon',
          destination: 'atlas@example.social',
          body: 'Earlier post',
          locale: 'en',
          status: 'failed',
          reason: 'provider_rejected',
          scheduled_at: '2026-12-01T10:00:00Z',
          updated_at: '2026-12-01T10:00:00Z',
          attempts: 2,
          can_cancel: false,
        },
      ],
    });
  };
  const router = createMemoryRouter(
    [{ path: '*', element: React.createElement(SocialPublishing, { csrf: 'csrf' }) }],
    { initialEntries: ['/en/admin/social'] },
  );
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  await act(async () =>
    root.render(
      React.createElement(
        I18nProvider,
        { locale: 'en' },
        React.createElement(
          OwnerAppearanceContext.Provider,
          {
            value: {
              theme: 'meridian',
              selectTheme() {},
              clearTheme() {},
              menuOpen: false,
              setMenuOpen() {},
            },
          },
          React.createElement(RouterProvider, { router }),
        ),
      ),
    ),
  );
  try {
    assert.equal(el.querySelector('.vb-card'), null);
    const accounts = el.querySelectorAll('.m-widget[aria-labelledby="m-social-accounts"] li');
    assert.equal(accounts.length, 2);
    assert.match(accounts[1].textContent, new RegExp(L('meridian.notConnected')));
    assert.ok(button(accounts[1], L('social.connect')));
    const post = el.querySelector('.m-social-post');
    assert.match(post.textContent, new RegExp(L('social.status.failed')));
    assert.match(post.textContent, new RegExp(L('social.reason.provider_rejected')));
    assert.equal(el.querySelector('#m-social-compose'), null);
    await act(async () => button(el, L('meridian.newPost')).click());
    const form = el.querySelector('form[aria-labelledby="m-social-compose"]');
    assert.ok(form);
    assert.equal(document.activeElement.id, 'm-social-compose');
    const selects = form.querySelectorAll('select');
    await act(async () => change(selects[2], 'ridge'));
    await act(async () => change(form.querySelector('textarea'), 'Walking the ridge'));
    await act(async () => button(form, L('social.preview')).click());
    const preview = el.querySelector('.m-social-card');
    assert.match(preview.textContent, /Walking the ridge/);
    await act(async () => button(el, L('social.send')).click());
    const sent = requests.find((item) => item.url === '/api/v1/owner/social/schedule');
    assert.equal(sent.body.connection_id, 'c1');
    assert.equal(sent.body.key, 'ridge');
    assert.equal(sent.body.text, 'Walking the ridge');
    assert.match(el.textContent, new RegExp(L('social.queued')));
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
