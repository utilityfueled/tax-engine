import { governmentPaperDocuments } from "./federal-government-paper-original";
import { dividendPaperDocuments } from "./federal-dividend-paper-original";
import { ssaPaperDocuments } from "./ordinary-ssa-original";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import { federalOrdinaryW2CopyBDocuments, type GuidedFederalOrdinaryPaperSources } from "./guided-federal-ordinary-paper-sources";

export function workspaceMatchesOrdinaryW2Original(
  workspace: ReturnWorkspaceRecord, paper: GuidedFederalOrdinaryPaperSources, allowIncomeStatement = false,
): boolean {
  if (workspace.returnSummary.targetTaxYear !== paper.taxYear) return false;
  if (paper.originalBank) return !paper.originalGovernmentCopy && !paper.originalDividendCopy && !paper.originalSsa && workspaceMatchesTwoW2Originals(workspace, {
    taxYear: paper.taxYear, originalW2s: [paper.originalW2], originalBank: paper.originalBank,
  });
  let uploaded = workspace.documents.filter(doc => !isGuidedSyntheticDocument(doc));
  if (paper.originalGovernmentCopy) {
    const { documentId } = paper.originalGovernmentCopy;
    if (!allowIncomeStatement || !paper.government || paper.originalSsa || paper.originalDividendCopy ||
      documentId === paper.originalW2.copyBDocumentId || uploaded.filter(doc => doc.id === documentId).length !== 1 ||
      !governmentPaperDocuments(workspace, paper.taxYear).some(doc => doc.id === documentId)) return false;
    uploaded = uploaded.filter(doc => doc.id !== documentId);
  }
  if (paper.originalDividendCopy) {
    const {documentId}=paper.originalDividendCopy;
    if (!allowIncomeStatement || !paper.dividend || paper.originalSsa || documentId===paper.originalW2.copyBDocumentId
      || uploaded.filter(doc=>doc.id===documentId).length!==1 || !dividendPaperDocuments(workspace,paper.taxYear).some(doc=>doc.id===documentId)) return false;
    uploaded=uploaded.filter(doc=>doc.id!==documentId);
  }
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
