# Blog and Notion delivery

[العربية](lesson-delivery.ar.md) · [Publisher](../api/publisher.md)

The Go publisher can deliver one lesson to a blog draft and a separate Notion page.
Each destination is checkpointed independently. A successful delivery is not repeated
because the other destination failed. There is no two-way synchronization of edits,
quizzes, or learner progress.

```sh
build/publisher deliver --input delivery.json --state-dir /var/lib/lesson-runner
```

Supply `BLOG_URL`, `BLOG_PUBLISHER_TOKEN`, and `NOTION_API_KEY` through the runner's
private environment. `BLOG_PUBLISHER_CA` optionally names a trusted CA file. The
Notion integration needs access to the configured parent page. A connected chat's
Notion access does not supply REST credentials to this process.

The manifest contains `key`, `locale`, `source_revision`, `notion_parent`,
`auto_publish` (start with false), and `draft` (the publisher DraftInput, including
Markdown). Use stable keys/revisions and an existing collection/position.
Translations remain drafts. Original-language auto-publication requires an explicitly
configured collection and a suitably scoped token; it cannot review assessments,
review translations, or activate gates.

Keep the state directory private, backed up and outside Git/release directories.
The ledger records IDs, versions, hashes and outcomes, not credentials or lesson
bodies. A per-key exclusive lock prevents overlapping workers and survives a crash.
Confirm no worker is running and inspect both destinations before removing a stale lock.

After interruption, reuse the exact manifest. The runner rejects changed sources,
destinations or hashes rather than overwriting independent edits. Blog requests
reuse stable idempotency keys. Notion pages use a stable `[key/locale]` title suffix
and source revision/hash marker; reconciliation paginates the parent's children.
Multiple matches or mismatched content stop delivery. After an uncertain create,
only reconciliation is allowed: no visible match is not proof creation failed.
Payloads larger than 500000 encoded JSON bytes are refused.

## Scheduled lesson receipts

In **Plugins → Scheduled lesson deliveries**, the owner can see each saved lesson's
source revision, publication review requirement, and the last confirmed result for
Modawana and Notion. A saved blog draft can coexist with an uncertain Notion result.
The blog receipt shows the confirmed revision ID and content version. The Notion
receipt links to the confirmed page. Older checkpoints can show confirmed outcomes
without a confirmation time.

Set `BLOG_LESSON_STATE_DIR` on the Modawana server to the absolute path of the
scheduler's private state directory for this site. For a separate runner, make the
directory available to the server through a read-only mount. Keep the directory at
`0700` and files at `0600`, readable by the server process. The view requires an
owner session and reads these files without requiring runner credentials. It
omits raw provider responses and lesson bodies.

To reconcile an uncertain delivery, run the command shown in the receipt on the
publisher runner with its normal credentials. Export `BLOG_LESSON_STATE_DIR` on
that runner or pass its absolute state path directly.

```sh
publisher resume --state-dir "$BLOG_LESSON_STATE_DIR" --key LESSON_KEY --locale LOCALE --revision SOURCE_REVISION
```

Resume loads the saved manifest and verifies the checkpoint for that exact source
revision and locale. It retains confirmed steps and reconciles an uncertain
Notion create against the saved marker. Inspect the parent page if the match is
missing, ambiguous, or mismatched, then run the same command after resolving it.
If state is missing or corrupt, inspect both destinations before restoring a
trusted checkpoint. For an interrupted worker, follow the stale-lock procedure
above. Refresh the receipt after recovery. Schedule configuration and retry
execution stay on the runner.

Verify a real two-destination delivery, a one-destination failure and duplicate-free
retry from the actual runner before enabling a schedule. See
[scheduled generation](remote-publishing.md) and [release checks](../release-readiness.md).
