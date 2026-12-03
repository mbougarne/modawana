import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { buildBookingPlugin } from './build-booking-plugin.mjs';

const slug = 'booking-requests';
const purposeQuery = { en: 'reservation inquiries', ar: 'استفسارات', fr: 'saisies' };

async function bookingCatalog(root, work, data) {
  const spec = JSON.parse(await readFile(resolve(root, 'examples/catalog-spec.json'), 'utf8'));
  const entry = spec.entries.find((item) => item.id === slug);
  assert.ok(entry);
  const plugin = resolve(work, slug);
  await buildBookingPlugin(plugin);
  const bundle = resolve(work, entry.bundle);
  execFileSync('zip', ['-X', bundle, 'manifest.json', 'plugin.wasm'], { cwd: plugin });
  const manifest = JSON.parse(await readFile(resolve(plugin, 'manifest.json'), 'utf8'));
  const specPath = resolve(work, 'spec.json');
  await writeFile(specPath, JSON.stringify({ entries: [entry] }));

  const catalog = resolve(data, 'extension-catalog');
  await mkdir(catalog, { recursive: true, mode: 0o700 });
  const index = resolve(catalog, 'catalog.json');
  const signature = resolve(catalog, 'catalog.sig.json');
  const keyring = resolve(catalog, 'trusted-keys.json');
  const expires = new Date(Date.now() + 3600000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  execFileSync(process.execPath, [
    resolve(root, 'scripts/release/catalog.mjs'),
    'index',
    specPath,
    index,
    expires,
  ]);
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const keyID = 'booking-smoke';
  const signed = sign(null, await readFile(index), privateKey).toString('base64');
  const publicBytes = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url');
  await writeFile(signature, JSON.stringify({ key_id: keyID, signature: signed }), { mode: 0o600 });
  await writeFile(
    keyring,
    JSON.stringify({ keys: { [keyID]: publicBytes.toString('base64') }, revoked: [] }),
    { mode: 0o600 },
  );
  const release = JSON.parse(await readFile(index, 'utf8')).entries[0];
  return {
    manifest,
    release,
    args: ['--catalog', index, '--signature', signature, '--keyring', keyring, '--bundle', bundle],
  };
}

export async function smokeBookingPlugin({
  context,
  origin,
  root,
  data,
  locale,
  t,
  env,
  stop,
  startServer,
}) {
  const work = await mkdtemp(resolve(tmpdir(), 'booking-smoke-'));
  const page = await context.newPage();
  try {
    const { manifest, release, args } = await bookingCatalog(root, work, data);
    const plugins = `/${locale}/admin/plugins`;
    const pack = plugins + '/local/' + slug;
    const workspace = pack + '/workspace';
    const approvalCard = page.locator('#extension-' + slug);
    const openWorkspace = approvalCard.getByRole('link', {
      name: t('pluginWorkspace.open'),
      exact: true,
    });
    const label = (items, key) => items.find((item) => item.key === key).label[locale];

    await page.goto(origin + plugins);
    const search = page.getByRole('searchbox', { name: t('pluginDirectory.search') });
    await search.fill(purposeQuery[locale]);
    assert.equal(await approvalCard.count(), 0, 'empty site already had a booking install');
    await page
      .getByRole('link', {
        name: t('pluginPackage.detailsNamed', { name: release.discovery.title[locale] }),
      })
      .click();
    await page.getByRole('heading', { name: release.discovery.title[locale], level: 1 }).waitFor();
    const queued = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/' + release.sha256 + '/request'),
    );
    await page.getByRole('button', { name: t('pluginRequests.request'), exact: true }).click();
    const submitted = await queued;
    assert.equal(submitted.status(), 200, await submitted.text());
    const request = await submitted.json();
    assert.equal(request.slug, slug);
    assert.equal(request.sha256, release.sha256);
    assert.equal(request.state, 'waiting');

    await stop();
    const command = (action, ...extra) =>
      JSON.parse(
        execFileSync(
          resolve(root, 'build/blog'),
          ['extension', action, '--request', request.id, ...args, ...extra],
          { cwd: root, env, encoding: 'utf8' },
        ),
      );
    const reviewed = command('preview');
    assert.match(reviewed.review_sha256, /^[0-9a-f]{64}$/);
    assert.equal(reviewed.entry.sha256, release.sha256);
    command('install', '--approve', reviewed.review_sha256);
    await startServer();

    await page.reload();
    await page.getByText(t('pluginRequests.state.installed'), { exact: true }).waitFor();
    await page.getByRole('link', { name: t('pluginDirectory.manage'), exact: true }).click();
    await approvalCard.getByRole('button', { name: t('plugins.enable'), exact: true }).click();
    await openWorkspace.click();
    await page.waitForURL(origin + workspace);
    const direct = await page.reload();
    assert.equal(direct.status(), 200);
    await page.getByText(t('pluginWorkspace.empty'), { exact: true }).waitFor();

    const recordName = 'Booking smoke request';
    const requestedTime = '14 January 2027, 10:00 UTC';
    async function createRequest(name) {
      await page.getByRole('button', { name: t('pluginWorkspace.new'), exact: true }).click();
      await page
        .getByRole('textbox', { name: label(manifest.workspace.fields, 'requester'), exact: true })
        .fill(name);
      await page
        .getByRole('textbox', {
          name: label(manifest.workspace.fields, 'requested_time'),
          exact: true,
        })
        .fill(requestedTime);
      await page.getByRole('button', { name: t('pluginWorkspace.create'), exact: true }).click();
      await page
        .getByRole('button', { name: t('pluginWorkspace.viewRecord'), exact: true })
        .click();
    }

    await createRequest(recordName);
    const filter = page.getByLabel(t('pluginWorkspace.filter'), { exact: true });
    const item = page.getByRole('link', { name: recordName, exact: true });
    await filter.selectOption('pending');
    await item.click();
    const confirm = page.getByRole('button', {
      name: label(manifest.workspace.actions, 'confirm'),
      exact: true,
    });
    await confirm.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const recordURL = new URL(page.url());
    const recordID = recordURL.searchParams.get('record');
    assert.match(recordID, /^[a-f0-9]{32}$/);

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({
      path: resolve(root, `frontend/test-results/booking-requests-${locale}.png`),
      fullPage: true,
    });
    await confirm.click();
    await page.getByText(t('pluginWorkspace.saved'), { exact: true }).waitFor();
    await item.waitFor({ state: 'detached' });
    await filter.selectOption('confirmed');
    await item.waitFor();

    await page.goto(origin + plugins + '#extension-' + slug);
    await approvalCard
      .getByRole('button', { name: t('plugins.reviewDisable'), exact: true })
      .click();
    await approvalCard.getByRole('button', { name: t('plugins.disable'), exact: true }).click();
    await approvalCard.getByRole('button', { name: t('plugins.enable'), exact: true }).waitFor();
    await page.goto(origin + workspace);
    await page.getByText(t('pluginWorkspace.unavailable'), { exact: true }).waitFor();

    await page.goto(origin + plugins + '#extension-' + slug);
    await approvalCard.getByRole('button', { name: t('plugins.enable'), exact: true }).click();
    await openWorkspace.click();
    await filter.selectOption('confirmed');
    await item.click();
    assert.equal(new URL(page.url()).searchParams.get('record'), recordID);
    await page.getByText(requestedTime, { exact: true }).waitFor();

    const declinedName = 'Second booking smoke request';
    await createRequest(declinedName);
    await page
      .getByRole('button', { name: label(manifest.workspace.actions, 'decline'), exact: true })
      .click();
    await page.getByText(t('pluginWorkspace.saved'), { exact: true }).waitFor();
    await filter.selectOption('declined');
    await page.getByRole('link', { name: declinedName, exact: true }).waitFor();
  } finally {
    await page.close();
    await rm(work, { recursive: true, force: true });
  }
}
