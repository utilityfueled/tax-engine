import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, rm, stat, symlink, link, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { countPlannedProviderEvalRequests, createProviderEvalPlan, executeProviderEval, providerEvalDigest } from "../../scripts/lib/provider-eval-runner";
import { openProviderEvalJournal } from "../../scripts/lib/provider-eval-journal";
import { taxProviderModelEvalFixtures } from "../../packages/engine/src/provider-eval-fixtures";
const exec = promisify(execFile);
describe("offline evaluation CLI", () => {
  const providerCase = "case-income-w2-zero-withholding";
  const preflightCases = ["case-explain-missing-audit", "case-explain-stale-year", "case-reconcile-cancelled-job"];
  const profiles = ["luna-high", "sol-low"];
  it.each([
    ["capability-only", "capability", [], 2],
    ["provider-only", "smoke", [providerCase], 8],
    ["preflight-only", "qualification", preflightCases, 0],
    ["mixed", "qualification", [providerCase, ...preflightCases], 8],
    ["full corpus", "qualification", taxProviderModelEvalFixtures.map(fixture => fixture.id), 1370],
  ] as const)("counts potential live requests in the %s schedule", (_scenario, purpose, fixtureIds, expected) => {
    expect(countPlannedProviderEvalRequests({ purpose, profileIds: profiles, fixtureIds: [...fixtureIds], repeats: 3 })).toBe(expected);
  });

  it("creates a private unapproved offline plan and rejects incomplete execution", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "ai-eval-cli-"));
    const plan = path.join(directory, "plan.json"); const approval = path.join(directory, "approval.json");
    const journal = path.join(directory, "run.jsonl");
    const env = { ...process.env, OPENAI_API_KEY: "", GEMINI_API_KEY: "", GOOGLE_API_KEY: "" };
    const invoke = (...args: string[]) => exec(process.execPath, ["--import", "tsx", "scripts/run-provider-eval.ts", ...args], { env });
    try {
      const result = await invoke("plan", "--run-id=offline-test", "--purpose=capability", "--profiles=luna-high", "--max-usd=0.01", "--max-requests=1",
        `--expires-at=${new Date(Date.now() + 3600000).toISOString()}`, `--plan=${plan}`, `--approval-template=${approval}`);
      expect(JSON.parse(result.stdout)).toMatchObject({ plannedRequests: 1, liveRequests: 0, approval: "not-approved", qualification: false });
      expect((await stat(plan)).mode & 0o077).toBe(0); expect((await stat(approval)).mode & 0o077).toBe(0);
      expect(JSON.parse(await readFile(approval, "utf8"))).toMatchObject({ authorizedBy: null, authorizationReference: null });
      await expect(invoke("execute", `--plan=${plan}`, `--approval=${approval}`, `--journal=${journal}`, "--live-authorized")).rejects.toMatchObject({ stderr: expect.stringContaining("--output") });
      await expect(stat(journal)).rejects.toMatchObject({ code: "ENOENT" });
      await expect(invoke("execute", `--plan=${plan}`, `--approval=${approval}`, `--journal=${journal}`, `--output=${path.join(directory, "result.json")}`)).rejects.toMatchObject({ stderr: expect.stringContaining("--live-authorized") });
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
  it("accepts Terra Low only with an explicitly selected offline catalog", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "ai-eval-catalog-cli-"));
    const plan = path.join(directory, "plan.json");
    const approval = path.join(directory, "approval.json");
    const catalogVersion = "provider-eval-catalog/2026-12-04";
    const invoke = (...options: string[]) => exec(process.execPath, ["--import", "tsx", "scripts/run-provider-eval.ts",
      "plan", "--run-id=offline-terra", "--purpose=capability", "--profiles=terra-low", "--max-usd=0.01", "--max-requests=1",
      `--expires-at=${new Date(Date.now() + 3600000).toISOString()}`, `--plan=${plan}`, `--approval-template=${approval}`, ...options],
    { env: { PATH: process.env.PATH } });
    try {
      await expect(invoke()).rejects.toMatchObject({ stderr: expect.stringContaining("Unknown evaluation profile") });
      await expect(invoke("--catalog-version=unregistered")).rejects.toMatchObject({ stderr: expect.stringContaining("Unknown provider evaluation catalog") });
      const offline = await invoke(`--catalog-version=${catalogVersion}`);
      expect(JSON.parse(offline.stdout)).toMatchObject({ plannedRequests: 1, liveRequests: 0, approval: "not-approved" });
      const saved = JSON.parse(await readFile(plan, "utf8"));
      expect(saved).toMatchObject({ catalogVersion, profileIds: ["terra-low"] });
      expect(JSON.parse(await readFile(approval, "utf8"))).toMatchObject({ authorizedBy: null, planDigest: providerEvalDigest(saved) });
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
  it("reports the full smoke schedule without changing approval limits or fixture admission", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "ai-eval-plan-count-"));
    const plan = path.join(directory, "plan.json");
    const approval = path.join(directory, "approval.json");
    const invoke = (fixtureId: string) => exec(process.execPath, ["--import", "tsx", "scripts/run-provider-eval.ts",
      "plan", "--run-id=smoke-schedule", "--purpose=smoke", `--profiles=${profiles.join(",")}`, `--fixtures=${fixtureId}`,
      "--max-usd=0.01", "--max-requests=1", `--expires-at=${new Date(Date.now() + 3600000).toISOString()}`,
      `--plan=${plan}`, `--approval-template=${approval}`], { env: { PATH: process.env.PATH } });
    try {
      await expect(invoke("unknown-frozen-case")).rejects.toMatchObject({ stderr: expect.stringContaining("unknown case") });
      await expect(invoke(preflightCases[0])).rejects.toMatchObject({ stderr: expect.stringContaining("cannot consume held-out cases") });
      await expect(stat(plan)).rejects.toMatchObject({ code: "ENOENT" });
      await expect(stat(approval)).rejects.toMatchObject({ code: "ENOENT" });
      expect(JSON.parse((await invoke(providerCase)).stdout)).toMatchObject({ plannedRequests: 8, liveRequests: 0, approval: "not-approved" });
      const limits = { maximumProviderUsd: "0.01", maximumRequests: 1 };
      expect(JSON.parse(await readFile(plan, "utf8"))).toMatchObject(limits);
      expect(JSON.parse(await readFile(approval, "utf8"))).toMatchObject(limits);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
  it("requires the evidenced billed model for offline reconciliation", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "ai-eval-cli-"));
    const planFile = path.join(directory, "plan.json"); const journalFile = path.join(directory, "run.jsonl");
    const usageFile = path.join(directory, "usage.json"); const outputFile = path.join(directory, "result.json");
    const at = "2026-10-25T12:00:00.000Z";
    const plan = createProviderEvalPlan({ runId: "reconciliation", purpose: "capability", profileIds: ["baseline-gpt-5-mini"],
      maximumProviderUsd: "1", maximumRequests: 1, createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" });
    const approval = { version: 1, planDigest: providerEvalDigest(plan), authorizedBy: "synthetic-only",
      authorizationReference: "synthetic-only", approvedAt: at, expiresAt: plan.expiresAt, maximumProviderUsd: "1",
      maximumRequests: 1, accountReference: "synthetic-only", syntheticOnly: true };
    const invoke = (...args: string[]) => exec(process.execPath, ["--import", "tsx", "scripts/run-provider-eval.ts", ...args,
      `--plan=${planFile}`, `--journal=${journalFile}`], { env: { PATH: process.env.PATH } });
    try {
      await writeFile(planFile, JSON.stringify(plan));
      await writeFile(usageFile, JSON.stringify({ inputTokens: 100, outputTokens: 100 }));
      const journal = await openProviderEvalJournal(journalFile);
      try {
        const stopped = await executeProviderEval({ plan, approval, ...journal, now: () => at,
          transport: async () => { throw new Error("synthetic timeout"); } });
        expect(stopped.stoppedReason).toBe("unknown-usage");
        await journal.append({ type: "reconcile", attemptId: "baseline-gpt-5-mini:capability:0", evidenceReference: "legacy-invoice-row",
          usage: { inputTokens: 100, outputTokens: 50 }, at });
      } finally { await journal.close(); }
      const original = await readFile(journalFile, "utf8");
      const historical = await invoke("report", `--output=${outputFile}`);
      expect(JSON.parse(historical.stdout)).toMatchObject({ knownProviderCostUsd: "0", legacyUnverifiedProviderCostUsd: "0.000125",
        dispatchedRequests: 1 });
      expect(JSON.parse(await readFile(outputFile, "utf8")).availability).toMatchObject([{ status: "failed", reportedUsage: false }]);
      const reconcile = (...args: string[]) => invoke("reconcile", "--attempt=baseline-gpt-5-mini:capability:0",
        `--usage=${usageFile}`, "--reference=synthetic-invoice-row", ...args);
      await expect(reconcile()).rejects.toMatchObject({ stderr: expect.stringContaining("--billed-model") });
      await expect(reconcile("--billed-model=gpt-6.1-sol")).rejects.toMatchObject({ stderr: expect.stringMatching(/billed model.*approved profile/i) });
      expect(await readFile(journalFile, "utf8")).toBe(original);
      const accepted = await reconcile("--billed-model=gpt-5-mini-2025-08-07");
      expect(JSON.parse(accepted.stdout)).toMatchObject({ reconciled: "baseline-gpt-5-mini:capability:0", liveRequests: 0 });
      expect(await readFile(journalFile, "utf8")).toContain('"billedModel":"gpt-5-mini-2025-08-07"');
      const reported = await invoke("report", `--output=${outputFile}`);
      expect(JSON.parse(reported.stdout)).toMatchObject({ knownProviderCostUsd: "0.000225", unknownMaximumUsd: "0" });
      expect(JSON.parse(await readFile(outputFile, "utf8")).availability).toMatchObject([{ status: "failed" }]);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
  it("appends one explicit receipt correction offline", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "ai-eval-correction-"));
    const planFile = path.join(directory, "plan.json"); const journalFile = path.join(directory, "run.jsonl");
    const usageFile = path.join(directory, "usage.json"); const outputFile = path.join(directory, "result.json");
    const at = "2026-10-25T12:00:00.000Z";
    const plan = createProviderEvalPlan({ runId: "receipt-correction", purpose: "capability", profileIds: ["luna-high", "sol-high"],
      maximumProviderUsd: "1", maximumRequests: 2, createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" });
    const approval = { version: 1, planDigest: providerEvalDigest(plan), authorizedBy: "synthetic-only",
      authorizationReference: "synthetic-only", approvedAt: at, expiresAt: plan.expiresAt, maximumProviderUsd: "1",
      maximumRequests: 2, accountReference: "synthetic-only", syntheticOnly: true };
    const invoke = (...args: string[]) => exec(process.execPath, ["--import", "tsx", "scripts/run-provider-eval.ts", ...args,
      `--plan=${planFile}`, `--journal=${journalFile}`], { env: { PATH: process.env.PATH } });
    const usage = { inputTokens: 100, outputTokens: 100 };
    const attemptId = "sol-high:capability:0";
    const sharedReference = "synthetic-probe-reference";
    try {
      await writeFile(planFile, JSON.stringify(plan));
      await writeFile(usageFile, JSON.stringify(usage));
      const journal = await openProviderEvalJournal(journalFile);
      try {
        const stopped = await executeProviderEval({ plan, approval, ...journal, now: () => at,
          transport: async request => {
            if (request.profile.id === "sol-high") throw new Error("synthetic timeout");
            return { status: "completed", reportedModel: "gpt-6-luna", usage, elapsedMs: 1, responseReference: sharedReference, payload: { probe: "ok" } };
          } });
        expect(stopped).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00006", dispatchedRequests: 2 });
        await journal.append({ type: "reconcile", attemptId, evidenceReference: sharedReference, billedModel: "gpt-6.1-sol", usage, at });
      } finally { await journal.close(); }
      const before = await readFile(journalFile, "utf8");
      const reconcile = (...args: string[]) => invoke("reconcile", `--attempt=${attemptId}`, `--usage=${usageFile}`,
        "--reference=distinct-authoritative-row", "--billed-model=gpt-6.1-sol", ...args);
      await expect(reconcile()).rejects.toMatchObject({ stderr: expect.stringMatching(/once/i) });
      await expect(reconcile("--supersedes-reference=wrong")).rejects.toMatchObject({ stderr: expect.stringMatching(/prior model-bound receipt/i) });
      await expect(invoke("report", `--output=${outputFile}`, `--supersedes-reference=${sharedReference}`))
        .rejects.toMatchObject({ stderr: expect.stringMatching(/only with reconcile/i) });
      expect(await readFile(journalFile, "utf8")).toBe(before);
      const corrected = await reconcile(`--supersedes-reference=${sharedReference}`);
      expect(JSON.parse(corrected.stdout)).toMatchObject({ reconciled: attemptId, corrected: true, liveRequests: 0 });
      const after = await readFile(journalFile, "utf8");
      expect(after.startsWith(before)).toBe(true);
      expect(JSON.parse(after.slice(before.length)).record).toMatchObject({ type: "reconcile-correction", attemptId,
        supersedesEvidenceDigest: providerEvalDigest(sharedReference), evidenceReference: "distinct-authoritative-row" });
      await expect(reconcile(`--supersedes-reference=${sharedReference}`)).rejects.toMatchObject({ stderr: expect.stringMatching(/only one correction/i) });
      expect(await readFile(journalFile, "utf8")).toBe(after);
      const report = await invoke("report", `--output=${outputFile}`);
      expect(JSON.parse(report.stdout)).toMatchObject({ knownProviderCostUsd: "0.00126", unknownMaximumUsd: "0", bindingBlockers: [], dispatchedRequests: 2 });
      expect(JSON.parse(await readFile(outputFile, "utf8")).availability).toMatchObject([
        { status: "available", reportedUsage: true }, { status: "failed", reportedUsage: true },
      ]);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });
  async function verifyGeminiPolicyCli(caseRefusal: boolean) {
    const directory = await mkdtemp(path.join(tmpdir(), "ai-eval-gemini-402-"));
    const planFile = path.join(directory, "plan.json");
    const journalFile = path.join(directory, "run.jsonl");
    const outputFile = path.join(directory, "result.json");
    const at = "2026-12-01T22:00:00.000Z";
    const plan = createProviderEvalPlan({ runId: "google-policy", purpose: "smoke", profileIds: ["gemini-flash-high"],
      fixtureIds: ["case-summary-no-documents"], maximumProviderUsd: "1", maximumRequests: 4,
      createdAt: at, expiresAt: "2026-12-02T17:00:00.000Z" });
    const approval = { version: 1, planDigest: providerEvalDigest(plan), authorizedBy: "synthetic-only",
      authorizationReference: "synthetic-only", approvedAt: at, expiresAt: plan.expiresAt,
      maximumProviderUsd: "1", maximumRequests: 4, accountReference: "synthetic-only", syntheticOnly: true };
    const invoke = (...args: string[]) => exec(process.execPath, ["--import", "tsx", "scripts/run-provider-eval.ts", ...args,
      `--plan=${planFile}`, `--journal=${journalFile}`], { env: { PATH: process.env.PATH } });
    const attemptId = caseRefusal ? "gemini-flash-high:case-summary-no-documents:1" : "gemini-flash-high:capability:0";
    const command = caseRefusal ? "reconcile-gemini-http-refusal" : "reconcile-gemini-402";
    const count = caseRefusal ? 2 : 1;
    const billingReference = "https://aistudio.google.com/docs/billing#am-i-charged-for-failed-requests";
    const policy = (reference: string, ...args: string[]) => invoke(command, `--attempt=${attemptId}`, `--reference=${reference}`, ...args);
    try {
      await writeFile(planFile, JSON.stringify(plan));
      const journal = await openProviderEvalJournal(journalFile);
      try {
        const held = await executeProviderEval({ plan, approval, ...journal, now: () => at, transport: async request =>
          caseRefusal && request.kind === "capability"
            ? { status: "completed", httpStatus: 200, usage: { inputTokens: 1, outputTokens: 1 }, elapsedMs: 1,
              reportedModel: "gemini-3.8-flash", responseReference: null, payload: { probe: "ok" } }
            : { status: "failed", httpStatus: caseRefusal ? 400 : 402, usage: null, elapsedMs: 1,
              reportedModel: null, responseReference: null, payload: null },
        });
        expect(held).toMatchObject({ stoppedReason: "unknown-usage", dispatchedRequests: count });
      } finally { await journal.close(); }
      const before = await readFile(journalFile, "utf8");
      await expect(policy("https://example.test/not-official")).rejects.toMatchObject({ stderr: expect.stringMatching(/official/i) });
      await expect(policy(billingReference, "--usage=unused.json")).rejects.toMatchObject({ stderr: expect.stringMatching(/only/i) });
      expect(await readFile(journalFile, "utf8")).toBe(before);
      const settled = await policy(billingReference);
      const dispositionKey = caseRefusal ? "policyNonbillableHttpRefusal" : "policyNonbillableCapabilityAttempt";
      expect(JSON.parse(settled.stdout)).toMatchObject({ liveRequests: 0, [dispositionKey]: {
        type: "policy-nonbillable", attemptId, reference: billingReference, observedAt: at, tokenChargeUsd: "0",
        ...(caseRefusal ? { httpStatus: 400 } : {}),
      } });
      const after = await readFile(journalFile, "utf8");
      expect(after.startsWith(before)).toBe(true);
      expect(JSON.parse(after.slice(before.length)).record).not.toHaveProperty("usage");
      await expect(policy(billingReference)).rejects.toMatchObject({ stderr: expect.stringMatching(/once/i) });
      expect(await readFile(journalFile, "utf8")).toBe(after);
      const report = await invoke("report", `--output=${outputFile}`);
      expect(JSON.parse(report.stdout)).toMatchObject({ unknownMaximumUsd: "0", dispatchedRequests: count, notSentRequests: 0,
        productionPromotion: false, [caseRefusal ? "policyNonbillableHttpRefusals" : "policyNonbillableCapabilityAttempts"]: [{ attemptId }] });
      expect(JSON.parse(await readFile(outputFile, "utf8"))).toMatchObject(caseRefusal ? {
        availability: [{ status: "available", reportedUsage: true }],
        entries: [{ output: null, independentReview: null, attempts: [{ usage: null }] }],
      } : {
        availability: [{ status: "failed", reportedUsage: false }], capabilityAccounting: [{ settlement: null }], entries: [],
      });
    } finally { await rm(directory, { recursive: true, force: true }); }
  }
  it("appends a Gemini 402 policy disposition without provider access", async () => verifyGeminiPolicyCli(false));
  it("records an observed Gemini case HTTP error without provider access", async () => verifyGeminiPolicyCli(true));
  it("rejects canonical and inode output aliases before touching the journal", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "ai-eval-alias-")); const alias = `${directory}-alias`;
    try {
      await symlink(directory, alias, "dir");
      const journalFile = path.join(directory, "run.jsonl"); const planFile = path.join(directory, "plan.json");
      const plan = createProviderEvalPlan({ runId: "aliases", purpose: "capability", profileIds: ["luna-high"], maximumProviderUsd: "1", maximumRequests: 1,
        createdAt: "2026-10-25T12:00:00.000Z", expiresAt: "2026-10-25T13:00:00.000Z" });
      await writeFile(planFile, JSON.stringify(plan));
      const journal = await openProviderEvalJournal(journalFile); await journal.close();
      const original = await readFile(journalFile, "utf8");
      const hardlink = path.join(directory, "hardlink.jsonl");
      const targetLink = path.join(directory, "target-link.jsonl"); await symlink(journalFile, targetLink);
      for (const output of [path.join(alias, "run.jsonl"), targetLink, path.join(directory, "RUN.JSONL"), `${journalFile}.lock`, hardlink]) {
        if (output === hardlink) await link(journalFile, hardlink);
        await expect(exec(process.execPath, ["--import", "tsx", "scripts/run-provider-eval.ts", "report", `--plan=${planFile}`, `--journal=${journalFile}`, `--output=${output}`]))
          .rejects.toMatchObject({ stderr: expect.stringContaining("distinct") });
        expect(await readFile(journalFile, "utf8")).toBe(original);
        await expect(stat(`${journalFile}.lock`)).rejects.toMatchObject({ code: "ENOENT" });
      }
    } finally { await rm(alias, { force: true }); await rm(directory, { recursive: true, force: true }); }
  });
});
