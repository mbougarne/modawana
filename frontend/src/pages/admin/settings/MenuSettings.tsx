import { useContext, useEffect, useState } from 'react';
import { localeCodes, publicLocaleDefaults } from '../../../../../ui/src/i18n/locales';
import { Button, Icon, Label, useI18n, type IconName } from '@ui';
import type { Locale } from '../../../api/content';
import type { MenuItem, SiteSettings } from '../../../api/configuration';
import { LocalizedField, Section, TextField } from '../../../features/configuration/controls';
import { FieldIssues, useFieldIssue } from '../../../features/configuration/ValidationIssues';
import { ReferencePicker } from '../../../features/owner/ReferencePicker';
import { ResourceLinkField } from '../../../features/owner/ResourceLinkField';
import { useResource } from '../../public/api';
import { iconNames } from './siteBrand';

export const destinations = [
  'home',
  'writing',
  'learning',
  'docs',
  'about',
  'page',
  'resource',
  'custom',
] as const;

export const defaultFooter = ['writing', 'learning', 'docs'] as const;

export const defaultHeader = [...defaultFooter, 'about'] as const;

export function MenuSettings({
  value,
  onChange,
}: {
  value: SiteSettings;
  onChange: (settings: SiteSettings) => void;
}) {
  const { t } = useI18n();
  const sections = value.empty_sections ?? [];
  const sectionIssue = useFieldIssue('empty_sections');
  return (
    <>
      <Section name="config.frontPages">
        <p>{t('config.frontPagesHelp')}</p>
        {localeCodes.map((locale) => (
          <HomePageField
            key={locale}
            value={value.front_pages?.[locale] ?? ''}
            locale={locale}
            visible={(value.public_locales ?? publicLocaleDefaults).includes(locale)}
            onChange={(key) => {
              const front_pages = { ...value.front_pages };
              if (key) {
                front_pages[locale] = key;
              } else {
                delete front_pages[locale];
              }
              onChange({ ...value, front_pages });
            }}
          />
        ))}
      </Section>
      <NavigationMenu
        path="header_menu"
        name="config.headerMenu"
        value={value.header_menu}
        onChange={(header_menu) => onChange({ ...value, header_menu })}
      />
      <NavigationMenu
        path="footer_menu"
        name="config.footerMenu"
        value={value.footer_menu}
        onChange={(footer_menu) => onChange({ ...value, footer_menu })}
      />
      <Section name="config.emptySections">
        <p>{t('config.emptySectionsHelp')}</p>
        <div className="owner-fields" {...sectionIssue}>
          {defaultHeader.map((section) => (
            <label className="config-check" key={section}>
              <input
                type="checkbox"
                checked={sections.includes(section)}
                onChange={(event) =>
                  onChange({
                    ...value,
                    empty_sections: event.target.checked
                      ? [...sections, section]
                      : sections.filter((name) => name !== section),
                  })
                }
              />
              {t('slot.' + section)}
            </label>
          ))}
        </div>
      </Section>
      <MenuIcons
        value={value.menu_icons}
        onChange={(menu_icons) => onChange({ ...value, menu_icons })}
      />
    </>
  );
}

export function HomePageField({
  locale,
  value,
  visible,
  onChange,
}: {
  locale: Locale;
  value: string;
  visible: boolean;
  onChange: (key: string) => void;
}) {
  const { t } = useI18n();
  const canCheck = visible && /^[a-z0-9][a-z0-9_-]{0,119}$/.test(value);
  const lookup = useResource<{ items: { key: string; title: string }[] }>(
    canCheck
      ? '/api/v1/owner/references?' +
          new URLSearchParams({ locale, kind: 'published_page', q: value })
      : undefined,
  );
  const page = lookup.data?.items.find((item) => item.key === value);
  const status = !visible
    ? 'config.frontPageHidden'
    : !value
      ? 'config.frontPageDefault'
      : lookup.loading
        ? 'public.loading'
        : lookup.error
          ? 'request.unavailable'
          : page
            ? 'config.frontPageSelected'
            : 'config.frontPageFallback';
  return (
    <div>
      <ReferencePicker
        label={t('language.' + locale)}
        value={value}
        kind="published_page"
        locale={locale}
        path={'front_pages.' + locale}
        disabled={!visible}
        onChange={onChange}
      />
      <p className="vb-help" role="status">
        {t(status)} {page && <bdi>{page.title}</bdi>}
      </p>
    </div>
  );
}

export type MenuRowEntry = Row;
type Row = { item: MenuItem; parent?: number; index: number; path: string };

// An issue belongs to the row whose own fields it names, not to a parent row.
export const owns = (row: Row, issue: string) =>
  issue.startsWith(row.path + '.') && !issue.startsWith(row.path + '.children.');

function rows(items: MenuItem[], path: string): Row[] {
  return items.flatMap((item, index) => [
    { item, index, path: `${path}.${index}` },
    ...(item.children ?? []).map((child, childIndex) => ({
      item: child,
      parent: index,
      index: childIndex,
      path: `${path}.${index}.children.${childIndex}`,
    })),
  ]);
}

/** One navigation menu: its rows, selection and two-level editing. */
export function useNavigationMenu(
  path: 'header_menu' | 'footer_menu',
  value: MenuItem[] | undefined,
  onChange: (items: MenuItem[] | undefined) => void,
) {
  const issues = useContext(FieldIssues);
  const defaults = path === 'header_menu' ? defaultHeader : defaultFooter;
  const items: MenuItem[] = value ?? defaults.map((target) => ({ id: target, target }));
  const list = rows(items, path);
  const capacity = 12 - list.length;
  const [selectedID, setSelected] = useState<string>();
  const selected = list.find((row) => row.item.id === selectedID) ?? list[0];
  const label = useMenuLabel();

  // An error summary links to a field path; show the item that holds it.
  useEffect(() => {
    const found = issues.find((entry) => entry.path.startsWith(path + '.'));
    const row = found && list.find((entry) => owns(entry, found.path));
    if (row) {
      setSelected(row.item.id);
    }
    // Only a new set of issues moves the selection, not every edit.
  }, [issues, path]);

  function update(row: Row, next: MenuItem | undefined) {
    if (row.parent === undefined) {
      onChange(
        next
          ? items.map((item, i) => (i === row.index ? next : item))
          : items.filter((_, i) => i !== row.index),
      );
      return;
    }
    const parent = items[row.parent];
    const children = parent.children ?? [];
    onChange(
      items.map((item, i) =>
        i === row.parent
          ? {
              ...parent,
              children: next
                ? children.map((child, c) => (c === row.index ? next : child))
                : children.filter((_, c) => c !== row.index),
            }
          : item,
      ),
    );
  }
  function move(row: Row, step: -1 | 1) {
    const swap = <T,>(list: T[]) => {
      const next = [...list];
      [next[row.index], next[row.index + step]] = [next[row.index + step], next[row.index]];
      return next;
    };
    if (row.parent === undefined) {
      onChange(swap(items));
    } else {
      const parent = items[row.parent];
      onChange(
        items.map((item, i) =>
          i === row.parent ? { ...parent, children: swap(parent.children ?? []) } : item,
        ),
      );
    }
  }
  // Menus have two levels: a top-level item without sub-items can join the one above it.
  function indent(row: Row) {
    const above = items[row.index - 1];
    onChange(
      items
        .map((item, i) =>
          i === row.index - 1
            ? { ...above, children: [...(above.children ?? []), row.item] }
            : item,
        )
        .filter((_, i) => i !== row.index),
    );
  }
  function outdent(row: Row) {
    const parent = row.parent as number;
    const next = items.map((item, i) =>
      i === parent
        ? { ...item, children: (item.children ?? []).filter((_, c) => c !== row.index) }
        : item,
    );
    next.splice(parent + 1, 0, row.item);
    onChange(next);
  }
  function add(parent?: number) {
    const item: MenuItem = { id: crypto.randomUUID(), target: 'custom' };
    if (parent === undefined) {
      onChange([...items, item]);
    } else {
      const above = items[parent];
      onChange(
        items.map((row, i) =>
          i === parent ? { ...above, children: [...(above.children ?? []), item] } : row,
        ),
      );
    }
    setSelected(item.id);
  }

  return {
    items,
    list,
    capacity,
    selected,
    setSelected,
    label,
    issues,
    update,
    move,
    indent,
    outdent,
    add,
  };
}

function NavigationMenu({
  path,
  name,
  value,
  onChange,
}: {
  path: 'header_menu' | 'footer_menu';
  name: string;
  value: MenuItem[] | undefined;
  onChange: (items: MenuItem[] | undefined) => void;
}) {
  const { t } = useI18n();
  const issue = useFieldIssue(path);
  const {
    items,
    list,
    capacity,
    selected,
    setSelected,
    label,
    issues,
    update,
    move,
    indent,
    outdent,
    add,
  } = useNavigationMenu(path, value, onChange);
  return (
    <Section name={name}>
      <div className="config-menu-editor" {...issue}>
        <p>{t(path === 'header_menu' ? 'config.headerMenuHelp' : 'config.footerMenuHelp')}</p>
        {items.length === 0 && <p>{t('config.menuEmpty')}</p>}
        <div className="config-menu-layout">
          <div className="config-menu-structure">
            <ol className="config-menu-rows" aria-label={t('config.menuStructure')}>
              {list.map((row) => {
                const siblings =
                  row.parent === undefined ? items : (items[row.parent].children ?? []);
                const name = label(row.item);
                const invalid = issues.some((entry) => owns(row, entry.path));
                return (
                  <li
                    key={row.item.id}
                    className="config-menu-row"
                    data-depth={row.parent === undefined ? 0 : 1}
                    data-selected={row.item.id === selected?.item.id || undefined}
                    data-invalid={invalid || undefined}
                  >
                    <button
                      type="button"
                      className="config-menu-pick"
                      aria-pressed={row.item.id === selected?.item.id}
                      onClick={() => setSelected(row.item.id)}
                    >
                      <strong dir="auto">{name}</strong>
                      <small>{destination(row.item, t)}</small>
                    </button>
                    <span className="config-menu-moves">
                      <Button
                        type="button"
                        variant="quiet"
                        disabled={row.index === 0}
                        aria-label={t('config.moveItemUp', { item: name })}
                        onClick={() => move(row, -1)}
                      >
                        ↑
                      </Button>
                      <Button
                        type="button"
                        variant="quiet"
                        disabled={row.index === siblings.length - 1}
                        aria-label={t('config.moveItemDown', { item: name })}
                        onClick={() => move(row, 1)}
                      >
                        ↓
                      </Button>
                      {row.parent === undefined ? (
                        <Button
                          type="button"
                          variant="quiet"
                          disabled={row.index === 0 || !!row.item.children?.length}
                          aria-label={t('config.nestItem', { item: name })}
                          onClick={() => indent(row)}
                        >
                          →
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          variant="quiet"
                          aria-label={t('config.unnestItem', { item: name })}
                          onClick={() => outdent(row)}
                        >
                          ←
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="vb-meta">{t('config.menuCapacity', { n: list.length })}</p>
            <div className="config-actions">
              <Button type="button" disabled={capacity <= 0} onClick={() => add()}>
                <Label name="config.addLink" />
              </Button>
              <Button
                type="button"
                variant="quiet"
                disabled={!value}
                onClick={() => onChange(undefined)}
              >
                <Label name="config.useDefaultMenu" />
              </Button>
            </div>
          </div>
          {selected && (
            <MenuRow
              key={selected.item.id}
              item={selected.item}
              path={selected.path}
              items={
                selected.parent === undefined ? items : (items[selected.parent].children ?? [])
              }
              onChange={(next) => update(selected, next)}
              onRemove={() => {
                update(selected, undefined);
                setSelected(undefined);
              }}
              onAddChild={
                selected.parent === undefined && capacity > 0
                  ? () => add(selected.index)
                  : undefined
              }
            />
          )}
        </div>
        <div className="config-menu-preview">
          <h3>{t('config.menuPreview')}</h3>
          <nav aria-label={t('config.menuPreview')}>
            <ul>
              {items.map((item) => (
                <li key={item.id} data-selected={item.id === selected?.item.id || undefined}>
                  <span dir="auto">{label(item)}</span>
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
        </div>
      </div>
    </Section>
  );
}

export function useMenuLabel() {
  const { t, locale } = useI18n();
  return (item: MenuItem) =>
    item.target === 'custom'
      ? item.label?.[locale] || item.label?.en || item.url || t('config.customMenuLink')
      : item.target === 'page'
        ? item.page_key || t('owner.page')
        : item.target === 'resource'
          ? item.resource?.key || t('resource.destination')
          : t('slot.' + item.target);
}

export function destination(item: MenuItem, t: (key: string) => string) {
  const kind =
    item.target === 'page'
      ? t('owner.page')
      : item.target === 'resource'
        ? t('resource.destination')
        : item.target === 'custom'
          ? t('config.customMenuLink')
          : t('config.menuSection');
  const where =
    item.target === 'custom'
      ? item.url
      : item.target === 'resource' && item.resource
        ? item.resource.kind + ' · ' + item.resource.key
        : undefined;
  return where ? kind + ' · ' + where : kind;
}

function MenuRow({
  item,
  path,
  items,
  onChange,
  onRemove,
  onAddChild,
}: {
  item: MenuItem;
  path: string;
  items: MenuItem[];
  onChange: (item: MenuItem) => void;
  onRemove: () => void;
  onAddChild?: () => void;
}) {
  const { t, locale } = useI18n();
  const issue = useFieldIssue(path + '.target');
  return (
    <fieldset className="config-menu-item">
      <legend>{t('config.menuItemSettings')}</legend>
      <label className="config-field">
        <Label name="config.menuTarget" />
        <select
          {...issue}
          value={item.target}
          onChange={(event) =>
            onChange({
              id: item.id,
              children: item.children,
              target: event.target.value as MenuItem['target'],
            })
          }
        >
          {destinations.map((target) => (
            <option
              key={target}
              value={target}
              disabled={
                target !== 'custom' &&
                target !== 'page' &&
                target !== 'resource' &&
                target !== item.target &&
                items.some((row) => row.target === target)
              }
            >
              {t(
                target === 'page'
                  ? 'owner.page'
                  : target === 'resource'
                    ? 'resource.destination'
                    : target === 'custom'
                      ? 'config.customMenuLink'
                      : 'slot.' + target,
              )}
            </option>
          ))}
        </select>
      </label>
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
          <TextField
            name="config.url"
            path={path + '.url'}
            value={item.url ?? ''}
            max={2048}
            onChange={(url) => onChange({ ...item, url })}
          />
          <LocalizedField
            name="config.linkLabel"
            path={path + '.label'}
            value={item.label ?? {}}
            max={80}
            onChange={(label) => onChange({ ...item, label })}
          />
        </>
      )}
      <div className="config-actions">
        {onAddChild && (
          <Button type="button" variant="quiet" onClick={onAddChild}>
            {t('config.addSubmenuLink')}
          </Button>
        )}
        <Button type="button" variant="quiet" onClick={onRemove}>
          <Label name="config.remove" />
        </Button>
      </div>
    </fieldset>
  );
}

function MenuIcons({
  value,
  onChange,
}: {
  value: SiteSettings['menu_icons'];
  onChange: (icons: SiteSettings['menu_icons']) => void;
}) {
  const { t } = useI18n();
  return (
    <Section name="config.menuIcons">
      {Object.entries(value).map(([slot, icon]) => (
        <label className="config-field" key={slot}>
          <span>
            {t('slot.' + slot)} <Icon name={icon as IconName} />
          </span>
          <select
            data-config-path={'menu_icons.' + slot}
            value={icon}
            onChange={(event) => onChange({ ...value, [slot]: event.target.value })}
          >
            {iconNames.map((name) => (
              <option key={name} value={name}>
                {t('icon.' + name)}
              </option>
            ))}
          </select>
        </label>
      ))}
    </Section>
  );
}
