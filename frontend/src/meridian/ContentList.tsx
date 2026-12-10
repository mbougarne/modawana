import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { publicLocaleDefaults } from '../../../ui/src/i18n/locales';
import { Icon } from '../../../ui/src/components/Icon';
import { useContentList } from '../features/owner/OwnerPosts';
import { entryID, useBulkPublication } from '../features/owner/BulkPublication';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { MButton, MChip } from './parts';

const statuses = ['', 'draft', 'changed', 'published'] as const;
const kinds = ['article', 'lesson', 'doc', 'page'] as const;

/** Writing and Pages in Meridian: status tabs, search, a table and a bulk bar. */
export function MeridianContentList({ csrf, pagesOnly }: { csrf: string; pagesOnly: boolean }) {
  const { t, locale, date } = useI18n();
  const { params, setParams, filter, more, title, list, selectionQuery } =
    useContentList(pagesOnly);
  const items = list.data?.items ?? [];
  const built = items.filter((item) => item.body_format === 'blocks').length;
  const bulk = useBulkPublication(items, selectionQuery, csrf, list.retry);
  const dialog = useRef<HTMLDialogElement>(null);
  const result = useRef<HTMLParagraphElement>(null);
  const heading = useId();
  const status = params.get('status') || '';
  useMeridianCrumbs([{ label: title }]);
  useEffect(() => {
    const element = dialog.current;
    if (bulk.confirm && element && !element.open) {
      element.showModal();
    } else if (!bulk.confirm && element?.open) {
      element.close();
      result.current?.focus();
    }
  }, [bulk.confirm]);
  function review(operation: 'publish' | 'unpublish') {
    bulk.setOperation(operation);
    bulk.setConfirm(true);
  }
  return (
    <div className="m-content-list">
      <div className="m-page-head">
        <div>
          <h1>{title}</h1>
          <p>
            {pagesOnly && list.data
              ? t('meridian.pages.summary', { n: items.length, built })
              : t(pagesOnly ? 'workspace.pagesHelp' : 'workspace.postsHelp')}
          </p>
        </div>
        <div className="m-quick">
          {pagesOnly && (
            <Link className="m-btn" to={`/${locale}/admin/new?kind=page&builder=1`}>
              <Icon name="builder" size={16} />
              {t('meridian.pages.openBuilder')}
            </Link>
          )}
          <Link
            className="m-btn m-btn-primary"
            to={`/${locale}/admin/new${pagesOnly ? '?kind=page' : ''}`}
          >
            <Icon name="plus" size={16} />
            {t(pagesOnly ? 'owner.newPage' : 'owner.new')}
          </Link>
        </div>
      </div>
      <section className="m-widget" aria-label={title}>
        <form
          className="m-toolbar"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            filter('q', String(new FormData(event.currentTarget).get('q') || ''));
          }}
        >
          <div className="m-tabs" role="group" aria-label={t('owner.status')}>
            {statuses.map((value) => (
              <button
                key={value || 'all'}
                type="button"
                aria-pressed={status === value}
                onClick={() => filter('status', value)}
              >
                {t(value ? 'owner.' + value : 'owner.all')}
              </button>
            ))}
          </div>
          <label className="m-search-field">
            <Icon name="search" size={16} />
            <span className="m-sr-only">{t('public.query')}</span>
            <input
              key={params.get('q') || ''}
              type="search"
              name="q"
              maxLength={200}
              defaultValue={params.get('q') || ''}
              placeholder={t(pagesOnly ? 'workspace.searchPages' : 'workspace.searchPosts')}
            />
          </label>
          {!pagesOnly && (
            <select
              className="m-toolbar-select"
              aria-label={t('owner.kind')}
              value={params.get('kind') || ''}
              onChange={(event) => filter('kind', event.target.value)}
            >
              <option value="">{t('meridian.allTypes')}</option>
              {kinds.map((kind) => (
                <option key={kind} value={kind}>
                  {t('owner.' + kind)}
                </option>
              ))}
            </select>
          )}
          {params.toString() && (
            <MButton size="sm" tone="quiet" onClick={() => setParams(new URLSearchParams())}>
              {t('writing.clear')}
            </MButton>
          )}
        </form>
        {list.error && (
          <p className="m-notice" data-tone="bad" role="alert">
            {t('owner.failed')}
          </p>
        )}
        <div className="m-table-wrap">
          <table className="m-table m-content-table" aria-busy={list.loading || bulk.busy}>
            <thead>
              <tr>
                <th className="m-check-cell">
                  <input
                    type="checkbox"
                    aria-label={t('bulk.selectPage')}
                    disabled={list.loading || !items.length}
                    checked={bulk.pageSelected}
                    onChange={bulk.togglePage}
                  />
                </th>
                <th>{t('owner.title')}</th>
                {pagesOnly && <th>{t('owner.pageTemplate')}</th>}
                <th>{t('owner.status')}</th>
                <th>{t(pagesOnly ? 'editor.translations' : 'meridian.language')}</th>
                {pagesOnly && <th>{t('meridian.pages.updated')}</th>}
                {pagesOnly && (
                  <th>
                    <span className="m-sr-only">{t('meridian.pages.actions')}</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const checked = !!bulk.selected[entryID(item)];
                return (
                  <tr key={entryID(item)} aria-selected={checked}>
                    <td className="m-check-cell">
                      <input
                        type="checkbox"
                        aria-label={t('bulk.selectItem', { title: item.title })}
                        checked={checked}
                        onChange={() => bulk.toggle(item)}
                      />
                    </td>
                    <td>
                      <Link
                        className="m-title-link m-title-cell"
                        to={`/${locale}/admin/editor/${item.key}/${item.locale}`}
                        state={pagesOnly ? { section: 'pages' } : undefined}
                      >
                        <strong dir="auto" lang={item.locale}>
                          {item.title}
                        </strong>
                        <small>
                          {pagesOnly ? (
                            <bdi dir="ltr">{`/${item.locale}/pages/${item.slug}`}</bdi>
                          ) : (
                            <>
                              {t('owner.' + item.kind)} · <bdi dir="ltr">{item.key}</bdi>
                            </>
                          )}
                        </small>
                      </Link>
                    </td>
                    {pagesOnly && (
                      <td className="m-muted-cell">
                        {t(
                          item.page_template === 'landing'
                            ? 'meridian.pages.fullWidth'
                            : 'owner.standardPage',
                        )}
                        {item.body_format === 'blocks' && ' · ' + t('meridian.pages.blocks')}
                      </td>
                    )}
                    <td>
                      <MChip
                        tone={
                          item.status === 'published'
                            ? 'ok'
                            : item.status === 'changed'
                              ? 'warn'
                              : undefined
                        }
                      >
                        {t('owner.' + item.status)}
                      </MChip>
                    </td>
                    <td>
                      {pagesOnly ? (
                        <span className="m-locales">
                          {publicLocaleDefaults.map((code) => {
                            const state = item.translations?.find(
                              (entry) => entry.locale === code,
                            )?.status;
                            return (
                              <span
                                key={code}
                                className="m-locale"
                                data-state={state ?? 'missing'}
                                title={t(state ? 'owner.' + state : 'meridian.pages.missing')}
                              >
                                {code.toUpperCase()}
                              </span>
                            );
                          })}
                        </span>
                      ) : (
                        <span className="m-locale">{item.locale.toUpperCase()}</span>
                      )}
                    </td>
                    {pagesOnly && (
                      <td className="m-muted-cell">{item.updated_at && date(item.updated_at)}</td>
                    )}
                    {pagesOnly && (
                      <td className="m-action-cell">
                        <Link
                          className="m-btn m-btn-sm"
                          to={`/${locale}/admin/editor/${item.key}/${item.locale}`}
                          state={{ section: 'pages' }}
                        >
                          {t(
                            item.body_format === 'blocks'
                              ? 'meridian.pages.openInBuilder'
                              : 'meridian.pages.edit',
                          )}
                        </Link>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {list.data && !items.length && <p className="m-empty">{t('owner.empty')}</p>}
        {list.data?.next_cursor && (
          <div className="m-table-foot">
            <MButton size="sm" onClick={more}>
              {t('public.more')}
            </MButton>
          </div>
        )}
      </section>
      {bulk.notice && (
        <p className="m-notice" data-tone="bad" role="alert">
          {t(bulk.notice)}
        </p>
      )}
      {bulk.result && (
        <p className="m-notice" data-tone="ok" role="status" tabIndex={-1} ref={result}>
          {t('bulk.result', { changed: bulk.result.changed, unchanged: bulk.result.unchanged })}
        </p>
      )}
      {bulk.count > 0 && (
        <div className="m-bulk" role="region" aria-label={t('bulk.actions')}>
          <span role="status">{t('bulk.selected', { n: bulk.count })}</span>
          <MButton size="sm" disabled={bulk.busy} onClick={() => void bulk.selectAll()}>
            {t('bulk.selectAll')}
          </MButton>
          <MButton size="sm" disabled={bulk.busy} onClick={() => review('publish')}>
            {t('owner.publish')}
          </MButton>
          <MButton size="sm" disabled={bulk.busy} onClick={() => review('unpublish')}>
            {t('owner.unpublish')}
          </MButton>
          <MButton
            size="sm"
            tone="quiet"
            aria-label={t('bulk.clear')}
            onClick={() => bulk.change({})}
          >
            ×
          </MButton>
        </div>
      )}
      <dialog
        ref={dialog}
        className="m-modal"
        aria-labelledby={heading}
        onCancel={(event) => {
          event.preventDefault();
          if (!bulk.busy) {
            bulk.setConfirm(false);
          }
        }}
      >
        {bulk.confirm && (
          <div className="m-modal-box">
            <header>
              <h2 id={heading}>{t('bulk.confirm')}</h2>
              <p>
                {t(bulk.operation === 'publish' ? 'bulk.confirmPublish' : 'bulk.confirmUnpublish', {
                  n: bulk.count,
                })}
              </p>
            </header>
            <ul className="m-check-list" aria-label={t('bulk.selection')}>
              {Object.values(bulk.selected).map((item) => (
                <li key={entryID(item)}>
                  <Icon name="check" size={16} />
                  <span dir="auto">{item.title}</span>
                  <span className="m-locale">{item.locale.toUpperCase()}</span>
                </li>
              ))}
            </ul>
            <p className="m-modal-help">{t('bulk.help')}</p>
            <footer>
              <MButton disabled={bulk.busy} onClick={() => bulk.setConfirm(false)}>
                {t('config.cancel')}
              </MButton>
              <MButton tone="primary" disabled={bulk.busy} onClick={() => void bulk.apply()}>
                {t('bulk.confirmApply')}
              </MButton>
            </footer>
          </div>
        )}
      </dialog>
    </div>
  );
}
