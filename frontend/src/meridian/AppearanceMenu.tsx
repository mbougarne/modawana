import { useEffect, useId, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { useTheme, type ThemeChoice } from '../../../ui/src/theme/ThemeProvider';
import { Icon } from '../../../ui/src/components/Icon';
import { adminThemes, useOwnerAppearanceContext } from '../features/owner/OwnerAppearance';

const modes: ThemeChoice[] = ['light', 'dark', 'system'];
const modeIcons = { light: 'modeLight', dark: 'modeDark', system: 'modeSystem' } as const;

/** The Meridian appearance popover: colour mode and dashboard theme. */
export function MeridianAppearanceMenu() {
  const { locale, t } = useI18n();
  const { choice, setChoice } = useTheme();
  const appearance = useOwnerAppearanceContext();
  const { menuOpen: open, setMenuOpen: setOpen } = appearance;
  // Mounting already open means a theme choice moved the menu here from another frame.
  const moved = useRef(open);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const focus = moved.current
      ? `[data-theme-pick="${appearance.theme}"]`
      : '[role="radio"][aria-checked="true"]';
    moved.current = false;
    popover.current?.querySelector<HTMLElement>(focus)?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const outside = (event: PointerEvent) => {
      if (
        !popover.current?.contains(event.target as Node) &&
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
    <div className="m-pop-anchor">
      <button
        type="button"
        className="m-icon-btn m-appearance-btn"
        ref={trigger}
        aria-label={t('ownerAppearance.menuMode', { mode: t('ownerAppearance.' + choice) })}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <Icon name={modeIcons[choice]} size={18} />
      </button>
      {open && (
        <div
          id={id}
          ref={popover}
          className="m-popover m-appearance-pop"
          role="dialog"
          aria-labelledby={id + '-title'}
        >
          <header>
            <span id={id + '-title'}>{t('ownerAppearance.menu')}</span>
            <Link
              className="m-btn m-btn-sm m-btn-quiet"
              to={`/${locale}/admin/layout`}
              onClick={() => setOpen(false)}
            >
              {t('meridian.allOptions')}
            </Link>
          </header>
          <div className="m-pop-body">
            <div className="m-pick">
              <span className="m-pick-label" id={id + '-mode'}>
                {t('meridian.colourMode')}
              </span>
              <div className="m-seg m-seg-full" role="radiogroup" aria-labelledby={id + '-mode'}>
                {modes.map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    className="m-seg-button"
                    data-mode={mode}
                    aria-checked={choice === mode}
                    onClick={() => setChoice(mode)}
                  >
                    {t(mode === 'system' ? 'meridian.modeSystem' : 'ownerAppearance.' + mode)}
                  </button>
                ))}
              </div>
            </div>
            <div className="m-pick">
              <span className="m-pick-label" id={id + '-theme'}>
                {t('ownerAppearance.theme')}
              </span>
              <div className="m-theme-picks" role="radiogroup" aria-labelledby={id + '-theme'}>
                {[...adminThemes].reverse().map((theme) => (
                  <button
                    key={theme}
                    type="button"
                    role="radio"
                    className="m-theme-pick"
                    data-theme-pick={theme}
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
          </div>
        </div>
      )}
    </div>
  );
}
