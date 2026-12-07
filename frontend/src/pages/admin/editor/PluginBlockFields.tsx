import { useState } from 'react';
import { Button, Field, useI18n } from '@ui';
import type { Locale, PageBlock } from '../../../api/content';
import type { LeadForm } from '../../../api/forms';
import type { ResourceReference } from '../../../api/resources';
import type { StoreWorkspace } from '../../../api/store';
import {
  contributionKey,
  localizedContribution,
  type BlockField,
  type RegisteredContribution,
} from '../../../features/owner/ExtensionCatalog';
import { MediaLibrary } from '../../../features/owner/MediaLibrary';
import { ResourceLinkField } from '../../../features/owner/ResourceLinkField';
import { useResource } from '../../public/api';

type Values = Record<string, unknown>;
type EditorContext = { locale: Locale; csrf: string; forms: LeadForm[] };
type Control = {
  field: BlockField;
  label: string;
  value: unknown;
  change: (value: unknown) => void;
  editor: EditorContext;
};

export function createPluginBlock(declaration: RegisteredContribution): PageBlock {
  const properties: Values = declaration.schema ? {} : { text: '' };
  for (const field of declaration.schema?.fields ?? []) {
    if (field.type === 'boolean' && field.required) {
      properties[field.key] = false;
    }
  }
  return {
    id: crypto.randomUUID(),
    type: contributionKey(declaration),
    version: declaration.version,
    properties,
  };
}

function objectValue(value: unknown): Values {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Values) : {};
}

function textValue(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function PluginBlockFields({
  fields,
  values,
  change,
  editor,
}: {
  fields: BlockField[];
  values: Values;
  change: (values: Values) => void;
  editor: EditorContext;
}) {
  const { locale } = useI18n();
  return (
    <div className="block-plugin-fields">
      {fields.map((field) => (
        <PluginField
          key={field.key}
          field={field}
          label={localizedContribution(field.label, locale)}
          value={values[field.key]}
          editor={editor}
          change={(value) => {
            const next = { ...values };
            if (value === undefined) {
              delete next[field.key];
            } else {
              next[field.key] = value;
            }
            change(next);
          }}
        />
      ))}
    </div>
  );
}

function PluginField(control: Control) {
  const { field, label, value, change, editor } = control;
  const { t, locale } = useI18n();
  const required = field.required;
  if (field.type === 'group') {
    const items: Values[] = Array.isArray(value) ? value : [];
    return (
      <fieldset>
        <legend>{label}</legend>
        {items.map((item, i) => (
          <fieldset key={i}>
            <legend>{t('pageBlocks.item', { n: i + 1 })}</legend>
            <PluginBlockFields
              fields={field.fields ?? []}
              values={item}
              editor={editor}
              change={(next) => change(items.map((row, index) => (index === i ? next : row)))}
            />
            <Button type="button" onClick={() => change(items.filter((_, index) => index !== i))}>
              {t('pageBlocks.removeItem')}
            </Button>
          </fieldset>
        ))}
        <Button
          type="button"
          disabled={items.length >= (field.max_items ?? 0)}
          onClick={() => {
            const values: Values = {};
            for (const child of field.fields ?? []) {
              if (child.type === 'boolean' && child.required) {
                values[child.key] = false;
              }
            }
            change([...items, values]);
          }}
        >
          {t('pageBlocks.addItem')}
        </Button>
      </fieldset>
    );
  }
  if (field.type === 'image') {
    return <PluginImage control={control} />;
  }
  if (field.type === 'link') {
    return <PluginLink control={control} />;
  }
  if (field.type === 'category') {
    return <PluginCategory control={control} />;
  }
  if (field.type === 'form') {
    const bound = objectValue(value);
    const key = bound.form_key ? bound.form_key + ':' + bound.form_version : '';
    return (
      <Field label={label}>
        <select
          required={required}
          value={key}
          onChange={(event) => {
            const form = editor.forms.find(
              (item) => item.key + ':' + item.version === event.target.value,
            );
            change(
              form ? { $type: 'form', form_key: form.key, form_version: form.version } : undefined,
            );
          }}
        >
          <option value="">{t('config.none')}</option>
          {key && !editor.forms.some((item) => item.key + ':' + item.version === key) && (
            <option value={key} disabled>
              {t('forms.stale')}
            </option>
          )}
          {editor.forms.map((form) => (
            <option key={form.key} value={form.key + ':' + form.version}>
              {form.title} · {t('forms.version', { n: form.version })}
            </option>
          ))}
        </select>
      </Field>
    );
  }
  if (field.type === 'boolean') {
    return (
      <Field label={label}>
        <input
          type="checkbox"
          checked={value === true}
          onChange={(e) => change(e.target.checked)}
        />
      </Field>
    );
  }
  if (field.type === 'choice' || field.type === 'section') {
    const choices =
      field.type === 'choice'
        ? (field.choices ?? []).map((item) => ({
            value: item.value,
            label: localizedContribution(item.label, locale),
          }))
        : ['writing', 'pages', 'learning', 'docs'].map((key) => ({
            value: key,
            label: t(key === 'pages' ? 'owner.pages' : 'slot.' + key),
          }));
    return (
      <Field label={label}>
        <select
          required={required}
          value={textValue(value)}
          onChange={(e) => change(e.target.value || undefined)}
        >
          <option value="">{t('config.none')}</option>
          {choices.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      </Field>
    );
  }
  if (field.type === 'number') {
    return (
      <Field label={label}>
        <input
          type="number"
          min={field.min}
          max={field.max}
          required={required}
          value={typeof value === 'number' ? value : ''}
          onChange={(e) => change(e.target.value === '' ? undefined : e.target.valueAsNumber)}
        />
      </Field>
    );
  }
  const markdown = field.type === 'markdown';
  const props = {
    dir: 'auto',
    lang: editor.locale,
    maxLength: field.max_length,
    required,
    value: textValue(markdown ? objectValue(value).text : value),
  };
  return (
    <Field label={label}>
      {field.type === 'text' ? (
        <input {...props} onChange={(e) => change(e.target.value || undefined)} />
      ) : (
        <textarea
          {...props}
          rows={markdown ? 5 : 3}
          onChange={(e) => {
            const text = e.target.value;
            change(text ? (markdown ? { $type: 'markdown', text } : text) : undefined);
          }}
        />
      )}
    </Field>
  );
}

function PluginImage({ control: { label, value, change, editor } }: { control: Control }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const image = objectValue(value);
  const id = textValue(image.media_id);
  return (
    <fieldset>
      <legend>{label}</legend>
      {id && (
        <>
          <img
            className="m-block-preview-image"
            src={'/media/' + encodeURIComponent(id)}
            alt={textValue(image.alt)}
            width={96}
          />
          <Field label={t('pageBlocks.field.alt')}>
            <input
              dir="auto"
              lang={editor.locale}
              value={textValue(image.alt)}
              maxLength={400}
              onChange={(e) => change({ ...image, alt: e.target.value })}
            />
          </Field>
          <Button type="button" onClick={() => change(undefined)}>
            {t('pageBlocks.clearImage')}
          </Button>
        </>
      )}
      <Button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('pageBlocks.chooseImage')}
      </Button>
      {open && (
        <MediaLibrary
          csrf={editor.csrf}
          imageOnly
          onSelect={(media) => {
            if (media.kind === 'image') {
              change({ $type: 'image', media_id: media.id, alt: textValue(image.alt) });
              setOpen(false);
            }
          }}
        />
      )}
    </fieldset>
  );
}

function PluginLink({ control: { field, label, value, change, editor } }: { control: Control }) {
  const { t } = useI18n();
  const link = objectValue(value);
  const [internal, setInternal] = useState(false);
  const reference = link.resource as ResourceReference | undefined;
  const usesResource = !!reference || internal;
  return (
    <fieldset>
      <legend>{label}</legend>
      <Field label={t('resource.linkType')}>
        <select
          value={usesResource ? 'resource' : 'url'}
          onChange={(e) => {
            setInternal(e.target.value === 'resource');
            change(undefined);
          }}
        >
          <option value="url">{t('pageBlocks.field.href')}</option>
          <option value="resource">{t('resource.destination')}</option>
        </select>
      </Field>
      {usesResource ? (
        <ResourceLinkField
          value={reference}
          sourceLocale={editor.locale}
          onChange={(next) => change({ $type: 'link', resource: next })}
        />
      ) : (
        <Field label={t('pageBlocks.field.href')}>
          <input
            dir="ltr"
            maxLength={2048}
            required={field.required}
            value={textValue(link.href)}
            onChange={(e) =>
              change(e.target.value ? { $type: 'link', href: e.target.value } : undefined)
            }
          />
        </Field>
      )}
      {reference && (
        <Button type="button" onClick={() => change(undefined)}>
          {t('config.remove')}
        </Button>
      )}
    </fieldset>
  );
}

function PluginCategory({
  control: { label, field, value, change, editor },
}: {
  control: Control;
}) {
  const { t } = useI18n();
  const store = useResource<StoreWorkspace>(
    '/api/v1/owner/store?' + new URLSearchParams({ locale: editor.locale }),
  );
  const categories = store.data?.categories ?? [];
  const selected = typeof value === 'string' ? value || '*' : '';
  return (
    <Field label={label}>
      <select
        required={field.required}
        value={selected}
        onChange={(e) => {
          change(e.target.value === '*' ? '' : e.target.value || undefined);
        }}
      >
        <option value="">{t('config.none')}</option>
        {!field.required && <option value="*">{t('pageBlocks.allProducts')}</option>}
        {selected && selected !== '*' && !categories.some((item) => item.key === selected) && (
          <option value={selected}>{selected}</option>
        )}
        {categories.map((item) => (
          <option key={item.key} value={item.key}>
            {item.title}
          </option>
        ))}
      </select>
    </Field>
  );
}
