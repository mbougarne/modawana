import { useEffect, useRef } from 'react';
import type { PageBlock } from '../api/content';
import { blockColumns } from '../pages/admin/editor/pageBlocks';
import { locateBlock, prepareDrop, type BlockDrag, type BlockPosition } from './canvasBlocks';

interface DropTarget {
  position: BlockPosition;
  element: HTMLElement;
  indicator: 'before' | 'after' | 'inside';
}

type DropPoint = { target: Element | null; clientX: number; clientY: number };

function pointerTarget(doc: Document, event: PointerEvent): DropPoint {
  const hit = (surface: Document) =>
    surface
      .elementsFromPoint(clientX, clientY)
      .find((element) => !element.closest('.m-canvas-block-tools')) ?? null;
  let clientX = event.clientX;
  let clientY = event.clientY;
  let target = hit(doc);
  const containingFrame = doc.defaultView?.frameElement as HTMLIFrameElement | null;
  if (!target && containingFrame) {
    const rect = containingFrame.getBoundingClientRect();
    const scale = rect.width / containingFrame.offsetWidth;
    clientX = rect.left + (clientX + containingFrame.clientLeft) * scale;
    clientY = rect.top + (clientY + containingFrame.clientTop) * scale;
    target = hit(containingFrame.ownerDocument);
  } else if (target?.tagName === 'IFRAME') {
    const iframe = target as HTMLIFrameElement;
    const rect = iframe.getBoundingClientRect();
    const scale = rect.width / iframe.offsetWidth;
    clientX = (clientX - rect.left) / scale - iframe.clientLeft;
    clientY = (clientY - rect.top) / scale - iframe.clientTop;
    target = iframe.contentDocument ? hit(iframe.contentDocument) : null;
  }
  return { target, clientX, clientY };
}

export function useCanvasDrag(
  blocks: PageBlock[],
  onDrop: (blocks: PageBlock[], selected: string) => void,
) {
  const marked = useRef<HTMLElement | null>(null);

  function clear() {
    marked.current?.removeAttribute('data-canvas-drop');
    marked.current = null;
  }

  function between(
    container: HTMLElement,
    rows: string,
    clientY: number,
    position: BlockPosition,
  ): DropTarget {
    const children = Array.from(container.querySelectorAll<HTMLElement>(rows));
    const index = children.findIndex((row) => {
      const rect = row.getBoundingClientRect();
      return clientY < rect.top + rect.height / 2;
    });
    const last = children.at(-1);
    if (index >= 0) {
      return { position: { ...position, index }, element: children[index], indicator: 'before' };
    }
    return { position, element: last ?? container, indicator: last ? 'after' : 'inside' };
  }

  useEffect(
    () => () => {
      marked.current?.removeAttribute('data-canvas-drop');
    },
    [],
  );

  function target(event: DropPoint): DropTarget | undefined {
    let element = event.target as Element | null;
    if (!element?.closest) {
      return;
    }
    if (element.closest('.m-canvas-block-tools')) {
      // A floating toolbar must not steal a drop intended for the column below it.
      element =
        element.ownerDocument
          .elementsFromPoint(event.clientX, event.clientY)
          .find((node) => !node.closest('.m-canvas-block-tools')) ?? null;
      if (!element) {
        return;
      }
    }
    const row = element.closest<HTMLElement>('[data-canvas-layer], .page-block[data-block-id]');
    const column = element.closest<HTMLElement>('[data-canvas-column]');
    if (row && (!column || column.contains(row))) {
      const id = row.dataset.canvasLayer ?? row.dataset.blockId ?? '';
      const at = locateBlock(blocks, id);
      if (at) {
        const rect = row.getBoundingClientRect();
        const after = event.clientY >= rect.top + rect.height / 2;
        return {
          position: { ...at, index: at.index + (after ? 1 : 0) },
          element: row,
          indicator: after ? 'after' : 'before',
        };
      }
    }
    if (column) {
      const parent = column.dataset.canvasParent ?? '';
      const at = locateBlock(blocks, parent);
      const index = Number(column.dataset.canvasColumn);
      const siblings = at && blockColumns(at.block)?.[index];
      if (siblings) {
        return between(
          column,
          ':scope > .page-block, :scope > .m-blocks-list > .m-block > [data-canvas-layer]',
          event.clientY,
          { parent, column: index, index: siblings.length },
        );
      }
    }
    const root = element.closest<HTMLElement>('[data-canvas-root]');
    if (root) {
      return between(
        root,
        ':scope > .page-block, :scope > .m-block > [data-canvas-layer]',
        event.clientY,
        { parent: '', column: -1, index: blocks.length },
      );
    }
  }

  function atPoint(point: DropPoint, source: BlockDrag) {
    const to = target(point);
    const operation = to && prepareDrop(blocks, source, to.position);
    return to && operation ? { to, operation } : undefined;
  }

  function mark(to: DropTarget) {
    if (marked.current !== to.element) {
      clear();
      marked.current = to.element;
    }
    to.element.dataset.canvasDrop = to.indicator;
  }

  return {
    grab(handle: HTMLElement, start: PointerEvent, source: BlockDrag) {
      if (!start.isPrimary || start.button !== 0) {
        return;
      }
      delete handle.dataset.canvasDragged;
      let moved = false;
      handle.setPointerCapture(start.pointerId);
      const move = (event: PointerEvent) => {
        if (
          event.pointerId !== start.pointerId ||
          (!moved && Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) < 5)
        ) {
          return;
        }
        moved = true;
        handle.dataset.canvasDragged = '';
        const match = atPoint(pointerTarget(handle.ownerDocument, event), source);
        if (match) {
          mark(match.to);
        } else {
          clear();
        }
      };
      const release = (event: PointerEvent) => {
        if (event.pointerId !== start.pointerId) {
          return;
        }
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', release);
        handle.removeEventListener('pointercancel', release);
        handle.removeEventListener('lostpointercapture', release);
        clear();
        if (moved) {
          window.setTimeout(() => delete handle.dataset.canvasDragged, 0);
        }
        if (moved && event.type === 'pointerup') {
          const match = atPoint(pointerTarget(handle.ownerDocument, event), source);
          if (match) {
            onDrop(match.operation.apply(), match.operation.selected);
          }
        }
      };
      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', release);
      handle.addEventListener('pointercancel', release);
      handle.addEventListener('lostpointercapture', release);
    },
  };
}

export type CanvasDragControls = ReturnType<typeof useCanvasDrag>;
