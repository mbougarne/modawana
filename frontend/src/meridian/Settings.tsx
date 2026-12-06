import { useEffect, useState, type ReactNode } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { isLocale, localeCodes, publicLocaleDefaults } from '../../../ui/src/i18n/locales';
import { brandChecks } from '../../../ui/src/theme/brand';
import { brandPresets } from '../../../ui/src/tokens/tokens';
import type { ConfigDocument, SiteSettings } from '../api/configuration';
import type { ConfigState } from '../features/configuration/ConfigPage';
import { useFieldIssue } from '../features/configuration/ValidationIssues';
import { call } from '../features/auth/api';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { HomePageField, defaultHeader } from '../pages/admin/settings/MenuSettings';
import { MConfigFrame } from './ConfigParts';
import { MButton, MChip, MField, MMediaField } from './parts';

type Key = keyof SiteSettings;
const sections: { id: string; icon: IconName; title: string; help: string; keys: Key[] }[] = [
  {
    id: 'brand',
    icon: 'palette',
    title: 'meridian.set.brand',
    help: 'meridian.set.brandHelp',
    keys: [
      'logo_mode',
      'wordmark',
      'monogram',
      'logo_media_id',
      'favicon_media_id',
      'primary',
      'secondary',
    ],
  },
  {
    id: 'languages',
    icon: 'translate',
    title: 'config.publicLanguages',
    help: 'config.publicLanguagesHelp',
    keys: ['public_locales', 'public_default_locale'],
  },
  {
    id: 'home',
    icon: 'home',
    title: 'meridian.set.home',
    help: 'meridian.set.homeHelp',
    keys: ['front_pages', 'empty_sections'],
  },
  {
    id: 'redirects',
    icon: 'transfer',
    title: 'seo.redirects',
    help: 'seo.redirectHelp',
    keys: ['redirects'],
  },
  {
    id: 'history',
    icon: 'layout',
    title: 'config.history',
    help: 'meridian.set.historyHelp',
    keys: [],
  },
];

/** Settings in Meridian: a section index, sections and a save bar. */
export function MeridianSettings({ config }: { config: ConfigState }) {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('owner.settings') }]);
  const value = config.working as SiteSettings | undefined;
  const saved = config.base?.snapshot as SiteSettings | undefined;
  const changed =
    value && saved
      ? sections.filter((section) =>
          section.keys.some((key) => JSON.stringify(value[key]) !== JSON.stringify(saved[key])),
        )
      : [];
  const [current, setCurrent] = useState(sections[0].id);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        const shown = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (shown) {
          setCurrent(shown.target.id.replace('set-', ''));
        }
      },
      { rootMargin: '-80px 0px -60% 0px' },
    );
    for (const section of sections) {
      const element = document.getElementById('set-' + section.id);
      if (element) {
        observer.observe(element);
      }
    }
    return () => observer.disconnect();
  }, [!!value]);
  const change = (next: Partial<SiteSettings>) => value && config.edit({ ...value, ...next });
  return (
    <MConfigFrame
      config={config}
      title={t('owner.settings')}
      description={t('workspace.settingsHelp')}
      saveLabel={t('config.save')}
      bar={
        changed.length
          ? t('config.unsavedIn', {
              sections: changed.map((section) => t(section.title)).join(', '),
            })
          : t('config.unsaved')
      }
    >
      {value && (
        <div className="m-settings">
          <nav className="m-set-nav" aria-label={t('config.settingsSections')}>
            {sections.map((section) => (
              <a
                key={section.id}
                href={'#set-' + section.id}
                aria-current={current === section.id ? 'true' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  const target = document.getElementById('set-' + section.id);
                  target?.scrollIntoView({ block: 'start' });
                  target?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
                  setCurrent(section.id);
                }}
              >
                <Icon name={section.icon} size={16} />
                <span>{t(section.title)}</span>
                {changed.some((item) => item.id === section.id) && (
                  <i className="m-dirty-dot" title={t('config.unsaved')}>
                    <span className="m-sr-only">{t('config.unsaved')}</span>
                  </i>
                )}
              </a>
            ))}
          </nav>
          <div className="m-set-main">
            <Section id="brand">
              <Brand value={value} change={change} csrf={config.csrf} />
            </Section>
            <Section id="languages">
              <Languages value={value} change={change} />
            </Section>
            <Section id="home">
              <Home value={value} change={change} />
            </Section>
            <Section id="redirects">
              <Redirects value={value} change={change} />
            </Section>
            <Section id="history">
              <History config={config} />
            </Section>
          </div>
        </div>
      )}
    </MConfigFrame>
  );
}

function Section({ id, children }: { id: string; children: ReactNode }) {
  const { t } = useI18n();
  const section = sections.find((item) => item.id === id)!;
  return (
    <section className="m-set-sec" id={'set-' + id} aria-labelledby={'set-' + id + '-title'}>
      <header>
        <h2 id={'set-' + id + '-title'} tabIndex={-1}>
          {t(section.title)}
        </h2>
        <p>{t(section.help)}</p>
      </header>
      <div className="m-set-body">{children}</div>
    </section>
  );
}

type Change = (next: Partial<SiteSettings>) => void;

function Brand({ value, change, csrf }: { value: SiteSettings; change: Change; csrf: string }) {
  const { t } = useI18n();
  const wordmark = useFieldIssue('wordmark');
  const monogram = useFieldIssue('monogram');
  let checks: ReturnType<typeof brandChecks> | undefined;
  try {
    checks = brandChecks(value.primary, value.secondary);
  } catch {
    // Invalid colours are explained by validation.
  }
  return (
    <>
      <div className="m-field">
        <span className="m-field-label" id="m-logo-mode">
          {t('config.logoMode')}
        </span>
        <div
          className="m-seg"
          role="group"
          aria-labelledby="m-logo-mode"
          data-config-path="logo_mode"
        >
          {(['wordmark', 'monogram', 'image'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              className="m-seg-button"
              aria-pressed={value.logo_mode === mode}
              onClick={() => change({ logo_mode: mode })}
            >
              {t('config.' + mode)}
            </button>
          ))}
        </div>
      </div>
      <div className="m-form-grid">
        <MField label={t('config.wordmark')} counter={`${value.wordmark.length}/80`}>
          {(control) => (
            <input
              {...control}
              {...wordmark}
              dir="auto"
              maxLength={80}
              value={value.wordmark}
              onChange={(event) => change({ wordmark: event.target.value })}
            />
          )}
        </MField>
        <MField label={t('config.monogram')}>
          {(control) => (
            <input
              {...control}
              {...monogram}
              dir="auto"
              maxLength={64}
              value={value.monogram}
              onChange={(event) => change({ monogram: event.target.value })}
            />
          )}
        </MField>
      </div>
      <div className="m-form-grid m-media-pair">
        <MMediaField
          label={t('config.logo')}
          purpose="logo"
          value={value.logo_media_id}
          csrf={csrf}
          onChange={(logo_media_id) => change({ logo_media_id })}
        />
        <MMediaField
          label={t('config.favicon')}
          purpose="favicon"
          value={value.favicon_media_id}
          csrf={csrf}
          onChange={(favicon_media_id) => change({ favicon_media_id })}
        />
      </div>
      <div className="m-form-grid">
        {(['primary', 'secondary'] as const).map((role) => (
          <Colour
            key={role}
            role={role}
            value={value[role]}
            onChange={(colour) => change({ [role]: colour })}
          />
        ))}
      </div>
      {checks && (
        <>
          <ul className="m-contrast-list" id="contrast">
            {checks.map((check) => (
              <li key={check.theme + check.check}>
                <span>
                  {t('config.' + check.theme)} · {t('contrast.' + check.check)}
                </span>
                <bdi>{check.ratio.toFixed(2)}:1</bdi>
                <MChip tone={check.pass ? 'ok' : 'warn'}>
                  {t(check.pass ? 'config.pass' : 'meridian.adjusted')}
                </MChip>
              </li>
            ))}
          </ul>
          <p className="m-muted-line">{t('config.adjusted')}</p>
        </>
      )}
    </>
  );
}

function Colour({
  role,
  value,
  onChange,
}: {
  role: 'primary' | 'secondary';
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const valid = /^#[0-9a-f]{6}$/i.test(value);
  const name = t('config.' + role);
  const presets = brandPresets[role];
  return (
    <div className="m-field">
      <span className="m-field-label">{name}</span>
      <span className="m-color-input">
        <input
          type="color"
          aria-label={name}
          value={valid ? value : presets[0].value}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
        />
        <input
          type="text"
          data-config-path={role}
          aria-label={t('colour.hex', { name })}
          aria-invalid={!valid}
          dir="ltr"
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          value={value}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
        />
      </span>
      <span className="m-swatches" role="group" aria-label={t('colour.presets', { name })}>
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={`m-swatch brand-preset-${role}-${preset.id}`}
            aria-label={t('colour.preset', {
              name: t('colourName.' + preset.id),
              hex: preset.value,
            })}
            title={t('colourName.' + preset.id)}
            aria-pressed={value.toUpperCase() === preset.value}
            onClick={() => onChange(preset.value)}
          />
        ))}
      </span>
      {!valid && (
        <small className="m-field-error" role="alert">
          {t('colour.invalid')}
        </small>
      )}
    </div>
  );
}

function Languages({ value, change }: { value: SiteSettings; change: Change }) {
  const { t } = useI18n();
  const locales = value.public_locales ?? publicLocaleDefaults;
  const issue = useFieldIssue('public_locales');
  const defaultIssue = useFieldIssue('public_default_locale');
  const visible = localeCodes.filter((code) => locales.includes(code));
  return (
    <>
      <div className="m-field">
        <span className="m-field-label" id="m-public-locales">
          {t('config.publicLanguages')}
        </span>
        <div className="m-chip-checks" role="group" aria-labelledby="m-public-locales" {...issue}>
          {localeCodes.map((code) => {
            const on = locales.includes(code);
            return (
              <label className="m-check-chip" key={code}>
                <input
                  type="checkbox"
                  checked={on}
                  disabled={on && locales.length === 1}
                  onChange={() => {
                    const next = localeCodes.filter((choice) =>
                      choice === code ? !on : locales.includes(choice),
                    );
                    change({
                      public_locales: next,
                      public_default_locale:
                        value.public_default_locale && next.includes(value.public_default_locale)
                          ? value.public_default_locale
                          : undefined,
                    });
                  }}
                />
                <span lang={code}>{t('language.' + code)}</span>
              </label>
            );
          })}
        </div>
      </div>
      <MField label={t('config.choosePublicDefault')}>
        {(control) => (
          <select
            {...control}
            {...defaultIssue}
            value={value.public_default_locale ?? visible[0]}
            onChange={(event) => {
              if (isLocale(event.target.value)) {
                change({ public_default_locale: event.target.value });
              }
            }}
          >
            {visible.map((code) => (
              <option key={code} value={code}>
                {t('language.' + code)}
              </option>
            ))}
          </select>
        )}
      </MField>
    </>
  );
}

function Home({ value, change }: { value: SiteSettings; change: Change }) {
  const { t } = useI18n();
  const sectionsShown = value.empty_sections ?? [];
  const issue = useFieldIssue('empty_sections');
  return (
    <>
      <div className="m-field">
        <span className="m-field-label">{t('config.frontPages')}</span>
        <small className="m-field-help">{t('config.frontPagesHelp')}</small>
        <div className="m-form-grid">
          {localeCodes.map((code) => (
            <HomePageField
              key={code}
              value={value.front_pages?.[code] ?? ''}
              locale={code}
              visible={(value.public_locales ?? publicLocaleDefaults).includes(code)}
              onChange={(key) => {
                const front_pages = { ...value.front_pages };
                if (key) {
                  front_pages[code] = key;
                } else {
                  delete front_pages[code];
                }
                change({ front_pages });
              }}
            />
          ))}
        </div>
      </div>
      <div className="m-field" {...issue}>
        <span className="m-field-label">{t('config.emptySections')}</span>
        <small className="m-field-help">{t('config.emptySectionsHelp')}</small>
        <div className="m-chip-checks">
          {defaultHeader.map((section) => (
            <label className="m-check-chip" key={section}>
              <input
                type="checkbox"
                checked={sectionsShown.includes(section)}
                onChange={(event) =>
                  change({
                    empty_sections: event.target.checked
                      ? [...sectionsShown, section]
                      : sectionsShown.filter((name) => name !== section),
                  })
                }
              />
              {t('slot.' + section)}
            </label>
          ))}
        </div>
      </div>
    </>
  );
}

function Redirects({ value, change }: { value: SiteSettings; change: Change }) {
  const { t } = useI18n();
  const rules = value.redirects ?? [];
  const issue = useFieldIssue('redirects');
  const set = (index: number, key: 'from' | 'to', text: string) =>
    change({
      redirects: rules.map((rule, position) =>
        position === index ? { ...rule, [key]: text } : rule,
      ),
    });
  return (
    <div {...issue}>
      {rules.length > 0 && (
        <div className="m-table-wrap m-redirects">
          <table className="m-table">
            <thead>
              <tr>
                <th>{t('seo.from')}</th>
                <th>{t('seo.to')}</th>
                <th>
                  <span className="m-sr-only">{t('config.remove')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rules.map((rule, index) => (
                <tr key={index}>
                  {(['from', 'to'] as const).map((key) => (
                    <td key={key}>
                      <input
                        className="m-inline-input m-mono"
                        aria-label={t('seo.' + key) + ' · ' + (index + 1)}
                        data-config-path={`redirects.${index}.${key}`}
                        dir="ltr"
                        maxLength={512}
                        value={rule[key]}
                        onChange={(event) => set(index, key, event.target.value)}
                      />
                    </td>
                  ))}
                  <td>
                    <button
                      type="button"
                      className="m-icon-btn"
                      aria-label={t('meridian.removeRedirect', { from: rule.from || index + 1 })}
                      onClick={() =>
                        change({ redirects: rules.filter((_, position) => position !== index) })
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
      )}
      <div className="m-card-foot">
        <MButton
          size="sm"
          icon="plus"
          disabled={rules.length >= 100}
          onClick={() => change({ redirects: [...rules, { from: '', to: '' }] })}
        >
          {t('seo.addRedirect')}
        </MButton>
        <span className="m-muted-line">{t('meridian.redirectCount', { n: rules.length })}</span>
      </div>
    </div>
  );
}

function History({ config }: { config: ConfigState }) {
  const { t, date } = useI18n();
  const { history, nextHistory, run, busy, uploads, base, csrf, kind } = config;
  return (
    <>
      {history.length ? (
        <ul className="m-list m-list-compact">
          {history.map((item, index) => (
            <li key={item.revision_id}>
              <span className="m-ico" data-tone={index === 0 ? 'accent' : undefined}>
                <Icon name="layout" size={16} />
              </span>
              <div>
                <strong>
                  <time dateTime={item.created_at}>
                    {date(item.created_at, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: 'numeric',
                      minute: 'numeric',
                    })}
                  </time>
                </strong>
                <small>
                  <bdi dir="ltr">{item.revision_id}</bdi>
                </small>
              </div>
              <MButton
                size="sm"
                onClick={() =>
                  void run(async () => {
                    const document = await call<ConfigDocument>(
                      '/' + kind + '/restore',
                      'POST',
                      { expected_version: base!.version, revision_id: item.revision_id },
                      csrf,
                    );
                    config.edit(document.snapshot);
                  })
                }
              >
                {t('config.restore')}
              </MButton>
            </li>
          ))}
        </ul>
      ) : (
        <MButton size="sm" onClick={() => void run(() => config.showHistory())}>
          {t('config.loadHistory')}
        </MButton>
      )}
      <div className="m-row-actions m-history-actions">
        {nextHistory && (
          <MButton
            size="sm"
            tone="quiet"
            onClick={() => void run(() => config.showHistory(nextHistory))}
          >
            {t('config.more')}
          </MButton>
        )}
        <MButton
          size="sm"
          disabled={busy || uploads > 0}
          onClick={() =>
            void run(async () => {
              const document = await call<ConfigDocument>('/' + kind + '/defaults');
              config.edit(document.snapshot);
            })
          }
        >
          {t('config.resetAll')}
        </MButton>
      </div>
      <p className="m-muted-line">{t('meridian.revisionsHelp')}</p>
    </>
  );
}
