import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export async function smokePluginWorkspace({ context, origin, root, data, locale, t }) {
  const slug = 'workspace-smoke';
  const directory = resolve(data, 'plugins', slug);
  await mkdir(directory, { mode: 0o700, recursive: true });
  await writeFile(
    resolve(directory, 'manifest.json'),
    JSON.stringify({
      schema_version: 1,
      host_api_version: 7,
      slug,
      name: 'Workspace smoke test',
      version: '1',
      module: 'plugin.wasm',
      capabilities: ['workspace'],
      workspace: {
        version: 1,
        key: 'requests',
        label: { en: 'Requests', ar: 'الطلبات', fr: 'Demandes' },
        title_field: 'name',
        initial_state: 'pending',
        fields: [{ key: 'name', label: { en: 'Name' }, type: 'text', required: true }],
        states: [
          { key: 'pending', label: { en: 'Pending' } },
          { key: 'confirmed', label: { en: 'Confirmed' } },
        ],
        actions: [
          { key: 'confirm', label: { en: 'Confirm request' }, from: ['pending'], to: 'confirmed' },
        ],
      },
    }),
    { mode: 0o600 },
  );
  // This contract contributes metadata only. A valid empty Wasm module has no host access.
  await writeFile(resolve(directory, 'plugin.wasm'), Buffer.from('0061736d01000000', 'hex'), {
    mode: 0o600,
  });
  const { csrf } = await (await context.request.get(origin + '/api/v1/session')).json();
  const { items } = await (await context.request.get(origin + '/api/v1/plugins')).json();
  const candidate = items.find((item) => item.slug === slug);
  assert.ok(candidate?.candidate_checksum);
  const headers = { Origin: origin, 'X-CSRF-Token': csrf };
  const installed = await context.request.post(origin + '/api/v1/plugins/' + slug + '/install', {
    headers,
    data: { expected_version: 0, candidate_checksum: candidate.candidate_checksum },
  });
  assert.equal(installed.status(), 200, await installed.text());
  const approval = await installed.json();
  const enabled = await context.request.post(origin + '/api/v1/plugins/' + slug + '/enable', {
    headers,
    data: { expected_version: approval.row_version },
  });
  assert.equal(enabled.status(), 200, await enabled.text());
  const page = await context.newPage();
  try {
    const pack = `/${locale}/admin/plugins/local/${slug}`;
    const response = await page.goto(origin + pack);
    assert.equal(response.status(), 200);
    await page.getByRole('link', { name: t('pluginWorkspace.open'), exact: true }).click();
    await page.waitForURL(origin + pack + '/workspace');
    const direct = await page.reload();
    assert.equal(direct.status(), 200);
    await page.getByRole('button', { name: t('pluginWorkspace.new'), exact: true }).click();
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Sample request');
    await page.getByRole('button', { name: t('pluginWorkspace.create'), exact: true }).click();
    await page.getByRole('button', { name: t('pluginWorkspace.viewRecord'), exact: true }).click();
    const filter = page.getByLabel(t('pluginWorkspace.filter'), { exact: true });
    await filter.selectOption('pending');
    const item = page.getByRole('link', { name: 'Sample request', exact: true });
    await item.click();
    const confirm = page.getByRole('button', { name: 'Confirm request', exact: true });
    await confirm.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({
      path: resolve(root, `frontend/test-results/plugin-workspace-${locale}.png`),
      fullPage: true,
    });
    await confirm.click();
    await page
      .locator('.plugin-workspace')
      .getByText(t('pluginWorkspace.saved'), { exact: true })
      .waitFor();
    await item.waitFor({ state: 'detached' });
    await filter.selectOption('confirmed');
    await item.waitFor();
  } finally {
    await page.close();
  }
}
