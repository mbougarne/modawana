import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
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
import { smokeLearning } from '../smoke-learning.mjs';
import { smokeTranslator } from '../smoke-i18n.mjs';

const root = resolve(import.meta.dirname, '../..');
const require = createRequire(resolve(root, 'frontend/package.json'));
const { chromium } = require('playwright');
const archive = process.argv[2];
if (!archive) {
  throw new Error('Usage: node scripts/release/smoke-restore.mjs RELEASE_ARCHIVE');
}
process.umask(0o077);

const receipt = '/api/v1/owner/backup-receipt';
const themePath = 'themes/pack-example/theme.json';
const sha256 = (body) => createHash('sha256').update(body).digest('hex');
const unix = () => Math.floor(Date.now() / 1000);

function query(data, sql) {
  return execFileSync('sqlite3', ['-readonly', resolve(data, 'blog.sqlite'), sql], {
    encoding: 'utf8',
  }).trim();
}

async function artifactHashes(data) {
  const rows = query(
    data,
    'SELECT markdown_path,sha256 FROM revisions UNION SELECT storage_key,sha256 FROM media ORDER BY 1;',
  );
  const results = {};
  for (const row of rows.split('\n')) {
    const [path, expected] = row.split('|');
    const hash = sha256(await readFile(resolve(data, path)));
    assert.equal(hash, expected, 'stored artifact hash');
    results[path] = hash;
  }
  for (const path of [themePath, 'plugins/example/manifest.json', 'plugins/example/plugin.wasm']) {
    results[path] = sha256(await readFile(resolve(data, path)));
  }
  return results;
}

const work = await mkdtemp(resolve(tmpdir(), 'modawana-encrypted-drill-'));
let runtime;
let browser;
try {
  const release = await loadRelease(archive, resolve(work, 'release'));
  const commit = release.manifest.source_commit;
  const live = resolve(work, 'live');
  const restored = resolve(work, 'restored');
  const staging = resolve(work, 'backup-staging');
  const copy = resolve(work, 'simulated-remote');
  for (const folder of [live, staging, copy]) {
    await mkdir(folder, { mode: 0o700 });
  }
  await cp(resolve(release.source, 'examples/plugins/example'), resolve(live, 'plugins/example'), {
    recursive: true,
  });
  await mkdir(resolve(live, 'themes/pack-example'), { recursive: true });
  await cp(resolve(release.source, 'examples', themePath), resolve(live, themePath));
  runtime = await startUpgradeRuntime(work);
  const { origin, start, stop, operation } = runtime;
  browser = await chromium.launch({ args: ['--host-resolver-rules=MAP localhost 127.0.0.1'] });
  const owner = await browser.newContext({ ignoreHTTPSErrors: true });
  const visitor = await browser.newContext({ ignoreHTTPSErrors: true });
  const setup = await operation(release, live, ['bootstrap']);
  await start(release, live);
  const page = await enroll(owner, origin, setup, 'source');
  const write = await author(owner, origin);
  const fixture = await seedSite(owner, origin);
  await write('PUT', '/api/v1/owner/store/settings', {
    data: { version: 1, enabled: true, currency: 'USD' },
  });
  const expectedTheme = await readFile(resolve(live, themePath));
  await write('POST', '/api/v1/settings/theme-packs/pack-example/approve', {
    data: { expected_revision: '', expected_checksum: sha256(expectedTheme) },
  });
  const { secret } = await (
    await write(
      'POST',
      '/api/v1/security/publisher-tokens',
      {
        data: {
          label: 'Restore rehearsal',
          scopes: ['draft'],
          collections: [],
          allow_articles: true,
          days: 1,
        },
      },
      201,
    )
  ).json();
  const publisher = { headers: { Authorization: 'Bearer ' + secret } };
  const publisherPath = content.replace('/content/', '/publisher/content/');
  await request(visitor, origin, publisherPath, publisher);
  await request(visitor, origin, '/api/v1/publisher/session', publisher);
  const progress = await smokeLearning({
    context: owner,
    origin,
    root,
    locale: 'en',
    t: smokeTranslator('en'),
    retainProgress: true,
  });
  const reader = await browser.newContext({
    ignoreHTTPSErrors: true,
    storageState: progress.storageState,
  });
  await request(reader, origin, progress.lockedPath);
  const before = await inspect(owner, visitor, origin, fixture);
  const hashes = await artifactHashes(live);
  const themeApproval = 'SELECT id,checksum,revision FROM theme_packs ORDER BY id';
  const approvedTheme = query(live, themeApproval);
  assert.match(approvedTheme, /^pack-example\|/);
  const clearedTables = [
    'passkeys',
    'sessions',
    'api_tokens',
    'learning_identities',
    'learning_attempts',
    'learning_completion',
  ];
  for (const table of clearedTables) {
    assert.ok(
      Number(query(live, 'SELECT count(*) FROM ' + table)) > 0,
      'source populated ' + table,
    );
  }
  const receiptStatus = async () => (await request(owner, origin, receipt)).json();
  assert.deepEqual(await receiptStatus(), { latest: null, last_restore: null });
  await request(visitor, origin, receipt, {}, 401);

  // Real encryption and decryption. A local directory stands in for remote storage.
  const identity = resolve(work, 'age-identity');
  execFileSync('age-keygen', ['-o', identity], { stdio: 'ignore' });
  const recipient = execFileSync('age-keygen', ['-y', identity], { encoding: 'utf8' }).trim();
  async function backup(name, snapshotStart) {
    const zip = resolve(staging, name + '.zip');
    const encrypted = zip + '.age';
    const retrieved = resolve(copy, name + '.zip.age');
    await operation(release, live, ['backup', '--file', zip]);
    execFileSync('age', ['-r', recipient, '-o', encrypted, zip]);
    await cp(encrypted, retrieved);
    await rm(zip);
    await rm(encrypted);
    await operation(release, live, [
      'backup-receipt',
      'backup',
      '--file',
      retrieved,
      '--release',
      commit,
      '--started-at',
      String(snapshotStart),
    ]);
    return retrieved;
  }

  const encrypted = await backup('older', unix() - 25 * 3600);
  const status = await receiptStatus();
  assert.equal(status.latest.release, commit);
  assert.equal(status.latest.stale, true);
  assert.equal(status.latest.restore, undefined);
  for (const locale of ['en', 'ar', 'fr']) {
    const t = smokeTranslator(locale);
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(origin + '/' + locale + '/admin/transfer');
    const section = page.getByRole('region', { name: t('backupReceipt.title') });
    await section.getByText(t('backupReceipt.stale'), { exact: true }).waitFor();
    await section.getByText(t('backupReceipt.untested'), { exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    );
  }
  const drillStart = unix();
  const decrypted = resolve(work, 'decrypted.zip');
  await stop();
  execFileSync('age', ['-d', '-i', identity, '-o', decrypted, encrypted]);
  await operation(release, restored, ['restore', '--file', decrypted]);
  await start(release, restored, 503);
  await request(visitor, origin, publicArticle, {}, 503);
  await request(visitor, origin, '/readyz', {}, 503);
  await request(visitor, origin, '/api/v1/publisher/session', publisher, 503);
  const visitorPage = await visitor.newPage();
  for (const locale of ['en', 'ar', 'fr']) {
    const t = smokeTranslator(locale);
    const response = await visitorPage.goto(origin + '/' + locale);
    assert.equal(response.status(), 503);
    assert.equal(response.headers()['content-language'], locale);
    assert.equal(response.headers()['retry-after'], '60');
    assert.equal(
      await visitorPage.locator('html').getAttribute('dir'),
      locale === 'ar' ? 'rtl' : 'ltr',
    );
    await visitorPage.getByRole('heading', { name: t('maintenance.title'), exact: true }).waitFor();
    assert.equal(await visitorPage.getByRole('status').innerText(), t('maintenance.message'));
  }
  await request(visitor, origin, '/api/v1/owner/recovery-checklist', {}, 401);
  await request(owner, origin, '/api/v1/security/factors', {}, 401);
  await operation(release, restored, ['resume'], 1);
  for (const table of clearedTables) {
    assert.equal(query(restored, 'SELECT count(*) FROM ' + table), '0', table);
  }
  assert.deepEqual(await artifactHashes(restored), hashes);
  assert.equal(query(restored, themeApproval), approvedTheme);
  assert.equal(query(restored, 'SELECT count(*) FROM backup_receipts'), '0');
  const recovery = await operation(release, restored, ['recover']);
  const recovered = await browser.newContext({ ignoreHTTPSErrors: true });
  const recoveredPage = await enroll(recovered, origin, recovery, 'isolated restore');
  const tRecovery = smokeTranslator('en');
  const recoveryPanel = recoveredPage.getByRole('region', {
    name: tRecovery('maintenance.checklist'),
  });
  await recoveryPanel.getByText(tRecovery('maintenance.paused'), { exact: true }).waitFor();
  await recoveryPanel.getByText(tRecovery('maintenance.publisher'), { exact: true }).waitFor();
  await recoveryPanel.getByText(tRecovery('maintenance.paymentReview'), { exact: true }).waitFor();
  const recoveryStatus = async () =>
    (await request(recovered, origin, '/api/v1/owner/recovery-checklist')).json();
  assert.equal((await recoveryStatus()).checkout_enabled, false);
  await operation(release, restored, ['resume']);
  await request(visitor, origin, '/readyz');
  await recoveredPage.reload();
  await recoveryPanel.getByText(tRecovery('maintenance.resumed'), { exact: true }).waitFor();
  const reopened = await recoveryStatus();
  assert.equal(reopened.payment_review, true);
  assert.equal(reopened.checkout_enabled, false);
  assert.deepEqual(await inspect(recovered, visitor, origin, fixture), before);
  await request(visitor, origin, publisherPath, publisher, 401);
  await request(visitor, origin, '/api/v1/publisher/session', publisher, 401);
  const locked = await request(reader, origin, progress.lockedPath, {}, 403);
  assert.doesNotMatch(await locked.text(), /PROTECTED FOURTH/);
  await stop();

  await operation(release, live, [
    'backup-receipt',
    'restore',
    '--file',
    encrypted,
    '--release',
    commit,
    '--started-at',
    String(drillStart),
    '--reconnect',
    'publisher',
  ]);
  await backup('newer', unix());
  await start(release, live);
  const updated = await receiptStatus();
  assert.equal(updated.latest.stale, false);
  assert.equal(updated.latest.restore, undefined);
  assert.equal(updated.last_restore.verified_at, status.latest.verified_at);
  assert.equal(updated.last_restore.release, commit);
  assert.deepEqual(updated.last_restore.restore.reconnect, ['owner', 'publisher']);
  assert.ok(updated.last_restore.restore.data_loss_window_seconds >= 25 * 3600);
  assert.equal(
    updated.last_restore.restore.elapsed_seconds,
    updated.last_restore.restore.verified_at - drillStart,
  );
  await page.goto(origin + '/en/admin/transfer');
  const t = smokeTranslator('en');
  await page.getByRole('heading', { name: t('backupReceipt.lastRestore') }).waitFor();
  await page.getByText(t('backupReceipt.service.publisher')).waitFor();

  console.log('Native package ' + release.manifest.version + ' at ' + commit);
  console.log(
    'Same-release isolated restore verified artifact hashes, draft/live pointers, approved theme and plugin, maintenance, virtual passkey recovery, publisher revocation and reader progress invalidation.',
  );
  console.log(
    'Receipt verified owner access, empty/stale/untested states and retained drill history. Remote storage was simulated. Physical credentials were outside this run.',
  );
  console.log(
    'Recorded drill duration in seconds: ' + updated.last_restore.restore.elapsed_seconds,
  );
} finally {
  await browser?.close();
  await runtime?.close();
  await rm(work, { recursive: true, force: true });
}
