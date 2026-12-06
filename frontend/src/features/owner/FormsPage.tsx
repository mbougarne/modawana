import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, Field, useI18n } from '@ui';
import {
  formsURL,
  leadsURL,
  type FieldKind,
  type LeadStatus,
  type Lead,
  type LeadForm,
  type FormPlacement,
  type FormVersion,
} from '../../api/forms';
import { useResource } from '../../pages/public/api';
import { call, requestErrorKey } from '../auth/api';
import { OwnerPageHeading } from './OwnerWorkspace';
import { useAdminTheme } from './OwnerAppearance';
import { MeridianForms } from '../../meridian/Forms';

const fieldKinds: FieldKind[] = ['text', 'email', 'textarea'];
const statuses: LeadStatus[] = ['new', 'contacted', 'closed'];

function emptyForm(): LeadForm {
  return {
    key: '',
    title: '',
    version: 0,
    enabled: false,
    consent: '',
    retention_days: 90,
    fields: [{ key: '', label: '', kind: 'text', required: true }],
  };
}

/** Saves a lead form definition as a new version. */
export const saveLeadForm = (form: LeadForm, csrf: string) =>
  call<LeadForm>('/owner/forms', 'PUT', form, csrf);

/** Updates a lead's status and tags, or deletes it. */
export const updateLead = (
  id: string,
  method: 'PATCH' | 'DELETE',
  changes: { status: LeadStatus; tags: string[] } | undefined,
  csrf: string,
) => call<void>('/owner/leads/' + id, method, changes, csrf);

/** Withdraws one published version of a form. */
export const withdrawFormVersion = (key: string, version: number, csrf: string) =>
  call(
    '/owner/forms/' + encodeURIComponent(key) + '/withdrawals/' + version,
    'PUT',
    undefined,
    csrf,
  );

export { emptyForm, fieldKinds, statuses };

export function FormsPage({ csrf }: { csrf: string }) {
  return useAdminTheme() === 'meridian' ? (
    <MeridianForms csrf={csrf} />
  ) : (
    <ClassicForms csrf={csrf} />
  );
}

function ClassicForms({ csrf }: { csrf: string }) {
  const { t } = useI18n();
  const { hash } = useLocation();
  const inboxHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (hash === '#leads') {
      inboxHeading.current?.focus();
    }
  }, [hash]);
  const forms = useResource<LeadForm[]>(formsURL);
  const [cursor, setCursor] = useState('');
  const inbox = useResource<{ items: Lead[]; next?: string }>(
    leadsURL + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
  );
  const [form, setForm] = useState(emptyForm);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const change = <K extends keyof LeadForm>(key: K, value: LeadForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  return (
    <>
      <OwnerPageHeading title={t('owner.forms')} description={t('forms.manageHelp')} />
      <div className="vb-card">
        <Field label={t('forms.definition')}>
          <select
            value={form.version ? form.key : ''}
            onChange={(event) => {
              setForm(forms.data?.find(({ key }) => key === event.target.value) ?? emptyForm());
              setNotice('');
            }}
          >
            <option value="">{t('forms.newForm')}</option>
            {forms.data?.map((item) => (
              <option key={item.key} value={item.key}>
                {item.title}
              </option>
            ))}
          </select>
        </Field>
        {forms.error && <Button onClick={forms.retry}>{t('forms.retry')}</Button>}
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setNotice('');
            try {
              const saved = await saveLeadForm(form, csrf);
              setForm(saved);
              forms.retry();
              setNotice('forms.saved');
            } catch (error) {
              setNotice(requestErrorKey(error));
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <Field label={t('forms.key')}>
              <input
                required
                maxLength={64}
                pattern="[a-z][a-z0-9_\-]{0,63}"
                value={form.key}
                disabled={form.version > 0}
                onChange={(event) => change('key', event.target.value)}
              />
            </Field>
            <Field label={t('forms.title')}>
              <input
                required
                dir="auto"
                maxLength={100}
                value={form.title}
                onChange={(event) => change('title', event.target.value)}
              />
            </Field>
            <Field label={t('forms.retention')}>
              <input
                type="number"
                required
                min={1}
                max={365}
                value={form.retention_days}
                onChange={(event) => change('retention_days', event.target.valueAsNumber)}
              />
            </Field>
            <Field label={t('forms.consent')}>
              <input
                dir="auto"
                maxLength={500}
                value={form.consent || ''}
                onChange={(event) => change('consent', event.target.value)}
              />
            </Field>
            <label className="config-check">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(event) => change('enabled', event.target.checked)}
              />
              {t('forms.enabled')}
            </label>
            {form.fields.map((field, index) => {
              const update = (patch: Partial<typeof field>) =>
                change(
                  'fields',
                  form.fields.map((value, position) =>
                    position === index ? { ...value, ...patch } : value,
                  ),
                );
              return (
                <fieldset key={index} className="vb-card">
                  <legend>{t('forms.field')}</legend>
                  <Field label={t('forms.key')}>
                    <input
                      required
                      maxLength={64}
                      pattern="[a-z][a-z0-9_\-]{0,63}"
                      value={field.key}
                      onChange={(event) => update({ key: event.target.value })}
                    />
                  </Field>
                  <Field label={t('forms.label')}>
                    <input
                      required
                      dir="auto"
                      maxLength={100}
                      value={field.label}
                      onChange={(event) => update({ label: event.target.value })}
                    />
                  </Field>
                  <Field label={t('forms.kind')}>
                    <select
                      value={field.kind}
                      onChange={(event) => update({ kind: event.target.value as FieldKind })}
                    >
                      {fieldKinds.map((kind) => (
                        <option key={kind} value={kind}>
                          {t('forms.' + kind)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <label className="config-check">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(event) => update({ required: event.target.checked })}
                    />
                    {t('forms.required')}
                  </label>
                  <Button
                    type="button"
                    disabled={form.fields.length === 1}
                    onClick={() =>
                      change(
                        'fields',
                        form.fields.filter((_, position) => position !== index),
                      )
                    }
                  >
                    {t('config.remove')}
                  </Button>
                </fieldset>
              );
            })}
            <Button
              type="button"
              disabled={form.fields.length >= 12}
              onClick={() =>
                change('fields', [
                  ...form.fields,
                  { key: '', label: '', kind: 'text', required: false },
                ])
              }
            >
              {t('forms.addField')}
            </Button>
            <Button type="submit">{t('forms.save')}</Button>
          </fieldset>
          {notice && <p role="status">{t(notice)}</p>}
        </form>
      </div>

      {form.version > 0 && (
        <FormVersions key={form.key + ':' + form.version} formKey={form.key} csrf={csrf} />
      )}

      <section id="leads">
        <h2 ref={inboxHeading} tabIndex={-1}>
          {t('forms.inbox')}
        </h2>
        <a className="vb-btn" href={leadsURL + '/export'}>
          {t('forms.export')}
        </a>
        {inbox.error && <Button onClick={inbox.retry}>{t('forms.retry')}</Button>}
        {inbox.data?.items.length === 0 && <p>{t('forms.empty')}</p>}
        {inbox.data?.items.map((lead) => (
          <LeadCard key={lead.id} lead={lead} csrf={csrf} reload={inbox.retry} />
        ))}
        {cursor && <Button onClick={() => setCursor('')}>{t('forms.first')}</Button>}
        {inbox.data?.next && (
          <Button onClick={() => setCursor(inbox.data?.next ?? '')}>{t('forms.next')}</Button>
        )}
      </section>
    </>
  );
}

function FormVersions({ formKey, csrf }: { formKey: string; csrf: string }) {
  const { t, locale } = useI18n();
  const path = '/owner/forms/' + encodeURIComponent(formKey);
  const [before, setBefore] = useState(0);
  const [cursor, setCursor] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [notice, setNotice] = useState('');
  const versions = useResource<{ items: FormVersion[]; next?: number }>(
    '/api/v1' + path + '/versions' + (before ? '?before=' + before : ''),
  );
  const placements = useResource<{ items: FormPlacement[]; next?: string }>(
    '/api/v1' + path + '/placements' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
  );
  async function withdraw(version: number) {
    if (!window.confirm(t('forms.withdrawConfirm', { n: version }))) {
      return;
    }
    setWithdrawing(true);
    setNotice('');
    try {
      await withdrawFormVersion(formKey, version, csrf);
      versions.retry();
      setNotice('forms.withdrawn');
    } catch (error) {
      setNotice(requestErrorKey(error));
    } finally {
      setWithdrawing(false);
    }
  }
  return (
    <section className="vb-card">
      <h2>{t('forms.versions')}</h2>
      <p>{t('forms.versionsHelp')}</p>
      {notice && <p role="status">{t(notice)}</p>}
      {versions.loading && <p role="status">{t('public.loading')}</p>}
      {versions.error && <Button onClick={versions.retry}>{t('forms.retry')}</Button>}
      <ul>
        {versions.data?.items.map((item) => (
          <li key={item.version}>
            <bdi>{item.title}</bdi> · {t('forms.version', { n: item.version })}{' '}
            {item.withdrawn ? (
              t('forms.withdrawn')
            ) : (
              <Button
                disabled={withdrawing}
                variant="quiet"
                onClick={() => void withdraw(item.version)}
              >
                {t('forms.withdrawVersion', { n: item.version })}
              </Button>
            )}
          </li>
        ))}
      </ul>
      {before > 0 && <Button onClick={() => setBefore(0)}>{t('forms.firstResults')}</Button>}
      {versions.data?.next && (
        <Button onClick={() => setBefore(versions.data?.next ?? 0)}>
          {t('forms.nextResults')}
        </Button>
      )}
      <h3>{t('forms.placements')}</h3>
      {placements.loading && <p role="status">{t('public.loading')}</p>}
      {placements.error && <Button onClick={placements.retry}>{t('forms.retry')}</Button>}
      {!cursor && !placements.data?.next && placements.data?.items.length === 0 && (
        <p>{t('forms.noPlacements')}</p>
      )}
      <ul>
        {placements.data?.items.map((item) => (
          <li key={item.key + ':' + item.locale}>
            <a href={`/${locale}/admin/editor/${encodeURIComponent(item.key)}/${item.locale}`}>
              <bdi>{item.title}</bdi>
            </a>{' '}
            · {t('language.' + item.locale)} ·{' '}
            {item.versions.map((n) => t('forms.version', { n })).join(', ')}
          </li>
        ))}
      </ul>
      {cursor && <Button onClick={() => setCursor('')}>{t('forms.firstResults')}</Button>}
      {placements.data?.next && (
        <Button onClick={() => setCursor(placements.data?.next ?? '')}>
          {t('forms.nextResults')}
        </Button>
      )}
    </section>
  );
}

function LeadCard({ lead, csrf, reload }: { lead: Lead; csrf: string; reload: () => void }) {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState(lead.status);
  const [tags, setTags] = useState(lead.tags.join(', '));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function update(method: 'PATCH' | 'DELETE') {
    setBusy(true);
    setError(false);
    try {
      const changes =
        method === 'PATCH'
          ? {
              status,
              tags: tags
                .split(',')
                .map((tag) => tag.trim())
                .filter(Boolean),
            }
          : undefined;
      await updateLead(lead.id, method, changes, csrf);
      reload();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="vb-card">
      <h3>
        <bdi>{lead.form_key}</bdi> · {t('forms.version', { n: lead.form_version })}
      </h3>
      <p>
        <bdi>{lead.page_key}</bdi> · {new Date(lead.created_at * 1000).toLocaleString(locale)}
      </p>
      {lead.notified_at > 0 && lead.status === 'new' && <p>{t('forms.newLead')}</p>}
      <dl>
        {Object.entries(lead.values).map(([key, value]) => (
          <div key={key}>
            <dt dir="auto">{key}</dt>
            <dd dir="auto">{value}</dd>
          </div>
        ))}
      </dl>
      {lead.consent && <p dir="auto">{lead.consent}</p>}
      <Field label={t('forms.status')}>
        <select value={status} onChange={(event) => setStatus(event.target.value as LeadStatus)}>
          {statuses.map((value) => (
            <option value={value} key={value}>
              {t('forms.' + value)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('forms.tags')}>
        <input
          dir="auto"
          value={tags}
          maxLength={340}
          onChange={(event) => setTags(event.target.value)}
        />
      </Field>
      <Button disabled={busy} onClick={() => void update('PATCH')}>
        {t('forms.save')}
      </Button>
      <Button
        disabled={busy}
        variant="quiet"
        onClick={() => {
          if (window.confirm(t('forms.deleteConfirm'))) {
            void update('DELETE');
          }
        }}
      >
        {t('forms.delete')}
      </Button>
      {error && <p role="alert">{t('forms.failed')}</p>}
    </article>
  );
}
