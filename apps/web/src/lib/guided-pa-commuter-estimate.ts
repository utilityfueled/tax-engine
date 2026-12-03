import { calculatePACommuterWageEstimate } from "@/engine/state/pa-2026-commuter-wage-estimate";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { parseGuidedCurrency } from "./guided-currency";
import type { GuidedFlowState } from "./guided-interview-flow";

export function reviewPACommuterEstimate(state: GuidedFlowState, today = currentLocalCivilDate()) {
  const { segmentation, sectionData } = state;
  const personal = sectionData["personal-info"];
  const data = sectionData["state-return"];
  const draft = data?.pa2026CommuterWages;
  if (state.taxYear !== 2026 || segmentation.filingStatus !== "single" || segmentation.stateCode !== "PA" ||
    segmentation.incomeTypes.length !== 1 || segmentation.incomeTypes[0] !== "w2-wages" || segmentation.lifeEvents.length) {
    throw new Error("This 2026 Pennsylvania estimate covers a single person with only wages from the two employers.");
  }
  if (personal?.stateResidency !== "nonresident" || personal.state?.trim().toUpperCase() !== "NY" || personal.spouse ||
    personal.dependentCount !== "0" || personal.dependentCountConfirmedForYear !== 2026 || personal.dependents?.length || personal.standardDeductionFacts?.primaryCanBeClaimedAsDependent ||
    personal.standardDeductionFacts?.primaryDeceased || personal.standardDeductionFacts?.shortTaxYear ||
    personal.standardDeductionFacts?.nonresidentAlien || personal.standardDeductionFacts?.dualStatusAlien) {
    throw new Error("Review your New York address, Pennsylvania nonresident status and household in Personal Information.");
  }
  const names = [personal.firstName, personal.lastName].map(part => part?.trim().toLowerCase());
  const sameEmployee = (name: string | undefined) => name?.trim().toLowerCase() === names.join(" ");
  if (names.some(part => !part) || !sameEmployee(draft?.pa?.employee) || !sameEmployee(draft?.ny?.employee)) {
    throw new Error("The first and last names on both pay statements must match your personal information.");
  }
  if (sectionData["income-w2"]?.entries.length || Object.keys(sectionData).some(key => key.startsWith("income-") && key !== "income-w2") ||
    sectionData.adjustments || sectionData["additional-deductions"] || sectionData["other-taxes"] || sectionData.credits ||
    sectionData.review?.qof2026Disclosure === true || sectionData.deductions?.method === "itemized") {
    throw new Error("Use the return review for annual W-2s, other income, adjustments or credits already entered.");
  }
  if (data?.stateEstimatedPayments?.length || data?.additionalStateWithholdingEntries?.length ||
    !parseGuidedCurrency(data?.additionalStateWithholding).isZero() ||
    Object.keys(data ?? {}).some(key => !["pa2026CommuterWages", "stateEstimatedPayments", "additionalStateWithholdingEntries", "additionalStateWithholding"].includes(key))) {
    throw new Error("Reconcile the other saved state records before using the two-payroll estimate.");
  }
  return calculatePACommuterWageEstimate({ ...draft, taxYear: state.taxYear }, today);
}
