import type { OrdinaryW2RefundElection } from "@/pdf/ordinary-w2-refund-election";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { d } from "@/utils/decimal";
import { prepareOrdinaryQualifiedDividendPaperPacket } from "@/pdf/ordinary-w2-paper-1040.js";
import { readDividendOriginal } from "./federal-dividend-paper-original";
import { dividendOriginalFacts, prepareGuidedFederalQualifiedDividendReturn } from "./guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "./guided-interview-flow";
import { hasCombinedInvestmentUploads, workspaceMatchesOrdinaryW2Original } from "./ordinary-w2-workspace-original";
import { readSingleW2CopyB } from "./verified-federal-w2-original";

export async function prepareSavedQualifiedDividendPaperPacket(input: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null;
  template: Uint8Array; scheduleBTemplate?: Uint8Array; refundElection?: OrdinaryW2RefundElection; observedThrough: string;
}) {
  const confirmed = prepareGuidedFederalQualifiedDividendReturn(input.state);
  if (confirmed && hasCombinedInvestmentUploads(confirmed.paper)) {
    throw new Error("The uploaded investment statements are supported for the 2026 experimental estimate.");
  }
  if (!confirmed || !workspaceMatchesOrdinaryW2Original(input.workspace, confirmed.paper, true)) {
    throw new Error("Confirm the current W-2 and dividend statement for this return.");
  }
  const original = confirmed.paper.originalW2;
  let copyB: Uint8Array | undefined;
  if (original.copyBDelivery === "uploaded-original") {
    const file = input.cacheWorkspaceId && await readSingleW2CopyB(input.state, input.cacheWorkspaceId, original.copyBDocumentId, original.copyBDocumentSha256);
    if (!file) throw new Error("Restore the original employee Copy B in this browser before preparing the packet.");
    copyB = new Uint8Array(await file.arrayBuffer());
  }
  const attachment=confirmed.paper.originalDividendCopy;
  const originalDividend=attachment && await readDividendOriginal(input.cacheWorkspaceId, attachment.documentId, dividendOriginalFacts(confirmed.paper), attachment.sha256);
  const packet=await prepareOrdinaryQualifiedDividendPaperPacket({ ...confirmed, template: input.template, scheduleBTemplate: input.scheduleBTemplate,
    workpaper: { ...confirmed.workpaper, fullRefundRequested: Boolean(input.refundElection) },
    refundElection: input.refundElection, observedThrough: input.observedThrough, copyB });
  const attachDividend = d(confirmed.sources.dividend.federalWithheld).gt(0);
  if (attachDividend) {
    return originalDividend
      ? { ...packet, dividendCopy: originalDividend.bytes }
      : { ...packet, dividendCopyBDelivery: "separate-paper" as const };
  }
  return originalDividend ? { ...packet, dividendRecordCopy: originalDividend.bytes } : packet;
}
