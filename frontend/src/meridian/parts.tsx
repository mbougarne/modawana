import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { useMediaUpload } from '../features/configuration/controls';
import { useFieldIssue } from '../features/configuration/ValidationIssues';

// Building blocks for Meridian screens. They follow the Meridian design and
// use only Meridian classes (m-*), so no other admin theme shapes them.

export function MButton({
  children,
  icon,
  tone,
  size,
  className = '',
  ...props
}: {
  children?: ReactNode;
  icon?: IconName;
  tone?: 'primary' | 'quiet' | 'danger' | 'ai';
  size?: 'sm';
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`m-btn${tone ? ' m-btn-' + tone : ''}${size ? ' m-btn-sm' : ''} ${className}`}
      {...props}
    >
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

/** A main-column card that opens and closes from its header. */
export function MCard({
  id,
  title,
  note,
  children,
}: {
  id: string;
  title: ReactNode;
  note?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const body = useId();
  return (
    <section className="m-card" id={id} data-open={open} aria-labelledby={id + '-title'}>
      <h2 className="m-card-head">
        <button
          type="button"
          id={id + '-title'}
          aria-expanded={open}
          aria-controls={body}
          onClick={() => setOpen(!open)}
        >
          <Icon name="down" size={16} />
          <span>{title}</span>
        </button>
        {note !== undefined && <span className="m-card-note">{note}</span>}
      </h2>
      <div className="m-card-body" id={body} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/** A sidebar section that opens and closes from its header. */
export function MPanel({ title, children }: { title: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const body = useId();
  return (
    <section className="m-insp" data-open={open}>
      <h2 className="m-insp-head">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={body}
          onClick={() => setOpen(!open)}
        >
          <span>{title}</span>
          <Icon name="down" size={16} />
        </button>
      </h2>
      <div className="m-insp-body" id={body} hidden={!open}>
        {children}
      </div>
    </section>
  );
}

/** Label, optional counter and help around one control. */
export function MField({
  label,
  counter,
  over,
  help,
  children,
  id,
}: {
  label: ReactNode;
  counter?: string;
  over?: boolean;
  help?: ReactNode;
  children: (props: { id: string; 'aria-describedby'?: string }) => ReactNode;
  id?: string;
}) {
  const generated = useId();
  const control = id ?? generated;
  const helpId = help ? control + '-help' : undefined;
  return (
    <div className="m-field">
      <span className="m-field-label">
        <label htmlFor={control}>{label}</label>
        {counter && (
          <em className="m-counter" data-over={over}>
            <bdi>{counter}</bdi>
          </em>
        )}
      </span>
      {children({ id: control, 'aria-describedby': helpId })}
      {help && (
        <small id={helpId} className="m-field-help">
          {help}
        </small>
      )}
    </div>
  );
}

export function MChip({
  children,
  tone,
}: {
  children: ReactNode;
  tone?: 'ok' | 'warn' | 'bad' | 'info';
}) {
  return <span className={'m-chip' + (tone ? ' m-chip-' + tone : '')}>{children}</span>;
}

export function MSwitch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="m-switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

/** The sticky bar above an editor: back, state, languages and actions. */
export function MEditorBar({
  back,
  backLabel,
  kind,
  state,
  saved,
  languages,
  children,
}: {
  back: string;
  backLabel: string;
  kind: ReactNode;
  state: ReactNode;
  saved: boolean;
  languages?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="m-ed-bar">
      <Link className="m-icon-btn m-ed-back" to={back} aria-label={backLabel}>
        <Icon name="chevron" size={18} />
      </Link>
      <div className="m-ed-meta">
        <strong>{kind}</strong>
        <span className="m-save-state" data-saved={saved}>
          {state}
        </span>
      </div>
      {languages}
      <div className="m-ed-actions">{children}</div>
    </div>
  );
}

/** Language switcher for an editor; the current language is marked. */
export function MLanguages({
  items,
}: {
  items: {
    code: string;
    href: string;
    current: boolean;
    state?: string;
    tone?: string;
    /** Shown but not yet openable, for example before the source is saved. */
    disabled?: string;
  }[];
}) {
  const { t } = useI18n();
  return (
    <nav className="m-lang-tabs" aria-label={t('foundation.language')}>
      {items.map((item) =>
        item.disabled ? (
          <span
            key={item.code}
            lang={item.code}
            title={item.disabled}
            aria-disabled="true"
            aria-current={item.current ? 'page' : undefined}
          >
            <b>{item.code.toUpperCase()}</b>
            {item.state && (
              <span className="m-state" data-state={item.tone ?? 'ok'}>
                {item.state}
              </span>
            )}
          </span>
        ) : (
          <Link
            key={item.code}
            to={item.href}
            lang={item.code}
            title={t('language.' + item.code)}
            aria-current={item.current ? 'page' : undefined}
          >
            <b>{item.code.toUpperCase()}</b>
            {item.state && (
              <span className="m-state" data-state={item.tone ?? 'ok'}>
                {item.state}
              </span>
            )}
          </Link>
        ),
      )}
    </nav>
  );
}

/** A public address: fixed prefix and an editable slug in one box. */
export function MSlug({
  prefix,
  value,
  onChange,
  label,
  help,
}: {
  prefix: string;
  value: string;
  onChange: (value: string) => void;
  label: string;
  help?: ReactNode;
}) {
  const id = useId();
  return (
    <div className="m-slug-line">
      <div className="m-slug-box">
        <bdi className="m-slug-prefix" dir="ltr">
          {prefix}
        </bdi>
        <input
          id={id}
          aria-label={label}
          aria-describedby={help ? id + '-help' : undefined}
          dir="auto"
          spellCheck={false}
          maxLength={160}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <Icon name="link" size={16} />
      </div>
      {help && <small id={id + '-help'}>{help}</small>}
    </div>
  );
}

/** A compact Markdown toolbar for short descriptions. */
export function MMarkdownTools({
  actions,
  onEdit,
}: {
  actions: ('bold' | 'italic' | 'strike' | 'ul')[];
  onEdit: (action: 'bold' | 'italic' | 'strike' | 'ul') => void;
}) {
  const { t } = useI18n();
  return (
    <div className="m-md-toolbar m-md-compact" role="toolbar" aria-label={t('editor.formatting')}>
      {actions.map((action) => (
        <button
          key={action}
          type="button"
          title={t('toolbar.' + action)}
          aria-label={t('toolbar.' + action)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onEdit(action)}
        >
          <Icon name={action} size={16} />
        </button>
      ))}
    </div>
  );
}

/** Segmented tabs for an editor's views; arrow keys move between them. */
export function MTabs({
  tabs,
  current,
  onChange,
  label,
}: {
  tabs: { key: string; label: string; count?: number; controls?: string }[];
  current: string;
  onChange: (key: string) => void;
  label: string;
}) {
  const { dir } = useI18n();
  return (
    <div
      className="m-seg"
      role="tablist"
      aria-label={label}
      onKeyDown={(event) => {
        const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
        if (!keys.includes(event.key)) {
          return;
        }
        const buttons = [
          ...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
        ];
        const index = buttons.indexOf(event.target as HTMLButtonElement);
        if (index < 0) {
          return;
        }
        event.preventDefault();
        const step = (event.key === 'ArrowRight' ? 1 : -1) * (dir === 'rtl' ? -1 : 1);
        const next =
          event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? buttons.length - 1
              : (index + step + buttons.length) % buttons.length;
        buttons[next].focus();
        onChange(tabs[next].key);
      }}
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          id={'tab-' + tab.key}
          aria-controls={tab.controls ?? 'panel-' + tab.key}
          aria-selected={tab.key === current}
          tabIndex={tab.key === current ? 0 : -1}
          onClick={() => onChange(tab.key)}
        >
          {tab.label}
          {tab.count !== undefined && (
            <span className="m-seg-count" aria-hidden="true">
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Tags as chips; Enter adds the one matching tag or creates a new one. */
export function MTagInput({
  value,
  terms,
  onChange,
  onCreate,
  max = 8,
  disabled,
}: {
  value: string[];
  terms: { key: string; label: string }[];
  onChange: (keys: string[]) => void;
  onCreate: (label: string) => Promise<void>;
  max?: number;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const help = useId();
  const needle = search.trim().toLocaleLowerCase();
  const matches = terms.filter(
    (term) =>
      !value.includes(term.key) &&
      (term.key + ' ' + term.label).toLocaleLowerCase().includes(needle),
  );
  const exact = matches.find((term) => term.label.toLocaleLowerCase() === needle);
  function add(key: string) {
    if (value.length < max && !value.includes(key)) {
      onChange([...value, key]);
      setSearch('');
    }
  }
  async function enter() {
    if (!needle || value.length >= max) {
      return;
    }
    if (exact || matches.length === 1) {
      add((exact ?? matches[0]).key);
      return;
    }
    if (!matches.length) {
      setBusy(true);
      try {
        await onCreate(search.trim());
        setSearch('');
      } finally {
        setBusy(false);
      }
    }
  }
  return (
    <div className="m-tags">
      <div className="m-tag-input">
        {value.map((key) => {
          const label = terms.find((term) => term.key === key)?.label || key;
          return (
            <span className="m-tag-chip" key={key}>
              <bdi>{label}</bdi>
              <button
                type="button"
                aria-label={t('tag.remove', { tag: label })}
                onClick={() => onChange(value.filter((item) => item !== key))}
              >
                ×
              </button>
            </span>
          );
        })}
        <input
          type="search"
          aria-label={t('meridian.addTag')}
          aria-describedby={help}
          placeholder={t('meridian.addTag')}
          value={search}
          disabled={disabled || busy || value.length >= max}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void enter();
            }
          }}
        />
      </div>
      {needle && matches.length > 0 && (
        <div className="m-tag-suggest">
          {matches.slice(0, 5).map((term) => (
            <button type="button" key={term.key} onClick={() => add(term.key)}>
              + <bdi>{term.label}</bdi>
            </button>
          ))}
        </div>
      )}
      <small className="m-field-help" id={help}>
        {t('meridian.tagHelp')} · {value.length}/{max}
      </small>
    </div>
  );
}

/** An image setting: the current image, upload, choose from the library or remove. */
export function MMediaField({
  label,
  purpose,
  value,
  onChange,
  csrf,
}: {
  label: string;
  purpose: 'logo' | 'favicon' | 'portrait' | 'banner';
  value: string;
  onChange: (value: string) => void;
  csrf: string;
}) {
  const { t } = useI18n();
  const issue = useFieldIssue(purpose + '_media_id');
  const media = useMediaUpload(purpose, onChange, csrf);
  const [picking, setPicking] = useState(false);
  const id = useId();
  return (
    <div className="m-field m-media-field" {...issue}>
      <span className="m-field-label">{label}</span>
      <div className="m-media-row">
        <span className="m-media-thumb">
          {value ? <img src={'/media/' + value} alt={label} /> : <Icon name="image" size={20} />}
        </span>
        <div className="m-row-actions">
          <label className="m-btn m-btn-sm">
            <input
              type="file"
              className="m-sr-only"
              accept="image/png,image/jpeg,image/webp"
              disabled={media.busy}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  void media.upload(file);
                }
                event.target.value = '';
              }}
            />
            <Icon name="upload" size={16} />
            {t('config.upload')}
          </label>
          <MButton
            size="sm"
            aria-expanded={picking}
            aria-controls={id}
            onClick={() => {
              setPicking(!picking);
              if (!picking && !media.items.length) {
                void media.load();
              }
            }}
          >
            {t('config.chooseExisting')}
          </MButton>
          {value && (
            <MButton size="sm" tone="quiet" onClick={() => onChange('')}>
              {t('config.remove')}
            </MButton>
          )}
        </div>
      </div>
      <small className="m-field-help">
        {t('config.uploadLimit', { n: purpose === 'portrait' || purpose === 'banner' ? 10 : 1 })}
      </small>
      {media.busy && <progress aria-label={t('config.upload')} max={100} value={media.progress} />}
      {picking && (
        <div className="m-media-picker" id={id}>
          {media.items.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === value}
              aria-label={item.filename}
              title={item.filename}
              onClick={() => onChange(item.id)}
            >
              <img src={'/media/' + item.id} alt="" />
            </button>
          ))}
          {media.next && (
            <MButton size="sm" onClick={() => void media.load(media.next)}>
              {t('config.more')}
            </MButton>
          )}
        </div>
      )}
      {media.error && (
        <small className="m-field-error" role="alert">
          {t(media.error)}
        </small>
      )}
    </div>
  );
}
