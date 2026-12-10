import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import type { DraftInput, Locale, PageBlockDocument } from '../api/content';
import { blockKind } from '../pages/admin/editor/pageBlocks';
import type { PreviewMessage } from './BuilderCodePanel';
import { BuilderScriptPreview } from './BuilderScriptPreview';
import { locateBlock } from './canvasBlocks';
import { MButton } from './parts';
import type { CanvasDragControls } from './useCanvasDrag';

export type PageCanvasInput = Pick<
  DraftInput,
  'title' | 'summary' | 'page_template' | 'cover_media_id' | 'media_presentations'
> & {
  key: string;
  locale: Locale;
  page_blocks: PageBlockDocument;
};

const widths = [
  { id: 'desktop', label: 'sitePreview.desktop', icon: 'modeSystem', pixels: 0 },
  { id: 'tablet', label: 'meridian.blocks.tablet', icon: 'tablet', pixels: 768 },
  { id: 'phone', label: 'sitePreview.phone', icon: 'phone', pixels: 390 },
] as const satisfies readonly { id: string; label: string; icon: IconName; pixels: number }[];

type InlineField = {
  property: string;
  selector: string;
  limit: number;
  multiline?: boolean;
};

const inlineFields: Partial<Record<NonNullable<ReturnType<typeof blockKind>>, InlineField[]>> = {
  hero: [
    { property: 'eyebrow', selector: '.page-hero-eyebrow', limit: 80 },
    { property: 'heading', selector: 'h2', limit: 200 },
    { property: 'text', selector: '.page-hero-text', limit: 1000, multiline: true },
  ],
  heading: [{ property: 'text', selector: 'h2,h3,h4,h5,h6', limit: 200 }],
  quote: [
    { property: 'text', selector: 'blockquote p', limit: 1000, multiline: true },
    { property: 'cite', selector: 'figcaption', limit: 200 },
  ],
  image: [{ property: 'caption', selector: 'figcaption', limit: 500, multiline: true }],
  media_text: [
    { property: 'heading', selector: 'h2', limit: 200 },
    { property: 'text', selector: '.page-block-body p', limit: 2000, multiline: true },
  ],
  call_to_action: [
    { property: 'heading', selector: 'h2', limit: 200 },
    { property: 'text', selector: 'p', limit: 1000, multiline: true },
  ],
  features: [{ property: 'heading', selector: 'h2', limit: 200 }],
  products: [{ property: 'heading', selector: 'h2', limit: 200 }],
  faq: [{ property: 'heading', selector: 'h2', limit: 200 }],
};

type SelectedActions = {
  name: string;
  canMoveUp: boolean;
  canMoveDown: boolean;
  canDuplicate: boolean;
  move: (offset: number) => void;
  duplicate: () => void;
  remove: () => void;
  add: () => void;
  layout?: { label: string; step: (offset: number) => void };
};

export function PageCanvas({
  input,
  csrf,
  selected,
  onSelect,
  drag,
  actions,
  toolbar,
  previewMode,
  script,
  onCodeIssues,
  onScriptMessage,
  undo,
  redo,
  onText,
  onAdd,
  onDevice,
  onShortcut,
  onInsertAt,
  onTemplates,
}: {
  input: PageCanvasInput;
  csrf: string;
  selected: string;
  onSelect: (id: string) => void;
  drag: CanvasDragControls;
  actions?: SelectedActions;
  toolbar: HTMLElement | null;
  previewMode: boolean;
  script?: { source: string; run: string };
  onCodeIssues: (issues: string[]) => void;
  onScriptMessage: (message: PreviewMessage) => void;
  undo?: () => void;
  redo?: () => void;
  onText: (id: string, property: string, text: string, field: string) => void;
  onAdd: () => void;
  onDevice?: (device: (typeof widths)[number]['id']) => void;
  onShortcut?: (event: KeyboardEvent) => boolean;
  onInsertAt?: (id: string, after: boolean, anchor: { top: number; left: number }) => void;
  onTemplates?: () => void;
}) {
  const { t } = useI18n();
  const [width, setWidth] = useState<(typeof widths)[number]>(widths[0]);
  const [retry, setRetry] = useState(0);
  const [preview, setPreview] = useState({ html: '', error: false, generation: 0 });
  const [editing, setEditing] = useState(false);
  const [stageWidth, setStageWidth] = useState(0);
  const [canvasDocument, setCanvasDocument] = useState<Document>();
  const [toolsPosition, setToolsPosition] = useState<{
    top: number;
    left: number;
    width: number;
  }>();
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const scroll = useRef(0);
  const fieldSession = useRef(0);
  const payload = JSON.stringify(input);
  const hasPreview = !!preview.html;
  const [insertLine, setInsertLine] = useState<{
    id: string;
    after: boolean;
    top: number;
    left: number;
    width: number;
    blockTop: number;
    height: number;
    label: string;
  }>();
  const hideLine = useRef(0);
  const handlers = useRef({
    onSelect,
    onText,
    previewMode,
    undo,
    redo,
    onCodeIssues,
    onShortcut,
    hover: (_event: MouseEvent) => {},
  });
  handlers.current = {
    onSelect,
    onText,
    previewMode,
    undo,
    redo,
    onCodeIssues,
    onShortcut,
    hover: (event: MouseEvent) => {
      const iframe = frame.current;
      const stageElement = stage.current;
      const node = (event.target as Element | null)?.closest<HTMLElement>(
        '.page-block[data-block-id]',
      );
      if (!iframe || !stageElement || !node || previewMode || !onInsertAt) {
        return;
      }
      window.clearTimeout(hideLine.current);
      const block = node.getBoundingClientRect();
      const after = event.clientY > block.top + block.height / 2;
      const view = iframe.getBoundingClientRect();
      const stageRect = stageElement.getBoundingClientRect();
      const scale = view.width / iframe.offsetWidth;
      const edge = (after ? block.bottom : block.top) * scale;
      const id = node.dataset.blockId ?? '';
      const located = locateBlock(input.page_blocks.blocks, id);
      const kind = located && blockKind(located.block);
      setInsertLine({
        id,
        after,
        top: view.top - stageRect.top + stageElement.scrollTop + edge,
        left: view.left - stageRect.left + stageElement.scrollLeft + block.left * scale,
        width: block.width * scale,
        blockTop: view.top - stageRect.top + stageElement.scrollTop + block.top * scale,
        height: block.height * scale,
        label: kind ? t('pageBlocks.' + kind) : '',
      });
    },
  };

  useEffect(() => {
    if (!stage.current) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => setStageWidth(entry.contentRect.width));
    observer.observe(stage.current);
    return () => observer.disconnect();
  }, [hasPreview]);

  useEffect(() => {
    // Keep the working frame and its caret intact while typing. The editor's
    // draft still receives each input and can be saved at any time.
    if (editing) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      const nonce = document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content;
      try {
        const response = await fetch('/api/v1/content/page-canvas', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': csrf,
            'X-Preview-Style-Nonce': nonce ?? '',
          },
          body: payload,
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error('Page canvas request failed');
        }
        const { html, code_issues } = (await response.json()) as {
          html: string;
          code_issues?: string[];
        };
        if (!controller.signal.aborted) {
          handlers.current.onCodeIssues(code_issues ?? []);
          scroll.current = frame.current?.contentDocument?.scrollingElement?.scrollTop ?? 0;
          // Inline edits change the frame DOM before the server responds. Undo
          // can return identical HTML, which still needs a fresh document.
          setCanvasDocument(undefined);
          setPreview((current) => ({ html, error: false, generation: current.generation + 1 }));
        }
      } catch {
        if (!controller.signal.aborted) {
          setPreview((current) => ({ ...current, error: true }));
        }
      }
    }, 200);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [csrf, payload, retry, editing]);

  const blockNodes = canvasDocument
    ? Array.from(canvasDocument.querySelectorAll<HTMLElement>('.page-block[data-block-id]'))
    : [];
  const selectedNode = blockNodes.find((node) => node.dataset.blockId === selected);

  useLayoutEffect(() => {
    const iframe = frame.current;
    const stageElement = stage.current;
    if (!iframe || !stageElement || !selectedNode || previewMode) {
      setToolsPosition(undefined);
      return;
    }
    function place() {
      if (!iframe || !stageElement || !selectedNode || iframe.contentDocument !== canvasDocument) {
        return;
      }
      const block = selectedNode.getBoundingClientRect();
      if (block.bottom < 0 || block.top >= iframe.clientHeight) {
        setToolsPosition(undefined);
        return;
      }
      const view = iframe.getBoundingClientRect();
      const stageRect = stageElement.getBoundingClientRect();
      const scale = view.width / iframe.offsetWidth;
      const width = Math.min(block.width * scale - 12, view.width - 12);
      const rightToLeft = canvasDocument?.documentElement.dir === 'rtl';
      const blockTop = block.top * scale;
      setToolsPosition({
        top: view.top - stageRect.top + stageElement.scrollTop + Math.max(0, blockTop - 42),
        left:
          view.left -
          stageRect.left +
          stageElement.scrollLeft +
          block.left * scale +
          (rightToLeft ? block.width * scale - width - 6 : 6),
        width,
      });
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(iframe);
    observer.observe(selectedNode);
    canvasDocument?.addEventListener('scroll', place, { passive: true });
    stageElement.addEventListener('scroll', place, { passive: true });
    return () => {
      observer.disconnect();
      canvasDocument?.removeEventListener('scroll', place);
      stageElement.removeEventListener('scroll', place);
    };
  }, [selectedNode, canvasDocument, previewMode, width, stageWidth]);

  useEffect(() => {
    if (!canvasDocument) {
      return;
    }
    canvasDocument.documentElement.dataset.builderDevice = width.id;
    canvasDocument.documentElement.toggleAttribute('data-builder-edit', !previewMode);
    canvasDocument.querySelectorAll<HTMLElement>('[data-canvas-field]').forEach((field) => {
      field.tabIndex = previewMode ? -1 : 0;
    });
    canvasDocument.querySelectorAll<HTMLElement>('.page-block[data-block-id]').forEach((node) => {
      node.toggleAttribute(
        'data-canvas-selected',
        !previewMode && node.dataset.blockId === selected,
      );
    });
  }, [canvasDocument, previewMode, selected, width]);

  function initialize(doc: Document) {
    doc.querySelectorAll('a[href], area[href]').forEach((link) => link.removeAttribute('href'));
    doc.documentElement.toggleAttribute('data-builder-edit', !previewMode);
    doc.documentElement.dataset.builderDevice = width.id;
    doc.querySelector('.page-blocks')?.setAttribute('data-canvas-root', '');
    const fields = new Map<HTMLElement, InlineField>();
    for (const node of doc.querySelectorAll<HTMLElement>('.page-block[data-block-id]')) {
      const id = node.dataset.blockId ?? '';
      const at = locateBlock(input.page_blocks.blocks, id);
      const kind = at && blockKind(at.block);
      if (kind === 'columns') {
        node
          .querySelectorAll<HTMLElement>(':scope > .page-block-column')
          .forEach((column, index) => {
            column.dataset.canvasColumn = String(index);
            column.dataset.canvasParent = id;
          });
      }
      for (const spec of (kind && inlineFields[kind]) || []) {
        const field = node.querySelector<HTMLElement>(spec.selector);
        if (field && !field.closest('.public-notice')) {
          field.dataset.canvasField = spec.property;
          field.tabIndex = 0;
          fields.set(field, spec);
        }
      }
    }
    doc.scrollingElement?.scrollTo(0, scroll.current);

    function beginInline(field: HTMLElement, id: string, spec: InlineField) {
      if (field.isContentEditable) {
        return;
      }
      const session = id + ':' + spec.property + ':' + ++fieldSession.current;
      setEditing(true);
      field.setAttribute('contenteditable', 'plaintext-only');
      field.setAttribute('role', 'textbox');
      field.setAttribute('aria-label', t('pageBlocks.field.' + spec.property));
      if (spec.multiline) {
        field.setAttribute('aria-multiline', 'true');
      }
      field.focus({ preventScroll: true });
      function update() {
        const text = Array.from(field.innerText.replaceAll(String.fromCharCode(0), ''))
          .slice(0, spec.limit)
          .join('');
        handlers.current.onText(id, spec.property, text, session);
      }
      field.oninput = (event) => {
        if (!(event as InputEvent).isComposing) {
          update();
        }
      };
      field.onkeydown = (event) => {
        if (event.key === 'Escape' || (event.key === 'Enter' && !spec.multiline)) {
          event.preventDefault();
          field.blur();
        }
      };
      field.onblur = () => {
        field.removeAttribute('contenteditable');
        field.removeAttribute('role');
        field.removeAttribute('aria-label');
        field.removeAttribute('aria-multiline');
        field.oninput = null;
        field.onkeydown = null;
        field.onblur = null;
        setEditing(false);
      };
    }

    doc.onclick = (event) => {
      if (handlers.current.previewMode) {
        return;
      }
      const element = event.target as Element | null;
      if (!element?.closest || element.closest('.m-canvas-block-tools')) {
        return;
      }
      const block = element.closest<HTMLElement>('.page-block[data-block-id]');
      handlers.current.onSelect(block?.dataset.blockId ?? '');
    };
    doc.ondblclick = (event) => {
      if (handlers.current.previewMode) {
        return;
      }
      const field = (event.target as Element | null)?.closest<HTMLElement>('[data-canvas-field]');
      const id = field?.closest<HTMLElement>('.page-block[data-block-id]')?.dataset.blockId;
      const spec = field && fields.get(field);
      if (field && id && spec) {
        beginInline(field, id, spec);
      }
    };
    doc.onkeydown = (event) => {
      if (event.defaultPrevented || (event.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      if (event.key === 'Enter' && !handlers.current.previewMode) {
        const field = event.target as HTMLElement | null;
        const spec = field && fields.get(field);
        const id = field?.closest<HTMLElement>('.page-block[data-block-id]')?.dataset.blockId;
        if (field && spec && id) {
          event.preventDefault();
          handlers.current.onSelect(id);
          beginInline(field, id, spec);
          return;
        }
      }
      if (handlers.current.onShortcut) {
        if (handlers.current.onShortcut(event)) {
          event.preventDefault();
        }
        return;
      }
      const history = event.shiftKey ? handlers.current.redo : handlers.current.undo;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && history) {
        event.preventDefault();
        history();
      }
    };
    doc.onmousemove = (event) => handlers.current.hover(event);
    doc.onmouseleave = () => {
      window.clearTimeout(hideLine.current);
      hideLine.current = window.setTimeout(() => setInsertLine(undefined), 250);
    };
    doc.addEventListener('scroll', () => setInsertLine(undefined), { passive: true });
    setCanvasDocument(doc);
  }

  const deviceControls = (
    <div className="m-page-canvas-widths" role="group" aria-label={t('pageBlocks.previewWidth')}>
      {widths.map((device) => (
        <button
          key={device.id}
          type="button"
          aria-label={t(device.label)}
          aria-pressed={width === device}
          title={t(device.label)}
          onClick={() => {
            setWidth(device);
            onDevice?.(device.id);
          }}
        >
          <Icon name={device.icon} size={16} />
        </button>
      ))}
    </div>
  );
  const root = canvasDocument?.querySelector('.page-blocks');
  const frameStyle = width.pixels
    ? {
        inlineSize: width.pixels + 2,
        zoom: stageWidth ? Math.min(1, stageWidth / (width.pixels + 2)) : 1,
      }
    : undefined;

  return (
    <section className="m-page-canvas" aria-label={t('meridian.blocks.livePreview')}>
      {toolbar &&
        createPortal(
          <>
            {deviceControls}
            {!previewMode && (
              <div className="m-canvas-history">
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="undo"
                  aria-label={t('meridian.blocks.undo')}
                  title={t('meridian.blocks.undo')}
                  disabled={!undo}
                  onClick={undo}
                />
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="redo"
                  aria-label={t('meridian.blocks.redo')}
                  title={t('meridian.blocks.redo')}
                  disabled={!redo}
                  onClick={redo}
                />
              </div>
            )}
          </>,
          toolbar,
        )}
      <header className="m-page-canvas-toolbar">
        <span className="m-page-canvas-live">{t('meridian.blocks.frame.' + width.id)}</span>
        {!toolbar && deviceControls}
      </header>
      {preview.error && (
        <div className="m-page-canvas-message" role="status">
          {t('meridian.blocks.previewFailed')}
          <MButton size="sm" onClick={() => setRetry(retry + 1)}>
            {t('public.retry')}
          </MButton>
        </div>
      )}
      {preview.html ? (
        <div className="m-page-canvas-stage" ref={stage}>
          {previewMode && script ? (
            <BuilderScriptPreview
              key={script.run}
              html={preview.html}
              device={width.id}
              source={script.source}
              title={t('meridian.blocks.livePreview')}
              style={frameStyle}
              onMessage={onScriptMessage}
            />
          ) : (
            <iframe
              key={preview.generation}
              ref={frame}
              title={t('meridian.blocks.livePreview')}
              sandbox="allow-same-origin"
              srcDoc={preview.html}
              style={frameStyle}
              onLoad={(event) => {
                const doc = event.currentTarget.contentDocument;
                if (doc) {
                  initialize(doc);
                }
              }}
            />
          )}
        </div>
      ) : (
        !preview.error && (
          <p className="m-page-canvas-message" role="status">
            {t('public.loading')}
          </p>
        )
      )}
      {!previewMode &&
        root &&
        !input.page_blocks.blocks.length &&
        createPortal(
          <div className="m-canvas-empty-page">
            <Icon name="builder" size={28} />
            <h2>{t('meridian.blocks.emptyTitle')}</h2>
            <p>{t('meridian.blocks.emptyHelp')}</p>
            <div>
              <button type="button" className="m-canvas-empty-block" onClick={onAdd}>
                <Icon name="plus" size={18} />
                {t('pageBlocks.add')}
              </button>
              {onTemplates && (
                <button type="button" className="m-canvas-empty-secondary" onClick={onTemplates}>
                  <Icon name="layout" size={18} />
                  {t('meridian.blocks.templates')}
                </button>
              )}
            </div>
          </div>,
          root,
        )}
      {!previewMode &&
        stage.current &&
        insertLine &&
        onInsertAt &&
        createPortal(
          <>
            {insertLine.id !== selected && (
              <div
                className="m-canvas-hover"
                aria-hidden="true"
                style={{
                  top: insertLine.blockTop,
                  left: insertLine.left,
                  width: insertLine.width,
                  height: insertLine.height,
                }}
              >
                {insertLine.label && <span>{insertLine.label}</span>}
              </div>
            )}
            <div
              className="m-canvas-insert"
              style={{ top: insertLine.top, left: insertLine.left, width: insertLine.width }}
              onPointerEnter={() => window.clearTimeout(hideLine.current)}
              onPointerLeave={() => {
                hideLine.current = window.setTimeout(() => setInsertLine(undefined), 250);
              }}
            >
              <button
                type="button"
                onClick={(event) => {
                  const rect = event.currentTarget.getBoundingClientRect();
                  onInsertAt(insertLine.id, insertLine.after, {
                    top: rect.bottom + 6,
                    left: rect.left,
                  });
                  setInsertLine(undefined);
                }}
              >
                <Icon name="plus" size={14} />
                {t('pageBlocks.add')}
              </button>
            </div>
          </>,
          stage.current,
        )}
      {!previewMode &&
        stage.current &&
        toolsPosition &&
        actions &&
        createPortal(
          <div
            className="m-canvas-block-tools"
            role="toolbar"
            aria-label={actions.name}
            style={{
              top: toolsPosition.top,
              left: toolsPosition.left,
              maxWidth: toolsPosition.width,
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="m-canvas-grip"
              aria-label={t('meridian.blocks.drag')}
              title={t('meridian.blocks.drag')}
              onPointerDown={(event) =>
                drag.grab(event.currentTarget, event.nativeEvent, { id: selected })
              }
            >
              <Icon name="grip" size={16} />
            </button>
            <span className="m-canvas-block-tool-name">{actions.name}</span>
            {actions.layout && (
              <div
                className="m-canvas-layout-tools"
                role="group"
                aria-label={t('pageBlocks.variant')}
              >
                <button
                  type="button"
                  aria-label={t('meridian.blocks.previousLayout')}
                  onClick={() => actions.layout?.step(-1)}
                >
                  <Icon name="chevron" size={13} />
                </button>
                <span>{actions.layout.label}</span>
                <button
                  type="button"
                  aria-label={t('meridian.blocks.nextLayout')}
                  onClick={() => actions.layout?.step(1)}
                >
                  <Icon name="chevron" size={13} />
                </button>
              </div>
            )}
            <button
              type="button"
              aria-label={t('pageBlocks.moveUp')}
              title={t('pageBlocks.moveUp')}
              disabled={!actions.canMoveUp}
              onClick={() => actions.move(-1)}
            >
              <Icon name="arrowUp" size={15} />
            </button>
            <button
              type="button"
              aria-label={t('pageBlocks.moveDown')}
              title={t('pageBlocks.moveDown')}
              disabled={!actions.canMoveDown}
              onClick={() => actions.move(1)}
            >
              <Icon name="arrowDown" size={15} />
            </button>
            <button
              type="button"
              aria-label={t('pageBlocks.add')}
              title={t('pageBlocks.add')}
              onClick={actions.add}
            >
              <Icon name="plus" size={15} />
            </button>
            <button
              type="button"
              aria-label={t('meridian.blocks.duplicate')}
              title={t('meridian.blocks.duplicate')}
              disabled={!actions.canDuplicate}
              onClick={actions.duplicate}
            >
              <Icon name="copy" size={15} />
            </button>
            <button
              type="button"
              aria-label={t('config.remove')}
              title={t('config.remove')}
              onClick={actions.remove}
            >
              <Icon name="trash" size={15} />
            </button>
          </div>,
          stage.current,
        )}
    </section>
  );
}
