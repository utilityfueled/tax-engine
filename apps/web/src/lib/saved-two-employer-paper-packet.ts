import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareTwoOrdinaryW2PaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import type { GuidedFlowState } from "./guided-interview-flow";
import { prepareGuidedTwoEmployerPaperReturn, workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

export async function prepareSavedTwoEmployerPaperPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; observedThrough: string; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedTwoEmployerPaperReturn(input.state);
  if (!confirmed || !workspaceMatchesTwoW2Originals(input.workspace, confirmed.paper)) {
    throw new Error("Match the original employee Copy B for each employer to this return.");
  }
  async function read(original: NonNullable<typeof confirmed>["paper"]["originalW2s"][number]) {
    if (original.copyBDelivery === "separate-paper") return undefined;
    const file = input.cacheWorkspaceId && await getCachedWorkspaceDocumentFile(input.cacheWorkspaceId, original.copyBDocumentId);
    if (!file) throw new Error("Restore each original W-2 Copy B in this browser.");
    return new Uint8Array(await file.arrayBuffer());
  }
  const [first, second] = confirmed.paper.originalW2s;
  const copyBs = await Promise.all([read(first), read(second)]);
  return prepareTwoOrdinaryW2PaperPacket({
    ...confirmed, workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    template: input.template, observedThrough: input.observedThrough, copyBs, refundElection: input.refundElection,
  });
}
