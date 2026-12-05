import type { ReturnWorkspaceRecord, WorkspaceDocumentRecord } from "@tax-engine/contracts";
import Decimal from "decimal.js";
import type { GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { hasGuidedLlc, readGuidedEducationPaper } from "./guided-llc-paper";
import { isStartedW2 } from "./guided-w2-facts";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

export const tuitionOriginalHold = "Restore the confirmed original Form 1098-T in this browser or confirm the current statement again.";
const printedMoney = /^\d+(?:\.\d{1,2})?$/u;

function printedTuitionBox5(draft: GuidedFederalOrdinaryPaperDraft) {
  const gross = draft.tuitionPrintedBox5?.trim() ?? "";
  if (!printedMoney.test(gross)) throw new Error("Enter the gross amount printed in Form 1098-T Box 5.");
  const allocated = draft.tuition?.scholarships;
  if (allocated && new Decimal(gross).lt(allocated)) {
    throw new Error("The tax-free amount applied to this tuition cannot exceed the gross Form 1098-T Box 5 amount.");
  }
  return gross;
}

export function canSelectJointTuitionOriginal(state: GuidedFlowState) {
  const { filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  const wages = state.sectionData["income-w2"]?.entries.filter(isStartedW2) ?? [];
  const students = state.sectionData.credits?.education?.aocStudents ?? [];
  return state.taxYear === 2026 && filingStatus === "mfj" && incomeTypes.length === 1 && incomeTypes[0] === "w2-wages" &&
    lifeEvents.length === 0 && !state.sectionData["personal-info"]?.dependents?.length && !hasGuidedLlc(state) &&
    wages.length === 2 && wages.some(wage => wage.accountHolder === "primary") && wages.some(wage => wage.accountHolder === "spouse") &&
    students.length === 1 && students[0].studentRole === "spouse" && students[0].institutions?.length === 1;
}

export function isJointTuitionOriginalDocument(document: WorkspaceDocumentRecord) {
  return document.kind === "unknown" && document.taxYear === 2026 && !document.matchedFixtureId && !isGuidedSyntheticDocument(document);
}

export async function inspectJointTuitionOriginal(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cache: string | null, draft: GuidedFederalOrdinaryPaperDraft) {
  const documentId = draft.tuitionCopyDocumentId;
  if (!documentId) return undefined;
  if (!canSelectJointTuitionOriginal(state) || !workspace.documents.some(doc => doc.id === documentId && isJointTuitionOriginalDocument(doc))) {
    throw new Error("Select an original Form 1098-T with a confirmed 2026 document year.");
  }
  const claim = readGuidedEducationPaper(state, draft.tuition, draft.jointWages?.spouseMiddleInitial);
  const box5 = printedTuitionBox5(draft);
  const alternateStudentName = state.sectionData.credits?.education?.aocStudents[0].name;
  const { verifyTuitionOriginal2026 } = await import("./federal-tuition-original");
  return verifyTuitionOriginal2026(cache, documentId, {
    institutionName: claim.schoolName, institutionEin: claim.schoolEin,
    studentName: claim.name, alternateStudentName, studentTin: claim.studentId,
    box1: claim.records.annualPayments, box5, box7: claim.records.termStart.startsWith("2027-"),
    box8: claim.records.halfTimeCredentialProgram === true,
  });
}

export function readJointTuitionAttachment(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft) {
  const { tuitionCopyDocumentId, tuitionAttachment } = draft;
  if (!tuitionCopyDocumentId && !tuitionAttachment) return undefined;
  if (!canSelectJointTuitionOriginal(state) || !tuitionAttachment || !tuitionCopyDocumentId ||
      tuitionAttachment.documentId !== tuitionCopyDocumentId || !/^[a-f0-9]{64}$/u.test(tuitionAttachment.sha256)) {
    throw new Error("Select and verify the original Form 1098-T for this joint estimate.");
  }
  printedTuitionBox5(draft);
  return tuitionAttachment;
}
