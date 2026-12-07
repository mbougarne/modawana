import assert from 'node:assert/strict';

const titles = {
  en: 'Meridian publishing smoke',
  ar: 'تجربة النشر في ميريديان',
  fr: 'Essai de publication dans Méridien',
};

const builderScript = `document.querySelector('#block-start h2').dataset.testRun = 'yes';
console.log('script ran in preview');`;
const builderHead = '<meta name="author" content="Meridian test">';
const builderCSS = '#block-start h2 { color: rgb(10, 20, 30); }';

async function assertCanvasCode({ page, working, live, hero, button, t }) {
  const tab = (key) => page.getByRole('tab', { name: t(key), exact: true });
  assert.equal(await page.locator('.m-editor .m-ed-cards, .m-editor .m-inspector').count(), 0);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: 530 });
  assert.ok(
    await page.evaluate(() => document.scrollingElement.scrollHeight <= window.innerHeight + 1),
  );
  const frameScroll = await working.locator('html').evaluate((node) => {
    const height = node.clientHeight;
    node.scrollTo(0, node.scrollHeight);
    const scroll = node.scrollTop;
    node.scrollTo(0, 0);
    return { height, content: node.scrollHeight, scroll };
  });
  assert.ok(frameScroll.scroll > 0, JSON.stringify(frameScroll));
  assert.equal(await page.evaluate(() => window.scrollY), 0);
  await page.setViewportSize(viewport);
  await hero.click();
  await tab('meridian.blocks.advancedTab').click();
  const advanced = page.locator('.m-builder-advanced');
  await advanced
    .getByRole('textbox', { name: t('meridian.blocks.anchor'), exact: false })
    .fill('start');
  await advanced
    .getByRole('textbox', { name: t('meridian.blocks.cssClasses'), exact: false })
    .fill('smoke-test second');
  await advanced.getByRole('checkbox', { name: t('sitePreview.phone'), exact: true }).uncheck();
  await working
    .locator('#block-start.page-class-smoke-test.page-class-second[data-hide-phone]')
    .waitFor();

  await advanced
    .getByRole('textbox', { name: t('meridian.blocks.templateName'), exact: true })
    .fill('Custom Intro');
  await button('meridian.blocks.saveTemplate').click();
  await advanced
    .getByRole('status')
    .filter({ hasText: t('meridian.blocks.templateSaved') })
    .waitFor();
  await button('meridian.blocks.duplicate').last().click();
  const clone = working.locator('.page-class-smoke-test:not(#block-start)');
  await clone.waitFor();
  await tab('meridian.blocks.advancedTab').click();
  await advanced.getByRole('button', { name: t('config.remove'), exact: true }).click();
  await clone.waitFor({ state: 'detached' });

  await button('meridian.blocks.templates').click();
  await page.getByRole('button', { name: 'Custom Intro', exact: true }).waitFor();
  await hero.click();
  await tab('meridian.blocks.advancedTab').click();
  await button('meridian.blocks.addCSSRule').click();
  const css = page.locator('#builder-code-css');
  assert.match(await css.inputValue(), /#block-start \{/);
  await css.fill('body { background-image: url(https://example.test/image.png); }');
  await page.getByText(t('pageBlocks.invalidCSS'), { exact: true }).waitFor();
  await css.fill(builderCSS);
  await working.locator('#page-custom-css').waitFor({ state: 'attached' });
  assert.equal(await hero.evaluate((node) => getComputedStyle(node).color), 'rgb(10, 20, 30)');
  await tab('meridian.blocks.codeHead').click();
  await page.locator('#builder-code-head').fill(builderHead);
  await working
    .locator('meta[name="author"][content="Meridian test"]')
    .waitFor({ state: 'attached' });

  await tab('meridian.blocks.codeJavaScript').click();
  await page.locator('#builder-code-javascript').fill(builderScript);
  assert.equal(await hero.getAttribute('data-test-run'), null);
  await button('meridian.blocks.runJavaScript').click();
  await page.getByRole('log').getByText('script ran in preview').waitFor();
  await working.locator('#block-start h2[data-test-run="yes"]').waitFor();
  assert.equal(await hero.evaluate((node) => getComputedStyle(node).color), 'rgb(10, 20, 30)');
  assert.equal(await live.getAttribute('sandbox'), 'allow-scripts');
  assert.ok(await live.evaluate((frame) => frame.contentDocument === null));
  await button('meridian.blocks.exitPreview').click();
  await hero.waitFor();
  assert.equal(await hero.getAttribute('data-test-run'), null);
  assert.equal(await live.getAttribute('sandbox'), 'allow-same-origin');

  await button('sitePreview.phone').click();
  await working.locator('html[data-builder-device="phone"]').waitFor();
  assert.equal(
    await working.locator('#block-start').evaluate((node) => getComputedStyle(node).opacity),
    '0.45',
  );
  await button('meridian.blocks.openLivePreview').click();
  await hero.waitFor({ state: 'hidden' });
  await button('meridian.blocks.exitPreview').click();
  await hero.waitFor();
  await button('sitePreview.desktop').click();
  await tab('owner.details').click();
  await page.locator('.m-editor .m-ed-cards').waitFor();
  await tab('meridian.blocks.canvas').click();
  await hero.waitFor();
}

async function dragBlock(page, source, target, vertical = 0.25) {
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  assert.ok(from && to);
  const x = to.x + to.width * 0.65;
  const y = to.y + to.height * vertical;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, y, { steps: 20 });
  await page.mouse.move(x + 1, y);
  await page.mouse.up();
}

async function assertCanvasDrag({ owner, admin, t }) {
  const page = await owner.newPage();
  try {
    const button = (key) => page.getByRole('button', { name: t(key), exact: true });
    await page.goto(admin + '/new?kind=page');
    await page
      .getByRole('textbox', { name: t('owner.title'), exact: true })
      .fill('Canvas drag test');
    await page
      .getByRole('textbox', { name: t('owner.slug'), exact: true })
      .fill('canvas-drag-test');
    await button('meridian.blocks.templates').click();
    const library = page.locator('.m-blocks-library');
    await library.getByText(t('pageBlocks.tpl.landing'), { exact: true }).click();
    await button('meridian.blocks.addTab').click();
    const canvas = page.locator('.m-page-canvas iframe').contentFrame();
    const hero = canvas.locator('.page-block-hero');
    const top = canvas.locator('.page-blocks > .page-block');
    await dragBlock(
      page,
      library.getByRole('button', { name: t('pageBlocks.divider'), exact: true }),
      hero,
    );
    await canvas.locator('.page-blocks > .page-block-divider:first-child').waitFor();
    const divider = top.first();
    const dividerId = await divider.getAttribute('data-block-id');

    await library.getByRole('button', { name: t('pageBlocks.columns'), exact: true }).click();
    const columns = canvas.locator('.page-block-columns');
    const firstColumn = columns.locator('.page-block-column').first();
    await dragBlock(
      page,
      library.getByRole('button', { name: t('pageBlocks.divider'), exact: true }),
      firstColumn,
      0.5,
    );
    await firstColumn.locator('.page-block-divider').waitFor();
    const dividerInside = await firstColumn
      .locator('.page-block-divider')
      .getAttribute('data-block-id');
    assert.notEqual(dividerInside, dividerId);

    const grip = page.getByRole('button', { name: t('meridian.blocks.drag'), exact: true });
    await dragBlock(page, grip, columns.locator('.page-block-column').last(), 0.6);
    await columns.locator('.page-block-column').last().locator('.page-block-divider').waitFor();
    assert.equal(await firstColumn.locator('.page-block-divider').count(), 0);

    await button('owner.save').click();
    await page.waitForURL(/\/admin\/editor\/key-[0-9a-f-]{36}\//);
    await page.reload();
    await canvas.locator('.page-blocks > .page-block-divider:first-child').waitFor();
    const nested = columns.locator('.page-block-column').last().locator('.page-block-divider');
    await nested.waitFor();
    assert.equal(await nested.getAttribute('data-block-id'), dividerInside);
  } finally {
    await page.close();
  }
}

export async function smokeMeridianPublishing({ context, origin, locale, t }) {
  const browser = context.browser();
  const options = { ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } };
  // Reuse the test owner session in a fresh browser context with no appearance preference.
  const owner = await browser.newContext(options);
  const anonymous = await browser.newContext(options);
  try {
    await owner.addCookies(await context.cookies(origin));
    const page = await owner.newPage();
    const reader = await anonymous.newPage();
    const errors = [];
    owner.on('weberror', (error) => errors.push(error.error().message));
    reader.on('pageerror', (error) => errors.push(error.message));
    const button = (key) => page.getByRole('button', { name: t(key), exact: true });
    const link = (key) => page.getByRole('link', { name: t(key), exact: true });
    const shell = page.locator('.owner-workspace[data-admin-theme="meridian"]');
    const title = titles[locale];
    const slug = 'meridian-publishing-smoke';
    const admin = `${origin}/${locale}/admin`;
    const home = `${origin}/${locale}`;
    const publicURL = `${home}/pages/${slug}`;

    await assertCanvasDrag({ owner, admin, t });
    console.log(
      `${locale}: canvas drag to blocks and columns, move between columns, and reload passed.`,
    );

    async function assertBlocks(surface, heroVisible = true) {
      const blocks = surface.locator('main .page-blocks > .page-block');
      const first = blocks
        .first()
        .getByRole('heading', { name: t('pageBlocks.tpl.find'), exact: true });
      await first.waitFor();
      const hero = blocks.nth(1).locator('h2');
      await hero.waitFor({ state: heroVisible ? 'visible' : 'attached' });
      assert.equal(await hero.textContent(), title);
      assert.equal(await hero.isVisible(), heroVisible);
      assert.equal(await surface.locator('html').getAttribute('lang'), locale);
      assert.equal(
        await surface.locator('html').getAttribute('dir'),
        locale === 'ar' ? 'rtl' : 'ltr',
      );
    }

    await page.goto(`${admin}/pages`);
    await shell.waitFor();
    await link('owner.newPage').click();
    await page.getByRole('textbox', { name: t('owner.title'), exact: true }).fill(title);
    await page.getByRole('textbox', { name: t('owner.slug'), exact: true }).fill(slug);
    await page.getByRole('tab', { name: t('meridian.blocks.canvas'), exact: true }).waitFor();
    await button('meridian.blocks.templates').click();
    const library = page.getByRole('region', { name: t('meridian.blocks.library'), exact: true });
    await library
      .getByRole('button')
      .filter({ hasText: t('pageBlocks.tpl.landing') })
      .click();

    const live = page.locator('.m-page-canvas iframe');
    const working = live.contentFrame();
    const hero = working.locator('.page-block-hero h2');
    await hero.waitFor();
    await hero.click();
    const inspector = page.locator('.m-visual-inspector');
    const heading = inspector.getByRole('textbox', {
      name: t('pageBlocks.field.heading'),
      exact: true,
    });
    const revised = title + ' 2';
    await heading.fill(revised);
    await hero.filter({ hasText: revised }).waitFor();
    assert.equal(
      await page
        .getByRole('tab', { name: t('meridian.blocks.canvas') })
        .getAttribute('aria-selected'),
      'true',
    );
    assert.equal((await anonymous.request.get(publicURL)).status(), 404);
    await heading.fill(title);
    await hero.filter({ hasText: title, hasNotText: revised }).waitFor();
    assert.equal(await working.locator('[data-canvas-selected] h2').textContent(), title);
    assert.equal(await hero.evaluate((node) => getComputedStyle(node).cursor), 'text');
    await hero.dblclick();
    const inline = working.getByRole('textbox', {
      name: t('pageBlocks.field.heading'),
      exact: true,
    });
    await inline.fill(revised);
    await inline.press('Enter');
    await hero.filter({ hasText: revised }).waitFor();
    assert.equal(await heading.inputValue(), revised);
    await button('meridian.blocks.undo').click();
    await hero.filter({ hasText: title, hasNotText: revised }).waitFor();
    await button('meridian.blocks.redo').click();
    await hero.filter({ hasText: revised }).waitFor();
    await button('meridian.blocks.undo').click();
    await hero.filter({ hasText: title, hasNotText: revised }).waitFor();
    await assertCanvasCode({ page, working, live, hero, button, t });
    await button('owner.preview').click();
    await working.locator('.public-header').waitFor({ state: 'visible' });
    await button('owner.preview').click();
    await working.locator('.public-header').waitFor({ state: 'hidden' });
    await button('meridian.blocks.tablet').click();
    assert.ok(
      Math.abs((await live.evaluate((frame) => frame.contentWindow.innerWidth)) - 768) <= 2,
    );
    await button('sitePreview.phone').click();
    assert.ok(
      Math.abs((await live.evaluate((frame) => frame.contentWindow.innerWidth)) - 390) <= 2,
    );
    await page.getByRole('tab', { name: t('meridian.blocks.outline'), exact: true }).click();
    const outline = page.locator('.m-blocks-list > .m-block');
    const features = outline.filter({ hasText: t('pageBlocks.tpl.find') });
    const toggle = features.locator('.m-block-toggle');
    const move = features.getByRole('button', { name: t('pageBlocks.moveUp'), exact: true });
    await move.press('Enter');
    assert.ok(
      await outline.first().getByText(t('pageBlocks.tpl.find'), { exact: true }).isVisible(),
    );
    assert.ok(await toggle.evaluate((element) => element === document.activeElement));
    await button('owner.save').click();
    await page.waitForURL(/\/admin\/editor\/key-[0-9a-f-]{36}\//);

    await page.reload();
    await button('meridian.blocks.codeTab').click();
    await page.getByRole('tab', { name: t('meridian.blocks.codeJavaScript'), exact: true }).click();
    assert.equal(await page.locator('#builder-code-javascript').inputValue(), builderScript);
    await button('meridian.blocks.templates').click();
    await page.getByRole('button', { name: 'Custom Intro', exact: true }).waitFor();
    await page.setViewportSize({ width: 1600, height: options.viewport.height });
    await page.getByRole('tab', { name: t('meridian.blocks.savedPreview'), exact: true }).click();
    const frame = page.getByTitle(t('pageBlocks.previewFrame'), { exact: true });
    await assertBlocks(frame.contentFrame());
    const desktop = await frame.boundingBox();
    await button('sitePreview.phone').click();
    const phone = await frame.boundingBox();
    assert.ok(desktop && phone && desktop.width > phone.width && phone.width <= 390);
    await assertBlocks(frame.contentFrame(), false);
    const previewURL = new URL(await frame.getAttribute('src'), origin);
    assert.equal((await anonymous.request.get(previewURL.href)).status(), 401);
    assert.equal((await anonymous.request.get(publicURL)).status(), 404);

    await button('owner.publish').click();
    await page
      .getByRole('status')
      .filter({ hasText: t('owner.publishDone') })
      .waitFor();
    assert.equal((await reader.goto(publicURL)).status(), 200);
    await assertBlocks(reader);
    assert.equal(
      await reader.locator('meta[name="author"]').getAttribute('content'),
      'Meridian test',
    );
    const publicHero = reader.locator('#block-start h2');
    assert.equal(
      await publicHero.evaluate((node) => getComputedStyle(node).color),
      'rgb(10, 20, 30)',
    );
    assert.equal(await publicHero.getAttribute('data-test-run'), null);
    await reader.setViewportSize({ width: 390, height: 800 });
    await publicHero.waitFor({ state: 'hidden' });
    await reader.setViewportSize(options.viewport);

    await shell
      .locator('.owner-navigation')
      .getByRole('link', { name: t('owner.themes'), exact: true })
      .click();
    await link('sitePreview.title').click();
    const theme = page.getByRole('radiogroup', { name: t('config.publicTheme'), exact: true });
    await theme
      .getByRole('radio')
      .filter({ hasText: t('publicTheme.harbor') })
      .click();
    const homeSection = page.getByRole('region', { name: t('meridian.set.home'), exact: true });
    await homeSection
      .getByRole('combobox', { name: t('language.' + locale), exact: true })
      .fill(title);
    await homeSection.getByRole('option').filter({ hasText: title }).click();
    await button('sitePreview.create').click();
    const desktopLink = link('sitePreview.desktop');
    const [candidate] = await Promise.all([owner.waitForEvent('page'), desktopLink.click()]);
    const candidateFrame = candidate.getByTitle(t('sitePreview.banner'), { exact: true });
    const candidateBody = candidateFrame.contentFrame();
    await assertBlocks(candidateBody);
    assert.equal(await candidateBody.locator('body').getAttribute('data-public-theme'), 'harbor');
    assert.equal((await anonymous.request.get(candidate.url())).status(), 401);
    await candidateBody.getByRole('link', { name: t('sitePreview.phone'), exact: true }).click();
    await candidate.waitForURL((url) => url.pathname.endsWith(`/phone/${locale}`));
    await assertBlocks(candidateBody, false);
    const candidatePhone = await candidateFrame.boundingBox();
    assert.ok(candidatePhone && candidatePhone.width <= 390);

    assert.equal((await reader.goto(home)).status(), 200);
    assert.equal(await reader.getByRole('heading', { name: title, exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      `${locale}: Meridian canvas, Code and Advanced, keyboard reorder, private previews and signed-out publication passed.`,
    );
  } finally {
    await Promise.all([owner.close(), anonymous.close()]);
  }
}
