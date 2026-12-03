import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { resolve } from 'node:path';

// Runs against an isolated instance with a virtual owner and a local callback intercept.
export async function smokeOAuth({ context, page, origin, root, locale, t }) {
  const state = await (await context.request.get(origin + '/api/v1/session')).json();
  const headers = { Origin: origin, 'X-CSRF-Token': state.csrf };
  const collection = 'oauth-course-' + locale;
  const otherCollection = 'ungranted-oauth-course-' + locale;
  const title = { en: 'Editorial course', ar: 'دورة التحرير', fr: 'Cours éditorial' }[locale];
  for (const [key, name] of [
    [collection, title],
    [otherCollection, 'Unrelated course'],
  ]) {
    const created = await context.request.put(origin + `/api/v1/collections/${key}/${locale}`, {
      headers,
      data: { expected_version: 0, kind: 'learning', title: name, slug: key },
    });
    assert.equal(created.status(), 200, await created.text());
  }
  const label = 'Editorial MCP parent';
  const parentResponse = await context.request.post(origin + '/api/v1/security/publisher-tokens', {
    headers,
    data: { label, scopes: ['draft'], collections: [collection], allow_articles: false, days: 1 },
  });
  assert.equal(parentResponse.status(), 201);
  const parent = await parentResponse.json();
  const callback = 'https://chatgpt.com/connector_platform_oauth_redirect';
  const registration = await context.request.post(origin + '/oauth/register', {
    data: { redirect_uris: [callback], token_endpoint_auth_method: 'none' },
  });
  assert.equal(registration.status(), 201);
  const client = await registration.json();
  const resource = origin + '/api/v1/publisher/mcp';
  const ownerSecurity = origin + `/${locale}/admin/security`;
  await page.route(callback + '**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<p>Callback intercepted by local test.</p>',
    }),
  );

  async function consent(screenshot) {
    const verifier = randomBytes(32).toString('base64url');
    const clientState = randomBytes(16).toString('hex');
    const query = new URLSearchParams({
      client_id: client.client_id,
      redirect_uri: callback,
      response_type: 'code',
      resource,
      scope: 'publisher offline_access',
      state: clientState,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
    });
    const authorization = await context.request.get(origin + '/oauth/authorize?' + query, {
      maxRedirects: 0,
    });
    assert.equal(authorization.status(), 302);
    const consentURL = new URL(authorization.headers().location, origin);
    consentURL.pathname = `/${locale}/admin/oauth`;
    await page.goto(consentURL.href);
    await page.getByRole('heading', { name: t('oauth.title'), exact: true }).waitFor();
    await page.getByLabel(t('oauth.parentToken'), { exact: true }).selectOption(parent.id);
    await page.getByText(title, { exact: true }).waitFor();
    await page.getByText(t('publisher.draft'), { exact: true }).waitFor();
    assert.equal(await page.getByText(t('publisher.publish'), { exact: true }).count(), 0);
    if (screenshot) {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({
        path: resolve(root, `frontend/test-results/publisher-consent-${locale}.png`),
        fullPage: true,
      });
    }
    await page.getByRole('button', { name: t('oauth.allow'), exact: true }).click();
    await page.waitForURL((url) => url.origin === 'https://chatgpt.com');
    const returned = new URL(page.url());
    assert.ok(returned.searchParams.get('state') === clientState);
    assert.ok(returned.searchParams.get('iss') === origin);
    const exchange = await context.request.post(origin + '/oauth/token', {
      form: {
        grant_type: 'authorization_code',
        client_id: client.client_id,
        redirect_uri: callback,
        code: returned.searchParams.get('code'),
        code_verifier: verifier,
        resource,
      },
    });
    assert.equal(exchange.status(), 200);
    return exchange.json();
  }

  async function invoke(credential, name, args, status = 200) {
    const response = await context.request.post(resource, {
      headers: {
        Authorization: 'Bearer ' + credential.access_token,
        Accept: 'application/json, text/event-stream',
        'MCP-Protocol-Version': '2025-11-25',
      },
      data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } },
    });
    assert.equal(response.status(), 200);
    const envelope = await response.json();
    const result = JSON.parse(envelope.result.content[0].text);
    assert.equal(result.status, status, JSON.stringify(result));
    return result.data;
  }

  const key = 'oauth-browser-' + locale;
  const draft = {
    expected_version: 0,
    kind: 'lesson',
    source_locale: locale,
    title: 'OAuth private browser check',
    slug: key,
    markdown: 'Private draft.',
    collection_key: collection,
    position: 1,
  };
  const draftPath = origin + `/api/v1/publisher/content/${key}/${locale}`;
  try {
    const credential = await consent(true);
    const access = await invoke(credential, 'get_publishing_access', { locale });
    assert.deepEqual(access.collection_destinations, [{ key: collection, title, locale }]);
    assert.deepEqual(access.collections, [collection]);
    assert.deepEqual(access.scopes, ['draft']);
    assert.equal(access.credential, 'oauth_grant');
    assert.equal(access.expires_at, parent.expires_at);
    assert.equal(access.allow_articles, false);
    assert.equal(
      (
        await context.request.get(draftPath, {
          headers: { Authorization: 'Bearer ' + credential.access_token },
        })
      ).status(),
      401,
    );
    await invoke(
      credential,
      'save_draft',
      {
        key,
        locale,
        idempotency_key: 'denied',
        draft: { ...draft, collection_key: otherCollection },
      },
      403,
    );
    const saved = await invoke(credential, 'save_draft', {
      key,
      locale,
      idempotency_key: key,
      draft,
    });
    await invoke(
      credential,
      'publish_revision',
      {
        key,
        locale,
        idempotency_key: 'publish-denied',
        publication: { expected_version: saved.version, revision_id: saved.revision_id },
      },
      403,
    );

    await page.goto(ownerSecurity);
    const connection = page
      .locator('section')
      .filter({ has: page.getByRole('heading', { name: t('oauth.connections'), exact: true }) })
      .last();
    await connection.getByText(label, { exact: true }).waitFor();
    await connection.getByText(title, { exact: true }).waitFor();
    const tokenRow = page.getByRole('listitem').filter({
      has: page.getByRole('heading', { name: label, exact: true }),
    });
    const dependent = tokenRow.getByText(t('publisher.connectedCount', { n: 1 }), { exact: true });
    await dependent.waitFor();
    const disconnect = connection.getByRole('button', { name: t('oauth.disconnect'), exact: true });
    await disconnect.click();
    await disconnect.waitFor({ state: 'detached' });
    await dependent.waitFor({ state: 'detached' });
    const denied = (grant) =>
      context.request.post(resource, {
        headers: { Authorization: 'Bearer ' + grant.access_token },
        data: {},
      });
    assert.equal((await denied(credential)).status(), 401);
    assert.equal(
      (
        await context.request.get(draftPath, {
          headers: { Authorization: 'Bearer ' + parent.secret },
        })
      ).status(),
      200,
    );

    const second = await consent(false);
    await invoke(second, 'get_publishing_access', { locale });
    await page.goto(ownerSecurity);
    await dependent.waitFor();
    await connection.getByText(label, { exact: true }).waitFor();
    await tokenRow.getByRole('button', { name: t('publisher.revoke'), exact: true }).click();
    await connection.getByText(t('oauth.none'), { exact: true }).waitFor();
    assert.equal((await denied(second)).status(), 401);
  } finally {
    await page.unroute(callback + '**');
  }
}
