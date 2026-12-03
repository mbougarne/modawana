import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const execute = promisify(execFile);

export async function smokePublisher({ context, origin, root, locale, t, cert, data }) {
  const page = await context.newPage();
  const { csrf } = await (await context.request.get(origin + '/api/v1/session')).json();
  const collection = 'publishing-' + locale;
  const created = await context.request.put(
    origin + `/api/v1/collections/${collection}/${locale}`,
    {
      headers: { Origin: origin, 'X-CSRF-Token': csrf },
      data: { expected_version: 0, kind: 'learning', title: 'Publishing test', slug: collection },
    },
  );
  assert.ok(created.ok(), await created.text());
  try {
    await page.goto(origin + `/${locale}/admin/security`);
    await page.getByRole('heading', { name: t('publisher.title'), exact: true }).waitFor();
    const tokenName = page.getByLabel(t('publisher.label'), { exact: true });
    const picker = page.getByRole('combobox', { name: t('publisher.collections'), exact: true });
    const choices = page.waitForResponse((response) => {
      const url = new URL(response.url());
      return (
        url.pathname === '/api/v1/owner/references' &&
        url.searchParams.get('q') === 'Publishing test'
      );
    });
    await picker.fill('Publishing test');
    const named = await choices;
    assert.equal(named.status(), 200);
    assert.ok(
      (await named.json()).items.some(
        (item) => item.key === collection && item.title === 'Publishing test',
      ),
    );
    await page.getByRole('option').filter({ hasText: collection }).click();
    const secretField = page.getByLabel(t('publisher.secret'), { exact: true });
    async function createToken(label) {
      await tokenName.fill(label);
      await page.getByRole('button', { name: t('publisher.create'), exact: true }).click();
      await secretField.waitFor();
      const token = await secretField.inputValue();
      assert.match(token, /^[A-Za-z0-9_-]{43}$/);
      await page.getByRole('button', { name: t('publisher.dismiss'), exact: true }).click();
      return token;
    }
    let token = await createToken('Draft-only runner');
    const env = {
      ...process.env,
      BLOG_URL: origin,
      BLOG_PUBLISHER_TOKEN: token,
      BLOG_PUBLISHER_CA: cert,
    };
    async function cli(args, expected = 0) {
      let stdout;
      let stderr;
      let code = 0;
      try {
        ({ stdout, stderr } = await execute(resolve(root, 'build/publisher'), args, {
          env,
          timeout: 30000,
        }));
      } catch (e) {
        ({ stdout, stderr, code } = e);
      }
      assert.equal(code, expected, `publisher command status: ${stderr}`);
      assert.ok(
        !String(stdout).includes(token) && !String(stderr).includes(token),
        'token exposed',
      );
      return expected ? { stdout, stderr } : JSON.parse(stdout);
    }
    const privateKey = 'cli-draft-only-' + locale;
    const privateFile = resolve(data, 'cli-draft-only.json');
    await writeFile(
      privateFile,
      JSON.stringify({
        expected_version: 0,
        kind: 'lesson',
        source_locale: locale,
        collection_key: collection,
        position: 3,
        slug: privateKey,
        title: 'CLI draft-only lesson',
        markdown: 'A private lesson draft.',
      }),
      { mode: 0o600 },
    );
    const privateArgs = [
      'draft',
      '--key',
      privateKey,
      '--locale',
      locale,
      '--input',
      privateFile,
      '--idempotency',
      'private-one',
    ];
    const privateDraft = await cli(privateArgs);
    assert.deepEqual(await cli(privateArgs), privateDraft);
    const deniedPublish = await cli(
      [
        'publish',
        '--key',
        privateKey,
        '--locale',
        locale,
        '--revision',
        privateDraft.revision_id,
        '--expected-version',
        String(privateDraft.version),
        '--idempotency',
        'private-publish',
      ],
      1,
    );
    assert.match(deniedPublish.stderr, /403|forbidden/i);
    assert.equal(
      (
        await context.request.get(origin + `/api/v1/public/content/${locale}/${privateKey}`)
      ).status(),
      404,
    );

    for (const scope of ['media', 'quiz', 'publish']) {
      await page.getByLabel(t('publisher.' + scope), { exact: true }).check();
    }
    token = await createToken('Scoped test runner');
    env.BLOG_PUBLISHER_TOKEN = token;
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: resolve(root, `frontend/test-results/publisher-${locale}.png`),
      fullPage: true,
    });
    const file = resolve(root, 'backend/internal/media/testdata/clip.mp4');
    const mediaArgs = [
      'upload',
      '--file',
      file,
      '--mime',
      'video/mp4',
      '--idempotency',
      'upload-one',
    ];
    const media = await cli(mediaArgs);
    assert.equal((await cli(mediaArgs)).id, media.id, 'upload duplicated on retry');
    const key = 'cli-' + locale;
    const draftFile = resolve(data, 'cli-draft.json');
    const draft = {
      expected_version: 0,
      kind: 'lesson',
      source_locale: locale,
      collection_key: collection,
      position: 1,
      slug: key,
      title: 'CLI lesson',
      markdown: `[Clip](${media.url})`,
    };
    await writeFile(draftFile, JSON.stringify(draft), { mode: 0o600 });
    const draftArgs = [
      'draft',
      '--key',
      key,
      '--locale',
      locale,
      '--input',
      draftFile,
      '--idempotency',
      'draft-one',
    ];
    const saved = await cli(draftArgs);
    assert.equal((await cli(draftArgs)).revision_id, saved.revision_id);
    const pub = await cli([
      'publish',
      '--key',
      key,
      '--locale',
      locale,
      '--revision',
      saved.revision_id,
      '--expected-version',
      String(saved.version),
      '--idempotency',
      'publish-one',
    ]);
    const fetched = await cli(['get', '--key', key, '--locale', locale]);
    assert.equal(fetched.published_revision_id, saved.revision_id);
    assert.equal(fetched.version, pub.version);
    // Real CLI + real blog destination. Missing Notion runner credentials are an
    // explicit blocked outcome, not a simulated successful Notion integration.
    const deliveryFile = resolve(data, 'delivery.json');
    const stateDir = resolve(data, 'delivery-state');
    await writeFile(
      deliveryFile,
      JSON.stringify({
        key: 'delivery-' + locale,
        locale,
        source_revision: 'fixture-source-1',
        notion_parent: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
        auto_publish: false,
        draft: { ...draft, slug: 'delivery-' + locale, position: 2 },
      }),
      { mode: 0o600 },
    );
    const deliveryArgs = ['deliver', '--input', deliveryFile, '--state-dir', stateDir];
    delete env.NOTION_API_KEY;
    await cli(deliveryArgs, 1);
    const first = JSON.parse(
      await readFile(resolve(stateDir, 'delivery-' + locale + '-' + locale + '.json')),
    );
    assert.equal(first.blog.state, 'done');
    assert.equal(first.notion.state, 'failed');
    await cli(deliveryArgs, 1);
    const again = JSON.parse(
      await readFile(resolve(stateDir, 'delivery-' + locale + '-' + locale + '.json')),
    );
    assert.equal(again.blog.id, first.blog.id);
    const delivery = JSON.parse(await readFile(deliveryFile, 'utf8'));
    await writeFile(
      resolve(stateDir, 'generation-' + delivery.key + '.json'),
      JSON.stringify({ config_hash: '', attempts: 1, manifest: delivery }),
      { mode: 0o600 },
    );
    const resumeArgs = [
      'resume',
      '--state-dir',
      stateDir,
      '--key',
      delivery.key,
      '--locale',
      locale,
    ];
    const wrong = await cli([...resumeArgs, '--revision', 'another-source'], 1);
    assert.match(wrong.stderr, /saved lesson does not match/);
    const resumed = await cli([...resumeArgs, '--revision', delivery.source_revision], 1);
    assert.equal(JSON.parse(resumed.stdout).blog.id, first.blog.id);
    // Simulate a lost Notion response in the isolated test runner's checkpoint.
    again.notion = { state: 'uncertain', error: 'private fixture detail' };
    await writeFile(
      resolve(stateDir, delivery.key + '-' + locale + '.json'),
      JSON.stringify(again),
      { mode: 0o600 },
    );
    const denied = await context.request.post(
      origin + '/api/v1/publisher/content/' + key + '/' + locale + '/quiz-review',
      { headers: { Authorization: 'Bearer ' + token }, data: {} },
    );
    assert.ok(denied.status() >= 400);
    const tokenRow = page.getByRole('listitem').filter({
      has: page.getByText('Scoped test runner', { exact: true }),
    });
    await tokenRow.getByRole('button', { name: t('publisher.revoke'), exact: true }).click();
    await tokenRow.waitFor({ state: 'detached' });
    await cli(['get', '--key', key, '--locale', locale], 1);
    const draftOnlyRow = page.getByRole('listitem').filter({
      has: page.getByRole('heading', { name: 'Draft-only runner', exact: true }),
    });
    await draftOnlyRow.getByRole('button', { name: t('publisher.revoke'), exact: true }).click();
    await draftOnlyRow.waitFor({ state: 'detached' });
    const endpoint = origin + '/api/v1/lesson-deliveries';
    const anonymous = await context.browser().newContext({ ignoreHTTPSErrors: true });
    try {
      assert.equal((await anonymous.request.get(endpoint)).status(), 401);
    } finally {
      await anonymous.close();
    }
    assert.equal((await context.request.get(endpoint + '?cursor=..')).status(), 422);
    const receipts = await context.request.get(endpoint);
    assert.ok(receipts.ok(), await receipts.text());
    assert.match(receipts.headers()['cache-control'], /no-store/);
    assert.ok(!(await receipts.text()).includes(again.notion.error));
    const [receipt] = (await receipts.json()).items;
    assert.equal(receipt.blog.id, first.blog.id);
    assert.equal(receipt.notion.status, 'uncertain');
    assert.equal(receipt.recovery, 'reconcile');
    assert.equal(receipt.source_revision, delivery.source_revision);
    await page.goto(origin + `/${locale}/admin/plugins`);
    await page.getByRole('link', { name: t('lessonDelivery.title'), exact: true }).click();
    await page.getByRole('heading', { name: t('lessonDelivery.title'), exact: true }).waitFor();
    await page.getByText(t('lessonDelivery.outcome.draft_saved'), { exact: true }).waitFor();
    await page.getByText(t('lessonDelivery.status.uncertain'), { exact: true }).waitFor();
    await page.getByText(t('lessonDelivery.review.owner'), { exact: true }).waitFor();
    await page.getByText(delivery.source_revision, { exact: true }).waitFor();
    await page
      .getByText(
        `publisher resume --state-dir "$BLOG_LESSON_STATE_DIR" --key ${delivery.key} --locale ${locale} --revision ${delivery.source_revision}`,
        { exact: true },
      )
      .waitFor();
    assert.equal(await page.getByText(again.notion.error, { exact: true }).count(), 0);
    await page.reload();
    await page.getByText(t('lessonDelivery.status.uncertain'), { exact: true }).waitFor();
    await page.screenshot({
      path: resolve(root, `frontend/test-results/lesson-deliveries-${locale}.png`),
      fullPage: true,
    });
    console.log(
      `${locale}: scoped tokens, CLI publication and replay, and owner-only lesson receipts passed.`,
    );
  } finally {
    await page.close();
  }
}
