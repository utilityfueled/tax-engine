import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareOrdinaryEducationPacket } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import { prepareGuidedEducationReturn } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { readSingleW2CopyB } from "./verified-federal-w2-original";

export async function prepareSavedEducationPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null; observedThrough: string;
  template: Uint8Array; schedule3Template: Uint8Array; form8863Template: Uint8Array; schedule3ATemplate?: Uint8Array; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedEducationReturn(input.state);
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("Confirm the current W-2, school statement and payment records for this return.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await readSingleW2CopyB(input.state, input.cacheWorkspaceId, original.copyBDocumentId, original.copyBDocumentSha256);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the forms.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  return prepareOrdinaryEducationPacket({ ...confirmed, template: input.template,
    schedule3Template: input.schedule3Template, form8863Template: input.form8863Template, schedule3ATemplate:input.schedule3ATemplate,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    observedThrough: input.observedThrough, refundElection: input.refundElection, copyB });
}

export async function prepareSavedLlcPacket(input: Parameters<typeof prepareSavedEducationPacket>[0]) {
  if(input.state.sectionData.credits?.education.aocStudents.length) throw new Error("Select the American Opportunity Credit return for this student.");
  return prepareSavedEducationPacket(input);
}
