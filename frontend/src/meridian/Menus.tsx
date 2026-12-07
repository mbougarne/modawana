import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { localeCodes } from '../../../ui/src/i18n/locales';
import type { MenuItem, SiteSettings } from '../api/configuration';
import type { ConfigState } from '../features/configuration/ConfigPage';
import { useFieldIssue } from '../features/configuration/ValidationIssues';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { ReferencePicker } from '../features/owner/ReferencePicker';
import { ResourceLinkField } from '../features/owner/ResourceLinkField';
import {
  defaultFooter,
  defaultHeader,
  destination,
  destinations,
  owns,
  useNavigationMenu,
} from '../pages/admin/settings/MenuSettings';
import { iconNames } from '../pages/admin/settings/siteBrand';
import { MConfigFrame } from './ConfigParts';
import { MButton, MField } from './parts';

export type MenuPath = 'header_menu' | 'footer_menu';

const sectionTargets = destinations.filter(
  (target) => target !== 'page' && target !== 'resource' && target !== 'custom',
);

function kindOf(item: MenuItem) {
  return item.target === 'page' || item.target === 'resource' || item.target === 'custom'
    ? item.target
    : 'section';
}

/** Menus in Meridian: structure, item settings, preview and menu settings. */
export function MeridianMenus({ config }: { config: ConfigState }) {
  const { t } = useI18n();
  const [menu, setMenu] = useState<MenuPath>('header_menu');
  useMeridianCrumbs([{ label: t('owner.menus') }]);
  const value = config.working as SiteSettings | undefined;
  return (
    <MConfigFrame
      config={config}
      title={t('owner.menus')}
      description={t('workspace.menusHelp')}
      saveLabel={t('meridian.saveMenus')}
    >
      {value && (
        <MenusBody key={menu} menu={menu} setMenu={setMenu} value={value} onChange={config.edit} />
      )}
    </MConfigFrame>
  );
}

export function MenusBody({
  menu,
  setMenu,
  value,
  onChange,
}: {
  menu: MenuPath;
  setMenu: (menu: MenuPath) => void;
  value: SiteSettings;
  onChange: (settings: SiteSettings) => void;
}) {
  const { t } = useI18n();
  const nav = useNavigationMenu(menu, value[menu], (items) =>
    onChange({ ...value, [menu]: items }),
  );
  const { items, list, capacity, selected, setSelected, label, issues } = nav;
  const issue = useFieldIssue(menu);
  const siteName = value.wordmark?.trim() || t('config.owner');
  return (
    <div className="m-grid m-menus">
      <section className="m-widget" data-size="wide" aria-labelledby="m-menu-structure">
        <header className="m-w-head">
          <h2 id="m-menu-structure">
            <Icon name="menu" size={18} />
            {t('meridian.structure')}
          </h2>
          <div className="m-seg" role="group" aria-label={t('meridian.whichMenu')}>
            {(['header_menu', 'footer_menu'] as const).map((path) => (
              <button
                key={path}
                type="button"
                className="m-seg-button"
                aria-pressed={menu === path}
                onClick={() => setMenu(path)}
              >
                {t(path === 'header_menu' ? 'config.headerMenu' : 'config.footerMenu')}
              </button>
            ))}
          </div>
        </header>
        <div className="m-w-body" {...issue}>
          <p className="m-muted-line m-menu-help">
            {t(menu === 'header_menu' ? 'config.headerMenuHelp' : 'config.footerMenuHelp')}
          </p>
          {items.length === 0 && <p className="m-empty">{t('config.menuEmpty')}</p>}
          <ol className="m-tree" aria-label={t('config.menuStructure')}>
            {list.map((row) => {
              const siblings =
                row.parent === undefined ? items : (items[row.parent].children ?? []);
              const name = label(row.item);
              const invalid = issues.some((entry) => owns(row, entry.path));
              const current = row.item.id === selected?.item.id;
              return (
                <li
                  key={row.item.id}
                  className="m-tree-item"
                  data-depth={row.parent === undefined ? 0 : 1}
                  data-selected={current || undefined}
                  data-invalid={invalid || undefined}
                >
                  <Icon name="grip" size={16} className="m-tree-grip" />
                  <button
                    type="button"
                    className="m-tree-pick"
                    aria-pressed={current}
                    onClick={() => setSelected(row.item.id)}
                  >
                    <strong dir="auto">{name}</strong>
                    <small>{destination(row.item, t)}</small>
                  </button>
                  {invalid && <Icon name="alert" size={16} className="m-tree-alert" />}
                  <span className="m-tree-moves">
                    <button
                      type="button"
                      className="m-icon-btn"
                      disabled={row.index === 0}
                      aria-label={t('config.moveItemUp', { item: name })}
                      onClick={() => nav.move(row, -1)}
                    >
                      <Icon name="arrowUp" size={16} />
                    </button>
                    <button
                      type="button"
                      className="m-icon-btn"
                      disabled={row.index === siblings.length - 1}
                      aria-label={t('config.moveItemDown', { item: name })}
                      onClick={() => nav.move(row, 1)}
                    >
                      <Icon name="arrowDown" size={16} />
                    </button>
                    {row.parent === undefined ? (
                      <button
                        type="button"
                        className="m-icon-btn m-flip"
                        disabled={row.index === 0 || !!row.item.children?.length}
                        aria-label={t('config.nestItem', { item: name })}
                        onClick={() => nav.indent(row)}
                      >
                        <Icon name="indent" size={16} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="m-icon-btn m-flip"
                        aria-label={t('config.unnestItem', { item: name })}
                        onClick={() => nav.outdent(row)}
                      >
                        <Icon name="outdent" size={16} />
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          <div className="m-card-foot">
            <MButton size="sm" icon="plus" disabled={capacity <= 0} onClick={() => nav.add()}>
              {t('config.addLink')}
            </MButton>
            <span className="m-muted-line">{t('config.menuCapacity', { n: list.length })}</span>
            <MButton
              size="sm"
              tone="quiet"
              disabled={!value[menu]}
              onClick={() => onChange({ ...value, [menu]: undefined })}
            >
              {t('config.useDefaultMenu')}
            </MButton>
          </div>
        </div>
      </section>
      <section className="m-widget" data-size="narrow" aria-labelledby="m-menu-item">
        <header className="m-w-head">
          <h2 id="m-menu-item">
            <Icon name="settings" size={18} />
            {t('config.menuItemSettings')}
          </h2>
        </header>
        <div className="m-w-body">
          {selected ? (
            <ItemSettings
              key={selected.item.id}
              item={selected.item}
              path={selected.path}
              siblings={
                selected.parent === undefined ? items : (items[selected.parent].children ?? [])
              }
              onChange={(next) => nav.update(selected, next)}
              onRemove={() => {
                nav.update(selected, undefined);
                setSelected(undefined);
              }}
              onAddChild={
                selected.parent === undefined && capacity > 0
                  ? () => nav.add(selected.index)
                  : undefined
              }
            />
          ) : (
            <p className="m-muted-line">{t('config.menuEmpty')}</p>
          )}
        </div>
      </section>
      <section className="m-widget" data-size="wide" aria-labelledby="m-menu-preview">
        <header className="m-w-head">
          <h2 id="m-menu-preview">
            <Icon name="eye" size={18} />
            {t('config.menuPreview')}
          </h2>
        </header>
        <div className="m-w-body">
          <nav className="m-nav-preview" aria-label={t('config.menuPreview')}>
            <strong className="m-nav-site" dir="auto">
              {siteName}
            </strong>
            <ul>
              {items.map((item) => (
                <li
                  key={item.id}
                  data-selected={item.id === selected?.item.id || undefined}
                  data-sub={!!item.children?.length || undefined}
                >
                  <span tabIndex={0} dir="auto">
                    {label(item)}
                  </span>
                  {!!item.children?.length && (
                    <ul>
                      {item.children.map((child) => (
                        <li
                          key={child.id}
                          data-selected={child.id === selected?.item.id || undefined}
                        >
                          <span dir="auto">{label(child)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <p className="m-muted-line">{t('meridian.previewHelp')}</p>
        </div>
      </section>
      <MenuOptions value={value} onChange={onChange} />
    </div>
  );
}

function ItemSettings({
  item,
  path,
  siblings,
  onChange,
  onRemove,
  onAddChild,
}: {
  item: MenuItem;
  path: string;
  siblings: MenuItem[];
  onChange: (item: MenuItem) => void;
  onRemove: () => void;
  onAddChild?: () => void;
}) {
  const { t, locale } = useI18n();
  const target = useFieldIssue(path + '.target');
  const freeSection = sectionTargets.find(
    (option) => !siblings.some((row) => row.target === option),
  );
  const url = useFieldIssue(path + '.url');
  return (
    <div className="m-item-form">
      <div className="m-field">
        <span className="m-field-label" id={path + '-kind'}>
          {t('meridian.linksTo')}
        </span>
        <div className="m-seg m-seg-full" role="group" aria-labelledby={path + '-kind'}>
          {(['section', 'page', 'resource', 'custom'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              className="m-seg-button"
              aria-pressed={kindOf(item) === kind}
              disabled={kind === 'section' && !freeSection && kindOf(item) !== 'section'}
              onClick={() => {
                if (kindOf(item) !== kind) {
                  onChange({
                    id: item.id,
                    children: item.children,
                    target: kind === 'section' ? (freeSection ?? 'writing') : kind,
                  });
                }
              }}
            >
              {t('meridian.linkKind.' + kind)}
            </button>
          ))}
        </div>
      </div>
      {kindOf(item) === 'section' && (
        <MField label={t('meridian.section')}>
          {(control) => (
            <select
              {...control}
              {...target}
              value={item.target}
              onChange={(event) =>
                onChange({
                  id: item.id,
                  children: item.children,
                  target: event.target.value as MenuItem['target'],
                })
              }
            >
              {sectionTargets.map((option) => (
                <option
                  key={option}
                  value={option}
                  disabled={option !== item.target && siblings.some((row) => row.target === option)}
                >
                  {t('slot.' + option)}
                </option>
              ))}
            </select>
          )}
        </MField>
      )}
      {item.target === 'page' && (
        <ReferencePicker
          label={t('config.menuPage')}
          help={t('config.menuPageHelp')}
          value={item.page_key ?? ''}
          kind="page"
          locale={locale}
          path={path + '.page_key'}
          onChange={(page_key) => onChange({ ...item, page_key })}
        />
      )}
      {item.target === 'resource' && (
        <ResourceLinkField
          value={item.resource}
          onChange={(resource) => onChange({ ...item, resource })}
          sourceLocale={locale}
          path={path + '.resource'}
        />
      )}
      {item.target === 'custom' && (
        <>
          <MField label={t('config.url')} help={t('meridian.urlHelp')}>
            {(control) => (
              <input
                {...control}
                {...url}
                dir="ltr"
                maxLength={2048}
                value={item.url ?? ''}
                onChange={(event) => onChange({ ...item, url: event.target.value })}
              />
            )}
          </MField>
          <div className="m-field">
            <span className="m-field-label">{t('config.linkLabel')}</span>
            {localeCodes.map((code) => (
              <LabelInput
                key={code}
                code={code}
                path={path + '.label.' + code}
                value={item.label?.[code] ?? ''}
                onChange={(text) => {
                  const label = { ...item.label };
                  if (text) {
                    label[code] = text;
                  } else {
                    delete label[code];
                  }
                  onChange({ ...item, label });
                }}
              />
            ))}
          </div>
        </>
      )}
      <dl className="m-facts m-item-facts">
        <dt>{t('meridian.level')}</dt>
        <dd>{t(path.includes('.children.') ? 'meridian.subItem' : 'meridian.topLevel')}</dd>
      </dl>
      <div className="m-row-actions">
        {onAddChild && (
          <MButton size="sm" icon="plus" onClick={onAddChild}>
            {t('config.addSubmenuLink')}
          </MButton>
        )}
        <MButton size="sm" tone="danger" onClick={onRemove}>
          {t('config.remove')}
        </MButton>
      </div>
    </div>
  );
}

function LabelInput({
  code,
  path,
  value,
  onChange,
}: {
  code: string;
  path: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const issue = useFieldIssue(path);
  return (
    <label className="m-lang-input">
      <span className="m-lang-badge" aria-hidden="true">
        {code.toUpperCase()}
      </span>
      <span className="m-sr-only">{t('language.' + code)}</span>
      <input
        {...issue}
        lang={code}
        dir="auto"
        maxLength={80}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function MenuOptions({
  value,
  onChange,
}: {
  value: SiteSettings;
  onChange: (settings: SiteSettings) => void;
}) {
  const { t } = useI18n();
  const count = (items: MenuItem[] | undefined, fallback: number) =>
    items ? items.reduce((sum, item) => sum + 1 + (item.children?.length ?? 0), 0) : fallback;
  return (
    <section className="m-widget" data-size="narrow" aria-labelledby="m-menu-options">
      <header className="m-w-head">
        <h2 id="m-menu-options">
          <Icon name="layout" size={18} />
          {t('meridian.menuSettings')}
        </h2>
      </header>
      <div className="m-w-body">
        <dl className="m-facts">
          <dt>{t('config.headerMenu')}</dt>
          <dd>{t('meridian.itemCount', { n: count(value.header_menu, defaultHeader.length) })}</dd>
          <dt>{t('config.footerMenu')}</dt>
          <dd>{t('meridian.itemCount', { n: count(value.footer_menu, defaultFooter.length) })}</dd>
        </dl>
        <div className="m-field">
          <span className="m-field-label">{t('config.menuIcons')}</span>
          {Object.entries(value.menu_icons).map(([slot, icon]) => (
            <label className="m-icon-row" key={slot}>
              <Icon name={icon as IconName} size={16} />
              <span>{t('slot.' + slot)}</span>
              <select
                data-config-path={'menu_icons.' + slot}
                value={icon}
                onChange={(event) =>
                  onChange({
                    ...value,
                    menu_icons: { ...value.menu_icons, [slot]: event.target.value },
                  })
                }
              >
                {iconNames.map((name) => (
                  <option key={name} value={name}>
                    {t('icon.' + name)}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <p className="m-muted-line">{t('meridian.menuHomeNote')}</p>
      </div>
    </section>
  );
}
