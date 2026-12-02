import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import { federalOrdinaryW2CopyBDocuments, type GuidedFederalOrdinaryPaperSources } from "./guided-federal-ordinary-paper-sources";

export function workspaceMatchesOrdinaryW2Original(
  workspace: ReturnWorkspaceRecord, paper: GuidedFederalOrdinaryPaperSources,
): boolean {
  if (workspace.returnSummary.targetTaxYear !== paper.taxYear) return false;
  const uploaded = workspace.documents.filter(doc => !isGuidedSyntheticDocument(doc));
  const original = paper.originalW2;
  if (original.copyBDelivery === "separate-paper") return uploaded.length === 0;
  return uploaded.length === 1 && federalOrdinaryW2CopyBDocuments(workspace, paper.taxYear)
    .some(document => document.id === original.copyBDocumentId);
}
