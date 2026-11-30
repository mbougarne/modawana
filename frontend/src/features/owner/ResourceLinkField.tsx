import { useState } from 'react';
import { Button, Field, useI18n } from '@ui';
import { localeCodes } from '../../../../ui/src/i18n/locales';
import type { Locale } from '../../api/content';
import type { ResourceReference, ResourceUsage, ResourceUse } from '../../api/resources';
import { useResource } from '../../pages/public/api';
import { ReferencePicker } from './ReferencePicker';

export function ResourceLinkField({
  value,
  onChange,
  sourceLocale,
  path,
}: {
  value?: ResourceReference;
  onChange: (reference: ResourceReference) => void;
  sourceLocale: Locale;
  path?: string;
}) {
  const { t } = useI18n();
  return (
    <>
      <ReferencePicker
        kind="resource_content"
        label={t('resource.destination')}
        locale={sourceLocale}
        path={path}
        value={value?.key ?? ''}
        selectionOnly
        onChange={(key, item) => {
          if (item) {
            onChange({
              kind: item.kind as ResourceReference['kind'],
              key,
              fallback_locale: value?.fallback_locale,
            });
          }
        }}
      />
      {value && (
        <>
          <Field label={t('resource.missingTranslation')}>
            <select
              value={value.fallback_locale ?? ''}
              onChange={(event) =>
                onChange({
                  ...value,
                  fallback_locale: (event.target.value || undefined) as Locale | undefined,
                })
              }
            >
              <option value="">{t('resource.omitLink')}</option>
              {localeCodes.map((code) => (
                <option key={code} value={code}>
                  {t('language.' + code)}
                </option>
              ))}
            </select>
          </Field>
          <Usage
            key={value.kind + ':' + value.key + ':' + (value.fallback_locale ?? '')}
            reference={value}
          />
        </>
      )}
    </>
  );
}

function Usage({ reference }: { reference: ResourceReference }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState('');
  const query = new URLSearchParams({
    kind: reference.kind,
    key: reference.key,
    fallback_locale: reference.fallback_locale ?? '',
    cursor,
  });
  const data = useResource<ResourceUsage>(
    open ? '/api/v1/owner/resource-usage?' + query : undefined,
  );
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>{t('resource.inspect')}</summary>
      {data.loading && <p role="status">{t('public.loading')}</p>}
      {data.error && (
        <Button type="button" onClick={data.retry}>
          {t('public.retry')}
        </Button>
      )}
      {data.data && (
        <>
          <ul>
            {localeCodes.map((code) => {
              const dest = data.data?.destinations[code];
              return (
                <li key={code}>
                  {t('language.' + code)} ·{' '}
                  {dest?.url ? (
                    <a href={dest.url} lang={dest.locale} dir="auto">
                      {dest.title}
                    </a>
                  ) : (
                    t('resource.omitLink')
                  )}
                  {dest?.reason ? ' · ' + t('resource.' + dest.reason) : ''}
                  {dest?.locale && dest.locale !== code ? ' · ' + t('language.' + dest.locale) : ''}
                </li>
              );
            })}
          </ul>
          <h4>{t('resource.usage')}</h4>
          {data.data.items.length === 0 && <p>{t('resource.noUses')}</p>}
          <ul>
            {data.data.items.map((item) => (
              <li key={item.revision_id + ':' + item.placement}>
                <a href={usageURL(item, locale)} dir="auto">
                  {item.title ||
                    t(
                      item.placement.startsWith('$.footer_menu')
                        ? 'config.footerMenu'
                        : 'config.headerMenu',
                    )}
                </a>
                {' · '}
                {item.locale && t('language.' + item.locale) + ' · '}
                {item.live && t('resource.live')}
                {item.live && item.draft && ' / '}
                {item.draft && t('resource.draft')}
                {!item.live && !item.draft && t('resource.historical')}
                {' · '} <bdi>{item.placement.replace(/^\$\./, '')}</bdi>
              </li>
            ))}
          </ul>
          {cursor && (
            <Button type="button" onClick={() => setCursor('')}>
              {t('forms.firstResults')}
            </Button>
          )}
          {data.data.next && (
            <Button type="button" onClick={() => setCursor(data.data?.next ?? '')}>
              {t('forms.nextResults')}
            </Button>
          )}
        </>
      )}
    </details>
  );
}

function usageURL(item: ResourceUse, locale: Locale) {
  const revision = encodeURIComponent(item.revision_id);
  if (item.source === 'menu') {
    return `/${locale}/admin/menus?revision=${revision}`;
  }
  return `/${locale}/admin/page-preview/${encodeURIComponent(item.key ?? '')}/${item.locale}/${revision}`;
}
