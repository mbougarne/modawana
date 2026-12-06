import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { localeCodes } from '../../../ui/src/i18n/locales';
import type { Locale } from '../../../ui/src/types';
import type { StoreDraft, StoreSettings, StoreVariant } from '../api/store';
import {
  productImageURL,
  useProductPhotos,
  useStockAdjust,
  useVariantDraft,
  type ProductEditorState,
} from '../features/owner/ProductEditor';
import {
  MButton,
  MCard,
  MChip,
  MEditorBar,
  MField,
  MLanguages,
  MMarkdownTools,
  MPanel,
  MSlug,
  MSwitch,
} from './parts';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';

/** The Meridian product editor, built from the Meridian design. */
export function MeridianProductEditor({
  editor,
  csrf,
}: {
  editor: ProductEditorState;
  csrf: string;
}) {
  const { t, locale } = useI18n();
  const { isNew, lang, key, draft, settings, notice, busy, dirty, live, canSave, run } = editor;
  const product = editor.product!;
  const description = useRef<HTMLTextAreaElement>(null);
  const storeHref = `/${locale}/admin/store`;
  const productHref = (code: string) =>
    `/${locale}/admin/store/products/${encodeURIComponent(key)}/${code}`;
  const state = dirty
    ? t('config.unsaved')
    : isNew
      ? t('editor.notSaved')
      : t('meridian.savedVersion', { version: product.version });
  useMeridianCrumbs([
    { label: t('owner.store'), href: storeHref },
    { label: draft.title.trim() || t('store.newProduct') },
  ]);
  const available = product.variants.reduce((sum, item) => sum + item.stock - item.reserved, 0);
  const reserved = product.variants.reduce((sum, item) => sum + item.reserved, 0);
  return (
    <div className="m-editor">
      <h1 className="m-sr-only">{t(isNew ? 'store.newProduct' : 'store.editProduct')}</h1>
      <MEditorBar
        back={storeHref}
        backLabel={t('editor.backTo', { page: t('owner.store') })}
        kind={t(isNew ? 'store.newProduct' : 'kind.product')}
        state={state}
        saved={!dirty && !isNew}
        languages={
          !isNew && (
            <MLanguages
              items={localeCodes.map((code) => ({
                code,
                href: productHref(code),
                current: code === lang,
                state: code === lang ? t(live ? 'meridian.live' : 'owner.draft') : undefined,
                tone: live ? 'ok' : 'draft',
              }))}
            />
          )
        }
      >
        <MButton disabled={!canSave || (!dirty && !isNew)} onClick={() => void run(editor.save)}>
          {t('owner.save')}
        </MButton>
        {product.version > 0 && (
          <MButton
            tone="primary"
            disabled={busy || dirty || live}
            onClick={() => void run(() => editor.publish(true))}
          >
            {t('owner.publish')}
          </MButton>
        )}
      </MEditorBar>
      {notice && (
        <p className="m-notice" role="status" data-tone={notice === 'store.saved' ? 'ok' : 'bad'}>
          {t(notice)}
        </p>
      )}
      <div className="m-ed-grid">
        <div className="m-ed-main">
          <textarea
            className="m-ed-title"
            rows={1}
            aria-label={t('owner.title')}
            placeholder={t('store.namePlaceholder')}
            lang={lang}
            dir="auto"
            maxLength={160}
            value={draft.title}
            onChange={(event) => editor.setTitle(event.target.value)}
          />
          <MField
            label={t('store.description')}
            counter={`${draft.description.length}/4096`}
            help={t('store.descriptionHelp')}
          >
            {(control) => (
              <div className="m-mini-editor">
                <MMarkdownTools
                  actions={['bold', 'italic', 'strike', 'ul']}
                  onEdit={(action) => editor.format(description.current, action)}
                />
                <textarea
                  {...control}
                  ref={description}
                  lang={lang}
                  dir="auto"
                  rows={6}
                  maxLength={4096}
                  placeholder={t('store.descriptionPlaceholder')}
                  value={draft.description}
                  onChange={(event) => editor.change('description', event.target.value)}
                />
              </div>
            )}
          </MField>
          <MSlug
            prefix={`${window.location.host}/${lang}/store/`}
            value={draft.slug}
            onChange={editor.setSlug}
            label={t('owner.slug')}
            help={t(live ? 'meridian.liveAddressHelp' : 'meridian.addressHelp')}
          />
          <div className="m-ed-cards">
            <Photos editor={editor} csrf={csrf} />
            {settings && product.version > 0 ? (
              <Variants
                product={product}
                lang={lang}
                csrf={csrf}
                settings={settings}
                onSaved={editor.variantSaved}
              />
            ) : (
              <MCard id="m-product-variants" title={t('store.variantsAndStock')}>
                <p className="m-muted-line">{t('store.saveForVariants')}</p>
              </MCard>
            )}
            {!isNew && (
              <MCard id="m-product-translations" title={t('editor.translations')}>
                <ul className="m-list m-list-compact">
                  {localeCodes.map((code) => (
                    <li key={code}>
                      <span className="m-lang-badge">{code.toUpperCase()}</span>
                      <div>
                        <strong lang={code}>{t('language.' + code)}</strong>
                        <small>{code === lang ? t('editor.editingLanguage') : ''}</small>
                      </div>
                      {code !== lang && (
                        <Link className="m-btn m-btn-sm" to={productHref(code)}>
                          {t('meridian.openLanguage')}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
                <p className="m-muted-line">{t('store.translationsHelp')}</p>
              </MCard>
            )}
          </div>
        </div>
        <aside className="m-inspector" aria-label={t('owner.details')}>
          <MPanel title={t('store.inShop')}>
            <dl className="m-facts">
              <dt>{t('meridian.status')}</dt>
              <dd>
                <MChip tone={live ? 'ok' : undefined}>
                  {t(
                    dirty
                      ? 'config.unsaved'
                      : live
                        ? 'owner.published'
                        : product.published
                          ? 'owner.changed'
                          : 'owner.draft',
                  )}
                </MChip>
              </dd>
            </dl>
            {dirty && product.version > 0 && (
              <p className="m-muted-line">{t('store.saveToPublish')}</p>
            )}
            <div className="m-row-actions">
              {product.published && (
                <MButton
                  size="sm"
                  disabled={busy || dirty}
                  onClick={() => void run(() => editor.publish(false))}
                >
                  {t('owner.unpublish')}
                </MButton>
              )}
              {product.public_url && (
                <a
                  className="m-btn m-btn-sm"
                  href={product.public_url}
                  target="_blank"
                  rel="noopener"
                >
                  {t('store.viewProduct')}
                </a>
              )}
            </div>
          </MPanel>
          <MPanel title={t('meridian.organize')}>
            <MField label={t('public.category')}>
              {(control) => (
                <select
                  {...control}
                  value={draft.category}
                  onChange={(event) => editor.change('category', event.target.value)}
                >
                  <option value="">{t('owner.none')}</option>
                  {editor.workspace.data?.categories.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.title}
                    </option>
                  ))}
                </select>
              )}
            </MField>
            {isNew ? (
              <MField label={t('store.productKey')} help={t('store.productKeyHelp')}>
                {(control) => (
                  <input
                    {...control}
                    dir="ltr"
                    required
                    maxLength={64}
                    spellCheck={false}
                    value={editor.newKey}
                    aria-invalid={!!editor.newKey && !editor.validKey}
                    onChange={(event) => editor.setNewKey(event.target.value)}
                  />
                )}
              </MField>
            ) : (
              <dl className="m-facts">
                <dt>{t('store.productKey')}</dt>
                <dd>
                  <code className="m-mono" dir="ltr">
                    {key}
                  </code>
                </dd>
                {settings && (
                  <>
                    <dt>{t('store.currency')}</dt>
                    <dd dir="ltr">{settings.currency}</dd>
                  </>
                )}
              </dl>
            )}
          </MPanel>
          {!isNew && (
            <MPanel title={t('meridian.inventory')}>
              <div className="m-inv-sum">
                <div>
                  <b>{available}</b>
                  <small>{t('store.available')}</small>
                </div>
                <div>
                  <b>{reserved}</b>
                  <small>{t('meridian.reservedInOrders')}</small>
                </div>
              </div>
            </MPanel>
          )}
        </aside>
      </div>
    </div>
  );
}

function Photos({ editor, csrf }: { editor: ProductEditorState; csrf: string }) {
  const { t } = useI18n();
  const file = useRef<HTMLInputElement>(null);
  const { images, current, index, select, move, remove, setAlt, upload, uploading } =
    useProductPhotos(
      editor.draft.images,
      csrf,
      (next) => editor.change('images', next),
      () => editor.setNotice('store.imageFailed'),
      () => {
        if (file.current) {
          file.current.value = '';
        }
      },
    );
  const language = t('language.' + editor.lang);
  return (
    <MCard
      id="m-product-photos"
      title={t('store.photos')}
      note={t('meridian.photosCount', { n: images.length })}
    >
      <div className="m-photo-grid">
        {images.map((image, i) => (
          <div className="m-photo" key={image.id} data-selected={i === index}>
            <button
              type="button"
              className="m-photo-pick"
              aria-pressed={i === index}
              aria-label={t('store.photoNumber', { n: i + 1 })}
              onClick={() => select(i)}
            >
              <img src={productImageURL(image.id)} alt="" />
            </button>
            {i === 0 && <MChip>{t('store.mainPhoto')}</MChip>}
            {!image.alt.trim() && (
              <span className="m-photo-alt">
                <MChip tone="warn">{t('meridian.noAlt')}</MChip>
              </span>
            )}
          </div>
        ))}
        {images.length < 8 && (
          <label className="m-photo-add">
            <input
              ref={file}
              type="file"
              accept="image/*"
              className="m-sr-only"
              disabled={uploading}
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                if (chosen) {
                  void upload(chosen);
                }
              }}
            />
            <span aria-hidden="true">+</span>
            <span>{t(uploading ? 'auth.busy' : 'store.addPhoto')}</span>
          </label>
        )}
      </div>
      {current ? (
        <div className="m-photo-detail">
          <MField
            label={t('meridian.photoAlt', { n: index + 1, language })}
            counter={`${current.alt.length}/300`}
          >
            {(control) => (
              <textarea
                {...control}
                rows={2}
                maxLength={300}
                dir="auto"
                lang={editor.lang}
                value={current.alt}
                onChange={(event) => setAlt(event.target.value)}
              />
            )}
          </MField>
          <div className="m-row-actions">
            <MButton size="sm" disabled={index === 0} onClick={() => move(0)}>
              {t('store.makeMain')}
            </MButton>
            <MButton size="sm" disabled={index === 0} onClick={() => move(index - 1)}>
              {t('store.moveEarlier')}
            </MButton>
            <MButton
              size="sm"
              disabled={index === images.length - 1}
              onClick={() => move(index + 1)}
            >
              {t('store.moveLater')}
            </MButton>
            <MButton size="sm" tone="danger" onClick={remove}>
              {t('store.removeImage')}
            </MButton>
          </div>
        </div>
      ) : (
        <p className="m-muted-line">{t('store.photosHelp')}</p>
      )}
    </MCard>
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
  const onSale = product.variants.filter((item) => item.active).length;
  const available = product.variants.reduce((sum, item) => sum + item.stock - item.reserved, 0);
  return (
    <MCard
      id="m-product-variants"
      title={t('store.variantsAndStock')}
      note={t('store.variantSummary', { count: onSale, available })}
    >
      <div className="m-table-wrap m-variant-wrap">
        <table className="m-table">
          <thead>
            <tr>
              <th>{t('meridian.labelIn', { language: lang.toUpperCase() })}</th>
              <th>{t('store.sku')}</th>
              <th>{t('store.priceIn', { currency: settings.currency })}</th>
              <th>{t('store.available')}</th>
              <th>{t('store.onSale')}</th>
              <th>
                <span className="m-sr-only">{t('meridian.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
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
          </tbody>
        </table>
      </div>
      <div className="m-card-foot">
        <MButton size="sm" icon="plus" onClick={() => setAdding((n) => n + 1)}>
          {t('store.newVariant')}
        </MButton>
        <span className="m-muted-line">{t('store.variantsHelp')}</span>
      </div>
    </MCard>
  );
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
  const variant = useVariantDraft(item, product, lang, csrf, settings, onSaved);
  const [stock, setStock] = useState(false);
  const id = 'm-variant-' + (item?.sku ?? 'new');
  const invalid = !!variant.issue && (!!variant.code || !!variant.price);
  return (
    <>
      <tr data-inactive={!variant.active}>
        <td>
          <input
            className="m-inline-input"
            aria-label={t('store.variantLabel')}
            dir="auto"
            lang={lang}
            maxLength={120}
            value={variant.label}
            placeholder={item?.labels.en ?? ''}
            onChange={(event) => variant.setLabel(event.target.value)}
          />
        </td>
        <td>
          {item ? (
            <code className="m-mono" dir="ltr">
              {item.sku}
            </code>
          ) : (
            <input
              className="m-inline-input m-mono"
              aria-label={t('store.sku')}
              dir="ltr"
              required
              maxLength={48}
              spellCheck={false}
              value={variant.code}
              aria-invalid={invalid}
              onChange={(event) => variant.setCode(event.target.value.toUpperCase())}
            />
          )}
        </td>
        <td>
          <span className="m-price-input">
            <span aria-hidden="true">{settings.currency}</span>
            <input
              aria-label={t('store.priceIn', { currency: settings.currency })}
              dir="ltr"
              inputMode="decimal"
              required
              value={variant.price}
              aria-invalid={invalid}
              onChange={(event) => variant.setPrice(event.target.value)}
              onBlur={variant.settle}
            />
          </span>
        </td>
        <td>
          {item ? (
            <span className="m-stock-cell">
              <b data-low={item.stock - item.reserved <= 2}>{item.stock - item.reserved}</b>
              {item.reserved > 0 && (
                <small>{t('checkout.stockReserved', { quantity: item.reserved })}</small>
              )}
            </span>
          ) : (
            '—'
          )}
        </td>
        <td>
          <MSwitch
            checked={variant.active}
            onChange={variant.setActive}
            label={t('store.onSale')}
          />
        </td>
        <td>
          <div className="m-row-actions m-row-end">
            {variant.dirty && (
              <MButton
                size="sm"
                tone="primary"
                disabled={variant.busy || !!variant.issue}
                onClick={() => void variant.save()}
              >
                {t('store.saveVariant')}
              </MButton>
            )}
            {item && (
              <MButton
                size="sm"
                aria-expanded={stock}
                aria-controls={id + '-stock'}
                onClick={() => setStock(!stock)}
              >
                {t('store.adjustStock')}
              </MButton>
            )}
          </div>
        </td>
      </tr>
      {(invalid || variant.notice) && (
        <tr className="m-variant-issue">
          <td colSpan={6} role={variant.notice ? 'alert' : undefined}>
            {t(variant.notice || variant.issue)}
          </td>
        </tr>
      )}
      {item && stock && (
        <tr className="m-variant-stock" id={id + '-stock'}>
          <td colSpan={6}>
            <StockAdjust
              item={item}
              csrf={csrf}
              applied={(after) => onSaved({ ...item, stock: after })}
            />
          </td>
        </tr>
      )}
    </>
  );
}

function StockAdjust({
  item,
  csrf,
  applied,
}: {
  item: StoreVariant;
  csrf: string;
  applied: (stock: number) => void;
}) {
  const { t, date } = useI18n();
  const adjust = useStockAdjust(item, csrf, applied);
  return (
    <div className="m-stock">
      <div className="m-form-grid">
        <MField label={t('store.delta')}>
          {(control) => (
            <input
              {...control}
              type="number"
              step={1}
              required
              value={adjust.delta}
              onChange={(event) => adjust.setDelta(event.target.value)}
            />
          )}
        </MField>
        <MField label={t('store.reason')}>
          {(control) => (
            <input
              {...control}
              required
              maxLength={300}
              dir="auto"
              value={adjust.reason}
              onChange={(event) => adjust.setReason(event.target.value)}
            />
          )}
        </MField>
      </div>
      <div className="m-row-actions">
        <span className="m-muted-line" aria-live="polite">
          {t('store.stockAfter', {
            before: item.stock,
            after: adjust.delta ? adjust.after : item.stock,
          })}
        </span>
        <MButton
          size="sm"
          tone="primary"
          disabled={adjust.busy || !adjust.valid}
          onClick={() => void adjust.apply()}
        >
          {t('store.adjust')}
        </MButton>
      </div>
      {adjust.delta && adjust.after < item.reserved && (
        <p className="m-field-error">{t('store.belowReserved', { quantity: item.reserved })}</p>
      )}
      {adjust.notice && <p role="alert">{t(adjust.notice)}</p>}
      {!!adjust.history.data?.length && (
        <ul className="m-list m-list-compact" aria-label={t('store.history')}>
          {adjust.history.data.map((entry) => (
            <li key={entry.id}>
              <span className="m-ico" data-tone={entry.after > entry.before ? 'ok' : 'warn'}>
                <b>
                  <bdi>
                    {entry.after > entry.before ? '+' : ''}
                    {entry.after - entry.before}
                  </bdi>
                </b>
              </span>
              <div>
                <strong dir="auto">{entry.reason}</strong>
                <small>
                  <bdi>{entry.actor}</bdi> ·{' '}
                  {date(entry.created_at, { dateStyle: 'medium', timeStyle: 'short' })}
                </small>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
