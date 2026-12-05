import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useI18n } from '../../../../ui/src/i18n/I18nProvider';
import { useTheme } from '../../../../ui/src/theme/ThemeProvider';
import { Button } from '../../../../ui/src/components/primitives';
import { Icon, type IconName } from '../../../../ui/src/components/Icon';
import { OwnerLanguageMenu } from './OwnerLanguageMenu';
import { OwnerAppearanceContext, useOwnerAppearance } from './OwnerAppearance';
import { call } from '../auth/api';
import { usePublicConfiguration } from '../configuration/PublicConfiguration';
import { useResource } from '../../pages/public/api';
import {
  ExtensionCatalog,
  localizedContribution,
  contributionKey,
  type RegisteredContribution,
} from './ExtensionCatalog';

import {
  DashboardLayoutContext,
  appliedLayout,
  dashboardURL,
  orderedItems,
  type DashboardLayout,
  type DashboardState,
} from './DashboardLayout';

const pages = [
  ['dashboard', 'page', ''],
  ['posts', 'ul', 'content'],
  ['pages', 'page', 'content'],
  ['collections', 'folder', 'content'],
  ['taxonomy', 'tag', 'content'],
  ['media', 'image', 'content'],
  ['themes', 'split', 'site'],
  ['menus', 'menu', 'site'],
  ['settings', 'settings', 'site'],
  ['profile', 'user', 'site'],
  ['labels', 'quote', 'site'],
  ['security', 'lock', 'operations'],
  ['transfer', 'upload', 'operations'],
  ['plugins', 'plug', 'operations'],
  ['forms', 'page', 'operations'],
  ['social', 'link', 'operations'],
  ['analytics', 'ul', 'operations'],
  ['editorial', 'quote', 'operations'],
  ['store', 'folder', 'operations'],
  ['layout', 'settings', 'operations'],
] as const satisfies readonly (readonly [string, IconName, string])[];

export function OwnerNavigation({
  current,
  showIcons = false,
  contributions = [],
  layout,
  profileEnabled = true,
}: {
  current?: string;
  showIcons?: boolean;
  contributions?: RegisteredContribution[];
  layout?: DashboardLayout | null;
  profileEnabled?: boolean;
} = {}) {
  const { locale, t } = useI18n();
  const entries = pages
    .filter(([id]) => id !== 'profile' || profileEnabled || current === id)
    .map(([id, icon, group]) => ({
      group,
      id: id as string,
      icon: icon as IconName,
      label: t('owner.' + id),
      path: `/${locale}/admin/${id}`,
    }));
  for (const item of contributions) {
    if (item.kind === 'admin_navigation') {
      entries.push({
        id: 'extension:' + contributionKey(item),
        icon: 'plug',
        group: 'operations',
        label: localizedContribution(item.label, locale),
        path: `/${locale}/admin/plugins#extension-${item.extension}${item.target === 'settings' ? ':settings' : ''}`,
      });
    }
  }
  const pinned = ['profile', 'security', 'layout', 'dashboard'];
  const renderEntry = (target: (typeof entries)[number], label = target.label) => (
    <Link
      key={target.id}
      to={target.path}
      aria-current={target.id === current ? 'page' : undefined}
    >
      {showIcons && <Icon name={target.icon} size={18} />}
      <span dir="auto">{label}</span>
    </Link>
  );
  if (!showIcons && !layout?.navigation) {
    return (
      <nav className="owner-navigation vb-nav" aria-label={t('config.owner')}>
        {entries.map((row) => renderEntry(row))}
      </nav>
    );
  }
  const order = orderedItems(
    layout?.navigation ? entries.filter((row) => !pinned.includes(row.id)) : entries,
    layout?.navigation,
  ).filter(({ item }) => !item.hidden);
  const groups = new Map<string, typeof order>();
  for (const row of order) {
    const group = layout?.navigation ? (row.item.group ?? '') : row.target.group;
    const entries = groups.get(group);
    if (entries) {
      entries.push(row);
    } else {
      groups.set(group, [row]);
    }
  }
  return (
    <nav className="owner-navigation vb-nav" aria-label={t('config.owner')}>
      {[...groups].map(([group, rows]) => {
        const links = rows.map(({ target, item }) =>
          renderEntry(target, item.rename?.[locale] || item.rename?.en),
        );
        return group ? (
          <div
            className="workspace-nav-group"
            key={group}
            role="group"
            aria-label={t('ownerLayout.group.' + group)}
          >
            <span>{t('ownerLayout.group.' + group)}</span>
            {links}
          </div>
        ) : (
          links
        );
      })}
      {layout?.navigation &&
        entries.filter((row) => pinned.includes(row.id)).map((row) => renderEntry(row))}
    </nav>
  );
}

export function OwnerPageHeading({
  title,
  description,
  children,
  headingRef,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="owner-page-heading">
      <div className="vb-pagehead">
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined}>
          {title}
        </h1>
        {description && <p>{description}</p>}
      </div>
      {children && <div className="owner-heading-actions">{children}</div>}
    </div>
  );
}

export function OwnerWorkspace({
  current,
  csrf,
  busy = false,
  children,
  className = '',
  mainId = 'owner-content',
  languagePath,
  onSignOut,
}: {
  current: string;
  csrf?: string;
  busy?: boolean;
  children: ReactNode;
  className?: string;
  mainId?: string;
  languagePath?: string;
  onSignOut?: () => Promise<void>;
}) {
  const { locale, dir, t } = useI18n();
  const { resolved, toggle } = useTheme();
  const location = useLocation();
  const dashboard = useResource<DashboardState>(csrf ? dashboardURL : undefined);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuID = useId();
  const menu = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => setMenuOpen(false), [location.key]);
  const layout = appliedLayout(dashboard.data);
  const appearance = useOwnerAppearance(layout?.appearance.theme);
  const slate = appearance.theme === 'slate';
  useEffect(() => {
    if (slate && menuOpen) {
      const nav = menu.current?.querySelector('nav');
      const link =
        nav?.querySelector<HTMLAnchorElement>('[aria-current="page"]') ?? nav?.querySelector('a');
      link?.focus();
    }
  }, [menuOpen, slate]);
  const postsHref = `/${locale}/admin/posts`;
  const [signingOut, setSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);
  const path =
    (languagePath ??
      (location.pathname.replace(/^\/[^/]+(?=\/admin(?:\/|$))/, '') || '/admin/' + current)) +
    location.search;
  const { data: configuration } = usePublicConfiguration();
  const catalog = useResource<{ items: RegisteredContribution[] }>(
    csrf ? '/api/v1/extension-contributions' : undefined,
  );
  const siteHref =
    configuration?.site.public_locales?.includes(locale) === false ? '/' : `/${locale}`;

  async function signOut() {
    setSigningOut(true);
    setFailed(false);
    try {
      if (onSignOut) {
        await onSignOut();
      } else {
        await call('/session', 'DELETE', {}, csrf);
        window.location.assign('/' + locale + '/login');
      }
    } catch {
      setFailed(true);
    } finally {
      setSigningOut(false);
    }
  }
  return (
    <OwnerAppearanceContext.Provider value={appearance}>
      <div
        className={`vb owner-workspace ds-ui ${className}`}
        data-admin-theme={appearance.theme}
        data-dashboard-density={layout?.appearance.density}
        data-admin-color-mode={resolved}
        lang={locale}
        dir={dir}
      >
        <a className="vb-skip" href={'#' + mainId}>
          {t('nav.skip')}
        </a>
        <div
          className="workspace-shell"
          onKeyDown={(event) => {
            if (menuOpen && event.key === 'Escape' && !event.defaultPrevented) {
              setMenuOpen(false);
              menuTrigger.current?.focus();
            }
          }}
        >
          <header className="workspace-header">
            <Link className="vb-brand" to={postsHref}>
              {t('config.owner')}
            </Link>
            {slate && (
              <nav className="workspace-quick-links" aria-label={t('ownerAppearance.quickActions')}>
                <Link to={`/${locale}/admin/new`}>
                  <Icon name="plus" size={16} />
                  <span>{t('owner.new')}</span>
                </Link>
                <a href={siteHref}>
                  <Icon name="eye" size={18} />
                  {t('auth.viewSite')}
                </a>
              </nav>
            )}
            <button
              type="button"
              className="vb-icon workspace-menu-trigger"
              ref={menuTrigger}
              aria-label={t('nav.menu')}
              aria-expanded={menuOpen}
              aria-controls={menuID}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <Icon name="menu" size={20} />
            </button>
            <div className="config-actions workspace-actions">
              <OwnerLanguageMenu path={path} />
              <Button
                href={siteHref}
                size="sm"
                className={slate ? 'workspace-mobile-view' : undefined}
              >
                {t('auth.viewSite')}
              </Button>
              <button
                type="button"
                className="vb-icon"
                aria-label={t('nav.theme')}
                onClick={toggle}
              >
                <Icon name="moon" />
              </button>
              <Button
                variant="quiet"
                size="sm"
                disabled={busy || signingOut || !csrf}
                onClick={() => void signOut()}
              >
                {t('auth.signout')}
              </Button>
            </div>
          </header>
          <div className="workspace-navigation" ref={menu} id={menuID} data-menu-open={menuOpen}>
            {slate && (
              <Link className="vb-brand workspace-rail-brand" to={postsHref}>
                <Icon name="split" size={22} />
                {t('config.owner')}
              </Link>
            )}
            <Link className="workspace-menu-new vb-link" to={`/${locale}/admin/new`}>
              {t('owner.new')}
            </Link>
            <OwnerNavigation
              current={current}
              showIcons={slate}
              contributions={catalog.data?.items}
              profileEnabled={configuration?.profile_enabled}
              layout={layout}
            />
          </div>
          <div className="workspace-content">
            {failed && (
              <p role="alert" className="owner-notice">
                {t('auth.network')}
              </p>
            )}
            <main id={mainId} className="workspace-main config-main" aria-busy={busy}>
              <ExtensionCatalog.Provider
                value={{ items: catalog.data?.items || [], refresh: catalog.retry }}
              >
                <DashboardLayoutContext.Provider
                  value={{ state: dashboard.data, error: dashboard.error, reload: dashboard.retry }}
                >
                  {children}
                </DashboardLayoutContext.Provider>
              </ExtensionCatalog.Provider>
            </main>
          </div>
        </div>
      </div>
    </OwnerAppearanceContext.Provider>
  );
}
