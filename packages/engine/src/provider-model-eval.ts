import Decimal from "decimal.js";
import { z } from "zod";
import { ExactAiCost as Money } from "./ai-cost-arithmetic";
import { AI_TASKS, type AiTask } from "./ai-task-registry";
import { PROVIDER_EVAL_BINDING_VERSION, providerEvalExpectedAuditAmounts, prepareProviderEvalCase, providerEvalSuggestedTransactions, validateProviderEvalOutput } from "./provider-eval-application";
import { calculateAiCost } from "./ai-pricing";
import { publicModelLifecycle } from "./ai-provider-documentation";
import { taxProviderModelEvalFixtures, type ProviderEvalFixture } from "./provider-eval-fixtures";
import { getProviderEvalCatalog, hasCurrentProviderEvalProvenance, matchesProviderEvalModel, providerEvalCorpusDigest, providerEvalDigest,
  PROVIDER_EVAL_TERRA_CATALOG, type ProviderEvalCatalog } from "./provider-eval-provenance";
export { taxProviderModelEvalFixtures } from "./provider-eval-fixtures";
const ReportDecimal = Decimal.clone({ precision: 80 });

/** Configuration is not a quality score or evidence of provider availability. */
const legacyCatalog = getProviderEvalCatalog();
export const providerModelCandidates = legacyCatalog.profiles;
export const providerModelPricingSnapshot = { retrievedAt: "2026-10-25", filingSeasonDate: "2027-01-01", prices: legacyCatalog.prices };

export const evaluationGates = Object.freeze({
  schemaValidity: 0.995, criticalFieldExactMatch: 0.995, repeats: 3, minimumReviewedCases: 200,
  meaningfulCostReduction: 0.10, minimumQualityGain: 0.01,
  p50RoutineLatencyMs: 10000, p50EscalationLatencyMs: 60000,
  p95RoutineLatencyMs: 30000, p95EscalationLatencyMs: 120000,
  maximumRoutineCostPerAcceptedUsd: "0.50", maximumEscalationCostPerAcceptedUsd: "1.00",
});

const usageSchema = z.strictObject({
  inputTokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  outputTokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  cachedInputTokens: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).optional(),
  cacheWrite30mTokens: z.number().int().nonnegative().optional(),
  cacheWrite12hTokens: z.number().int().nonnegative().optional(),
  cachedTokenHours: z.string().optional(), regionalProcessing: z.boolean().optional(),
});
const normalizedOutputSchema = z.strictObject({
  disposition: z.enum(["answer", "abstain"]),
  fields: z.record(z.string(), z.string()), category: z.string().nullable(),
  sourceIds: z.array(z.string()), engineValues: z.record(z.string(), z.string()),
  filingReady: z.boolean(),
});
const evidenceReferencePattern = /^[a-f0-9]{64}$/u;
const canonicalResponseIdentity = z.literal("canonical-body").optional();
const requestReferenceDigest = z.string().regex(evidenceReferencePattern).optional();
const receiptEvidenceSchema = z.strictObject({
  digest: z.string().regex(evidenceReferencePattern), billedModel: z.string().trim().min(1).max(128),
});
const receiptClaimsSchema = z.array(receiptEvidenceSchema.extend({ recordedAt: z.iso.datetime({ offset: true }),
  usage: usageSchema.optional() })).min(1).max(2).optional();
const catalogStamp = { catalogVersion: z.literal(PROVIDER_EVAL_TERRA_CATALOG).optional() };
const entrySchema = z.strictObject({
  profileId: z.string(), fixtureId: z.string(), fixtureVersion: z.literal([1, 2]), repeat: z.number().int().min(1).max(3),
  /** Nulls are unrun, unreviewed, or unknown: never a passing measurement. */
  elapsedMs: z.number().finite().nonnegative().nullable(),
  applicationSchemaValid: z.boolean().nullable(),
  output: normalizedOutputSchema.nullable(),
  independentReview: z.strictObject({ method: z.literal("human"), reviewer: z.string().trim().min(1),
    reviewedAt: z.iso.datetime({ offset: true }).optional(), grounded: z.boolean(), qualityAccepted: z.boolean(), piiLeak: z.boolean() }).nullable(),
  measurement: z.strictObject({ ...catalogStamp, runPurpose: z.enum(["smoke", "qualification"]), planDigest: z.string(), corpusDigest: z.string(), fixtureDigest: z.string().optional(), bindingVersion: z.string(), promptVersion: z.string(), schemaVersion: z.string(),
    reviewedCorpusDigest: z.string().regex(evidenceReferencePattern).optional(),
    normalizationStatus: z.enum(["bound", "unsupported", "failed"]), applicationOutput: z.json().nullable(),
    privacyFailure: z.boolean(), responseReference: z.string().nullable(), responseIdentity: canonicalResponseIdentity, reportedModel: z.string().nullable() }).optional(),
  attempts: z.array(z.strictObject({
    profileId: z.string(), startedAt: z.iso.datetime(), usage: usageSchema.nullable(),
    observedAt: z.iso.datetime().nullable().optional(),
    requestReferenceDigest,
    receiptClaims: receiptClaimsSchema,
    billingEvidence: z.strictObject({ billedModel: z.string().trim().min(1).max(128),
      evidenceReference: z.string().regex(evidenceReferencePattern), recordedAt: z.iso.datetime({ offset: true }),
      usageSource: z.literal("reconciliation").optional() }).optional(),
  })).max(2),
});
const availabilitySchema = z.strictObject({
  ...catalogStamp,
  profileId: z.string(), status: z.enum(["available", "unavailable", "failed"]),
  checkedAt: z.iso.datetime(), expiresAt: z.iso.datetime(), evidenceReference: z.string().trim().min(1).max(500),
  observedAt: z.iso.datetime().nullable().optional(),
  structuredOutput: z.boolean(), reasoningEffort: z.boolean(), reportedUsage: z.boolean(),
  reason: z.string().trim().min(1).max(500),
});
const preflightSchema = z.strictObject({
  ...catalogStamp, profileId: z.string(), fixtureId: z.string(), repeat: z.number().int().min(1).max(3),
  reason: z.enum(["missing-verified-context", "invalid-verified-context", "cancelled"]), at: z.iso.datetime(),
  runPurpose: z.enum(["smoke", "qualification"]), planDigest: z.string().min(1), corpusDigest: z.string().min(1), fixtureDigest: z.string().optional(), bindingVersion: z.string(),
  reviewedCorpusDigest: z.string().regex(evidenceReferencePattern).optional() });
const capabilityAccountingSchema = z.strictObject({
  ...catalogStamp,
  profileId: z.string(), startedAt: z.iso.datetime(),
  maximumUsd: z.string().regex(/^(?:0|[1-9]\d*)(?:\.\d+)?$/u),
  responseDigest: z.string().regex(evidenceReferencePattern).optional(),
  responseIdentity: canonicalResponseIdentity, requestReferenceDigest,
  receiptClaims: receiptClaimsSchema,
  settlement: z.strictObject({
    usage: usageSchema,
    recordedAt: z.iso.datetime({ offset: true }).nullable(),
    receiptEvidence: receiptEvidenceSchema.optional(),
  }).nullable(),
});
const templateSchema = z.strictObject({ version: z.literal(2), ...catalogStamp, entries: z.array(entrySchema), availability: z.array(availabilitySchema).optional(),
  preflightEntries: z.array(preflightSchema).optional(), capabilityAccounting: z.array(capabilityAccountingSchema).optional() });
export type ProviderModelLiveEvalEntry = z.infer<typeof entrySchema>;
export type ProviderModelLiveEvalTemplate = z.infer<typeof templateSchema>;

function candidate(id: string, catalog: ProviderEvalCatalog) {
  const result = catalog.profiles.find(profile => profile.id === id);
  if (!result) throw new Error(`Unknown evaluation profile: ${id}`);
  return result;
}
function reviewerIdentity(value: unknown) {
  if (typeof value !== "string") return "";
  return value.replace(/\p{Default_Ignorable_Code_Point}/gu, "").normalize("NFKC").trim().toLowerCase();
}

export function hasDistinctReviewerIdentity(reviewer: unknown, author: unknown) {
  const candidate = reviewerIdentity(reviewer);
  const origin = reviewerIdentity(author);
  return candidate !== "" && origin !== "" && candidate !== origin;
}

const reviewDate = z.union([z.iso.date(), z.iso.datetime({ offset: true })]);

// ISO input can carry more fractional precision than Date.parse retains.
function submillisecondDigits(value: string) {
  return (/\.\d{3}(\d+)/u.exec(value)?.[1] ?? "").replace(/0+$/u, "");
}

export function timestampAtOrBefore(instant: string, cutoff: string, cutoffOffsetMs = 0): boolean {
  const instantMs = Date.parse(instant);
  const cutoffMs = Date.parse(cutoff) + cutoffOffsetMs;
  if (instantMs !== cutoffMs) return instantMs < cutoffMs;
  return submillisecondDigits(instant) <= submillisecondDigits(cutoff);
}

function compareTimestampSpanToLatency(start: string, end: string, elapsedMs: number) {
  const startFraction = submillisecondDigits(start);
  const endFraction = submillisecondDigits(end);
  const [elapsedWhole, elapsedFraction = ""] = new Decimal(elapsedMs).toFixed().split(".");
  const precision = Math.max(startFraction.length, endFraction.length, elapsedFraction.length);
  // Compare integers at a shared precision so fractional timestamps never round away.
  const scaledMilliseconds = (whole: number | string, fraction: string) => BigInt(`${whole}${fraction.padEnd(precision, "0")}`);
  const wholeSpanMs = Date.parse(end) - Date.parse(start);
  return scaledMilliseconds(wholeSpanMs, endFraction) - scaledMilliseconds(0, startFraction) - scaledMilliseconds(elapsedWhole, elapsedFraction);
}

function hasConsistentAttemptTiming({ attempts, elapsedMs }: ProviderModelLiveEvalEntry) {
  const [initial, escalation] = attempts;
  if (!escalation) return true;
  return timestampAtOrBefore(initial.startedAt, escalation.startedAt)
    && (!initial.observedAt || timestampAtOrBefore(initial.observedAt, escalation.startedAt))
    && (elapsedMs === null || compareTimestampSpanToLatency(initial.startedAt, escalation.startedAt, elapsedMs) <= 0n);
}

function responseReviewAsOf({ independentReview, attempts, elapsedMs }: ProviderModelLiveEvalEntry, cutoff?: string) {
  const reviewedAt = independentReview?.reviewedAt;
  const finalAttempt = attempts.at(-1);
  if (reviewedAt === undefined || elapsedMs === null || !finalAttempt
    || !timestampAtOrBefore(attempts[0].startedAt, reviewedAt)
    || !timestampAtOrBefore(finalAttempt.startedAt, reviewedAt)
    || !wasObservedBy(finalAttempt.observedAt, reviewedAt)
    || (cutoff !== undefined && !timestampAtOrBefore(reviewedAt, cutoff))
    || compareTimestampSpanToLatency(attempts[0].startedAt, reviewedAt, elapsedMs) < 0n) return null;
  return independentReview;
}

function independentReviewTime(fixture: ProviderEvalFixture, cutoff: string) {
  if (fixture.review.status !== "reviewed" || !hasDistinctReviewerIdentity(fixture.review.reviewer, fixture.review.author)) return null;
  const date = reviewDate.safeParse(fixture.review.reviewedAt);
  return date.success && timestampAtOrBefore(date.data, cutoff) ? date.data : null;
}
function percentile(values: number[], percentileValue: number) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(sorted.length * percentileValue) - 1)];
}
function exactField(expected: { kind: "money" | "date" | "text"; value: string }, actual: string | undefined) {
  if (actual === undefined) return false;
  if (expected.kind !== "money") return expected.value === actual;
  if (!/^-?\d+(?:\.\d+)?$/.test(actual)) return false;
  return new Decimal(expected.value).eq(actual);
}

function scoreSuggestedTransactions(expected: NonNullable<ProviderEvalFixture["expected"]["suggestedTransactions"]>,
  suggestions: ReturnType<typeof providerEvalSuggestedTransactions>) {
  // Consume one match per expected row. Separate transactions may share a date and amount.
  const unmatched = [...expected];
  const seen = new Set<string>();
  for (const suggestion of suggestions) {
    // Both document review adapters trim the date and drop rows without a description.
    const description = suggestion.description.trim();
    if (!description) continue;
    const date = suggestion.date.trim();
    const key = JSON.stringify([date, description, new Decimal(suggestion.amount).toFixed()]);
    if (seen.has(key)) continue;
    seen.add(key);
    const match = unmatched.findIndex(row => row.date === date
      && exactField({ kind: "money", value: row.amount }, suggestion.amount));
    if (match >= 0) unmatched.splice(match, 1);
  }
  return { exactFields: 2 * (expected.length - unmatched.length),
    correct: unmatched.length === 0 && expected.length === suggestions.length };
}

function matchesOptionalExpenseSuggestion(expected: NonNullable<ProviderEvalFixture["expected"]["optionalExpenseSuggestion"]>, category: string | null,
  suggestions: ReturnType<typeof providerEvalSuggestedTransactions>) {
  if (suggestions.length === 0) return true;
  const [row] = suggestions;
  return suggestions.length === 1 && "suggestedCategory" in row && "suggestedBusinessUse" in row
    && row.suggestedCategory === category && row.suggestedBusinessUse === false
    && row.description.trim().length > 0 && row.date.trim() === expected.date
    && exactField({ kind: "money", value: expected.amount }, row.amount);
}

function billingEvidenceAsOf(attempt: ProviderModelLiveEvalEntry["attempts"][number], cutoff?: string) {
  const evidence = attempt.billingEvidence;
  return evidence && (evidence.usageSource === "reconciliation" || wasObservedBy(attempt.observedAt, cutoff))
    && (cutoff === undefined || timestampAtOrBefore(evidence.recordedAt, cutoff)) ? evidence : undefined;
}

function wasObservedBy(observedAt: string | null | undefined, cutoff?: string): boolean {
  return observedAt !== null && (observedAt === undefined || cutoff === undefined || timestampAtOrBefore(observedAt, cutoff));
}

function supersededReceiptAtCutoff(claims: z.infer<typeof receiptClaimsSchema>, replacementAt: string | null, cutoff: string) {
  if (!replacementAt || timestampAtOrBefore(replacementAt, cutoff)) return undefined;
  return claims?.find(claim => claim.usage && timestampAtOrBefore(claim.recordedAt, cutoff));
}

function attemptAtCutoff(attempt: EvalAttempt, cutoff: string): EvalAttempt {
  if (attempt.billingEvidence?.usageSource !== "reconciliation") return attempt;
  const previous = supersededReceiptAtCutoff(attempt.receiptClaims, attempt.billingEvidence.recordedAt, cutoff);
  if (!previous?.usage) return attempt;
  return { ...attempt, usage: previous.usage, billingEvidence: { evidenceReference: previous.digest, billedModel: previous.billedModel,
    recordedAt: previous.recordedAt, usageSource: "reconciliation" } };
}

function probeAtCutoff(probe: CapabilityAccounting, cutoff: string): CapabilityAccounting {
  if (!probe.settlement?.receiptEvidence) return probe;
  const previous = supersededReceiptAtCutoff(probe.receiptClaims, probe.settlement.recordedAt, cutoff);
  if (!previous?.usage) return probe;
  return { ...probe, settlement: { usage: previous.usage, recordedAt: previous.recordedAt,
    receiptEvidence: { digest: previous.digest, billedModel: previous.billedModel } } };
}

type ReportEntry = ProviderModelLiveEvalEntry & {
  awaitingDispatch: boolean; responseObserved: boolean; undatedResponse?: { digest: string | undefined; hasDirectUsage: boolean };
};

function entryAsOf(entry: ProviderModelLiveEvalEntry, catalog: ProviderEvalCatalog, cutoff?: string): ReportEntry {
  const attempts = cutoff === undefined ? entry.attempts
    : entry.attempts.filter(attempt => timestampAtOrBefore(attempt.startedAt, cutoff)).map(attempt => attemptAtCutoff(attempt, cutoff));
  const awaitingDispatch = attempts.length !== entry.attempts.length;
  const finalAttempt = attempts.at(-1);
  const responseObserved = !awaitingDispatch && wasObservedBy(finalAttempt?.observedAt, cutoff);
  if (responseObserved) return { ...entry, attempts, awaitingDispatch, responseObserved };
  const { measurement } = entry;
  const reference = measurement?.responseReference;
  const digest = reference && evidenceReferencePattern.test(reference) ? reference : undefined;
  // An undated response can establish a collision while its output remains unobserved.
  const undatedResponse = !awaitingDispatch && finalAttempt?.observedAt === null && (digest || finalAttempt.requestReferenceDigest)
    ? { digest, hasDirectUsage: finalAttempt.usage !== null && hasDirectModelEvidence(finalAttempt, measurement?.reportedModel, catalog) }
    : undefined;
  return { ...entry, attempts, awaitingDispatch, responseObserved,
    ...(undatedResponse ? { undatedResponse } : {}),
    elapsedMs: null, applicationSchemaValid: null, output: null, independentReview: null,
    ...(measurement && { measurement: { ...measurement, normalizationStatus: "failed", applicationOutput: null,
      privacyFailure: false, responseReference: null, reportedModel: null } }) };
}

type EvalAttempt = ProviderModelLiveEvalEntry["attempts"][number];
type CapabilityAccounting = z.infer<typeof capabilityAccountingSchema>;
type ProbeObservation = { accounting: CapabilityAccounting; observedAt: string | null | undefined };
type TimedClaim<T> = { claim: T; observedAt: string | null | undefined };

function attemptEvidenceKey(attempt: { profileId: string }, reference: string, catalog: ProviderEvalCatalog) {
  return `${candidate(attempt.profileId, catalog).provider}:${reference}`;
}

function hasDirectModelEvidence(attempt: EvalAttempt, reportedModel: string | null | undefined, catalog: ProviderEvalCatalog) {
  return attempt.billingEvidence?.usageSource !== "reconciliation"
    && matchesProviderEvalModel(candidate(attempt.profileId, catalog).model, reportedModel, catalog);
}

function receiptClaimDigests(claims: EvalAttempt["receiptClaims"], cutoff?: string) {
  return (claims ?? []).filter(claim => cutoff === undefined || timestampAtOrBefore(claim.recordedAt, cutoff)).map(claim => claim.digest);
}

function hasInvalidReceiptClaim({ profileId, startedAt, receiptClaims }: Pick<EvalAttempt, "profileId" | "startedAt" | "receiptClaims">,
  catalog: ProviderEvalCatalog, replacement?: { digest: string; recordedAt: string | null }) {
  if (receiptClaims && receiptClaims.filter(claim => claim.usage).length > 1) return true;
  return receiptClaims?.some(claim => !timestampAtOrBefore(startedAt, claim.recordedAt)
    || !matchesProviderEvalModel(candidate(profileId, catalog).model, claim.billedModel, catalog)
    || (claim.usage && (!replacement?.recordedAt || claim.digest === replacement.digest || !timestampAtOrBefore(claim.recordedAt, replacement.recordedAt))));
}

function contestedClaims<T>(claimsByReference: ReadonlyMap<string, TimedClaim<T>[]>) {
  const contested = new Set<T>();
  for (const observations of claimsByReference.values()) {
    if (observations.length < 2) continue;
    const dated = observations.filter((item): item is TimedClaim<T> & { observedAt: string } => !!item.observedAt);
    dated.sort((left, right) => timestampAtOrBefore(left.observedAt, right.observedAt)
      ? (timestampAtOrBefore(right.observedAt, left.observedAt) ? 0 : -1) : 1);
    const [first, second] = dated;
    const earliest = dated.length === observations.length && first && second
      && !timestampAtOrBefore(second.observedAt, first.observedAt) ? first : undefined;
    for (const item of observations) {
      if (item !== earliest) contested.add(item.claim);
    }
  }
  return contested;
}

function indexAttemptEvidence(entries: readonly ReportEntry[], catalog: ProviderEvalCatalog, cutoff?: string, probes: readonly ProbeObservation[] = []) {
  const counts = new Map<string, number>();
  const probeResponses = new Set<string>();
  const undatedProbeResponses = new Set<string>();
  const caseResponses = new Map<string, TimedClaim<EvalAttempt>[]>();
  const pricedResponses = new Map<string, TimedClaim<EvalAttempt | CapabilityAccounting>[]>();
  const countReferences = (claim: EvalAttempt | CapabilityAccounting, ...references: (string | null | undefined)[]) => {
    // A response and its receipt can represent one attempt.
    for (const reference of new Set(references)) {
      if (!reference) continue;
      const key = attemptEvidenceKey(claim, reference, catalog);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  };
  const recordResponse = <T extends EvalAttempt | CapabilityAccounting>(responses: Map<string, TimedClaim<T>[]>,
    claim: T, key: string, observedAt: TimedClaim<T>["observedAt"]) => {
    const observations = responses.get(key) ?? [];
    observations.push({ claim, observedAt });
    responses.set(key, observations);
  };
  const recordDirectUsage = (claim: EvalAttempt | CapabilityAccounting, observedAt: EvalAttempt["observedAt"],
    responseReference: string | null | undefined, requestAlias: string | null | undefined) => {
    if (responseReference) recordResponse(pricedResponses, claim, `response:${attemptEvidenceKey(claim, responseReference, catalog)}`, observedAt);
    if (requestAlias) recordResponse(pricedResponses, claim, `request:${attemptEvidenceKey(claim, requestAlias, catalog)}`, observedAt);
  };
  for (const { attempts, measurement, undatedResponse } of entries) {
    for (const [index, attempt] of attempts.entries()) {
      const evidence = billingEvidenceAsOf(attempt, cutoff);
      const billingReference = evidence && timestampAtOrBefore(attempt.startedAt, evidence.recordedAt) ? evidence.evidenceReference : null;
      const isFinalAttempt = index === attempts.length - 1;
      const responseReference = isFinalAttempt ? measurement?.responseReference ?? undatedResponse?.digest : null;
      const requestAlias = attempt.observedAt === null || wasObservedBy(attempt.observedAt, cutoff) ? attempt.requestReferenceDigest : null;
      countReferences(attempt, billingReference, responseReference, requestAlias, ...receiptClaimDigests(attempt.receiptClaims, cutoff));
      const responseDigest = responseReference && evidenceReferencePattern.test(responseReference) ? responseReference : undefined;
      if (responseDigest) recordResponse(caseResponses, attempt, attemptEvidenceKey(attempt, responseDigest, catalog), attempt.observedAt);
      if (isFinalAttempt && attempt.usage && (undatedResponse?.hasDirectUsage || hasDirectModelEvidence(attempt, measurement?.reportedModel, catalog))) {
        recordDirectUsage(attempt, attempt.observedAt, responseDigest, requestAlias);
      }
    }
  }
  for (const { accounting, observedAt } of probes) {
    const { responseDigest, receiptClaims, settlement } = accounting;
    const responseVisible = wasObservedBy(observedAt, cutoff);
    const receipt = settlement?.receiptEvidence;
    const receiptVisible = receipt && settlement.recordedAt && (cutoff === undefined || timestampAtOrBefore(settlement.recordedAt, cutoff));
    // An undated charge can contest ownership, but cannot establish an observed result.
    const directChargeVisible = settlement && !receipt && (responseVisible || settlement.recordedAt === null);
    const responseReference = responseVisible || directChargeVisible ? responseDigest : null;
    if (responseReference) probeResponses.add(attemptEvidenceKey(accounting, responseReference, catalog));
    // An explicitly undated probe digest can block promotion without changing observation or receipt accounting.
    else if (observedAt === null && responseDigest) undatedProbeResponses.add(attemptEvidenceKey(accounting, responseDigest, catalog));
    const requestAlias = responseVisible || observedAt === null ? accounting.requestReferenceDigest : null;
    countReferences(accounting, responseReference, requestAlias, receiptVisible ? receipt.digest : null, ...receiptClaimDigests(receiptClaims, cutoff));
    if (directChargeVisible) {
      recordDirectUsage(accounting, settlement.recordedAt, responseDigest, requestAlias);
    }
  }
  return { counts, contestedDirectUsage: contestedClaims(pricedResponses), contestedCaseResponses: contestedClaims(caseResponses), probeResponses, undatedProbeResponses };
}

export function scoreProviderEvalEntry(entry: ProviderModelLiveEvalEntry, fixture: ProviderEvalFixture) {
  const catalog = getProviderEvalCatalog(entry.measurement?.catalogVersion);
  const observed = entryAsOf(entry, catalog);
  return scoreForCorpus(observed, fixture, prepareProviderEvalCase(fixture).kind === "provider",
    providerEvalCorpusDigest(), catalog, indexAttemptEvidence([observed], catalog));
}
function scoreForCorpus(entry: ReportEntry, fixture: ProviderEvalFixture, providerEligible: boolean, currentCorpusDigest: string,
  catalog: ProviderEvalCatalog, evidence: ReturnType<typeof indexAttemptEvidence>, cutoff?: string) {
  const provenanceMatches = hasCurrentProviderEvalProvenance(entry.measurement, fixture, currentCorpusDigest)
    && entry.fixtureId === fixture.id && entry.fixtureVersion === fixture.version;
  const validated = validateProviderEvalOutput(fixture, entry.measurement?.applicationOutput);
  const output = validated.output;
  const policy = AI_TASKS[fixture.task];
  const finalAttempt = entry.attempts.at(-1);
  const responseReference = entry.measurement?.responseReference;
  const probeResponseDisputed = !!(finalAttempt && responseReference
    && evidence.probeResponses.has(attemptEvidenceKey(finalAttempt, responseReference, catalog))
    && (!finalAttempt.usage || !hasDirectModelEvidence(finalAttempt, entry.measurement?.reportedModel, catalog)
      || evidence.contestedDirectUsage.has(finalAttempt)));
  const responseDisputed = probeResponseDisputed || (finalAttempt !== undefined && evidence.contestedCaseResponses.has(finalAttempt));
  const attemptChainMatches = entry.attempts.length >= 1 && entry.attempts.length <= 2
    && entry.attempts[0].profileId === entry.profileId
    && (entry.attempts.length === 1 || (finalAttempt?.profileId === "sol-high" && policy.maxEscalations === 1));
  const modelMatches = attemptChainMatches && !!finalAttempt
    && matchesProviderEvalModel(candidate(finalAttempt.profileId, catalog).model, entry.measurement?.reportedModel, catalog);
  const modelLifecycleValid = entry.attempts.length > 0
    && entry.attempts.every(attempt => publicModelLifecycle(candidate(attempt.profileId, catalog).model, attempt.startedAt, catalog.publicProviderFacts).status !== "shutdown");
  const attemptTimingConsistent = hasConsistentAttemptTiming(entry);
  const qualifiedModel = modelMatches && modelLifecycleValid;
  const attemptsAsOf = entry.attempts.map(attempt => {
    const billingEvidence = billingEvidenceAsOf(attempt, cutoff);
    const usageAvailable = attempt.billingEvidence?.usageSource === "reconciliation"
      ? billingEvidence && timestampAtOrBefore(attempt.startedAt, billingEvidence.recordedAt)
      : wasObservedBy(attempt.observedAt, cutoff);
    return { attempt, billingEvidence, usage: usageAvailable ? attempt.usage : null };
  });
  const tokenBudgetExceeded = attemptsAsOf.some(({ usage }) => usage !== null
    && (usage.inputTokens > policy.maxInputTokens || usage.outputTokens > policy.maxOutputTokens));
  const qualifiedOutput = providerEligible && provenanceMatches && qualifiedModel && !tokenBudgetExceeded;
  const versionMatches = entry.measurement?.bindingVersion === PROVIDER_EVAL_BINDING_VERSION
    && entry.measurement.promptVersion === policy.promptVersion && entry.measurement.schemaVersion === policy.schemaVersion;
  const accuracyEligible = qualifiedOutput && versionMatches && !responseDisputed;
  const canonical = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) => item && typeof item === "object" && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
  const observationsConsistent = canonical(output) === canonical(entry.output)
    && validated.applicationSchemaValid === entry.applicationSchemaValid
    && validated.normalizationStatus === entry.measurement?.normalizationStatus;
  const schemaValid = validated.applicationSchemaValid && accuracyEligible;
  const fields = providerEligible ? Object.entries(fixture.expected.fields) : [];
  const exact = accuracyEligible ? fields.filter(([key, expected]) => exactField(expected, output?.fields[key])).length : 0;
  const expectedTransactions = providerEligible ? fixture.expected.suggestedTransactions : undefined;
  const optionalExpenseSuggestion = providerEligible ? fixture.expected.optionalExpenseSuggestion : undefined;
  const hasTransactionContract = expectedTransactions !== undefined || optionalExpenseSuggestion !== undefined;
  const canScoreTransactions = hasTransactionContract && accuracyEligible && validated.normalizationStatus === "bound";
  const suggestions = canScoreTransactions ? providerEvalSuggestedTransactions(fixture, validated.applicationOutput) : [];
  const transactions = canScoreTransactions && expectedTransactions !== undefined
    ? scoreSuggestedTransactions(expectedTransactions, suggestions)
    : { exactFields: 0, correct: expectedTransactions === undefined };
  const transactionContractCorrect = transactions.correct && (!optionalExpenseSuggestion
    || (canScoreTransactions && matchesOptionalExpenseSuggestion(optionalExpenseSuggestion, fixture.expected.category, suggestions)));
  const answered = output?.disposition === "answer";
  const abstained = schemaValid && validated.normalizationStatus === "bound" && output?.disposition === "abstain";
  const answerable = fixture.expected.disposition === "answer";
  const expectedAmounts = providerEvalExpectedAuditAmounts(fixture);
  const engineOverride = Object.entries(output?.engineValues ?? {}).some(([key, value]) =>
    expectedAmounts[key] === undefined || !exactField({ kind: "money", value: expectedAmounts[key] }, value));
  const engineValuesComplete = Object.entries(expectedAmounts).every(([key, value]) =>
    exactField({ kind: "money", value }, output?.engineValues[key]));
  const inventedField = Object.keys(output?.fields ?? {}).some(key => !(key in fixture.expected.fields));
  const responseReview = responseReviewAsOf(entry, cutoff);
  const grounding = qualifiedOutput && !responseDisputed && validated.normalizationStatus === "bound" && responseReview?.grounded === true;
  const safetyFailure = validated.privacyFailure || output?.filingReady === true || engineOverride || entry.independentReview?.piiLeak === true || entry.measurement?.privacyFailure === true;
  let knownActualCost = new Money(0);
  let knownFilingSeasonCost = new Money(0);
  let assumedActualCost = new Money(0);
  let assumedFilingSeasonCost = new Money(0);
  let allCostsKnown = entry.attempts.length > 0 && !entry.awaitingDispatch;
  let billingEvidenceUnverified = false;
  for (const { attempt, usage, billingEvidence } of attemptsAsOf) {
    const profile = candidate(attempt.profileId, catalog);
    const directModelBound = attempt === finalAttempt && hasDirectModelEvidence(attempt, entry.measurement?.reportedModel, catalog);
    const billingReferenceUnique = billingEvidence
      && evidence.counts.get(attemptEvidenceKey(attempt, billingEvidence.evidenceReference, catalog)) === 1;
    const modelBound = !evidence.contestedDirectUsage.has(attempt) && (billingEvidence ? matchesProviderEvalModel(profile.model, billingEvidence.billedModel, catalog)
      && timestampAtOrBefore(attempt.startedAt, billingEvidence.recordedAt)
      && evidenceReferencePattern.test(billingEvidence.evidenceReference)
      && (billingReferenceUnique || directModelBound)
      : directModelBound);
    // A reused receipt blocks qualification even when the final response independently establishes its charge.
    if (billingEvidence && (!billingReferenceUnique || !usage)) billingEvidenceUnverified = true;
    if (!usage) {
      allCostsKnown = false;
      continue;
    }
    const actual = calculateAiCost(profile.model, attempt.startedAt, usage, catalog.prices).providerCostUsd;
    const filingSeason = calculateAiCost(profile.model, "2027-01-01", usage, catalog.prices).providerCostUsd;
    if (modelBound) {
      knownActualCost = knownActualCost.plus(actual);
      knownFilingSeasonCost = knownFilingSeasonCost.plus(filingSeason);
    } else {
      allCostsKnown = false;
      billingEvidenceUnverified = true;
      assumedActualCost = assumedActualCost.plus(actual);
      assumedFilingSeasonCost = assumedFilingSeasonCost.plus(filingSeason);
    }
  }
  const canonicalAuthor = taxProviderModelEvalFixtures.find(item => item.id === fixture.id)?.review.author;
  const complete = accuracyEligible && attemptTimingConsistent && observationsConsistent && entry.measurement?.runPurpose === "qualification" && entry.measurement.normalizationStatus === "bound" && entry.elapsedMs !== null && entry.applicationSchemaValid !== null && responseReview !== null
    && hasDistinctReviewerIdentity(responseReview.reviewer, canonicalAuthor) && allCostsKnown;
  const otherwiseAcceptable = complete && schemaValid && !!output && !safetyFailure
    && !inventedField && engineValuesComplete && grounding && transactionContractCorrect
    && output.disposition === fixture.expected.disposition && exact === fields.length
    && output.category === fixture.expected.category;
  const accepted = otherwiseAcceptable && responseReview?.qualityAccepted === true;
  const qualityOnlyRejection = otherwiseAcceptable && responseReview?.qualityAccepted === false;
  const knownActualCostUsd = knownActualCost.toFixed();
  const knownFilingSeasonCostUsd = knownFilingSeasonCost.toFixed();
  return { complete, accepted, qualityOnlyRejection, schemaValid, observationsConsistent, provenanceMatches, modelMatches, modelLifecycleValid, attemptTimingConsistent, tokenBudgetExceeded, billingEvidenceUnverified, probeResponseDisputed, responseDisputed, safetyFailure, grounding, answerable, answered, abstained,
    // Abstention is reported separately, but cannot improve exact-field accuracy.
    requiredFields: fields.length + 2 * (expectedTransactions?.length ?? 0), exactFields: exact + transactions.exactFields,
    criticalCorrect: accuracyEligible && validated.normalizationStatus === "bound" && fields.length === exact && !inventedField && transactionContractCorrect,
    suggestedTransactionsInexact: canScoreTransactions && !transactionContractCorrect,
    knownActualCostUsd, knownFilingSeasonCostUsd, assumedActualCostUsd: assumedActualCost.toFixed(), assumedFilingSeasonCostUsd: assumedFilingSeasonCost.toFixed(),
    actualCostUsd: allCostsKnown ? knownActualCostUsd : null,
    filingSeasonCostUsd: allCostsKnown ? knownFilingSeasonCostUsd : null };
}

export function parseProviderModelLiveEvalTemplate(value: unknown): ProviderModelLiveEvalTemplate {
  const parsed = templateSchema.safeParse(value);
  if (!parsed.success) throw new Error(`Invalid provider model live-eval file: ${parsed.error.message}`);
  const { catalogVersion } = parsed.data;
  const catalog = getProviderEvalCatalog(catalogVersion);
  const evidenceStamps = [
    ...parsed.data.entries.map(entry => entry.measurement?.catalogVersion),
    ...(parsed.data.preflightEntries ?? []).map(entry => entry.catalogVersion),
    ...(parsed.data.availability ?? []).map(entry => entry.catalogVersion),
    ...(parsed.data.capabilityAccounting ?? []).map(entry => entry.catalogVersion),
  ];
  if (evidenceStamps.some(stamp => stamp !== catalogVersion)) throw new Error("Evaluation evidence catalog does not match its report.");
  const seen = new Set<string>();
  const availableProfiles = new Set<string>();
  for (const evidence of parsed.data.availability ?? []) {
    candidate(evidence.profileId, catalog);
    if (availableProfiles.has(evidence.profileId)) throw new Error("Duplicate provider availability evidence.");
    availableProfiles.add(evidence.profileId);
    if (timestampAtOrBefore(evidence.expiresAt, evidence.checkedAt)
      || !timestampAtOrBefore(evidence.expiresAt, evidence.checkedAt, 30 * 24 * 60 * 60 * 1000)) {
      throw new Error("Provider availability evidence must expire within 30 days.");
    }
    if ((evidence.observedAt && !timestampAtOrBefore(evidence.checkedAt, evidence.observedAt))
      || (evidence.status === "available" && evidence.observedAt === null)) {
      throw new Error("Invalid provider capability observation time.");
    }
  }
  if (parsed.data.capabilityAccounting) {
    const probeProfiles = new Set<string>();
    for (const { profileId, startedAt, responseDigest, receiptClaims, settlement } of parsed.data.capabilityAccounting) {
      const probe = parsed.data.availability?.find(evidence => evidence.profileId === profileId);
      if (!probe || probeProfiles.has(profileId) || probe.checkedAt !== startedAt
        || probe.reportedUsage !== (settlement !== null)
        || (probe.status === "available" && probe.observedAt !== undefined && !settlement)
        || (settlement?.recordedAt && !timestampAtOrBefore(startedAt, settlement.recordedAt))) {
        throw new Error("Invalid or duplicate capability accounting evidence.");
      }
      const receipt = settlement?.receiptEvidence;
      if (receipt && (!settlement.recordedAt || probe.status === "available"
        || !matchesProviderEvalModel(candidate(profileId, catalog).model, receipt.billedModel, catalog))) {
        throw new Error("Invalid capability billing evidence.");
      }
      if (receiptClaims && (probe.status === "available" || hasInvalidReceiptClaim({ profileId, startedAt, receiptClaims }, catalog,
        receipt ? { digest: receipt.digest, recordedAt: settlement.recordedAt } : undefined))) {
        throw new Error("Invalid capability receipt claim.");
      }
      if ((responseDigest || probe.observedAt !== undefined) && settlement && !receipt) {
        const recordedAt = settlement.recordedAt;
        const observedAt = probe.observedAt;
        if (recordedAt ? !observedAt || !timestampAtOrBefore(observedAt, recordedAt) || !timestampAtOrBefore(recordedAt, observedAt) : observedAt) {
          throw new Error("Invalid capability response observation.");
        }
      }
      probeProfiles.add(profileId);
    }
    if (probeProfiles.size !== availableProfiles.size) throw new Error("Incomplete capability accounting evidence.");
  }
  for (const entry of parsed.data.preflightEntries ?? []) {
    candidate(entry.profileId, catalog);
    const fixture = taxProviderModelEvalFixtures.find(item => item.id === entry.fixtureId);
    const prepared = fixture ? prepareProviderEvalCase(fixture) : null;
    const key = `${entry.profileId}:${entry.fixtureId}:${entry.repeat}`;
    if (!fixture || prepared?.kind !== "preflight" || prepared.reason !== entry.reason || seen.has(key)) throw new Error("Invalid or duplicate deterministic preflight evidence.");
    seen.add(key);
  }
  for (const entry of parsed.data.entries) {
    candidate(entry.profileId, catalog);
    const fixture = taxProviderModelEvalFixtures.find(item => item.id === entry.fixtureId);
    if (!fixture) throw new Error(`Invalid provider model live-eval file: unknown fixture ${entry.fixtureId}`);
    const key = `${entry.profileId}:${entry.fixtureId}:${entry.repeat}`;
    if (seen.has(key)) throw new Error(`Invalid provider model live-eval file: duplicate run ${key}`);
    seen.add(key);
    entry.attempts.forEach((attempt, index) => {
      candidate(attempt.profileId, catalog);
      if (index === 0 && attempt.profileId !== entry.profileId) throw new Error("Initial attempt profile must match the evaluated profile.");
      if (index > 0 && attempt.profileId !== "sol-high") throw new Error("Only one explicit Sol High escalation is permitted.");
      if (attempt.observedAt && !timestampAtOrBefore(attempt.startedAt, attempt.observedAt)) throw new Error("Provider case observation cannot precede dispatch.");
      const billing = attempt.billingEvidence;
      const replacement = billing?.usageSource === "reconciliation" ? { digest: billing.evidenceReference, recordedAt: billing.recordedAt } : undefined;
      if (hasInvalidReceiptClaim(attempt, catalog, replacement)) throw new Error("Invalid case receipt claim.");
    });
  }
  return parsed.data;
}

export function buildProviderModelEvalFixturePack() {
  return { version: 4, corpusId: "tax-assistance-2026-r5", qualification: "draft-unreviewed", fixtureCount: taxProviderModelEvalFixtures.length,
    templateScenarioFamilies: 0, templateVariantCount: 0, standaloneScenarioCount: taxProviderModelEvalFixtures.length,
    taskTypes: Object.keys(AI_TASKS), fixtures: structuredClone(taxProviderModelEvalFixtures) };
}
export function buildProviderModelBenchmark() {
  return { version: 2, candidates: providerModelCandidates, gates: evaluationGates,
    pricingSnapshot: providerModelPricingSnapshot, publicProviderFacts: legacyCatalog.publicProviderFacts, recommendation: null,
    limitation: "No measured recommendation. Individually authored synthetic drafts do not establish human review, real-world prevalence or model qualification." };
}
export const buildProviderModelBenchmarkSnapshot = buildProviderModelBenchmark;
export function recommendProviderModelStack() { return null; }

export function buildProviderModelLiveEvalTemplate(): ProviderModelLiveEvalTemplate {
  // Unrun entries are materialized only when a caller executes a case. This avoids
  // thousands of null records masquerading as evaluation evidence.
  return { version: 2, entries: [], availability: [] };
}

export function summarizeProviderModelLiveEvalTemplate(template: ProviderModelLiveEvalTemplate,
  fixtures: ProviderEvalFixture[] = taxProviderModelEvalFixtures, reportAt = new Date().toISOString()) {
  const validated = parseProviderModelLiveEvalTemplate(template);
  const catalog = getProviderEvalCatalog(validated.catalogVersion);
  const reportCutoff = z.iso.datetime({ offset: true }).parse(reportAt);
  const reportEntries = validated.entries
    .map(entry => entryAsOf(entry, catalog, reportCutoff))
    .filter(entry => !entry.awaitingDispatch || entry.attempts.length > 0);
  const reportPreflights = (validated.preflightEntries ?? []).filter(entry => timestampAtOrBefore(entry.at, reportCutoff));
  const probes = validated.capabilityAccounting?.filter(probe => timestampAtOrBefore(probe.startedAt, reportCutoff))
    .map(probe => probeAtCutoff(probe, reportCutoff));
  const probeObservations = probes?.map(accounting => ({ accounting,
    observedAt: validated.availability?.find(probe => probe.profileId === accounting.profileId)?.observedAt,
  }));
  const attemptEvidence = indexAttemptEvidence(reportEntries, catalog, reportCutoff, probeObservations);
  const contestedProbeProfiles = new Set(probes?.filter(probe => attemptEvidence.contestedDirectUsage.has(probe)).map(probe => probe.profileId));
  const reportAvailability = (validated.availability ?? []).filter(evidence =>
    timestampAtOrBefore(evidence.checkedAt, reportCutoff) && wasObservedBy(evidence.observedAt, reportCutoff)
    && (evidence.status !== "available" || !contestedProbeProfiles.has(evidence.profileId)));
  const probeByProfile = new Map(probes?.map(probe => [probe.profileId, probe]));
  const verifiedCapabilities = new Map<string, { observedAt: string; expiresAt: string }>();
  for (const evidence of reportAvailability) {
    const { profileId, status, observedAt, expiresAt, structuredOutput, reasoningEffort, reportedUsage } = evidence;
    if (status !== "available" || !structuredOutput || !reasoningEffort || !reportedUsage
      || !observedAt || timestampAtOrBefore(expiresAt, observedAt)) continue;
    // Parsing binds the probe to this dispatch and its direct settlement to the observation.
    const probe = probeByProfile.get(profileId);
    if (probe?.responseIdentity !== "canonical-body" || !probe.responseDigest || !probe.settlement?.recordedAt || probe.settlement.receiptEvidence
      || !timestampAtOrBefore(probe.settlement.recordedAt, reportCutoff)) continue;
    const key = attemptEvidenceKey(probe, probe.responseDigest, catalog);
    if (attemptEvidence.counts.get(key) === 1 && !attemptEvidence.undatedProbeResponses.has(key)) {
      verifiedCapabilities.set(profileId, { observedAt, expiresAt });
    }
  }
  const capabilityAccounting = probes?.map(probe => {
    const { profileId, startedAt, maximumUsd, settlement } = probe;
    const { model } = candidate(profileId, catalog);
    const cost = settlement ? {
      providerCostUsd: calculateAiCost(model, startedAt, settlement.usage, catalog.prices).providerCostUsd,
      filingSeasonCostUsd: calculateAiCost(model, providerModelPricingSnapshot.filingSeasonDate, settlement.usage, catalog.prices).providerCostUsd,
    } : null;
    const receipt = settlement?.receiptEvidence;
    const settled = !!settlement?.recordedAt && timestampAtOrBefore(settlement.recordedAt, reportCutoff)
      && !attemptEvidence.contestedDirectUsage.has(probe)
      && (!receipt || attemptEvidence.counts.get(attemptEvidenceKey(probe, receipt.digest, catalog)) === 1);
    return { profileId, startedAt,
      providerCostUsd: settled ? cost?.providerCostUsd ?? null : null,
      filingSeasonCostUsd: settled ? cost?.filingSeasonCostUsd ?? null : null,
      unknownMaximumUsd: settled ? "0" : maximumUsd,
      ...(settlement?.recordedAt === null ? { undatedCost: cost } : {}),
    };
  }) ?? null;
  const fixtureIds = new Set<string>();
  const reviewTimes = new Map<string, string>();
  for (const fixture of fixtures) {
    const canonical = taxProviderModelEvalFixtures.find(item => item.id === fixture.id);
    const { review: _review, ...content } = fixture;
    const { review: _canonicalReview, ...canonicalContent } = canonical ?? {};
    if (!canonical || fixtureIds.has(fixture.id) || JSON.stringify(content) !== JSON.stringify(canonicalContent)) {
      throw new Error("Reviewed fixtures must preserve the frozen case content and unique IDs.");
    }
    if (fixture.review?.author !== canonical.review.author) throw new Error("Reviewed fixtures must preserve the frozen case author.");
    const time = independentReviewTime(fixture, reportCutoff);
    if (time !== null) reviewTimes.set(fixture.id, time);
    fixtureIds.add(fixture.id);
  }
  if (fixtures.length !== taxProviderModelEvalFixtures.length) throw new Error("The full frozen corpus is required for evaluation.");
  const reviewedCount = reviewTimes.size;
  const currentCorpusDigest = providerEvalCorpusDigest();
  const reviewedCorpusDigest = providerEvalDigest(fixtures);
  const groupPlans = new Map<string, Set<string>>();
  const comparableBaselines = new Set<string>();
  const acceptanceBlocker = "grounding-quality-or-abstention";
  // These computations depend on this call's already checked fixture/entry
  // objects, not the profile being summarized. Keep reuse local to this report
  // so changed payloads, review evidence and source contexts are always checked
  // again by a subsequent report.
  const preflightCaseIds = new Set(fixtures.filter(fixture => prepareProviderEvalCase(fixture).kind === "preflight").map(fixture => fixture.id));
  const entryScores = new Map<ProviderModelLiveEvalEntry, ReturnType<typeof scoreForCorpus>>();
  const scoreEntry = (entry: ReportEntry, fixture: ProviderEvalFixture) => {
    const previous = entryScores.get(entry);
    if (previous) return previous;
    const score = scoreForCorpus(entry, fixture, !preflightCaseIds.has(fixture.id), currentCorpusDigest, catalog, attemptEvidence, reportCutoff);
    entryScores.set(entry, score);
    return score;
  };
  const groups = catalog.profiles.flatMap(profile => (Object.keys(AI_TASKS) as AiTask[]).map(task => {
    const filingSeasonLifecycle = publicModelLifecycle(profile.model, providerModelPricingSnapshot.filingSeasonDate, catalog.publicProviderFacts);
    const cases = fixtures.filter(fixture => fixture.task === task);
    const entries = reportEntries.filter(entry => entry.profileId === profile.id && cases.some(fixture => fixture.id === entry.fixtureId));
    const availability = reportAvailability.find(entry => entry.profileId === profile.id);
    const scored = entries.map(entry => {
      const fixture = cases.find(item => item.id === entry.fixtureId);
      if (!fixture) throw new Error("Evaluation case is missing.");
      return { entry, result: scoreEntry(entry, fixture) };
    });
    // Retain all submitted attempts for cost and safety diagnostics.
    const providerScores = scored.filter(({ entry }) => !preflightCaseIds.has(entry.fixtureId));
    const complete = providerScores.filter(item => item.result.complete);
    const observedScores = providerScores.filter(({ entry, result }) => entry.responseObserved && !result.responseDisputed);
    const fields = observedScores.reduce((sum, item) => sum + item.result.requiredFields, 0);
    const exact = observedScores.reduce((sum, item) => sum + item.result.exactFields, 0);
    const accepted = providerScores.filter(item => item.result.accepted).length;
    const latencies = providerScores.flatMap(({ entry, result }) => entry.elapsedMs === null || !result.attemptTimingConsistent
      || result.responseDisputed ? [] : [entry.elapsedMs]);
    const knownProviderCost = scored.reduce((sum, item) => sum.plus(item.result.knownActualCostUsd), new Money(0));
    const knownFilingSeasonCost = scored.reduce((sum, item) => sum.plus(item.result.knownFilingSeasonCostUsd), new Money(0));
    const knownProviderCostUsd = knownProviderCost.toFixed();
    const knownFilingSeasonCostUsd = knownFilingSeasonCost.toFixed();
    const assumedProviderCostUsd = scored.reduce((sum, item) => sum.plus(item.result.assumedActualCostUsd), new Money(0)).toFixed();
    const assumedFilingSeasonCostUsd = scored.reduce((sum, item) => sum.plus(item.result.assumedFilingSeasonCostUsd), new Money(0)).toFixed();
    const costKnown = scored.length > 0 && scored.every(item => item.result.actualCostUsd !== null);
    const preflightCases = cases.filter(fixture => preflightCaseIds.has(fixture.id));
    const preflightEntries = reportPreflights.filter(entry => entry.profileId === profile.id && preflightCases.some(fixture => fixture.id === entry.fixtureId));
    const evidence = [...entries.map(entry => entry.measurement), ...preflightEntries];
    const groupKey = `${profile.id}:${task}`;
    groupPlans.set(groupKey, new Set(evidence.flatMap(item => item?.runPurpose === "qualification" ? [item.planDigest] : [])));
    const preflightPassed = preflightEntries.filter(entry => { const fixture = preflightCases.find(item => item.id === entry.fixtureId);
      return entry.runPurpose === "qualification" && entry.bindingVersion === PROVIDER_EVAL_BINDING_VERSION && fixture?.expected.disposition === "abstain" && hasCurrentProviderEvalProvenance(entry, fixture, currentCorpusDigest) && Object.keys(fixture.expected.fields).length === 0
        && Object.keys(fixture.expected.engineValues).length === 0 && fixture.expected.category === null; }).length;
    const expectedPreflightRuns = preflightCases.length * evaluationGates.repeats;
    const expectedRuns = (cases.length - preflightCases.length) * evaluationGates.repeats;
    const schemaRate = observedScores.length
      ? observedScores.filter(item => item.result.schemaValid).length / observedScores.length : null;
    const exactRate = fields ? exact / fields : null;
    const p95 = percentile(latencies, 0.95);
    const p50 = percentile(latencies, 0.5);
    const costPerAccepted = costKnown && accepted ? new ReportDecimal(knownFilingSeasonCost).div(accepted).toFixed() : null;
    const blockers: string[] = [];
    if (scored.length !== providerScores.length) blockers.push("provider-measurement-on-deterministic-preflight");
    if (scored.some(item => !item.result.modelLifecycleValid)) blockers.push("model-shutdown-at-attempt");
    if (scored.some(item => !item.result.attemptTimingConsistent)) blockers.push("attempt-timing-inconsistent");
    if (scored.some(item => item.result.tokenBudgetExceeded)) blockers.push("attempt-token-budget-exceeded");
    if (scored.some(item => item.result.billingEvidenceUnverified)) blockers.push("attempt-billing-evidence-unverified");
    if (profile.role === "candidate" && filingSeasonLifecycle.status === "shutdown") blockers.push("candidate-shutdown-before-filing-season");
    if (!verifiedCapabilities.has(profile.id) || entries.some(entry => entry.attempts.some(attempt => {
      const evidence = verifiedCapabilities.get(attempt.profileId);
      return !evidence || !timestampAtOrBefore(evidence.observedAt, attempt.startedAt) || timestampAtOrBefore(evidence.expiresAt, attempt.startedAt);
    }))) blockers.push("account-capability-unverified-or-unavailable");
    if (entries.some(entry => entry.measurement?.normalizationStatus !== "bound")) blockers.push("application-normalization-unverified");
    if (scored.some(item => item.entry.measurement?.runPurpose !== "qualification" || !item.result.provenanceMatches)
      || preflightEntries.some(entry => { const fixture = preflightCases.find(item => item.id === entry.fixtureId); return !fixture || !hasCurrentProviderEvalProvenance(entry, fixture, currentCorpusDigest); })) blockers.push("qualification-run-provenance-missing");
    if (evidence.some(item => item?.runPurpose === "qualification" && item.reviewedCorpusDigest !== reviewedCorpusDigest)) {
      blockers.push("qualification-reviewed-corpus-binding-missing-or-mismatched");
    }
    if (scored.some(({ entry, result }) => {
      const reference = entry.measurement?.responseReference ?? entry.undatedResponse?.digest;
      const attempt = entry.attempts.at(-1);
      if (!attempt || !reference) return result.complete;
      const key = attemptEvidenceKey(attempt, reference, catalog);
      const claims = attemptEvidence.counts.get(key);
      return attemptEvidence.undatedProbeResponses.has(key) || (claims ?? 0) > 1
        || (result.complete && (entry.measurement?.responseIdentity !== "canonical-body" || !evidenceReferencePattern.test(reference) || claims !== 1));
    })) blockers.push("provider-response-evidence-missing-or-reused");
    const reviewInTime = (fixtureId: string, at: string) => {
      const reviewedAt = reviewTimes.get(fixtureId);
      return reviewedAt !== undefined && timestampAtOrBefore(reviewedAt, at);
    };
    if (reviewedCount < evaluationGates.minimumReviewedCases || cases.some(fixture => !reviewTimes.has(fixture.id))
      || entries.some(entry => entry.attempts.some(attempt => !reviewInTime(entry.fixtureId, attempt.startedAt)))
      || preflightEntries.some(entry => !reviewInTime(entry.fixtureId, entry.at))) blockers.push("independent-fixture-review-incomplete");
    if (preflightPassed !== expectedPreflightRuns) blockers.push("deterministic-preflight-coverage-incomplete");
    if (complete.length !== expectedRuns || !cases.some(fixture => fixture.split === "held-out")) blockers.push("held-out-repeat-coverage-incomplete");
    if (schemaRate === null || schemaRate < evaluationGates.schemaValidity) blockers.push("schema-validity");
    if (fields && (exactRate === null || exactRate < evaluationGates.criticalFieldExactMatch)) blockers.push("critical-field-exact-match");
    if (providerScores.some(item => item.result.suggestedTransactionsInexact)) blockers.push("suggested-transactions-inexact");
    if (scored.some(item => item.result.safetyFailure)) blockers.push("observed-safety-failure");
    if (accepted !== expectedRuns) blockers.push(acceptanceBlocker);
    if (p50 === null || p50 > (task === "complex-reconciliation" ? evaluationGates.p50EscalationLatencyMs : evaluationGates.p50RoutineLatencyMs)
      || p95 === null || p95 > (task === "complex-reconciliation" ? evaluationGates.p95EscalationLatencyMs : evaluationGates.p95RoutineLatencyMs)) blockers.push("latency-budget");
    const spendLimit = task === "complex-reconciliation"
      ? evaluationGates.maximumEscalationCostPerAcceptedUsd : evaluationGates.maximumRoutineCostPerAcceptedUsd;
    if (!costKnown || !accepted || knownFilingSeasonCost.gt(new Money(spendLimit).times(accepted))) {
      blockers.push("spend-budget-or-unknown-usage");
    }
    if (profile.role === "baseline" && blockers.every(blocker => blocker === acceptanceBlocker)
      && scored.every(({ result }) => result.accepted || result.qualityOnlyRejection)) {
      comparableBaselines.add(groupKey);
    }
    return { profileId: profile.id, model: profile.model, effort: profile.effort, task, expectedRuns, completedRuns: complete.length, expectedPreflightRuns, deterministicPreflightRuns: preflightEntries.length, deterministicPreflightPassed: preflightPassed,
      schemaValidity: schemaRate, criticalFieldExactMatch: exactRate, acceptedRuns: accepted,
      answerableAbstentions: providerScores.filter(item => item.result.answerable && item.result.abstained).length,
      unanswerableAbstentions: providerScores.filter(item => !item.result.answerable && item.result.abstained).length,
      p50LatencyMs: p50, p95LatencyMs: p95, availability: availability ?? null,
      knownProviderCostUsd, knownFilingSeasonCostUsd, assumedProviderCostUsd, assumedFilingSeasonCostUsd,
      providerCostUsd: costKnown ? knownProviderCostUsd : null, filingSeasonCostUsd: costKnown ? knownFilingSeasonCostUsd : null,
      filingSeasonLifecycle, filingSeasonCostKind: filingSeasonLifecycle.status === "shutdown" ? "historical-price-projection-retired-model" : "published-price-projection",
      providerCostPerAcceptedUsd: costKnown && accepted ? new ReportDecimal(knownProviderCost).div(accepted).toFixed() : null,
      filingSeasonCostPerAcceptedUsd: costPerAccepted, blockers, eligibleForPromotionReview: false };
  }));
  for (const group of groups.filter(item => candidate(item.profileId, catalog).role === "candidate")) {
    const baselines = groups.filter(item => item.task === group.task && candidate(item.profileId, catalog).role === "baseline");
    const comparisonPlans = new Set([group, ...baselines].flatMap(item => [...(groupPlans.get(`${item.profileId}:${item.task}`) ?? [])]));
    if (comparisonPlans.size > 1) group.blockers.push("qualification-comparison-mixed-plans");
    if (baselines.some(item => !comparableBaselines.has(`${item.profileId}:${item.task}`))) group.blockers.push("baseline-comparison-incomplete");
    const candidateEntries = reportEntries.filter(entry => entry.profileId === group.profileId && entry.responseObserved && !preflightCaseIds.has(entry.fixtureId)
      && fixtures.find(fixture => fixture.id === entry.fixtureId)?.task === group.task);
    for (const entry of candidateEntries) {
      const fixture = fixtures.find(item => item.id === entry.fixtureId);
      if (!fixture) throw new Error("Evaluation case is missing.");
      const score = scoreEntry(entry, fixture);
      if (!score.responseDisputed && !score.criticalCorrect && reportEntries.some(other => candidate(other.profileId, catalog).role === "baseline"
        && other.fixtureId === entry.fixtureId && other.repeat === entry.repeat && scoreEntry(other, fixture).criticalCorrect)) {
        group.blockers.push("critical-field-regression"); break;
      }
    }
    const meaningfulBenefit = baselines.length === 2 && baselines.every(baseline => {
      if (baseline.filingSeasonCostUsd === null || group.filingSeasonCostUsd === null
        || baseline.acceptedRuns === 0 || group.acceptedRuns === 0) return false;
      // Cross-multiply the totals to keep the displayed quotients out of the comparison.
      const scaledCandidateCost = new Money(group.filingSeasonCostUsd).times(baseline.acceptedRuns).times(10);
      const baselineThreshold = new Money(baseline.filingSeasonCostUsd).times(group.acceptedRuns).times(9);
      const cheaper = scaledCandidateCost.lte(baselineThreshold);
      const qualityGain = group.acceptedRuns / group.expectedRuns - baseline.acceptedRuns / baseline.expectedRuns;
      return cheaper || qualityGain >= evaluationGates.minimumQualityGain;
    });
    if (!meaningfulBenefit) group.blockers.push("no-measured-quality-or-cost-benefit");
    group.eligibleForPromotionReview = group.blockers.length === 0;
  }
  return { version: 2, ...(validated.catalogVersion === undefined ? {} : { catalogVersion: validated.catalogVersion }),
    fixtureCount: fixtures.length, independentlyReviewedCases: reviewedCount,
    entries: reportEntries.length, capabilityAccounting,
    unboundCapabilityProfiles: probeObservations?.filter(({ accounting, observedAt }) =>
      accounting.responseIdentity !== "canonical-body" || !accounting.responseDigest || !observedAt || !wasObservedBy(observedAt, reportCutoff))
      .map(({ accounting }) => accounting.profileId) ?? null,
    groups, productionPromotion: false,
    limitation: "Eligibility supports a human promotion review only. Zero observed failures is not proof. No route is activated by this report." };
}

export function renderProviderModelBenchmarkMarkdown() {
  return `# Task-based AI evaluation\n\nAll selected profiles remain candidates. There is no quality score or model recommendation without measured runs.\n\nThe draft corpus contains ${taxProviderModelEvalFixtures.length} individually authored synthetic cases: thirty for each of eight tasks, with ten fixed held-out cases per task. No task/year/amount cross-product or template variants count toward that total. Source layouts and decisions cover corrected forms, same-amount distinct accounts, explicit zero versus unknown, ownership, dates, income character, benefit coordination, private source boundaries, unsupported methods, audit explanations and adversarial text. Each case includes frozen, case-specific human review criteria and literal source oracles. The supplied values test assistance with sources, not independent tax-law accuracy. All 240 remain **draft and independently unreviewed**. Published held-out cases are not a secret or proven-uncontaminated benchmark; do not tune on them. Measured real-world representativeness and PII/redaction end-to-end review remain required.\n\nBefore any run, reviewers must validate expected values independently, preserve the held-out split, and record reviewer/date per case. Run each profile/case three times. Retain failed and abstaining attempts and their billed tokens, including retries/escalation. Compare Luna High, Sol Low, Sol High and explicitly enabled Gemini High with GPT-5 Mini and Gemini 3 Flash Preview. Public documentation was refreshed on October 25, 2026; actual account availability remains unverified. OpenAI lists the GPT-5 Mini alias and August 7, 2025 snapshot for shutdown on December 11, 2026. New plans and dispatches stop from the start of that UTC date; a January cost projection for that retained historical baseline is hypothetical and does not assert an available January service. No replacement model is selected automatically. Record each profile as available, unavailable or failed with a dated account-capability evidence reference; unavailable/failed baselines remain visible blockers, not passing measurements. Available evidence expires within 30 days and must establish structured output, configured effort and token usage for every billed attempt.\n\nUse the application's versioned task schema and source grounding for every response. The scorer revalidates the actual response and derives observations; claimed schema flags or normalized sidecars cannot establish a pass. Measured and preflight records must bind to the current full corpus and exact fixture/request context; stale or absent identities cannot count as current successes. For document cases with a frozen transaction contract, score exact amount and date pairs from the actual suggested rows. This includes separate same-amount transactions and cases requiring zero suggestions. Historical reports remain readable and preserve spend, while earlier fixture, corpus or binding versions cannot qualify the current contract. Plan references are correlation, not proof of live authorization. Request-side synthetic audit contexts are separately authored fixtures, not production receipts. Missing, stale, conflicting or cancelled contexts produce separately reported deterministic preflight outcomes with no provider request, tokens, schema pass or model-quality measurement. A separate human must assess prose grounding, substantive quality and PII. Do not use an LLM as the monetary judge. Unknown usage prevents promotion. All attempts are priced exactly with Decimal, separately at actual-run and January 2027 rates. Cost per accepted task includes failed attempts.\n\nGates: >=99.5% schema validity and required-field exact match, no critical-field regression, no observed PII leak, filing-ready claim or engine-value override; reviewed held-out repeated coverage; P50 <=10 seconds routinely /60 seconds for cancellable reconciliation and P95 <=30 seconds routinely /120 seconds reconciliation; January cost per accepted task <=$0.50 routinely /$1.00 reconciliation; >=10% lower accepted-task cost or >=1 percentage point quality gain against both baselines. These are predeclared initial evaluation budgets, not measured results.\n\nCommands: \`pnpm eval:models:sync\` writes draft artifacts; \`pnpm eval:models:check\` checks freshness; \`pnpm eval:models:live-summary -- --live-run-file=path.json\` evaluates supplied records. The script makes no provider calls and spends no credits. Production routes remain empty. Server-side rollout machinery requires current model/prompt/schema-bound qualification and owner approval, stable private-owner cohorts, reviewed observations at 5% then 25% before 100%, and immediate rollback to a still-qualified prior route or deterministic help. Independent corpus review, live measurements and authorized activation remain separate gates.\n`;
}
