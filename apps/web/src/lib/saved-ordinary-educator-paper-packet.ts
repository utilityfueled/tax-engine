import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareOrdinaryEducatorPaperPacket } from "@/pdf/ordinary-w2-paper-1040.js";
import { prepareGuidedFederalEducatorPaperReturn } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { readSingleW2CopyB } from "./verified-federal-w2-original";

export async function prepareSavedOrdinaryEducatorPaperPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; schedule1Template: Uint8Array; observedThrough: string; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedFederalEducatorPaperReturn(input.state);
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("Confirm the current W-2 and educator worksheet for this return.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await readSingleW2CopyB(input.state, input.cacheWorkspaceId, original.copyBDocumentId, original.copyBDocumentSha256);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the packet.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  return prepareOrdinaryEducatorPaperPacket({ ...confirmed, template: input.template,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    schedule1Template: input.schedule1Template, observedThrough: input.observedThrough, refundElection: input.refundElection, copyB });
}
