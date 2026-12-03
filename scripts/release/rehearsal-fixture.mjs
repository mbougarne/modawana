import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { verifyPackage } from './verify-package.mjs';
import { smokeTranslator } from '../smoke-i18n.mjs';

const root = resolve(import.meta.dirname, '../..');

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

async function seedSite(context, origin) {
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

export { loadRelease, enroll, author, request, seedSite, inspect, content, publicArticle };
