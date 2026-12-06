import { useEffect, useId, useRef } from 'react';
import { useI18n } from '../../../../ui/src/i18n/I18nProvider';
import { useTheme, type ThemeChoice } from '../../../../ui/src/theme/ThemeProvider';
import { Icon } from '../../../../ui/src/components/Icon';
import { adminThemes, useOwnerAppearanceContext } from './OwnerAppearance';

const modes: ThemeChoice[] = ['light', 'dark', 'system'];

// Colour mode and dashboard theme in the workspace header. Colour mode uses
// ThemeProvider (System clears the stored choice); the theme uses the same
// browser preference as the Admin appearance settings.
export function OwnerAppearanceMenu() {
  const { t } = useI18n();
  const { choice, setChoice } = useTheme();
  const appearance = useOwnerAppearanceContext();
  const { menuOpen: open, setMenuOpen: setOpen } = appearance;
  // Mounting already open means a theme choice moved the menu to another frame.
  const moved = useRef(open);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const choice = moved.current ? `input[value="${appearance.theme}"]` : 'input:checked';
    moved.current = false;
    menu.current?.querySelector<HTMLInputElement>(choice)?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const outside = (event: PointerEvent) => {
      if (
        !menu.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [open]);

  return (
    <div className="owner-appearance-menu">
      <button
        type="button"
        className="vb-icon"
        ref={trigger}
        aria-label={
          appearance.theme === 'meridian'
            ? t('ownerAppearance.menuMode', { mode: t('ownerAppearance.' + choice) })
            : t('ownerAppearance.menu')
        }
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Icon
          name={
            appearance.theme !== 'meridian'
              ? 'moon'
              : choice === 'light'
                ? 'modeLight'
                : choice === 'dark'
                  ? 'modeDark'
                  : 'modeSystem'
          }
        />
      </button>
      {open && (
        <div id={id} ref={menu} className="owner-appearance-popover">
          <fieldset>
            <legend>{t('ownerAppearance.colourMode')}</legend>
            <div className="owner-appearance-modes">
              {modes.map((mode) => (
                <label key={mode}>
                  <input
                    type="radio"
                    name={id + '-mode'}
                    value={mode}
                    checked={choice === mode}
                    onChange={() => setChoice(mode)}
                  />
                  {t('ownerAppearance.' + mode)}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>{t('ownerAppearance.theme')}</legend>
            {adminThemes.map((theme) => (
              <label key={theme}>
                <input
                  type="radio"
                  name={id + '-theme'}
                  value={theme}
                  checked={appearance.theme === theme}
                  onChange={() => appearance.selectTheme(theme)}
                />
                <span className="owner-appearance-mini" data-mini={theme} aria-hidden="true">
                  <i />
                  <b />
                  <b />
                  <b />
                </span>
                {t('ownerAppearance.' + theme)}
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </div>
  );
}
