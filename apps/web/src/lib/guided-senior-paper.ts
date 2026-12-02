import { OrdinarySeniorWorksheet, SeniorEvidence } from "@/engine/forms/ordinary-w2-senior";
import {hasGuidedRetirementBenefits} from "./guided-retirement-benefits";
import type { GuidedFlowState } from "./guided-interview-flow";

export interface GuidedSeniorEvidenceDraft {
  sourceTaxYear?: string;
  dateOfBirth?: string;
  ssn?: string;
  identityReference?: string;
  noForeignExclusionsConfirmed?: boolean | null;
  noOtherItemsExceptSeniorConfirmed?: boolean | null;
}

export function hasGuidedSeniorPaperFacts(state: GuidedFlowState) {
  return state.segmentation.filingStatus === "single" && (hasGuidedRetirementBenefits(state) || (state.segmentation.incomeTypes.length === 1
    && state.segmentation.incomeTypes[0] === "w2-wages")) && state.segmentation.lifeEvents.every(event => event === "additional-deductions")
    && Boolean(state.sectionData["additional-deductions"]?.schedule1A?.seniorOwners.length);
}

export function readGuidedSeniorProof(worksheet: unknown, evidence?: GuidedSeniorEvidenceDraft) {
  const schedule = OrdinarySeniorWorksheet.safeParse(worksheet);
  const current = SeniorEvidence.safeParse(evidence);
  if (!schedule.success || !current.success) throw new Error("Complete the senior deduction worksheet and check your birth and Social Security records.");
  return { worksheet: schedule.data, evidence: current.data };
}
