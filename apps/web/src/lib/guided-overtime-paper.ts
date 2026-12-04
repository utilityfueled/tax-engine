import { OrdinaryOvertimeWorksheet, OvertimePayrollProof } from "@/engine/forms/ordinary-w2-qualified-overtime";
import type { GuidedFlowState } from "./guided-interview-flow";

export interface GuidedOvertimePayrollDraft {
  sourceTaxYear?: string; statementDate?: string; employerEin?: string; employeeSsn?: string; qualifiedPremium?: string;
  employerItemizedPremiumConfirmed?: boolean | null; uncorrectedCodeTTMatchesActualPaid?: boolean | null;
  noOtherItemsExceptOvertimeConfirmed?: boolean | null;
}

export function hasGuidedOvertimePaperFacts(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "single" && state.segmentation.incomeTypes.length === 1 && state.segmentation.incomeTypes[0] === "w2-wages"
    && state.segmentation.lifeEvents.every(event=>event==="additional-deductions") && Boolean(state.sectionData["additional-deductions"]?.schedule1A?.overtime.length);
}

export function readGuidedOvertimeProof(worksheet: unknown, year: 2025 | 2026, originalReference: string, payroll?: GuidedOvertimePayrollDraft) {
  if (year === 2026 && payroll?.uncorrectedCodeTTMatchesActualPaid === false) {
    throw new Error("If Box 12 Code TT is missing or incorrect, request Form W-2c from your employer. Corrected or disputed amounts need separate review.");
  }
  const current = OrdinaryOvertimeWorksheet.safeParse(worksheet);
  const proof = OvertimePayrollProof.safeParse(payroll);
  if (!current.success || !proof.success || (year === 2025 && "uncorrectedCodeTTMatchesActualPaid" in proof.data)) {
    throw new Error(year === 2026
      ? "Complete Schedule 1-A and confirm that Box 12 Code TT on the original 2026 W-2 reports the full qualified overtime premium you actually received."
      : "Complete the Schedule 1-A worksheet and reconcile the employer’s original FLSA premium statement.");
  }
  const annual: typeof current.data = "uncorrectedCodeTTMatchesActualPaid" in proof.data ? {
    ...current.data,
    overtime: [{ ...current.data.overtime[0], reportingSourceReference: originalReference.trim() }],
  } : current.data;
  return { worksheet: annual, payroll: proof.data };
}
