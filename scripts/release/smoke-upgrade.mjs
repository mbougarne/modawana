import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import {
  loadRelease,
  enroll,
  author,
  request,
  seedSite,
  inspect,
  content,
  publicArticle,
} from './rehearsal-fixture.mjs';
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
  const fixture = await seedSite(owner, origin);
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
