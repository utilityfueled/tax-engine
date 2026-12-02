/** Spec: spec/federal/ordinary-daycare-employee-benefits.yaml */
import { expect,it } from "vitest";
import { confirmJointWagePaperDraft, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { expectedGuidedDaycareBox10 } from "@/lib/guided-daycare-employee-benefits";
import { employeeDaycareInterview } from "../../guided-interview/ordinary-employee-daycare";

it.each([2025,2026] as const)("binds the employee FSA and rechecks the saved household in %i",year=>{
  const {state,facts}=employeeDaycareInterview(year);
  expect(expectedGuidedDaycareBox10(state)).toBe("1200");
  facts.household.daycare.reimbursedAmount="1,200.00";
  state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,facts);
  const reopened=parseGuidedFlowState(JSON.stringify(state))!;
  expect(prepareGuidedJointWageReturn(reopened)).toBeTruthy();
  reopened.sectionData.credits!.dependentCareBenefits!.employeeBenefits![0].benefitsReported="1199.99";
  expect(prepareGuidedJointWageReturn(reopened)).toBeNull();
  expect(()=>expectedGuidedDaycareBox10(reopened)).toThrow();
  expect(()=>confirmJointWagePaperDraft(state,{...facts, household:{...facts.household, daycare:{...facts.household.daycare,reimbursedAmount:"1199.99"}}})).toThrow();
});
