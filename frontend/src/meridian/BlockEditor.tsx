import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import { Icon, type IconName } from '../../../ui/src/components/Icon';
import { resolveLabel } from '../../../ui/src/i18n/resolve';
import { dirOf } from '../../../ui/src/i18n/locales';
import type { BuilderDevice, Locale, PageBlock, PageBlockDocument } from '../api/content';
import { formsURL, type LeadForm } from '../api/forms';
import type { ResourceReference } from '../api/resources';
import type { StoreWorkspace } from '../api/store';
import {
  contributionKey,
  localizedContribution,
  useDesignControls,
  useExtensionCatalog,
  type RegisteredContribution,
} from '../features/owner/ExtensionCatalog';
import { MediaLibrary, type UsedMedia } from '../features/owner/MediaLibrary';
import { ResourceLinkField } from '../features/owner/ResourceLinkField';
import {
  blockColumns,
  blockGroups,
  blockItems,
  blockKind,
  blockSummary,
  blockSurfaces,
  blockVariants,
  countBlocks,
  copyBlocks,
  createBlock,
  moveBlock,
  pageTemplates,
  starterBlock,
  templateBlocks,
  withBlockStyle,
  type BlockKind,
} from '../pages/admin/editor/pageBlocks';
import { Sketch, sketches } from '../pages/admin/editor/PageBlockStyle';
import { createPluginBlock, PluginBlockFields } from '../pages/admin/editor/PluginBlockFields';
import { useBuilderRecipes } from '../pages/admin/editor/useBuilderRecipes';
import { useResource } from '../pages/public/api';
import {
  BuilderAdvanced,
  BuilderCodePanel,
  flattenBlocks,
  type CodeTab,
  type PreviewMessage,
} from './BuilderCodePanel';
import {
  loadBlockTemplates,
  storeBlockTemplates,
  type SavedBlockTemplate,
} from './builderTemplates';
import {
  changeBlock,
  locateBlock,
  prepareDrop,
  removeBlock,
  type BlockPosition,
} from './canvasBlocks';
import { BlockDesignFields, PageStylesPanel } from './BlockDesign';
import { InlineImages } from './InlineImages';
import {
  BuilderToast,
  QuickInsert,
  ShortcutsDialog,
  type QuickOption,
  type ToastMessage,
} from './BuilderOverlays';
import { PageCanvas, type PageCanvasInput } from './PageCanvas';
import { MButton, MField, MTabs } from './parts';
import { useCanvasDrag, type CanvasDragControls } from './useCanvasDrag';

const icons: Record<BlockKind, IconName> = {
  hero: 'image',
  media_text: 'split',
  features: 'layout',
  heading: 'article',
  markdown: 'page',
  quote: 'quote',
  image: 'image',
  content_list: 'ul',
  products: 'bag',
  call_to_action: 'sparkle',
  button: 'link',
  form: 'forms',
  faq: 'updown',
  columns: 'split',
  divider: 'hr',
};

type LibraryPanel = 'blocks' | 'sections' | 'templates';

type Shared = {
  locale: Locale;
  csrf: string;
  forms: LeadForm[];
  remaining: number;
  open: string;
  setOpen: (id: string) => void;
  focus: (id: string) => void;
  pickImage: (id: string) => void;
  blockStyles: boolean;
  device: BuilderDevice;
  visual: boolean;
  inspector: HTMLDivElement | null;
  drag?: CanvasDragControls;
  pageBlocks: PageBlock[];
  addRule: (selector: string) => void;
  saveTemplate: (block: PageBlock, name: string) => boolean;
};

type History = {
  current: PageBlockDocument;
  past: PageBlockDocument[];
  future: PageBlockDocument[];
  field?: string;
};

function VisualBlockInspector({
  name,
  icon,
  description,
  design,
  close,
  children,
  advanced,
}: {
  name: string;
  icon: IconName;
  description: string;
  design: boolean;
  close: () => void;
  children: ReactNode;
  advanced: ReactNode;
}) {
  const { t } = useI18n();
  const [tab, setTab] = useState('content');
  return (
    <div data-inspector-tab={tab}>
      <div className="m-visual-inspector-heading">
        <span className="m-visual-inspector-icon">
          <Icon name={icon} size={18} />
        </span>
        <div>
          <h2>{name}</h2>
          {description && <p>{description}</p>}
        </div>
        <MButton
          size="sm"
          tone="quiet"
          icon="close"
          aria-label={t('meridian.blocks.closeBlock')}
          title={t('meridian.blocks.closeBlock')}
          onClick={close}
        />
      </div>
      <div className="m-visual-inspector-tabs">
        <MTabs
          label={name}
          current={tab}
          onChange={setTab}
          tabs={[
            {
              key: 'content',
              label: t('meridian.blocks.contentTab'),
              controls: 'builder-inspector-content',
            },
            ...(design
              ? [
                  {
                    key: 'design',
                    label: t('meridian.blocks.designTab'),
                    controls: 'builder-inspector-design',
                  },
                ]
              : []),
            {
              key: 'advanced',
              label: t('meridian.blocks.advancedTab'),
              controls: 'builder-inspector-advanced',
            },
          ]}
        />
      </div>
      <div hidden={tab === 'advanced'}>{children}</div>
      {tab === 'advanced' && advanced}
    </div>
  );
}

/** The Meridian page builder: an outline of blocks, one open at a time, and a library. */
export function MeridianBlockEditor({
  value,
  title,
  summary,
  locale,
  csrf,
  onChange,
  canvas,
}: {
  value: PageBlockDocument;
  title: string;
  summary: string;
  locale: Locale;
  csrf: string;
  onChange: (value: PageBlockDocument) => void;
  canvas?: {
    page: PageCanvasInput;
    settings: ReactNode;
    toolbar: HTMLElement | null;
    preview: boolean;
    setPreview: (preview: boolean) => void;
    save?: () => void;
  };
}) {
  const { t, locale: interfaceLocale } = useI18n();
  const { items: contributions } = useExtensionCatalog();
  const design = useDesignControls();
  const [selected, setOpenState] = useState('');
  const currentBlock = selected ? locateBlock(value.blocks, selected) : undefined;
  const open = currentBlock?.block.id ?? '';
  const [library, setLibrary] = useState<'' | LibraryPanel>(value.blocks.length ? '' : 'templates');
  const [picker, setPicker] = useState('');
  const [canvasPanel, setCanvasPanel] = useState<LibraryPanel | 'layers' | 'styles' | 'code'>(
    'blocks',
  );
  const [inspector, setInspector] = useState<HTMLDivElement | null>(null);
  const [history, setHistory] = useState<History>({ current: value, past: [], future: [] });
  const [insertion, setInsertion] = useState<BlockPosition>();
  const [codeTab, setCodeTab] = useState<CodeTab>('head');
  const [codeIssues, setCodeIssues] = useState<string[]>([]);
  const [script, setScript] = useState<{ source: string; run: string }>();
  const [messages, setMessages] = useState<PreviewMessage[]>([]);
  const [templates, setTemplates] = useState(loadBlockTemplates);
  const [device, setDevice] = useState<BuilderDevice>('desktop');
  const [quick, setQuick] = useState<{
    position: BlockPosition;
    anchor: { top: number; left: number };
  }>();
  const [keys, setKeys] = useState(false);
  const [toast, setToast] = useState<ToastMessage>();
  const shortcut = useRef<(event: KeyboardEvent) => boolean>(() => false);
  const latestTravel = useRef<(undo: boolean) => void>(() => {});
  const focus = useRef('');
  const catalog = useResource<LeadForm[]>(formsURL);
  const forms = Array.isArray(catalog.data)
    ? catalog.data.filter((form) => form.enabled && !form.withdrawn)
    : [];
  const used = countBlocks(value.blocks);
  const recipes = useBuilderRecipes(locale);
  const panels: { key: LibraryPanel; label: string }[] = [
    { key: 'blocks', label: t('meridian.blocks.blocksTab') },
    { key: 'templates', label: t('meridian.blocks.templates') },
  ];
  if (recipes.some((recipe) => recipe.target === 'section')) {
    panels.splice(1, 0, { key: 'sections', label: t('meridian.blocks.sections') });
  }
  const openPanel = panels.some((panel) => panel.key === library) ? library : '';
  const libraryId = useId();
  useLayoutEffect(() => {
    if (focus.current) {
      document.getElementById('m-block-' + focus.current)?.focus({ preventScroll: !!canvas });
      focus.current = '';
    }
  }, [value, open, picker, !!canvas]);
  const timeline = history.current === value ? history : { current: value, past: [], future: [] };
  const commitDocument = (next: PageBlockDocument, field?: string) => {
    const past =
      field && timeline.field === field ? timeline.past : [...timeline.past.slice(-49), value];
    setHistory({ current: next, past, future: [], field });
    onChange(next);
  };
  const commit = (blocks: PageBlock[], field?: string) =>
    commitDocument({ ...value, blocks }, field);
  const changeCode = (field: CodeTab, source: string, group?: string) => {
    const code = { ...value.code, [field]: source };
    commitDocument({ ...value, code }, group);
  };
  const addRule = (selector: string) => {
    const source = value.code?.css ?? '';
    if (!source.includes(selector + ' {')) {
      changeCode('css', [source.trimEnd(), selector + ' {\n  \n}'].filter(Boolean).join('\n\n'));
    }
    setCodeTab('css');
    setCanvasPanel('code');
    requestAnimationFrame(() => document.getElementById('builder-code-css')?.focus());
  };
  const togglePreview = () => {
    setScript(undefined);
    setMessages([]);
    canvas?.setPreview(!canvas.preview);
  };
  useEffect(() => {
    if (!canvas?.preview) {
      setScript(undefined);
      setMessages([]);
    }
  }, [canvas?.preview]);
  const pageBlocks = flattenBlocks(value.blocks);
  const updateTemplates = (next: SavedBlockTemplate[]) => {
    if (!storeBlockTemplates(next)) {
      return false;
    }
    setTemplates(next);
    return true;
  };
  const travel = (undo: boolean) => {
    const source = undo ? timeline.past : timeline.future;
    const next = source.at(-1);
    if (next) {
      setHistory({
        current: next,
        past: undo ? source.slice(0, -1) : [...timeline.past, value],
        future: undo ? [...timeline.future, value] : source.slice(0, -1),
      });
      onChange(next);
    }
  };
  latestTravel.current = travel;
  const notify = (text: string, undoable = false) =>
    setToast({
      id: Date.now(),
      text,
      action: undoable
        ? { label: t('meridian.blocks.undo'), run: () => latestTravel.current(true) }
        : undefined,
    });
  useEffect(() => {
    if (!canvas) {
      return;
    }
    const listener = (event: KeyboardEvent) => {
      if (shortcut.current(event)) {
        event.preventDefault();
      }
    };
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, [!!canvas]);
  const setOpen = (id: string) => {
    focus.current = id;
    setOpenState(id);
  };
  const drag = useCanvasDrag(value.blocks, (next, id) => {
    commit(next);
    setInsertion(undefined);
    setOpenState(id);
  });
  const insert = (blocks: PageBlock[]) => {
    const position = insertion ?? { parent: '', column: -1, index: value.blocks.length };
    const operation = prepareDrop(value.blocks, { blocks }, position);
    if (!operation) {
      return;
    }
    commit(operation.apply());
    setInsertion(undefined);
    setLibrary('');
    setOpen(operation.selected);
  };
  const outline = (
    <BlockList
      blocks={value.blocks}
      onChange={(blocks) => commit(blocks)}
      depth={1}
      shared={{
        locale,
        csrf,
        forms,
        remaining: 100 - used,
        open,
        setOpen,
        focus: (id) => {
          focus.current = id;
        },
        pickImage: setPicker,
        blockStyles: design.blockStyles,
        device,
        visual: !!canvas,
        inspector,
        drag: canvas ? drag : undefined,
        pageBlocks,
        addRule,
        saveTemplate: (block, name) =>
          updateTemplates([{ id: crypto.randomUUID(), name, block }, ...templates].slice(0, 30)),
      }}
    />
  );
  const libraryPanel = (panel: LibraryPanel) => (
    <Library
      id={libraryId}
      panel={panel}
      panels={panels}
      recipes={recipes}
      setPanel={setLibrary}
      remaining={100 - used}
      forms={forms}
      locale={locale}
      title={title}
      summary={summary}
      insert={insert}
      visual={!!canvas}
      drag={canvas ? drag : undefined}
      savedTemplates={templates}
      removeTemplate={(id) => updateTemplates(templates.filter((item) => item.id !== id))}
      replace={
        canvas
          ? (blocks) => {
              commit(blocks);
              setOpenState('');
              notify(t('meridian.blocks.pageReplaced'), true);
            }
          : undefined
      }
    />
  );
  function choose(media: UsedMedia) {
    if (media.kind !== 'image') {
      return;
    }
    const [target, id] = picker.startsWith('design:')
      ? ['design', picker.slice(7)]
      : ['media', picker];
    commit(
      changeBlock(value.blocks, id, (block) =>
        target === 'design'
          ? { ...block, design: { ...block.design, image: media.id } }
          : { ...block, properties: { ...block.properties, media_id: media.id } },
      ),
    );
    focus.current = id;
    setPicker('');
  }
  if (picker) {
    return (
      <section className="m-widget m-blocks-picker" aria-label={t('pageBlocks.chooseImage')}>
        <header className="m-w-head">
          <h2>{t('pageBlocks.chooseImage')}</h2>
          <MButton
            size="sm"
            onClick={() => {
              focus.current = picker.replace(/^design:/, '');
              setPicker('');
            }}
          >
            {t('config.cancel')}
          </MButton>
        </header>
        <div className="m-w-body">
          <MediaLibrary csrf={csrf} imageOnly onSelect={choose} />
        </div>
      </section>
    );
  }
  if (canvas) {
    const sidebar: { key: typeof canvasPanel; label: string; icon: IconName }[] = [
      { key: 'blocks', label: t('meridian.blocks.addTab'), icon: 'builder' },
      { key: 'layers', label: t('meridian.blocks.layers'), icon: 'ul' },
      ...panels
        .filter(({ key }) => key !== 'blocks')
        .map((panel) => ({ ...panel, icon: 'layout' as const })),
      ...(design.pageStyles
        ? [{ key: 'styles' as const, label: t('meridian.design.styles'), icon: 'palette' as const }]
        : []),
      { key: 'code', label: t('meridian.blocks.codeTab'), icon: 'code' },
    ];
    const panel = sidebar.some(({ key }) => key === canvasPanel) ? canvasPanel : 'blocks';
    const block = currentBlock?.block;
    const kind = block && blockKind(block);
    const plugin =
      block &&
      contributions.find(
        (item) =>
          item.kind === 'builder_block' &&
          contributionKey(item) === block.type &&
          item.version === block.version,
      );
    const layouts = kind && ['', ...blockVariants[kind]];
    const layoutIndex =
      layouts && Math.max(0, layouts.indexOf(String(block?.properties.variant ?? '')));
    const selectedActions = currentBlock && {
      name: kind
        ? t('pageBlocks.' + kind)
        : plugin
          ? localizedContribution(plugin.label, interfaceLocale)
          : t('pageBlocks.unavailable'),
      canMoveUp: currentBlock.index > 0,
      canMoveDown: currentBlock.index < currentBlock.siblings.length - 1,
      canDuplicate: countBlocks([currentBlock.block]) <= 100 - used,
      layout:
        layouts && typeof layoutIndex === 'number'
          ? {
              label: t(
                layouts[layoutIndex]
                  ? 'pageBlocks.variant.' + layouts[layoutIndex]
                  : 'pageBlocks.variant.default',
              ),
              step: (offset: number) => {
                const variant = layouts[(layoutIndex + layouts.length + offset) % layouts.length];
                commit(
                  changeBlock(value.blocks, currentBlock.block.id, (item) =>
                    withBlockStyle(item, 'variant', variant),
                  ),
                );
              },
            }
          : undefined,
      move: (offset: number) => {
        const operation = prepareDrop(
          value.blocks,
          { id: currentBlock.block.id },
          {
            ...currentBlock,
            index: currentBlock.index + offset + (offset > 0 ? 1 : 0),
          },
        );
        if (operation) {
          commit(operation.apply());
        }
      },
      duplicate: () => {
        const operation = prepareDrop(
          value.blocks,
          { blocks: copyBlocks([currentBlock.block]) },
          { ...currentBlock, index: currentBlock.index + 1 },
        );
        if (operation) {
          commit(operation.apply());
          setOpenState(operation.selected);
        }
      },
      remove: () => {
        commit(removeBlock(value.blocks, currentBlock));
        setOpenState('');
        notify(
          t('meridian.blocks.blockRemoved', { name: t('pageBlocks.' + (kind ?? 'unavailable')) }),
          true,
        );
      },
      add: () => {
        setInsertion({ ...currentBlock, index: currentBlock.index + 1 });
        setCanvasPanel('blocks');
      },
    };
    const quickOptions: QuickOption[] = [
      ...blockGroups.flatMap((group) =>
        group.kinds.map((item) => ({
          key: 'core:' + item,
          label: t('pageBlocks.' + item),
          description: t('meridian.blocks.desc.' + item),
          icon: icons[item],
          disabled: used >= 100 || (item === 'form' && !forms.length),
        })),
      ),
      ...contributions
        .filter((item) => item.kind === 'builder_block' && !item.retained)
        .map((item) => ({
          key: 'plugin:' + contributionKey(item),
          label: localizedContribution(item.label, interfaceLocale),
          description: '',
          icon: item.schema?.icon ?? ('plug' as const),
          disabled: used >= 100,
        })),
    ];
    const openQuick = (position?: BlockPosition, anchor?: { top: number; left: number }) => {
      const stage = document.querySelector('.m-page-canvas')?.getBoundingClientRect();
      setQuick({
        position:
          position ??
          (currentBlock
            ? { ...currentBlock, index: currentBlock.index + 1 }
            : { parent: '', column: -1, index: value.blocks.length }),
        anchor: anchor ?? {
          top: (stage?.top ?? 80) + 72,
          left: (stage ? stage.left + stage.width / 2 : 400) - 170,
        },
      });
    };
    const pickQuick = (key: string) => {
      if (!quick) {
        return;
      }
      const item = key.startsWith('core:') ? (key.slice(5) as BlockKind) : undefined;
      const contributed = contributions.find((entry) => 'plugin:' + contributionKey(entry) === key);
      const blocks = item
        ? [
            starterBlock(
              item,
              locale,
              (key) => resolveLabel(key, locale).text,
              item === 'form' && forms[0]
                ? { form_key: forms[0].key, form_version: forms[0].version }
                : {},
            ),
          ]
        : contributed
          ? [createPluginBlock(contributed)]
          : [];
      const operation = blocks.length && prepareDrop(value.blocks, { blocks }, quick.position);
      setQuick(undefined);
      if (operation) {
        commit(operation.apply());
        setOpenState(operation.selected);
      }
    };
    shortcut.current = (event) => {
      const target = event.target as HTMLElement | null;
      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      if (mod && key === 's' && canvas.save) {
        canvas.save();
        return true;
      }
      if (mod && event.shiftKey && key === 'p') {
        togglePreview();
        return true;
      }
      const typing =
        !!target?.isContentEditable ||
        !!target?.closest?.(
          'input, textarea, select, [role="tab"], [role="radio"], [role="option"]',
        );
      if (typing || quick || keys || picker || canvas.preview) {
        return false;
      }
      const onCanvas =
        !target ||
        target === document.body ||
        target.ownerDocument !== document ||
        !!target.closest('.m-page-canvas, .m-canvas-block-tools, .m-visual-library .m-blocks-list');
      if (event.key === 'Escape' && open) {
        setOpenState('');
        return true;
      }
      if (event.key === '/' && !mod) {
        openQuick();
        return true;
      }
      if (event.key === '?') {
        setKeys(true);
        return true;
      }
      if (mod && (key === 'z' || key === 'y')) {
        travel(key === 'z' && !event.shiftKey);
        return true;
      }
      if (!onCanvas) {
        return false;
      }
      const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown';
      if (!selectedActions) {
        if (event.key === 'ArrowDown' && pageBlocks[0]) {
          setOpenState(pageBlocks[0].id);
          return true;
        }
        return false;
      }
      if (mod && key === 'd') {
        if (selectedActions.canDuplicate) {
          selectedActions.duplicate();
        }
        return true;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        selectedActions.remove();
        return true;
      }
      if (vertical && event.altKey) {
        const up = event.key === 'ArrowUp';
        if (up ? selectedActions.canMoveUp : selectedActions.canMoveDown) {
          selectedActions.move(up ? -1 : 1);
        }
        return true;
      }
      if (vertical && !mod) {
        const at = pageBlocks.findIndex((item) => item.id === open);
        const next = pageBlocks[at + (event.key === 'ArrowDown' ? 1 : -1)];
        if (next) {
          setOpenState(next.id);
        }
        return true;
      }
      return false;
    };
    return (
      <div
        className="m-visual-builder"
        data-preview={canvas.preview || undefined}
        data-code-preview={(canvas.preview && panel === 'code') || undefined}
      >
        <aside className="m-visual-library" aria-label={t('meridian.blocks.library')}>
          <div className="m-visual-rail" role="group" aria-label={t('meridian.blocks.library')}>
            {sidebar.map(({ key, label, icon }) => (
              <button
                key={key}
                type="button"
                aria-pressed={panel === key}
                onClick={() => setCanvasPanel(key)}
              >
                <Icon name={icon} size={17} />
                {label}
              </button>
            ))}
            <button
              type="button"
              className="m-visual-rail-help"
              aria-haspopup="dialog"
              onClick={() => setKeys(true)}
            >
              <Icon name="keyboard" size={17} />
              {t('meridian.keys.rail')}
            </button>
          </div>
          <div className="m-visual-library-body">
            <div hidden={panel !== 'layers'}>
              <h2 className="m-visual-heading">
                {t('meridian.blocks.layers')}
                <span className="m-visual-count">{t('meridian.blocks.onPage', { n: used })}</span>
              </h2>
              {!!value.blocks.length && outline}
              {!value.blocks.length && <p className="m-empty">{t('meridian.blocks.empty')}</p>}
            </div>
            {panel === 'code' ? (
              <BuilderCodePanel
                code={value.code}
                tab={codeTab}
                setTab={setCodeTab}
                change={(field, source) => changeCode(field, source, 'code:' + field)}
                issues={codeIssues}
                blocks={pageBlocks}
                addRule={addRule}
                preview={canvas.preview}
                togglePreview={togglePreview}
                run={() => {
                  setMessages([]);
                  setScript({ source: value.code?.javascript ?? '', run: crypto.randomUUID() });
                  canvas.setPreview(true);
                }}
                messages={messages}
              />
            ) : panel === 'styles' ? (
              <PageStylesPanel
                theme={value.theme}
                change={(theme) => commitDocument({ ...value, theme }, 'styles')}
              />
            ) : (
              panel !== 'layers' && libraryPanel(panel)
            )}
          </div>
        </aside>
        <PageCanvas
          input={canvas.page}
          csrf={csrf}
          selected={open}
          onSelect={setOpenState}
          drag={drag}
          actions={selectedActions}
          toolbar={canvas.toolbar}
          previewMode={canvas.preview}
          script={script}
          onCodeIssues={setCodeIssues}
          onScriptMessage={(message) => setMessages((current) => [...current.slice(-29), message])}
          undo={timeline.past.length ? () => travel(true) : undefined}
          redo={timeline.future.length ? () => travel(false) : undefined}
          onText={(id, property, text, field) =>
            commit(
              changeBlock(value.blocks, id, (item) => ({
                ...item,
                properties: { ...item.properties, [property]: text },
              })),
              field,
            )
          }
          onAdd={() => {
            setInsertion(undefined);
            setCanvasPanel('blocks');
          }}
          onDevice={setDevice}
          onTemplates={() => setCanvasPanel('templates')}
          onShortcut={(event) => shortcut.current(event)}
          onInsertAt={(id, after, anchor) => {
            const at = locateBlock(value.blocks, id);
            if (at) {
              openQuick({ ...at, index: at.index + (after ? 1 : 0) }, anchor);
            }
          }}
        />
        <aside className="m-visual-inspector" aria-label={t('owner.settings')}>
          <div ref={setInspector} hidden={!open} />
          <div hidden={!!open}>
            <h2 className="m-visual-heading">{t('meridian.blocks.pageSettings')}</h2>
            <div className="m-visual-settings">{canvas.settings}</div>
            <div className="m-visual-shortcuts">
              <strong>{t('meridian.keys.title')}</strong>
              <div>
                <span>{t('meridian.keys.add')}</span>
                <kbd>/</kbd>
              </div>
              <div>
                <span>{t('meridian.keys.undo')}</span>
                <span dir="ltr">
                  <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'}</kbd>
                  <kbd>Z</kbd>
                </span>
              </div>
              <div>
                <span>{t('meridian.keys.all')}</span>
                <kbd>?</kbd>
              </div>
            </div>
          </div>
        </aside>
        {quick && (
          <QuickInsert
            anchor={quick.anchor}
            options={quickOptions}
            pick={pickQuick}
            close={() => setQuick(undefined)}
          />
        )}
        {keys && <ShortcutsDialog close={() => setKeys(false)} />}
        <BuilderToast toast={toast} dismiss={() => setToast(undefined)} />
      </div>
    );
  }
  return (
    <div className="m-blocks" dir={dirOf(locale)}>
      <div className="m-blocks-head">
        <span className="m-muted-line">{t('meridian.blocks.count', { n: used })}</span>
        <div className="m-row-actions">
          {panels.map(({ key: panel, label }) => (
            <MButton
              key={panel}
              size="sm"
              tone={panel === 'blocks' ? 'primary' : undefined}
              icon={panel === 'blocks' ? 'plus' : 'layout'}
              aria-expanded={openPanel === panel}
              aria-controls={libraryId}
              disabled={used >= 100}
              onClick={() => setLibrary(library === panel ? '' : panel)}
            >
              {panel === 'blocks' ? t('pageBlocks.add') : label}
            </MButton>
          ))}
        </div>
      </div>
      {openPanel && libraryPanel(openPanel)}
      {value.blocks.length
        ? outline
        : !openPanel && <p className="m-empty">{t('meridian.blocks.empty')}</p>}
    </div>
  );
}

function Library({
  id,
  panel,
  panels,
  recipes,
  setPanel,
  remaining,
  forms,
  locale,
  title,
  summary,
  insert,
  visual,
  drag,
  savedTemplates,
  removeTemplate,
  replace,
}: {
  id: string;
  panel: LibraryPanel;
  panels: { key: LibraryPanel; label: string }[];
  recipes: ReturnType<typeof useBuilderRecipes>;
  setPanel: (panel: LibraryPanel) => void;
  remaining: number;
  forms: LeadForm[];
  locale: Locale;
  title: string;
  summary: string;
  insert: (blocks: PageBlock[]) => void;
  visual: boolean;
  drag?: CanvasDragControls;
  savedTemplates: SavedBlockTemplate[];
  removeTemplate: (id: string) => boolean;
  replace?: (blocks: PageBlock[]) => void;
}) {
  const { t, locale: interfaceLocale } = useI18n();
  const { items } = useExtensionCatalog();
  const plugins = items.filter((item) => item.kind === 'builder_block' && !item.retained);
  const [query, setQuery] = useState('');
  const [templateError, setTemplateError] = useState(false);
  const matches = (label: string) =>
    !visual || label.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  const tile = (
    make: () => PageBlock[],
    disabled: boolean,
  ): React.ButtonHTMLAttributes<HTMLButtonElement> => ({
    disabled,
    onClick: (event) => {
      if (event.detail === 0 || !event.currentTarget.hasAttribute('data-canvas-dragged')) {
        insert(make());
      }
    },
    onPointerDown: (event) => {
      if (drag && !disabled) {
        drag.grab(event.currentTarget, event.nativeEvent, { blocks: make() });
      }
    },
  });
  const pluginTile = (item: RegisteredContribution) => (
    <button
      key={contributionKey(item)}
      type="button"
      className="m-blocks-tile"
      {...tile(() => [createPluginBlock(item)], remaining < 1)}
    >
      <span className={visual ? 'm-visual-tile-art' : undefined}>
        <Icon name={item.schema?.icon ?? 'plug'} size={18} />
      </span>
      <strong>{localizedContribution(item.label, interfaceLocale)}</strong>
    </button>
  );
  const text = (key: string) => resolveLabel(key, locale).text;
  return (
    <section
      id={id}
      className="m-widget m-blocks-library"
      aria-label={t('meridian.blocks.library')}
    >
      {visual ? (
        <h2 className="m-visual-heading">
          {panel === 'blocks'
            ? t('pageBlocks.add')
            : panels.find(({ key }) => key === panel)?.label}
          {panel === 'blocks' && (
            <span className="m-visual-count">
              {t('meridian.blocks.available', {
                n: blockGroups.reduce((n, group) => n + group.kinds.length, 0) + plugins.length,
              })}
            </span>
          )}
        </h2>
      ) : (
        <header className="m-w-head">
          <MTabs
            label={t('meridian.blocks.library')}
            current={panel}
            onChange={(key) => setPanel(key as LibraryPanel)}
            tabs={panels}
          />
        </header>
      )}
      <div className="m-w-body">
        {visual && panel === 'blocks' && (
          <label className="m-visual-library-search">
            <Icon name="search" size={16} />
            <input
              type="search"
              aria-label={t('meridian.blocks.search')}
              placeholder={t('meridian.blocks.search')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        )}
        {panel === 'blocks' ? (
          <>
            {blockGroups.map((group) => {
              const kinds = group.kinds.filter((kind) => matches(t('pageBlocks.' + kind)));
              const contributed = plugins.filter(
                (item) =>
                  item.schema?.group === group.id &&
                  matches(localizedContribution(item.label, interfaceLocale)),
              );
              if (!kinds.length && !contributed.length) {
                return null;
              }
              return (
                <div className="m-blocks-group" key={group.id}>
                  <h3>{t('meridian.blocks.group.' + group.id)}</h3>
                  <div className="m-blocks-tiles">
                    {kinds.map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        className="m-blocks-tile"
                        {...tile(
                          () => [
                            starterBlock(
                              kind,
                              locale,
                              text,
                              kind === 'form' && forms[0]
                                ? { form_key: forms[0].key, form_version: forms[0].version }
                                : {},
                            ),
                          ],
                          remaining < 1 || (kind === 'form' && !forms.length),
                        )}
                      >
                        {visual ? (
                          <span className="m-visual-tile-art">
                            <Sketch spec={sketches[kind + ':']} />
                          </span>
                        ) : (
                          <Icon name={icons[kind]} size={18} />
                        )}
                        <strong>{t('pageBlocks.' + kind)}</strong>
                        {!visual && <small>{t('meridian.blocks.desc.' + kind)}</small>}
                      </button>
                    ))}
                    {contributed.map(pluginTile)}
                  </div>
                </div>
              );
            })}
            {plugins.some(
              (item) => !item.schema && matches(localizedContribution(item.label, interfaceLocale)),
            ) && (
              <div className="m-blocks-group">
                <h3>{t('meridian.blocks.group.plugins')}</h3>
                <div className="m-blocks-tiles">
                  {plugins
                    .filter(
                      (item) =>
                        !item.schema && matches(localizedContribution(item.label, interfaceLocale)),
                    )
                    .map(pluginTile)}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {panel === 'templates' && !!savedTemplates.length && (
              <div className="m-blocks-group">
                <h3>{t('meridian.blocks.savedTemplates')}</h3>
                <div className="m-builder-saved">
                  {savedTemplates.map(({ id, name, block }) => (
                    <div key={id}>
                      <button
                        type="button"
                        className="m-blocks-tile"
                        {...tile(() => copyBlocks([block]), countBlocks([block]) > remaining)}
                      >
                        <Icon name="layout" size={18} />
                        <strong dir="auto">{name}</strong>
                      </button>
                      <MButton
                        size="sm"
                        tone="quiet"
                        icon="trash"
                        aria-label={t('meridian.blocks.removeTemplate', { name })}
                        onClick={() => setTemplateError(!removeTemplate(id))}
                      />
                    </div>
                  ))}
                </div>
                {templateError && (
                  <p className="m-muted-line" role="status">
                    {t('meridian.blocks.templateFailed')}
                  </p>
                )}
              </div>
            )}
            {visual && panel === 'templates' && (
              <p className="m-visual-hint">{t('meridian.blocks.templatesHint')}</p>
            )}
            <div className="m-blocks-tiles m-blocks-templates">
              {panel === 'templates' &&
                pageTemplates.map((template) => {
                  const blocks = templateBlocks(template, {
                    title,
                    summary,
                    form: forms[0],
                    text,
                    locale,
                  });
                  const name = t('pageBlocks.tpl.' + template);
                  return (
                    <div key={template} className="m-template-card">
                      <button
                        type="button"
                        className="m-blocks-tile"
                        {...tile(() => blocks, countBlocks(blocks) > remaining)}
                      >
                        {visual ? (
                          <span className="m-template-art" aria-hidden="true">
                            {blocks.map((block) => (
                              <i key={block.id} data-kind={blockKind(block)} />
                            ))}
                          </span>
                        ) : (
                          <Icon name="layout" size={18} />
                        )}
                        <strong>{name}</strong>
                        <small>
                          {visual
                            ? t('pageBlocks.tplDesc.' + template)
                            : blocks
                                .map((block) => t('pageBlocks.' + blockKind(block)))
                                .join(' · ')}
                        </small>
                      </button>
                      {replace && (
                        <div className="m-template-actions">
                          <MButton
                            size="sm"
                            icon="plus"
                            aria-label={t('meridian.blocks.addTemplate', { name })}
                            disabled={countBlocks(blocks) > remaining}
                            onClick={() => insert(blocks)}
                          >
                            {t('meridian.blocks.addToPage')}
                          </MButton>
                          <MButton
                            size="sm"
                            tone="quiet"
                            aria-label={t('meridian.blocks.replaceWith', { name })}
                            disabled={countBlocks(blocks) > 100}
                            onClick={() =>
                              replace(
                                templateBlocks(template, {
                                  title,
                                  summary,
                                  form: forms[0],
                                  text,
                                  locale,
                                }),
                              )
                            }
                          >
                            {t('meridian.blocks.replacePage')}
                          </MButton>
                        </div>
                      )}
                    </div>
                  );
                })}
              {recipes
                .filter(
                  (recipe) => recipe.target === (panel === 'sections' ? 'section' : 'template'),
                )
                .map((recipe) => (
                  <div key={recipe.key} className="m-template-card">
                    <button
                      type="button"
                      className="m-blocks-tile"
                      {...tile(
                        () => copyBlocks(recipe.blocks),
                        countBlocks(recipe.blocks) > remaining,
                      )}
                    >
                      <Icon name="layout" size={18} />
                      <strong>{recipe.title}</strong>
                      <small>{recipe.description}</small>
                    </button>
                    {replace && recipe.target === 'template' && (
                      <MButton
                        size="sm"
                        tone="quiet"
                        aria-label={t('meridian.blocks.replaceWith', { name: recipe.title })}
                        disabled={countBlocks(recipe.blocks) > 100}
                        onClick={() => replace(copyBlocks(recipe.blocks))}
                      >
                        {t('meridian.blocks.replacePage')}
                      </MButton>
                    )}
                  </div>
                ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function BlockList({
  blocks,
  onChange,
  depth,
  shared,
}: {
  blocks: PageBlock[];
  onChange: (blocks: PageBlock[]) => void;
  depth: number;
  shared: Shared;
}) {
  const { t, locale: interfaceLocale } = useI18n();
  const { items } = useExtensionCatalog();
  const plugins = items.filter((item) => item.kind === 'builder_block');
  const update = (index: number, block: PageBlock) =>
    onChange(blocks.map((item, i) => (i === index ? block : item)));
  return (
    <ol className="m-blocks-list" data-canvas-root={shared.visual && depth === 1 ? '' : undefined}>
      {blocks.map((block, index) => {
        const kind = blockKind(block);
        const plugin = plugins.find(
          (item) => contributionKey(item) === block.type && item.version === block.version,
        );
        const name = kind
          ? t('pageBlocks.' + kind)
          : plugin
            ? localizedContribution(plugin.label, interfaceLocale)
            : t('pageBlocks.unavailable');
        const expanded = shared.open === block.id;
        const columns = shared.visual ? blockColumns(block) : undefined;
        const move = (offset: number) => {
          const next = moveBlock(blocks, index, offset);
          if (next !== blocks) {
            shared.focus(block.id);
            onChange(next);
          }
        };
        const copy = () => {
          const [duplicate] = copyBlocks([block]);
          onChange([...blocks.slice(0, index + 1), duplicate, ...blocks.slice(index + 1)]);
          shared.setOpen(duplicate.id);
        };
        const remove = () => {
          const neighbor = blocks[index + 1] ?? blocks[index - 1];
          if (shared.visual && expanded) {
            shared.setOpen(neighbor?.id ?? '');
          } else {
            shared.focus(neighbor?.id ?? '');
          }
          onChange(blocks.filter((item) => item.id !== block.id));
        };
        return (
          <li key={block.id} className="m-block" data-open={expanded || undefined}>
            <div className="m-block-row" data-canvas-layer={shared.visual ? block.id : undefined}>
              <button
                type="button"
                id={'m-block-' + block.id}
                className="m-block-toggle"
                aria-expanded={expanded}
                aria-controls={'m-block-body-' + block.id}
                onClick={(event) => {
                  if (
                    event.detail === 0 ||
                    !event.currentTarget.hasAttribute('data-canvas-dragged')
                  ) {
                    shared.setOpen(expanded ? '' : block.id);
                  }
                }}
                onPointerDown={(event) =>
                  shared.drag?.grab(event.currentTarget, event.nativeEvent, { id: block.id })
                }
              >
                {shared.visual && <Icon className="m-layer-grip" name="grip" size={14} />}
                <span className="m-ico">
                  <Icon name={kind ? icons[kind] : (plugin?.schema?.icon ?? 'plug')} size={16} />
                </span>
                <span className="m-block-name">
                  <strong>{name}</strong>
                  <small dir="auto">{blockSummary(block)}</small>
                </span>
                <Icon name="chevron" size={16} />
              </button>
              <div className="m-row-actions m-block-actions">
                {shared.visual && (
                  <MButton
                    size="sm"
                    tone="quiet"
                    icon={block.advanced?.hidden?.includes(shared.device) ? 'eyeOff' : 'eye'}
                    aria-pressed={!!block.advanced?.hidden?.includes(shared.device)}
                    aria-label={t('meridian.blocks.hideOn', {
                      device: t('meridian.blocks.device.' + shared.device),
                    })}
                    title={t('meridian.blocks.hideOn', {
                      device: t('meridian.blocks.device.' + shared.device),
                    })}
                    onClick={() => {
                      const hidden = block.advanced?.hidden ?? [];
                      const next = hidden.includes(shared.device)
                        ? hidden.filter((item) => item !== shared.device)
                        : [...hidden, shared.device];
                      update(index, {
                        ...block,
                        advanced: { ...block.advanced, hidden: next.length ? next : undefined },
                      });
                    }}
                  />
                )}
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="arrowUp"
                  aria-label={t('pageBlocks.moveUp')}
                  title={t('pageBlocks.moveUp')}
                  disabled={index === 0}
                  onClick={() => move(-1)}
                />
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="arrowDown"
                  aria-label={t('pageBlocks.moveDown')}
                  title={t('pageBlocks.moveDown')}
                  disabled={index === blocks.length - 1}
                  onClick={() => move(1)}
                />
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="plus"
                  aria-label={t('meridian.blocks.duplicate')}
                  title={t('meridian.blocks.duplicate')}
                  disabled={countBlocks([block]) > shared.remaining}
                  onClick={copy}
                />
                <MButton
                  size="sm"
                  tone="quiet"
                  icon="trash"
                  aria-label={t('config.remove')}
                  title={t('config.remove')}
                  onClick={remove}
                />
              </div>
            </div>
            {expanded &&
              (!shared.visual || shared.inspector) &&
              (() => {
                const fields = (
                  <div className="m-block-body" id={'m-block-body-' + block.id}>
                    {kind ? (
                      <>
                        <div
                          id={shared.visual ? 'builder-inspector-content' : undefined}
                          className={shared.visual ? 'm-visual-content-fields' : undefined}
                        >
                          <Fields
                            block={block}
                            kind={kind}
                            depth={depth}
                            shared={shared}
                            update={(next) => update(index, next)}
                          />
                        </div>
                        <div
                          id={shared.visual ? 'builder-inspector-design' : undefined}
                          className={shared.visual ? 'm-visual-design-fields' : undefined}
                        >
                          <Style
                            block={block}
                            kind={kind}
                            change={(field, style) =>
                              update(index, withBlockStyle(block, field, style))
                            }
                          />
                          {shared.visual && (
                            <BlockDesignFields
                              block={block}
                              kind={kind}
                              blockStyles={shared.blockStyles}
                              pickImage={() => shared.pickImage('design:' + block.id)}
                              change={(next) => update(index, { ...block, design: next })}
                            />
                          )}
                        </div>
                      </>
                    ) : plugin?.schema ? (
                      <>
                        <div
                          id={shared.visual ? 'builder-inspector-content' : undefined}
                          className={shared.visual ? 'm-visual-content-fields' : undefined}
                        >
                          <PluginBlockFields
                            fields={plugin.schema.fields}
                            values={block.properties}
                            editor={shared}
                            change={(properties) => update(index, { ...block, properties })}
                          />
                        </div>
                        {shared.visual && (
                          <div id="builder-inspector-design" className="m-visual-design-fields">
                            <BlockDesignFields
                              block={block}
                              blockStyles={shared.blockStyles}
                              pickImage={() => shared.pickImage('design:' + block.id)}
                              change={(next) => update(index, { ...block, design: next })}
                            />
                          </div>
                        )}
                      </>
                    ) : plugin ? (
                      (['heading', 'text'] as const).map((key) => (
                        <MField key={key} label={t('pageBlocks.field.' + key)}>
                          {(control) => (
                            <input
                              {...control}
                              dir="auto"
                              lang={shared.locale}
                              maxLength={key === 'heading' ? 200 : 500}
                              value={
                                typeof block.properties[key] === 'string'
                                  ? String(block.properties[key])
                                  : ''
                              }
                              onChange={(event) =>
                                update(index, {
                                  ...block,
                                  properties: { ...block.properties, [key]: event.target.value },
                                })
                              }
                            />
                          )}
                        </MField>
                      ))
                    ) : (
                      <p className="m-muted-line">{t('pageBlocks.unknownHelp')}</p>
                    )}
                  </div>
                );
                return shared.visual && shared.inspector
                  ? createPortal(
                      <VisualBlockInspector
                        key={block.id}
                        name={name}
                        icon={kind ? icons[kind] : (plugin?.schema?.icon ?? 'plug')}
                        description={kind ? t('meridian.blocks.desc.' + kind) : ''}
                        design={!!kind || !!plugin?.schema}
                        close={() => shared.setOpen('')}
                        advanced={
                          <BuilderAdvanced
                            block={block}
                            duplicateAnchor={
                              !!block.advanced?.anchor &&
                              shared.pageBlocks.some(
                                (other) =>
                                  other.id !== block.id &&
                                  other.advanced?.anchor === block.advanced?.anchor,
                              )
                            }
                            change={(advanced) => update(index, { ...block, advanced })}
                            addRule={shared.addRule}
                            saveTemplate={(label) => shared.saveTemplate(block, label || name)}
                            duplicate={copy}
                            remove={remove}
                            canDuplicate={countBlocks([block]) <= shared.remaining}
                          />
                        }
                      >
                        {fields}
                      </VisualBlockInspector>,
                      shared.inspector,
                    )
                  : fields;
              })()}
            {columns?.map((column, columnIndex) => (
              <div
                key={columnIndex}
                className="m-visual-column-layer"
                data-canvas-parent={block.id}
                data-canvas-column={columnIndex}
              >
                <div>{t('pageBlocks.column', { n: columnIndex + 1 })}</div>
                <BlockList
                  blocks={column}
                  depth={depth + 1}
                  shared={shared}
                  onChange={(next) =>
                    update(index, {
                      ...block,
                      properties: {
                        ...block.properties,
                        columns: columns.map((items, i) => (i === columnIndex ? next : items)),
                      },
                    })
                  }
                />
              </div>
            ))}
          </li>
        );
      })}
    </ol>
  );
}

function Fields({
  block,
  kind,
  depth,
  shared,
  update,
}: {
  block: PageBlock;
  kind: BlockKind;
  depth: number;
  shared: Shared;
  update: (block: PageBlock) => void;
}) {
  const { t } = useI18n();
  const { locale } = shared;
  const props = block.properties;
  const value = (key: string) => (typeof props[key] === 'string' ? String(props[key]) : '');
  const change = (key: string, next: unknown) => {
    const properties = { ...props, [key]: next };
    if (next === undefined) {
      delete properties[key];
    }
    if (kind === 'hero' && key === 'media_id' && next === '') {
      delete properties.alt;
    }
    update({ ...block, properties });
  };
  const text = (key: string, max: number, long = false) => (
    <MField label={t('pageBlocks.field.' + key)} counter={`${value(key).length}/${max}`}>
      {(control) =>
        long ? (
          <textarea
            {...control}
            dir="auto"
            lang={locale}
            rows={key === 'markdown' ? 8 : 3}
            maxLength={max}
            value={value(key)}
            onChange={(event) => change(key, event.target.value)}
          />
        ) : (
          <input
            {...control}
            dir="auto"
            lang={locale}
            maxLength={max}
            value={value(key)}
            onChange={(event) => change(key, event.target.value)}
          />
        )
      }
    </MField>
  );
  const columns = blockColumns(block);
  const image = kind === 'image' || kind === 'hero' || kind === 'media_text';
  return (
    <div className="m-block-fields">
      {kind === 'markdown' && (
        <MField label={t('owner.markdown')}>
          {(control) => (
            <textarea
              {...control}
              dir="auto"
              lang={locale}
              rows={8}
              value={value('markdown')}
              onChange={(event) => change('markdown', event.target.value)}
            />
          )}
        </MField>
      )}
      {kind === 'heading' && (
        <>
          {text('text', 200)}
          <MField label={t('pageBlocks.level')}>
            {(control) => (
              <select
                {...control}
                value={Number(props.level)}
                onChange={(event) => change('level', Number(event.target.value))}
              >
                {[2, 3, 4, 5, 6].map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
            )}
          </MField>
        </>
      )}
      {kind === 'hero' && text('eyebrow', 80)}
      {(kind === 'hero' || kind === 'call_to_action' || kind === 'media_text') &&
        text('heading', 200)}
      {(kind === 'hero' || kind === 'call_to_action') && text('text', 1000, true)}
      {kind === 'media_text' && text('text', 2000, true)}
      {kind === 'quote' && (
        <>
          {text('text', 1000, true)}
          {text('cite', 200)}
        </>
      )}
      {(kind === 'features' || kind === 'faq' || kind === 'products') && text('heading', 200)}
      {(kind === 'features' || kind === 'faq') && (
        <Items kind={kind} block={block} locale={locale} change={change} />
      )}
      {kind === 'products' && <Products block={block} locale={locale} change={change} />}
      {image && (
        <div className="m-field">
          <span className="m-field-label">{t('pageBlocks.image')}</span>
          {shared.visual && (
            <InlineImages
              label={t('pageBlocks.image')}
              selected={value('media_id')}
              pick={(id) => change('media_id', id)}
              more={() => shared.pickImage(block.id)}
            />
          )}
          <div className="m-media-row" hidden={shared.visual}>
            <span className="m-media-thumb">
              {value('media_id') ? (
                <img src={'/media/' + value('media_id')} alt="" />
              ) : (
                <Icon name="image" size={20} />
              )}
            </span>
            <div className="m-row-actions">
              <MButton size="sm" onClick={() => shared.pickImage(block.id)}>
                {t('pageBlocks.chooseImage')}
              </MButton>
              {kind === 'hero' && value('media_id') && (
                <MButton size="sm" tone="quiet" onClick={() => change('media_id', '')}>
                  {t('pageBlocks.clearImage')}
                </MButton>
              )}
            </div>
          </div>
        </div>
      )}
      {image && (kind !== 'hero' || value('media_id')) && text('alt', 400)}
      {kind === 'image' && text('caption', 500)}
      {kind === 'hero' &&
        (['primary', 'secondary'] as const).map((position) => {
          const button = (props[position] ?? {}) as {
            label?: string;
            href?: string;
            resource?: ResourceReference;
          };
          const setButton = (next: typeof button) => {
            const properties = { ...props };
            if (next.label || next.href || next.resource) {
              properties[position] = next;
            } else {
              delete properties[position];
            }
            update({ ...block, properties });
          };
          return (
            <fieldset className="m-hero-action" key={position}>
              <legend>{t('meridian.blocks.' + position + 'Action')}</legend>
              <MField label={t('pageBlocks.field.label')}>
                {(control) => (
                  <input
                    {...control}
                    lang={locale}
                    dir="auto"
                    maxLength={80}
                    value={button.label ?? ''}
                    onChange={(event) => setButton({ ...button, label: event.target.value })}
                  />
                )}
              </MField>
              <Destination
                resource={button.resource}
                href={button.href ?? ''}
                locale={locale}
                onChange={(href, resource) => setButton({ ...button, href, resource })}
              />
            </fieldset>
          );
        })}
      {(kind === 'button' || kind === 'call_to_action' || kind === 'media_text') && (
        <>
          {text('label', 80)}
          <Destination
            resource={props.resource as ResourceReference | undefined}
            href={value('href')}
            locale={locale}
            onChange={(href, resource) =>
              update({ ...block, properties: { ...props, href, resource } })
            }
          />
        </>
      )}
      {kind === 'content_list' && (
        <>
          <MField label={t('pageBlocks.section')}>
            {(control) => (
              <select
                {...control}
                value={value('section')}
                onChange={(event) => change('section', event.target.value)}
              >
                {['writing', 'pages', 'learning', 'docs'].map((section) => (
                  <option value={section} key={section}>
                    {t(section === 'pages' ? 'owner.pages' : 'slot.' + section)}
                  </option>
                ))}
              </select>
            )}
          </MField>
          <Limit value={Number(props.limit)} change={(n) => change('limit', n)} />
        </>
      )}
      {kind === 'form' && (
        <MField label={t('forms.definition')}>
          {(control) => (
            <select
              {...control}
              value={props.form_key + ':' + props.form_version}
              onChange={(event) => {
                const form = shared.forms.find(
                  (item) => item.key + ':' + item.version === event.target.value,
                );
                if (form) {
                  update({
                    ...block,
                    properties: { ...props, form_key: form.key, form_version: form.version },
                  });
                }
              }}
            >
              {!shared.forms.some(
                (item) => item.key === props.form_key && item.version === props.form_version,
              ) && (
                <option value={props.form_key + ':' + props.form_version} disabled>
                  {t('forms.stale')}
                </option>
              )}
              {shared.forms.map((item) => (
                <option value={item.key + ':' + item.version} key={item.key}>
                  {item.title} · {t('forms.version', { n: item.version })}
                </option>
              ))}
            </select>
          )}
        </MField>
      )}
      {columns && (
        <div className="m-block-columns">
          {columns.map((col, column) => (
            <section
              key={column}
              className="m-block-column"
              aria-label={t('pageBlocks.column', { n: column + 1 })}
            >
              <h4>{t('pageBlocks.column', { n: column + 1 })}</h4>
              {!shared.visual && (
                <BlockList
                  blocks={col}
                  depth={depth + 1}
                  shared={shared}
                  onChange={(next) =>
                    change(
                      'columns',
                      columns.map((items, i) => (i === column ? next : items)),
                    )
                  }
                />
              )}
              <AddToColumn
                depth={depth}
                shared={shared}
                add={(added) => {
                  change(
                    'columns',
                    columns.map((items, i) => (i === column ? [...items, added] : items)),
                  );
                  shared.setOpen(added.id);
                }}
              />
            </section>
          ))}
          <div className="m-row-actions">
            {columns.length === 2 ? (
              <MButton size="sm" onClick={() => change('columns', [...columns, []])}>
                {t('pageBlocks.addColumn')}
              </MButton>
            ) : (
              <MButton
                size="sm"
                disabled={columns[2].length > 0}
                onClick={() => change('columns', columns.slice(0, 2))}
              >
                {t('pageBlocks.removeColumn')}
              </MButton>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function AddToColumn({
  depth,
  shared,
  add,
}: {
  depth: number;
  shared: Shared;
  add: (block: PageBlock) => void;
}) {
  const { t, locale } = useI18n();
  const { items } = useExtensionCatalog();
  const plugins = items.filter((item) => item.kind === 'builder_block' && !item.retained);
  const [kind, setKind] = useState('markdown');
  const plugin = plugins.find((item) => contributionKey(item) === kind);
  const choices = blockGroups
    .flatMap((group) => group.kinds)
    .filter(
      (type) => (type !== 'columns' || depth < 2) && (type !== 'form' || shared.forms.length),
    );
  const core = choices.find((choice) => choice === kind) ?? 'markdown';
  return (
    <div className="m-row-actions m-block-add">
      <select
        aria-label={t('pageBlocks.type')}
        value={plugin ? kind : core}
        onChange={(event) => setKind(event.target.value)}
      >
        {choices.map((type) => (
          <option key={type} value={type}>
            {t('pageBlocks.' + type)}
          </option>
        ))}
        {plugins.map((item) => (
          <option key={contributionKey(item)} value={contributionKey(item)}>
            {localizedContribution(item.label, locale)}
          </option>
        ))}
      </select>
      <MButton
        size="sm"
        icon="plus"
        disabled={shared.remaining === 0}
        onClick={() =>
          add(
            plugin
              ? createPluginBlock(plugin)
              : createBlock(
                  core,
                  core === 'form' && shared.forms[0]
                    ? { form_key: shared.forms[0].key, form_version: shared.forms[0].version }
                    : {},
                ),
          )
        }
      >
        {t('pageBlocks.add')}
      </MButton>
    </div>
  );
}

function Limit({ value, change }: { value: number; change: (n: number) => void }) {
  const { t } = useI18n();
  return (
    <MField label={t('pageBlocks.limit')}>
      {(control) => (
        <input
          {...control}
          type="number"
          min={1}
          max={12}
          value={value}
          onChange={(event) => change(Number(event.target.value))}
        />
      )}
    </MField>
  );
}

function Items({
  kind,
  block,
  locale,
  change,
}: {
  kind: keyof typeof blockItems;
  block: PageBlock;
  locale: Locale;
  change: (key: string, value: unknown) => void;
}) {
  const { t } = useI18n();
  const { max, fields } = blockItems[kind];
  const items = Array.isArray(block.properties.items)
    ? (block.properties.items as Record<string, string>[])
    : [];
  const set = (next: Record<string, string>[]) => change('items', next);
  return (
    <div className="m-block-items">
      {items.map((item, index) => (
        <fieldset key={index} className="m-block-item">
          <legend>{t('pageBlocks.item', { n: index + 1 })}</legend>
          {fields.map((field) => {
            const long = field === 'text' || field === 'answer';
            const limit =
              field === 'answer' ? 2000 : field === 'text' ? 500 : field === 'question' ? 200 : 120;
            const write = (next: string) =>
              set(items.map((row, i) => (i === index ? { ...row, [field]: next } : row)));
            return (
              <MField key={field} label={t('pageBlocks.field.' + field)}>
                {(control) =>
                  long ? (
                    <textarea
                      {...control}
                      dir="auto"
                      lang={locale}
                      rows={2}
                      maxLength={limit}
                      value={item[field] ?? ''}
                      onChange={(event) => write(event.target.value)}
                    />
                  ) : (
                    <input
                      {...control}
                      dir="auto"
                      lang={locale}
                      maxLength={limit}
                      value={item[field] ?? ''}
                      onChange={(event) => write(event.target.value)}
                    />
                  )
                }
              </MField>
            );
          })}
          <div className="m-row-actions">
            <MButton
              size="sm"
              tone="quiet"
              icon="trash"
              disabled={items.length === 1}
              onClick={() => set(items.filter((_, i) => i !== index))}
            >
              {t('pageBlocks.removeItem')}
            </MButton>
          </div>
        </fieldset>
      ))}
      <MButton
        size="sm"
        icon="plus"
        disabled={items.length >= max}
        onClick={() =>
          set([
            ...items,
            Object.fromEntries(fields.map((field) => [field, ''])) as Record<string, string>,
          ])
        }
      >
        {t('pageBlocks.addItem')}
      </MButton>
    </div>
  );
}

function Products({
  block,
  locale,
  change,
}: {
  block: PageBlock;
  locale: Locale;
  change: (key: string, value: unknown) => void;
}) {
  const { t } = useI18n();
  const store = useResource<StoreWorkspace>(
    '/api/v1/owner/store?' + new URLSearchParams({ locale }),
  );
  const category = typeof block.properties.category === 'string' ? block.properties.category : '';
  const categories = store.data?.categories ?? [];
  return (
    <>
      <MField label={t('pageBlocks.field.category')} help={t('pageBlocks.productsHelp')}>
        {(control) => (
          <select
            {...control}
            value={category}
            onChange={(event) => change('category', event.target.value || undefined)}
          >
            <option value="">{t('pageBlocks.allProducts')}</option>
            {category && !categories.some((item) => item.key === category) && (
              <option value={category}>{category}</option>
            )}
            {categories.map((item) => (
              <option key={item.key} value={item.key}>
                {item.title}
              </option>
            ))}
          </select>
        )}
      </MField>
      <Limit value={Number(block.properties.limit)} change={(n) => change('limit', n)} />
    </>
  );
}

function Destination({
  resource,
  href,
  locale,
  onChange,
}: {
  resource?: ResourceReference;
  href: string;
  locale: Locale;
  onChange: (href?: string, resource?: ResourceReference) => void;
}) {
  const { t } = useI18n();
  const [internal, setInternal] = useState(!!resource);
  const usesResource = !!resource || internal;
  return (
    <>
      <div className="m-field">
        <span className="m-field-label">{t('resource.linkType')}</span>
        <div className="m-seg" role="radiogroup" aria-label={t('resource.linkType')}>
          {(['url', 'resource'] as const).map((type) => (
            <button
              key={type}
              type="button"
              role="radio"
              className="m-seg-button"
              aria-checked={(type === 'resource') === usesResource}
              onClick={() => {
                setInternal(type === 'resource');
                onChange(type === 'resource' ? undefined : '');
              }}
            >
              {t(type === 'url' ? 'pageBlocks.field.href' : 'resource.destination')}
            </button>
          ))}
        </div>
      </div>
      {usesResource ? (
        <ResourceLinkField
          value={resource}
          sourceLocale={locale}
          onChange={(reference) => onChange(undefined, reference)}
        />
      ) : (
        <MField label={t('pageBlocks.field.href')}>
          {(control) => (
            <input
              {...control}
              dir="ltr"
              maxLength={2048}
              value={href}
              onChange={(event) => onChange(event.target.value)}
            />
          )}
        </MField>
      )}
    </>
  );
}

/** Layout and background, as sketch radios and swatches. */
function Style({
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
  return (
    <div className="m-block-style">
      <div className="m-field">
        <span className="m-field-label" id={'m-variant-' + block.id}>
          {t('pageBlocks.variant')}
        </span>
        <div
          className="m-block-variants"
          role="radiogroup"
          aria-labelledby={'m-variant-' + block.id}
        >
          {variants.map((option) => (
            <button
              key={option || 'default'}
              type="button"
              role="radio"
              className="m-block-variant"
              aria-checked={variant === option}
              onClick={() => change('variant', option)}
            >
              <Sketch spec={sketches[kind + ':' + option] ?? ''} />
              <span>{t('pageBlocks.variant.' + (option || 'default'))}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="m-field">
        <span className="m-field-label" id={'m-surface-' + block.id}>
          {t('pageBlocks.surface')}
        </span>
        <div
          className="m-block-surfaces"
          role="radiogroup"
          aria-labelledby={'m-surface-' + block.id}
        >
          {surfaces.map((option) => (
            <button
              key={option || 'default'}
              type="button"
              role="radio"
              className="m-block-surface"
              aria-checked={surface === option}
              onClick={() => change('surface', option)}
            >
              <i data-swatch={option || 'default'} aria-hidden="true" />
              <span>{t('pageBlocks.surface.' + (option || 'default'))}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
