/**
 * Spec: state/pa-ordinary-return.yaml (saved-interview-round-trip). Engine-only cohorts entered through the guided
 * interview, saved as JSON and reopened: the reopened interview gives the same hand-derived PA lines.
 */
import { afterEach, expect, it, vi } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { parseGuidedFlowState, startInterview, type GuidedFlowState } from "@/lib/guided-interview-flow";
import { reviewGuidedPA2026OrdinaryDraft } from "@/lib/guided-pa-2026-ordinary-draft";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { computeGuidedPreview } from "@/lib/guided-preview-compute";
import { TaxYearInputSchema } from "@/models/inputs";
import { guidedPARetirementSourceFixture } from "../../fixtures/guided-pa-bridge-complete";
import { pa2026OrdinaryDraftFixture } from "../../fixtures/pa-2026-ordinary-draft";
import { completePersonalInfo, completeW2Entry } from "../../guided-interview/complete-facts";

afterEach(() => vi.useRealTimers());

function reopen(state: GuidedFlowState): GuidedFlowState {
  const restored = parseGuidedFlowState(JSON.stringify(state));
  if (!restored) throw new Error("The saved fictional interview did not reopen");
  return restored;
}

type Status = "resident" | "part_year" | "nonresident";

/** The 2026 draft fixture entered as a guided interview, optionally with a Box 12 code D deferral inside Box 5 and Box 16. */
function guided2026(status: Status, deferral?: string) {
  const fixture = pa2026OrdinaryDraftFixture(status);
  const original = fixture.input.w2s[0];
  const person = fixture.input.taxpayer.primary;
  const state = startInterview({ filingStatus: "single", stateCode: "PA", incomeTypes: ["w2-wages"], lifeEvents: [] }, 2026);
  state.sectionData["personal-info"] = {
    ...structuredClone(completePersonalInfo),
    firstName: person.firstName, lastName: person.lastName, ssn: person.ssn, dateOfBirth: person.dateOfBirth ?? "",
    dependentCount: "0", dependentCountConfirmedForYear: 2026, dependents: [],
    stateResidency: status === "resident" ? "full-year" : status === "part_year" ? "part-year" : "nonresident",
    addressLine1: "10 Fictional Way", city: "Albany", state: "NY", zip: "12201",
  };
  const box1 = deferral ? (Number(original.wages) - Number(deferral)).toFixed(2) : original.wages;
  state.sectionData["income-w2"] = { entries: [{
    ...structuredClone(completeW2Entry), sourceTaxYear: "2026",
    employerName: original.employer.name, employerEin: original.employer.ein,
    wages: box1, federalWithheld: original.federalWithheld, ...(deferral ? { box12CodeD: deferral } : {}),
    socialSecurityWages: original.socialSecurityWages, socialSecurityWithheld: original.socialSecurityWithheld,
    medicareWages: original.medicareWages, medicareWithheld: original.medicareWithheld,
    stateTaxReporting: "single", state: "PA", stateWages: original.stateWages,
    stateWithheld: original.stateTaxWithheld, localWages: "0", localTaxWithheld: "0", localityName: "",
  }] };
  const originalInput = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const input = { ...originalInput, paResidencySources: confirmGuidedPAResidencySources(originalInput, fixture.input.paResidencySources) };
  fixture.facts.timing.asOfDate = "2027-01-01";
  fixture.sources.otherStateTaxes.jurisdictions[0].completeThroughDate = "2027-01-01";
  const paOrdinaryReturnFacts = confirmGuidedPAOrdinaryReturnFacts(input, fixture.facts);
  const paOrdinaryReturnCompletionSources = confirmGuidedPAOrdinaryReturnCompletionSources(input, fixture.sources, paOrdinaryReturnFacts);
  state.sectionData["state-return"] = {
    stateEstimatedPayments: [], additionalStateWithholding: "",
    paResidencySources: input.paResidencySources, paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources,
  };
  return state;
}

function review2026(state: GuidedFlowState) {
  const data = state.sectionData["state-return"];
  if (!data?.paResidencySources) throw new Error("The saved PA sources are missing");
  const built = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const { result } = reviewGuidedPA2026OrdinaryDraft({ ...built, paResidencySources: data.paResidencySources }, data);
  expect(result.readiness.filingEligible).toBe(false);
  const { pa40 } = result.pa;
  return { box1: built.w2s[0]?.wages, lines: [pa40.compensation, pa40.taxLiability, pa40.stateWithholding, pa40.taxDue, pa40.netOverpayment].map(v => v.toFixed()) };
}

// Hand-derived: Box 1 72,000.00 + code D 3,000.00 = Box 5 = 75,000.00 (PA-40 IN 2025 p.12: employee retirement
// contributions are PA compensation). Resident 75,000 x 3.07% = 2,302.50 -> 2,303. Part-year Box 16 39,000 ->
// 1,197.30 -> 1,197. Nonresident Box 16 9,000 -> 276.30 -> 276. Withholding equals tax in each fixture.
it.each([
  ["resident", "75000", "2303"],
  ["part_year", "39000", "1197"],
  ["nonresident", "9000", "276"],
] as const)("PA 2026 draft for a %s W-2 with a code D deferral gives the same lines after the interview is saved and reopened", (status, compensation, tax) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 1, 1, 12));
  const state = guided2026(status, "3000.00");
  const before = review2026(state);
  expect(before).toEqual({ box1: "72000.00", lines: [compensation, tax, tax, "0", "0"] });
  expect(review2026(reopen(state))).toEqual(before);
});

// Code 7 eligible employer plan, $5,000 excluded (PA-40 IN 2025 p.13); W-2 60,000 x 3.07% = 1,842; withholding
// 2,000 W-2 + 500 1099-R = 2,500; refund 658.
it("PA ordinary retirement exclusion gives the same lines after the interview is saved and reopened", () => {
  const { state } = guidedPARetirementSourceFixture();
  const want = { stateTax: "1842", stateWithholding: "2500", stateRefund: "658", stateAmountOwed: "0" };
  expect(computeGuidedPreview(state)?.state).toMatchObject(want);
  const restored = reopen(state);
  // Reopening keeps every saved 1099-R field (it only adds the defaulted requiresIraConfirmation: false for a pension).
  expect(restored.sectionData["income-retirement"]).toMatchObject(state.sectionData["income-retirement"] ?? {});
  expect(restored.sectionData["state-return"]?.paResidencySources?.retirementSources)
    .toEqual(state.sectionData["state-return"]?.paResidencySources?.retirementSources);
  expect(computeGuidedPreview(restored)?.state).toMatchObject(want);
});
