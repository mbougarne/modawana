import { useI18n } from '@ui';
import type { PageBlock } from '../../../api/content';
import { blockSurfaces, blockVariants, type BlockKind } from './pageBlocks';

// Each sketch is a list of shapes on a 60 × 38 grid. The codes are:
// I image, C round image, A arched image, M matted image, H heading, F large heading,
// W/f heading on dark, T text, U text on dark, K accent bar, B button, R tint, P card,
// O outline, D dark area, S shade, G wall, L rule, J vertical rule, Y dashed rule,
// N number, Q quotation mark.
export const sketches: Record<string, string> = {
  'hero:': 'K 4 7 8;H 4 10 22;T 4 15 20;T 4 18.5 15;I 30 4 26 30',
  'hero:split': 'K 4 7 8;H 4 10 22;T 4 15 20;T 4 18.5 15;B 4 24 9;B 15 24 9;I 30 4 26 30',
  'hero:cover': 'H 4 4 30;T 4 9 24;I 4 14 52 20',
  'hero:centered': 'H 12 4 36;T 16 9.5 28;I 4 16 52 18',
  'hero:text': 'F 10 11 40;T 14 18 32;T 18 21.5 24',
  'hero:band': 'D 0 0 60 38;W 5 10 26;U 5 15 22;U 5 18.5 16;I 34 6 22 26',
  'hero:poster': 'I 0 0 60 38;S 0 15 60 23;f 5 22 30;U 5 28 24',
  'hero:editorial': 'L 4 4 52;F 4 7 46;F 4 12 30;L 4 18 52;I 4 21 34 13;T 41 22 15;T 41 25.5 12',
  'markdown:': 'T 4 6 52;T 4 9.5 50;T 4 13 52;T 4 16.5 46;T 4 22 52;T 4 25.5 40',
  'markdown:centered': 'T 8 8 44;T 10 11.5 40;T 9 15 42;T 16 18.5 28;T 10 24 40',
  'markdown:lede': 'H 4 6 50;H 4 10 44;T 4 16 50;T 4 19.5 48;T 4 23 40',
  'markdown:columns':
    'T 4 6 25;T 4 9.5 23;T 4 13 25;T 4 16.5 20;J 30 5 14;T 32 6 24;T 32 9.5 22;T 32 13 24',
  'markdown:dropcap': 'D 4 6 6 6.5;T 12 6.5 44;T 12 10 44;T 4 13.5 52;T 4 17 50;T 4 20.5 40',
  'markdown:narrow': 'T 15 6 30;T 15 9.5 28;T 15 13 30;T 15 16.5 26;T 15 22 30;T 15 25.5 20',
  'heading:': 'F 4 17 34',
  'heading:ruled': 'L 4 11 52;F 4 16 34;L 4 26 52',
  'heading:centered': 'F 13 17 34',
  'heading:display': 'F 4 9 52;F 4 15 52;F 4 21 30',
  'heading:accent': 'K 4 12 10;F 4 16 34',
  'image:': 'I 6 4 48 27;T 6 33 20',
  'image:wide': 'I 4 8 52 20;T 4 31 20',
  'image:portrait': 'I 21 3 18 28;T 21 33 14',
  'image:framed': 'G 6 2 48 34;M 16 5 28 28',
  'image:bleed': 'I 0 6 60 26',
  'image:caption-side': 'I 4 5 36 28;J 43 6 26;T 45 8 11;T 45 11.5 9;T 45 15 10',
  'image:arch': 'A 18 3 24 32',
  'button:': 'B 4 17 16',
  'button:centered': 'B 22 17 16',
  'button:band': 'R 0 9 60 20;B 22 17 16',
  'button:card': 'P 14 8 32 22;B 22 17 16',
  'call_to_action:': 'O 4 7 52 24;H 8 11 24;T 8 16 30;B 8 21 12',
  'call_to_action:centered': 'H 14 9 32;T 16 14 28;B 24 19 12',
  'call_to_action:band': 'D 0 4 60 30;W 6 11 26;U 6 16 30;B 6 21 12',
  'call_to_action:card': 'P 6 5 48 28;H 10 10 26;T 10 15 30;B 10 21 12',
  'call_to_action:ticket': 'P 4 7 52 24;Y 40 9 20;H 8 12 22;T 8 17 22;B 43 17 10',
  'call_to_action:split': 'R 4 8 52 22;D 4 8 1.5 22;H 9 13 24;T 9 18 26;B 42 16 11',
  'content_list:':
    'E 5 8 1;T 8 7.3 36;E 5 14 1;T 8 13.3 40;E 5 20 1;T 8 19.3 30;E 5 26 1;T 8 25.3 38',
  'content_list:numbered':
    'N 4 11 1;H 12 8 36;L 4 14 52;N 4 21 2;H 12 18 30;L 4 24 52;N 4 31 3;H 12 28 34',
  'content_list:cards':
    'P 4 4 25 14;H 6 9 18;P 31 4 25 14;H 33 9 18;P 4 20 25 14;H 6 25 18;P 31 20 25 14;H 33 25 18',
  'content_list:two-column':
    'T 4 8 24;L 4 11 25;T 4 15 22;L 4 18 25;T 31 8 22;L 31 11 25;T 31 15 24;L 31 18 25',
  'content_list:headlines': 'L 4 6 52;F 4 9 44;L 4 17 52;F 4 20 38;L 4 28 52;F 4 31 40',
  'columns:': 'R 4 6 25 26;R 31 6 25 26',
  'columns:framed': 'O 2 3 56 32;R 6 7 23 24;R 31 7 23 24',
  'columns:tinted': 'P 4 6 25 26;R 6 8 21 22;P 31 6 25 26;R 33 8 21 22',
  'columns:ruled': 'T 4 8 22;T 4 11.5 20;T 4 15 22;J 30 6 26;T 33 8 22;T 33 11.5 20;T 33 15 22',
  'columns:wide-start': 'R 4 6 34 26;R 40 6 16 26',
  'columns:wide-end': 'R 4 6 16 26;R 22 6 34 26',
  'form:': 'H 4 6 24;O 4 12 52 4.5;O 4 19 52 4.5;B 4 27 12',
  'form:centered': 'H 18 5 24;O 10 12 40 4.5;O 10 19 40 4.5;B 24 27 12',
  'form:band': 'D 0 0 60 38;W 4 6 24;O 4 12 52 4.5;O 4 19 52 4.5;B 4 27 12',
  'form:card': 'P 6 3 48 32;H 9 7 24;O 9 13 42 4;O 9 19.5 42 4;B 9 27 12',
  'form:ticket': 'Q 4 3 52 32;H 8 8 24;O 8 14 44 4;O 8 20.5 44 4;B 8 28 12',
  'quote:': 'J 5 8 16;H 8 9 44;H 8 13 36;T 8 20 16',
  'quote:centered': 'H 10 10 40;H 14 14 32;T 24 21 12',
  'quote:large': 'F 4 8 52;F 4 14 46;F 4 20 30;T 4 28 14',
  'quote:card': 'P 6 6 48 26;H 10 11 40;H 10 15 32;T 10 22 14',
  'quote:pull': 'L 4 8 52;F 4 12 44;F 4 18 36;L 4 26 52',
  'media_text:': 'I 4 6 24 26;H 32 9 22;T 32 14 22;T 32 17.5 18;B 32 23 12',
  'media_text:media-end': 'H 4 9 22;T 4 14 22;T 4 17.5 18;B 4 23 12;I 32 6 24 26',
  'media_text:card': 'P 3 4 54 30;I 6 7 22 24;H 31 10 22;T 31 15 20;B 31 22 12',
  'media_text:wide-media': 'I 4 5 34 28;H 41 10 15;T 41 15 15;B 41 21 12',
  'features:':
    'H 4 5 30;H 4 13 14;T 4 17 22;H 31 13 14;T 31 17 22;H 4 25 14;T 4 29 22;H 31 25 14;T 31 29 22',
  'features:cards':
    'P 4 6 16 26;H 6 10 10;T 6 15 12;P 22 6 16 26;H 24 10 10;T 24 15 12;P 40 6 16 26;H 42 10 10;T 42 15 12',
  'features:numbered':
    'N 4 10 1;H 12 8 30;T 12 12 36;N 4 21 2;H 12 19 30;T 12 23 36;N 4 32 3;H 12 30 30',
  'features:compact':
    'E 5 9 1;T 8 8.3 40;E 5 15 1;T 8 14.3 36;E 5 21 1;T 8 20.3 42;E 5 27 1;T 8 26.3 30',
  'products:':
    'I 4 6 16 16;T 4 25 12;T 4 28.5 8;I 22 6 16 16;T 22 25 12;T 22 28.5 8;I 40 6 16 16;T 40 25 12;T 40 28.5 8',
  'products:cards':
    'P 3 4 17 30;I 5 6 13 13;T 5 23 10;P 22 4 17 30;I 24 6 13 13;T 24 23 10;P 41 4 17 30;I 43 6 13 13;T 43 23 10',
  'products:compact': 'I 4 6 8 8;T 15 8 30;I 4 17 8 8;T 15 19 26;I 4 28 8 8;T 15 30 32',
  'products:featured': 'I 4 5 30 28;H 37 9 18;T 37 14 16;B 37 20 12',
  'faq:': 'H 4 5 30;T 4 13 44;L 4 17 52;T 4 21 40;L 4 25 52;T 4 29 46',
  'faq:boxed': 'O 4 5 52 7;T 7 7.7 36;O 4 15 52 7;T 7 17.7 30;O 4 25 52 7;T 7 27.7 40',
  'faq:ruled': 'L 4 8 52;T 4 12 40;L 4 17 52;T 4 21 34;L 4 26 52;T 4 30 44',
  'divider:': 'L 4 19 52',
  'divider:line': 'D 4 18.5 52 1',
  'divider:ornament': 'L 4 19 20;E 30 19 1;L 36 19 20',
  'divider:space': 'T 4 8 52;T 4 11.5 40;T 4 27 52;T 4 30.5 44',
};

export function Sketch({ spec }: { spec: string }) {
  return (
    <svg className="block-style-sketch" viewBox="0 0 60 38" aria-hidden="true" focusable="false">
      <rect className="bs-bg" x="0.5" y="0.5" width="59" height="37" rx="3" />
      {spec.split(';').map((part, index) => {
        const [code, ...values] = part.trim().split(/\s+/);
        const [x = 0, y = 0, w = 0, h = 0] = values.map(Number);
        const key = index + code;
        switch (code) {
          case 'I':
            return (
              <g key={key}>
                <rect className="bs-image" x={x} y={y} width={w} height={h} rx="1" />
                <path
                  className="bs-hill"
                  d={`M${x} ${y + h}L${x + w * 0.32} ${y + h * 0.52}L${x + w * 0.55} ${y + h * 0.75}L${x + w * 0.76} ${y + h * 0.45}L${x + w} ${y + h * 0.68}V${y + h}Z`}
                />
              </g>
            );
          case 'A':
            return (
              <path
                key={key}
                className="bs-image"
                d={`M${x} ${y + h}V${y + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y + w / 2}V${y + h}Z`}
              />
            );
          case 'M':
            return (
              <g key={key}>
                <rect className="bs-card" x={x} y={y} width={w} height={h} />
                <rect
                  className="bs-image"
                  x={x + w * 0.16}
                  y={y + h * 0.14}
                  width={w * 0.68}
                  height={h * 0.72}
                />
              </g>
            );
          case 'H':
          case 'F':
          case 'W':
          case 'f':
            return (
              <rect
                key={key}
                className={code === 'W' || code === 'f' ? 'bs-heading-inverse' : 'bs-heading'}
                x={x}
                y={y}
                width={w}
                height={code === 'F' || code === 'f' ? 3.8 : 2.6}
                rx="0.8"
              />
            );
          case 'T':
          case 'U':
            return (
              <rect
                key={key}
                className={code === 'U' ? 'bs-text-inverse' : 'bs-text'}
                x={x}
                y={y}
                width={w}
                height="1.5"
                rx="0.6"
              />
            );
          case 'K':
            return <rect key={key} className="bs-accent" x={x} y={y} width={w} height="1.4" />;
          case 'B':
            return (
              <rect key={key} className="bs-button" x={x} y={y} width={w} height="3.8" rx="1.4" />
            );
          case 'R':
          case 'P':
          case 'O':
          case 'D':
          case 'S':
          case 'G':
          case 'Q':
            return (
              <rect
                key={key}
                className={'bs-area-' + code}
                x={x}
                y={y}
                width={w}
                height={h}
                rx={code === 'S' || x === 0 ? 0 : 1.2}
              />
            );
          case 'L':
            return <line key={key} className="bs-rule" x1={x} y1={y} x2={x + w} y2={y} />;
          case 'J':
          case 'Y':
            return (
              <line
                key={key}
                className={code === 'Y' ? 'bs-rule bs-dashed' : 'bs-rule'}
                x1={x}
                y1={y}
                x2={x}
                y2={y + w}
              />
            );
          case 'E':
            return <circle key={key} className="bs-accent" cx={x} cy={y} r={w} />;
          case 'C':
            return <circle key={key} className="bs-image" cx={x} cy={y} r={w} />;
          case 'N':
            return (
              <text key={key} className="bs-number" x={x} y={y}>
                {values[2]}
              </text>
            );
          default:
            return null;
        }
      })}
    </svg>
  );
}

export function PageBlockStyle({
  block,
  kind,
  change,
}: {
  block: PageBlock;
  kind: BlockKind;
  change: (field: 'variant' | 'surface', value: string) => void;
}) {
  const { t } = useI18n();
  const variants = ['', ...blockVariants[kind]];
  const surfaces = ['', ...blockSurfaces];
  const current = (field: 'variant' | 'surface', options: readonly string[]) => {
    const value = block.properties[field];
    return typeof value === 'string' && options.includes(value) ? value : '';
  };
  const variant = current('variant', variants);
  const surface = current('surface', surfaces);
  const summary = [
    variant && t('pageBlocks.variant.' + variant),
    surface && t('pageBlocks.surface.' + surface),
  ].filter(Boolean);
  return (
    <details className="block-style" open={summary.length > 0}>
      <summary>
        {t('pageBlocks.style')}
        <span>{summary.join(' · ') || t('pageBlocks.variant.default')}</span>
      </summary>
      <fieldset className="block-style-variants">
        <legend>{t('pageBlocks.variant')}</legend>
        {variants.map((option) => (
          <label className="block-style-option" key={option || 'default'}>
            <input
              type="radio"
              name={'variant-' + block.id}
              value={option}
              checked={variant === option}
              onChange={() => change('variant', option)}
            />
            <Sketch spec={sketches[kind + ':' + option] ?? ''} />
            <span>{t('pageBlocks.variant.' + (option || 'default'))}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="block-style-surfaces">
        <legend>{t('pageBlocks.surface')}</legend>
        {surfaces.map((option) => (
          <label className="block-style-surface" key={option || 'default'}>
            <input
              type="radio"
              name={'surface-' + block.id}
              value={option}
              checked={surface === option}
              onChange={() => change('surface', option)}
            />
            <i data-swatch={option || 'default'} aria-hidden="true" />
            <span>{t('pageBlocks.surface.' + (option || 'default'))}</span>
          </label>
        ))}
      </fieldset>
    </details>
  );
}
