import { EditorialPanel, type Suggestion } from './EditorialPanel';
import { useAdminTheme } from '../../../features/owner/OwnerAppearance';
import { MeridianContentEditor } from '../../../meridian/ContentEditor';
import { SEOFields } from './SEOFields';
import { isLocale, localeCodes } from '../../../../../ui/src/i18n/locales';
import { useOwnerLeaveGuard } from '../../../features/owner/useOwnerLeaveGuard';
import { TaxonomyCreate } from '../../../features/owner/TaxonomyCreate';
import { slugFromTitle, titleSlugChange } from '../../../features/content/slug';
import { publishEditorDraft } from './publishDraft';
import { CopyStableKey } from '../../../features/owner/CopyStableKey';
import { ReferencePicker } from '../../../features/owner/ReferencePicker';
import { generateStableKey } from '@ui/components/StableKeyField';
import { EditorTabs } from '../../../../../ui/src/editor/EditorTabs';
import { EditorTags } from '../../../../../ui/src/editor/EditorTags';
import { PageBlockEditor } from './PageBlockEditor';
import { PageRevisionPreview } from './PageRevisionPreview';
import { copyBlocks, createBlock, landingBlocks, textFitsMarkdownBlock } from './pageBlocks';
import { QuizBuilder } from './QuizBuilder';
import { validQuiz } from '../../../api/learning';
import type { QuizPath } from '../../../api/learning';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Button, Field, I18nProvider, MarkdownToolbar, useI18n, type MarkdownAction } from '@ui';
import { resolveLabel } from '../../../../../ui/src/i18n/resolve';
import { markdownEdit, editorStatistics } from '@ui/editor/markdown';
import { call, AuthError, requestErrorKey } from '../../../features/auth/api';
import { MarkdownReader } from '../../../features/markdown/MarkdownReader';
import { MediaLibrary, type UsedMedia } from '../../../features/owner/MediaLibrary';
import type {
  Draft,
  DraftInput,
  Locale,
  RevisionResult,
  MediaPresentation,
  TaxonomyTerm,
  Revision,
  CollectionDocument,
  PageTemplate,
  PageBlockDocument,
} from '../../../api/content';
import { useResource } from '../../public/api';

const empty = (
  locale: Locale,
  kind: DraftInput['kind'] = 'article',
  visual = false,
): DraftInput => ({
  expected_version: 0,
  kind,
  // Pages that open in the block builder use the full-width template.
  page_template: kind === 'page' ? (visual ? 'landing' : 'standard') : undefined,
  source_locale: locale,
  slug: '',
  title: '',
  summary: '',
  markdown: '',
  tag_keys: [],
  media_presentations: [],
  ...(kind === 'page' && visual
    ? { body_format: 'blocks', page_blocks: { version: 1, blocks: [] } }
    : {}),
});
function fromDraft(d: Draft): DraftInput {
  return {
    collection_key: d.collection_key || undefined,
    position: d.collection_key ? d.position : undefined,
    quiz: d.revision.quiz,
    expected_version: d.version,
    kind: d.kind,
    page_template: d.revision.page_template,
    body_format: d.revision.body_format,
    page_blocks: d.revision.page_blocks,
    source_locale: d.source_locale,
    slug: d.revision.slug,
    title: d.revision.title,
    summary: d.revision.summary,
    markdown: d.revision.markdown,
    source_revision_id: d.revision.source_revision_id,
    category_key: d.revision.category_key,
    tag_keys: d.revision.tag_keys,
    cover_media_id: d.revision.cover_media_id,
    seo: d.revision.seo,
    media_presentations: d.revision.media_presentations,
  };
}

/** Content draft state and actions, shared by every admin theme's editor view. */
export function useContentEditor(csrf: string, visualNewPage = false) {
  const { t, locale } = useI18n();
  const params = useParams();
  const [query] = useSearchParams();
  const navigate = useNavigate();
  const lang = (params.contentLocale || locale) as Locale;
  const initialKind = query.get('kind') === 'page' ? 'page' : 'article';
  // New pages open in the Markdown editor; `?builder=1` starts one in the page builder.
  const startBuilder = visualNewPage && initialKind === 'page' && query.get('builder') === '1';
  const [key, setKey] = useState(() => params.key || generateStableKey());
  const [base, setBase] = useState<Draft>();
  const [working, setWorking] = useState<DraftInput>(() => empty(lang, initialKind, startBuilder));
  // A new translation keeps the published source and the item's language states,
  // so the editor can offer to start from a copy of the source.
  const [translationSource, setTranslationSource] = useState<Revision>();
  const [languageStates, setLanguageStates] = useState<Draft['translations']>();
  const [initial, setInitial] = useState(() =>
    JSON.stringify(empty(lang, initialKind, startBuilder)),
  );
  const blockMode = working.body_format === 'blocks';
  const standalone = working.kind === 'page';
  const canQuiz = working.kind === 'article' || working.kind === 'lesson';
  const [pendingFile, setPendingFile] = useState<File>();
  const [tab, setTab] = useState('write');
  const [editingSlug, setEditingSlug] = useState(false);
  const permalinkInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editingSlug) {
      permalinkInput.current?.focus();
    }
  }, [editingSlug]);
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 960px)').matches);
  useEffect(() => {
    const query = window.matchMedia('(max-width: 960px)');
    const resize = () => {
      setNarrow(query.matches);
      if (!query.matches) {
        setTab((current) => (current === 'details' ? 'write' : current));
      }
    };
    query.addEventListener('change', resize);
    return () => query.removeEventListener('change', resize);
  }, []);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [ready, setReady] = useState(!params.key);
  const [media, setMedia] = useState<UsedMedia[]>([]);
  const [selected, setSelected] = useState<UsedMedia>();
  const [alt, setAlt] = useState('');
  const [history, setHistory] = useState<
    { revision_id: string; title: string; created_at: string }[]
  >([]);
  const [nextHistory, setNextHistory] = useState('');
  const slugManual = useRef(false);
  const target = useRef<HTMLTextAreaElement>(null);
  const selection = useRef({ start: 0, end: 0 });
  const retry = useRef<{ signature: string; id: string } | undefined>(undefined);
  const loadGeneration = useRef(0);
  const savedNavigation = useRef<{ key: string; lang: string; revision: string } | undefined>(
    undefined,
  );
  const terms = useResource<{ items: TaxonomyTerm[] }>('/api/v1/taxonomy?locale=' + lang);
  const [createdTerms, setCreatedTerms] = useState<TaxonomyTerm[]>([]);
  useEffect(() => {
    setCreatedTerms([]);
  }, [lang]);
  const allTerms = [...(terms.data?.items || []), ...createdTerms];
  const dirty = JSON.stringify(working) !== initial;
  const replaceSavedRoute = useOwnerLeaveGuard(dirty);
  function finishPermalink() {
    if (!working.slug.trim()) {
      slugManual.current = false;
      change('slug', slugFromTitle(working.title));
    }
    setEditingSlug(false);
  }
  function report(e: unknown) {
    if (e instanceof AuthError) {
      const codeIssue = e.fields.find(
        ({ path, code }) =>
          (path === 'page_blocks.code' || path === 'page_blocks.advanced') &&
          /^pageBlocks\.invalid(?:Head|CSS|JavaScript|Advanced)$/.test(code),
      );
      if (codeIssue) {
        setNotice(codeIssue.code);
        return;
      }
      if (e.fields.some((field) => field.path === 'slug' && field.code === 'content_slug')) {
        setNotice('validation.content_slug');
        return;
      }
      const blockIssue = e.fields.find((field) => field.path === 'page_blocks');
      if (blockIssue?.code === 'form_stale') {
        setNotice('validation.form_stale');
        return;
      }
      if (
        blockIssue?.code === 'page_block_unavailable' ||
        blockIssue?.code === 'page_block_media' ||
        blockIssue?.code === 'page_block_schema'
      ) {
        setNotice('pageBlocks.' + blockIssue.code);
        return;
      }
    }
    const code =
      e instanceof AuthError
        ? e.fields.find((field) => field.code.startsWith('conversion_'))?.code
        : undefined;
    if (
      code &&
      [
        'conversion_kind',
        'conversion_about',
        'conversion_plan',
        'conversion_quiz',
        'conversion_collection',
        'conversion_position',
        'conversion_article',
        'conversion_owner',
      ].includes(code)
    ) {
      setNotice('conversion.' + code);
      return;
    }
    setNotice(
      e instanceof AuthError && e.code === 'revision_conflict'
        ? 'config.conflict'
        : e instanceof AuthError && e.code === 'translation_review_required'
          ? 'owner.reviewRequired'
          : requestErrorKey(e),
    );
  }
  function install(d: Draft) {
    slugManual.current = !!d.revision.slug;
    setBase(d);
    setTranslationSource(undefined);
    setLanguageStates(undefined);
    const form = fromDraft(d);
    setWorking(form);
    setInitial(JSON.stringify(form));
    setMedia(d.revision.media);
    setReady(true);
    retry.current = undefined;
  }
  async function load() {
    const generation = ++loadGeneration.current;
    const saved = savedNavigation.current;
    savedNavigation.current = undefined;
    const current = () => generation === loadGeneration.current;
    setReady(false);
    setBusy(true);
    setNotice('');
    setHistory([]);
    setNextHistory('');
    setSelected(undefined);
    setPendingFile(undefined);
    try {
      if (params.key) {
        try {
          const draft = await call<Draft>(`/content/${params.key}/${lang}`);
          if (current()) {
            setKey(params.key);
            install(draft);
            if (
              saved?.key === params.key &&
              saved.lang === lang &&
              saved.revision === draft.revision.revision_id
            ) {
              setNotice('owner.saved');
            }
          }
        } catch (e) {
          if (!current()) {
            return;
          }
          const source = query.get('source');
          if (
            e instanceof AuthError &&
            e.code === 'not_found' &&
            source &&
            isLocale(source) &&
            source !== lang
          ) {
            const d = await call<Draft>(`/content/${params.key}/${source}`);
            if (!current()) {
              return;
            }
            if (!d.published_revision_id) {
              throw e;
            }
            const published = await call<Revision>(
              `/content/${params.key}/${source}/revisions/${d.published_revision_id}`,
            );
            if (!current()) {
              return;
            }
            const quiz = published.quiz
              ? {
                  ...published.quiz,
                  questions: published.quiz.questions.map((q) => ({
                    ...q,
                    text: '',
                    explanation: '',
                    options: q.options.map((o) => ({ ...o, text: '' })),
                  })),
                }
              : undefined;
            const form: DraftInput = {
              quiz,
              ...empty(lang),
              kind: d.kind,
              page_template: published.page_template,
              body_format: published.body_format,
              page_blocks:
                published.body_format === 'blocks' ? { version: 1, blocks: [] } : undefined,
              source_locale: d.source_locale,
              source_revision_id: d.published_revision_id,
            };
            slugManual.current = false;
            setBase(undefined);
            setKey(params.key);
            setMedia([]);
            setTranslationSource(published);
            setLanguageStates(d.translations);
            setWorking(form);
            setInitial(JSON.stringify(form));
            setReady(true);
          } else {
            throw e;
          }
        }
      } else {
        slugManual.current = false;
        setTranslationSource(undefined);
        setLanguageStates(undefined);
        const form = empty(lang, initialKind, startBuilder);
        setWorking(form);
        setInitial(JSON.stringify(form));
        setKey(generateStableKey());
        setBase(undefined);
        setMedia([]);
        setReady(true);
      }
    } catch (e) {
      if (current()) {
        report(e);
      }
    } finally {
      if (current()) {
        setBusy(false);
      }
    }
  }
  useEffect(() => {
    void load();
    return () => {
      loadGeneration.current++;
    };
  }, [params.key, lang, initialKind, query.get('source'), startBuilder]);
  function change<K extends keyof DraftInput>(field: K, value: DraftInput[K]) {
    setWorking((w) => ({ ...w, [field]: value }));
    setNotice('config.unsaved');
  }
  async function run(fn: () => Promise<void>) {
    if (busy) {
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      await fn();
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  }
  function setTitle(title: string) {
    setWorking((w) => ({
      ...w,
      title,
      slug: titleSlugChange(w.title, w.slug, title, slugManual.current, !!base?.slug_locked),
    }));
    setNotice('config.unsaved');
  }
  function setKind(kind: DraftInput['kind']) {
    if ((kind === 'doc' || kind === 'page') && tab === 'quiz') {
      setTab('write');
    }
    setWorking((w) => ({
      ...w,
      kind,
      page_template:
        kind === 'page' ? (w.body_format === 'blocks' ? 'landing' : 'standard') : undefined,
      body_format: kind === 'page' ? w.body_format : undefined,
      page_blocks: kind === 'page' ? w.page_blocks : undefined,
      category_key: kind === 'page' ? undefined : w.category_key,
      tag_keys: kind === 'page' ? [] : w.tag_keys,
      position:
        kind === 'article' || kind === 'page' ? undefined : kind === base?.kind ? base.position : 0,
      expected_collection_version: undefined,
      collection_key: kind === base?.kind ? base.collection_key || undefined : undefined,
    }));
  }
  async function refreshSource() {
    if (!params.key || !window.confirm(t('builder.refreshConfirm'))) {
      return;
    }
    const source = await call<Draft>(`/content/${params.key}/${working.source_locale}`);
    if (!source.published_revision_id) {
      throw new AuthError('not_found');
    }
    const revision = await call<Revision>(
      `/content/${params.key}/${working.source_locale}/revisions/${source.published_revision_id}`,
    );
    setWorking((w) => ({
      ...w,
      source_revision_id: source.published_revision_id,
      quiz: revision.quiz
        ? {
            ...revision.quiz,
            questions: revision.quiz.questions.map((q) => {
              const old = w.quiz?.questions.find((previous) => previous.id === q.id);
              return {
                ...q,
                text: old?.text || '',
                explanation: old?.explanation || '',
                options: q.options.map((option) => ({
                  ...option,
                  text: old?.options.find((previous) => previous.id === option.id)?.text || '',
                })),
              };
            }),
          }
        : undefined,
    }));
    setNotice('builder.sourceLoaded');
  }
  function useBlocks(preset: boolean) {
    if (!textFitsMarkdownBlock(working.markdown)) {
      setNotice('pageBlocks.markdownLimit');
      return;
    }
    const blocks: PageBlockDocument = preset
      ? landingBlocks(
          working.title,
          working.summary ?? '',
          resolveLabel('pageBlocks.welcome', lang).text,
        )
      : {
          version: 1,
          blocks: working.markdown.trim()
            ? [createBlock('markdown', { markdown: working.markdown })]
            : [],
        };
    setWorking((draft) => ({
      ...draft,
      page_template: 'landing',
      body_format: 'blocks',
      markdown: '',
      page_blocks: blocks,
    }));
    setNotice('config.unsaved');
  }
  function usePageMarkdown() {
    setWorking((draft) => ({ ...draft, body_format: undefined, page_blocks: undefined }));
    setNotice('config.unsaved');
  }
  async function save(navigateAfterSave = true): Promise<Draft | undefined> {
    const payload = structuredClone(working);
    const requiresCollection = payload.kind === 'lesson' || payload.kind === 'doc';
    if (requiresCollection && !payload.collection_key) {
      setNotice('editor.pathRequired');
      return;
    }
    if (
      base &&
      payload.kind !== base.kind &&
      !window.confirm(t('conversion.confirm', { kind: t('owner.' + payload.kind) }))
    ) {
      return;
    }
    if (
      base &&
      payload.kind !== base.kind &&
      requiresCollection &&
      payload.expected_collection_version === undefined
    ) {
      throw new AuthError('invalid_fields', [
        { path: 'collection_key', code: 'conversion_collection' },
      ]);
    }
    const signature = JSON.stringify({ key, lang, payload });
    if (retry.current?.signature !== signature) {
      retry.current = { signature, id: crypto.randomUUID() };
    }
    await call<RevisionResult>(
      `/content/${encodeURIComponent(key)}/${lang}`,
      'PUT',
      payload,
      csrf,
      { 'Idempotency-Key': retry.current.id },
    );
    const saved = await call<Draft>(`/content/${encodeURIComponent(key)}/${lang}`);
    install(saved);
    setNotice('owner.saved');
    if (navigateAfterSave && !params.key) {
      savedNavigation.current = { key, lang, revision: saved.revision.revision_id };
      replaceSavedRoute(() =>
        navigate(`/${locale}/admin/editor/${key}/${lang}`, { replace: true }),
      );
    }
    return saved;
  }
  async function action(op: string, withPlan = false) {
    if (op === 'publish') {
      let savedDuringAction = false;
      try {
        const published = await publishEditorDraft({
          key,
          locale: lang,
          draft: base,
          dirty,
          csrf,
          withPlan,
          save: async () => {
            const saved = await save(false);
            savedDuringAction = !!saved;
            return saved;
          },
          confirmPlan: (collection) =>
            window.confirm(
              t('progress.planImpact', {
                path: collection.key,
                lessons: [
                  ...new Set([
                    ...(collection.draft_plan_id
                      ? collection.draft_members
                      : collection.assigned_members
                    ).map((m) => m.key),
                    key,
                  ]),
                ].join(', '),
              }),
            ),
        });
        if (published) {
          install(published);
          setNotice(published.kind === 'lesson' ? 'editor.lessonPublished' : 'owner.publishDone');
        }
      } finally {
        if (!params.key && (savedDuringAction || base)) {
          replaceSavedRoute(() =>
            navigate(`/${locale}/admin/editor/${key}/${lang}`, { replace: true }),
          );
        }
      }
      return;
    }
    if (!base || dirty) {
      return;
    }
    if (op === 'unpublish' && base.kind === 'lesson') {
      if (!base.collection_key) {
        setNotice('editor.pathRequired');
        return;
      }
      const path = await call<QuizPath>(`/content/${key}/${lang}/quiz-gate`);
      const collection = await call<CollectionDocument>('/collections/' + path.key);
      if (
        !window.confirm(
          t('progress.planImpact', {
            path: path.key,
            lessons: [
              ...new Set([
                ...(collection.draft_plan_id
                  ? collection.draft_members
                  : collection.assigned_members
                ).map((m) => m.key),
                key,
              ]),
            ].join(', '),
          }),
        )
      ) {
        return;
      }
    }
    await call(
      `/content/${key}/${lang}/${op}`,
      'POST',
      {
        expected_version: base.version,
        revision_id: op === 'unpublish' ? base.published_revision_id : base.revision.revision_id,
        ...(op === 'review' ? { source_revision_id: base.revision.source_revision_id } : {}),
      },
      csrf,
    );
    install(await call<Draft>(`/content/${key}/${lang}`));
    setNotice(
      op === 'publish' && base.kind === 'lesson'
        ? 'editor.lessonPublished'
        : 'owner.' + op + 'Done',
    );
  }
  async function loadHistory(cursor = '') {
    const r = await call<{ items: typeof history; next_cursor: string }>(
      `/content/${key}/${lang}/revisions?cursor=${cursor}`,
    );
    setHistory((old) => (cursor ? [...old, ...r.items] : r.items));
    setNextHistory(r.next_cursor);
  }
  async function restore(id: string) {
    if (!base || !window.confirm(t('owner.confirmRestore'))) {
      return;
    }
    await call(
      `/content/${key}/${lang}/restore`,
      'POST',
      { expected_version: base.version, revision_id: id },
      csrf,
    );
    install(await call<Draft>(`/content/${key}/${lang}`));
    setNotice('owner.restored');
  }
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ key, locale: lang, draft: working }, null, 2)], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = (key || 'draft') + '-' + lang + '.json';
    a.click();
    URL.revokeObjectURL(url);
  }
  function format(action: MarkdownAction) {
    const el = target.current;
    if (!el) {
      return;
    }
    const edit = markdownEdit(working.markdown, el.selectionStart, el.selectionEnd, action);
    change('markdown', edit.value);
    selection.current = { start: edit.selectionStart, end: edit.selectionEnd };
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(edit.selectionStart, edit.selectionEnd);
    });
  }
  function insert() {
    if (!selected || !alt.trim()) {
      return;
    }
    const label = alt.replace(/[[\]\\\n]/g, ' ');
    const markdown =
      (selected.kind === 'image' ? '!' : '') + '[' + label + '](' + selected.url + ')';
    const { start, end } = selection.current;
    change('markdown', working.markdown.slice(0, start) + markdown + working.markdown.slice(end));
    selection.current = { start: start + markdown.length, end: start + markdown.length };
    setSelected(undefined);
    setAlt('');
    setTab('write');
  }
  function pick(m: UsedMedia) {
    setMedia((old) => (old.some((x) => x.id === m.id) ? old : [...old, m]));
    setSelected(m);
    setAlt('');
  }
  function presentation(id: string, field: keyof MediaPresentation, value: string) {
    const list = working.media_presentations || [];
    const old = list.find((p) => p.media_id === id) || {
      media_id: id,
      caption: '',
      transcript: '',
    };
    change('media_presentations', [
      ...list.filter((p) => p.media_id !== id),
      { ...old, [field]: value },
    ]);
  }
  function canApplyEditorial(suggestion: Suggestion) {
    if (suggestion.kind === 'alt_text') {
      return (
        !blockMode && media.some((item) => item.id === suggestion.coverID && item.kind === 'image')
      );
    }
    return suggestion.kind !== 'translation' || suggestion.field !== 'excerpt' || !blockMode;
  }
  function applyEditorial(suggestion: Suggestion) {
    const value = suggestion.text.trim();
    switch (suggestion.kind) {
      case 'summary':
        change('summary', value);
        break;
      case 'seo':
        change('seo', { ...working.seo, title: value, description: suggestion.description.trim() });
        break;
      case 'alt_text': {
        const image = media.find((item) => item.id === suggestion.coverID && item.kind === 'image');
        if (image && !blockMode) {
          setSelected(image);
          setAlt(value);
          setTab('media');
        }
        break;
      }
      case 'social':
        void navigate(`/${locale}/admin/social`, { state: { editorialCopy: value } });
        break;
      case 'translation':
        if (suggestion.field === 'title') {
          setWorking((old) => ({
            ...old,
            title: value,
            slug: titleSlugChange(
              old.title,
              old.slug,
              value,
              slugManual.current,
              !!base?.slug_locked,
            ),
          }));
        } else if (suggestion.field === 'summary') {
          change('summary', value);
        } else if (!blockMode) {
          const plain = value.replace(/[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]/g, '\\$&');
          change('markdown', [working.markdown.trimEnd(), plain].filter(Boolean).join('\n\n'));
          setTab('write');
        }
        break;
    }
  }
  /** Fills a new translation with a copy of its published source to translate. */
  function copySource() {
    const source = translationSource;
    if (!source) {
      return;
    }
    setWorking((draft) => ({
      ...draft,
      title: source.title,
      summary: source.summary,
      markdown: source.body_format === 'blocks' ? '' : source.markdown,
      page_blocks:
        source.body_format === 'blocks' && source.page_blocks
          ? { ...source.page_blocks, blocks: copyBlocks(source.page_blocks.blocks) }
          : draft.page_blocks,
    }));
    setNotice('config.unsaved');
  }
  const toolbar = Object.fromEntries(
    [
      'h2',
      'h3',
      'bold',
      'italic',
      'code',
      'link',
      'quote',
      'ul',
      'ol',
      'codeblock',
      'table',
      'hr',
      'image',
      'video',
    ].map((k) => [k, t('toolbar.' + k)]),
  ) as Record<MarkdownAction | 'image' | 'video' | 'split', string>;
  const addressPrefix =
    '/' +
    lang +
    (working.kind === 'article'
      ? '/articles/'
      : working.kind === 'page'
        ? '/pages/'
        : working.kind === 'doc'
          ? '/doc/'
          : '/learn/…/');
  // Cards in the main column are reached from the media tab and the AI panel.
  function reveal(id: string) {
    requestAnimationFrame(() => {
      const element = document.getElementById(id);
      element?.scrollIntoView({ block: 'center' });
      element?.focus({ preventScroll: true });
    });
  }
  function chooseMedia() {
    setTab('media');
    reveal('panel-media');
  }
  const stateLabel = busy
    ? 'auth.busy'
    : dirty
      ? 'config.unsaved'
      : base?.published_revision_id
        ? base.published_revision_id === base.revision.revision_id
          ? 'owner.published'
          : 'owner.changed'
        : 'owner.draft';
  const statistics = editorStatistics(working.markdown);
  return {
    setTitle,
    setKind,
    params,
    query,
    navigate,
    lang,
    initialKind,
    key,
    setKey,
    base,
    setBase,
    working,
    setWorking,
    initial,
    setInitial,
    blockMode,
    standalone,
    canQuiz,
    pendingFile,
    setPendingFile,
    tab,
    setTab,
    editingSlug,
    setEditingSlug,
    permalinkInput,
    narrow,
    setNarrow,
    busy,
    setBusy,
    notice,
    setNotice,
    ready,
    setReady,
    media,
    setMedia,
    selected,
    setSelected,
    alt,
    setAlt,
    history,
    setHistory,
    nextHistory,
    setNextHistory,
    slugManual,
    target,
    selection,
    retry,
    loadGeneration,
    savedNavigation,
    terms,
    createdTerms,
    setCreatedTerms,
    allTerms,
    dirty,
    replaceSavedRoute,
    toolbar,
    addressPrefix,
    stateLabel,
    statistics,
    translationSource,
    languageStates,
    copySource,
    finishPermalink,
    report,
    install,
    load,
    change,
    run,
    refreshSource,
    useBlocks,
    usePageMarkdown,
    save,
    action,
    loadHistory,
    restore,
    download,
    format,
    insert,
    pick,
    presentation,
    canApplyEditorial,
    applyEditorial,
    reveal,
    chooseMedia,
  };
}

export type ContentEditorState = ReturnType<typeof useContentEditor>;

/** Chooses the editor view for the admin theme; the draft survives a theme change. */
export function EditorPage({ csrf }: { csrf: string }) {
  const meridian = useAdminTheme() === 'meridian';
  const editor = useContentEditor(csrf, meridian);
  return meridian ? (
    <MeridianContentEditor editor={editor} csrf={csrf} />
  ) : (
    <ClassicEditor editor={editor} csrf={csrf} />
  );
}

function ClassicEditor({ editor, csrf }: { editor: ContentEditorState; csrf: string }) {
  const { t, locale, date } = useI18n();
  const {
    params,
    navigate,
    lang,
    key,
    base,
    working,
    setWorking,
    blockMode,
    standalone,
    canQuiz,
    pendingFile,
    setPendingFile,
    tab,
    setTab,
    editingSlug,
    setEditingSlug,
    permalinkInput,
    narrow,
    busy,
    setBusy,
    notice,
    setNotice,
    ready,
    media,
    selected,
    setSelected,
    alt,
    setAlt,
    history,
    setHistory,
    nextHistory,
    setNextHistory,
    slugManual,
    target,
    selection,
    retry,
    setCreatedTerms,
    allTerms,
    dirty,
    toolbar,
    addressPrefix,
    stateLabel,
    statistics,
    finishPermalink,
    load,
    change,
    run,
    refreshSource,
    useBlocks,
    save,
    action,
    loadHistory,
    restore,
    download,
    format,
    insert,
    pick,
    presentation,
    canApplyEditorial,
    applyEditorial,
    reveal,
    chooseMedia,
  } = editor;
  const editorial = params.key && ready && (
    <EditorialPanel
      key={params.key + ':' + lang + ':' + working.source_locale}
      itemKey={params.key}
      locale={lang}
      sourceLocale={working.source_locale}
      csrf={csrf}
      canApply={canApplyEditorial}
      apply={applyEditorial}
    />
  );
  return (
    <>
      <h1 className="vb-visually-hidden">{t('owner.editor')}</h1>
      {notice && (
        <p
          role="status"
          className="workspace-alert"
          data-tone={
            notice === 'editor.pathRequired' ||
            notice.startsWith('request.') ||
            notice.startsWith('pageBlocks.') ||
            notice.startsWith('validation.') ||
            notice === 'owner.failed' ||
            notice === 'config.conflict' ||
            notice === 'owner.reviewRequired' ||
            notice.startsWith('conversion.conversion_')
              ? 'error'
              : notice === 'config.unsaved'
                ? 'warning'
                : 'info'
          }
        >
          {t(notice)}
        </p>
      )}
      {!ready && <Button onClick={() => void load()}>{t('public.retry')}</Button>}
      {ready && (
        <>
          <fieldset
            disabled={busy}
            className="owner-fields content-editor"
            data-dirty={dirty}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const file = e.dataTransfer.files[0];
              if (file) {
                e.preventDefault();
                setPendingFile(file);
                setTab('media');
              }
            }}
            onPaste={(e) => {
              const file = e.clipboardData.files[0];
              if (file) {
                e.preventDefault();
                setPendingFile(file);
                setTab('media');
              }
            }}
          >
            <div className="vb-editor editor-layout" data-tab={tab}>
              <div className="editor-writing-column">
                {narrow && editorial}
                <div className="vb-paper editor-heading">
                  <textarea
                    rows={2}
                    className="vb-titlein editor-title"
                    aria-label={t('owner.title')}
                    placeholder={t('editor.titlePlaceholder')}
                    lang={lang}
                    dir="auto"
                    value={working.title}
                    maxLength={200}
                    onChange={(e) => {
                      const title = e.target.value;
                      setWorking((w) => ({
                        ...w,
                        title,
                        slug: titleSlugChange(
                          w.title,
                          w.slug,
                          title,
                          slugManual.current,
                          !!base?.slug_locked,
                        ),
                      }));
                    }}
                  />
                  <textarea
                    className="vb-summaryin editor-summary"
                    aria-label={t('owner.summary')}
                    placeholder={t('editor.summaryPlaceholder')}
                    lang={lang}
                    dir="auto"
                    rows={2}
                    maxLength={500}
                    value={working.summary || ''}
                    onChange={(e) => change('summary', e.target.value)}
                  />
                </div>
                <div className="editor-permalink">
                  {editingSlug && !base?.slug_locked ? (
                    <span className="editor-address">
                      <bdi className="editor-address-prefix" dir="ltr">
                        {addressPrefix}
                      </bdi>
                      <input
                        ref={permalinkInput}
                        aria-label={t('owner.slug')}
                        dir="auto"
                        value={working.slug}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === 'Escape') {
                            event.preventDefault();
                            finishPermalink();
                          }
                        }}
                        onChange={(event) => {
                          slugManual.current = true;
                          change('slug', event.target.value);
                        }}
                      />
                    </span>
                  ) : (
                    <span className="editor-slug editor-address">
                      <span className="vb-visually-hidden">{t('owner.slug')}</span>
                      <bdi dir="ltr">
                        <span className="editor-address-prefix">{addressPrefix}</span>
                        {working.slug || '—'}
                      </bdi>
                    </span>
                  )}
                  {!base?.slug_locked && (
                    <Button
                      type="button"
                      variant="quiet"
                      onClick={() => (editingSlug ? finishPermalink() : setEditingSlug(true))}
                    >
                      {t(editingSlug ? 'editor.permalinkDone' : 'editor.editPermalink')}
                    </Button>
                  )}
                </div>
                <div className="vb-paper editor-paper">
                  <EditorTabs
                    current={tab}
                    onChange={setTab}
                    tabs={[
                      { key: 'write', label: t('owner.write') },
                      { key: 'preview', label: t('owner.preview') },
                      { key: 'media', label: t('owner.media'), count: media.length },
                      ...(!canQuiz
                        ? []
                        : [
                            {
                              key: 'quiz',
                              label: t('owner.quiz'),
                              count: working.quiz?.questions.length || 0,
                            },
                          ]),
                      ...(narrow ? [{ key: 'details', label: t('owner.details') }] : []),
                    ]}
                  />
                  <div
                    className="vb-paper-body editor-paper-body"
                    hidden={narrow && tab === 'details'}
                  >
                    <section
                      id="panel-write"
                      role="tabpanel"
                      aria-labelledby="tab-write"
                      hidden={tab !== 'write'}
                    >
                      {standalone && !blockMode && (
                        <div className="block-editor-actions block-editor-start">
                          <Button type="button" onClick={() => useBlocks(false)}>
                            {t(working.markdown.trim() ? 'pageBlocks.convert' : 'pageBlocks.start')}
                          </Button>
                          {!base && !working.markdown.trim() && (
                            <Button type="button" variant="quiet" onClick={() => useBlocks(true)}>
                              {t('pageBlocks.landingPreset')}
                            </Button>
                          )}
                        </div>
                      )}
                      {blockMode && working.page_blocks ? (
                        <PageBlockEditor
                          value={working.page_blocks}
                          title={working.title}
                          summary={working.summary ?? ''}
                          csrf={csrf}
                          locale={lang}
                          onChange={(blocks) => change('page_blocks', blocks)}
                        />
                      ) : (
                        <div className="vb-panes editor-panes">
                          <div>
                            <div>
                              <MarkdownToolbar
                                onEdit={format}
                                target={target}
                                labels={toolbar}
                                label={t('editor.formatting')}
                                onUpload={() => setTab('media')}
                              />
                            </div>
                            <textarea
                              ref={target}
                              className="vb-md owner-markdown editor-markdown"
                              aria-label={t('owner.markdown')}
                              lang={lang}
                              dir="auto"
                              value={working.markdown}
                              onSelect={(e) => {
                                selection.current = {
                                  start: e.currentTarget.selectionStart,
                                  end: e.currentTarget.selectionEnd,
                                };
                              }}
                              onChange={(e) => change('markdown', e.target.value)}
                            />
                          </div>
                        </div>
                      )}
                    </section>
                    <section
                      id="panel-preview"
                      role="tabpanel"
                      aria-labelledby="tab-preview"
                      hidden={tab !== 'preview'}
                    >
                      {standalone && base && !dirty && tab === 'preview' ? (
                        <PageRevisionPreview
                          href={`/${locale}/admin/page-preview/${encodeURIComponent(base.key)}/${lang}/${base.revision.revision_id}`}
                        />
                      ) : (
                        (standalone || working.kind === 'article') && (
                          <div className="block-preview-actions">
                            {base && !dirty ? (
                              <Button
                                href={`/${locale}/admin/${standalone ? 'page' : 'article'}-preview/${encodeURIComponent(base.key)}/${lang}/${base.revision.revision_id}`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {t('pageBlocks.openPreview')}
                              </Button>
                            ) : (
                              <>
                                <p className="vb-help">
                                  {t(
                                    standalone
                                      ? 'pageBlocks.saveToPreview'
                                      : 'editor.saveThemePreview',
                                  )}
                                </p>
                                <Button
                                  type="button"
                                  disabled={busy || !working.title}
                                  onClick={() =>
                                    void run(async () => {
                                      await save();
                                    })
                                  }
                                >
                                  {t('owner.save')}
                                </Button>
                              </>
                            )}
                          </div>
                        )
                      )}
                      {!standalone && (
                        <I18nProvider locale={lang} syncDocument={false}>
                          <div>
                            <MarkdownReader
                              markdown={working.markdown}
                              media={media}
                              presentations={working.media_presentations}
                            />
                          </div>
                        </I18nProvider>
                      )}
                    </section>
                    <section
                      id="panel-media"
                      role="tabpanel"
                      aria-labelledby="tab-media"
                      hidden={tab !== 'media'}
                    >
                      <MediaLibrary
                        csrf={csrf}
                        onSelect={pick}
                        pendingFile={pendingFile}
                        onPendingFileHandled={() => setPendingFile(undefined)}
                      />
                      {selected && (
                        <div className="owner-panel">
                          <h3>{selected.filename}</h3>
                          {!blockMode && (
                            <>
                              <Field label={t('owner.mediaText')}>
                                <input
                                  value={alt}
                                  maxLength={300}
                                  onChange={(e) => setAlt(e.target.value)}
                                />
                              </Field>
                              <Button disabled={!alt.trim()} onClick={insert}>
                                {t('owner.insert')}
                              </Button>
                            </>
                          )}
                          {selected.kind === 'image' && (
                            <Button
                              onClick={() => {
                                change('cover_media_id', selected.id);
                                reveal('editor-cover');
                              }}
                            >
                              {t('owner.cover')}
                            </Button>
                          )}
                          {selected.kind === 'image' && working.kind !== 'lesson' && (
                            <Button
                              onClick={() => {
                                change('seo', { ...working.seo, social_image_id: selected.id });
                                reveal('editor-social');
                              }}
                            >
                              {t('seo.useAsShare')}
                            </Button>
                          )}
                        </div>
                      )}
                      {media
                        .filter(
                          (m) =>
                            m.kind === 'video' &&
                            (blockMode
                              ? JSON.stringify(working.page_blocks)?.includes(m.url)
                              : working.markdown.includes(m.url)),
                        )
                        .map((m) => (
                          <fieldset key={m.id}>
                            <legend>{m.filename}</legend>
                            {(['caption', 'transcript'] as const).map((k) => (
                              <Field key={k} label={t('owner.' + k)}>
                                <input
                                  value={
                                    working.media_presentations?.find((p) => p.media_id === m.id)?.[
                                      k
                                    ] || ''
                                  }
                                  onChange={(e) => presentation(m.id, k, e.target.value)}
                                />
                              </Field>
                            ))}
                            {(['poster_media_id', 'caption_track_media_id'] as const).map((k) => (
                              <Field key={k} label={t('owner.' + k)}>
                                <select
                                  value={
                                    working.media_presentations?.find((p) => p.media_id === m.id)?.[
                                      k
                                    ] || ''
                                  }
                                  onChange={(e) => presentation(m.id, k, e.target.value)}
                                >
                                  <option value="">{t('owner.none')}</option>
                                  {media
                                    .filter(
                                      (v) =>
                                        v.kind === (k === 'poster_media_id' ? 'image' : 'captions'),
                                    )
                                    .map((v) => (
                                      <option value={v.id} key={v.id}>
                                        {v.filename}
                                      </option>
                                    ))}
                                </select>
                              </Field>
                            ))}
                          </fieldset>
                        ))}
                    </section>
                    <section
                      id="panel-quiz"
                      role="tabpanel"
                      aria-labelledby="tab-quiz"
                      hidden={tab !== 'quiz'}
                    >
                      {canQuiz && (
                        <QuizBuilder
                          value={working.quiz}
                          onChange={(v) => change('quiz', v)}
                          base={base}
                          dirty={dirty}
                          csrf={csrf}
                          contentLocale={lang}
                          translation={working.source_locale !== lang}
                          onRefreshSource={() => void run(refreshSource)}
                          onSave={() => save(false)}
                          contentKind={working.kind}
                          onBusyChange={setBusy}
                          onPublishPlan={() => action('publish', true)}
                        />
                      )}
                    </section>
                  </div>
                  <div className="vb-status editor-status">
                    <span>
                      {t('editor.words', { n: statistics.words })} ·{' '}
                      {t('editor.minutes', { n: statistics.minutes })}
                    </span>
                    <span
                      className="vb-state"
                      data-s={
                        !base
                          ? 'new'
                          : dirty
                            ? 'dirty'
                            : base.published_revision_id
                              ? 'live'
                              : 'saved'
                      }
                    >
                      {t(!base ? 'editor.notSaved' : dirty ? 'config.unsaved' : 'owner.saved')}
                    </span>
                  </div>
                </div>
                <div className="editor-cards">
                  <section
                    className="owner-panel editor-card editor-cover"
                    id="editor-cover"
                    tabIndex={-1}
                    aria-labelledby="editor-cover-heading"
                  >
                    <h2 id="editor-cover-heading">{t('owner.coverImage')}</h2>
                    {working.cover_media_id ? (
                      <img
                        className="editor-cover-image"
                        src={`/media/${encodeURIComponent(working.cover_media_id)}`}
                        alt=""
                      />
                    ) : (
                      <p className="vb-help">{t('editor.noCover')}</p>
                    )}
                    <div className="owner-row">
                      <Button type="button" onClick={chooseMedia}>
                        {t('editor.chooseCover')}
                      </Button>
                      {working.cover_media_id && (
                        <Button
                          type="button"
                          variant="quiet"
                          onClick={() => change('cover_media_id', undefined)}
                        >
                          {t('editor.removeCover')}
                        </Button>
                      )}
                    </div>
                  </section>
                  {working.kind !== 'lesson' && (
                    <SEOFields
                      draft={working}
                      address={
                        window.location.host +
                        addressPrefix +
                        (working.slug || slugFromTitle(working.title))
                      }
                      onChange={(seo) => change('seo', seo)}
                      onChooseImage={chooseMedia}
                    />
                  )}
                  {base && (
                    <section
                      className="owner-panel editor-card editor-translations"
                      aria-labelledby="editor-translations-heading"
                    >
                      <h2 id="editor-translations-heading">{t('editor.translations')}</h2>
                      <nav aria-label={t('public.translations')}>
                        <ul>
                          {localeCodes.map((l) => (
                            <li key={l}>
                              <a
                                href={`/${locale}/admin/editor/${key}/${l}?source=${base.source_locale}`}
                                aria-current={l === lang ? 'page' : undefined}
                                lang={l}
                              >
                                {t('language.' + l)}
                              </a>
                              <span className="vb-meta">
                                {l === base.source_locale
                                  ? t('editor.sourceLanguage')
                                  : l === lang
                                    ? t('editor.editingLanguage')
                                    : ''}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </nav>
                      <p className="vb-help">{t('editor.translationsHelp')}</p>
                    </section>
                  )}
                  {base && (
                    <section
                      className="owner-panel editor-card editor-history"
                      aria-labelledby="editor-history-heading"
                    >
                      <h2 id="editor-history-heading">{t('owner.history')}</h2>
                      {history.length ? (
                        <ol>
                          {history.map((h) => (
                            <li key={h.revision_id}>
                              <span>
                                {h.title} · {date(h.created_at, { dateStyle: 'medium' })}
                              </span>
                              <Button
                                disabled={busy}
                                onClick={() => void run(() => restore(h.revision_id))}
                              >
                                {t('owner.restore')}
                              </Button>
                            </li>
                          ))}
                        </ol>
                      ) : (
                        <Button disabled={busy} onClick={() => void run(() => loadHistory())}>
                          {t('editor.showRevisions')}
                        </Button>
                      )}
                      {nextHistory && (
                        <Button onClick={() => void run(() => loadHistory(nextHistory))}>
                          {t('public.more')}
                        </Button>
                      )}
                    </section>
                  )}
                </div>
              </div>
              <aside className="editor-sidebar" aria-label={t('owner.details')}>
                {!narrow && editorial}
                <section className="owner-panel editor-publish-card">
                  <h2>{t('owner.publish')}</h2>
                  <span className="workspace-status">{t(stateLabel)}</span>
                  <p className="vb-help">{t('editor.publishHelp')}</p>
                  {working.kind === 'lesson' && (
                    <p className="vb-help">{t('editor.pathPublishHelp')}</p>
                  )}
                  <div className="editor-publish-actions">
                    <Button
                      variant="primary"
                      disabled={
                        busy ||
                        !key ||
                        !working.title ||
                        (!!working.quiz && !validQuiz(working.quiz))
                      }
                      onClick={() =>
                        void run(async () => {
                          await save();
                        })
                      }
                    >
                      {t('owner.save')}
                    </Button>
                    <Button
                      disabled={
                        busy ||
                        !key ||
                        !working.title ||
                        (!!working.quiz && !validQuiz(working.quiz))
                      }
                      onClick={() => void run(() => action('publish'))}
                    >
                      {t(dirty || !base ? 'editor.savePublish' : 'owner.publish')}
                    </Button>
                    {working.kind === 'lesson' && (
                      <Button
                        disabled={
                          busy ||
                          !key ||
                          !working.title ||
                          (!!working.quiz && !validQuiz(working.quiz))
                        }
                        onClick={() => void run(() => action('publish', true))}
                      >
                        {t('progress.publishPlan')}
                      </Button>
                    )}
                    {base && (
                      <Button
                        disabled={busy || dirty}
                        onClick={() => {
                          setNotice('');
                          setTab('write');
                          setHistory([]);
                          setNextHistory('');
                          setSelected(undefined);
                          setPendingFile(undefined);
                          retry.current = undefined;
                          navigate('/' + locale + '/admin/new' + (standalone ? '?kind=page' : ''));
                        }}
                      >
                        {t(standalone ? 'owner.newPage' : 'owner.new')}
                      </Button>
                    )}
                    {base?.source_locale !== lang && base && (
                      <Button
                        disabled={busy || dirty}
                        onClick={() => void run(() => action('review'))}
                      >
                        {t('owner.review')}
                      </Button>
                    )}
                    {base?.published_revision_id && (
                      <Button
                        disabled={busy || dirty}
                        onClick={() => void run(() => action('unpublish'))}
                      >
                        {t('owner.unpublish')}
                      </Button>
                    )}
                    {base?.kind === 'page' && base.published_revision_id && (
                      <Button
                        href={`/${lang}/pages/${encodeURIComponent(base.revision.slug)}`}
                        target="_blank"
                        rel="noopener"
                      >
                        {t('owner.viewPage')}
                      </Button>
                    )}
                  </div>
                </section>
                <div
                  id="panel-details"
                  role={narrow ? 'tabpanel' : 'region'}
                  aria-label={t('owner.details')}
                  aria-labelledby={narrow ? 'tab-details' : undefined}
                  hidden={narrow && tab !== 'details'}
                  className="editor-metadata"
                >
                  <section className="owner-panel">
                    <h2>{t('owner.kind')}</h2>
                    <p className="vb-meta">
                      {t('owner.locale')}: {t('language.' + lang)}
                    </p>
                    <div className="owner-row">
                      {base && <CopyStableKey key={base.key} value={base.key} />}
                      <Field label={t('owner.kind')}>
                        <select
                          value={working.kind}
                          disabled={!!params.key && standalone}
                          onChange={(e) => {
                            const kind = e.target.value as DraftInput['kind'];
                            if ((kind === 'doc' || kind === 'page') && tab === 'quiz') {
                              setTab('write');
                            }
                            setWorking((w) => ({
                              ...w,
                              kind,
                              page_template: kind === 'page' ? 'standard' : undefined,
                              body_format: kind === 'page' ? w.body_format : undefined,
                              page_blocks: kind === 'page' ? w.page_blocks : undefined,
                              category_key: kind === 'page' ? undefined : w.category_key,
                              tag_keys: kind === 'page' ? [] : w.tag_keys,
                              position:
                                kind === 'article' || kind === 'page'
                                  ? undefined
                                  : kind === base?.kind
                                    ? base.position
                                    : 0,
                              expected_collection_version: undefined,
                              collection_key:
                                kind === base?.kind ? base.collection_key || undefined : undefined,
                            }));
                          }}
                        >
                          {['article', 'lesson', 'doc', 'page'].map((k) => (
                            <option
                              key={k}
                              value={k}
                              disabled={
                                ((k === 'doc' || k === 'page') && !!working.quiz) ||
                                (k === 'page' && !!params.key && !standalone)
                              }
                            >
                              {t('owner.' + k)}
                            </option>
                          ))}
                        </select>
                      </Field>
                    </div>
                    {base && working.kind !== base.kind && (
                      <p className="vb-help">{t('conversion.inlineHelp')}</p>
                    )}
                  </section>
                  <section className="owner-panel editor-details-card">
                    <h2>{t('owner.details')}</h2>
                    {standalone && (
                      <Field label={t('owner.pageTemplate')}>
                        <select
                          value={working.page_template ?? 'standard'}
                          onChange={(event) =>
                            change('page_template', event.target.value as PageTemplate)
                          }
                        >
                          <option value="standard">{t('owner.standardPage')}</option>
                          <option value="landing">{t('owner.landingPage')}</option>
                        </select>
                      </Field>
                    )}
                    {!standalone && (
                      <>
                        <Field label={t('owner.category')}>
                          <select
                            value={working.category_key || ''}
                            onChange={(e) => change('category_key', e.target.value)}
                          >
                            <option value="">{t('owner.none')}</option>
                            {allTerms
                              .filter((v) => v.kind === 'category')
                              .map((v) => (
                                <option key={v.key} value={v.key}>
                                  {v.label}
                                </option>
                              ))}
                          </select>
                        </Field>
                        <TaxonomyCreate
                          kind="category"
                          locale={lang}
                          csrf={csrf}
                          disabled={busy}
                          onCreated={(term) => {
                            setCreatedTerms((items) => [...items, term]);
                            change('category_key', term.key);
                          }}
                        />
                        <section className="editor-tag-card">
                          <h3>{t('public.tags')}</h3>
                          <EditorTags
                            value={working.tag_keys || []}
                            terms={allTerms.filter((term) => term.kind === 'tag')}
                            onChange={(keys) => change('tag_keys', keys)}
                          />
                          <TaxonomyCreate
                            kind="tag"
                            locale={lang}
                            csrf={csrf}
                            disabled={busy || (working.tag_keys?.length || 0) >= 8}
                            onCreated={(term) => {
                              setCreatedTerms((items) => [...items, term]);
                              setWorking((current) => ({
                                ...current,
                                tag_keys: [
                                  ...new Set([...(current.tag_keys || []), term.key]),
                                ].slice(0, 8),
                              }));
                              setNotice('config.unsaved');
                            }}
                          />
                        </section>
                      </>
                    )}
                    {(working.kind === 'doc' || working.kind === 'lesson') && (
                      <>
                        <ReferencePicker
                          label={t('owner.collectionKey')}
                          value={working.collection_key || ''}
                          disabled={!!base?.collection_key && working.kind === base.kind}
                          kind={working.kind === 'lesson' ? 'learning' : 'docs'}
                          locale={lang}
                          onChange={(key, choice) =>
                            setWorking((w) => ({
                              ...w,
                              collection_key: key,
                              expected_collection_version: choice?.version,
                            }))
                          }
                        />
                        <p className="vb-help">
                          {t(
                            base?.collection_key && working.kind === base.kind
                              ? 'editor.pathAssigned'
                              : 'editor.pathHelp',
                          )}
                        </p>
                        <Field label={t('owner.position')}>
                          <input
                            type="number"
                            min={0}
                            disabled={!!base?.collection_key && working.kind === base.kind}
                            max={500}
                            value={working.position ?? 0}
                            onChange={(e) => change('position', Number(e.target.value))}
                          />
                        </Field>
                      </>
                    )}
                    {working.source_locale !== lang && (
                      <Field label={t('owner.sourceRevision')}>
                        <input
                          value={working.source_revision_id || ''}
                          onChange={(e) => change('source_revision_id', e.target.value)}
                        />
                      </Field>
                    )}
                  </section>
                </div>
                <section className="owner-panel editor-utilities">
                  <h2>{t('editor.draftTools')}</h2>
                  <Button onClick={download}>{t('owner.exportDraft')}</Button>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      if (!dirty || window.confirm(t('owner.confirmDiscard'))) {
                        void load();
                      }
                    }}
                  >
                    {t('config.reload')}
                  </Button>
                </section>
              </aside>
            </div>
          </fieldset>
        </>
      )}
    </>
  );
}
