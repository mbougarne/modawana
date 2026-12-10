import { createContext, useContext } from 'react';
import type { Locale, PageBlockDocument } from '../../api/content';

type Localized = Partial<Record<Locale, string>> & { en: string };

export type BlockField = {
  key: string;
  type:
    | 'text'
    | 'long_text'
    | 'markdown'
    | 'image'
    | 'link'
    | 'number'
    | 'boolean'
    | 'choice'
    | 'group'
    | 'section'
    | 'category'
    | 'form';
  label: Localized;
  required?: boolean;
  max_length?: number;
  min?: number;
  max?: number;
  choices?: { value: string; label: Localized }[];
  max_items?: number;
  fields?: BlockField[];
};

export type Contribution = {
  kind:
    | 'builder_block'
    | 'builder_recipe'
    | 'builder_design'
    | 'admin_navigation'
    | 'settings'
    | 'widget'
    | 'public_projection'
    | 'provider_adapter';
  key: string;
  version: number;
  label: Localized;
  target: string;
  text?: Localized;
  schema?: {
    group: string;
    icon: 'layout' | 'article' | 'image' | 'ul' | 'forms' | 'sparkle' | 'quote' | 'link';
    fields: BlockField[];
  };
  recipe?: {
    description: Localized;
    documents: Partial<Record<Locale, PageBlockDocument>> & { en: PageBlockDocument };
  };
};

export type RegisteredContribution = Contribution & { extension: string; retained?: boolean };

export const ExtensionCatalog = createContext<{
  items: RegisteredContribution[];
  refresh: () => void;
}>({
  items: [],
  refresh: () => {},
});

export function useExtensionCatalog() {
  return useContext(ExtensionCatalog);
}

/** Design controls that an enabled plugin unlocks in the page builder. */
export function useDesignControls() {
  const { items } = useExtensionCatalog();
  const declared = (target: string) =>
    items.some((item) => item.kind === 'builder_design' && item.target === target);
  return { blockStyles: declared('block_styles'), pageStyles: declared('page_styles') };
}

export function localizedContribution(text: Localized, locale: Locale) {
  return text[locale] || text.en;
}

export function contributionKey(c: RegisteredContribution) {
  return c.extension + '.' + c.key;
}
