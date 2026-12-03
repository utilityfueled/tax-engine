// @vitest-environment jsdom
/** Spec: spec/state/pa-retirement-sources.yaml#full-year-pension-and-social-security */
import assert from "node:assert/strict";
import { useState } from "react";
import { expect, it } from "vitest";
import { PAResidencyDetails } from "@/components/guided-interview/pa-residency-details";
import { PAOrdinaryReturnDetails } from "@/components/guided-interview/pa-ordinary-return-details";
import { calculatePAResidencySources } from "@/engine/state/pa-residency-sources";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { parseGuidedFlowState, updateSectionData } from "@/lib/guided-interview-flow";
import { buildGuidedPAResidencySources, confirmGuidedPAResidencySources } from "@/lib/guided-pa-residency-facts";
import { emptyGuidedPAOrdinaryReturnFacts } from "@/lib/guided-pa-ordinary-return-facts";
import { confirmPAResidentPension, paPensionQuestions, startPAResidentPension } from "@/lib/guided-pa-resident-pension";
import { TaxYearInputSchema } from "@/models/inputs";
import { paOrdinaryReturnFixture } from "../../fixtures/pa-ordinary-return";
import { completeRetirementSource, completeSocialSecuritySource, completeSocialSecurityTreatment } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { mountGuidedPanel } from "./guided-panel-dom";

function retiree() {
  const state = ordinaryW2Interview(2025);
  state.segmentation.stateCode = "PA";
  state.segmentation.incomeTypes = ["retirement", "social-security"];
  delete state.sectionData["income-w2"];
  const person = state.sectionData["personal-info"];
  assert.ok(person);
  Object.assign(person, { dateOfBirth: "1958-02-05", addressLine1: "100 Fictional Street", city: "Harrisburg", state: "PA", zip: "17101" });
  state.sectionData["income-retirement"] = { entries: [{ ...completeRetirementSource,
    grossDistribution: "31000", taxableAmount: "31000", federalWithheld: "1500" }] };
  state.sectionData["income-social-security"] = { ...completeSocialSecurityTreatment, netBenefits: "", federalWithheld: "",
    entries: [{ ...completeSocialSecuritySource, recipient: "Jordan A Example", benefitsPaid: "18000", netBenefits: "18000", federalWithheld: "300" }] };
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const residency = paOrdinaryReturnFixture("resident").input.paResidencySources;
  residency.wages = [];
  residency.interest = [];
  residency.sourceFactsConfirmed = null;
  Object.assign(residency.residency, { schoolDistrictCode: "22275", schoolDistrictName: "Harrisburg City" });
  const pension = startPAResidentPension(input), [row] = pension.statements;
  row.sourceReference = "Original current-year Form 1099-R";
  Object.assign(row.qualification, { planType: "employer_401a_defined_benefit", normalRetirementAge: 62,
    planSource: { sourceReference: "Written retirement plan" }, administrator: { sourceReference: "Administrator contribution history" },
    formerEmployer: { name: "Former fictional employer", ein: "31-0000002", sourceReference: "Retirement letter" },
    actualRetirementDate: "2023-12-15", distributionDate: "2025-01-31", paEmployeeContributions: "0", priorRecoveredContributions: "0" });
  for (const {keys} of paPensionQuestions) for (const key of keys) row.qualification[key] = true;
  residency.retirementSources = pension;
  return { state, input, residency };
}

const ssaConfirmation = "This is my only SSA-1099. It reports my own U.S. Social Security retirement benefits for 2025 only, with no earlier-year payment or other benefit.";
const noReturn = /no 2025 Pennsylvania income tax return is required/i;

it("retains the late retiree refund evidence as unconfirmed after editing", async () => {
  const { state, input, residency } = retiree();
  const pension = input.form1099R?.[0], socialSecurity = input.formSSA1099?.[0];
  assert.ok(pension && socialSecurity);
  Object.assign(pension, { state: "PA", stateWithheld: "100.23" });
  residency.socialSecurityRetirement = { ownCurrentYearRetirementBenefitConfirmed: true, original: socialSecurity };
  const originalInput = { ...input, paResidencySources: residency };
  const initial = emptyGuidedPAOrdinaryReturnFacts();
  initial.timing.date = "2026-12-03";
  initial.sourceFactsConfirmed = true;
  let saved = state;
  function Interview() {
    const [data, setData] = useState<typeof initial | undefined>(initial);
    return <PAOrdinaryReturnDetails originalInput={originalInput} data={data} onChange={next => {
      saved = updateSectionData(saved, "state-return", { additionalStateWithholding: "", stateEstimatedPayments: [], paOrdinaryReturnFacts: next });
      setData(next);
    }} />;
  }
  const panel = await mountGuidedPanel(<Interview />);
  try {
    await panel.change("Payer and Pennsylvania account records reference", "Fictional PA account and payer history");
    await panel.change("Date I checked both refund records", "2026-12-03");
    await panel.change("I have not filed a Pennsylvania return or submitted another claim for this 2025 refund.", "true");
    const facts = parseGuidedFlowState(JSON.stringify(saved))?.sectionData["state-return"]?.paOrdinaryReturnFacts;
    expect(facts?.voluntaryRetireeRefund).toMatchObject({ reviewedThrough: "2026-12-03", noPriorClaimOrReturn: true,
      noOtherFilingRequirement: null, noWithholdingCorrection: null });
    expect(facts?.sourceFactsConfirmed).not.toBe(true);
  } finally {
    await panel.dispose();
  }
});

it("confirms and reopens a full-year Pennsylvania retiree with zero taxable income", async () => {
  const { state, input, residency } = retiree();
  let saved = state;
  function Interview() {
    const [draft, setDraft] = useState(residency);
    return <PAResidencyDetails originalInput={input} data={draft} onChange={next => {
      assert.ok(next);
      saved = updateSectionData(saved, "state-return", {
        additionalStateWithholding: "", stateEstimatedPayments: [], paResidencySources: next,
      });
      setDraft(next);
    }} />;
  }
  const panel = await mountGuidedPanel(<Interview />);
  try {
    expect(panel.container.textContent).not.toMatch(noReturn);
    await panel.change(ssaConfirmation, "true");
    await panel.click("Confirm my Pennsylvania pension records");
    await panel.click("Confirm all actual PA source records after the last edit");
    expect(panel.container.textContent).toMatch(noReturn);
    const reopened = parseGuidedFlowState(JSON.stringify(saved));
    assert.ok(reopened);
    const originalInput = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(reopened));
    const sources = buildGuidedPAResidencySources(originalInput, reopened.sectionData["state-return"]?.paResidencySources);
    const calculation = calculatePAResidencySources(originalInput, sources);
    expect(calculation.compensation.toFixed()).toBe("0");
    expect(calculation.totalOrdinaryPATaxableIncome.toFixed()).toBe("0");
    expect(calculation.retirementSources?.excludedEligibleRetirement.toFixed()).toBe("31000");
    expect(calculation.retirementSources?.paWithholding.toFixed()).toBe("0");

    const changed = structuredClone(originalInput);
    assert.ok(changed.formSSA1099?.[0]);
    changed.formSSA1099[0].netBenefits = "18000.01";
    expect(() => buildGuidedPAResidencySources(changed, sources)).toThrow(/retirement statement/i);
    await panel.render(<PAResidencyDetails originalInput={changed} data={sources} onChange={() => {}} />);
    expect(panel.container.textContent).not.toMatch(noReturn);
  } finally {
    await panel.dispose();
  }
});

it("binds actual Pennsylvania pension withholding to the current original after reopening", async () => {
  const { state, input, residency } = retiree();
  const [statement] = input.form1099R ?? [];
  assert.ok(statement);
  Object.assign(statement, { state: "PA", stateWithheld: "100.23", stateDistribution: "31000" });
  let saved = state;
  function Interview() {
    const [draft, setDraft] = useState(residency);
    return <PAResidencyDetails originalInput={input} data={draft} onChange={next => {
      assert.ok(next);
      saved = updateSectionData(saved, "state-return", {
        additionalStateWithholding: "", stateEstimatedPayments: [], paResidencySources: next,
      });
      setDraft(next);
    }} />;
  }
  const panel = await mountGuidedPanel(<Interview />);
  try {
    await panel.change(ssaConfirmation, "true");
    await panel.click("Confirm my Pennsylvania pension records");
    expect(panel.container.textContent).toMatch(/confirm.*actual Pennsylvania withholding/i);
    await panel.change("Payer record showing Pennsylvania withholding was paid", "Fictional annual remittance confirmation");
    await panel.change("The payer confirmed the full Box 14 amount was actually withheld for Pennsylvania.", "true");
    await panel.change("None of this withholding was refunded, transferred or credited elsewhere.", "true");
    await panel.click("Confirm my Pennsylvania pension records");
    await panel.click("Confirm all actual PA source records after the last edit");
    expect(panel.container.textContent).not.toMatch(noReturn);
    const savedSource = parseGuidedFlowState(JSON.stringify(saved))?.sectionData["state-return"]?.paResidencySources;
    assert.ok(savedSource?.retirementSources);
    const confirmed = buildGuidedPAResidencySources(input, savedSource);
    expect(calculatePAResidencySources(input, confirmed).retirementSources?.paWithholding.toFixed()).toBe("100.23");

    const changed = structuredClone(input);
    changed.form1099R![0].stateWithheld = "100.24";
    expect(() => confirmPAResidentPension(changed, savedSource.retirementSources!)).toThrow(/actual Pennsylvania withholding/i);
    expect(() => buildGuidedPAResidencySources(changed, savedSource)).toThrow(/pension|original/i);
  } finally {
    await panel.dispose();
  }
});

it("holds stale and unqualified retiree records and gives separate withholding guidance", async () => {
  const { input, residency } = retiree();
  const [statement] = input.form1099R ?? [];
  assert.ok(statement);
  const originalWithoutWithholding = structuredClone(statement);
  const pension = residency.retirementSources;
  assert.ok(pension);
  const verifiedPension = confirmPAResidentPension(input, pension);
  residency.socialSecurityRetirement = { ownCurrentYearRetirementBenefitConfirmed: true };
  Object.assign(statement, { state: "PA", stateWithheld: "100", stateDistribution: "31000" });
  const [row] = verifiedPension.statements;
  row.original = structuredClone(statement);
  row.withholding = { ...row.withholding, state: "PA", amount: "100", actuallyWithheldConfirmed: null };
  residency.retirementSources = verifiedPension;
  const panel = await mountGuidedPanel(<PAResidencyDetails originalInput={input} data={residency} onChange={() => {}} />);
  try {
    expect(panel.container.textContent).toMatch(/PA-40 line 13/i);
    expect(panel.container.textContent).toMatch(/1099-R.*paper return/i);
    expect(panel.container.textContent).not.toMatch(noReturn);
    expect(() => confirmGuidedPAResidencySources(input, residency)).toThrow(/remittance.*proof/i);
    row.withholding.actuallyWithheldConfirmed = true;
    const confirmed = confirmGuidedPAResidencySources(input, residency);
    const calculation = calculatePAResidencySources(input, confirmed);
    expect(calculation.totalOrdinaryPATaxableIncome.toFixed()).toBe("0");
    expect(calculation.retirementSources?.paWithholding.toFixed()).toBe("100");
    await panel.render(<PAResidencyDetails originalInput={input} data={confirmed} onChange={() => {}} />);
    expect(panel.container.textContent).not.toMatch(noReturn);

    input.form1099R = [originalWithoutWithholding];
    const excluded = confirmPAResidentPension(input, pension);
    excluded.statements[0].qualification.eligiblePlanConfirmed = false;
    residency.retirementSources = excluded;
    await panel.render(<PAResidencyDetails originalInput={input} data={residency} onChange={() => {}} />);
    expect(panel.container.textContent).toMatch(/plan does not qualify.*Pennsylvania tax/i);
    expect(panel.container.textContent).not.toMatch(noReturn);
    expect(() => confirmGuidedPAResidencySources(input, residency)).toThrow(/Code 7 cost recovery/i);
  } finally {
    await panel.dispose();
  }
});
