import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button, Field, useI18n } from '@ui';
import { formsURL, type LeadForm } from '../../../api/forms';
import {
  contributionKey,
  localizedContribution,
  useExtensionCatalog,
} from '../../../features/owner/ExtensionCatalog';
import { useResource } from '../../public/api';
import { ResourceState } from '../../public/ResourceState';

export function EditorExtensions({ onForm }: { onForm?: (form: LeadForm) => void }) {
  const { locale, t } = useI18n();
  const { items } = useExtensionCatalog();
  const panels = items.filter((item) => item.kind === 'editor_panel');
  const leadForms = panels.find((item) => item.target === 'lead_forms');
  const resource = useResource<LeadForm[]>(onForm && leadForms ? formsURL : undefined);
  const forms = Array.isArray(resource.data)
    ? resource.data.filter((form) => form.enabled && !form.withdrawn)
    : [];
  const [key, setKey] = useState('');
  const selected = forms.find((form) => form.key === key);

  return (
    <>
      {onForm && leadForms && (
        <section className="owner-panel editor-module">
          <h2>{t('editor.leadForms')}</h2>
          <ResourceState resource={resource} />
          {resource.data &&
            (forms.length ? (
              <>
                <Field label={t('forms.definition')}>
                  <select
                    value={selected?.key ?? ''}
                    onChange={(event) => setKey(event.target.value)}
                  >
                    <option value="">{t('owner.none')}</option>
                    {forms.map((form) => (
                      <option key={form.key} value={form.key}>
                        {form.title} · {t('forms.version', { n: form.version })}
                      </option>
                    ))}
                  </select>
                </Field>
                <Button
                  type="button"
                  disabled={!selected}
                  onClick={() => selected && onForm(selected)}
                >
                  {t('editor.insertLeadForm')}
                </Button>
              </>
            ) : (
              <Link to={`/${locale}/admin/forms`}>{t('owner.forms')}</Link>
            ))}
        </section>
      )}
      {panels
        .filter((item) => item.target !== 'lead_forms')
        .map((item) => (
          <section className="owner-panel editor-module" key={contributionKey(item)}>
            <h2 dir="auto">{localizedContribution(item.label, locale)}</h2>
            {item.text && <p dir="auto">{localizedContribution(item.text, locale)}</p>}
            {item.target === 'settings' && (
              <Link to={`/${locale}/admin/plugins#extension-${item.extension}:settings`}>
                {t('plugins.kind.settings')}
              </Link>
            )}
          </section>
        ))}
    </>
  );
}
