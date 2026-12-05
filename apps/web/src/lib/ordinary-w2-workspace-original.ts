import { governmentPaperDocuments } from "./federal-government-paper-original";
import { marketplaceStatement2026Documents } from "./federal-marketplace-statement-original";
import { dividendPaperDocuments } from "./federal-dividend-paper-original";
import { coveredStockSaleOriginalDocuments } from "./federal-covered-stock-sale-paper-original";
import { ssaPaperDocuments } from "./ordinary-ssa-original";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { workspaceMatchesTwoW2Originals } from "./guided-two-employer-paper";
import { homeownerOriginalDocuments } from "./guided-homeowner-paper";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import { federalOrdinaryW2CopyBDocuments, type GuidedFederalOrdinaryPaperSources } from "./guided-federal-ordinary-paper-sources";

export function hasCombinedInvestmentUploads(paper: GuidedFederalOrdinaryPaperSources): boolean {
  return Boolean(paper.bankInterest && paper.dividend && (paper.originalBank || paper.originalDividendCopy));
}

export function workspaceMatchesOrdinaryW2Original(
  workspace: ReturnWorkspaceRecord, paper: GuidedFederalOrdinaryPaperSources, allowIncomeStatement = false,
): boolean {
  if (workspace.returnSummary.targetTaxYear !== paper.taxYear) return false;
  if (paper.originalBank) {
    if (paper.originalGovernmentCopy || paper.originalSsa) return false;
    if (paper.originalDividendCopy && (!allowIncomeStatement || !paper.dividend)) return false;
    return workspaceMatchesTwoW2Originals(workspace, {
      taxYear: paper.taxYear, originalW2s: [paper.originalW2],
      originalBank: paper.originalBank, originalDividendCopy: paper.originalDividendCopy,
    });
  }
  let uploaded = workspace.documents.filter(doc => !isGuidedSyntheticDocument(doc));
  if (paper.originalCoveredStockSaleCopy) {
    const { documentId } = paper.originalCoveredStockSaleCopy;
    const saleCopies = coveredStockSaleOriginalDocuments(workspace);
    if (paper.taxYear !== 2026 || !paper.stockSale || saleCopies.length !== 1 ||
        saleCopies[0].id !== documentId ||
        documentId === paper.originalW2.copyBDocumentId || uploaded.filter(doc => doc.id === documentId).length !== 1) return false;
    uploaded = uploaded.filter(doc => doc.id !== documentId);
  }
  if (paper.originalMarketplace) {
    const { documentId, sha256, identifierVerified } = paper.originalMarketplace;
    const original = marketplaceStatement2026Documents(workspace);
    if (!paper.marketplace || paper.taxYear !== 2026 || identifierVerified !== true || original.length !== 1 || original[0].id !== documentId ||
      documentId === paper.originalW2.copyBDocumentId || !/^[a-f0-9]{64}$/u.test(sha256)) return false;
    uploaded = uploaded.filter(doc => doc.id !== documentId);
  }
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

export function workspaceMatchesHomeownerOriginals(workspace: ReturnWorkspaceRecord, paper: GuidedFederalOrdinaryPaperSources): boolean {
  if (!paper.originalHomeowner) return workspaceMatchesOrdinaryW2Original(workspace, paper);
  const documentId = paper.originalHomeowner.documentId;
  if (!paper.homeowner || paper.taxYear !== 2026 || !homeownerOriginalDocuments(workspace).some(doc => doc.id === documentId) ||
      workspace.documents.filter(doc => doc.id === documentId).length !== 1) return false;
  return workspaceMatchesOrdinaryW2Original({ ...workspace, documents: workspace.documents.filter(doc => doc.id !== documentId) }, paper);
}
