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
  url: 'http://localhost/en/admin/dashboard',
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
const { MeridianOverview } = require('../.test-output/frontend/src/meridian/Overview');
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });
const entry = (key, status, kind = 'article') => ({
  key,
  kind,
  locale: 'en',
  source_locale: 'en',
  title: 'Title ' + key,
  slug: key,
  status,
  version: 1,
  draft_revision_id: 'd',
  published_revision_id: status === 'draft' ? '' : 'p',
});

test('The Meridian overview shows real numbers, the pipeline and what needs attention', async () => {
  const previous = global.fetch;
  global.fetch = async (url) => {
    if (url.startsWith('/api/v1/owner/analytics')) {
      return response({
        settings: { enabled: true, consent: 'opt_in', retention_days: 30 },
        totals: { page_views: 1204, leads: 3 },
        days: [
          { day: '2026-12-01', page_views: 400, leads: 1 },
          { day: '2026-12-02', page_views: 804, leads: 2 },
        ],
        pages: [
          { path: '/en/', page_views: 800, leads: 0 },
          { path: '/en/articles/a', page_views: 404, leads: 3 },
        ],
      });
    }
    if (url.includes('status=draft')) {
      return response({
        items: [entry('a', 'draft'), entry('b', 'draft', 'lesson')],
        next_cursor: '',
      });
    }
    if (url.includes('status=published')) {
      return response({ items: [entry('c', 'published')], next_cursor: 'more' });
    }
    if (url.includes('status=changed')) {
      return response({ items: [], next_cursor: '' });
    }
    if (url.startsWith('/api/v1/owner/leads')) {
      return response({ items: [{ id: '1' }, { id: '2' }] });
    }
    if (url.startsWith('/api/v1/security/factors')) {
      return response({ totp_enabled: true, recovery_codes_remaining: 2 });
    }
    if (url.startsWith('/api/v1/owner/store/orders')) {
      return response({ orders: [] });
    }
    return response({ items: [] });
  };
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  const router = createMemoryRouter(
    [{ path: '*', element: React.createElement(MeridianOverview) }],
    { initialEntries: ['/en/admin/dashboard'] },
  );
  await act(async () =>
    root.render(
      React.createElement(
        I18nProvider,
        { locale: 'en' },
        React.createElement(RouterProvider, { router }),
      ),
    ),
  );
  try {
    const kpis = [...el.querySelectorAll('.m-kpi .m-kpi-value')].map((node) => node.textContent);
    assert.deepEqual(kpis, ['1,204', '1+', '2', '0']);
    const lanes = [...el.querySelectorAll('.m-lane')];
    assert.deepEqual(
      lanes.map((lane) => lane.querySelectorAll('.m-lane-card').length),
      [2, 0, 1],
    );
    assert.equal(
      lanes[0].querySelector('.m-lane-card').getAttribute('href'),
      '/en/admin/editor/a/en',
    );
    const attention = [...el.querySelectorAll('.m-widget')][1].textContent;
    assert.match(attention, /2 new leads/);
    assert.match(attention, /Only 2 recovery codes left/);
    assert.equal(el.querySelectorAll('.m-top-pages li').length, 2);
    assert.equal(el.querySelector('[style]'), null, 'no inline styles under the CSP');
    assert.equal(el.querySelector('details'), null);
    assert.match(el.querySelector('.m-health-score small').textContent, /50%/);
    assert.ok(DEFAULT_LABELS['meridian.pipeline']);
  } finally {
    await act(async () => root.unmount());
    el.remove();
    global.fetch = previous;
  }
});
