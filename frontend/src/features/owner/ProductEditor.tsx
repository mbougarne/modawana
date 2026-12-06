import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Field, I18nProvider, MarkdownToolbar, useI18n, type Locale } from '@ui';
import { markdownEdit, type MarkdownAction } from '@ui/editor/markdown';
import { isLocale, localeCodes } from '../../../../ui/src/i18n/locales';
import type {
  StockAdjustment,
  StoreDraft,
  StoreDraftInput,
  StoreSettings,
  StoreVariant,
  StoreVariantInput,
  StoreWorkspace,
} from '../../api/store';
import { AuthError, call, requestErrorKey } from '../auth/api';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { MarkdownReader } from '../markdown/MarkdownReader';
import { slugFromTitle } from '../content/slug';
import { useOwnerLeaveGuard } from './useOwnerLeaveGuard';
import { useAdminTheme } from './OwnerAppearance';
import { MeridianProductEditor } from '../../meridian/ProductEditor';

const root = '/owner/store';
const productKey = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const sku = /^[A-Z0-9][A-Z0-9._-]{0,47}$/;
const descriptionActions: MarkdownAction[] = ['bold', 'italic', 'strike', 'ul'];

const fields = (d: StoreDraftInput): StoreDraftInput => ({
  version: d.version,
  slug: d.slug,
  title: d.title,
  description: d.description,
  category: d.category,
  images: d.images,
});

const blank = (key: string, locale: Locale): StoreDraft => ({
  key,
  locale,
  version: 0,
  slug: '',
  title: '',
  description: '',
  category: '',
  images: [],
  variants: [],
  published: false,
  published_version: 0,
});

// Prices are entered in the store currency and stored in its minor unit.
function toMinor(value: string, digits: number) {
  const number = Number(value.replace(',', '.'));
  return Number.isFinite(number) ? Math.round(number * 10 ** digits) : NaN;
}
function fromMinor(minor: number, digits: number) {
  return (minor / 10 ** digits).toFixed(digits);
}

/** Product draft state and actions, shared by every admin theme's product view. */
export function useProductEditor(csrf: string) {
  const { locale } = useI18n();
  const params = useParams();
  const navigate = useNavigate();
  const [query] = useSearchParams();
  // A new product starts in the catalog language chosen in the store list.
  const requested = params.productLocale ?? query.get('language') ?? '';
  const lang: Locale = isLocale(requested) ? requested : locale;
  const [newKey, setNewKey] = useState('');
  const key = params.key ?? newKey;
  const path = root + '/products/' + encodeURIComponent(key) + '/' + lang;
  const workspace = useResource<StoreWorkspace>(
    '/api/v1' + root + '?' + new URLSearchParams({ locale: lang }),
  );
  const loaded = useResource<StoreDraft>(params.key ? '/api/v1' + path : undefined);
  const [server, setServer] = useState<StoreDraft | undefined>(() =>
    params.key ? undefined : blank('', lang),
  );
  const [draft, setDraft] = useState<StoreDraftInput>(() => fields(blank('', lang)));
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const slugManual = useRef(false);
  useEffect(() => {
    if (loaded.data) {
      setServer(loaded.data);
      setDraft(fields(loaded.data));
      slugManual.current = !!loaded.data.slug;
    }
  }, [loaded.data]);
  const dirty = !!server && JSON.stringify(fields(server)) !== JSON.stringify(draft);
  const replaceSavedRoute = useOwnerLeaveGuard(dirty);
  const settings = workspace.data?.settings;
  const product = server;
  const live = !!product && product.published && product.published_version === product.version;
  const canSave =
    !busy && !!draft.title.trim() && !!draft.slug.trim() && (!!params.key || productKey.test(key));

  function change<K extends keyof StoreDraftInput>(field: K, value: StoreDraftInput[K]) {
    setDraft((old) => ({ ...old, [field]: value }));
    setNotice('');
  }
  function setTitle(title: string) {
    setDraft((old) => ({
      ...old,
      title,
      slug: slugManual.current ? old.slug : slugFromTitle(title),
    }));
  }
  function setSlug(slug: string) {
    slugManual.current = true;
    change('slug', slug);
  }
  function format(el: HTMLTextAreaElement | null, action: MarkdownAction) {
    if (!el) {
      return;
    }
    const edit = markdownEdit(draft.description, el.selectionStart, el.selectionEnd, action);
    change('description', edit.value);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    });
  }
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setNotice('');
    try {
      await work();
    } catch (error) {
      setNotice(
        error instanceof AuthError && error.code === 'store_variant'
          ? 'store.variantRequired'
          : requestErrorKey(error),
      );
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    const next = await call<StoreDraft>(path, 'PUT', draft, csrf);
    setServer(next);
    setDraft(fields(next));
    setNotice('store.saved');
    if (!params.key) {
      replaceSavedRoute(() =>
        navigate(`/${locale}/admin/store/products/${encodeURIComponent(key)}/${lang}`, {
          replace: true,
        }),
      );
    }
  }
  async function publish(published: boolean) {
    const next = await call<StoreDraft>(
      path + '/publication',
      'PUT',
      { version: product?.version ?? 0, published },
      csrf,
    );
    setServer(next);
    setDraft(fields(next));
  }
  function variantSaved(variant: StoreVariant) {
    setServer(
      (old) =>
        old && {
          ...old,
          variants: old.variants.some((item) => item.sku === variant.sku)
            ? old.variants.map((item) => (item.sku === variant.sku ? variant : item))
            : [...old.variants, variant],
        },
    );
  }
  return {
    isNew: !params.key,
    lang,
    key,
    newKey,
    setNewKey,
    validKey: productKey.test(key),
    workspace,
    loaded,
    settings,
    product,
    draft,
    notice,
    setNotice,
    busy,
    dirty,
    live,
    canSave,
    change,
    setTitle,
    setSlug,
    format,
    run,
    save,
    publish,
    variantSaved,
  };
}

export type ProductEditorState = ReturnType<typeof useProductEditor>;

/** Chooses the product view for the admin theme; the draft survives a theme change. */
export function ProductEditor({ csrf }: { csrf: string }) {
  const editor = useProductEditor(csrf);
  const meridian = useAdminTheme() === 'meridian';
  if (!editor.product) {
    return <ResourceState resource={editor.loaded} />;
  }
  return meridian ? (
    <MeridianProductEditor editor={editor} csrf={csrf} />
  ) : (
    <ClassicProductEditor editor={editor} csrf={csrf} />
  );
}

function ClassicProductEditor({ editor, csrf }: { editor: ProductEditorState; csrf: string }) {
  const { t, locale } = useI18n();
  const {
    isNew,
    lang,
    key,
    newKey,
    setNewKey,
    workspace,
    settings,
    draft,
    notice,
    setNotice,
    busy,
    dirty,
    live,
    canSave,
    change,
    run,
    save,
    publish,
  } = editor;
  const product = editor.product!;
  const [preview, setPreview] = useState(false);
  const description = useRef<HTMLTextAreaElement>(null);
  const format = (action: MarkdownAction) => editor.format(description.current, action);

  return (
    <div className="content-editor product-editor" data-dirty={dirty}>
      <h1 className="vb-visually-hidden">{t(!isNew ? 'store.editProduct' : 'store.newProduct')}</h1>
      <Link className="vb-link product-editor-back" to={`/${locale}/admin/store`}>
        {t('store.allProducts')}
      </Link>
      {notice && (
        <p
          role="status"
          className="workspace-alert"
          data-tone={notice === 'store.saved' ? 'info' : 'error'}
        >
          {t(notice)}
        </p>
      )}
      <div className="vb-editor editor-layout">
        <div className="editor-writing-column">
          <div className="vb-paper editor-heading">
            <textarea
              rows={1}
              className="vb-titlein editor-title"
              aria-label={t('owner.title')}
              placeholder={t('store.namePlaceholder')}
              lang={lang}
              dir="auto"
              maxLength={160}
              value={draft.title}
              onChange={(event) => editor.setTitle(event.target.value)}
            />
            <div className="product-description">
              <div className="product-description-bar">
                <span id="product-description-label">{t('store.description')}</span>
                <span className="editor-count">
                  <bdi>{`${draft.description.length}/4096`}</bdi>
                </span>
              </div>
              {!preview && (
                <MarkdownToolbar
                  target={description}
                  actions={descriptionActions}
                  onEdit={format}
                  label={t('editor.formatting')}
                  labels={{
                    bold: t('toolbar.bold'),
                    italic: t('toolbar.italic'),
                    strike: t('toolbar.strike'),
                    ul: t('toolbar.ul'),
                  }}
                />
              )}
              {preview ? (
                <I18nProvider locale={lang} syncDocument={false}>
                  <div className="product-description-preview">
                    <MarkdownReader markdown={draft.description} />
                  </div>
                </I18nProvider>
              ) : (
                <textarea
                  ref={description}
                  className="product-description-input"
                  aria-labelledby="product-description-label"
                  lang={lang}
                  dir="auto"
                  rows={7}
                  maxLength={4096}
                  placeholder={t('store.descriptionPlaceholder')}
                  value={draft.description}
                  onChange={(event) => change('description', event.target.value)}
                />
              )}
              <div className="owner-row">
                <Button
                  type="button"
                  variant="quiet"
                  aria-pressed={preview}
                  onClick={() => setPreview(!preview)}
                >
                  {t(preview ? 'owner.write' : 'owner.preview')}
                </Button>
                <span className="vb-help">{t('store.descriptionHelp')}</span>
              </div>
            </div>
          </div>
          <div className="editor-permalink">
            <span className="editor-address">
              <bdi className="editor-address-prefix" dir="ltr">
                {'/' + lang + '/store/'}
              </bdi>
              <input
                aria-label={t('owner.slug')}
                dir="auto"
                maxLength={160}
                value={draft.slug}
                onChange={(event) => editor.setSlug(event.target.value)}
              />
            </span>
          </div>
          <div className="editor-cards">
            <Photos
              draft={draft}
              lang={lang}
              csrf={csrf}
              onChange={(images) => change('images', images)}
              onFailed={() => setNotice('store.imageFailed')}
            />
            {settings && product.version > 0 ? (
              <Variants
                key={product.key}
                product={product}
                lang={lang}
                csrf={csrf}
                settings={settings}
                onSaved={editor.variantSaved}
              />
            ) : (
              <section
                className="owner-panel editor-card"
                aria-labelledby="product-variants-heading"
              >
                <h2 id="product-variants-heading">{t('store.variantsAndStock')}</h2>
                <p className="vb-help">{t('store.saveForVariants')}</p>
              </section>
            )}
            {!isNew && (
              <section
                className="owner-panel editor-card editor-translations"
                aria-labelledby="product-translations-heading"
              >
                <h2 id="product-translations-heading">{t('editor.translations')}</h2>
                <nav aria-label={t('editor.translations')}>
                  <ul>
                    {localeCodes.map((code) => (
                      <li key={code}>
                        <Link
                          to={`/${locale}/admin/store/products/${encodeURIComponent(key)}/${code}`}
                          aria-current={code === lang ? 'page' : undefined}
                          lang={code}
                        >
                          {t('language.' + code)}
                        </Link>
                        <span className="vb-meta">
                          {code === lang ? t('editor.editingLanguage') : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </nav>
                <p className="vb-help">{t('store.translationsHelp')}</p>
              </section>
            )}
          </div>
        </div>
        <aside className="editor-sidebar" aria-label={t('owner.details')}>
          <section className="owner-panel editor-publish-card">
            <h2>{t('store.inShop')}</h2>
            <span className="workspace-status">
              {t(
                dirty
                  ? 'config.unsaved'
                  : live
                    ? 'owner.published'
                    : product.published
                      ? 'owner.changed'
                      : 'owner.draft',
              )}
            </span>
            {dirty && product.version > 0 && <p className="vb-help">{t('store.saveToPublish')}</p>}
            <div className="editor-publish-actions">
              <Button variant="primary" disabled={!canSave} onClick={() => void run(save)}>
                {t('owner.save')}
              </Button>
              {product.version > 0 && (
                <Button
                  disabled={busy || dirty || live}
                  onClick={() => void run(() => publish(true))}
                >
                  {t('owner.publish')}
                </Button>
              )}
              {product.published && (
                <Button disabled={busy || dirty} onClick={() => void run(() => publish(false))}>
                  {t('owner.unpublish')}
                </Button>
              )}
              {product.public_url && (
                <Button href={product.public_url} target="_blank" rel="noopener">
                  {t('store.viewProduct')}
                </Button>
              )}
            </div>
          </section>
          <section className="owner-panel">
            <h2>{t('owner.details')}</h2>
            {!isNew ? (
              <p className="vb-meta">
                {t('store.productKey')}: <bdi dir="ltr">{key}</bdi>
              </p>
            ) : (
              <Field label={t('store.productKey')}>
                <input
                  dir="ltr"
                  required
                  maxLength={64}
                  spellCheck={false}
                  value={newKey}
                  aria-invalid={!!newKey && !productKey.test(newKey)}
                  onChange={(event) => setNewKey(event.target.value)}
                />
              </Field>
            )}
            {isNew && <p className="vb-help">{t('store.productKeyHelp')}</p>}
            <Field label={t('public.category')}>
              <select
                value={draft.category}
                onChange={(event) => change('category', event.target.value)}
              >
                <option value="">{t('owner.none')}</option>
                {workspace.data?.categories.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.title}
                  </option>
                ))}
              </select>
            </Field>
            {settings && (
              <p className="vb-meta">
                {t('store.currency')}: <bdi dir="ltr">{settings.currency}</bdi>
              </p>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}

/** The product's photo list: selection, order, alternative text and uploads. */
export function useProductPhotos(
  images: StoreDraftInput['images'],
  csrf: string,
  onChange: (images: StoreDraftInput['images']) => void,
  onFailed: () => void,
  onUploaded?: () => void,
) {
  const [selected, setSelected] = useState(0);
  const [uploading, setUploading] = useState(false);
  const current = images[Math.min(selected, images.length - 1)];
  const index = current ? images.indexOf(current) : -1;
  function move(to: number) {
    const next = [...images];
    const [item] = next.splice(index, 1);
    next.splice(to, 0, item);
    onChange(next);
    setSelected(to);
  }
  function remove() {
    if (!current) {
      return;
    }
    onChange(images.filter((item) => item.id !== current.id));
    setSelected(Math.max(0, index - 1));
  }
  function setAlt(alt: string) {
    if (current) {
      onChange(images.map((item) => (item.id === current.id ? { ...item, alt } : item)));
    }
  }
  async function upload(chosen: File) {
    setUploading(true);
    try {
      const body = new FormData();
      body.append('file', chosen);
      const response = await fetch('/api/v1' + root + '/images', {
        method: 'POST',
        credentials: 'same-origin',
        body,
        headers: {
          'X-CSRF-Token': csrf,
          'Idempotency-Key': crypto.randomUUID().replaceAll('-', ''),
        },
      });
      if (!response.ok) {
        throw new Error('upload failed');
      }
      const { id } = (await response.json()) as { id: string };
      onChange([...images, { id, alt: '' }]);
      setSelected(images.length);
    } catch {
      onFailed();
    } finally {
      setUploading(false);
      onUploaded?.();
    }
  }
  return { images, current, index, select: setSelected, move, remove, setAlt, upload, uploading };
}

export const productImageURL = (id: string) => '/api/v1' + root + '/images/' + id;

function Photos({
  draft,
  lang,
  csrf,
  onChange,
  onFailed,
}: {
  draft: StoreDraftInput;
  lang: Locale;
  csrf: string;
  onChange: (images: StoreDraftInput['images']) => void;
  onFailed: () => void;
}) {
  const { t } = useI18n();
  const file = useRef<HTMLInputElement>(null);
  const { images, current, index, select, move, remove, setAlt, upload, uploading } =
    useProductPhotos(draft.images, csrf, onChange, onFailed, () => {
      if (file.current) {
        file.current.value = '';
      }
    });

  return (
    <section
      className="owner-panel editor-card product-photos"
      aria-labelledby="product-photos-heading"
    >
      <h2 id="product-photos-heading">
        {t('store.photos')}{' '}
        <span className="vb-meta">
          <bdi>{`${images.length}/8`}</bdi>
        </span>
      </h2>
      <ul className="product-photo-grid">
        {images.map((image, i) => (
          <li key={image.id} data-selected={i === index} data-missing-alt={!image.alt.trim()}>
            <button
              type="button"
              aria-pressed={i === index}
              aria-label={t('store.photoNumber', { n: i + 1 })}
              onClick={() => select(i)}
            >
              <img src={productImageURL(image.id)} alt="" />
            </button>
            {i === 0 && <span className="product-photo-main">{t('store.mainPhoto')}</span>}
          </li>
        ))}
        {images.length < 8 && (
          <li>
            <label className="product-photo-add">
              <input
                ref={file}
                type="file"
                accept="image/*"
                className="vb-visually-hidden"
                disabled={uploading}
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  if (chosen) {
                    void upload(chosen);
                  }
                }}
              />
              <span>{t(uploading ? 'auth.busy' : 'store.addPhoto')}</span>
            </label>
          </li>
        )}
      </ul>
      {current ? (
        <div className="product-photo-detail">
          <Field label={t('store.imageAltIn', { language: t('language.' + lang) })}>
            <input
              maxLength={300}
              required
              dir="auto"
              lang={lang}
              value={current.alt}
              onChange={(event) => setAlt(event.target.value)}
            />
          </Field>
          <div className="owner-row">
            <Button type="button" disabled={index === 0} onClick={() => move(0)}>
              {t('store.makeMain')}
            </Button>
            <Button
              type="button"
              variant="quiet"
              disabled={index === 0}
              onClick={() => move(index - 1)}
            >
              {t('store.moveEarlier')}
            </Button>
            <Button
              type="button"
              variant="quiet"
              disabled={index === images.length - 1}
              onClick={() => move(index + 1)}
            >
              {t('store.moveLater')}
            </Button>
            <Button type="button" variant="quiet" onClick={remove}>
              {t('store.removeImage')}
            </Button>
          </div>
        </div>
      ) : (
        <p className="vb-help">{t('store.photosHelp')}</p>
      )}
    </section>
  );
}

function Variants({
  product,
  lang,
  csrf,
  settings,
  onSaved,
}: {
  product: StoreDraft;
  lang: Locale;
  csrf: string;
  settings: StoreSettings;
  onSaved: (variant: StoreVariant) => void;
}) {
  const { t } = useI18n();
  const [adding, setAdding] = useState(0);
  const onSale = product.variants.filter((item) => item.active);
  const available = product.variants.reduce((sum, item) => sum + item.stock - item.reserved, 0);
  return (
    <section
      className="owner-panel editor-card product-variants"
      aria-labelledby="product-variants-heading"
    >
      <h2 id="product-variants-heading">{t('store.variantsAndStock')}</h2>
      <p className="vb-meta">{t('store.variantSummary', { count: onSale.length, available })}</p>
      <div className="product-variant-list">
        {product.variants.map((item) => (
          <VariantRow
            key={item.sku + ':' + item.version}
            item={item}
            product={product}
            lang={lang}
            csrf={csrf}
            settings={settings}
            onSaved={onSaved}
          />
        ))}
        {Array.from({ length: adding }, (_, i) => (
          <VariantRow
            key={'new-' + i}
            product={product}
            lang={lang}
            csrf={csrf}
            settings={settings}
            onSaved={(variant) => {
              setAdding((n) => n - 1);
              onSaved(variant);
            }}
          />
        ))}
      </div>
      <div className="owner-row">
        <Button type="button" onClick={() => setAdding((n) => n + 1)}>
          {t('store.newVariant')}
        </Button>
        <span className="vb-help">{t('store.variantsHelp')}</span>
      </div>
    </section>
  );
}

/** One variant's editable label, price and sale state, saved on its own. */
export function useVariantDraft(
  item: StoreVariant | undefined,
  product: StoreDraft,
  lang: Locale,
  csrf: string,
  settings: StoreSettings,
  onSaved: (variant: StoreVariant) => void,
) {
  const [code, setCode] = useState(item?.sku ?? '');
  const [label, setLabel] = useState(item?.labels[lang] ?? '');
  const [price, setPrice] = useState(item ? fromMinor(item.price_minor, settings.digits) : '');
  const [active, setActive] = useState(item?.active ?? true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const minor = toMinor(price, settings.digits);
  const issue = !sku.test(code) ? 'store.skuInvalid' : !(minor >= 1) ? 'store.priceInvalid' : '';
  const dirty =
    !item ||
    label !== (item.labels[lang] ?? '') ||
    minor !== item.price_minor ||
    active !== item.active;
  async function save() {
    setBusy(true);
    setNotice('');
    try {
      const labels = { ...item?.labels };
      if (label.trim()) {
        labels[lang] = label.trim();
      } else {
        delete labels[lang];
      }
      const body: StoreVariantInput = {
        version: item?.version ?? 0,
        labels,
        active,
        price_minor: minor,
      };
      onSaved(
        await call<StoreVariant>(
          root +
            '/products/' +
            encodeURIComponent(product.key) +
            '/variants/' +
            encodeURIComponent(code),
          'PUT',
          body,
          csrf,
        ),
      );
    } catch (error) {
      setNotice(requestErrorKey(error));
    } finally {
      setBusy(false);
    }
  }
  function settle() {
    if (Number.isFinite(minor) && minor >= 1) {
      setPrice(fromMinor(minor, settings.digits));
    }
  }
  return {
    code,
    setCode,
    label,
    setLabel,
    price,
    setPrice,
    active,
    setActive,
    busy,
    notice,
    issue,
    dirty,
    save,
    settle,
  };
}

function VariantRow({
  item,
  product,
  lang,
  csrf,
  settings,
  onSaved,
}: {
  item?: StoreVariant;
  product: StoreDraft;
  lang: Locale;
  csrf: string;
  settings: StoreSettings;
  onSaved: (variant: StoreVariant) => void;
}) {
  const { t } = useI18n();
  const {
    code,
    setCode,
    label,
    setLabel,
    price,
    setPrice,
    active,
    setActive,
    busy,
    notice,
    issue,
    dirty,
    save,
    settle,
  } = useVariantDraft(item, product, lang, csrf, settings, onSaved);
  const [stock, setStock] = useState(false);
  const id = 'variant-' + (item?.sku ?? 'new');
  return (
    <div
      className="product-variant"
      data-invalid={!!issue && (!!code || !!price)}
      data-inactive={!active}
    >
      <div className="product-variant-fields">
        <Field label={t('store.variantLabel')}>
          <input
            dir="auto"
            lang={lang}
            maxLength={120}
            value={label}
            placeholder={item?.labels.en ?? ''}
            onChange={(event) => setLabel(event.target.value)}
          />
        </Field>
        <Field label={t('store.sku')}>
          <input
            dir="ltr"
            readOnly={!!item}
            required
            maxLength={48}
            spellCheck={false}
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
          />
        </Field>
        <Field label={t('store.priceIn', { currency: settings.currency })}>
          <input
            dir="ltr"
            inputMode="decimal"
            required
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            onBlur={settle}
          />
        </Field>
        <label className="config-check">
          <input
            type="checkbox"
            checked={active}
            onChange={(event) => setActive(event.target.checked)}
          />
          {t('store.onSale')}
        </label>
      </div>
      <div className="product-variant-actions">
        {item && (
          <span className="product-variant-stock">
            <strong>
              <bdi>{item.stock - item.reserved}</bdi>
            </strong>{' '}
            {t('store.available')}
            {item.reserved > 0 && (
              <span className="vb-meta">
                {' '}
                · {t('checkout.stockReserved', { quantity: item.reserved })}
              </span>
            )}
          </span>
        )}
        {dirty && (
          <Button
            type="button"
            variant="primary"
            disabled={busy || !!issue}
            onClick={() => void save()}
          >
            {t('store.saveVariant')}
          </Button>
        )}
        {item && (
          <Button
            type="button"
            variant="quiet"
            aria-expanded={stock}
            aria-controls={id + '-stock'}
            onClick={() => setStock(!stock)}
          >
            {t('store.adjustStock')}
          </Button>
        )}
      </div>
      {issue && (code || price) && <p className="product-variant-issue">{t(issue)}</p>}
      {notice && <p role="alert">{t(notice)}</p>}
      {item && stock && (
        <StockAdjust
          id={id + '-stock'}
          item={item}
          csrf={csrf}
          applied={(after) => onSaved({ ...item, stock: after })}
        />
      )}
    </div>
  );
}

/** A stock change with a reason, retried with the same key until it succeeds. */
export function useStockAdjust(item: StoreVariant, csrf: string, applied: (stock: number) => void) {
  const path = root + '/inventory/' + encodeURIComponent(item.sku);
  const history = useResource<StockAdjustment[]>('/api/v1' + path);
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = useRef<{ signature: string; id: string } | undefined>(undefined);
  const change = Math.trunc(Number(delta));
  const after = item.stock + (Number.isFinite(change) ? change : 0);
  const valid =
    !!delta && Number.isFinite(change) && change !== 0 && after >= item.reserved && !!reason.trim();
  async function apply() {
    setBusy(true);
    setNotice('');
    try {
      const body = { delta: change, reason: reason.trim() };
      const signature = JSON.stringify(body);
      const request =
        pending.current?.signature === signature
          ? pending.current
          : { signature, id: crypto.randomUUID().replaceAll('-', '') };
      pending.current = request;
      const saved = await call<StockAdjustment>(path, 'POST', { ...body, id: request.id }, csrf);
      pending.current = undefined;
      setDelta('');
      setReason('');
      history.retry();
      applied(saved.after);
    } catch (error) {
      setNotice(requestErrorKey(error));
    } finally {
      setBusy(false);
    }
  }
  return { history, delta, setDelta, reason, setReason, busy, notice, after, valid, apply };
}

function StockAdjust({
  id,
  item,
  csrf,
  applied,
}: {
  id: string;
  item: StoreVariant;
  csrf: string;
  applied: (stock: number) => void;
}) {
  const { t, date } = useI18n();
  const { history, delta, setDelta, reason, setReason, busy, notice, after, valid, apply } =
    useStockAdjust(item, csrf, applied);
  return (
    <div className="product-stock" id={id}>
      <div className="product-variant-fields">
        <Field label={t('store.delta')}>
          <input
            type="number"
            step={1}
            required
            value={delta}
            onChange={(event) => setDelta(event.target.value)}
          />
        </Field>
        <Field label={t('store.reason')}>
          <input
            required
            maxLength={300}
            dir="auto"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        <p className="vb-meta" aria-live="polite">
          {t('store.stockAfter', { before: item.stock, after: delta ? after : item.stock })}
        </p>
        <Button type="button" disabled={busy || !valid} onClick={() => void apply()}>
          {t('store.adjust')}
        </Button>
      </div>
      {delta && after < item.reserved && (
        <p className="product-variant-issue">
          {t('store.belowReserved', { quantity: item.reserved })}
        </p>
      )}
      {notice && <p role="alert">{t(notice)}</p>}
      <h3>{t('store.history')}</h3>
      <ResourceState resource={history} />
      <ol className="store-adjustments">
        {history.data?.map((entry) => (
          <li key={entry.id}>
            <span>{date(entry.created_at, { dateStyle: 'medium', timeStyle: 'short' })}</span>
            {' · '}
            <bdi>
              {entry.before} → {entry.after}
            </bdi>
            {' · '}
            <bdi>{entry.reason}</bdi>
            {' · '}
            <bdi>{entry.actor}</bdi>
          </li>
        ))}
      </ol>
    </div>
  );
}
