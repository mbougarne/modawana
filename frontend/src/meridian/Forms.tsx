import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import {
  formsURL,
  leadsURL,
  type FieldKind,
  type Lead,
  type LeadForm,
  type LeadStatus,
  type FormPlacement,
  type FormVersion,
} from '../api/forms';
import { useResource } from '../pages/public/api';
import { requestErrorKey } from '../features/auth/api';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import {
  emptyForm,
  fieldKinds,
  saveLeadForm,
  statuses,
  updateLead,
  withdrawFormVersion,
} from '../features/owner/FormsPage';
import { MButton, MChip, MField, MSwitch } from './parts';

/** Forms and leads in Meridian: forms, the inbox with a lead, and the form editor. */
export function MeridianForms({ csrf }: { csrf: string }) {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('owner.forms') }]);
  const forms = useResource<LeadForm[]>(formsURL);
  const [cursor, setCursor] = useState('');
  const inbox = useResource<{ items: Lead[]; next?: string }>(
    leadsURL + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''),
  );
  const [editing, setEditing] = useState<LeadForm>();
  const [chosen, setChosen] = useState<string>();
  const leads = inbox.data?.items ?? [];
  const lead = leads.find((item) => item.id === chosen) ?? leads[0];
  const unread = leads.filter((item) => item.status === 'new').length;
  return (
    <div className="m-forms">
      <div className="m-page-head">
        <div>
          <h1>{t('owner.forms')}</h1>
          <p>
            {t('forms.manageHelp')} · {t('meridian.unread', { n: unread })}
          </p>
        </div>
        <div className="m-quick">
          <MButton tone="primary" icon="plus" onClick={() => setEditing(emptyForm())}>
            {t('forms.newForm')}
          </MButton>
        </div>
      </div>
      {editing && (
        <FormEditor
          key={editing.key + ':' + editing.version}
          initial={editing}
          csrf={csrf}
          onClose={() => setEditing(undefined)}
          onSaved={(saved) => {
            forms.retry();
            setEditing(saved);
          }}
        />
      )}
      <div className="m-grid">
        <section className="m-widget" data-size="narrow" aria-labelledby="m-forms-list">
          <header className="m-w-head">
            <h2 id="m-forms-list">
              <Icon name="forms" size={18} />
              {t('meridian.formsList')}
            </h2>
          </header>
          <div className="m-w-body m-w-flush">
            {forms.error && (
              <p className="m-notice" data-tone="bad" role="alert">
                {t('forms.failed')}{' '}
                <MButton size="sm" onClick={forms.retry}>
                  {t('forms.retry')}
                </MButton>
              </p>
            )}
            <ul className="m-list">
              {forms.data?.map((item) => (
                <li key={item.key}>
                  <span className="m-ico" data-tone="accent">
                    <Icon name="forms" size={16} />
                  </span>
                  <div>
                    <strong dir="auto">{item.title}</strong>
                    <small>
                      {t('forms.version', { n: item.version })} ·{' '}
                      {t(item.enabled ? 'meridian.formOn' : 'meridian.formOff')}
                    </small>
                  </div>
                  <MButton size="sm" onClick={() => setEditing(item)}>
                    {t('owner.edit')}
                  </MButton>
                </li>
              ))}
            </ul>
            {forms.data && !forms.data.length && <p className="m-empty">{t('owner.empty')}</p>}
          </div>
        </section>
        <section className="m-widget" data-size="wide" aria-labelledby="m-inbox">
          <header className="m-w-head">
            <h2 id="m-inbox" tabIndex={-1}>
              <Icon name="mail" size={18} />
              {t('forms.inbox')}
            </h2>
            <a className="m-btn m-btn-sm" href={leadsURL + '/export'}>
              {t('forms.export')}
            </a>
          </header>
          {inbox.error && (
            <p className="m-notice" data-tone="bad" role="alert">
              {t('forms.failed')}{' '}
              <MButton size="sm" onClick={inbox.retry}>
                {t('forms.retry')}
              </MButton>
            </p>
          )}
          {inbox.data && !leads.length ? (
            <p className="m-empty">{t('forms.empty')}</p>
          ) : (
            <div className="m-inbox">
              <div className="m-lead-list" role="list">
                {leads.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    role="listitem"
                    aria-current={item.id === lead?.id}
                    onClick={() => setChosen(item.id)}
                  >
                    <span className="m-lead-top">
                      <strong dir="auto">{Object.values(item.values)[0] || item.form_key}</strong>
                      <time>{new Date(item.created_at * 1000).toLocaleDateString()}</time>
                    </span>
                    <span className="m-lead-sub">
                      {item.status === 'new' && (
                        <i className="m-unread" aria-label={t('forms.new')} />
                      )}
                      <bdi>{item.form_key}</bdi> · <bdi>{item.page_key}</bdi>
                    </span>
                  </button>
                ))}
              </div>
              {lead && <LeadDetail key={lead.id} lead={lead} csrf={csrf} reload={inbox.retry} />}
            </div>
          )}
          {(cursor || inbox.data?.next) && (
            <div className="m-table-foot m-row-actions">
              {cursor && (
                <MButton size="sm" onClick={() => setCursor('')}>
                  {t('forms.first')}
                </MButton>
              )}
              {inbox.data?.next && (
                <MButton size="sm" onClick={() => setCursor(inbox.data?.next ?? '')}>
                  {t('forms.next')}
                </MButton>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function LeadDetail({ lead, csrf, reload }: { lead: Lead; csrf: string; reload: () => void }) {
  const { t, locale } = useI18n();
  const [status, setStatus] = useState<LeadStatus>(lead.status);
  const [tags, setTags] = useState(lead.tags.join(', '));
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  async function update(method: 'PATCH' | 'DELETE') {
    setBusy(true);
    setFailed(false);
    try {
      await updateLead(
        lead.id,
        method,
        method === 'PATCH'
          ? {
              status,
              tags: tags
                .split(',')
                .map((tag) => tag.trim())
                .filter(Boolean),
            }
          : undefined,
        csrf,
      );
      reload();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="m-lead-detail" aria-label={t('meridian.lead')}>
      <header>
        <div>
          <strong>
            <bdi>{lead.form_key}</bdi> · {t('forms.version', { n: lead.form_version })}
          </strong>
          <small>
            <bdi>{lead.page_key}</bdi> · {new Date(lead.created_at * 1000).toLocaleString(locale)}
          </small>
        </div>
        <MChip tone={lead.status === 'new' ? 'info' : lead.status === 'closed' ? 'ok' : 'warn'}>
          {t('forms.' + lead.status)}
        </MChip>
      </header>
      <dl className="m-facts">
        {Object.entries(lead.values).map(([key, value]) => (
          <div className="m-fact-row" key={key}>
            <dt dir="auto">{key}</dt>
            <dd dir="auto">{value}</dd>
          </div>
        ))}
      </dl>
      {lead.consent && (
        <p className="m-muted-line" dir="auto">
          {lead.consent}
        </p>
      )}
      <div className="m-form-grid">
        <MField label={t('forms.status')}>
          {(control) => (
            <select
              {...control}
              value={status}
              onChange={(event) => setStatus(event.target.value as LeadStatus)}
            >
              {statuses.map((value) => (
                <option value={value} key={value}>
                  {t('forms.' + value)}
                </option>
              ))}
            </select>
          )}
        </MField>
        <MField label={t('forms.tags')}>
          {(control) => (
            <input
              {...control}
              dir="auto"
              maxLength={340}
              value={tags}
              onChange={(event) => setTags(event.target.value)}
            />
          )}
        </MField>
      </div>
      <div className="m-row-actions">
        <MButton size="sm" tone="primary" disabled={busy} onClick={() => void update('PATCH')}>
          {t('forms.save')}
        </MButton>
        <MButton
          size="sm"
          tone="danger"
          disabled={busy}
          onClick={() => {
            if (window.confirm(t('forms.deleteConfirm'))) {
              void update('DELETE');
            }
          }}
        >
          {t('forms.delete')}
        </MButton>
      </div>
      {failed && (
        <p className="m-field-error" role="alert">
          {t('forms.failed')}
        </p>
      )}
    </article>
  );
}

function FormEditor({
  initial,
  csrf,
  onClose,
  onSaved,
}: {
  initial: LeadForm;
  csrf: string;
  onClose: () => void;
  onSaved: (form: LeadForm) => void;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const change = <K extends keyof LeadForm>(key: K, value: LeadForm[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const field = (index: number, patch: Partial<LeadForm['fields'][number]>) =>
    change(
      'fields',
      form.fields.map((value, position) => (position === index ? { ...value, ...patch } : value)),
    );
  return (
    <div className="m-grid m-form-editor">
      <form
        className="m-widget"
        data-size={form.version ? 'wide' : 'full'}
        aria-labelledby="m-form-editor"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setNotice('');
          try {
            const saved = await saveLeadForm(form, csrf);
            setNotice('forms.saved');
            onSaved(saved);
          } catch (error) {
            setNotice(requestErrorKey(error));
          } finally {
            setBusy(false);
          }
        }}
      >
        <header className="m-w-head">
          <h2 id="m-form-editor">
            <button
              type="button"
              className="m-icon-btn m-ed-back"
              aria-label={t('config.cancel')}
              onClick={onClose}
            >
              <Icon name="chevron" size={16} />
            </button>
            {form.title || t('forms.newForm')}
          </h2>
          <MButton type="submit" tone="primary" size="sm" disabled={busy}>
            {t('forms.save')}
          </MButton>
        </header>
        <fieldset className="m-w-body m-fieldset" disabled={busy}>
          <div className="m-form-grid">
            <MField label={t('forms.key')}>
              {(control) => (
                <input
                  {...control}
                  required
                  dir="ltr"
                  maxLength={64}
                  pattern="[a-z][a-z0-9_\-]{0,63}"
                  value={form.key}
                  disabled={form.version > 0}
                  onChange={(event) => change('key', event.target.value)}
                />
              )}
            </MField>
            <MField label={t('forms.title')}>
              {(control) => (
                <input
                  {...control}
                  required
                  dir="auto"
                  maxLength={100}
                  value={form.title}
                  onChange={(event) => change('title', event.target.value)}
                />
              )}
            </MField>
            <MField label={t('forms.retention')}>
              {(control) => (
                <input
                  {...control}
                  type="number"
                  required
                  min={1}
                  max={365}
                  value={form.retention_days}
                  onChange={(event) => change('retention_days', event.target.valueAsNumber)}
                />
              )}
            </MField>
          </div>
          <MField label={t('forms.consent')}>
            {(control) => (
              <input
                {...control}
                dir="auto"
                maxLength={500}
                value={form.consent || ''}
                onChange={(event) => change('consent', event.target.value)}
              />
            )}
          </MField>
          <div className="m-switch-row">
            <div>
              <strong>{t('forms.enabled')}</strong>
            </div>
            <MSwitch
              checked={form.enabled}
              label={t('forms.enabled')}
              onChange={(enabled) => change('enabled', enabled)}
            />
          </div>
          <div className="m-table-wrap m-fields-table">
            <table className="m-table">
              <thead>
                <tr>
                  <th>{t('forms.key')}</th>
                  <th>{t('forms.label')}</th>
                  <th>{t('forms.kind')}</th>
                  <th>{t('forms.required')}</th>
                  <th>
                    <span className="m-sr-only">{t('config.remove')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {form.fields.map((item, index) => (
                  <tr key={index}>
                    <td>
                      <input
                        className="m-inline-input m-mono"
                        aria-label={t('forms.key') + ' · ' + (index + 1)}
                        required
                        dir="ltr"
                        maxLength={64}
                        pattern="[a-z][a-z0-9_\-]{0,63}"
                        value={item.key}
                        onChange={(event) => field(index, { key: event.target.value })}
                      />
                    </td>
                    <td>
                      <input
                        className="m-inline-input"
                        aria-label={t('forms.label') + ' · ' + (index + 1)}
                        required
                        dir="auto"
                        maxLength={100}
                        value={item.label}
                        onChange={(event) => field(index, { label: event.target.value })}
                      />
                    </td>
                    <td>
                      <select
                        className="m-inline-input"
                        aria-label={t('forms.kind') + ' · ' + (index + 1)}
                        value={item.kind}
                        onChange={(event) =>
                          field(index, { kind: event.target.value as FieldKind })
                        }
                      >
                        {fieldKinds.map((kind) => (
                          <option key={kind} value={kind}>
                            {t('forms.' + kind)}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <MSwitch
                        checked={item.required}
                        label={t('forms.required') + ' · ' + (index + 1)}
                        onChange={(required) => field(index, { required })}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="m-icon-btn"
                        disabled={form.fields.length === 1}
                        aria-label={t('config.remove') + ' · ' + (index + 1)}
                        onClick={() =>
                          change(
                            'fields',
                            form.fields.filter((_, position) => position !== index),
                          )
                        }
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <MButton
            size="sm"
            icon="plus"
            disabled={form.fields.length >= 12}
            onClick={() =>
              change('fields', [
                ...form.fields,
                { key: '', label: '', kind: 'text', required: false },
              ])
            }
          >
            {t('forms.addField')}
          </MButton>
          {notice && (
            <p
              className="m-notice"
              role="status"
              data-tone={notice === 'forms.saved' ? 'ok' : 'bad'}
            >
              {t(notice)}
            </p>
          )}
        </fieldset>
      </form>
      {form.version > 0 && <Versions formKey={form.key} csrf={csrf} />}
    </div>
  );
}

function Versions({ formKey, csrf }: { formKey: string; csrf: string }) {
  const { t, locale } = useI18n();
  const path = '/api/v1/owner/forms/' + encodeURIComponent(formKey);
  const versions = useResource<{ items: FormVersion[]; next?: number }>(path + '/versions');
  const placements = useResource<{ items: FormPlacement[]; next?: string }>(path + '/placements');
  const [notice, setNotice] = useState('');
  return (
    <section className="m-widget" data-size="narrow" aria-labelledby="m-form-versions">
      <header className="m-w-head">
        <h2 id="m-form-versions">
          <Icon name="layout" size={18} />
          {t('forms.versions')}
        </h2>
      </header>
      <div className="m-w-body">
        <p className="m-muted-line">{t('forms.versionsHelp')}</p>
        <ul className="m-list m-list-compact">
          {versions.data?.items.map((item) => (
            <li key={item.version}>
              <span className="m-lang-badge">{item.version}</span>
              <div>
                <strong dir="auto">{item.title}</strong>
                <small>
                  {item.withdrawn ? t('forms.withdrawn') : t('forms.version', { n: item.version })}
                </small>
              </div>
              {!item.withdrawn && (
                <MButton
                  size="sm"
                  tone="quiet"
                  onClick={async () => {
                    if (!window.confirm(t('forms.withdrawConfirm', { n: item.version }))) {
                      return;
                    }
                    try {
                      await withdrawFormVersion(formKey, item.version, csrf);
                      versions.retry();
                      setNotice('forms.withdrawn');
                    } catch (error) {
                      setNotice(requestErrorKey(error));
                    }
                  }}
                >
                  {t('meridian.withdraw')}
                </MButton>
              )}
            </li>
          ))}
        </ul>
        {notice && (
          <p className="m-muted-line" role="status">
            {t(notice)}
          </p>
        )}
        <h3 className="m-sub-head">{t('forms.placements')}</h3>
        {placements.data && !placements.data.items.length && (
          <p className="m-muted-line">{t('forms.noPlacements')}</p>
        )}
        <ul className="m-list m-list-compact">
          {placements.data?.items.map((item) => (
            <li key={item.key + ':' + item.locale}>
              <span className="m-lang-badge">{item.locale.toUpperCase()}</span>
              <div>
                <a
                  className="m-title-link"
                  href={`/${locale}/admin/editor/${encodeURIComponent(item.key)}/${item.locale}`}
                >
                  <strong dir="auto">{item.title}</strong>
                </a>
                <small>{item.versions.map((n) => t('forms.version', { n })).join(', ')}</small>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
