import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareOrdinaryW2OvertimePaperPacket, prepareOrdinaryW2SeniorPaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import { prepareGuidedFederalOvertimeReturn, prepareGuidedFederalSeniorReturn } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { readSingleW2CopyB } from "./verified-federal-w2-original";

interface SavedSchedule1AInput {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null; observedThrough: string;
  template: Uint8Array; schedule1ATemplate: Uint8Array; refundElection?: OrdinaryW2RefundElection;
}

export function prepareSavedSeniorPaperPacket(input: SavedSchedule1AInput) {
  return prepareSavedSchedule1A(input, "senior");
}

export function prepareSavedOvertimePaperPacket(input: SavedSchedule1AInput) {
  return prepareSavedSchedule1A(input, "overtime");
}

async function prepareSavedSchedule1A(input: SavedSchedule1AInput, deduction: "senior" | "overtime") {
  const senior = deduction === "senior";
  const confirmed = (senior ? prepareGuidedFederalSeniorReturn : prepareGuidedFederalOvertimeReturn)(input.state);
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("Confirm the current W-2 and the original records for your Schedule 1-A deduction.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await readSingleW2CopyB(input.state, input.cacheWorkspaceId, original.copyBDocumentId, original.copyBDocumentSha256);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the forms.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  return (senior ? prepareOrdinaryW2SeniorPaperPacket : prepareOrdinaryW2OvertimePaperPacket)({ ...confirmed, template: input.template,
    schedule1ATemplate: input.schedule1ATemplate,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    observedThrough: input.observedThrough, refundElection: input.refundElection, copyB });
}
