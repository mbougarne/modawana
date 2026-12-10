import { Button, Icon, useI18n, type Locale } from '@ui';
import { resolveLabel } from '../../../../../ui/src/i18n/resolve';
import type { PageBlock } from '../../../api/content';
import type { LeadForm } from '../../../api/forms';
import { copyBlocks, countBlocks, createBlock, pageTemplates, templateBlocks } from './pageBlocks';
import { useBuilderRecipes } from './useBuilderRecipes';

export function PageSectionLibrary({
  title,
  summary,
  locale,
  form,
  remaining,
  insert,
}: {
  title: string;
  summary: string;
  locale: Locale;
  form?: LeadForm;
  remaining: number;
  insert: (blocks: PageBlock[]) => void;
}) {
  const { t, dir } = useI18n();
  const recipes = useBuilderRecipes(locale);
  const forContent = (key: string) => resolveLabel(key, locale).text;
  return (
    <details className="block-section-library" dir={dir}>
      <summary>{t('pageBlocks.sections')}</summary>
      <div className="block-section-options">
        <Button
          type="button"
          disabled={remaining < 1}
          onClick={() =>
            insert([
              createBlock('hero', {
                heading: title.trim() || forContent('pageBlocks.welcome'),
                text: summary,
              }),
            ])
          }
        >
          <Icon name="image" size={18} /> {t('pageBlocks.sectionIntro')}
        </Button>
        <Button
          type="button"
          disabled={remaining < 5}
          onClick={() =>
            insert([
              createBlock('columns', {
                columns: [
                  [
                    createBlock('heading', { text: forContent('page.writing') }),
                    createBlock('content_list', { section: 'writing', limit: 3 }),
                  ],
                  [
                    createBlock('heading', { text: forContent('page.learn') }),
                    createBlock('content_list', { section: 'learning', limit: 3 }),
                  ],
                ],
              }),
            ])
          }
        >
          <Icon name="split" size={18} /> {t('pageBlocks.sectionWritingLearning')}
        </Button>
        {pageTemplates.map((template) => {
          const blocks = templateBlocks(template, {
            title,
            summary,
            form,
            text: forContent,
            locale,
          });
          return (
            <Button
              key={template}
              type="button"
              disabled={remaining < countBlocks(blocks)}
              onClick={() => insert(blocks)}
            >
              <Icon name="layout" size={18} /> {t('pageBlocks.tpl.' + template)}
            </Button>
          );
        })}
        {form && (
          <Button
            type="button"
            disabled={remaining < 1}
            onClick={() =>
              insert([createBlock('form', { form_key: form.key, form_version: form.version })])
            }
          >
            <Icon name="page" size={18} /> {t('pageBlocks.form')} · <bdi>{form.title}</bdi>
          </Button>
        )}
      </div>
      {(['section', 'template'] as const).map((target) => {
        const entries = recipes.filter((recipe) => recipe.target === target);
        if (!entries.length) {
          return null;
        }
        const heading = t(
          target === 'section' ? 'meridian.blocks.sections' : 'meridian.blocks.templates',
        );
        return (
          <section key={target} aria-label={heading}>
            <h3>{heading}</h3>
            <div className="block-section-options">
              {entries.map((recipe) => (
                <Button
                  key={recipe.key}
                  type="button"
                  title={recipe.description}
                  disabled={remaining < countBlocks(recipe.blocks)}
                  onClick={() => insert(copyBlocks(recipe.blocks))}
                >
                  <Icon name="layout" size={18} /> {recipe.title}
                </Button>
              ))}
            </div>
          </section>
        );
      })}
    </details>
  );
}
