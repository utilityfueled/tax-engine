import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import Decimal from "decimal.js";
import { governmentCopyLayouts } from "./federal-government-copy-layouts";
import { matchesPayer, normalizedCopyName, readRecipientCopy } from "./federal-recipient-copy";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

type Expected = {
  taxYear: 2025 | 2026;
  payer: string;
  payerTin: string;
  recipientName: string;
  recipientSsn: string;
  accountReference: string;
  benefit: string;
  withholding: string;
};

export async function inspectGovernmentOriginal(file: File, expected: Expected) {
  const layout = governmentCopyLayouts[expected.taxYear];
  const values = await readRecipientCopy(file, layout);
  const fields = new Map(layout.cells.map((cell, i) => [cell.key, values[i]]));
  const one = (key: string) => {
    const lines = fields.get(key);
    if (!lines || lines.length > 1) throw new Error("Review the original Form 1099-G. A field has ambiguous values.");
    return lines[0] ?? "";
  };
  const tin = one("payerTin");
  const recipient = one("recipientTin");
  const fullTin = /^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u;
  const maskedTin = /^(?:[Xx*]{5}\d{4}|[Xx*]{3}-[Xx*]{2}-\d{4})$/u;
  const ssn = expected.recipientSsn.replaceAll("-", "");
  if (one("year") !== String(expected.taxYear) || !matchesPayer(fields.get("payer") ?? [], expected.payer)
    || !/^\d{2}-?\d{7}$/u.test(tin) || !/^\d{2}-?\d{7}$/u.test(expected.payerTin)
    || tin.replace("-", "") === "000000000" || tin.replace("-", "") !== expected.payerTin.replace("-", "")
    || !fullTin.test(expected.recipientSsn) || ssn === "000000000"
    || !(fullTin.test(recipient) && recipient.replaceAll("-", "") === ssn || maskedTin.test(recipient) && recipient.slice(-4) === ssn.slice(-4))
    || normalizedCopyName(one("recipient")) !== normalizedCopyName(expected.recipientName)
    || one("account") && one("account") !== expected.accountReference) {
    throw new Error("Match the calendar year, payer, recipient and any printed account on Form 1099-G.");
  }
  function checkAmount(key: string, expectedAmount: string) {
    const amount = one(key) || "0";
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/u.test(amount) || !new Decimal(amount.replaceAll(",", "")).eq(expectedAmount)) {
      throw new Error("Match Boxes 1 and 4 on Form 1099-G and check for other reported payments.");
    }
  }
  checkAmount("benefit", expected.benefit);
  checkAmount("withholding", expected.withholding);
  for (const key of ["refund", "rtaa", "grants", "agriculture", "marketGain", "stateWithheld1", "stateWithheld2"]) checkAmount(key, "0");
  if (expected.taxYear === 2026) checkAmount("familyLeave", "0");
  if (["refundYear", "state1", "state2", "stateId1", "stateId2"].some(key => one(key))) {
    throw new Error("The Form 1099-G reports a refund year or state information.");
  }
}

export function governmentPaperDocuments(workspace: ReturnWorkspaceRecord, year: number | null | undefined) {
  return workspace.documents.filter(doc => !isGuidedSyntheticDocument(doc) && !doc.matchedFixtureId
    && (doc.taxYear ?? null) === (year ?? null) && (doc.kind === "1099-g" || doc.kind === "unknown"));
}

export async function readGovernmentOriginal(cache: string | null, id: string, expected: Expected, confirmedHash?: string) {
  const file = cache && await getCachedWorkspaceDocumentFile(cache, id);
  if (!file) throw new Error("Restore the original Form 1099-G in this browser.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const hash = bytesToHex(sha256(bytes));
  if (confirmedHash !== undefined && hash !== confirmedHash) throw new Error("The confirmed original Form 1099-G has changed.");
  await inspectGovernmentOriginal(file, expected);
  return { attachment: { documentId: id, sha256: hash }, bytes };
}
