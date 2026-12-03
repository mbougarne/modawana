import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Button, Field, Tag, useI18n, type Locale } from '@ui';
import { AuthError, call } from '../auth/api';
import { useResource } from '../../pages/public/api';
import { ResourceState } from '../../pages/public/ResourceState';
import { localized } from './PluginDirectory';
import './plugin-workspace.css';

type Translation = Partial<Record<Locale, string>>;
type State = { key: string; label: Translation };
type Action = State & { from: string[] };
type FieldDefinition = State & { type: 'text' | 'email'; required?: boolean };
type Summary = { id: string; title: string; state: string };
type WorkspaceRecord = {
  id: string;
  state: string;
  version: number;
  fields: Record<string, string>;
};
type WorkspacePage = {
  schema: {
    label: Translation;
    title_field: string;
    fields: FieldDefinition[];
    states: State[];
    actions: Action[];
  };
  install_id: string;
  install_version: number;
  items: Summary[];
  next_cursor?: string;
};
type Input = {
  install_id: string;
  install_version: number;
  action: string;
  fields?: Record<string, string>;
  record_id?: string;
  expected_version?: number;
};

export function PluginWorkspace({ csrf }: { csrf: string }) {
  const { slug } = useParams();
  const { t, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const state = params.get('state') ?? '';
  const after = params.get('after') ?? '';
  const selected = params.get('record') ?? '';
  const create = params.has('new');
  const query = new URLSearchParams();
  if (state) {
    query.set('state', state);
  }
  if (after) {
    query.set('after', after);
  }
  const path = '/plugin-workspaces/' + encodeURIComponent(slug ?? '');
  const page = useResource<WorkspacePage>('/api/v1' + path + '?' + query, false, false, true);
  const record = useResource<WorkspaceRecord>(
    selected && page.data ? '/api/v1' + path + '/' + encodeURIComponent(selected) : undefined,
    false,
    false,
    true,
  );
  const pack = `/${locale}/admin/plugins/local/${encodeURIComponent(slug ?? '')}`;
  const data = page.data;

  function select(id?: string) {
    const next = new URLSearchParams(query);
    next.set(id ? 'record' : 'new', id ?? '');
    setParams(next);
  }

  return (
    <div className="plugin-workspace">
      <Link to={pack}>{t('pluginWorkspace.back')}</Link>
      {page.error === 404 ? (
        <p role="alert">{t('pluginWorkspace.unavailable')}</p>
      ) : (
        <ResourceState resource={page} />
      )}
      {data && (
        <>
          <h1 dir="auto" lang={localized(data.schema.label, locale)?.language}>
            {localized(data.schema.label, locale)?.value}
          </h1>
          <div className="plugin-workspace-layout">
            <section className="owner-panel" aria-labelledby="plugin-workspace-records">
              <h2 id="plugin-workspace-records">{t('pluginWorkspace.records')}</h2>
              <Field label={t('pluginWorkspace.filter')}>
                <select
                  value={state}
                  onChange={(event) =>
                    setParams(event.target.value ? { state: event.target.value } : {})
                  }
                >
                  <option value="">{t('pluginWorkspace.allStates')}</option>
                  {data.schema.states.map((item) => (
                    <option key={item.key} value={item.key}>
                      {localized(item.label, locale)?.value}
                    </option>
                  ))}
                </select>
              </Field>
              <Button type="button" onClick={() => select()}>
                {t('pluginWorkspace.new')}
              </Button>
              {data.items.length ? (
                <ul className="owner-list">
                  {data.items.map((item) => (
                    <li key={item.id}>
                      <Link
                        aria-current={selected === item.id ? 'true' : undefined}
                        to={
                          '?' +
                          new URLSearchParams({ ...Object.fromEntries(query), record: item.id })
                        }
                      >
                        <bdi>{item.title || item.id}</bdi>
                      </Link>
                      <RecordState states={data.schema.states} state={item.state} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p>{t('pluginWorkspace.empty')}</p>
              )}
              {(after || data.next_cursor) && (
                <nav
                  className="plugin-workspace-actions"
                  aria-label={t('pluginWorkspace.recordPages')}
                >
                  {after && (
                    <Link to={'?' + new URLSearchParams(state ? { state } : {})}>
                      {t('pluginWorkspace.first')}
                    </Link>
                  )}
                  {data.next_cursor && (
                    <Link
                      to={
                        '?' +
                        new URLSearchParams({
                          ...Object.fromEntries(query),
                          after: data.next_cursor,
                        })
                      }
                    >
                      {t('pluginWorkspace.next')}
                    </Link>
                  )}
                </nav>
              )}
            </section>
            {(selected || create) && (
              <div className="plugin-workspace-detail">
                {selected && !record.data && <ResourceState resource={record} />}
                {(record.data || (create && !selected)) && (
                  <RecordActions
                    key={data.install_id + ':' + (selected || 'new')}
                    data={data}
                    record={record.data}
                    path={path}
                    csrf={csrf}
                    refreshing={page.loading || record.loading}
                    refresh={() => {
                      page.retry();
                      record.retry();
                    }}
                    onSelect={select}
                  />
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function RecordState({ states, state }: { states: State[]; state: string }) {
  const { locale } = useI18n();
  const label = localized(states.find((item) => item.key === state)?.label, locale);
  return (
    <Tag>
      <bdi lang={label?.language}>{label?.value ?? state}</bdi>
    </Tag>
  );
}

function RecordActions({
  data,
  record,
  path,
  csrf,
  refreshing,
  refresh,
  onSelect,
}: {
  data: WorkspacePage;
  record?: WorkspaceRecord;
  path: string;
  csrf: string;
  refreshing: boolean;
  refresh: () => void;
  onSelect: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  const [fields, setFields] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<WorkspaceRecord>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const retry = useRef<{ key: string; input: Input } | undefined>(undefined);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const current = record && saved && saved.version >= record.version ? saved : record;
  const schema = data.schema;

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  async function submit(action: string) {
    if (busy || refreshing) {
      return;
    }
    const attempt = retry.current ?? {
      key: crypto.randomUUID(),
      input: {
        install_id: data.install_id,
        install_version: data.install_version,
        action,
        ...(current ? { record_id: current.id, expected_version: current.version } : { fields }),
      },
    };
    retry.current = attempt;
    setBusy(true);
    setError('');
    try {
      const result = await call<WorkspaceRecord>(path, 'POST', attempt.input, csrf, {
        'Idempotency-Key': attempt.key,
      });
      retry.current = undefined;
      setWaiting(false);
      setSaved(result);
      refresh();
    } catch (failure) {
      const code = failure instanceof AuthError ? failure.code : 'unavailable';
      const uncertain = ['unavailable', 'internal_error'].includes(code);
      setWaiting(uncertain);
      if (!uncertain) {
        retry.current = undefined;
      }
      if (code === 'not_found') {
        refresh();
      }
      setError(code);
    } finally {
      setBusy(false);
    }
  }

  function review() {
    setError('');
    setSaved(undefined);
    refresh();
  }

  const stale = error === 'revision_conflict' || error === 'idempotency_conflict';
  const actions = current
    ? schema.actions.filter((action) => action.from.includes(current.state))
    : [];
  const heading = current?.fields[schema.title_field] || current?.id || t('pluginWorkspace.new');
  return (
    <section className="owner-panel" aria-labelledby="plugin-workspace-record">
      <h2 id="plugin-workspace-record" ref={headingRef} tabIndex={-1}>
        <bdi>{heading}</bdi>
      </h2>
      {current ? (
        <>
          <RecordState states={schema.states} state={current.state} />
          <dl className="plugin-workspace-fields">
            {schema.fields.map((field) => (
              <div key={field.key}>
                <dt dir="auto">{localized(field.label, locale)?.value}</dt>
                <dd dir="auto">{current.fields[field.key] || '—'}</dd>
              </div>
            ))}
          </dl>
          {actions.length > 0 && (
            <div className="plugin-workspace-actions">
              {actions.map((action) => (
                <Button
                  key={action.key}
                  type="button"
                  disabled={busy || refreshing || waiting || stale}
                  onClick={() => void submit(action.key)}
                >
                  <bdi>{localized(action.label, locale)?.value}</bdi>
                </Button>
              ))}
            </div>
          )}
        </>
      ) : saved ? (
        <Button type="button" onClick={() => onSelect(saved.id)}>
          {t('pluginWorkspace.viewRecord')}
        </Button>
      ) : (
        <form
          className="plugin-workspace-fields"
          onSubmit={(event) => {
            event.preventDefault();
            void submit('create');
          }}
        >
          {schema.fields.map((field) => (
            <Field key={field.key} label={localized(field.label, locale)?.value ?? field.key}>
              <input
                type={field.type}
                dir="auto"
                required={field.required}
                maxLength={200}
                disabled={busy || waiting}
                value={fields[field.key] ?? ''}
                onChange={(event) => setFields({ ...fields, [field.key]: event.target.value })}
              />
            </Field>
          ))}
          <Button type="submit" disabled={busy || refreshing || waiting || stale}>
            {t('pluginWorkspace.create')}
          </Button>
        </form>
      )}
      {!!error && (
        <p role="alert">
          {t(
            stale
              ? 'pluginWorkspace.changed'
              : error === 'invalid_fields'
                ? 'pluginWorkspace.invalid'
                : error === 'rate_limited'
                  ? 'pluginWorkspace.limit'
                  : 'pluginWorkspace.failed',
          )}
        </p>
      )}
      {stale && (
        <Button type="button" onClick={review}>
          {t('pluginWorkspace.review')}
        </Button>
      )}
      {waiting && (
        <Button type="button" disabled={busy || refreshing} onClick={() => void submit('')}>
          {t('pluginWorkspace.retry')}
        </Button>
      )}
      {!error && saved && <p role="status">{t('pluginWorkspace.saved')}</p>}
    </section>
  );
}
