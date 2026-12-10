import type { PageBlock } from '../api/content';
import { blockColumns, countBlocks } from '../pages/admin/editor/pageBlocks';

export const canvasBlockSelector = '[data-block-id]';

export interface BlockPosition {
  parent: string;
  column: number;
  index: number;
}

export type BlockDrag = { id: string } | { blocks: PageBlock[] };

interface BlockLocation extends BlockPosition {
  block: PageBlock;
  siblings: PageBlock[];
  depth: number;
}

export function locateBlock(
  siblings: PageBlock[],
  id: string,
  parent = '',
  column = -1,
  depth = 1,
): BlockLocation | undefined {
  for (const [index, block] of siblings.entries()) {
    if (block.id === id) {
      return { block, siblings, parent, column, index, depth };
    }
    const columns = blockColumns(block) ?? [];
    for (const [childIndex, children] of columns.entries()) {
      const found = locateBlock(children, id, block.id, childIndex, depth + 1);
      if (found) {
        return found;
      }
    }
  }
}

export function changeBlock(
  blocks: PageBlock[],
  id: string,
  change: (block: PageBlock) => PageBlock,
): PageBlock[] {
  return blocks.map((block) => {
    if (block.id === id) {
      return change(block);
    }
    const columns = blockColumns(block);
    return columns
      ? {
          ...block,
          properties: {
            ...block.properties,
            columns: columns.map((col) => changeBlock(col, id, change)),
          },
        }
      : block;
  });
}

function changeSiblings(
  blocks: PageBlock[],
  position: BlockPosition,
  change: (siblings: PageBlock[]) => PageBlock[],
): PageBlock[] {
  if (!position.parent) {
    return change(blocks);
  }
  return changeBlock(blocks, position.parent, (block) => ({
    ...block,
    properties: {
      ...block.properties,
      columns: blockColumns(block)?.map((col, i) => (i === position.column ? change(col) : col)),
    },
  }));
}

function blockDepth(block: PageBlock): number {
  const columns = blockColumns(block);
  return columns ? 1 + Math.max(1, ...columns.flat().map(blockDepth)) : 1;
}

export function prepareDrop(blocks: PageBlock[], drag: BlockDrag, position: BlockPosition) {
  const source = 'id' in drag ? locateBlock(blocks, drag.id) : undefined;
  const added = 'blocks' in drag ? drag.blocks : source ? [source.block] : [];
  const parent = position.parent ? locateBlock(blocks, position.parent) : undefined;
  const destination = position.parent
    ? parent && blockColumns(parent.block)?.[position.column]
    : blocks;
  // Matches the persisted page limits. A column container consumes a level even when empty.
  if (
    !added.length ||
    !destination ||
    position.index < 0 ||
    position.index > destination.length ||
    (!source && countBlocks(blocks) + countBlocks(added) > 100) ||
    (parent?.depth ?? 0) + Math.max(...added.map(blockDepth)) > 3 ||
    (position.parent && locateBlock(added, position.parent))
  ) {
    return;
  }
  let index = position.index;
  if (source && source.parent === position.parent && source.column === position.column) {
    if (source.index < index) {
      index--;
    }
    if (source.index === index) {
      return;
    }
  }
  return {
    selected: added[0].id,
    apply: () => {
      const remaining = source
        ? changeSiblings(blocks, source, (siblings) =>
            siblings.filter((block) => block.id !== source.block.id),
          )
        : blocks;
      return changeSiblings(remaining, position, (siblings) => [
        ...siblings.slice(0, index),
        ...added,
        ...siblings.slice(index),
      ]);
    },
  };
}

export function removeBlock(blocks: PageBlock[], position: BlockLocation) {
  return changeSiblings(blocks, position, (siblings) =>
    siblings.filter((block) => block.id !== position.block.id),
  );
}

/** Pointer dragging of library items and blocks, provided by a canvas builder. */
export type BlockDragControls = {
  grab(handle: HTMLElement, start: PointerEvent, source: BlockDrag): void;
};
