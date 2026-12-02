import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareOrdinaryW2SaverCreditPaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import { prepareGuidedFederalSaverCreditReturn } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { readSingleW2CopyB } from "./verified-federal-w2-original";

export async function prepareSavedSaverCreditPaperPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null; observedThrough: string;
  template: Uint8Array; schedule3Template: Uint8Array; form8880Template: Uint8Array; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedFederalSaverCreditReturn(input.state);
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("Confirm the current W-2, plan and retirement savings credit records for this return.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await readSingleW2CopyB(input.state, input.cacheWorkspaceId, original.copyBDocumentId, original.copyBDocumentSha256);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the forms.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  return prepareOrdinaryW2SaverCreditPaperPacket({ ...confirmed, template: input.template,
    schedule3Template: input.schedule3Template, form8880Template: input.form8880Template,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    observedThrough: input.observedThrough, refundElection: input.refundElection, copyB });
}
