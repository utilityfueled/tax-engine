import Decimal from "decimal.js";
import { Traditional401kWorkpaperSchema, ordinaryPlanPayrollFields, verifyOrdinaryW2TraditionalDeferral, type OrdinaryPlanPayroll } from "@/engine/forms/ordinary-w2-traditional-401k";
import type { GuidedFlowState } from "./guided-interview-flow";
import { hasGuidedBankInterestPaperFacts } from "./guided-bank-interest-paper";

export interface GuidedTraditional401kDraft {
  plan?: "" | "traditional-non-simple-401k" | "non-simple-401k-with-designated-roth" | "traditional-403b" | "403b-with-designated-roth" | "governmental-457b-roth-only" | "other";
  ordinaryRoth457ContributionsConfirmed?: boolean | null;
  annualAdditionsWithinLimitConfirmed?: boolean | null;
  planSourceReference?: string;
  totalElectiveDeferrals?: string;
  onlyPlanConfirmed?: boolean | null;
  noExcessOrCorrectiveDistributionsConfirmed?: boolean | null;
}

export function isSingleWagePlanReturn(state: GuidedFlowState, wageCount: number) {
  return state.segmentation.filingStatus === "single" && wageCount === 1 && state.segmentation.incomeTypes.length === 1
    && state.segmentation.incomeTypes[0] === "w2-wages" && state.segmentation.lifeEvents.length === 0;
}

export function canConfirmSingleEmployeePlan(state: GuidedFlowState, wageCount: number) {
  if (state.segmentation.filingStatus !== "single" || state.segmentation.lifeEvents.length) return false;
  const types = state.segmentation.incomeTypes;
  if (types.length === 1 && types[0] === "w2-wages") return wageCount === 1 || wageCount === 2;
  return wageCount === 1 && hasGuidedBankInterestPaperFacts(state);
}

export function canConfirmJointEmployeePlans(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "mfj" && state.segmentation.lifeEvents.length === 0
    && state.segmentation.incomeTypes.length === 1 && state.segmentation.incomeTypes[0] === "w2-wages"
    && state.sectionData["personal-info"]?.dependentCount === "0" && !state.sectionData["personal-info"]?.dependents?.length;
}

export function readTraditional401kPlan(state: GuidedFlowState, wageCount: number, payroll: OrdinaryPlanPayroll & { wages: string }, originalReference: string, draft?: GuidedTraditional401kDraft) {
  if (!draft && ordinaryPlanPayrollFields.every(field => new Decimal(payroll[field] ?? "0").isZero())) return undefined;
  const recorded = draft?.totalElectiveDeferrals?.trim() ?? "";
  const checked = Traditional401kWorkpaperSchema.safeParse({ ...draft, totalElectiveDeferrals: recorded.replaceAll(",", "") });
  if (!(canConfirmSingleEmployeePlan(state, wageCount) || canConfirmJointEmployeePlans(state)) || !checked.success || !/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u.test(recorded)) {
    throw new Error("Review the plan type, annual deferrals and corrections on the employer plan record.");
  }
  if (state.taxYear !== 2025 && state.taxYear !== 2026) throw new Error("Select the year of the employer plan record.");
  verifyOrdinaryW2TraditionalDeferral(state.taxYear, payroll.wages, payroll, originalReference, checked.data);
  return { ...checked.data, totalElectiveDeferrals: new Decimal(checked.data.totalElectiveDeferrals).toFixed(2) };
}
