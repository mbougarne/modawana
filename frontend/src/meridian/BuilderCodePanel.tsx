import { useState } from 'react';
import { useI18n } from '../../../ui/src/i18n/I18nProvider';
import type { PageBlock, PageBlockAdvanced, PageBlockCode } from '../api/content';
import { blockColumns } from '../pages/admin/editor/pageBlocks';
import { MButton, MTabs } from './parts';

export const builderDevices = [
  { id: 'desktop', label: 'sitePreview.desktop' },
  { id: 'tablet', label: 'meridian.blocks.tablet' },
  { id: 'phone', label: 'sitePreview.phone' },
] as const;

const codeFields = {
  head: {
    label: 'meridian.blocks.codeHead',
    limit: 4096,
    example: '<meta name="author" content="Ada">',
  },
  css: {
    label: 'meridian.blocks.codeCSS',
    limit: 24576,
    example: '.page-block-hero h2 {\n  letter-spacing: -0.03em;\n}',
  },
  javascript: {
    label: 'meridian.blocks.codeJavaScript',
    limit: 16384,
    example: 'document.querySelectorAll("details").forEach((item) => {\n  item.open = true;\n});',
  },
} as const;

export type CodeTab = keyof typeof codeFields;

export type PreviewMessage = { type: 'log' | 'warn' | 'error'; text: string };

export const builderName = /^[a-z][a-z0-9_-]{0,47}$/;

export function flattenBlocks(blocks: PageBlock[]): PageBlock[] {
  return blocks.flatMap((block) => [block, ...flattenBlocks(blockColumns(block)?.flat() ?? [])]);
}

export function selectorsFor(block: PageBlock) {
  return [
    ...(builderName.test(block.advanced?.anchor ?? '') ? ['#block-' + block.advanced?.anchor] : []),
    ...(block.advanced?.classes ?? [])
      .filter((name) => builderName.test(name))
      .map((name) => '.page-class-' + name),
    '.page-id-' + block.id,
  ];
}

export function BuilderCodePanel({
  code,
  tab,
  setTab,
  change,
  issues,
  blocks,
  addRule,
  preview,
  togglePreview,
  run,
  messages,
}: {
  code?: PageBlockCode;
  tab: CodeTab;
  setTab: (tab: CodeTab) => void;
  change: (tab: CodeTab, source: string) => void;
  issues: string[];
  blocks: PageBlock[];
  addRule: (selector: string) => void;
  preview: boolean;
  togglePreview: () => void;
  run: () => void;
  messages: PreviewMessage[];
}) {
  const { t } = useI18n();
  const tabs = (Object.keys(codeFields) as CodeTab[]).map((field) => ({
    key: 'code-' + field,
    label: t(codeFields[field].label),
    controls: 'builder-code-editor',
  }));
  const field = codeFields[tab];
  const value = code?.[tab] ?? '';
  const issue = issues.find(
    (key) =>
      key ===
      {
        head: 'pageBlocks.invalidHead',
        css: 'pageBlocks.invalidCSS',
        javascript: 'pageBlocks.invalidJavaScript',
      }[tab],
  );
  return (
    <section aria-labelledby="builder-code-heading">
      <h2 className="m-visual-heading" id="builder-code-heading">
        {t('meridian.blocks.customCode')}
      </h2>
      <div className="m-builder-code">
        <MTabs
          label={t('meridian.blocks.customCode')}
          tabs={tabs}
          current={'code-' + tab}
          onChange={(key) => setTab(key.slice(5) as CodeTab)}
        />
        <div id="builder-code-editor" role="tabpanel" aria-labelledby={'tab-code-' + tab}>
          <p className="m-muted-line" id="builder-code-help">
            {t(field.label + 'Help')}
          </p>
          <textarea
            key={tab}
            id={'builder-code-' + tab}
            className="m-builder-code-input"
            aria-label={t(field.label)}
            aria-describedby={issue ? 'builder-code-help builder-code-issue' : 'builder-code-help'}
            aria-invalid={!!issue || undefined}
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            dir="ltr"
            wrap="off"
            maxLength={field.limit}
            placeholder={field.example}
            value={value}
            onChange={(event) => change(tab, event.target.value)}
          />
          {issue && (
            <p className="m-notice" data-tone="bad" id="builder-code-issue" role="status">
              {t(issue)}
            </p>
          )}
          {tab === 'css' && !!blocks.length && (
            <>
              <h3>{t('meridian.blocks.selectors')}</h3>
              <div className="m-builder-selectors">
                {blocks.map((block) => {
                  const [selector] = selectorsFor(block);
                  return (
                    <button type="button" key={block.id} onClick={() => addRule(selector)}>
                      <code dir="ltr">{selector}</code>
                    </button>
                  );
                })}
              </div>
            </>
          )}
          {tab === 'javascript' && (
            <>
              <h3>{t('meridian.blocks.codeConsole')}</h3>
              <ul
                className="m-builder-console"
                role="log"
                aria-label={t('meridian.blocks.codeConsole')}
              >
                {messages.length ? (
                  messages.map(({ type, text }, index) => (
                    <li key={index} data-type={type} dir="auto">
                      {text}
                    </li>
                  ))
                ) : (
                  <li>{t('meridian.blocks.codeConsoleEmpty')}</li>
                )}
              </ul>
              <MButton size="sm" icon="code" disabled={!value.trim() || !!issue} onClick={run}>
                {t('meridian.blocks.runJavaScript')}
              </MButton>
            </>
          )}
        </div>
        <MButton size="sm" icon="eye" onClick={togglePreview}>
          {t(preview ? 'meridian.blocks.exitPreview' : 'meridian.blocks.openLivePreview')}
        </MButton>
      </div>
    </section>
  );
}

export function BuilderAdvanced({
  block,
  duplicateAnchor,
  change,
  addRule,
  saveTemplate,
  duplicate,
  remove,
  canDuplicate,
}: {
  block: PageBlock;
  duplicateAnchor: boolean;
  change: (advanced: PageBlockAdvanced) => void;
  addRule: (selector: string) => void;
  saveTemplate: (name: string) => boolean;
  duplicate: () => void;
  remove: () => void;
  canDuplicate: boolean;
}) {
  const { t } = useI18n();
  const advanced = block.advanced ?? {};
  const classes = (advanced.classes ?? []).join(' ');
  const [classInput, setClassInput] = useState({ value: classes, normalized: classes });
  const [name, setName] = useState('');
  const [saved, setSaved] = useState<boolean>();
  const invalidAnchor =
    duplicateAnchor || (!!advanced.anchor && !builderName.test(advanced.anchor));
  const invalidClasses =
    (advanced.classes?.length ?? 0) > 8 ||
    advanced.classes?.some((label) => !builderName.test(label));
  return (
    <div
      id="builder-inspector-advanced"
      role="tabpanel"
      aria-labelledby="tab-advanced"
      className="m-builder-advanced"
    >
      <label>
        {t('meridian.blocks.anchor')}
        <input
          value={advanced.anchor ?? ''}
          autoComplete="off"
          spellCheck={false}
          maxLength={48}
          dir="ltr"
          aria-invalid={invalidAnchor || undefined}
          aria-describedby="builder-anchor-help"
          onChange={(event) => change({ ...advanced, anchor: event.target.value })}
        />
        <small id="builder-anchor-help">
          {t(duplicateAnchor ? 'meridian.blocks.anchorDuplicate' : 'meridian.blocks.anchorHelp')}
        </small>
      </label>
      <fieldset>
        <legend>{t('meridian.blocks.showOn')}</legend>
        <div className="m-builder-devices">
          {builderDevices.map((device) => (
            <label key={device.id}>
              <input
                type="checkbox"
                checked={!advanced.hidden?.includes(device.id)}
                onChange={(event) => {
                  const hidden = (advanced.hidden ?? []).filter((id) => id !== device.id);
                  if (!event.target.checked) {
                    hidden.push(device.id);
                  }
                  change({ ...advanced, hidden });
                }}
              />
              {t(device.label)}
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        {t('meridian.blocks.cssClasses')}
        <input
          value={classes === classInput.normalized ? classInput.value : classes}
          autoComplete="off"
          spellCheck={false}
          maxLength={391}
          dir="ltr"
          aria-invalid={invalidClasses || undefined}
          aria-describedby="builder-classes-help"
          onChange={(event) => {
            const value = event.target.value;
            const next = [...new Set(value.trim().split(/\s+/).filter(Boolean))];
            setClassInput({ value, normalized: next.join(' ') });
            change({ ...advanced, classes: next });
          }}
        />
        <small id="builder-classes-help">{t('meridian.blocks.cssClassesHelp')}</small>
      </label>
      <div>
        <h3>{t('meridian.blocks.selectors')}</h3>
        <div className="m-builder-selectors">
          {selectorsFor(block).map((selector) => (
            <button key={selector} type="button" onClick={() => addRule(selector)}>
              <code dir="ltr">{selector}</code>
            </button>
          ))}
        </div>
        <MButton size="sm" icon="code" onClick={() => addRule(selectorsFor(block)[0])}>
          {t('meridian.blocks.addCSSRule')}
        </MButton>
      </div>
      <div className="m-builder-template-fields">
        <label>
          {t('meridian.blocks.templateName')}
          <input
            value={name}
            dir="auto"
            maxLength={80}
            onChange={(event) => {
              setSaved(undefined);
              setName(event.target.value);
            }}
          />
        </label>
        <MButton
          size="sm"
          icon="layout"
          disabled={invalidAnchor || invalidClasses}
          onClick={() => {
            setSaved(saveTemplate(name.trim()));
          }}
        >
          {t('meridian.blocks.saveTemplate')}
        </MButton>
        {saved !== undefined && (
          <p className="m-muted-line" role="status">
            {t(saved ? 'meridian.blocks.templateSaved' : 'meridian.blocks.templateFailed')}
          </p>
        )}
      </div>
      <div className="m-row-actions">
        <MButton size="sm" icon="copy" disabled={!canDuplicate} onClick={duplicate}>
          {t('meridian.blocks.duplicate')}
        </MButton>
        <MButton size="sm" icon="trash" onClick={remove}>
          {t('config.remove')}
        </MButton>
      </div>
    </div>
  );
}
