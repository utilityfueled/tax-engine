import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import Decimal from "decimal.js";
import type { Form1098E } from "@/models/inputs";
import { detectUploadedDocumentFromFile } from "./uploaded-document-detection";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

export interface StudentLoanOriginal2026 {
  documentId: string;
  sha256: string;
}

export const studentLoanOriginalHold = "Restore the original 2026 Form 1098-E in this browser and confirm it in the guided interview.";

export function studentLoanOriginalDocuments(workspace: ReturnWorkspaceRecord) {
  return workspace.documents.filter(document => document.kind === "1098-e" && !isGuidedSyntheticDocument(document));
}

export function matchesStudentLoanOriginalDocument(
  originals: ReturnWorkspaceRecord["documents"], proof: StudentLoanOriginal2026,
) {
  const [original] = originals;
  return originals.length === 1 && original.id === proof.documentId && original.taxYear === 2026 && !original.matchedFixtureId;
}

async function documentDigest(file: File) {
  return bytesToHex(sha256(new Uint8Array(await file.arrayBuffer())));
}

export async function verifyStudentLoanOriginal2026(
  cache: string | null, documentId: string, form: Form1098E,
): Promise<StudentLoanOriginal2026> {
  const file = cache && await getCachedWorkspaceDocumentFile(cache, documentId);
  if (!file) throw new Error(studentLoanOriginalHold);
  const detected = await detectUploadedDocumentFromFile(file);
  const amounts = detected?.studentLoanOfficialAmounts;
  if (form.taxYear !== 2026 || detected?.kind !== "1098-e" || detected.taxYear !== 2026 || !amounts) {
    throw new Error("Upload the original 2026 Form 1098-E Copy B with readable Boxes 1 and 2.");
  }
  if (!new Decimal(form.studentLoanInterestReceived).eq(amounts.box1) || form.box2ExcludesOriginationFeesOrCapitalizedInterest !== amounts.box2) {
    throw new Error("Match Boxes 1 and 2 on the original Form 1098-E in the student-loan worksheet.");
  }
  return { documentId, sha256: await documentDigest(file) };
}

export async function matchesStudentLoanOriginal2026(cache: string, proof: StudentLoanOriginal2026): Promise<boolean> {
  const file = await getCachedWorkspaceDocumentFile(cache, proof.documentId);
  return file !== null && await documentDigest(file) === proof.sha256;
}
