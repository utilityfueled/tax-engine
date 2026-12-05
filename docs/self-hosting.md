# Self-Hosting

The current self-host target is a single `docker compose` stack for the monorepo.

The image uses Node 26.13.1 and includes public assets and blank PDF templates.
The fixed official Trixie base includes `libatomic1`, required by Node 26 Linux
binaries; the runtime smoke check verifies that dependency remains installed.
`/api/health` reports process liveness; it does not certify database health,
tax-law completeness, or filing readiness. CI builds the runtime image, smoke
tests it without AI credentials, exercises browser/recovery flows, and produces
a CycloneDX SBOM and vulnerability report for that image. A passing CI check does
not replace the separate advisory disposition or release qualification.

Use the verified native CI archive for each application image and platform.
Extract its `container-source-binding.json` and `container-vulnerabilities.json`,
then generate an advisory worksheet for the exact scan.

```bash
python3 scripts/review-runtime-advisories.py container-source-binding.json \
  container-vulnerabilities.json > advisory-review.json
```

For each finding, fill its `review` with `owner`, `reviewedBy`,
`exposureEvidence` and `expiresOn` (YYYY-MM-DD). The record expires
at the start of that date. When upgrading a package resolves a finding,
use the new verified scan and review its remaining findings.

```bash
python3 scripts/review-runtime-advisories.py container-source-binding.json \
  container-vulnerabilities.json --check advisory-review.json
```

The check fails on missing, incomplete or expired records and preserves
the critical-finding release hold. It verifies evidence binding and
record completeness. Independent reviewers still decide whether each
exposure rationale is adequate.

Local container checks require Docker or Podman. For Docker, run
`docker build -t tax-engine:ci .` then
`node scripts/smoke-container.mjs tax-engine:ci`. For Podman, build the same
Dockerfile with `--format docker` so its health check is retained, and set
`TAX_ENGINE_CONTAINER_RUNTIME=podman` for the smoke script.
A build VM needs free memory in addition to other services. The compiler old-space heap
is bounded by `NODE_BUILD_MAX_OLD_SPACE_MB` (default 2560); change it with
`--build-arg` when needed. Type checking stays enabled. Runtime old-space remains
separately capped at 384 MB; young-generation and native memory are additional.
That setting is not a measured production capacity claim.

## What this stack does

- boots the Next.js app from `apps/web`
- provisions a local Postgres service so hosted-mode persistence adapters can be exercised locally
- keeps the current workspace local-first, with return drafts and upload metadata stored in browser storage
- works without any hosted dependency

The Compose database uses the Docker Official PostgreSQL 16.16 Bookworm image,
pinned to its multi-platform digest. For an existing 16.x database, retain its
volume and take a verified database backup before replacing the container. Review
the release notes for indexes that need repair and any steps for upgrades from
before 16.15. A PostgreSQL 16.x minor upgrade does not require a dump and reload.
[PostgreSQL 16.16 release notes](https://www.postgresql.org/docs/release/16.16/).

For deterministic local operation, leave `MODEL_PROVIDER_API_KEY`,
`OPENAI_API_KEY`, `GEMINI_API_KEY` and `GOOGLE_API_KEY` unset. Keys alone cannot
enable AI. The task adapter requires an explicitly selected provider and a
qualified rollout; the shipped rollout is empty. Candidate routes remain
disabled pending independent evaluation and authorization.

## First run

The web container keeps its root filesystem read-only. Compose provides bounded
temporary memory filesystems for `/tmp` and the image optimizer's cache. The
non-root application user writes the cached files. Cached public images are disposable; this
cache is not a backup of return facts or documents.

1. Copy `.env.docker.example` to `.env.docker`.
2. Review the ports and database password in `.env.docker`. Set
   `TAX_ENGINE_APP_URL` to the exact URL you will open, including its published
   port. For example, with `WEB_PORT=3109`, use
   `TAX_ENGINE_APP_URL=http://127.0.0.1:3109`. For a reverse proxy, use its public
   HTTPS origin. `localhost` and `127.0.0.1` are different browser origins.
3. Start the stack:

```bash
pnpm self-host:up
```

4. Open the `TAX_ENGINE_APP_URL` configured in step 2.
5. Create a workspace and upload supported sample forms.

To stop the stack:

```bash
pnpm self-host:down
```

To stream app logs:

```bash
pnpm self-host:logs
```

## Local development without Docker

1. Copy `.env.example` to `.env.local`.
2. Leave provider keys blank for deterministic local operation. A key does not enable an unqualified route.
3. Start the app with `pnpm dev`.

## Deployment-mode boundary

- `TAX_ENGINE_DEPLOYMENT_MODE=self-host` is the default local path. In this mode, workspace creation stays browser-local and the Better Auth route at `/api/auth` is bypassed intentionally.
- `BETTER_AUTH_SECRET` and `BETTER_AUTH_TRUSTED_ORIGINS` can stay blank for self-host development. They only matter when testing the hosted preview boundary.
- If you switch to `TAX_ENGINE_DEPLOYMENT_MODE=hosted`, new workspace entry stops at the Better Auth gate instead of creating an anonymous local draft. Hosted preview now defaults to the in-memory adapter boundary when `TAX_ENGINE_HOSTED_PERSISTENCE_BACKEND=preview-memory`.
- With `TAX_ENGINE_HOSTED_PERSISTENCE_BACKEND=postgres-s3`, the hosted route creates the built-in PostgreSQL workspace-shell store using `DATABASE_URL`. The stored shell contains allowlisted progress metadata; original documents and guided taxpayer facts remain in the browser. A separate blob-store injection is not required for this shell path, and the setting does not enable durable document uploads. Self-host mode ignores it.

## Sample documents

Official fixtures are tracked in `sample-documents/registry.json`.

Fetch them locally with:

```bash
pnpm sample-docs:fetch
```

The downloaded PDFs land in `sample-documents/downloads/` and are ignored by git. They are useful for local upload testing and for the Playwright happy path.

## Notes

- Browser storage is the active self-host persistence path today. Clearing browser storage clears the local workspace on that device. A Postgres volume backup does not restore browser-only facts or documents.
- Use **Back up this return** in the saved-returns list to download an encrypted recovery file containing the workspace, guided answers, original document bytes and local display preference. Choose a password of at least 12 characters and keep it separately. If an original file or a saved return's guided answers are missing, recover them on the original device before making a complete backup.
- Use **Restore an encrypted backup** to restore on another browser/device as a new local return. Recovery verifies the encrypted contents and file hashes, requires durable document storage, preserves known or unknown years, and clears cached calculation previews for fresh review. It does not overwrite an existing return.
- Keep both your backup and password: server Postgres backups and redacted review bundles cannot recover browser-only facts or original files. The encrypted recovery payload is limited to 64 MiB (96 MiB input file). No account or AI service is needed. Deleting a return also removes its cached original files, guided answers and preference on that device.
- All available outputs remain experimental or review-only. Tax year 2026 calculation, filing PDFs and e-filing are unavailable; see `/support`.
- Hosted preview uses the in-memory adapter when `preview-memory` is selected. Hosted production requires the configured PostgreSQL shell store, authentication, billing and shared rate limiting. A working local database does not establish those staging checks.
- A hosted encrypted backup requires the owning account and the matching private browser copy. Make it on the device used to enter facts and upload documents. If an older hosted copy was saved before account and revision binding, the legacy browser copy may still be available on that original device by adding `?local=1` to the return URL. Inspect it in local mode and back it up there if the return and originals are present. An existing encrypted backup can also be restored as a new local return.
- The Better Auth route is present for hosted preview work, but self-host mode bypasses it completely so local use never depends on hosted account setup.
- No raw direct identifiers should cross the provider boundary; the provider route stays behind the existing redaction layer in both Docker and local dev modes.

## Isolated release rehearsal

Build the previous image from `d32cb8cf3d607c643c4c7f7e1b845fcace61563f`,
the baseline for the historical schema fixture, and keep that commit available
in the local checkout. Build the candidate image from the checkout's `HEAD`
and run the rehearsal from the same checkout with its candidate schema files
matching `HEAD`. Build both images for the same architecture and set
`org.opencontainers.image.revision` to the full source commit on each image.
Before starting Compose, the rehearsal checks both image labels against their
source commits and confirms the historical commit is available locally. Install
the workspace dependencies, Playwright Chromium and patched PostgreSQL 16
client tools (`pg_dump` and `pg_restore` version 16.16 or later in the 16.x
series) before running the following command.

```bash
node --import tsx scripts/rehearse-self-host-release.mjs PREVIOUS_IMAGE CANDIDATE_IMAGE
```

For Podman, set `TAX_ENGINE_CONTAINER_RUNTIME=podman`. If PostgreSQL client tools
are outside PATH, set `TAX_ENGINE_TEST_POSTGRES_BIN` to their directory. The script
creates and removes only its own Compose project, volume and browser profiles.
Record the running PostgreSQL server version and both client versions with the
rehearsal results. CI installs the PostgreSQL Global Development Group client
package and records the verified recovery utility versions with its runtime
artifacts. [PostgreSQL Ubuntu package repository](https://www.postgresql.org/download/linux/ubuntu/).
The schema rehearsal seeds synthetic rows using the previous Git revision,
applies the candidate schema twice in fresh processes, then dumps and restores
the disposable schema. The receipt binds both source revisions and checks the
original rows, migrated column inventory and workspace revision IDs.
Podman delegates Compose to an external provider. Select a compatible Docker
Compose executable with `PODMAN_COMPOSE_PROVIDER=/absolute/path/to/docker-compose`
and verify `podman compose version` before the rehearsal. The recorded ARM64 run
used Docker Compose 5.5.1 through the local Podman socket. The Python
`podman-compose` 1.6.0 provider rejects the required `ps --quiet web` command;
it cannot run this rehearsal unchanged. Keep the service selector and recovery
assertions intact when choosing a provider. See the
[bounded ARM64 evidence](upgrade-2026-runtime-ad23-arm64.json).
It uses loopback ports, synthetic facts and no provider or payment keys. It checks
upgrade, database restart, dump/restore, rollback, browser backup/restore and
deletion, including original document bytes and exact values. Before deleting
the synthetic source return, the rehearsal independently authenticates the
downloaded archive and compares its complete contents with the saved browser
workspace, guided answers, preference and original PDF. It closes the source
profile and opens a clean Chromium profile for recovery. The rehearsal checks
that the clean profile has no saved returns or files, rejects damaged and
incorrect-password archives, and verifies the restored answers, preference
and PDF bytes after a reload. Both target CI workflows retain the Compose
rehearsal log with their candidate artifacts.

This verifies local recovery with the current application schema. It does not
verify historical hosted-schema downgrade, hosted authentication or staging.
See [recorded candidate evidence](upgrade-2026-self-host-rehearsal.json) for the
exact image, commit, platform and limits of the latest completed run.
