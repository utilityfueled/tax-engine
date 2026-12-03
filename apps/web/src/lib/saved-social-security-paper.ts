import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareRetirementBenefitsPaperPacket } from "@/pdf/ordinary-w2-paper-1040.js";
import { readSsaOriginal } from "./ordinary-ssa-original";
import { prepareGuidedFederalSocialSecurityReturn, ssaOriginalFacts } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { readSingleW2CopyB } from "./verified-federal-w2-original";

export async function prepareSavedSocialSecurityPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; schedule1ATemplate?: Uint8Array; refundElection?: OrdinaryW2RefundElection; observedThrough: string;
}) {
  const confirmed = prepareGuidedFederalSocialSecurityReturn(input.state);
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("Confirm the current W-2 and SSA-1099 retirement statement for this return.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await readSingleW2CopyB(input.state, input.cacheWorkspaceId, original.copyBDocumentId, original.copyBDocumentSha256);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the packet.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  const ssa = confirmed.paper.originalSsa;
  const originalSsa = ssa && await readSsaOriginal(input.cacheWorkspaceId, ssa.documentId, ssaOriginalFacts(confirmed.paper), ssa.sha256);
  const packet = await prepareRetirementBenefitsPaperPacket({ ...confirmed, template: input.template, schedule1ATemplate: input.schedule1ATemplate,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    refundElection: input.refundElection, observedThrough: input.observedThrough, copyB });
  return {...packet, ...(originalSsa && {ssaOriginal:originalSsa.bytes})};
}
