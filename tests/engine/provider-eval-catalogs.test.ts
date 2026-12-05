/** Spec: federal/ai-evaluation-catalogs.yaml. Offline synthetic transport only. */
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { AI_PRICES, calculateAiCost, maximumAiRequestCost } from "../../packages/engine/src/ai-pricing";
import { scoreProviderEvalEntry, summarizeProviderModelLiveEvalTemplate } from "../../packages/engine/src/provider-model-eval";
import { taxProviderModelEvalFixtures } from "../../packages/engine/src/provider-eval-fixtures";
import { getProviderEvalCatalog, matchesProviderEvalModel } from "../../packages/engine/src/provider-eval-provenance";
import { openProviderEvalJournal } from "../../scripts/lib/provider-eval-journal";
import { createProviderEvalPlan, executeProviderEval, providerEvalDigest, summarizeProviderEvalJournal, validatePlan,
  type EvalJournalRecord, type ProviderEvalPlan, type ProviderEvalRequest } from "../../scripts/lib/provider-eval-runner";

const catalogVersion = "provider-eval-catalog/2026-12-04";
const at = "2026-12-04T12:00:00.000Z";
const settings = { runId: "archived-catalog", purpose: "capability" as const, profileIds: ["baseline-gpt-5-mini"],
  maximumProviderUsd: "1", maximumRequests: 1, createdAt: at, expiresAt: "2026-12-04T13:00:00.000Z" };
function approvalFor(plan: ProviderEvalPlan) {
  return { version: 1, planDigest: providerEvalDigest(plan), authorizedBy: "synthetic-test-owner",
    authorizationReference: "test-only", approvedAt: plan.createdAt, expiresAt: plan.expiresAt,
    maximumProviderUsd: "1", maximumRequests: plan.maximumRequests, accountReference: "fake-test-account", syntheticOnly: true };
}
const mockedProbe = async (request: ProviderEvalRequest) => ({
  status: "completed" as const, usage: { inputTokens: 100, outputTokens: 100 }, elapsedMs: 1,
  reportedModel: request.profile.model, responseReference: "synthetic-archived-catalog-response", payload: { probe: "ok" },
});
const pretty = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

it("retains unstamped legacy plan, approval and archived journal bytes and costs", async () => {
  // Captured on base 1ffbdb918 before the catalog change.
  const plan = createProviderEvalPlan(settings);
  const approval = approvalFor(plan);
  expect(sha256(pretty(validatePlan(JSON.parse(pretty(plan)))))).toBe("a666c2f8c3065c190824128b0569933753a36773ec0aa4716d3ae4d72fe5b992");
  expect(sha256(pretty(approval))).toBe("1698a47e92b21dd9c99c8bfad2b0080e65f7269bb7d7606ab1af9faa1fb7ab73");
  const dir = await mkdtemp(join(tmpdir(), "provider-eval-catalog-test-"));
  const file = join(dir, "archive");
  try {
    const original = await readFile(new URL("../fixtures/provider-eval-legacy-catalog.jsonl", import.meta.url));
    expect(sha256(original)).toBe("f8d358d650ce8fba151019340108dac34d54cd41a95ad2843fee455ba59e8a56");
    await writeFile(file, original, { mode: 0o600 });
    const reopened = await openProviderEvalJournal(file);
    const transport = vi.fn(mockedProbe);
    const first = await executeProviderEval({ plan, approval, ...reopened, now: () => at, transport });
    await reopened.close();
    expect(sha256(pretty(first.template))).toBe("2dfb2baaa3e885637048e2f64a10f7511059521f53efc97fcbc702e540518026");
    expect(first.knownProviderCostUsd).toBe("0.000225");
    expect(reopened.records[1]).toMatchObject({ maximumUsd: "0.003072" });
    const stamped = createProviderEvalPlan({ ...settings, catalogVersion });
    expect(() => summarizeProviderEvalJournal(stamped, reopened.records)).toThrow(/journal run identity/i);
    expect(transport).not.toHaveBeenCalled();
    expect(await readFile(file)).toEqual(original);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it("requires an exact explicit catalog for planning, replay and scoring", async () => {
  expect(() => createProviderEvalPlan({ ...settings, catalogVersion: "unknown" })).toThrow();
  expect(() => createProviderEvalPlan({ ...settings, profileIds: ["terra-low"] })).toThrow();
  const plan = createProviderEvalPlan({ ...settings, catalogVersion, profileIds: ["terra-low"] });
  expect(plan).toMatchObject({ catalogVersion, executionContract: { catalogVersion, profiles: [
    { id: "terra-low", model: "gpt-6.1-terra", effort: "low" },
  ] } });
  const { catalogVersion: _stamp, ...unstamped } = plan;
  expect(() => validatePlan(unstamped)).toThrow();
  const records: EvalJournalRecord[] = [];
  const transport = vi.fn(mockedProbe);
  const input = { records, append: async (record: EvalJournalRecord) => { records.push(record); }, now: () => at, transport };
  const legacy = createProviderEvalPlan(settings);
  await expect(executeProviderEval({ ...input, plan, approval: approvalFor(legacy) })).rejects.toThrow(/Approval/);
  expect(transport).not.toHaveBeenCalled();
  const run = await executeProviderEval({ ...input, plan, approval: approvalFor(plan) });
  expect(run).toMatchObject({ knownProviderCostUsd: "0.0006", productionPromotion: false });
  expect(run.template).toMatchObject({ catalogVersion, capabilityAccounting: [{ catalogVersion, maximumUsd: "0.016896" }] });
  expect(summarizeProviderModelLiveEvalTemplate(run.template, undefined, at)).toBeDefined();
  const mixed = structuredClone(run.template);
  const first = mixed.capabilityAccounting?.[0];
  if (!first) throw new Error("Expected stamped capability accounting.");
  delete first.catalogVersion;
  expect(() => summarizeProviderModelLiveEvalTemplate(mixed, undefined, at)).toThrow(/catalog/i);

  const fixture = taxProviderModelEvalFixtures.find(item => item.id === "case-income-w2-zero-withholding");
  if (!fixture) throw new Error("Missing frozen comparison fixture.");
  const smokePlan = createProviderEvalPlan({ ...settings, catalogVersion, profileIds: ["terra-low"],
    purpose: "smoke", fixtureIds: [fixture.id], maximumRequests: 4 });
  const smokeRecords: EvalJournalRecord[] = [];
  const smoke = await executeProviderEval({ plan: smokePlan, approval: approvalFor(smokePlan),
    records: smokeRecords, append: async record => { smokeRecords.push(record); }, now: () => at,
    transport: async request => {
      const probe = await mockedProbe(request);
      return request.kind === "capability" ? probe : { ...probe, responseReference: request.attemptId,
        payload: { disposition: "answer", sourceIds: [fixture.sourceIds[0]], facts: [], label: "Statement",
          payer: "[organization-1]", documentPeriod: "2026", summary: "Unconfirmed extraction", suggestions: [] } };
    },
  });
  expect(smoke.knownProviderCostUsd).toBe("0.0024");
  expect(smoke.template.entries).toHaveLength(3);
  expect(scoreProviderEvalEntry(smoke.template.entries[0], fixture)).toMatchObject({
    provenanceMatches: true, knownActualCostUsd: "0.0006", knownFilingSeasonCostUsd: "0.0006",
  });
  const unstampedRows = structuredClone(smoke.template);
  delete unstampedRows.entries[0].measurement?.catalogVersion;
  expect(() => summarizeProviderModelLiveEvalTemplate(unstampedRows, undefined, at)).toThrow(/catalog/i);
});

it("keeps old shutdown enforced when an approved legacy run reaches dispatch", async () => {
  const plan = createProviderEvalPlan({ ...settings, createdAt: "2026-12-10T23:00:00.000Z", expiresAt: "2026-12-11T01:00:00.000Z" });
  const records: EvalJournalRecord[] = [];
  const transport = vi.fn(mockedProbe);
  const run = await executeProviderEval({ plan, approval: approvalFor(plan), records, transport,
    now: () => "2026-12-11T00:00:00.000Z", append: async record => { records.push(record); } });
  expect(run).toMatchObject({ stoppedReason: "model-shutdown", dispatchedRequests: 0 });
  expect(transport).not.toHaveBeenCalled();
});

it("prices Terra Standard and its exact long-context and cache boundaries", () => {
  const catalog = getProviderEvalCatalog(catalogVersion);
  const { prices } = catalog;
  expect(matchesProviderEvalModel("gpt-6.1-terra", "gpt-6.1-terra", catalog)).toBe(true);
  expect(matchesProviderEvalModel("gpt-6.1-terra", "gpt-6.1-terra-unverified", catalog)).toBe(false);
  const base = { inputTokens: 272000, outputTokens: 1000, cachedInputTokens: 1000,
    cacheWrite30mTokens: 1000, cacheWrite12hTokens: 1000 };
  expect(calculateAiCost("gpt-6.1-terra", at, base, prices).providerCostUsd).toBe("0.2778");
  expect(calculateAiCost("gpt-6.1-terra", at,
    { ...base, inputTokens: 272001, regionalProcessing: true }, prices).providerCostUsd).toBe("0.6084122");
  expect(maximumAiRequestCost("gpt-6.1-terra", at, 4096, 1024, prices).providerCostUsd).toBe("0.016896");
  expect(AI_PRICES.some(price => price.model === "gpt-6.1-terra")).toBe(false);
});
