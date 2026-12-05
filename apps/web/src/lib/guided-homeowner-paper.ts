import { HomeownerEvidence, HomeownerRecords } from "@/engine/forms/ordinary-w2-homeowner";
import { buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { d } from "@/utils/decimal";
import type { GuidedFederalOrdinaryPaperDraft } from "./guided-federal-ordinary-paper-sources";
import { isCanonicalHostedDocumentId } from "./hosted-document-identity";
import { isStartedW2 } from "./guided-w2-facts";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";
import type { GuidedFlowState } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";

export interface GuidedHomeownerEvidence {
  borrowerName?: string; borrowerTinLast4?: string; propertyAddress?: string; propertyTaxRecordReference?: string;
  taxingAuthority?: string; paidDate?: string; paidAmount?: string;
  soleOwnerAndAssessmentConfirmed?: boolean | null; paidFromOwnFundsConfirmed?: boolean | null;
  allPayrollWithholdingReconciled?: boolean | null; eligiblePropertyTaxConfirmed?: boolean | null; onlyHomeownerItemsConfirmed?: boolean | null;
}
export function hasGuidedHomeowner(state: GuidedFlowState) {
  const details = state.sectionData.deductions;
  return details?.method === "itemized" && Boolean(details.mortgageEntries?.length);
}
export function readGuidedHomeowner(state: GuidedFlowState, proof: GuidedHomeownerEvidence | undefined,
  input: ReturnType<typeof buildTaxInputFromGuidedData>) {
  const details = state.sectionData.deductions;
  const statement = details?.mortgageEntries?.[0];
  if (state.segmentation.filingStatus !== "single" || state.segmentation.incomeTypes.length !== 1 ||
      state.segmentation.incomeTypes[0] !== "w2-wages" || state.segmentation.lifeEvents.some(event => event !== "bought-home") ||
      details?.method !== "itemized" || details.mortgageEntries?.length !== 1 || !statement?.sourceFactsConfirmed ||
      statement.mortgageAcquisitionDate !== null || !statement.propertyTaxPaid?.trim() || input?.form1098?.length !== 1 ||
      !input.mortgageInterestWorksheet || !details.mortgageWorksheet?.sourceFactsConfirmed ||
      input.w2s.some(w2 => w2.stateLocalSources !== undefined) || details.unreportedMortgage ||
      Object.entries(input.scheduleA ?? {}).some(([key, value]) => key !== "realEstateTaxes" &&
        (typeof value !== "string" || !/^0+(?:\.0+)?$/u.test(value)))) {
    throw new Error("Check the original W-2 state taxes, one Form 1098 and the completed annual loan worksheet.");
  }
  if (!proof?.soleOwnerAndAssessmentConfirmed || !proof.paidFromOwnFundsConfirmed || !proof.allPayrollWithholdingReconciled) {
    throw new Error("Confirm sole ownership and assessment, payment with your own funds, and all W-2 payroll withholding before preparing Schedule A.");
  }
  const directPropertyTax = parseGuidedCurrency(details.realEstateTaxes).toFixed();
  return { records: HomeownerRecords.parse({ statement:input.form1098[0], worksheet:input.mortgageInterestWorksheet, directPropertyTax }),
    evidence: HomeownerEvidence.parse(proof) };
}

export const homeownerOriginalHold = "Restore the confirmed original Form 1098 in this browser or confirm the current statement again.";

export function canSelectHomeownerOriginal(state: GuidedFlowState) {
  const { filingStatus, incomeTypes, lifeEvents } = state.segmentation;
  const wages = state.sectionData["income-w2"]?.entries.filter(isStartedW2);
  return state.taxYear === 2026 && filingStatus === "single" && wages?.length === 1 &&
    incomeTypes.length === 1 && incomeTypes[0] === "w2-wages" && lifeEvents.every(event => event === "bought-home") &&
    !state.sectionData["personal-info"]?.dependents?.length && hasGuidedHomeowner(state) &&
    state.sectionData.deductions?.mortgageEntries?.length === 1;
}

export function homeownerOriginalDocuments(workspace: ReturnWorkspaceRecord) {
  return workspace.documents.filter(doc => doc.kind === "unknown" && doc.taxYear === 2026 &&
    !doc.matchedFixtureId && !isGuidedSyntheticDocument(doc) &&
    (/\.pdf$/iu.test(doc.name) || (doc.size > 0 && isCanonicalHostedDocumentId(doc.id) && /^Document [1-9]\d*$/u.test(doc.name))));
}

export async function inspectGuidedHomeownerOriginal(state: GuidedFlowState, workspace: ReturnWorkspaceRecord,
  cache: string | null, draft: GuidedFederalOrdinaryPaperDraft) {
  const documentId = draft.homeownerCopyDocumentId;
  if (!documentId) return undefined;
  if (!canSelectHomeownerOriginal(state) || documentId === draft.copyBDocumentId ||
      !homeownerOriginalDocuments(workspace).some(doc => doc.id === documentId)) {
    throw new Error("Select a separate original Form 1098 PDF with a confirmed 2026 document year.");
  }
  const { records: { statement, worksheet }, evidence } = readGuidedHomeowner(state, draft.homeowner, buildTaxInputFromGuidedData(state));
  const borrowerTin = state.sectionData["personal-info"]?.ssn?.replaceAll("-", "") ?? "";
  if (!/^\d{9}$/u.test(borrowerTin) || !borrowerTin.endsWith(evidence.borrowerTinLast4) ||
      !statement.loanAccountReference || !statement.mortgageOriginationDate) {
    throw new Error("Confirm the borrower identity, loan account and origination date for Form 1098.");
  }
  const { verifyHomeownerOriginal2026 } = await import("./federal-homeowner-original");
  return verifyHomeownerOriginal2026(cache, documentId, {
    lenderName: statement.lender, borrowerName: evidence.borrowerName, borrowerTin,
    loanAccountReference: statement.loanAccountReference, propertyAddress: worksheet.loans[0].homeId,
    box1: d(statement.mortgageInterestReceived).toFixed(), box2: d(statement.outstandingMortgagePrincipal).toFixed(),
    box3: statement.mortgageOriginationDate,
  });
}

export function readHomeownerOriginalAttachment(state: GuidedFlowState, draft: GuidedFederalOrdinaryPaperDraft) {
  const { homeownerCopyDocumentId, homeownerAttachment, attachment } = draft;
  if (!homeownerCopyDocumentId && !homeownerAttachment) return undefined;
  if (!canSelectHomeownerOriginal(state) || !homeownerAttachment || !homeownerCopyDocumentId ||
      homeownerAttachment.documentId !== homeownerCopyDocumentId || !/^[a-f0-9]{64}$/u.test(homeownerAttachment.sha256) ||
      homeownerCopyDocumentId === draft.copyBDocumentId || homeownerAttachment.sha256 === attachment?.sha256) {
    throw new Error("Confirm a separate original Form 1098 for this 2026 homeowner estimate.");
  }
  return homeownerAttachment;
}
