import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { resolveLabel } from '../../../ui/src/i18n/resolve';
import { dirOf } from '../../../ui/src/i18n/locales';
import type { Locale, PageBlock, PageBlockDocument } from '../api/content';
import { formsURL, type LeadForm } from '../api/forms';
import type { ResourceReference } from '../api/resources';
import type { StoreWorkspace } from '../api/store';
import {
  contributionKey,
  localizedContribution,
  useExtensionCatalog,
} from '../features/owner/ExtensionCatalog';
import { MediaLibrary, type UsedMedia } from '../features/owner/MediaLibrary';
import { ResourceLinkField } from '../features/owner/ResourceLinkField';
import {
  blockColumns,
  blockGroups,
  blockItems,
  blockKind,
  blockSummary,
  blockSurfaces,
  blockVariants,
  countBlocks,
  createBlock,
  moveBlock,
  pageTemplates,
  templateBlocks,
  withBlockStyle,
  type BlockKind,
} from '../pages/admin/editor/pageBlocks';
import { Sketch, sketches } from '../pages/admin/editor/PageBlockStyle';
import { useResource } from '../pages/public/api';
import { MButton, MField, MTabs } from './parts';

const icons: Record<BlockKind, IconName> = {
  hero: 'image',
  media_text: 'split',
  features: 'layout',
  heading: 'article',
  markdown: 'page',
  quote: 'quote',
  image: 'image',
  content_list: 'ul',
  products: 'bag',
  call_to_action: 'sparkle',
  button: 'link',
  form: 'forms',
  faq: 'updown',
  columns: 'split',
  divider: 'hr',
};

type Shared = {
  locale: Locale;
  forms: LeadForm[];
  full: boolean;
  open: string;
  setOpen: (id: string) => void;
  focus: (id: string) => void;
  pickImage: (id: string) => void;
};

/** The Meridian page builder: an outline of blocks, one open at a time, and a library. */
export function MeridianBlockEditor({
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
  const { t } = useI18n();
  const [open, setOpenState] = useState('');
  const [library, setLibrary] = useState<'' | 'blocks' | 'templates'>(
    value.blocks.length ? '' : 'templates',
  );
  const [picker, setPicker] = useState('');
  const focus = useRef('');
  const catalog = useResource<LeadForm[]>(formsURL);
  const forms = Array.isArray(catalog.data)
    ? catalog.data.filter((form) => form.enabled && !form.withdrawn)
    : [];
  const used = countBlocks(value.blocks);
  const libraryId = useId();
  useLayoutEffect(() => {
    if (focus.current) {
      document.getElementById('m-block-' + focus.current)?.focus();
      focus.current = '';
    }
  }, [value, open, picker]);
  const setOpen = (id: string) => {
    focus.current = id;
    setOpenState(id);
  };
  const insert = (blocks: PageBlock[]) => {
    onChange({ ...value, blocks: [...value.blocks, ...blocks] });
    setLibrary('');
    setOpen(blocks[0].id);
  };
  function choose(media: UsedMedia) {
    if (media.kind !== 'image') {
      return;
    }
    const select = (blocks: PageBlock[]): PageBlock[] =>
      blocks.map((block) => {
        if (block.id === picker) {
          return { ...block, properties: { ...block.properties, media_id: media.id } };
        }
        const columns = blockColumns(block);
        return columns
          ? { ...block, properties: { ...block.properties, columns: columns.map(select) } }
          : block;
      });
    onChange({ ...value, blocks: select(value.blocks) });
    focus.current = picker;
    setPicker('');
  }
  if (picker) {
    return (
      <section className="m-widget m-blocks-picker" aria-label={t('pageBlocks.chooseImage')}>
        <header className="m-w-head">
          <h2>{t('pageBlocks.chooseImage')}</h2>
          <MButton
            size="sm"
            onClick={() => {
              focus.current = picker;
              setPicker('');
            }}
          >
            {t('config.cancel')}
          </MButton>
        </header>
        <div className="m-w-body">
          <MediaLibrary csrf={csrf} imageOnly onSelect={choose} />
        </div>
      </section>
    );
  }
  return (
    <div className="m-blocks" dir={dirOf(locale)}>
      <div className="m-blocks-head">
        <span className="m-muted-line">{t('meridian.blocks.count', { n: used })}</span>
        <div className="m-row-actions">
          {(['blocks', 'templates'] as const).map((panel) => (
            <MButton
              key={panel}
              size="sm"
              tone={panel === 'blocks' ? 'primary' : undefined}
              icon={panel === 'blocks' ? 'plus' : 'layout'}
              aria-expanded={library === panel}
              aria-controls={libraryId}
              disabled={used >= 100}
              onClick={() => setLibrary(library === panel ? '' : panel)}
            >
              {t(panel === 'blocks' ? 'pageBlocks.add' : 'meridian.blocks.templates')}
            </MButton>
          ))}
        </div>
      </div>
      {library && (
        <Library
          id={libraryId}
          panel={library}
          setPanel={setLibrary}
          remaining={100 - used}
          forms={forms}
          locale={locale}
          title={title}
          summary={summary}
          insert={insert}
        />
      )}
      {value.blocks.length ? (
        <BlockList
          blocks={value.blocks}
          onChange={(blocks) => onChange({ ...value, blocks })}
          depth={1}
          shared={{
            locale,
            forms,
            full: used >= 100,
            open,
            setOpen,
            focus: (id) => {
              focus.current = id;
            },
            pickImage: setPicker,
          }}
        />
      ) : (
        !library && <p className="m-empty">{t('meridian.blocks.empty')}</p>
      )}
    </div>
  );
}

function Library({
  id,
  panel,
  setPanel,
  remaining,
  forms,
  locale,
  title,
  summary,
  insert,
}: {
  id: string;
  panel: 'blocks' | 'templates';
  setPanel: (panel: 'blocks' | 'templates') => void;
  remaining: number;
  forms: LeadForm[];
  locale: Locale;
  title: string;
  summary: string;
  insert: (blocks: PageBlock[]) => void;
}) {
  const { t, locale: interfaceLocale } = useI18n();
  const { items } = useExtensionCatalog();
  const plugins = items.filter((item) => item.kind === 'builder_block');
  const text = (key: string) => resolveLabel(key, locale).text;
  return (
    <section
      id={id}
      className="m-widget m-blocks-library"
      aria-label={t('meridian.blocks.library')}
    >
      <header className="m-w-head">
        <MTabs
          label={t('meridian.blocks.library')}
          current={panel}
          onChange={(key) => setPanel(key as 'blocks' | 'templates')}
          tabs={[
            { key: 'blocks', label: t('meridian.blocks.blocksTab') },
            { key: 'templates', label: t('meridian.blocks.templates') },
          ]}
        />
      </header>
      <div className="m-w-body">
        {panel === 'blocks' ? (
          <>
            {blockGroups.map((group) => (
              <div className="m-blocks-group" key={group.id}>
                <h3>{t('meridian.blocks.group.' + group.id)}</h3>
                <div className="m-blocks-tiles">
                  {group.kinds.map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className="m-blocks-tile"
                      disabled={remaining < 1 || (kind === 'form' && !forms.length)}
                      onClick={() =>
                        insert([
                          createBlock(
                            kind,
                            kind === 'form' && forms[0]
                              ? { form_key: forms[0].key, form_version: forms[0].version }
                              : {},
                          ),
                        ])
                      }
                    >
                      <Icon name={icons[kind]} size={18} />
                      <strong>{t('pageBlocks.' + kind)}</strong>
                      <small>{t('meridian.blocks.desc.' + kind)}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {plugins.length > 0 && (
              <div className="m-blocks-group">
                <h3>{t('meridian.blocks.group.plugins')}</h3>
                <div className="m-blocks-tiles">
                  {plugins.map((item) => (
                    <button
                      key={contributionKey(item)}
                      type="button"
                      className="m-blocks-tile"
                      disabled={remaining < 1}
                      onClick={() =>
                        insert([
                          {
                            id: crypto.randomUUID(),
                            type: contributionKey(item),
                            version: item.version,
                            properties: { text: '' },
                          },
                        ])
                      }
                    >
                      <Icon name="plug" size={18} />
                      <strong>{localizedContribution(item.label, interfaceLocale)}</strong>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="m-blocks-tiles m-blocks-templates">
            {pageTemplates.map((template) => {
              const blocks = templateBlocks(template, { title, summary, form: forms[0], text });
              return (
                <button
                  key={template}
                  type="button"
                  className="m-blocks-tile"
                  disabled={countBlocks(blocks) > remaining}
                  onClick={() => insert(blocks)}
                >
                  <Icon name="layout" size={18} />
                  <strong>{t('pageBlocks.tpl.' + template)}</strong>
                  <small>
                    {blocks.map((block) => t('pageBlocks.' + blockKind(block))).join(' · ')}
                  </small>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

function BlockList({
  blocks,
  onChange,
  depth,
  shared,
}: {
  blocks: PageBlock[];
  onChange: (blocks: PageBlock[]) => void;
  depth: number;
  shared: Shared;
}) {
  const { t, locale: interfaceLocale } = useI18n();
  const { items } = useExtensionCatalog();
  const plugins = items.filter((item) => item.kind === 'builder_block');
  const update = (index: number, block: PageBlock) =>
    onChange(blocks.map((item, i) => (i === index ? block : item)));
  return (
    <ol className="m-blocks-list">
      {blocks.map((block, index) => {
        const kind = blockKind(block);
        const plugin = plugins.find(
          (item) => contributionKey(item) === block.type && item.version === block.version,
        );
        const name = kind
          ? t('pageBlocks.' + kind)
          : plugin
            ? localizedContribution(plugin.label, interfaceLocale)
            : t('pageBlocks.unavailable');
        const expanded = shared.open === block.id;
        const move = (offset: number) => {
          const next = moveBlock(blocks, index, offset);
          if (next !== blocks) {
            shared.focus(block.id);
            onChange(next);
          }
        };
        const copy = () => {
          const clone = structuredClone(block);
          const renumber = (item: PageBlock): PageBlock => {
            const columns = blockColumns(item);
            return {
              ...item,
              id: crypto.randomUUID(),
              properties: columns
                ? { ...item.properties, columns: columns.map((col) => col.map(renumber)) }
                : item.properties,
            };
          };
          const duplicate = renumber(clone);
          onChange([...blocks.slice(0, index + 1), duplicate, ...blocks.slice(index + 1)]);
          shared.setOpen(duplicate.id);
        };
        return (
          <li key={block.id} className="m-block" data-open={expanded || undefined}>
            <div className="m-block-row">
              <button
                type="button"
                id={'m-block-' + block.id}
                className="m-block-toggle"
                aria-expanded={expanded}
                aria-controls={'m-block-body-' + block.id}
                onClick={() => shared.setOpen(expanded ? '' : block.id)}
              >
                <span className="m-ico">
                  <Icon name={kind ? icons[kind] : 'plug'} size={16} />
                </span>
                <span className="m-block-name">
                  <strong>{name}</strong>
                  <small dir="auto">{blockSummary(block)}</small>
                </span>
                <Icon name="chevron" size={16} />
              </button>
              <div className="m-row-actions m-block-actions">
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="arrowUp"
                  aria-label={t('pageBlocks.moveUp')}
                  title={t('pageBlocks.moveUp')}
                  disabled={index === 0}
                  onClick={() => move(-1)}
                />
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="arrowDown"
                  aria-label={t('pageBlocks.moveDown')}
                  title={t('pageBlocks.moveDown')}
                  disabled={index === blocks.length - 1}
                  onClick={() => move(1)}
                />
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="plus"
                  aria-label={t('meridian.blocks.duplicate')}
                  title={t('meridian.blocks.duplicate')}
                  disabled={shared.full}
                  onClick={copy}
                />
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="trash"
                  aria-label={t('config.remove')}
                  title={t('config.remove')}
                  onClick={() => {
                    const neighbor = blocks[index + 1] ?? blocks[index - 1];
                    shared.focus(neighbor ? neighbor.id : '');
                    onChange(blocks.filter((item) => item.id !== block.id));
                  }}
                />
              </div>
            </div>
            {expanded && (
              <div className="m-block-body" id={'m-block-body-' + block.id}>
                {kind ? (
                  <>
                    <Fields
                      block={block}
                      kind={kind}
                      depth={depth}
                      shared={shared}
                      update={(next) => update(index, next)}
                    />
                    <Style
                      block={block}
                      kind={kind}
                      change={(field, style) => update(index, withBlockStyle(block, field, style))}
                    />
                  </>
                ) : plugin ? (
                  (['heading', 'text'] as const).map((key) => (
                    <MField key={key} label={t('pageBlocks.field.' + key)}>
                      {(control) => (
                        <input
                          {...control}
                          dir="auto"
                          lang={shared.locale}
                          maxLength={key === 'heading' ? 200 : 500}
                          value={
                            typeof block.properties[key] === 'string'
                              ? String(block.properties[key])
                              : ''
                          }
                          onChange={(event) =>
                            update(index, {
                              ...block,
                              properties: { ...block.properties, [key]: event.target.value },
                            })
                          }
                        />
                      )}
                    </MField>
                  ))
                ) : (
                  <p className="m-muted-line">{t('pageBlocks.unknownHelp')}</p>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Fields({
  block,
  kind,
  depth,
  shared,
  update,
}: {
  block: PageBlock;
  kind: BlockKind;
  depth: number;
  shared: Shared;
  update: (block: PageBlock) => void;
}) {
  const { t } = useI18n();
  const { locale } = shared;
  const props = block.properties;
  const value = (key: string) => (typeof props[key] === 'string' ? String(props[key]) : '');
  const change = (key: string, next: unknown) => {
    const properties = { ...props, [key]: next };
    if (next === undefined) {
      delete properties[key];
    }
    if (kind === 'hero' && key === 'media_id' && next === '') {
      delete properties.alt;
    }
    update({ ...block, properties });
  };
  const text = (key: string, max: number, long = false) => (
    <MField label={t('pageBlocks.field.' + key)} counter={`${value(key).length}/${max}`}>
      {(control) =>
        long ? (
          <textarea
            {...control}
            dir="auto"
            lang={locale}
            rows={key === 'markdown' ? 8 : 3}
            maxLength={max}
            value={value(key)}
            onChange={(event) => change(key, event.target.value)}
          />
        ) : (
          <input
            {...control}
            dir="auto"
            lang={locale}
            maxLength={max}
            value={value(key)}
            onChange={(event) => change(key, event.target.value)}
          />
        )
      }
    </MField>
  );
  const columns = blockColumns(block);
  const image = kind === 'image' || kind === 'hero' || kind === 'media_text';
  return (
    <div className="m-block-fields">
      {kind === 'markdown' && (
        <MField label={t('owner.markdown')}>
          {(control) => (
            <textarea
              {...control}
              dir="auto"
              lang={locale}
              rows={8}
              value={value('markdown')}
              onChange={(event) => change('markdown', event.target.value)}
            />
          )}
        </MField>
      )}
      {kind === 'heading' && (
        <>
          {text('text', 200)}
          <MField label={t('pageBlocks.level')}>
            {(control) => (
              <select
                {...control}
                value={Number(props.level)}
                onChange={(event) => change('level', Number(event.target.value))}
              >
                {[2, 3, 4, 5, 6].map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            )}
          </MField>
        </>
      )}
      {(kind === 'hero' || kind === 'call_to_action' || kind === 'media_text') &&
        text('heading', 200)}
      {(kind === 'hero' || kind === 'call_to_action') && text('text', 1000, true)}
      {kind === 'media_text' && text('text', 2000, true)}
      {kind === 'quote' && (
        <>
          {text('text', 1000, true)}
          {text('cite', 200)}
        </>
      )}
      {(kind === 'features' || kind === 'faq' || kind === 'products') && text('heading', 200)}
      {(kind === 'features' || kind === 'faq') && (
        <Items kind={kind} block={block} locale={locale} change={change} />
      )}
      {kind === 'products' && <Products block={block} locale={locale} change={change} />}
      {image && (
        <div className="m-field">
          <span className="m-field-label">{t('pageBlocks.image')}</span>
          <div className="m-media-row">
            <span className="m-media-thumb">
              {value('media_id') ? (
                <img src={'/media/' + value('media_id')} alt="" />
              ) : (
                <Icon name="image" size={20} />
              )}
            </span>
            <div className="m-row-actions">
              <MButton size="sm" onClick={() => shared.pickImage(block.id)}>
                {t('pageBlocks.chooseImage')}
              </MButton>
              {kind === 'hero' && value('media_id') && (
                <MButton size="sm" tone="quiet" onClick={() => change('media_id', '')}>
                  {t('pageBlocks.clearImage')}
                </MButton>
              )}
            </div>
          </div>
        </div>
      )}
      {image && (kind !== 'hero' || value('media_id')) && text('alt', 400)}
      {kind === 'image' && text('caption', 500)}
      {(kind === 'button' || kind === 'call_to_action' || kind === 'media_text') && (
        <>
          {text('label', 80)}
          <Destination
            resource={props.resource as ResourceReference | undefined}
            href={value('href')}
            locale={locale}
            onChange={(href, resource) =>
              update({ ...block, properties: { ...props, href, resource } })
            }
          />
        </>
      )}
      {kind === 'content_list' && (
        <>
          <MField label={t('pageBlocks.section')}>
            {(control) => (
              <select
                {...control}
                value={value('section')}
                onChange={(event) => change('section', event.target.value)}
              >
                {['writing', 'pages', 'learning', 'docs'].map((section) => (
                  <option value={section} key={section}>
                    {t(section === 'pages' ? 'owner.pages' : 'slot.' + section)}
                  </option>
                ))}
              </select>
            )}
          </MField>
          <Limit value={Number(props.limit)} change={(n) => change('limit', n)} />
        </>
      )}
      {kind === 'form' && (
        <MField label={t('forms.definition')}>
          {(control) => (
            <select
              {...control}
              value={props.form_key + ':' + props.form_version}
              onChange={(event) => {
                const form = shared.forms.find(
                  (item) => item.key + ':' + item.version === event.target.value,
                );
                if (form) {
                  update({
                    ...block,
                    properties: { ...props, form_key: form.key, form_version: form.version },
                  });
                }
              }}
            >
              {!shared.forms.some(
                (item) => item.key === props.form_key && item.version === props.form_version,
              ) && (
                <option value={props.form_key + ':' + props.form_version} disabled>
                  {t('forms.stale')}
                </option>
              )}
              {shared.forms.map((item) => (
                <option value={item.key + ':' + item.version} key={item.key}>
                  {item.title} · {t('forms.version', { n: item.version })}
                </option>
              ))}
            </select>
          )}
        </MField>
      )}
      {columns && (
        <div className="m-block-columns">
          {columns.map((col, column) => (
            <section
              key={column}
              className="m-block-column"
              aria-label={t('pageBlocks.column', { n: column + 1 })}
            >
              <h4>{t('pageBlocks.column', { n: column + 1 })}</h4>
              <BlockList
                blocks={col}
                depth={depth + 1}
                shared={shared}
                onChange={(next) =>
                  change(
                    'columns',
                    columns.map((items, i) => (i === column ? next : items)),
                  )
                }
              />
              <AddToColumn
                depth={depth}
                shared={shared}
                add={(added) => {
                  change(
                    'columns',
                    columns.map((items, i) => (i === column ? [...items, added] : items)),
                  );
                  shared.setOpen(added.id);
                }}
              />
            </section>
          ))}
          <div className="m-row-actions">
            {columns.length === 2 ? (
              <MButton size="sm" onClick={() => change('columns', [...columns, []])}>
                {t('pageBlocks.addColumn')}
              </MButton>
            ) : (
              <MButton
                size="sm"
                disabled={columns[2].length > 0}
                onClick={() => change('columns', columns.slice(0, 2))}
              >
                {t('pageBlocks.removeColumn')}
              </MButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AddToColumn({
  depth,
  shared,
  add,
}: {
  depth: number;
  shared: Shared;
  add: (block: PageBlock) => void;
}) {
  const { t } = useI18n();
  const [kind, setKind] = useState<BlockKind>('markdown');
  const choices = blockGroups
    .flatMap((group) => group.kinds)
    .filter(
      (type) => (type !== 'columns' || depth < 2) && (type !== 'form' || shared.forms.length),
    );
  return (
    <div className="m-row-actions m-block-add">
      <select
        aria-label={t('pageBlocks.type')}
        value={kind}
        onChange={(event) => setKind(event.target.value as BlockKind)}
      >
        {choices.map((type) => (
          <option key={type} value={type}>
            {t('pageBlocks.' + type)}
          </option>
        ))}
      </select>
      <MButton
        size="sm"
        icon="plus"
        disabled={shared.full}
        onClick={() =>
          add(
            createBlock(
              kind,
              kind === 'form' && shared.forms[0]
                ? { form_key: shared.forms[0].key, form_version: shared.forms[0].version }
                : {},
            ),
          )
        }
      >
        {t('pageBlocks.add')}
      </MButton>
    </div>
  );
}

function Limit({ value, change }: { value: number; change: (n: number) => void }) {
  const { t } = useI18n();
  return (
    <MField label={t('pageBlocks.limit')}>
      {(control) => (
        <input
          {...control}
          type="number"
          min={1}
          max={12}
          value={value}
          onChange={(event) => change(Number(event.target.value))}
        />
      )}
    </MField>
  );
}

function Items({
  kind,
  block,
  locale,
  change,
}: {
  kind: keyof typeof blockItems;
  block: PageBlock;
  locale: Locale;
  change: (key: string, value: unknown) => void;
}) {
  const { t } = useI18n();
  const { max, fields } = blockItems[kind];
  const items = Array.isArray(block.properties.items)
    ? (block.properties.items as Record<string, string>[])
    : [];
  const set = (next: Record<string, string>[]) => change('items', next);
  return (
    <div className="m-block-items">
      {items.map((item, index) => (
        <fieldset key={index} className="m-block-item">
          <legend>{t('pageBlocks.item', { n: index + 1 })}</legend>
          {fields.map((field) => {
            const long = field === 'text' || field === 'answer';
            const limit =
              field === 'answer' ? 2000 : field === 'text' ? 500 : field === 'question' ? 200 : 120;
            const write = (next: string) =>
              set(items.map((row, i) => (i === index ? { ...row, [field]: next } : row)));
            return (
              <MField key={field} label={t('pageBlocks.field.' + field)}>
                {(control) =>
                  long ? (
                    <textarea
                      {...control}
                      dir="auto"
                      lang={locale}
                      rows={2}
                      maxLength={limit}
                      value={item[field] ?? ''}
                      onChange={(event) => write(event.target.value)}
                    />
                  ) : (
                    <input
                      {...control}
                      dir="auto"
                      lang={locale}
                      maxLength={limit}
                      value={item[field] ?? ''}
                      onChange={(event) => write(event.target.value)}
                    />
                  )
                }
              </MField>
            );
          })}
          <div className="m-row-actions">
            <MButton
              size="sm"
              tone="quiet"
              icon="trash"
              disabled={items.length === 1}
              onClick={() => set(items.filter((_, i) => i !== index))}
            >
              {t('pageBlocks.removeItem')}
            </MButton>
          </div>
        </fieldset>
      ))}
      <MButton
        size="sm"
        icon="plus"
        disabled={items.length >= max}
        onClick={() =>
          set([
            ...items,
            Object.fromEntries(fields.map((field) => [field, ''])) as Record<string, string>,
          ])
        }
      >
        {t('pageBlocks.addItem')}
      </MButton>
    </div>
  );
}

function Products({
  block,
  locale,
  change,
}: {
  block: PageBlock;
  locale: Locale;
  change: (key: string, value: unknown) => void;
}) {
  const { t } = useI18n();
  const store = useResource<StoreWorkspace>(
    '/api/v1/owner/store?' + new URLSearchParams({ locale }),
  );
  const category = typeof block.properties.category === 'string' ? block.properties.category : '';
  const categories = store.data?.categories ?? [];
  return (
    <>
      <MField label={t('pageBlocks.field.category')} help={t('pageBlocks.productsHelp')}>
        {(control) => (
          <select
            {...control}
            value={category}
            onChange={(event) => change('category', event.target.value || undefined)}
          >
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
        )}
      </MField>
      <Limit value={Number(block.properties.limit)} change={(n) => change('limit', n)} />
    </>
  );
}

function Destination({
  resource,
  href,
  locale,
  onChange,
}: {
  resource?: ResourceReference;
  href: string;
  locale: Locale;
  onChange: (href?: string, resource?: ResourceReference) => void;
}) {
  const { t } = useI18n();
  const [internal, setInternal] = useState(!!resource);
  const usesResource = !!resource || internal;
  return (
    <>
      <div className="m-field">
        <span className="m-field-label">{t('resource.linkType')}</span>
        <div className="m-seg" role="radiogroup" aria-label={t('resource.linkType')}>
          {(['url', 'resource'] as const).map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              className="m-seg-button"
              aria-checked={(type === 'resource') === usesResource}
              onClick={() => {
                setInternal(type === 'resource');
                onChange(type === 'resource' ? undefined : '');
              }}
            >
              {t(type === 'url' ? 'pageBlocks.field.href' : 'resource.destination')}
            </button>
          ))}
        </div>
      </div>
      {usesResource ? (
        <ResourceLinkField
          value={resource}
          sourceLocale={locale}
          onChange={(reference) => onChange(undefined, reference)}
        />
      ) : (
        <MField label={t('pageBlocks.field.href')}>
          {(control) => (
            <input
              {...control}
              dir="ltr"
              maxLength={2048}
              value={href}
              onChange={(event) => onChange(event.target.value)}
            />
          )}
        </MField>
      )}
    </>
  );
}

/** Layout and background, as sketch radios and swatches. */
function Style({
  block,
  kind,
  change,
}: {
  block: PageBlock;
  kind: BlockKind;
  change: (field: 'variant' | 'surface', value: string) => void;
}) {
  const { t } = useI18n();
  const variants = ['', ...blockVariants[kind]];
  const surfaces = ['', ...blockSurfaces];
  const current = (field: 'variant' | 'surface', options: readonly string[]) => {
    const value = block.properties[field];
    return typeof value === 'string' && options.includes(value) ? value : '';
  };
  const variant = current('variant', variants);
  const surface = current('surface', surfaces);
  return (
    <div className="m-block-style">
      <div className="m-field">
        <span className="m-field-label" id={'m-variant-' + block.id}>
          {t('pageBlocks.variant')}
        </span>
        <div
          className="m-block-variants"
          role="radiogroup"
          aria-labelledby={'m-variant-' + block.id}
        >
          {variants.map((option) => (
            <button
              key={option || 'default'}
              type="button"
              role="radio"
              className="m-block-variant"
              aria-checked={variant === option}
              onClick={() => change('variant', option)}
            >
              <Sketch spec={sketches[kind + ':' + option] ?? ''} />
              <span>{t('pageBlocks.variant.' + (option || 'default'))}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="m-field">
        <span className="m-field-label" id={'m-surface-' + block.id}>
          {t('pageBlocks.surface')}
        </span>
        <div
          className="m-block-surfaces"
          role="radiogroup"
          aria-labelledby={'m-surface-' + block.id}
        >
          {surfaces.map((option) => (
            <button
              key={option || 'default'}
              type="button"
              role="radio"
              className="m-block-surface"
              aria-checked={surface === option}
              onClick={() => change('surface', option)}
            >
              <i data-swatch={option || 'default'} aria-hidden="true" />
              <span>{t('pageBlocks.surface.' + (option || 'default'))}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
