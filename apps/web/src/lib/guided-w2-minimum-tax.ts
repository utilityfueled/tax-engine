import { OrdinaryW2MinimumTaxSchema, singleWagesExceedAmtExemption } from "@/engine/forms/ordinary-w2-minimum-tax";
import { parseGuidedDisplayAmount } from "./guided-currency";
import { isSingleWagePlanReturn } from "./guided-traditional-401k-paper";
import type { GuidedFlowState } from "./guided-interview-flow";

export interface GuidedMinimumTaxDraft {
  sourceReference?: string;
  noOptionExerciseConfirmed?: boolean | null;
  noOtherAmtAdjustmentsOrPreferencesConfirmed?: boolean | null;
  noSeparateForm6251CreditRequirementsConfirmed?: boolean | null;
}

export function needsSingleWageMinimumTaxCheck(state: GuidedFlowState, wageCount: number, wages?: string) {
  const year = state.taxYear;
  const amount = parseGuidedDisplayAmount(wages);
  return (year === 2025 || year === 2026) && amount.isFinite() && isSingleWagePlanReturn(state, wageCount)
    && singleWagesExceedAmtExemption(year, amount.toFixed());
}

export function readSingleWageMinimumTax(state: GuidedFlowState, wageCount: number, wages: string, draft?: GuidedMinimumTaxDraft) {
  if (!needsSingleWageMinimumTaxCheck(state, wageCount, wages)) return undefined;
  const review = OrdinaryW2MinimumTaxSchema.safeParse(draft);
  if (!review.success) throw new Error("Review your payroll and tax records for the alternative minimum tax questions.");
  return review.data;
}
