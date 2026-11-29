import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { URL } from "node:url";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { ensureHostedAppSchema, getHostedServerDatabase } from "../apps/web/src/lib/hosted-server-db.ts";
import { assertEncryptedRecoveryOriginals, expectedRecoveryFileTimestamp } from "../apps/web/tests/helpers/encrypted-recovery-review.ts";
import { resolveLocalContainerRuntime } from "./local-container-runtime.mjs";
import { rehearsePreviousSchema, requireCandidateSchemaCheckout, requirePreviousSchemaCommit } from "./rehearse-self-host-previous-schema.mjs";
import { collectRehearsalPageState, createRehearsalBrowserDiagnostics } from "./rehearsal-browser-diagnostics.mjs";

// Run with node --import tsx. This creates its own local-only Compose project,
// database volume and browser profiles. It never connects to DATABASE_URL or
// uses provider/payment credentials. Only its uniquely named resources are removed.
const [previousImage, candidateImage] = process.argv.slice(2);
if (!previousImage || !candidateImage || process.argv.length !== 4) {
  throw new Error("Usage: node --import tsx scripts/rehearse-self-host-release.mjs PREVIOUS_IMAGE CANDIDATE_IMAGE");
}
const runtime = process.env.TAX_ENGINE_CONTAINER_RUNTIME || "docker";
assert.ok(["docker", "podman"].includes(runtime));
const connection = resolveLocalContainerRuntime(runtime);
const root = path.resolve(import.meta.dirname, "..");
const project = `tax-rehearsal-${randomUUID().slice(0, 8)}`;
const work = await mkdtemp(path.join(tmpdir(), `${project}-`));
const override = path.join(work, "compose.override.json");
const passfile = path.join(work, "pgpass");
const require = createRequire(new URL("../apps/web/package.json", import.meta.url));
const { chromium, expect } = require("@playwright/test");
const { Client } = require("pg");
const exec = promisify(execFile);
const hash = value => createHash("sha256").update(value).digest("hex");
const evidence = { kind: "local-synthetic-compose-release-rehearsal", project, phases: [] };
let browser;
let page;
let db;
let attemptedStart = false;
let failure;
let phase = "image-inspection";

async function command(args, executable = runtime, env = process.env) {
  const runtimeCommand = executable === runtime;
  const commandEnv = { ...env };
  if (runtimeCommand) for (const name of ["DOCKER_CONTEXT", "DOCKER_HOST", "CONTAINER_HOST", "CONTAINER_CONNECTION"]) delete commandEnv[name];
  const { stdout } = await exec(executable, runtimeCommand ? [...connection.args, ...args] : args, {
    cwd: root, env: commandEnv, encoding: "utf8", timeout: 180_000, maxBuffer: 4 * 1024 * 1024,
  });
  return stdout.trim();
}
async function unusedPort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  return address.port;
}
const webPort = await unusedPort();
const pgPort = await unusedPort();
const origin = `http://127.0.0.1:${webPort}`;
const browserDiagnostics = createRehearsalBrowserDiagnostics(origin, { isMainFrame: frame => Boolean(page) && frame === page.mainFrame() });
browserDiagnostics.setPhase(phase);
const requests = [];
async function startBrowserProfile(name) {
  browser = await chromium.launchPersistentContext(path.join(work, name), { headless: true, baseURL: origin });
  page = await browser.newPage();
  page.setDefaultTimeout(15_000);
  page.on("request", browserDiagnostics.requestStarted);
  page.on("framenavigated", browserDiagnostics.frameCommitted);
  page.on("pageerror", browserDiagnostics.pageError);
  page.on("requestfailed", browserDiagnostics.requestFailed);
  page.on("response", browserDiagnostics.response);
  page.on("request", request => requests.push(`${request.url()}\n${request.postData() ?? ""}`));
}
const databaseUrl = `postgresql://ai_test@127.0.0.1:${pgPort}/postgres`;
const databasePassword = randomBytes(32).toString("hex");
const authenticatedDatabaseUrl = new URL(databaseUrl);
authenticatedDatabaseUrl.password = databasePassword;
const recoveryEnv = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("PG")));
const composeEnv = { ...process.env, WEB_PORT: `127.0.0.1:${webPort}`, POSTGRES_PORT: String(pgPort) };
const composeArgs = ["compose", "--project-name", project, "--env-file", path.join(root, ".env.docker.example"),
  "--file", path.join(root, "compose.yaml"), "--file", override];
async function compose(...args) {
  try {
    return await command([...composeArgs, ...args], runtime, composeEnv);
  } catch (error) {
    const status = Number.isInteger(error.code) ? ` (exit ${error.code})` : "";
    // eslint-disable-next-line preserve-caught-error -- Compose diagnostics may contain the rehearsal credential.
    throw new Error(`Compose ${args[0]} failed${status}.`);
  }
}

async function configure(image, architecture) {
  await writeFile(override, JSON.stringify({ services: {
    web: {
      // Security controls must come from the actual shipped Compose file.
      image, platform: `linux/${architecture}`, restart: "no",
      environment: {
        DATABASE_URL: "", TAX_ENGINE_DEPLOYMENT_MODE: "self-host",
        TAX_ENGINE_HOSTED_PERSISTENCE_BACKEND: "preview-memory", TAX_ENGINE_BILLING_MODE: "test",
        TAX_ENGINE_APP_URL: origin, MODEL_PROVIDER_API_KEY: "", OPENAI_API_KEY: "", GEMINI_API_KEY: "", GOOGLE_API_KEY: "",
        MODEL_PROVIDER_BASE_URL: "https://api.openai.com/v1", BETTER_AUTH_SECRET: "", BETTER_AUTH_TRUSTED_ORIGINS: "",
        STRIPE_SECRET_KEY: "", STRIPE_WEBHOOK_SECRET: "", STRIPE_PRICE_ID_STARTER_MONTHLY: "",
        STRIPE_PRICE_ID_PLUS_MONTHLY: "", STRIPE_PRICE_ID_AI_HELPER_TOP_UP: "", SENTRY_DSN: "", NEXT_PUBLIC_SENTRY_DSN: "",
      },
    },
    postgres: {
      platform: `linux/${architecture}`, restart: "no",
      environment: {
        POSTGRES_USER: "ai_test", POSTGRES_DB: "postgres", POSTGRES_PASSWORD: databasePassword,
        POSTGRES_HOST_AUTH_METHOD: "scram-sha-256", POSTGRES_INITDB_ARGS: "--auth-host=scram-sha-256",
      },
    },
  } }, null, 2), { mode: 0o600 });
}

async function verifyDatabaseAuthentication() {
  async function probe(password) {
    const client = new Client({ host: "127.0.0.1", port: pgPort, database: "postgres", user: "ai_test",
      ssl: false, connectionTimeoutMillis: 5_000,
      // An explicit callback prevents pg from looking at a host password file.
      password: () => password });
    try {
      await client.connect();
    } finally {
      await client.end();
    }
  }
  await probe(databasePassword);
  await assert.rejects(probe(undefined), error => error?.message ===
    "SASL: SCRAM-SERVER-FIRST-MESSAGE: client password must be a string");
  await assert.rejects(probe("wrong-rehearsal-password"), error => error?.code === "28P01");
}
async function ready() {
  for (let attempt = 0; attempt < 90; attempt++) {
    try { if ((await fetch(`${origin}/api/health`, { signal: globalThis.AbortSignal.timeout(2_000) })).ok) return; } catch { /* starting */ }
    await delay(1_000);
  }
  throw new Error("The isolated self-host web service did not become healthy.");
}
async function databaseSnapshot() {
  const rows = await db.pool.query("SELECT owner_id, workspace_id, workspace FROM hosted_workspace_shells ORDER BY owner_id");
  const costs = await db.pool.query("SELECT provider_cost_usd::text AS cost FROM hosted_ai_attempts ORDER BY owner_id, request_id, attempt");
  assert.equal(rows.rows.length, 2);
  assert.equal(costs.rows[0].cost, "0.0000006");
  return hash(JSON.stringify({ workspaces: rows.rows, costs: costs.rows }));
}
async function documentSources(page, id) {
  return page.evaluate(async id => {
    const databaseName = "tax-engine-workspace-document-cache";
    if (!(await globalThis.indexedDB.databases()).some(database => database.name === databaseName)) {
      return id === null ? 0 : [];
    }
    const db = await new Promise((resolve, reject) => {
      const request = globalThis.indexedDB.open(databaseName, 1);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    try {
      const records = await new Promise((resolve, reject) => {
        const request = db.transaction("workspace-document-files", "readonly").objectStore("workspace-document-files").getAll();
        request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
      });
      if (id === null) return records.length;
      return Promise.all(records.filter(record => record.workspaceId === id).map(async record => ({
        documentId: record.documentId, fileName: record.fileName, type: record.mediaType,
        lastModified: record.lastModified, uploadedAt: record.uploadedAt,
        bytes: [...new Uint8Array(await record.file.arrayBuffer())],
      })));
    } finally { db.close(); }
  }, id);
}
async function documentBytes(page, id) {
  const sources = await documentSources(page, id);
  return id === null ? sources : (sources[0]?.bytes ?? null);
}

async function captureRecoveryOriginals(page, id, originalFlow, originalBytes) {
  const snapshot = await page.evaluate(id => ({
    workspace: JSON.parse(globalThis.localStorage.getItem("tax-engine.return-workspaces.v1") ?? "{}").workspaces?.[id],
    guidedFlowRaw: globalThis.localStorage.getItem(`tax-engine.guided-flow-state.v1:${id}`),
    guidedMode: globalThis.localStorage.getItem(`tax-engine:guided-mode:${id}`),
  }), id);
  const sources = await documentSources(page, id);
  assert.ok(snapshot.workspace?.id === id && snapshot.guidedFlowRaw === originalFlow, "Saved recovery originals are incomplete.");
  assert.equal(sources.length, 1, "The synthetic return must have exactly one original PDF.");
  const { bytes, uploadedAt, lastModified, ...metadata } = sources[0];
  assert.ok(Buffer.from(bytes).equals(originalBytes), "Cached PDF differs from the original upload.");
  return { ...snapshot, files: [{ ...metadata, lastModified: expectedRecoveryFileTimestamp(lastModified, uploadedAt), bytes: originalBytes }] };
}

try {
  const previous = JSON.parse(await command(["image", "inspect", previousImage]))[0];
  const candidate = JSON.parse(await command(["image", "inspect", candidateImage]))[0];
  assert.equal(previous.Architecture, candidate.Architecture, "Upgrade images must target the same architecture.");
  assert.ok(["arm64", "amd64"].includes(candidate.Architecture));
  evidence.platform = `linux/${candidate.Architecture}`;
  evidence.previousDigest = previous.Id;
  evidence.candidateDigest = candidate.Id;
  phase = "previous-schema-preflight";
  browserDiagnostics.setPhase(phase);
  const previousRevision = previous.Config?.Labels?.["org.opencontainers.image.revision"];
  const candidateRevision = candidate.Config?.Labels?.["org.opencontainers.image.revision"];
  await requirePreviousSchemaCommit(previousRevision, process.env.PREVIOUS_REVISION);
  phase = "candidate-schema-preflight";
  browserDiagnostics.setPhase(phase);
  await requireCandidateSchemaCheckout(candidateRevision);
  await writeFile(passfile, `127.0.0.1:${pgPort}:postgres:ai_test:${databasePassword}\n`, { mode: 0o600, flag: "wx" });
  await configure(previousImage, candidate.Architecture);
  phase = "start-previous";
  browserDiagnostics.setPhase(phase);
  attemptedStart = true;
  console.log(`${project}: start previous image and isolated database`);
  await compose("up", "--detach", "--no-build", "--wait", "--wait-timeout", "120");
  await ready();
  const dbEnv = { TAX_ENGINE_DEPLOYMENT_MODE: "hosted", NODE_ENV: "test", DATABASE_URL: authenticatedDatabaseUrl.toString() };
  await verifyDatabaseAuthentication();
  evidence.previousSchemaMigration = await rehearsePreviousSchema({ previousRevision, candidateRevision, candidateImage: candidate.Id, databaseUrl, pgPassFile: passfile });
  await ensureHostedAppSchema(dbEnv);
  db = await getHostedServerDatabase(dbEnv);
  // Restarting the disposable server closes idle connections; later assertions
  // require a successful reconnection and identical data.
  db.pool.on("error", () => {});
  for (const owner of ["synthetic-owner-a", "synthetic-owner-b"]) {
    await db.pool.query("INSERT INTO hosted_workspace_shells VALUES ($1,'shared-synthetic-return','2026-10-25T00:00:00Z','2026-10-25T00:00:00Z',$2::jsonb)",
      [owner, JSON.stringify({ id: "shared-synthetic-return", storageMode: "local-browser", returnSummary: { targetTaxYear: null } })]);
  }
  await db.pool.query("INSERT INTO hosted_ai_reservations (owner_id,request_id,payload_digest,cycle_key,included_budget_cents,included_reserved_cents,purchased_reserved_cents,included_charge_cents,state) VALUES ('synthetic-owner-a','rehearsal-request','synthetic-digest','2026-10',100,1,0,1,'settled')");
  await db.pool.query("INSERT INTO hosted_ai_attempts (owner_id,request_id,attempt,task,profile_id,model_id,state,started_at,completed_at,usage,provider_cost_usd,pricing_effective_from) VALUES ('synthetic-owner-a','rehearsal-request',1,'summary','synthetic','synthetic','accepted','2026-10-25T00:00:00Z','2026-10-25T00:00:01Z','{\"inputTokens\":1,\"outputTokens\":1}',0.0000006,'2026-10-25')");
  const beforeDatabase = await databaseSnapshot();

  await startBrowserProfile("source-browser");
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Synthetic source for release recovery only", { font: await pdf.embedFont(StandardFonts.Helvetica), size: 12 });
  const originalBytes = Buffer.from(await pdf.save());
  browserDiagnostics.navigationResponse(await page.goto("/"));
  await page.evaluate(() => globalThis.localStorage.setItem("tax-engine:guided-mode", "false"));
  await page.getByRole("button", { name: /start your tax return/i }).click();
  await expect(page).toHaveURL(/\/returns\/(?!new)[a-z0-9-]+/i);
  const id = new URL(page.url()).pathname.split("/").at(-1);
  assert.ok(id);
  await page.locator('input[type="file"]').setInputFiles({ name: "synthetic-release-source.pdf", mimeType: "application/pdf", buffer: originalBytes });
  await expect(page.getByText("synthetic-release-source.pdf", { exact: true }).first()).toBeVisible();
  const originalFlow = JSON.stringify({ taxYear: null, phase: "interview", currentSectionIndex: 0, completedSections: [],
    segmentation: { filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null },
    sectionData: { "personal-info": { firstName: "Synthetic", ssn: "900-70-0033" },
      extension: { zero: "0.00", cents: "9007199254740993.27", unanswered: null } } });
  await page.evaluate(({ id, originalFlow }) => {
    globalThis.localStorage.setItem(`tax-engine.guided-flow-state.v1:${id}`, originalFlow);
    globalThis.localStorage.setItem(`tax-engine:guided-mode:${id}`, "false");
  }, { id, originalFlow });
  const verify = async (label, expectedImage) => {
    phase = label;
    browserDiagnostics.setPhase(phase);
    await ready();
    browserDiagnostics.navigationResponse(await page.goto(`/returns/${id}?local=1`));
    // The first page after a recreated container can pass 5s on a slow runner. Browser suites here allow 30s.
    await expect(page.getByRole("heading", { name: `Tax Return ${id}`, exact: true })).toBeVisible({ timeout: 30_000 });
    assert.equal(await page.evaluate(id => globalThis.localStorage.getItem(`tax-engine.guided-flow-state.v1:${id}`), id), originalFlow);
    assert.deepEqual(Buffer.from(await documentBytes(page, id)), originalBytes);
    assert.equal(await databaseSnapshot(), beforeDatabase);
    const serviceId = await compose("ps", "--quiet", "web");
    const metadata = JSON.parse(await command(["inspect", serviceId]))[0];
    assert.equal(metadata.HostConfig.ReadonlyRootfs, true);
    // Podman expands ALL into individual capability names; verify the actual
    // kernel bounding set below instead of assuming Docker's inspect format.
    assert.ok(metadata.HostConfig.CapDrop.length > 0);
    assert.deepEqual(metadata.HostConfig.CapAdd ?? [], []);
    assert.ok(metadata.HostConfig.SecurityOpt.some(value => value.startsWith("no-new-privileges")));
    assert.equal(metadata.Image.replace(/^sha256:/u, ""), expectedImage.replace(/^sha256:/u, ""));
    const runtimeFacts = JSON.parse(await command(["exec", serviceId, "node", "-e",
      "const status=require('node:fs').readFileSync('/proc/self/status','utf8'); console.log(JSON.stringify({uid:process.getuid(),arch:process.arch,node:process.version,noNewPrivileges:/^NoNewPrivs:\\s+1$/m.test(status),noEffectiveCapabilities:/^CapEff:\\s+0+$/m.test(status),noBoundingCapabilities:/^CapBnd:\\s+0+$/m.test(status),providerKeys:['MODEL_PROVIDER_API_KEY','OPENAI_API_KEY','GEMINI_API_KEY','GOOGLE_API_KEY'].some(k=>Boolean(process.env[k]))}))"]));
    assert.equal(runtimeFacts.uid, 1001);
    assert.equal(runtimeFacts.noNewPrivileges, true);
    assert.equal(runtimeFacts.noEffectiveCapabilities, true);
    assert.equal(runtimeFacts.noBoundingCapabilities, true);
    assert.equal(runtimeFacts.arch, candidate.Architecture === "amd64" ? "x64" : "arm64");
    assert.equal(runtimeFacts.providerKeys, false);
    evidence.phases.push({ phase: label, imageDigest: metadata.Image, databaseSha256: beforeDatabase,
      browserFactsSha256: hash(originalFlow), documentSha256: hash(originalBytes), readOnly: true, runtimeFacts });
    console.log(`${project}: ${label} preserves database rows, exact cost, browser facts and original document bytes`);
  };
  await verify("previous", previous.Id);
  phase = "start-upgrade";
  browserDiagnostics.setPhase(phase);
  await configure(candidateImage, candidate.Architecture);
  await compose("up", "--detach", "--no-build", "--no-deps", "--force-recreate", "web");
  await verify("upgrade", candidate.Id);
  phase = "restart-database";
  browserDiagnostics.setPhase(phase);
  await compose("stop", "postgres");
  await assert.rejects(databaseSnapshot());
  await compose("up", "--detach", "--no-build", "--wait", "--wait-timeout", "120", "postgres");
  await verifyDatabaseAuthentication();
  await verify("database-restart", candidate.Id);
  evidence.databaseAuthentication = { method: "scram-sha-256", missingPasswordRejected: true,
    wrongPasswordRejected: true, recheckedAfterRestart: true };
  phase = "restore-database";
  browserDiagnostics.setPhase(phase);
  // Exercise actual application migration/dump/restore in another unique schema
  // on this disposable Compose database, leaving the persistent sentinel intact.
  const restoreOutput = await command(["--import", "tsx", "scripts/rehearse-hosted-recovery.ts"], process.execPath,
    { ...recoveryEnv, TSX_TSCONFIG_PATH: path.join(root, "apps/web/tsconfig.json"),
      TAX_ENGINE_TEST_AI_LEDGER_DATABASE_URL: databaseUrl, PGPASSFILE: passfile });
  evidence.databaseRecovery = JSON.parse(restoreOutput.split("\n").at(-1));
  assert.equal(evidence.databaseRecovery.result, "passed");
  await verify("database-dump-restore", candidate.Id);
  phase = "start-rollback";
  browserDiagnostics.setPhase(phase);
  await configure(previousImage, candidate.Architecture);
  await compose("up", "--detach", "--no-build", "--no-deps", "--force-recreate", "web");
  await verify("rollback", previous.Id);
  phase = "start-re-upgrade";
  browserDiagnostics.setPhase(phase);
  await configure(candidateImage, candidate.Architecture);
  await compose("up", "--detach", "--no-build", "--no-deps", "--force-recreate", "web");
  await verify("re-upgrade", candidate.Id);

  phase = "browser-backup-restore-delete";
  browserDiagnostics.setPhase(phase);
  browserDiagnostics.navigationResponse(await page.goto("/"));
  const card = page.getByRole("listitem").filter({ hasText: `Tax Return ${id}` });
  const originals = await captureRecoveryOriginals(page, id, originalFlow, originalBytes);
  const backupPassword = "synthetic-release-password";
  await card.getByText("Back up this return", { exact: true }).click();
  await card.getByLabel("Backup password (at least 12 characters)").fill(backupPassword);
  const downloadPromise = page.waitForEvent("download");
  await card.getByRole("button", { name: "Download encrypted backup", exact: true }).click();
  const archive = path.join(work, "synthetic-backup.json");
  await (await downloadPromise).saveAs(archive);
  const encrypted = await readFile(archive, "utf8");
  assert.ok(!encrypted.includes("900-70-0033"));
  assertEncryptedRecoveryOriginals(encrypted, backupPassword, originals);
  const envelope = JSON.parse(encrypted);
  assert.equal(envelope.cipher, "AES-256-GCM");
  assert.equal(envelope.kdf, "PBKDF2-SHA256");
  assert.equal(envelope.iterations, 600_000);
  await card.getByRole("button", { name: `Delete tax return ${id}`, exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  assert.equal(await documentBytes(page, id), null);
  await browser.close();
  browser = undefined;
  page = undefined;

  await startBrowserProfile("recovery-browser");
  browserDiagnostics.navigationResponse(await page.goto("/"));
  await expect(page.getByRole("button", { name: /^Delete tax return / })).toHaveCount(0);
  assert.deepEqual(await page.evaluate(() => Object.keys(
    JSON.parse(globalThis.localStorage.getItem("tax-engine.return-workspaces.v1") ?? "{}").workspaces ?? {},
  )), []);
  assert.equal(await page.evaluate(id => globalThis.localStorage.getItem(`tax-engine.guided-flow-state.v1:${id}`), id), null);
  assert.equal(await documentBytes(page, null), 0);
  const restore = page.locator("details").filter({ has: page.getByText("Restore an encrypted backup", { exact: true }) });
  await restore.getByText("Restore an encrypted backup", { exact: true }).click();
  await restore.getByLabel("Encrypted recovery file").setInputFiles(archive);
  await restore.getByLabel("Backup password (at least 12 characters)").fill("incorrect-release-password");
  await restore.getByRole("button", { name: "Restore as new local return", exact: true }).click();
  await expect(restore.getByRole("status")).toContainText("incorrect");
  await expect(page.getByRole("button", { name: /^Delete tax return / })).toHaveCount(0);
  assert.equal(await documentBytes(page, null), 0);
  const corrupted = { ...envelope };
  const ciphertext = Buffer.from(corrupted.ciphertext, "base64");
  ciphertext[0] ^= 1;
  corrupted.ciphertext = ciphertext.toString("base64");
  const tampered = path.join(work, "tampered-backup.json");
  await writeFile(tampered, JSON.stringify(corrupted));
  await restore.getByLabel("Encrypted recovery file").setInputFiles(tampered);
  await restore.getByLabel("Backup password (at least 12 characters)").fill(backupPassword);
  await restore.getByRole("button", { name: "Restore as new local return", exact: true }).click();
  await expect(restore.getByRole("status")).toContainText("damaged");
  await expect(page.getByRole("button", { name: /^Delete tax return / })).toHaveCount(0);
  assert.equal(await documentBytes(page, null), 0);
  await restore.getByLabel("Encrypted recovery file").setInputFiles(archive);
  await restore.getByLabel("Backup password (at least 12 characters)").fill(backupPassword);
  await restore.getByRole("button", { name: "Restore as new local return", exact: true }).click();
  const link = restore.getByRole("link", { name: "Open restored return", exact: true });
  await expect(link).toBeVisible();
  const recoveredId = (await link.getAttribute("href")).split("/").at(-1).split("?")[0];
  assert.notEqual(recoveredId, id);
  await link.click();
  await page.reload();
  assert.equal(await page.evaluate(id => globalThis.localStorage.getItem(`tax-engine.guided-flow-state.v1:${id}`), recoveredId), originalFlow);
  assert.equal(await page.evaluate(id => globalThis.localStorage.getItem(`tax-engine:guided-mode:${id}`), recoveredId), originals.guidedMode);
  assert.equal(originals.guidedMode, "false");
  const recoveredSources = await documentSources(page, recoveredId);
  assert.equal(recoveredSources.length, 1);
  const recoveredSource = recoveredSources[0];
  assert.ok(recoveredSource.documentId === originals.files[0].documentId
    && recoveredSource.fileName === originals.files[0].fileName && recoveredSource.type === originals.files[0].type
    && recoveredSource.lastModified === originals.files[0].lastModified
    && Buffer.from(recoveredSource.bytes).equals(originalBytes), "Restored original metadata or bytes differ from the backup.");
  browserDiagnostics.navigationResponse(await page.goto("/"));
  await page.getByRole("button", { name: `Delete tax return ${recoveredId}`, exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: `Tax Return ${recoveredId}` })).toHaveCount(0);
  assert.equal(await documentBytes(page, recoveredId), null);
  for (const privateValue of ["900-70-0033", "synthetic-release-source.pdf", "%PDF-"]) assert.ok(!requests.join("\n").includes(privateValue));
  evidence.browserRecovery = { passed: true, encrypted: true, authenticatedOriginals: true, freshBrowserProfile: true,
    wrongPasswordRejected: true, tamperRejected: true,
    originalBytes: true, unknownYearPreserved: true, exactCents: true, deletion: true,
    networkObservation: { requests: requests.length, startsBeforeUpload: true, rawPrivateMarkersAbsent: true,
      limitation: "Checks raw request URLs and postData for the synthetic SSN, filename and PDF signature; not a general encoded or binary PII proof." } };
  evidence.result = "passed";
} catch (error) {
  failure = error;
  // Keep the original failure, timeout and cleanup behavior. Persist only
  // bounded classifications and page-state booleans for the failed phase.
  let pageState = { available: false };
  if (page) {
    try {
      pageState = await Promise.race([page.evaluate(collectRehearsalPageState), delay(2_000, { available: false, timedOut: true })]);
    } catch { /* A closed page must not replace the original rehearsal failure. */ }
  }
  console.error(JSON.stringify({ ...evidence, result: "failed", failedPhase: phase,
    browserDiagnostics: browserDiagnostics.snapshot(), pageState }));
} finally {
  const cleanupFailures = [];
  for (const [label, cleanup] of [
    ["browser", async () => { if (browser) await browser.close(); }],
    ["database client", async () => { if (db) await db.db.destroy(); }],
    ["Compose project", async () => { if (attemptedStart) await compose("down", "--volumes", "--remove-orphans"); }],
    ["temporary files", async () => { await rm(work, { recursive: true, force: true }); }],
  ]) {
    try { await cleanup(); } catch { cleanupFailures.push(label); }
  }
  if (cleanupFailures.length) {
    console.error(`Incomplete cleanup for ${project}: ${cleanupFailures.join(", ")}.`);
    failure ??= new Error("Release rehearsal cleanup was incomplete.");
  }
}
if (failure) throw failure;
console.log(JSON.stringify(evidence, null, 2));
