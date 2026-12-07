import { useEffect, useId, useRef, useState } from 'react';
import { interfaceLocaleCodes } from '../../../ui/src/i18n/locales';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon } from '../../../ui/src/components/Icon';

/** The Meridian interface-language menu in the top bar. */
export function MeridianLanguageMenu({ path }: { path: string }) {
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) {
      return;
    }
    menu.current?.querySelector<HTMLElement>('[aria-current="page"], a')?.focus();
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
    <div className="m-pop-anchor">
      <button
        type="button"
        className="m-icon-btn m-lang-btn"
        ref={trigger}
        aria-label={t('foundation.language')}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((value) => !value)}
      >
        {locale === 'ar' ? 'ع' : locale.toUpperCase()}
      </button>
      {open && (
        <div id={id} ref={menu} className="m-popover m-menu">
          {interfaceLocaleCodes.map((code) => (
            <a
              key={code}
              href={`/${code}${path}`}
              lang={code}
              dir={code === 'ar' ? 'rtl' : 'ltr'}
              aria-current={code === locale ? 'page' : undefined}
            >
              <span>{t('language.' + code)}</span>
              {code === locale && <Icon name="check" size={16} />}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
