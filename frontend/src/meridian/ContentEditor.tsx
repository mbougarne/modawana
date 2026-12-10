import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { I18nProvider, useI18n } from '../../../ui/src/i18n/I18nProvider';
import { localeCodes } from '../../../ui/src/i18n/locales';
import type { MarkdownAction } from '../../../ui/src/editor/markdown';
import type { DraftInput, PageTemplate, RevisionSEO } from '../api/content';
import { editorialAPI, type EditorialConfig } from '../api/editorial';
import { useResource } from '../pages/public/api';
import { validQuiz } from '../api/learning';
import type { ContentEditorState } from '../pages/admin/editor/EditorPage';
import { useEditorialSuggestion, type EditorialProps } from '../pages/admin/editor/EditorialPanel';
import { builderExtension } from '../builder/extension';
import { MeridianBlockEditor } from './BlockEditor';
import { PageRevisionPreview } from '../pages/admin/editor/PageRevisionPreview';
import { QuizBuilder } from '../pages/admin/editor/QuizBuilder';
import { MarkdownReader } from '../features/markdown/MarkdownReader';
import { MediaLibrary } from '../features/owner/MediaLibrary';
import { ReferencePicker } from '../features/owner/ReferencePicker';
import { createTaxonomyTerm } from '../features/owner/TaxonomyCreate';
import { useMeridianCrumbs } from '../features/owner/MeridianFrame';
import { slugFromTitle } from '../features/content/slug';
import { Icon } from '../../../ui/src/components/Icon';
import {
  MButton,
  MCard,
  MChip,
  MEditorBar,
  MField,
  MLanguages,
  MPanel,
  MSlug,
  MSwitch,
  MTabs,
  MTagInput,
} from './parts';

const tools: (MarkdownAction | '|')[] = [
  'h2',
  'h3',
  '|',
  'bold',
  'italic',
  'code',
  '|',
  'link',
  'quote',
  'ul',
  'ol',
  '|',
  'codeblock',
  'table',
  'hr',
];
const toolIcons: Partial<Record<MarkdownAction, Parameters<typeof Icon>[0]['name']>> = {
  bold: 'bold',
  italic: 'italic',
  code: 'code',
  link: 'link',
  quote: 'quote',
  ul: 'ul',
  ol: 'ol',
  codeblock: 'codeblock',
  table: 'table',
  hr: 'hr',
};
const errorNotices = [
  'editor.pathRequired',
  'owner.failed',
  'config.conflict',
  'owner.reviewRequired',
];

/** The Meridian post, page, lesson and doc editor, built from the Meridian design. */
export function MeridianContentEditor({
  editor,
  csrf,
}: {
  editor: ContentEditorState;
  csrf: string;
}) {
  const { t, locale } = useI18n();
  const [canvasToolbar, setCanvasToolbar] = useState<HTMLDivElement | null>(null);
  const [canvasPreview, setCanvasPreview] = useState(false);
  const {
    working,
    base,
    lang,
    key,
    params,
    standalone,
    blockMode,
    canQuiz,
    narrow,
    tab,
    setTab,
    busy,
    dirty,
    notice,
    ready,
    media,
    statistics,
    stateLabel,
    addressPrefix,
    change,
    run,
    save,
    action,
  } = editor;
  const ai = useResource<EditorialConfig>(editorialAPI);
  const [aiStart, setAiStart] = useState<'translation'>();
  const [translationStarted, setTranslationStarted] = useState(false);
  // A new translation starts with a choice: copy the source, ask AI or start blank.
  const translationEmpty =
    !translationStarted &&
    !base &&
    !!editor.translationSource &&
    !working.title &&
    !working.summary &&
    !working.markdown.trim() &&
    !working.page_blocks?.blocks.length;
  const listHref = `/${locale}/admin/${standalone ? 'pages' : 'posts'}`;
  useMeridianCrumbs([
    { label: t(standalone ? 'owner.pages' : 'owner.posts'), href: listHref },
    { label: working.title.trim() || t('owner.' + working.kind) },
  ]);
  if (!ready) {
    return (
      <div className="m-editor">
        {notice && (
          <p className="m-notice" role="status" data-tone="bad">
            {t(notice)}
          </p>
        )}
        <MButton onClick={() => void editor.load()}>{t('public.retry')}</MButton>
      </div>
    );
  }
  const canPublish =
    !busy && !!key && !!working.title && !(!!working.quiz && !validQuiz(working.quiz));
  const live = !!base?.published_revision_id;
  // A build with a page builder extension edits block pages on its canvas;
  // otherwise block pages use the outline builder.
  const extension = builderExtension();
  const visual = blockMode && !!extension;
  const canvas = visual && tab === 'write' && !!working.page_blocks;
  const tabs = [
    { key: 'write', label: t(visual ? 'meridian.blocks.canvas' : 'owner.write') },
    ...(visual
      ? [{ key: 'outline', label: t('meridian.blocks.outline'), controls: 'panel-write' }]
      : []),
    ...(narrow || visual
      ? []
      : [{ key: 'split', label: t('editor.split'), controls: 'panel-write panel-preview' }]),
    { key: 'preview', label: t(visual ? 'meridian.blocks.savedPreview' : 'owner.preview') },
    { key: 'media', label: t('owner.media'), count: media.length },
    ...(canQuiz
      ? [{ key: 'quiz', label: t('owner.quiz'), count: working.quiz?.questions.length || 0 }]
      : []),
    ...(narrow || visual ? [{ key: 'details', label: t('owner.details') }] : []),
  ];
  const aiReady = !!params.key && !!ai.data?.enabled;
  const aiCard = !aiReady ? (
    <EditorialSetupCard enabled={!!ai.data?.enabled} loading={ai.loading} />
  ) : (
    <EditorialCard
      key={params.key + ':' + lang + ':' + working.source_locale + ':' + (aiStart ?? '')}
      start={aiStart}
      itemKey={params.key ?? ''}
      locale={lang}
      sourceLocale={working.source_locale}
      csrf={csrf}
      canApply={editor.canApplyEditorial}
      apply={editor.applyEditorial}
    />
  );
  const shown = (name: string) => tab === name || (tab === 'split' && name !== 'media');
  const pageFields = (
    <>
      {canvas && <label htmlFor="meridian-page-title">{t('owner.title')}</label>}
      <textarea
        id="meridian-page-title"
        className="m-ed-title"
        rows={1}
        aria-label={t('owner.title')}
        placeholder={t('editor.titlePlaceholder')}
        lang={lang}
        dir="auto"
        maxLength={200}
        value={working.title}
        onChange={(event) => editor.setTitle(event.target.value)}
      />
      {canvas && <label htmlFor="meridian-page-summary">{t('owner.summary')}</label>}
      <textarea
        id="meridian-page-summary"
        className="m-ed-summary"
        rows={1}
        aria-label={t('owner.summary')}
        placeholder={t('editor.summaryPlaceholder')}
        lang={lang}
        dir="auto"
        maxLength={500}
        value={working.summary || ''}
        onChange={(event) => change('summary', event.target.value)}
      />
      {canvas && <span className="m-visual-field-label">{t('owner.slug')}</span>}
      {base?.slug_locked ? (
        <div className="m-slug-line">
          <div className="m-slug-box" data-locked="true">
            <bdi className="m-slug-prefix" dir="ltr">
              {window.location.host + addressPrefix}
            </bdi>
            <bdi className="m-slug-value" dir="ltr">
              {working.slug}
            </bdi>
            <Icon name="lock" size={16} />
          </div>
          <small>{t('meridian.lockedAddressHelp')}</small>
        </div>
      ) : (
        <MSlug
          prefix={window.location.host + addressPrefix}
          value={working.slug}
          onChange={(slug) => {
            editor.slugManual.current = true;
            change('slug', slug);
          }}
          label={t('owner.slug')}
          help={t(live ? 'meridian.liveAddressHelp' : 'meridian.titleAddressHelp')}
        />
      )}
      {canvas && (
        <div className="m-visual-serp">
          <span className="m-visual-field-label">{t('meridian.blocks.searchPreview')}</span>
          <div className="m-serp">
            <cite dir="ltr">{window.location.host + addressPrefix + working.slug}</cite>
            <b dir="auto">{working.title.trim() || t('owner.page')}</b>
            {working.summary && <p dir="auto">{working.summary}</p>}
          </div>
        </div>
      )}
      {canvas && !base && !working.page_blocks?.blocks.length && (
        <MButton size="sm" tone="quiet" icon="page" onClick={editor.usePageMarkdown}>
          {t('meridian.blocks.useMarkdown')}
        </MButton>
      )}
    </>
  );
  return (
    <div className="m-editor" data-layout={tab} data-canvas={canvas || undefined}>
      <h1 className="m-sr-only">{t('owner.editor')}</h1>
      <MEditorBar
        back={listHref}
        backLabel={t('editor.backTo', { page: t(standalone ? 'owner.pages' : 'owner.posts') })}
        kind={canvas ? working.title.trim() || t('owner.page') : t('owner.' + working.kind)}
        state={t(stateLabel)}
        saved={!dirty && !!base}
        languages={
          <MLanguages
            items={localeCodes.map((code) => {
              const source = base?.source_locale ?? working.source_locale ?? lang;
              const states = base?.translations ?? editor.languageStates;
              const entry = states?.find((item) => item.locale === code);
              const state = code === source ? 'source' : (entry?.status ?? 'missing');
              // Until the source is saved there is nothing to translate from.
              const saved = !!(base || editor.languageStates);
              return {
                code,
                href: `/${locale}/admin/editor/${key}/${code}?source=${source}`,
                current: code === lang,
                disabled: saved || code === lang ? undefined : t('meridian.language.saveFirst'),
                state: t(
                  state === 'source' ? 'editor.sourceLanguage' : 'meridian.language.' + state,
                ),
                tone:
                  state === 'source' || state === 'published'
                    ? 'ok'
                    : state === 'outdated' || state === 'changed'
                      ? 'warn'
                      : 'none',
              };
            })}
          />
        }
      >
        {!canvas && (
          <MButton tone="ai" icon="sparkle" onClick={() => editor.reveal('m-ai')}>
            {t('editor.assist')}
          </MButton>
        )}
        {canvas && <div className="m-canvas-top-tools" ref={setCanvasToolbar} />}
        <MTabs tabs={tabs} current={tab} onChange={setTab} label={t('owner.editor')} />
        {canvas && (
          <MButton
            icon="eye"
            aria-pressed={canvasPreview}
            onClick={() => setCanvasPreview(!canvasPreview)}
          >
            {t('owner.preview')}
          </MButton>
        )}
        <div className="m-ed-primary">
          <MButton disabled={!canPublish} onClick={() => void run(async () => void (await save()))}>
            {t('owner.save')}
          </MButton>
          <MButton
            tone="primary"
            disabled={!canPublish}
            onClick={() => void run(() => action('publish'))}
          >
            {t(dirty || !base ? 'editor.savePublish' : 'owner.publish')}
          </MButton>
        </div>
      </MEditorBar>
      {notice && notice !== 'config.unsaved' && (
        <p
          className="m-notice"
          role="status"
          data-tone={
            errorNotices.includes(notice) ||
            /^(request|pageBlocks|validation|conversion)\./.test(notice)
              ? 'bad'
              : notice === 'owner.saved' || notice.endsWith('Done')
                ? 'ok'
                : undefined
          }
        >
          {t(notice)}
        </p>
      )}
      <fieldset
        className="m-ed-grid"
        disabled={busy}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          const file = event.dataTransfer.files[0];
          if (file) {
            event.preventDefault();
            editor.setPendingFile(file);
            setTab('media');
          }
        }}
        onPaste={(event) => {
          const file = event.clipboardData.files[0];
          if (file) {
            event.preventDefault();
            editor.setPendingFile(file);
            setTab('media');
          }
        }}
      >
        <legend className="m-sr-only">{t('owner.editor')}</legend>
        <div className="m-ed-main" hidden={narrow && tab === 'details' && !visual}>
          {!canvas && narrow && aiCard}
          {translationEmpty && (
            <section className="m-translation-empty" aria-labelledby="m-translation-empty">
              <Icon name="translate" size={28} />
              <h2 id="m-translation-empty">
                {t('meridian.translation.none', { language: t('language.' + lang) })}
              </h2>
              <p>
                {t('meridian.translation.help', {
                  source: t('language.' + working.source_locale),
                })}
              </p>
              <div className="m-row-actions">
                <MButton tone="primary" onClick={editor.copySource}>
                  {t('meridian.translation.copy', {
                    source: t('language.' + working.source_locale),
                  })}
                </MButton>
                <MButton
                  icon="sparkle"
                  onClick={() => {
                    setTranslationStarted(true);
                    setAiStart('translation');
                    editor.reveal('m-ai');
                  }}
                >
                  {t('meridian.translation.ai')}
                </MButton>
                <MButton tone="quiet" onClick={() => setTranslationStarted(true)}>
                  {t('meridian.translation.blank')}
                </MButton>
              </div>
            </section>
          )}
          {!translationEmpty && !canvas && (!visual || tab !== 'details') && pageFields}
          <div className="m-md-panes" hidden={translationEmpty}>
            <section
              id="panel-write"
              role="tabpanel"
              aria-labelledby={tab === 'outline' ? 'tab-outline' : 'tab-write'}
              hidden={!shown('write') && tab !== 'outline'}
              className="m-ed-pane"
            >
              {standalone && !blockMode && (
                <div className="m-row-actions">
                  <MButton size="sm" onClick={() => editor.useBlocks(false)}>
                    {t(working.markdown.trim() ? 'pageBlocks.convert' : 'pageBlocks.start')}
                  </MButton>
                  {!base && !working.markdown.trim() && (
                    <MButton size="sm" tone="quiet" onClick={() => editor.useBlocks(true)}>
                      {t('pageBlocks.landingPreset')}
                    </MButton>
                  )}
                </div>
              )}
              {blockMode && working.page_blocks && canvas && extension ? (
                <extension.CanvasBuilder
                  value={working.page_blocks}
                  title={working.title}
                  summary={working.summary ?? ''}
                  csrf={csrf}
                  locale={lang}
                  onChange={(blocks) => change('page_blocks', blocks)}
                  page={{
                    key: base?.key ?? '',
                    locale: lang,
                    title: working.title,
                    summary: working.summary,
                    page_template: working.page_template,
                    cover_media_id: working.cover_media_id,
                    media_presentations: working.media_presentations,
                    page_blocks: working.page_blocks,
                  }}
                  settings={pageFields}
                  toolbar={canvasToolbar}
                  preview={canvasPreview}
                  setPreview={setCanvasPreview}
                  save={() => void save(false)}
                />
              ) : blockMode && working.page_blocks ? (
                <MeridianBlockEditor
                  value={working.page_blocks}
                  title={working.title}
                  summary={working.summary ?? ''}
                  csrf={csrf}
                  locale={lang}
                  onChange={(blocks) => change('page_blocks', blocks)}
                />
              ) : (
                <>
                  <div className="m-md-toolbar" role="toolbar" aria-label={t('editor.formatting')}>
                    {tools.map((tool, index) =>
                      tool === '|' ? (
                        <span className="m-md-sep" aria-hidden="true" key={index} />
                      ) : (
                        <button
                          key={tool}
                          type="button"
                          title={t('toolbar.' + tool)}
                          aria-label={t('toolbar.' + tool)}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => editor.format(tool)}
                        >
                          {toolIcons[tool] ? (
                            <Icon name={toolIcons[tool]} size={16} />
                          ) : (
                            <span className="m-glyph">{tool.toUpperCase()}</span>
                          )}
                        </button>
                      ),
                    )}
                    <button
                      type="button"
                      title={t('toolbar.image')}
                      aria-label={t('toolbar.image')}
                      onClick={() => setTab('media')}
                    >
                      <Icon name="image" size={16} />
                    </button>
                    <span className="m-md-hint">Markdown</span>
                  </div>
                  <textarea
                    ref={editor.target}
                    className="m-md-input"
                    aria-label={t('owner.markdown')}
                    lang={lang}
                    dir="auto"
                    spellCheck
                    placeholder={t('meridian.bodyPlaceholder')}
                    value={working.markdown}
                    onSelect={(event) => {
                      editor.selection.current = {
                        start: event.currentTarget.selectionStart,
                        end: event.currentTarget.selectionEnd,
                      };
                    }}
                    onChange={(event) => change('markdown', event.target.value)}
                    onKeyDown={(event) => {
                      const key = event.key.toLowerCase();
                      if (!(event.metaKey || event.ctrlKey) || event.altKey) {
                        return;
                      }
                      if (key === 'b' || key === 'i') {
                        event.preventDefault();
                        editor.selection.current = {
                          start: event.currentTarget.selectionStart,
                          end: event.currentTarget.selectionEnd,
                        };
                        editor.format(key === 'b' ? 'bold' : 'italic');
                      } else if (key === 's') {
                        event.preventDefault();
                        void save(false);
                      }
                    }}
                  />
                </>
              )}
            </section>
            <section
              id="panel-preview"
              role="tabpanel"
              aria-labelledby="tab-preview"
              hidden={!shown('preview')}
              className="m-ed-pane m-md-preview"
            >
              {standalone && base && !dirty && shown('preview') ? (
                <PageRevisionPreview
                  href={`/${locale}/admin/page-preview/${encodeURIComponent(base.key)}/${lang}/${base.revision.revision_id}`}
                />
              ) : (
                (standalone || working.kind === 'article') && (
                  <div className="m-row-actions">
                    {base && !dirty ? (
                      <a
                        className="m-btn m-btn-sm"
                        href={`/${locale}/admin/${standalone ? 'page' : 'article'}-preview/${encodeURIComponent(base.key)}/${lang}/${base.revision.revision_id}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {t('pageBlocks.openPreview')}
                      </a>
                    ) : (
                      <span className="m-muted-line">
                        {t(standalone ? 'pageBlocks.saveToPreview' : 'editor.saveThemePreview')}
                      </span>
                    )}
                  </div>
                )
              )}
              {!standalone && (
                <I18nProvider locale={lang} syncDocument={false}>
                  <div className="m-prose">
                    <MarkdownReader
                      markdown={working.markdown}
                      media={media}
                      presentations={working.media_presentations}
                    />
                  </div>
                </I18nProvider>
              )}
            </section>
          </div>
          <section
            id="panel-media"
            role="tabpanel"
            aria-labelledby="tab-media"
            hidden={tab !== 'media'}
            className="m-ed-pane m-card m-card-body-only"
            tabIndex={-1}
          >
            <MediaPanel editor={editor} csrf={csrf} />
          </section>
          {canQuiz && (
            <section
              id="panel-quiz"
              role="tabpanel"
              aria-labelledby="tab-quiz"
              hidden={tab !== 'quiz'}
              className="m-ed-pane"
            >
              <QuizBuilder
                value={working.quiz}
                onChange={(value) => change('quiz', value)}
                base={base}
                dirty={dirty}
                csrf={csrf}
                contentLocale={lang}
                translation={working.source_locale !== lang}
                onRefreshSource={() => void run(editor.refreshSource)}
                onSave={() => save(false)}
                contentKind={working.kind}
                onBusyChange={editor.setBusy}
                onPublishPlan={() => action('publish', true)}
              />
            </section>
          )}
          {!canvas && (
            <>
              <div className="m-ed-foot">
                <span>
                  {t('editor.words', { n: statistics.words })} ·{' '}
                  {t('editor.minutes', { n: statistics.minutes })}
                </span>
                {!blockMode && (
                  <span className="m-ed-keys" dir="ltr">
                    {t('meridian.editorKeys', {
                      mod: /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl',
                    })}
                  </span>
                )}
              </div>
              <div className="m-ed-cards">
                <CoverCard editor={editor} />
                {working.kind !== 'lesson' && <SearchCards editor={editor} />}
                {base && <TranslationsCard editor={editor} />}
                {base && <RevisionsCard editor={editor} />}
              </div>
            </>
          )}
        </div>
        {!canvas && (
          <aside
            className="m-inspector"
            id="panel-details"
            role={narrow ? 'tabpanel' : undefined}
            aria-labelledby={narrow ? 'tab-details' : undefined}
            aria-label={narrow ? undefined : t('owner.details')}
            hidden={narrow && tab !== 'details'}
          >
            {!narrow && aiCard}
            <PublishingPanel editor={editor} />
            {!standalone && <OrganizePanel editor={editor} csrf={csrf} />}
            <MPanel title={t('editor.draftTools')}>
              <div className="m-row-actions">
                <MButton size="sm" onClick={editor.download}>
                  {t('owner.exportDraft')}
                </MButton>
                <MButton
                  size="sm"
                  onClick={() => {
                    if (!dirty || window.confirm(t('owner.confirmDiscard'))) {
                      void editor.load();
                    }
                  }}
                >
                  {t('config.reload')}
                </MButton>
              </div>
            </MPanel>
          </aside>
        )}
      </fieldset>
    </div>
  );
}

function MediaPanel({ editor, csrf }: { editor: ContentEditorState; csrf: string }) {
  const { t } = useI18n();
  const { selected, alt, setAlt, blockMode, working, media, change, presentation } = editor;
  return (
    <>
      <MediaLibrary
        csrf={csrf}
        onSelect={editor.pick}
        pendingFile={editor.pendingFile}
        onPendingFileHandled={() => editor.setPendingFile(undefined)}
      />
      {selected && (
        <div className="m-photo-detail">
          <strong dir="auto">{selected.filename}</strong>
          {!blockMode && (
            <MField label={t('owner.mediaText')}>
              {(control) => (
                <input
                  {...control}
                  value={alt}
                  maxLength={300}
                  onChange={(event) => setAlt(event.target.value)}
                />
              )}
            </MField>
          )}
          <div className="m-row-actions">
            {!blockMode && (
              <MButton size="sm" tone="primary" disabled={!alt.trim()} onClick={editor.insert}>
                {t('owner.insert')}
              </MButton>
            )}
            {selected.kind === 'image' && (
              <MButton
                size="sm"
                onClick={() => {
                  change('cover_media_id', selected.id);
                  editor.reveal('m-cover');
                }}
              >
                {t('owner.cover')}
              </MButton>
            )}
            {selected.kind === 'image' && working.kind !== 'lesson' && (
              <MButton
                size="sm"
                onClick={() => {
                  change('seo', { ...working.seo, social_image_id: selected.id });
                  editor.reveal('m-social');
                }}
              >
                {t('seo.useAsShare')}
              </MButton>
            )}
          </div>
        </div>
      )}
      {media
        .filter(
          (item) =>
            item.kind === 'video' &&
            (blockMode
              ? JSON.stringify(working.page_blocks)?.includes(item.url)
              : working.markdown.includes(item.url)),
        )
        .map((item) => {
          const current = working.media_presentations?.find((p) => p.media_id === item.id);
          return (
            <div className="m-photo-detail" key={item.id}>
              <strong dir="auto">{item.filename}</strong>
              <div className="m-form-grid">
                {(['caption', 'transcript'] as const).map((field) => (
                  <MField key={field} label={t('owner.' + field)}>
                    {(control) => (
                      <input
                        {...control}
                        value={current?.[field] || ''}
                        onChange={(event) => presentation(item.id, field, event.target.value)}
                      />
                    )}
                  </MField>
                ))}
                {(['poster_media_id', 'caption_track_media_id'] as const).map((field) => (
                  <MField key={field} label={t('owner.' + field)}>
                    {(control) => (
                      <select
                        {...control}
                        value={current?.[field] || ''}
                        onChange={(event) => presentation(item.id, field, event.target.value)}
                      >
                        <option value="">{t('owner.none')}</option>
                        {media
                          .filter(
                            (other) =>
                              other.kind === (field === 'poster_media_id' ? 'image' : 'captions'),
                          )
                          .map((other) => (
                            <option value={other.id} key={other.id}>
                              {other.filename}
                            </option>
                          ))}
                      </select>
                    )}
                  </MField>
                ))}
              </div>
            </div>
          );
        })}
    </>
  );
}

function CoverCard({ editor }: { editor: ContentEditorState }) {
  const { t } = useI18n();
  const cover = editor.working.cover_media_id;
  return (
    <MCard
      id="m-cover"
      title={t('owner.coverImage')}
      note={cover ? t('meridian.chosen') : t('owner.none')}
    >
      {cover ? (
        <div className="m-cover-row">
          <img className="m-cover-img" src={`/media/${encodeURIComponent(cover)}`} alt="" />
          <div className="m-row-actions">
            <MButton size="sm" onClick={editor.chooseMedia}>
              {t('meridian.replace')}
            </MButton>
            <MButton
              size="sm"
              tone="quiet"
              onClick={() => editor.change('cover_media_id', undefined)}
            >
              {t('editor.removeCover')}
            </MButton>
          </div>
        </div>
      ) : (
        <button type="button" className="m-dropzone" onClick={editor.chooseMedia}>
          <Icon name="image" size={18} />
          <span>{t('meridian.chooseCoverHelp')}</span>
        </button>
      )}
    </MCard>
  );
}

function Counted({
  label,
  value,
  limit,
  children,
}: {
  label: string;
  value: number;
  limit: number;
  children: (control: { id: string; 'aria-describedby'?: string }) => React.ReactNode;
}) {
  return (
    <MField label={label} counter={`${value}/${limit}`} over={value > limit}>
      {children}
    </MField>
  );
}

function SearchCards({ editor }: { editor: ContentEditorState }) {
  const { t } = useI18n();
  const { working, change, addressPrefix } = editor;
  const seo = working.seo ?? {};
  const set = (value: RevisionSEO) => change('seo', value);
  const title = seo.title || working.title;
  const description = seo.description || working.summary || '';
  const image = seo.social_image_id || working.cover_media_id;
  const address =
    window.location.host + addressPrefix + (working.slug || slugFromTitle(working.title));
  return (
    <>
      <MCard
        id="m-search"
        title={t('seo.search')}
        note={`${title.length}/60 · ${description.length}/160`}
      >
        <div className="m-ed-split">
          <div>
            <Counted label={t('seo.title')} value={title.length} limit={60}>
              {(control) => (
                <input
                  {...control}
                  maxLength={120}
                  dir="auto"
                  value={seo.title ?? ''}
                  placeholder={working.title}
                  onChange={(event) => set({ ...seo, title: event.target.value })}
                />
              )}
            </Counted>
            <Counted label={t('seo.description')} value={description.length} limit={160}>
              {(control) => (
                <textarea
                  {...control}
                  rows={3}
                  maxLength={320}
                  dir="auto"
                  value={seo.description ?? ''}
                  placeholder={working.summary}
                  onChange={(event) => set({ ...seo, description: event.target.value })}
                />
              )}
            </Counted>
            <MField label={t('seo.schema')}>
              {(control) => (
                <select
                  {...control}
                  value={seo.schema ?? ''}
                  onChange={(event) => {
                    const schema = event.target.value as RevisionSEO['schema'];
                    set({
                      ...seo,
                      schema,
                      product: schema === 'product' ? { sku: '' } : undefined,
                    });
                  }}
                >
                  <option value="">{t('seo.none')}</option>
                  <option value="web_page">{t('seo.webPage')}</option>
                  {working.kind === 'page' && <option value="product">{t('seo.product')}</option>}
                  {working.kind === 'article' && (
                    <option value="article">{t('slot.writing')}</option>
                  )}
                </select>
              )}
            </MField>
            {seo.schema === 'product' && (
              <div className="m-form-grid">
                <MField label={t('seo.sku')}>
                  {(control) => (
                    <input
                      {...control}
                      required
                      dir="auto"
                      maxLength={80}
                      value={seo.product?.sku ?? ''}
                      onChange={(event) =>
                        set({ ...seo, product: { ...seo.product, sku: event.target.value } })
                      }
                    />
                  )}
                </MField>
                <MField label={t('seo.brand')}>
                  {(control) => (
                    <input
                      {...control}
                      dir="auto"
                      maxLength={100}
                      value={seo.product?.brand ?? ''}
                      onChange={(event) =>
                        set({
                          ...seo,
                          product: { sku: seo.product?.sku ?? '', brand: event.target.value },
                        })
                      }
                    />
                  )}
                </MField>
              </div>
            )}
            <div className="m-switch-row">
              <div>
                <strong>{t('seo.noIndex')}</strong>
              </div>
              <MSwitch
                checked={seo.no_index ?? false}
                onChange={(no_index) => set({ ...seo, no_index })}
                label={t('seo.noIndex')}
              />
            </div>
          </div>
          <div>
            <span className="m-preview-label">{t('seo.preview')}</span>
            <div className="m-serp">
              <small dir="ltr">{address}</small>
              <strong dir="auto">{title}</strong>
              <p dir="auto">{description}</p>
            </div>
          </div>
        </div>
      </MCard>
      <MCard
        id="m-social"
        title={t('seo.social')}
        note={t(
          seo.social_image_id
            ? 'seo.customImage'
            : working.cover_media_id
              ? 'seo.coverImage'
              : 'seo.noShareImage',
        )}
      >
        <div className="m-ed-split">
          <div>
            <p className="m-muted-line">{t('seo.socialHelp')}</p>
            <div className="m-row-actions">
              <MButton size="sm" onClick={editor.chooseMedia}>
                {t('seo.chooseImage')}
              </MButton>
              {seo.social_image_id && (
                <MButton
                  size="sm"
                  tone="quiet"
                  onClick={() => set({ ...seo, social_image_id: undefined })}
                >
                  {t('seo.useCover')}
                </MButton>
              )}
            </div>
          </div>
          <div>
            <span className="m-preview-label">{t('seo.socialPreview')}</span>
            <div className="m-social-card">
              {image ? (
                <img src={`/media/${encodeURIComponent(image)}`} alt="" />
              ) : (
                <span className="m-social-noimg">
                  <Icon name="image" size={18} />
                  <small>{t('seo.noImage')}</small>
                </span>
              )}
              <div>
                <small dir="ltr">{window.location.host.toUpperCase()}</small>
                <strong dir="auto">{title}</strong>
                <p dir="auto">{description}</p>
              </div>
            </div>
          </div>
        </div>
      </MCard>
    </>
  );
}

function TranslationsCard({ editor }: { editor: ContentEditorState }) {
  const { t, locale } = useI18n();
  const base = editor.base!;
  return (
    <MCard id="m-translations" title={t('editor.translations')}>
      <ul className="m-list m-list-compact">
        {localeCodes.map((code) => (
          <li key={code}>
            <span className="m-lang-badge">{code.toUpperCase()}</span>
            <div>
              <strong lang={code}>{t('language.' + code)}</strong>
              <small>
                {code === base.source_locale
                  ? t('editor.sourceLanguage')
                  : code === editor.lang
                    ? t('editor.editingLanguage')
                    : ''}
              </small>
            </div>
            {code !== editor.lang && (
              <a
                className="m-btn m-btn-sm"
                href={`/${locale}/admin/editor/${editor.key}/${code}?source=${base.source_locale}`}
              >
                {t('meridian.openLanguage')}
              </a>
            )}
          </li>
        ))}
      </ul>
      <p className="m-muted-line">{t('editor.translationsHelp')}</p>
    </MCard>
  );
}

function RevisionsCard({ editor }: { editor: ContentEditorState }) {
  const { t, date } = useI18n();
  const { history, busy, run } = editor;
  return (
    <MCard id="m-revisions" title={t('owner.history')}>
      {history.length ? (
        <ul className="m-list m-list-compact">
          {history.map((item, index) => (
            <li key={item.revision_id}>
              <span className="m-ico" data-tone={index === 0 ? 'accent' : undefined}>
                <Icon name="page" size={16} />
              </span>
              <div>
                <strong dir="auto">{item.title}</strong>
                <small>{date(item.created_at, { dateStyle: 'medium', timeStyle: 'short' })}</small>
              </div>
              <MButton
                size="sm"
                disabled={busy}
                onClick={() => void run(() => editor.restore(item.revision_id))}
              >
                {t('owner.restore')}
              </MButton>
            </li>
          ))}
        </ul>
      ) : (
        <MButton size="sm" disabled={busy} onClick={() => void run(() => editor.loadHistory())}>
          {t('editor.showRevisions')}
        </MButton>
      )}
      {editor.nextHistory && (
        <MButton
          size="sm"
          tone="quiet"
          onClick={() => void run(() => editor.loadHistory(editor.nextHistory))}
        >
          {t('public.more')}
        </MButton>
      )}
      <p className="m-muted-line">{t('meridian.revisionsHelp')}</p>
    </MCard>
  );
}

function PublishingPanel({ editor }: { editor: ContentEditorState }) {
  const { t, locale } = useI18n();
  const { working, base, busy, dirty, params, standalone, key, lang, run, action } = editor;
  const live = !!base?.published_revision_id;
  return (
    <MPanel title={t('meridian.publishing')}>
      <dl className="m-facts">
        <dt>{t('meridian.status')}</dt>
        <dd>
          <MChip
            tone={
              dirty
                ? 'warn'
                : live && base?.published_revision_id === base?.revision.revision_id
                  ? 'ok'
                  : undefined
            }
          >
            {t(editor.stateLabel)}
          </MChip>
        </dd>
        {base && (
          <>
            <dt>{t('meridian.key')}</dt>
            <dd>
              <code className="m-mono" dir="ltr">
                {base.key}
              </code>
            </dd>
          </>
        )}
      </dl>
      <MField label={t('meridian.type')}>
        {(control) => (
          <select
            {...control}
            value={working.kind}
            disabled={!!params.key && standalone}
            onChange={(event) => editor.setKind(event.target.value as DraftInput['kind'])}
          >
            {(['article', 'lesson', 'doc', 'page'] as const).map((kind) => (
              <option
                key={kind}
                value={kind}
                disabled={
                  ((kind === 'doc' || kind === 'page') && !!working.quiz) ||
                  (kind === 'page' && !!params.key && !standalone)
                }
              >
                {t('owner.' + kind)}
              </option>
            ))}
          </select>
        )}
      </MField>
      {base && working.kind !== base.kind && (
        <p className="m-muted-line">{t('conversion.inlineHelp')}</p>
      )}
      {standalone && (
        <MField label={t('owner.pageTemplate')}>
          {(control) => (
            <select
              {...control}
              value={working.page_template ?? 'standard'}
              onChange={(event) =>
                editor.change('page_template', event.target.value as PageTemplate)
              }
            >
              <option value="standard">{t('owner.standardPage')}</option>
              <option value="landing">{t('owner.landingPage')}</option>
            </select>
          )}
        </MField>
      )}
      <p className="m-muted-line">{t('editor.publishHelp')}</p>
      {working.kind === 'lesson' && <p className="m-muted-line">{t('editor.pathPublishHelp')}</p>}
      <div className="m-row-actions m-insp-actions">
        {working.kind === 'lesson' && (
          <MButton
            size="sm"
            disabled={busy || !key || !working.title}
            onClick={() => void run(() => action('publish', true))}
          >
            {t('progress.publishPlan')}
          </MButton>
        )}
        {base && base.source_locale !== lang && (
          <MButton
            size="sm"
            disabled={busy || dirty}
            onClick={() => void run(() => action('review'))}
          >
            {t('owner.review')}
          </MButton>
        )}
        {live && (
          <MButton
            size="sm"
            disabled={busy || dirty}
            onClick={() => void run(() => action('unpublish'))}
          >
            {t('owner.unpublish')}
          </MButton>
        )}
        {base?.kind === 'page' && live && (
          <a
            className="m-btn m-btn-sm"
            href={`/${lang}/pages/${encodeURIComponent(base.revision.slug)}`}
            target="_blank"
            rel="noopener"
          >
            {t('owner.viewPage')}
          </a>
        )}
        {base && (
          <a
            className="m-btn m-btn-sm m-btn-quiet"
            href={`/${locale}/admin/new${standalone ? '?kind=page' : ''}`}
            aria-disabled={dirty || undefined}
            onClick={(event) => {
              if (dirty) {
                event.preventDefault();
              }
            }}
          >
            {t(standalone ? 'owner.newPage' : 'owner.new')}
          </a>
        )}
      </div>
    </MPanel>
  );
}

function OrganizePanel({ editor, csrf }: { editor: ContentEditorState; csrf: string }) {
  const { t } = useI18n();
  const { working, base, lang, change, allTerms, busy } = editor;
  const [category, setCategory] = useState('');
  const [failed, setFailed] = useState('');
  async function create(kind: 'category' | 'tag', label: string) {
    setFailed('');
    try {
      const term = await createTaxonomyTerm(kind, lang, label, slugFromTitle(label, 120), csrf);
      editor.setCreatedTerms((items) => [...items, term]);
      if (kind === 'category') {
        change('category_key', term.key);
        setCategory('');
      } else {
        editor.setWorking((current) => ({
          ...current,
          tag_keys: [...new Set([...(current.tag_keys || []), term.key])].slice(0, 8),
        }));
        editor.setNotice('config.unsaved');
      }
    } catch {
      setFailed(kind === 'category' ? 'meridian.categoryFailed' : 'meridian.tagFailed');
    }
  }
  return (
    <MPanel title={t('meridian.organize')}>
      <MField label={t('owner.category')}>
        {(control) => (
          <select
            {...control}
            value={working.category_key || ''}
            onChange={(event) => change('category_key', event.target.value)}
          >
            <option value="">{t('owner.none')}</option>
            {allTerms
              .filter((term) => term.kind === 'category')
              .map((term) => (
                <option key={term.key} value={term.key}>
                  {term.label}
                </option>
              ))}
          </select>
        )}
      </MField>
      <div className="m-inline-create">
        <input
          aria-label={t('meridian.newCategory')}
          placeholder={t('meridian.newCategory')}
          maxLength={120}
          dir="auto"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && category.trim()) {
              event.preventDefault();
              void create('category', category);
            }
          }}
        />
        <MButton
          size="sm"
          disabled={busy || !category.trim()}
          onClick={() => void create('category', category)}
        >
          {t('meridian.add')}
        </MButton>
      </div>
      <MField label={t('public.tags')}>
        {() => (
          <MTagInput
            value={working.tag_keys || []}
            terms={allTerms.filter((term) => term.kind === 'tag')}
            onChange={(keys) => change('tag_keys', keys)}
            onCreate={(label) => create('tag', label)}
            disabled={busy}
          />
        )}
      </MField>
      {failed && (
        <p className="m-field-error" role="alert">
          {t(failed)}
        </p>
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
              editor.setWorking((current) => ({
                ...current,
                collection_key: key,
                expected_collection_version: choice?.version,
              }))
            }
          />
          <p className="m-muted-line">
            {t(
              base?.collection_key && working.kind === base.kind
                ? 'editor.pathAssigned'
                : 'editor.pathHelp',
            )}
          </p>
          <MField label={t('owner.position')}>
            {(control) => (
              <input
                {...control}
                type="number"
                min={0}
                max={500}
                disabled={!!base?.collection_key && working.kind === base.kind}
                value={working.position ?? 0}
                onChange={(event) => change('position', Number(event.target.value))}
              />
            )}
          </MField>
        </>
      )}
      {working.source_locale !== lang && (
        <MField label={t('owner.sourceRevision')}>
          {(control) => (
            <input
              {...control}
              value={working.source_revision_id || ''}
              onChange={(event) => change('source_revision_id', event.target.value)}
            />
          )}
        </MField>
      )}
    </MPanel>
  );
}

/** Editorial AI as the design's spotlight card: tasks as chips, then the sources. */
/** The Editorial AI card before suggestions are possible: turned off, or not saved yet. */
function EditorialSetupCard({ enabled, loading }: { enabled: boolean; loading: boolean }) {
  const { t, locale } = useI18n();
  return (
    <section className="m-ai-card" id="m-ai" tabIndex={-1} aria-labelledby="m-ai-title">
      <header>
        <span className="m-ai-mark" aria-hidden="true">
          <Icon name="sparkle" size={16} />
        </span>
        <div>
          <h2 id="m-ai-title">{t('owner.editorial')}</h2>
          <small>{t('editorial.contextHelp')}</small>
        </div>
      </header>
      <div className="m-ai-actions" aria-hidden="true">
        {(['summary', 'seo', 'alt_text', 'translation'] as const).map((task) => (
          <span key={task} className="m-ai-chip" data-disabled="">
            {t('editorial.kind.' + task)}
          </span>
        ))}
      </div>
      {!loading && (
        <p className="m-muted-line">{t(enabled ? 'meridian.ai.saveFirst' : 'meridian.ai.off')}</p>
      )}
      {!loading && !enabled && (
        <Link className="m-btn m-btn-sm" to={`/${locale}/admin/editorial`}>
          {t('meridian.ai.setUp')}
        </Link>
      )}
    </section>
  );
}

function EditorialCard({
  canApply,
  apply,
  start,
  ...props
}: EditorialProps & { start?: 'translation' }) {
  const { t } = useI18n();
  const ai = useEditorialSuggestion(props);
  useEffect(() => {
    if (start && ai.tasks.includes(start)) {
      ai.choose(start);
      ai.setOpen(true);
    }
    // Runs only when the card opens for a requested task.
  }, [start]);
  return (
    <section className="m-ai-card" id="m-ai" tabIndex={-1} aria-labelledby="m-ai-title">
      <header>
        <span className="m-ai-mark" aria-hidden="true">
          <Icon name="sparkle" size={16} />
        </span>
        <div>
          <h2 id="m-ai-title">{t('owner.editorial')}</h2>
          <small>{t('editorial.contextHelp')}</small>
        </div>
      </header>
      <div className="m-ai-actions" role="group" aria-label={t('editorial.task')}>
        {ai.tasks.map((task) => (
          <button
            key={task}
            type="button"
            className="m-ai-chip"
            aria-pressed={ai.open && ai.kind === task}
            disabled={ai.busy}
            onClick={() => {
              if (ai.open && ai.kind === task) {
                ai.setOpen(false);
              } else {
                ai.choose(task);
                ai.setOpen(true);
              }
            }}
          >
            {t('editorial.kind.' + task)}
          </button>
        ))}
      </div>
      {ai.open && (
        <div className="m-ai-body">
          {ai.source.loading && <p role="status">{t('public.loading')}</p>}
          {ai.source.error && <p>{t('editorial.sourceUnavailable')}</p>}
          {ai.sourceData && (
            <>
              {ai.sourceFields
                .filter(
                  (field) =>
                    ai.sourceData?.[field] && (field !== 'cover' || ai.kind === 'alt_text'),
                )
                .map((field) => (
                  <label className="m-check-row" key={field}>
                    <input
                      type="checkbox"
                      checked={ai.fields.includes(field)}
                      onChange={() => ai.pick(field)}
                    />
                    <span>{t('editorial.field.' + field)}</span>
                  </label>
                ))}
              {ai.kind === 'alt_text' && !ai.sourceData.cover && (
                <p className="m-muted-line">{t('editorial.coverRequired')}</p>
              )}
              <MButton
                size="sm"
                tone="primary"
                disabled={!ai.canSuggest}
                onClick={() => void ai.generate()}
              >
                {t('editorial.generate')}
              </MButton>
            </>
          )}
          {ai.notice && (
            <p className="m-field-error" role="alert">
              {t(ai.notice)}
            </p>
          )}
          {ai.suggestion && (
            <div className="m-ai-out">
              <MField label={t('editorial.suggestion')}>
                {(control) => (
                  <textarea
                    {...control}
                    rows={4}
                    dir="auto"
                    lang={props.locale}
                    value={ai.suggestion!.text}
                    onChange={(event) =>
                      ai.setSuggestion({ ...ai.suggestion!, text: event.target.value })
                    }
                  />
                )}
              </MField>
              {ai.suggestion.kind === 'seo' && (
                <MField label={t('editorial.description')}>
                  {(control) => (
                    <textarea
                      {...control}
                      rows={3}
                      dir="auto"
                      lang={props.locale}
                      value={ai.suggestion!.description}
                      onChange={(event) =>
                        ai.setSuggestion({ ...ai.suggestion!, description: event.target.value })
                      }
                    />
                  )}
                </MField>
              )}
              {canApply(ai.suggestion) ? (
                <MButton
                  size="sm"
                  tone="primary"
                  disabled={!ai.suggestion.text.trim()}
                  onClick={() => apply(ai.suggestion!)}
                >
                  {t(ai.suggestion.kind === 'social' ? 'editorial.toSocial' : 'editorial.apply')}
                </MButton>
              ) : (
                <p className="m-muted-line">{t('editorial.copyDraft')}</p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
