import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { prepareOrdinaryW2PaperPacket } from "@/pdf/ordinary-w2-paper-1040.js";
import { prepareGuidedFederalOrdinaryPaperReturn } from "./guided-federal-ordinary-paper-sources";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import type { GuidedFlowState } from "./guided-interview-flow";
import { getCachedWorkspaceDocumentFile } from "./workspace-document-file-cache";

/** Prepare the physical acceptance specimen from the reopened interview and its original local file. */
export async function prepareSavedOrdinaryW2PaperPacket(input: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string;
  template: Uint8Array;
  observedThrough: string;
}) {
  const confirmed = prepareGuidedFederalOrdinaryPaperReturn(input.state);
  if (!confirmed || confirmed.paper.taxYear !== input.workspace.returnSummary.targetTaxYear) {
    throw new Error("Confirm the current return's federal paper details before preparing its Form 1040.");
  }
  const original = confirmed.paper.originalW2;
  if (original.copyBDelivery !== "uploaded-original" || !input.cacheWorkspaceId ||
      !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("This packet requires the confirmed employee Copy B in the current workspace.");
  }
  const file = await getCachedWorkspaceDocumentFile(input.cacheWorkspaceId, original.copyBDocumentId);
  if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the packet.");
  return prepareOrdinaryW2PaperPacket({
    ...confirmed, copyB: new Uint8Array(await file.arrayBuffer()),
    template: input.template, observedThrough: input.observedThrough,
  });
}
