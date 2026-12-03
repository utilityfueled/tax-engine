import { ssaPaperDocuments } from "./ordinary-ssa-original";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import { federalOrdinaryW2CopyBDocuments, type GuidedFederalOrdinaryPaperSources } from "./guided-federal-ordinary-paper-sources";

export function workspaceMatchesOrdinaryW2Original(
  workspace: ReturnWorkspaceRecord, paper: GuidedFederalOrdinaryPaperSources,
): boolean {
  if (workspace.returnSummary.targetTaxYear !== paper.taxYear) return false;
  if (paper.originalBank) return !paper.originalSsa && workspaceMatchesTwoW2Originals(workspace, {
    taxYear: paper.taxYear, originalW2s: [paper.originalW2], originalBank: paper.originalBank,
  });
  let uploaded = workspace.documents.filter(doc => !isGuidedSyntheticDocument(doc));
  if (paper.originalSsa) {
    const { documentId } = paper.originalSsa;
    if (!paper.retirement || documentId === paper.originalW2.copyBDocumentId
      || uploaded.filter(doc => doc.id === documentId).length !== 1
      || !ssaPaperDocuments(workspace, paper.taxYear).some(doc => doc.id === documentId)) return false;
    uploaded = uploaded.filter(doc => doc.id !== documentId);
  }
  const original = paper.originalW2;
  if (original.copyBDelivery === "separate-paper") return uploaded.length === 0;
  return uploaded.length === 1 && federalOrdinaryW2CopyBDocuments(workspace, paper.taxYear)
    .some(document => document.id === original.copyBDocumentId);
}
