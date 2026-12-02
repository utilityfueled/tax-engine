import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareOrdinaryQualifiedDividendPaperPacket } from "@/pdf/ordinary-w2-paper-1040.js";
import { prepareGuidedFederalQualifiedDividendReturn } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

export async function prepareSavedQualifiedDividendPaperPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; scheduleBTemplate?: Uint8Array; refundElection?: OrdinaryW2RefundElection; observedThrough: string;
}) {
  const confirmed = prepareGuidedFederalQualifiedDividendReturn(input.state);
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("Confirm the current W-2 and dividend statement for this return.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await getCachedWorkspaceDocumentFile(input.cacheWorkspaceId, original.copyBDocumentId);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the packet.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  return prepareOrdinaryQualifiedDividendPaperPacket({ ...confirmed, template: input.template, scheduleBTemplate: input.scheduleBTemplate,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    refundElection: input.refundElection, observedThrough: input.observedThrough, copyB });
}
