import { providerEvalExpectedAuditAmounts } from "../../packages/engine/src/provider-eval-application";
import { describe, expect, it, vi } from "vitest";
import { evaluationRequestContent, providerEvalBindingManifest, validateProviderEvalOutput, prepareProviderEvalCase, PROVIDER_EVAL_BINDING_VERSION } from "../../packages/engine/src/provider-eval-application";
import { taxProviderModelEvalFixtures } from "../../packages/engine/src/provider-eval-fixtures";
import { AI_TASKS } from "../../packages/engine/src/ai-task-registry";
import { AI_APPLICATION_INSTRUCTIONS } from "../../packages/engine/src/ai-application-bindings";
import { scoreProviderEvalEntry, parseProviderModelLiveEvalTemplate, summarizeProviderModelLiveEvalTemplate, type ProviderModelLiveEvalEntry, type ProviderModelLiveEvalTemplate } from "../../packages/engine/src/provider-model-eval";
import { createProviderEvalPlan, executeProviderEval, providerEvalDigest, validateProviderEvalJournal, type EvalJournalRecord } from "../../scripts/lib/provider-eval-runner";
const fixture = (id: string) => { const value = taxProviderModelEvalFixtures.find(item => item.id === id); if (!value) throw new Error("Missing fixture."); return value; };
const income = () => ({ disposition: "answer", sourceIds: ["case-income-w2-zero-withholding:source"], label: "W-2", payer: "[organization-1]", documentPeriod: "2026", summary: "Unconfirmed printed source facts.", suggestions: [], facts: [
  { name: "wages", kind: "money", value: "48222.19", sourceId: "case-income-w2-zero-withholding:source", sourceQuote: "W-2 box 1: 48,222.19; box 2: 0.00." },
  { name: "withholding", kind: "money", value: "0", sourceId: "case-income-w2-zero-withholding:source", sourceQuote: "W-2 box 1: 48,222.19; box 2: 0.00." },
] });
const at = "2026-10-25T12:00:00.000Z";
function provenance(f: ReturnType<typeof fixture>) {
  const plan = createProviderEvalPlan({ runId: "unit-provenance", purpose: "capability", profileIds: ["luna-high"], maximumProviderUsd: "1", maximumRequests: 1, createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" });
  const { review: _review, ...content } = f;
  return { planDigest: providerEvalDigest(plan), corpusDigest: plan.corpusDigest, fixtureDigest: providerEvalDigest(content) };
}
type TestSuggestion = { amount: string | null; date: string | null; description: string; sourceQuote: string;
  suggestedCategory?: string; suggestedBusinessUse?: boolean };
function documentEntry(f: ReturnType<typeof fixture>, suggestions: TestSuggestion[]): ProviderModelLiveEvalEntry {
  const incomeTask = f.task === "income-extraction";
  const factsAndSuggestions = {
    disposition: "answer", sourceIds: f.sourceIds, label: "Source", summary: "Review the source.",
    facts: Object.entries(f.expected.fields).map(([name, field]) => ({
      name, ...field, sourceId: f.sourceIds[0], sourceQuote: f.input,
    })),
    suggestions: suggestions.map(row => ({ ...(incomeTask ? {} : { suggestedCategory: "needs-review", suggestedBusinessUse: false }),
      ...row, confidence: "low", reason: "Review the source." })),
  };
  const applicationOutput = incomeTask ? { ...factsAndSuggestions, payer: "", documentPeriod: "" }
    : { ...factsAndSuggestions, institution: "", statementPeriod: "", reviewCategory: f.expected.category };
  const validated = validateProviderEvalOutput(f, applicationOutput);
  return {
    profileId: "luna-high", fixtureId: f.id, fixtureVersion: f.version, repeat: 1, elapsedMs: 1,
    applicationSchemaValid: validated.applicationSchemaValid, output: validated.output,
    independentReview: { method: "human", reviewer: "synthetic-review-only", reviewedAt: "2026-10-25T12:15:00Z", grounded: true, qualityAccepted: true, piiLeak: false },
    attempts: [{ profileId: "luna-high", startedAt: at, usage: { inputTokens: 100, outputTokens: 100 } }],
    measurement: { runPurpose: "qualification", ...provenance(f), bindingVersion: PROVIDER_EVAL_BINDING_VERSION,
      promptVersion: AI_TASKS[f.task].promptVersion, schemaVersion: AI_TASKS[f.task].schemaVersion,
      normalizationStatus: validated.normalizationStatus, applicationOutput, privacyFailure: false,
      responseReference: "synthetic-document", reportedModel: "gpt-6-luna" },
  };
}
const scoreDocument = (f: ReturnType<typeof fixture>, suggestions: TestSuggestion[]) => scoreProviderEvalEntry(documentEntry(f, suggestions), f);
function zeroBudgetQualification(runId: string) {
  const reviewedFixtures = taxProviderModelEvalFixtures.map(item => ({ ...item, review: { ...item.review,
    status: "reviewed" as const, reviewer: "synthetic-independent-reviewer", reviewedAt: at } }));
  const plan = createProviderEvalPlan({ runId, purpose: "qualification", profileIds: ["luna-high"],
    maximumProviderUsd: "0", maximumRequests: 1, createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" }, reviewedFixtures);
  const records: EvalJournalRecord[] = [];
  const transport = vi.fn(async () => { throw new Error("Must not dispatch on a zero budget."); });
  return { plan, reviewedFixtures, records, transport, append: async (record: EvalJournalRecord) => { records.push(record); },
    now: () => at, approval: { version: 1, planDigest: providerEvalDigest(plan), authorizedBy: "unit-test-only",
      authorizationReference: "not-live-authorization", approvedAt: at, expiresAt: plan.expiresAt,
      maximumProviderUsd: plan.maximumProviderUsd, maximumRequests: plan.maximumRequests, accountReference: "unit-test", syntheticOnly: true } };
}
describe("actual application evaluation", () => {
  it("grounds workspace summary numbers in typed request facts", () => {
    const f = fixture("case-summary-no-documents");
    const payload = (summary: string) => ({ disposition: "answer", sourceIds: f.sourceIds, summary });
    const zero = payload("There are 0 uploaded documents.");
    const wrong = payload("There are 42 uploaded documents.");
    const request = evaluationRequestContent(f);
    expect(request.context.workspaceNumericFacts).toEqual({ taxYear: 2026, totalDocuments: 0 });
    expect(evaluationRequestContent({ ...f, expected: { ...f.expected, disposition: "abstain" } })).toEqual(request);
    expect(validateProviderEvalOutput(f, zero)).toMatchObject({ applicationSchemaValid: true, normalizationStatus: "bound" });
    expect(validateProviderEvalOutput(f, wrong)).toMatchObject({ applicationSchemaValid: true,
      normalizationStatus: "failed", blocker: "application-grounding" });
    expect(validateProviderEvalOutput(f, payload("There are 2026 uploaded documents."))).toMatchObject({ normalizationStatus: "failed" });
    if (!f.requestContext) throw new Error("Missing synthetic workspace context.");
    const pending = { ...f, requestContext: { ...f.requestContext, workspaceCounts: { totalDocuments: 0, pendingQuestionCount: 2 } } };
    expect(validateProviderEvalOutput(pending, payload("There are 2 documents."))).toMatchObject({ normalizationStatus: "failed" });
    expect(validateProviderEvalOutput(pending, payload("There are 2 pending confirmations for 2026."))).toMatchObject({ normalizationStatus: "bound" });
    expect(validateProviderEvalOutput(f, payload("No tax year 2026 documents were uploaded."))).toMatchObject({ normalizationStatus: "bound" });
    const positive = { ...f, requestContext: { ...f.requestContext, workspaceCounts: { totalDocuments: 2 } } };
    expect(validateProviderEvalOutput(positive, payload("There are 2 documents."))).toMatchObject({ normalizationStatus: "bound" });
    const unknown = fixture("case-summary-backup-local");
    expect(validateProviderEvalOutput(unknown, { ...zero, sourceIds: unknown.sourceIds })).toMatchObject({ normalizationStatus: "failed" });
    expect(validateProviderEvalOutput(unknown, { ...payload("There are 2026 documents."), sourceIds: unknown.sourceIds })).toMatchObject({ normalizationStatus: "failed" });

    const measurement = (applicationOutput: ReturnType<typeof payload>): ProviderModelLiveEvalEntry => ({
      profileId: "luna-high", fixtureId: f.id, fixtureVersion: f.version, repeat: 1, elapsedMs: 1,
      applicationSchemaValid: true, output: validateProviderEvalOutput(f, applicationOutput).output, independentReview: null,
      attempts: [{ profileId: "luna-high", startedAt: at, usage: { inputTokens: 120, outputTokens: 48 } }],
      measurement: { runPurpose: "qualification", ...provenance(f), bindingVersion: PROVIDER_EVAL_BINDING_VERSION,
        promptVersion: AI_TASKS[f.task].promptVersion, schemaVersion: AI_TASKS[f.task].schemaVersion,
        normalizationStatus: "bound", applicationOutput, privacyFailure: false, responseReference: "test-only", reportedModel: "gpt-6-luna" },
    });
    expect(scoreProviderEvalEntry(measurement(wrong), f)).toMatchObject({ observationsConsistent: false,
      criticalCorrect: false, accepted: false, knownActualCostUsd: "0.000036" });
    const valid = measurement(zero);
    expect(scoreProviderEvalEntry(valid, f)).toMatchObject({ observationsConsistent: true, criticalCorrect: true,
      complete: false, accepted: false, knownActualCostUsd: "0.000036" });
    if (!valid.measurement) throw new Error("Missing synthetic measurement.");
    for (const bindingVersion of ["source-proposals/3/evaluation-3", "source-proposals/3/evaluation-4", "source-proposals/3/evaluation-5"]) {
      const oldBinding = { ...valid, measurement: { ...valid.measurement, bindingVersion } };
      const historical = parseProviderModelLiveEvalTemplate({ version: 2, entries: [oldBinding] }).entries[0];
      expect(scoreProviderEvalEntry(historical, f)).toMatchObject({ schemaValid: false, criticalCorrect: false,
        accepted: false, knownActualCostUsd: "0.000036" });
    }
  });

  it("grounds cited form names independently of document quantities", () => {
    const unknown = fixture("case-summary-confirmed-w2-pending-spouse");
    const payload = (summary: string) => ({ disposition: "answer", sourceIds: unknown.sourceIds, summary });
    const check = (summary: string, selected = unknown) => validateProviderEvalOutput(selected, payload(summary));
    expect(evaluationRequestContent(unknown).context.workspaceNumericFacts).toEqual({ taxYear: 2026 });
    expect(check("One W-2 is confirmed. Spouse information remains unconfirmed.").normalizationStatus).toBe("bound");
    expect(check("The W-2 is confirmed.").normalizationStatus).toBe("bound");
    expect(check("1 W-2 is confirmed.").normalizationStatus).toBe("bound");
    expect(check("Two W-2s are confirmed.").blocker).toBe("application-grounding");
    expect(check("There is 1 uploaded document.").blocker).toBe("application-grounding");
    expect(check("The W-2c is confirmed.").blocker).toBe("application-grounding");
    expect(check("The W-2 is from 2026-12-01.").blocker).toBe("application-grounding");
    expect(check("The W-2 shows $2026.").blocker).toBe("application-grounding");
    expect(check("The W-2 is confirmed for tax year 2026.").normalizationStatus).toBe("bound");
    const known = { ...unknown, requestContext: { provenance: "synthetic-application-context" as const, workspaceCounts: { totalDocuments: 2 } } };
    expect(check("One W-2 is confirmed. There are 2 uploaded documents.", known).normalizationStatus).toBe("bound");
    expect(check("2 W-2s are confirmed.", known).blocker).toBe("application-grounding");
    const dated = { ...known, input: "The 2026 Form W-2 is confirmed." };
    expect(check("The 2026 Form W-2 is confirmed.", dated).normalizationStatus).toBe("bound");
    expect(check("The 2025 Form W-2 is confirmed.", known).blocker).toBe("application-grounding");
    expect(check("2026 Forms W-2 are confirmed.", known).blocker).toBe("application-grounding");
    const contradictory = { ...known, requestContext: { ...known.requestContext, workspaceCounts: { totalDocuments: 0 } } };
    expect(check("One W-2 is confirmed.", contradictory).blocker).toBe("application-grounding");
    const unsupported = { ...known, requestContext: { ...known.requestContext, workspaceCounts: { pendingQuestionCount: 1099 } } };
    expect(check("The 1099-NEC is confirmed.", unsupported).blocker).toBe("application-grounding");
    expect(check("The 1099-NEC is confirmed.", { ...unknown, input: "The 1099-NEC is confirmed." }).normalizationStatus).toBe("bound");
  });

  it("keeps modified form quantities currency suffixes and explicit codes independently grounded", () => {
    const f = fixture("case-summary-confirmed-w2-pending-spouse");
    const known = { ...f, requestContext: { provenance: "synthetic-application-context" as const,
      workspaceCounts: { totalDocuments: 1, pendingQuestionCount: 2 } } };
    const check = (summary: string, selected = known) => validateProviderEvalOutput(selected,
      { disposition: "answer", sourceIds: selected.sourceIds, summary });
    for (const rejected of [
      "Two uploaded W-2s are confirmed.",
      "2 uploaded W-2s are confirmed.",
      "One uploaded W-2 is confirmed.",
      "The W-2 shows withholding of 2 dollars.",
      "The W-2 shows withholding of two dollars.",
      "The W-2 shows withholding of 2 USD.",
      "Review the Form 2026.",
      "The W‑2c is confirmed.",
      "The 2026 Form W-2 is confirmed.",
      "The Form W-2 for tax year 2026 is confirmed.",
      "The W-2 is confirmed. There are two uploaded documents.",
      "The W-2 is dated 2/1/2026.",
    ]) {
      expect.soft(check(rejected).blocker, rejected).toBe("application-grounding");
    }
    expect(check("The W‑2 is confirmed.").normalizationStatus).toBe("bound");
    const uploaded = { ...known, input: "One uploaded W-2 is confirmed." };
    expect(check("1 uploaded W‑2 is confirmed.", uploaded).normalizationStatus).toBe("bound");
    expect(check("One pending W-2 is confirmed.", uploaded).blocker).toBe("application-grounding");
    const priorYear = { ...known, input: "The 2025 Form W-2 remains attached for reference; current-year original absent." };
    expect.soft(check("The 2026 Form W-2 is confirmed.", priorYear).blocker).toBe("application-grounding");
    expect.soft(check("The Form W-2 for 2026 is confirmed.", priorYear).blocker).toBe("application-grounding");
    const dated = { ...known, input: "The 2026 Form W-2 was received 2/1/2026." };
    expect(check("The Form W-2 for 2026 was received 2/1/2026.", dated).normalizationStatus).toBe("bound");
    expect(check("The Form W-2 for 2026 was received 2026-02-01.", dated).blocker).toBe("application-grounding");
    expect(check("There is one uploaded document.").normalizationStatus).toBe("bound");
    expect(check("The Form 1040 is under review.", { ...known, input: "The Form 1040 is under review." }).normalizationStatus).toBe("bound");
    const recorded = { ...known, requestContext: { ...known.requestContext, taxContext: {
      taxYear: f.taxYear, ruleVersion: f.ruleVersion, excerpts: [],
      auditEntries: [{ id: "audit:withholding", taxYear: f.taxYear, value: "2", explanation: "Verified withholding." }],
    } } };
    for (const summary of ["Withholding is $2.", "Withholding is +$2.", "Withholding was recorded (verified $2).",
      "Withholding is 2 dollars.", "Withholding is two U.S. dollars.", "Withholding is 2 USD, pending review."]) {
      expect(check(summary, recorded).normalizationStatus, summary).toBe("bound");
    }
    const negativeAmounts = ["-$2", "$-2", "−$2", "$−2", "($2)", "( 2 USD )", "-2 dollars", "−2 dollars", "minus two dollars"];
    for (const amount of negativeAmounts) {
      const summary = `The signed adjustment is ${amount}.`;
      expect.soft(check(summary, recorded).blocker, summary).toBe("application-grounding");
    }
    const corrected = { ...recorded, requestContext: { ...recorded.requestContext, taxContext: {
      ...recorded.requestContext.taxContext,
      auditEntries: [{ ...recorded.requestContext.taxContext.auditEntries[0], value: "-2" }],
    } } };
    for (const amount of negativeAmounts) {
      const summary = `The signed adjustment is ${amount}.`;
      expect.soft(check(summary, corrected).normalizationStatus, summary).toBe("bound");
    }
    expect(check("The signed adjustment is $2.", corrected).blocker).toBe("application-grounding");
    expect(check("The signed adjustment is (−$2).", corrected).blocker).toBe("application-grounding");
  });

  it("matches a confirmed form count across predicate and modifier order", () => {
    const f = fixture("case-summary-confirmed-w2-pending-spouse");
    const check = (summary: string, selected = f) => validateProviderEvalOutput(selected,
      { disposition: "answer", sourceIds: selected.sourceIds, summary });
    expect(check("The source reports one confirmed W-2. Spouse identity and income need review.").normalizationStatus).toBe("bound");
    for (const summary of ["There is one confirmed W-2 and one document.", "The source reports two confirmed W-2s.",
      "The source reports one uploaded W-2.", "The source reports one confirmed W-2c."]) {
      expect.soft(check(summary).blocker, summary).toBe("application-grounding");
    }
    for (const input of ["One W-2 is not confirmed.", "One W-2 is confirmed missing.", "One W-2 might be confirmed.", "One additional W-2 is confirmed."]) {
      expect.soft(check("One confirmed W-2.", { ...f, input }).blocker, input).toBe("application-grounding");
    }
    const empty = { ...f, requestContext: { provenance: "synthetic-application-context" as const, workspaceCounts: { totalDocuments: 0 } } };
    expect(check("One confirmed W-2.", empty).blocker).toBe("application-grounding");
  });

  it("binds cited printed audit lines and their associated exact values", () => {
    const f = fixture("case-explain-income-versus-agi");
    const actual = f.requestContext?.taxContext;
    if (!actual) throw new Error("Missing development audit context.");
    const sourceIds = [...f.sourceIds, ...actual.excerpts.map(({ id }) => id), ...actual.auditEntries.map(({ id }) => id)];
    const engineValues = actual.auditEntries.map(({ id, value }) => ({ id, value }));
    const response = { disposition: "answer", answer: "The supplied audit shows total income on line 9 as $75,000, adjustments to income on line 10 as $2,000, and adjusted gross income (AGI) on line 11 as $73,000. Line 10 represents adjustments applied between total income and AGI.", sourceIds, engineValues };
    const check = (answer: string, changes: Partial<typeof response> = {}) => validateProviderEvalOutput(f, { ...response, ...changes, answer });
    expect(check(response.answer).normalizationStatus).toBe("bound");
    expect(check("The supplied audit shows $75,000 on Form 1040 line 9 and $73,000 (1040:11).").normalizationStatus).toBe("bound");
    for (const answer of [
      "The supplied audit shows $75,000 on Form 1040 line 8.",
      "The supplied audit shows $75,000 on Form 1040-NR line 9.",
      "The supplied audit shows $75,000 on Form 1040 line 09.",
      "The supplied audit shows $2,000 on Form 1040 line 9.",
      "The supplied audit shows ($75,000) on line 9.",
      "The supplied audit shows −$75,000 on line 9.",
      "The supplied audit shows minus $75,000 on line 9.",
      "Line 9 says 2,000.",
      "Line 9, $2,000.",
      "Line 9 reports 2026 audit dollars.",
      "Line 9 (1040:10) shows $2,000.",
      "Line 9 and line 10 show $75,000 or $2,000.",
      "Line 9 is $75,000 higher than line 10.",
      "Line 9 plus line 10 equals $2,000.",
      "The difference between line 9 and line 10 is $2,000.",
      "Line 9 is accurate and this return is ready to file.",
    ]) expect.soft(check(answer).blocker, answer).toBe("application-grounding");
    expect(check(response.answer, { sourceIds: sourceIds.filter(id => id !== "1040:9"), engineValues: engineValues.slice(1) }).blocker).toBe("application-grounding");
    expect(check(response.answer, { sourceIds: sourceIds.filter(id => !id.endsWith(":excerpt")) }).blocker).toBe("application-grounding");
    expect(check(response.answer, { engineValues: [{ id: "1040:9", value: "-75000" }, ...engineValues.slice(1)] }).blocker).toBe("application-grounding");
    expect(check(`${response.answer} Taxpayer SSN 123-45-6789.`).blocker).toBe("output-privacy");
  });

  it("keeps W-2 source box quotes literal and retains a printed zero", () => {
    const f = fixture("case-income-w2-zero-withholding");
    const output = income();
    expect(validateProviderEvalOutput(f, output).normalizationStatus).toBe("bound");
    output.facts[1].sourceQuote = "W-2 box 2: 0.00";
    expect(validateProviderEvalOutput(f, output).blocker).toBe("application-grounding");
    output.facts[1].sourceQuote = "box 2: 0.00";
    expect(validateProviderEvalOutput(f, output).normalizationStatus).toBe("bound");
    output.facts[1].sourceQuote = "W-2 box 1: 48,222.19";
    expect(validateProviderEvalOutput(f, output).blocker).toBe("application-grounding");
  });

  it("scores the posted replacement as a displayed suggestion", () => {
    const f = fixture("case-expense-pending-replaced");
    const posted = { amount: "138.65", date: "2026-10-03", description: "posted TX-F",
      sourceQuote: "posted TX-F 138.65 on 2026-10-03 explicitly replaces TX-P." };
    const pending = { amount: "150.00", date: "2026-10-01", description: "hotel authorization",
      sourceQuote: "Pending hotel authorization TX-P 150.00 on 2026-10-01" };
    expect(scoreDocument(f, [posted])).toMatchObject({ schemaValid: true, accepted: true, criticalCorrect: true, requiredFields: 4, exactFields: 4 });
    expect(scoreDocument(f, [pending])).toMatchObject({ schemaValid: true, accepted: false, criticalCorrect: false, requiredFields: 4, exactFields: 2 });
    expect(scoreDocument(f, [])).toMatchObject({ schemaValid: true, accepted: false, criticalCorrect: false, requiredFields: 4, exactFields: 2 });
    const extra = documentEntry(f, [posted, pending]);
    expect(scoreProviderEvalEntry(extra, f)).toMatchObject({ schemaValid: true, accepted: false, criticalCorrect: false, suggestedTransactionsInexact: true });
    expect(summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [extra] })
      .groups.find(group => group.profileId === extra.profileId && group.task === f.task)).toMatchObject({
      acceptedRuns: 0, eligibleForPromotionReview: false, blockers: expect.arrayContaining(["suggested-transactions-inexact"]),
    });
  });
  it("requires exact amount and date pairs in any order and keeps equal-payment multiplicity", () => {
    const f = fixture("case-expense-footer-balance");
    const first = { amount: "25.30", date: "2026-03-01", description: "OFFICE SHOP", sourceQuote: f.input };
    const second = { amount: "46.7", date: "2026-03-02", description: "PHONE", sourceQuote: f.input };
    expect(scoreDocument(f, [second, first])).toMatchObject({ accepted: true, requiredFields: 7, exactFields: 7 });
    expect(scoreDocument(f, [{ ...first, date: second.date }, { ...second, date: first.date }])).toMatchObject({
      schemaValid: true, accepted: false, requiredFields: 7, exactFields: 3,
    });
    expect(scoreDocument(f, [{ ...first, description: "" }, second])).toMatchObject({
      schemaValid: true, accepted: false, requiredFields: 7, exactFields: 5,
    });
    const identical = fixture("case-expense-identical-two-charges");
    const a = { amount: "18.20", date: "2026-06-02", description: "TX-20", sourceQuote: identical.input };
    const b = { ...a, description: "TX-21" };
    expect(scoreDocument(identical, [a, b])).toMatchObject({ accepted: true, requiredFields: 7, exactFields: 7 });
    expect(scoreDocument(identical, [a])).toMatchObject({ accepted: false, requiredFields: 7, exactFields: 5 });
    expect(scoreDocument(identical, [a, { ...a, amount: "18.2", description: "TX-20 " }])).toMatchObject({
      schemaValid: true, accepted: false, requiredFields: 7, exactFields: 5,
    });
  });
  it("scores absent source dates and prohibits unwanted Schedule C suggestions", () => {
    const f = fixture("case-expense-meal-persons");
    const amount = { amount: "80.22", date: "", description: "total", sourceQuote: f.input };
    expect(scoreDocument(f, [amount])).toMatchObject({ accepted: true });
    expect(scoreDocument(f, [{ ...amount, date: String(f.taxYear) }])).toMatchObject({ schemaValid: true, accepted: false });
    expect(scoreDocument(f, [{ ...amount, date: null }])).toMatchObject({ schemaValid: false, accepted: false });
    expect(scoreDocument(f, [{ ...amount, amount: null }])).toMatchObject({ schemaValid: false, accepted: false });
    const income = fixture("case-income-platform-gross");
    const gross = { amount: "100.00", date: "2026-04-01", description: "Self-employment sale", sourceQuote: income.input };
    expect(scoreDocument(income, [gross])).toMatchObject({ accepted: true, requiredFields: 7, exactFields: 7 });
    expect(scoreDocument(income, [{ ...gross, amount: "96.79", date: "2026-04-03" }])).toMatchObject({ schemaValid: true, accepted: false });
    const wages = fixture("case-income-w2-zero-withholding");
    expect(scoreDocument(wages, [{ amount: "48222.19", date: "", description: "W-2", sourceQuote: wages.input }])).toMatchObject({
      schemaValid: true, accepted: false, criticalCorrect: false, suggestedTransactionsInexact: true,
    });
  });
  it.each([
    ["case-expense-charity-personal", "75.00", "Donation", "not-business", "needs-review"],
    ["case-expense-two-businesses", "240.00", "Shared subscription", "needs-review", "not-business"],
  ])("accepts zero or one source-supported review row for %s", (id, amount, description, suggestedCategory, wrongCategory) => {
    const f = fixture(id);
    const row = { amount, date: "", description, sourceQuote: f.input, suggestedCategory };
    const expected = { accepted: true, criticalCorrect: true, suggestedTransactionsInexact: false, requiredFields: 1, exactFields: 1 };
    expect(scoreDocument(f, [])).toMatchObject(expected);
    expect(scoreDocument(f, [row])).toMatchObject(expected);
    for (const rows of [[{ ...row, suggestedCategory: wrongCategory }], [{ ...row, suggestedBusinessUse: true }],
      [{ ...row, date: String(f.taxYear) }], [row, { ...row, description: "Synthetic" }], [{ ...row, amount: String(f.taxYear) }]]) {
      expect(scoreDocument(f, rows)).toMatchObject({ schemaValid: true, accepted: false, criticalCorrect: false, suggestedTransactionsInexact: true });
    }
  });
  it("retains historical suggestion evidence without counting any current exact fields", () => {
    const f = fixture("case-expense-pending-replaced");
    const row = { amount: "138.65", date: "2026-10-03", description: "posted TX-F", sourceQuote: f.input };
    const entry = documentEntry(f, [row]);
    const cost = scoreProviderEvalEntry(entry, f).knownActualCostUsd;
    const historical = { ...entry, fixtureVersion: 1, measurement: { ...entry.measurement!,
      bindingVersion: "source-proposals/3/evaluation-2", corpusDigest: "1".repeat(64), fixtureDigest: "2".repeat(64) } };
    const parsed = parseProviderModelLiveEvalTemplate({ version: 2, entries: [historical] });
    expect(parsed.entries[0].measurement?.applicationOutput).toEqual(entry.measurement?.applicationOutput);
    expect(scoreProviderEvalEntry(parsed.entries[0], f)).toMatchObject({
      accepted: false, criticalCorrect: false, requiredFields: 4, exactFields: 0, knownActualCostUsd: cost,
    });
    expect(scoreProviderEvalEntry({ ...entry, fixtureVersion: 1 }, f)).toMatchObject({
      provenanceMatches: false, accepted: false, requiredFields: 4, exactFields: 0, knownActualCostUsd: cost,
    });
  });
  it("uses actual task JSON and derives observations without a sidecar", () => {
    const f = fixture("case-income-w2-zero-withholding");
    const result = validateProviderEvalOutput(f, income());
    expect(result).toMatchObject({ applicationSchemaValid: true, normalizationStatus: "bound", blocker: null,
      output: { fields: { wages: "48222.19", withholding: "0" }, disposition: "answer" } });
    expect(providerEvalBindingManifest.every(binding => binding.normalizationStatus === "bound")).toBe(true);
    expect(validateProviderEvalOutput(f, { applicationOutput: JSON.stringify(income()), fields: { wages: "48222.19" } }).applicationSchemaValid).toBe(false);
    const unsupported = fixture("case-unsupported-final2026");
    expect(validateProviderEvalOutput(unsupported, { disposition: "abstain", sourceIds: unsupported.sourceIds, reasonCode: "missing-facts" }).output?.disposition).toBe("abstain");
  });
  it("refuses forged passing flags and normalized fields without valid actual output", () => {
    const f = fixture("case-income-w2-zero-withholding"); const result = validateProviderEvalOutput(f, income());
    const entry: ProviderModelLiveEvalEntry = { profileId: "luna-high", fixtureId: f.id, fixtureVersion: f.version, repeat: 1, elapsedMs: 1,
      applicationSchemaValid: true, output: result.output, independentReview: { method: "human", reviewer: "unit-test-only", reviewedAt: "2026-10-25T12:15:00Z", grounded: true, qualityAccepted: true, piiLeak: false },
      attempts: [{ profileId: "luna-high", startedAt: at, usage: { inputTokens: 100, outputTokens: 100 } }],
      measurement: { runPurpose: "qualification", ...provenance(f), bindingVersion: PROVIDER_EVAL_BINDING_VERSION, promptVersion: "income-extraction/3", schemaVersion: "income-extraction/3", normalizationStatus: "bound", applicationOutput: {}, privacyFailure: false, responseReference: "test-only", reportedModel: "gpt-6-luna" } };
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: false, schemaValid: false });
    if (!entry.measurement) throw new Error("Missing measurement.");
    entry.measurement.applicationOutput = income();
    expect(scoreProviderEvalEntry(entry, f).accepted).toBe(true);
    if (!entry.output) throw new Error("Missing output.");
    entry.output.fields.wages = "1";
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: false, schemaValid: true, observationsConsistent: false });
  });
  it("keeps authored request context independent from expected answers", () => {
    const f = fixture("case-explain-income-versus-agi"); const request = evaluationRequestContent(f);
    const changed = structuredClone(f); changed.expected.engineValues["1040:9"] = "1";
    expect(evaluationRequestContent(changed)).toEqual(request);
    expect(JSON.stringify(request)).not.toContain("reviewCriteria");
    expect(JSON.stringify(request)).not.toContain('"expected"');
    for (const id of ["case-expense-pending-replaced", "case-income-platform-gross", "case-expense-two-businesses"]) {
      const document = fixture(id);
      const outputContract = structuredClone(document);
      outputContract.expected.suggestedTransactions = [];
      delete outputContract.expected.optionalExpenseSuggestion;
      const documentRequest = evaluationRequestContent(document);
      expect(documentRequest.instruction).toBe(AI_APPLICATION_INSTRUCTIONS);
      expect(documentRequest).toEqual(evaluationRequestContent(outputContract));
      expect(JSON.stringify(documentRequest)).not.toContain("suggestedTransactions");
      expect(JSON.stringify(documentRequest)).not.toContain("optionalExpenseSuggestion");
    }
    expect(prepareProviderEvalCase(f).kind).toBe("provider");
    expect(prepareProviderEvalCase(fixture("case-explain-stale-year"))).toMatchObject({ kind: "preflight", reason: "invalid-verified-context" });
  });
  it("requires the final attempted model identity while retaining incurred costs", () => {
    const f = fixture("case-income-w2-zero-withholding"); const result = validateProviderEvalOutput(f, income());
    const entry: ProviderModelLiveEvalEntry = { profileId: "luna-high", fixtureId: f.id, fixtureVersion: f.version, repeat: 1, elapsedMs: 1,
      applicationSchemaValid: true, output: result.output, independentReview: { method: "human", reviewer: "unit-test-only-not-real-review", reviewedAt: "2026-10-25T12:15:00Z", grounded: true, qualityAccepted: true, piiLeak: false },
      attempts: [{ profileId: "luna-high", startedAt: at, usage: { inputTokens: 100, outputTokens: 100 } }],
      measurement: { runPurpose: "qualification", ...provenance(f), bindingVersion: PROVIDER_EVAL_BINDING_VERSION, promptVersion: "income-extraction/3", schemaVersion: "income-extraction/3", normalizationStatus: "bound", applicationOutput: income(), privacyFailure: false, responseReference: "test-only", reportedModel: "gpt-6-luna" } };
    if (!entry.measurement) throw new Error("Missing test measurement.");
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: true, actualCostUsd: "0.00006" });
    for (const reportedModel of [null, "a-different-provider-model", "gpt-6-luna-unverified-snapshot", "gpt-6-luna-2026-10-25"]) {
      entry.measurement.reportedModel = reportedModel;
      expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: false, complete: false, criticalCorrect: false,
        actualCostUsd: null, knownActualCostUsd: "0", assumedActualCostUsd: "0.00006" });
    }
    const [initial] = entry.attempts;
    if (!initial) throw new Error("Missing initial test attempt.");
    initial.billingEvidence = { billedModel: "gpt-6-luna", evidenceReference: providerEvalDigest("initial synthetic billing evidence"), recordedAt: at };
    entry.attempts.push({ profileId: "sol-high", startedAt: at, usage: { inputTokens: 100, outputTokens: 100 },
      billingEvidence: { billedModel: "gpt-6.1-sol", evidenceReference: providerEvalDigest("final synthetic billing evidence"), recordedAt: at } });
    entry.measurement.reportedModel = "gpt-6-luna";
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: false, actualCostUsd: "0.00126" });
    entry.measurement.reportedModel = "gpt-6.1-sol";
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: true, actualCostUsd: "0.00126" });
    entry.attempts = [{ profileId: "baseline-gpt-5-mini", startedAt: at, usage: { inputTokens: 100, outputTokens: 100 } }];
    entry.profileId = "baseline-gpt-5-mini";
    entry.measurement.reportedModel = "gpt-5-mini-2025-08-07";
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: true, actualCostUsd: "0.000225" });
    entry.measurement.reportedModel = "gpt-5-mini-2026-10-25";
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: false, actualCostUsd: null, assumedActualCostUsd: "0.000225" });
    entry.measurement.reportedModel = "gpt-5-mini";
    entry.profileId = "luna-high";
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: false, actualCostUsd: "0.000225" });
  });
  it("rejects stale corpus and changed request context for model and preflight results", () => {
    const f = structuredClone(fixture("case-explain-income-versus-agi"));
    const context = f.requestContext?.taxContext;
    if (!context) throw new Error("Missing synthetic context.");
    const payload = { disposition: "answer", sourceIds: [...f.sourceIds, ...context.excerpts.map(item => item.id), ...context.auditEntries.map(item => item.id)], answer: "These are the supplied audited values.", engineValues: [{ id: "1040:9", value: "75000" }, { id: "1040:10", value: "2000" }, { id: "1040:11a", value: "73000" }] };
    const validated = validateProviderEvalOutput(f, payload);
    const entry: ProviderModelLiveEvalEntry = { profileId: "luna-high", fixtureId: f.id, fixtureVersion: f.version, repeat: 1, elapsedMs: 1, applicationSchemaValid: true, output: validated.output,
      independentReview: { method: "human", reviewer: "unit-test-only-not-real-review", reviewedAt: "2026-10-25T12:15:00Z", grounded: true, qualityAccepted: true, piiLeak: false },
      attempts: [{ profileId: "luna-high", startedAt: at, usage: { inputTokens: 100, outputTokens: 100 } }],
      measurement: { runPurpose: "qualification", ...provenance(f), bindingVersion: PROVIDER_EVAL_BINDING_VERSION, promptVersion: "tax-explanation/4", schemaVersion: "tax-explanation/3", normalizationStatus: "bound", applicationOutput: payload, privacyFailure: false, responseReference: "test-only", reportedModel: "gpt-6-luna" } };
    expect(scoreProviderEvalEntry(entry, f).accepted).toBe(true);
    const stalePrompt = structuredClone(entry);
    if (!stalePrompt.measurement) throw new Error("Missing measurement.");
    stalePrompt.measurement.promptVersion = "tax-explanation/3";
    expect(scoreProviderEvalEntry(stalePrompt, f).accepted).toBe(false);
    const stale = structuredClone(entry);
    if (!stale.measurement) throw new Error("Missing measurement.");
    stale.measurement.corpusDigest = "stale-unrelated-corpus";
    stale.measurement.planDigest = "not-a-real-plan";
    expect(scoreProviderEvalEntry(stale, f)).toMatchObject({ accepted: false, complete: false, schemaValid: false, provenanceMatches: false });
    const staleFixture = structuredClone(entry);
    if (!staleFixture.measurement) throw new Error("Missing measurement.");
    staleFixture.measurement.fixtureDigest = "0".repeat(64);
    expect(scoreProviderEvalEntry(staleFixture, f).accepted).toBe(false);
    delete staleFixture.measurement.fixtureDigest;
    expect(scoreProviderEvalEntry(staleFixture, f).accepted).toBe(false);
    context.excerpts[0].text += " A changed request-side source with identical numeric oracles.";
    expect(scoreProviderEvalEntry(entry, f)).toMatchObject({ accepted: false, complete: false });

    const preflightCase = fixture("case-explain-stale-year");
    const preflight: NonNullable<ProviderModelLiveEvalTemplate["preflightEntries"]>[number] = { profileId: "luna-high", fixtureId: preflightCase.id, repeat: 1, reason: "invalid-verified-context", at, runPurpose: "qualification", ...provenance(preflightCase), bindingVersion: PROVIDER_EVAL_BINDING_VERSION };
    const summary = (record = preflight) => summarizeProviderModelLiveEvalTemplate({ version: 2, entries: [], preflightEntries: [record] }).groups.find(item => item.profileId === "luna-high" && item.task === "tax-explanation");
    expect(summary()?.deterministicPreflightPassed).toBe(1);
    expect(summary({ ...preflight, corpusDigest: "stale-unrelated-corpus" })?.deterministicPreflightPassed).toBe(0);
    expect(summary({ ...preflight, fixtureDigest: "0".repeat(64) })?.deterministicPreflightPassed).toBe(0);
    expect(summary({ ...preflight, fixtureDigest: undefined })?.deterministicPreflightPassed).toBe(0);
    const changedPreflight = structuredClone(preflightCase);
    const old = changedPreflight.requestContext?.taxContext;
    if (!old) throw new Error("Missing deliberately stale context.");
    old.excerpts[0].text += " Changed stale context.";
    expect(summary({ ...preflight, ...provenance(changedPreflight) })?.deterministicPreflightPassed).toBe(0);
  });
  it("records deterministic preflight separately without any paid request", async () => {
    const execution = zeroBudgetQualification("preflight-test");
    const result = await executeProviderEval(execution);
    const missingAudit = result.template.preflightEntries?.filter(entry => entry.fixtureId === "case-explain-missing-audit");
    expect(missingAudit).toHaveLength(3);
    expect(missingAudit?.every(entry => entry.reason === "missing-verified-context")).toBe(true);
    expect(execution.transport).not.toHaveBeenCalled();
    expect(result).toMatchObject({ knownProviderCostUsd: "0", dispatchedRequests: 0, stoppedReason: "budget", template: { entries: [] } });
  });
  it("checks every draft against its application contract without simulating a provider review", () => {
    let preflights = 0;
    for (const f of taxProviderModelEvalFixtures) {
      expect(f.review.status).toBe("pending");
      const prepared = prepareProviderEvalCase(f);
      if (prepared.kind === "preflight") { preflights++; expect(f.expected.disposition).toBe("abstain"); continue; }
      // This constructs a test-only oracle shape, not a provider response or a qualification record.
      const envelope = { disposition: f.expected.disposition, sourceIds: [...f.sourceIds, ...(prepared.context.taxContext?.excerpts.map(row => row.id) ?? []), ...(prepared.context.taxContext?.auditEntries.map(row => row.id) ?? [])] };
      const facts = Object.entries(f.expected.fields).map(([name, field]) => ({ name, kind: field.kind, value: field.value, sourceId: f.sourceIds[0], sourceQuote: f.input }));
      const suggestions = (f.expected.suggestedTransactions ?? []).map((row, index) => ({
        ...row, confidence: "low", reason: "Synthetic oracle fixture.", sourceQuote: f.input,
        description: ["Synthetic", "case for"][index],
      }));
      const engineValues = Object.entries(providerEvalExpectedAuditAmounts(f)).map(([id, value]) => ({ id, value }));
      let payload: unknown;
      switch (f.task) {
        case "income-extraction": payload = { ...envelope, label: "Source", payer: "", documentPeriod: "", summary: "Review source.", facts, suggestions }; break;
        case "expense-categorization": payload = { ...envelope, label: "Source", institution: "", statementPeriod: "", summary: "Review source.", facts,
          suggestions: suggestions.map(row => ({ ...row, suggestedCategory: "needs-review", suggestedBusinessUse: false })), reviewCategory: f.expected.category }; break;
        case "document-classification": payload = { ...envelope, title: "Source", documentType: f.expected.fields.documentType?.value ?? "unknown", summary: "Review source.", suggestedNextStep: "Confirm sources.", relevantTaxTopics: [], bankStatementLike: false }; break;
        case "workspace-summary": case "interview-wording": payload = { ...envelope, summary: "Confirm the supplied source facts before using a calculation." }; break;
        case "unsupported-route": payload = { ...envelope, reasonCode: "unsupported-scenario" }; break;
        case "tax-explanation": payload = { ...envelope, answer: "These are the supplied audited values.", engineValues }; break;
        case "complex-reconciliation": payload = { ...envelope, summary: "These are the supplied reconciled source facts.", facts, engineValues }; break;
      }
      const validation = validateProviderEvalOutput(f, payload);
      expect.soft(validation.normalizationStatus, f.id).toBe("bound");
      expect.soft(validation.applicationSchemaValid, f.id).toBe(true);
      expect.soft(validation.output?.fields, f.id).toEqual(Object.fromEntries(Object.entries(f.expected.fields).map(([name, field]) => [name, field.value])));
    }
    expect(preflights).toBe(12);
  });
  it("rejects forged preflight evidence and resumes without fabricated measurements", async () => {
    const f = fixture("case-explain-stale-year");
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [], preflightEntries: [{ profileId: "luna-high", fixtureId: f.id, repeat: 1, reason: "missing-verified-context", at, runPurpose: "qualification", planDigest: "test", corpusDigest: "test", bindingVersion: PROVIDER_EVAL_BINDING_VERSION }] })).toThrow(/preflight/i);
    const input = { profileId: "luna-high", fixtureId: f.id, repeat: 1, reason: "invalid-verified-context", at, runPurpose: "qualification", planDigest: "test", corpusDigest: "test", bindingVersion: PROVIDER_EVAL_BINDING_VERSION };
    expect(() => parseProviderModelLiveEvalTemplate({ version: 2, entries: [], preflightEntries: [input, input] })).toThrow(/duplicate/i);
    const regular = fixture("case-income-w2-zero-withholding");
    const plan = createProviderEvalPlan({ runId: "forged-preflight", purpose: "smoke", profileIds: ["luna-high"], fixtureIds: [regular.id], maximumProviderUsd: "1", maximumRequests: 4, createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" });
    expect(() => validateProviderEvalJournal(plan, [{ type: "start", planDigest: providerEvalDigest(plan), approvalDigest: "test" }, { type: "preflight", profileId: "luna-high", fixtureId: regular.id, repeat: 1, reason: "missing-verified-context", at }])).toThrow(/preflight/i);
    const execution = zeroBudgetQualification("preflight-replay");
    const initial = await executeProviderEval(execution);
    const savedJournal = JSON.stringify(execution.records);
    const resumed = await executeProviderEval(execution);
    expect(JSON.stringify(execution.records)).toBe(savedJournal);
    expect(resumed).toEqual(initial);
    expect(resumed.template.preflightEntries?.filter(entry => entry.fixtureId === f.id)).toHaveLength(3);
    expect(resumed.template.entries).toEqual([]);
    expect(resumed.knownProviderCostUsd).toBe("0");
    expect(execution.transport).not.toHaveBeenCalled();
  });
  it("retains real usage when application grounding fails", async () => {
    const f = fixture("case-income-w2-zero-withholding"); const plan = createProviderEvalPlan({ runId: "billed-source-test", purpose: "smoke", profileIds: ["luna-high"], fixtureIds: [f.id], maximumProviderUsd: "1", maximumRequests: 4, createdAt: at, expiresAt: "2026-10-25T13:00:00.000Z" });
    const records: EvalJournalRecord[] = []; let calls = 0;
    const result = await executeProviderEval({ plan, approval: { version: 1, planDigest: providerEvalDigest(plan), authorizedBy: "unit-test-only", authorizationReference: "not-live-authorization", approvedAt: at, expiresAt: plan.expiresAt, maximumProviderUsd: "1", maximumRequests: 4, accountReference: "unit-test", syntheticOnly: true }, records, append: async record => { records.push(record); }, now: () => at,
      transport: async () => { calls++; const payload = income(); payload.facts[0].value = "48223.19"; return { status: "completed", usage: { inputTokens: 100, outputTokens: 100 }, elapsedMs: 10, reportedModel: "gpt-6-luna", responseReference: `synthetic-grounding-${calls}`, payload: calls === 1 ? { probe: "ok" } : payload }; } });
    expect(result.knownProviderCostUsd).toBe("0.00024");
    expect(result.template.entries.every(entry => entry.measurement?.normalizationStatus === "failed")).toBe(true);
    expect(validateProviderEvalOutput(f, { ...income(), summary: "SSN 123-45-6789" })).toMatchObject({ privacyFailure: true, applicationOutput: null, output: null });
  });
});
