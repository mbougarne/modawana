import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { useTheme, type ThemeChoice } from '../../../ui/src/theme/ThemeProvider';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { adminThemes, useOwnerAppearanceContext } from '../features/owner/OwnerAppearance';
import { ownerPageIcon } from '../features/owner/OwnerWorkspace';
import type { LayoutEditor } from '../features/owner/DashboardScreens';
import {
  dashboardGroups,
  type DashboardChoice,
  type DashboardItem,
} from '../features/owner/DashboardLayout';
import { MButton, MField, MSwitch } from './parts';
import { isSettingsArea } from './SettingsTabs';

const modes: ThemeChoice[] = ['light', 'dark', 'system'];

/** Dashboard layout in Meridian: navigation and widgets beside the appearance choices. */
export function MeridianLayout({ editor }: { editor: LayoutEditor }) {
  const { t } = useI18n();
  useMeridianCrumbs([{ label: t('owner.layout') }]);
  const { scope, layout, draft, saving, notice, navigation, widgets } = editor;
  return (
    <div className="m-layout">
      <div className="m-page-head">
        <div>
          <h1>{t('owner.layout')}</h1>
          <p>{t('ownerLayout.help')}</p>
        </div>
        <div className="m-quick">
          <div className="m-seg" role="group" aria-label={t('ownerLayout.scope')}>
            {(['personal', 'site'] as const).map((value) => (
              <button
                key={value}
                type="button"
                className="m-seg-button"
                aria-pressed={scope === value}
                onClick={() => editor.changeScope(value)}
              >
                {t('ownerLayout.' + value)}
              </button>
            ))}
          </div>
          <MButton
            tone="quiet"
            disabled={saving || (scope === 'site' && !editor.record.layout)}
            onClick={() => void editor.save(true)}
          >
            {t('ownerLayout.reset')}
          </MButton>
          <MButton
            tone="primary"
            icon="check"
            disabled={saving || !draft}
            onClick={() => void editor.save()}
          >
            {t('ownerLayout.save')}
          </MButton>
        </div>
      </div>
      {notice && (
        <p
          className="m-notice"
          data-tone={notice === 'ownerLayout.failed' ? 'bad' : 'ok'}
          role="status"
        >
          {t(notice)}
        </p>
      )}
      <div className="m-grid">
        <div className="m-layout-lists">
          {(['navigation', 'widgets'] as const).map((kind) => (
            <section key={kind} className="m-widget" aria-labelledby={'m-layout-' + kind}>
              <header className="m-w-head">
                <h2 id={'m-layout-' + kind}>
                  <Icon name={kind === 'navigation' ? 'menu' : 'layout'} size={18} />
                  {t('ownerLayout.' + kind)}
                </h2>
              </header>
              <fieldset className="m-w-body m-fieldset" disabled={saving}>
                <Items
                  entries={kind === 'navigation' ? navigation : widgets}
                  label={(choice) => editor.choiceLabel(choice, kind)}
                  navigation={kind === 'navigation'}
                  home={kind === 'navigation' ? layout.home : undefined}
                  onChange={(items) => editor.setDraft({ ...layout, [kind]: items })}
                />
              </fieldset>
            </section>
          ))}
        </div>
        <Appearance editor={editor} />
      </div>
    </div>
  );
}

function Items({
  entries,
  label,
  navigation,
  home,
  onChange,
}: {
  entries: { target: DashboardChoice; item: DashboardItem }[];
  label: (choice: DashboardChoice) => string;
  navigation: boolean;
  home?: string;
  onChange: (items: DashboardItem[]) => void;
}) {
  const { t, locale } = useI18n();
  // Screens grouped under Settings are not in the Meridian sidebar, so they are not listed.
  const shown = entries
    .map((entry, index) => ({ ...entry, index }))
    .filter(({ target }) => !navigation || target.id === 'settings' || !isSettingsArea(target.id));
  return (
    <ul className="m-tree" role="list">
      {shown.map(({ target, item, index }, position) => {
        const name = label(target);
        const update = (next: DashboardItem) =>
          onChange(entries.map((entry, i) => (i === index ? next : entry.item)));
        const move = (offset: number) => {
          const other = shown[position + offset].index;
          const items = entries.map((entry) => entry.item);
          [items[index], items[other]] = [items[other], items[index]];
          onChange(items);
        };
        return (
          <li
            key={item.id}
            className="m-tree-item m-layout-item"
            data-hidden={item.hidden || undefined}
          >
            <span className="m-tree-grip" aria-hidden="true">
              <Icon name="grip" size={16} />
            </span>
            <span className="m-layout-icon" aria-hidden="true">
              <Icon
                name={
                  navigation
                    ? ownerPageIcon(target.id)
                    : target.id === 'plugins'
                      ? 'plug'
                      : 'layout'
                }
                size={16}
              />
            </span>
            <div className="m-layout-name">
              <strong dir="auto">{name}</strong>
              {navigation && (
                <small>{t('ownerLayout.group.' + (item.group || groupOf(target.id)))}</small>
              )}
            </div>
            <input
              className="m-layout-rename"
              dir="auto"
              maxLength={60}
              placeholder={name}
              aria-label={t('meridian.renameItem', { name })}
              value={item.rename?.[locale] ?? ''}
              onChange={(event) => {
                const rename = { ...item.rename };
                if (event.target.value.trim()) {
                  rename[locale] = event.target.value;
                } else {
                  delete rename[locale];
                }
                update({ ...item, rename });
              }}
            />
            {navigation && (
              <select
                className="m-layout-group"
                aria-label={t('meridian.groupOf', { name })}
                value={item.group ?? ''}
                onChange={(event) => update({ ...item, group: event.target.value })}
              >
                <option value="">{t('ownerLayout.default')}</option>
                {dashboardGroups.map((group) => (
                  <option key={group} value={group}>
                    {t('ownerLayout.group.' + group)}
                  </option>
                ))}
              </select>
            )}
            <span className="m-tree-moves">
              <button
                type="button"
                className="m-icon-btn"
                disabled={position === 0}
                aria-label={t('ownerLayout.up', { name })}
                onClick={() => move(-1)}
              >
                <Icon name="arrowUp" size={16} />
              </button>
              <button
                type="button"
                className="m-icon-btn"
                disabled={position === shown.length - 1}
                aria-label={t('ownerLayout.down', { name })}
                onClick={() => move(1)}
              >
                <Icon name="arrowDown" size={16} />
              </button>
            </span>
            <MSwitch
              checked={!item.hidden}
              disabled={item.id === home}
              label={t('meridian.showItem', { name })}
              onChange={(shown) => update({ ...item, hidden: !shown })}
            />
          </li>
        );
      })}
    </ul>
  );
}

const groups: Record<string, string> = {
  posts: 'content',
  pages: 'content',
  collections: 'content',
  taxonomy: 'content',
  media: 'content',
  themes: 'site',
  menus: 'site',
  settings: 'site',
  profile: 'site',
  labels: 'site',
};

function groupOf(id: string) {
  return groups[id] ?? 'operations';
}

function Appearance({ editor }: { editor: LayoutEditor }) {
  const { t } = useI18n();
  const appearance = useOwnerAppearanceContext();
  const { choice, setChoice } = useTheme();
  const [presetName, setPresetName] = useState('');
  const { layout, navigation, saving } = editor;
  const name = presetName.trim();
  return (
    <section className="m-widget" data-size="narrow" aria-labelledby="m-layout-appearance">
      <header className="m-w-head">
        <h2 id="m-layout-appearance">
          <Icon name="settings" size={18} />
          {t('ownerAppearance.title')}
        </h2>
      </header>
      <div className="m-w-body m-layout-appearance">
        <div className="m-field">
          <span className="m-field-label" id="m-layout-theme">
            {t('ownerAppearance.theme')}
          </span>
          <div className="m-theme-picks" role="radiogroup" aria-labelledby="m-layout-theme">
            {[...adminThemes].reverse().map((theme) => (
              <button
                key={theme}
                type="button"
                role="radio"
                className="m-theme-pick"
                aria-checked={appearance.theme === theme}
                onClick={() => appearance.selectTheme(theme)}
              >
                <span className="m-mini" data-mini={theme} aria-hidden="true">
                  <i />
                  <b />
                  <b />
                  <b />
                </span>
                <span>
                  <strong>{t('ownerAppearance.' + theme)}</strong>
                  <small>{t('meridian.themeNote.' + theme)}</small>
                </span>
              </button>
            ))}
          </div>
        </div>
        <div className="m-field">
          <span className="m-field-label" id="m-layout-mode">
            {t('meridian.colourMode')}
          </span>
          <div className="m-seg m-seg-full" role="radiogroup" aria-labelledby="m-layout-mode">
            {modes.map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                className="m-seg-button"
                aria-checked={choice === mode}
                onClick={() => setChoice(mode)}
              >
                {t(mode === 'system' ? 'meridian.modeSystem' : 'ownerAppearance.' + mode)}
              </button>
            ))}
          </div>
        </div>
        <fieldset className="m-fieldset m-layout-saved" disabled={saving}>
          <div className="m-field">
            <span className="m-field-label" id="m-layout-density">
              {t('ownerLayout.density')}
            </span>
            <div className="m-seg m-seg-full" role="radiogroup" aria-labelledby="m-layout-density">
              {(['comfortable', 'compact'] as const).map((density) => (
                <button
                  key={density}
                  type="button"
                  role="radio"
                  className="m-seg-button"
                  aria-checked={(layout.appearance.density || 'comfortable') === density}
                  onClick={() => editor.changeAppearance({ ...layout.appearance, density })}
                >
                  {t('ownerLayout.' + density)}
                </button>
              ))}
            </div>
          </div>
          <MField label={t('ownerLayout.savedTheme')}>
            {(control) => (
              <select
                {...control}
                value={layout.appearance.theme || ''}
                onChange={(event) => {
                  const theme = event.target.value;
                  editor.changeAppearance({
                    ...layout.appearance,
                    theme:
                      theme === 'slate' || theme === 'classic' || theme === 'meridian'
                        ? theme
                        : undefined,
                  });
                }}
              >
                <option value="">{t('ownerLayout.default')}</option>
                {adminThemes.map((theme) => (
                  <option key={theme} value={theme}>
                    {t('ownerAppearance.' + theme)}
                  </option>
                ))}
              </select>
            )}
          </MField>
          <MField label={t('ownerLayout.home')}>
            {(control) => (
              <select
                {...control}
                value={layout.home ?? ''}
                onChange={(event) => editor.setDraft({ ...layout, home: event.target.value })}
              >
                <option value="">{t('owner.security')}</option>
                <option value="dashboard">{t('owner.dashboard')}</option>
                {navigation
                  .filter(({ target, item }) => !item.hidden && !target.id.startsWith('extension:'))
                  .map(({ target }) => (
                    <option key={target.id} value={target.id}>
                      {editor.choiceLabel(target, 'navigation')}
                    </option>
                  ))}
              </select>
            )}
          </MField>
          <div className="m-field">
            <span className="m-field-label">{t('ownerLayout.presets')}</span>
            {!!layout.presets?.length && (
              <ul className="m-presets" role="list">
                {layout.presets.map((preset) => (
                  <li key={preset.name}>
                    <MButton size="sm" onClick={() => editor.changeAppearance(preset.appearance)}>
                      {preset.name}
                    </MButton>
                    <button
                      type="button"
                      className="m-icon-btn"
                      aria-label={t('ownerLayout.removePreset', { name: preset.name })}
                      onClick={() =>
                        editor.setDraft({
                          ...layout,
                          presets: layout.presets?.filter((row) => row.name !== preset.name),
                        })
                      }
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="m-preset-add">
              <input
                maxLength={60}
                aria-label={t('ownerLayout.presetName')}
                placeholder={t('ownerLayout.presetName')}
                value={presetName}
                onChange={(event) => setPresetName(event.target.value)}
              />
              <MButton
                size="sm"
                disabled={
                  !name ||
                  (layout.presets?.length ?? 0) >= 8 ||
                  layout.presets?.some((row) => row.name.toLowerCase() === name.toLowerCase())
                }
                onClick={() => {
                  editor.setDraft({
                    ...layout,
                    presets: [...(layout.presets || []), { name, appearance: layout.appearance }],
                  });
                  setPresetName('');
                }}
              >
                {t('ownerLayout.savePreset')}
              </MButton>
            </div>
          </div>
          <p className="m-muted-line">
            {t('ownerAppearance.help')} {t('meridian.layoutHelp')}
          </p>
        </fieldset>
      </div>
    </section>
  );
}
