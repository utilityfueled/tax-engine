import type { GuidedFlowState } from "./guided-interview-flow";

export interface GuidedDependentStudentDraft {
  sourceTaxYear?: string; parentClaimReference?: string; schoolRecordReference?: string; parentReturnFiledOn?: string;
  studentDateOfBirth?: string; studentSsn?: string; parentClaimedStudentConfirmed?: boolean | null; qualifyingChildConfirmed?: boolean | null;
  fullTimeFiveMonthsConfirmed?: boolean | null; noOtherIncomeOrEducationCreditConfirmed?: boolean | null;
}
export function hasGuidedDependentStudentFacts(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "single" && state.segmentation.incomeTypes.length === 1 &&
    state.segmentation.incomeTypes[0] === "w2-wages" && state.segmentation.lifeEvents.length === 0 &&
    state.sectionData["personal-info"]?.standardDeductionFacts?.primaryCanBeClaimedAsDependent === true;
}
