import type { PageBlock } from '../api/content';

export type SavedBlockTemplate = { id: string; name: string; block: PageBlock };

const storageKey = 'modawana.builder.saved-blocks.v1';

export function loadBlockTemplates(): SavedBlockTemplate[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    if (Array.isArray(value)) {
      return value
        .filter(
          (item) =>
            typeof item?.id === 'string' &&
            typeof item.name === 'string' &&
            typeof item.block?.id === 'string' &&
            typeof item.block.type === 'string' &&
            Number.isInteger(item.block.version) &&
            item.block.properties &&
            typeof item.block.properties === 'object',
        )
        .slice(0, 30);
    }
  } catch {
    // Storage can be unavailable or the local cache can be invalid.
  }
  return [];
}

export function storeBlockTemplates(templates: SavedBlockTemplate[]): boolean {
  try {
    localStorage.setItem(storageKey, JSON.stringify(templates.slice(0, 30)));
    return true;
  } catch {
    return false;
  }
}
