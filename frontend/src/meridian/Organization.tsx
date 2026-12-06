import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { localeCodes } from '../../../ui/src/i18n/locales';
import type { CollectionInput, Locale } from '../api/content';
import type { OrganizationState } from '../features/owner/Organization';
import type { SelectedMember } from '../features/owner/CollectionContents';
import { ReferencePicker } from '../features/owner/ReferencePicker';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { MButton, MChip, MField, MSwitch } from './parts';

type Item = {
  key: string;
  kind: string;
  title?: string;
  label?: string;
  slug?: string;
  version?: number;
};

/** Collections and Categories & tags in Meridian. */
export function MeridianOrganization({ organization }: { organization: OrganizationState }) {
  const { t } = useI18n();
  const o = organization;
  const [editing, setEditing] = useState(false);
  const title = t('owner.' + o.page);
  useMeridianCrumbs([{ label: title }]);
  const items = (o.list.data?.items ?? []) as Item[];
  const open = (item: Item) => {
    o.edit(item);
    setEditing(true);
  };
  const create = (kind?: string) => {
    o.reset();
    if (kind) {
      o.setTerm({ kind, label: '', slug: '', expected_version: 0 });
    }
    setEditing(true);
  };
  const language = (
    <select
      className="m-toolbar-select"
      aria-label={t('owner.locale')}
      value={o.language}
      disabled={o.busy}
      onChange={(event) => o.changeLanguage(event.target.value as Locale)}
    >
      {localeCodes.map((code) => (
        <option key={code} value={code}>
          {t('language.' + code)}
        </option>
      ))}
    </select>
  );
  return (
    <div className="m-organization">
      <div className="m-page-head">
        <div>
          <h1>{title}</h1>
          <p>{t('workspace.' + o.page + 'Help')}</p>
        </div>
        <div className="m-quick">
          {language}
          {o.page === 'collections' ? (
            <MButton tone="primary" icon="plus" onClick={() => create()}>
              {t('meridian.newCollection')}
            </MButton>
          ) : (
            <>
              <MButton icon="plus" onClick={() => create('tag')}>
                {t('meridian.newTag')}
              </MButton>
              <MButton tone="primary" icon="plus" onClick={() => create('category')}>
                {t('meridian.newCategoryButton')}
              </MButton>
            </>
          )}
        </div>
      </div>
      {o.notice && (
        <p
          className="m-notice"
          role="status"
          data-tone={
            o.notice === 'owner.failed' ||
            o.notice === 'collection.failed' ||
            o.notice === 'config.conflict' ||
            o.notice.startsWith('conversion.') ||
            o.notice.startsWith('request.')
              ? 'bad'
              : 'ok'
          }
        >
          {t(o.notice)}
        </p>
      )}
      {o.list.error && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t('owner.failed')}
        </p>
      )}
      {editing ? (
        o.page === 'collections' ? (
          <CollectionEditor o={o} onBack={() => setEditing(false)} />
        ) : (
          <TermEditor o={o} onBack={() => setEditing(false)} />
        )
      ) : o.page === 'collections' ? (
        <>
          {o.list.data && !items.length && <p className="m-empty">{t('owner.empty')}</p>}
          <div className="m-cards-grid">
            {items.map((item) => (
              <article className="m-tile" key={item.kind + item.key}>
                <div>
                  <MChip tone="info">{t('owner.' + item.kind)}</MChip>
                  <strong dir="auto">{item.title || item.key}</strong>
                  <small>
                    <bdi dir="ltr">{item.key}</bdi>
                  </small>
                  <div className="m-tile-foot">
                    <MButton size="sm" onClick={() => open(item)}>
                      {t('meridian.manage')}
                    </MButton>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {o.list.data?.next_cursor && (
            <div className="m-table-foot">
              <MButton size="sm" onClick={() => o.setCursor(o.list.data!.next_cursor!)}>
                {t('public.more')}
              </MButton>
            </div>
          )}
        </>
      ) : (
        <div className="m-grid">
          <section className="m-widget" data-size="half" aria-labelledby="m-categories">
            <header className="m-w-head">
              <h2 id="m-categories">
                <Icon name="folder" size={18} />
                {t('meridian.categories')}
              </h2>
            </header>
            <div className="m-w-body m-w-flush">
              <ul className="m-list">
                {items
                  .filter((item) => item.kind === 'category')
                  .map((item) => (
                    <li key={item.key}>
                      <span className="m-ico" data-tone="accent">
                        <Icon name="tag" size={16} />
                      </span>
                      <div>
                        <strong dir="auto">{item.label || item.key}</strong>
                        <small>
                          <bdi dir="ltr">{item.slug}</bdi>
                        </small>
                      </div>
                      <MButton size="sm" onClick={() => open(item)}>
                        {t('owner.edit')}
                      </MButton>
                    </li>
                  ))}
              </ul>
              {o.list.data && !items.some((item) => item.kind === 'category') && (
                <p className="m-empty">{t('owner.empty')}</p>
              )}
            </div>
          </section>
          <section className="m-widget" data-size="half" aria-labelledby="m-tags">
            <header className="m-w-head">
              <h2 id="m-tags">
                <Icon name="tag" size={18} />
                {t('public.tags')}
              </h2>
            </header>
            <div className="m-w-body">
              <div className="m-tag-cloud">
                {items
                  .filter((item) => item.kind === 'tag')
                  .map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className="m-tag"
                      aria-label={t('meridian.editTag', { tag: item.label || item.key })}
                      onClick={() => open(item)}
                    >
                      <bdi>{item.label || item.key}</bdi>
                    </button>
                  ))}
              </div>
              {o.list.data && !items.some((item) => item.kind === 'tag') && (
                <p className="m-muted-line">{t('owner.empty')}</p>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function TermEditor({ o, onBack }: { o: OrganizationState; onBack: () => void }) {
  const { t } = useI18n();
  const existing = o.term.expected_version > 0;
  return (
    <section className="m-widget m-org-editor" aria-labelledby="m-term-editor">
      <header className="m-w-head">
        <h2 id="m-term-editor">
          <button
            type="button"
            className="m-icon-btn m-ed-back"
            aria-label={t('editor.backTo', { page: t('owner.taxonomy') })}
            onClick={onBack}
          >
            <Icon name="chevron" size={16} />
          </button>
          {t(o.term.kind === 'tag' ? 'owner.tag' : 'owner.category')}
        </h2>
        {existing && (
          <code className="m-mono" dir="ltr">
            {o.key}
          </code>
        )}
      </header>
      <fieldset className="m-w-body m-fieldset" disabled={o.busy}>
        <div className="m-field">
          <span className="m-field-label" id="m-term-kind">
            {t('owner.kind')}
          </span>
          <div className="m-seg" role="group" aria-labelledby="m-term-kind">
            {['category', 'tag'].map((kind) => (
              <button
                key={kind}
                type="button"
                className="m-seg-button"
                aria-pressed={o.term.kind === kind}
                disabled={existing}
                onClick={() => o.setTerm({ ...o.term, kind })}
              >
                {t('owner.' + kind)}
              </button>
            ))}
          </div>
        </div>
        <div className="m-form-grid">
          {(['label', 'slug'] as const).map((field) => (
            <MField key={field} label={t('owner.' + field)}>
              {(control) => (
                <input
                  {...control}
                  dir={field === 'slug' ? 'ltr' : 'auto'}
                  maxLength={120}
                  value={o.term[field]}
                  onChange={(event) => o.setTermField(field, event.target.value)}
                />
              )}
            </MField>
          ))}
        </div>
        <div className="m-row-actions">
          <MButton
            tone="primary"
            disabled={!o.key || !o.term.label || !o.term.slug}
            onClick={() => void o.saveTerm()}
          >
            {t('owner.saveTerm')}
          </MButton>
          <MButton tone="quiet" onClick={onBack}>
            {t('config.cancel')}
          </MButton>
        </div>
      </fieldset>
    </section>
  );
}

function CollectionEditor({ o, onBack }: { o: OrganizationState; onBack: () => void }) {
  const { t } = useI18n();
  const doc = o.doc;
  return (
    <div className="m-grid">
      <section className="m-widget" data-size="wide" aria-labelledby="m-collection-editor">
        <header className="m-w-head">
          <h2 id="m-collection-editor">
            <button
              type="button"
              className="m-icon-btn m-ed-back"
              aria-label={t('editor.backTo', { page: t('owner.collections') })}
              onClick={onBack}
            >
              <Icon name="chevron" size={16} />
            </button>
            {o.form.title || t('meridian.newCollection')}
          </h2>
          {doc && (
            <code className="m-mono" dir="ltr">
              {o.key}
            </code>
          )}
        </header>
        <fieldset className="m-w-body m-fieldset" disabled={o.busy}>
          <div className="m-field">
            <span className="m-field-label" id="m-collection-kind">
              {t('owner.kind')}
            </span>
            <div className="m-seg" role="group" aria-labelledby="m-collection-kind">
              {(['learning', 'docs'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  className="m-seg-button"
                  aria-pressed={o.form.kind === kind}
                  disabled={!!doc}
                  onClick={() => o.setKind(kind as CollectionInput['kind'])}
                >
                  {t('owner.' + kind)}
                </button>
              ))}
            </div>
          </div>
          <div className="m-form-grid">
            {(['title', 'slug'] as const).map((field) => (
              <MField key={field} label={t('owner.' + field)}>
                {(control) => (
                  <input
                    {...control}
                    dir={field === 'slug' ? 'ltr' : 'auto'}
                    maxLength={field === 'slug' ? 160 : 200}
                    value={o.form[field] || ''}
                    onChange={(event) => o.setFormField(field, event.target.value)}
                  />
                )}
              </MField>
            ))}
          </div>
          <MField label={t('owner.summary')}>
            {(control) => (
              <textarea
                {...control}
                rows={2}
                dir="auto"
                maxLength={500}
                value={o.form.summary || ''}
                onChange={(event) => o.setFormField('summary', event.target.value)}
              />
            )}
          </MField>
          <div className="m-switch-row">
            <div>
              <strong>{t('owner.visible')}</strong>
            </div>
            <MSwitch
              checked={o.form.visible}
              onChange={(visible) => o.setForm({ ...o.form, visible })}
              label={t('owner.visible')}
            />
          </div>
          <Contents o={o} />
          <p className="m-muted-line">{t('collection.saveHelp')}</p>
          <div className="m-row-actions">
            <MButton
              tone="primary"
              disabled={!o.key || !o.form.title || !o.form.slug}
              onClick={() => void o.saveCollection()}
            >
              {t('collection.save')}
            </MButton>
            {doc && (
              <MButton tone="danger" onClick={() => void o.removeCollection()}>
                {t('collection.remove')}
              </MButton>
            )}
          </div>
        </fieldset>
      </section>
      {doc && (
        <section className="m-widget" data-size="narrow" aria-labelledby="m-collection-plan">
          <header className="m-w-head">
            <h2 id="m-collection-plan">
              <Icon name="layout" size={18} />
              {t('collection.advanced')}
            </h2>
          </header>
          <div className="m-w-body">
            <dl className="m-facts">
              <dt>{t('meridian.version')}</dt>
              <dd>{doc.version}</dd>
            </dl>
            <p className="m-muted-line">{t('owner.versionHelp')}</p>
            {doc.draft_gate_policy > 0 && <p className="m-muted-line">{t('builder.gateHelp')}</p>}
            <div className="m-row-actions m-insp-actions">
              <MButton size="sm" onClick={() => void o.savePlan()}>
                {t('owner.savePlan')}
              </MButton>
              <MButton
                size="sm"
                disabled={o.planDirty || !doc.draft_plan_id}
                onClick={() => void o.applyPlan()}
              >
                {t('owner.applyPlan')}
              </MButton>
              {doc.kind === 'learning' && (
                <MButton size="sm" tone="danger" onClick={o.resetProgress}>
                  {t('progress.resetPath')}
                </MButton>
              )}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function Contents({ o }: { o: OrganizationState }) {
  const { t } = useI18n();
  const members = o.members;
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState<{
    key: string;
    title: string;
    kind: string;
    version: number;
  }>();
  const [open, setOpen] = useState<string>();
  const change = (next: SelectedMember[]) => o.changeMembers(next);
  const move = (index: number, step: number) => {
    const next = [...members];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    change(next);
  };
  return (
    <div className="m-field">
      <span className="m-field-label">{t('collection.contents')}</span>
      <small className="m-field-help">{t('collection.contentsHelp')}</small>
      <div className="m-collection-add">
        <ReferencePicker
          label={t('collection.addContent')}
          value={query}
          kind={o.form.kind === 'learning' ? 'learning_item' : 'docs_item'}
          locale={o.language}
          collectionKey={o.key}
          excludeKeys={members.map((member) => member.key)}
          onChange={(key, picked) => {
            setQuery(key);
            setChoice(picked);
          }}
        />
        <MButton
          size="sm"
          icon="plus"
          disabled={!choice || members.some((m) => m.key === choice.key) || members.length >= 500}
          onClick={() => {
            if (!choice) {
              return;
            }
            change([
              ...members,
              {
                key: choice.key,
                title: choice.title,
                kind: choice.kind,
                expected_version: choice.version,
                announcements: {},
              },
            ]);
            setQuery('');
            setChoice(undefined);
          }}
        >
          {t('owner.add')}
        </MButton>
      </div>
      {!members.length && <p className="m-muted-line">{t('collection.empty')}</p>}
      <ol className="m-tree">
        {members.map((member, index) => {
          const name = member.title || o.doc?.member_titles?.[member.key] || member.key;
          const id = 'm-announce-' + index;
          return (
            <li key={member.key} className="m-tree-item m-member">
              <div className="m-member-row">
                <span className="m-member-index">{index + 1}</span>
                <strong className="m-member-title" dir="auto">
                  {name}
                </strong>
                <span className="m-tree-moves">
                  <button
                    type="button"
                    className="m-icon-btn"
                    disabled={index === 0}
                    aria-label={t('config.moveItemUp', { item: name })}
                    onClick={() => move(index, -1)}
                  >
                    <Icon name="arrowUp" size={16} />
                  </button>
                  <button
                    type="button"
                    className="m-icon-btn"
                    disabled={index === members.length - 1}
                    aria-label={t('config.moveItemDown', { item: name })}
                    onClick={() => move(index, 1)}
                  >
                    <Icon name="arrowDown" size={16} />
                  </button>
                  <button
                    type="button"
                    className="m-icon-btn"
                    aria-expanded={open === member.key}
                    aria-controls={id}
                    aria-label={t('collection.announcementOptions') + ' · ' + name}
                    onClick={() => setOpen(open === member.key ? undefined : member.key)}
                  >
                    <Icon name="mail" size={16} />
                  </button>
                  <button
                    type="button"
                    className="m-icon-btn"
                    aria-label={t('owner.remove') + ' · ' + name}
                    onClick={() => change(members.filter((_, i) => i !== index))}
                  >
                    ×
                  </button>
                </span>
              </div>
              {open === member.key && (
                <div className="m-announce" id={id}>
                  <small className="m-field-help">{t('owner.announcementHelp')}</small>
                  {localeCodes.map((code) => (
                    <label className="m-lang-input" key={code}>
                      <span className="m-lang-badge" aria-hidden="true">
                        {code.toUpperCase()}
                      </span>
                      <span className="m-sr-only">
                        {t('owner.announcement') + ' · ' + t('language.' + code)}
                      </span>
                      <input
                        lang={code}
                        dir="auto"
                        maxLength={200}
                        value={member.announcements[code] || ''}
                        onChange={(event) => {
                          const announcements = { ...member.announcements };
                          if (event.target.value) {
                            announcements[code] = event.target.value;
                          } else {
                            delete announcements[code];
                          }
                          change(
                            members.map((m, i) => (i === index ? { ...m, announcements } : m)),
                          );
                        }}
                      />
                    </label>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
