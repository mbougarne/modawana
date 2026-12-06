import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';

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
  items: { code: string; href: string; current: boolean; state?: string; tone?: string }[];
}) {
  const { t } = useI18n();
  return (
    <nav className="m-lang-tabs" aria-label={t('foundation.language')}>
      {items.map((item) => (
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
      ))}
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
