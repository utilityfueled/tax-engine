import Decimal from "decimal.js";
import { Traditional401kWorkpaperSchema, TwoTraditional401kPlansSchema, ordinaryPlanPayrollFields, verifyOrdinaryW2TraditionalDeferral, type OrdinaryPlanPayroll } from "@/engine/forms/ordinary-w2-traditional-401k";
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

type GuidedAnnualTraditional401kRecord = {
  employerEin?: string;
  planSourceReference?: string;
  totalElectiveDeferrals?: string;
};
export interface GuidedTwoTraditional401kPlansDraft {
  first?: GuidedAnnualTraditional401kRecord;
  second?: GuidedAnnualTraditional401kRecord;
  annualPlanRecordsConfirmed?: boolean | null;
  onlyRegularTraditionalPlansConfirmed?: boolean | null;
  noExcessCatchUpOrCorrectionsConfirmed?: boolean | null;
}

const annualPlanAmount = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u;

export function readTwoTraditional401kPlans(draft: GuidedTwoTraditional401kPlansDraft) {
  function readRecord(record?: GuidedAnnualTraditional401kRecord) {
    const amount = record?.totalElectiveDeferrals?.trim() ?? "";
    if (!annualPlanAmount.test(amount)) throw new Error("Enter the annual deferrals in dollars and cents for each employer.");
    return { ...record, totalElectiveDeferrals: amount.replaceAll(",", "") };
  }
  const checked = TwoTraditional401kPlansSchema.safeParse({ ...draft, first: readRecord(draft.first), second: readRecord(draft.second) });
  if (!checked.success) throw new Error("Confirm both final annual plan records, regular 401(k) plan types and the absence of corrections or catch-up deferrals.");
  return checked.data;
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
  if (!(canConfirmSingleEmployeePlan(state, wageCount) || canConfirmJointEmployeePlans(state)) || !checked.success || !annualPlanAmount.test(recorded)) {
    throw new Error("Review the plan type, annual deferrals and corrections on the employer plan record.");
  }
  if (state.taxYear !== 2025 && state.taxYear !== 2026) throw new Error("Select the year of the employer plan record.");
  verifyOrdinaryW2TraditionalDeferral(state.taxYear, payroll.wages, payroll, originalReference, checked.data);
  return { ...checked.data, totalElectiveDeferrals: new Decimal(checked.data.totalElectiveDeferrals).toFixed(2) };
}
