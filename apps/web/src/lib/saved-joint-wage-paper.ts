import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareHeadOfHouseholdChildPacket, prepareJointFamilyPaperPacket, prepareJointOrdinaryWagePaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import type { GuidedFlowState } from "./guided-interview-flow";
import { prepareGuidedJointWageReturn } from "./guided-joint-wage-paper";
import { workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

export async function prepareSavedJointWagePacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; form2441Template?: Uint8Array; schedule3Template?: Uint8Array; schedule8812Template?: Uint8Array; scheduleEicTemplate?: Uint8Array; schedule3ATemplate?: Uint8Array; observedThrough: string; refundElection?: OrdinaryW2RefundElection;
}) {
  const confirmed = prepareGuidedJointWageReturn(input.state);
  if (!confirmed || !workspaceMatchesTwoW2Originals(input.workspace, confirmed.paper)) {
    throw new Error("Match the original employee Copy B for each employer to this return.");
  }
  async function read(original: NonNullable<typeof confirmed>["paper"]["originalW2s"][number]) {
    if (original.copyBDelivery === "separate-paper") return undefined;
    const file = input.cacheWorkspaceId && await getCachedWorkspaceDocumentFile(input.cacheWorkspaceId, original.copyBDocumentId);
    if (!file) throw new Error("Restore each original W-2 Copy B in this browser.");
    return new Uint8Array(await file.arrayBuffer());
  }
  const copyBs = await Promise.all(confirmed.paper.originalW2s.map(read));
  const payload = {
    ...confirmed, workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    template: input.template, observedThrough: input.observedThrough, copyBs, refundElection: input.refundElection,
  };
  if ("childRecord" in confirmed.workpaper) {
    if (!input.schedule8812Template) throw new Error("Load the annual Schedule 8812 for the child credit.");
    const family = { ...payload, schedule8812Template: input.schedule8812Template };
    return "homeRecord" in confirmed.workpaper
      ? prepareHeadOfHouseholdChildPacket({ ...family, form2441Template: input.form2441Template, schedule3Template: input.schedule3Template, scheduleEicTemplate: input.scheduleEicTemplate, schedule3ATemplate: input.schedule3ATemplate })
      : prepareJointFamilyPaperPacket(family);
  }
  return prepareJointOrdinaryWagePaperPacket(payload);
}
