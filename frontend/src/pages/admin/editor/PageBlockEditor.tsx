import { formsURL, type LeadForm } from '../../../api/forms';
import { useResource } from '../../public/api';
import { dirOf } from '../../../../../ui/src/i18n/locales';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Field, useI18n } from '@ui';
import type { Locale, PageBlock, PageBlockDocument } from '../../../api/content';
import type { ResourceReference } from '../../../api/resources';
import type { StoreWorkspace } from '../../../api/store';
import { MediaLibrary, type UsedMedia } from '../../../features/owner/MediaLibrary';
import { ResourceLinkField } from '../../../features/owner/ResourceLinkField';
import {
  contributionKey,
  localizedContribution,
  useExtensionCatalog,
} from '../../../features/owner/ExtensionCatalog';
import {
  blockColumns,
  blockItems,
  blockKind,
  blockKinds,
  countBlocks,
  createBlock,
  moveBlock,
  withBlockStyle,
  type BlockKind,
} from './pageBlocks';
import { PageBlockStyle } from './PageBlockStyle';
import { PageSectionLibrary } from './PageSectionLibrary';
import { createPluginBlock, PluginBlockFields } from './PluginBlockFields';

type ListProps = {
  blocks: PageBlock[];
  forms: LeadForm[];
  onChange: (blocks: PageBlock[]) => void;
  level: number;
  full: boolean;
  locale: Locale;
  csrf: string;
  focus: (id: string) => void;
  pickImage: (id: string) => void;
};

export function PageBlockEditor({
  value,
  title,
  summary,
  locale,
  csrf,
  onChange,
}: {
  value: PageBlockDocument;
  title: string;
  summary: string;
  locale: Locale;
  csrf: string;
  onChange: (value: PageBlockDocument) => void;
}) {
  const { t, locale: interfaceLocale } = useI18n();
  const [picker, setPicker] = useState('');
  const formCatalog = useResource<LeadForm[]>(formsURL);
  const forms = Array.isArray(formCatalog.data)
    ? formCatalog.data.filter((form) => form.enabled && !form.withdrawn)
    : [];
  const nextFocus = useRef('');
  const remaining = 100 - countBlocks(value.blocks);
  useLayoutEffect(() => {
    if (nextFocus.current) {
      document.getElementById('page-block-' + nextFocus.current)?.focus();
      nextFocus.current = '';
    }
  }, [value, picker]);
  function choose(media: UsedMedia) {
    if (media.kind !== 'image') {
      return;
    }
    function select(blocks: PageBlock[]): PageBlock[] {
      return blocks.map((block) => {
        if (block.id === picker) {
          return { ...block, properties: { ...block.properties, media_id: media.id } };
        }
        const columns = blockColumns(block);
        return columns
          ? { ...block, properties: { ...block.properties, columns: columns.map(select) } }
          : block;
      });
    }
    nextFocus.current = picker;
    onChange({ ...value, blocks: select(value.blocks) });
    setPicker('');
  }
  return (
    <div className="block-editor" lang={interfaceLocale} dir={dirOf(locale)}>
      {picker ? (
        <section aria-label={t('pageBlocks.chooseImage')}>
          <Button
            type="button"
            onClick={() => {
              nextFocus.current = picker;
              setPicker('');
            }}
          >
            {t('config.cancel')}
          </Button>
          <MediaLibrary csrf={csrf} imageOnly onSelect={choose} />
        </section>
      ) : (
        <>
          <PageSectionLibrary
            title={title}
            summary={summary}
            locale={locale}
            form={forms[0]}
            remaining={remaining}
            insert={(blocks) => {
              nextFocus.current = blocks[0].id;
              onChange({ ...value, blocks: [...value.blocks, ...blocks] });
            }}
          />
          <BlockList
            blocks={value.blocks}
            forms={forms}
            onChange={(blocks) => onChange({ ...value, blocks })}
            level={1}
            locale={locale}
            csrf={csrf}
            full={remaining <= 0}
            focus={(id) => {
              nextFocus.current = id;
            }}
            pickImage={setPicker}
          />
        </>
      )}
    </div>
  );
}

function BlockList({
  blocks,
  forms,
  onChange,
  level,
  full,
  locale,
  csrf,
  focus,
  pickImage,
}: ListProps) {
  const { t, locale: interfaceLocale } = useI18n();
  const { items } = useExtensionCatalog();
  const extensionBlocks = items.filter((item) => item.kind === 'builder_block');
  const offered = extensionBlocks.filter((item) => !item.retained);
  const [kind, setKind] = useState<string>('markdown');
  const selected = offered.find((item) => contributionKey(item) === kind);
  const selectedCore = blockKinds.find((item) => item === kind) || 'markdown';
  const update = (index: number, block: PageBlock) =>
    onChange(blocks.map((item, i) => (i === index ? block : item)));
  return (
    <div className="block-editor-list">
      <ol className="block-editor-items">
        {blocks.map((block, index) => {
          const currentKind = blockKind(block);
          const extension = extensionBlocks.find(
            (item) => contributionKey(item) === block.type && item.version === block.version,
          );
          const columns = blockColumns(block);
          const change = (field: string, value: unknown) => {
            const properties = { ...block.properties, [field]: value };
            if (currentKind === 'hero' && field === 'media_id' && value === '') {
              delete properties.alt;
            }
            update(index, { ...block, properties });
          };
          const move = (offset: number) => {
            const reordered = moveBlock(blocks, index, offset);
            if (reordered !== blocks) {
              focus(block.id);
              onChange(reordered);
            }
          };
          return (
            <li key={block.id}>
              <fieldset
                id={'page-block-' + block.id}
                className="block-editor-card"
                tabIndex={-1}
                onKeyDown={(event) => {
                  if (event.target !== event.currentTarget || !event.altKey) {
                    return;
                  }
                  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                    event.preventDefault();
                    move(event.key === 'ArrowUp' ? -1 : 1);
                  }
                }}
              >
                <legend>
                  {index + 1}.{' '}
                  {currentKind
                    ? t('pageBlocks.' + currentKind)
                    : extension
                      ? localizedContribution(extension.label, interfaceLocale)
                      : t('pageBlocks.unavailable')}
                </legend>
                <div className="block-editor-actions">
                  {([-1, 1] as const).map((offset) => (
                    <Button
                      key={offset}
                      type="button"
                      disabled={index + offset < 0 || index + offset >= blocks.length}
                      onClick={() => move(offset)}
                    >
                      {t(offset < 0 ? 'pageBlocks.moveUp' : 'pageBlocks.moveDown')}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="quiet"
                    onClick={() => {
                      const neighbor = blocks[index + 1] ?? blocks[index - 1];
                      focus(neighbor ? neighbor.id : '');
                      onChange(blocks.filter((item) => item.id !== block.id));
                    }}
                  >
                    {t('config.remove')}
                  </Button>
                </div>
                {columns ? (
                  <div className="block-editor-columns">
                    {columns.map((col, column) => (
                      <fieldset key={column}>
                        <legend>{t('pageBlocks.column', { n: column + 1 })}</legend>
                        <BlockList
                          blocks={col}
                          forms={forms}
                          onChange={(next) =>
                            change(
                              'columns',
                              columns.map((items, i) => (i === column ? next : items)),
                            )
                          }
                          level={level + 1}
                          locale={locale}
                          csrf={csrf}
                          full={full}
                          focus={focus}
                          pickImage={pickImage}
                        />
                      </fieldset>
                    ))}
                    <div className="block-editor-actions">
                      {columns.length === 2 ? (
                        <Button type="button" onClick={() => change('columns', [...columns, []])}>
                          {t('pageBlocks.addColumn')}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          disabled={columns[2].length > 0}
                          onClick={() => change('columns', columns.slice(0, 2))}
                        >
                          {t('pageBlocks.removeColumn')}
                        </Button>
                      )}
                    </div>
                  </div>
                ) : currentKind === 'form' ? (
                  <Field label={t('forms.definition')}>
                    <select
                      value={block.properties.form_key + ':' + block.properties.form_version}
                      onChange={(event) => {
                        const form = forms.find(
                          (item) => item.key + ':' + item.version === event.target.value,
                        );
                        if (form) {
                          update(index, {
                            ...block,
                            properties: {
                              ...block.properties,
                              form_key: form.key,
                              form_version: form.version,
                            },
                          });
                        }
                      }}
                    >
                      {!forms.some(
                        (item) =>
                          item.key === block.properties.form_key &&
                          item.version === block.properties.form_version,
                      ) && (
                        <option
                          value={block.properties.form_key + ':' + block.properties.form_version}
                          disabled
                        >
                          {typeof block.properties.form_version === 'number'
                            ? t('forms.boundVersion', {
                                key: String(block.properties.form_key),
                                n: block.properties.form_version,
                              })
                            : t('forms.stale')}
                        </option>
                      )}
                      {forms.map((item) => (
                        <option value={item.key + ':' + item.version} key={item.key}>
                          {item.title} · {t('forms.version', { n: item.version })}
                        </option>
                      ))}
                    </select>
                  </Field>
                ) : currentKind ? (
                  <BlockFields
                    block={block}
                    kind={currentKind}
                    locale={locale}
                    change={change}
                    changeDestination={(href, resource) =>
                      update(index, {
                        ...block,
                        properties: { ...block.properties, href, resource },
                      })
                    }
                    pickImage={pickImage}
                  />
                ) : extension?.schema ? (
                  <PluginBlockFields
                    fields={extension.schema.fields}
                    values={block.properties}
                    editor={{ locale, csrf, forms }}
                    change={(properties) => update(index, { ...block, properties })}
                  />
                ) : extension ? (
                  <TextPanelFields block={block} locale={locale} change={change} />
                ) : (
                  <p className="vb-help">{t('pageBlocks.unknownHelp')}</p>
                )}
                {currentKind && (
                  <PageBlockStyle
                    block={block}
                    kind={currentKind}
                    change={(field, style) => update(index, withBlockStyle(block, field, style))}
                  />
                )}
              </fieldset>
            </li>
          );
        })}
      </ol>
      <div className="block-editor-actions">
        <Field label={t('pageBlocks.type')}>
          <select
            value={selected ? kind : selectedCore}
            onChange={(event) => setKind(event.target.value)}
          >
            {blockKinds
              .filter(
                (type) =>
                  (type !== 'columns' || level < 3) && (type !== 'form' || forms.length > 0),
              )
              .map((type) => (
                <option key={type} value={type}>
                  {t('pageBlocks.' + type)}
                </option>
              ))}
            {offered.map((item) => (
              <option key={contributionKey(item)} value={contributionKey(item)}>
                {localizedContribution(item.label, interfaceLocale)}
              </option>
            ))}
          </select>
        </Field>
        <Button
          type="button"
          disabled={full || (selectedCore === 'form' && !forms.length)}
          onClick={() => {
            const block = selected
              ? createPluginBlock(selected)
              : createBlock(
                  selectedCore,
                  selectedCore === 'form' && forms[0]
                    ? { form_key: forms[0].key, form_version: forms[0].version }
                    : {},
                );
            focus(block.id);
            onChange([...blocks, block]);
          }}
        >
          {t('pageBlocks.add')}
        </Button>
      </div>
    </div>
  );
}

function TextPanelFields({
  block,
  locale,
  change,
}: {
  block: PageBlock;
  locale: Locale;
  change: (field: string, value: unknown) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      {(['heading', 'text'] as const).map((key) => (
        <Field key={key} label={t('pageBlocks.field.' + key)}>
          <input
            dir="auto"
            lang={locale}
            maxLength={key === 'heading' ? 200 : 500}
            value={typeof block.properties[key] === 'string' ? block.properties[key] : ''}
            onChange={(event) => change(key, event.target.value)}
          />
        </Field>
      ))}
    </>
  );
}

function BlockFields({
  block,
  kind,
  locale,
  change,
  changeDestination,
  pickImage,
}: {
  block: PageBlock;
  kind: BlockKind;
  locale: Locale;
  change: (field: string, value: unknown) => void;
  changeDestination: (href?: string, resource?: ResourceReference) => void;
  pickImage: (id: string) => void;
}) {
  const { t } = useI18n();
  const props = block.properties;
  const value = (key: string) => {
    const field = props[key];
    return typeof field === 'string' ? field : '';
  };
  const text = (key: string, maxLength: number) => (
    <Field label={t('pageBlocks.field.' + key)}>
      <input
        dir="auto"
        lang={locale}
        maxLength={maxLength}
        value={value(key)}
        onChange={(e) => change(key, e.target.value)}
      />
    </Field>
  );
  const area = (key: string, maxLength: number, rows = 3) => (
    <Field label={t('pageBlocks.field.' + key)}>
      <textarea
        dir="auto"
        lang={locale}
        rows={rows}
        maxLength={maxLength}
        value={value(key)}
        onChange={(e) => change(key, e.target.value)}
      />
    </Field>
  );
  return (
    <>
      {kind === 'markdown' && (
        <Field label={t('owner.markdown')}>
          <textarea
            dir="auto"
            lang={locale}
            rows={7}
            value={value('markdown')}
            onChange={(e) => change('markdown', e.target.value)}
          />
        </Field>
      )}
      {kind === 'heading' && (
        <>
          {text('text', 200)}
          <Field label={t('pageBlocks.level')}>
            <select
              value={Number(props.level)}
              onChange={(e) => change('level', Number(e.target.value))}
            >
              {[2, 3, 4, 5, 6].map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </Field>
        </>
      )}
      {(kind === 'hero' || kind === 'call_to_action') && (
        <>
          {text('heading', 200)}
          {text('text', 1000)}
        </>
      )}
      {kind === 'quote' && (
        <>
          {area('text', 1000)}
          {text('cite', 200)}
        </>
      )}
      {kind === 'media_text' && (
        <>
          {text('heading', 200)}
          {area('text', 2000, 4)}
        </>
      )}
      {(kind === 'features' || kind === 'faq' || kind === 'products') && text('heading', 200)}
      {(kind === 'features' || kind === 'faq') && (
        <BlockItems block={block} kind={kind} locale={locale} change={change} />
      )}
      {kind === 'products' && <ProductFields block={block} locale={locale} change={change} />}
      {(kind === 'button' || kind === 'call_to_action' || kind === 'media_text') && (
        <>
          {text('label', 80)}
          <BlockDestination
            resource={props.resource as ResourceReference | undefined}
            href={value('href')}
            locale={locale}
            onChange={changeDestination}
          />
        </>
      )}
      {(kind === 'image' || kind === 'hero' || kind === 'media_text') && (
        <>
          <div className="block-editor-actions">
            {value('media_id') && (
              <img className="block-editor-image" src={'/media/' + value('media_id')} alt="" />
            )}
            <Button type="button" onClick={() => pickImage(block.id)}>
              {t('pageBlocks.chooseImage')}
            </Button>
            {kind === 'hero' && value('media_id') && (
              <Button type="button" onClick={() => change('media_id', '')}>
                {t('pageBlocks.clearImage')}
              </Button>
            )}
          </div>
          {(kind === 'image' || kind === 'media_text' || value('media_id')) && text('alt', 400)}
          {kind === 'image' && text('caption', 500)}
        </>
      )}
      {kind === 'content_list' && (
        <>
          <Field label={t('pageBlocks.section')}>
            <select value={value('section')} onChange={(e) => change('section', e.target.value)}>
              {['writing', 'pages', 'learning', 'docs'].map((section) => (
                <option value={section} key={section}>
                  {t(section === 'pages' ? 'owner.pages' : 'slot.' + section)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('pageBlocks.limit')}>
            <input
              type="number"
              min={1}
              max={12}
              value={Number(props.limit)}
              onChange={(e) => change('limit', Number(e.target.value))}
            />
          </Field>
        </>
      )}
    </>
  );
}

function BlockItems({
  block,
  kind,
  locale,
  change,
}: {
  block: PageBlock;
  kind: keyof typeof blockItems;
  locale: Locale;
  change: (field: string, value: unknown) => void;
}) {
  const { t } = useI18n();
  const { max, fields } = blockItems[kind];
  const items = Array.isArray(block.properties.items)
    ? (block.properties.items as Record<string, string>[])
    : [];
  const set = (next: Record<string, string>[]) => change('items', next);
  return (
    <div className="block-editor-items-list">
      {items.map((item, index) => (
        <fieldset key={index} className="block-editor-item">
          <legend>{t('pageBlocks.item', { n: index + 1 })}</legend>
          {fields.map((field) => {
            const long = field === 'text' || field === 'answer';
            const update = (next: string) =>
              set(items.map((row, i) => (i === index ? { ...row, [field]: next } : row)));
            return (
              <Field key={field} label={t('pageBlocks.field.' + field)}>
                {long ? (
                  <textarea
                    dir="auto"
                    lang={locale}
                    rows={2}
                    maxLength={field === 'answer' ? 2000 : 500}
                    value={item[field] ?? ''}
                    onChange={(e) => update(e.target.value)}
                  />
                ) : (
                  <input
                    dir="auto"
                    lang={locale}
                    maxLength={field === 'question' ? 200 : 120}
                    value={item[field] ?? ''}
                    onChange={(e) => update(e.target.value)}
                  />
                )}
              </Field>
            );
          })}
          <Button
            type="button"
            variant="quiet"
            disabled={items.length === 1}
            onClick={() => set(items.filter((_, i) => i !== index))}
          >
            {t('pageBlocks.removeItem')}
          </Button>
        </fieldset>
      ))}
      <Button
        type="button"
        disabled={items.length >= max}
        onClick={() =>
          set([
            ...items,
            Object.fromEntries(fields.map((field) => [field, ''])) as Record<string, string>,
          ])
        }
      >
        {t('pageBlocks.addItem')}
      </Button>
    </div>
  );
}

function ProductFields({
  block,
  locale,
  change,
}: {
  block: PageBlock;
  locale: Locale;
  change: (field: string, value: unknown) => void;
}) {
  const { t } = useI18n();
  const store = useResource<StoreWorkspace>(
    '/api/v1/owner/store?' + new URLSearchParams({ locale }),
  );
  const category = typeof block.properties.category === 'string' ? block.properties.category : '';
  const categories = store.data?.categories ?? [];
  return (
    <>
      <Field label={t('pageBlocks.field.category')}>
        <select value={category} onChange={(e) => change('category', e.target.value || undefined)}>
          <option value="">{t('pageBlocks.allProducts')}</option>
          {category && !categories.some((item) => item.key === category) && (
            <option value={category}>{category}</option>
          )}
          {categories.map((item) => (
            <option key={item.key} value={item.key}>
              {item.title}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('pageBlocks.limit')}>
        <input
          type="number"
          min={1}
          max={12}
          value={Number(block.properties.limit)}
          onChange={(e) => change('limit', Number(e.target.value))}
        />
      </Field>
      <p className="vb-help">{t('pageBlocks.productsHelp')}</p>
    </>
  );
}

function BlockDestination({
  resource,
  href,
  locale,
  onChange,
}: {
  resource?: ResourceReference;
  href: string;
  locale: Locale;
  onChange: (href?: string, reference?: ResourceReference) => void;
}) {
  const { t } = useI18n();
  const [choosingResource, setChoosingResource] = useState(false);
  const usesResource = !!resource || choosingResource;
  return (
    <>
      <Field label={t('resource.linkType')}>
        <select
          value={usesResource ? 'resource' : 'url'}
          onChange={(event) => {
            const internal = event.target.value === 'resource';
            setChoosingResource(internal);
            onChange(internal ? undefined : '');
          }}
        >
          <option value="url">{t('pageBlocks.field.href')}</option>
          <option value="resource">{t('resource.destination')}</option>
        </select>
      </Field>
      {usesResource ? (
        <ResourceLinkField
          value={resource}
          sourceLocale={locale}
          onChange={(reference) => onChange(undefined, reference)}
        />
      ) : (
        <Field label={t('pageBlocks.field.href')}>
          <input
            dir="auto"
            lang={locale}
            maxLength={2048}
            value={href}
            onChange={(e) => onChange(e.target.value)}
          />
        </Field>
      )}
    </>
  );
}
