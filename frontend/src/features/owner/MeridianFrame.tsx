import {
  createContext,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { builtinThemes } from '../../api/configuration';
import { useI18n } from '../../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../../ui/src/components/Icon';
import { usePublicConfiguration } from '../configuration/PublicConfiguration';
import { MeridianAppearanceMenu } from '../../meridian/AppearanceMenu';
import { MeridianLanguageMenu } from '../../meridian/LanguageMenu';
import { isSettingsArea } from '../../meridian/SettingsTabs';

export type MeridianCrumb = { label: string; href?: string };

/** Lets a Meridian screen replace the top bar's breadcrumb trail. */
export const MeridianCrumbs = createContext<(trail: MeridianCrumb[] | undefined) => void>(() => {});

export function useMeridianCrumbs(trail: MeridianCrumb[]) {
  const set = useContext(MeridianCrumbs);
  const signature = JSON.stringify(trail);
  useEffect(() => {
    set(trail);
    return () => set(undefined);
  }, [signature]);
}

export type MeridianPage = {
  id: string;
  label: string;
  path: string;
  icon: IconName;
  group: string;
};

const mod =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

function useDismiss(open: boolean, close: () => void, inside: RefObject<HTMLElement | null>[]) {
  useEffect(() => {
    if (!open) {
      return;
    }
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
      }
    };
    const outside = (event: PointerEvent) => {
      if (!inside.some((ref) => ref.current?.contains(event.target as Node))) {
        close();
      }
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);
}

function NewMenu() {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useDismiss(open, () => setOpen(false), [trigger, menu]);
  useEffect(() => {
    if (open) {
      menu.current?.querySelector('a')?.focus();
    }
  }, [open]);
  const items: [string, string][] = [
    ['kind.article', `/${locale}/admin/new`],
    ['kind.page', `/${locale}/admin/new?kind=page`],
    ['owner.collections', `/${locale}/admin/collections`],
    ['kind.product', `/${locale}/admin/store/new?language=${locale}`],
  ];
  return (
    <div className="m-split">
      <Link className="m-btn m-btn-primary" to={`/${locale}/admin/new`}>
        <Icon name="plus" size={16} />
        <span className="m-btn-label">{t('meridian.new')}</span>
      </Link>
      <button
        type="button"
        className="m-btn m-btn-primary"
        ref={trigger}
        aria-label={t('meridian.moreNew')}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="down" size={16} />
      </button>
      {open && (
        <div
          className="m-popover m-menu"
          id={id}
          ref={menu}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              trigger.current?.focus();
            }
          }}
        >
          {items.map(([label, to]) => (
            <Link key={label} to={to} onClick={() => setOpen(false)}>
              {t(label)}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function CommandPalette({ pages, onClose }: { pages: MeridianPage[]; onClose: () => void }) {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const create: MeridianPage[] = [
    {
      id: 'new-article',
      label: t('kind.article'),
      path: `/${locale}/admin/new`,
      icon: 'plus',
      group: 'create',
    },
    {
      id: 'new-page',
      label: t('kind.page'),
      path: `/${locale}/admin/new?kind=page`,
      icon: 'plus',
      group: 'create',
    },
    {
      id: 'new-product',
      label: t('kind.product'),
      path: `/${locale}/admin/store/new?language=${locale}`,
      icon: 'plus',
      group: 'create',
    },
  ];
  const needle = query.trim().toLocaleLowerCase(locale);
  const results = [...pages.map((page) => ({ ...page, group: 'go' })), ...create].filter(
    (item) => !needle || item.label.toLocaleLowerCase(locale).includes(needle),
  );
  const current = Math.min(active, Math.max(results.length - 1, 0));
  function open(item: MeridianPage) {
    onClose();
    navigate(item.path);
  }
  return (
    <div
      className="m-palette"
      onPointerDown={(event) => {
        if (!box.current?.contains(event.target as Node)) {
          onClose();
        }
      }}
    >
      <div
        className="m-palette-box"
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={t('meridian.searchLabel')}
      >
        <div className="m-palette-input">
          <Icon name="search" size={18} />
          <input
            autoFocus
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={id}
            aria-activedescendant={results.length ? `${id}-${current}` : undefined}
            aria-label={t('meridian.searchLabel')}
            placeholder={t('meridian.searchLabel')}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setActive((current + 1) % Math.max(results.length, 1));
              } else if (event.key === 'ArrowUp') {
                event.preventDefault();
                setActive((current - 1 + results.length) % Math.max(results.length, 1));
              } else if (event.key === 'Enter' && results[current]) {
                event.preventDefault();
                open(results[current]);
              } else if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              }
            }}
          />
        </div>
        <div
          className="m-palette-list"
          id={id}
          role="listbox"
          aria-label={t('meridian.searchLabel')}
        >
          {results.length === 0 && <p className="m-palette-empty">{t('meridian.noResults')}</p>}
          {results.map((item, index) => (
            <div key={item.id} role="presentation">
              {(index === 0 || results[index - 1].group !== item.group) && (
                <div className="m-palette-group" role="presentation">
                  {t(item.group === 'go' ? 'meridian.goTo' : 'meridian.create')}
                </div>
              )}
              <div
                id={`${id}-${index}`}
                role="option"
                aria-selected={index === current}
                className="m-palette-item"
                onPointerMove={() => setActive(index)}
                onClick={() => open(item)}
              >
                <Icon name={item.icon} size={16} />
                <span dir="auto">{item.label}</span>
              </div>
            </div>
          ))}
        </div>
        <div className="m-palette-foot" aria-hidden="true">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> {t('meridian.move')}
          </span>
          <span>
            <kbd>Enter</kbd> {t('meridian.open')}
          </span>
          <span>
            <kbd>Esc</kbd> {t('meridian.close')}
          </span>
        </div>
      </div>
    </div>
  );
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return (
    words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '').slice(0, 2)
  ).toLocaleUpperCase();
}

/** The Meridian sidebar: site, jump palette, navigation and the owner. */
export function MeridianSidebar({
  id,
  asideRef,
  open,
  onClose,
  pages,
  navigation,
  siteHref,
  signOutDisabled,
  onSignOut,
}: {
  id: string;
  asideRef: RefObject<HTMLDivElement | null>;
  open: boolean;
  onClose: () => void;
  pages: MeridianPage[];
  navigation: ReactNode;
  siteHref: string;
  signOutDisabled: boolean;
  onSignOut: () => void;
}) {
  const { locale, t } = useI18n();
  const { data: configuration } = usePublicConfiguration();
  const [palette, setPalette] = useState(false);
  const searchButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPalette(true);
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  const site = configuration?.site;
  const siteName = useSiteName();
  const theme = site?.public_theme ?? 'classic';
  const themeName = (builtinThemes as readonly string[]).includes(theme)
    ? t('publicTheme.' + theme)
    : undefined;
  const profileName =
    configuration?.profile.name?.[locale]?.trim() || configuration?.profile.name?.en?.trim() || '';
  const logo =
    site?.logo_mode === 'image' && site.logo_media_id ? (
      <img src={'/media/' + encodeURIComponent(site.logo_media_id)} alt="" />
    ) : (
      site?.monogram?.trim() || initials(siteName).slice(0, 1)
    );
  return (
    <>
      <aside className="m-side" id={id} ref={asideRef} aria-label={t('meridian.workspace')}>
        <a className="m-site" href={siteHref}>
          <span className="m-site-logo" aria-hidden="true">
            {logo}
          </span>
          <span className="m-site-name">
            <strong dir="auto">{siteName}</strong>
            <small>
              <i className="m-live" aria-hidden="true" />
              {themeName ? t('meridian.liveTheme', { theme: themeName }) : t('meridian.live')}
            </small>
          </span>
          <Icon name="external" size={16} />
        </a>
        <button
          type="button"
          className="m-side-search"
          ref={searchButton}
          aria-keyshortcuts="Meta+K Control+K"
          onClick={() => setPalette(true)}
        >
          <Icon name="search" size={16} />
          <span>{t('meridian.search')}</span>
          <kbd aria-hidden="true">{mod}</kbd>
          <kbd aria-hidden="true">K</kbd>
        </button>
        <div className="m-nav">{navigation}</div>
        <div className="m-me">
          <span className="m-avatar" aria-hidden="true">
            {configuration?.profile.portrait_media_id ? (
              <img
                src={'/media/' + encodeURIComponent(configuration.profile.portrait_media_id)}
                alt=""
              />
            ) : (
              initials(profileName || siteName)
            )}
          </span>
          <div>
            <strong dir="auto">{profileName || siteName}</strong>
            <small>{t('meridian.owner')}</small>
          </div>
          <button
            type="button"
            className="m-icon-btn"
            aria-label={t('auth.signout')}
            title={t('auth.signout')}
            disabled={signOutDisabled}
            onClick={onSignOut}
          >
            <Icon name="logout" size={16} className="m-flip" />
          </button>
        </div>
      </aside>
      {open && <div className="m-scrim" onClick={onClose} />}
      {palette && (
        <CommandPalette
          pages={pages}
          onClose={() => {
            setPalette(false);
            searchButton.current?.focus();
          }}
        />
      )}
    </>
  );
}

function useSiteName() {
  const { t } = useI18n();
  const { data: configuration } = usePublicConfiguration();
  return configuration?.site.wordmark?.trim() || t('config.owner');
}

/** The Meridian top bar: menu button, breadcrumbs and workspace actions. */
export function MeridianTopBar({
  current,
  pages,
  menuId,
  menuOpen,
  menuButtonRef,
  onToggleMenu,
  siteHref,
  languagePath,
  trail,
}: {
  current: string;
  pages: MeridianPage[];
  trail?: MeridianCrumb[];
  menuId: string;
  menuOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onToggleMenu: () => void;
  siteHref: string;
  languagePath: string;
}) {
  const { locale, t } = useI18n();
  const siteName = useSiteName();
  const page = pages.find((item) => item.id === current);
  const underSettings = current !== 'settings' && isSettingsArea(current);
  const crumbs: MeridianCrumb[] | undefined = underSettings
    ? [
        { label: t('owner.settings'), href: `/${locale}/admin/settings` },
        ...(trail ?? [{ label: page?.label ?? '' }]),
      ]
    : trail;
  return (
    <header className="m-top">
      <button
        type="button"
        className="m-icon-btn m-menu-btn"
        ref={menuButtonRef}
        aria-label={t('nav.menu')}
        aria-expanded={menuOpen}
        aria-controls={menuId}
        onClick={onToggleMenu}
      >
        <Icon name="menu" size={18} />
      </button>
      <nav className="m-crumbs" aria-label={t('meridian.breadcrumb')}>
        {crumbs ? (
          crumbs.map((crumb, index) => (
            <span className="m-crumb" key={index}>
              {index > 0 && <span aria-hidden="true">/</span>}
              {crumb.href ? (
                <Link to={crumb.href} dir="auto">
                  {crumb.label}
                </Link>
              ) : (
                <b aria-current="page" dir="auto">
                  {crumb.label}
                </b>
              )}
            </span>
          ))
        ) : (
          <>
            <Link to={`/${locale}/admin/dashboard`} dir="auto">
              {siteName}
            </Link>
            {page && current !== 'dashboard' && (
              <>
                <span aria-hidden="true">/</span>
                <b aria-current="page" dir="auto">
                  {page.label}
                </b>
              </>
            )}
          </>
        )}
      </nav>
      <div className="m-top-actions">
        <MeridianLanguageMenu path={languagePath} />
        <MeridianAppearanceMenu />
        <a className="m-btn m-btn-quiet m-view-site" href={siteHref}>
          <Icon name="external" size={16} />
          <span className="m-btn-label">{t('auth.viewSite')}</span>
        </a>
        <NewMenu />
      </div>
    </header>
  );
}
