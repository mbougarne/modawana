import type { PageBlock, PageBlockDocument } from '../../../api/content';

const properties = {
  markdown: { markdown: '' },
  heading: { text: '', level: 2 },
  image: { media_id: '', alt: '' },
  button: { label: '', href: '' },
  columns: { columns: [[], []] },
  hero: { heading: '' },
  call_to_action: { heading: '', label: '', href: '' },
  content_list: { section: 'writing', limit: 6 },
  form: { form_key: '', form_version: 0 },
  quote: { text: '' },
  media_text: { heading: '', media_id: '', alt: '' },
  features: { items: [{ title: '' }] },
  products: { limit: 3 },
  faq: { items: [{ question: '', answer: '' }] },
  divider: {},
};

/** Repeatable rows in features and FAQ blocks, with the most each block allows. */
export const blockItems = {
  features: { max: 12, fields: ['title', 'text'] },
  faq: { max: 30, fields: ['question', 'answer'] },
} as const;

export type BlockKind = keyof typeof properties;

export const blockKinds = Object.keys(properties) as BlockKind[];

export function blockKind(block: PageBlock): BlockKind | undefined {
  if (block.version !== 1 || !block.type.startsWith('core.')) {
    return undefined;
  }
  const kind = block.type.slice(5) as BlockKind;
  return blockKinds.includes(kind) ? kind : undefined;
}

export function blockColumns(block: PageBlock) {
  return blockKind(block) === 'columns' ? (block.properties.columns as PageBlock[][]) : undefined;
}

export function createBlock(kind: BlockKind, fields: Record<string, unknown> = {}): PageBlock {
  return {
    id: crypto.randomUUID(),
    type: 'core.' + kind,
    version: 1,
    properties: { ...structuredClone(properties[kind]), ...fields },
  };
}

export function landingBlocks(title: string, summary: string, fallback: string): PageBlockDocument {
  return {
    version: 1,
    blocks: [
      createBlock('hero', { heading: title.trim() || fallback, text: summary }),
      createBlock('content_list', { section: 'writing', limit: 3 }),
    ],
  };
}

export function textFitsMarkdownBlock(markdown: string) {
  return new TextEncoder().encode(markdown).length <= 64 * 1024;
}

export function countBlocks(blocks: PageBlock[]): number {
  return blocks.reduce(
    (n, block) =>
      n + 1 + (blockColumns(block)?.reduce((sum, col) => sum + countBlocks(col), 0) ?? 0),
    0,
  );
}

export function moveBlock(blocks: PageBlock[], from: number, offset: number) {
  const to = from + offset;
  if (to < 0 || to >= blocks.length) {
    return blocks;
  }
  const next = [...blocks];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

// Keep in step with blockVariants and blockSurfaces in backend/internal/content/page_blocks.go.
export const blockVariants: Record<BlockKind, readonly string[]> = {
  hero: ['cover', 'centered', 'text', 'band', 'poster', 'editorial'],
  markdown: ['centered', 'lede', 'columns', 'dropcap', 'narrow'],
  heading: ['ruled', 'centered', 'display', 'accent'],
  image: ['wide', 'portrait', 'framed', 'bleed', 'caption-side', 'arch'],
  button: ['centered', 'band', 'card'],
  call_to_action: ['centered', 'band', 'card', 'ticket', 'split'],
  content_list: ['numbered', 'cards', 'two-column', 'headlines'],
  columns: ['framed', 'tinted', 'ruled', 'wide-start', 'wide-end'],
  form: ['centered', 'band', 'card', 'ticket'],
  quote: ['centered', 'large', 'card', 'pull'],
  media_text: ['media-end', 'card', 'wide-media'],
  features: ['cards', 'numbered', 'compact'],
  products: ['cards', 'compact', 'featured'],
  faq: ['boxed', 'ruled'],
  divider: ['line', 'ornament', 'space'],
};

export const blockSurfaces = ['tinted', 'outlined', 'accent', 'inverted'] as const;

export function withBlockStyle(
  block: PageBlock,
  field: 'variant' | 'surface',
  value: string,
): PageBlock {
  const properties = { ...block.properties };
  if (value) {
    properties[field] = value;
  } else {
    delete properties[field];
  }
  return { ...block, properties };
}
