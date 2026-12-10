import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildBuilderSampler } from './build-builder-sampler.mjs';

export async function smokePluginBlocks({ context, origin, data, locale, t }) {
  const slug = 'builder-sampler';
  const directory = resolve(data, 'plugins', slug);
  await buildBuilderSampler(directory);
  const manifest = JSON.parse(await readFile(resolve(directory, 'manifest.json'), 'utf8'));
  const [feature, notice] = manifest.contributions;
  const storyLabel = feature.schema.fields.find((field) => field.key === 'title').label[locale];
  const root = origin + '/api/v1';
  const inventory = await (await context.request.get(root + '/plugins')).json();
  const staged = inventory.items.find((item) => item.slug === slug);
  assert.equal(staged?.state, 'available');
  let record = { row_version: 0 };
  async function manage(action) {
    const { csrf } = await (await context.request.get(root + '/session')).json();
    let binding = { expected_version: record.row_version };
    if (action === 'disable' || action === 'remove') {
      const review = await context.request.get(
        root + '/plugin-change-review/' + slug + '?action=' + action,
      );
      assert.equal(review.status(), 200, await review.text());
      const { install_id, expected_version } = await review.json();
      binding = { install_id, expected_version };
    }
    const response = await context.request.post(root + '/plugins/' + slug + '/' + action, {
      headers: { Origin: origin, 'X-CSRF-Token': csrf },
      data: {
        ...binding,
        candidate_checksum: action === 'install' ? staged.candidate_checksum : undefined,
      },
    });
    assert.equal(response.status(), 200, action + ': ' + (await response.text()));
    record = await response.json();
  }

  await manage('install');
  await manage('enable');
  const browser = context.browser();
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } };
  const owner = await browser.newContext(options);
  const anonymous = await browser.newContext(options);
  const classic = await context.newPage();
  try {
    await owner.addCookies(await context.cookies(origin));
    const page = await owner.newPage();
    const reader = await anonymous.newPage();
    const button = (key) => page.getByRole('button', { name: t(key), exact: true });
    const library = page.getByRole('region', { name: t('meridian.blocks.library'), exact: true });
    async function insert(label) {
      if (!(await library.isVisible())) {
        await button('pageBlocks.add').click();
      } else if (await page.getByRole('tab', { name: t('meridian.blocks.blocksTab') }).count()) {
        await page.getByRole('tab', { name: t('meridian.blocks.blocksTab'), exact: true }).click();
      }
      await library.getByText(label, { exact: true }).click();
    }

    await page.goto(origin + '/' + locale + '/admin/new?kind=page&builder=1');
    await page.locator('.owner-workspace[data-admin-theme="meridian"]').waitFor();
    await page
      .getByRole('textbox', { name: t('owner.title'), exact: true })
      .fill('Builder sampler ' + locale);
    await page
      .getByRole('textbox', { name: t('owner.slug'), exact: true })
      .fill('builder-sampler-smoke');
    // The open-source admin edits block pages with the outline builder.
    await page.getByRole('tab', { name: t('owner.write'), exact: true }).waitFor();
    await insert(t('pageBlocks.heading'));
    const block = page.locator('.m-block[data-open] .m-block-body');
    await block
      .getByRole('textbox', { name: t('pageBlocks.field.text'), exact: true })
      .fill('Core heading');
    await insert(notice.label[locale]);
    await block
      .getByRole('textbox', { name: t('pageBlocks.field.text'), exact: true })
      .fill('Existing notice');
    await insert(feature.label[locale]);
    const title = ['en', 'fr'].includes(locale) ? 'A <featured> story' : 'قصة <مميزة>';
    const changed = title + ' 2';
    await block.getByRole('textbox', { name: storyLabel, exact: true }).fill(title);
    const featureBody = (surface) => surface.locator('main .page-block-plugin');
    await button('owner.save').click();
    await page.waitForURL(/\/admin\/editor\/key-[0-9a-f-]{36}\//);
    const editorURL = page.url();

    // The same saved revision is editable through the shared Classic/Slate editor.
    await classic.goto(editorURL);
    await classic.locator('.owner-workspace[data-admin-theme="classic"]').waitFor();
    const classicTitle = classic.getByRole('textbox', { name: storyLabel, exact: true });
    assert.equal(await classicTitle.inputValue(), title);
    await classicTitle.fill(changed);
    await classic.getByRole('button', { name: t('owner.save'), exact: true }).click();
    await classic
      .getByRole('status')
      .filter({ hasText: t('owner.saved') })
      .waitFor();

    await page.reload();
    await page.getByRole('tab', { name: t('owner.preview'), exact: true }).click();
    const frame = page.getByTitle(t('pageBlocks.previewFrame'), { exact: true }).contentFrame();
    await featureBody(frame).getByRole('heading', { name: changed, exact: true }).waitFor();
    await button('owner.publish').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.publishDone') })
      .waitFor();
    const publicURL = origin + '/' + locale + '/pages/builder-sampler-smoke';
    assert.equal((await reader.goto(publicURL)).status(), 200);
    await featureBody(reader).getByRole('heading', { name: changed, exact: true }).waitFor();
    assert.equal(
      await reader.getByRole('heading', { name: 'Core heading', exact: true }).count(),
      1,
    );
    assert.equal(await reader.getByText('Existing notice', { exact: true }).count(), 1);

    await manage('disable');
    await reader.reload();
    assert.equal(await featureBody(reader).count(), 0);
    assert.equal(
      await reader.getByRole('heading', { name: 'Core heading', exact: true }).count(),
      1,
    );
    await page.reload();
    await page
      .locator('.m-block')
      .filter({ hasText: t('pageBlocks.unavailable') })
      .first()
      .locator('.m-block-toggle')
      .click();
    await page.getByText(t('pageBlocks.unknownHelp'), { exact: true }).waitFor();
    assert.equal(await page.getByRole('textbox', { name: storyLabel, exact: true }).count(), 0);
    await manage('enable');
    await reader.reload();
    await featureBody(reader).getByRole('heading', { name: changed, exact: true }).waitFor();
    await manage('remove');
    await reader.reload();
    assert.equal(await featureBody(reader).count(), 0);
    console.log(
      locale +
        ': declarative plugin block saved in Meridian and Classic, published, disabled, re-enabled and removed.',
    );
  } finally {
    await Promise.all([owner.close(), anonymous.close(), classic.close()]);
  }
}
