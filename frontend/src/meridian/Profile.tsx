import { useState, type ReactNode } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import type { Locale } from '../api/content';
import type { Localized, ProfileLink, ProfileSettings } from '../api/configuration';
import type { ConfigState } from '../features/configuration/ConfigPage';
import { languages } from '../features/configuration/controls';
import { useFieldIssue } from '../features/configuration/ValidationIssues';
import { usePublicConfiguration } from '../features/configuration/PublicConfiguration';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { AboutSelect } from '../pages/admin/profile/AboutSelect';
import { ProfilePreview } from '../pages/admin/profile/ProfileForm';
import { iconNames } from '../pages/admin/settings/siteBrand';
import { MConfigFrame } from './ConfigParts';
import { MButton, MField, MMediaField, MSwitch } from './parts';

const id = () => crypto.randomUUID();
const empty = (): Localized => ({ en: '', fr: '', ar: '' });

function move<T>(list: T[], from: number, to: number) {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Profile in Meridian: one language at a time, sections and a live preview. */
export function MeridianProfile({ config }: { config: ConfigState }) {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('owner.profile') }]);
  const p = config.working as ProfileSettings | undefined;
  return (
    <MConfigFrame
      config={config}
      title={t('owner.profile')}
      description={t('workspace.profileHelp')}
      saveLabel={t('meridian.saveProfile')}
    >
      {p && <ProfileBody p={p} onChange={config.edit} csrf={config.csrf} />}
    </MConfigFrame>
  );
}

export function ProfileBody({
  p,
  onChange,
  csrf,
}: {
  p: ProfileSettings;
  onChange: (value: ProfileSettings) => void;
  csrf: string;
}) {
  const { t } = useI18n();
  const { data } = usePublicConfiguration();
  const [lang, setLang] = useState<Locale>('en');
  const change = <K extends keyof ProfileSettings>(key: K, value: ProfileSettings[K]) =>
    onChange({ ...p, [key]: value });
  const loc = (value: Localized, text: string): Localized => ({ ...value, [lang]: text });
  return (
    <div className="m-grid m-profile">
      <section className="m-widget" data-size="wide" aria-labelledby="m-profile-title">
        <header className="m-w-head">
          <h2 id="m-profile-title">
            <Icon name="user" size={18} />
            {t('meridian.publicProfile')}
          </h2>
          <div className="m-seg" role="group" aria-label={t('meridian.editLanguage')}>
            {languages.map((code) => (
              <button
                key={code}
                type="button"
                className="m-seg-button"
                lang={code}
                aria-pressed={lang === code}
                onClick={() => setLang(code)}
              >
                {t('language.' + code)}
              </button>
            ))}
          </div>
        </header>
        <div className="m-w-body m-profile-body">
          <p className="m-muted-line m-profile-help">{t('validation.profileHelp')}</p>
          <Group title={t('config.profileIdentity')}>
            <div className="m-form-grid">
              <Loc
                label={t('config.name')}
                path="name"
                lang={lang}
                value={p.name}
                max={100}
                onChange={(v) => change('name', loc(p.name, v))}
              />
              <Loc
                label={t('config.sticker')}
                path="sticker"
                lang={lang}
                value={p.sticker}
                max={40}
                onChange={(v) => change('sticker', loc(p.sticker, v))}
              />
            </div>
            <Loc
              label={t('config.headline')}
              path="headline"
              lang={lang}
              value={p.headline}
              max={200}
              multiline
              onChange={(v) => change('headline', loc(p.headline, v))}
            />
            <Loc
              label={t('config.bio')}
              path="bio"
              lang={lang}
              value={p.bio}
              max={320}
              multiline
              rows={4}
              onChange={(v) => change('bio', loc(p.bio, v))}
            />
            <div className="m-form-grid">
              <MMediaField
                label={t('config.portrait')}
                purpose="portrait"
                value={p.portrait_media_id}
                csrf={csrf}
                onChange={(v) => change('portrait_media_id', v)}
              />
              <Loc
                label={t('config.portrait_alt')}
                path="portrait_alt"
                lang={lang}
                value={p.portrait_alt}
                max={200}
                onChange={(v) => change('portrait_alt', loc(p.portrait_alt, v))}
              />
            </div>
            <small className="m-field-help">{t('config.portraitHelp')}</small>
          </Group>
          <Group title={t('config.banner')}>
            <SwitchRow
              label={t('config.bannerEnabled')}
              value={p.banner_enabled}
              onChange={(v) => change('banner_enabled', v)}
            />
            <div className="m-form-grid">
              <MMediaField
                label={t('config.banner')}
                purpose="banner"
                value={p.banner_media_id}
                csrf={csrf}
                onChange={(v) => change('banner_media_id', v)}
              />
              <Loc
                label={t('config.banner_alt')}
                path="banner_alt"
                lang={lang}
                value={p.banner_alt}
                max={200}
                onChange={(v) => change('banner_alt', loc(p.banner_alt, v))}
              />
            </div>
            <div className="m-form-grid">
              {(['banner_x', 'banner_y'] as const).map((key) => (
                <MField key={key} label={t('config.' + key)} counter={`${p[key]}%`}>
                  {(control) => (
                    <input
                      {...control}
                      type="range"
                      data-config-path={key}
                      min={0}
                      max={100}
                      value={p[key]}
                      onChange={(event) => change(key, Number(event.target.value))}
                    />
                  )}
                </MField>
              ))}
            </div>
          </Group>
          <Group title={t('config.now')}>
            <MField label={t('config.updatedMonth')}>
              {(control) => (
                <input
                  {...control}
                  type="month"
                  data-config-path="updated_month"
                  value={p.updated_month}
                  onChange={(event) => change('updated_month', event.target.value)}
                />
              )}
            </MField>
            {p.now.map((row, index) => (
              <Row
                key={row.id}
                title={t('config.row', { n: index + 1 })}
                index={index}
                total={p.now.length}
                onMove={(to) => change('now', move(p.now, index, to))}
                onRemove={() =>
                  change(
                    'now',
                    p.now.filter((item) => item.id !== row.id),
                  )
                }
              >
                <div className="m-form-grid">
                  <Loc
                    label={t('config.rowLabel')}
                    path={`now.${index}.label`}
                    lang={lang}
                    value={row.label}
                    max={80}
                    onChange={(v) =>
                      change(
                        'now',
                        p.now.map((item) =>
                          item.id === row.id ? { ...item, label: loc(item.label, v) } : item,
                        ),
                      )
                    }
                  />
                  <Loc
                    label={t('config.rowText')}
                    path={`now.${index}.text`}
                    lang={lang}
                    value={row.text}
                    max={160}
                    onChange={(v) =>
                      change(
                        'now',
                        p.now.map((item) =>
                          item.id === row.id ? { ...item, text: loc(item.text, v) } : item,
                        ),
                      )
                    }
                  />
                </div>
              </Row>
            ))}
            <MButton
              size="sm"
              icon="plus"
              disabled={p.now.length >= 3}
              onClick={() => change('now', [...p.now, { id: id(), label: empty(), text: empty() }])}
            >
              {t('config.addRow')}
            </MButton>
          </Group>
          <Group title={t('config.links')}>
            <SwitchRow
              label={t('config.mainAction')}
              help={t('config.mainActionHelp')}
              value={!!p.main_action}
              onChange={(on) =>
                change(
                  'main_action',
                  on ? { id: id(), label: empty(), url: '', icon: '', visible: true } : null,
                )
              }
            />
            {p.main_action && (
              <Row title={t('config.mainAction')}>
                <LinkFields
                  link={p.main_action}
                  path="main_action"
                  lang={lang}
                  onChange={(v) => change('main_action', v)}
                />
              </Row>
            )}
            {p.links.map((link, index) => (
              <Row
                key={link.id}
                title={t('config.row', { n: index + 1 })}
                index={index}
                total={p.links.length}
                onMove={(to) => change('links', move(p.links, index, to))}
                onRemove={() =>
                  change(
                    'links',
                    p.links.filter((item) => item.id !== link.id),
                  )
                }
                extra={
                  <MButton
                    size="sm"
                    tone="quiet"
                    onClick={() =>
                      onChange({
                        ...p,
                        main_action: link,
                        links: p.links.flatMap((item) =>
                          item.id === link.id ? (p.main_action ? [p.main_action] : []) : [item],
                        ),
                      })
                    }
                  >
                    {t('config.useMainAction')}
                  </MButton>
                }
              >
                <LinkFields
                  link={link}
                  path={'links.' + index}
                  lang={lang}
                  onChange={(v) =>
                    change(
                      'links',
                      p.links.map((item) => (item.id === link.id ? v : item)),
                    )
                  }
                />
              </Row>
            ))}
            <MButton
              size="sm"
              icon="plus"
              disabled={p.links.length >= 10}
              onClick={() =>
                change('links', [
                  ...p.links,
                  { id: id(), label: empty(), url: '', icon: '', visible: true },
                ])
              }
            >
              {t('config.addLink')}
            </MButton>
          </Group>
          <Group title={t('config.experience')}>
            {p.experience.map((item, index) => {
              const set = (next: typeof item) =>
                change(
                  'experience',
                  p.experience.map((x) => (x.id === item.id ? next : x)),
                );
              return (
                <Row
                  key={item.id}
                  title={t('config.row', { n: index + 1 })}
                  index={index}
                  total={p.experience.length}
                  onMove={(to) => change('experience', move(p.experience, index, to))}
                  onRemove={() =>
                    change(
                      'experience',
                      p.experience.filter((x) => x.id !== item.id),
                    )
                  }
                >
                  <div className="m-form-grid">
                    {(['role', 'organization'] as const).map((key) => (
                      <Loc
                        key={key}
                        label={t('config.' + key)}
                        path={`experience.${index}.${key}`}
                        lang={lang}
                        value={item[key]}
                        max={120}
                        onChange={(v) => set({ ...item, [key]: loc(item[key], v) })}
                      />
                    ))}
                  </div>
                  <Loc
                    label={t('config.description')}
                    path={`experience.${index}.description`}
                    lang={lang}
                    value={item.description}
                    max={500}
                    multiline
                    onChange={(v) => set({ ...item, description: loc(item.description, v) })}
                  />
                  <div className="m-form-grid">
                    <MField label={t('config.start')}>
                      {(control) => (
                        <input
                          {...control}
                          type="month"
                          data-config-path={`experience.${index}.start`}
                          value={item.start}
                          onChange={(event) => set({ ...item, start: event.target.value })}
                        />
                      )}
                    </MField>
                    {!item.current && (
                      <MField label={t('config.end')}>
                        {(control) => (
                          <input
                            {...control}
                            type="month"
                            data-config-path={`experience.${index}.end`}
                            value={item.end}
                            onChange={(event) => set({ ...item, end: event.target.value })}
                          />
                        )}
                      </MField>
                    )}
                  </div>
                  <SwitchRow
                    label={t('config.current')}
                    value={item.current}
                    onChange={(on) => set({ ...item, current: on, end: on ? '' : item.end })}
                  />
                  <MField label={t('config.experienceUrl')}>
                    {(control) => (
                      <input
                        {...control}
                        dir="ltr"
                        maxLength={2048}
                        data-config-path={`experience.${index}.url`}
                        value={item.url}
                        onChange={(event) => set({ ...item, url: event.target.value })}
                      />
                    )}
                  </MField>
                </Row>
              );
            })}
            <MButton
              size="sm"
              icon="plus"
              disabled={p.experience.length >= 20}
              onClick={() =>
                change('experience', [
                  ...p.experience,
                  {
                    id: id(),
                    role: empty(),
                    organization: empty(),
                    description: empty(),
                    start: '',
                    end: '',
                    current: true,
                    url: '',
                  },
                ])
              }
            >
              {t('config.addExperience')}
            </MButton>
          </Group>
          <Group title={t('config.contact')}>
            <div className="m-form-grid">
              <MField label={t('config.publicEmail')}>
                {(control) => (
                  <input
                    {...control}
                    type="email"
                    dir="ltr"
                    maxLength={254}
                    data-config-path="public_email"
                    value={p.public_email}
                    onChange={(event) => change('public_email', event.target.value)}
                  />
                )}
              </MField>
              <Loc
                label={t('config.location')}
                path="location"
                lang={lang}
                value={p.location}
                max={120}
                onChange={(v) => change('location', loc(p.location, v))}
              />
              <Loc
                label={t('config.copyright')}
                path="copyright"
                lang={lang}
                value={p.copyright}
                max={100}
                onChange={(v) => change('copyright', loc(p.copyright, v))}
              />
              <Loc
                label={t('config.footer')}
                path="footer"
                lang={lang}
                value={p.footer}
                max={200}
                onChange={(v) => change('footer', loc(p.footer, v))}
              />
            </div>
            <div data-config-path="about_key" className="m-about">
              <AboutSelect value={p.about_key} onChange={(v) => change('about_key', v)} />
            </div>
            <small className="m-field-help">{t('config.aboutHelp')}</small>
          </Group>
          <Group title={t('config.sections')}>
            {(['show_now', 'show_writing', 'show_learning'] as const).map((key) => (
              <SwitchRow
                key={key}
                label={t('config.' + key)}
                value={p[key]}
                onChange={(v) => change(key, v)}
              />
            ))}
            <div className="m-form-grid">
              {(['writing_limit', 'learning_limit'] as const).map((key) => (
                <MField key={key} label={t('config.' + key)}>
                  {(control) => (
                    <input
                      {...control}
                      type="number"
                      min={1}
                      max={20}
                      data-config-path={key}
                      value={p[key]}
                      onChange={(event) => change(key, Number(event.target.value))}
                    />
                  )}
                </MField>
              ))}
            </div>
          </Group>
        </div>
      </section>
      <section
        className="m-widget m-profile-preview"
        data-size="narrow"
        aria-labelledby="m-profile-preview"
      >
        <header className="m-w-head">
          <h2 id="m-profile-preview">
            <Icon name="eye" size={18} />
            {t('config.livePreview')}
          </h2>
        </header>
        <div className="m-w-body">
          <ProfilePreview value={p} locale={lang} monogram={data?.site.monogram} />
        </div>
      </section>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="m-group">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function Loc({
  label,
  path,
  lang,
  value,
  max,
  multiline,
  rows = 2,
  onChange,
}: {
  label: string;
  path: string;
  lang: Locale;
  value: Localized;
  max: number;
  multiline?: boolean;
  rows?: number;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const issue = useFieldIssue(path + '.' + lang);
  const text = value[lang] ?? '';
  return (
    <MField
      label={label + ' · ' + t('language.' + lang)}
      counter={`${text.length}/${max}`}
      over={text.length > max}
    >
      {(control) =>
        multiline ? (
          <textarea
            {...control}
            {...issue}
            lang={lang}
            dir="auto"
            rows={rows}
            maxLength={max}
            value={text}
            onChange={(event) => onChange(event.target.value)}
          />
        ) : (
          <input
            {...control}
            {...issue}
            lang={lang}
            dir="auto"
            maxLength={max}
            value={text}
            onChange={(event) => onChange(event.target.value)}
          />
        )
      }
    </MField>
  );
}

function SwitchRow({
  label,
  help,
  value,
  onChange,
}: {
  label: string;
  help?: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="m-switch-row">
      <div>
        <strong>{label}</strong>
        {help && <small>{help}</small>}
      </div>
      <MSwitch checked={value} label={label} onChange={onChange} />
    </div>
  );
}

function Row({
  title,
  index,
  total,
  onMove,
  onRemove,
  extra,
  children,
}: {
  title: string;
  index?: number;
  total?: number;
  onMove?: (to: number) => void;
  onRemove?: () => void;
  extra?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div className="m-row-card">
      <div className="m-row-card-head">
        <strong>{title}</strong>
        <span className="m-tree-moves">
          {extra}
          {onMove && index !== undefined && total !== undefined && (
            <>
              <button
                type="button"
                className="m-icon-btn"
                disabled={index === 0}
                aria-label={t('config.moveItemUp', { item: title })}
                onClick={() => onMove(index - 1)}
              >
                <Icon name="arrowUp" size={16} />
              </button>
              <button
                type="button"
                className="m-icon-btn"
                disabled={index === total - 1}
                aria-label={t('config.moveItemDown', { item: title })}
                onClick={() => onMove(index + 1)}
              >
                <Icon name="arrowDown" size={16} />
              </button>
            </>
          )}
          {onRemove && (
            <button
              type="button"
              className="m-icon-btn"
              aria-label={t('config.remove') + ' · ' + title}
              onClick={onRemove}
            >
              ×
            </button>
          )}
        </span>
      </div>
      {children}
    </div>
  );
}

function LinkFields({
  link,
  path,
  lang,
  onChange,
}: {
  link: ProfileLink;
  path: string;
  lang: Locale;
  onChange: (link: ProfileLink) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <div className="m-form-grid">
        <Loc
          label={t('config.linkLabel')}
          path={path + '.label'}
          lang={lang}
          value={link.label}
          max={80}
          onChange={(v) => onChange({ ...link, label: { ...link.label, [lang]: v } })}
        />
        <MField label={t('config.url')}>
          {(control) => (
            <input
              {...control}
              dir="ltr"
              maxLength={2048}
              data-config-path={path + '.url'}
              value={link.url}
              onChange={(event) => onChange({ ...link, url: event.target.value })}
            />
          )}
        </MField>
        <MField label={t('config.icon')}>
          {(control) => (
            <select
              {...control}
              value={link.icon}
              onChange={(event) => onChange({ ...link, icon: event.target.value })}
            >
              <option value="">{t('config.none')}</option>
              {iconNames.map((name) => (
                <option key={name} value={name}>
                  {t('icon.' + name)}
                </option>
              ))}
            </select>
          )}
        </MField>
      </div>
      <SwitchRow
        label={t('config.visible')}
        value={link.visible}
        onChange={(visible) => onChange({ ...link, visible })}
      />
    </>
  );
}
