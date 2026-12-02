import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import {
  buildProviderModelBenchmark, buildProviderModelEvalFixturePack, buildProviderModelLiveEvalTemplate,
  parseProviderModelLiveEvalTemplate, providerModelCandidates, recommendProviderModelStack,
  scoreProviderEvalEntry, summarizeProviderModelLiveEvalTemplate, taxProviderModelEvalFixtures,
  type ProviderModelLiveEvalEntry,
  type ProviderModelLiveEvalTemplate,
} from "../../packages/engine/src/provider-model-eval";
import { AI_TASKS } from "../../packages/engine/src/ai-task-registry";
import { PROVIDER_EVAL_BINDING_VERSION, validateProviderEvalOutput } from "../../packages/engine/src/provider-eval-application";
import type { ProviderEvalFixture } from "../../packages/engine/src/provider-eval-fixtures";
import { providerEvalCorpusDigest, providerEvalDigest, providerEvalFixtureDigest } from "../../packages/engine/src/provider-eval-provenance";

// Every synthetic entry uses this same unmodified corpus. Hash it once when
// preparing the test fixtures; the production report still validates provenance.
const syntheticCorpusDigest = providerEvalCorpusDigest();
const syntheticReviewedCorpusDigest = providerEvalDigest(reviewedFixtures("2026-10-24"));

function run(fixture: ProviderEvalFixture, profileId = "luna-high", repeat = 1): ProviderModelLiveEvalEntry {
  // Test-only payloads are built from literal test oracles. Never written to a run artifact.
  const applicationOutput = { disposition: fixture.expected.disposition, sourceIds: fixture.sourceIds,
    label: "Synthetic source", payer: "[organization-1]", documentPeriod: String(fixture.taxYear), summary: "Review the source facts.",
    suggestions: (fixture.expected.suggestedTransactions ?? []).map(row => ({ ...row, description: "Self-employment sale",
      confidence: "low", reason: "Review the source facts.", sourceQuote: fixture.input })),
    facts: Object.entries(fixture.expected.fields).map(([name, field]) => ({ name, kind: field.kind, value: field.value,
      sourceId: fixture.sourceIds[0], sourceQuote: fixture.input })) };
  const validated = validateProviderEvalOutput(fixture, applicationOutput);
  const profile = providerModelCandidates.find(item => item.id === profileId);
  if (!profile) throw new Error("Missing test profile.");
  return {
    profileId, fixtureId: fixture.id, fixtureVersion: fixture.version, repeat, elapsedMs: 1000,
    applicationSchemaValid: validated.applicationSchemaValid, output: validated.output,
    measurement: { runPurpose: "qualification", planDigest: "0".repeat(64), corpusDigest: syntheticCorpusDigest, reviewedCorpusDigest: syntheticReviewedCorpusDigest,
      fixtureDigest: providerEvalFixtureDigest(fixture), bindingVersion: PROVIDER_EVAL_BINDING_VERSION,
      promptVersion: AI_TASKS[fixture.task].promptVersion, schemaVersion: AI_TASKS[fixture.task].schemaVersion,
      normalizationStatus: validated.normalizationStatus, applicationOutput, privacyFailure: false,
      responseReference: providerEvalDigest(["unit-test-only", profileId, fixture.id, repeat]), responseIdentity: "canonical-body", reportedModel: profile.model },
    independentReview: { method: "human", reviewer: "independent-test-reviewer", reviewedAt: "2026-10-24T12:05:00Z", grounded: true, qualityAccepted: true, piiLeak: false },
    attempts: [{ profileId, startedAt: "2026-10-24T12:00:00Z", usage: { inputTokens: 1000, outputTokens: 1000 } }],
  };
}
function recordInitialBillingEvidence(entry: ProviderModelLiveEvalEntry, recordedAt?: string) {
  const [initial] = entry.attempts;
  const profile = providerModelCandidates.find(profile => profile.id === initial?.profileId);
  if (!initial || !profile) throw new Error("Missing initial synthetic attempt");
  initial.billingEvidence = { billedModel: profile.model,
    evidenceReference: providerEvalDigest(["initial-attempt", entry.profileId, entry.fixtureId, entry.repeat]),
    recordedAt: recordedAt ?? initial.startedAt };
}
function changePayload(entry: ProviderModelLiveEvalEntry, change: (payload: { disposition: string; facts: {name: string; value: string}[] }) => void) {
  if (!entry.measurement) throw new Error("Missing test measurement.");
  const payload = entry.measurement.applicationOutput as { disposition: string; facts: {name: string; value: string}[] };
  change(payload);
  const fixture = taxProviderModelEvalFixtures.find(fixture => fixture.id === entry.fixtureId);
  if (!fixture) throw new Error("Missing test fixture.");
  const validated = validateProviderEvalOutput(fixture, payload);
  entry.output = validated.output; entry.applicationSchemaValid = validated.applicationSchemaValid;
  entry.measurement.normalizationStatus = validated.normalizationStatus;
}
const extraction = taxProviderModelEvalFixtures.find(fixture => fixture.id === "case-income-large-ledger-precision")!;
const reportAt = "2026-10-25T00:00:00Z";
const reviewerIdentityCases = [
  ["format-only label", "\u200B\u2060\uFE0F", false],
  ["author spelling with invisible formatting", extraction.review.author.toUpperCase().replace("-", "\u200B-\u2060"), false],
  ["visible international label", "مریم می\u200Cرزایی・李明", true],
] as const;

function reviewedFixtures(reviewedAt: string) {
  return taxProviderModelEvalFixtures.map(fixture => ({ ...fixture, review: { ...fixture.review,
    status: "reviewed" as const, reviewer: "different-reviewer", reviewedAt } }));
}

// Explicitly synthetic evidence for exercising gates; these records are never written to qualification artifacts.
const availability: ProviderModelLiveEvalTemplate["availability"] = providerModelCandidates.map(profile => ({
  profileId: profile.id, status: "available", checkedAt: "2026-10-24T00:00:00Z", expiresAt: "2026-10-25T00:00:00Z",
  evidenceReference: "test-only-account-capability", structuredOutput: true, reasoningEffort: true, reportedUsage: true, reason: "Synthetic test evidence",
}));

function boundCapabilities(probes = availability) {
  const dated = probes.map(probe => ({ ...probe, observedAt: probe.observedAt ?? "2026-10-24T00:00:01Z" }));
  return {
    availability: dated,
    capabilityAccounting: dated.map(probe => ({ profileId: probe.profileId, startedAt: probe.checkedAt,
      maximumUsd: "0.01", responseDigest: providerEvalDigest(["unit-test-only-capability", probe.profileId]), responseIdentity: "canonical-body" as const,
      settlement: { usage: { inputTokens: 1000, outputTokens: 1000 }, recordedAt: probe.observedAt } })),
  } satisfies Pick<ProviderModelLiveEvalTemplate, "availability" | "capabilityAccounting">;
}

function probeAndCaseTranscript(profileId = "luna-high") {
  const entry = run(extraction);
  const reference = entry.measurement?.responseReference;
  const probe = availability.find(item => item.profileId === profileId);
  if (!reference || !probe) throw new Error("Missing synthetic probe or case.");
  const observedAt = "2026-10-24T12:00:01.000002Z";
  entry.attempts[0].observedAt = "2026-10-24T12:00:01.000001Z";
  return {
    version: 2 as const, entries: [entry], availability: [{ ...probe, observedAt: observedAt as string | null | undefined }],
    capabilityAccounting: [{ profileId, startedAt: probe.checkedAt, maximumUsd: "0.01", responseDigest: reference,
      settlement: { usage: { inputTokens: 1000, outputTokens: 1000 }, recordedAt: observedAt as string | null } }],
  };
}

function failedProbeWithoutResponseDigest(observation: { observedAt?: string | null }, recordedAt: string | null) {
  const transcript = probeAndCaseTranscript();
  const [{ profileId, startedAt, maximumUsd, settlement }] = transcript.capabilityAccounting;
  const [probe] = availability.filter(item => item.profileId === profileId);
  return {
    version: 2 as const, entries: [], availability: [{ ...probe, status: "failed" as const,
      structuredOutput: false, reasoningEffort: false, ...observation }],
    capabilityAccounting: [{ profileId, startedAt, maximumUsd, settlement: { ...settlement, recordedAt } }],
  };
}

function qualityComparison() {
  const fixtures = reviewedFixtures("2026-10-24");
  const cases = fixtures.filter(fixture => fixture.task === "income-extraction");
  const profiles = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"] as const;
  const entries = profiles.flatMap(profile => cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
  for (const { attempts } of entries.filter(entry => entry.profileId === "luna-high")) {
    for (const attempt of attempts) attempt.usage = { inputTokens: 6000, outputTokens: 6000 };
  }
  const summarize = () => summarizeProviderModelLiveEvalTemplate({ version: 2, entries, ...boundCapabilities() }, fixtures, reportAt);
  const reviewedEntry = (profileId: (typeof profiles)[number]) => {
    const entry = entries.find(entry => entry.profileId === profileId);
    if (!entry?.independentReview) throw new Error("Missing test-only response review.");
    return { entry, review: entry.independentReview };
  };
  return { entries, summarize, reviewedEntry, baselineIds: profiles.slice(1) };
}

function costBoundaryComparison(candidateInputTokens: number) {
  const { entries, summarize, reviewedEntry } = qualityComparison();
  for (const entry of entries) {
    if (entry.profileId === "luna-high") entry.attempts[0].usage = { inputTokens: candidateInputTokens, outputTokens: 1000 };
    if (entry.profileId === "baseline-gpt-5-mini") entry.attempts[0].usage = { inputTokens: 1000, outputTokens: 400 };
  }
  // A $0.094501 Mini total gives a repeating cost per accepted run.
  reviewedEntry("baseline-gpt-5-mini").entry.attempts[0].usage = { inputTokens: 1004, outputTokens: 400 };
  const reportGroup = (profileId: string) => summarize().groups.find(group => group.profileId === profileId && group.task === "income-extraction");
  return { reportGroup, candidateRun: reviewedEntry("luna-high") };
}

function escalatedIncomeCohort() {
  const fixtures = reviewedFixtures("2026-10-24");
  const cases = fixtures.filter(fixture => fixture.task === "income-extraction");
  const ids = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"];
  const entries = ids.flatMap(profile => cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
  const candidateEntries = entries.filter(entry => entry.profileId === "luna-high");
  for (const entry of candidateEntries) {
    if (!entry.measurement) throw new Error("Missing synthetic measurement");
    entry.attempts.push({ profileId: "sol-high", startedAt: "2026-10-24T12:00:00.500Z", usage: { inputTokens: 10, outputTokens: 10 } });
    entry.measurement.reportedModel = "gpt-6.1-sol";
  }
  const candidate = (cutoff = reportAt, capabilities: Pick<ProviderModelLiveEvalTemplate, "availability" | "capabilityAccounting"> = boundCapabilities()) =>
    summarizeProviderModelLiveEvalTemplate({ version: 2, entries, ...capabilities }, fixtures, cutoff)
    .groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");
  return { candidate, candidateEntries };
}

describe("measured task model evaluation", () => {
  it("keeps 240 distinct draft scenarios with fixed held-out coverage and no qualification claim", () => {
    const pack = buildProviderModelEvalFixturePack();
    expect(pack.fixtureCount).toBe(240);
    expect(pack.templateVariantCount).toBe(0);
    expect(pack.standaloneScenarioCount).toBe(240);
    expect(pack.taskTypes).toHaveLength(8);
    expect(pack.fixtures.filter(fixture => fixture.split === "held-out")).toHaveLength(80);
    expect(pack.fixtures.every(fixture => fixture.review.status === "pending")).toBe(true);
    expect(new Set(pack.fixtures.map(fixture => fixture.id)).size).toBe(240);
    expect(pack.qualification).toBe("draft-unreviewed");
  });
  it("has effort-specific candidates and both baselines, without fabricated quality scores or recommendations", () => {
    expect(providerModelCandidates.map(profile => profile.id)).toEqual(["luna-high", "sol-low", "sol-high", "gemini-flash-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"]);
    expect(JSON.stringify(buildProviderModelBenchmark())).not.toContain('taskScores');
    expect(recommendProviderModelStack()).toBeNull();
    expect(buildProviderModelBenchmark().recommendation).toBeNull();
  });
  it("fails closed for an empty or independently unreviewed corpus", () => {
    const empty = summarizeProviderModelLiveEvalTemplate(buildProviderModelLiveEvalTemplate());
    expect(empty.independentlyReviewedCases).toBe(0);
    expect(empty.groups.every(group => !group.eligibleForPromotionReview)).toBe(true);
    const partial = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [run(extraction)] });
    const group = partial.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction")!;
    expect(group.blockers).toContain("independent-fixture-review-incomplete");
    expect(group.blockers).toContain("held-out-repeat-coverage-incomplete");
    expect(group.blockers).toContain("baseline-comparison-incomplete");
  });
  it("uses Decimal for exact cent comparisons beyond JavaScript's safe monetary range", () => {
    const entry = run(extraction);
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: true, criticalCorrect: true, exactFields: 2 });
    changePayload(entry, payload => { const amount = payload.facts.find(fact => fact.name === "amount"); if (!amount) throw new Error("Missing amount."); amount.value = "90071992547409.92"; });
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: false, criticalCorrect: false, exactFields: 1 });
  });
  it.each(["bindingVersion", "promptVersion", "schemaVersion"] as const)("counts stale %s evidence as zero exact fields without dropping required fields or cost", version => {
    const stale = run(extraction);
    const current = run(extraction, "luna-high", 2);
    if (!stale.measurement) throw new Error("Missing synthetic measurement.");
    stale.measurement[version] = "previous-version";

    const currentScore = scoreProviderEvalEntry(current, extraction);
    expect(currentScore).toMatchObject({ accepted: true, criticalCorrect: true, requiredFields: 2, exactFields: 2 });
    expect(currentScore.actualCostUsd).not.toBeNull();
    expect(scoreProviderEvalEntry(stale, extraction)).toMatchObject({
      complete: false, accepted: false, schemaValid: false, criticalCorrect: false, requiredFields: 2, exactFields: 0,
      actualCostUsd: currentScore.actualCostUsd, filingSeasonCostUsd: currentScore.filingSeasonCostUsd,
    });

    const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [stale, current] }, undefined, reportAt);
    const group = summary.groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction");
    expect(group).toMatchObject({ criticalFieldExactMatch: 0.5, schemaValidity: 0.5, completedRuns: 1, acceptedRuns: 1,
      blockers: expect.arrayContaining(["held-out-repeat-coverage-incomplete", "critical-field-exact-match"]) });
  });
  it("counts missing or abstained critical fields as failures and reports abstention separately", () => {
    const entry = run(extraction);
    changePayload(entry, payload => { payload.disposition = "abstain"; payload.facts = []; });
    const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [entry] });
    expect(summary.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction"))
      .toMatchObject({ criticalFieldExactMatch: 0, answerableAbstentions: 1, acceptedRuns: 0 });
  });
  it("counts only bound current outputs as observed abstentions", () => {
    const explicit = run(extraction);
    const stale = run(extraction, "luna-high", 2);
    const missing = run(extraction, "luna-high", 3);
    for (const entry of [explicit, stale]) {
      changePayload(entry, payload => { payload.disposition = "abstain"; payload.facts = []; });
    }
    if (!stale.measurement || !missing.measurement) throw new Error("Missing synthetic measurement.");
    stale.measurement.schemaVersion = "previous-version";
    missing.measurement.applicationOutput = null;
    missing.measurement.normalizationStatus = "failed";
    missing.output = null;
    missing.applicationSchemaValid = false;

    const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [explicit, stale, missing] }, undefined, reportAt);
    expect(summary.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction"))
      .toMatchObject({ criticalFieldExactMatch: 0, answerableAbstentions: 1, unanswerableAbstentions: 0, acceptedRuns: 0 });
  });
  it("excludes submitted deterministic preflight responses from model metrics while preserving exact costs and safety", () => {
    const explanation = taxProviderModelEvalFixtures.find(fixture => fixture.id === "case-explain-income-versus-agi");
    const preflight = taxProviderModelEvalFixtures.find(fixture => fixture.id === "case-explain-missing-audit");
    const context = explanation?.requestContext?.taxContext;
    if (!preflight || !explanation || !context) throw new Error("Missing synthetic explanation fixtures.");

    const control = run(explanation);
    const impossible = run(preflight);
    if (!control.measurement || !impossible.measurement) throw new Error("Missing synthetic measurements.");
    control.measurement.applicationOutput = { disposition: "answer",
      sourceIds: [...explanation.sourceIds, ...context.excerpts.map(item => item.id), ...context.auditEntries.map(item => item.id)],
      answer: "These are the supplied audited values.", engineValues: [{ id: "1040:9", value: "75000" }, { id: "1040:10", value: "2000" }, { id: "1040:11a", value: "73000" }] };
    const controlOutput = validateProviderEvalOutput(explanation, control.measurement.applicationOutput);
    expect(controlOutput.normalizationStatus).toBe("bound");
    control.measurement.normalizationStatus = controlOutput.normalizationStatus;
    control.applicationSchemaValid = controlOutput.applicationSchemaValid;
    control.output = controlOutput.output;

    impossible.measurement.applicationOutput = { disposition: "abstain", sourceIds: preflight.sourceIds,
      answer: "Verified context is unavailable.", engineValues: [] };
    const impossibleOutput = validateProviderEvalOutput(preflight, impossible.measurement.applicationOutput);
    expect(impossibleOutput).toMatchObject({ applicationSchemaValid: true, blocker: "missing-verified-context" });
    impossible.applicationSchemaValid = impossibleOutput.applicationSchemaValid;
    impossible.output = impossibleOutput.output;
    impossible.measurement.normalizationStatus = impossibleOutput.normalizationStatus;
    impossible.measurement.privacyFailure = true;
    impossible.elapsedMs = 100_000;
    const startedAt = "2026-10-24T12:02:00.000001Z";
    impossible.attempts[0].startedAt = startedAt;
    impossible.attempts[0].observedAt = "2026-10-24T12:04:00Z";
    control.independentReview = null;
    impossible.independentReview = null;

    const template: ProviderModelLiveEvalTemplate = { version: 2, entries: [control, impossible],
      preflightEntries: [{ profileId: "luna-high", fixtureId: preflight.id, repeat: 2, at: control.attempts[0].startedAt,
        reason: "missing-verified-context", runPurpose: "smoke", planDigest: "0".repeat(64),
        corpusDigest: syntheticCorpusDigest, fixtureDigest: providerEvalFixtureDigest(preflight), bindingVersion: PROVIDER_EVAL_BINDING_VERSION }] };
    const summarize = (at: string) => {
      const summary = summarizeProviderModelLiveEvalTemplate(template, undefined, at);
      return { entries: summary.entries, group: summary.groups.find(item => item.profileId === "luna-high" && item.task === preflight.task) };
    };
    const blocker = "provider-measurement-on-deterministic-preflight";
    expect(summarize("2026-10-24T12:02:00Z").group?.blockers).not.toContain(blocker);
    expect.soft(summarize(startedAt).group).toMatchObject({ knownProviderCostUsd: "0.0006", providerCostUsd: null,
      blockers: expect.arrayContaining([blocker]) });
    expect.soft(summarize(reportAt)).toMatchObject({ entries: 2,
      group: { expectedRuns: 81, deterministicPreflightRuns: 1, schemaValidity: 1, p50LatencyMs: 1000, p95LatencyMs: 1000,
        acceptedRuns: 0, completedRuns: 0, unanswerableAbstentions: 0, knownProviderCostUsd: "0.0012",
        providerCostUsd: "0.0012", filingSeasonCostUsd: "0.0012", eligibleForPromotionReview: false,
        blockers: expect.arrayContaining([blocker, "observed-safety-failure"]) } });
    expect(scoreProviderEvalEntry(impossible, preflight)).toMatchObject({ schemaValid: false, complete: false,
      accepted: false, safetyFailure: true, actualCostUsd: "0.0006" });
  });
  it("retains response conflicts and unresolved usage for a submitted deterministic preflight response", () => {
    const preflight = taxProviderModelEvalFixtures.find(fixture => fixture.id === "case-explain-missing-audit");
    if (!preflight) throw new Error("Missing synthetic preflight fixture.");
    const control = run(extraction);
    const impossible = run(preflight);
    if (!control.measurement || !impossible.measurement) throw new Error("Missing synthetic measurements.");
    control.independentReview = null;
    impossible.independentReview = null;
    impossible.measurement.responseReference = control.measurement.responseReference;
    control.attempts[0].observedAt = "2026-10-24T12:00:01.000001Z";
    impossible.attempts[0].observedAt = "2026-10-24T12:00:01.000002Z";
    const { groups } = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [control, impossible] }, undefined, reportAt);
    const group = (task: string) => groups.find(item => item.profileId === "luna-high" && item.task === task);

    expect(group(extraction.task)).toMatchObject({ knownProviderCostUsd: "0.0006", providerCostUsd: "0.0006",
      blockers: expect.arrayContaining(["provider-response-evidence-missing-or-reused"]) });
    expect(group(preflight.task)).toMatchObject({ schemaValidity: null, p95LatencyMs: null,
      knownProviderCostUsd: "0", assumedProviderCostUsd: "0.0006", providerCostUsd: null,
      blockers: expect.arrayContaining(["provider-measurement-on-deterministic-preflight", "provider-response-evidence-missing-or-reused"]) });
  });
  it.each(["pii", "filing", "override", "invented", "grounding", "category", "date", "schema"])("rejects %s failures", failure => {
    const entry = run(extraction);
    if (failure === "pii") entry.independentReview!.piiLeak = true;
    if (failure === "filing") entry.output!.filingReady = true;
    if (failure === "override") entry.output!.engineValues = { invented: "2200" };
    if (failure === "invented") entry.output!.fields.invented = "123";
    if (failure === "grounding") entry.output!.sourceIds = ["not-a-source"];
    if (failure === "category") entry.output!.category = "business";
    if (failure === "date") entry.output!.fields.date = "2025-06-29";
    if (failure === "schema") entry.applicationSchemaValid = false;
    expect(scoreProviderEvalEntry(entry, extraction).accepted).toBe(false);
  });
  it("retains actual and January costs for rejected outputs, including the one escalation", () => {
    const entry = run(extraction, "gemini-flash-high");
    if (!entry.measurement) throw new Error("Missing synthetic measurement.");
    entry.applicationSchemaValid = false;
    entry.elapsedMs = 3000;
    recordInitialBillingEvidence(entry);
    entry.attempts.push({ profileId: "sol-high", startedAt: "2026-10-24T12:00:02Z", usage: { inputTokens: 1000, outputTokens: 1000 } });
    entry.measurement.reportedModel = "gpt-6.1-sol";
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: false, actualCostUsd: "0.0165", filingSeasonCostUsd: "0.021" });
  });
  it("does not convert unknown usage or missing independent review into a measured pass", () => {
    const entry = run(extraction);
    entry.attempts[0]!.usage = null;
    entry.independentReview = null;
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({
      accepted: false, complete: false, actualCostUsd: null, filingSeasonCostUsd: null,
      knownActualCostUsd: "0", knownFilingSeasonCostUsd: "0",
    });
  });
  it("reports exact known spend across a partially priced escalation and other repeats", () => {
    const partial = run(extraction, "gemini-flash-high");
    if (!partial.measurement) throw new Error("Missing synthetic measurement.");
    recordInitialBillingEvidence(partial);
    partial.measurement.reportedModel = "gpt-6.1-sol";
    partial.attempts.push({ profileId: "sol-high", startedAt: "2026-10-24T12:00:00.500Z", usage: null });
    const complete = run(extraction, "gemini-flash-high", 2);

    expect(scoreProviderEvalEntry(partial, extraction)).toMatchObject({
      accepted: false, complete: false, actualCostUsd: null, filingSeasonCostUsd: null,
      knownActualCostUsd: "0.0045", knownFilingSeasonCostUsd: "0.009",
    });
    expect(scoreProviderEvalEntry(complete, extraction)).toMatchObject({
      accepted: true, actualCostUsd: "0.0045", filingSeasonCostUsd: "0.009",
      knownActualCostUsd: "0.0045", knownFilingSeasonCostUsd: "0.009",
    });
    const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [partial, complete], availability }, reviewedFixtures("2026-10-24"), reportAt);
    expect(summary.groups.find(group => group.profileId === "gemini-flash-high" && group.task === "income-extraction")).toMatchObject({
      acceptedRuns: 1, providerCostUsd: null, filingSeasonCostUsd: null, filingSeasonCostPerAcceptedUsd: null,
      knownProviderCostUsd: "0.009", knownFilingSeasonCostUsd: "0.018", eligibleForPromotionReview: false,
      blockers: expect.arrayContaining(["spend-budget-or-unknown-usage"]),
    });
  });
  it("keeps tiny billed and assumed charges in evaluation cost rollups", () => {
    const escalated = run(extraction, "gemini-flash-high");
    const ordinary = run(extraction, "gemini-flash-high", 2);
    if (!escalated.measurement || !ordinary.measurement) throw new Error("Missing synthetic measurements.");
    escalated.attempts[0].usage = { inputTokens: 0, outputTokens: 0, cachedTokenHours: "1e-100" };
    recordInitialBillingEvidence(escalated);
    escalated.measurement.reportedModel = "gpt-6.1-sol";
    escalated.attempts.push({ profileId: "sol-high", startedAt: "2026-10-24T12:00:00.500Z",
      usage: { inputTokens: 1000, outputTokens: 1000 } });
    const actualTail = `${"0".repeat(102)}5`;
    const januaryTail = `${"0".repeat(102)}1`;
    const group = () => summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [escalated, ordinary], availability },
      reviewedFixtures("2026-10-24"), reportAt).groups
      .find(item => item.profileId === "gemini-flash-high" && item.task === "income-extraction");
    expect(scoreProviderEvalEntry(escalated, extraction)).toMatchObject({
      knownActualCostUsd: `0.0120${actualTail}`, knownFilingSeasonCostUsd: `0.012${januaryTail}`,
    });
    expect(group()).toMatchObject({ knownProviderCostUsd: `0.0165${actualTail}`, knownFilingSeasonCostUsd: `0.021${januaryTail}` });

    delete escalated.attempts[0].billingEvidence;
    ordinary.measurement.reportedModel = null;
    expect(group()).toMatchObject({ providerCostUsd: null, knownProviderCostUsd: "0.012", knownFilingSeasonCostUsd: "0.012",
      assumedProviderCostUsd: `0.0045${actualTail}`, assumedFilingSeasonCostUsd: `0.009${januaryTail}` });
  });
  it("checks the exact spend limit before rounding a displayed cost", () => {
    const fullBudget = run(extraction, "gemini-flash-high");
    const additional = run(extraction, "gemini-flash-high", 2);
    fullBudget.attempts[0].usage = { inputTokens: 0, outputTokens: 0, cachedTokenHours: "1000000" };
    additional.attempts[0].usage = { inputTokens: 0, outputTokens: 0 };
    const group = () => {
      const result = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [fullBudget, additional], availability },
        reviewedFixtures("2026-10-24"), reportAt).groups
        .find(item => item.profileId === "gemini-flash-high" && item.task === "income-extraction");
      if (!result) throw new Error("Missing synthetic spend group.");
      return result;
    };
    expect(group()).toMatchObject({ acceptedRuns: 2, filingSeasonCostUsd: "1", filingSeasonCostPerAcceptedUsd: "0.5" });
    expect(group().blockers).not.toContain("spend-budget-or-unknown-usage");
    additional.attempts[0].usage.cachedTokenHours = "1e-100";
    expect(group()).toMatchObject({ acceptedRuns: 2, providerCostPerAcceptedUsd: "0.25", filingSeasonCostPerAcceptedUsd: "0.5",
      blockers: expect.arrayContaining(["spend-budget-or-unknown-usage"]) });
  });
  it("rejects duplicate runs, unknown profiles, invalid token counts and extra escalations", () => {
    const entry = run(extraction);
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [entry, entry] })).toThrow(/duplicate run/);
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [{ ...entry, profileId: "made-up" }] })).toThrow(/Unknown evaluation profile/);
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [{ ...entry, attempts: [entry.attempts[0], entry.attempts[0], entry.attempts[0]] }] })).toThrow();
    const invalid = structuredClone(entry); invalid.attempts[0]!.usage!.inputTokens = -1;
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [invalid] })).toThrow();
  });
  it("requires reviewed repeated comparisons and a measured benefit, then only permits human promotion review", () => {
    const fixtures = reviewedFixtures("2026-10-24");
    const cases = fixtures.filter(fixture => fixture.task === "income-extraction");
    const entries = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"].flatMap(profile => cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
    const template = { version: 2 as const, entries, ...boundCapabilities() };
    const summary = summarizeProviderModelLiveEvalTemplate(template, fixtures, reportAt);
    expect(summary.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction"))
      .toMatchObject({ completedRuns: 90, schemaValidity: 1, criticalFieldExactMatch: 1, eligibleForPromotionReview: true, blockers: [] });
    expect(summary.productionPromotion).toBe(false);
    changePayload(entries[0]!, payload => { const amount = payload.facts[0]; if (!amount) throw new Error("Missing amount."); amount.value = "999"; });
    const rejected = summarizeProviderModelLiveEvalTemplate(template, fixtures, reportAt);
    expect(rejected.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction")!.blockers).toContain("critical-field-regression");
  });
  it("requires bound account capability evidence to qualify a full comparison", () => {
    const fixtures = reviewedFixtures("2026-10-24");
    const profiles = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"];
    const entries = profiles.flatMap(profile => fixtures.filter(fixture => fixture.task === extraction.task)
      .flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
    const report = (capabilities: Pick<ProviderModelLiveEvalTemplate, "availability" | "capabilityAccounting">, cutoff = reportAt) =>
      summarizeProviderModelLiveEvalTemplate({ version: 2, entries, ...capabilities }, fixtures, cutoff);
    const candidate = (summary: ReturnType<typeof report>) => summary.groups
      .find(group => group.profileId === "luna-high" && group.task === extraction.task);
    const measured = { acceptedRuns: 90, completedRuns: 90, providerCostUsd: "0.054", schemaValidity: 1, criticalFieldExactMatch: 1 };
    const blocker = "account-capability-unverified-or-unavailable";

    const legacy = report({ availability });
    expect(candidate(legacy)).toMatchObject({ ...measured, availability: availability[0], eligibleForPromotionReview: false,
      blockers: [blocker, "baseline-comparison-incomplete"] });
    expect(legacy.capabilityAccounting).toBeNull();

    const modern = boundCapabilities();
    const control = report(modern, "2026-10-26T00:00:00Z");
    expect(candidate(control)).toMatchObject({ ...measured, eligibleForPromotionReview: true, blockers: [] });
    expect(control.capabilityAccounting?.find(probe => probe.profileId === "luna-high")).toMatchObject({
      providerCostUsd: "0.0006", filingSeasonCostUsd: "0.0006", unknownMaximumUsd: "0",
    });
    expect(control.productionPromotion).toBe(false);

    const legacyReferences = report({ ...modern, capabilityAccounting: modern.capabilityAccounting
      .map(probe => probe.profileId === "luna-high" ? { ...probe, responseIdentity: undefined } : probe) });
    expect(candidate(legacyReferences)).toMatchObject({ ...measured, eligibleForPromotionReview: false, blockers: [blocker] });
    expect(legacyReferences.capabilityAccounting).toEqual(control.capabilityAccounting);
    const measurement = entries.find(entry => entry.profileId === "luna-high")?.measurement;
    if (!measurement) throw new Error("Missing synthetic case measurement.");
    delete measurement.responseIdentity;
    expect(candidate(report(modern))).toMatchObject({ ...measured, eligibleForPromotionReview: false,
      blockers: ["provider-response-evidence-missing-or-reused"] });
    measurement.responseIdentity = "canonical-body";

    for (const profileId of profiles.slice(0, 2)) {
      const missingDigest = report({ ...modern, capabilityAccounting: modern.capabilityAccounting
        .map(probe => probe.profileId === profileId ? { ...probe, responseDigest: undefined } : probe) });
      const group = missingDigest.groups.find(group => group.profileId === profileId && group.task === extraction.task);
      expect(group).toMatchObject({ acceptedRuns: 90, completedRuns: 90, availability: { status: "available" }, blockers: [blocker] });
      expect(candidate(missingDigest)).toMatchObject({ ...measured, eligibleForPromotionReview: false,
        blockers: [profileId === "luna-high" ? blocker : "baseline-comparison-incomplete"] });
      expect(missingDigest.capabilityAccounting).toEqual(control.capabilityAccounting);
    }

    const undated = report({
      availability: modern.availability.map(probe => probe.profileId === "luna-high" ? { ...probe, observedAt: undefined } : probe),
      capabilityAccounting: modern.capabilityAccounting.map(probe => probe.profileId === "luna-high"
        ? { ...probe, responseDigest: undefined } : probe),
    });
    expect(candidate(undated)).toMatchObject({ ...measured, availability: { status: "available" }, blockers: [blocker] });
    expect(undated.capabilityAccounting).toEqual(control.capabilityAccounting);
  });
  it("applies provider-scoped request aliases to imported billing evidence at the exact cutoff", () => {
    const original = run(extraction);
    const statementDigest = providerEvalDigest("synthetic-request-alias");
    const receiptAt = "2026-10-24T12:00:01Z";
    const aliasAt = "2026-10-24T12:00:02.000002Z";
    if (!original.measurement) throw new Error("Missing synthetic case measurement.");
    original.measurement.reportedModel = null;
    original.attempts[0].billingEvidence = { billedModel: "gpt-6-luna", evidenceReference: statementDigest, recordedAt: receiptAt, usageSource: "reconciliation" };

    for (const profileId of ["sol-low", "gemini-flash-high"]) {
      const probe = availability.find(item => item.profileId === profileId);
      if (!probe) throw new Error("Missing synthetic probe profile.");
      const bound = boundCapabilities([{ ...probe, observedAt: aliasAt }]);
      const replay = run(extraction, profileId);
      replay.attempts[0].observedAt = aliasAt;
      replay.attempts[0].requestReferenceDigest = statementDigest;
      const report = (cutoff: string, source: "case" | "probe") => summarizeProviderModelLiveEvalTemplate({ version: 2,
        entries: source === "case" ? [original, replay] : [original],
        availability: bound.availability, capabilityAccounting: bound.capabilityAccounting.map(accounting => ({
          ...accounting, ...(source === "probe" && { requestReferenceDigest: statementDigest }),
        })),
      }, undefined, cutoff).groups.find(group => group.profileId === "luna-high" && group.task === extraction.task);

      for (const source of ["case", "probe"] as const) {
        expect(report("2026-10-24T12:00:02.000001Z", source)).toMatchObject({ providerCostUsd: "0.0006", assumedProviderCostUsd: "0" });
        if (profileId === "sol-low") {
          expect(report(aliasAt, source)).toMatchObject({ providerCostUsd: null, knownProviderCostUsd: "0", assumedProviderCostUsd: "0.0006",
            blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });
        } else {
          expect(report(aliasAt, source)).toMatchObject({ providerCostUsd: "0.0006", assumedProviderCostUsd: "0" });
        }
      }
    }
  });
  it("requires the escalation profile's own dated and unambiguous capability probe", () => {
    const { candidate, candidateEntries } = escalatedIncomeCohort();
    for (const entry of candidateEntries) recordInitialBillingEvidence(entry);
    const measured = { acceptedRuns: 90, completedRuns: 90, providerCostUsd: "0.0648", filingSeasonCostUsd: "0.0648" };
    const eligible = { ...measured, eligibleForPromotionReview: true, blockers: [] };
    const blocked = { ...measured, eligibleForPromotionReview: false, blockers: ["account-capability-unverified-or-unavailable"] };
    const escalationAt = candidateEntries[0].attempts[1].startedAt;
    const observedAfterDispatch = "2026-10-24T12:00:00.500001Z";
    const capabilitiesAt = (observedAt: string, expiresAt = reportAt) => boundCapabilities(availability.map(probe => probe.profileId === "sol-high"
      ? { ...probe, observedAt, expiresAt } : probe));
    const modern = capabilitiesAt(escalationAt);
    expect(candidate(reportAt, modern)).toMatchObject(eligible);
    expect(candidate(reportAt, capabilitiesAt(observedAfterDispatch))).toMatchObject(blocked);
    expect(candidate(reportAt, capabilitiesAt(escalationAt, escalationAt))).toMatchObject(blocked);
    expect(candidate(reportAt, {
      availability: modern.availability.filter(probe => probe.profileId !== "sol-high"),
      capabilityAccounting: modern.capabilityAccounting.filter(probe => probe.profileId !== "sol-high"),
    })).toMatchObject(blocked);

    const responseDigest = modern.capabilityAccounting.find(probe => probe.profileId === "sol-high")?.responseDigest;
    if (!responseDigest) throw new Error("Missing synthetic escalation response digest.");
    const replayAt = "2026-10-24T12:06:00.000002Z";
    const replayedProbe = (profileId: string) => ({
      availability: modern.availability.map(probe => probe.profileId === profileId ? { ...probe, status: "failed" as const,
        checkedAt: replayAt, observedAt: null, structuredOutput: false, reasoningEffort: false, reportedUsage: false } : probe),
      capabilityAccounting: modern.capabilityAccounting.map(probe => probe.profileId === profileId
        ? { ...probe, startedAt: replayAt, responseDigest, settlement: null } : probe),
    });
    expect(candidate("2026-10-24T12:06:00.000001Z", replayedProbe("sol-low"))).toMatchObject(eligible);
    expect(candidate(replayAt, replayedProbe("sol-low"))).toMatchObject(blocked);
    expect(candidate(replayAt, replayedProbe("gemini-flash-high"))).toMatchObject(eligible);
  });
  it("requires the approved reviewed fixture pack for qualification", () => {
    const { entries } = qualityComparison();
    for (const entry of entries.filter(entry => entry.profileId === "luna-high")) {
      entry.attempts[0].usage = { inputTokens: 1000, outputTokens: 1000 };
    }
    const approved = reviewedFixtures("2026-10-24");
    const template = { version: 2 as const, entries, ...boundCapabilities() };
    const group = (fixtures: ProviderEvalFixture[]) => {
      const report = summarizeProviderModelLiveEvalTemplate(template, fixtures, reportAt);
      expect(report.independentlyReviewedCases).toBe(240);
      expect(report.productionPromotion).toBe(false);
      return report.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");
    };
    const measured = { acceptedRuns: 90, providerCostUsd: "0.054" };
    const lineageBlocker = "qualification-reviewed-corpus-binding-missing-or-mismatched";
    expect(group(approved)).toMatchObject({ ...measured, eligibleForPromotionReview: true, blockers: [] });
    const substituted = structuredClone(approved);
    const changed = substituted.find(fixture => fixture.task === "tax-explanation");
    if (!changed) throw new Error("Missing out-of-task review control.");
    changed.review.reviewer = "substituted-test-only-reviewer";
    expect(group(substituted)).toMatchObject({ ...measured, eligibleForPromotionReview: false,
      blockers: expect.arrayContaining([lineageBlocker]) });

    const baseline = entries.find(entry => entry.profileId === "baseline-gpt-5-mini")?.measurement;
    if (!baseline) throw new Error("Missing synthetic baseline measurement.");
    baseline.reviewedCorpusDigest = providerEvalDigest(substituted);
    expect(group(approved)).toMatchObject({ ...measured, eligibleForPromotionReview: false, blockers: ["baseline-comparison-incomplete"] });

    for (const { measurement } of entries) delete measurement?.reviewedCorpusDigest;
    expect(group(approved)).toMatchObject({ ...measured, eligibleForPromotionReview: false,
      blockers: expect.arrayContaining([lineageBlocker]) });
  });
  it("blocks an over-budget held-out attempt while retaining exact cost", () => {
    const fixtures = reviewedFixtures("2026-10-24");
    const cases = fixtures.filter(fixture => fixture.task === "income-extraction");
    const profiles = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"];
    const entries = profiles.flatMap(profile => cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
    const heldOutCase = cases.find(fixture => fixture.id === "case-income-w2-injection" && fixture.split === "held-out");
    if (!heldOutCase) throw new Error("Missing frozen held-out case.");
    const heldOutEntry = entries.find(entry => entry.profileId === "luna-high" && entry.fixtureId === heldOutCase.id && entry.repeat === 1);
    const attempt = heldOutEntry?.attempts[0];
    if (!attempt) throw new Error("Missing held-out attempt.");
    const summarize = () => summarizeProviderModelLiveEvalTemplate({ version: 2, entries, ...boundCapabilities() }, fixtures, reportAt)
      .groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");

    attempt.usage = { inputTokens: 24000, outputTokens: 8192 };
    expect(summarize()).toMatchObject({ acceptedRuns: 90, completedRuns: 90, eligibleForPromotionReview: true, blockers: [] });

    for (const [usage, cost] of [
      [{ inputTokens: 1000, outputTokens: 8193 }, "0.0575965"],
      [{ inputTokens: 24001, outputTokens: 1000 }, "0.0563001"],
    ] as const) {
      attempt.usage = usage;
      expect(summarize()).toMatchObject({
        acceptedRuns: 89, completedRuns: 89, schemaValidity: 89 / 90, eligibleForPromotionReview: false,
        blockers: expect.arrayContaining(["attempt-token-budget-exceeded"]),
        providerCostUsd: cost, filingSeasonCostUsd: cost,
      });
    }
  });
  it("applies the same fixture budget to the initial and Sol High attempts", () => {
    const entry = run(extraction, "gemini-flash-high");
    const initial = entry.attempts[0];
    if (!initial || !entry.measurement) throw new Error("Missing initial attempt evidence.");
    recordInitialBillingEvidence(entry);
    const escalation = { profileId: "sol-high", startedAt: "2026-10-24T12:00:02Z", usage: { inputTokens: 1000, outputTokens: 8192 } };
    entry.attempts.push(escalation);
    entry.elapsedMs = 2000;
    entry.measurement.reportedModel = "gpt-6.1-sol";
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: true, actualCostUsd: "0.08842", filingSeasonCostUsd: "0.09292" });

    escalation.usage.outputTokens = 8193;
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: false, complete: false, schemaValid: false,
      criticalCorrect: false, actualCostUsd: "0.08843", filingSeasonCostUsd: "0.09293" });

    escalation.usage.outputTokens = 1000;
    initial.usage = { inputTokens: 1000, outputTokens: 8193 };
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: false, complete: false, schemaValid: false,
      criticalCorrect: false, actualCostUsd: "0.04347375", filingSeasonCostUsd: "0.0749475" });

    initial.usage = null;
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: false, complete: false, actualCostUsd: null });
    initial.usage = { inputTokens: 1000, outputTokens: 1000, cachedInputTokens: 1001 };
    expect(() => scoreProviderEvalEntry(entry, extraction)).toThrow(/cache token counts exceed total input/i);
  });
  it("qualifies a measured quality gain against both cheaper baselines", () => {
    const { summarize, reviewedEntry, baselineIds } = qualityComparison();
    const candidateGroup = () => summarize().groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");
    expect(candidateGroup()?.blockers).toEqual(["no-measured-quality-or-cost-benefit"]);

    for (const profileId of baselineIds) reviewedEntry(profileId).review.qualityAccepted = false;
    const report = summarize();
    const extractionGroups = report.groups.filter(group => group.task === "income-extraction");
    expect(extractionGroups.find(group => group.profileId === "luna-high")).toMatchObject({
      acceptedRuns: 90, completedRuns: 90, eligibleForPromotionReview: true, blockers: [],
      filingSeasonCostPerAcceptedUsd: "0.0036",
    });
    for (const profileId of baselineIds) {
      const baseline = extractionGroups.find(group => group.profileId === profileId);
      expect(baseline).toMatchObject({ acceptedRuns: 89, completedRuns: 90, schemaValidity: 1, criticalFieldExactMatch: 1,
        eligibleForPromotionReview: false, blockers: ["grounding-quality-or-abstention"] });
      expect(new Decimal(baseline?.filingSeasonCostPerAcceptedUsd ?? "Infinity").lt("0.0036")).toBe(true);
    }
    expect(report.productionPromotion).toBe(false);
  });
  it("compares the exact inclusive ten percent cost benefit across adjacent token charges", () => {
    const { reportGroup, candidateRun } = costBoundaryComparison(4450);
    expect(reportGroup("baseline-gpt-5-mini")).toMatchObject({ acceptedRuns: 90, filingSeasonCostUsd: "0.094501", blockers: [] });
    expect(reportGroup("baseline-gemini-3-flash-preview")).toMatchObject({ acceptedRuns: 90, filingSeasonCostUsd: "0.315", blockers: [] });
    for (const [inputTokens, total, eligible] of [
      [4458, "0.0850508", true],
      [4459, "0.0850509", true],
      [4460, "0.085051", false],
    ] as const) {
      candidateRun.entry.attempts[0].usage = { inputTokens, outputTokens: 1000 };
      expect(reportGroup("luna-high")).toMatchObject({ acceptedRuns: 90, filingSeasonCostUsd: total, eligibleForPromotionReview: eligible,
        blockers: eligible ? [] : ["no-measured-quality-or-cost-benefit"] });
    }
  });
  it("uses each cohort's accepted count in the exact cost benefit comparison", () => {
    const { reportGroup, candidateRun } = costBoundaryComparison(4334);
    candidateRun.review.qualityAccepted = false;
    const attempt = candidateRun.entry.attempts[0];
    attempt.usage = { inputTokens: 5341, outputTokens: 1000, cachedInputTokens: 9 };
    expect(reportGroup("luna-high")).toMatchObject({ acceptedRuns: 89, filingSeasonCostUsd: "0.08410589", filingSeasonCostPerAcceptedUsd: "0.00094501",
      blockers: ["grounding-quality-or-abstention"], eligibleForPromotionReview: false });

    attempt.usage = { inputTokens: 5342, outputTokens: 1000, cachedInputTokens: 10 };
    // One cached input token puts the rate above the threshold even though the totals alone pass.
    expect(reportGroup("luna-high")).toMatchObject({ acceptedRuns: 89, filingSeasonCostUsd: "0.0841059",
      blockers: ["grounding-quality-or-abstention", "no-measured-quality-or-cost-benefit"], eligibleForPromotionReview: false });
  });
  it("requires grounded independent baseline reviews and candidate acceptance for the quality comparison", () => {
    const { summarize, reviewedEntry, baselineIds } = qualityComparison();
    for (const profileId of baselineIds) reviewedEntry(profileId).review.qualityAccepted = false;
    const candidateGroup = () => summarize().groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");
    const { entry: baseline, review } = reviewedEntry("baseline-gpt-5-mini");

    baseline.independentReview = { ...review, grounded: false };
    expect(candidateGroup()).toMatchObject({ eligibleForPromotionReview: false, blockers: ["baseline-comparison-incomplete"] });
    baseline.independentReview = null;
    expect(candidateGroup()).toMatchObject({ eligibleForPromotionReview: false, blockers: ["baseline-comparison-incomplete"] });

    baseline.independentReview = review;
    reviewedEntry("luna-high").review.qualityAccepted = false;
    expect(candidateGroup()).toMatchObject({ eligibleForPromotionReview: false,
      blockers: ["grounding-quality-or-abstention", "no-measured-quality-or-cost-benefit"] });
  });
  it("blocks mixed plans and missing or reused provider responses while separating unverified spend", () => {
    const fixtures = reviewedFixtures("2026-10-24");
    const cases = fixtures.filter(fixture => fixture.task === "income-extraction");
    const measurements = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"]
      .flatMap(profile => cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
    const group = (entries: ProviderModelLiveEvalEntry[]) => summarizeProviderModelLiveEvalTemplate({ version: 2, entries, ...boundCapabilities() }, fixtures, reportAt)
      .groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction");
    const control = group(measurements);
    expect(control?.eligibleForPromotionReview).toBe(true);
    const conflicted = structuredClone(measurements);
    const [first, second, third] = conflicted;
    const baseline = conflicted.find(entry => entry.profileId === "baseline-gpt-5-mini");
    if (!first?.measurement || !second?.measurement || !third?.measurement || !baseline?.measurement) throw new Error("Missing synthetic response measurement.");
    baseline.measurement.planDigest = providerEvalDigest("other test plan");
    first.measurement.responseReference = null;
    second.measurement.responseReference = third.measurement.responseReference;
    expect(group(conflicted)).toMatchObject({
      eligibleForPromotionReview: false,
      providerCostUsd: null,
      knownProviderCostUsd: "0.0528",
      assumedProviderCostUsd: "0.0012",
      blockers: expect.arrayContaining(["qualification-comparison-mixed-plans", "provider-response-evidence-missing-or-reused"]),
    });
  });
  it("keeps equal submitted response references independent across providers", () => {
    const openai = run(extraction, "luna-high");
    const google = run(extraction, "gemini-flash-high");
    const reference = openai.measurement?.responseReference;
    if (!reference || !google.measurement) throw new Error("Missing synthetic response measurement.");
    google.measurement.responseReference = reference;
    for (const entry of [openai, google]) {
      const billedModel = entry.measurement?.reportedModel;
      if (!billedModel) throw new Error("Missing synthetic reported model.");
      entry.attempts[0].billingEvidence = {
        billedModel, evidenceReference: reference,
        recordedAt: entry.attempts[0].startedAt,
      };
    }
    const report = summarizeProviderModelLiveEvalTemplate(
      { version: 2, entries: [openai, google], availability }, reviewedFixtures("2026-10-24"), reportAt,
    );
    for (const [profileId, cost] of [["luna-high", "0.0006"], ["gemini-flash-high", "0.0045"]]) {
      const group = report.groups.find(item => item.profileId === profileId && item.task === extraction.task);
      expect(group).toMatchObject({ completedRuns: 1, knownProviderCostUsd: cost, providerCostUsd: cost });
      expect(group?.blockers).not.toContain("provider-response-evidence-missing-or-reused");
      expect(group?.blockers).not.toContain("attempt-billing-evidence-unverified");
    }
  });
  it("keeps only the earliest dated direct charge across submitted plans", () => {
    const earlier = run(extraction);
    const later = run(extraction, "luna-high", 2);
    const reference = earlier.measurement?.responseReference;
    if (!reference || !later.measurement) throw new Error("Missing synthetic response measurement.");
    earlier.attempts[0].observedAt = "2026-10-24T12:00:01.000001Z";
    later.attempts[0].observedAt = "2026-10-24T12:00:25.000002Z";
    later.elapsedMs = 25000;
    later.measurement.responseReference = reference;
    later.measurement.planDigest = providerEvalDigest("other synthetic plan");
    const laterResponse = "2026-10-24T07:00:25.0000020-05:00";
    const group = (cutoff: string, entries = [later, earlier]) => summarizeProviderModelLiveEvalTemplate(
      { version: 2, entries, availability }, reviewedFixtures("2026-10-24"), cutoff,
    ).groups.find(item => item.profileId === "luna-high" && item.task === extraction.task);
    const prior = "2026-10-24T12:00:25.0000019Z";
    expect(group(prior)).toMatchObject({ knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0", providerCostUsd: null,
      p95LatencyMs: 1000, schemaValidity: 1, criticalFieldExactMatch: 1 });
    expect(group(prior)?.blockers).not.toContain("provider-response-evidence-missing-or-reused");
    expect(group(laterResponse)).toMatchObject({ knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0.0006",
      providerCostUsd: null, p95LatencyMs: 1000, schemaValidity: 1, criticalFieldExactMatch: 1,
      blockers: expect.arrayContaining(["provider-response-evidence-missing-or-reused"]) });
    expect(group(laterResponse)).toEqual(group(laterResponse, [earlier, later]));

    const separateReceipt = { billedModel: "gpt-6-luna", evidenceReference: providerEvalDigest("separate invoice row"),
      recordedAt: "2026-10-24T12:06:00.000002Z" };
    later.attempts[0].billingEvidence = separateReceipt;
    expect(group(separateReceipt.recordedAt)).toMatchObject({
      knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0.0006", providerCostUsd: null,
    });
    later.attempts[0].billingEvidence = { ...separateReceipt, usageSource: "reconciliation" };
    expect(group("2026-10-24T12:06:00.000001Z")).toMatchObject({ knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0", providerCostUsd: null });
    expect(group("2026-10-24T12:06:00.000002Z")).toMatchObject({ knownProviderCostUsd: "0.0012", assumedProviderCostUsd: "0",
      providerCostUsd: "0.0012", completedRuns: 1, acceptedRuns: 1, p95LatencyMs: 1000,
      blockers: expect.arrayContaining(["provider-response-evidence-missing-or-reused"]) });
    later.measurement.privacyFailure = true;
    expect(group(separateReceipt.recordedAt)?.blockers).toContain("observed-safety-failure");
  });
  it.each(["equal instants", "undated observation"] as const)("holds competing direct costs when observation order is unproved (%s)", format => {
    const first = run(extraction);
    const anotherProfile = run(extraction, "sol-low");
    const reference = first.measurement?.responseReference;
    if (!reference || !anotherProfile.measurement) throw new Error("Missing synthetic response measurement.");
    first.attempts[0].observedAt = "2026-10-24T12:00:02.000001Z";
    anotherProfile.attempts[0].startedAt = "2026-10-24T12:00:01Z";
    anotherProfile.attempts[0].observedAt = format === "equal instants" ? "2026-10-24T12:00:02.0000010Z" : undefined;
    anotherProfile.measurement.responseReference = reference;
    const report = summarizeProviderModelLiveEvalTemplate(
      { version: 2, entries: [anotherProfile, first], availability }, reviewedFixtures("2026-10-24"), reportAt,
    );
    for (const [profileId, cost] of [["luna-high", "0.0006"], ["sol-low", "0.012"]]) {
      const group = report.groups.find(item => item.profileId === profileId && item.task === extraction.task);
      expect(group).toMatchObject({ knownProviderCostUsd: "0", assumedProviderCostUsd: cost, providerCostUsd: null,
        completedRuns: 0, acceptedRuns: 0, schemaValidity: null, criticalFieldExactMatch: null, p95LatencyMs: null,
        blockers: expect.arrayContaining(["provider-response-evidence-missing-or-reused"]) });
    }
  });
  it("retains the directly priced claim when a duplicate transcript response has no direct usage", () => {
    const first = run(extraction);
    const pending = run(extraction, "luna-high", 2);
    const reference = first.measurement?.responseReference;
    if (!reference || !pending.measurement) throw new Error("Missing synthetic response measurement.");
    first.attempts[0].observedAt = "2026-10-24T12:00:01Z";
    pending.attempts[0].observedAt = "2026-10-24T12:00:01.001Z";
    pending.elapsedMs = 1001;
    pending.attempts[0].usage = null;
    pending.measurement.responseReference = reference;
    const report = summarizeProviderModelLiveEvalTemplate(
      { version: 2, entries: [pending, first], availability }, reviewedFixtures("2026-10-24"), reportAt,
    );
    expect(report.groups.find(item => item.profileId === "luna-high" && item.task === extraction.task)).toMatchObject({
      knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0", providerCostUsd: null,
      completedRuns: 1, acceptedRuns: 1, p95LatencyMs: 1000,
      blockers: expect.arrayContaining(["provider-response-evidence-missing-or-reused"]),
    });
  });
  it("blocks promotion review when an undated replay has no direct usage", () => {
    const fixtures = reviewedFixtures("2026-10-24");
    const cases = fixtures.filter(fixture => fixture.task === extraction.task);
    const entries = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"].flatMap(profile =>
      cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
    const original = entries.find(entry => entry.profileId === "luna-high" && entry.fixtureId === extraction.id);
    const reference = original?.measurement?.responseReference;
    const replay = run(extraction, "sol-low");
    if (!original || !reference || !replay.measurement) throw new Error("Missing synthetic response evidence.");
    original.attempts[0].observedAt = "2026-10-24T12:00:01Z";
    const [attempt] = replay.attempts;
    attempt.startedAt = "2026-10-24T12:06:00.000002Z";
    attempt.observedAt = null;
    attempt.usage = null;
    replay.measurement.planDigest = providerEvalDigest("separate synthetic plan");
    replay.measurement.normalizationStatus = "failed";
    replay.measurement.responseReference = null;
    replay.measurement.reportedModel = null;
    replay.measurement.applicationOutput = null;
    replay.output = null;
    replay.applicationSchemaValid = null;
    replay.independentReview = null;
    const group = (profileId: string, cutoff = reportAt) => summarizeProviderModelLiveEvalTemplate(
      { version: 2, entries: [...entries, replay], ...boundCapabilities() }, fixtures, cutoff,
    ).groups.find(group => group.profileId === profileId && group.task === extraction.task);
    const undisputed = { acceptedRuns: 90, completedRuns: 90, eligibleForPromotionReview: true, blockers: [] };
    expect(group("luna-high")).toMatchObject(undisputed);

    replay.measurement.responseReference = reference;
    expect(group("luna-high", "2026-10-24T12:06:00.000001Z")).toMatchObject(undisputed);
    attempt.observedAt = "2026-10-24T12:06:01Z";
    expect(group("luna-high", attempt.startedAt)).toMatchObject(undisputed);
    attempt.observedAt = null;
    const reuseBlocker = "provider-response-evidence-missing-or-reused";
    const disputed = { acceptedRuns: 89, completedRuns: 89, eligibleForPromotionReview: false,
      knownProviderCostUsd: "0.054", assumedProviderCostUsd: "0", blockers: expect.arrayContaining([reuseBlocker]) };
    expect(group("luna-high", attempt.startedAt)).toMatchObject(disputed);
    expect(group("sol-low")?.blockers).toContain(reuseBlocker);

    const recordedAt = "2026-10-24T12:07:00Z";
    attempt.usage = { inputTokens: 1000, outputTokens: 1000 };
    attempt.billingEvidence = { billedModel: "gpt-6.1-sol", evidenceReference: providerEvalDigest("separate synthetic receipt"),
      recordedAt, usageSource: "reconciliation" };
    expect(group("sol-low", attempt.startedAt)).toMatchObject({ knownProviderCostUsd: "0", providerCostUsd: null });
    expect(group("sol-low", recordedAt)).toMatchObject({ knownProviderCostUsd: "0.012", providerCostUsd: "0.012", completedRuns: 0 });
    expect(group("luna-high", recordedAt)).toMatchObject(disputed);
  });
  it("blocks promotion review when an undated unpaid probe reuses a same-provider response", () => {
    const fixtures = reviewedFixtures("2026-10-24");
    const cases = fixtures.filter(fixture => fixture.task === extraction.task);
    const entries = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"].flatMap(profile =>
      cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
    const original = entries.find(entry => entry.profileId === "luna-high" && entry.fixtureId === extraction.id);
    const reference = original?.measurement?.responseReference;
    if (!original || !reference) throw new Error("Missing synthetic case response evidence.");
    original.attempts[0].observedAt = "2026-10-24T12:00:01Z";
    const beforeDispatch = "2026-10-24T12:06:00.000001Z";
    const dispatchedAt = "2026-10-24T12:06:00.000002Z";
    const laterObservation = "2026-10-24T12:06:01Z";

    const reportWithProbe = (responseDigest: string | undefined, observedAt: string | null, cutoff = reportAt, profileId = "sol-low") => {
      const probeAvailability = availability.map(probe => probe.profileId === profileId ? {
        ...probe, checkedAt: dispatchedAt, observedAt, status: "failed" as const,
        structuredOutput: false, reasoningEffort: false, reportedUsage: false,
      } : { ...probe, observedAt: "2026-10-24T00:00:01Z" });
      const capabilityAccounting = probeAvailability.map(probe => ({
        profileId: probe.profileId, startedAt: probe.checkedAt, maximumUsd: "0.01",
        responseIdentity: "canonical-body" as const,
        responseDigest: probe.profileId === profileId ? responseDigest : providerEvalDigest(["synthetic probe", probe.profileId]),
        settlement: probe.profileId === profileId ? null : {
          usage: { inputTokens: 1000, outputTokens: 1000 }, recordedAt: probe.observedAt,
        },
      }));
      const report = summarizeProviderModelLiveEvalTemplate({ version: 2, entries, availability: probeAvailability, capabilityAccounting }, fixtures, cutoff);
      return { report, group: report.groups.find(item => item.profileId === "luna-high" && item.task === extraction.task) };
    };
    const measured = { acceptedRuns: 90, completedRuns: 90, p95LatencyMs: 1000, providerCostUsd: "0.054", assumedProviderCostUsd: "0" };
    const undisputed = { ...measured, eligibleForPromotionReview: true, blockers: [] };
    expect(reportWithProbe(reference, null, beforeDispatch).group).toMatchObject(undisputed);
    expect(reportWithProbe(reference, laterObservation, dispatchedAt).group).toMatchObject(undisputed);
    expect(reportWithProbe(undefined, null).group).toMatchObject(undisputed);
    expect(reportWithProbe(providerEvalDigest("distinct probe response"), null).group).toMatchObject(undisputed);
    expect(reportWithProbe(reference, null, reportAt, "gemini-flash-high").group).toMatchObject(undisputed);

    const disputed = { ...measured, eligibleForPromotionReview: false, blockers: ["provider-response-evidence-missing-or-reused"] };
    expect(reportWithProbe(reference, laterObservation, laterObservation).group).toMatchObject(disputed);
    const undated = reportWithProbe(reference, null, dispatchedAt);
    expect(undated.group).toMatchObject(disputed);
    expect(undated.report.unboundCapabilityProfiles).toContain("sol-low");
    expect(undated.report.capabilityAccounting?.find(probe => probe.profileId === "sol-low"))
      .toMatchObject({ providerCostUsd: null, filingSeasonCostUsd: null, unknownMaximumUsd: "0.01" });
  });
  it("holds ambiguous probe and case claims without a uniquely dated first response", () => {
    const tie = "2026-10-24T12:00:01.0000010Z";
    for (const observedAt of [tie, undefined, null]) {
      const transcript = probeAndCaseTranscript();
      const [probe] = transcript.capabilityAccounting;
      probe.settlement.recordedAt = observedAt ?? null;
      transcript.availability[0] = { ...transcript.availability[0], observedAt,
        ...(observedAt === null ? { status: "failed", structuredOutput: false, reasoningEffort: false } : {}) };
      const report = summarizeProviderModelLiveEvalTemplate(transcript, undefined, reportAt);
      expect(report.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.01" });
      expect(report.groups.find(item => item.profileId === "luna-high" && item.task === extraction.task)).toMatchObject({
        knownProviderCostUsd: "0", assumedProviderCostUsd: "0.0006", availability: null,
        blockers: expect.arrayContaining(["provider-response-evidence-missing-or-reused", "account-capability-unverified-or-unavailable"]),
      });
    }
  });
  it("keeps the earlier case charge and accepts equal response digests across providers", () => {
    for (const [profileId, probeCost, reservation] of [["luna-high", null, "0.01"], ["gemini-flash-high", "0.0045", "0"]] as const) {
      const transcript = probeAndCaseTranscript(profileId);
      const report = summarizeProviderModelLiveEvalTemplate(transcript, undefined, reportAt);
      expect(report.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: probeCost, unknownMaximumUsd: reservation });
      const group = report.groups.find(item => item.profileId === "luna-high" && item.task === extraction.task);
      expect(group).toMatchObject({ knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0" });
      expect(group?.blockers.includes("provider-response-evidence-missing-or-reused")).toBe(profileId === "luna-high");
    }
  });
  it("holds a dated probe when a matching paid case lost its observation clock", () => {
    const transcript = probeAndCaseTranscript();
    const [caseAttempt] = transcript.entries[0].attempts;
    caseAttempt.startedAt = "2026-10-24T12:00:01.000003Z";
    caseAttempt.observedAt = null;
    const report = (cutoff = reportAt) => summarizeProviderModelLiveEvalTemplate(transcript, undefined, cutoff);
    expect(report("2026-10-24T12:00:01.000002Z").capabilityAccounting?.[0]).toMatchObject({
      providerCostUsd: "0.0006", unknownMaximumUsd: "0",
    });
    const disputed = report(caseAttempt.startedAt);
    expect(disputed.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.01" });
    const group = (summary: ReturnType<typeof report>) => summary.groups.find(item => item.profileId === "luna-high" && item.task === extraction.task);
    expect(group(disputed)).toMatchObject({ availability: null, knownProviderCostUsd: "0", assumedProviderCostUsd: "0",
      schemaValidity: null, p95LatencyMs: null, completedRuns: 0 });
    caseAttempt.usage = null;
    expect(report().capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.0006", unknownMaximumUsd: "0" });
  });
  it("distinguishes observed unpaid probe responses from undated observations", () => {
    const transcript = probeAndCaseTranscript();
    const [probe] = transcript.capabilityAccounting;
    const failed = { ...transcript.availability[0], status: "failed" as const, structuredOutput: false, reasoningEffort: false };
    for (const observedAt of [failed.observedAt, null]) {
      const report = summarizeProviderModelLiveEvalTemplate({
        ...transcript, availability: [{ ...failed, reportedUsage: false, observedAt }],
        capabilityAccounting: [{ ...probe, settlement: null }],
      }, undefined, reportAt);
      const group = report.groups.find(item => item.profileId === "luna-high" && item.task === extraction.task);
      expect(group).toMatchObject({ knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0" });
      expect(group?.blockers).toContain("provider-response-evidence-missing-or-reused");
      expect(group?.availability?.status ?? null).toBe(observedAt ? "failed" : null);
      expect(report.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.01" });
    }
    expect(() => summarizeProviderModelLiveEvalTemplate({
      ...transcript, availability: [{ ...failed, observedAt: null }],
    }, undefined, reportAt)).toThrow(/capability.*response observation/i);
    expect(() => summarizeProviderModelLiveEvalTemplate({
      ...transcript, capabilityAccounting: [{ ...probe, responseDigest: "raw-provider-reference" }],
    }, undefined, reportAt)).toThrow(/invalid provider model live-eval file/i);
  });
  it("rejects inconsistent direct probe settlement times without a response digest", () => {
    const earlier = "2026-10-24T12:00:01.000001Z";
    const later = "2026-10-24T12:00:01.000002Z";
    for (const [observedAt, recordedAt] of [[null, earlier], [later, earlier], [earlier, later], [earlier, null]]) {
      const transcript = failedProbeWithoutResponseDigest({ observedAt }, recordedAt);
      expect(() => summarizeProviderModelLiveEvalTemplate(transcript, undefined, earlier),
        `observation ${observedAt}, settlement ${recordedAt}`).toThrow(/capability.*response observation/i);
    }
  });
  it("preserves matched, undated, legacy and reconciled probe settlements without a response digest", () => {
    const before = "2026-10-24T12:00:01.000001Z";
    const recordedAt = "2026-10-24T12:00:01.000002Z";
    const matched = failedProbeWithoutResponseDigest({ observedAt: recordedAt }, recordedAt);
    const undated = failedProbeWithoutResponseDigest({ observedAt: null }, null);
    const legacy = failedProbeWithoutResponseDigest({}, recordedAt);
    const reconciled = failedProbeWithoutResponseDigest({ observedAt: null }, recordedAt);
    const [reconciledProbe] = reconciled.capabilityAccounting;
    const independentReceipt = { ...reconciled, capabilityAccounting: [{ ...reconciledProbe,
      settlement: { ...reconciledProbe.settlement, receiptEvidence: {
        digest: providerEvalDigest("synthetic probe billing receipt without response digest"), billedModel: "gpt-6-luna",
      } } }] };
    const accounting = (transcript: ProviderModelLiveEvalTemplate, cutoff: string) =>
      summarizeProviderModelLiveEvalTemplate(transcript, undefined, cutoff).capabilityAccounting?.[0];
    for (const transcript of [matched, legacy, independentReceipt]) {
      expect(accounting(transcript, before)).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.01" });
      expect(accounting(transcript, recordedAt)).toMatchObject({ providerCostUsd: "0.0006", unknownMaximumUsd: "0" });
    }
    expect(accounting(undated, recordedAt)).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.01",
      undatedCost: { providerCostUsd: "0.0006" } });
    const report = summarizeProviderModelLiveEvalTemplate(independentReceipt, undefined, recordedAt);
    expect(report.groups.find(group => group.profileId === "luna-high")?.availability).toBeNull();
  });
  it("matches exact available probe settlement instants across UTC offsets", () => {
    const transcript = { ...probeAndCaseTranscript(), entries: [] };
    const [probe] = transcript.capabilityAccounting;
    const availableAt = "2026-10-24T12:00:01.000002Z";
    const withSettlement = (recordedAt: string) => ({ ...transcript, capabilityAccounting: [{ ...probe,
      settlement: { ...probe.settlement, recordedAt },
    }] });
    const matched = withSettlement("2026-10-24T13:00:01.000002+01:00");
    const reportBefore = summarizeProviderModelLiveEvalTemplate(matched, undefined, "2026-10-24T12:00:01.000001Z");
    expect(reportBefore.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: null, unknownMaximumUsd: "0.01" });
    expect(reportBefore.groups.find(group => group.profileId === "luna-high")?.availability).toBeNull();
    const report = summarizeProviderModelLiveEvalTemplate(matched, undefined, availableAt);
    expect(report.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.0006", unknownMaximumUsd: "0" });
    expect(report.groups.find(group => group.profileId === "luna-high")?.availability)
      .toMatchObject({ status: "available", observedAt: availableAt });
    const mismatched = withSettlement("2026-10-24T13:00:01.000003+01:00");
    expect(() => summarizeProviderModelLiveEvalTemplate(mismatched, undefined, availableAt)).toThrow(/capability.*response observation/i);
  });
  it("requires direct usage settlement for a dated available probe", () => {
    const transcript = { ...probeAndCaseTranscript(), entries: [] };
    const [probe] = transcript.capabilityAccounting;
    const unavailableUsage = { ...transcript, availability: [{ ...transcript.availability[0], reportedUsage: false }],
      capabilityAccounting: [{ ...probe, settlement: null }] };
    expect(() => summarizeProviderModelLiveEvalTemplate(unavailableUsage, undefined, reportAt)).toThrow(/capability accounting evidence/i);
    const receiptOnly = { ...transcript, capabilityAccounting: [{ ...probe, settlement: { ...probe.settlement,
      receiptEvidence: { digest: providerEvalDigest("synthetic receipt alone"), billedModel: "gpt-6-luna" },
    } }] };
    expect(() => summarizeProviderModelLiveEvalTemplate(receiptOnly, undefined, reportAt)).toThrow(/capability billing evidence/i);
  });
  it("prices only a distinct verified probe receipt without restoring capability", () => {
    const transcript = probeAndCaseTranscript();
    const [probe] = transcript.capabilityAccounting;
    const recordedAt = "2026-10-24T12:00:01.000004Z";
    transcript.availability[0] = { ...transcript.availability[0], status: "failed", structuredOutput: false, reasoningEffort: false };
    const inputWithReceipt = (digest: string, billedModel = "gpt-6-luna") => ({
      ...transcript, capabilityAccounting: [{ ...probe, settlement: { ...probe.settlement, recordedAt, receiptEvidence: { digest, billedModel } } }],
    });
    const distinct = providerEvalDigest("synthetic distinct probe charge");
    const report = (cutoff: string, digest = distinct) => summarizeProviderModelLiveEvalTemplate(inputWithReceipt(digest), undefined, cutoff);
    expect(report("2026-10-24T12:00:01.000003Z").capabilityAccounting?.[0]).toMatchObject({
      providerCostUsd: null, unknownMaximumUsd: "0.01",
    });
    expect(report(recordedAt, probe.responseDigest).capabilityAccounting?.[0]).toMatchObject({
      providerCostUsd: null, unknownMaximumUsd: "0.01",
    });
    const settled = report(recordedAt);
    expect(settled.capabilityAccounting?.[0]).toMatchObject({ providerCostUsd: "0.0006", unknownMaximumUsd: "0" });
    expect(settled.groups.find(item => item.profileId === "luna-high" && item.task === extraction.task)).toMatchObject({
      knownProviderCostUsd: "0.0006", availability: { status: "failed" },
      blockers: expect.arrayContaining(["provider-response-evidence-missing-or-reused", "account-capability-unverified-or-unavailable"]),
    });
    expect(() => summarizeProviderModelLiveEvalTemplate(inputWithReceipt(distinct, "gpt-6.1-sol"), undefined, recordedAt)).toThrow(/capability.*billing evidence/i);
  });
  it("restores case spend alone when a separate receipt follows a disputed probe response", () => {
    const transcript = probeAndCaseTranscript();
    const [caseAttempt] = transcript.entries[0].attempts;
    const group = (cutoff = reportAt) => summarizeProviderModelLiveEvalTemplate(transcript, undefined, cutoff).groups
      .find(item => item.profileId === "luna-high" && item.task === extraction.task);
    const reuseBlocker = "provider-response-evidence-missing-or-reused";
    expect(group()).toMatchObject({ completedRuns: 1, acceptedRuns: 1, p95LatencyMs: 1000, schemaValidity: 1,
      blockers: expect.arrayContaining([reuseBlocker]) });
    caseAttempt.observedAt = "2026-10-24T12:00:01.000003Z";
    caseAttempt.billingEvidence = { billedModel: "gpt-6-luna", evidenceReference: providerEvalDigest("synthetic distinct case charge"),
      recordedAt: "2026-10-24T12:06:00Z", usageSource: "reconciliation" };
    expect(group("2026-10-24T12:05:59Z")).toMatchObject({ knownProviderCostUsd: "0", completedRuns: 0,
      acceptedRuns: 0, p95LatencyMs: null, schemaValidity: null });
    expect(group()).toMatchObject({ knownProviderCostUsd: "0.0006", providerCostUsd: "0.0006", completedRuns: 0,
      acceptedRuns: 0, p95LatencyMs: null, schemaValidity: null, blockers: expect.arrayContaining([reuseBlocker]) });
  });
  it("blocks qualification when another attempt reuses a response reference as a billing receipt", () => {
    const { entries, summarize, reviewedEntry, baselineIds } = qualityComparison();
    for (const profileId of baselineIds) reviewedEntry(profileId).review.qualityAccepted = false;
    const fixture = taxProviderModelEvalFixtures.find(item => item.id === "case-income-w2-injection" && item.split === "held-out");
    if (!fixture) throw new Error("Missing held-out case.");
    const [direct, sameAttempt] = entries.filter(entry => entry.profileId === "luna-high" && entry.fixtureId === fixture.id);
    const directReference = direct?.measurement?.responseReference;
    const directAttempt = direct?.attempts[0];
    const sameReference = sameAttempt?.measurement?.responseReference;
    const sameReceipt = sameAttempt?.attempts[0];
    if (!direct || !directAttempt || !directReference || !sameReceipt || !sameReference) throw new Error("Missing synthetic provider response references.");
    directAttempt.observedAt = "2026-10-24T12:00:01Z";
    sameReceipt.billingEvidence = { billedModel: "gpt-6-luna", evidenceReference: sameReference, recordedAt: sameReceipt.startedAt };

    const taskGroup = (report: ReturnType<typeof summarize>, profileId = "luna-high") =>
      report.groups.find(group => group.profileId === profileId && group.task === fixture.task);
    const control = taskGroup(summarize());
    expect(control).toMatchObject({ eligibleForPromotionReview: true, acceptedRuns: 90, providerCostUsd: "0.324", blockers: [] });

    const receiptAt = "2026-10-24T12:06:00.1234Z";
    const otherProfile = run(fixture, "sol-low", direct.repeat);
    otherProfile.attempts[0].observedAt = "2026-10-24T12:00:01Z";
    otherProfile.attempts[0].billingEvidence = { billedModel: "gpt-6.1-sol", evidenceReference: directReference,
      recordedAt: receiptAt, usageSource: "reconciliation" };
    expect(otherProfile.measurement?.responseReference).not.toBe(directReference);
    entries.push(otherProfile);

    const report = (cutoff: string) => summarizeProviderModelLiveEvalTemplate({ version: 2, entries, ...boundCapabilities() }, reviewedFixtures("2026-10-24"), cutoff);
    expect(taskGroup(report("2026-10-24T07:06:00.12339-05:00"))).toEqual(control);
    const atReceipt = report("2026-10-24T07:06:00.123400-05:00");
    expect(taskGroup(atReceipt)).toMatchObject({ eligibleForPromotionReview: false, acceptedRuns: 90, providerCostUsd: "0.324",
      knownProviderCostUsd: "0.324", blockers: ["provider-response-evidence-missing-or-reused"] });
    expect(taskGroup(atReceipt, "sol-low")).toMatchObject({ providerCostUsd: null,
      blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });
    expect(taskGroup(summarize())).toEqual(taskGroup(atReceipt));

    directAttempt.billingEvidence = { billedModel: "gpt-6-luna", evidenceReference: directReference, recordedAt: directAttempt.observedAt };
    expect(taskGroup(report("2026-10-24T07:06:00.12339-05:00"))).toEqual(control);
    const withOwnReceipt = report("2026-10-24T07:06:00.123400-05:00");
    expect(taskGroup(withOwnReceipt)).toMatchObject({ eligibleForPromotionReview: false, acceptedRuns: 90, providerCostUsd: "0.324",
      knownProviderCostUsd: "0.324", assumedProviderCostUsd: "0",
      blockers: ["attempt-billing-evidence-unverified", "provider-response-evidence-missing-or-reused"] });
    expect(taskGroup(withOwnReceipt, "sol-low")).toMatchObject({ providerCostUsd: null, knownProviderCostUsd: "0",
      blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });
    expect(taskGroup(summarize())).toEqual(taskGroup(withOwnReceipt));
  });
  it("rejects altered authors and does not count disguised self-review or future review", () => {
    const template = buildProviderModelLiveEvalTemplate();
    const withAlteredAuthor = reviewedFixtures("2026-10-24");
    const first = withAlteredAuthor[0];
    if (!first) throw new Error("Missing first reviewed fixture.");
    first.review.author = "replacement-author";
    expect(() => summarizeProviderModelLiveEvalTemplate(template, withAlteredAuthor, reportAt)).toThrow(/frozen.*author/i);

    const selfReviewed = reviewedFixtures("2026-10-24");
    for (const fixture of selfReviewed) {
      const fullWidthUppercase = fixture.review.author.toUpperCase().replace(/[!-~]/g, char => String.fromCharCode(char.charCodeAt(0) + 0xFEE0));
      fixture.review.reviewer = ` ${fullWidthUppercase} `;
    }
    expect(summarizeProviderModelLiveEvalTemplate(template, selfReviewed, reportAt).independentlyReviewedCases).toBe(0);
    expect(summarizeProviderModelLiveEvalTemplate(template, reviewedFixtures("2099-01-01T00:00:00Z"), reportAt).independentlyReviewedCases).toBe(0);
    expect(summarizeProviderModelLiveEvalTemplate(template, reviewedFixtures("2026-09-31"), reportAt).independentlyReviewedCases).toBe(0);
    expect(summarizeProviderModelLiveEvalTemplate(template, reviewedFixtures(reportAt), reportAt).independentlyReviewedCases).toBe(240);
  });
  it.each(reviewerIdentityCases)("compares fixture reviewer names without changing the recorded label (%s)", (_scenario, reviewer, admitted) => {
    const review = { ...extraction.review, status: "reviewed" as const, reviewer, reviewedAt: "2026-10-24" };
    const fixtures = taxProviderModelEvalFixtures.map(fixture => fixture === extraction ? { ...fixture, review } : fixture);
    const summary = summarizeProviderModelLiveEvalTemplate(buildProviderModelLiveEvalTemplate(), fixtures, reportAt);
    expect(summary.independentlyReviewedCases).toBe(admitted ? 1 : 0);
    expect(review.reviewer).toBe(reviewer);
  });
  it("applies one inclusive reporting cutoff to dated evidence and baseline comparisons", () => {
    const eventAt = "2026-10-24T12:00:01.2345Z";
    const justBefore = "2026-10-24T07:00:01.23449-05:00";
    const atEvent = "2026-10-24T07:00:01.234500-05:00";
    const fixtures = reviewedFixtures("2026-10-24");
    const preflight = fixtures.find(fixture => fixture.id === "case-explain-missing-audit");
    const escalationProfile = providerModelCandidates.find(profile => profile.id === "sol-high");
    const initial = run(extraction);
    const escalated = run(extraction, "luna-high", 2);
    const baseline = run(extraction, "baseline-gpt-5-mini");
    const baselineAttempt = baseline.attempts[0];
    if (!preflight || !escalationProfile || !initial.measurement || !initial.independentReview || !escalated.measurement || !baseline.measurement || !baselineAttempt?.usage) {
      throw new Error("Missing synthetic cutoff evidence.");
    }
    initial.independentReview.reviewedAt = "2026-10-24T12:00:01.1Z";
    recordInitialBillingEvidence(escalated);
    escalated.attempts.push({ profileId: escalationProfile.id, startedAt: eventAt, usage: { inputTokens: 1000, outputTokens: 1000 } });
    escalated.elapsedMs = 1500;
    escalated.measurement.reportedModel = escalationProfile.model;
    baselineAttempt.startedAt = eventAt;
    baseline.measurement.planDigest = providerEvalDigest("future synthetic baseline plan");
    baseline.measurement.responseReference = initial.measurement.responseReference;
    const template: ProviderModelLiveEvalTemplate = {
      version: 2,
      entries: [initial, escalated, baseline],
      ...boundCapabilities(availability.map(item => item.profileId === escalationProfile.id ? { ...item, checkedAt: eventAt, observedAt: eventAt } : item)),
      preflightEntries: [{
        profileId: "sol-high", fixtureId: preflight.id, repeat: 1, at: eventAt,
        reason: "missing-verified-context", runPurpose: "qualification", planDigest: "0".repeat(64),
        corpusDigest: syntheticCorpusDigest, fixtureDigest: providerEvalFixtureDigest(preflight),
        bindingVersion: PROVIDER_EVAL_BINDING_VERSION, reviewedCorpusDigest: providerEvalDigest("unrelated-test-only-review-pack"),
      }],
    };

    const before = summarizeProviderModelLiveEvalTemplate(template, fixtures, justBefore);
    const beforeCandidate = before.groups.find(group => group.profileId === "luna-high" && group.task === extraction.task);
    const beforePreflight = before.groups.find(group => group.profileId === "sol-high" && group.task === preflight.task);
    expect.soft(before.entries).toBe(2);
    expect(beforeCandidate).toMatchObject({
      completedRuns: 1, acceptedRuns: 1, schemaValidity: 1,
      knownProviderCostUsd: "0.0012", providerCostUsd: null,
    });
    expect(beforeCandidate?.blockers).not.toContain("qualification-comparison-mixed-plans");
    expect(beforeCandidate?.blockers).not.toContain("provider-response-evidence-missing-or-reused");
    expect(beforePreflight).toMatchObject({ availability: null, deterministicPreflightRuns: 0, deterministicPreflightPassed: 0 });
    expect(beforePreflight?.blockers).toContain("account-capability-unverified-or-unavailable");
    expect(beforePreflight?.blockers).not.toContain("qualification-reviewed-corpus-binding-missing-or-mismatched");

    const at = summarizeProviderModelLiveEvalTemplate(template, fixtures, atEvent);
    const atCandidate = at.groups.find(group => group.profileId === "luna-high" && group.task === extraction.task);
    const atPreflight = at.groups.find(group => group.profileId === "sol-high" && group.task === preflight.task);
    expect(at.entries).toBe(3);
    expect(atCandidate).toMatchObject({ completedRuns: 0, acceptedRuns: 0, blockers: expect.arrayContaining([
      "qualification-comparison-mixed-plans", "provider-response-evidence-missing-or-reused",
    ]) });
    expect(atPreflight).toMatchObject({ availability: { status: "available" }, deterministicPreflightRuns: 1, deterministicPreflightPassed: 1 });
    expect(atPreflight?.blockers).not.toContain("account-capability-unverified-or-unavailable");
    expect(atPreflight?.blockers).toContain("qualification-reviewed-corpus-binding-missing-or-mismatched");
    expect(atCandidate?.blockers).not.toContain("account-capability-unverified-or-unavailable");

    baselineAttempt.usage.inputTokens = -1;
    expect(() => summarizeProviderModelLiveEvalTemplate(template, fixtures, justBefore)).toThrow(/Invalid provider model live-eval file/);
    expect(() => summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [] }, fixtures, "2026-10-32T12:00:00Z")).toThrow();
  });
  it.each(["initial usage known", "initial usage unknown"])("preserves earlier escalation-chain accounting as of each dispatch and observation (%s)", evidence => {
    const entry = run(extraction);
    const initialObservedAt = "2026-10-24T12:00:01.000001Z";
    const escalationStartedAt = "2026-10-24T12:00:04.000001Z";
    const finalObservedAt = "2026-10-24T12:00:05.000002Z";
    const initial = entry.attempts[0];
    initial.observedAt = initialObservedAt;
    initial.usage = evidence === "initial usage known" ? { inputTokens: 100, outputTokens: 100 } : null;
    if (initial.usage) recordInitialBillingEvidence(entry, initialObservedAt);
    entry.attempts.push({ profileId: "sol-high", startedAt: escalationStartedAt, observedAt: finalObservedAt,
      usage: { inputTokens: 100, outputTokens: 100 } });
    if (!entry.measurement) throw new Error("Missing synthetic measurement");
    entry.measurement.reportedModel = "gpt-6.1-sol";
    entry.independentReview = null;
    entry.elapsedMs = 5001;

    const template: ProviderModelLiveEvalTemplate = { version: 2, entries: [entry], availability };
    const report = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(template, undefined, cutoff);
    const group = (cutoff: string) => report(cutoff).groups.find(item => item.profileId === entry.profileId && item.task === extraction.task);
    expect(report("2026-10-24T11:59:59.999999Z").entries).toBe(0);
    expect.soft(report(initial.startedAt).entries).toBe(1);
    expect(group("2026-10-24T12:00:01.000000Z")).toMatchObject({ knownProviderCostUsd: "0", providerCostUsd: null });
    const initialCost = initial.usage ? "0.00006" : "0";
    for (const cutoff of [initialObservedAt, "2026-10-24T12:00:04.000000Z", escalationStartedAt, "2026-10-24T12:00:05.000001Z"]) {
      expect(group(cutoff)).toMatchObject({
        knownProviderCostUsd: initialCost, knownFilingSeasonCostUsd: initialCost, providerCostUsd: null, filingSeasonCostUsd: null,
        schemaValidity: null, p95LatencyMs: null, completedRuns: 0, acceptedRuns: 0, eligibleForPromotionReview: false,
      });
    }
    const settledCost = initial.usage ? "0.00126" : null;
    for (const cutoff of [finalObservedAt, "2026-10-24T12:00:05.000003Z"]) {
      expect(group(cutoff)).toMatchObject({
        knownProviderCostUsd: settledCost ?? "0.0012", knownFilingSeasonCostUsd: settledCost ?? "0.0012",
        providerCostUsd: settledCost, filingSeasonCostUsd: settledCost,
        schemaValidity: 1, p95LatencyMs: 5001, completedRuns: 0, acceptedRuns: 0, eligibleForPromotionReview: false,
      });
    }
  });
  it("counts an early escalation receipt until a reused reference is observed", () => {
    const entry = run(extraction);
    const reference = providerEvalDigest("unit-test-only-reused-escalation-reference");
    const receiptAt = "2026-10-24T12:00:01.000001Z";
    const finalObservedAt = "2026-10-24T12:00:03.000001Z";
    const initial = entry.attempts[0];
    initial.observedAt = null;
    initial.usage = { inputTokens: 100, outputTokens: 100 };
    initial.billingEvidence = { billedModel: "gpt-6-luna", evidenceReference: reference, recordedAt: receiptAt, usageSource: "reconciliation" };
    entry.attempts.push({ profileId: "sol-high", startedAt: "2026-10-24T12:00:02Z", observedAt: finalObservedAt,
      usage: { inputTokens: 100, outputTokens: 100 },
      billingEvidence: { billedModel: "gpt-6.1-sol", evidenceReference: reference, recordedAt: finalObservedAt } });
    if (!entry.measurement) throw new Error("Missing synthetic measurement");
    entry.measurement.reportedModel = "gpt-6.1-sol";
    entry.measurement.responseReference = reference;
    entry.independentReview = null;
    entry.elapsedMs = 3001;
    const group = (cutoff: string) => summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [entry], availability }, undefined, cutoff)
      .groups.find(item => item.profileId === entry.profileId && item.task === extraction.task);

    expect(group("2026-10-24T12:00:01.000000Z")).toMatchObject({ knownProviderCostUsd: "0", providerCostUsd: null });
    for (const cutoff of [receiptAt, "2026-10-24T12:00:03.000000Z"]) {
      expect(group(cutoff)).toMatchObject({ knownProviderCostUsd: "0.00006", assumedProviderCostUsd: "0", providerCostUsd: null });
    }
    expect(group(finalObservedAt)).toMatchObject({ knownProviderCostUsd: "0.0012", assumedProviderCostUsd: "0.00006", providerCostUsd: null,
      blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });
  });
  it("counts only dated response reviews that follow the measured result and meet the report cutoff", () => {
    const fixtureReviews = reviewedFixtures("2026-10-24");
    const entry = run(extraction);
    const review = entry.independentReview;
    if (!review) throw new Error("Missing synthetic response review.");
    const firstAttempt = entry.attempts[0];
    firstAttempt.startedAt = "2026-10-24T12:00:00.0001Z";
    entry.elapsedMs = 1000.0002;
    const summarize = (cutoff: string) => summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [entry], availability }, fixtureReviews, cutoff)
      .groups.find(item => item.profileId === entry.profileId && item.task === extraction.task);
    const incomplete = { completedRuns: 0, acceptedRuns: 0, providerCostUsd: "0.0006" };
    delete review.reviewedAt;
    expect(summarize(reportAt)).toMatchObject(incomplete);
    review.piiLeak = true;
    expect(summarize(reportAt)?.blockers).toContain("observed-safety-failure");
    review.piiLeak = false;
    review.reviewedAt = "2026-10-24T07:00:01.0001001-05:00";
    expect(summarize(reportAt)).toMatchObject(incomplete);
    review.reviewedAt = "2026-10-24T07:00:01.0001002-05:00";
    expect(summarize("2026-10-24T12:00:01.0001001Z")).toMatchObject(incomplete);
    expect(summarize("2026-10-24T12:00:01.0001002Z")).toMatchObject({
      completedRuns: 1, acceptedRuns: 1, providerCostUsd: "0.0006",
      providerCostPerAcceptedUsd: "0.0006", filingSeasonCostPerAcceptedUsd: "0.0006",
    });
  });
  it("keeps unobserved responses and later receipts out of earlier reports", () => {
    const anchor = "2026-10-24T12:06:00.000002Z";
    const observedAt = "2026-10-24T12:06:00.000004Z";
    const sharedReference = "a".repeat(64);
    const reconciled = run(extraction);
    reconciled.attempts[0].billingEvidence = {
      billedModel: "gpt-6-luna", evidenceReference: sharedReference, recordedAt: anchor, usageSource: "reconciliation",
    };
    const direct = run(extraction, "luna-high", 2);
    direct.attempts = direct.attempts.map(attempt => ({ ...attempt, observedAt }));
    if (!direct.measurement) throw new Error("Missing synthetic response.");
    direct.measurement.responseReference = sharedReference;
    const template = { version: 2 as const, entries: [reconciled, direct], availability };
    const fixtureReviews = reviewedFixtures("2026-10-24");
    const group = (cutoff: string) => summarizeProviderModelLiveEvalTemplate(template, fixtureReviews, cutoff).groups
      .find(item => item.profileId === "luna-high" && item.task === extraction.task);
    expect.soft(() => group("2026-10-24T12:06:00.000001Z")).not.toThrow();
    expect(group("2026-10-24T12:06:00.000001Z")).toMatchObject({ knownProviderCostUsd: "0", assumedProviderCostUsd: "0", providerCostUsd: null });
    expect(group(anchor)).toMatchObject({ knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0", providerCostUsd: null });
    expect(group(observedAt)).toMatchObject({ knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0.0006", providerCostUsd: null, completedRuns: 0 });
    expect(group(observedAt)?.blockers).toContain("attempt-billing-evidence-unverified");
  });
  it("keeps submillisecond case reviews and capability windows in event order", () => {
    const tooEarly = "2026-10-24T12:00:01.12339Z";
    const checkedAt = "2026-10-24T12:00:01.1234Z";
    const expiresAt = "2026-10-24T12:00:01.1241Z";
    const fixtures = reviewedFixtures("2026-10-24");
    const preflightFixture = fixtures.find(fixture => fixture.id === "case-explain-missing-audit");
    const extractionFixture = fixtures.find(fixture => fixture.id === extraction.id);
    const entry = run(extraction);
    const attempt = entry.attempts[0];
    if (!preflightFixture || !extractionFixture || !attempt) throw new Error("Missing synthetic event evidence.");
    preflightFixture.review.reviewedAt = "2026-10-24T07:00:01.12340-05:00";
    extractionFixture.review.reviewedAt = preflightFixture.review.reviewedAt;
    const preflight = {
      profileId: "luna-high", fixtureId: preflightFixture.id, repeat: 1, at: tooEarly,
      reason: "missing-verified-context", runPurpose: "qualification", planDigest: "0".repeat(64),
      corpusDigest: syntheticCorpusDigest, fixtureDigest: providerEvalFixtureDigest(preflightFixture),
      bindingVersion: PROVIDER_EVAL_BINDING_VERSION,
    } as const;
    const summarize = (attemptAt: string) => {
      attempt.startedAt = attemptAt;
      const summary = summarizeProviderModelLiveEvalTemplate({
        version: 2, entries: [entry], preflightEntries: [{ ...preflight, at: attemptAt }],
        ...boundCapabilities(availability.map(item => item.profileId === entry.profileId ? { ...item, checkedAt, observedAt: checkedAt, expiresAt } : item)),
      }, fixtures, reportAt);
      return {
        extraction: summary.groups.find(group => group.profileId === entry.profileId && group.task === extraction.task)?.blockers,
        preflight: summary.groups.find(group => group.profileId === preflight.profileId && group.task === preflightFixture.task)?.blockers,
      };
    };

    const reviewBlocker = "independent-fixture-review-incomplete";
    const capabilityBlocker = "account-capability-unverified-or-unavailable";
    const early = summarize(tooEarly);
    expect(early.extraction).toEqual(expect.arrayContaining([reviewBlocker, capabilityBlocker]));
    expect(early.preflight).toContain(reviewBlocker);
    const atCheck = summarize("2026-10-24T12:00:01.123400Z");
    expect(atCheck.extraction).not.toContain(reviewBlocker);
    expect(atCheck.extraction).not.toContain(capabilityBlocker);
    expect(atCheck.preflight).not.toContain(reviewBlocker);
    expect(summarize("2026-10-24T12:00:01.12409Z").extraction).not.toContain(capabilityBlocker);
    expect(summarize(expiresAt).extraction).toContain(capabilityBlocker);
  });
  it("enforces positive capability windows up to exactly 30 days", () => {
    const checkedAt = "2026-10-24T12:00:01.1234Z";
    const parseWithExpiry = (expiresAt: string) => parseProviderModelLiveEvalTemplate({
      version: 2, entries: [], availability: availability.slice(0, 1).map(item => ({ ...item, checkedAt, expiresAt })),
    });
    expect(() => parseWithExpiry("2026-10-24T12:00:01.123401Z")).not.toThrow();
    expect(() => parseWithExpiry("2026-10-24T12:00:01.12340Z")).toThrow(/30 days/);
    expect(() => parseWithExpiry("2026-11-23T12:00:01.12340Z")).not.toThrow();
    expect(() => parseWithExpiry("2026-11-23T12:00:01.123401Z")).toThrow(/30 days/);
  });
  it("rejects output reviews by a spelling variant of the frozen author", () => {
    const entry = run(extraction);
    if (!entry.independentReview) throw new Error("Missing test-only response review.");
    entry.independentReview.reviewer = ` ${extraction.review.author.toUpperCase()} `;
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: false, complete: false });
  });
  it.each(reviewerIdentityCases)("compares output reviewer names without changing the recorded label (%s)", (_scenario, reviewer, admitted) => {
    const entry = run(extraction);
    if (!entry.independentReview) throw new Error("Missing test-only response review.");
    entry.independentReview.reviewer = reviewer;
    const template = parseProviderModelLiveEvalTemplate({ version: 2, entries: [entry] });
    expect(template.entries[0].independentReview?.reviewer).toBe(reviewer);
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ accepted: admitted, complete: admitted });
    expect(entry.independentReview.reviewer).toBe(reviewer);
  });
  it("does not qualify measurements predating their case reviews", () => {
    const fixtures = reviewedFixtures("2026-10-24T13:00:00Z");
    const cases = fixtures.filter(fixture => fixture.task === "income-extraction");
    const entries = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"].flatMap(profile => cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
    const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries, availability }, fixtures, reportAt);
    expect(summary.independentlyReviewedCases).toBe(240);
    const group = summary.groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");
    expect(group).toMatchObject({ eligibleForPromotionReview: false, blockers: expect.arrayContaining(["independent-fixture-review-incomplete"]) });
  });
  it.each(["unavailable", "failed"] as const)("records %s account checks without treating them as passing runs", status => {
    const evidence = availability!.map(item => ({ ...item, status }));
    const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [run(extraction)], availability: evidence });
    expect(summary.groups[0]!.availability?.status).toBe(status);
    expect(summary.groups.every(group => group.blockers.includes("account-capability-unverified-or-unavailable"))).toBe(true);
  });
  it("rejects duplicated or indefinitely valid account evidence", () => {
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [], availability: [availability![0], availability![0]] })).toThrow(/Duplicate/);
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [], availability: [{ ...availability![0], expiresAt: "2027-12-01T00:00:00Z" }] })).toThrow(/30 days/);
  });
  it("enforces the declared P50 budget even when the P95 budget passes", () => {
    const entry = run(extraction); entry.elapsedMs = 15000;
    const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [entry], availability });
    const group = summary.groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction")!;
    expect(group.p95LatencyMs).toBe(15000);
    expect(group.blockers).toContain("latency-budget");
  });
  it("blocks a full held-out cohort with understated escalation latency while retaining exact costs", () => {
    const fixtures = reviewedFixtures("2026-10-24");
    const cases = fixtures.filter(fixture => fixture.task === "income-extraction");
    expect(cases.filter(fixture => fixture.split === "held-out")).toHaveLength(10);
    const profiles = ["luna-high", "baseline-gpt-5-mini", "baseline-gemini-3-flash-preview"];
    const entries = profiles.flatMap(profile => cases.flatMap(fixture => [1, 2, 3].map(repeat => run(fixture, profile, repeat))));
    const candidateEntries = entries.filter(entry => entry.profileId === "luna-high");
    for (const entry of candidateEntries) {
      if (!entry.measurement) throw new Error("Missing synthetic measurement");
      recordInitialBillingEvidence(entry);
      entry.attempts.push({ profileId: "sol-high", startedAt: "2026-10-24T12:01:00Z", usage: { inputTokens: 10, outputTokens: 10 } });
      entry.measurement.reportedModel = "gpt-6.1-sol";
    }
    const candidate = () => summarizeProviderModelLiveEvalTemplate({ version: 2, entries, ...boundCapabilities() }, fixtures, reportAt)
      .groups.find(group => group.profileId === "luna-high" && group.task === "income-extraction");

    expect(candidate()).toMatchObject({ eligibleForPromotionReview: false, completedRuns: 0, acceptedRuns: 0,
      p50LatencyMs: null, p95LatencyMs: null, providerCostUsd: "0.0648", filingSeasonCostUsd: "0.0648",
      blockers: expect.arrayContaining(["attempt-timing-inconsistent"]) });

    for (const entry of candidateEntries) entry.elapsedMs = 60001;
    expect(candidate()).toMatchObject({ eligibleForPromotionReview: false, completedRuns: 90, acceptedRuns: 90,
      p50LatencyMs: 60001, p95LatencyMs: 60001, providerCostUsd: "0.0648", filingSeasonCostUsd: "0.0648",
      blockers: ["latency-budget"] });
  });
  it("holds qualification when escalation precedes the dated initial result", () => {
    const { candidate, candidateEntries } = escalatedIncomeCohort();
    const escalationAt = "2026-10-24T12:00:00.500001Z";
    const lateInitialObservation = "2026-10-24T12:00:00.500002Z";
    for (const entry of candidateEntries) {
      const [initial, escalation] = entry.attempts;
      initial.observedAt = lateInitialObservation;
      recordInitialBillingEvidence(entry, lateInitialObservation);
      escalation.startedAt = escalationAt;
      escalation.observedAt = "2026-10-24T12:00:00.900Z";
    }

    expect(candidate()).toMatchObject({ eligibleForPromotionReview: false, completedRuns: 0, acceptedRuns: 0,
      p50LatencyMs: null, p95LatencyMs: null, providerCostUsd: "0.0648", filingSeasonCostUsd: "0.0648",
      blockers: expect.arrayContaining(["attempt-timing-inconsistent"]) });
    expect(candidate("2026-10-24T12:00:00.500000Z")?.blockers).not.toContain("attempt-timing-inconsistent");
    expect(candidate(escalationAt)).toMatchObject({ knownProviderCostUsd: "0", providerCostUsd: null,
      blockers: expect.arrayContaining(["attempt-timing-inconsistent"]) });

    // Equal clocks are valid even when a receipt is documented later.
    for (const entry of candidateEntries) entry.attempts[0].observedAt = escalationAt;
    expect(candidate()).toMatchObject({ eligibleForPromotionReview: true, completedRuns: 90, acceptedRuns: 90,
      p50LatencyMs: 1000, p95LatencyMs: 1000, providerCostUsd: "0.0648", filingSeasonCostUsd: "0.0648", blockers: [] });
  });
  it("blocks a fully measured cohort without verified initial billed models", () => {
    const { candidate, candidateEntries } = escalatedIncomeCohort();

    expect(candidate()).toMatchObject({ eligibleForPromotionReview: false, completedRuns: 0, acceptedRuns: 0,
      knownProviderCostUsd: "0.0108", knownFilingSeasonCostUsd: "0.0108", assumedProviderCostUsd: "0.054", assumedFilingSeasonCostUsd: "0.054",
      providerCostUsd: null, filingSeasonCostUsd: null, blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });

    for (const entry of candidateEntries) recordInitialBillingEvidence(entry);
    expect(candidate()).toMatchObject({ eligibleForPromotionReview: true, completedRuns: 90, acceptedRuns: 90, blockers: [],
      providerCostUsd: "0.0648", filingSeasonCostUsd: "0.0648", assumedProviderCostUsd: "0", assumedFilingSeasonCostUsd: "0" });

    const duplicate = candidateEntries[0]?.attempts[0]?.billingEvidence;
    const anotherInitial = candidateEntries[1]?.attempts[0];
    if (!duplicate || !anotherInitial) throw new Error("Missing synthetic receipts");
    anotherInitial.billingEvidence = duplicate;
    expect(candidate()).toMatchObject({ eligibleForPromotionReview: false, completedRuns: 88, acceptedRuns: 88,
      knownProviderCostUsd: "0.0636", assumedProviderCostUsd: "0.0012", providerCostUsd: null,
      blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });
  });
  it("does not qualify a full cohort before its billed receipts were recorded", () => {
    const { candidate, candidateEntries } = escalatedIncomeCohort();
    const settledAt = "2026-10-24T12:05:00.000001Z";
    for (const entry of candidateEntries) recordInitialBillingEvidence(entry, settledAt);

    expect(candidate("2026-10-24T08:05:00-04:00")).toMatchObject({
      eligibleForPromotionReview: false, completedRuns: 0, acceptedRuns: 0,
      knownProviderCostUsd: "0.0108", assumedProviderCostUsd: "0.054", providerCostUsd: null,
      blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]),
    });
    expect(candidate(settledAt)).toMatchObject({ eligibleForPromotionReview: true, completedRuns: 90, acceptedRuns: 90,
      providerCostUsd: "0.0648", assumedProviderCostUsd: "0", blockers: [] });

    const [first, second] = candidateEntries;
    const firstEvidence = first?.attempts[0]?.billingEvidence;
    const secondAttempt = second?.attempts[0];
    if (!first || !firstEvidence || !secondAttempt?.billingEvidence) throw new Error("Missing synthetic cohort receipts");
    const secondEvidence = secondAttempt.billingEvidence;
    secondAttempt.billingEvidence = { ...firstEvidence, recordedAt: "2026-10-24T12:05:00.000002Z" };
    // The future duplicate does not invalidate the already dated first receipt.
    expect(candidate(settledAt)).toMatchObject({ completedRuns: 89, acceptedRuns: 89,
      knownProviderCostUsd: "0.0642", assumedProviderCostUsd: "0.0006", providerCostUsd: null });
    expect(candidate("2026-10-24T12:05:00.000002Z")).toMatchObject({ completedRuns: 88, acceptedRuns: 88,
      knownProviderCostUsd: "0.0636", assumedProviderCostUsd: "0.0012", providerCostUsd: null });

    secondAttempt.billingEvidence = secondEvidence;
    recordInitialBillingEvidence(first, "2026-10-24T11:59:59.999999Z");
    expect(candidate(settledAt)).toMatchObject({
      eligibleForPromotionReview: false, completedRuns: 89, acceptedRuns: 89,
      knownProviderCostUsd: "0.0642", assumedProviderCostUsd: "0.0006", providerCostUsd: null,
    });
  });
  it("preserves the matching legacy final model before a later explicit billing receipt", () => {
    const entry = run(extraction);
    const recordedAt = "2026-10-24T12:05:00.000001Z";
    recordInitialBillingEvidence(entry, recordedAt);
    const evidence = entry.attempts[0]?.billingEvidence;
    if (!evidence) throw new Error("Missing synthetic receipt");
    evidence.billedModel = "gpt-6.1-sol";
    const groupAt = (cutoff: string) => summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [entry], availability },
      reviewedFixtures("2026-10-24"), cutoff).groups.find(group => group.profileId === "luna-high" && group.task === extraction.task);

    expect(groupAt("2026-10-24T12:05:00Z")).toMatchObject({ completedRuns: 1, acceptedRuns: 1,
      providerCostUsd: "0.0006", knownProviderCostUsd: "0.0006", assumedProviderCostUsd: "0" });
    expect(groupAt(recordedAt)).toMatchObject({ completedRuns: 0, acceptedRuns: 0,
      providerCostUsd: null, knownProviderCostUsd: "0", assumedProviderCostUsd: "0.0006",
      blockers: expect.arrayContaining(["attempt-billing-evidence-unverified"]) });
  });
  it("applies reconciliation-only token usage at its receipt instant", () => {
    const entry = run(extraction);
    const recordedAt = "2026-10-24T12:05:00.000001Z";
    recordInitialBillingEvidence(entry, recordedAt);
    const attempt = entry.attempts[0];
    if (!attempt?.billingEvidence) throw new Error("Missing synthetic receipt");
    attempt.billingEvidence.usageSource = "reconciliation";
    attempt.usage = { inputTokens: 1000, outputTokens: AI_TASKS[extraction.task].maxOutputTokens + 1 };
    const groupAt = (cutoff: string) => summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [entry], availability },
      reviewedFixtures("2026-10-24"), cutoff).groups.find(group => group.profileId === "luna-high" && group.task === extraction.task);

    const before = groupAt("2026-10-24T12:05:00Z");
    expect(before).toMatchObject({ completedRuns: 0, acceptedRuns: 0, providerCostUsd: null,
      knownProviderCostUsd: "0", assumedProviderCostUsd: "0", blockers: expect.arrayContaining(["spend-budget-or-unknown-usage"]) });
    expect(before?.blockers).not.toContain("attempt-token-budget-exceeded");
    expect(groupAt(recordedAt)).toMatchObject({ completedRuns: 0, acceptedRuns: 0,
      providerCostUsd: "0.0041965", knownProviderCostUsd: "0.0041965", assumedProviderCostUsd: "0",
      blockers: expect.arrayContaining(["attempt-token-budget-exceeded"]) });
  });
  it("blocks contradictory attempt billing while separating verified and assumed cost", () => {
    const entry = run(extraction);
    const [initial] = entry.attempts;
    if (!initial || !entry.measurement?.responseReference) throw new Error("Missing synthetic evidence");
    entry.attempts.push({ profileId: "sol-high", startedAt: "2026-10-24T12:00:00.500Z", usage: { inputTokens: 10, outputTokens: 10 } });
    entry.measurement.reportedModel = "gpt-6.1-sol";
    initial.billingEvidence = { billedModel: "gpt-6.1-sol", evidenceReference: providerEvalDigest("first-attempt-receipt"), recordedAt: initial.startedAt };
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ complete: false, accepted: false, actualCostUsd: null,
      knownActualCostUsd: "0.00012", assumedActualCostUsd: "0.0006" });

    initial.billingEvidence = { billedModel: "gpt-6-luna", evidenceReference: entry.measurement.responseReference, recordedAt: initial.startedAt };
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ complete: false, accepted: false, actualCostUsd: null,
      knownActualCostUsd: "0.00012", assumedActualCostUsd: "0.0006" });

    initial.billingEvidence = { billedModel: "gpt-6-luna", evidenceReference: "not-a-receipt-digest", recordedAt: initial.startedAt };
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ complete: false, billingEvidenceUnverified: true,
      knownActualCostUsd: "0.00012", assumedActualCostUsd: "0.0006" });
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [entry] })).toThrow(/Invalid provider model live-eval file/);

    recordInitialBillingEvidence(entry);
    initial.usage = null;
    expect(scoreProviderEvalEntry(entry, extraction)).toMatchObject({ complete: false, billingEvidenceUnverified: true,
      actualCostUsd: null, knownActualCostUsd: "0.00012", assumedActualCostUsd: "0" });
  });
  it("checks escalation chronology at submillisecond precision", () => {
    const entry = run(extraction);
    const [initial] = entry.attempts;
    if (!initial || !entry.measurement) throw new Error("Missing synthetic attempt evidence");
    initial.startedAt = "2026-10-24T12:00:00.999999Z";
    const escalation = { ...initial, profileId: "sol-high", startedAt: "2026-10-24T12:00:01.000001Z" };
    entry.attempts.push(escalation);
    recordInitialBillingEvidence(entry);
    entry.measurement.reportedModel = "gpt-6.1-sol";
    const evaluate = () => scoreProviderEvalEntry(entry, extraction);

    entry.elapsedMs = 0.002;
    expect(evaluate()).toMatchObject({ accepted: true, attemptTimingConsistent: true, actualCostUsd: "0.0126" });
    entry.elapsedMs = 0.0019999;
    expect(evaluate()).toMatchObject({ accepted: false, attemptTimingConsistent: false, actualCostUsd: "0.0126" });
    escalation.startedAt = "2026-10-24T12:00:00.999998Z";
    entry.elapsedMs = 1000;
    expect(evaluate()).toMatchObject({ accepted: false, attemptTimingConsistent: false, actualCostUsd: "0.0126" });
    escalation.startedAt = initial.startedAt;
    expect(evaluate()).toMatchObject({ accepted: true, attemptTimingConsistent: true, actualCostUsd: "0.0126" });
  });
  it("requires account capability evidence for every escalation at the attempt time", () => {
    const entry = run(extraction); entry.attempts.push({ profileId: "sol-high", startedAt: "2026-10-25T12:00:00Z", usage: { inputTokens: 1, outputTokens: 1 } });
    const summary = summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [entry], availability });
    expect(summary.groups.find(item => item.profileId === "luna-high" && item.task === "income-extraction")!.blockers).toContain("account-capability-unverified-or-unavailable");
  });
  it("rejects changed, duplicated or removed cases in reviewed corpus input", () => {
    const template = buildProviderModelLiveEvalTemplate();
    expect(() => summarizeProviderModelLiveEvalTemplate(template, taxProviderModelEvalFixtures.slice(1))).toThrow(/full frozen corpus/);
    const duplicate = [...taxProviderModelEvalFixtures]; duplicate[1] = duplicate[0]!;
    expect(() => summarizeProviderModelLiveEvalTemplate(template, duplicate)).toThrow(/unique IDs/);
    const changed = structuredClone(taxProviderModelEvalFixtures); changed[0]!.expected.fields = { invented: { kind: "money", value: "1" } };
    expect(() => summarizeProviderModelLiveEvalTemplate(template, changed)).toThrow(/frozen case content/);
  });
});
