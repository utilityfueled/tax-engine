import { ordinaryPlanPayrollFields } from "@/engine/forms/ordinary-w2-traditional-401k";
import { saverCreditRateAtIncome } from "@/engine/forms/form-8880";
import { roundDollar } from "@/utils/decimal";
import type { GuidedFlowState } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { isSingleWagePlanReturn } from "./guided-traditional-401k-paper";
import { isStartedW2 } from "./guided-w2-facts";

export interface GuidedOrdinarySaverCreditDraft {
  sourceReference?: string;
  notFullTimeStudentConfirmed?: boolean | null;
  noOtherRetirementOrAbleContributionsConfirmed?: boolean | null;
  noAgiRestorationsConfirmed?: boolean | null;
  noCountableRecentDistributionsConfirmed?: boolean | null;
  ordinaryUnextendedDueDateConfirmed?: boolean | null;
  distributionRecordsFrom?: string;
  distributionRecordsThrough?: string;
}

export function hasGuidedSaverCreditPaperFacts(state: GuidedFlowState): boolean {
  const wages = state.sectionData["income-w2"]?.entries.filter(isStartedW2) ?? [];
  const w2 = wages[0];
  if (!isSingleWagePlanReturn(state, wages.length) || !w2 || (state.taxYear !== 2025 && state.taxYear !== 2026)) return false;
  try {
    return ordinaryPlanPayrollFields.some(field => parseGuidedCurrency(w2[field]).gt(0))
      && saverCreditRateAtIncome("single", roundDollar(parseGuidedCurrency(w2.wages)), state.taxYear).gt(0);
  } catch {
    return false;
  }
}
