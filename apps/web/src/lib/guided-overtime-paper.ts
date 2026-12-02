import { OrdinaryOvertimeWorksheet, OvertimePayrollProof } from "@/engine/forms/ordinary-w2-qualified-overtime";
import type { GuidedFlowState } from "./guided-interview-flow";

export interface GuidedOvertimePayrollDraft {
  sourceTaxYear?: string; statementDate?: string; employerEin?: string; employeeSsn?: string; qualifiedPremium?: string;
  employerItemizedPremiumConfirmed?: boolean | null; noOtherItemsExceptOvertimeConfirmed?: boolean | null;
}

export function hasGuidedOvertimePaperFacts(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "single" && state.segmentation.incomeTypes.length === 1 && state.segmentation.incomeTypes[0] === "w2-wages"
    && state.segmentation.lifeEvents.every(event=>event==="additional-deductions") && Boolean(state.sectionData["additional-deductions"]?.schedule1A?.overtime.length);
}

export function readGuidedOvertimeProof(worksheet: unknown, payroll?: GuidedOvertimePayrollDraft) {
  const current = OrdinaryOvertimeWorksheet.safeParse(worksheet);
  const proof = OvertimePayrollProof.safeParse(payroll);
  if (!current.success || !proof.success) throw new Error("Complete the Schedule 1-A worksheet and reconcile the employer’s original FLSA premium statement.");
  return {worksheet:current.data, payroll:proof.data};
}
