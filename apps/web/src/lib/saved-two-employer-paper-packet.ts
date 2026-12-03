import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareTwoOrdinaryW2PaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import type { GuidedFlowState } from "./guided-interview-flow";
import { prepareGuidedTwoEmployerPaperReturn, readSavedHouseholdCopies, workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";

export async function prepareSavedTwoEmployerPaperPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; scheduleBTemplate?: Uint8Array; observedThrough: string; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedTwoEmployerPaperReturn(input.state);
  if (!confirmed || !workspaceMatchesTwoW2Originals(input.workspace, confirmed.paper)) {
    throw new Error("Match the original employee Copy B for each employer to this return.");
  }
  const [firstCopy, secondCopy] = await readSavedHouseholdCopies(input.state, input.cacheWorkspaceId, confirmed.paper.originalW2s);
  return prepareTwoOrdinaryW2PaperPacket({
    ...confirmed, workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    template: input.template, scheduleBTemplate: input.scheduleBTemplate, observedThrough: input.observedThrough, copyBs: [firstCopy, secondCopy], refundElection: input.refundElection,
  });
}
