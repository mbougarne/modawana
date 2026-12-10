import { useId, useState } from 'react';
import { Icon } from '../../../ui/src/components/Icon';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import type {
  DesignFont,
  DesignStyle,
  DesignWeight,
  PageBlock,
  PageBlockDesign,
  PageBlockStyle,
  PageTheme,
} from '../api/content';
import type { BlockKind } from '../pages/admin/editor/pageBlocks';
import { MButton } from './parts';

/** Blocks whose copy reads well centered. */
const alignable = new Set<BlockKind>([
  'heading',
  'markdown',
  'quote',
  'features',
  'faq',
  'products',
  'content_list',
  'call_to_action',
  'button',
]);

export const designFonts: { id: DesignFont; name: string; served: boolean }[] = [
  { id: 'bricolage', name: 'Bricolage Grotesque', served: true },
  { id: 'plex', name: 'IBM Plex Sans', served: true },
  { id: 'mono', name: 'IBM Plex Mono', served: true },
  { id: 'book', name: 'Book serif', served: false },
  { id: 'classic', name: 'Classic serif', served: false },
  { id: 'humanist', name: 'Humanist sans', served: false },
  { id: 'grotesk', name: 'Grotesque', served: false },
];

const weights: DesignWeight[] = [400, 500, 600, 700];
const swatches = {
  text: ['#15171a', '#1d1f23', '#26241f', '#1d2a22', '#ffffff', '#eceae5'],
  accent: ['#1f5f5b', '#1f3a34', '#2b44c4', '#9a3b26', '#3f6b4a', '#6fc2b8', '#b45309'],
  background: ['#faf8f4', '#f1ede5', '#e6ece1', '#f1f3f8', '#1f3a34', '#121416'],
  tint: ['#f1ede5', '#f4f2ed', '#efece4', '#e6ece1', '#f1f3f8', '#1d2125'],
};

/** Presets set every page style at once; each option can then be changed. */
export const pagePresets: Record<string, Required<Omit<PageTheme, 'preset' | 'scale'>>> = {
  harbor: {
    background: '#faf8f4',
    tint: '#f1ede5',
    text: '#1d1f23',
    accent: '#1f5f5b',
    heading_font: 'book',
    body_font: 'plex',
    heading_weight: 500,
    buttons: 'pill',
    button_style: 'solid',
    width: 'standard',
    corners: 'soft',
    density: 'comfortable',
  },
  mercer: {
    background: '#ffffff',
    tint: '#f4f2ed',
    text: '#18181b',
    accent: '#1f3a34',
    heading_font: 'bricolage',
    body_font: 'plex',
    heading_weight: 600,
    buttons: 'rounded',
    button_style: 'solid',
    width: 'wide',
    corners: 'soft',
    density: 'comfortable',
  },
  nocturne: {
    background: '#121416',
    tint: '#1d2125',
    text: '#eceae5',
    accent: '#6fc2b8',
    heading_font: 'book',
    body_font: 'plex',
    heading_weight: 500,
    buttons: 'pill',
    button_style: 'solid',
    width: 'standard',
    corners: 'soft',
    density: 'comfortable',
  },
  paper: {
    background: '#fbfaf7',
    tint: '#efece4',
    text: '#26241f',
    accent: '#9a3b26',
    heading_font: 'classic',
    body_font: 'book',
    heading_weight: 400,
    buttons: 'square',
    button_style: 'outline',
    width: 'narrow',
    corners: 'square',
    density: 'airy',
  },
  meadow: {
    background: '#f4f6f1',
    tint: '#e6ece1',
    text: '#1d2a22',
    accent: '#3f6b4a',
    heading_font: 'humanist',
    body_font: 'humanist',
    heading_weight: 500,
    buttons: 'pill',
    button_style: 'solid',
    width: 'standard',
    corners: 'round',
    density: 'comfortable',
  },
  signal: {
    background: '#ffffff',
    tint: '#f1f3f8',
    text: '#13151b',
    accent: '#2b44c4',
    heading_font: 'grotesk',
    body_font: 'grotesk',
    heading_weight: 700,
    buttons: 'rounded',
    button_style: 'solid',
    width: 'wide',
    corners: 'soft',
    density: 'compact',
  },
};

function Seg<T extends string | number>({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: T | undefined;
  options: { value: T | undefined; label: string }[];
  change: (value: T | undefined) => void;
}) {
  const id = useId();
  return (
    <div className="m-field">
      <span className="m-field-label" id={id}>
        {label}
      </span>
      <div className="m-seg m-design-seg" role="radiogroup" aria-labelledby={id}>
        {options.map((option) => (
          <button
            key={String(option.value ?? 'default')}
            type="button"
            role="radio"
            className="m-seg-button"
            aria-checked={value === option.value}
            onClick={() => change(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

const colourPattern = /^#[0-9a-f]{6}$/;

function Colour({
  label,
  value,
  palette,
  inherit,
  change,
}: {
  label: string;
  value: string | undefined;
  palette: string[];
  inherit?: string;
  change: (value: string | undefined) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="m-field">
      <span className="m-field-label m-design-colour-head" id={id}>
        {label}
        {value && <code>{value}</code>}
      </span>
      <div className="m-design-swatches" role="radiogroup" aria-labelledby={id}>
        {inherit && (
          <button
            type="button"
            role="radio"
            className="m-design-swatch"
            data-swatch="inherit"
            aria-checked={!value}
            aria-label={inherit}
            title={inherit}
            onClick={() => change(undefined)}
          />
        )}
        {palette.map((colour) => (
          <button
            key={colour}
            type="button"
            role="radio"
            className="m-design-swatch"
            data-swatch={colour}
            aria-checked={value === colour}
            aria-label={colour}
            title={colour}
            onClick={() => change(colour)}
          />
        ))}
        <label
          className="m-design-swatch m-design-swatch-custom"
          title={t('meridian.design.custom')}
        >
          <span className="m-sr-only">{t('meridian.design.customColour', { name: label })}</span>
          <input
            type="color"
            value={value && colourPattern.test(value) ? value : '#1f5f5b'}
            onChange={(event) => change(event.target.value.toLowerCase())}
          />
        </label>
      </div>
    </div>
  );
}

function FontSelect({
  label,
  value,
  inherit,
  change,
}: {
  label: string;
  value: DesignFont | undefined;
  inherit: string;
  change: (value: DesignFont | undefined) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div className="m-field">
      <label className="m-field-label" htmlFor={id}>
        {label}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => change((event.target.value || undefined) as DesignFont | undefined)}
      >
        <option value="">{inherit}</option>
        {designFonts.map((font) => (
          <option key={font.id} value={font.id}>
            {font.name}
            {font.served ? '' : ' · ' + t('meridian.design.systemFont')}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Font, colour, button and corner choices shared by block and page styles. */
function StyleControls<S extends DesignStyle>({
  value,
  change,
  inherit,
}: {
  value: S;
  change: (value: S) => void;
  inherit: string;
}) {
  const { t } = useI18n();
  const set = <K extends keyof S>(key: K, next: S[K] | undefined) => {
    const copy = { ...value };
    if (next === undefined || next === '') {
      delete copy[key];
    } else {
      copy[key] = next;
    }
    change(copy);
  };
  const inheritOption = { value: undefined, label: inherit };
  return (
    <>
      <FontSelect
        label={t('meridian.design.headingFont')}
        value={value.heading_font}
        inherit={inherit}
        change={(next) => set('heading_font', next as S['heading_font'])}
      />
      <FontSelect
        label={t('meridian.design.bodyFont')}
        value={value.body_font}
        inherit={inherit}
        change={(next) => set('body_font', next as S['body_font'])}
      />
      <Seg
        label={t('meridian.design.headingWeight')}
        value={value.heading_weight}
        options={[
          inheritOption,
          ...weights.map((weight) => ({
            value: weight,
            label: t('meridian.design.weight.' + weight),
          })),
        ]}
        change={(next) => set('heading_weight', next as S['heading_weight'])}
      />
      <Seg
        label={t('meridian.design.textSize')}
        value={value.scale}
        options={[
          { value: 's' as const, label: t('meridian.design.small') },
          { value: undefined, label: t('meridian.design.standard') },
          { value: 'l' as const, label: t('meridian.design.large') },
        ]}
        change={(next) => set('scale', next as S['scale'])}
      />
      <Colour
        label={t('meridian.design.textColour')}
        value={value.text}
        palette={swatches.text}
        inherit={inherit}
        change={(next) => set('text', next as S['text'])}
      />
      <Colour
        label={t('meridian.design.accent')}
        value={value.accent}
        palette={swatches.accent}
        inherit={inherit}
        change={(next) => set('accent', next as S['accent'])}
      />
      <Seg
        label={t('meridian.design.buttonShape')}
        value={value.buttons}
        options={[
          inheritOption,
          ...(['square', 'rounded', 'pill'] as const).map((shape) => ({
            value: shape,
            label: t('meridian.design.button.' + shape),
          })),
        ]}
        change={(next) => set('buttons', next as S['buttons'])}
      />
      <Seg
        label={t('meridian.design.buttonStyle')}
        value={value.button_style}
        options={[
          inheritOption,
          ...(['solid', 'outline', 'soft'] as const).map((style) => ({
            value: style,
            label: t('meridian.design.buttonStyle.' + style),
          })),
        ]}
        change={(next) => set('button_style', next as S['button_style'])}
      />
      <Seg
        label={t('meridian.design.corners')}
        value={value.corners}
        options={[
          inheritOption,
          ...(['square', 'soft', 'round'] as const).map((corner) => ({
            value: corner,
            label: t('meridian.design.corner.' + corner),
          })),
        ]}
        change={(next) => set('corners', next as S['corners'])}
      />
    </>
  );
}

function compact<T extends object>(value: T): T | undefined {
  const entries = Object.entries(value).filter(([, item]) => item !== undefined && item !== '');
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
}

let copiedStyle: PageBlockStyle | undefined;

/** Design-tab controls stored in a block's design member. */
export function BlockDesignFields({
  block,
  kind,
  change,
  pickImage,
  blockStyles,
}: {
  block: PageBlock;
  kind?: BlockKind;
  change: (design: PageBlockDesign | undefined) => void;
  pickImage: () => void;
  blockStyles: boolean;
}) {
  const { t } = useI18n();
  const design = block.design ?? {};
  const [open, setOpen] = useState(!!design.style);
  const [copied, setCopied] = useState(!!copiedStyle);
  const panel = useId();
  const set = <K extends keyof PageBlockDesign>(key: K, value: PageBlockDesign[K] | undefined) => {
    const next = { ...design, [key]: value };
    if (key === 'image' && !value) {
      delete next.dim;
    }
    change(compact(next));
  };
  const style = design.style ?? {};
  const overrides = Object.keys(style).length;
  return (
    <div className="m-block-design">
      <div className="m-field">
        <span className="m-field-label">{t('meridian.design.backgroundImage')}</span>
        <div className="m-media-row">
          <span className="m-media-thumb">
            {design.image ? (
              <img src={'/media/' + design.image} alt="" />
            ) : (
              <Icon name="image" size={20} />
            )}
          </span>
          <div className="m-row-actions">
            <MButton size="sm" onClick={pickImage}>
              {t('pageBlocks.chooseImage')}
            </MButton>
            {design.image && (
              <MButton size="sm" tone="quiet" onClick={() => set('image', undefined)}>
                {t('pageBlocks.clearImage')}
              </MButton>
            )}
          </div>
        </div>
        {design.image && (
          <label className="m-design-range">
            <span>
              {t('meridian.design.dim')} · <output>{design.dim ?? 45}%</output>
            </span>
            <input
              type="range"
              min={0}
              max={85}
              step={5}
              value={design.dim ?? 45}
              onChange={(event) => set('dim', Number(event.target.value))}
            />
          </label>
        )}
      </div>
      <Seg
        label={t('meridian.design.tone')}
        value={design.tone}
        options={[
          { value: undefined, label: t('meridian.design.auto') },
          { value: 'dark' as const, label: t('meridian.design.dark') },
          { value: 'light' as const, label: t('meridian.design.light') },
        ]}
        change={(value) => set('tone', value)}
      />
      <Seg
        label={t('meridian.design.width')}
        value={design.width}
        options={[
          { value: 'narrow' as const, label: t('meridian.design.width.narrow') },
          { value: undefined, label: t('meridian.design.width.normal') },
          { value: 'wide' as const, label: t('meridian.design.width.wide') },
          { value: 'full' as const, label: t('meridian.design.width.full') },
        ]}
        change={(value) => set('width', value)}
      />
      <Seg
        label={t('meridian.design.spacing')}
        value={design.space}
        options={[
          { value: 's' as const, label: 'S' },
          { value: undefined, label: 'M' },
          { value: 'l' as const, label: 'L' },
          { value: 'xl' as const, label: 'XL' },
        ]}
        change={(value) => set('space', value)}
      />
      {kind && alignable.has(kind) && (
        <Seg
          label={t('meridian.design.align')}
          value={design.align}
          options={[
            { value: undefined, label: t('meridian.design.alignStart') },
            { value: 'center' as const, label: t('meridian.design.alignCenter') },
          ]}
          change={(value) => set('align', value)}
        />
      )}
      {blockStyles ? (
        <div className="m-block-styles" data-open={open || undefined}>
          <button
            type="button"
            className="m-block-styles-toggle"
            aria-expanded={open}
            aria-controls={panel}
            onClick={() => setOpen(!open)}
          >
            <span>{t('meridian.design.blockStyles')}</span>
            <small>
              {overrides
                ? t('meridian.design.customCount', { n: overrides })
                : t('meridian.design.usesPage')}
            </small>
            <Icon name="chevron" size={14} />
          </button>
          {open && (
            <div id={panel} className="m-block-styles-body">
              <p className="m-muted-line">{t('meridian.design.blockStylesHelp')}</p>
              <Colour
                label={t('meridian.design.background')}
                value={style.background}
                palette={swatches.background}
                inherit={t('meridian.design.page')}
                change={(value) => set('style', compact({ ...style, background: value }))}
              />
              <StyleControls
                value={style}
                inherit={t('meridian.design.page')}
                change={(next) => set('style', compact(next))}
              />
              <div className="m-row-actions">
                <MButton
                  size="sm"
                  onClick={() => {
                    copiedStyle = { ...style };
                    setCopied(true);
                  }}
                >
                  {t('meridian.design.copyStyle')}
                </MButton>
                <MButton
                  size="sm"
                  disabled={!copied || !copiedStyle}
                  onClick={() => copiedStyle && set('style', compact({ ...copiedStyle }))}
                >
                  {t('meridian.design.pasteStyle')}
                </MButton>
                <MButton
                  size="sm"
                  tone="quiet"
                  disabled={!overrides}
                  onClick={() => set('style', undefined)}
                >
                  {t('meridian.design.reset')}
                </MButton>
              </div>
            </div>
          )}
        </div>
      ) : (
        !!overrides && <p className="m-muted-line">{t('meridian.design.stylesKept')}</p>
      )}
    </div>
  );
}

/** The Pro page Styles panel. Values apply to the page's blocks. */
export function PageStylesPanel({
  theme,
  change,
}: {
  theme: PageTheme | undefined;
  change: (theme: PageTheme | undefined) => void;
}) {
  const { t } = useI18n();
  const value = theme ?? {};
  const set = <K extends keyof PageTheme>(key: K, next: PageTheme[K] | undefined) =>
    change(compact({ ...value, [key]: next }));
  return (
    <div className="m-page-styles">
      <div className="m-visual-heading m-page-styles-head">
        <h2>{t('meridian.design.styles')}</h2>
        <MButton size="sm" tone="quiet" disabled={!theme} onClick={() => change(undefined)}>
          {t('meridian.design.reset')}
        </MButton>
      </div>
      <p className="m-muted-line">{t('meridian.design.stylesHelp')}</p>
      <div className="m-field">
        <span className="m-field-label">{t('meridian.design.preset')}</span>
        <div className="m-design-presets">
          {Object.entries(pagePresets).map(([id, preset]) => (
            <button
              key={id}
              type="button"
              className="m-design-preset"
              data-preset={id}
              aria-pressed={value.preset === id}
              onClick={() => change({ preset: id, ...preset })}
            >
              <span className="m-design-preset-art" aria-hidden="true">
                <b>Aa</b>
                <i />
              </span>
              <strong>{t('meridian.design.preset.' + id)}</strong>
            </button>
          ))}
        </div>
      </div>
      <h3 className="m-design-group">{t('meridian.design.colours')}</h3>
      <Colour
        label={t('meridian.design.pageBackground')}
        value={value.background}
        palette={swatches.background}
        inherit={t('meridian.design.theme')}
        change={(next) => set('background', next)}
      />
      <Colour
        label={t('meridian.design.tint')}
        value={value.tint}
        palette={swatches.tint}
        inherit={t('meridian.design.theme')}
        change={(next) => set('tint', next)}
      />
      <Contrast text={value.text} background={value.background} />
      <h3 className="m-design-group">{t('meridian.design.typeAndButtons')}</h3>
      <StyleControls
        value={value}
        inherit={t('meridian.design.theme')}
        change={(next) => change(compact(next))}
      />
      <h3 className="m-design-group">{t('meridian.design.layout')}</h3>
      <Seg
        label={t('meridian.design.pageWidth')}
        value={value.width}
        options={[
          { value: 'narrow' as const, label: t('meridian.design.width.narrow') },
          { value: undefined, label: t('meridian.design.width.normal') },
          { value: 'wide' as const, label: t('meridian.design.width.wide') },
        ]}
        change={(next) => set('width', next === 'standard' ? undefined : next)}
      />
      <Seg
        label={t('meridian.design.density')}
        value={value.density === 'comfortable' ? undefined : value.density}
        options={[
          { value: 'compact' as const, label: t('meridian.design.density.compact') },
          { value: undefined, label: t('meridian.design.density.comfortable') },
          { value: 'airy' as const, label: t('meridian.design.density.airy') },
        ]}
        change={(next) => set('density', next)}
      />
    </div>
  );
}

function luminance(hex: string) {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function Contrast({ text, background }: { text?: string; background?: string }) {
  const { t } = useI18n();
  if (!text || !background || !colourPattern.test(text) || !colourPattern.test(background)) {
    return null;
  }
  const [high, low] = [luminance(text), luminance(background)].sort((a, b) => b - a);
  const ratio = (high + 0.05) / (low + 0.05);
  const ok = ratio >= 4.5;
  return (
    <p className="m-design-contrast" data-ok={ok}>
      {t(ok ? 'meridian.design.contrast' : 'meridian.design.lowContrast', {
        ratio: ratio.toFixed(1),
      })}
    </p>
  );
}
