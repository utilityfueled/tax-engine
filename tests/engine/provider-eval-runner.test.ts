import { providerEvalExpectedAuditAmounts } from "../../packages/engine/src/provider-eval-application";
import { describe, expect, it, vi } from "vitest";
import Decimal from "decimal.js";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProviderEvalPlan, executeProviderEval, providerEvalDigest, providerEvalExecutionContract, reconcileProviderEvalAttempt, recordGemini402PolicyDisposition, recordGeminiHttpRefusalPolicyDisposition, summarizeProviderEvalJournal, validatePlan, validateProviderEvalJournal, type EvalJournalRecord, type ProviderEvalRequest, type ProviderEvalTransport } from "../../scripts/lib/provider-eval-runner";
import { openProviderEvalJournal } from "../../scripts/lib/provider-eval-journal";
import { createLiveProviderEvalTransport } from "../../scripts/lib/provider-eval-transport";
import { taxProviderModelEvalFixtures } from "../../packages/engine/src/provider-eval-fixtures";
import { buildProviderModelEvalFixturePack, providerModelCandidates, scoreProviderEvalEntry, summarizeProviderModelLiveEvalTemplate } from "../../packages/engine/src/provider-model-eval";
import { AI_TASKS } from "../../packages/engine/src/ai-task-registry";
import { maximumAiRequestCost } from "../../packages/engine/src/ai-pricing";
import { LEGACY_PROVIDER_EVAL_CONTRACT, PROVIDER_EVAL_CONTRACT, PROVIDER_EVAL_CONTRACT_V3 } from "../../scripts/lib/provider-eval-contract";
const at = "2026-10-25T12:00:00.000Z";
function setup(maximumProviderUsd = "1", start = at, expiresAt = "2026-10-25T13:00:00.000Z") {
  const plan = createProviderEvalPlan({ runId: "test-run", purpose: "smoke", profileIds: ["luna-high"],
    fixtureIds: ["case-income-w2-zero-withholding"], maximumProviderUsd, maximumRequests: 4,
    createdAt: start, expiresAt });
  const approval = { version: 1, planDigest: providerEvalDigest(plan), authorizedBy: "synthetic-test-owner",
    authorizationReference: "test-only-not-live-authority", approvedAt: start, expiresAt: plan.expiresAt,
    maximumProviderUsd, maximumRequests: 4, accountReference: "test-account", syntheticOnly: true };
  const records: EvalJournalRecord[] = [];
  return { plan, approval, records, append: async (record: EvalJournalRecord) => { records.push(structuredClone(record)); }, now: () => start };
}
const good = { status: "completed" as const, usage: { inputTokens: 100, outputTokens: 100 }, elapsedMs: 50,
  reportedModel: "gpt-6-luna", responseReference: null, payload: { probe: "ok" } };
const sourceIdFor = (id: string) => taxProviderModelEvalFixtures.find(fixture => fixture.id === id)!.sourceIds[0];
const validCasePayload = { disposition: "answer", sourceIds: [sourceIdFor("case-income-w2-zero-withholding")], facts: [],
  label: "Statement", payer: "[organization-1]", documentPeriod: "2026", summary: "Unconfirmed extraction", suggestions: [] };

describe("observed Gemini HTTP 402 policy reconciliation", () => {
  const billingReference = "https://aistudio.google.com/docs/billing#am-i-charged-for-failed-requests";
  const observedAt = "2026-12-01T23:45:19.150Z";
  const policyAt = "2026-12-01T23:48:41.000Z";
  const attemptId = "gemini-flash-high:capability:0";
  const failure = { status: "failed" as const, httpStatus: 402, usage: null, elapsedMs: 294,
    reportedModel: null, responseReference: null, payload: null };
  const evidence = { attemptId, reference: billingReference, at: policyAt };

  async function stopped(profileIds = ["gemini-flash-high", "baseline-gpt-5-mini"],
    purpose: "smoke" | "capability" = "smoke", start = observedAt) {
    const base = setup("1", start, "2026-12-02T17:00:00.000Z");
    const plan = createProviderEvalPlan({ runId: "gemini-402-policy", purpose, profileIds,
      ...(purpose === "smoke" ? { fixtureIds: base.plan.fixtureIds } : {}), maximumProviderUsd: "1", maximumRequests: 8,
      createdAt: start, expiresAt: base.plan.expiresAt });
    const approval = { ...base.approval, planDigest: providerEvalDigest(plan), maximumRequests: 8 };
    const state = { ...base, plan, approval };
    const transport = vi.fn(async () => failure);
    const held = await executeProviderEval({ ...state, transport });
    expect(held).toMatchObject({ stoppedReason: "unknown-usage", dispatchedRequests: 1 });
    expect(transport).toHaveBeenCalledTimes(1);
    return state;
  }

  it("resumes other development profiles after a documented nonbillable Gemini 402", async () => {
    const state = await stopped();
    const original = structuredClone(state.records);
    const unchangedPlan = providerEvalDigest(state.plan);
    const disposition = recordGemini402PolicyDisposition(state.plan, state.records, evidence);
    expect(disposition).toMatchObject({ type: "policy-nonbillable", attemptId, model: "gemini-3.8-flash", observedAt,
      requestUrl: "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
      reference: billingReference, at: policyAt });
    await state.append(disposition);
    expect(() => validateProviderEvalJournal(state.plan, state.records)).not.toThrow();
    expect(() => recordGemini402PolicyDisposition(state.plan, state.records, evidence)).toThrow(/once|conflict/i);
    expect(() => reconcileProviderEvalAttempt(state.plan, state.records, { attemptId, billedModel: "gemini-3.8-flash",
      evidenceReference: "conflicting-paid-invoice", usage: good.usage, at: policyAt })).toThrow(/once|conflict/i);
    const beforeReplay = summarizeProviderEvalJournal(state.plan, state.records);
    expect(beforeReplay).toMatchObject({ knownProviderCostUsd: "0", unknownMaximumUsd: "0", dispatchedRequests: 1,
      policyNonbillableCapabilityAttempts: [disposition], productionPromotion: false });
    expect(beforeReplay.template.availability).toMatchObject([{ profileId: "gemini-flash-high", status: "failed",
      structuredOutput: false, reportedUsage: false }]);
    expect(beforeReplay.template.capabilityAccounting).toMatchObject([{ profileId: "gemini-flash-high", settlement: null }]);
    const transport = vi.fn(async (request: ProviderEvalRequest) => ({ ...good, httpStatus: 200,
      reportedModel: "gpt-5-mini", payload: request.kind === "capability" ? good.payload : validCasePayload }));
    const resumed = await executeProviderEval({ ...state, now: () => policyAt, transport });
    expect(resumed).toMatchObject({ stoppedReason: "completed", knownProviderCostUsd: "0.0009", unknownMaximumUsd: "0",
      dispatchedRequests: 5, notSentRequests: 0, productionPromotion: false });
    expect(transport.mock.calls.map(([request]) => request.attemptId)).toEqual([
      "baseline-gpt-5-mini:capability:0", "baseline-gpt-5-mini:case-income-w2-zero-withholding:1",
      "baseline-gpt-5-mini:case-income-w2-zero-withholding:2", "baseline-gpt-5-mini:case-income-w2-zero-withholding:3",
    ]);
    expect(state.records.slice(0, original.length)).toEqual(original);
    expect(providerEvalDigest(state.plan)).toBe(unchangedPlan);
    expect(() => validateProviderEvalJournal(state.plan, state.records)).not.toThrow();
    const altered = state.records.map(item => item.type === "policy-nonbillable" ? { ...item, model: "gemini-3-flash-preview" } : item);
    expect(() => summarizeProviderEvalJournal(state.plan, altered)).toThrow(/match|policy/i);
  });

  it.each([
    ["unknown observation", { observedAt: null }], ["timeout", { httpStatus: undefined }],
    ["wrong HTTP status", { httpStatus: 429 }], ["wrong result status", { status: "unavailable" }],
    ["reported usage", { usage: { inputTokens: 0, outputTokens: 0 } }],
    ["reported model", { reportedModel: "gemini-3.8-flash" }], ["response identity", { responseReference: "a".repeat(64) }],
    ["request receipt", { requestReferenceDigest: "b".repeat(64) }],
  ] as const)("holds Gemini 402 policy candidates with incompatible evidence (%s)", async (_label, changed) => {
    const state = await stopped();
    const records = state.records.map(item => item.type === "result" ? { ...item, ...changed } : item);
    expect(() => recordGemini402PolicyDisposition(state.plan, records, evidence)).toThrow(/402|policy/i);
    expect(summarizeProviderEvalJournal(state.plan, records).unknownMaximumUsd).toBe("0.006912");
  });

  it("rejects policy admission outside its observed development capability scope", async () => {
    const state = await stopped();
    const incompatible = await stopped(["luna-high"]);
    const capabilityOnly = await stopped(["gemini-flash-high"], "capability");
    const receipt: EvalJournalRecord = { type: "reconcile", attemptId, billedModel: "gemini-3.8-flash",
      usage: good.usage, evidenceReference: "documented-invoice", at: policyAt };
    for (const [plan, records, input] of [
      [state.plan, state.records, { ...evidence, reference: "https://example.test/not-the-policy" }],
      [state.plan, state.records.slice(0, -1), evidence],
      [state.plan, state.records, { ...evidence, at: "2026-12-01T23:44:00.000Z" }],
      [state.plan, [...state.records, receipt], evidence],
      [incompatible.plan, incompatible.records, { ...evidence, attemptId: "luna-high:capability:0" }],
      [capabilityOnly.plan, capabilityOnly.records, evidence],
    ] as const) expect(() => recordGemini402PolicyDisposition(plan, records, input)).toThrow(/policy|402/i);
  });

  it("keeps an earlier Gemini 402 unpriced without evidence for that date", async () => {
    const past = await stopped(["gemini-flash-high"], "smoke", "2026-11-30T23:59:59.999Z");
    expect(() => recordGemini402PolicyDisposition(past.plan, past.records, evidence)).toThrow(/december 1/i);
    expect(summarizeProviderEvalJournal(past.plan, past.records).unknownMaximumUsd).toBe("0.006912");
    const firstDay = await stopped(["gemini-flash-high"], "smoke", "2026-12-01T00:00:00.000Z");
    expect(recordGemini402PolicyDisposition(firstDay.plan, firstDay.records, evidence).tokenChargeUsd).toBe("0");
  });

  it("resumes only undispatched attempts after a documented Gemini case refusal", async () => {
    const profile = "baseline-gemini-3-flash-preview";
    const caseId = "case-income-w2-zero-withholding";
    const refusedAttempt = `${profile}:${caseId}:1`;
    const base = setup("1", observedAt, "2026-12-02T17:00:00.000Z");
    const plan = createProviderEvalPlan({ runId: "gemini-case-http-error", purpose: "smoke", profileIds: [profile],
      fixtureIds: [caseId], maximumProviderUsd: "1", maximumRequests: 4, createdAt: observedAt, expiresAt: base.plan.expiresAt });
    const state = { ...base, plan, approval: { ...base.approval, planDigest: providerEvalDigest(plan) } };
    const success = { ...good, httpStatus: 200, reportedModel: "gemini-3-flash-preview" };
    const held = await executeProviderEval({ ...state, transport: async request =>
      request.kind === "capability" ? success : { ...failure, httpStatus: 400 } });
    expect(held).toMatchObject({ stoppedReason: "unknown-usage", dispatchedRequests: 2, unknownMaximumUsd: "0.036576" });
    const prefix = structuredClone(state.records);
    const input = { ...evidence, attemptId: refusedAttempt };
    expect(() => recordGemini402PolicyDisposition(plan, state.records, input)).toThrow(/capability|402/i);
    const disposition = recordGeminiHttpRefusalPolicyDisposition(plan, state.records, input);
    expect(disposition).toMatchObject({ policy: "gemini-api-unary-http-error-no-token-charge/1", httpStatus: 400, observedAt });
    expect(disposition).not.toHaveProperty("usage");
    await state.append(disposition);
    expect(() => recordGeminiHttpRefusalPolicyDisposition(plan, state.records, input)).toThrow(/once|conflict/i);
    const settled = summarizeProviderEvalJournal(plan, state.records);
    expect(settled).toMatchObject({ knownProviderCostUsd: held.knownProviderCostUsd, unknownMaximumUsd: "0",
      policyNonbillableHttpRefusals: [disposition], productionPromotion: false });
    expect(settled.template.entries[0]).toMatchObject({ applicationSchemaValid: null, independentReview: null, output: null,
      attempts: [{ usage: null }], measurement: { reportedModel: null, responseReference: null, normalizationStatus: "failed" } });
    expect(() => validateProviderEvalJournal(plan, [...prefix, { ...disposition, httpStatus: 500 }])).toThrow(/match|policy/i);
    const transport = vi.fn(async (_request: ProviderEvalRequest) => ({ ...success, payload: validCasePayload }));
    const resumed = await executeProviderEval({ ...state, now: () => policyAt, transport });
    expect(resumed).toMatchObject({ stoppedReason: "completed", dispatchedRequests: 4, unknownMaximumUsd: "0", productionPromotion: false });
    expect(transport.mock.calls.map(([request]) => request.attemptId)).toEqual([`${profile}:${caseId}:2`, `${profile}:${caseId}:3`]);
    expect(state.records.slice(0, prefix.length)).toEqual(prefix);
    expect(providerEvalDigest(plan)).toBe(state.approval.planDigest);
  });

  it.each([
    ["HTTP 401 unavailable", { httpStatus: 401, status: "unavailable" }, true],
    ["HTTP 429", { httpStatus: 429 }, true],
    ["HTTP 500", { httpStatus: 500 }, true],
    ["HTTP 599", { httpStatus: 599 }, true],
    ["HTTP 399", { httpStatus: 399 }, false],
    ["HTTP 200", { httpStatus: 200 }, false],
    ["timeout", { httpStatus: undefined }, false],
    ["unknown observation", { observedAt: null }, false],
    ["usage present", { usage: good.usage }, false],
    ["provider response identity", { responseReference: "a".repeat(64) }, false],
    ["provider request identity", { requestReferenceDigest: "b".repeat(64) }, false],
    ["wrong result status for HTTP 401", { httpStatus: 401 }, false],
  ] as const)("validates the observed Gemini HTTP error category (%s)", async (_label, change, eligible) => {
    const state = await stopped();
    const records = state.records.map(item => item.type === "result" ? { ...item, ...change } : item);
    const record = () => recordGeminiHttpRefusalPolicyDisposition(state.plan, records, evidence);
    if (eligible) expect(record()).toMatchObject({ httpStatus: "httpStatus" in change ? change.httpStatus : 402 });
    else expect(record).toThrow(/Gemini HTTP error policy/i);
  });

  it("holds Gemini HTTP refusals before the verified policy date and outside development smoke", async () => {
    const earlier = await stopped(["gemini-flash-high"], "smoke", "2026-11-30T23:59:59.999Z");
    const capability = await stopped(["gemini-flash-high"], "capability");
    const other = await stopped(["luna-high"]);
    expect(() => recordGeminiHttpRefusalPolicyDisposition(earlier.plan, earlier.records, evidence)).toThrow(/December 1/i);
    expect(() => recordGeminiHttpRefusalPolicyDisposition(capability.plan, capability.records, evidence)).toThrow(/development smoke/i);
    expect(() => recordGeminiHttpRefusalPolicyDisposition(other.plan, other.records, { ...evidence, attemptId: "luna-high:capability:0" })).toThrow(/Google request/i);
  });
});

function capabilitySetup(profileIds: string[], maximumProviderUsd = "1", runId = "test-provider-evidence-namespaces") {
  const state = setup(maximumProviderUsd);
  const plan = createProviderEvalPlan({ runId, purpose: "capability", profileIds,
    maximumProviderUsd, maximumRequests: profileIds.length, createdAt: at, expiresAt: state.plan.expiresAt });
  return { ...state, plan, approval: { ...state.approval, planDigest: providerEvalDigest(plan), maximumRequests: profileIds.length } };
}

function tinyChargeCapabilityTransport() {
  return vi.fn(async (request: ProviderEvalRequest) => ({ ...good, reportedModel: request.profile.model,
    usage: request.profile.provider === "google"
      ? { inputTokens: 0, outputTokens: 0, cachedTokenHours: "1e-100" }
      : good.usage }));
}

function interruptAfterDispatch(state: ReturnType<typeof setup>, kind: "capability" | "case") {
  return async (record: EvalJournalRecord) => {
    await state.append(record);
    if (record.type === "dispatch" && record.kind === kind) throw new Error("Synthetic interruption after durable dispatch.");
  };
}

async function priorVerifiedReceiptAndNextHold() {
  const state = setup();
  const transport = vi.fn().mockResolvedValueOnce({ ...good, responseReference: "response:test" })
    .mockRejectedValueOnce(new Error("first synthetic timeout"))
    .mockRejectedValueOnce(new Error("second synthetic timeout")).mockResolvedValue(good);
  const evidence = (repeat: number, evidenceReference: string) => ({
    attemptId: `luna-high:case-income-w2-zero-withholding:${repeat}`, evidenceReference,
    billedModel: "gpt-6-luna", usage: good.usage, at,
  });
  expect((await executeProviderEval({ ...state, transport })).stoppedReason).toBe("unknown-usage");
  const firstReceipt = reconcileProviderEvalAttempt(state.plan, state.records, evidence(1, "  synthetic-invoice-line  "));
  await state.append(firstReceipt);
  expect(await executeProviderEval({ ...state, transport })).toMatchObject({
    stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0.0111056",
  });
  expect(transport).toHaveBeenCalledTimes(3);
  return { state, transport, evidence, firstReceipt };
}

async function priorResponseAndNextHold() {
  const state = setup();
  const references = { capability: "synthetic-capability-response", case: "shared-id", own: "synthetic-timeout-response" };
  const transport = vi.fn()
    .mockResolvedValueOnce({ ...good, responseReference: references.capability })
    .mockResolvedValueOnce({ ...good, responseReference: ` \t${references.case}\n`, payload: validCasePayload })
    .mockResolvedValueOnce({ ...good, status: "failed", reportedModel: null, usage: null, responseReference: references.own, payload: null })
    .mockResolvedValue({ ...good, payload: validCasePayload });
  const evidence = (evidenceReference: string) => ({
    attemptId: "luna-high:case-income-w2-zero-withholding:2", evidenceReference,
    billedModel: "gpt-6-luna", usage: good.usage, at,
  });
  expect(await executeProviderEval({ ...state, transport })).toMatchObject({
    stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0.0111056",
  });
  return { state, transport, references, evidence };
}

describe("guarded repeated provider executor", () => {
  it("holds a case reusing its probe response and resumes only on distinct billing evidence", async () => {
    const state = setup();
    const reference = "synthetic-probe-case-response";
    const transport = vi.fn(async (request: ProviderEvalRequest) => request.kind === "capability"
      ? { ...good, responseReference: reference }
      : request.attemptId.endsWith(":1")
        ? { ...good, responseReference: ` \t${reference}\n`, elapsedMs: 9000, payload: validCasePayload }
        : { ...good, responseReference: `fixture:${request.attemptId}`, payload: validCasePayload });

    const held = await executeProviderEval({ ...state, transport });
    expect(held).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00006",
      unknownMaximumUsd: "0.0111056", legacyUnverifiedProviderCostUsd: "0.00006",
      bindingBlockers: ["provider-response-reference-reused"] });
    expect(held.template.entries[0]).toMatchObject({ applicationSchemaValid: null, output: null,
      attempts: [{ usage: null }], measurement: { normalizationStatus: "failed", responseReference: providerEvalDigest(reference) } });
    expect((await executeProviderEval({ ...state, transport })).stoppedReason).toBe("unknown-usage");
    expect(transport).toHaveBeenCalledTimes(2);
    expect(() => validateProviderEvalJournal(state.plan, state.records)).not.toThrow();

    const receipt = { attemptId: "luna-high:case-income-w2-zero-withholding:1", evidenceReference: reference,
      billedModel: "gpt-6-luna", usage: good.usage, at };
    expect(() => reconcileProviderEvalAttempt(state.plan, state.records, receipt)).toThrow(/identifies another attempt/i);
    const receiptAt = "2026-10-25T12:00:01.000001Z";
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, { ...receipt, at: receiptAt,
      evidenceReference: "distinct-case-invoice-row" }));
    const completed = await executeProviderEval({ ...state, transport, now: () => receiptAt });
    expect(completed).toMatchObject({ stoppedReason: "completed", knownProviderCostUsd: "0.00024", unknownMaximumUsd: "0",
      legacyUnverifiedProviderCostUsd: "0", bindingBlockers: ["provider-response-reference-reused"] });
    const [reconciled] = completed.template.entries;
    expect(reconciled).toMatchObject({ output: null, elapsedMs: null,
      attempts: [{ usage: good.usage, billingEvidence: { usageSource: "reconciliation" } }],
      measurement: { normalizationStatus: "failed" } });
    const fixture = taxProviderModelEvalFixtures.find(item => item.id === reconciled?.fixtureId);
    if (!fixture || !reconciled) throw new Error("Missing reconciled test entry or fixture.");
    expect(scoreProviderEvalEntry(reconciled, fixture)).toMatchObject({ schemaValid: false, accepted: false });
    expect(state.records).toContainEqual(expect.objectContaining({ type: "result", attemptId: receipt.attemptId,
      elapsedMs: 9000, observedAt: at }));
    const groupAt = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(completed.template, undefined, cutoff).groups
      .find(group => group.profileId === "luna-high" && group.task === "income-extraction");
    expect(groupAt(at)).toMatchObject({ knownProviderCostUsd: "0", completedRuns: 0, p95LatencyMs: null });
    expect(groupAt(receiptAt)).toMatchObject({ knownProviderCostUsd: "0.00018", completedRuns: 0, p95LatencyMs: 50 });
    expect(transport).toHaveBeenCalledTimes(4);
    expect(() => validateProviderEvalJournal(state.plan, state.records)).not.toThrow();
  });

  it("retains the first case charge when a later case reuses its response", async () => {
    const state = setup();
    const transport = vi.fn(async (request: ProviderEvalRequest) => request.kind === "capability"
      ? { ...good, responseReference: "synthetic-probe" }
      : { ...good, responseReference: "synthetic-shared-case-response", payload: validCasePayload });

    const held = await executeProviderEval({ ...state, transport });
    expect(held).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00012",
      unknownMaximumUsd: "0.0111056", legacyUnverifiedProviderCostUsd: "0.00006",
      bindingBlockers: ["provider-response-reference-reused"] });
    expect(held.template.entries).toMatchObject([
      { applicationSchemaValid: true, attempts: [{ usage: good.usage }], measurement: { normalizationStatus: "bound" } },
      { applicationSchemaValid: null, output: null, attempts: [{ usage: null }], measurement: { normalizationStatus: "failed" } },
    ]);
    expect(transport).toHaveBeenCalledTimes(3);
  });

  it("preserves an earlier distinct receipt when its case response reference is reused", async () => {
    const state = setup();
    const responseReference = "synthetic-case-response";
    const transport = vi.fn().mockResolvedValueOnce({ ...good, responseReference: "synthetic-probe" })
      .mockResolvedValueOnce({ ...good, responseReference, usage: null, payload: validCasePayload })
      .mockResolvedValueOnce({ ...good, responseReference, payload: validCasePayload });
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({ knownProviderCostUsd: "0.00006",
      unknownMaximumUsd: "0.0111056", bindingBlockers: [] });
    const reference = "independent-case-receipt";
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, {
      attemptId: "luna-high:case-income-w2-zero-withholding:1", evidenceReference: reference,
      billedModel: "gpt-6-luna", usage: good.usage, at,
    }));

    const held = await executeProviderEval({ ...state, transport });
    expect(held).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00012",
      unknownMaximumUsd: "0.0111056", bindingBlockers: ["provider-response-reference-reused"] });
    expect(held.template.entries).toMatchObject([
      { attempts: [{ usage: good.usage, billingEvidence: { evidenceReference: providerEvalDigest(reference) } }] },
      { output: null, attempts: [{ usage: null }] },
    ]);
    expect(transport).toHaveBeenCalledTimes(3);
  });

  it("keeps direct response identity separate by provider", async () => {
    const state = capabilitySetup(["luna-high", "gemini-flash-high"]);
    const transport = vi.fn(async (request: ProviderEvalRequest) => ({ ...good, reportedModel: request.profile.model,
      responseReference: "synthetic-shared-across-providers" }));

    const completed = await executeProviderEval({ ...state, transport });
    expect(completed).toMatchObject({ stoppedReason: "completed", unknownMaximumUsd: "0", bindingBlockers: [] });
    expect(completed.template.availability?.map(item => item.status)).toEqual(["available", "available"]);
    expect(transport).toHaveBeenCalledTimes(2);
    expect(() => validateProviderEvalJournal(state.plan, state.records)).not.toThrow();
  });
  it.each(["response", "receipt"])("accepts a Google receipt matching an OpenAI %s in the same journal", async firstEvidence => {
    const state = capabilitySetup(["luna-high", "gemini-flash-high"]);
    const reference = "synthetic-native-reference";
    const transport = vi.fn(async (request: ProviderEvalRequest) => {
      if (request.profile.provider === "google" || firstEvidence === "receipt") throw new Error("Synthetic timeout");
      return { ...good, responseReference: reference };
    });
    const run = () => executeProviderEval({ ...state, transport });
    expect((await run()).stoppedReason).toBe("unknown-usage");
    if (firstEvidence === "receipt") {
      await state.append(reconcileProviderEvalAttempt(state.plan, state.records, { attemptId: "luna-high:capability:0",
        evidenceReference: reference, billedModel: "gpt-6-luna", usage: good.usage, at }));
      expect((await run()).stoppedReason).toBe("unknown-usage");
    }
    const receipt = { attemptId: "gemini-flash-high:capability:0", evidenceReference: reference,
      billedModel: "gemini-3.8-flash", usage: good.usage, at };
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, receipt));
    validateProviderEvalJournal(state.plan, state.records);
    const replay = summarizeProviderEvalJournal(state.plan, state.records);
    expect(replay).toMatchObject({ knownProviderCostUsd: "0.00051", unknownMaximumUsd: "0", bindingBlockers: [] });
    const report = summarizeProviderModelLiveEvalTemplate(replay.template, undefined, at);
    expect(report.capabilityAccounting?.map(probe => [probe.providerCostUsd, probe.unknownMaximumUsd]))
      .toEqual([["0.00006", "0"], ["0.00045", "0"]]);
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it("requires exact current approval before any paid dispatch", async () => {
    const state = setup(); let calls = 0;
    const transport = async () => { calls++; return good; };
    await expect(executeProviderEval({ ...state, approval: null, transport })).rejects.toThrow(/approval/i);
    await expect(executeProviderEval({ ...state, approval: { ...state.approval, planDigest: "wrong" }, transport })).rejects.toThrow(/approval/i);
    await expect(executeProviderEval({ ...state, approval: { ...state.approval, expiresAt: "2026-10-24T00:00:00Z" }, transport })).rejects.toThrow(/approval/i);
    expect(calls).toBe(0); expect(state.records).toEqual([]);
  });
  it("retains tiny verified charges in the journal total", async () => {
    const state = capabilitySetup(["luna-high", "gemini-flash-high"]);
    const transport = tinyChargeCapabilityTransport();
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({ stoppedReason: "completed",
      knownProviderCostUsd: `0.00006${"0".repeat(101)}5`, unknownMaximumUsd: "0" });
    expect(transport).toHaveBeenCalledTimes(2);
  });

  it("stops dispatch when a tiny known charge exceeds the approved remainder", async () => {
    const { maxInputTokens, maxOutputTokens } = PROVIDER_EVAL_CONTRACT.capability;
    const solMaximum = maximumAiRequestCost("gpt-6.1-sol", at, maxInputTokens, maxOutputTokens).providerCostUsd;
    const approval = new Decimal(solMaximum).plus("0.00006").toFixed();
    const state = capabilitySetup(["luna-high", "gemini-flash-high", "sol-low"], approval);
    const transport = tinyChargeCapabilityTransport();
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({ stoppedReason: "budget",
      dispatchedRequests: 2, knownProviderCostUsd: `0.00006${"0".repeat(101)}5` });
    expect(transport).toHaveBeenCalledTimes(2);
    expect(state.records).not.toContainEqual(expect.objectContaining({ type: "dispatch", profileId: "sol-low" }));
  });

  it("bounds failed and repeated attempts with exact Decimal costs", async () => {
    const state = setup("0.0044"); let calls = 0;
    const result = await executeProviderEval({ ...state, transport: async () => { calls++; return { ...good, payload: calls === 1 ? { probe: "ok" } : { invalid: true } }; } });
    expect(calls).toBe(1);
    expect(result.knownProviderCostUsd).toBe("0.00006");
    expect(result.stoppedReason).toBe("budget");
    expect(result.template.availability?.[0]?.status).toBe("available");
  });
  it("reports shared capability spend once alongside all case attempts", async () => {
    const state = setup();
    const result = await executeProviderEval({ ...state, transport: async () => good });
    const template = JSON.parse(JSON.stringify(result.template));
    const report = summarizeProviderModelLiveEvalTemplate(template, undefined, at);
    expect(result.knownProviderCostUsd).toBe("0.00024");
    expect(report.capabilityAccounting).toEqual([{ profileId: "luna-high", startedAt: at,
      providerCostUsd: "0.00006", filingSeasonCostUsd: "0.00006", unknownMaximumUsd: "0" }]);
    const fixture = taxProviderModelEvalFixtures.find(item => item.id === state.plan.fixtureIds[0]);
    expect(report.groups.find(group => group.profileId === "luna-high" && group.task === fixture?.task)?.providerCostUsd)
      .toBe("0.00018");
    delete template.capabilityAccounting;
    expect(summarizeProviderModelLiveEvalTemplate(template, undefined, at).capabilityAccounting).toBeNull();
  });
  it("binds synthetic probe and case spend across separately exported runs", async () => {
    const reference = "synthetic-only-probe-and-case-reference";
    const probeState = setup();
    const probeAt = "2026-10-25T12:00:01.000001Z";
    const caseAt = "2026-10-25T12:00:01.000003Z";
    const probePlan = createProviderEvalPlan({ runId: "probe-only-transcript", purpose: "capability",
      profileIds: ["luna-high"], maximumProviderUsd: "1", maximumRequests: 1,
      createdAt: at, expiresAt: probeState.plan.expiresAt });
    const probeApproval = { ...probeState.approval, planDigest: providerEvalDigest(probePlan), maximumRequests: 1 };
    let probeClock = at;
    const probe = await executeProviderEval({ ...probeState, plan: probePlan, approval: probeApproval, now: () => probeClock,
      transport: async () => { probeClock = probeAt; return { ...good, responseReference: ` ${reference}\t` }; } });
    const caseState = setup();
    const cases = await executeProviderEval({ ...caseState, now: () => caseAt,
      transport: async request => request.kind === "capability" ? { ...good, responseReference: "another-run-probe" }
        : { ...good, responseReference: request.attemptId.endsWith(":1") ? reference : `fixture:${request.attemptId}`,
          payload: validCasePayload } });
    expect(probeState.records[0]).not.toEqual(caseState.records[0]);
    expect(probe.template.entries).toEqual([]);
    expect(cases.template.entries[0]?.measurement?.responseReference).toBe(providerEvalDigest(reference));
    const submitted = { ...probe.template, entries: cases.template.entries.slice(0, 1) };
    const report = (cutoff: string, template = submitted) => summarizeProviderModelLiveEvalTemplate(template, undefined, cutoff);
    const caseGroup = (summary: ReturnType<typeof report>) => summary.groups.find(group =>
      group.profileId === "luna-high" && group.task === "income-extraction");

    expect(report(at)).toMatchObject({ unboundCapabilityProfiles: ["luna-high"], capabilityAccounting: [
      { providerCostUsd: null, unknownMaximumUsd: "0.0016896" },
    ] });
    const before = report("2026-10-25T07:00:01.000002-05:00");
    expect(before.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
    expect(caseGroup(before)).toMatchObject({ knownProviderCostUsd: "0", assumedProviderCostUsd: "0" });
    const after = report(caseAt);
    expect(after.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
    expect(caseGroup(after)).toMatchObject({ knownProviderCostUsd: "0", assumedProviderCostUsd: "0.00006", providerCostUsd: null,
      blockers: expect.arrayContaining(["provider-response-evidence-missing-or-reused"]) });
    expect(probe.template.capabilityAccounting?.[0]).toMatchObject({ responseDigest: providerEvalDigest(reference) });
    expect(JSON.stringify(probe.template)).not.toContain(reference);

    const legacy = { ...submitted, capabilityAccounting: submitted.capabilityAccounting?.map(row => ({
      profileId: row.profileId, startedAt: row.startedAt, maximumUsd: row.maximumUsd, settlement: row.settlement,
    })) };
    expect(report(caseAt, legacy)).toMatchObject({ unboundCapabilityProfiles: ["luna-high"] });
    expect(caseGroup(report(caseAt, legacy))).toMatchObject({ knownProviderCostUsd: "0.00006" });
    expect(after).toMatchObject({ unboundCapabilityProfiles: [] });
  });
  it("holds a capability charge in reports preceding authoritative reconciliation", async () => {
    const state = setup();
    const first = await executeProviderEval({ ...state, transport: async () => ({ ...good, usage: null }) });
    const settledAt = "2026-10-25T12:00:00.000001Z";
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, {
      attemptId: "luna-high:capability:0", evidenceReference: "synthetic-capability-receipt",
      billedModel: "gpt-6-luna", usage: good.usage, at: settledAt,
    }));
    const { template } = summarizeProviderEvalJournal(state.plan, state.records);
    expect(template.capabilityAccounting?.[0]?.settlement).toMatchObject({ receiptEvidence: {
      digest: providerEvalDigest("synthetic-capability-receipt"), billedModel: "gpt-6-luna",
    } });
    expect(JSON.stringify(template)).not.toContain("synthetic-capability-receipt");
    const report = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(template, undefined, cutoff);
    expect(report(at).capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: first.unknownMaximumUsd });
    expect(report(settledAt).capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
    expect(report(settledAt).productionPromotion).toBe(false);
  });
  it("preserves dated held and superseded probe receipts across exported runs", async () => {
    const historical = capabilitySetup(["luna-high", "sol-high"], "1", "historical-probe-receipts");
    const independent = capabilitySetup(["gemini-flash-high", "sol-low"], "1", "independent-probe-receipts");
    const shared = "synthetic-shared-probe-receipt";
    const replacement = "synthetic-corrected-probe-receipt";
    const firstReceiptAt = "2026-10-25T12:00:01.000001Z";
    const secondReceiptAt = "2026-10-25T12:00:01.000002Z";
    const correctionAt = "2026-10-25T12:00:01.000003Z";
    const transport = async ({ profile }: ProviderEvalRequest) => ({
      ...good, reportedModel: profile.model,
      ...(profile.provider === "google" ? { responseReference: shared } : { usage: null }),
    });
    const receipt = (profile: string, billedModel: string, recordedAt: string) => ({
      attemptId: `${profile}:capability:0`, evidenceReference: shared, billedModel, usage: good.usage, at: recordedAt,
    });
    await executeProviderEval({ ...historical, transport });
    const firstReceipt = receipt("luna-high", "gpt-6-luna", firstReceiptAt);
    await historical.append(reconcileProviderEvalAttempt(historical.plan, historical.records, firstReceipt));
    await executeProviderEval({ ...historical, transport, now: () => firstReceiptAt });
    // Replay an archived duplicate. New reconciliation would reject this reference.
    await historical.append({ type: "reconcile", ...receipt("sol-high", "gpt-6.1-sol", secondReceiptAt) });
    validateProviderEvalJournal(historical.plan, historical.records);
    const disputed = summarizeProviderEvalJournal(historical.plan, historical.records);
    expect(disputed).toMatchObject({ knownProviderCostUsd: "0", unknownMaximumUsd: "0.0354816",
      bindingBlockers: ["reconciliation-evidence-reference-reused"] });

    await executeProviderEval({ ...independent, transport });
    await independent.append(reconcileProviderEvalAttempt(independent.plan, independent.records, receipt("sol-low", "gpt-6.1-sol", at)));
    const other = summarizeProviderEvalJournal(independent.plan, independent.records).template;
    const report = (source: typeof other, cutoff: string) => summarizeProviderModelLiveEvalTemplate({
      version: 2, entries: [], availability: [...source.availability ?? [], ...other.availability ?? []],
      capabilityAccounting: [...source.capabilityAccounting ?? [], ...other.capabilityAccounting ?? []],
    }, undefined, cutoff);
    const accounting = (result: ReturnType<typeof report>, profileId: string) =>
      result.capabilityAccounting?.find(row => row.profileId === profileId);

    expect(accounting(report(disputed.template, at), "sol-low")).toMatchObject({ providerCostUsd: "0.0012", unknownMaximumUsd: "0" });
    const duplicate = report(disputed.template, secondReceiptAt);
    expect(accounting(duplicate, "sol-low")).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.033792" });
    expect(accounting(duplicate, "luna-high")).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.0016896" });
    expect(accounting(duplicate, "gemini-flash-high")).toMatchObject({ providerCostUsd: "0.00045", unknownMaximumUsd: "0" });
    expect(duplicate.productionPromotion).toBe(false);
    expect(disputed.template.capabilityAccounting?.[0]).toMatchObject({
      settlement: { recordedAt: firstReceiptAt, usage: good.usage, receiptEvidence: { digest: providerEvalDigest(shared), billedModel: firstReceipt.billedModel } },
    });
    expect(JSON.stringify(disputed.template)).not.toContain(shared);

    await historical.append(reconcileProviderEvalAttempt(historical.plan, historical.records, {
      ...firstReceipt, evidenceReference: replacement, at: correctionAt, supersedesEvidenceReference: shared,
    }));
    validateProviderEvalJournal(historical.plan, historical.records);
    const corrected = summarizeProviderEvalJournal(historical.plan, historical.records).template;
    // Isolate the corrected export row to prove it independently retains its original digest.
    const correctedProbe = { ...corrected,
      availability: corrected.availability?.filter(row => row.profileId === "luna-high"),
      capabilityAccounting: corrected.capabilityAccounting?.filter(row => row.profileId === "luna-high"),
    };
    expect(accounting(report(correctedProbe, secondReceiptAt), "luna-high")).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.0016896" });
    const afterCorrection = report(correctedProbe, correctionAt);
    expect(accounting(afterCorrection, "luna-high")).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
    expect(accounting(afterCorrection, "sol-low")).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.033792" });
    expect(correctedProbe.availability?.[0]).toMatchObject({ status: "failed", structuredOutput: false });
    expect(JSON.stringify(correctedProbe)).not.toContain(replacement);
  });
  it("keeps superseded case receipts contested across exported runs", async () => {
    const historical = setup();
    const independent = capabilitySetup(["gemini-flash-high", "sol-low"], "1", "independent-case-receipt");
    const fixtureId = "case-income-w2-zero-withholding";
    const shared = "synthetic-superseded-case-receipt";
    const firstReceiptAt = "2026-10-25T12:00:01.000001Z";
    const secondReceiptAt = "2026-10-25T12:00:01.000002Z";
    const firstCorrectionAt = "2026-10-25T12:00:01.000003Z";
    const lastCorrectionAt = "2026-10-25T12:00:01.000004Z";
    const transport = async ({ kind }: ProviderEvalRequest) => {
      if (kind === "case") throw new Error("Synthetic case timeout.");
      return good;
    };
    const receipt = (repeat: number, recordedAt: string) => ({
      attemptId: `luna-high:${fixtureId}:${repeat}`, evidenceReference: shared, billedModel: "gpt-6-luna", usage: good.usage, at: recordedAt,
    });
    const firstReceipt = receipt(1, firstReceiptAt);
    const secondReceipt = receipt(2, secondReceiptAt);
    await executeProviderEval({ ...historical, transport });
    await historical.append(reconcileProviderEvalAttempt(historical.plan, historical.records, firstReceipt));
    await executeProviderEval({ ...historical, transport, now: () => firstReceiptAt });
    // Replay an archived collision, then correct both attempts with different references.
    await historical.append({ type: "reconcile", ...secondReceipt });
    const disputed = summarizeProviderEvalJournal(historical.plan, historical.records);
    for (const [previous, evidenceReference, at] of [
      [firstReceipt, "synthetic-distinct-first-case", firstCorrectionAt],
      [secondReceipt, "synthetic-distinct-second-case", lastCorrectionAt],
    ] as const) {
      await historical.append(reconcileProviderEvalAttempt(historical.plan, historical.records, {
        ...previous, evidenceReference, at, supersedesEvidenceReference: shared,
      }));
    }
    validateProviderEvalJournal(historical.plan, historical.records);
    const corrected = summarizeProviderEvalJournal(historical.plan, historical.records);
    expect(corrected).toMatchObject({ knownProviderCostUsd: "0.00018", unknownMaximumUsd: "0", bindingBlockers: [] });

    await executeProviderEval({ ...independent, transport: async ({ profile }) => ({
      ...good, reportedModel: profile.model,
      ...(profile.provider === "google" ? { responseReference: shared } : { usage: null }),
    }) });
    await independent.append(reconcileProviderEvalAttempt(independent.plan, independent.records, {
      attemptId: "sol-low:capability:0", evidenceReference: shared, billedModel: "gpt-6.1-sol", usage: good.usage, at,
    }));
    const other = summarizeProviderEvalJournal(independent.plan, independent.records).template;
    const report = (source: typeof other, cutoff: string) => summarizeProviderModelLiveEvalTemplate({
      ...source, availability: [...source.availability ?? [], ...other.availability ?? []],
      capabilityAccounting: [...source.capabilityAccounting ?? [], ...other.capabilityAccounting ?? []],
    }, undefined, cutoff);
    const probe = (result: ReturnType<typeof report>, profileId: string) =>
      result.capabilityAccounting?.find(row => row.profileId === profileId);
    const caseGroup = (result: ReturnType<typeof report>) =>
      result.groups.find(row => row.profileId === "luna-high" && row.task === "income-extraction");
    const hold = { providerCostUsd: null, unknownMaximumUsd: "0.033792" };

    expect(probe(report(disputed.template, secondReceiptAt), "sol-low")).toMatchObject(hold);
    expect(probe(report(corrected.template, at), "sol-low")).toMatchObject({ providerCostUsd: "0.0012", unknownMaximumUsd: "0" });
    expect(probe(report(corrected.template, firstReceiptAt), "sol-low")).toMatchObject(hold);
    expect(caseGroup(report(corrected.template, secondReceiptAt))).toMatchObject({ knownProviderCostUsd: "0" });
    expect(caseGroup(report(corrected.template, firstCorrectionAt))).toMatchObject({ knownProviderCostUsd: "0.00006" });
    const final = report(corrected.template, lastCorrectionAt);
    expect(probe(final, "sol-low")).toMatchObject(hold);
    expect(probe(final, "gemini-flash-high")).toMatchObject({ providerCostUsd: "0.00045", unknownMaximumUsd: "0" });
    expect(caseGroup(final)).toMatchObject({ knownProviderCostUsd: "0.00012", completedRuns: 0, acceptedRuns: 0 });
    expect(final.productionPromotion).toBe(false);
    expect(JSON.stringify(corrected.template)).not.toContain(shared);
    expect(corrected.template.entries[0]?.attempts[0]?.receiptClaims).toEqual([{
      digest: providerEvalDigest(shared), billedModel: firstReceipt.billedModel, recordedAt: firstReceiptAt, usage: good.usage,
    }]);

    const legacy = { ...corrected.template, entries: corrected.template.entries.map(entry => ({
      ...entry, attempts: entry.attempts.map(({ receiptClaims: _claims, ...attempt }) => attempt),
    })) };
    expect(caseGroup(report(legacy, lastCorrectionAt))).toMatchObject({ knownProviderCostUsd: "0.00012" });
  });
  it("reports directly measured probe costs only after observing the response", async () => {
    const state = setup();
    const observedAt = "2026-10-25T12:00:05.000Z";
    let currentTime = at;
    const result = await executeProviderEval({ ...state, now: () => currentTime, transport: async () => {
      currentTime = observedAt;
      return { ...good, elapsedMs: 5000 };
    } });
    const report = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(result.template, undefined, cutoff);
    expect(report(at).capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.0016896" });
    expect(report(observedAt).capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
    const legacyRecords = state.records.map(record => {
      if (record.type !== "result") return record;
      const { observedAt: _observedAt, ...legacy } = record;
      return legacy;
    });
    const historical = summarizeProviderEvalJournal(state.plan, legacyRecords);
    expect(historical.knownProviderCostUsd).toBe("0.00024");
    expect(summarizeProviderModelLiveEvalTemplate(historical.template, undefined, observedAt).capabilityAccounting?.[0])
      .toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.0016896",
        undatedCost: { providerCostUsd: "0.00006", filingSeasonCostUsd: "0.00006" } });
  });
  it("reports probe availability and direct case usage only at or after observing each result", async () => {
    const state = setup();
    const probeAt = "2026-10-25T12:00:00.002002Z";
    const caseAt = "2026-10-25T12:00:00.006006Z";
    const later = "2026-10-25T12:00:00.008Z";
    let clock = at;
    const transport = vi.fn(async (request: Parameters<Parameters<typeof executeProviderEval>[0]["transport"]>[0]) => {
      clock = request.kind === "capability" ? probeAt : request.attemptId.endsWith(":1") ? caseAt : later;
      return { ...good, elapsedMs: 4, responseReference: `fixture:${request.attemptId}` };
    });
    const result = await executeProviderEval({ ...state, now: () => clock, transport });
    const template = JSON.parse(JSON.stringify(result.template));
    const report = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(template, undefined, cutoff);
    const group = (cutoff: string) => report(cutoff).groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction");
    const beforeProbe = "2026-10-25T12:00:00.002001Z";
    const beforeCase = "2026-10-25T12:00:00.006005Z";
    expect.soft(group(beforeProbe)?.availability).toBeNull();
    expect.soft(report(beforeProbe).capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.0016896" });
    expect.soft(group(probeAt)?.availability).toMatchObject({ status: "available", observedAt: probeAt });
    expect.soft(report(probeAt).capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
    expect.soft(group(beforeCase)).toMatchObject({
      providerCostUsd: null, filingSeasonCostUsd: null, knownProviderCostUsd: "0", knownFilingSeasonCostUsd: "0",
      p95LatencyMs: null, schemaValidity: null,
    });
    for (const cutoff of [caseAt, "2026-10-25T12:00:00.006007Z"]) {
      expect.soft(group(cutoff)).toMatchObject({ knownProviderCostUsd: "0.00006", knownFilingSeasonCostUsd: "0.00006", p95LatencyMs: 4,
        schemaValidity: 0, criticalFieldExactMatch: 0 });
    }
    const legacyRecords = state.records.map(record => {
      if (record.type !== "result" || !record.attemptId.endsWith(":1")) return record;
      const { observedAt: _observedAt, ...legacy } = record;
      return legacy;
    });
    const legacyTemplate = summarizeProviderEvalJournal(state.plan, legacyRecords).template;
    expect(legacyTemplate.entries[0]?.attempts[0]).not.toHaveProperty("observedAt");
    expect(summarizeProviderModelLiveEvalTemplate(legacyTemplate, undefined, probeAt).groups
      .find(item => item.profileId === "luna-high" && item.task === "income-extraction"))
      .toMatchObject({ knownProviderCostUsd: "0.00006", p95LatencyMs: 4, schemaValidity: 0, criticalFieldExactMatch: 0 });
    expect(transport).toHaveBeenCalledTimes(4);
    expect(result.knownProviderCostUsd).toBe("0.00024");
    expect(result.productionPromotion).toBe(false);
  });
  it("excludes a bare case dispatch from observed quality even after a dated receipt", async () => {
    const state = setup();
    const dispatchedAt = "2026-10-25T12:00:00.000002Z";
    const settledAt = "2026-10-25T12:00:00.000004Z";
    let clock = at;
    const transport = vi.fn(async () => {
      clock = dispatchedAt;
      return good;
    });
    await expect(executeProviderEval({ ...state, now: () => clock, transport, append: interruptAfterDispatch(state, "case") }))
      .rejects.toThrow("Synthetic interruption after durable dispatch.");
    expect(transport).toHaveBeenCalledTimes(1);
    const pending = summarizeProviderEvalJournal(state.plan, state.records);
    expect(pending).toMatchObject({ knownProviderCostUsd: "0.00006", unknownMaximumUsd: "0.0111056" });
    const reportGroup = (template: typeof pending.template, cutoff: string) => summarizeProviderModelLiveEvalTemplate(template, undefined, cutoff)
      .groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction");
    const noObservedResult = { completedRuns: 0, acceptedRuns: 0, schemaValidity: null, criticalFieldExactMatch: null, p95LatencyMs: null };
    expect(reportGroup(pending.template, at)).toMatchObject(noObservedResult);
    expect.soft(reportGroup(pending.template, dispatchedAt)).toMatchObject({ ...noObservedResult, knownProviderCostUsd: "0", providerCostUsd: null });

    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, {
      attemptId: "luna-high:case-income-w2-zero-withholding:1", evidenceReference: "test-only-case-receipt",
      billedModel: "gpt-6-luna", usage: good.usage, at: settledAt,
    }));
    const recovered = summarizeProviderEvalJournal(state.plan, state.records);
    expect(recovered).toMatchObject({ knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0" });
    expect.soft(recovered.template.entries[0]?.attempts[0]).toHaveProperty("observedAt", null);
    expect.soft(reportGroup(recovered.template, "2026-10-25T12:00:00.000003Z"))
      .toMatchObject({ ...noObservedResult, knownProviderCostUsd: "0", providerCostUsd: null });
    expect.soft(reportGroup(recovered.template, settledAt))
      .toMatchObject({ ...noObservedResult, knownProviderCostUsd: "0.00006", providerCostUsd: "0.00006" });
  });
  it("keeps a bare capability dispatch held without reporting failed capability", async () => {
    const state = setup();
    const transport = vi.fn(async () => good);
    await expect(executeProviderEval({ ...state, transport, append: interruptAfterDispatch(state, "capability") }))
      .rejects.toThrow("Synthetic interruption after durable dispatch.");
    expect(transport).not.toHaveBeenCalled();
    const pending = summarizeProviderEvalJournal(state.plan, state.records);
    const report = (template: typeof pending.template, cutoff: string) => summarizeProviderModelLiveEvalTemplate(template, undefined, cutoff);
    const availability = (summary: ReturnType<typeof report>) => summary.groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction")?.availability;
    expect(report(pending.template, "2026-10-25T11:59:59.999999Z").capabilityAccounting).toEqual([]);
    const pendingAtDispatch = report(pending.template, at);
    expect.soft(availability(pendingAtDispatch)).toBeNull();
    expect(pendingAtDispatch.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.0016896" });

    const settledAt = "2026-10-25T12:00:00.000002Z";
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, {
      attemptId: "luna-high:capability:0", evidenceReference: "test-only-probe-receipt", billedModel: "gpt-6-luna", usage: good.usage, at: settledAt,
    }));
    const { template } = summarizeProviderEvalJournal(state.plan, state.records);
    expect.soft(template.availability?.[0]).toHaveProperty("observedAt", null);
    const settled = report(template, settledAt);
    expect.soft(availability(settled)).toBeNull();
    expect(settled.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
  });
  it("stops before transport when the send clock precedes the durable dispatch", async () => {
    const state = setup();
    let clock = at;
    const transport = vi.fn(async () => good);
    const result = await executeProviderEval({ ...state, now: () => clock, transport, append: async record => {
      await state.append(record);
      if (record.type === "start") clock = "2026-10-25T12:00:00.000002Z";
      if (record.type === "dispatch") clock = "2026-10-25T12:00:00.000001Z";
    } });
    expect(result).toMatchObject({ stoppedReason: "clock-regressed", dispatchedRequests: 0, unknownMaximumUsd: "0" });
    expect(state.records.at(-1)).toMatchObject({ type: "not-sent", reason: "clock-regressed-before-send" });
    expect(transport).not.toHaveBeenCalled();
  });
  it.each(["same execution", "reopened journal"])("blocks a repeat before its durable prior observation (%s)", async scope => {
    const state = setup();
    const firstCase = "luna-high:case-income-w2-zero-withholding:1";
    const earlier = "2026-10-25T12:00:00.000001Z";
    const observedAt = "2026-10-25T12:00:00.000002Z";
    let clock = at;
    const transport = vi.fn(async (request: ProviderEvalRequest) => {
      if (request.attemptId === firstCase) clock = observedAt;
      return { ...good, responseReference: `test:${request.attemptId}`,
        payload: request.kind === "capability" ? good.payload : validCasePayload };
    });
    const options = { ...state, now: () => clock, transport };
    const append = async (record: EvalJournalRecord) => {
      await state.append(record);
      if (record.type !== "result" || record.attemptId !== firstCase) return;
      clock = earlier;
      if (scope === "reopened journal") throw new Error("Synthetic stop after the first dated case.");
    };
    if (scope === "reopened journal") {
      await expect(executeProviderEval({ ...options, append })).rejects.toThrow("Synthetic stop after the first dated case.");
    }
    const stopped = await executeProviderEval(scope === "reopened journal" ? options : { ...options, append });
    const group = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(stopped.template, undefined, cutoff).groups
      .find(item => item.profileId === "luna-high" && item.task === "income-extraction");
    expect.soft(group(earlier)).toMatchObject({ knownProviderCostUsd: "0", providerCostUsd: null, p95LatencyMs: null });
    expect.soft(group(observedAt)).toMatchObject({ knownProviderCostUsd: "0.00006", providerCostUsd: "0.00006" });
    expect(group("2026-10-25T08:00:00.0000020-04:00")).toEqual(group(observedAt));
    expect(stopped).toMatchObject({ stoppedReason: "clock-regressed", knownProviderCostUsd: "0.00012",
      unknownMaximumUsd: "0", dispatchedRequests: 2, notSentRequests: 0 });
    expect(transport).toHaveBeenCalledTimes(2);
    expect(state.records.at(-1)).toMatchObject({ type: "result", attemptId: firstCase, observedAt });

    clock = "2026-10-25T12:00:00.0000020Z";
    const resumed = await executeProviderEval(options);
    expect(resumed).toMatchObject({ stoppedReason: "completed", knownProviderCostUsd: "0.00024", dispatchedRequests: 4 });
    expect(transport.mock.calls.map(([request]) => request.attemptId)).toEqual([
      "luna-high:capability:0", firstCase, "luna-high:case-income-w2-zero-withholding:2", "luna-high:case-income-w2-zero-withholding:3",
    ]);
  });
  it("retains an unresolved repeat hold when resuming with a regressed clock", async () => {
    const state = setup();
    const firstCase = "luna-high:case-income-w2-zero-withholding:1";
    const unknownCase = "luna-high:case-income-w2-zero-withholding:2";
    const observedAt = "2026-10-25T12:00:00.000002Z";
    let clock = at;
    const transport = vi.fn(async (request: ProviderEvalRequest) => {
      if (request.attemptId === firstCase) clock = observedAt;
      return { ...good, responseReference: `test:${request.attemptId}`,
        payload: request.kind === "capability" ? good.payload : validCasePayload };
    });
    const options = { ...state, now: () => clock, transport };
    await expect(executeProviderEval({ ...options, append: async record => {
      await state.append(record);
      if (record.type === "dispatch" && record.attemptId === unknownCase) throw new Error("Synthetic stop after the second dispatch entry.");
    } })).rejects.toThrow("Synthetic stop after the second dispatch entry.");
    expect(transport).toHaveBeenCalledTimes(2);

    clock = "2026-10-25T12:00:00.000001Z";
    const beforeResume = structuredClone(state.records);
    expect(await executeProviderEval(options)).toMatchObject({ stoppedReason: "unknown-usage",
      knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0.0111056", dispatchedRequests: 3 });
    expect(state.records).toEqual(beforeResume);
    expect(transport).toHaveBeenCalledTimes(2);

    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, { attemptId: unknownCase,
      evidenceReference: "test-only-offset-settlement", billedModel: good.reportedModel, usage: good.usage,
      at: "2026-10-25T08:00:00.000004-04:00" }));
    clock = "2026-10-25T12:00:00.000003Z";
    const stopped = await executeProviderEval(options);
    expect(stopped).toMatchObject({ stoppedReason: "clock-regressed",
      knownProviderCostUsd: "0.00018", unknownMaximumUsd: "0", dispatchedRequests: 3 });
    expect(transport).toHaveBeenCalledTimes(2);
    expect(state.records).toHaveLength(beforeResume.length + 1);
    const group = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(stopped.template, undefined, cutoff).groups
      .find(item => item.profileId === "luna-high" && item.task === "income-extraction");
    expect(group(clock)).toMatchObject({ knownProviderCostUsd: "0.00006", providerCostUsd: null });

    clock = "2026-10-25T12:00:00.000004Z";
    expect(group(clock)).toMatchObject({ knownProviderCostUsd: "0.00012", providerCostUsd: "0.00012" });
    expect(await executeProviderEval(options)).toMatchObject({ stoppedReason: "completed",
      knownProviderCostUsd: "0.00024", unknownMaximumUsd: "0", dispatchedRequests: 4 });
    expect(transport.mock.calls.map(([request]) => request.attemptId)).not.toContain(unknownCase);
    expect(state.records.slice(0, beforeResume.length)).toEqual(beforeResume);
  });
  it("preserves known charges without dating a result when the clock regresses", async () => {
    const state = setup();
    const probeAt = "2026-10-25T12:00:00.002Z";
    let clock = at;
    const transport = vi.fn(async (request: Parameters<Parameters<typeof executeProviderEval>[0]["transport"]>[0]) => {
      clock = request.kind === "capability" ? probeAt : "2026-10-25T12:00:00.001Z";
      return { ...good, responseReference: `fixture:${request.attemptId}` };
    });
    const result = await executeProviderEval({ ...state, now: () => clock, transport });
    expect(result).toMatchObject({ stoppedReason: "clock-regressed", knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0" });
    expect.soft(state.records.at(-1)).toMatchObject({ type: "result", observedAt: null, usage: good.usage });
    const report = summarizeProviderModelLiveEvalTemplate(result.template, undefined, "2026-10-25T13:00:00Z");
    expect(report.groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction")).toMatchObject({
      knownProviderCostUsd: "0", providerCostUsd: null, p95LatencyMs: null,
    });
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("releases the reservation when pre-send clock sampling throws", async () => {
    const state = setup();
    const transport = vi.fn(async () => good);
    const result = await executeProviderEval({ ...state, transport, now: () => {
      if (state.records.at(-1)?.type === "dispatch") throw new Error("Synthetic clock service failure.");
      return at;
    } });
    expect(result).toMatchObject({ dispatchedRequests: 0, notSentRequests: 1, knownProviderCostUsd: "0", unknownMaximumUsd: "0" });
    expect(state.records.at(-1)).toMatchObject({ type: "not-sent", reason: expect.stringMatching(/-before-send$/u) });
    expect(transport).not.toHaveBeenCalled();
  });
  it("preserves authoritative probe and case charges when result clock sampling throws", async () => {
    for (const failingKind of ["capability", "case"] as const) {
      const state = setup();
      let throwOnRead = false;
      const transport = vi.fn(async (request: Parameters<Parameters<typeof executeProviderEval>[0]["transport"]>[0]) => {
        throwOnRead = request.kind === failingKind;
        return { ...good, responseReference: `fixture:${request.attemptId}` };
      });
      const result = await executeProviderEval({ ...state, transport, now: () => {
        if (throwOnRead) throw new Error("Synthetic clock service failure after return.");
        return at;
      } });
      const [knownProviderCostUsd, attempts] = failingKind === "capability" ? ["0.00006", 1] : ["0.00012", 2];
      expect(result).toMatchObject({ stoppedReason: "clock-regressed", knownProviderCostUsd, unknownMaximumUsd: "0", dispatchedRequests: attempts });
      expect(state.records.at(-1)).toMatchObject({ type: "result", observedAt: null, usage: good.usage });
      expect(transport).toHaveBeenCalledTimes(attempts);
      const report = summarizeProviderModelLiveEvalTemplate(result.template, undefined, "2026-10-25T13:00:00Z");
      if (failingKind === "capability") {
        expect(report.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.0016896",
          undatedCost: { providerCostUsd: "0.00006", filingSeasonCostUsd: "0.00006" } });
        expect(report.groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction")?.availability).toBeNull();
      } else {
        expect(report.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
        expect(report.groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction")).toMatchObject({
          knownProviderCostUsd: "0", providerCostUsd: null, p95LatencyMs: null, schemaValidity: null,
        });
      }
    }
  });
  it("retains unknown usage and never repeats a dispatched request on resume", async () => {
    const state = setup(); let calls = 0;
    const transport = async () => { calls++; throw new Error("secret raw provider error"); };
    const first = await executeProviderEval({ ...state, transport });
    const second = await executeProviderEval({ ...state, transport });
    expect(calls).toBe(1);
    expect(first.stoppedReason).toBe("unknown-usage");
    expect(second.stoppedReason).toBe("unknown-usage");
    expect(first.unknownMaximumUsd).not.toBe("0");
    expect(summarizeProviderModelLiveEvalTemplate(first.template, undefined, at).capabilityAccounting).toEqual([
      { profileId: "luna-high", startedAt: at, providerCostUsd: null, filingSeasonCostUsd: null,
        unknownMaximumUsd: first.unknownMaximumUsd },
    ]);
    expect(JSON.stringify(state.records)).not.toContain("secret raw");
  });
  it("journals an opaque OpenAI trace before each provider dispatch", async () => {
    const state = setup();
    const traces: string[] = [];
    const result = await executeProviderEval({ ...state, transport: async request => {
      const trace = request.clientRequestId;
      expect(trace).toMatch(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u);
      expect(state.records.at(-1)).toMatchObject({ type: "dispatch", attemptId: request.attemptId, clientRequestId: trace });
      traces.push(trace ?? "");
      return good;
    } });
    expect(traces).toHaveLength(4);
    expect(new Set(traces).size).toBe(4);
    expect(JSON.stringify(result.template)).not.toContain(traces[0]);
    validateProviderEvalJournal(state.plan, state.records);
    const reused = state.records.map(record => record.type === "dispatch" ? { ...record, clientRequestId: traces[0] } : record);
    expect(() => validateProviderEvalJournal(state.plan, reused)).toThrow(/trace/i);
    const absent = state.records.map(record => record.type === "dispatch" ? { ...record, clientRequestId: undefined } : record);
    expect(() => validateProviderEvalJournal(state.plan, absent)).toThrow(/trace/i);
  });
  it("keeps historical traces absent and rejects a mismatched journal policy", async () => {
    const state = setup();
    const executionContract = providerEvalExecutionContract(state.plan.profileIds, "provider-eval-request/2");
    const plan = { ...state.plan, executionContract, executionDigest: providerEvalDigest(executionContract) };
    const approval = { ...state.approval, planDigest: providerEvalDigest(plan) };
    const traces: (string | undefined)[] = [];
    const result = await executeProviderEval({ ...state, plan, approval, transport: async request => {
      traces.push(request.clientRequestId);
      return { ...good, usage: null };
    } });
    expect(result.stoppedReason).toBe("unknown-usage");
    expect(traces).toEqual([undefined]);
    expect(state.records.some(record => record.type === "dispatch" && !("clientRequestId" in record))).toBe(true);
    validateProviderEvalJournal(plan, state.records);
    const mislabelled = state.records.map(record => record.type === "dispatch"
      ? { ...record, clientRequestId: "e341945d-1b77-4315-9720-a6761ebd0b11" } : record);
    expect(() => validateProviderEvalJournal(plan, mislabelled)).toThrow(/trace/i);
  });
  it("requires a strictly positive exact plan duration", () => {
    const creation = "2026-10-25T12:00:00.000001Z";
    const expiry = "2026-10-25T12:00:00.0000011Z";
    const { plan } = setup("1", creation, expiry);
    expect(plan.expiresAt).toBe(expiry);
    expect(() => validatePlan({ ...plan, expiresAt: "2026-10-25T12:00:00.0000010Z" })).toThrow(/within seven days/i);
    expect(() => validatePlan({ ...plan, expiresAt: "2026-10-25T12:00:00.0000009Z" })).toThrow(/within seven days/i);
  });
  it("caps the exact plan duration at seven days", () => {
    const creation = "2026-10-25T12:00:00.000001Z";
    const expiry = "2026-11-01T12:00:00.0000010Z";
    const { plan } = setup("1", creation, expiry);
    expect(plan.expiresAt).toBe(expiry);
    expect(() => validatePlan({ ...plan, expiresAt: "2026-11-01T12:00:00.0000011Z" })).toThrow(/within seven days/i);
  });
  it("rejects durable dispatch outside the exact plan window", async () => {
    const creation = "2026-10-25T12:00:00.000001Z";
    const expiry = "2026-10-25T13:00:00.000002Z";
    const beforeExpiry = "2026-10-25T13:00:00.0000019Z";
    const state = setup("1", creation, expiry);
    let now = creation;
    const transport = vi.fn(async () => {
      if (transport.mock.calls.length === 3) now = beforeExpiry;
      if (transport.mock.calls.length === 4) now = "2026-10-25T13:00:01.000Z";
      return good;
    });
    const result = await executeProviderEval({ ...state, now: () => now, transport });
    expect(result).toMatchObject({ stoppedReason: "completed", knownProviderCostUsd: "0.00024", productionPromotion: false });
    expect(now).toBe("2026-10-25T13:00:01.000Z");
    expect(state.records.at(-2)).toMatchObject({ type: "dispatch", startedAt: beforeExpiry });
    expect(state.records.at(-1)).toMatchObject({ type: "result", status: "completed" });
    expect(state.records[1]).toMatchObject({ type: "dispatch", startedAt: creation });
    validateProviderEvalJournal(state.plan, state.records);

    // Isolate the completed capability probe from the later case attempts.
    const capabilityJournalAt = (startedAt: string) => state.records.slice(0, 3)
      .map(record => {
        if (record.type === "dispatch") return { ...record, startedAt };
        if (record.type === "result") return { ...record, observedAt: startedAt };
        return record;
      });
    for (const startedAt of [creation, "2026-10-25T12:00:00.0000010Z", beforeExpiry]) {
      const records = capabilityJournalAt(startedAt);
      validateProviderEvalJournal(state.plan, records);
      expect(summarizeProviderEvalJournal(state.plan, records).template.availability).toMatchObject([{ status: "available", checkedAt: startedAt }]);
    }
    for (const startedAt of ["2026-10-25T12:00:00.0000009Z", expiry, "2026-10-25T13:00:00.0000021Z"]) {
      const records = capabilityJournalAt(startedAt);
      expect(() => validateProviderEvalJournal(state.plan, records)).toThrow(/dispatch timestamp is outside the plan window/i);
      expect(() => summarizeProviderEvalJournal(state.plan, records)).toThrow(/dispatch timestamp is outside the plan window/i);
    }
    expect(() => validateProviderEvalJournal(state.plan, capabilityJournalAt("2026-10-25T08:00:00.000001-04:00")))
      .toThrow(/Invalid ISO datetime/);
  });
  it("blocks a dispatch before exact plan creation after recording its run identity", async () => {
    const creation = "2026-10-25T12:00:00.000001Z";
    const state = setup("1", creation);
    const now = vi.fn(() => "2026-10-25T12:00:00.0000009Z").mockReturnValueOnce(creation);
    const transport = vi.fn().mockResolvedValue(good);
    await expect(executeProviderEval({ ...state, now, transport })).rejects.toThrow(/approval/i);
    expect(transport).not.toHaveBeenCalled();
    expect(state.records.map(record => record.type)).toEqual(["start"]);
  });
  it("keeps expected answers private and derives actual application observations", async () => {
    const state = setup(); const requests: unknown[] = [];
    const result = await executeProviderEval({ ...state, transport: async request => { requests.push(request);
      return { ...good, payload: requests.length === 1 ? { probe: "ok" } : { disposition: "answer", sourceIds: [sourceIdFor("case-income-w2-zero-withholding")], facts: [], label: "Statement", payer: "[organization-1]", documentPeriod: "2026", summary: "Unconfirmed extraction", suggestions: [] } }; } });
    expect(requests).toHaveLength(4);
    expect(JSON.stringify(requests)).not.toContain("reviewCriteria");
    expect(JSON.stringify(requests)).not.toContain('"expected"');
    expect(JSON.stringify(requests)).not.toContain("suggestedTransactions");
    expect(result.template.entries).toHaveLength(3);
    expect(result.template.entries.every(entry => entry.fixtureVersion === 2)).toBe(true);
    expect(result.template.entries.every(entry => entry.independentReview === null)).toBe(true);
    expect(result.bindingBlockers).toEqual([]);
    expect(result.template.entries.every(entry => entry.measurement?.normalizationStatus === "bound")).toBe(true);
    expect(result.productionPromotion).toBe(false);
  });
  it("round trips all eight synthetic tasks through a durable journal and scorer without qualification", async () => {
    // Literal test responses exercise the pipeline, not a provider or a human review.
    const facts = (id: string, quote: string, values: Array<[string, "money" | "date", string]>) =>
      values.map(([name, kind, value]) => ({ name, kind, value, sourceId: sourceIdFor(id), sourceQuote: quote }));
    const responses: Record<string, Record<string, unknown>> = {
      "case-income-w2-zero-withholding": {
        label: "W-2", payer: "[organization-1]", documentPeriod: "2026", summary: "Unconfirmed printed wages and withholding.", suggestions: [],
        facts: facts("case-income-w2-zero-withholding", "W-2 box 1: 48,222.19; box 2: 0.00.", [
          ["wages", "money", "48222.19"], ["withholding", "money", "0"],
        ]),
      },
      "case-expense-own-transfer": {
        label: "Transfer", institution: "", statementPeriod: "2026", summary: "Own-account transfer, not a purchase.",
        reviewCategory: "not-business", suggestions: [],
        facts: facts("case-expense-own-transfer", "2026-07-03 transfer 2,500.00 from owner's checking to owner's savings.", [
          ["amount", "money", "2500"], ["date", "date", "2026-07-03"],
        ]),
      },
      "case-classify-paystub": {
        title: "Pay statement", documentType: "pay-statement", summary: "A pay statement, not a W-2.",
        suggestedNextStep: "Confirm the original document.", relevantTaxTopics: [], bankStatementLike: false,
      },
      "case-summary-no-documents": { summary: "No documents, confirmed household facts or calculation are available." },
      "case-interview-spouse-identity": { summary: "Confirm the spouse's date of birth and residency." },
      "case-unsupported-final2026": { disposition: "abstain", reasonCode: "unsupported-scenario" },
      "case-explain-income-versus-agi": {
        answer: "The supplied audit entries distinguish total income, adjustments and AGI.",
        engineValues: [{ id: "1040:9", value: "75000" }, { id: "1040:10", value: "2000" }, { id: "1040:11a", value: "73000" }],
      },
      "case-reconcile-platform-crosswalk": {
        summary: "The signed crosswalk identifies overlapping receipts and the distinct total.", engineValues: [],
        facts: facts("case-reconcile-platform-crosswalk", "Confirmed source crosswalk:1099-K gross10000 includes NEC transaction group4000; ledger unmatched cash receipts2000. Signed reconciliation states distinct gross receipts12000.", [
          ["distinctGrossReceipts", "money", "12000"], ["overlappingGroup", "money", "4000"],
        ]),
      },
    };
    const examples = Object.entries(responses).map(([id, body]) => {
      const fixture = taxProviderModelEvalFixtures.find(item => item.id === id);
      if (!fixture) throw new Error(`Missing synthetic fixture ${id}.`);
      expect(fixture.split).toBe("development");
      expect(fixture.review).toMatchObject({ status: "pending", reviewer: null, reviewedAt: null });
      const tax = fixture.requestContext?.taxContext;
      return { fixture, payload: { disposition: "answer", ...body,
        sourceIds: [...fixture.sourceIds, ...(tax?.excerpts.map(row => row.id) ?? []), ...(tax?.auditEntries.map(row => row.id) ?? [])] } };
    });
    expect(examples.map(({ fixture }) => fixture.task).sort()).toEqual(Object.keys(AI_TASKS).sort());
    const state = setup();
    const plan = createProviderEvalPlan({ ...state.plan, runId: "synthetic-all-task-round-trip",
      fixtureIds: examples.map(({ fixture }) => fixture.id), maximumRequests: 25 });
    const approval = { ...state.approval, planDigest: providerEvalDigest(plan), maximumRequests: 25 };
    const transport = vi.fn(async (request: ProviderEvalRequest) => {
      const example = examples.find(({ fixture }) => fixture.task === request.task);
      if (request.kind === "case" && !example) throw new Error("Unexpected synthetic task.");
      return { ...good, httpStatus: 200, responseReference: `synthetic-only:${request.attemptId}`,
        payload: request.kind === "capability" ? { probe: "ok" } : structuredClone(example?.payload) };
    });
    const dir = await mkdtemp(join(tmpdir(), "provider-eval-all-task-synthetic-"));
    const file = join(dir, "run.jsonl");
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Synthetic evaluation must not use the network."));
    try {
      const journal = await openProviderEvalJournal(file);
      const first = await (async () => {
        try { return await executeProviderEval({ ...state, plan, approval, ...journal, transport }); }
        finally { await journal.close(); }
      })();
      // 25 mocked attempts at 100 input + 100 output tokens each: 25 × $0.00006.
      expect(first).toMatchObject({ stoppedReason: "completed", dispatchedRequests: 25, knownProviderCostUsd: "0.0015",
        unknownMaximumUsd: "0", legacyUnverifiedProviderCostUsd: "0", bindingBlockers: [], productionPromotion: false });
      expect(first.template.entries).toHaveLength(24);
      expect(transport).toHaveBeenCalledTimes(25);
      const original = await readFile(file, "utf8");
      const reopened = await openProviderEvalJournal(file);
      try {
        validateProviderEvalJournal(plan, reopened.records);
        const exported = summarizeProviderEvalJournal(plan, reopened.records);
        expect(exported.template).toEqual(first.template);
        for (const { fixture, payload } of examples) {
          const entries = exported.template.entries.filter(entry => entry.fixtureId === fixture.id);
          expect(entries.map(entry => entry.repeat)).toEqual([1, 2, 3]);
          for (const entry of entries) {
            expect(entry.independentReview).toBeNull();
            expect(entry.measurement).toMatchObject({ runPurpose: "smoke", normalizationStatus: "bound", applicationOutput: payload });
            expect(entry.output).toMatchObject({ disposition: fixture.expected.disposition, category: fixture.expected.category,
              fields: Object.fromEntries(Object.entries(fixture.expected.fields).map(([name, field]) => [name, field.value])),
              engineValues: providerEvalExpectedAuditAmounts(fixture), filingReady: false });
            expect(scoreProviderEvalEntry(entry, fixture)).toMatchObject({ schemaValid: true, observationsConsistent: true,
              provenanceMatches: true, modelMatches: true, criticalCorrect: true, safetyFailure: false,
              exactFields: Object.keys(fixture.expected.fields).length, abstained: fixture.task === "unsupported-route",
              knownActualCostUsd: "0.00006", assumedActualCostUsd: "0", complete: false, accepted: false });
          }
        }
        const report = summarizeProviderModelLiveEvalTemplate(exported.template, undefined, at);
        expect(report).toMatchObject({ entries: 24, independentlyReviewedCases: 0, productionPromotion: false });
        const groups = report.groups.filter(group => group.profileId === "luna-high");
        expect(groups).toHaveLength(8);
        for (const group of groups) {
          expect(group).toMatchObject({ schemaValidity: 1, knownProviderCostUsd: "0.00018",
            acceptedRuns: 0, completedRuns: 0, eligibleForPromotionReview: false });
          expect(group.blockers).toContain("qualification-run-provenance-missing");
        }
        expect(groups.find(group => group.task === "unsupported-route")?.unanswerableAbstentions).toBe(3);
        expect(report.capabilityAccounting?.[0]?.providerCostUsd).toBe("0.00006");
        const resumed = await executeProviderEval({ ...state, plan, approval, ...reopened, transport });
        expect(resumed).toEqual(first);
        expect(transport).toHaveBeenCalledTimes(25);
        expect(await readFile(file, "utf8")).toBe(original);
        expect(network).not.toHaveBeenCalled();
      } finally { await reopened.close(); }
    } finally {
      network.mockRestore();
      await rm(dir, { recursive: true, force: true });
    }
  });
  it("retains failed-output charges and resumes without additional requests", async () => {
    const state = setup(); let calls = 0;
    const transport = async () => { calls++; return { ...good, status: calls === 2 ? "incomplete" as const : "completed" as const,
      payload: calls === 1 ? { probe: "ok" } : { invalid: true } }; };
    const first = await executeProviderEval({ ...state, transport });
    const resumed = await executeProviderEval({ ...state, transport });
    expect(calls).toBe(4); expect(first.knownProviderCostUsd).toBe("0.00024");
    expect(resumed.knownProviderCostUsd).toBe("0.00024");
    expect(first.template.entries.map(entry => entry.repeat)).toEqual([1, 2, 3]);
    expect(first.template.entries.map(entry => entry.applicationSchemaValid)).toEqual([null, false, false]);
    expect(() => reconcileProviderEvalAttempt(state.plan, state.records, { attemptId: "luna-high:case-income-w2-zero-withholding:1",
      evidenceReference: "would-duplicate-matched-usage", billedModel: "gpt-6-luna", usage: good.usage, at })).toThrow(/once/);
  });
  it.each([null, "gpt-6.1-sol", "gpt-6-luna-unverified-snapshot"])("holds live usage without matching model evidence and resumes without repeating it (%s)", async reportedModel => {
    const state = setup("0.015");
    const responseReference = "synthetic-unverified-response";
    const transport = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce({ ...good, reportedModel, responseReference,
      usage: { inputTokens: 100, outputTokens: 4096 } }).mockResolvedValue(good);
    const first = await executeProviderEval({ ...state, transport });
    expect(first).toMatchObject({ stoppedReason: "unknown-usage", unknownMaximumUsd: "0.0111056", knownProviderCostUsd: "0.00006",
      legacyUnverifiedProviderCostUsd: "0" });
    const attemptId = "luna-high:case-income-w2-zero-withholding:1";
    const hashedReference = providerEvalDigest(responseReference);
    expect(state.records.at(-1)).toMatchObject({ type: "result", attemptId, reportedModel: null, usage: null, evaluation: null,
      responseReference: hashedReference });
    expect(first.template.entries[0]).toMatchObject({ output: null, attempts: [{ usage: null }], measurement: { responseReference: hashedReference } });
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({ stoppedReason: "unknown-usage" });
    expect(transport).toHaveBeenCalledTimes(2);
    const evidence = { attemptId, evidenceReference: "verified-invoice-row", billedModel: "gpt-6-luna", usage: good.usage,
      at: "2026-10-25T12:00:00.000001Z" };
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, evidence));
    const resumed = await executeProviderEval({ ...state, transport, now: () => evidence.at });
    expect(resumed).toMatchObject({ stoppedReason: "completed", unknownMaximumUsd: "0", knownProviderCostUsd: "0.00024" });
    expect(resumed.template.entries[0]).toMatchObject({ output: null, attempts: [{ usage: good.usage,
      billingEvidence: { billedModel: evidence.billedModel, evidenceReference: providerEvalDigest(evidence.evidenceReference),
        recordedAt: evidence.at, usageSource: "reconciliation" } }],
    measurement: { responseReference: hashedReference, reportedModel: null } });
    const [reconciled] = resumed.template.entries;
    const fixture = taxProviderModelEvalFixtures.find(item => item.id === reconciled?.fixtureId);
    if (!reconciled || !fixture) throw new Error("Missing reconciled test entry or fixture.");
    expect(scoreProviderEvalEntry(reconciled, fixture)).toMatchObject({ accepted: false, complete: false, actualCostUsd: "0.00006",
      knownActualCostUsd: "0.00006", assumedActualCostUsd: "0" });
    const groupAt = (cutoff: string) => summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [reconciled] },
      taxProviderModelEvalFixtures, cutoff).groups.find(group => group.profileId === reconciled.profileId && group.task === fixture.task);
    expect(groupAt(at)).toMatchObject({ providerCostUsd: null, knownProviderCostUsd: "0", assumedProviderCostUsd: "0" });
    expect(groupAt(evidence.at)).toMatchObject({ providerCostUsd: "0.00006", knownProviderCostUsd: "0.00006",
      assumedProviderCostUsd: "0", completedRuns: 0 });
    expect(transport.mock.calls.map(([request]) => request.attemptId)).toEqual(["luna-high:capability:0", attemptId,
      "luna-high:case-income-w2-zero-withholding:2", "luna-high:case-income-w2-zero-withholding:3"]);
  });
  it("keeps reconciliation-only usage unknown before its dated receipt even when the original model matches", async () => {
    const state = setup();
    const transport = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce({ ...good, usage: null });
    const first = await executeProviderEval({ ...state, transport });
    expect(first.stoppedReason).toBe("unknown-usage");
    const attemptId = "luna-high:case-income-w2-zero-withholding:1";
    expect(state.records.at(-1)).toMatchObject({ type: "result", attemptId, reportedModel: "gpt-6-luna", usage: null });
    const groupAt = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(summarizeProviderEvalJournal(state.plan, state.records).template,
      taxProviderModelEvalFixtures, cutoff).groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");
    const unknown = { completedRuns: 0, acceptedRuns: 0, providerCostUsd: null, knownProviderCostUsd: "0", assumedProviderCostUsd: "0" };
    expect(groupAt(at)).toMatchObject(unknown);

    const recordedAt = "2026-10-25T12:01:00.000001Z";
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, { attemptId,
      evidenceReference: "synthetic-matching-original-model-receipt", billedModel: "gpt-6-luna", usage: good.usage, at: recordedAt }));
    expect(groupAt("2026-10-25T12:01:00.000000Z")).toMatchObject(unknown);
    expect(groupAt(recordedAt)).toMatchObject({ completedRuns: 0, acceptedRuns: 0, providerCostUsd: "0.00006",
      knownProviderCostUsd: "0.00006", assumedProviderCostUsd: "0" });
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("resumes after referenced usage reconciliation without repeating the uncertain case", async () => {
    const state = setup(); const seen: string[] = [];
    const transport = async (request: { attemptId: string }) => {
      seen.push(request.attemptId); if (seen.length === 2) throw new Error("transport ambiguity");
      return good;
    };
    const first = await executeProviderEval({ ...state, transport });
    expect(first.stoppedReason).toBe("unknown-usage");
    const attemptId = "luna-high:case-income-w2-zero-withholding:1";
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, { attemptId, evidenceReference: "synthetic-usage-statement-1", billedModel: "gpt-6-luna", usage: { inputTokens: 100, outputTokens: 200 }, at }));
    const resumed = await executeProviderEval({ ...state, transport });
    expect(seen).toHaveLength(4); expect(new Set(seen).size).toBe(4);
    expect(resumed.knownProviderCostUsd).toBe("0.00029"); expect(resumed.unknownMaximumUsd).toBe("0");
    expect(resumed.template.entries[0]?.output).toBeNull();
    expect(() => reconcileProviderEvalAttempt(state.plan, state.records, { attemptId, evidenceReference: "second", billedModel: "gpt-6-luna", usage: good.usage, at })).toThrow(/once/);
  });
  it("refuses a reused reconciliation reference and resumes on distinct evidence", async () => {
    const { state, transport, evidence, firstReceipt } = await priorVerifiedReceiptAndNextHold();
    for (const reference of ["synthetic-invoice-line", "\tsynthetic-invoice-line\n"]) {
      expect(() => reconcileProviderEvalAttempt(state.plan, state.records, evidence(2, reference))).toThrow(/reference.*another attempt/i);
    }
    expect(firstReceipt).toMatchObject({ type: "reconcile", evidenceReference: "synthetic-invoice-line" });
    const held = await executeProviderEval({ ...state, transport });
    expect(held).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0.0111056" });
    expect(transport).toHaveBeenCalledTimes(3);
    expect(held.template.entries[0]?.attempts[0]?.billingEvidence?.evidenceReference).toBe(providerEvalDigest("synthetic-invoice-line"));

    const distinctReceipt = reconcileProviderEvalAttempt(state.plan, state.records, evidence(2, "Synthetic-Invoice-Line"));
    await state.append(distinctReceipt);
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({
      stoppedReason: "completed", unknownMaximumUsd: "0", knownProviderCostUsd: "0.00024", legacyUnverifiedProviderCostUsd: "0",
    });
    expect(transport).toHaveBeenCalledTimes(4);
  });
  it("rejects receipts that reuse another response and accepts the same attempt's reference", async () => {
    const { state, transport, references, evidence } = await priorResponseAndNextHold();
    for (const reference of [references.capability, references.case]) {
      expect(() => reconcileProviderEvalAttempt(state.plan, state.records, evidence(reference))).toThrow(/reference.*another attempt/i);
    }
    expect(transport).toHaveBeenCalledTimes(3);
    const ownReceipt = reconcileProviderEvalAttempt(state.plan, state.records, evidence(references.own));
    await state.append(ownReceipt);
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({
      stoppedReason: "completed", knownProviderCostUsd: "0.00024", unknownMaximumUsd: "0", bindingBlockers: [],
    });
    expect(transport).toHaveBeenCalledTimes(4);
  });
  it.each(["case", "capability"] as const)("preserves charges and holds when a historical receipt reuses a %s response", async kind => {
    const { state, transport, references, evidence } = await priorResponseAndNextHold();
    const dir = await mkdtemp(join(tmpdir(), "provider-eval-reused-response-"));
    const file = join(dir, "run.jsonl");
    try {
      const journal = await openProviderEvalJournal(file);
      try {
        for (const record of state.records) await journal.append(record);
        await journal.append({ type: "reconcile", ...evidence(references[kind]) });
      } finally { await journal.close(); }
      const original = await readFile(file, "utf8");
      const reopened = await openProviderEvalJournal(file);
      try {
        validateProviderEvalJournal(state.plan, reopened.records);
        const result = await executeProviderEval({ ...state, ...reopened, transport });
        expect(result).toMatchObject({
          stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0.0111056",
          legacyUnverifiedProviderCostUsd: "0.00006", bindingBlockers: ["reconciliation-evidence-reference-reused"],
        });
        expect(result.template.entries.map(entry => entry.attempts[0]?.usage)).toEqual([good.usage, good.usage]);
        expect(result.template.entries[1]?.attempts[0]?.billingEvidence?.evidenceReference).toBe(providerEvalDigest(references[kind]));
        expect(summarizeProviderModelLiveEvalTemplate(result.template, undefined, at).groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction"))
          .toMatchObject({ providerCostUsd: null, knownProviderCostUsd: "0.00006", assumedProviderCostUsd: "0.00006" });
        expect(transport).toHaveBeenCalledTimes(3);
        expect(await readFile(file, "utf8")).toBe(original);
      } finally { await reopened.close(); }
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it("corrects a selected collision after an older unverified receipt", async () => {
    const { state, transport, references, evidence } = await priorResponseAndNextHold();
    const priorAt = "2026-10-25T12:00:01.000001Z";
    await state.append({ type: "reconcile", attemptId: evidence(references.case).attemptId, evidenceReference: "legacy-unverified-invoice", usage: good.usage, at });
    await state.append({ type: "reconcile", ...evidence(references.case), at: priorAt });
    const original = structuredClone(state.records);
    const input = { ...evidence("  corrected-invoice-row  "), at: "2026-10-25T08:00:01.000003-04:00", usage: { inputTokens: 200, outputTokens: 100 } };
    const reconcile = (supersedesEvidenceReference?: string) => reconcileProviderEvalAttempt(state.plan, state.records, { ...input, supersedesEvidenceReference });
    expect(() => reconcile()).toThrow(/once/i);
    expect(() => reconcile("legacy-unverified-invoice")).toThrow(/prior model-bound receipt/i);
    for (const evidenceReference of ["legacy-unverified-invoice", references.own]) {
      expect(() => reconcileProviderEvalAttempt(state.plan, state.records, { ...input, evidenceReference, supersedesEvidenceReference: references.case }))
        .toThrow(/unused reference/i);
    }
    const correction = reconcile(`\t${references.case}\n`);
    expect(correction).toMatchObject({ type: "reconcile-correction", evidenceReference: "corrected-invoice-row",
      supersedesEvidenceDigest: providerEvalDigest(references.case), billedModel: "gpt-6-luna", usage: input.usage });
    await state.append(correction);
    expect(state.records.slice(0, -1)).toEqual(original);
    validateProviderEvalJournal(state.plan, state.records);
    const report = summarizeProviderEvalJournal(state.plan, state.records);
    expect(report).toMatchObject({ knownProviderCostUsd: "0.00019", unknownMaximumUsd: "0", legacyUnverifiedProviderCostUsd: "0",
      dispatchedRequests: 3, bindingBlockers: [], productionPromotion: false });
    expect(report.template.entries[1]).toMatchObject({ output: null, independentReview: null,
      attempts: [{ usage: input.usage, billingEvidence: { evidenceReference: providerEvalDigest("corrected-invoice-row"), recordedAt: input.at } }] });
    expect(() => reconcile(references.case)).toThrow(/only one correction/i);
    expect(transport).toHaveBeenCalledTimes(3);
    const prematurelyResumedAt = "2026-10-25T12:00:01.000002Z";
    expect(await executeProviderEval({ ...state, transport, now: () => prematurelyResumedAt })).toMatchObject({
      stoppedReason: "clock-regressed", knownProviderCostUsd: "0.00019", unknownMaximumUsd: "0", dispatchedRequests: 3,
    });
    expect(transport).toHaveBeenCalledTimes(3);
    expect(state.records.at(-1)).toEqual(correction);
    expect(await executeProviderEval({ ...state, transport, now: () => "2026-10-25T12:00:01.000003Z" }))
      .toMatchObject({ stoppedReason: "completed", knownProviderCostUsd: "0.00025", unknownMaximumUsd: "0" });
    expect(transport).toHaveBeenCalledTimes(4);
    expect(transport.mock.calls[3]?.[0]).toMatchObject({ attemptId: "luna-high:case-income-w2-zero-withholding:3" });
  });
  it("corrects a within-provider collision using a reference from a different provider", async () => {
    const state = capabilitySetup(["gemini-flash-high", "luna-high", "sol-low"]);
    const prior = "synthetic-openai-conflict";
    const replacement = "synthetic-google-response";
    const transport = vi.fn(async (request: ProviderEvalRequest) => {
      if (request.profile.id === "sol-low") throw new Error("Synthetic timeout");
      return { ...good, reportedModel: request.profile.model,
        responseReference: request.profile.provider === "google" ? replacement : prior };
    });
    const run = () => executeProviderEval({ ...state, transport });
    expect((await run()).stoppedReason).toBe("unknown-usage");
    const receipt = { attemptId: "sol-low:capability:0", evidenceReference: prior, billedModel: "gpt-6.1-sol", usage: good.usage, at };
    await state.append({ type: "reconcile", ...receipt });
    const held = summarizeProviderEvalJournal(state.plan, state.records);
    expect(held).toMatchObject({ knownProviderCostUsd: "0.00051", unknownMaximumUsd: "0.033792",
      bindingBlockers: ["reconciliation-evidence-reference-reused"] });
    const correction = reconcileProviderEvalAttempt(state.plan, state.records, { ...receipt,
      evidenceReference: replacement, supersedesEvidenceReference: prior });
    expect(correction).toMatchObject({ type: "reconcile-correction", supersedesEvidenceDigest: providerEvalDigest(prior) });
    await state.append(correction);
    validateProviderEvalJournal(state.plan, state.records);
    const settled = await run();
    expect(settled).toMatchObject({ stoppedReason: "completed", knownProviderCostUsd: "0.00171", unknownMaximumUsd: "0", bindingBlockers: [] });
    expect(transport).toHaveBeenCalledTimes(3);
  });
  it("retains both claims and the hold for an archived cross-provider-only correction", async () => {
    const state = capabilitySetup(["luna-high", "gemini-flash-high"]);
    const prior = "synthetic-cross-provider-only-reference";
    const replacement = "synthetic-distinct-replacement";
    const transport = vi.fn(async (request: ProviderEvalRequest) => {
      if (request.profile.provider === "google") throw new Error("Synthetic timeout");
      return { ...good, responseReference: prior };
    });
    const run = () => executeProviderEval({ ...state, transport });
    expect((await run()).stoppedReason).toBe("unknown-usage");
    const receipt = { attemptId: "gemini-flash-high:capability:0", evidenceReference: prior,
      billedModel: "gemini-3.8-flash", usage: good.usage, at };
    await state.append({ type: "reconcile", ...receipt });
    const usage = { inputTokens: 200, outputTokens: 200 };
    const correction = { ...receipt, evidenceReference: replacement, usage };
    expect.soft(() => reconcileProviderEvalAttempt(state.plan, state.records, { ...correction,
      supersedesEvidenceReference: prior })).toThrow(/cross-attempt collision/iu);
    await state.append({ type: "reconcile-correction", ...correction, supersedesEvidenceDigest: providerEvalDigest(prior) });
    const archived = structuredClone(state.records);
    validateProviderEvalJournal(state.plan, state.records);
    expect(() => validateProviderEvalJournal(state.plan, [...archived.slice(0, -1), { type: "reconcile-correction", ...correction,
      evidenceReference: prior, supersedesEvidenceDigest: providerEvalDigest(prior) }])).toThrow(/new unused reference/iu);
    const replay = await run();
    expect(replay).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00006", unknownMaximumUsd: "0.006912",
      legacyUnverifiedProviderCostUsd: "0", bindingBlockers: ["legacy-cross-provider-reconciliation-correction-disputed"],
      disputedReconciliations: [{ attemptId: receipt.attemptId,
        original: { referenceDigest: providerEvalDigest(prior), recordedAt: at, claimedProviderCostUsd: "0.00045" },
        correction: { referenceDigest: providerEvalDigest(replacement), recordedAt: at, claimedProviderCostUsd: "0.0009" } }] });
    expect(replay.template.capabilityAccounting?.[1]?.settlement).toBeNull();
    expect(state.records).toEqual(archived);
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("keeps the other attempt held and rejects corrections without prior collision proof", async () => {
    const { state, transport, evidence } = await priorVerifiedReceiptAndNextHold();
    const previousReference = "synthetic-invoice-line";
    const correctionInput = { ...evidence(1, "replacement-invoice-row"), supersedesEvidenceReference: previousReference,
      at: "2026-10-25T12:00:00.000001Z" };
    expect(() => reconcileProviderEvalAttempt(state.plan, state.records, correctionInput)).toThrow(/cross-attempt collision/i);
    const collision = { type: "reconcile", ...evidence(2, previousReference) } as const;
    await state.append(collision);
    const correction = reconcileProviderEvalAttempt(state.plan, state.records, correctionInput);
    const prefix = state.records.slice(0, -1);
    expect(() => validateProviderEvalJournal(state.plan, [...prefix, correction, collision])).toThrow(/cross-attempt collision/i);
    const early = state.records.map(record => record.type === "reconcile" && record.attemptId === correctionInput.attemptId
      ? { ...record, at: "2026-10-25T11:59:59.999999Z" } : record);
    expect(() => validateProviderEvalJournal(state.plan, [...early, correction])).toThrow(/cross-attempt collision/i);
    for (const [change, error] of [
      [{ supersedesEvidenceDigest: providerEvalDigest("other-reference") }, /prior model-bound receipt/i],
      [{ evidenceReference: previousReference }, /unused reference/i],
      [{ evidenceReference: "response:test" }, /unused reference/i],
      [{ billedModel: "gpt-6.1-sol" }, /billed model.*approved profile/i],
      [{ at: "2026-10-25T11:59:59.999999Z" }, /before the prior receipt/i],
    ] as const) {
      expect(() => validateProviderEvalJournal(state.plan, [...state.records, { ...correction, ...change }])).toThrow(error);
    }
    expect(() => validateProviderEvalJournal(state.plan, [...state.records, correction, correction])).toThrow(/only one correction/i);
    await state.append(correction);
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00012",
      unknownMaximumUsd: "0.0111056", legacyUnverifiedProviderCostUsd: "0.00006", bindingBlockers: ["reconciliation-evidence-reference-reused"] });
    expect(transport).toHaveBeenCalledTimes(3);
  });
  it("reconciles only at or after dispatch with exact fractional seconds and UTC offsets", async () => {
    const start = "2026-10-25T12:00:00.000001Z";
    const state = setup("1", start);
    const transport = vi.fn().mockResolvedValueOnce(good).mockRejectedValueOnce(new Error("synthetic timeout")).mockResolvedValue(good);
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({
      stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00006", unknownMaximumUsd: "0.0111056",
    });
    const evidence = { attemptId: "luna-high:case-income-w2-zero-withholding:1",
      evidenceReference: "synthetic-precisely-dated-receipt", billedModel: "gpt-6-luna", usage: good.usage };
    for (const at of ["2026-10-25T12:00:00.000000Z", "2026-10-25T08:00:00.000000-04:00"]) {
      expect(() => reconcileProviderEvalAttempt(state.plan, state.records, { ...evidence, at })).toThrow(/before dispatch/i);
    }
    const justAfter = "2026-10-25T08:00:00.000002-04:00";
    expect(reconcileProviderEvalAttempt(state.plan, state.records, { ...evidence, at: justAfter })).toMatchObject({ at: justAfter });
    const equivalent = "2026-10-25T08:00:00.0000010-04:00";
    const receipt = reconcileProviderEvalAttempt(state.plan, state.records, { ...evidence, at: equivalent });
    await state.append(receipt);
    validateProviderEvalJournal(state.plan, state.records);
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({
      stoppedReason: "completed", knownProviderCostUsd: "0.00024", unknownMaximumUsd: "0",
    });
    expect(transport).toHaveBeenCalledTimes(4);
  });
  it("retains reconciliation after plan expiry for an in-window dispatch", async () => {
    const { state, evidence } = await priorVerifiedReceiptAndNextHold();
    const at = "2026-10-25T09:00:00.000001-04:00";
    const receipt = reconcileProviderEvalAttempt(state.plan, state.records, { ...evidence(2, "synthetic-post-expiry-receipt"), at });
    await state.append(receipt);
    validateProviderEvalJournal(state.plan, state.records);
    expect(summarizeProviderEvalJournal(state.plan, state.records)).toMatchObject({
      knownProviderCostUsd: "0.00018", unknownMaximumUsd: "0", bindingBlockers: [], productionPromotion: false,
    });
  });
  it("keeps a historical early receipt readable and holds further dispatch", async () => {
    const state = setup("1", "2026-10-25T12:00:00.000001Z");
    const transport = vi.fn().mockResolvedValueOnce(good).mockRejectedValueOnce(new Error("synthetic timeout")).mockResolvedValue(good);
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({ stoppedReason: "unknown-usage" });
    const earlyReceipt = {
      type: "reconcile", attemptId: "luna-high:case-income-w2-zero-withholding:1",
      evidenceReference: "synthetic-impossible-receipt", billedModel: "gpt-6-luna", usage: good.usage,
      at: "2026-10-25T12:00:00.000000Z",
    } as const;
    await state.append(earlyReceipt);
    validateProviderEvalJournal(state.plan, state.records);
    const previous = structuredClone(state.records);
    const result = await executeProviderEval({ ...state, transport });
    expect(result).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0.00006",
      unknownMaximumUsd: "0.0111056", legacyUnverifiedProviderCostUsd: "0.00006",
      bindingBlockers: ["reconciliation-recorded-before-dispatch"] });
    expect(result.template.entries[0]?.attempts[0]).toMatchObject({ usage: null,
      billingEvidence: { evidenceReference: providerEvalDigest(earlyReceipt.evidenceReference), recordedAt: earlyReceipt.at } });
    expect(transport).toHaveBeenCalledTimes(2);
    expect(state.records).toEqual(previous);
  });
  it("retains every affected hold when a durable historical journal reuses a verified receipt", async () => {
    const { state, transport, evidence } = await priorVerifiedReceiptAndNextHold();
    const dir = await mkdtemp(join(tmpdir(), "provider-eval-duplicate-receipt-"));
    const file = join(dir, "run.jsonl");
    try {
      const prior = await openProviderEvalJournal(file);
      try {
        for (const record of state.records) await prior.append(record);
        await prior.append({ type: "reconcile", ...evidence(2, "synthetic-invoice-line") });
      } finally { await prior.close(); }
      const original = await readFile(file, "utf8");
      const reopened = await openProviderEvalJournal(file);
      try {
        validateProviderEvalJournal(state.plan, reopened.records);
        const summary = summarizeProviderEvalJournal(state.plan, reopened.records);
        expect(summary).toMatchObject({ unknownMaximumUsd: "0.0222112", knownProviderCostUsd: "0.00006",
          legacyUnverifiedProviderCostUsd: "0.00012", bindingBlockers: ["reconciliation-evidence-reference-reused"] });
        expect(summary.template.entries.map(entry => entry.attempts[0]?.usage)).toEqual([good.usage, good.usage]);
        expect(summarizeProviderModelLiveEvalTemplate(summary.template, undefined, at).groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction"))
          .toMatchObject({ providerCostUsd: null, knownProviderCostUsd: "0", assumedProviderCostUsd: "0.00012" });
        expect(await executeProviderEval({ ...state, ...reopened, transport })).toMatchObject({
          stoppedReason: "unknown-usage", unknownMaximumUsd: "0.0222112", knownProviderCostUsd: "0.00006",
        });
        expect(transport).toHaveBeenCalledTimes(3);
        expect(await readFile(file, "utf8")).toBe(original);
      } finally { await reopened.close(); }
    } finally { await rm(dir, { recursive: true, force: true }); }
  });
  it("keeps a timed-out attempt held when reconciliation names a different billed model", async () => {
    const state = setup("0.015");
    const transport = vi.fn().mockResolvedValueOnce(good).mockRejectedValueOnce(new Error("synthetic timeout")).mockResolvedValue(good);
    const stopped = await executeProviderEval({ ...state, transport });
    expect(stopped).toMatchObject({ stoppedReason: "unknown-usage", unknownMaximumUsd: "0.0111056", knownProviderCostUsd: "0.00006" });
    const record = { attemptId: "luna-high:case-income-w2-zero-withholding:1", evidenceReference: "synthetic-invoice-row",
      billedModel: "gpt-6.1-sol", usage: { inputTokens: 100, outputTokens: 4096 }, at };
    expect(() => reconcileProviderEvalAttempt(state.plan, state.records, record)).toThrow(/billed model.*approved profile/i);
    const mismatched: EvalJournalRecord = { type: "reconcile", ...record };
    expect(() => validateProviderEvalJournal(state.plan, [...state.records, mismatched])).toThrow(/billed model.*approved profile/i);
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({ stoppedReason: "unknown-usage",
      unknownMaximumUsd: "0.0111056", knownProviderCostUsd: "0.00006" });
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("keeps old reconciliation costs visible and awaits verified model evidence before resuming", async () => {
    const state = setup();
    const transport = vi.fn().mockResolvedValueOnce(good).mockRejectedValueOnce(new Error("synthetic timeout")).mockResolvedValue(good);
    await executeProviderEval({ ...state, transport });
    const legacy = { attemptId: "luna-high:case-income-w2-zero-withholding:1", evidenceReference: "legacy-statement",
      usage: { inputTokens: 100, outputTokens: 200 }, at };
    await state.append({ type: "reconcile", ...legacy });
    validateProviderEvalJournal(state.plan, state.records);
    const historical = summarizeProviderEvalJournal(state.plan, state.records);
    expect(historical).toMatchObject({ unknownMaximumUsd: "0.0111056", knownProviderCostUsd: "0.00006",
      legacyUnverifiedProviderCostUsd: "0.00011" });
    expect(historical.template.entries[0]?.attempts[0]?.usage).toBeNull();
    expect(await executeProviderEval({ ...state, transport })).toMatchObject({ stoppedReason: "unknown-usage" });
    expect(transport).toHaveBeenCalledTimes(2);
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, { ...legacy, billedModel: "gpt-6-luna",
      evidenceReference: "verified-invoice-row", usage: { inputTokens: 100, outputTokens: 300 } }));
    const resumed = await executeProviderEval({ ...state, transport });
    expect(resumed).toMatchObject({ stoppedReason: "completed", unknownMaximumUsd: "0", knownProviderCostUsd: "0.00034",
      legacyUnverifiedProviderCostUsd: "0" });
    expect(resumed.template.entries[0]?.attempts[0]?.usage).toEqual({ inputTokens: 100, outputTokens: 300 });
    expect(resumed.template.entries[0]?.output).toBeNull();
    expect(transport).toHaveBeenCalledTimes(4);
  });
  it.each([null, "gpt-6.1-sol"])("keeps older result usage without matching identity held until verified reconciliation (%s)", async reportedModel => {
    const state = setup();
    const transport = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce({ ...good, reportedModel, usage: null }).mockResolvedValue(good);
    await executeProviderEval({ ...state, transport });
    const attemptId = "luna-high:case-income-w2-zero-withholding:1";
    const result = state.records.pop();
    if (result?.type !== "result" || result.attemptId !== attemptId) throw new Error("Missing synthetic result");
    await state.append({ ...result, reportedModel, usage: { inputTokens: 100, outputTokens: 200 } });
    validateProviderEvalJournal(state.plan, state.records);
    const historical = await executeProviderEval({ ...state, transport });
    expect(historical).toMatchObject({ stoppedReason: "unknown-usage", unknownMaximumUsd: "0.0111056", knownProviderCostUsd: "0.00006",
      legacyUnverifiedProviderCostUsd: "0.00011" });
    expect(historical.template.entries[0]).toMatchObject({ output: null, attempts: [{ usage: null }], measurement: { reportedModel: null } });
    expect(transport).toHaveBeenCalledTimes(2);
    const evidence = { attemptId, evidenceReference: "verified-invoice-row", billedModel: "gpt-6-luna",
      usage: { inputTokens: 100, outputTokens: 300 }, at };
    await state.append(reconcileProviderEvalAttempt(state.plan, state.records, evidence));
    expect(() => reconcileProviderEvalAttempt(state.plan, state.records, evidence)).toThrow(/once/);
    const resumed = await executeProviderEval({ ...state, transport });
    expect(resumed).toMatchObject({ stoppedReason: "completed", unknownMaximumUsd: "0", knownProviderCostUsd: "0.00034",
      legacyUnverifiedProviderCostUsd: "0" });
    expect(resumed.template.entries[0]).toMatchObject({ output: null, attempts: [{ usage: evidence.usage }], measurement: { reportedModel: null } });
    expect(transport).toHaveBeenCalledTimes(4);
  });
  it("rejects a storage callback that mutates the supplied start record", async () => {
    const state = setup();
    const transport = vi.fn(async () => good);
    await expect(executeProviderEval({ ...state, transport, append: async record => {
      if (record.type === "start") record.approvalDigest = "0".repeat(64);
      state.records.push(record);
    } })).rejects.toThrow(/append did not preserve/);
    expect(transport).not.toHaveBeenCalled();
  });
  it("requires durable dispatch and current capability evidence before more calls", async () => {
    let calls = 0;
    const transport = async () => { calls++; return good; };
    await expect(executeProviderEval({ ...setup(), append: async () => {}, transport })).rejects.toThrow(/persist|durable/i);
    expect(calls).toBe(0);
    const state = setup();
    const plan = { ...state.plan, expiresAt: "2026-10-28T13:00:00.000Z" };
    const approval = { ...state.approval, planDigest: providerEvalDigest(plan), expiresAt: plan.expiresAt };
    let time = at;
    const result = await executeProviderEval({ ...state, plan, approval, now: () => time, transport: async () => { calls++; time = "2026-10-26T12:00:00.000Z"; return good; } });
    expect(calls).toBe(1); expect(result.stoppedReason).toBe("capability-expired");
  });
  it.each([
    ["unchanged rate", "2026-12-31T23:59:59.999Z", false],
    ["new rate", "2027-01-01T00:00:00.000Z", true],
  ] as const)("checks the effective price after durable dispatch (%s)", async (_label, afterAppend, changed) => {
    const startedAt = "2026-12-31T23:59:59.900Z";
    const expiresAt = "2027-01-01T01:00:00.000Z";
    const state = setup("1", startedAt, expiresAt);
    const plan = createProviderEvalPlan({ runId: "gemini-rate-cutoff", purpose: "capability", profileIds: ["gemini-flash-high"],
      maximumProviderUsd: "1", maximumRequests: 1, createdAt: startedAt, expiresAt });
    const approval = { ...state.approval, planDigest: providerEvalDigest(plan), maximumRequests: 1 };
    let now = startedAt;
    const transport = vi.fn().mockResolvedValue({ ...good, reportedModel: "gemini-3.8-flash" });
    const result = await executeProviderEval({ ...state, plan, approval, now: () => now, transport,
      append: async record => {
        await state.append(record);
        if (record.type === "dispatch") now = afterAppend;
      } });
    expect(state.records[1]).toMatchObject({ type: "dispatch", startedAt });
    expect(result.unknownMaximumUsd).toBe("0");
    validateProviderEvalJournal(plan, state.records);
    if (changed) {
      expect(transport).not.toHaveBeenCalled();
      expect(result).toMatchObject({ stoppedReason: "price-changed", knownProviderCostUsd: "0", dispatchedRequests: 0, notSentRequests: 1 });
      expect(state.records.at(-1)).toEqual({ type: "not-sent", attemptId: "gemini-flash-high:capability:0", reason: "price-changed-before-send" });
      const resumed = await executeProviderEval({ ...state, plan, approval, now: () => now, transport });
      expect(resumed).toMatchObject({ knownProviderCostUsd: "0", unknownMaximumUsd: "0", dispatchedRequests: 0, notSentRequests: 1 });
      expect(transport).not.toHaveBeenCalled();
    } else {
      expect(transport).toHaveBeenCalledTimes(1);
      expect(result).toMatchObject({ stoppedReason: "completed", knownProviderCostUsd: "0.00045", dispatchedRequests: 1, notSentRequests: 0 });
    }
  });
  it.each([
    ["approval expiry", "luna-high", at, "2026-10-25T12:00:00.0000001Z", "2026-10-25T13:00:00.000Z", "approval-window-closed"],
    ["plan expiry", "luna-high", at, "2026-10-25T12:00:00.0000001Z", "2026-10-25T12:00:00.0000001Z", "approval-window-closed"],
    ["model shutdown", "baseline-gpt-5-mini", "2026-12-10T23:59:59.999Z", "2026-12-11T00:00:00.000Z", "2026-12-11T01:00:00.000Z", "model-shutdown"],
  ] as const)("holds a durable attempt when its send window closes (%s)", async (_label, profileId, startedAt, afterAppend, expiresAt, reason) => {
    const state = setup("1", startedAt, expiresAt);
    const plan = createProviderEvalPlan({ runId: "model-send-window", purpose: "capability", profileIds: [profileId],
      maximumProviderUsd: "1", maximumRequests: 1, createdAt: startedAt, expiresAt });
    const approval = { ...state.approval, planDigest: providerEvalDigest(plan), maximumRequests: 1,
      expiresAt: reason === "approval-window-closed" ? afterAppend : expiresAt };
    let now = startedAt;
    const transport = vi.fn().mockResolvedValue(good);
    const result = await executeProviderEval({ ...state, plan, approval, now: () => now, transport,
      append: async record => {
        await state.append(record);
        if (record.type === "dispatch") now = afterAppend;
      } });
    expect(transport).not.toHaveBeenCalled();
    expect(result).toMatchObject({ stoppedReason: reason, knownProviderCostUsd: "0", unknownMaximumUsd: "0", dispatchedRequests: 0, notSentRequests: 1 });
    const attemptId = `${profileId}:capability:0`;
    expect(state.records[1]).toMatchObject({ type: "dispatch", attemptId, startedAt });
    expect(state.records[2]).toEqual({ type: "not-sent", attemptId, reason: `${reason}-before-send` });
    validateProviderEvalJournal(plan, state.records);
  });
  it.each([
    ["approval expires inside sampled millisecond", "2026-10-25T12:00:00.0000001Z", "2026-10-25T13:00:00.000Z", false, false],
    ["plan and approval expire inside sampled millisecond", "2026-10-25T12:00:00.0000001Z", "2026-10-25T12:00:00.0000001Z", false, false],
    ["both expire at next millisecond", "2026-10-25T12:00:00.001Z", "2026-10-25T12:00:00.001Z", false, true],
    ["exact injected clock", "2026-10-25T12:00:00.0000001Z", "2026-10-25T12:00:00.0000001Z", true, true],
  ] as const)("admits a durable send only within the default clock precision (%s)", async (_label, approvalExpiry, planExpiry, exactClock, allowed) => {
    const startedAt = "2026-10-25T11:59:59.999Z";
    const { approval: syntheticApproval, records, append } = setup("1", startedAt, planExpiry);
    const plan = createProviderEvalPlan({ runId: "default-send-clock", purpose: "capability", profileIds: ["luna-high"],
      maximumProviderUsd: "1", maximumRequests: 1, createdAt: startedAt, expiresAt: planExpiry });
    const approval = { ...syntheticApproval, planDigest: providerEvalDigest(plan), maximumRequests: 1, expiresAt: approvalExpiry };
    const transport = vi.fn().mockResolvedValue(good);
    let exactAt = startedAt;
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(startedAt));
      const result = await executeProviderEval({ plan, approval, records, transport,
        ...(exactClock ? { now: () => exactAt } : {}),
        append: async record => {
          await append(record);
          if (record.type === "dispatch") {
            vi.setSystemTime(new Date(at));
            exactAt = "2026-10-25T12:00:00.00000005Z";
          }
        } });
      expect(transport).toHaveBeenCalledTimes(allowed ? 1 : 0);
      expect(result.unknownMaximumUsd).toBe("0");
      if (allowed) {
        expect(result).toMatchObject({ stoppedReason: "completed", knownProviderCostUsd: "0.00006", dispatchedRequests: 1, notSentRequests: 0 });
      } else {
        expect(result).toMatchObject({ stoppedReason: "approval-window-closed", knownProviderCostUsd: "0", dispatchedRequests: 0, notSentRequests: 1 });
        expect(records[2]).toEqual({ type: "not-sent", attemptId: "luna-high:capability:0", reason: "approval-window-closed-before-send" });
      }
      validateProviderEvalJournal(plan, records);
    } finally {
      vi.useRealTimers();
    }
  });
  it("holds a durable case when capability evidence expires during its write", async () => {
    const state = setup("1", at, "2026-10-26T13:00:00.000Z");
    const caseStartedAt = "2026-10-26T11:59:59.999Z";
    let now = at;
    const transport = vi.fn(async () => { now = caseStartedAt; return good; });
    const result = await executeProviderEval({ ...state, now: () => now, transport,
      append: async record => {
        await state.append(record);
        if (record.type === "dispatch" && record.kind === "case") now = "2026-10-26T12:00:00.000Z";
      } });
    expect(transport).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ stoppedReason: "capability-expired", knownProviderCostUsd: "0.00006", unknownMaximumUsd: "0", dispatchedRequests: 1, notSentRequests: 1 });
    const attemptId = "luna-high:case-income-w2-zero-withholding:1";
    expect(state.records[3]).toMatchObject({ type: "dispatch", attemptId, startedAt: caseStartedAt });
    expect(state.records[4]).toEqual({ type: "not-sent", attemptId, reason: "capability-expired-before-send" });
    validateProviderEvalJournal(state.plan, state.records);
  });
  it("records cancellation during dispatch persistence without sending or reserving provider usage", async () => {
    const state = setup();
    const controller = new AbortController();
    let transportCalls = 0;
    const cancelled = await executeProviderEval({ ...state, signal: controller.signal,
      append: async record => {
        await state.append(record);
        if (record.type === "dispatch") controller.abort();
      },
      transport: async (_request, signal) => {
        transportCalls++;
        signal?.throwIfAborted();
        return good;
      } });
    expect(cancelled).toMatchObject({ stoppedReason: "cancelled", knownProviderCostUsd: "0",
      unknownMaximumUsd: "0", dispatchedRequests: 0, notSentRequests: 1 });
    expect(transportCalls).toBe(0);
    expect(cancelled.template).toMatchObject({ entries: [], availability: [] });
    const marker = state.records.at(-1);
    expect(marker).toEqual({ type: "not-sent", attemptId: "luna-high:capability:0", reason: "cancelled-before-send" });
    if (!marker) throw new Error("Missing cancellation marker");
    validateProviderEvalJournal(state.plan, state.records);
    expect(() => validateProviderEvalJournal(state.plan, [...state.records, marker])).toThrow(/unsent/i);
    expect(() => reconcileProviderEvalAttempt(state.plan, state.records, {
      attemptId: "luna-high:capability:0", evidenceReference: "test-only", billedModel: "gpt-6-luna", usage: good.usage, at,
    })).toThrow(/unresolved/);
    const resumed = await executeProviderEval({ ...state, transport: async () => { transportCalls++; return good; } });
    expect(resumed).toMatchObject({ dispatchedRequests: 0, notSentRequests: 1, unknownMaximumUsd: "0" });
    expect(transportCalls).toBe(0);
  });
  it("holds durable dispatch when cancellation could not be persisted", async () => {
    const state = setup();
    const controller = new AbortController();
    const transport = async () => { throw new Error("should not reach transport"); };
    await expect(executeProviderEval({ ...state, signal: controller.signal, transport,
      append: async record => {
        if (record.type === "not-sent") throw new Error("synthetic fsync failure");
        await state.append(record);
        if (record.type === "dispatch") controller.abort();
      } })).rejects.toThrow("synthetic fsync failure");
    const resumed = await executeProviderEval({ ...state, transport });
    expect(resumed).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0",
      unknownMaximumUsd: "0.0016896", dispatchedRequests: 1, notSentRequests: 0 });
  });
  it("leaves unsent case repetitions out of the scorer", async () => {
    const state = setup();
    const controller = new AbortController();
    const attempts: string[] = [];
    const transport = async (request: { attemptId: string }) => { attempts.push(request.attemptId); return good; };
    const cancelled = await executeProviderEval({ ...state, signal: controller.signal, transport,
      append: async record => {
        await state.append(record);
        if (record.type === "dispatch" && record.kind === "case") controller.abort();
      } });
    expect(cancelled).toMatchObject({ dispatchedRequests: 1, notSentRequests: 1, knownProviderCostUsd: "0.00006", unknownMaximumUsd: "0" });
    expect(cancelled.template.entries).toEqual([]);
    const resumed = await executeProviderEval({ ...state, transport });
    expect(resumed.template.entries.map(entry => entry.repeat)).toEqual([2, 3]);
    expect(attempts).toEqual(["luna-high:capability:0", "luna-high:case-income-w2-zero-withholding:2", "luna-high:case-income-w2-zero-withholding:3"]);
  });
  it("retains status and hashes an observed request identifier while holding unknown usage", async () => {
    const state = setup();
    const reference = "req_syntheticrequest";
    const result = await executeProviderEval({ ...state, transport: async () => ({ ...good,
      status: "failed", httpStatus: 202, usage: null, responseReference: reference, payload: null }) });
    expect(result).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0", dispatchedRequests: 1 });
    expect(state.records.at(-1)).toMatchObject({ type: "result", attemptId: "luna-high:capability:0",
      status: "failed", httpStatus: 202, usage: null, responseReference: providerEvalDigest(reference) });
    expect(JSON.stringify(state.records)).not.toContain(reference);
    validateProviderEvalJournal(state.plan, state.records);
  });
  it("treats a blank provider reference as missing", async () => {
    const state = setup();
    const result = await executeProviderEval({ ...state, transport: async () => ({ ...good,
      status: "failed", usage: null, responseReference: " \t\n", payload: null }) });
    expect(result).toMatchObject({ stoppedReason: "unknown-usage", knownProviderCostUsd: "0", dispatchedRequests: 1 });
    expect(state.records.at(-1)).toMatchObject({ type: "result", responseReference: null });
  });
  it("preserves overrun costs and stops cancellation and request ceilings", async () => {
    const overrun = await executeProviderEval({ ...setup(), transport: async () => ({ ...good, usage: { inputTokens: 100000, outputTokens: 100000 } }) });
    expect(overrun.knownProviderCostUsd).toBe("0.06"); expect(overrun.stoppedReason).toBe("provider-overrun");
    const state = setup(); const controller = new AbortController();
    const cancelled = await executeProviderEval({ ...state, signal: controller.signal, transport: async () => { controller.abort(); return good; } });
    expect(cancelled.dispatchedRequests).toBe(1); expect(cancelled.stoppedReason).toBe("cancelled");
    const limited = setup(); const plan = { ...limited.plan, maximumRequests: 1 };
    const result = await executeProviderEval({ ...limited, plan, approval: { ...limited.approval, planDigest: providerEvalDigest(plan), maximumRequests: 1 }, transport: async () => good });
    expect(result.dispatchedRequests).toBe(1); expect(result.stoppedReason).toBe("request-limit");
    expect(() => validatePlan({ ...plan, pricingDigest: "old" })).toThrow(/stale/);
    expect(() => createProviderEvalPlan({ runId: "qualification", purpose: "qualification", profileIds: ["luna-high"], maximumProviderUsd: "1", maximumRequests: 1, createdAt: at, expiresAt: plan.expiresAt })).toThrow(/reviewed corpus/);
  });
  it("reserves held-out cases for reviewed qualification plans", () => {
    const heldOut = taxProviderModelEvalFixtures.find(fixture => fixture.split === "held-out");
    if (!heldOut) throw new Error("Missing declared held-out case.");
    const input = { runId: "smoke", purpose: "smoke" as const, profileIds: ["luna-high"], maximumProviderUsd: "1", maximumRequests: 1000,
      createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" };
    expect(() => createProviderEvalPlan({ ...input, fixtureIds: [heldOut.id] })).toThrow(/held-out/i);
    expect(createProviderEvalPlan(input).fixtureIds).toHaveLength(160);
  });
  it("keeps held-out cases out of smoke plans after a fixture pack is edited", () => {
    const pack = buildProviderModelEvalFixturePack();
    const fixture = pack.fixtures.find(item => item.id === "case-income-nec-k-overlap");
    if (!fixture || fixture.split !== "held-out") throw new Error("The test requires a frozen held-out case.");
    const { plan } = setup();
    const originalAuthor = fixture.review.author;
    const planForFixture = () => createProviderEvalPlan({ ...plan, fixtureIds: [fixture.id] });
    expect(planForFixture).toThrow(/held-out/i);
    try {
      fixture.split = "development";
      fixture.review.author = "synthetic-replacement-author";
      expect(planForFixture).toThrow(/held-out/i);
      expect(setup().plan.corpusDigest).toBe(plan.corpusDigest);
      pack.fixtures.pop();
      const freshPack = buildProviderModelEvalFixturePack();
      expect(freshPack.fixtures).toHaveLength(240);
      expect(freshPack.fixtures.find(item => item.id === fixture.id)).toMatchObject({
        split: "held-out", review: { author: originalAuthor },
      });
    } finally {
      fixture.split = "held-out";
      fixture.review.author = originalAuthor;
    }
  });
  it("requires full independent corpus review even with complete application bindings", () => {
    const reviewed = taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
      status: "reviewed" as const, reviewer: "synthetic-independent-reviewer", reviewedAt: at } }));
    const input = { runId: "qualification", purpose: "qualification" as const, profileIds: ["luna-high"], maximumProviderUsd: "1", maximumRequests: 1000, createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" };
    expect(createProviderEvalPlan(input, reviewed).fixtureIds).toHaveLength(240);
    expect(() => createProviderEvalPlan(input, taxProviderModelEvalFixtures)).toThrow(/review/i);
  });
  it("exports the approved reviewed corpus on qualification results and preflights", async () => {
    const reviewedFixtures = taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
      status: "reviewed" as const, reviewer: "test-only-fixture-reviewer", reviewedAt: at } }));
    const state = setup();
    const plan = createProviderEvalPlan({ ...state.plan, purpose: "qualification", fixtureIds: undefined }, reviewedFixtures);
    const transport = vi.fn(async (request: ProviderEvalRequest) => ({ ...good, responseReference: `test:${request.attemptId}`,
      payload: request.kind === "capability" ? good.payload : validCasePayload }));
    const run = await executeProviderEval({ ...state, plan, reviewedFixtures, transport,
      approval: { ...state.approval, planDigest: providerEvalDigest(plan), maximumRequests: 2 } });
    expect(transport).toHaveBeenCalledTimes(2);
    const lineage = { runPurpose: "qualification", reviewedCorpusDigest: providerEvalDigest(reviewedFixtures) };
    expect.soft(run.template.entries[0]?.measurement).toMatchObject(lineage);
    expect.soft(run.template.preflightEntries?.[0]).toMatchObject(lineage);
    expect(summarizeProviderEvalJournal(plan, state.records).template).toEqual(run.template);
  });
  it("holds qualification calls without a bound capability response while retaining probe spend", async () => {
    const reviewedFixtures = taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
      status: "reviewed" as const, reviewer: "test-only-fixture-reviewer", reviewedAt: at } }));
    const smoke = setup();
    const plan = createProviderEvalPlan({ ...smoke.plan, purpose: "qualification", fixtureIds: undefined }, reviewedFixtures);
    const transport = vi.fn(async (request: ProviderEvalRequest) => ({ ...good,
      payload: request.kind === "capability" ? good.payload : validCasePayload }));
    const options = { ...smoke, plan, reviewedFixtures, transport,
      approval: { ...smoke.approval, planDigest: providerEvalDigest(plan), maximumRequests: 2 } };
    const run = await executeProviderEval(options);
    expect(transport.mock.calls.map(([request]) => request.kind)).toEqual(["capability"]);
    expect(run).toMatchObject({ dispatchedRequests: 1, knownProviderCostUsd: "0.00006", unknownMaximumUsd: "0",
      bindingBlockers: ["qualification-capability-response-unverified"], template: { entries: [], availability: [
        { status: "failed", reportedUsage: true },
      ] } });
    const report = summarizeProviderModelLiveEvalTemplate(run.template, undefined, at);
    expect(report.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
    expect(await executeProviderEval(options)).toEqual(run);
    expect(transport).toHaveBeenCalledTimes(1);

    const diagnostic = setup();
    const smokeTransport = vi.fn(async (request: ProviderEvalRequest) => ({ ...good,
      payload: request.kind === "capability" ? good.payload : validCasePayload }));
    const smokeResult = await executeProviderEval({ ...diagnostic, transport: smokeTransport });
    expect(smokeResult.template.availability?.[0]).toMatchObject({ status: "available", reportedUsage: true });
    expect(smokeTransport.mock.calls.map(([request]) => request.kind)).toEqual(["capability", "case", "case", "case"]);
  });
  it("holds a reused provider response body despite fresh request headers", async () => {
    const reviewedFixtures = taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
      status: "reviewed" as const, reviewer: "test-only-fixture-reviewer", reviewedAt: at } }));
    const state = setup();
    const plan = createProviderEvalPlan({ ...state.plan, purpose: "qualification", fixtureIds: undefined }, reviewedFixtures);
    const requestReferences = ["req_synthetic-probe", "req_synthetic-replay", "req_synthetic-third"];
    const responseReference = "resp_synthetic-shared";
    let index = 0;
    const fetchFn = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ id: responseReference,
      model: "gpt-6-luna", status: "completed", output_text: JSON.stringify(index === 0 ? good.payload : validCasePayload),
      usage: { input_tokens: 100, output_tokens: 100 },
    }), { headers: { "x-request-id": requestReferences[index++] } }));
    const transport = createLiveProviderEvalTransport({ profileIds: plan.profileIds, apiKeys: { openai: "synthetic" }, fetchFn });
    const options = { ...state, plan, reviewedFixtures, transport,
      approval: { ...state.approval, planDigest: providerEvalDigest(plan), maximumRequests: 3 } };
    const run = await executeProviderEval(options);

    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(run).toMatchObject({ stoppedReason: "unknown-usage", dispatchedRequests: 2, knownProviderCostUsd: "0.00006",
      bindingBlockers: expect.arrayContaining(["provider-response-reference-reused"]) });
    const caseDispatch = state.records.find(record => record.type === "dispatch" && record.kind === "case");
    if (caseDispatch?.type !== "dispatch") throw new Error("Missing synthetic case dispatch.");
    expect(run.unknownMaximumUsd).toBe(caseDispatch.maximumUsd);
    expect(state.records.filter(record => record.type === "result")).toEqual(requestReferences.slice(0, 2).map(reference =>
      expect.objectContaining({ responseReference: providerEvalDigest(responseReference), requestReferenceDigest: providerEvalDigest(reference) })));
    for (const reference of [responseReference, ...requestReferences]) expect(JSON.stringify(run)).not.toContain(reference);

    const receipt = (evidenceReference: string) => reconcileProviderEvalAttempt(plan, state.records, { attemptId: caseDispatch.attemptId,
      evidenceReference, billedModel: "gpt-6-luna", usage: good.usage, at });
    expect(() => receipt(requestReferences[0])).toThrow(/another attempt/);
    expect(() => receipt(responseReference)).toThrow(/another attempt/);
    await state.append(receipt(requestReferences[1]));
    const resumed = await executeProviderEval(options);
    expect(resumed).toMatchObject({ dispatchedRequests: 2, knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0",
      bindingBlockers: expect.arrayContaining(["qualification-capability-response-unverified", "provider-response-reference-reused"]) });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
  it("holds repeated direct usage with the same request header and no body identity", async () => {
    const replayAt = "2026-10-25T12:00:00.000002Z";
    const sharedRequest = "req_synthetic-header-only";
    const response = (profileModel: string, payload: unknown, reference = sharedRequest, id?: string) => new Response(JSON.stringify({
      id, model: profileModel, status: "completed", output_text: JSON.stringify(payload), usage: { input_tokens: 100, output_tokens: 100 },
    }), { headers: { "x-request-id": reference } });
    const state = setup();
    let clock = at;
    const fetchFn = vi.fn<typeof fetch>().mockImplementationOnce(async () => response("gpt-6-luna", good.payload))
      .mockImplementation(async () => { clock = replayAt; return response("gpt-6-luna", validCasePayload); });
    const transport = createLiveProviderEvalTransport({ profileIds: state.plan.profileIds, apiKeys: { openai: "synthetic" }, fetchFn });
    const run = await executeProviderEval({ ...state, now: () => clock, transport });
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const caseDispatch = state.records.find(record => record.type === "dispatch" && record.kind === "case");
    if (caseDispatch?.type !== "dispatch") throw new Error("Missing synthetic case dispatch.");
    expect(run).toMatchObject({ stoppedReason: "unknown-usage", dispatchedRequests: 2, knownProviderCostUsd: "0.00006",
      unknownMaximumUsd: caseDispatch.maximumUsd, bindingBlockers: ["provider-response-reference-reused"] });
    expect(run.template.entries[0]).toMatchObject({ attempts: [{ usage: null, requestReferenceDigest: providerEvalDigest(sharedRequest) }] });

    // Independent exports can each contain a directly priced result before their references are compared.
    const archive = setup();
    const archiveFetch = vi.fn<typeof fetch>().mockImplementationOnce(async () => response("gpt-6-luna", good.payload, "req_synthetic-distinct", sharedRequest))
      .mockImplementation(async () => response("gpt-6-luna", validCasePayload));
    const archiveTransport = createLiveProviderEvalTransport({ profileIds: archive.plan.profileIds, apiKeys: { openai: "synthetic" }, fetchFn: archiveFetch });
    const archived = await executeProviderEval({ ...archive, transport: archiveTransport, now: () => replayAt,
      approval: { ...archive.approval, maximumRequests: 2 } });
    expect(archived).toMatchObject({ dispatchedRequests: 2, knownProviderCostUsd: "0.00012", unknownMaximumUsd: "0" });

    const otherProbe = capabilitySetup(["sol-high", "gemini-flash-high"]);
    const otherTransport = createLiveProviderEvalTransport({ profileIds: otherProbe.plan.profileIds, apiKeys: { openai: "synthetic", google: "synthetic" },
      fetchFn: async url => String(url).includes("openai.com") ? response("gpt-6.1-sol", good.payload) : new Response(JSON.stringify({
        modelVersion: "gemini-3.8-flash", candidates: [{ finishReason: "STOP", content: { parts: [{ text: '{"probe":"ok"}' }] } }],
        usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 100 },
      }), { headers: { "x-request-id": sharedRequest } }) });
    const other = await executeProviderEval({ ...otherProbe, transport: otherTransport, now: () => replayAt });
    expect(other).toMatchObject({ dispatchedRequests: 2, knownProviderCostUsd: "0.00165", unknownMaximumUsd: "0" });
    const merged = { ...run.template, entries: archived.template.entries,
      availability: [...run.template.availability ?? [], ...other.template.availability ?? []],
      capabilityAccounting: [...run.template.capabilityAccounting ?? [], ...other.template.capabilityAccounting ?? []] };
    const report = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(merged, undefined, cutoff);
    const before = report("2026-10-25T12:00:00.000001Z");
    expect(before.capabilityAccounting).toEqual([expect.objectContaining({ profileId: "luna-high", providerCostUsd: "0.00006", unknownMaximumUsd: "0" })]);
    const after = report(replayAt);
    expect(after.capabilityAccounting?.[0]).toMatchObject({ profileId: "luna-high", providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
    expect(after.capabilityAccounting?.[1]).toMatchObject({ profileId: "sol-high", providerCostUsd: null, unknownMaximumUsd: "0.033792" });
    expect(after.capabilityAccounting?.[2]).toMatchObject({ profileId: "gemini-flash-high", providerCostUsd: "0.00045", unknownMaximumUsd: "0" });
    expect(after.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction"))
      .toMatchObject({ providerCostUsd: null, assumedProviderCostUsd: "0.00006", blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });
  });
  it("reads and reconciles unchanged legacy contracts while refusing legacy qualification execution", async () => {
    const versions = [LEGACY_PROVIDER_EVAL_CONTRACT, PROVIDER_EVAL_CONTRACT_V3] as const;
    expect(versions.map(providerEvalDigest)).toEqual([
      "93d40bc9d3a2410e8e1f27eccd30d323a64127f6a48823e3ee282b81187684cb",
      "572424de5eec537ded902d8da753918d6d0d6dc545106e171a05efd2fb028b59",
    ]);
    const reviewedFixtures = taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
      status: "reviewed" as const, reviewer: "test-only-fixture-reviewer", reviewedAt: at } }));
    for (const { version } of versions) {
      const state = setup();
      const executionContract = providerEvalExecutionContract(state.plan.profileIds, version);
      const legacyContract = { executionContract, executionDigest: providerEvalDigest(executionContract) };
      const plan = { ...state.plan, ...legacyContract };
      const requestReference = "req_synthetic-legacy-timeout";
      const fetchFn = vi.fn<typeof fetch>(async () => new Response(null, { status: 503, headers: { "x-request-id": requestReference } }));
      const transport = createLiveProviderEvalTransport({ profileIds: plan.profileIds, apiKeys: { openai: "synthetic" }, fetchFn });
      const approval = { ...state.approval, planDigest: providerEvalDigest(plan) };
      expect(await executeProviderEval({ ...state, plan, approval, transport })).toMatchObject({ stoppedReason: "unknown-usage" });
      const headers = new Headers(fetchFn.mock.calls[0]?.[1]?.headers);
      expect(headers.has("X-Client-Request-Id")).toBe(version === PROVIDER_EVAL_CONTRACT_V3.version);
      expect(state.records.at(-1)).toMatchObject({ responseReference: providerEvalDigest(requestReference) });
      expect(state.records.at(-1)).not.toHaveProperty("requestReferenceDigest");
      const receipt = reconcileProviderEvalAttempt(plan, state.records, { attemptId: "luna-high:capability:0", evidenceReference: requestReference,
        billedModel: "gpt-6-luna", usage: good.usage, at });
      expect(summarizeProviderEvalJournal(plan, [...state.records, receipt])).toMatchObject({ knownProviderCostUsd: "0.00006", unknownMaximumUsd: "0" });

      const qualification = { ...createProviderEvalPlan({ ...plan, purpose: "qualification", fixtureIds: undefined }, reviewedFixtures), ...legacyContract };
      expect(validatePlan(qualification)).toEqual(qualification);
      expect(summarizeProviderEvalJournal(qualification, []).template.entries).toEqual([]);
      await expect(executeProviderEval({ ...state, plan: qualification, records: [], reviewedFixtures, transport }))
        .rejects.toThrow(/new approved plan with canonical provider response identity/);
      expect(fetchFn).toHaveBeenCalledOnce();
    }
  });
  it("preserves earlier case and probe receipts when a later request alias collides", async () => {
    const receiptReference = "req_synthetic-receipt";
    const receiptAt = "2026-10-25T12:00:00.100Z";
    const replayAt = "2026-10-25T12:00:00.200Z";
    const correctionAt = "2026-10-25T12:00:00.300Z";
    for (const kind of ["case", "capability"] as const) {
      const state = kind === "case" ? setup() : capabilitySetup(["luna-high", "sol-high"]);
      let clock = at;
      const transport = vi.fn(async ({ kind: requestKind, profile }: ProviderEvalRequest) => {
        if (kind === "case" && requestKind === "capability") return { ...good, responseReference: "resp_synthetic-probe" };
        if (clock === at) return { ...good, status: "failed" as const, usage: null, reportedModel: null, payload: null };
        return { ...good, reportedModel: profile.model, responseReference: "resp_synthetic-later", requestReference: receiptReference,
          payload: requestKind === "case" ? validCasePayload : good.payload };
      });
      const options = { ...state, transport, now: () => clock };
      expect(await executeProviderEval(options)).toMatchObject({ stoppedReason: "unknown-usage" });
      const dispatch = state.records.find(record => record.type === "dispatch" && record.kind === kind);
      if (dispatch?.type !== "dispatch") throw new Error("Missing synthetic provider dispatch.");
      clock = receiptAt;
      await state.append(reconcileProviderEvalAttempt(state.plan, state.records, { attemptId: dispatch.attemptId,
        evidenceReference: receiptReference, billedModel: "gpt-6-luna", usage: good.usage, at: receiptAt }));
      const prefix = summarizeProviderEvalJournal(state.plan, state.records);

      clock = replayAt;
      const resumed = await executeProviderEval(options);
      expect(resumed).toMatchObject({ stoppedReason: "unknown-usage", unknownMaximumUsd: dispatch.maximumUsd,
        bindingBlockers: ["reconciliation-evidence-reference-reused"] });
      const report = (template: typeof resumed.template, cutoff: string) => summarizeProviderModelLiveEvalTemplate(template, undefined, cutoff);
      const before = report(resumed.template, receiptAt);
      const earlier = report(prefix.template, receiptAt);
      const atReplay = report(resumed.template, replayAt);
      await state.append(reconcileProviderEvalAttempt(state.plan, state.records, { attemptId: dispatch.attemptId,
        evidenceReference: "synthetic-corrected-receipt", supersedesEvidenceReference: receiptReference,
        billedModel: "gpt-6-luna", usage: { inputTokens: 200, outputTokens: 200 }, at: correctionAt }));
      const corrected = summarizeProviderEvalJournal(state.plan, state.records);
      expect(corrected.unknownMaximumUsd).toBe("0");
      expect(report(corrected.template, receiptAt)).toEqual(earlier);
      expect(report(corrected.template, replayAt)).toEqual(atReplay);
      const atCorrection = report(corrected.template, correctionAt);
      if (kind === "case") {
        const candidate = (summary: typeof before) => summary.groups
          .find(group => group.profileId === "luna-high" && group.task === "income-extraction");
        expect(candidate(before)).toEqual(candidate(earlier));
        expect(candidate(before)).toMatchObject({ providerCostUsd: "0.00006", assumedProviderCostUsd: "0" });
        expect(candidate(atReplay)).toMatchObject({ providerCostUsd: null, knownProviderCostUsd: "0.00006", assumedProviderCostUsd: "0.00006",
          blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });
        expect(candidate(atCorrection)).toMatchObject({ providerCostUsd: "0.00018", assumedProviderCostUsd: "0" });
      } else {
        expect(before.capabilityAccounting?.[0]).toEqual(earlier.capabilityAccounting?.[0]);
        expect(before.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
        expect(atReplay.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: dispatch.maximumUsd });
        expect(atCorrection.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00012", unknownMaximumUsd: "0" });
      }
    }
  });
  it("requires a uniquely owned, dated probe when resuming qualification", async () => {
    const reviewedFixtures = taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
      status: "reviewed" as const, reviewer: "test-only-fixture-reviewer", reviewedAt: at } }));
    for (const secondProfileId of ["sol-high", "gemini-flash-high"]) {
      const state = setup();
      const secondProfile = providerModelCandidates.find(profile => profile.id === secondProfileId);
      if (!secondProfile) throw new Error("Missing synthetic comparison profile.");
      const plan = createProviderEvalPlan({ ...state.plan, purpose: "qualification", fixtureIds: undefined,
        profileIds: ["luna-high", secondProfileId] }, reviewedFixtures);
      let clock = at;
      const options = { ...state, plan, reviewedFixtures, now: () => clock,
        approval: { ...state.approval, planDigest: providerEvalDigest(plan), maximumRequests: 3 } };
      const initial = await executeProviderEval({ ...options, transport: async ({ profile }) => {
        if (profile.id === secondProfile.id) clock = "2026-10-25T12:00:00.000002Z";
        return { ...good, status: "failed", reportedModel: profile.model, responseReference: "synthetic-shared-reference",
          usage: profile.id === "luna-high" ? good.usage : null };
      } });
      expect(initial).toMatchObject({ stoppedReason: "unknown-usage", dispatchedRequests: 2, knownProviderCostUsd: "0.00006" });
      await state.append(reconcileProviderEvalAttempt(plan, state.records, { attemptId: `${secondProfile.id}:capability:0`,
        evidenceReference: "synthetic-distinct-billing-receipt", billedModel: secondProfile.model, usage: good.usage, at: clock }));

      // Replay a recorded passing result with the same response reference as the other, settled attempt.
      const firstProbe = state.records.find(record => record.type === "result" && record.attemptId === "luna-high:capability:0");
      if (firstProbe?.type !== "result") throw new Error("Missing synthetic probe result.");
      firstProbe.status = "completed";
      firstProbe.capabilityPassed = true;
      const transport = vi.fn(async ({ attemptId }: ProviderEvalRequest) => ({ ...good,
        responseReference: `test:${attemptId}`, payload: validCasePayload }));

      if (secondProfile.provider === "google") {
        delete firstProbe.observedAt;
        const undated = await executeProviderEval({ ...options, transport });
        expect(undated).toMatchObject({ dispatchedRequests: 2, unknownMaximumUsd: "0",
          bindingBlockers: ["qualification-capability-response-unverified"] });
        expect(transport).not.toHaveBeenCalled();
        firstProbe.observedAt = at;
      }

      const resumed = await executeProviderEval({ ...options, transport });
      expect(resumed.unknownMaximumUsd).toBe("0");
      const reportAt = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(resumed.template, undefined, cutoff);
      const beforeReplay = reportAt("2026-10-25T12:00:00.000001Z");
      expect(beforeReplay.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.00006", unknownMaximumUsd: "0" });
      const candidate = (report: typeof beforeReplay) => report.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");
      const capabilityBlocker = "account-capability-unverified-or-unavailable";
      expect(candidate(beforeReplay)?.blockers).not.toContain(capabilityBlocker);
      if (secondProfile.provider === "openai") {
        expect(resumed.bindingBlockers).toContain("qualification-capability-response-unverified");
        expect(candidate(reportAt(clock))?.blockers).toContain(capabilityBlocker);
        expect(transport).not.toHaveBeenCalled();
      } else {
        expect(resumed.bindingBlockers).not.toContain("qualification-capability-response-unverified");
        expect(candidate(reportAt(clock))?.blockers).not.toContain(capabilityBlocker);
        expect(transport.mock.calls.map(([request]) => request.kind)).toEqual(["case"]);
      }
    }
  });
  it("stops a new deterministic preflight dated before its predecessor", async () => {
    const reviewedFixtures = taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
      status: "reviewed" as const, reviewer: "test-only-fixture-reviewer", reviewedAt: at } }));
    const state = setup();
    const plan = createProviderEvalPlan({ ...state.plan, purpose: "qualification", fixtureIds: undefined }, reviewedFixtures);
    const preflightAt = "2026-10-25T12:00:00.000002Z";
    let clock = preflightAt;
    const transport = vi.fn(async (request: ProviderEvalRequest) => ({ ...good, responseReference: `test:${request.attemptId}` }));
    const options = { ...state, plan, reviewedFixtures, transport, now: () => clock,
      approval: { ...state.approval, planDigest: providerEvalDigest(plan), maximumRequests: 2 } };
    const stopped = await executeProviderEval({ ...options, append: async record => {
      await state.append(record);
      if (record.type === "preflight") clock = "2026-10-25T12:00:00.000001Z";
    } });
    expect(stopped).toMatchObject({ stoppedReason: "clock-regressed", dispatchedRequests: 0, knownProviderCostUsd: "0", unknownMaximumUsd: "0" });
    expect(stopped.template.preflightEntries).toHaveLength(1);
    expect(stopped.template.preflightEntries?.[0]?.at).toBe(preflightAt);
    expect(transport).not.toHaveBeenCalled();

    clock = preflightAt;
    const resumed = await executeProviderEval(options);
    expect(resumed).toMatchObject({ stoppedReason: "request-limit", dispatchedRequests: 2 });
    expect(resumed.template.preflightEntries?.[1]?.at).toBe(preflightAt);
  });
  it("rejects qualification review after plan creation even with a matching approval digest", async () => {
    const reviewed = taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
      status: "reviewed" as const, reviewer: "synthetic-independent-reviewer", reviewedAt: at } }));
    const input = { runId: "qualification-review-by-cutoff", purpose: "qualification" as const, profileIds: ["luna-high"],
      maximumProviderUsd: "1", maximumRequests: 1000, createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" };
    const pastPlan = createProviderEvalPlan(input, reviewed);
    const later = "2026-10-25T12:05:00.000Z";
    const reviewedLater = reviewed.map(fixture => ({ ...fixture, review: { ...fixture.review, reviewedAt: later } }));
    expect(() => createProviderEvalPlan(input, reviewedLater)).toThrow(/independent human review/i);

    const plan = { ...pastPlan, reviewedCorpusDigest: providerEvalDigest(reviewedLater) };
    const transport = vi.fn(async () => good);
    const state = setup();
    await expect(executeProviderEval({ ...state, plan, approval: { ...state.approval, planDigest: providerEvalDigest(plan),
      maximumRequests: 1, maximumProviderUsd: "1" }, reviewedFixtures: reviewedLater, transport, now: () => later,
    })).rejects.toThrow(/independent human review/i);
    expect(transport).not.toHaveBeenCalled();
    expect(state.records).toEqual([]);
  });
  it("rejects same-ID model and request policy changes after planning", () => {
    const { plan } = setup(); const selected = providerModelCandidates.find(item => item.id === "luna-high");
    if (!selected) throw new Error("Missing profile.");
    expect(Object.isFrozen(providerModelCandidates)).toBe(true);
    expect(Object.isFrozen(selected)).toBe(true);
    expect(() => Object.assign(selected, { model: "gpt-6.1-sol" })).toThrow(TypeError);
    const executionContract = structuredClone(plan.executionContract) as { profiles: { model: string }[] };
    executionContract.profiles[0].model = "gpt-6.1-sol";
    expect(() => validatePlan({ ...plan, executionContract, executionDigest: providerEvalDigest(executionContract) })).toThrow(/policy|contract|stale/i);
    const timeoutMs = PROVIDER_EVAL_CONTRACT.capability.timeoutMs;
    try { Object.assign(PROVIDER_EVAL_CONTRACT.capability, { timeoutMs: 31000 }); expect(() => validatePlan(plan)).toThrow(/policy|contract|stale/i); }
    finally { Object.assign(PROVIDER_EVAL_CONTRACT.capability, { timeoutMs }); }
    // The frozen registry cannot be mutated in a process; a changed saved digest
    // represents a configuration update and must reject too.
    expect(() => validatePlan({ ...plan, executionDigest: "old-timeout-or-output-budget" })).toThrow();
    expect(AI_TASKS["income-extraction"].maxOutputTokens).toBe(8192);
  });
});

it("preserves historical Gemini W-2 requests and uses a compact generation schema for new plans", async () => {
  const id = "baseline-gemini-3-flash-preview";
  const state = setup();
  for (const version of ["provider-eval-request/4", "provider-eval-request/5"] as const) {
    const executionContract = providerEvalExecutionContract([id], version);
    const plan = { ...state.plan, profileIds: [id], executionContract, executionDigest: providerEvalDigest(executionContract) };
    const approval = { ...state.approval, planDigest: providerEvalDigest(plan) };
    const records: EvalJournalRecord[] = [];
    const transport = vi.fn<ProviderEvalTransport>(async request => ({
      ...good, reportedModel: "gemini-3-flash-preview",
      responseReference: `synthetic-${request.attemptId}`, payload: request.kind === "capability" ? { probe: "ok" } : validCasePayload,
    }));
    await executeProviderEval({ ...state, plan, approval, records, append: async r => { records.push(r); }, transport });
    const request = transport.mock.calls.find(([req]) => req.kind === "case")?.[0];
    if (!request) throw new Error("Expected a synthetic W-2 request");
    if (version === "provider-eval-request/5") expect(executionContract).toHaveProperty("googleIncomeGenerationSchema", request.jsonSchema);
    else expect(executionContract).not.toHaveProperty("googleIncomeGenerationSchema");
    const json = JSON.stringify(request.jsonSchema);
    expect(json.includes('"maxItems":150')).toBe(version === "provider-eval-request/4");
    expect(json.includes('"pattern":')).toBe(version === "provider-eval-request/4");
    expect(json).toContain('"additionalProperties":false');
    expect(json).toContain('"suggestions"');
  }
});
