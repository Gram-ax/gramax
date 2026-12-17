# Prepared GES Cloud e2e accounts

`scripts/ges-cloud-e2e.sh` creates an isolated database and a GitLab group of the run, creates a prepared
organization there for each Playwright worker with `bun scripts/ges-cloud-gitlab.ts provision`, waits for GES Cloud to
migrate the database, then runs `bun scripts/ges-cloud-db.ts seed` for each of them before starting Playwright. The seed
only writes to the run's database. The worker's `member` fixture uses the owner prepared for that worker:
the guarded DB command creates a real auth session and encrypts an organization-bound cookie with the service's
`ENTERPRISE_SERVICE_ENCRYPTION_KEY`. The fixture checks the user email, tools repository and workspace readiness.
It does not register or send an email code as setup for catalog, publishing or organization-settings tests.

The sign-up scenario still creates a new account through the UI. Email-code and returning-user scenarios test
the actual sign-in flow using the prepared owner when a successful login is required. Invitation-acceptance
scenarios still send real invitations and sign in their recipients. Role and deletion tests prepare disposable
active members or pending invitations directly in the DB; the preparation then updates the same role through
the existing member API to invalidate permission caches, and reloads the owner's page.

Each worker gets an organization of its own, chosen by its `parallelIndex`, so no worker sees another one's settings,
members, seats or subscription. Within a worker the specs share that organization, so the `ges-cloud` project keeps
fully parallel execution off: files run side by side, the tests of one file one after another. Test-created
invitations/members are removed after assertions. Publishing tests also remove their
temporary repository references and GitLab projects; the tools project goes with the run's group.

Run the complete suite from `e2e-pw`:

```sh
./scripts/ges-cloud-e2e.sh --retries=0 --max-failures=1
```

Run only the prepared-account smoke test from `e2e-pw`:

```sh
./scripts/ges-cloud-e2e.sh article.spec.ts --workers=1 --retries=0 --max-failures=1
```

`GES_E2E_WORKERS` sets how many workers run and how many accounts the stand prepares for them (default
`PLAYWRIGHT_WORKERS`, else 2). A `--workers` above it fails in the fixture: that worker has no account. Worker `i` gets:

| Setting | Value |
| --- | --- |
| Owner | `owner-e2e-<i+1>@example.com` |
| Organization | `e2e0<i+1>` |
| Workspace | `ws<i+1>` |
| Name | `GES_E2E_ORGANIZATION_NAME`, default `GES Cloud E2E` |

Workspace IDs are unique across organizations and accept at most 3 characters, so the stand prepares at most 9 accounts.

The seed creates an owner with full access and AI access, editor access to the workspace, the same active free
subscription and welcome credit as sign-up, organization settings, and a tools repository reference in both
`workspace_configs` and `repository_configs`. It also prices the models of `scripts/ges-cloud-ai-models.ts`: GES lists
only priced models.

The AI agent's chat goes through GES to `scripts/fake-ges-ai.ts`, which the stand starts in place of ges-ai. It offers
those models, one of them with reasoning efforts, and lists the requests it received at `GET /e2e/chat-requests`. By
default it answers at once with a text naming the model; a scenario named in the message (`E2E_AI_SCENARIOS`: HTTP 500,
a broken stream, no answer) picks another answer, since every worker shares the one fake. `seed-ai-wallet <amount>` sets
the prepared organization's AI wallet, a negative amount included; the agent's specs put it back to the welcome credit
after each test. `restrict-member <email>` puts a member into the restricted mode of a suspended subscription.

`GES_CLOUD_GITLAB_ROOT_GROUP` names the parent of the runs' groups. The stand replaces it with the run's own group,
`<parent>/run-<unix seconds>-<run id>`, so runs share nothing and may go side by side:

```text
<parent>/run-<unix seconds>-<run id>/e2e01/ws1/workspace-tools
<parent>/run-<unix seconds>-<run id>/e2e02/ws2/workspace-tools
```

`provision` creates the organization and workspace groups, the tools project and the organization's token with
the code a sign-up uses, and writes `GIT_SERVER_TOKEN` and `GIT_SERVER_TOKEN_EXPIRES_AT` to Vault under the organization's
ID, using the stand's `GES_CLOUD_VAULT_MOUNT_PATH`. Nothing has to be prepared by hand, and the Vault may start empty.

For a database already migrated by GES, the seed can also be run on its own with the stand's database variables:

```sh
GES_E2E_ACCOUNT=0 bun scripts/ges-cloud-db.ts seed
```

Run this command from `e2e-pw`; `GES_E2E_ACCOUNT` is the worker index of the account (default 0). `GES_CLOUD_DB_NAME` must identify a disposable `ges_e2e_<timestamp>_<run>` database;
the command rejects other database names. Repeating it with the same configuration does not duplicate the account
or subscription. Conflicting identities or namespaces fail instead of overwriting existing data. The seed is not
a reset of changes made by tests.

Teardown deletes the run's group with every organization in it, those signed up during the run included. A plain
`DELETE` only schedules a group for deletion, renaming it to `...-deletion_scheduled-<id>`, so teardown then removes it
permanently by that new path. A cancelled job never reaches teardown, so each run also deletes the groups of runs older
than `GES_E2E_GITLAB_MAX_AGE_HOURS` (default 6). Groups already scheduled for deletion are left to GitLab.

The `seed-member <json>` and `session <email>` DB commands are used internally by fixtures and enforce the same
disposable database-name guard. `session` accepts only an existing member of the worker's prepared organization; its cookie
is passed directly to the browser context without persisting an auth-state file.

## Widget storage with MinIO

The CI job starts a disposable MinIO service beside PostgreSQL and Vault, waits for readiness, creates the
`ges-cloud-widgets` bucket and exports `GES_CLOUD_WIDGETS_S3_*` before starting Cloud. It uses the pinned MinIO
image from the internal registry; no external bucket or additional CI secrets are needed. Each worker checks
the layouts of its own prepared organization.

`home-widgets.spec.ts` exercises the real Cloud API, PostgreSQL and MinIO, including rendering in a fresh browser
context and creating a text widget through the UI. It checks metadata returned by `get-user-settings`, separately loaded content, the
references stored in PostgreSQL (read with `e2e-pw/scripts/ges-cloud-widget-layout.ts`), unchanged content,
personal layouts and recovery after an object-storage outage. Tests clear the prepared owner's global and personal
layouts after each case; use the disposable database created by the e2e runner.

Configure a dedicated, existing test bucket for the Cloud process through `GES_CLOUD_WIDGETS_S3_ENDPOINT`,
`GES_CLOUD_WIDGETS_S3_BUCKET`, `GES_CLOUD_WIDGETS_S3_ACCESS_KEY`, `GES_CLOUD_WIDGETS_S3_SECRET_KEY` and optionally
`GES_CLOUD_WIDGETS_S3_REGION`. The server reads it at start, with Bun's built-in S3 client, path-style; only some of
the four set stops it from starting. Build the UI without a
fixed `GES_CLOUD_URL` so Cloud can supply each organization's address through `/env.js`.

Deploy this unreleased US as one server/client change, without a compatibility layer. The client sends only the
content of own widgets changed since the version it cached from Cloud (Markdown, an attachment overwritten in place,
HTML markup); for the others the server keeps the stored reference, and the client downloads none of their
attachments. A changed text block downloads only the attachments this device never loaded. The server uploads only
content whose hash differs from that reference and answers `200` with the content version (`hashes`) of every own
widget, which the client keeps as the version of its local copy. A newer version answered for an unchanged widget
(another editor saved it) is loaded when the page refreshes; the client caches only what it uploaded, attachments
included, under the version answered for it. Object keys stay on the server; hashes are returned
with layout items. Every upload gets keys of its own; after the layout is written, objects the previous layout
referred to and the new one does not are deleted.

```sh
./scripts/ges-cloud-e2e.sh home-widgets.spec.ts --workers=1 --retries=0 --max-failures=1
```

The CI job puts `e2e-pw/scripts/widget-storage-proxy.ts` before MinIO and exports `GES_E2E_WIDGET_PROXY_URL`
and `GES_E2E_WIDGET_PROXY_TOKEN`. Failure tests stall requests for the current worker's organization, verify that
settings still return without S3 reads, that the page permits layout configuration, and that failed content can be
retried after recovery. A failed save must return 503 and preserve the stored layout. The proxy always resumes in
`finally`; it never replays a stalled write. This requires no Docker control from Playwright and runs in CI.
The UI failure case also checks that the editor and draft remain open after a failed save, then retries the save
after recovery and verifies the text survives a reload.
CI keeps stand and proxy logs together in `report/server-logs`, beside Playwright's `report/test-results`, so
Playwright's startup cleanup preserves both logs.

For a local run, start the proxy with `GES_E2E_MINIO_UPSTREAM` pointing to a dedicated MinIO, set the same random
`GES_E2E_WIDGET_PROXY_TOKEN` for the proxy and tests, and export `GES_E2E_WIDGET_PROXY_URL=http://127.0.0.1:19002`.
The stand runner uses that URL as its S3 endpoint. Without a proxy the local outage case is skipped; CI treats a
missing proxy as a failure. Never point it at shared object storage.

When using a per-context browser proxy, the worker fixture propagates Playwright's `use.proxy` setting to its
browser contexts. Ensure local Cloud domains bypass any system proxy.
