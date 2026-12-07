import type { PageBlock, PageBlockDocument } from '../../../api/content';
import type { LeadForm } from '../../../api/forms';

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

export function copyBlocks(blocks: PageBlock[]): PageBlock[] {
  function assignIDs(block: PageBlock): PageBlock {
    const columns = blockColumns(block);
    return {
      ...block,
      id: crypto.randomUUID(),
      advanced: block.advanced && {
        classes: block.advanced.classes,
        hidden: block.advanced.hidden,
      },
      properties: columns
        ? { ...block.properties, columns: columns.map((col) => col.map(assignIDs)) }
        : block.properties,
    };
  }
  return structuredClone(blocks).map(assignIDs);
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
  hero: ['split', 'cover', 'centered', 'text', 'band', 'poster', 'editorial'],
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

export const pageTemplates = ['landing', 'about', 'shop'] as const;

export type PageTemplate = (typeof pageTemplates)[number];

/**
 * Starting blocks for a page. `text` resolves a label in the content language,
 * so a French page starts with French headings.
 */
export function templateBlocks(
  template: PageTemplate,
  {
    title,
    summary,
    form,
    text,
  }: {
    title: string;
    summary: string;
    form?: LeadForm;
    text: (key: string) => string;
  },
): PageBlock[] {
  const heading = title.trim() || text('pageBlocks.welcome');
  const contact = form
    ? [createBlock('form', { form_key: form.key, form_version: form.version })]
    : [];
  switch (template) {
    case 'landing':
      return [
        createBlock('hero', { heading, text: summary, variant: 'centered' }),
        createBlock('features', {
          heading: text('pageBlocks.tpl.find'),
          items: [
            { title: text('page.writing') },
            { title: text('page.learn') },
            { title: text('page.store') },
          ],
          variant: 'cards',
        }),
        createBlock('content_list', { section: 'writing', limit: 3, variant: 'cards' }),
        ...contact,
      ];
    case 'about':
      return [
        createBlock('hero', { heading, text: summary, variant: 'text' }),
        createBlock('markdown', { markdown: text('pageBlocks.tpl.story') }),
        createBlock('quote', { text: text('pageBlocks.tpl.quote'), variant: 'pull' }),
        createBlock('faq', {
          items: [
            { question: text('pageBlocks.tpl.question'), answer: text('pageBlocks.tpl.answer') },
          ],
        }),
        ...contact,
      ];
    case 'shop':
      return [
        createBlock('hero', { heading, text: summary, variant: 'band' }),
        createBlock('products', {
          heading: text('pageBlocks.tpl.bestSellers'),
          limit: 6,
          variant: 'featured',
        }),
        createBlock('features', {
          items: [
            { title: text('pageBlocks.tpl.shipping'), text: text('pageBlocks.tpl.shippingText') },
            { title: text('pageBlocks.tpl.returns'), text: text('pageBlocks.tpl.returnsText') },
            { title: text('pageBlocks.tpl.help'), text: text('pageBlocks.tpl.helpText') },
          ],
          variant: 'compact',
        }),
        createBlock('faq', {
          items: [
            {
              question: text('pageBlocks.tpl.orderQuestion'),
              answer: text('pageBlocks.tpl.orderAnswer'),
            },
          ],
          variant: 'boxed',
        }),
      ];
  }
}

/** Library groups for the insert panel, following the builder design. */
export const blockGroups: { id: string; kinds: BlockKind[] }[] = [
  { id: 'showcase', kinds: ['hero', 'media_text', 'features'] },
  { id: 'text', kinds: ['heading', 'markdown', 'quote'] },
  { id: 'media', kinds: ['image'] },
  { id: 'content', kinds: ['content_list', 'products'] },
  { id: 'engage', kinds: ['call_to_action', 'button', 'form', 'faq'] },
  { id: 'structure', kinds: ['columns', 'divider'] },
];

/** A short line describing a block in the outline. */
export function blockSummary(block: PageBlock): string {
  const p = block.properties;
  for (const key of ['heading', 'text', 'label', 'markdown', 'alt', 'caption']) {
    const value = p[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim().split('\n')[0].slice(0, 80);
    }
  }
  const items = p.items;
  if (Array.isArray(items) && items.length) {
    const first = items[0] as Record<string, unknown>;
    const value = first.title ?? first.question;
    return typeof value === 'string' ? value : '';
  }
  return '';
}
