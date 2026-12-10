import { useId, type ReactNode } from 'react';
import { Icon } from '../../../ui/src/components/Icon';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import type { PageBlock, PageBlockDesign } from '../api/content';
import type { BlockKind } from '../pages/admin/editor/pageBlocks';
import { InlineImages } from './InlineImages';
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

export function Seg<T extends string | number>({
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

/** Drops empty members so stored design objects stay minimal. */
export function compact<T extends object>(value: T): T | undefined {
  const entries = Object.entries(value).filter(([, item]) => item !== undefined && item !== '');
  return entries.length ? (Object.fromEntries(entries) as T) : undefined;
}

/** Design-tab controls stored in a block's design member. */
export function BlockDesignFields({
  block,
  kind,
  change,
  pickImage,
  visual,
  styles,
}: {
  block: PageBlock;
  kind?: BlockKind;
  change: (design: PageBlockDesign | undefined) => void;
  pickImage: () => void;
  visual: boolean;
  /** Style overrides from a builder extension, shown under the core fields. */
  styles?: ReactNode;
}) {
  const { t } = useI18n();
  const design = block.design ?? {};
  const set = <K extends keyof PageBlockDesign>(key: K, value: PageBlockDesign[K] | undefined) => {
    const next = { ...design, [key]: value };
    if (key === 'image' && !value) {
      delete next.dim;
    }
    change(compact(next));
  };
  const overrides = Object.keys(design.style ?? {}).length;
  return (
    <div className="m-block-design">
      <div className="m-field">
        <span className="m-field-label">{t('meridian.design.backgroundImage')}</span>
        {visual ? (
          <InlineImages
            label={t('meridian.design.backgroundImage')}
            selected={design.image}
            pick={(id) => set('image', id)}
            more={pickImage}
            none={() => set('image', undefined)}
          />
        ) : (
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
        )}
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
      {styles ?? (!!overrides && <p className="m-muted-line">{t('meridian.design.stylesKept')}</p>)}
    </div>
  );
}
