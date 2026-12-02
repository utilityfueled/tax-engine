import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareOrdinaryW2OvertimePaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import { prepareGuidedFederalOvertimeReturn } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

export async function prepareSavedOvertimePaperPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null; observedThrough: string;
  template: Uint8Array; schedule1ATemplate: Uint8Array; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedFederalOvertimeReturn(input.state);
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("Confirm the current W-2, qualified overtime and annual payroll records for this return.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await getCachedWorkspaceDocumentFile(input.cacheWorkspaceId, original.copyBDocumentId);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the forms.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  return prepareOrdinaryW2OvertimePaperPacket({ ...confirmed, template: input.template,
    schedule1ATemplate: input.schedule1ATemplate,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    observedThrough: input.observedThrough, refundElection: input.refundElection, copyB });
}
