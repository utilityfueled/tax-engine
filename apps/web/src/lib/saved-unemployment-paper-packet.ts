import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareOrdinaryUnemploymentPaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import { readGovernmentOriginal } from "./federal-government-paper-original";
import { governmentOriginalFacts, prepareGuidedFederalUnemploymentReturn } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { readSingleW2CopyB } from "./verified-federal-w2-original";

export async function prepareSavedUnemploymentPaperPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; schedule1Template: Uint8Array; observedThrough: string; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedFederalUnemploymentReturn(input.state);
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper, true)) {
    throw new Error("Confirm the current W-2 and government Form 1099-G for this return.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await readSingleW2CopyB(input.state, input.cacheWorkspaceId, original.copyBDocumentId, original.copyBDocumentSha256);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the forms.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  const attachment = confirmed.paper.originalGovernmentCopy;
  const governmentOriginal = attachment && await readGovernmentOriginal(input.cacheWorkspaceId, attachment.documentId,
    governmentOriginalFacts(confirmed.paper), attachment.sha256);
  const packet = await prepareOrdinaryUnemploymentPaperPacket({ ...confirmed, template: input.template, schedule1Template: input.schedule1Template,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    observedThrough: input.observedThrough, refundElection: input.refundElection, copyB });
  return { ...packet, ...(governmentOriginal && { governmentCopy: governmentOriginal.bytes }) };
}
