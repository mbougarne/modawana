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
const React = require('react');
const { act } = React;
const { createRoot } = require('react-dom/client');
const { createMemoryRouter, RouterProvider, Outlet, useNavigate } = require('react-router-dom');
const { I18nProvider } = require('../.test-output/ui/src/i18n/I18nProvider');
const { formatDate } = require('../.test-output/ui/src/i18n/locales');
const { TagInput } = require('../.test-output/ui/src/components/owner');
const { DEFAULT_LABELS } = require('../.test-output/ui/src/i18n/labels');
const { MediaLibrary } = require('../.test-output/frontend/src/features/owner/MediaLibrary');
const { EditorPage } = require('../.test-output/frontend/src/pages/admin/editor/EditorPage');
const response = (json, status = 200) => ({ ok: status < 400, status, json: async () => json });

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

test('invalid dates do not crash readers and TagInput renders without CSP-blocked inline styles', async () => {
  for (const locale of ['en', 'ar', 'fr']) {
    assert.equal(formatDate('not-a-date', locale), 'not-a-date');
    assert.ok(formatDate('2026-10-28', locale).length > 0);
  }
  const m = await mount(React.createElement(TagInput, { value: ['cpp'], onChange() {} }));
  try {
    assert.equal(m.el.querySelector('[style]'), null);
  } finally {
    await m.cleanup();
  }
});

test('busy media uploads report the second file, stop parent drops and allow the same file again', async () => {
  const previousFetch = global.fetch;
  const previousXHR = global.XMLHttpRequest;
  const requests = [];
  global.fetch = async () => response({ items: [], next_cursor: '' });
  global.XMLHttpRequest = class {
    upload = {};
    open() {}
    setRequestHeader() {}
    send(body) {
      this.body = body;
      requests.push(this);
    }
    abort() {
      this.onabort?.();
      this.onloadend?.();
    }
  };
  let parentDrops = 0;
  const file = new File(['image'], 'image.png', { type: 'image/png' });
  const m = await mount(
    React.createElement(
      'div',
      { onDrop: () => parentDrops++ },
      React.createElement(MediaLibrary, { csrf: 'test' }),
    ),
  );
  const drop = async () => {
    const e = new dom.window.Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(e, 'dataTransfer', { value: { files: [file] } });
    await act(async () => m.el.querySelector('[role="group"]').dispatchEvent(e));
  };
  try {
    await drop();
    await drop();
    assert.equal(requests.length, 1);
    assert.equal(parentDrops, 0);
    assert.equal(
      m.el.querySelector('[role="status"]').textContent,
      DEFAULT_LABELS['owner.uploadBusy'].en,
    );
    await act(async () => requests[0].abort());
    await drop();
    assert.equal(requests.length, 2);
  } finally {
    await m.cleanup();
    global.fetch = previousFetch;
    global.XMLHttpRequest = previousXHR;
  }
});

test('late editor and translation-source responses cannot replace a newer route', async () => {
  const previousFetch = global.fetch;
  for (const translation of [false, true]) {
    let resolveOld;
    let navigate;
    const old = new Promise((resolve) => {
      resolveOld = resolve;
    });
    const draft = (title) => ({
      key: title,
      kind: 'article',
      source_locale: 'en',
      locale: 'en',
      version: 1,
      published_revision_id: 'source-revision',
      revision: {
        revision_id: 'draft-id',
        title,
        slug: title,
        summary: '',
        markdown: '',
        tag_keys: [],
        media: [],
        media_presentations: [],
      },
    });
    global.fetch = async (url) => {
      if (url === '/api/v1/content/old/fr' && translation) {
        return response({ error: { code: 'not_found' } }, 404);
      }
      if (url === '/api/v1/content/old/en') {
        return old;
      }
      if (url === '/api/v1/content/new/en') {
        return response(draft('New title'));
      }
      return response({ items: [], next_cursor: '' });
    };
    function Harness() {
      navigate = useNavigate();
      return React.createElement(Outlet);
    }
    const router = createMemoryRouter(
      [
        {
          element: React.createElement(Harness),
          children: ['/:locale/admin/editor/:key/:lang', '/:locale/admin/new'].map((path) => ({
            path,
            element: React.createElement(EditorPage, { csrf: 'test' }),
          })),
        },
      ],
      {
        initialEntries: [
          translation ? '/en/admin/editor/old/fr?source=en' : '/en/admin/editor/old/en',
        ],
      },
    );
    const m = await mount(React.createElement(RouterProvider, { router }));
    try {
      await act(async () => navigate(translation ? '/en/admin/new' : '/en/admin/editor/new/en'));
      await act(async () => resolveOld(response(draft('Old title'))));
      const values = [...m.el.querySelectorAll('input, textarea')].map((input) => input.value);
      assert.ok(!values.includes('Old title'));
      if (!translation) {
        assert.ok(values.includes('New title'));
      } else {
        assert.ok(!values.includes('old'));
      }
    } finally {
      await m.cleanup();
    }
  }
  global.fetch = previousFetch;
});

test('first save retains its success notice through the new-to-existing editor route load only', async () => {
  const previousFetch = global.fetch;
  let navigate;
  let body;
  let key;
  const draft = () => ({
    key,
    kind: 'article',
    source_locale: 'en',
    locale: 'en',
    version: 1,
    revision: { ...body, revision_id: 'saved-revision', media: [], media_presentations: [] },
  });
  global.fetch = async (url, options) => {
    if (/^\/api\/v1\/content\/key-[0-9a-f-]{36}\/en$/.test(url)) {
      if (options.method === 'PUT') {
        key = url.split('/').at(-2);
        body = JSON.parse(options.body);
        return response({ revision_id: 'saved-revision', version: 1 }, 201);
      }
      return response(draft());
    }
    return response({ items: [], next_cursor: '' });
  };
  function Harness() {
    navigate = useNavigate();
    return React.createElement(Outlet);
  }
  const router = createMemoryRouter(
    [
      {
        element: React.createElement(Harness),
        children: ['/en/admin/new', '/en/admin/editor/:key/:lang'].map((path) => ({
          path,
          element: React.createElement(EditorPage, { csrf: 'test' }),
        })),
      },
    ],
    { initialEntries: ['/en/admin/new'] },
  );
  const m = await mount(React.createElement(RouterProvider, { router }));
  try {
    async function fill(node, value) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node), 'value').set.call(node, value);
        node.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
      });
    }
    assert.equal(m.el.querySelector('.owner-key'), null);
    await fill(
      m.el.querySelector('[aria-label="' + DEFAULT_LABELS['owner.title'].en + '"]'),
      'Created title',
    );
    const save = [...m.el.querySelectorAll('button')].find(
      (button) => button.textContent === DEFAULT_LABELS['owner.save'].en,
    );
    await act(async () => save.click());
    assert.equal(body.title, 'Created title');
    assert.match(key, /^key-[0-9a-f-]{36}$/);
    assert.equal(router.state.location.pathname, '/en/admin/editor/' + key + '/en');
    assert.ok(
      [...m.el.querySelectorAll('[role="status"]')].some((node) =>
        node.textContent.includes(DEFAULT_LABELS['owner.saved'].en),
      ),
    );
    assert.equal(m.el.querySelector('.owner-key').open, false);
    assert.equal(m.el.querySelector('.owner-key code').textContent, key);
    await act(async () => navigate('/en/admin/new'));
    assert.ok(
      ![...m.el.querySelectorAll('[role="status"]')].some((node) =>
        node.textContent.includes(DEFAULT_LABELS['owner.saved'].en),
      ),
    );
  } finally {
    await m.cleanup();
    global.fetch = previousFetch;
  }
});

test('standalone page builder converts Markdown, reorders with the keyboard and saves an exact preview link', async () => {
  const originalFetch = global.fetch;
  let saved;
  const draft = () => ({
    key: 'contact',
    kind: 'page',
    source_locale: 'ar',
    locale: 'ar',
    slug_locked: true,
    version: saved ? 3 : 2,
    published_revision_id: 'published-markdown',
    revision: {
      title: 'تواصل معنا',
      slug: 'contact',
      summary: 'مقدمة',
      markdown: '# مرحباً',
      page_template: 'landing',
      ...(saved || {}),
      revision_id: saved ? 'saved-blocks' : 'published-markdown',
      media: [],
      media_presentations: [],
      tag_keys: [],
    },
  });
  global.fetch = async (url, options) => {
    if (url === '/api/v1/content/contact/ar') {
      if (options.method === 'PUT') {
        saved = JSON.parse(options.body);
        return response({ revision_id: 'saved-blocks', version: 3 });
      }
      return response(draft());
    }
    return response({ items: [], next_cursor: '' });
  };
  const router = createMemoryRouter(
    [
      {
        path: '/en/admin/editor/:key/:contentLocale',
        element: React.createElement(EditorPage, { csrf: 'test' }),
      },
    ],
    { initialEntries: ['/en/admin/editor/contact/ar'] },
  );
  const m = await mount(React.createElement(RouterProvider, { router }));
  const button = (label, scope = m.el) =>
    [...scope.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  try {
    await act(async () => button('Convert Markdown to blocks').click());
    const editor = m.el.querySelector('.block-editor');
    assert.equal(editor.dir, 'rtl');
    const original = editor.querySelector('.block-editor-card');
    const originalText = original.querySelector('textarea');
    assert.equal(originalText.value, '# مرحباً');
    assert.equal(originalText.lang, 'ar');

    const types = editor.querySelector('select');
    await act(async () => {
      types.value = 'heading';
      types.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    });
    await act(async () => button('Add block', editor).click());
    const added = [...editor.querySelectorAll('.block-editor-card')][1];
    assert.ok(added);
    assert.equal(document.activeElement, added);
    await act(async () => {
      const field = added.querySelector('input');
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, 'value').set.call(
        field,
        'عنوان إضافي',
      );
      field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
    });
    await act(async () => {
      added.focus();
      added.dispatchEvent(
        new dom.window.KeyboardEvent('keydown', {
          key: 'ArrowUp',
          altKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    assert.equal(editor.querySelector('.block-editor-card').id, added.id);
    assert.equal(document.activeElement.id, added.id);
    const addedID = added.id.replace('page-block-', '');
    const choose = (group, value) =>
      act(async () =>
        editor.querySelector(`input[name="${group}-${addedID}"][value="${value}"]`).click(),
      );
    await choose('variant', 'ruled');
    await choose('variant', 'display');
    await choose('surface', 'inverted');
    await choose('surface', '');
    assert.equal(editor.querySelector(`input[name="variant-${addedID}"]:checked`).value, 'display');

    await act(async () => button('Writing and learning', editor).click());
    const columns = editor.querySelectorAll('.block-editor-items > li > .block-editor-card')[2];
    assert.equal(document.activeElement, columns);

    await act(async () => button(DEFAULT_LABELS['owner.save'].en).click());
    assert.equal(saved.expected_version, 2);
    assert.equal(saved.body_format, 'blocks');
    assert.equal(saved.markdown, '');
    assert.equal(saved.page_template, 'landing');
    assert.equal(saved.page_blocks.blocks[0].id, added.id.replace('page-block-', ''));
    assert.equal(saved.page_blocks.blocks[0].properties.variant, 'display');
    assert.equal('surface' in saved.page_blocks.blocks[0].properties, false);
    assert.equal(saved.page_blocks.blocks[1].properties.markdown, '# مرحباً');
    const sections = saved.page_blocks.blocks[2].properties.columns;
    assert.equal(sections[0][0].properties.text, DEFAULT_LABELS['page.writing'].ar);
    assert.equal(sections[1][1].properties.section, 'learning');
    const preview = m.el.querySelector('#panel-preview a');
    assert.equal(preview.getAttribute('href'), '/en/admin/page-preview/contact/ar/saved-blocks');
    await act(async () => button(DEFAULT_LABELS['owner.preview'].en).click());
    assert.equal(
      m.el.querySelector('iframe').getAttribute('src'),
      `${preview.getAttribute('href')}?embedded=1`,
    );
    await act(async () => button(DEFAULT_LABELS['sitePreview.phone'].en).click());
    assert.equal(m.el.querySelector('.page-revision-canvas').dataset.width, 'phone');
    assert.ok(m.el.querySelector('a[href="/ar/pages/contact"]'));
  } finally {
    await m.cleanup();
    global.fetch = originalFetch;
  }
});

test('Editor keeps cover, search, sharing, translations and revisions in the main column', async () => {
  const originalFetch = global.fetch;
  const requests = [];
  global.fetch = async (url, options = {}) => {
    requests.push([url, options.method || 'GET']);
    if (url === '/api/v1/content/winter/en') {
      return response({
        key: 'winter',
        kind: 'article',
        source_locale: 'en',
        locale: 'en',
        version: 4,
        revision: {
          revision_id: 'rev-4',
          title: 'Winter edition',
          slug: 'winter-edition',
          summary: 'How the prints were made.',
          markdown: 'Body',
          cover_media_id: 'cover-image',
          seo: { description: 'Thirty signed prints.' },
          media: [],
          media_presentations: [],
          tag_keys: [],
        },
      });
    }
    if (url.startsWith('/api/v1/content/winter/en/revisions')) {
      return response({
        items: [{ revision_id: 'rev-3', title: 'Winter edition', created_at: '2026-12-01' }],
        next_cursor: '',
      });
    }
    return response({ items: [], next_cursor: '' });
  };
  const router = createMemoryRouter(
    [
      {
        path: '/en/admin/editor/:key/:contentLocale',
        element: React.createElement(EditorPage, { csrf: 'test' }),
      },
    ],
    { initialEntries: ['/en/admin/editor/winter/en'] },
  );
  const m = await mount(React.createElement(RouterProvider, { router }));
  const button = (label, scope = m.el) =>
    [...scope.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  try {
    const column = m.el.querySelector('.editor-writing-column');
    assert.deepEqual(
      [...column.querySelectorAll('.editor-cards > .editor-card')].map(
        (card) => card.id || card.className,
      ),
      [
        'editor-cover',
        'editor-search',
        'editor-social',
        'owner-panel editor-card editor-translations',
        'owner-panel editor-card editor-history',
      ],
    );
    assert.equal(m.el.querySelector('#tab-cover'), null);
    assert.equal(m.el.querySelector('.editor-sidebar #editor-search'), null);
    const slug = m.el.querySelector('.editor-slug');
    assert.equal(slug.querySelector('bdi').textContent, '/en/articles/winter-edition');
    assert.equal(
      slug.querySelector('.vb-visually-hidden').textContent,
      DEFAULT_LABELS['owner.slug'].en,
    );
    const search = m.el.querySelector('#editor-search .editor-serp');
    assert.ok(search.textContent.includes('Winter edition'));
    assert.ok(search.textContent.includes('Thirty signed prints.'));
    const social = m.el.querySelector('#editor-social');
    assert.equal(social.querySelector('img').getAttribute('src'), '/media/cover-image');
    assert.ok(social.textContent.includes(DEFAULT_LABELS['seo.coverImage'].en));
    const translations = m.el.querySelector('.editor-translations');
    assert.equal(
      translations.querySelector('[aria-current="page"]').getAttribute('href'),
      '/en/admin/editor/winter/en?source=en',
    );
    const history = m.el.querySelector('.editor-cards .editor-history');
    await act(async () => button(DEFAULT_LABELS['editor.showRevisions'].en, history).click());
    assert.ok(requests.some(([url]) => url.startsWith('/api/v1/content/winter/en/revisions')));
    assert.ok(button(DEFAULT_LABELS['owner.restore'].en, history));
  } finally {
    await m.cleanup();
    global.fetch = originalFetch;
  }
});
