/** Spec: federal/ai-evaluation-catalogs.yaml. Offline synthetic transport only. */
import { afterEach, expect, it, vi } from "vitest";
import { AI_PRICES, type AiPrice } from "../../packages/engine/src/ai-pricing";
import { PROVIDER_EVAL_TERRA_CATALOG } from "../../packages/engine/src/provider-eval-provenance";
import { createProviderEvalPlan, executeProviderEval, providerEvalDigest, reconcileProviderEvalAttempt,
  summarizeProviderEvalJournal, type EvalJournalRecord } from "../../scripts/lib/provider-eval-runner";

vi.mock("../../packages/engine/src/ai-pricing", async importOriginal => {
  const original = await importOriginal<typeof import("../../packages/engine/src/ai-pricing")>();
  return { ...original, AI_PRICES: [...original.AI_PRICES] };
});

const currentPrices = AI_PRICES as AiPrice[];
const initialPrices = [...currentPrices];
afterEach(() => { currentPrices.splice(0, currentPrices.length, ...initialPrices); });

const createdAt = "2026-12-04T23:59:59.999Z";
const nextDay = "2026-12-05T00:00:00.000Z";
const expiresAt = "2026-12-05T01:00:00.000Z";
const model = "gpt-6-luna";
const usage = { inputTokens: 100, outputTokens: 100 };
const probe = { status: "completed" as const, reportedModel: model, usage, elapsedMs: 1,
  responseReference: "synthetic-catalog-price-probe", payload: { probe: "ok" } };
function setup(catalogVersion?: string, purpose: "capability" | "smoke" = "capability") {
  const plan = createProviderEvalPlan({ runId: "live-price-guard", purpose, profileIds: ["luna-high"],
    ...(purpose === "smoke" ? { fixtureIds: ["case-income-w2-zero-withholding"] } : {}),
    maximumProviderUsd: "1", maximumRequests: purpose === "smoke" ? 4 : 1, createdAt, expiresAt, catalogVersion });
  const approval = { version: 1, planDigest: providerEvalDigest(plan), authorizedBy: "synthetic-test-owner",
    authorizationReference: "test-only", approvedAt: createdAt, expiresAt,
    maximumProviderUsd: plan.maximumProviderUsd, maximumRequests: plan.maximumRequests,
    accountReference: "fake-test-account", syntheticOnly: true };
  const records: EvalJournalRecord[] = [];
  return { plan, approval, records, now: () => createdAt,
    append: async (record: EvalJournalRecord) => { records.push(record); } };
}
function newRate(effectiveFrom?: string) {
  const index = currentPrices.findIndex(price => price.model === model);
  if (index < 0) throw new Error("Missing current Luna price.");
  const price = { ...currentPrices[index], cachedInput: "0.03" };
  if (effectiveFrom) currentPrices.push({ ...price, effectiveFrom });
  else currentPrices[index] = price;
}

it("holds same-effective-date pricing changes at both dispatch checkpoints", async () => {
  {
    const state = setup();
    const transport = vi.fn(async () => probe);
    newRate();
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({
      stoppedReason: "price-changed", dispatchedRequests: 0, notSentRequests: 0, unknownMaximumUsd: "0",
    });
    expect(state.records.map(record => record.type)).toEqual(["start"]);
    expect(transport).not.toHaveBeenCalled();
  }

  currentPrices.splice(0, currentPrices.length, ...initialPrices);
  const state = setup(PROVIDER_EVAL_TERRA_CATALOG);
  const transport = vi.fn(async () => probe);
  const result = await executeProviderEval({ ...state, transport, append: async record => {
    await state.append(record);
    if (record.type === "dispatch") newRate();
  } });
  expect(result).toMatchObject({
    stoppedReason: "price-changed", dispatchedRequests: 0, notSentRequests: 1, unknownMaximumUsd: "0",
  });
  expect(state.records.at(-1)).toMatchObject({ type: "not-sent", reason: "price-changed-before-send" });
  expect(transport).not.toHaveBeenCalled();
});

it("holds a resumed request at a newly published UTC price boundary", async () => {
  const state = setup(undefined, "smoke");
  newRate("2026-12-05");
  const controller = new AbortController();
  const first = await executeProviderEval({ ...state, signal: controller.signal, transport: async () => {
    controller.abort();
    return probe;
  } });
  expect(first).toMatchObject({ stoppedReason: "cancelled", dispatchedRequests: 1, knownProviderCostUsd: "0.00006" });
  const prefix = structuredClone(state.records);
  const transport = vi.fn(async () => probe);
  const resumed = await executeProviderEval({ ...state, now: () => nextDay, transport });
  expect(resumed).toMatchObject({ stoppedReason: "price-changed", dispatchedRequests: 1, knownProviderCostUsd: "0.00006" });
  expect(state.records).toEqual(prefix);
  expect(transport).not.toHaveBeenCalled();
});

it("reconciles archived billed usage against the approved historical price", async () => {
  const state = setup(PROVIDER_EVAL_TERRA_CATALOG);
  const unresolved = await executeProviderEval({ ...state,
    transport: async () => ({ ...probe, status: "failed", usage: null, payload: null }) });
  expect(unresolved).toMatchObject({ stoppedReason: "unknown-usage", unknownMaximumUsd: "0.0016896" });
  newRate();
  const receipt = reconcileProviderEvalAttempt(state.plan, state.records, {
    attemptId: "luna-high:capability:0", billedModel: model, evidenceReference: "synthetic-confirmed-catalog-invoice",
    usage: { ...usage, cachedInputTokens: 100 }, at: nextDay,
  });
  await state.append(receipt);
  expect(summarizeProviderEvalJournal(state.plan, state.records)).toMatchObject({
    knownProviderCostUsd: "0.000051", unknownMaximumUsd: "0",
  });
});
