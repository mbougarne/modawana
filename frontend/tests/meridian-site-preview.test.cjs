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
  url: 'http://localhost/en/admin/site-preview',
});
global.window = dom.window;
global.document = dom.window.document;
global.HTMLElement = dom.window.HTMLElement;
global.IS_REACT_ACT_ENVIRONMENT = true;
global.fetch = async (url) => ({
  ok: true,
  status: 200,
  json: async () =>
    url.includes('theme-gallery')
      ? { items: [{ id: 'classic' }, { id: 'folio' }, { id: 'studio' }], store_available: false }
      : { items: [] },
});
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MeridianSitePreview } = require('../.test-output/frontend/src/meridian/SitePreview');
const L = (key) => DEFAULT_LABELS[key].en;
const site = {
  public_theme: 'classic',
  logo_mode: 'wordmark',
  wordmark: 'Atlas',
  monogram: 'A',
  logo_media_id: '',
  favicon_media_id: '',
  public_locales: ['en', 'fr'],
  public_default_locale: 'en',
  primary: '#2B44C4',
  secondary: '#F2B33D',
  menu_icons: {},
  header_menu: [],
  footer_menu: [],
  redirects: [],
  front_pages: {},
};
const localized = () => ({ en: '', fr: '', ar: '' });
const profile = {
  name: { en: 'Hiba', fr: '', ar: '' },
  headline: localized(),
  bio: localized(),
  sticker: localized(),
  portrait_media_id: '',
  portrait_alt: localized(),
  banner_media_id: '',
  banner_alt: localized(),
  banner_enabled: false,
  banner_x: 50,
  banner_y: 50,
  now: [],
  updated_month: '',
  links: [],
  main_action: null,
  experience: [],
  public_email: '',
  location: localized(),
  copyright: localized(),
  footer: localized(),
  about_key: '',
  show_now: true,
  show_writing: true,
  show_learning: true,
  writing_limit: 5,
  learning_limit: 5,
};

function fakePreview(overrides) {
  return {
    candidateID: null,
    base: { site: { version: 1, snapshot: site }, profile: { version: 1, snapshot: profile } },
    working: undefined,
    setWorking() {},
    candidate: undefined,
    setCandidate() {},
    csrf: 'token',
    setCSRF() {},
    busy: false,
    notice: '',
    issues: [],
    confirmed: false,
    setConfirmed() {},
    uploads: 0,
    setUploads() {},
    shown: undefined,
    visible: ['en', 'fr'],
    chosenContentLocale: 'en',
    setContentLocale() {},
    chosenPreviewLocale: 'en',
    setPreviewLocale() {},
    reviews: [],
    needsReview: false,
    hasChanges: false,
    destination: '/en/admin/site-preview/undefined',
    history: undefined,
    historyCursor: '',
    run: async (fn) => fn(),
    load: async () => {},
    create: async () => {},
    apply: async () => {},
    loadHistory: async () => {},
    loadRevision: async () => site,
    ...overrides,
  };
}

async function render(element) {
  const router = createMemoryRouter([{ path: '*', element }], {
    initialEntries: ['/en/admin/site-preview'],
  });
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
  return {
    el,
    cleanup: async () => {
      await act(async () => root.unmount());
      el.remove();
    },
  };
}

test('Meridian Full site preview edits a proposal in sections and prepares it', async () => {
  let working;
  let prepared = 0;
  function Host() {
    const [value, setValue] = React.useState({ site, profile, selections: [] });
    working = value;
    return React.createElement(MeridianSitePreview, {
      preview: fakePreview({
        working: value,
        shown: value,
        setWorking: setValue,
        create: async () => {
          prepared += 1;
        },
      }),
    });
  }
  const view = await render(React.createElement(Host));
  try {
    const { el } = view;
    assert.equal(el.querySelector('h1').textContent, L('sitePreview.title'));
    assert.equal(el.querySelector('details'), null);
    assert.deepEqual(
      [...el.querySelectorAll('.m-set-nav a')].map((link) => link.hash),
      [
        'theme',
        'brand',
        'languages',
        'home',
        'redirects',
        'profile',
        'menus',
        'content',
        'history',
      ].map((id) => '#sp-' + id),
    );
    const picks = [...el.querySelectorAll('.m-sp-themes [role="radio"]')];
    assert.equal(picks.length, 3);
    assert.equal(picks[0].getAttribute('aria-checked'), 'true');
    await act(async () => picks[2].click());
    assert.equal(working.site.public_theme, 'studio');
    assert.equal(
      el
        .querySelector('.m-sp-themes [aria-checked="true"]')
        .textContent.includes(L('publicTheme.studio')),
      true,
    );
    const profileSwitch = el.querySelector('#sp-theme [role="switch"]');
    await act(async () => profileSwitch.click());
    assert.deepEqual(working.site.theme_profile, { studio: true });
    const prepare = [...el.querySelectorAll('.m-page-head button')].find(
      (button) => button.textContent.trim() === L('sitePreview.create'),
    );
    await act(async () => prepare.click());
    assert.equal(prepared, 1);
  } finally {
    await view.cleanup();
  }
});

test('Meridian Full site preview reviews a candidate before applying it', async () => {
  let confirmed = false;
  let applied = 0;
  const candidate = {
    id: 'cand-1',
    site: { snapshot: { ...site, public_theme: 'folio' }, required_reviews: [], stale_reviews: [] },
    profile: { snapshot: profile, required_reviews: [], stale_reviews: [] },
    selections: [],
    site_changes: ['public_theme'],
    profile_changes: [],
    applied: false,
  };
  function Host() {
    const [ok, setOk] = React.useState(false);
    confirmed = ok;
    return React.createElement(MeridianSitePreview, {
      preview: fakePreview({
        candidate,
        shown: { site: candidate.site.snapshot, profile, selections: [] },
        working: { site, profile, selections: [] },
        hasChanges: true,
        needsReview: true,
        reviews: [{ path: 'wordmark', locale: 'fr', value: 'Carnet' }],
        confirmed: ok,
        setConfirmed: setOk,
        chosenPreviewLocale: 'fr',
        destination: '/en/admin/site-preview/cand-1',
        apply: async () => {
          applied += 1;
        },
      }),
    });
  }
  const view = await render(React.createElement(Host));
  try {
    const { el } = view;
    assert.equal(el.querySelector('.m-set-nav'), null);
    assert.deepEqual(
      [...el.querySelectorAll('.m-sp-review a.m-btn')].map((link) => link.getAttribute('href')),
      ['/en/admin/site-preview/cand-1/desktop/fr', '/en/admin/site-preview/cand-1/phone/fr'],
    );
    const apply = [...el.querySelectorAll('.m-sp-review button')].find(
      (button) => button.textContent.trim() === L('sitePreview.apply'),
    );
    assert.equal(apply.disabled, true);
    await act(async () => el.querySelector('.m-sp-review input[type="checkbox"]').click());
    assert.equal(confirmed, true);
    assert.equal(apply.disabled, false);
    await act(async () => apply.click());
    assert.equal(applied, 1);
  } finally {
    await view.cleanup();
  }
});
