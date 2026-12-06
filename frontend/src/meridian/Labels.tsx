import { useState } from 'react';
import { Label, useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { dirOf } from '../../../ui/src/i18n/locales';
import type { LabelOverrides, LabelText } from '../../../ui/src/i18n/labels';
import type { Locale } from '../api/content';
import type { ConfigState } from '../features/configuration/ConfigPage';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import {
  labelLanguages,
  useLabelsEditor,
  type LabelsFormProps,
} from '../pages/admin/labels/LabelsForm';
import { MConfigFrame, MHistory } from './ConfigParts';
import { MButton, MField, MSwitch } from './parts';

type Editor = ReturnType<typeof useLabelsEditor>;
type State = 'current' | 'custom' | 'changed' | 'missing' | 'english';

/** Interface labels in Meridian: a language matrix beside the selected label's text. */
export function MeridianLabels({ config }: { config: ConfigState }) {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('config.labels') }]);
  const working = config.working as LabelOverrides | undefined;
  return (
    <MConfigFrame
      config={config}
      title={t('config.labels')}
      description={t('labels.description')}
      saveLabel={t('meridian.saveLabels')}
      preview={false}
    >
      {working && (
        <LabelsBody
          value={working}
          saved={config.base?.snapshot as LabelOverrides}
          onChange={config.edit}
          onImport={(snapshot) =>
            config.run(async () => {
              const out = await config.validate(snapshot);
              if (out) {
                config.setWorking(out.snapshot);
                config.setPreview(out);
              }
            })
          }
          config={config}
        />
      )}
    </MConfigFrame>
  );
}

function LabelsBody({ config, ...props }: LabelsFormProps & { config: ConfigState }) {
  const { t } = useI18n();
  const editor = useLabelsEditor(props);
  const [chosen, choose] = useState('');
  const { visible, matches, pages, currentPage, setPage, keys } = editor;
  const selected = chosen && editor.keys.includes(chosen) ? chosen : visible[0];
  const state = (key: string, locale: Locale): State => {
    const own = Object.hasOwn(editor.value[key] ?? {}, locale);
    if (
      JSON.stringify(editor.value[key]?.[locale]) !== JSON.stringify(editor.saved[key]?.[locale])
    ) {
      return 'changed';
    }
    if (own && editor.value[key]?.[locale] === '' && locale !== 'en') {
      return 'english';
    }
    if (editor.isMissing(key, locale)) {
      return 'missing';
    }
    return own ? 'custom' : 'current';
  };
  return (
    <div className="m-grid m-labels">
      <section className="m-widget" data-size="wide" aria-labelledby="m-labels-table">
        <header className="m-w-head">
          <h2 id="m-labels-table">
            <Icon name="translate" size={18} />
            {t('labels.table')}
          </h2>
          <small className="m-muted-line" role="status">
            {t('labels.count', { n: matches.length })}
          </small>
        </header>
        <div className="m-toolbar m-labels-tools" role="group" aria-label={t('labels.filters')}>
          <label className="m-search-field">
            <Icon name="search" size={16} />
            <input
              type="search"
              aria-label={t('labels.search')}
              placeholder={t('labels.search')}
              value={editor.search}
              onChange={(event) => {
                editor.setSearch(event.target.value);
                setPage(0);
              }}
            />
          </label>
          <select
            className="m-toolbar-select"
            aria-label={t('labels.section')}
            value={editor.section}
            onChange={(event) => {
              editor.setSection(event.target.value);
              setPage(0);
            }}
          >
            <option value="">{t('labels.all')}</option>
            {[...new Set(keys.map((key) => key.split('.')[0]))].map((section) => (
              <option key={section} value={section}>
                {section}
              </option>
            ))}
          </select>
          <label className="m-check-row">
            <input
              type="checkbox"
              checked={editor.missing}
              onChange={(event) => {
                editor.setMissing(event.target.checked);
                setPage(0);
              }}
            />
            <span>{t('labels.missing')}</span>
          </label>
        </div>
        <ul className="m-label-stats" role="list" aria-label={t('labels.translationStatus')}>
          {labelLanguages.map((locale) => {
            const count = keys.filter((key) => editor.isMissing(key, locale)).length;
            return (
              <li key={locale} data-missing={count > 0 || undefined}>
                <span className="m-lang-badge">{locale.toUpperCase()}</span>
                <span>
                  <bdi>{t('language.' + locale)}</bdi>
                  <small>
                    {count > 0 ? t('labels.missingCount', { n: count }) : t('labels.complete')}
                  </small>
                </span>
              </li>
            );
          })}
        </ul>
        {visible.length ? (
          <div className="m-table-wrap">
            <table className="m-table m-matrix">
              <thead>
                <tr>
                  <th scope="col">{t('labels.key')}</th>
                  {labelLanguages.map((locale) => (
                    <th key={locale} scope="col" title={t('language.' + locale)}>
                      {locale.toUpperCase()}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((key) => (
                  <tr key={key} data-selected={key === selected || undefined}>
                    <th scope="row">
                      <button
                        type="button"
                        className="m-label-pick"
                        aria-pressed={key === selected}
                        onClick={() => choose(key)}
                      >
                        <code dir="ltr">{key}</code>
                        <small dir="auto">{preview(editor, key)}</small>
                      </button>
                    </th>
                    {labelLanguages.map((locale) => {
                      const value = state(key, locale);
                      return (
                        <td key={locale}>
                          <span className="m-state" data-state={value}>
                            {t('meridian.labelState.' + value)}
                          </span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="m-empty">{t('labels.empty')}</p>
        )}
        {pages > 1 && (
          <nav className="m-table-foot" aria-label={t('labels.pagination')}>
            <MButton
              size="sm"
              disabled={currentPage === 0}
              onClick={() => setPage(currentPage - 1)}
            >
              {t('labels.previous')}
            </MButton>
            <span className="m-muted-line">
              {t('labels.page', { page: currentPage + 1, pages })}
            </span>
            <MButton
              size="sm"
              disabled={currentPage + 1 === pages}
              onClick={() => setPage(currentPage + 1)}
            >
              {t('labels.next')}
            </MButton>
          </nav>
        )}
      </section>
      <div className="m-labels-side">
        <LabelEditor editor={editor} labelKey={selected} />
        <AddLabel editor={editor} />
        <Transfer editor={editor} />
      </div>
      <section className="m-widget" aria-labelledby="m-labels-history">
        <header className="m-w-head">
          <h2 id="m-labels-history" tabIndex={-1}>
            <Icon name="calendar" size={18} />
            {t('config.history')}
          </h2>
        </header>
        <div className="m-w-body">
          <MHistory config={config} />
        </div>
      </section>
    </div>
  );
}

function preview(editor: Editor, key: string) {
  const text = editor.effective(key, 'en') || editor.base[key]?.en;
  return typeof text === 'object' ? text.other : (text ?? '');
}

function LabelEditor({ editor, labelKey }: { editor: Editor; labelKey?: string }) {
  const { t } = useI18n();
  if (!labelKey) {
    return null;
  }
  const english = editor.effective(labelKey, 'en') || editor.base[labelKey]?.en;
  const plural = typeof (editor.base[labelKey]?.en ?? english) === 'object';
  return (
    <section className="m-widget" aria-labelledby="m-label-editor">
      <header className="m-w-head">
        <h2 id="m-label-editor">
          <Icon name="article" size={18} />
          <code dir="ltr">{labelKey}</code>
        </h2>
      </header>
      <div className="m-w-body m-label-editor">
        <p className="m-muted-line">
          {t(editor.base[labelKey] ? 'labels.coreHelp' : 'labels.customHelp')}
        </p>
        {labelLanguages.map((locale) => {
          const value = editor.effective(labelKey, locale);
          const own = Object.hasOwn(editor.value[labelKey] ?? {}, locale);
          const name = t('language.' + locale);
          return (
            <div key={locale} className="m-label-language" lang={locale} dir={dirOf(locale)}>
              {plural ? (
                <Plural
                  name={name}
                  locale={locale}
                  value={value}
                  change={(next) => editor.set(labelKey, locale, next)}
                />
              ) : (
                <MField
                  label={name}
                  help={editor.isMissing(labelKey, locale) ? t('config.fallback') : undefined}
                >
                  {(control) =>
                    typeof value === 'string' && value.includes('\n') ? (
                      <textarea
                        {...control}
                        rows={3}
                        maxLength={1000}
                        value={value}
                        onChange={(event) => editor.set(labelKey, locale, event.target.value)}
                      />
                    ) : (
                      <input
                        {...control}
                        maxLength={1000}
                        value={typeof value === 'string' ? value : ''}
                        placeholder={
                          editor.isMissing(labelKey, locale) && typeof english === 'string'
                            ? english
                            : undefined
                        }
                        onChange={(event) => editor.set(labelKey, locale, event.target.value)}
                      />
                    )
                  }
                </MField>
              )}
              <div className="m-label-options" dir="auto">
                {locale !== 'en' && (
                  <span className="m-switch-label">
                    <MSwitch
                      checked={value === ''}
                      label={t('meridian.useEnglishIn', { language: name })}
                      onChange={(on) =>
                        on ? editor.set(labelKey, locale, '') : editor.reset(labelKey, locale)
                      }
                    />
                    <span aria-hidden="true">{t('labels.useEnglish')}</span>
                  </span>
                )}
                <MButton
                  size="sm"
                  tone="quiet"
                  disabled={!own}
                  onClick={() => editor.reset(labelKey, locale)}
                >
                  {t('labels.reset')}
                </MButton>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Plural({
  name,
  locale,
  value,
  change,
}: {
  name: string;
  locale: Locale;
  value: LabelText | undefined;
  change: (value: LabelText) => void;
}) {
  const { t } = useI18n();
  const forms = locale === 'ar' ? ['zero', 'one', 'two', 'few', 'many', 'other'] : ['one', 'other'];
  const current = typeof value === 'object' ? value : undefined;
  return (
    <fieldset className="m-fieldset m-plural">
      <legend className="m-field-label">
        {name} · {t('labels.pluralForms')}
      </legend>
      {value !== '' &&
        forms.map((form) => (
          <MField key={form} label={t('plural.' + form)}>
            {(control) => (
              <input
                {...control}
                maxLength={1000}
                value={current?.[form as keyof typeof current] ?? ''}
                onChange={(event) =>
                  change({ ...(current ?? { other: '' }), [form]: event.target.value })
                }
              />
            )}
          </MField>
        ))}
    </fieldset>
  );
}

function AddLabel({ editor }: { editor: Editor }) {
  const { t } = useI18n();
  return (
    <section className="m-widget" aria-labelledby="m-label-add">
      <header className="m-w-head">
        <h2 id="m-label-add">
          <Icon name="plus" size={18} />
          {t('labels.add')}
        </h2>
      </header>
      <div className="m-w-body">
        <MField label={t('labels.key')}>
          {(control) => (
            <input
              {...control}
              dir="ltr"
              maxLength={160}
              value={editor.key}
              onChange={(event) => editor.setKey(event.target.value)}
            />
          )}
        </MField>
        {labelLanguages.map((locale) => (
          <MField key={locale} label={t('language.' + locale)}>
            {(control) => (
              <input
                {...control}
                lang={locale}
                dir={dirOf(locale)}
                maxLength={1000}
                value={editor.translations[locale] ?? ''}
                onChange={(event) =>
                  editor.setTranslations({ ...editor.translations, [locale]: event.target.value })
                }
              />
            )}
          </MField>
        ))}
        <p className="m-muted-line">{t('labels.customHelp')}</p>
        <MButton size="sm" onClick={() => editor.add()}>
          {t('labels.add')}
        </MButton>
        {editor.error && (
          <p className="m-field-error" role="alert">
            {t('config.invalid')}
          </p>
        )}
      </div>
    </section>
  );
}

function Transfer({ editor }: { editor: Editor }) {
  const { t } = useI18n();
  return (
    <section className="m-widget" aria-labelledby="m-label-transfer">
      <header className="m-w-head">
        <h2 id="m-label-transfer">
          <Icon name="transfer" size={18} />
          {t('labels.transfer')}
        </h2>
        <MButton size="sm" onClick={editor.download}>
          {t('labels.export')}
        </MButton>
      </header>
      <div className="m-w-body">
        <label
          className="m-dropzone"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files[0];
            if (file) {
              void editor.upload(file);
            }
          }}
        >
          <input
            type="file"
            className="m-sr-only"
            accept="application/json,.json"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) {
                void editor.upload(file);
              }
              event.target.value = '';
            }}
          />
          <Icon name="upload" size={18} />
          <span>
            <strong>{t('labels.import')}</strong>
            <small>{t('labels.importLimit')}</small>
          </span>
        </label>
        <p className="m-muted-line">
          <Label name="labels.importHelp" />
        </p>
      </div>
    </section>
  );
}
