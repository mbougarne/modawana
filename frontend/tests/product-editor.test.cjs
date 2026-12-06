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
  url: 'http://localhost/en/admin/store',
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
const { ProductEditor } = require('../.test-output/frontend/src/features/owner/ProductEditor');
const {
  OwnerAppearanceContext,
} = require('../.test-output/frontend/src/features/owner/OwnerAppearance');
const { markdownEdit } = require('../.test-output/ui/src/editor/markdown');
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

function setValue(field, value) {
  const proto =
    field.tagName === 'TEXTAREA'
      ? dom.window.HTMLTextAreaElement.prototype
      : dom.window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(field, value);
  field.dispatchEvent(new dom.window.Event('input', { bubbles: true }));
}

const workspace = {
  settings: { version: 1, enabled: true, currency: 'USD', digits: 2 },
  categories: [{ key: 'prints', locale: 'fr', title: 'Tirages', version: 1 }],
  products: [],
};
const product = {
  key: 'contour',
  locale: 'fr',
  version: 3,
  slug: 'courbes',
  title: 'Courbes',
  description: 'Signed print',
  category: 'prints',
  images: [],
  published: true,
  published_version: 3,
  public_url: '/fr/store/courbes',
  variants: [
    {
      sku: 'C-A4',
      labels: { en: 'A4', fr: 'A4' },
      price_minor: 4200,
      active: true,
      version: 1,
      stock: 9,
      reserved: 1,
    },
  ],
};

function router(entry, requests) {
  global.fetch = async (url, options = {}) => {
    const method = options.method || 'GET';
    const body =
      options.body && typeof options.body === 'string' ? JSON.parse(options.body) : undefined;
    requests.push({ url, method, body });
    if (url.startsWith('/api/v1/owner/store?')) {
      return response(workspace);
    }
    if (url === '/api/v1/owner/store/products/contour/fr' && method === 'GET') {
      return response(product);
    }
    if (url === '/api/v1/owner/store/products/contour/fr' && method === 'PUT') {
      return response({ ...product, ...body, version: 4, published_version: 3 });
    }
    if (url === '/api/v1/owner/store/products/new-print/fr' && method === 'PUT') {
      return response({
        ...product,
        ...body,
        key: 'new-print',
        version: 1,
        published: false,
        published_version: 0,
        variants: [],
      });
    }
    if (url.startsWith('/api/v1/owner/store/products/contour/variants/') && method === 'PUT') {
      return response({
        ...body,
        sku: decodeURIComponent(url.split('/').pop()),
        stock: 0,
        reserved: 0,
        version: 1,
      });
    }
    if (url === '/api/v1/owner/store/inventory/C-A4') {
      if (method === 'POST') {
        return response({
          id: body.id,
          sku: 'C-A4',
          actor: 'owner',
          before: 9,
          after: 9 + body.delta,
          delta: body.delta,
          reason: body.reason,
          created_at: '2026-12-06',
        });
      }
      return response([]);
    }
    return response({}, 404);
  };
  const memory = createMemoryRouter(
    ['/:locale/admin/store/products/:key/:productLocale', '/:locale/admin/store/new'].map(
      (path) => ({
        path,
        element: React.createElement(ProductEditor, { csrf: 'test' }),
      }),
    ),
    { initialEntries: [entry] },
  );
  return memory;
}

test('Strikethrough wraps the selection like bold and italic', () => {
  assert.deepEqual(markdownEdit('a print', 2, 7, 'strike'), {
    value: 'a ~~print~~',
    selectionStart: 4,
    selectionEnd: 9,
  });
});

test('Product editor saves the draft, keeps publishing locked while dirty and saves variants in minor units', async () => {
  const requests = [];
  const memory = router('/en/admin/store/products/contour/fr', requests);
  const m = await mount(React.createElement(RouterProvider, { router: memory }));
  const button = (label, scope = m.el) =>
    [...scope.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  try {
    const address = m.el.querySelector('.editor-address');
    assert.equal(address.querySelector('bdi').textContent, '/fr/store/');
    assert.equal(address.querySelector('input').value, 'courbes');
    const toolbar = m.el.querySelector('.product-description [role="toolbar"]');
    assert.deepEqual(
      [...toolbar.querySelectorAll('button')].map((item) => item.getAttribute('aria-label')),
      ['toolbar.bold', 'toolbar.italic', 'toolbar.strike', 'toolbar.ul'].map(
        (key) => DEFAULT_LABELS[key].en,
      ),
    );
    assert.equal(button(L('owner.publish')).disabled, true);
    const description = m.el.querySelector('.product-description-input');
    await act(async () => setValue(description, 'Signed print\n\nFramed'));
    assert.equal(button(L('owner.publish')).disabled, true);
    await act(async () => button(L('owner.save')).click());
    const saved = requests.find(
      (r) => r.method === 'PUT' && r.url.endsWith('/products/contour/fr'),
    );
    assert.deepEqual(saved.body, {
      version: 3,
      slug: 'courbes',
      title: 'Courbes',
      description: 'Signed print\n\nFramed',
      category: 'prints',
      images: [],
    });
    assert.equal(button(L('owner.publish')).disabled, false);

    const rows = m.el.querySelectorAll('.product-variant');
    assert.equal(rows[0].querySelector('input[inputmode="decimal"]').value, '42.00');
    await act(async () => button(L('store.newVariant')).click());
    const fresh = m.el.querySelectorAll('.product-variant')[1];
    const [label, code, price] = fresh.querySelectorAll('.product-variant-fields input');
    await act(async () => {
      setValue(label, 'A3');
      setValue(code, 'c a3');
      setValue(price, '64.5');
    });
    assert.equal(fresh.querySelector('.product-variant-issue').textContent, L('store.skuInvalid'));
    assert.equal(button(L('store.saveVariant'), fresh).disabled, true);
    await act(async () => setValue(code, 'c-a3'));
    assert.equal(code.value, 'C-A3');
    await act(async () => button(L('store.saveVariant'), fresh).click());
    const variant = requests.find((r) => r.url.endsWith('/variants/C-A3'));
    assert.deepEqual(variant.body, {
      version: 0,
      labels: { fr: 'A3' },
      active: true,
      price_minor: 6450,
    });

    const first = m.el.querySelector('.product-variant');
    await act(async () => button(L('store.adjustStock'), first).click());
    const stock = first.querySelector('.product-stock');
    const [delta, reason] = stock.querySelectorAll('input');
    const apply = button(L('store.adjust'), stock);
    await act(async () => setValue(delta, '-9'));
    assert.equal(
      stock.querySelector('.product-variant-issue').textContent,
      L('store.belowReserved', { quantity: 1 }),
    );
    await act(async () => {
      setValue(delta, '5');
      setValue(reason, 'Restock');
    });
    assert.equal(apply.disabled, false);
    await act(async () => apply.click());
    const adjustment = requests.find(
      (r) => r.method === 'POST' && r.url.endsWith('/inventory/C-A4'),
    );
    assert.equal(adjustment.body.delta, 5);
    assert.equal(adjustment.body.reason, 'Restock');
    assert.match(adjustment.body.id, /^[0-9a-f]{32}$/);
  } finally {
    await m.cleanup();
  }
});

test('A new product needs a valid key and name, then opens at its own address', async () => {
  const requests = [];
  const memory = router('/en/admin/store/new?language=fr', requests);
  const m = await mount(React.createElement(RouterProvider, { router: memory }));
  const button = (label) =>
    [...m.el.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  try {
    const save = button(L('owner.save'));
    assert.equal(save.disabled, true);
    await act(async () => setValue(m.el.querySelector('.editor-title'), 'New print'));
    assert.equal(m.el.querySelector('.editor-address input').value, 'new-print');
    const key = [...m.el.querySelectorAll('.editor-sidebar input')][0];
    await act(async () => setValue(key, 'New Print'));
    assert.equal(button(L('owner.save')).disabled, true);
    await act(async () => setValue(key, 'new-print'));
    await act(async () => button(L('owner.save')).click());
    assert.ok(
      requests.some(
        (r) => r.method === 'PUT' && r.url === '/api/v1/owner/store/products/new-print/fr',
      ),
    );
    assert.equal(memory.state.location.pathname, '/en/admin/store/products/new-print/fr');
  } finally {
    await m.cleanup();
  }
});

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

test('Meridian shows its own product view and saves, publishes and stocks through the same draft', async () => {
  const requests = [];
  const memory = router('/en/admin/store/products/contour/fr', requests);
  const m = await mount(
    themed('meridian', React.createElement(RouterProvider, { router: memory })),
  );
  const button = (label, scope = m.el) =>
    [...scope.querySelectorAll('button')].find((item) => item.textContent.trim() === label);
  try {
    assert.ok(m.el.querySelector('.m-editor'));
    assert.equal(m.el.querySelector('.product-editor'), null);
    assert.equal(m.el.querySelector('details'), null);
    assert.equal(m.el.querySelector('.m-slug-box input').value, 'courbes');
    assert.equal(
      m.el.querySelector('.m-lang-tabs [aria-current="page"]').getAttribute('lang'),
      'fr',
    );
    assert.deepEqual(
      [...m.el.querySelectorAll('.m-md-toolbar button')].map((item) =>
        item.getAttribute('aria-label'),
      ),
      ['toolbar.bold', 'toolbar.italic', 'toolbar.strike', 'toolbar.ul'].map(
        (key) => DEFAULT_LABELS[key].en,
      ),
    );
    const publish = () => button(L('owner.publish'));
    assert.equal(button(L('owner.save')).disabled, true, 'nothing to save yet');
    await act(async () =>
      setValue(m.el.querySelector('.m-mini-editor textarea'), 'Signed print\n\nFramed'),
    );
    assert.equal(publish().disabled, true, 'publishing waits for the save');
    await act(async () => button(L('owner.save')).click());
    const saved = requests.find(
      (r) => r.method === 'PUT' && r.url.endsWith('/products/contour/fr'),
    );
    assert.equal(saved.body.description, 'Signed print\n\nFramed');
    assert.equal(publish().disabled, false);

    const card = m.el.querySelector('#m-product-variants');
    const toggle = card.querySelector('.m-card-head button');
    assert.equal(toggle.getAttribute('aria-expanded'), 'true');
    await act(async () => toggle.click());
    assert.equal(card.querySelector('.m-card-body').hidden, true);
    await act(async () => toggle.click());

    await act(async () => button(L('store.newVariant')).click());
    const fresh = [...card.querySelectorAll('tbody tr')].at(-1);
    await act(async () => {
      setValue(fresh.querySelector(`[aria-label="${L('store.variantLabel')}"]`), 'A3');
      setValue(fresh.querySelector(`[aria-label="${L('store.sku')}"]`), 'c-a3');
      setValue(fresh.querySelector('input[inputmode="decimal"]'), '64.5');
    });
    await act(async () => button(L('store.saveVariant'), fresh).click());
    const variant = requests.find((r) => r.url.endsWith('/variants/C-A3'));
    assert.deepEqual(variant.body, {
      version: 0,
      labels: { fr: 'A3' },
      active: true,
      price_minor: 6450,
    });
    const onSale = card.querySelector('[role="switch"]');
    assert.equal(onSale.getAttribute('aria-checked'), 'true');

    const first = card.querySelector('tbody tr');
    await act(async () => button(L('store.adjustStock'), first).click());
    const stock = card.querySelector('.m-variant-stock');
    const [delta, reason] = stock.querySelectorAll('input');
    await act(async () => {
      setValue(delta, '5');
      setValue(reason, 'Restock');
    });
    await act(async () => button(L('store.adjust'), stock).click());
    const adjustment = requests.find(
      (r) => r.method === 'POST' && r.url.endsWith('/inventory/C-A4'),
    );
    assert.equal(adjustment.body.delta, 5);
  } finally {
    await m.cleanup();
  }
});

test('The product draft survives a change of admin theme', async () => {
  const requests = [];
  const memory = router('/en/admin/store/products/contour/fr', requests);
  let flip;
  function Switcher() {
    const [theme, setTheme] = React.useState('meridian');
    flip = setTheme;
    return themed(theme, React.createElement(RouterProvider, { router: memory }));
  }
  const m = await mount(React.createElement(Switcher));
  try {
    await act(async () => setValue(m.el.querySelector('.m-mini-editor textarea'), 'Unsaved words'));
    await act(async () => flip('classic'));
    assert.equal(m.el.querySelector('.m-editor'), null);
    assert.equal(m.el.querySelector('.product-description-input').value, 'Unsaved words');
  } finally {
    await m.cleanup();
  }
});
