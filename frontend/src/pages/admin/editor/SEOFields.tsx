import { Button, Field, useI18n } from '@ui';
import type { DraftInput, RevisionSEO } from '../../../api/content';

// Search results show about 60 and 160 characters; the server accepts 120 and 320.
const searchTitle = 60;
const searchDescription = 160;

function Count({ value, limit }: { value: number; limit: number }) {
  return (
    <span className="editor-count" data-over={value > limit}>
      <bdi>{`${value}/${limit}`}</bdi>
    </span>
  );
}

export function SEOFields({
  draft,
  address,
  onChange,
  onChooseImage,
}: {
  draft: DraftInput;
  address: string;
  onChange: (value: RevisionSEO) => void;
  onChooseImage: () => void;
}) {
  const { t } = useI18n();
  const seo = draft.seo ?? {};
  const title = seo.title || draft.title;
  const description = seo.description || draft.summary || '';
  const image = seo.social_image_id || draft.cover_media_id;
  return (
    <>
      <section
        className="owner-panel editor-card editor-search"
        id="editor-search"
        aria-labelledby="editor-search-heading"
      >
        <h2 id="editor-search-heading">{t('seo.search')}</h2>
        <div className="editor-card-split">
          <div className="owner-fields">
            <Field label={t('seo.title')}>
              <input
                maxLength={120}
                dir="auto"
                value={seo.title ?? ''}
                placeholder={draft.title}
                onChange={(event) => onChange({ ...seo, title: event.target.value })}
              />
            </Field>
            <Count value={title.length} limit={searchTitle} />
            <Field label={t('seo.description')}>
              <input
                maxLength={320}
                dir="auto"
                value={seo.description ?? ''}
                placeholder={draft.summary}
                onChange={(event) => onChange({ ...seo, description: event.target.value })}
              />
            </Field>
            <Count value={description.length} limit={searchDescription} />
            <Field label={t('seo.schema')}>
              <select
                value={seo.schema ?? ''}
                onChange={(event) => {
                  const schema = event.target.value as RevisionSEO['schema'];
                  onChange({
                    ...seo,
                    schema,
                    product: schema === 'product' ? { sku: '' } : undefined,
                  });
                }}
              >
                <option value="">{t('seo.none')}</option>
                <option value="web_page">{t('seo.webPage')}</option>
                {draft.kind === 'page' && <option value="product">{t('seo.product')}</option>}
                {draft.kind === 'article' && <option value="article">{t('slot.writing')}</option>}
              </select>
            </Field>
            {seo.schema === 'product' && (
              <>
                <Field label={t('seo.sku')}>
                  <input
                    required
                    dir="auto"
                    maxLength={80}
                    value={seo.product?.sku ?? ''}
                    onChange={(event) =>
                      onChange({ ...seo, product: { ...seo.product, sku: event.target.value } })
                    }
                  />
                </Field>
                <Field label={t('seo.brand')}>
                  <input
                    dir="auto"
                    maxLength={100}
                    value={seo.product?.brand ?? ''}
                    onChange={(event) =>
                      onChange({
                        ...seo,
                        product: { sku: seo.product?.sku ?? '', brand: event.target.value },
                      })
                    }
                  />
                </Field>
              </>
            )}
            <label className="config-check">
              <input
                type="checkbox"
                checked={seo.no_index ?? false}
                onChange={(event) => onChange({ ...seo, no_index: event.target.checked })}
              />
              {t('seo.noIndex')}
            </label>
          </div>
          <div className="editor-preview-block">
            <h3>{t('seo.preview')}</h3>
            <div className="editor-serp">
              <bdi className="editor-serp-url" dir="ltr">
                {address}
              </bdi>
              <strong dir="auto">{title}</strong>
              <p dir="auto">{description}</p>
            </div>
          </div>
        </div>
      </section>
      <section
        className="owner-panel editor-card editor-social"
        id="editor-social"
        tabIndex={-1}
        aria-labelledby="editor-social-heading"
      >
        <h2 id="editor-social-heading">{t('seo.social')}</h2>
        <div className="editor-card-split">
          <div className="owner-fields">
            <p className="vb-help">{t('seo.socialHelp')}</p>
            <p className="vb-meta">
              {t(
                seo.social_image_id
                  ? 'seo.customImage'
                  : draft.cover_media_id
                    ? 'seo.coverImage'
                    : 'seo.noShareImage',
              )}
            </p>
            <div className="owner-row">
              <Button type="button" onClick={onChooseImage}>
                {t('seo.chooseImage')}
              </Button>
              {seo.social_image_id && (
                <Button
                  type="button"
                  variant="quiet"
                  onClick={() => onChange({ ...seo, social_image_id: undefined })}
                >
                  {t('seo.useCover')}
                </Button>
              )}
            </div>
          </div>
          <div className="editor-preview-block">
            <h3>{t('seo.socialPreview')}</h3>
            <div className="editor-social-card">
              {image ? (
                <img src={`/media/${encodeURIComponent(image)}`} alt="" />
              ) : (
                <span className="editor-social-empty">{t('seo.noImage')}</span>
              )}
              <div>
                <bdi className="editor-serp-url" dir="ltr">
                  {address.split('/')[0]}
                </bdi>
                <strong dir="auto">{title}</strong>
                <p dir="auto">{description}</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
