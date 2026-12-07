import { createContext, useContext, useState } from 'react';
import { useI18n } from '../../../../ui/src/i18n/I18nProvider';

export const adminThemes = ['classic', 'slate', 'meridian'] as const;
const themes = adminThemes;

export type AdminTheme = (typeof themes)[number];

/** The dashboard theme for an owner who has not chosen one. */
export const defaultAdminTheme: AdminTheme = 'meridian';

// Slate and Meridian share the rail layout; Classic keeps the top navigation.
export function usesRail(theme: AdminTheme) {
  return theme !== 'classic';
}

function readTheme(value: string | null): AdminTheme | undefined {
  if (value === 'sidebar') {
    return 'slate';
  }
  return themes.find((theme) => theme === value);
}

const ownerThemeStorageKey = 'modawana.adminTheme';

export const OwnerAppearanceContext = createContext<{
  theme: AdminTheme;
  selectTheme: (theme: AdminTheme) => void;
  clearTheme: () => void;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
} | null>(null);

export function useOwnerAppearance(preferred?: AdminTheme) {
  // The header menu moves when the theme changes its frame; keep it open across the move.
  const [menuOpen, setMenuOpen] = useState(false);
  const [override, setTheme] = useState<AdminTheme | undefined>(() => {
    try {
      return readTheme(localStorage.getItem(ownerThemeStorageKey));
    } catch {
      return undefined;
    }
  });

  function selectTheme(next: AdminTheme) {
    setTheme(next);
    try {
      localStorage.setItem(ownerThemeStorageKey, next);
    } catch {
      // A browser that blocks storage can still apply the choice on this page.
    }
  }

  function clearTheme() {
    setTheme(undefined);
    try {
      localStorage.removeItem(ownerThemeStorageKey);
    } catch {
      // An unavailable browser preference does not affect the saved layout.
    }
  }

  return {
    theme: override ?? preferred ?? defaultAdminTheme,
    selectTheme,
    clearTheme,
    menuOpen,
    setMenuOpen,
  };
}

/** The admin theme in use, or Classic outside the owner workspace. */
export function useAdminTheme(): AdminTheme {
  return useContext(OwnerAppearanceContext)?.theme ?? 'classic';
}

export function useOwnerAppearanceContext() {
  const appearance = useContext(OwnerAppearanceContext);
  if (!appearance) {
    throw new Error('Owner appearance settings require the owner workspace');
  }
  return appearance;
}

export function OwnerAppearanceSettings() {
  const { t } = useI18n();
  const appearance = useOwnerAppearanceContext();
  return (
    <section className="owner-panel owner-appearance">
      <h2>{t('ownerAppearance.title')}</h2>
      <label className="owner-appearance-field">
        <span>{t('ownerAppearance.theme')}</span>
        <select
          value={appearance.theme}
          onChange={(event) => appearance.selectTheme(readTheme(event.target.value) ?? 'classic')}
        >
          {themes.map((theme) => (
            <option key={theme} value={theme}>
              {t('ownerAppearance.' + theme)}
            </option>
          ))}
        </select>
      </label>
      <p>{t('ownerAppearance.help')}</p>
    </section>
  );
}
