import { geminiGenerationSchema } from "../../packages/engine/src/ai-gemini-generation-schema";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { ExactAiCost as Money } from "../../packages/engine/src/ai-cost-arithmetic";
import { AI_PRICES, calculateAiCost, getAiPrice, maximumAiRequestCost, type AiTokenUsage } from "../../packages/engine/src/ai-pricing";
import { AI_TASKS, type AiTask } from "../../packages/engine/src/ai-task-registry";
import { AI_PROVIDER_DOCUMENTATION, publicModelLifecycle } from "../../packages/engine/src/ai-provider-documentation";
import { summarizeProviderModelLiveEvalTemplate, timestampAtOrBefore,
  type ProviderModelLiveEvalTemplate } from "../../packages/engine/src/provider-model-eval";
import { taxProviderModelEvalFixtures, type ProviderEvalFixture } from "../../packages/engine/src/provider-eval-fixtures";
import { evaluationRequestContent, providerEvalBindingManifest, validateProviderEvalOutput, prepareProviderEvalCase, PROVIDER_EVAL_BINDING_VERSION } from "./provider-eval-bindings";
import { AI_APPLICATION_INSTRUCTIONS, applicationSchemaForTask } from "../../packages/engine/src/ai-application-bindings";
import { LEGACY_PROVIDER_EVAL_CONTRACT, PROVIDER_EVAL_CONTRACT_V3, PROVIDER_EVAL_CONTRACT_V4, PROVIDER_EVAL_CONTRACT, providerEvalClientTrace } from "./provider-eval-contract";
import { getProviderEvalCatalog, matchesProviderEvalModel, PROVIDER_EVAL_CURRENT_PRICES, PROVIDER_EVAL_TERRA_CATALOG, providerEvalDigest, providerEvalCorpusDigest, providerEvalFixtureDigest,
  type ProviderEvalCatalog, type ProviderEvalProfile } from "../../packages/engine/src/provider-eval-provenance";
export { providerEvalDigest } from "../../packages/engine/src/provider-eval-provenance";
const instant = z.iso.datetime();
const reconciliationInstant = z.iso.datetime({ offset: true });
const usd = z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/).refine(value => new Money(value).isFinite() && new Money(value).lte("10000"));
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const referenceDigestPattern = /^[a-f0-9]{64}$/u;
export const evalHttpStatusSchema = z.number().int().min(100).max(599);
export const evalUsageSchema = z.strictObject({ inputTokens: count, outputTokens: count, cachedInputTokens: count.optional(),
  cacheWrite30mTokens: count.optional(), cacheWrite12hTokens: count.optional(), cachedTokenHours: z.string().optional(), regionalProcessing: z.boolean().optional() });
const planSchema = z.strictObject({ version: z.literal(1), runId: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/),
  purpose: z.enum(["capability", "smoke", "qualification"]), profileIds: z.array(z.string()).min(1).max(6),
  fixtureIds: z.array(z.string()).max(300), repeats: z.literal(3), maximumProviderUsd: usd,
  maximumRequests: z.number().int().min(1).max(10000), createdAt: instant, expiresAt: instant,
  corpusDigest: z.string(), bindingDigest: z.string(), pricingDigest: z.string(), reviewedCorpusDigest: z.string().nullable(),
  executionContract: z.json(), executionDigest: z.string(), catalogVersion: z.literal(PROVIDER_EVAL_TERRA_CATALOG).optional() });
export type ProviderEvalPlan = z.infer<typeof planSchema>;
const approvalSchema = z.strictObject({ version: z.literal(1), planDigest: z.string(),
  authorizedBy: z.string().trim().min(1).max(200), authorizationReference: z.string().trim().min(1).max(500),
  approvedAt: instant, expiresAt: instant, maximumProviderUsd: usd, maximumRequests: z.number().int().positive(),
  accountReference: z.string().trim().min(1).max(200), syntheticOnly: z.literal(true) });
export type ProviderEvalApproval = z.infer<typeof approvalSchema>;
export type EvalProfile = ProviderEvalProfile;
export interface ProviderEvalRequest {
  attemptId: string; kind: "capability" | "case"; profile: EvalProfile;
  clientRequestId?: string;
  canonicalResponseIdentity?: true;
  task: AiTask | null; content: unknown; jsonSchema: Record<string, unknown>;
  maxInputTokens: number; maxOutputTokens: number; timeoutMs: number;
}
export interface ProviderEvalTransportResult {
  status: "completed" | "unavailable" | "failed" | "incomplete";
  httpStatus?: number;
  usage: AiTokenUsage | null; elapsedMs: number; reportedModel: string | null;
  responseReference: string | null; requestReference?: string | null; payload: unknown;
}
export type ProviderEvalTransport = (request: ProviderEvalRequest, signal?: AbortSignal) => Promise<ProviderEvalTransportResult>;
type Evaluation = ReturnType<typeof validateProviderEvalOutput>;
const beforeSendStop = z.enum(["cancelled", "approval-window-closed", "clock-regressed", "model-shutdown", "capability-expired", "price-changed"]);
const notSentReason = z.templateLiteral([beforeSendStop, "-before-send"]);
const geminiBillingReference = "https://aistudio.google.com/docs/billing#am-i-charged-for-failed-requests";
const geminiBillingVerifiedFrom = "2026-12-01T00:00:00.000Z";
const legacyGemini402Policy = "gemini-api-unary-http-402-no-token-charge/1";
const geminiHttpRefusalPolicy = "gemini-api-unary-http-error-no-token-charge/1";
const geminiRefusalStatus = z.number().int().min(400).max(599);
const geminiDispositionFields = {
  type: z.literal("policy-nonbillable"), attemptId: z.string(), attemptDigest: z.string().regex(referenceDigestPattern),
  reference: z.literal(geminiBillingReference),
  provider: z.literal("google"), model: z.string(), method: z.literal("POST"), requestUrl: z.url(),
  observedAt: instant, at: reconciliationInstant, tokenChargeUsd: z.literal("0"),
};
const geminiPolicyDispositionSchema = z.discriminatedUnion("policy", [
  z.strictObject({ ...geminiDispositionFields, policy: z.literal(legacyGemini402Policy) }),
  z.strictObject({ ...geminiDispositionFields, policy: z.literal(geminiHttpRefusalPolicy), httpStatus: geminiRefusalStatus }),
]);
type GeminiPolicyDisposition = z.infer<typeof geminiPolicyDispositionSchema>;
export type EvalJournalRecord =
  | { type: "start"; planDigest: string; approvalDigest: string }
  | { type: "preflight"; profileId: string; fixtureId: string; repeat: number; reason: "missing-verified-context" | "invalid-verified-context" | "cancelled"; at: string }
  | { type: "dispatch"; attemptId: string; kind: "capability" | "case"; profileId: string; fixtureId: string | null; repeat: number; startedAt: string; maximumUsd: string; clientRequestId?: string }
  | { type: "result"; attemptId: string; status: ProviderEvalTransportResult["status"]; httpStatus?: number; usage: AiTokenUsage | null;
      elapsedMs: number; observedAt?: string | null; reportedModel: string | null; responseReference: string | null;
      requestReferenceDigest?: string; capabilityPassed: boolean; evaluation: Evaluation | null }
  | { type: "not-sent"; attemptId: string; reason: z.infer<typeof notSentReason> }
  | GeminiPolicyDisposition
  | { type: "reconcile"; attemptId: string; evidenceReference: string; billedModel?: string; usage: AiTokenUsage; at: string }
  | { type: "reconcile-correction"; attemptId: string; evidenceReference: string; billedModel: string; usage: AiTokenUsage; at: string; supersedesEvidenceDigest: string };
type Reconciliation = Extract<EvalJournalRecord, { type: "reconcile" | "reconcile-correction" }>;
type ReconciliationCorrection = Extract<Reconciliation, { type: "reconcile-correction" }>;
type Dispatch = Extract<EvalJournalRecord, { type: "dispatch" }>;
function profile(id: string, catalog: ProviderEvalCatalog): EvalProfile {
  const item = catalog.profiles.find(item => item.id === id);
  if (!item) throw new Error("Unknown evaluation profile.");
  return item;
}
function cannotDispatchProfile(item: EvalProfile, at: string, catalog: ProviderEvalCatalog) {
  return publicModelLifecycle(item.model, at, catalog.publicProviderFacts).status === "shutdown"
    || (AI_PROVIDER_DOCUMENTATION.some(fact => fact.model === item.model)
      && publicModelLifecycle(item.model, at).status === "shutdown");
}
const executionRequests = {
  [LEGACY_PROVIDER_EVAL_CONTRACT.version]: LEGACY_PROVIDER_EVAL_CONTRACT,
  [PROVIDER_EVAL_CONTRACT_V3.version]: PROVIDER_EVAL_CONTRACT_V3,
  [PROVIDER_EVAL_CONTRACT_V4.version]: PROVIDER_EVAL_CONTRACT_V4,
  [PROVIDER_EVAL_CONTRACT.version]: PROVIDER_EVAL_CONTRACT,
};
type RequestVersion = keyof typeof executionRequests;

export function providerEvalExecutionContract(
  profileIds: readonly string[],
  version: RequestVersion = PROVIDER_EVAL_CONTRACT.version,
  catalogVersion?: string,
) {
  const request = executionRequests[version];
  const catalog = getProviderEvalCatalog(catalogVersion);
  const profiles = profileIds.map(id => ({ ...profile(id, catalog) }));
  return z.json().parse({ profiles, taskPolicies: AI_TASKS,
    request, ...(version === PROVIDER_EVAL_CONTRACT.version && profiles.some(item => item.provider === "google")
      ? { googleIncomeGenerationSchema: geminiGenerationSchema("income-extraction", z.toJSONSchema(applicationSchemaForTask("income-extraction"))) } : {}),
    modelIdentities: catalog.modelIdentities, publicProviderFacts: catalog.publicProviderFacts, applicationInstructions: AI_APPLICATION_INSTRUCTIONS,
    responseSchemas: providerEvalBindingManifest, ...(catalogVersion === undefined ? {} : { catalogVersion }) });
}

function requestVersion(plan: ProviderEvalPlan): RequestVersion | undefined {
  const parsed = z.object({ request: z.object({
    version: z.enum([LEGACY_PROVIDER_EVAL_CONTRACT.version, PROVIDER_EVAL_CONTRACT_V3.version, PROVIDER_EVAL_CONTRACT_V4.version, PROVIDER_EVAL_CONTRACT.version]),
  }) }).safeParse(plan.executionContract);
  return parsed.success ? parsed.data.request.version : undefined;
}

function hasCanonicalResponseIdentity(version: RequestVersion | undefined) {
  return version === PROVIDER_EVAL_CONTRACT_V4.version || version === PROVIDER_EVAL_CONTRACT.version;
}

function requiresClientTrace(version: RequestVersion | undefined, item: EvalProfile) {
  return version !== undefined && version !== LEGACY_PROVIDER_EVAL_CONTRACT.version && item.provider === "openai";
}
function assertReviewed(fixtures: ProviderEvalFixture[], planCreatedAt: string) {
  const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [], availability: [] }, fixtures, planCreatedAt);
  if (summary.independentlyReviewedCases !== taxProviderModelEvalFixtures.length || summary.independentlyReviewedCases < 200) {
    throw new Error("Qualification execution requires real independent human review of the full frozen corpus.");
  }
}
export function createProviderEvalPlan(input: {
  runId: string; purpose: ProviderEvalPlan["purpose"]; profileIds: string[]; fixtureIds?: string[];
  maximumProviderUsd: string; maximumRequests: number; createdAt: string; expiresAt: string; catalogVersion?: string;
}, reviewedFixtures?: ProviderEvalFixture[]): ProviderEvalPlan {
  if (input.purpose === "qualification") {
    if (!reviewedFixtures) throw new Error("Qualification execution requires a reviewed corpus.");
    assertReviewed(reviewedFixtures, input.createdAt);
  }
  const { catalogVersion, ...options } = input;
  const catalog = getProviderEvalCatalog(catalogVersion);
  const executionContract = providerEvalExecutionContract(input.profileIds, undefined, catalogVersion);
  const plan = planSchema.parse({ ...options, version: 1, repeats: 3,
    fixtureIds: input.purpose === "capability" ? [] : input.fixtureIds ?? taxProviderModelEvalFixtures
      .filter(item => input.purpose === "qualification" || item.split === "development").map(item => item.id),
    corpusDigest: providerEvalCorpusDigest(), bindingDigest: providerEvalDigest(providerEvalBindingManifest), pricingDigest: providerEvalDigest(catalog.prices),
    reviewedCorpusDigest: reviewedFixtures ? providerEvalDigest(reviewedFixtures) : null,
    executionContract, executionDigest: providerEvalDigest(executionContract), ...(catalogVersion === undefined ? {} : { catalogVersion }) });
  validatePlan(plan);
  return plan;
}
export function countPlannedProviderEvalRequests(plan: Pick<ProviderEvalPlan, "purpose" | "profileIds" | "fixtureIds" | "repeats">) {
  if (plan.purpose === "capability") return plan.profileIds.length;
  const providerCases = plan.fixtureIds.filter(id => {
    const fixture = taxProviderModelEvalFixtures.find(item => item.id === id);
    if (!fixture) throw new Error("Plan contains an unknown case.");
    return prepareProviderEvalCase(fixture).kind === "provider";
  }).length;
  const requestsPerProfile = providerCases === 0 ? 0 : 1 + providerCases * plan.repeats;
  return plan.profileIds.length * requestsPerProfile;
}
export function validatePlan(value: unknown): ProviderEvalPlan {
  const plan = planSchema.parse(value);
  const catalog = getProviderEvalCatalog(plan.catalogVersion);
  if (plan.profileIds.some(id => publicModelLifecycle(profile(id, catalog).model, plan.createdAt, catalog.publicProviderFacts).status === "shutdown")) {
    throw new Error("Evaluation model shutdown prevents a new plan; no substitute is selected.");
  }
  if (new Set(plan.profileIds).size !== plan.profileIds.length || new Set(plan.fixtureIds).size !== plan.fixtureIds.length) throw new Error("Duplicate plan profiles or cases.");
  const version = requestVersion(plan);
  if (!version || (plan.catalogVersion !== undefined && version !== PROVIDER_EVAL_CONTRACT.version)
    || plan.executionDigest !== providerEvalDigest(plan.executionContract)
    || plan.executionDigest !== providerEvalDigest(providerEvalExecutionContract(plan.profileIds, version, plan.catalogVersion))) {
    throw new Error("Evaluation request policy, transport contract or catalog changed; create a new approved plan.");
  }
  if (plan.fixtureIds.some(id => !taxProviderModelEvalFixtures.some(item => item.id === id))) throw new Error("Plan contains an unknown case.");
  if (plan.purpose === "qualification" && plan.fixtureIds.length !== taxProviderModelEvalFixtures.length) throw new Error("Qualification requires every frozen case.");
  if (plan.purpose === "qualification" && providerEvalBindingManifest.some(binding => binding.normalizationStatus !== "bound")) throw new Error("Qualification requires complete actual application bindings.");
  if (plan.purpose === "smoke" && plan.fixtureIds.some(id => taxProviderModelEvalFixtures.find(item => item.id === id)?.split === "held-out")) throw new Error("Smoke runs cannot consume held-out cases; use a reviewed qualification plan.");
  if (plan.purpose !== "capability" && !plan.fixtureIds.length) throw new Error("Case execution requires named cases.");
  if (plan.purpose === "capability" && plan.fixtureIds.length) throw new Error("Capability plans cannot contain cases.");
  if (plan.corpusDigest !== providerEvalCorpusDigest() || plan.bindingDigest !== providerEvalDigest(providerEvalBindingManifest) || plan.pricingDigest !== providerEvalDigest(catalog.prices)) throw new Error("Evaluation plan is stale; corpus, bindings or prices changed.");
  if (timestampAtOrBefore(plan.expiresAt, plan.createdAt)
    || !timestampAtOrBefore(plan.expiresAt, plan.createdAt, 7 * 86400000)) {
    throw new Error("Evaluation plan must expire within seven days.");
  }
  return plan;
}
export function validateProviderEvalExecutionPlan(value: unknown): ProviderEvalPlan {
  const plan = validatePlan(value);
  if (plan.purpose === "qualification" && requestVersion(plan) !== PROVIDER_EVAL_CONTRACT.version) {
    throw new Error("Qualification requires a new approved plan with canonical provider response identity.");
  }
  return plan;
}
function withinPlanWindow(plan: ProviderEvalPlan, at: string): boolean {
  return timestampAtOrBefore(plan.createdAt, at) && !timestampAtOrBefore(plan.expiresAt, at);
}
function withinApprovalWindow(plan: ProviderEvalPlan, approval: ProviderEvalApproval, at: string): boolean {
  return withinPlanWindow(plan, at) && timestampAtOrBefore(approval.approvedAt, at) && !timestampAtOrBefore(approval.expiresAt, at);
}
function withinCapabilityWindow(capability: { checkedAt: string; observedAt?: string | null; expiresAt: string }, at: string): boolean {
  return capability.observedAt !== null && timestampAtOrBefore(capability.observedAt ?? capability.checkedAt, at)
    && !timestampAtOrBefore(capability.expiresAt, at);
}
function approved(plan: ProviderEvalPlan, value: unknown, at: string): ProviderEvalApproval {
  if (!instant.safeParse(at).success) throw new Error("Approval check requires a valid current timestamp.");
  const parsed = approvalSchema.safeParse(value);
  if (!parsed.success) throw new Error("Explicit, complete live-service approval is required.");
  const approval = parsed.data;
  if (approval.planDigest !== providerEvalDigest(plan) || new Money(approval.maximumProviderUsd).gt(plan.maximumProviderUsd)
    || approval.maximumRequests > plan.maximumRequests || !withinApprovalWindow(plan, approval, at)
    || !timestampAtOrBefore(approval.expiresAt, plan.expiresAt)) {
    throw new Error("Approval does not match the current plan, time or spend limits.");
  }
  return approval;
}
function requestFor(item: EvalProfile, fixture: ProviderEvalFixture | undefined, attemptId: string, version: RequestVersion | undefined): ProviderEvalRequest {
  const policy = fixture ? AI_TASKS[fixture.task] : null;
  const capability = PROVIDER_EVAL_CONTRACT.capability;
  const content = fixture ? evaluationRequestContent(fixture) : { instruction: capability.instruction, probe: "ok" };
  const applicationSchema = fixture ? z.toJSONSchema(applicationSchemaForTask(fixture.task)) : capability.jsonSchema;
  const jsonSchema = item.provider === "google" && version === PROVIDER_EVAL_CONTRACT.version
    ? geminiGenerationSchema(fixture?.task ?? null, applicationSchema) : applicationSchema;
  const maxInputTokens = policy?.maxInputTokens ?? capability.maxInputTokens;
  if (new TextEncoder().encode(JSON.stringify(content) + JSON.stringify(jsonSchema) + PROVIDER_EVAL_CONTRACT.safetyInstructions).byteLength
    + PROVIDER_EVAL_CONTRACT.framingTokenAllowance > maxInputTokens) throw new Error("Evaluation input exceeds conservative token bound.");
  return { attemptId, kind: fixture ? "case" : "capability", profile: item, task: fixture?.task ?? null,
    content, jsonSchema, maxInputTokens, maxOutputTokens: policy?.maxOutputTokens ?? capability.maxOutputTokens, timeoutMs: policy?.timeoutMs ?? capability.timeoutMs };
}
/** Bound every supported cache treatment and regional uplift, even though no cache writes are requested. */
export function maximumProviderAttemptUsd(request: ProviderEvalRequest, at: string, catalog = getProviderEvalCatalog()): string {
  return maximumAiRequestCost(request.profile.model, at, request.maxInputTokens, request.maxOutputTokens, catalog.prices).providerCostUsd;
}
function requireMatchingBilledModel(requestedModel: string, billedModel: string | undefined, catalog: ProviderEvalCatalog) {
  if (!matchesProviderEvalModel(requestedModel, billedModel, catalog)) throw new Error("Reconciliation evidence must name a billed model that matches the approved profile.");
}
export function normalizeProviderEvalReference(value: string | null | undefined) {
  return value?.trim() || null;
}
function verifiedReconciliationDigest(record: Reconciliation) {
  const reference = normalizeProviderEvalReference(record.evidenceReference);
  return record.billedModel === undefined || reference === null ? undefined : providerEvalDigest(reference);
}
function indexEvidenceAttempts(records: readonly EvalJournalRecord[], catalog: ProviderEvalCatalog, scope: EvalProfile["provider"] | "legacy-global",
  includeUnverified = false) {
  const scopedAttempts = new Set<string>();
  const attemptsByDigest = new Map<string, Set<string>>();
  for (const record of records) {
    if (record.type === "dispatch" && (scope === "legacy-global" || profile(record.profileId, catalog).provider === scope)) {
      scopedAttempts.add(record.attemptId);
    }
    if ((record.type !== "result" && record.type !== "reconcile" && record.type !== "reconcile-correction")
      || !scopedAttempts.has(record.attemptId)) continue;
    let digest = record.type === "result" ? record.responseReference : verifiedReconciliationDigest(record);
    if (includeUnverified && record.type === "reconcile" && record.billedModel === undefined) {
      const reference = normalizeProviderEvalReference(record.evidenceReference);
      if (reference !== null) digest = providerEvalDigest(reference);
    }
    const references = record.type === "result" ? [digest, record.requestReferenceDigest] : [digest];
    for (const reference of references) {
      if (!reference) continue;
      const attempts = attemptsByDigest.get(reference) ?? new Set<string>();
      attempts.add(record.attemptId);
      attemptsByDigest.set(reference, attempts);
    }
  }
  return attemptsByDigest;
}
function reusedDirectResponseAttempts(records: readonly EvalJournalRecord[], catalog: ProviderEvalCatalog) {
  const providerByAttempt = new Map<string, EvalProfile["provider"]>();
  const firstAttemptByIdentity = new Map<string, string>();
  const reused = new Set<string>();
  for (const record of records) {
    if (record.type === "dispatch") providerByAttempt.set(record.attemptId, profile(record.profileId, catalog).provider);
    if (record.type !== "result") continue;
    const provider = providerByAttempt.get(record.attemptId);
    if (!provider) continue;
    const references = [["response", record.responseReference], ["request", record.requestReferenceDigest]] as const;
    for (const [kind, digest] of references) {
      if (!digest) continue;
      const reference = `${provider}:${kind}:${digest}`;
      const firstAttempt = firstAttemptByIdentity.get(reference);
      if (firstAttempt === undefined) firstAttemptByIdentity.set(reference, record.attemptId);
      else if (firstAttempt !== record.attemptId) reused.add(record.attemptId);
    }
  }
  return reused;
}
function validateReconciliationCorrection(records: readonly EvalJournalRecord[], dispatch: Dispatch, correction: ReconciliationCorrection,
  mode: "append" | "replay", catalog: ProviderEvalCatalog) {
  if (records.some(record => record.type === "reconcile-correction" && record.attemptId === dispatch.attemptId)) {
    throw new Error("Only one correction may be appended for a reconciled attempt.");
  }
  const prior = records.find((record): record is Extract<Reconciliation, { type: "reconcile" }> => record.type === "reconcile"
    && record.attemptId === dispatch.attemptId && verifiedReconciliationDigest(record) === correction.supersedesEvidenceDigest);
  if (!prior) throw new Error("Correction must identify the prior model-bound receipt for this attempt.");
  const requestedProfile = profile(dispatch.profileId, catalog);
  requireMatchingBilledModel(requestedProfile.model, prior.billedModel, catalog);
  requireMatchingBilledModel(requestedProfile.model, correction.billedModel, catalog);
  const hasCollision = (scope: EvalProfile["provider"] | "legacy-global") =>
    (indexEvidenceAttempts(records, catalog, scope).get(correction.supersedesEvidenceDigest)?.size ?? 0) > 1;
  const collidedWithinProvider = hasCollision(requestedProfile.provider);
  const legacyCrossProvider = !collidedWithinProvider && mode === "replay" && hasCollision("legacy-global");
  if (!timestampAtOrBefore(dispatch.startedAt, prior.at) || (!collidedWithinProvider && !legacyCrossProvider)) {
    throw new Error("Correction requires a prior receipt blocked by a cross-attempt collision.");
  }
  if (!reconciliationInstant.safeParse(correction.at).success || !timestampAtOrBefore(prior.at, correction.at)) {
    throw new Error("Correction cannot be recorded before the prior receipt.");
  }
  const reference = normalizeProviderEvalReference(correction.evidenceReference);
  if (reference === null || indexEvidenceAttempts(records, catalog, legacyCrossProvider ? "legacy-global" : requestedProfile.provider, true)
    .has(providerEvalDigest(reference))) {
    throw new Error("Correction requires a new unused reference.");
  }
  const claim = (receipt: Reconciliation, referenceDigest: string) => ({ referenceDigest, recordedAt: receipt.at,
    claimedProviderCostUsd: calculateAiCost(requestedProfile.model, dispatch.startedAt, evalUsageSchema.parse(receipt.usage), catalog.prices).providerCostUsd });
  const originalClaim = claim(prior, correction.supersedesEvidenceDigest);
  const correctionClaim = claim(correction, providerEvalDigest(reference));
  return legacyCrossProvider ? { attemptId: dispatch.attemptId, original: originalClaim, correction: correctionClaim } : null;
}
type GeminiPolicyInput = { attemptId: string; reference: string; at: string };
function geminiPolicyDisposition(plan: ProviderEvalPlan, records: readonly EvalJournalRecord[], input: GeminiPolicyInput,
  policy: GeminiPolicyDisposition["policy"]): GeminiPolicyDisposition {
  const { attemptId, reference, at } = input;
  const catalog = getProviderEvalCatalog(plan.catalogVersion);
  const contract = PROVIDER_EVAL_CONTRACT;
  if (plan.purpose !== "smoke" || !hasCanonicalResponseIdentity(requestVersion(plan)) || reference !== geminiBillingReference ||
    !reconciliationInstant.safeParse(at).success || records[0]?.type !== "start" ||
    records[0].planDigest !== providerEvalDigest(plan)) {
    throw new Error("Gemini HTTP error policy requires the official billing reference and a current development smoke journal.");
  }
  const attempt = records.filter(item => "attemptId" in item && item.attemptId === attemptId);
  if (attempt.length > 2) throw new Error("Record a Gemini HTTP error policy disposition once and without conflicting evidence.");
  const [dispatch, result] = attempt;
  const httpStatus = result?.type === "result" ? geminiRefusalStatus.safeParse(result.httpStatus).data : undefined;
  const refusalStatus = httpStatus === 401 || httpStatus === 403 || httpStatus === 404 ? "unavailable" : "failed";
  if (dispatch?.type !== "dispatch" || result?.type !== "result" || httpStatus === undefined ||
    result.status !== refusalStatus || result.reportedModel !== null || result.usage !== null ||
    result.responseReference !== null || result.requestReferenceDigest !== undefined || result.capabilityPassed ||
    result.evaluation !== null || !result.observedAt || !withinPlanWindow(plan, result.observedAt) ||
    !timestampAtOrBefore(dispatch.startedAt, result.observedAt) || !timestampAtOrBefore(result.observedAt, at)) {
    throw new Error("Gemini HTTP error policy requires an observed HTTP 4xx or 5xx refusal without reported usage or receipts.");
  }
  if (policy === legacyGemini402Policy && (dispatch.kind !== "capability" || httpStatus !== 402)) {
    throw new Error("The Gemini 402 policy requires a capability response with HTTP 402.");
  }
  if (!timestampAtOrBefore(geminiBillingVerifiedFrom, result.observedAt)) {
    throw new Error("Gemini HTTP error policy evidence was verified December 1, 2026 UTC and cannot settle an earlier response.");
  }
  const requested = profile(dispatch.profileId, catalog);
  if (requested.provider !== "google" || records.some(record => {
    const time = journalEventAt(record);
    return time && !timestampAtOrBefore(time, at);
  })) throw new Error("Gemini HTTP error policy requires a Google request and a current journal timestamp.");
  const disposition = { type: "policy-nonbillable", attemptId,
    attemptDigest: providerEvalDigest({ dispatch: parseEvalJournalRecord(dispatch), result: parseEvalJournalRecord(result) }),
    reference, provider: requested.provider, model: requested.model,
    method: contract.method, requestUrl: `${contract.google.endpoint}${encodeURIComponent(requested.model)}${contract.google.methodSuffix}`,
    observedAt: result.observedAt, at, tokenChargeUsd: "0" } as const;
  return policy === legacyGemini402Policy ? { ...disposition, policy } : { ...disposition, policy, httpStatus };
}

/** Billing policy evidence is separate from provider-returned usage and receipts. */
export function recordGemini402PolicyDisposition(plan: ProviderEvalPlan, records: readonly EvalJournalRecord[],
  input: GeminiPolicyInput): GeminiPolicyDisposition {
  validatePlan(plan);
  validateProviderEvalJournal(plan, records);
  return geminiPolicyDisposition(plan, records, input, legacyGemini402Policy);
}

export function recordGeminiHttpRefusalPolicyDisposition(plan: ProviderEvalPlan, records: readonly EvalJournalRecord[],
  input: GeminiPolicyInput): GeminiPolicyDisposition {
  validatePlan(plan);
  validateProviderEvalJournal(plan, records);
  return geminiPolicyDisposition(plan, records, input, geminiHttpRefusalPolicy);
}

function providerEvalJournalState(plan: ProviderEvalPlan, records: readonly EvalJournalRecord[]) {
  validatePlan(plan);
  const catalog = getProviderEvalCatalog(plan.catalogVersion);
  const stamp = plan.catalogVersion === undefined ? {} : { catalogVersion: plan.catalogVersion };
  const canonicalResponseIdentity = hasCanonicalResponseIdentity(requestVersion(plan));
  const canonicalQualification = canonicalResponseIdentity && plan.purpose === "qualification";
  const responseIdentity = canonicalResponseIdentity ? { responseIdentity: "canonical-body" as const } : {};
  const planEvidence = {
    runPurpose: plan.purpose === "qualification" ? "qualification" as const : "smoke" as const,
    planDigest: providerEvalDigest(plan),
    corpusDigest: plan.corpusDigest,
    ...stamp,
    ...(plan.purpose === "qualification" && plan.reviewedCorpusDigest !== null ? { reviewedCorpusDigest: plan.reviewedCorpusDigest } : {}),
  };
  const capabilityAccounting: NonNullable<ProviderModelLiveEvalTemplate["capabilityAccounting"]> = [];
  const template: ProviderModelLiveEvalTemplate = { version: 2, ...stamp, entries: [], availability: [], capabilityAccounting, preflightEntries: records.flatMap(record => {
    if (record.type !== "preflight") return [];
    const fixture = taxProviderModelEvalFixtures.find(item => item.id === record.fixtureId);
    if (!fixture) throw new Error("Journal fixture is unknown.");
    return [{ profileId: record.profileId, fixtureId: record.fixtureId, repeat: record.repeat, reason: record.reason, at: record.at, ...planEvidence, fixtureDigest: providerEvalFixtureDigest(fixture), bindingVersion: PROVIDER_EVAL_BINDING_VERSION }];
  }) };
  const dispatches = records.filter((item): item is Dispatch => item.type === "dispatch");
  if (new Set(dispatches.map(item => item.attemptId)).size !== dispatches.length) throw new Error("Duplicate durable dispatch identity.");
  const notSent = new Set(records.flatMap(item => item.type === "not-sent" ? [item.attemptId] : []));
  const providers = new Set(dispatches.map(dispatch => profile(dispatch.profileId, catalog).provider));
  const evidenceByProvider = new Map([...providers].map(provider => [provider, indexEvidenceAttempts(records, catalog, provider)]));
  const reusedResponses = reusedDirectResponseAttempts(records, catalog);
  const corrections = new Map<string, ReconciliationCorrection>();
  const policyNonbillable = new Map<string, GeminiPolicyDisposition>();
  const disputedReconciliations = new Map<string, NonNullable<ReturnType<typeof validateReconciliationCorrection>>>();
  for (const [index, record] of records.entries()) {
    if (record.type === "policy-nonbillable") {
      const expected = geminiPolicyDisposition(plan, records.slice(0, index), record, record.policy);
      if (providerEvalDigest(parseEvalJournalRecord(record)) !== providerEvalDigest(parseEvalJournalRecord(expected)) ||
        records.slice(index + 1).some(item => "attemptId" in item && item.attemptId === record.attemptId)) {
        throw new Error("Gemini HTTP error policy evidence does not match its attempt or conflicts with a settlement.");
      }
      policyNonbillable.set(record.attemptId, record);
    }
    if (record.type !== "reconcile-correction") continue;
    const prefix = records.slice(0, index);
    const dispatch = prefix.find((item): item is Dispatch => item.type === "dispatch" && item.attemptId === record.attemptId);
    if (!dispatch) throw new Error("Journal correction has no prior dispatch.");
    const dispute = validateReconciliationCorrection(prefix, dispatch, record, "replay", catalog);
    if (dispute) disputedReconciliations.set(dispatch.attemptId, dispute);
    corrections.set(dispatch.attemptId, record);
  }
  let dispatchedRequests = 0;
  let known = new Money(0); let held = new Money(0); let legacyUnverified = new Money(0); let overrun = false;
  const bindingBlockers = new Set<string>();
  const verifiedQualificationProfiles = new Set<string>();
  for (const dispatch of dispatches) {
    if (!withinPlanWindow(plan, dispatch.startedAt)) throw new Error("Journal dispatch timestamp is outside the plan window.");
    const results = records.filter((item): item is Extract<EvalJournalRecord, { type: "result" }> => item.type === "result" && item.attemptId === dispatch.attemptId);
    const reconciliations = records.filter((item): item is Extract<EvalJournalRecord, { type: "reconcile" }> => item.type === "reconcile" && item.attemptId === dispatch.attemptId);
    const [result] = results;
    // Only a legacy result can omit its observation. A dispatch without a result is unobserved.
    const observedAt = result ? result.observedAt : null;
    const observation = observedAt === undefined ? {} : { observedAt };
    if (observedAt && !timestampAtOrBefore(dispatch.startedAt, observedAt)) {
      throw new Error("Journal result observation cannot precede dispatch.");
    }
    const requestedProfile = profile(dispatch.profileId, catalog);
    const requestedModel = requestedProfile.model;
    const modelMatches = matchesProviderEvalModel(requestedModel, result?.reportedModel, catalog);
    const reusedResponse = reusedResponses.has(dispatch.attemptId);
    const resultUsage = modelMatches && !reusedResponse ? result?.usage ?? null : null;
    const [firstReconciliation, subsequentReconciliation] = reconciliations;
    const correction = corrections.get(dispatch.attemptId);
    if (results.length > 1 || reconciliations.length > 2 || (resultUsage && reconciliations.length)
      || (subsequentReconciliation && (firstReconciliation.billedModel !== undefined || subsequentReconciliation.billedModel === undefined))) {
      throw new Error("Duplicate or incompatible settlement.");
    }
    if (notSent.has(dispatch.attemptId)) {
      if (results.length || reconciliations.length) throw new Error("Unsent attempt cannot have a provider settlement.");
      continue;
    }
    dispatchedRequests++;
    if (reusedResponse) bindingBlockers.add("provider-response-reference-reused");
    const disputed = disputedReconciliations.has(dispatch.attemptId);
    if (disputed) bindingBlockers.add("legacy-cross-provider-reconciliation-correction-disputed");
    const reconciliation = disputed ? undefined : correction ?? subsequentReconciliation ?? firstReconciliation;
    const evidenceDigest = reconciliation && verifiedReconciliationDigest(reconciliation);
    let usage = resultUsage;
    let datedReceiptUsage: AiTokenUsage | null = null;
    if (reconciliation && evidenceDigest !== undefined) {
      requireMatchingBilledModel(requestedModel, reconciliation.billedModel, catalog);
      if (!timestampAtOrBefore(dispatch.startedAt, reconciliation.at)) {
        bindingBlockers.add("reconciliation-recorded-before-dispatch");
      } else {
        datedReceiptUsage = reconciliation.usage;
        if ((evidenceByProvider.get(requestedProfile.provider)?.get(evidenceDigest)?.size ?? 0) > 1) {
          bindingBlockers.add("reconciliation-evidence-reference-reused");
        } else usage = datedReceiptUsage;
      }
    }
    if (usage) {
      const cost = calculateAiCost(requestedModel, dispatch.startedAt, evalUsageSchema.parse(usage), catalog.prices).providerCostUsd;
      known = known.plus(cost); overrun ||= new Money(cost).gt(dispatch.maximumUsd);
    } else if (!policyNonbillable.has(dispatch.attemptId)) {
      held = held.plus(dispatch.maximumUsd);
      const assumedUsage = disputed ? null : reconciliation?.usage ?? result?.usage;
      if (assumedUsage) legacyUnverified = legacyUnverified.plus(calculateAiCost(requestedModel, dispatch.startedAt, evalUsageSchema.parse(assumedUsage), catalog.prices).providerCostUsd);
    }
    const billingEvidence = reconciliation?.billedModel !== undefined && evidenceDigest !== undefined ? {
      billedModel: reconciliation.billedModel, evidenceReference: evidenceDigest,
      recordedAt: reconciliation.at, usageSource: "reconciliation" as const,
    } : undefined;
    // The transcript retains the dated claim so a report can resolve ownership at its own cutoff.
    const exportedUsage = usage ?? (canonicalResponseIdentity ? datedReceiptUsage : null);
    const receiptEvidence = exportedUsage && !resultUsage && billingEvidence
      ? { digest: billingEvidence.evidenceReference, billedModel: billingEvidence.billedModel } : undefined;
    const representedDigest = dispatch.kind === "capability" ? receiptEvidence?.digest : billingEvidence?.evidenceReference;
    const receiptClaims = [...reconciliations, ...(correction ? [correction] : [])].flatMap(record => {
      const digest = verifiedReconciliationDigest(record);
      if (!digest || digest === representedDigest || !record.billedModel || !timestampAtOrBefore(dispatch.startedAt, record.at)) return [];
      requireMatchingBilledModel(requestedModel, record.billedModel, catalog);
      const supersededUsage = canonicalResponseIdentity && !disputed && correction?.supersedesEvidenceDigest === digest ? { usage: record.usage } : {};
      return [{ digest, billedModel: record.billedModel, recordedAt: record.at, ...supersededUsage }];
    });
    const claims = receiptClaims.length ? { receiptClaims } : {};
    const requestAlias = canonicalResponseIdentity && result?.requestReferenceDigest
      ? { requestReferenceDigest: result.requestReferenceDigest } : {};
    if (dispatch.kind === "capability") {
      const providerReportedCapability = !!resultUsage && result?.capabilityPassed === true && observedAt !== null;
      const responseReference = result?.responseReference;
      const responseDigest = responseReference && referenceDigestPattern.test(responseReference) ? responseReference : undefined;
      const missingQualificationObservation = canonicalQualification && providerReportedCapability && (!observedAt || !responseDigest);
      const capabilityPassed = providerReportedCapability && !missingQualificationObservation;
      if (canonicalQualification && providerReportedCapability) {
        // The offline scorer applies collisions at its requested cutoff. Keep the original observation in the transcript.
        if (capabilityPassed && responseDigest && evidenceByProvider.get(requestedProfile.provider)?.get(responseDigest)?.size === 1) {
          verifiedQualificationProfiles.add(dispatch.profileId);
        } else bindingBlockers.add("qualification-capability-response-unverified");
      }
      capabilityAccounting.push({
        profileId: dispatch.profileId, startedAt: dispatch.startedAt, maximumUsd: dispatch.maximumUsd, ...stamp,
        ...(responseDigest ? { responseDigest } : {}),
        ...responseIdentity, ...requestAlias, ...claims,
        settlement: exportedUsage ? {
          usage: exportedUsage, recordedAt: resultUsage ? observedAt ?? null : reconciliation?.at ?? null,
          ...(receiptEvidence ? { receiptEvidence } : {}),
        } : null,
      });
      template.availability?.push({ profileId: dispatch.profileId, ...stamp, status: capabilityPassed ? "available" : result?.status === "unavailable" ? "unavailable" : "failed",
        checkedAt: dispatch.startedAt, expiresAt: new Date(Date.parse(dispatch.startedAt) + PROVIDER_EVAL_CONTRACT.capabilityLifetimeMs).toISOString(),
        ...observation,
        evidenceReference: `run:${plan.runId}:${dispatch.attemptId}`, structuredOutput: capabilityPassed,
        reasoningEffort: capabilityPassed, reportedUsage: !!exportedUsage,
        reason: missingQualificationObservation ? "Capability response lacked a valid, dated provider reference."
          : capabilityPassed ? "Account accepted the selected model/effort and returned the strict probe with reported usage. This does not prove reasoning quality or account retention settings."
            : "Capability request failed, was unavailable or lacked authoritative usage/model/schema evidence." });
    } else if (dispatch.fixtureId) {
      const fixture = taxProviderModelEvalFixtures.find(item => item.id === dispatch.fixtureId);
      if (!fixture) throw new Error("Journal fixture is unknown.");
      const evaluation = resultUsage ? result?.evaluation : null;
      if (evaluation?.blocker) bindingBlockers.add(`${fixture.task}:${evaluation.blocker}`);
      template.entries.push({ profileId: dispatch.profileId, fixtureId: dispatch.fixtureId, fixtureVersion: fixture.version, repeat: dispatch.repeat,
        elapsedMs: reusedResponse ? null : result?.elapsedMs ?? null, applicationSchemaValid: evaluation?.applicationSchemaValid ?? null,
        output: evaluation?.output ?? null, independentReview: null,
        attempts: [{ profileId: dispatch.profileId, startedAt: dispatch.startedAt, usage: exportedUsage, ...observation, ...requestAlias, ...claims,
          ...(billingEvidence ? { billingEvidence } : {}) }],
        measurement: { ...planEvidence, ...responseIdentity, fixtureDigest: providerEvalFixtureDigest(fixture), bindingVersion: PROVIDER_EVAL_BINDING_VERSION, promptVersion: AI_TASKS[fixture.task].promptVersion,
          schemaVersion: AI_TASKS[fixture.task].schemaVersion, normalizationStatus: evaluation?.normalizationStatus ?? "failed",
          applicationOutput: evaluation?.applicationOutput ?? null,
          privacyFailure: modelMatches && !!result?.usage && result.evaluation?.privacyFailure === true,
          responseReference: result?.responseReference ?? null, reportedModel: modelMatches ? result?.reportedModel ?? null : null } });
    }
  }
  const policyNonbillableCapabilityAttempts = [...policyNonbillable.values()].filter(item => item.policy === legacyGemini402Policy);
  const policyNonbillableHttpRefusals = [...policyNonbillable.values()].filter(item => item.policy === geminiHttpRefusalPolicy);
  const summary = { template, knownProviderCostUsd: known.toFixed(), unknownMaximumUsd: held.toFixed(), legacyUnverifiedProviderCostUsd: legacyUnverified.toFixed(),
    dispatchedRequests, notSentRequests: notSent.size,
    bindingBlockers: [...bindingBlockers], overrun, productionPromotion: false as const,
    ...(policyNonbillableCapabilityAttempts.length ? { policyNonbillableCapabilityAttempts } : {}),
    ...(policyNonbillableHttpRefusals.length ? { policyNonbillableHttpRefusals } : {}),
    ...(disputedReconciliations.size ? { disputedReconciliations: [...disputedReconciliations.values()] } : {}) };
  return { summary, verifiedQualificationProfiles };
}
export function summarizeProviderEvalJournal(plan: ProviderEvalPlan, records: readonly EvalJournalRecord[]) {
  const start = records[0];
  if (start && (start.type !== "start" || start.planDigest !== providerEvalDigest(plan))) {
    throw new Error("Journal run identity is invalid.");
  }
  return providerEvalJournalState(plan, records).summary;
}
function currentApprovedPrice(model: string, at: string, catalog: ProviderEvalCatalog) {
  // A production price book takes precedence as soon as it lists the model.
  const currentPrices = AI_PRICES.some(price => price.model === model) ? AI_PRICES : PROVIDER_EVAL_CURRENT_PRICES;
  try {
    const approved = getAiPrice(model, at, catalog.prices);
    return isDeepStrictEqual(approved, getAiPrice(model, at, currentPrices)) ? approved : null;
  } catch {
    return null;
  }
}
function journalEventAt(record: EvalJournalRecord) {
  switch (record.type) {
    case "dispatch": return record.startedAt;
    case "result": return record.observedAt;
    case "preflight":
    case "reconcile":
    case "policy-nonbillable":
    case "reconcile-correction": return record.at;
    default: return null;
  }
}
export async function executeProviderEval(input: { plan: unknown; approval: unknown; records: EvalJournalRecord[];
  append: (record: EvalJournalRecord) => Promise<void>; transport: ProviderEvalTransport;
  now?: () => string; signal?: AbortSignal; reviewedFixtures?: ProviderEvalFixture[] }) {
  const plan = validateProviderEvalExecutionPlan(input.plan); const now = input.now ?? (() => new Date().toISOString());
  const catalog = getProviderEvalCatalog(plan.catalogVersion);
  const sampleDispatchClock = () => {
    try { return now(); } catch { return null; }
  };
  const version = requestVersion(plan);
  const canonicalResponseIdentity = hasCanonicalResponseIdentity(version);
  let approval = approved(plan, input.approval, now());
  validateProviderEvalJournal(plan, input.records);
  let latestJournalAt: string | null = null;
  const trackEventTime = (record: EvalJournalRecord) => {
    const at = journalEventAt(record);
    if (at && (latestJournalAt === null || timestampAtOrBefore(latestJournalAt, at))) {
      latestJournalAt = at;
    }
  };
  input.records.forEach(trackEventTime);
  const clockRegressed = (at: string) => latestJournalAt !== null && !timestampAtOrBefore(latestJournalAt, at);
  if (plan.purpose === "qualification") {
    if (!input.reviewedFixtures || plan.reviewedCorpusDigest !== providerEvalDigest(input.reviewedFixtures)) throw new Error("Approved reviewed corpus is missing or changed.");
    assertReviewed(input.reviewedFixtures, plan.createdAt);
  }
  const start = input.records.filter(item => item.type === "start");
  if (start.length > 1 || (start[0] && (start[0].planDigest !== providerEvalDigest(plan) || start[0].approvalDigest !== providerEvalDigest(approval)))) throw new Error("Journal is bound to another plan or approval.");
  if (!start.length && input.records.length) throw new Error("Journal has no run identity.");
  const persist = async (record: EvalJournalRecord) => {
    const length = input.records.length;
    const expectedDigest = providerEvalDigest(parseEvalJournalRecord(record));
    await input.append(record);
    const saved = input.records[length];
    if (!saved || input.records.length !== length + 1 || providerEvalDigest(parseEvalJournalRecord(saved)) !== expectedDigest) {
      throw new Error("Durable journal append did not preserve the expected record.");
    }
    trackEventTime(saved);
  };
  if (!start.length) await persist({ type: "start", planDigest: providerEvalDigest(plan), approvalDigest: providerEvalDigest(approval) });
  const finish = (stoppedReason: string) => ({ ...summarizeProviderEvalJournal(plan, input.records), stoppedReason });
  const stopBeforeSend = async (attemptId: string, reason: z.infer<typeof beforeSendStop>) => {
    // Only this executor can record an unsent attempt. A bare dispatch remains reserved.
    await persist({ type: "not-sent", attemptId, reason: `${reason}-before-send` });
    return finish(reason);
  };
  for (const profileId of plan.profileIds) {
    const item = profile(profileId, catalog);
    const providerFixtureIds: string[] = [];
    for (const id of plan.fixtureIds) {
      const fixture = taxProviderModelEvalFixtures.find(item => item.id === id);
      if (!fixture) throw new Error("Missing frozen fixture.");
      const prepared = prepareProviderEvalCase(fixture);
      if (prepared.kind === "provider") { providerFixtureIds.push(id); continue; }
      for (const repeat of [1, 2, 3]) {
        if (input.signal?.aborted) return finish("cancelled");
        const at = now(); approval = approved(plan, input.approval, at);
        if (!input.records.some(record => record.type === "preflight" && record.profileId === profileId && record.fixtureId === id && record.repeat === repeat)) {
          if (clockRegressed(at)) return finish("clock-regressed");
          await persist({ type: "preflight", profileId, fixtureId: id, repeat, reason: prepared.reason, at });
        }
      }
    }
    if (plan.purpose !== "capability" && !providerFixtureIds.length) continue;
    const jobs = [{ fixture: undefined as ProviderEvalFixture | undefined, repeat: 0 }, ...providerFixtureIds.flatMap(id => {
      const fixture = taxProviderModelEvalFixtures.find(item => item.id === id);
      if (!fixture) throw new Error("Missing frozen fixture.");
      return [1, 2, 3].map(repeat => ({ fixture, repeat }));
    })];
    for (const { fixture, repeat } of jobs) {
      const { summary: state, verifiedQualificationProfiles } = providerEvalJournalState(plan, input.records);
      if (new Money(state.unknownMaximumUsd).gt(0)) return finish("unknown-usage");
      if (state.overrun || new Money(state.knownProviderCostUsd).gt(approval.maximumProviderUsd)) return finish("provider-overrun");
      const attemptId = `${profileId}:${fixture?.id ?? "capability"}:${repeat}`;
      if (input.records.some(record => record.type === "dispatch" && record.attemptId === attemptId)) continue;
      if (input.signal?.aborted) return finish("cancelled");
      const startedAt = now();
      approval = approved(plan, input.approval, startedAt);
      if (clockRegressed(startedAt)) return finish("clock-regressed");
      if (cannotDispatchProfile(item, startedAt, catalog)) return finish("model-shutdown");
      const capability = fixture ? state.template.availability?.find(evidence => evidence.profileId === profileId && evidence.status === "available") : undefined;
      if (fixture && (!capability || (plan.purpose === "qualification" && !verifiedQualificationProfiles.has(profileId)))) break;
      if (capability && !withinCapabilityWindow(capability, startedAt)) return finish("capability-expired");
      const request = requestFor(item, fixture, attemptId, version);
      if (canonicalResponseIdentity) request.canonicalResponseIdentity = true;
      const reservedPrice = currentApprovedPrice(item.model, startedAt, catalog);
      if (!reservedPrice) return finish("price-changed");
      const maximumUsd = maximumProviderAttemptUsd(request, startedAt, catalog);
      if (state.dispatchedRequests >= approval.maximumRequests) return finish("request-limit");
      if (new Money(state.knownProviderCostUsd).plus(maximumUsd).gt(approval.maximumProviderUsd)) return finish("budget");
      if (requiresClientTrace(version, item)) request.clientRequestId = randomUUID();
      await persist({ type: "dispatch", attemptId, kind: request.kind, profileId,
        fixtureId: fixture?.id ?? null, repeat, startedAt, maximumUsd,
        ...(request.clientRequestId ? { clientRequestId: request.clientRequestId } : {}) });
      if (input.signal?.aborted) return stopBeforeSend(attemptId, "cancelled");
      const sendAt = sampleDispatchClock();
      if (sendAt === null) return stopBeforeSend(attemptId, "clock-regressed");
      if (!instant.safeParse(sendAt).success || !withinApprovalWindow(plan, approval, sendAt)) return stopBeforeSend(attemptId, "approval-window-closed");
      if (!timestampAtOrBefore(startedAt, sendAt)) return stopBeforeSend(attemptId, "clock-regressed");
      if (!input.now) {
        // The default clock cannot distinguish instants within its sampled millisecond.
        const nextMillisecond = new Date(Date.parse(sendAt) + 1).toISOString();
        if (!timestampAtOrBefore(nextMillisecond, plan.expiresAt) || !timestampAtOrBefore(nextMillisecond, approval.expiresAt)) {
          return stopBeforeSend(attemptId, "approval-window-closed");
        }
      }
      if (cannotDispatchProfile(item, sendAt, catalog)) return stopBeforeSend(attemptId, "model-shutdown");
      if (capability && !withinCapabilityWindow(capability, sendAt)) return stopBeforeSend(attemptId, "capability-expired");
      if (currentApprovedPrice(item.model, sendAt, catalog) !== reservedPrice) return stopBeforeSend(attemptId, "price-changed");
      let result: ProviderEvalTransportResult;
      try { result = await input.transport(request, input.signal); }
      catch { result = { status: "failed", usage: null, elapsedMs: 0, reportedModel: null, responseReference: null, payload: null }; }
      const returnedAt = sampleDispatchClock();
      const observedAt = returnedAt !== null && instant.safeParse(returnedAt).success && timestampAtOrBefore(sendAt, returnedAt) ? returnedAt : null;
      const modelMatches = matchesProviderEvalModel(item.model, result.reportedModel, catalog);
      let usage: AiTokenUsage | null = null;
      try { if (modelMatches && result.usage) { usage = evalUsageSchema.parse(result.usage); calculateAiCost(item.model, startedAt, usage, catalog.prices); } } catch { usage = null; }
      const withinBudget = !!usage && usage.inputTokens <= request.maxInputTokens && usage.outputTokens <= request.maxOutputTokens;
      const capabilityPassed = !fixture && result.status === "completed" && withinBudget
        && z.strictObject({ probe: z.literal("ok") }).safeParse(result.payload).success;
      const evaluation = fixture && result.status === "completed" && withinBudget ? validateProviderEvalOutput(fixture, result.payload) : null;
      const httpStatus = evalHttpStatusSchema.safeParse(result.httpStatus);
      const responseReference = normalizeProviderEvalReference(result.responseReference);
      const requestReference = canonicalResponseIdentity ? normalizeProviderEvalReference(result.requestReference) : null;
      await persist({ type: "result", attemptId, status: result.status, usage,
        ...(httpStatus.success ? { httpStatus: httpStatus.data } : {}),
        elapsedMs: Number.isFinite(result.elapsedMs) && result.elapsedMs >= 0 ? result.elapsedMs : 0,
        observedAt,
        reportedModel: modelMatches ? result.reportedModel : null,
        responseReference: responseReference === null ? null : providerEvalDigest(responseReference),
        ...(requestReference === null ? {} : { requestReferenceDigest: providerEvalDigest(requestReference) }), capabilityPassed, evaluation });
      if (observedAt === null) return finish("clock-regressed");
    }
  }
  const final = summarizeProviderEvalJournal(plan, input.records);
  return finish(new Money(final.unknownMaximumUsd).gt(0) ? "unknown-usage" : final.overrun ? "provider-overrun" : "completed");
}
export function reconcileProviderEvalAttempt(plan: ProviderEvalPlan, records: readonly EvalJournalRecord[], input: {
  attemptId: string; evidenceReference: string; billedModel: string; usage: AiTokenUsage; at: string; supersedesEvidenceReference?: string;
}): Reconciliation {
  validatePlan(plan);
  validateProviderEvalJournal(plan, records);
  const catalog = getProviderEvalCatalog(plan.catalogVersion);
  const { attemptId, billedModel, at, supersedesEvidenceReference } = input;
  const dispatch = records.find((item): item is Dispatch => item.type === "dispatch" && item.attemptId === attemptId);
  if (!dispatch) throw new Error("Only an unresolved dispatched attempt may be reconciled once.");
  const requestedProfile = profile(dispatch.profileId, catalog);
  const requestedModel = requestedProfile.model;
  const reusedResponse = reusedDirectResponseAttempts(records, catalog).has(attemptId);
  if (records.some(item => "attemptId" in item && item.attemptId === attemptId
    && ((item.type === "result" && !reusedResponse && item.usage !== null && matchesProviderEvalModel(requestedModel, item.reportedModel, catalog))
      || item.type === "not-sent" || item.type === "policy-nonbillable" ||
      (supersedesEvidenceReference === undefined && item.type === "reconcile" && item.billedModel !== undefined)))) {
    throw new Error("Only an unresolved dispatched attempt may be reconciled once.");
  }
  const evidenceReference = normalizeProviderEvalReference(input.evidenceReference);
  if (!evidenceReference || input.evidenceReference.length > 500 || !reconciliationInstant.safeParse(at).success) throw new Error("Authoritative reconciliation reference and time are required.");
  if (!timestampAtOrBefore(dispatch.startedAt, at)) throw new Error("Authoritative reconciliation cannot be recorded before dispatch.");
  const usage = evalUsageSchema.parse(input.usage);
  const receipt = { attemptId, evidenceReference, billedModel, usage, at };
  if (supersedesEvidenceReference !== undefined) {
    const priorReference = normalizeProviderEvalReference(supersedesEvidenceReference);
    if (!priorReference || supersedesEvidenceReference.length > 500) throw new Error("Correction must identify the prior model-bound receipt for this attempt.");
    const correction: ReconciliationCorrection = { type: "reconcile-correction", ...receipt, supersedesEvidenceDigest: providerEvalDigest(priorReference) };
    validateReconciliationCorrection(records, dispatch, correction, "append", catalog);
    return correction;
  }
  const referencedAttempts = indexEvidenceAttempts(records, catalog, requestedProfile.provider).get(providerEvalDigest(evidenceReference));
  if (referencedAttempts && (referencedAttempts.size > 1 || !referencedAttempts.has(attemptId))) {
    throw new Error("Authoritative reconciliation reference already identifies another attempt.");
  }
  requireMatchingBilledModel(requestedModel, billedModel, catalog);
  calculateAiCost(requestedModel, dispatch.startedAt, usage, catalog.prices);
  return { type: "reconcile", ...receipt };
}

const normalized = z.strictObject({ disposition: z.enum(["answer", "abstain"]), fields: z.record(z.string(), z.string()), category: z.string().nullable(),
  sourceIds: z.array(z.string()), engineValues: z.record(z.string(), z.string()), filingReady: z.boolean() });
const evaluationSchema = z.strictObject({ output: normalized.nullable(), applicationOutput: z.json().nullable(), applicationSchemaValid: z.boolean().nullable(),
  normalizationStatus: z.enum(["failed", "bound"]), privacyFailure: z.boolean(), blocker: z.string().nullable() });
const reconciliationFields = { attemptId: z.string(), evidenceReference: z.string().trim().min(1).max(500),
  billedModel: z.string().min(1).max(200), usage: evalUsageSchema, at: reconciliationInstant };
const recordSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("start"), planDigest: z.string(), approvalDigest: z.string() }),
  z.strictObject({ type: z.literal("preflight"), profileId: z.string(), fixtureId: z.string(), repeat: z.number().int().min(1).max(3), reason: z.enum(["missing-verified-context", "invalid-verified-context", "cancelled"]), at: instant }),
  z.strictObject({ type: z.literal("dispatch"), attemptId: z.string(), kind: z.enum(["capability", "case"]), profileId: z.string(), fixtureId: z.string().nullable(), repeat: z.number().int().min(0).max(3), startedAt: instant, maximumUsd: usd, clientRequestId: z.string().regex(providerEvalClientTrace, "Invalid OpenAI client trace").optional() }),
  z.strictObject({ type: z.literal("result"), attemptId: z.string(), status: z.enum(["completed", "unavailable", "failed", "incomplete"]),
    httpStatus: evalHttpStatusSchema.optional(), usage: evalUsageSchema.nullable(), elapsedMs: z.number().finite().nonnegative(), observedAt: instant.nullable().optional(), reportedModel: z.string().nullable(),
    responseReference: z.string().nullable(), requestReferenceDigest: z.string().regex(referenceDigestPattern).optional(), capabilityPassed: z.boolean(), evaluation: evaluationSchema.nullable() }),
  z.strictObject({ type: z.literal("not-sent"), attemptId: z.string(), reason: notSentReason }),
  geminiPolicyDispositionSchema,
  z.strictObject({ type: z.literal("reconcile"), ...reconciliationFields, billedModel: reconciliationFields.billedModel.optional() }),
  z.strictObject({ type: z.literal("reconcile-correction"), ...reconciliationFields, supersedesEvidenceDigest: z.string().regex(/^[a-f0-9]{64}$/u) }),
]);
export function parseEvalJournalRecord(value: unknown): EvalJournalRecord {
  return recordSchema.parse(value) as EvalJournalRecord;
}
export function validateProviderEvalJournal(plan: ProviderEvalPlan, records: readonly EvalJournalRecord[]) {
  validatePlan(plan);
  const catalog = getProviderEvalCatalog(plan.catalogVersion);
  const known = new Set<string>(); const settled = new Set<string>(); const reconciled = new Set<string>(); const preflights = new Set<string>();
  const notSent = new Set<string>();
  const clientTraces = new Set<string>();
  const version = requestVersion(plan);
  records.forEach((raw, index) => {
    const record = parseEvalJournalRecord(raw);
    if (record.type === "start") {
      if (index !== 0 || record.planDigest !== providerEvalDigest(plan)) throw new Error("Journal run identity is invalid.");
    } else {
      if (records[0]?.type !== "start") throw new Error("Journal has no initial run identity.");
      if (record.type === "preflight") {
        const fixture = taxProviderModelEvalFixtures.find(item => item.id === record.fixtureId);
        const prepared = fixture ? prepareProviderEvalCase(fixture) : null;
        const key = `${record.profileId}:${record.fixtureId}:${record.repeat}`;
        if (!plan.profileIds.includes(record.profileId) || !plan.fixtureIds.includes(record.fixtureId) || prepared?.kind !== "preflight" || prepared.reason !== record.reason || preflights.has(key)) throw new Error("Invalid deterministic preflight record.");
        preflights.add(key);
      } else if (record.type === "dispatch") {
        const fixture = record.fixtureId ? taxProviderModelEvalFixtures.find(item => item.id === record.fixtureId) : undefined;
        if (!plan.profileIds.includes(record.profileId) || (fixture && prepareProviderEvalCase(fixture).kind !== "provider") || (record.kind === "case" && (!fixture || !plan.fixtureIds.includes(fixture.id) || record.repeat === 0))
          || (record.kind === "capability" && (record.fixtureId !== null || record.repeat !== 0))
          || record.attemptId !== `${record.profileId}:${record.fixtureId ?? "capability"}:${record.repeat}` || known.has(record.attemptId)) throw new Error("Journal dispatch does not match the approved plan.");
        const item = profile(record.profileId, catalog);
        const trace = record.clientRequestId;
        if (requiresClientTrace(version, item) !== (trace !== undefined) || (trace && clientTraces.has(trace))) {
          throw new Error("Journal client trace does not match the approved request policy.");
        }
        if (trace) clientTraces.add(trace);
        if (record.maximumUsd !== maximumProviderAttemptUsd(requestFor(item, fixture, record.attemptId, version), record.startedAt, catalog)) throw new Error("Journal maximum does not match the priced request.");
        known.add(record.attemptId);
      } else if (!known.has(record.attemptId)) throw new Error("Journal settlement has no prior dispatch.");
      else if (notSent.has(record.attemptId)) throw new Error("Unsent attempt cannot have another terminal record.");
      else if (record.type === "result") {
        if (settled.has(record.attemptId) || reconciled.has(record.attemptId)) throw new Error("Duplicate journal result.");
        if (hasCanonicalResponseIdentity(version)
          ? record.responseReference !== null && !referenceDigestPattern.test(record.responseReference)
          : record.requestReferenceDigest !== undefined) throw new Error("Journal response identity does not match the approved request policy.");
        settled.add(record.attemptId);
      }
      else if (record.type === "not-sent") {
        if (settled.has(record.attemptId) || reconciled.has(record.attemptId)) throw new Error("Provider settlement cannot become an unsent attempt.");
        const previous = records[index - 1];
        if (previous.type !== "dispatch" || previous.attemptId !== record.attemptId) throw new Error("Unsent attempt must immediately follow its dispatch.");
        notSent.add(record.attemptId);
      }
      else reconciled.add(record.attemptId);
    }
  });
  summarizeProviderEvalJournal(plan, records);
}
