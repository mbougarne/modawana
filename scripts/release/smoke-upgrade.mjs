import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { verifyPackage } from './verify-package.mjs';
import { startUpgradeRuntime } from './upgrade-runtime.mjs';
import { smokeTranslator } from '../smoke-i18n.mjs';

const root = resolve(import.meta.dirname, '../..');
const require = createRequire(resolve(root, 'frontend/package.json'));
const { chromium } = require('playwright');
const [previousArchive, candidateArchive, previousImage, candidateImage] = process.argv.slice(2);
if (!previousArchive || !candidateArchive || !!previousImage !== !!candidateImage) {
  throw new Error(
    'Usage: smoke-upgrade.mjs PREVIOUS_ARCHIVE CANDIDATE_ARCHIVE [PREVIOUS_IMAGE CANDIDATE_IMAGE]',
  );
}

async function loadRelease(archive, directory, image, required) {
  await mkdir(directory);
  const files = await verifyPackage(resolve(archive), directory, required);
  assert.equal(files.manifest.source_dirty, false, 'rehearsal needs a clean release package');
  assert.match(files.manifest.source_commit, /^[a-f0-9]{40}$/);
  assert.equal(files.manifest.platform, process.platform);
  assert.equal(files.manifest.arch, process.arch);
  return { ...files, image };
}

async function enroll(context, origin, grant, lane) {
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2',
      transport: 'internal',
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  const t = smokeTranslator('en');
  const button = (key) => page.getByRole('button', { name: t(key), exact: true });
  const field = (key) => page.getByLabel(t(key), { exact: true });
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(grant), 'invalid setup or recovery grant');
  await page.goto(origin + '/en/login');
  await button('auth.setupOption').click();
  await field('auth.email').fill('rehearsal@example.test');
  await field('auth.grant').fill(grant);
  await button('auth.continue').click();
  await field('auth.keyLabel').fill('Rehearsal ' + lane);
  await button('auth.enroll').click();
  await page.getByTestId('passkey-login').click();
  await page.getByRole('heading', { name: t('auth.security'), exact: true }).waitFor();
  return page;
}

async function request(context, origin, path, options = {}, status = 200) {
  const response = await context.request.fetch(origin + path, options);
  assert.equal(response.status(), status, path);
  return response;
}

const content = '/api/v1/content/upgrade-article/en';
const publicArticle = '/en/articles/upgrade-proof';
const publicPlugin = '/plugins/example/hello';

async function author(context, origin) {
  const { csrf } = await (await request(context, origin, '/api/v1/session')).json();
  assert.ok(csrf);
  const headers = { Origin: origin, 'X-CSRF-Token': csrf };
  return (method, path, data, status = 200) =>
    request(context, origin, path, { method, headers, ...data }, status);
}

async function seedPrevious(context, origin) {
  const write = await author(context, origin);
  const bytes = await readFile(resolve(root, 'backend/internal/media/testdata/clip.mp4'));
  const media = await (
    await write(
      'POST',
      '/api/v1/media',
      {
        multipart: { file: { name: 'release-clip.mp4', mimeType: 'video/mp4', buffer: bytes } },
      },
      201,
    )
  ).json();
  const article = {
    expected_version: 0,
    kind: 'article',
    source_locale: 'en',
    slug: 'upgrade-proof',
    title: 'Published before the upgrade',
    markdown: `Keep this public [clip](${media.url}).`,
  };
  const saved = await (await write('PUT', content, { data: article }, 201)).json();
  const published = await (
    await write('POST', content + '/publish', {
      data: { expected_version: saved.version, revision_id: saved.revision_id },
    })
  ).json();
  await write('PUT', content, {
    data: {
      ...article,
      expected_version: published.version,
      title: 'Private pre-upgrade revision',
    },
  });
  const { items } = await (await request(context, origin, '/api/v1/plugins')).json();
  const sample = items.find((item) => item.slug === 'example');
  assert.equal(sample?.state, 'available');
  const approved = await (
    await write('POST', '/api/v1/plugins/example/install', {
      data: { expected_version: 0, candidate_checksum: sample.candidate_checksum },
    })
  ).json();
  await write('POST', '/api/v1/plugins/example/enable', {
    data: { expected_version: approved.row_version },
  });
  return { bytes, media };
}

async function inspect(owner, visitor, origin, fixture) {
  const page = await request(visitor, origin, publicArticle);
  const html = await page.text();
  assert.match(html, /Published before the upgrade/);
  assert.doesNotMatch(html, /Private pre-upgrade revision/);
  await request(visitor, origin, content, {}, 401);
  const media = await request(visitor, origin, fixture.media.url);
  assert.deepEqual(await media.body(), fixture.bytes, 'public upload bytes');
  const plugin = await request(visitor, origin, publicPlugin);
  const { items } = await (await request(owner, origin, '/api/v1/plugins')).json();
  const example = items.find((item) => item.slug === 'example');
  assert.equal(example?.state, 'installed');
  assert.equal(example.enabled, true);
  assert.equal(example.running, true);
  const entry = await (await request(owner, origin, content)).json();
  assert.equal(entry.revision.title, 'Private pre-upgrade revision');
  assert.ok(entry.revision.revision_id && entry.published_revision_id);
  assert.notEqual(entry.revision.revision_id, entry.published_revision_id);
  return {
    draft: entry.revision.revision_id,
    live: entry.published_revision_id,
    version: entry.version,
    plugin: { revision: example.row_version, version: example.version, body: await plugin.text() },
  };
}

const work = await mkdtemp(resolve(tmpdir(), 'modawana-upgrade-'));
let runtime;
let browser;
try {
  const previous = await loadRelease(previousArchive, resolve(work, 'previous'), previousImage, [
    'blog',
    'frontend/manifest.json',
    'examples/plugins/example/manifest.json',
    'examples/plugins/example/plugin.wasm',
  ]);
  const candidate = await loadRelease(candidateArchive, resolve(work, 'candidate'), candidateImage);
  assert.notEqual(previous.manifest.source_commit, candidate.manifest.source_commit);
  for (const [label, release] of [
    ['Previous', previous],
    ['Candidate', candidate],
  ]) {
    const manifest = release.manifest;
    console.log(
      label +
        ' | ' +
        manifest.version +
        ' | ' +
        manifest.source_commit +
        ' | ' +
        manifest.platform +
        '/' +
        manifest.arch,
    );
  }
  const fresh = resolve(work, 'sites/fresh');
  const live = resolve(work, 'sites/live');
  const restored = resolve(work, 'sites/restored');
  for (const directory of [fresh, live, resolve(work, 'backups')]) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
  }
  await cp(resolve(previous.source, 'examples/plugins/example'), resolve(live, 'plugins/example'), {
    recursive: true,
  });
  runtime = await startUpgradeRuntime(work);
  const { origin, start, stop, operation } = runtime;
  browser = await chromium.launch({
    args: ['--host-resolver-rules=MAP localhost 127.0.0.1'],
  });
  const visitor = await browser.newContext({ ignoreHTTPSErrors: true });
  const freshOwner = await browser.newContext({ ignoreHTTPSErrors: true });
  const owner = await browser.newContext({ ignoreHTTPSErrors: true });

  const setup = await operation(candidate, fresh, ['bootstrap']);
  await start(candidate, fresh);
  await request(visitor, origin, '/ar');
  await enroll(freshOwner, origin, setup, 'new installation');
  await freshOwner.close();
  await stop();
  console.log('Fresh candidate install reached readiness and completed owner sign-in.');

  const oldSetup = await operation(previous, live, ['bootstrap']);
  await start(previous, live);
  const ownerPage = await enroll(owner, origin, oldSetup, 'previous release');
  const fixture = await seedPrevious(owner, origin);
  const before = await inspect(owner, visitor, origin, fixture);
  const snapshot = previous.image
    ? '/backups/pre-upgrade.zip'
    : resolve(work, 'backups/pre-upgrade.zip');
  await operation(previous, live, ['backup', '--file', snapshot]);
  await stop();

  await start(candidate, live);
  assert.deepEqual(await inspect(owner, visitor, origin, fixture), before);
  await owner.clearCookies();
  await ownerPage.goto(origin + '/en/login');
  await ownerPage.getByTestId('passkey-login').click();
  await ownerPage
    .getByRole('heading', { name: smokeTranslator('en')('auth.security'), exact: true })
    .waitFor();
  const write = await author(owner, origin);
  await write('PUT', content, {
    data: {
      expected_version: before.version,
      kind: 'article',
      source_locale: 'en',
      slug: 'upgrade-proof',
      title: 'Candidate-only revision',
      markdown: 'This change is after the pre-upgrade backup.',
    },
  });
  await stop();
  console.log(
    'Upgrade preserved the live URL, draft and live revisions, media bytes, enabled extension and sign-in.',
  );

  // Rehearse rejection of the candidate after a write. Use the old binary and
  // its backup in a new data root. The candidate data stays in its own root.
  await operation(previous, restored, ['restore', '--file', snapshot]);
  await start(previous, restored, 503);
  await request(visitor, origin, publicArticle, {}, 503);
  await request(owner, origin, '/api/v1/security/factors', {}, 401);
  await operation(previous, restored, ['resume'], 1);
  const recovery = await operation(previous, restored, ['recover']);
  const recovered = await browser.newContext({ ignoreHTTPSErrors: true });
  await enroll(recovered, origin, recovery, 'rollback');
  await operation(previous, restored, ['resume']);
  await request(visitor, origin, '/readyz');
  assert.deepEqual(await inspect(recovered, visitor, origin, fixture), before);
  await stop();
  console.log(
    'Rollback restored the old snapshot into a separate root, invalidated the old session, and reopened after re-enrollment.',
  );
} finally {
  await browser?.close();
  await runtime?.close();
  await rm(work, { recursive: true, force: true });
}
