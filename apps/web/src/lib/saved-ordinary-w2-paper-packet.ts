import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { OrdinaryW2CreditElection, OrdinaryW2RefundElection, RefundWithoutBank } from "@/pdf/ordinary-w2-refund-election.js";
import { type PrivateFilingIpPin, prepareOrdinaryW2PaperPacket, prepareOrdinaryW2PaperSpecimen } from "@/pdf/ordinary-w2-paper-1040.js";
import { prepareGuidedFederalOrdinaryPaperReturn } from "./guided-federal-ordinary-paper-sources";
import { workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import type { GuidedFlowState } from "./guided-interview-flow";
import { readSingleW2CopyB } from "./verified-federal-w2-original";

interface SavedOrdinaryW2PaperInput {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  template: Uint8Array;
  privateIpPin?: PrivateFilingIpPin;
  observedThrough: string;
  refundElection?: OrdinaryW2RefundElection;
  creditElection?: OrdinaryW2CreditElection;
  refundWithoutBank?: RefundWithoutBank;
}

function requireConfirmedPaperReturn(input: SavedOrdinaryW2PaperInput) {
  const confirmed = prepareGuidedFederalOrdinaryPaperReturn(input.state);
  if (!confirmed || confirmed.paper.taxYear !== input.workspace.returnSummary.targetTaxYear) {
    throw new Error("Confirm the current return's federal paper details before preparing its Form 1040.");
  }
  return { ...confirmed, workpaper: { ...confirmed.workpaper, fullRefundRequested: input.refundWithoutBank !== undefined || (input.refundElection !== undefined && !input.creditElection?.refundRemainder) },
    privateIpPin: input.privateIpPin, refundWithoutBank: input.refundWithoutBank, refundElection: input.refundElection, creditElection: input.creditElection };
}

/** Prepare the Form 1040 for the taxpayer to sign, date and attach their physical Copy B. */
export async function prepareSavedOrdinaryW2PaperSpecimen(input: SavedOrdinaryW2PaperInput) {
  const confirmed = requireConfirmedPaperReturn(input);
  if (confirmed.paper.originalW2.copyBDelivery !== "separate-paper") {
    throw new Error("Confirm the separate paper Copy B you will attach to your signed Form 1040.");
  }
  if (!workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("Reconcile the workspace documents with the confirmed separate paper Copy B.");
  }
  return prepareOrdinaryW2PaperSpecimen({ ...confirmed, template: input.template, observedThrough: input.observedThrough });
}

/** Prepare the physical acceptance specimen from the reopened interview and its original local file. */
export async function prepareSavedOrdinaryW2PaperPacket(input: SavedOrdinaryW2PaperInput & { cacheWorkspaceId: string }) {
  const confirmed = requireConfirmedPaperReturn(input);
  const original = confirmed.paper.originalW2;
  if (original.copyBDelivery !== "uploaded-original" || !input.cacheWorkspaceId ||
      !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper)) {
    throw new Error("This packet requires the confirmed employee Copy B in the current workspace.");
  }
  const file = await readSingleW2CopyB(input.state, input.cacheWorkspaceId, original.copyBDocumentId, original.copyBDocumentSha256);
  if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the packet.");
  return prepareOrdinaryW2PaperPacket({
    ...confirmed, copyB: new Uint8Array(await file.arrayBuffer()),
    template: input.template, observedThrough: input.observedThrough,
  });
}
