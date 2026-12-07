import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { confirmAction } from './smoke-dialog.mjs';

export async function smokeOwner({ context, origin, root, locale, t }) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const button = (k) => page.getByRole('button', { name: t(k), exact: true });
  const label = (k) => page.getByLabel(t(k), { exact: true });
  const slug = 'editor-' + locale;
  try {
    await page.goto(origin + '/' + locale + '/admin/new');
    await page.getByRole('tab', { name: t('owner.details'), exact: true }).click();
    await label('owner.title').fill('Owner editor ' + locale);
    assert.match(await page.locator('.editor-slug').innerText(), /owner-editor-/);
    // Switching kinds must not retain invisible collection-only fields.
    await label('owner.kind').selectOption('lesson');
    await label('owner.collectionKey').fill('discarded-collection');
    await label('owner.kind').selectOption('article');
    await page.getByRole('tab', { name: t('owner.write'), exact: true }).click();
    await label('owner.markdown').fill('First paragraph');
    await label('owner.markdown').evaluate((el) => {
      el.focus();
      el.setSelectionRange(0, 5);
    });
    await page.getByRole('tab', { name: t('owner.preview'), exact: true }).click();
    await page.getByRole('tab', { name: t('owner.write'), exact: true }).click();
    await button('toolbar.bold').click();
    assert.equal(await label('owner.markdown').inputValue(), '**First** paragraph');
    await page.getByRole('tab', { name: t('owner.details'), exact: true }).click();
    await button('editor.editPermalink').click();
    await label('owner.slug').fill(slug);
    await button('editor.permalinkDone').click();
    await button('owner.save').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.saved') })
      .waitFor();
    await page.waitForURL(/\/admin\/editor\/key-[0-9a-f-]{36}\//);
    const key = new URL(page.url()).pathname.split('/').at(-2);
    await button('owner.publish').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.publishDone') })
      .waitFor();
    assert.equal(await button('editor.editPermalink').count(), 0);
    await page.getByRole('tab', { name: t('owner.write'), exact: true }).click();
    await label('owner.markdown').fill('Unsaved paragraph');
    const { csrf } = await (await context.request.get(origin + '/api/v1/session')).json();
    const draft = await (
      await context.request.get(origin + `/api/v1/content/${key}/${locale}`)
    ).json();
    const competing = await context.request.put(origin + `/api/v1/content/${key}/${locale}`, {
      headers: { Origin: origin, 'X-CSRF-Token': csrf },
      data: {
        expected_version: draft.version,
        kind: 'article',
        source_locale: locale,
        slug,
        title: 'Concurrent edit',
        markdown: 'Concurrent body',
      },
    });
    assert.equal(competing.status(), 200, await competing.text());
    await button('owner.save').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('config.conflict') })
      .waitFor();
    assert.equal(await label('owner.markdown').inputValue(), 'Unsaved paragraph');
    const live = await (
      await context.request.get(origin + `/api/v1/public/content/${locale}/${slug}`)
    ).json();
    assert.equal(live.markdown, '**First** paragraph');
    const download = page.waitForEvent('download');
    await button('owner.exportDraft').click();
    assert.equal((await download).suggestedFilename(), key + '-' + locale + '.json');
    await confirmAction(page, t('owner.confirmDiscard'), () => button('config.reload').click());
    await page.waitForFunction(
      () => document.querySelector('.owner-markdown')?.value === 'Concurrent body',
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const destination of [
      'posts',
      'themes',
      'menus',
      'collections',
      'taxonomy',
      'media',
      'settings',
      'profile',
      'labels',
      'security',
      'transfer',
      'plugins',
    ]) {
      await page.goto(origin + `/${locale}/admin/${destination}`);
      await page.getByRole('navigation', { name: t('config.owner'), exact: true }).waitFor();
      await page.getByRole('heading', { level: 1 }).first().waitFor();
      for (const route of ['themes', 'menus', 'security', 'layout']) {
        assert.equal(
          await page.locator(`.owner-navigation a[href="/${locale}/admin/${route}"]`).count(),
          1,
        );
      }
      assert.equal(
        await page
          .locator('.workspace-navigation .owner-navigation [aria-current="page"]')
          .getAttribute('href'),
        `/${locale}/admin/${destination}`,
      );
      assert.equal(
        await page.locator('.workspace-actions').locator('> *').last().textContent(),
        t('auth.signout'),
      );
      assert.equal(await page.locator('.workspace-actions a').getAttribute('href'), '/' + locale);
      const languageMenu = page.locator('.config-language button');
      await languageMenu.click();
      assert.deepEqual(
        (
          await page
            .locator('#config-language-menu a')
            .evaluateAll((links) => links.map((link) => link.lang))
        ).sort(),
        ['ar', 'en', 'es', 'fr'],
      );
      await page.keyboard.press('Escape');
      assert.equal(await languageMenu.evaluate((n) => n === document.activeElement), true);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.evaluate(() => document.fonts.ready);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          `workspace overflow: ${locale}/${destination}/${width}`,
        );
        if (destination === 'posts' || destination === 'labels') {
          const search = page.locator('.workspace-search-input').first();
          const boxes = await search.evaluate((node) => {
            const icon = node.querySelector('svg').getBoundingClientRect();
            const input = node.querySelector('input').getBoundingClientRect();
            return {
              gap: Math.max(input.left - icon.right, icon.left - input.right),
              vertical: Math.abs((icon.top + icon.bottom - input.top - input.bottom) / 2),
            };
          });
          assert.ok(
            boxes.gap >= 4 && boxes.vertical <= 1,
            `search overlap: ${destination}/${locale}/${width}`,
          );
        }
        if (destination === 'settings' || destination === 'profile') {
          const layout = await page.locator('.config-editor-layout').evaluate((node) => {
            const controls = node.querySelector('.config-edit-controls').getBoundingClientRect();
            const preview = node.querySelector('.config-live-preview').getBoundingClientRect();
            return {
              columns: getComputedStyle(node).gridTemplateColumns.split(' ').length,
              aligned: Math.abs(controls.top - preview.top),
              stacked: preview.top >= controls.bottom,
            };
          });
          assert.equal(layout.columns, width > 1000 ? 2 : 1);
          assert.ok(width > 1000 ? layout.aligned <= 2 : layout.stacked);
        }
        if (destination === 'settings') {
          assert.equal(await page.locator('.config-colour-field').count(), 2);
          for (const field of await page.locator('.config-colour-field').all()) {
            assert.equal(await field.locator('.vb-swatches button').count(), 5);
          }
        }
        if (destination === 'settings' || destination === 'profile') {
          const gaps = await page.locator('.config-media').evaluateAll((fields) =>
            fields.map((field) => {
              const drop = field.querySelector('.vb-file-drop').getBoundingClientRect();
              const existing = field.querySelector(':scope > button').getBoundingClientRect();
              return existing.top - drop.bottom;
            }),
          );
          assert.ok(
            gaps.every((gap) => gap >= 12),
            'image upload/existing-image spacing',
          );
          const historyGap = await page
            .locator('.config-history-panel')
            .evaluate(
              (panel) =>
                panel.querySelector('button').getBoundingClientRect().top -
                panel.querySelector('h2').getBoundingClientRect().bottom,
            );
          assert.ok(historyGap >= 16, 'history heading spacing');
        }
        if (destination === 'media') {
          assert.equal(
            await page.getByRole('button', { name: t('upload.chooseImage'), exact: true }).count(),
            1,
          );
          assert.equal(
            await page.getByRole('button', { name: t('upload.chooseVideo'), exact: true }).count(),
            1,
          );
        }
        await page.screenshot({
          path: resolve(
            root,
            `frontend/test-results/workspace-${locale}-${destination}-${width}.png`,
          ),
          fullPage: true,
        });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(origin + `/${locale}/admin/editor/${key}/${locale}`);
    await label('owner.markdown').waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await page.screenshot({
      path: resolve(root, `frontend/test-results/owner-${locale}.png`),
      fullPage: true,
    });
    // Metadata moves to the sidebar without replacing the mounted working draft.
    const editorText = await label('owner.markdown').inputValue();
    await page.getByRole('tab', { name: t('owner.details'), exact: true }).click();
    await label('owner.kind').waitFor();
    await page.setViewportSize({ width: 1280, height: 900 });
    await label('owner.markdown').waitFor();
    assert.equal(await label('owner.markdown').inputValue(), editorText);
    assert.equal(await page.getByRole('tab', { name: t('owner.details'), exact: true }).count(), 0);
    const layout = await page.locator('.editor-layout').evaluate((el) => {
      const paper = el.querySelector('.vb-paper').getBoundingClientRect();
      const sidebar = el.querySelector('.editor-sidebar').getBoundingClientRect();
      return { separate: paper.right <= sidebar.left || sidebar.right <= paper.left };
    });
    assert.equal(layout.separate, true);
    // Cover, search and sharing sit under the text; the sidebar holds settings.
    assert.ok(
      (await page.locator('.editor-writing-column .editor-cards > .editor-card').count()) >= 3,
    );
    assert.equal(await page.locator('.editor-sidebar .editor-card').count(), 0);
    await page.screenshot({
      path: resolve(root, `frontend/test-results/editor-${locale}-desktop.png`),
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await label('owner.markdown').inputValue(), editorText);
    // Build and privately grade all three question types through the real API.
    await page.getByRole('tab', { name: t('owner.quiz'), exact: true }).click();
    await page.getByRole('switch', { name: t('builder.addQuiz'), exact: true }).check();
    assert.equal(await button('owner.save').isDisabled(), true);
    for (let i = 0; i < 3; i++) {
      if (i > 0) {
        await page
          .getByRole('button', {
            name: '+ ' + t('builder.' + ['single', 'multi', 'bool'][i]),
            exact: true,
          })
          .click();
      }
      const questions = page.locator('#panel-quiz fieldset');
      const q = questions.nth(i);
      await q
        .getByLabel(t('builder.type'), { exact: true })
        .selectOption(['single', 'multi', 'bool'][i]);
      await q.getByLabel(t('builder.prompt'), { exact: true }).fill('Private question ' + i);
      if (i < 2) {
        await q.getByLabel(t('builder.option', { n: 1 }), { exact: true }).fill('Answer A ' + i);
        await q.getByLabel(t('builder.option', { n: 2 }), { exact: true }).fill('Answer B ' + i);
      }
      await q.getByLabel(t('builder.correct'), { exact: true }).first().check();
      if (i === 1) {
        await q.getByLabel(t('builder.correct'), { exact: true }).nth(1).check();
      }
      await q
        .getByLabel(t('builder.explanation'), { exact: true })
        .fill('Private explanation ' + i);
    }
    await button('owner.save').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.saved') })
      .waitFor();
    const saved = await (
      await context.request.get(origin + `/api/v1/content/${key}/${locale}`)
    ).json();
    assert.equal(saved.revision.quiz.questions.length, 3);
    await button('builder.preview').click();
    const player = page.locator('.vb-quiz');
    await player.getByRole('radio').first().check();
    for (const checkbox of await player.getByRole('checkbox').all()) {
      await checkbox.check();
    }
    await player.getByRole('radio').nth(2).check();
    await player.getByRole('button', { name: t('quiz.check'), exact: true }).click();
    await player.getByText('Private explanation 0', { exact: true }).waitFor();
    const learning = await (await context.request.get(origin + '/api/v1/learning/progress')).json();
    assert.equal(learning.active, false);
    const source = await (
      await context.request.get(origin + `/api/v1/public/content/${locale}/${slug}`)
    ).text();
    assert.equal(source.includes('Private question'), false);
    assert.equal(source.includes('correct'), false);
    await button('builder.review').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('builder.reviewed') })
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
    await page.screenshot({
      path: resolve(root, `frontend/test-results/quiz-${locale}.png`),
      fullPage: true,
    });
    // Upload and insert a stable media reference from the editor.
    await page.getByRole('tab', { name: t('owner.media'), exact: true }).click();
    await label('owner.upload').setInputFiles(
      resolve(root, 'backend/internal/media/testdata/poster.png'),
    );
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.uploaded') })
      .waitFor();
    await label('owner.mediaText').fill('Owner upload');
    await button('owner.insert').click();
    assert.match(
      await label('owner.markdown').inputValue(),
      /!\[Owner upload\]\(\/media\/[a-f0-9]{32}\)/,
    );
    await button('owner.save').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.saved') })
      .waitFor();
    if (locale === 'en') {
      await button('owner.publish').click();
      await page
        .getByRole('status')
        .filter({ hasText: t('owner.publishDone') })
        .waitFor();
      const current = await (
        await context.request.get(origin + `/api/v1/content/${key}/en`)
      ).json();
      const request = async (method, path, data, status = 200) => {
        const result = await context.request.fetch(origin + '/api/v1' + path, {
          method,
          headers: { Origin: origin, 'X-CSRF-Token': csrf },
          data,
        });
        assert.equal(result.status(), status, await result.text());
        return result.json();
      };
      await request(
        'PUT',
        `/content/${key}/ar`,
        {
          expected_version: 0,
          kind: 'article',
          source_locale: 'en',
          slug: key + '-arabic',
          title: 'Arabic quiz translation',
          markdown: 'Translated body',
          source_revision_id: current.revision.revision_id,
          quiz: current.revision.quiz,
        },
        201,
      );
      const updated = await request('PUT', `/content/${key}/en`, {
        expected_version: current.version,
        kind: 'article',
        source_locale: 'en',
        slug,
        title: current.revision.title,
        markdown: current.revision.markdown,
        quiz: { ...current.revision.quiz, assessment_id: undefined, pass_mark: 2 },
      });
      await request('POST', `/content/${key}/en/publish`, {
        expected_version: updated.version,
        revision_id: updated.revision_id,
      });
      await page.goto(origin + `/en/admin/editor/${key}/ar`);
      await page.getByRole('tab', { name: t('owner.quiz'), exact: true }).click();
      assert.equal(await label('builder.passMark').inputValue(), '1');
      assert.equal(await label('builder.passMark').isDisabled(), true);
      await confirmAction(page, t('builder.refreshConfirm'), () =>
        button('builder.refreshSource').click(),
      );
      await page
        .getByRole('status')
        .filter({ hasText: t('builder.sourceLoaded') })
        .waitFor();
      assert.equal(await label('builder.passMark').inputValue(), '2');
      await button('owner.save').click();
      await page
        .getByRole('status')
        .filter({ hasText: t('owner.saved') })
        .waitFor();
      await button('owner.review').click();
      await page
        .getByRole('status')
        .filter({ hasText: t('owner.reviewDone') })
        .waitFor();
      await button('owner.publish').click();
      await page
        .getByRole('status')
        .filter({ hasText: t('owner.publishDone') })
        .waitFor();
    }

    // Create localized taxonomy and collection metadata through owner forms.
    await page.goto(origin + `/${locale}/admin/taxonomy`);
    await label('owner.label').fill('Owner term');
    assert.equal(await label('owner.slug').inputValue(), 'owner-term');
    await label('owner.slug').fill('owner-term-' + locale);
    await button('owner.saveTerm').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.termSaved') })
      .waitFor();
    await page.goto(origin + `/${locale}/admin/collections`);
    await label('owner.title').fill('Owner course');
    assert.equal(await label('owner.slug').inputValue(), 'owner-course');
    await label('owner.slug').fill('owner-course-' + locale);
    await button('collection.save').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('collection.saved') })
      .waitFor();
    await button('owner.new').click();
    assert.equal(
      await page
        .getByRole('status')
        .filter({ hasText: t('collection.saved') })
        .count(),
      0,
    );
    assert.equal(await label('owner.slug').inputValue(), '');
    // Explicit learning interaction only; reset preserves the owner session.
    assert.equal(
      (await context.cookies()).some((c) => c.name === '__Host-learning'),
      false,
    );
    const created = await context.request.post(origin + '/api/v1/learning/session', {
      headers: { Origin: origin, 'X-Blog-Request': '1' },
    });
    assert.equal(created.status(), 200, await created.text());
    const identity = await created.json();
    await page.goto(origin + `/${locale}/learn`);
    await confirmAction(page, t('progress.confirm'), () => button('progress.reset').click());
    await page
      .getByRole('button', { name: t('progress.reset'), exact: true })
      .waitFor({ state: 'hidden' });
    assert.equal(
      (await (await context.request.get(origin + '/api/v1/session')).json()).state,
      'owner',
    );
    assert.equal(
      (
        await context.request.delete(origin + '/api/v1/learning/progress', {
          headers: { Origin: origin, 'X-CSRF-Token': identity.csrf },
        })
      ).status(),
      403,
    );

    // Bulk publication uses the saved revisions, then unpublishes without deleting them.
    const batchPrefix = 'bulk-ui-' + locale;
    for (const suffix of ['one', 'two']) {
      const bulkKey = batchPrefix + '-' + suffix;
      const created = await context.request.put(origin + `/api/v1/content/${bulkKey}/${locale}`, {
        headers: { Origin: origin, 'X-CSRF-Token': csrf },
        data: {
          expected_version: 0,
          kind: 'article',
          source_locale: locale,
          slug: bulkKey,
          title: bulkKey,
          markdown: 'Bulk publication fixture',
        },
      });
      assert.equal(created.status(), 201, await created.text());
    }
    await page.goto(origin + `/${locale}/admin/posts?kind=article&q=${batchPrefix}`);
    await page.locator('.owner-list li').first().waitFor();
    assert.equal(await page.locator('.owner-list li').count(), 2);
    await button('bulk.selectAll').click();
    await page.getByText(t('bulk.selected', { n: 2 }), { exact: true }).waitFor();
    await button('bulk.apply').click();
    await button('bulk.confirmApply').click();
    await page.getByText(t('bulk.result', { changed: 2, unchanged: 0 }), { exact: true }).waitFor();
    for (const suffix of ['one', 'two']) {
      assert.equal(
        (
          await context.request.get(
            origin + `/api/v1/public/content/${locale}/${batchPrefix}-${suffix}`,
          )
        ).status(),
        200,
      );
    }
    await button('bulk.selectAll').click();
    await page.getByLabel(t('bulk.status'), { exact: true }).selectOption('unpublish');
    await button('bulk.apply').click();
    await button('bulk.confirmApply').click();
    await page.getByText(t('bulk.result', { changed: 2, unchanged: 0 }), { exact: true }).waitFor();
    for (const suffix of ['one', 'two']) {
      const bulkKey = batchPrefix + '-' + suffix;
      assert.equal(
        (
          await context.request.get(origin + `/api/v1/public/content/${locale}/${bulkKey}`)
        ).status(),
        404,
      );
      const kept = await (
        await context.request.get(origin + `/api/v1/content/${bulkKey}/${locale}`)
      ).json();
      assert.equal(kept.revision.markdown, 'Bulk publication fixture');
    }
    // Convert an already published imported-style article without replacing its revision.
    const conversionKey = batchPrefix + '-one';
    const conversionPath = 'conversion-course-' + locale;
    const conversionHeaders = { Origin: origin, 'X-CSRF-Token': csrf };
    const createdPath = await context.request.put(
      origin + '/api/v1/collections/' + conversionPath + '/' + locale,
      {
        headers: conversionHeaders,
        data: {
          expected_version: 0,
          kind: 'learning',
          slug: conversionPath,
          title: 'Conversion path',
          summary: '',
          visible: true,
        },
      },
    );
    assert.equal(createdPath.ok(), true, await createdPath.text());
    const beforeConversion = await (
      await context.request.get(origin + '/api/v1/content/' + conversionKey + '/' + locale)
    ).json();
    const publication = await context.request.post(
      origin + '/api/v1/content/' + conversionKey + '/' + locale + '/publish',
      {
        headers: conversionHeaders,
        data: {
          expected_version: beforeConversion.version,
          revision_id: beforeConversion.revision.revision_id,
        },
      },
    );
    assert.equal(publication.ok(), true, await publication.text());
    await page.goto(origin + '/' + locale + '/admin/editor/' + conversionKey + '/' + locale);
    await page.getByRole('tab', { name: t('owner.details'), exact: true }).click();
    await page.getByLabel(t('owner.kind'), { exact: true }).selectOption('lesson');
    await page.getByLabel(t('owner.collectionKey'), { exact: true }).fill(conversionPath);
    await page.getByRole('option').filter({ hasText: conversionPath }).click();
    await confirmAction(page, t('conversion.confirm', { kind: t('owner.lesson') }), () =>
      button('owner.save').click(),
    );
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.saved') })
      .waitFor();
    const afterConversion = await (
      await context.request.get(origin + '/api/v1/content/' + conversionKey + '/' + locale)
    ).json();
    assert.equal(afterConversion.kind, 'lesson');
    assert.notEqual(afterConversion.revision.revision_id, beforeConversion.revision.revision_id);
    assert.equal(afterConversion.published_revision_id, beforeConversion.revision.revision_id);
    assert.equal(afterConversion.revision.markdown, beforeConversion.revision.markdown);
    assert.equal(afterConversion.collection_key, conversionPath);
    assert.equal(await label('owner.collectionKey').inputValue(), conversionPath);
    assert.equal(await label('owner.collectionKey').isDisabled(), true);
    await confirmAction(
      page,
      t('progress.planImpact', { path: conversionPath, lessons: conversionKey }),
      () => button('progress.publishPlan').click(),
    );
    await page
      .getByRole('status')
      .filter({ hasText: t('editor.lessonPublished') })
      .waitFor();
    const publicPaths = await (
      await context.request.get(
        origin + '/api/v1/public/collections?locale=' + locale + '&kind=learning&limit=20',
      )
    ).json();
    assert.equal(
      publicPaths.items.some((item) => item.key === conversionPath),
      true,
    );

    // Two published articles can be added to a new learning path without separate plan steps.
    const simplePath = 'simple-course-' + locale;
    for (const suffix of ['one', 'two']) {
      const articleKey = simplePath + '-' + suffix;
      const saved = await context.request.put(
        origin + '/api/v1/content/' + articleKey + '/' + locale,
        {
          headers: conversionHeaders,
          data: {
            expected_version: 0,
            kind: 'article',
            source_locale: locale,
            slug: articleKey,
            title: 'Simple article ' + suffix,
            markdown: 'Published fixture',
          },
        },
      );
      assert.equal(saved.ok(), true, await saved.text());
      const revision = await saved.json();
      const published = await context.request.post(
        origin + '/api/v1/content/' + articleKey + '/' + locale + '/publish',
        {
          headers: conversionHeaders,
          data: { expected_version: revision.version, revision_id: revision.revision_id },
        },
      );
      assert.equal(published.ok(), true, await published.text());
    }
    await page.goto(origin + '/' + locale + '/admin/collections');
    await label('owner.title').fill('Simple path');
    await label('owner.slug').fill(simplePath);
    for (const suffix of ['one', 'two']) {
      await label('collection.addContent').fill(simplePath + '-' + suffix);
      await page
        .getByRole('option')
        .filter({ hasText: simplePath + '-' + suffix })
        .click();
      await button('owner.add').click();
    }
    await confirmAction(page, t('collection.confirm'), () => button('collection.save').click());
    await page
      .getByRole('status')
      .filter({ hasText: t('collection.saved') })
      .waitFor();
    assert.equal(await button('owner.generateKey').count(), 0);
    const simplePublic = await (
      await context.request.get(origin + '/api/v1/public/collections/' + locale + '/' + simplePath)
    ).json();
    assert.equal(simplePublic.published_count, 2);

    // Publish a new long article directly, then publish unsaved edits without a separate Save.
    const longKey = 'long-editor-' + locale;
    const longMarkdown =
      Array.from({ length: 600 }, (_, i) => 'Paragraph ' + i + ' ' + 'longword'.repeat(20)).join(
        '\n\n',
      ) +
      '\n\n' +
      'x'.repeat(4000);
    await page.goto(origin + '/' + locale + '/admin/new');
    await page.getByRole('tab', { name: t('owner.details'), exact: true }).click();
    await button('editor.editPermalink').click();
    await label('owner.slug').fill(longKey);
    await button('editor.permalinkDone').click();
    await label('owner.title').fill('Averylongtitle'.repeat(15).slice(0, 200));
    await page.getByRole('tab', { name: t('owner.write'), exact: true }).click();
    await label('owner.markdown').fill(longMarkdown);
    const longLayout = await label('owner.markdown').evaluate((el) => ({
      height: el.getBoundingClientRect().height,
      scroll: el.scrollHeight,
      client: el.clientHeight,
      right: el.getBoundingClientRect().right,
      paperRight: el.closest('.editor-paper').getBoundingClientRect().right,
      viewport: innerHeight,
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: innerWidth,
    }));
    assert.ok(
      longLayout.scroll > longLayout.client,
      'long Markdown must scroll inside the text area',
    );
    assert.ok(
      longLayout.height <= Math.max(320, longLayout.viewport * 0.75) + 1,
      'text area must remain bounded',
    );
    assert.ok(longLayout.right <= longLayout.paperRight + 1, 'text area must fit its paper');
    assert.ok(
      longLayout.pageWidth <= longLayout.viewportWidth + 1,
      'editor must not overflow the page',
    );
    await button('editor.savePublish').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.publishDone') })
      .waitFor();
    const publishedLong = await (
      await context.request.get(origin + '/api/v1/public/content/' + locale + '/' + longKey)
    ).json();
    assert.equal(publishedLong.markdown, longMarkdown);
    await label('owner.markdown').fill(longMarkdown + '\n\nLatest edit');
    await button('editor.savePublish').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.publishDone') })
      .waitFor();
    const updatedLong = await (
      await context.request.get(origin + '/api/v1/public/content/' + locale + '/' + longKey)
    ).json();
    assert.equal(updatedLong.markdown, longMarkdown + '\n\nLatest edit');
    await page.goto(origin + '/' + locale + '/admin/posts?q=Averylongtitle');
    await page.locator('.owner-post-title a').waitFor();
    const titleBounds = await page
      .locator('.owner-post-title')
      .first()
      .evaluate((el) => ({
        right: el.getBoundingClientRect().right,
        parentRight: el.closest('li').getBoundingClientRect().right,
        scroll: document.documentElement.scrollWidth,
        width: innerWidth,
      }));
    assert.ok(
      titleBounds.right <= titleBounds.parentRight + 1 &&
        titleBounds.scroll <= titleBounds.width + 1,
      'long content titles must stay within the list',
    );
    const settingsPath = `/${locale}/admin/settings`;
    const postsPath = `/${locale}/admin/posts`;
    await page.goto(origin + settingsPath);
    const fileStyle = () =>
      page
        .locator('.config-media .vb-file-drop button')
        .first()
        .evaluate((button) => {
          const { backgroundColor, borderRadius, color } = getComputedStyle(button);
          return { backgroundColor, borderRadius, color };
        });
    const classicFileStyle = await fileStyle();
    const menu = page.locator('.workspace-menu-trigger');
    const section = async (name) => {
      if ((await menu.isVisible()) && (await menu.getAttribute('aria-expanded')) !== 'true') {
        await menu.click();
      }
      await page.locator(`.owner-navigation a[href="/${locale}/admin/${name}"]`).click();
    };
    const themePicker = page.locator('.owner-appearance select');
    await section('layout');
    await themePicker.selectOption('slate');
    await section('settings');
    assert.deepEqual(await fileStyle(), classicFileStyle);
    assert.equal(await themePicker.count(), 0);
    assert.equal(await page.locator('[data-config-path="public_theme"]').count(), 0);
    assert.equal(await page.locator('[data-config-path^="menu_icons."]').count(), 0);

    await section('themes');
    assert.equal(await themePicker.count(), 0);
    await page.locator('select[data-config-path="public_theme"]').waitFor();
    await page.setViewportSize({ width: 1280, height: 900 });
    const themeControls = await page.locator('.config-theme-picker').evaluate((picker) => {
      const select = picker.querySelector('select').getBoundingClientRect();
      const preview = picker.querySelector('a').getBoundingClientRect();
      const rtl = getComputedStyle(picker).direction === 'rtl';
      return {
        gap: rtl ? select.left - preview.right : preview.left - select.right,
        bottomDifference: Math.abs(preview.bottom - select.bottom),
      };
    });
    assert.ok(themeControls.gap >= 0 && themeControls.bottomDifference <= 1);
    assert.equal(await page.locator('[data-config-path^="menu_icons."]').count(), 0);
    // Theme code is read only, numbered and searchable.
    await page
      .getByRole('button', {
        name: t('themeSource.inspectNamed', { theme: t('publicTheme.folio') }),
      })
      .click();
    const sourcePanel = page.locator('#theme-source');
    await sourcePanel.locator('.theme-source-gutter li').first().waitFor();
    assert.equal(await sourcePanel.locator('textarea, [contenteditable="true"]').count(), 0);
    await sourcePanel.getByPlaceholder(t('themeSource.find')).fill('main');
    await sourcePanel.locator('mark').waitFor();
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'theme code viewer overflow',
    );
    await sourcePanel.screenshot({
      path: resolve(root, `frontend/test-results/theme-source-${locale}.png`),
    });
    await sourcePanel.getByRole('button', { name: t('themeSource.close'), exact: true }).click();
    await section('menus');
    await page.locator('[data-config-path^="menu_icons."]').first().waitFor();
    // Each menu shows a compact structure, the selected item's settings and a preview.
    assert.ok((await page.locator('.config-menu-row').count()) >= 2);
    assert.equal(await page.locator('.config-menu-row[data-selected]').count(), 2);
    assert.equal(await page.locator('.config-menu-preview nav').count(), 2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({
      path: resolve(root, `frontend/test-results/menus-${locale}.png`),
      fullPage: true,
    });
    assert.equal(await themePicker.count(), 0);
    assert.equal(await page.locator('select[data-config-path="public_theme"]').count(), 0);
    await section('settings');
    await page.locator('.config-media .vb-file-drop button').first().waitFor();
    // The section index lists every settings section and jumps to it.
    const index = page.locator('.config-section-index a');
    assert.equal(await index.count(), 5);
    await index.nth(3).click();
    assert.equal(await index.nth(3).getAttribute('aria-current'), 'true');
    await page
      .locator('#settings-history .config-history, #settings-history button')
      .first()
      .waitFor();
    const metrics = () =>
      page.locator('.owner-workspace[data-admin-theme="slate"]').evaluate((shell) => {
        const workspace = shell.getBoundingClientRect();
        const rail = shell.querySelector('.workspace-navigation').getBoundingClientRect();
        const header = shell.querySelector('.workspace-header').getBoundingClientRect();
        const content = shell.querySelector('.workspace-content').getBoundingClientRect();
        const save = shell.querySelector('.config-save')?.getBoundingClientRect();
        return {
          document: performance.timeOrigin,
          viewportHeight: innerHeight,
          viewportWidth: document.documentElement.clientWidth,
          overflow: document.documentElement.scrollWidth - innerWidth,
          rail: { x: rail.x, top: rail.top, width: rail.width, bottom: rail.bottom },
          headerWidth: header.width,
          content: { x: content.x, width: content.width },
          save: save && { left: save.left, right: save.right },
          railStartOffset:
            shell.dir === 'rtl' ? workspace.right - rail.right : rail.left - workspace.left,
          direction: shell.dir,
        };
      });
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const settings = await metrics();
      assert.ok(settings.overflow <= 1, `Slate settings overflow at ${width}`);
      assert.ok(settings.save.left >= 0 && settings.save.right <= settings.viewportWidth + 1);
      if (width === 1280) {
        assert.equal(settings.rail.top, 0);
        assert.equal(settings.rail.width, 248);
        assert.equal(settings.rail.bottom, settings.viewportHeight);
        assert.ok(Math.abs(settings.railStartOffset) <= 1, 'Slate rail follows inline start');
        assert.ok(
          settings.direction === 'rtl'
            ? settings.save.right <= settings.rail.x
            : settings.save.left >= settings.rail.x + settings.rail.width,
          'Slate save bar must stay clear of the sidebar',
        );
      }
      await section('posts');
      await page.waitForURL(origin + postsPath);
      await page.locator(`.owner-navigation a[href="${postsPath}"][aria-current="page"]`).waitFor({
        state: 'attached',
      });
      const posts = await metrics();
      assert.equal(posts.document, settings.document, 'admin navigation reloaded the document');
      assert.deepEqual(posts.content, settings.content, 'admin navigation shifted the workspace');
      assert.equal(posts.headerWidth, settings.headerWidth);
      assert.ok(posts.overflow <= 1, `Slate posts overflow at ${width}`);
      const item = page.locator('.owner-post-list input[type="checkbox"]').first();
      await item.check();
      const review = button('bulk.apply');
      await review.focus();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: t('bulk.confirm'), exact: true });
      await dialog.waitFor();
      assert.ok(await dialog.evaluate((node) => node.contains(document.activeElement)));
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      assert.ok(await review.evaluate((node) => node === document.activeElement));
      await item.uncheck();
      await section('settings');
      await page.locator('.config-media .vb-file-drop button').first().waitFor();
    }
    // Product editor: create, add a variant, publish and render the Markdown description.
    {
      const headers = {
        Origin: origin,
        'X-CSRF-Token': (await (await context.request.get(origin + '/api/v1/session')).json()).csrf,
      };
      const storeSettings = async (enabled) => {
        const current = await (
          await context.request.get(origin + '/api/v1/owner/store?locale=' + locale)
        ).json();
        const saved = await context.request.put(origin + '/api/v1/owner/store/settings', {
          headers,
          data: { version: current.settings.version, enabled, currency: current.settings.currency },
        });
        assert.equal(saved.status(), 200);
      };
      await storeSettings(true);
      await page.setViewportSize({ width: 1280, height: 900 });
      const productKey = 'smoke-print-' + locale;
      await page.goto(origin + `/${locale}/admin/store/new?language=${locale}`);
      await label('owner.title').fill('Smoke print');
      await label('store.productKey').fill(productKey);
      await label('store.description').fill('**Signed** print\n\n- A3\n- ~~A2~~');
      await button('owner.save').click();
      await page.waitForURL(origin + `/${locale}/admin/store/products/${productKey}/${locale}`);
      await button('store.newVariant').click();
      await label('store.variantLabel').fill('A3');
      await label('store.sku').fill('SMOKE-' + locale);
      await page.locator('.product-variant input[inputmode="decimal"]').fill('12.50');
      await button('store.saveVariant').click();
      await page.locator('.product-variant input[readonly]').waitFor();
      await button('owner.publish').click();
      await page
        .locator('.editor-publish-card .workspace-status')
        .filter({ hasText: t('owner.published') })
        .waitFor();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({
        path: resolve(root, `frontend/test-results/product-editor-${locale}.png`),
        fullPage: true,
      });
      await page.goto(origin + `/${locale}/store/smoke-print`);
      const description = page.locator('.public-store-description');
      assert.equal(await description.locator('strong').innerText(), 'Signed');
      assert.equal(await description.locator('del').innerText(), 'A2');
      await storeSettings(false);
      await page.goto(origin + `/${locale}/admin/settings`);
    }
    await section('dashboard');
    await page.setViewportSize({ width: 1280, height: 900 });
    const pluginWidget = page.locator('[data-widget="plugins"]');
    await pluginWidget.waitFor();
    await page.screenshot({
      path: resolve(root, `frontend/test-results/theme-slate-${locale}-1280.png`),
    });
    // Meridian has its own frame and its own Appearance panel; both name the button
    // after the colour mode, so find it by its place in the header.
    const pick = async (value) => {
      const meridian =
        (await page.locator('.owner-workspace').getAttribute('data-admin-theme')) === 'meridian';
      const appearance = page.locator(
        meridian ? '.m-appearance-btn' : '.owner-appearance-menu > button',
      );
      if ((await appearance.getAttribute('aria-expanded')) !== 'true') {
        await appearance.click();
      }
      if (!meridian) {
        // Choosing Meridian replaces this menu with Meridian's own panel, so click
        // rather than check: the radio is gone before it could be read back.
        await page.locator(`.owner-appearance-popover input[value="${value}"]`).click();
      } else if (['light', 'dark', 'system'].includes(value)) {
        await page.locator(`.m-appearance-pop [data-mode="${value}"]`).click();
      } else {
        await page.locator(`.m-appearance-pop [data-theme-pick="${value}"]`).click();
      }
    };
    const savedMode = await page.evaluate(() => localStorage.getItem('theme') || 'system');
    await pick('meridian');
    await page
      .locator('.owner-workspace[data-admin-theme="meridian"][data-admin-layout="rail"]')
      .waitFor();
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const meridian = await page.locator('.owner-workspace').evaluate((shell) => {
        const rail = shell.querySelector('.m-side').getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth - innerWidth,
          rail: { top: rail.top, width: rail.width },
          active: getComputedStyle(shell.querySelector('.owner-navigation [aria-current="page"]'))
            .backgroundColor,
        };
      });
      assert.ok(meridian.overflow <= 1, `Meridian dashboard overflow at ${width}`);
      if (width === 1280) {
        assert.equal(meridian.rail.top, 0);
        assert.equal(meridian.rail.width, 256);
      }
    }
    await pick('dark');
    await page.locator('.owner-workspace[data-admin-color-mode="dark"]').waitFor();
    await page.keyboard.press('Escape');
    await page.screenshot({
      path: resolve(root, `frontend/test-results/theme-meridian-dark-${locale}-1280.png`),
    });
    await pick('light');
    await page.keyboard.press('Escape');
    await page.screenshot({
      path: resolve(root, `frontend/test-results/theme-meridian-${locale}-1280.png`),
    });
    await pick(savedMode);
    await pick('slate');
    await page.keyboard.press('Escape');
    await page.locator('.owner-workspace[data-admin-theme="slate"]').waitFor();
    await pluginWidget.getByRole('link', { name: t('plugins.manage'), exact: true }).click();
    const workflows = page.getByRole('region', { name: t('plugins.builtinWorkflows') });
    const forms = workflows.getByRole('listitem').filter({ hasText: t('owner.forms') });
    await forms.waitFor();
    await page.screenshot({
      path: resolve(root, `frontend/test-results/plugins-slate-${locale}-1280.png`),
    });
    await forms.getByRole('link', { name: t('plugins.deliveries'), exact: true }).click();
    await page.waitForURL((url) => url.searchParams.get('plugin') === 'forms');
    await page.waitForFunction(
      () => document.querySelector('#plugin-deliveries select')?.value === 'forms',
    );
    const subscriber = label('plugins.deliveries.subscriber');
    assert.equal(await subscriber.inputValue(), 'forms');
    await subscriber.selectOption('store');
    await page.waitForURL((url) => url.searchParams.get('plugin') === 'store');
    await workflows.getByRole('link', { name: t('plugins.payments'), exact: true }).click();
    assert.equal(await button('checkout.settings').getAttribute('aria-pressed'), 'true');

    await page.goto(origin + `/${locale}/admin/new?kind=page`);
    await label('owner.title').fill('Page builder smoke ' + locale);
    await button('pageBlocks.start').click();
    await page.locator('.block-section-library summary').click();
    await button('pageBlocks.sectionIntro').click();
    await button('pageBlocks.sectionWritingLearning').click();
    assert.equal(await page.locator('.block-editor-card').count(), 6);
    await button('owner.save').click();
    await page.waitForURL(/\/admin\/editor\/key-[0-9a-f-]{36}\//);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.getByRole('tab', { name: t('owner.preview'), exact: true }).click();
    const frame = page.frameLocator('.page-revision-canvas iframe');
    const content = frame.locator('.page-block-hero h2');
    await content.waitFor();
    assert.equal(await content.textContent(), 'Page builder smoke ' + locale);
    await frame.locator('.public-header .vb-brand:not([href])').waitFor();
    const full = await page.locator('.page-revision-canvas iframe').boundingBox();
    await button('sitePreview.phone').click();
    const phone = await page.locator('.page-revision-canvas iframe').boundingBox();
    assert.ok(full && phone && full.width > phone.width && phone.width <= 384);

    await section('layout');
    await themePicker.selectOption('classic');
    assert.deepEqual(errors, []);
    console.log('Owner editor/navigation passed: ' + locale);
    return key;
  } catch (error) {
    await page
      .screenshot({
        path: resolve(root, `frontend/test-results/owner-${locale}-failure.png`),
        fullPage: true,
      })
      .catch(() => {});
    throw error;
  } finally {
    await page.close();
  }
}
