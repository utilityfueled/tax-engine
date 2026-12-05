import type { ReturnWorkspaceRecord, WorkspaceDocumentRecord } from "@tax-engine/contracts";
import Decimal from "decimal.js";
import { z } from "zod";
import { sumSourceMoney } from "@/utils/sum-source-money";
import type { GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { hasGuidedLlc, readGuidedEducationPaper } from "./guided-llc-paper";
import { isStartedW2 } from "./guided-w2-facts";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

export const tuitionOriginalHold = "Restore the confirmed original Form 1098-T in this browser or confirm the current statement again.";
const printedMoney = /^\d+(?:\.\d{1,2})?$/u;
const box5Remainder = z.strictObject({
  amount: z.string().trim().regex(printedMoney),
  sourceReference: z.string().trim().min(1),
  qualifyingUseConfirmed: z.literal(true),
  taxableAid: z.literal(false),
});

export interface GuidedTuitionBox5Remainder {
  amount?: string;
  sourceReference?: string;
  qualifyingUseConfirmed?: boolean | null;
  taxableAid?: boolean | null;
}

function readBox5Amount(value: unknown) {
  if (typeof value !== "string") return undefined;
  const amount = value.trim();
  return printedMoney.test(amount) ? new Decimal(amount) : undefined;
}

export function jointTuitionNeedsBox5Remainder(draft: GuidedFederalOrdinaryPaperDraft) {
  const gross = readBox5Amount(draft.tuitionPrintedBox5);
  const allocated = readBox5Amount(draft.tuition?.scholarships);
  return gross !== undefined && allocated !== undefined && gross.gt(allocated);
}

function printedTuitionBox5(draft: GuidedFederalOrdinaryPaperDraft) {
  const gross = readBox5Amount(draft.tuitionPrintedBox5);
  if (!gross) throw new Error("Enter the gross amount printed in Form 1098-T Box 5.");
  const allocated = readBox5Amount(draft.tuition?.scholarships);
  if (!allocated) throw new Error("Enter the tax-free amount from Box 5 applied to this tuition.");
  if (gross.lt(allocated)) {
    throw new Error("The tax-free amount applied to this tuition cannot exceed the gross Form 1098-T Box 5 amount.");
  }
  if (gross.gt(allocated)) {
    if (draft.tuitionBox5Remainder?.taxableAid === true) {
      throw new Error("Taxable Box 5 aid needs a return that reports this income. This W-2-only estimate cannot continue.");
    }
    const remainder = box5Remainder.safeParse(draft.tuitionBox5Remainder);
    if (!remainder.success || !sumSourceMoney(allocated, new Decimal(remainder.data.amount)).eq(gross)) {
      throw new Error("Reconcile the full remaining Box 5 amount using grant terms and paid records for tax-free expenses outside this credit.");
    }
  }
  return gross.toFixed();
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
