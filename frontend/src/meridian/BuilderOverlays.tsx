import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';

/** Overlays mount inside the workspace so they inherit the Meridian tokens. */
function overlayRoot() {
  return document.querySelector<HTMLElement>('.owner-workspace') ?? document.body;
}

export type QuickOption = {
  key: string;
  label: string;
  description: string;
  icon: IconName;
  disabled?: boolean;
};

/** A searchable block menu opened with "/" or an insert line. */
export function QuickInsert({
  anchor,
  options,
  pick,
  close,
}: {
  anchor: { top: number; left: number };
  options: QuickOption[];
  pick: (key: string) => void;
  close: () => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [position, setPosition] = useState(anchor);
  const box = useRef<HTMLDivElement>(null);
  const list = useId();
  const needle = query.trim().toLocaleLowerCase();
  const matches = options.filter(
    (option) =>
      !option.disabled &&
      (!needle || (option.label + ' ' + option.description).toLocaleLowerCase().includes(needle)),
  );
  const current = Math.min(active, Math.max(0, matches.length - 1));
  useLayoutEffect(() => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect) {
      return;
    }
    setPosition({
      top: Math.max(8, Math.min(anchor.top, window.innerHeight - rect.height - 8)),
      left: Math.max(8, Math.min(anchor.left, window.innerWidth - rect.width - 8)),
    });
  }, [anchor.top, anchor.left]);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) {
        close();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [close]);
  return createPortal(
    <div
      ref={box}
      className="m-quick-insert"
      role="dialog"
      aria-label={t('pageBlocks.add')}
      style={{ top: position.top, left: position.left }}
    >
      <label className="m-visual-library-search">
        <Icon name="search" size={16} />
        <input
          type="search"
          autoFocus
          role="combobox"
          aria-expanded="true"
          aria-controls={list}
          aria-activedescendant={matches[current] ? list + '-' + matches[current].key : undefined}
          aria-label={t('meridian.blocks.search')}
          placeholder={t('meridian.blocks.search')}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape' || event.key === 'Tab') {
              event.preventDefault();
              close();
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setActive((current + step + matches.length) % Math.max(1, matches.length));
            } else if (event.key === 'Enter' && matches[current]) {
              event.preventDefault();
              pick(matches[current].key);
            }
          }}
        />
      </label>
      <ul id={list} role="listbox" aria-label={t('pageBlocks.add')}>
        {matches.map((option, index) => (
          <li
            key={option.key}
            id={list + '-' + option.key}
            role="option"
            aria-selected={index === current}
            onPointerEnter={() => setActive(index)}
            onClick={() => pick(option.key)}
          >
            <span className="m-ico">
              <Icon name={option.icon} size={16} />
            </span>
            <span>
              <strong>{option.label}</strong>
              <small>{option.description}</small>
            </span>
          </li>
        ))}
        {!matches.length && <li className="m-quick-empty">{t('meridian.blocks.noMatches')}</li>}
      </ul>
    </div>,
    overlayRoot(),
  );
}

const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const mod = mac ? '⌘' : 'Ctrl';

export const builderShortcuts: [string, string[]][] = [
  ['meridian.keys.add', ['/']],
  ['meridian.keys.undo', [mod, 'Z']],
  ['meridian.keys.redo', [mod, '⇧', 'Z']],
  ['meridian.keys.duplicate', [mod, 'D']],
  ['meridian.keys.delete', ['Del']],
  ['meridian.keys.move', ['Alt', '↑', '↓']],
  ['meridian.keys.select', ['↑', '↓']],
  ['meridian.keys.save', [mod, 'S']],
  ['meridian.keys.preview', [mod, '⇧', 'P']],
  ['meridian.keys.close', ['Esc']],
  ['meridian.keys.help', ['?']],
];

export function ShortcutsDialog({ close }: { close: () => void }) {
  const { t } = useI18n();
  const ref = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className="m-shortcuts" aria-labelledby={title} onClose={close}>
      <header>
        <h2 id={title}>{t('meridian.keys.title')}</h2>
        <button
          type="button"
          className="m-icon-button"
          aria-label={t('meridian.keys.closeDialog')}
          onClick={() => ref.current?.close()}
        >
          <Icon name="close" size={16} />
        </button>
      </header>
      <dl>
        {builderShortcuts.map(([label, keys]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd dir="ltr">
              {keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </dialog>
  );
}

export type ToastMessage = {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
};

export function BuilderToast({
  toast,
  dismiss,
}: {
  toast: ToastMessage | undefined;
  dismiss: () => void;
}) {
  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = window.setTimeout(dismiss, 6000);
    return () => window.clearTimeout(timer);
  }, [toast, dismiss]);
  return createPortal(
    <div className="m-builder-toast" role="status" aria-live="polite">
      {toast && (
        <div key={toast.id}>
          <span>{toast.text}</span>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.run();
                dismiss();
              }}
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </div>,
    overlayRoot(),
  );
}
