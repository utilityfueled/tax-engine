/** Browser-only custody of the filed Delaware attachment for a private 2025 PA Schedule G-L. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import type { PAResidentCreditSources } from "@/models/pa-resident-credit-sources.js";
import { oneDelawareResidentCreditClaim, verifyFiledDelawarePITNON } from "@/pdf/pa-resident-credit-paper.js";
import type { GuidedFlowState } from "./guided-interview-flow";
import { FILED_DELAWARE_RETURN_PREFIX, getCachedWorkspaceDocumentFile, restoreCurrentWorkspaceDocumentFile, restoreWorkspaceDocumentFiles } from "./workspace-document-file-cache";

export const MAX_FILED_DELAWARE_RETURN_BYTES = 10 * 1024 * 1024;

const digest = (bytes: Uint8Array) => bytesToHex(sha256(bytes));
const activeSelections = new Map<string, Promise<void>>();

function attachmentId(filed: PAResidentCreditSources["claims"][number]["filedReturn"]) {
  const key = JSON.stringify([filed.sourceTaxYear, filed.accountSsn, filed.returnId, filed.filedOn]);
  return FILED_DELAWARE_RETURN_PREFIX + digest(new TextEncoder().encode(key));
}

function filedDelawareSelection(state: GuidedFlowState) {
  const data = state.sectionData["state-return"];
  const packet = data?.paOrdinaryReturnCompletionSources?.otherStateTaxes?.residentCreditSources;
  const claims = packet?.claims;
  const filed = packet?.sourceFactsConfirmed === true && claims?.length === 1 && claims[0]?.state === "DE"
    ? claims[0].filedReturn : undefined;
  const rows = state.sectionData["income-w2"]?.entries;
  const originalRows = rows?.length === 1 ? rows[0]?.stateLocalSources : undefined;
  const delaware = originalRows?.sourceFactsConfirmed === true && originalRows.stateRows?.length === 1
    && originalRows.stateRows[0]?.state === "DE" ? originalRows.stateRows[0] : undefined;
  const name = data?.paOrdinaryReturnFacts?.paperName;
  if (state.taxYear !== 2025 || !filed || !delaware || !name) return undefined;
  return { documentId: attachmentId(filed), expected: {
    taxpayer: name, compensation: filed.reportedTaxableCompensation, preCreditTax: filed.taxBeforeNonpaymentCredits,
    taxAfterCredits: filed.taxAfterNonpaymentCredits, withholding: delaware.withheld,
    filedOn: filed.filedOn, nonpaymentCredits: filed.nonpaymentCredits,
  } };
}

export async function filedDelawareRecoveryAttachment(state: GuidedFlowState) {
  const selection = filedDelawareSelection(state);
  const data = state.sectionData["state-return"];
  if (!selection || state.segmentation.stateCode !== "PA" || state.segmentation.filingStatus !== "single"
    || data?.paResidencySources?.residency?.status !== "resident") return undefined;
  const [{ buildTaxInputFromGuidedData }, { buildGuidedStateOriginals }, { TaxYearInputSchema }] = await Promise.all([
    import("./guided-interview-bridge"), import("./guided-state-engine-inputs"), import("@/models/inputs.js"),
  ]);
  try {
    // PA-40 preparation ignores a separate, possibly incomplete local earned-income draft.
    const paState = data.paLocalEITSources
      ? { ...state, sectionData: { ...state.sectionData, "state-return": { ...data, paLocalEITSources: undefined } } } : state;
    const draft = buildTaxInputFromGuidedData(paState);
    if (!draft) return undefined;
    const replayed = oneDelawareResidentCreditClaim(buildGuidedStateOriginals(TaxYearInputSchema.parse(draft), paState));
    if (!replayed || selection.documentId !== attachmentId(replayed.filedReturn)) return undefined;
  } catch {
    // Draft and stale state records may still be recovered. They cannot bind a verified attachment.
    return undefined;
  }
  return {
    documentId: selection.documentId,
    async verify(bytes: Uint8Array<ArrayBuffer>, sha: string, filename: string, type: string) {
      if (filename !== sha + ".pdf" || type !== "application/pdf") {
        throw new Error("The retained filed Delaware return does not match its saved original.");
      }
      await verifyFiledDelawarePITNON(bytes, selection.expected);
    },
  };
}

export async function retainFiledDelawareReturn(state: GuidedFlowState, cacheWorkspaceId: string, file: File) {
  const selectionSource = filedDelawareSelection(state);
  if (!cacheWorkspaceId || !selectionSource) throw new Error("Confirm the Delaware credit in State Return first.");
  const { documentId, expected } = selectionSource;
  const scope = JSON.stringify([cacheWorkspaceId, documentId]);
  const selection = (async () => {
    // A selection owns this key until another selection commits a new pending marker.
    const marker = bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
    const pending = new File([], `pending-filed-delaware-${marker}.pdf`, { type: "application/pdf" });
    await restoreWorkspaceDocumentFiles(cacheWorkspaceId, [{ documentId, file: pending }]);
    if (file.size > MAX_FILED_DELAWARE_RETURN_BYTES) throw new Error("Use a filed Delaware PDF no larger than 10 MB.");
    const bytes = await verifyFiledDelawarePITNON(new Uint8Array(await file.arrayBuffer()), expected);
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
