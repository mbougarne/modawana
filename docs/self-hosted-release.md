# Self-hosted releases and extension catalog

[العربية](self-hosted-release.ar.md) · [Documentation](README.md)

## Native packages

Build an MIT release from a clean checkout of the versioned source. Use the Go
and Node versions pinned in the repository and the npm version in [deployment](deployment.md).
Use the same OS, architecture and build environment for independent comparisons.

```sh
node scripts/project.mjs install
node scripts/project.mjs check
node scripts/project.mjs build
go -C backend mod download
node scripts/release/notices.mjs
node scripts/release/package.mjs vX.Y.Z
node scripts/release/check-reproducible.mjs vX.Y.Z
```

Publish the archive and its `.sha256` together. Compare SHA-256 with the value
obtained from the trusted release channel before extracting. On Linux, run
`sha256sum -c vX.Y.Z.tar.gz.sha256` next to the archive. On macOS use
`shasum -a 256 -c vX.Y.Z.tar.gz.sha256`. `release.json` identifies the source
commit, dirty checkout status, target, toolchains and every shipped file hash.
Stable archive order, permissions, timestamps and ownership make repacking
byte-for-byte reproducible with the same build inputs. For an independent build,
repeat the commands from a second clean checkout of the same commit and compare
the archive SHA-256. Ship clean-source builds with the corresponding source tag.

Maintainers can run **Self-hosted release candidate** from `main` in GitHub Actions.
Enter the intended version, such as `v0.1.0-rc.1`. The workflow checks out the
selected commit twice, builds both Linux x86-64 archives, compares their bytes,
and tests the packaged server and signed catalog installation. Download the
verified archive and checksum from the run artifacts. Use that run's source commit
for the release tag after completing the publication review. Catalog signing
with the production key and release publication are separate maintainer steps.

Extract into a versioned directory and set the private environment described in
[deployment](deployment.md). Point `BLOG_FRONTEND_DIST` at the extracted
`frontend` directory and `BLOG_DATA_ROOT` at a separate private persistent
directory. Start the extracted `blog` binary. On a clean installation, run
`blog bootstrap` with the same environment and complete owner enrollment.
For an upgrade, take and verify the backup using the old binary, stop it, and
start the candidate from its own directory with the same data root. Confirm
`blog ready`, owner sign-in, content, media and enabled extensions. For
incompatible migrations use the old binary and its pre-upgrade backup, restored
into a fresh directory following [recovery](operations/recovery.md).
See [release readiness](release-readiness.md) for the public release review.

### Qualify an upgrade and rollback

Run **Self-hosted upgrade qualification** on the candidate revision. Its
baseline is the Linux x86-64 `v0.1.0-rc.1` archive from
[the verified release-candidate run](https://github.com/mbougarne/modawana/actions/runs/45888121361)
at commit `758f12acf0d1323ebda335a565066ea304094756`. The workflow verifies the
archive checksum and clean source identity, builds the candidate from a clean
checkout, and builds both container images from their corresponding source
revisions. Keep the previous version, source commit, and trusted archive
together when updating the supported baseline.

The rehearsal installs the candidate on an empty site and signs in, then
creates a published article, a private revision, media and an enabled extension
on the previous release. It takes a snapshot with the previous release and
stops its writer before starting the candidate on the same data. It checks the
public URL, revision IDs, media bytes, the extension's public route and owner
sign-in. It then simulates rejecting the candidate after a write, restores the
old snapshot to a separate data directory with the old release, and reopens
after fresh enrollment. The old snapshot excludes the candidate-only write.

Record the successful run with the exact archive versions, source commits and
container image IDs in its summary. The workflow uses an isolated Linux
x86-64 site and a simulated passkey. Qualify the actual installation's target,
proxy, storage and recovery method separately before deploying.

| Component | Compatibility |
| --- | --- |
| Native archive | Match target OS and CPU in `release.json`. Linux x86-64 is exercised in CI. |
| Runtime | Go binaries, Webpack assets, local SQLite and immutable files. Node is only needed for building or catalog publishing. |
| First-party modules | Social publishing, analytics, editorial AI, store and PayPal are built into the host. Optional providers need installation-specific credentials. |
| WASI extensions | Plugin manifest schema 1, with host API 7 workspaces, API 8 declarative page blocks and API 9 builder recipes. The package ships Booking requests, Builder sampler, and a TypeScript source example. |
| Themes | Public pack API 1 (host partials and scoped CSS) and API 2 (host layouts and tokens). The package ships a sample API 2 pack. |
| Catalog | Index schemas 1 and 2, detached Ed25519 signature, SHA-256 package digests. Local checksum approval is also supported. |

## Publish the curated catalog

The release includes `examples/catalog-spec.json` for the first-party sample
plugins and theme. Include only reviewed extensions and use a new version for
changed bytes. A plugin bundle is a ZIP of regular files, headed by
`manifest.json` and its WASM module at the ZIP root. A theme bundle is its
original `theme.json`. From the extracted release directory, prepare the ZIP
and sign the index with an offline Ed25519 key. Choose a future UTC expiry.

```sh
(cd examples/plugins/example && zip -X ../../plugin-example.zip manifest.json plugin.wasm)
(cd examples/plugins/booking-requests && zip -X ../../plugin-booking-requests.zip manifest.json plugin.wasm)
node scripts/release/catalog.mjs index examples/catalog-spec.json catalog.json "$CATALOG_EXPIRY"
node scripts/release/catalog.mjs sign catalog.json /private/catalog-signing.pem release-1 catalog.sig.json
node scripts/release/catalog.mjs keyring /private/catalog-public.pem release-1 trusted-keys.json
```

Publish the catalog, its detached signature and all referenced bundles.
Distribute the public key independently through a trusted channel. Compare its
fingerprint with the curator's authenticated value before adding it to your
local keyring. Keep the signing key offline and outside Git. A keyring accepts
multiple key IDs. To rotate a key, authenticate the new public key, add it to
`keys`, and publish a new signature with its ID. To revoke a key, add its ID to
`revoked` and remove it from `keys`. A revoked ID is rejected even if its key
remains present. Replace cached catalogs and review previously installed versions
from that key. Revocation affects subsequent verification. Use the dashboard to
disable affected plugins or switch away from an affected theme.

### Show the catalog in the dashboard

Place `catalog.json`, `catalog.sig.json` and the operator's authenticated
`trusted-keys.json` in `extension-catalog/` under `BLOG_DATA_ROOT`, as readable
regular files. The **Plugins** directory rechecks the signature, keyring and
expiry on each load. It lists only plugin releases from the verified current
index. An expired or invalid index shows a notice alongside the local inventory.
The directory is read-only. The offline installer checks trust, expiry and the
exact bundle again before approval.

To make a plugin release searchable by purpose, add an optional `discovery`
object to its entry in the catalog spec. The index command emits schema 2 when
an entry includes discovery metadata or release details and schema 1 otherwise. Clients and offline
installers need schema 2 support to read the new index.

```json
{
  "title": { "en": "Booking inbox", "ar": "صندوق طلبات الحجز" },
  "purpose": { "en": "Organize booking requests" },
  "categories": { "en": ["Scheduling"], "ar": ["الجدولة"] }
}
```

Use supported locale codes for each map and provide at least one field. Titles
allow 120 characters and purposes 320. Each locale can include up to eight
category labels of up to 48 characters. The signature binds these labels to
the exact catalog entry and package digest.

### Describe an individual release

A plugin entry may also include `details` in its catalog spec. Supported fields
are `publisher`, `maintainer`, `license`, an HTTPS `support` URL, localized
`instructions` and `release_notes`, and `permissions` with the bundle manifest's
capability names. The installer checks declared permissions against the bundle
before creating a review. Omit information that the curator cannot confirm.

Each `examples` entry supports a localized `title`, `description`, and one
optional PNG. Use `image.file` relative to the spec and supply localized
`image.alt`. The index command records the filename, byte count and SHA-256.
Publish the PNGs beside the catalog assets. To display a verified image, place
its exact bytes at `extension-catalog/media/<package-sha256>/<filename>` under
the data root. Images may be up to 2 MiB and 1920 × 1080 pixels.

A package link identifies the plugin ID, version and package SHA-256. The host
rechecks the current catalog on package and image reads. A superseded digest,
expired signature, or changed image cannot be served through the saved link.

### Fulfill an owner’s installation request

During the offline review window, use `./blog extension requests` to list
requests, or `./blog extension decline --request "$REQUEST_ID"` to decline one.
Preview and install a request with the authenticated keyring and the exact bundle:

```sh
./blog extension preview --request "$REQUEST_ID" --catalog catalog.json \
  --signature catalog.sig.json --keyring trusted-keys.json --bundle plugin.zip
./blog extension install --request "$REQUEST_ID" --catalog catalog.json \
  --signature catalog.sig.json --keyring trusted-keys.json --bundle plugin.zip \
  --approve "$REVIEW_SHA256"
```

Installation and the installed status commit together. Repeating the exact
completed request returns its review receipt. If installation fails, use a
fresh preview before retrying. A changed catalog digest requires a request
for the new digest.

To use local checksum approval, deliberately stage the reviewed files in
`plugins/<slug>/` and run the same command with `link-staged` in place of
`install`. The operator's staged files must match the exact verified bundle.
The owner can then approve that candidate from **Plugins** using the existing
checksum approval. The request reports installed once those files are approved.

## Preview, approve and recover

On the self-host, save the catalog, signature, trusted keyring and exact bundle
locally. Back up the installation before upgrading an extension. Stop the
service and use its normal runtime user, environment and `BLOG_DATA_ROOT`.

```sh
./blog extension preview --catalog catalog.json --signature catalog.sig.json \
  --keyring trusted-keys.json --bundle examples/plugin-example.zip \
  --kind plugin --id example --version 0.1.0
./blog extension install --catalog catalog.json --signature catalog.sig.json \
  --keyring trusted-keys.json --bundle examples/plugin-example.zip \
  --kind plugin --id example --version 0.1.0 --approve "$REVIEW_SHA256"
```

Read the previous and proposed manifests, especially capabilities, routes,
HTTPS hosts and migrations. `applied_migrations` counts the already-applied
prefix of the candidate's migration list. Set `REVIEW_SHA256` to the printed
`review_sha256` only after reviewing. Install verifies the current trust and
catalog again, checks the pinned bundle, and binds approval to the same
installation revision. For a theme, pass `--kind theme --id pack-example
--version 1.0.0 --bundle examples/themes/pack-example/theme.json`.
Retain the installation output in your private release records so you can trace
installed packages to the signing key during a revocation.

A newly approved plugin stays disabled until enabled in the dashboard. An
enabled plugin upgrade runs pending migrations in the approval transaction.
An incompatible package, stale review or migration failure leaves the approved
version and its data intact. Approved versions live in checksum-addressed
directories and are rechecked at runtime. Start the server to use the approved
version. Select a new theme in the dashboard as usual. To install a local plugin
or theme, use the existing dashboard checksum approval flow described in
[plugins](plugins.md) and [owner tools](owner-tools.md).

Disable a plugin from **Plugins** to stop its routes and jobs while keeping its
data. Export extension data with `blog backup --file /absolute/pre-upgrade.zip`.
The backup includes approved matching files, plugin storage and settings and
theme approvals. Keep it encrypted. Plugin secrets need separate reprovisioning.
To recover after an applied migration, restore the pre-upgrade backup into a
fresh data directory using the matching Modawana release and follow the
[re-enrollment and resume steps](operations/recovery.md).
