# Local development

[العربية](getting-started.ar.md) · [Documentation](README.md)

Use the versions pinned in `.node-version`, `frontend/package.json`, and
`backend/go.mod`. Run all `scripts/project.mjs` commands from the repository root.
`install` runs `npm ci` in `frontend`; Go resolves modules when building or testing.

```sh
node scripts/project.mjs install
node scripts/project.mjs dev
```

The development proxy listens on `127.0.0.1:3000` and forwards requests to Go on
`127.0.0.1:8082`. Open `http://localhost:3000/en`, `/ar`, or `/fr`. Ctrl+C stops
the development server. The launcher prints the active data directory. By default,
all local checkouts and the setup and recovery commands use `$HOME/.local/share/modawana-dev`.
Set `BLOG_DATA_ROOT` to use a different absolute, private directory outside the
checkout. Use that same override in every terminal for that installation.

If startup lists earlier temporary databases, use the existing directory as
`BLOG_DATA_ROOT`. To adopt the persistent default, stop the earlier preview and
move its complete data directory to the default path while that path is unused.
Keep any separately configured `BLOG_AUTH_KEY_FILE` available. Existing owner
credentials live in the database. Use the regular passkey sign-in on subsequent
starts. The local passkey picker uses the credentials enrolled in the active database.

The development command builds Webpack assets before starting Go. Restart the command after editing Go, templates, or frontend
assets to load the changes.

## First owner

In a second terminal run `node scripts/project.mjs bootstrap`. Redeem the one-use,
ten-minute grant in the login page's local setup/recovery form using your private
email. Register a passkey and then sign in with it. No owner or content is seeded.
An existing owner signs in or recovers; bootstrap does not replace an account.

Chromium supports the development flow on HTTP `localhost`; browser behavior varies.
Keep the hostname consistent, since `localhost` and `127.0.0.1` are distinct origins.
If your browser/provider cannot enroll there, use trusted HTTPS below.

For automated-style local testing in Chrome, open DevTools → More tools → WebAuthn.
Enable the virtual environment and add a CTAP2 internal authenticator with resident
keys and user verification. Keep user verification and automatic presence enabled,
and keep DevTools open during enrollment and sign-in. This is a simulated factor;
it does not prove real phone/provider/security-key compatibility.

## Sample content for theme previews

To see how each public theme shows articles, pages, a course and products, stop the
development server and run `node scripts/project.mjs seed`, then start it again.
It writes, through the normal services, four articles (two translated into French
and Arabic and reviewed), two pages, a three-lesson course, categories, tags and
three store products with generated images, and enables the store. Every key starts
with `sample-`. The command needs the owner, runs only with `BLOG_ENV=development`,
refuses while a server uses the data directory, and stops if the samples already
exist. To start over, use a fresh development data directory.

## Trusted local HTTPS

Stop HTTP development first. With `mkcert` installed, create a trusted localhost
certificate outside Git. Installing its local CA may need operating-system permission.

```sh
mkdir -p /tmp/modawana-local-tls
chmod 700 /tmp/modawana-local-tls
mkcert -install
mkcert -cert-file /tmp/modawana-local-tls/cert.pem -key-file /tmp/modawana-local-tls/key.pem localhost 127.0.0.1
export BLOG_DEV_TLS_CERT=/tmp/modawana-local-tls/cert.pem
export BLOG_DEV_TLS_KEY=/tmp/modawana-local-tls/key.pem
node scripts/project.mjs dev:https
```

Open `https://localhost:3000/en/login`. Use `node scripts/project.mjs bootstrap:https`
in the second terminal, with the same data root. The launcher validates the key and
certificate before starting; it does not install a CA or weaken production cookies.

## Recovery and common problems

- Lost a development factor, or created the account without finishing enrollment:
  run `node scripts/project.mjs recover` (`recover:https` for HTTPS), refresh login,
  and redeem the new grant with the **same email**. Recovery revokes sessions and
  pending flows while preserving content. Register and test the replacement factor.
- A grant expires after ten minutes and is single-use. Keep it out of URLs, logs,
  screenshots, chat, and shell arguments.
- A changed RP ID/domain does not migrate existing passkeys. Use the documented
  [recovery procedure](owner-security.md); do not relax allowed origins.
- Port already in use: stop the previous development process. `BLOG_LISTEN_ADDR`
  can select another backend IP/port; the development proxy follows it.

For production use the [deployment guide](deployment.md). Development TLS and
virtual authenticators are testing tools, not production security configuration.
