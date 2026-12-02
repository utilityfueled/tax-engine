/**
 * Spec: state/pa-ordinary-return.yaml (saved-interview-round-trip). Engine-only cohorts entered through the guided
 * interview, saved as JSON and reopened: the reopened interview gives the same hand-derived PA lines.
 */
import Decimal from 'decimal.js';
import { afterEach, expect, it, vi } from "vitest";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { parseGuidedFlowState, startInterview, type GuidedFlowState } from "@/lib/guided-interview-flow";
import { reviewGuidedPA2026OrdinaryDraft } from "@/lib/guided-pa-2026-ordinary-draft";
import { confirmGuidedPAOrdinaryReturnCompletionSources } from "@/lib/guided-pa-ordinary-return-completion";
import { confirmGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { computeGuidedPreview } from "@/lib/guided-preview-compute";
import { TaxYearInputSchema } from "@/models/inputs";
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from "@/engine/state/pa-ordinary-return";
import { calculatePA2026MarriedOrdinaryDraft } from "@/engine/state/pa-married-ordinary-return";
import type { StateReturnData } from "@/lib/guided-interview-flow";
import type { TaxYearInput } from "@/models/inputs";
import { guidedPARetirementSourceFixture } from "../../fixtures/guided-pa-bridge-complete";
import { electPA2026MarriedDisposition, pa2026MarriedOrdinaryDraftFixture } from "../../fixtures/pa-2026-married-ordinary-draft";
import { pa2026OrdinaryBusinessDraftFixture } from "../../fixtures/pa-2026-ordinary-business-draft";
import { rebindPA2026Draft } from "../../fixtures/pa-2026-ordinary-draft";
import { paMoverNonresidentFixture, paResidentBaseFixture, rebindPAMover } from "../../fixtures/pa-ordinary-movers-nonresidents";
import { earlyRow, withRefund, withRetirementRows } from "../../fixtures/pa-retirement-methods";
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
  const box1 = deferral ? new Decimal(original.wages).minus(deferral).toFixed(2) : original.wages;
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

// Engine-only cohorts (lead's closing list item 3). Their federal originals have no guided entry here (the 2026 married
// draft has no web caller; the 2026 Schedule C and retirement cohorts are engine fixtures), so the PA source packets the
// interview stores in its State Return section are saved as JSON, reopened through parseGuidedFlowState, and must come
// back unchanged and give the same hand-derived lines. Amounts repeat the derivations in the engine tests named below.
type SingleFixture = { input: TaxYearInput; facts: unknown; sources?: unknown; completion?: unknown };

function reopenSinglePackets<F extends SingleFixture>(f: F): F & { sources: unknown } {
  const year = f.input.taxpayer.taxYear;
  const state = startInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: "PA" }, year);
  const saved = { paResidencySources: f.input.paResidencySources, paOrdinaryReturnFacts: f.facts, paOrdinaryReturnCompletionSources: f.sources ?? f.completion };
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", ...saved } as StateReturnData;
  const data = reopen(state).sectionData["state-return"];
  const back = { paResidencySources: data?.paResidencySources, paOrdinaryReturnFacts: data?.paOrdinaryReturnFacts, paOrdinaryReturnCompletionSources: data?.paOrdinaryReturnCompletionSources };
  expect(back).toEqual(JSON.parse(JSON.stringify(saved)));
  return { ...f, input: { ...f.input, paResidencySources: back.paResidencySources } as TaxYearInput, facts: back.paOrdinaryReturnFacts, sources: back.paOrdinaryReturnCompletionSources };
}

const pa40 = (p: ReturnType<typeof calculatePAOrdinaryReturn>["pa40"]) =>
  [p.compensation, p.totalPATaxableIncome, p.taxLiability, p.stateWithholding, p.taxDue, p.netOverpayment].map(v => v.toFixed());

const nyFormer = { name: "Fictional Albany Printing Company", ein: "32-0000003" };
// tests/engine/state/pa-retirement-methods.test.ts (PA-40 IN 2025 pp.12-13, 42; PA-40 SP 2025 p.5).
const retirement = {
  // W-2 50,000.00 + code 1 cost recovery 4,749.60 = 54,750; + interest 120 = 54,870; tax 1,685; withheld 1,689; refund 4.
  "resident code 1 cost recovery": { make: () => withRefund(withRetirementRows(paResidentBaseFixture(2025), [earlyRow({ paWithheld: "150.00" })]), "4"),
    lines: ["54750", "54870", "1685", "1689", "0", "4"], sp: "54870" },
  // NY commuter with a code 1 $10,000 distribution, no PA services or PA-resident contributions: 52,000; 1,596; 1,696; refund 100; SP 60,000.
  "nonresident excluded code 1": { make: () => withRefund(withRetirementRows(paMoverNonresidentFixture("nonresident-ny", 2025), [
    earlyRow({ gross: "10000.00", contributions: "2000.00", paWithheld: "100.00", former: nyFormer, nonresidentSourcing: { noPAServices: true, noResidentContributions: true, sepp: null } }),
  ]), "100"), lines: ["52000", "52000", "1596", "1696", "0", "100"], sp: "60000" },
  // Jul 15 mover: March $6,000 (NY period) excluded, September $4,000 less $500 basis taxable: 24,000 + 3,500 = 27,500; 844; SP 32,500.
  "part-year split by distribution date": { make: () => withRetirementRows(paMoverNonresidentFixture("inbound", 2025), [
    earlyRow({ account: "Fictional-Albany-Printing-401k", payer: "Fictional Albany Printing 401(k) Plan", payerTin: "32-0000004", gross: "6000.00", contributions: "1000.00",
      distributionDate: "2025-03-10", former: nyFormer, nonresidentSourcing: { noPAServices: true, noResidentContributions: true, sepp: null } }),
    earlyRow({ gross: "4000.00", contributions: "500.00", distributionDate: "2025-09-15", paWithheld: "107.20" }),
  ]), lines: ["27500", "27500", "844", "844", "0", "0"], sp: "32500" },
} as const;

it.each(Object.keys(retirement))("PA ordinary %s gives the same lines after the State Return packets are saved and reopened", name => {
  const c = retirement[name as keyof typeof retirement];
  const f = reopenSinglePackets(c.make());
  const r = calculatePAOrdinaryReturn(f.input, f.facts, f.sources);
  expect([...pa40(r.pa40), r.scheduleSP.eligibilityIncome.toFixed()]).toEqual([...c.lines, c.sp]);
});

// tests/engine/state/pa-elective-deferrals.test.ts (PA-40 IN 2025 p.12). Box 12 deferrals are added to Box 1 (D, E, G);
// Roth (AA), 501(c)(18)(D) (H) and DD health coverage are already in, or never in, PA compensation.
const box12 = [
  ["box12CodeE", "77000.00", "80000.00", "3000.00"], ["box12CodeG", "77000.00", "80000.00", "3000.00"], ["box12CodeD", "77000.00", "80000.00", "3000.00"],
  ["box12CodeH", "80000.00", "80000.00", "3000.00"], ["box12CodeAA", "80000.00", "80000.00", "3000.00"], ["box12CodeDD", "80000.00", "80000.00", "9123.45"],
] as const;
it.each(box12.flatMap(row => [[...row, 2025], [...row, 2026]] as const))(
  "PA ordinary resident W-2 with %s gives the same lines after the State Return packets are saved and reopened (%s Box 1, %s Box 5, %s, %s)",
  (code, box1, box5, amount, year) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(year + 1, 0, 2, 12));
    const f = paResidentBaseFixture(year);
    Object.assign(f.input.w2s[0], { wages: box1, medicareWages: box5, socialSecurityWages: box5, stateWages: box5, stateTaxWithheld: "2460.00", [code]: amount });
    Object.assign(f.input.paResidencySources.wages[0].payroll[0], { grossCompensation: box5, paServicesCompensation: box5, outsidePAServicesCompensation: "0" });
    rebindPAMover(f);
    if (f.input.form1099Int.length) delete f.sources.eitcChildInventory;
    const back = reopenSinglePackets(f);
    expect(back.input.paResidencySources?.wages[0].original?.[code]).toBe(amount);
    // 80,000 + 120 interest = 80,120 x 3.07% = 2,459.684 -> 2,460; withheld 2,460.
    const p = year === 2025 ? calculatePAOrdinaryReturn(back.input, back.facts, back.sources).pa40 : calculatePA2026OrdinaryDraft(back.input, back.facts, back.sources).pa.pa40;
    expect(pa40(p)).toEqual(["80000", "80120", "2460", "2460", "0", "0"]);
  });

// tests/engine/state/pa-2026-ordinary-business-draft.test.ts: Schedule C 39 50,632; PA-40 75,000 + 50,632 = 125,632; 3,857.
it("PA 2026 Schedule C draft gives the same lines after the State Return packets are saved and reopened", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 2, 12));
  const f = reopenSinglePackets(pa2026OrdinaryBusinessDraftFixture());
  const r = calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources);
  expect(r.readiness.filingEligible).toBe(false);
  expect([r.pa.scheduleC?.line39.toFixed(), ...pa40(r.pa.pa40)]).toEqual(["50632", "75000", "125632", "3857", "3857", "0", "0"]);
});

// tests/engine/state/pa-adversarial-triage.test.ts (item 5): 75,000 x 3.07% = 2,302.50 -> 2,303; withheld 2,284; due 19.
it("PA 2026 wage-only balance due draft gives the same lines after the State Return packets are saved and reopened", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 2, 12));
  const f = pa2026OrdinaryDraftFixture("resident");
  f.input.w2s[0].stateTaxWithheld = "2284.00";
  f.facts.timing.remainingTaxPayment = { status: "expected_payment", date: "2027-04-15", amountAppliedToTax: "19", sourceReference: "Fictional planned myPATH payment" };
  rebindPA2026Draft(f);
  const back = reopenSinglePackets(f);
  expect(pa40(calculatePA2026OrdinaryDraft(back.input, back.facts, back.sources).pa.pa40)).toEqual(["75000", "75000", "2303", "2284", "19", "0"]);
});

// tests/engine/state/pa-2026-married-ordinary-draft.test.ts: 33,124.60 -> 33,125; tax 1,017; SP 50 percent = 509; refund 509.
it("PA 2026 married joint draft gives the same lines after the State Return packet is saved and reopened", () => {
  const f = pa2026MarriedOrdinaryDraftFixture({ wages: ["33124.60"], withholding: ["1016.93"] });
  electPA2026MarriedDisposition(f, "509", "0");
  const state = startInterview({ filingStatus: "mfj", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: "PA" }, 2026);
  state.sectionData["state-return"] = { stateEstimatedPayments: [], additionalStateWithholding: "", paMarriedOrdinarySources: f.sources };
  const back = reopen(state).sectionData["state-return"]?.paMarriedOrdinarySources;
  expect(back).toEqual(JSON.parse(JSON.stringify(f.sources)));
  const [joint] = calculatePA2026MarriedOrdinaryDraft(f.input, back).pa.returns;
  expect([joint.pa40.compensation, joint.pa40.taxLiability, joint.pa40.stateWithholding, joint.scheduleSP.taxForgivenessCredit, joint.pa40.netOverpayment]
    .map(v => v.toFixed())).toEqual(["33125", "1017", "1017", "509", "509"]);
});
