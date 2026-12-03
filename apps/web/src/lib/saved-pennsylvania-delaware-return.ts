/** Browser-only custody of the filed Delaware attachment for a private 2025 PA Schedule G-L. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { PAResidentCreditSources } from "@/models/pa-resident-credit-sources.js";
import { verifyFiledDelawarePITNON } from "@/pdf/pa-resident-credit-paper.js";
import type { GuidedFlowState } from "./guided-interview-flow";
import { getCachedWorkspaceDocumentFile, restoreCurrentWorkspaceDocumentFile, restoreWorkspaceDocumentFiles } from "./workspace-document-file-cache";

const digest = (bytes: Uint8Array) => bytesToHex(sha256(bytes));
const activeSelections = new Map<string, Promise<void>>();

function attachmentId(filed: PAResidentCreditSources["claims"][number]["filedReturn"]) {
  const key = JSON.stringify([filed.sourceTaxYear, filed.accountSsn, filed.returnId, filed.filedOn]);
  return "pa-filed-delaware:" + digest(new TextEncoder().encode(key));
}

export async function retainFiledDelawareReturn(state: GuidedFlowState, cacheWorkspaceId: string, file: File) {
  const data = state.sectionData["state-return"];
  const claims = data?.paOrdinaryReturnCompletionSources?.otherStateTaxes.residentCreditSources?.claims;
  const filed = claims?.length === 1 && claims[0]?.state === "DE" ? claims[0].filedReturn : undefined;
  const rows = state.sectionData["income-w2"]?.entries;
  const originalRows = rows?.length === 1 ? rows[0]?.stateLocalSources : undefined;
  const delaware = originalRows?.sourceFactsConfirmed === true && originalRows.stateRows.length === 1
    && originalRows.stateRows[0]?.state === "DE" ? originalRows.stateRows[0] : undefined;
  const name = data?.paOrdinaryReturnFacts?.paperName;
  if (!cacheWorkspaceId || state.taxYear !== 2025 || !filed || !delaware || !name) throw new Error("Confirm the Delaware credit in State Return first.");
  const documentId = attachmentId(filed);
  const scope = JSON.stringify([cacheWorkspaceId, documentId]);
  const selection = (async () => {
    // A selection owns this key until another selection commits a new pending marker.
    const marker = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
    const pending = new File([], `pending-filed-delaware-${marker}.pdf`, { type: "application/pdf" });
    await restoreWorkspaceDocumentFiles(cacheWorkspaceId, [{ documentId, file: pending }]);
    if (file.size > 10 * 1024 * 1024) throw new Error("Use a filed Delaware PDF no larger than 10 MB.");
    const bytes = await verifyFiledDelawarePITNON(new Uint8Array(await file.arrayBuffer()), {
      taxpayer: name, compensation: filed.reportedTaxableCompensation, preCreditTax: filed.taxBeforeNonpaymentCredits,
      taxAfterCredits: filed.taxAfterNonpaymentCredits, withholding: delaware.withheld,
      filedOn: filed.filedOn, nonpaymentCredits: filed.nonpaymentCredits,
    });
    const original = new File([bytes], digest(bytes) + ".pdf", { type: "application/pdf" });
    await restoreCurrentWorkspaceDocumentFile(cacheWorkspaceId, { documentId, file: original }, pending.name);
  })();
  activeSelections.set(scope, selection);
  try {
    await selection;
  } finally {
    if (activeSelections.get(scope) === selection) activeSelections.delete(scope);
  }
}

export async function readFiledDelawareReturn(cacheWorkspaceId: string, filed: PAResidentCreditSources["claims"][number]["filedReturn"]) {
  const documentId = attachmentId(filed);
  const scope = JSON.stringify([cacheWorkspaceId, documentId]);
  await activeSelections.get(scope)?.catch(() => undefined);
  const file = await getCachedWorkspaceDocumentFile(cacheWorkspaceId, documentId);
  if (!file?.size) throw new Error("Add the actual filed 2025 Delaware PIT-NON in this browser before preparing your PA-40.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (file.name !== digest(bytes) + ".pdf") throw new Error("The retained filed Delaware return has changed. Add your filed copy again.");
  return bytes;
}
