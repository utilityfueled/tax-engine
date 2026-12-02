import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { preparePennsylvaniaW2PaperPacket, type OrdinaryPennsylvaniaPaperIdentity } from "@/pdf/ordinary-w2-paper-pa40.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";
import { readGuidedFederalOrdinaryPaperSources } from "./guided-federal-ordinary-paper-sources";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { GuidedFlowState } from "./guided-interview-flow";
import { buildGuidedStateOriginals } from "./guided-state-engine-inputs";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { inspectPennsylvaniaW2PaperOriginal } from "./uploaded-document-detection";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

/** Prepare private physical papers from the saved 2025 interview and the original in local storage. */
export async function prepareSavedPennsylvaniaW2PaperPacket(args: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string;
  template: Uint8Array;
  paper: OrdinaryPennsylvaniaPaperIdentity & { payment: "none" | "mypath" };
  observedThrough?: string;
}) {
  const { state, workspace, cacheWorkspaceId } = args;
  const confirmed = readGuidedFederalOrdinaryPaperSources(state);
  if (confirmed?.taxYear !== 2025 || workspace.returnSummary.targetTaxYear !== 2025 || state.segmentation.stateCode !== "PA") {
    throw new Error("Confirm the 2025 taxpayer, original W-2 and Pennsylvania return before preparing these private papers.");
  }
  const source = confirmed.originalW2;
  if (source.copyBDelivery !== "uploaded-original" || !cacheWorkspaceId || !workspaceMatchesOrdinaryW2Original(workspace, confirmed)) {
    throw new Error("This Pennsylvania packet needs the confirmed original W-2 in the current workspace.");
  }
  const draft = buildTaxInputFromGuidedData(state);
  if (!draft) throw new Error("Complete the saved Pennsylvania return and its original source facts.");
  const input = buildGuidedStateOriginals(TaxYearInputSchema.parse(draft), state);
  const observedThrough = args.observedThrough ?? currentLocalCivilDate();
  const paper = { ...args.paper };
  const template = Uint8Array.from(args.template);
  const file = await getCachedWorkspaceDocumentFile(cacheWorkspaceId, source.copyBDocumentId);
  if (!file) throw new Error("Restore the original W-2 in this browser before preparing the Pennsylvania packet.");
  const wageStatement = new Uint8Array(await file.arrayBuffer());
  if (bytesToHex(sha256(wageStatement)) !== source.copyBDocumentSha256) {
    throw new Error("The confirmed Pennsylvania W-2 has changed.");
  }
  const original = await inspectPennsylvaniaW2PaperOriginal(file).catch(() => null);
  if (!original) throw new Error("Use the complete printed W-2 with its single Pennsylvania wages and withholding row.");
  return preparePennsylvaniaW2PaperPacket({ input, paper, observedThrough, occupation: confirmed.occupation, original, template,
    wageStatement, wageStatementSha256: source.copyBDocumentSha256 });
}
