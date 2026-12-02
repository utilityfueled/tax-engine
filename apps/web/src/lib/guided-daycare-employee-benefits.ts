import { DaycareEmployeeBenefits, OrdinaryDaycareFacts, reconciledDaycareBenefit } from "@/engine/forms/ordinary-daycare";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";

/** Reconcile the same Part II and III records used in the family candidate before accepting positive Box 10. */
export function expectedGuidedDaycareBox10(state: GuidedFlowState): string {
  if (state.segmentation.filingStatus !== "hoh" || !state.sectionData.credits?.dependentCareBenefits) return "0";
  const input = buildTaxInputFromGuidedData(state);
  const wage = input?.w2s?.[0];
  if (!input || !wage || input.w2s?.length !== 1 || input.taxpayer.dependents?.length !== 1 || wage.accountHolder !== "primary" ||
      (state.taxYear !== 2025 && state.taxYear !== 2026)) throw new Error("Confirm the single parent's original W-2, child and employee FSA worksheet.");
  const care = OrdinaryDaycareFacts.parse(input.dependentCare);
  const benefits = DaycareEmployeeBenefits.parse(input.dependentCareBenefits);
  return reconciledDaycareBenefit(care,benefits,wage.box10DependentCareBenefits,state.taxYear).toFixed();
}
