// @vitest-environment jsdom
/** Spec: state/oh-sd-100-district-register.yaml#senior-retiree-district-confirmation and state/oh-ordinary-senior-retiree-settlement.yaml. */
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { OhioSeniorRetireeDistrictDetails } from "@/components/guided-interview/ohio-senior-retiree-district-details";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { loadGuidedFlowState, saveGuidedFlowState, updateSectionData } from "@/lib/guided-interview-flow";
import { confirmGuidedOhioResidencyFacts } from "@/lib/guided-ohio-residency-facts";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { TaxYearInputSchema } from "@/models/inputs";
import { guidedOhioCohort } from "../../fixtures/guided-oh-sd-100-district-register";
import { required } from "../../fixtures/guided-oh-school-district-complete";
import { retireeFixture } from "../../fixtures/oh-sd-100-non-wage-income";
import { completeSocialSecuritySource, completeSocialSecurityTreatment } from "../../guided-interview/complete-facts";
import { mountGuidedPanel } from "./guided-panel-dom";

const federal = vi.hoisted(() => {
  const proof = {
    confirmation: "confirmed synthetic federal originals",
    paper: { ssn: "900700302" },
    sources: { taxpayer: { primary: { dateOfBirth: "1956-01-15" } }, retirement: { evidence: { medicarePremiums: "2220" } } },
    result: { form1040: { lines: { "5b": "31000", "6b": "9600", "11a": "40600" } } },
  };
  return { proof, originals: vi.fn().mockResolvedValue(proof) };
});
vi.mock("@/lib/guided-single-senior-retiree", () => ({
  hasGuidedSingleSeniorRetiree: () => true,
  readConfirmedSingleSeniorRetiree: () => federal.proof,
  readConfirmedSingleSeniorRetireeFacts: () => federal.proof,
  readConfirmedSingleSeniorRetireeOriginals: federal.originals,
}));

function retireeWithOhioDomicile() {
  const annual = retireeFixture({ code: "2301", name: "Amanda-Clearcreek LSD", city: "Amanda", zip: "43102" }, "31000");
  annual.taxpayer.primary.dateOfBirth = "1956-01-15";
  const pension = required(annual.form1099R?.[0]);
  delete pension.state;
  delete pension.stateWithheld;
  const { state } = guidedOhioCohort(annual);
  state.segmentation.incomeTypes.push("social-security");
  state.sectionData["income-social-security"] = {
    ...completeSocialSecurityTreatment, netBenefits: "", federalWithheld: "",
    entries: [{ ...completeSocialSecuritySource, recipient: "Avery School", beneficiaryTaxIdLast4: "0302",
      benefitsPaid: "18000", netBenefits: "18000", federalWithheld: "300" }],
  };
  const data = required(state.sectionData["state-return"]);
  delete data.ohioPayments;
  delete data.ohioSchoolDistrict;
  data.ohioResidency = confirmGuidedOhioResidencyFacts(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state)), data.ohioResidency);
  return state;
}

it("guides an Ohio retiree through the district, income and payment reviews, then holds a different filing day", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 12));
  const workspace = createWorkspaceRecord("oh-retiree-guided-interaction");
  const initial = retireeWithOhioDomicile();
  function Interview() {
    const [state, setState] = useState(() => loadGuidedFlowState(localStorage, workspace.id) ?? initial);
    return <OhioSeniorRetireeDistrictDetails state={state} workspace={workspace} cacheWorkspaceId={workspace.id} onChange={draft => {
      const current = required(state.sectionData["state-return"]);
      const next = updateSectionData(state, "state-return", { ...current, ohioSeniorRetireeDistrict: draft });
      expect(saveGuidedFlowState(localStorage, workspace.id, next)).toBe(true);
      setState(next);
    }} />;
  }
  let panel = await mountGuidedPanel(<Interview />);
  const text = () => panel.container.textContent;
  const saved = () => loadGuidedFlowState(localStorage, workspace.id)?.sectionData["state-return"]?.ohioSeniorRetireeDistrict;
  const status = async (needle: string) => vi.waitFor(() => expect(text()).toContain(needle));

  try {
    await panel.click("Confirm Ohio retiree district");
    await status("Enter and explicitly confirm your actual 2025 Finder result");
    expect(text()).not.toContain("2025 Ohio retirement income tax");
    for (const [field, value] of [
      ["Finder district number", "2301"], ["Finder district name", "Amanda-Clearcreek LSD"],
      ["Finder county", "Fairfield"], ["Finder lookup date", "2026-03-01"], ["Finder result reference", "Synthetic 2025 result"],
      ["I used my current return address, my Ohio home for all of 2025, in the 2025 lookup", "true"],
    ]) await panel.change(field, value);
    await panel.click("Confirm Ohio retiree district");
    await status("School district earned-income base: $0");
    expect(saved()?.confirmation).toBeTruthy();
    await panel.click("Confirm answers and calculate Ohio income tax");
    expect(panel.container.querySelector('[role="alert"]')).not.toBeNull();
    expect(text()).not.toContain("2025 Ohio retirement payments");
    for (const [field, value] of [
      ["Did you receive this pension on account of retirement?", "true"],
      ["Have you ever claimed the Ohio lump-sum retirement credit?", "false"],
      ["Have you ever claimed the Ohio lump-sum distribution credit?", "false"],
      ["Do you have Ohio income adjustments beyond Social Security and the Medicare premiums below, or credits beyond retirement, senior citizen, and exemption credits?", "false"],
      ["Are the Medicare premiums shown on your SSA-1099 your only eligible Ohio medical expenses? Answer Yes only if you paid all of those premiums, received no premium refunds, reimbursements, or dividends, and did not deduct or exclude the premiums from federal income. If your statement shows zero and you had no eligible expenses, answer Yes.", "true"],
    ]) await panel.change(field, value);
    await panel.click("Confirm answers and calculate Ohio income tax");
    await status("Ohio income tax after credits (IT 1040 line 10)$142");
    expect(saved()?.incomeTax?.confirmation).toBeTruthy();
    for (const [field, value] of [
      ["Tax year shown in Ohio account records", "2025"], ["Last four digits of SSN in Ohio account records", "1111"],
      ["Ohio account activity and notices reference", "Synthetic Ohio account records"], ["Date you checked Ohio records and plan to file", "2026-12-03"],
      ["2025 Ohio estimated payments", "0"], ["2025 Ohio extension payments", "0"], ["Prior overpayment applied to 2025", "0"],
      ["This is my first 2025 Ohio return. I have no federal or Ohio filing extension, payment extension, other state or school payments, Ohio use tax, assessments, penalties, refundable credits, or other account adjustments.", "true"],
      ["I plan to pay any Ohio balance electronically on the day I file", "true"],
    ]) await panel.change(field, value);
    await panel.click("Confirm Ohio retirement payments");
    await status("Match the last four digits");
    expect(saved()?.settlement?.confirmation).toBeUndefined();
    await panel.change("Last four digits of SSN in Ohio account records", "0302");
    await panel.click("Confirm Ohio retirement payments");
    await status("Ohio amount due on 2026-12-03 (line 22)$148");
    expect(saved()?.settlement?.confirmation).toBeTruthy();

    await panel.dispose();
    panel = await mountGuidedPanel(<Interview />);
    await status("Ohio amount due on 2026-12-03 (line 22)$148");
    await panel.dispose();
    vi.setSystemTime(new Date(2026, 11, 4, 12));
    panel = await mountGuidedPanel(<Interview />);
    await status("filing day");
    expect(text()).not.toContain("Ohio amount due");
    expect(panel.control("Date you checked Ohio records and plan to file").value).toBe("2026-12-03");
  } finally {
    await panel.dispose();
    localStorage.clear();
    vi.useRealTimers();
  }
});
