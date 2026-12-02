/** Spec: spec/federal/ordinary-joint-daycare-paper.yaml */
import assert from "node:assert/strict";
import { expect, it } from "vitest";
import { calculateJointFamilyForm1040 } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { confirmJointWagePaperDraft, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { jointDaycareInterview } from "../../fixtures/ordinary-joint-daycare";

it("reconciles each spouse's W-2 before applying the care credit", () => {
  for (const year of [2025, 2026] as const) {
    const {state, draft} = jointDaycareInterview(year);
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft);
    const saved = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(saved?.sectionData.credits?.dependentCare);
    const prepared = prepareGuidedJointWageReturn(saved);
    assert.ok(prepared);
    const result = calculateJointFamilyForm1040(prepared.sources, prepared.workpaper, "2026-12-02");
    assert.ok(result.daycare);
    const form = Object.fromEntries(result.daycare.calculation.lines.map(row => [row.line, row.value.toFixed()]));
    expect(form).toMatchObject({"3":"3000","4":"78000","5":"2000","6":"2000","7":"80000","8":year === 2025 ? "0.2":"0.35","11":year === 2025 ? "400":"700"});
    expect(result.form1040.lines).toMatchObject({"1a":"80000","19":"2200","20":year === 2025 ? "400":"700","25a":"2200","33":"2200","16":year === 2025 ? "5346":"5243","22":year === 2025 ? "2746":"2343","37":year === 2025 ? "546":"143"});
    expect(result.schedule8812.lines.find(row => row.line === "13")?.value.toFixed()).toBe((year === 2025 ? "4946" : "4543"));
    saved.sectionData.credits.dependentCare.spouseEarnedIncome = "1999.99";
    expect(prepareGuidedJointWageReturn(saved)).toBeNull();
  }
});

it("blocks an incompatible saved return scope and altered original care facts", () => {
  const {state,draft} = jointDaycareInterview(2025);
  expect(() => confirmJointWagePaperDraft(state,{...draft,jointWages:{...draft.jointWages,onlyWagesConfirmed:true}})).toThrow();
  expect(() => confirmJointWagePaperDraft(state,{...draft,jointWages:{...draft.jointWages,child:{...draft.jointWages.child,ordinaryWagesAndChildCreditOnly:true}}})).toThrow();
  expect(() => confirmJointWagePaperDraft(state,{...draft,jointWages:{...draft.jointWages,daycare:undefined}})).toThrow();
  const child = state.sectionData.credits?.dependentCare?.qualifyingPersons?.[0];
  assert.ok(child);
  child.taxId = "111-22-3344";
  expect(() => confirmJointWagePaperDraft(state,draft)).toThrow();
});
