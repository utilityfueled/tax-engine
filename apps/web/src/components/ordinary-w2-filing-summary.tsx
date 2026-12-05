"use client";

import { marketplaceOriginal2026Hold } from "@/lib/federal-marketplace-statement-original";
import { matchesStudentLoanOriginalDocument, studentLoanOriginalDocuments, studentLoanOriginalHold } from "@/lib/federal-student-loan-original";
import { useVerifiedStudentLoanOriginal } from "@/lib/use-verified-student-loan-original";
import { useVerifiedMarketplaceOriginal } from "@/lib/use-verified-marketplace-original";
import { matchesCachedOrdinaryStatementOriginal } from "@/lib/ordinary-statement-original-bytes";
import { pensionCopyBDocumentId } from "@/lib/workspace-document-file-cache";
import Decimal from "decimal.js";
import { hasGuidedAotc, hasGuidedEducationPaper } from "@/lib/guided-llc-paper";
import { prepareGuidedEducationReturn, prepareGuidedMarketplaceReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryEducationReturn, calculateOrdinaryMarketplaceReturn } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedEmployerHsa, prepareGuidedEmployerHsaReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithEmployerHsa } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedEmployerPension } from "@/lib/guided-employer-pension";
import { prepareGuidedEmployerPensionReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithEmployerPension } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedHomeowner, homeownerOriginalDocuments, homeownerOriginalHold } from "@/lib/guided-homeowner-paper";
import { prepareGuidedFederalHomeownerReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithHomeowner } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedOrdinaryCashGift } from "@/lib/guided-ordinary-cash-gift";
import { calculateOrdinaryW2WithCashGift } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { prepareGuidedFederalCashGiftReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import {hasGuidedRetirementBenefits} from "@/lib/guided-retirement-benefits";
import {prepareGuidedFederalSocialSecurityReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {calculateOrdinaryW2WithRetirementBenefits} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { calculateOrdinaryW2WithSideBusiness } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedSideBusinessPaperFacts, prepareGuidedFederalSideBusinessReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateGuidedJointReturn, confirmedJointFamilyW2EstimateOriginals, hasHouseholdWagePaperFacts, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { isJointTuitionOriginalDocument, tuitionOriginalHold } from "@/lib/guided-joint-aotc-original";
import { confirmedTwoEmployerW2EstimateOriginals, hasTwoEmployerPaperFacts, prepareGuidedTwoEmployerPaperReturn, workspaceMatchesTwoW2Originals } from "@/lib/guided-two-employer-paper";
import { hasGuidedSeniorPaperFacts } from "@/lib/guided-senior-paper";
import { hasGuidedOvertimePaperFacts } from "@/lib/guided-overtime-paper";
import { hasGuidedChildlessEicPaperFacts } from "@/lib/guided-childless-eic-paper";
import { hasGuidedSaverCreditPaperFacts } from "@/lib/guided-single-w2-saver-credit";
import { hasGuidedCoveredStockSale } from "@/lib/guided-covered-stock-sale";
import { prepareGuidedCoveredStockSaleReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithStockSale } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { hasGuidedQualifiedDividendPaperFacts, hasJointQualifiedDividendPaperFacts } from "@/lib/guided-qualified-dividend-paper";
import { hasJointBankInterestPaperFacts, hasGuidedBankInterestPaperFacts, hasGuidedCombinedInvestmentPaperFacts } from "@/lib/guided-bank-interest-paper";
import { hasGuidedUnemploymentPaperFacts } from "@/lib/guided-unemployment-paper";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { workspaceMatchesHomeownerOriginals, workspaceMatchesOrdinaryW2Original } from "@/lib/ordinary-w2-workspace-original";
import { useEffect, useMemo, useState } from "react";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import {
  prepareGuidedFederalSeniorReturn, prepareGuidedFederalOvertimeReturn, prepareGuidedFederalChildlessEicReturn, prepareGuidedFederalSaverCreditReturn, prepareGuidedFederalUnemploymentReturn, canCollectGuidedFederalOrdinaryPaperSources,
  prepareGuidedFederalQualifiedDividendReturn, prepareGuidedFederalBankInterestReturn, prepareGuidedFederalOrdinaryPaperReturn, hasGuidedStudentLoanPaperFacts, prepareGuidedFederalStudentLoanReturn, hasGuidedEducatorPaperFacts, prepareGuidedFederalEducatorPaperReturn,
  confirmedOrdinaryW2EstimateOriginal, federalOrdinaryW2CopyBDocuments, ordinaryW2OriginalHold,
} from "@/lib/guided-federal-ordinary-paper-sources";

import { calculateOrdinaryW2WithStudentLoan } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { calculateOrdinaryW2WithSeniorDeduction, calculateOrdinaryW2WithOvertime, calculateOrdinaryW2WithChildlessEic, calculateOrdinaryW2Form1040WithSaverCredit, calculateOrdinaryW2WithUnemployment, calculateTwoOrdinaryW2Form1040, calculateOrdinaryW2WithQualifiedDividends, calculateOrdinaryW2WithBankInterest, calculateOrdinaryW2Form1040, calculateOrdinaryW2Form1040WithEducatorExpense } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";

const bankOriginalHold = "Restore the confirmed original Form 1099-INT in this browser or confirm the current statement again.";

export function OrdinaryW2FilingSummary({ state, workspace, cacheWorkspaceId = null, privatePaperRehearsal = false }: {
  state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId?: string | null;
  privatePaperRehearsal?: boolean;
}) {
  const marketplaceProof = state.taxYear === 2026 && state.federalOrdinaryPaperDraft?.confirmation
    ? state.federalOrdinaryPaperDraft.marketplaceAttachment : undefined;
  const marketplaceVerified = useVerifiedMarketplaceOriginal(cacheWorkspaceId, marketplaceProof);
  const annualHold = state.taxYear === 2026;
  const experimentalEstimate = annualHold && !privatePaperRehearsal;
  const confirmedEstimateDraft = experimentalEstimate && state.federalOrdinaryPaperDraft?.confirmation
    ? state.federalOrdinaryPaperDraft : undefined;
  const wageProof = experimentalEstimate ? confirmedOrdinaryW2EstimateOriginal(state) : undefined;
  const wageProofs = useMemo(() => experimentalEstimate
    ? [...confirmedTwoEmployerW2EstimateOriginals(state), ...confirmedJointFamilyW2EstimateOriginals(state)] : [],
    [experimentalEstimate, state]);
  const homeownerProof = confirmedEstimateDraft?.homeownerAttachment;
  const loanProof = confirmedEstimateDraft?.studentLoanAttachment;
  const studentLoanVerified = useVerifiedStudentLoanOriginal(cacheWorkspaceId, loanProof);
  const statementRequests = useMemo(() => {
    if (!cacheWorkspaceId || !confirmedEstimateDraft) return [];
    const { governmentAttachment, ssaAttachment, bankAttachment, dividendAttachment, coveredStockSaleAttachment, tuitionAttachment, pension } = confirmedEstimateDraft;
    const wageOriginals = [wageProof, ...wageProofs].filter(proof => proof && federalOrdinaryW2CopyBDocuments(workspace, 2026)
      .some(document => document.id === proof.documentId));
    const homeownerOriginal = homeownerProof && homeownerOriginalDocuments(workspace)
      .some(document => document.id === homeownerProof.documentId) ? homeownerProof : undefined;
    const proofs = [governmentAttachment, ssaAttachment, bankAttachment, dividendAttachment, coveredStockSaleAttachment, tuitionAttachment, ...wageOriginals, homeownerOriginal]
      .filter(proof => proof !== undefined);
    if (proofs.length) return proofs
      .filter(proof => workspace.documents.some(document => document.id === proof.documentId &&
        (proof !== tuitionAttachment || isJointTuitionOriginalDocument(document))))
      .map(proof => ({ ...proof, cacheWorkspaceId }));
    const pensionDigest = pension?.copyBDelivery === "local-copy-b" ? pension.copyBSha256 : undefined;
    return pensionDigest ? [{ cacheWorkspaceId, documentId: pensionCopyBDocumentId(pensionDigest), sha256: pensionDigest }] : [];
  }, [cacheWorkspaceId, confirmedEstimateDraft, homeownerProof, wageProof, wageProofs, workspace]);
  const [statementVerification, setStatementVerification] = useState<{
    requests: typeof statementRequests;
    matches: typeof statementRequests;
  } | null>(null);
  useEffect(() => {
    if (!statementRequests.length) return;
    let current = true;
    async function verifyStatements() {
      const matches: typeof statementRequests = [];
      for (const request of statementRequests) {
        const verified = await matchesCachedOrdinaryStatementOriginal(request.cacheWorkspaceId, request).catch(() => false);
        if (!current) return;
        if (verified) matches.push(request);
      }
      setStatementVerification({ requests: statementRequests, matches });
    }
    void verifyStatements();
    return () => { current = false; };
  }, [statementRequests]);
  const verifiedStatements = statementVerification?.requests === statementRequests ? statementVerification.matches : undefined;
  const reviewDetails = experimentalEstimate ? "federal estimate details" : "federal paper return details";
  const summary = useMemo(() => {
    if (!canCollectGuidedFederalOrdinaryPaperSources(state)) return null;
    const isVerified = (proof: { documentId: string; sha256: string }) => verifiedStatements?.some(
      statement => proof.documentId === statement.documentId && proof.sha256 === statement.sha256);
    const joint = hasHouseholdWagePaperFacts(state);
    if (joint || hasTwoEmployerPaperFacts(state)) {
      const inputs = joint ? prepareGuidedJointWageReturn(state) : prepareGuidedTwoEmployerPaperReturn(state);
      const tuitionOriginal = inputs && "originalTuition" in inputs.paper ? inputs.paper.originalTuition : undefined;
      if (experimentalEstimate && tuitionOriginal && !isVerified(tuitionOriginal)) return { message: tuitionOriginalHold };
      if (!inputs || !workspaceMatchesTwoW2Originals(workspace, inputs.paper, experimentalEstimate)) {
        if (state.segmentation.filingStatus === "hoh") {
          return { message: "Confirm your original W-2 and your household and child details in the guided interview." };
        }
        return { message: hasJointQualifiedDividendPaperFacts(state) ? "Confirm the original W-2 and Form 1099-DIV for both spouses." : hasJointBankInterestPaperFacts(state) ? "Confirm each employee W-2, the named savings interest recipient, and both spouses’ filing choices." : joint ? "Confirm both spouses’ filing choices and each employee W-2. If only one spouse earned wages, confirm who had no income." : `Confirm both employers’ W-2 originals and the ${reviewDetails} in the guided interview.` };
      }
      if (wageProofs.some(proof => !isVerified(proof))) return { message: ordinaryW2OriginalHold };
      const bankOriginal = "originalBank" in inputs.paper ? inputs.paper.originalBank : undefined;
      if (experimentalEstimate && bankOriginal && !isVerified(bankOriginal)) {
        return { message: bankOriginalHold };
      }
      try {
        const observedThrough = currentLocalCivilDate();
        const result = joint
          ? calculateGuidedJointReturn(inputs.sources, inputs.workpaper, observedThrough, experimentalEstimate ? "estimate" : "paper")
          : calculateTwoOrdinaryW2Form1040(inputs.sources, inputs.workpaper, observedThrough);
        const tuition="tuition" in inputs.sources && Boolean(inputs.sources.tuition);
        const jointDividend = "dividend" in inputs.sources ? inputs.sources.dividend : undefined;
        const attachDividend = Boolean(jointDividend && new Decimal(jointDividend.federalWithheld).gt(0));
        return { result, tuition,americanOpportunity:tuition, jointDividend: Boolean(jointDividend), attachDividend, jointChild: state.segmentation.filingStatus === "mfj" && "childRecord" in inputs.workpaper, scheduleB: !joint && "scheduleBPartThree" in inputs.sources && Boolean(inputs.sources.scheduleBPartThree), jointScheduleB: joint && "scheduleBPartThree" in inputs.sources && Boolean(inputs.sources.scheduleBPartThree), daycare: "dependentCare" in inputs.sources, joint: state.segmentation.filingStatus === "mfj", headHousehold: state.segmentation.filingStatus === "hoh", two: true, delivery: inputs.paper.originalW2s.some(w2 => w2.copyBDelivery === "separate-paper") ? "separate-paper" : "uploaded-original" };
      } catch {
        return { message: `Review the original W-2 statements and the ${reviewDetails}.` };
      }
    }
    const hsa = hasGuidedEmployerHsa(state);
    const pension = hasGuidedEmployerPension(state);
  const homeowner = hasGuidedHomeowner(state);
    const cashGift = hasGuidedOrdinaryCashGift(state);
    const retirement = hasGuidedRetirementBenefits(state);
    const senior = hasGuidedSeniorPaperFacts(state);
    const overtime = hasGuidedOvertimePaperFacts(state);
    const childlessEic = hasGuidedChildlessEicPaperFacts(state);
    const saver = hasGuidedSaverCreditPaperFacts(state);
  const marketplace = Boolean(state.sectionData.credits?.premiumTaxCredit);
  const tuition = hasGuidedEducationPaper(state);
    const business = hasGuidedSideBusinessPaperFacts(state);
    const loan = hasGuidedStudentLoanPaperFacts(state);
    const educator = hasGuidedEducatorPaperFacts(state);
    const stockSale = hasGuidedCoveredStockSale(state);
    const dividend = hasGuidedQualifiedDividendPaperFacts(state);
    const bank = hasGuidedBankInterestPaperFacts(state);
    const government = hasGuidedUnemploymentPaperFacts(state);
    const inputs = hsa ? prepareGuidedEmployerHsaReturn(state) : pension ? prepareGuidedEmployerPensionReturn(state) : homeowner ? prepareGuidedFederalHomeownerReturn(state, experimentalEstimate ? "estimate" : "paper") : cashGift ? prepareGuidedFederalCashGiftReturn(state) : retirement ? prepareGuidedFederalSocialSecurityReturn(state) : senior ? prepareGuidedFederalSeniorReturn(state) : overtime ? prepareGuidedFederalOvertimeReturn(state) : childlessEic ? prepareGuidedFederalChildlessEicReturn(state) : marketplace ? prepareGuidedMarketplaceReturn(state) : tuition ? prepareGuidedEducationReturn(state) : saver ? prepareGuidedFederalSaverCreditReturn(state) : government ? prepareGuidedFederalUnemploymentReturn(state) : stockSale ? prepareGuidedCoveredStockSaleReturn(state) : dividend ? prepareGuidedFederalQualifiedDividendReturn(state) : bank ? prepareGuidedFederalBankInterestReturn(state) : business ? prepareGuidedFederalSideBusinessReturn(state) : loan ? prepareGuidedFederalStudentLoanReturn(state) : educator ? prepareGuidedFederalEducatorPaperReturn(state) : prepareGuidedFederalOrdinaryPaperReturn(state);
    if (marketplace && !marketplaceVerified) return { message: marketplaceOriginal2026Hold };
    if (!inputs && marketplace) return {message:"Confirm the original W-2, full-year Marketplace statement and twelve months of coverage before preparing Form 8962."};
    if (!inputs && tuition) return { message: "Confirm your original W-2, school Form 1098-T and payment ledger for the education credit." };
    if (!inputs && pension) return { message: "Confirm the original W-2, Form 1099-R and retirement account records in the guided interview." };
    if (!inputs && homeowner) return { message: `Review your Form 1098 and itemized deductions. Confirm sole ownership and assessment, payment with your own funds, and the original W-2 payroll amounts in ${reviewDetails}.` };
    if (!inputs && cashGift) return { message: "Confirm the cash payment, donor, qualifying recipient and W-2 before preparing the return." };
    if (!inputs && stockSale) return { message: "Check the original W-2, Form 1099-B and direct reporting answers for Schedule D." };
    if (!inputs && senior) return { message: "Confirm your age, Social Security and income records to prepare the enhanced senior deduction." };
    if (!inputs && overtime) return { message: "Confirm the employer’s FLSA premium and original W-2 before preparing Schedule 1-A." };
    if (!inputs && childlessEic) return { message: "Confirm your EIC claimant records, IRS history through your preparation date and federal wage records for the childless earned income credit." };
    if (!inputs && saver) {
      const year = state.taxYear!;
      return { message: currentLocalCivilDate() < `${year + 1}-04-15`
        ? `The ${year} credit requires distribution records through April 14, ${year + 1}. Confirm the records on or after April 15, ${year + 1}.`
        : "Confirm your W-2, employer plan, distribution records and retirement savings credit eligibility in the guided interview." };
    }
    if (!inputs) return { message: retirement ? "Confirm your original W-2, SSA-1099 and any senior deduction records." : business ? "Confirm the original W-2, 1099-NEC and business ledger to prepare your schedules." : loan ? "Confirm your W-2, borrower Form 1098-E and student loan worksheet." : government ? `Confirm your W-2, government Form 1099-G and ${reviewDetails} in the guided interview.` : hasGuidedCombinedInvestmentPaperFacts(state) ? "Confirm your W-2, domestic Form 1099-INT and Form 1099-DIV in the guided interview." : dividend ? "Confirm your W-2, Form 1099-DIV and stock holding details in the guided interview." : bank ? `Confirm your W-2, bank Form 1099-INT and ${reviewDetails} in the guided interview.` : educator
      ? `Confirm your W-2, educator worksheet and ${reviewDetails} in the guided interview.`
      : `Confirm your W-2 and ${reviewDetails} in the guided interview.` };
    let wageWorkspace = workspace;
    if (experimentalEstimate && loan) {
      const originals = studentLoanOriginalDocuments(workspace);
      if (originals.length || loanProof) {
        if (!loanProof || !studentLoanVerified || !matchesStudentLoanOriginalDocument(originals, loanProof)) {
          return { message: studentLoanOriginalHold };
        }
        wageWorkspace = { ...workspace, documents: workspace.documents.filter(document => document.id !== loanProof.documentId) };
      }
    }
    if (experimentalEstimate && inputs.paper.originalHomeowner && !isVerified(inputs.paper.originalHomeowner)) {
      return { message: homeownerOriginalHold };
    }
    const workspaceMatches = inputs.paper.originalHomeowner ? workspaceMatchesHomeownerOriginals(wageWorkspace, inputs.paper)
      : workspaceMatchesOrdinaryW2Original(wageWorkspace, inputs.paper, Boolean(inputs.paper.dividend || inputs.paper.government));
    if (!workspaceMatches) {
      return { message: "Reconcile the documents in this workspace with the single W-2 you confirmed." };
    }
    if (wageProof && !isVerified(wageProof)) return { message: ordinaryW2OriginalHold };
    if (experimentalEstimate) {
      const { originalGovernmentCopy, originalSsa, originalBank, originalDividendCopy, originalCoveredStockSaleCopy } = inputs.paper;
      for (const [proof, form] of [
        [originalGovernmentCopy, "Form 1099-G"], [originalSsa, "SSA-1099"], [originalBank, "Form 1099-INT"],
        [originalDividendCopy, "Form 1099-DIV"], [originalCoveredStockSaleCopy, "Form 1099-B"],
      ] as const) {
        if (proof && !isVerified(proof)) {
          return { message: `Restore the confirmed original ${form} in this browser or confirm the current statement again.` };
        }
      }
    }
    const pensionEvidence = inputs.paper.pension?.evidence;
    if (experimentalEstimate && pensionEvidence?.copyBDelivery === "local-copy-b" &&
        (!pensionEvidence.copyBSha256 || !isVerified({ documentId: pensionCopyBDocumentId(pensionEvidence.copyBSha256),
          sha256: pensionEvidence.copyBSha256 }))) {
      return { message: "Restore the confirmed original Form 1099-R Copy B in this browser or confirm the current statement again." };
    }
    try {
      const observedThrough = currentLocalCivilDate();
      const result = hsa ? calculateOrdinaryW2WithEmployerHsa(inputs.sources, inputs.workpaper, observedThrough).form1040 : pension ? calculateOrdinaryW2WithEmployerPension(inputs.sources, inputs.workpaper, observedThrough) : homeowner ? calculateOrdinaryW2WithHomeowner(inputs.sources, inputs.workpaper, observedThrough).form1040 : cashGift ? calculateOrdinaryW2WithCashGift(inputs.sources, inputs.workpaper, observedThrough) : retirement ? calculateOrdinaryW2WithRetirementBenefits(inputs.sources,inputs.workpaper,observedThrough).form1040 : senior ? calculateOrdinaryW2WithSeniorDeduction(inputs.sources, inputs.workpaper, observedThrough).form1040
        : overtime ? calculateOrdinaryW2WithOvertime(inputs.sources, inputs.workpaper, observedThrough).form1040
        : childlessEic ? calculateOrdinaryW2WithChildlessEic(inputs.sources, inputs.workpaper, observedThrough).form1040
        : marketplace ? calculateOrdinaryMarketplaceReturn(inputs.sources,inputs.workpaper,observedThrough).form1040
        : tuition ? calculateOrdinaryEducationReturn(inputs.sources, inputs.workpaper, observedThrough).form1040
        : saver ? calculateOrdinaryW2Form1040WithSaverCredit(inputs.sources, inputs.workpaper, observedThrough).form1040
        : government ? calculateOrdinaryW2WithUnemployment(inputs.sources, inputs.workpaper, observedThrough).form1040
        : stockSale ? calculateOrdinaryW2WithStockSale(inputs.sources, inputs.workpaper, observedThrough).form1040
        : dividend ? calculateOrdinaryW2WithQualifiedDividends(inputs.sources, inputs.workpaper, observedThrough) : bank ? calculateOrdinaryW2WithBankInterest(inputs.sources, inputs.workpaper, observedThrough) : business ? calculateOrdinaryW2WithSideBusiness(inputs.sources,inputs.workpaper,observedThrough).form1040 : loan ? calculateOrdinaryW2WithStudentLoan(inputs.sources, inputs.workpaper, observedThrough).form1040 : educator ? calculateOrdinaryW2Form1040WithEducatorExpense(inputs.sources, inputs.workpaper, observedThrough).form1040
        : calculateOrdinaryW2Form1040(inputs.sources, inputs.workpaper, observedThrough);
      const cdPenalty = bank && "cdPenalty" in inputs.workpaper && Boolean(inputs.workpaper.cdPenalty);
      const scheduleB = "scheduleBPartThree" in inputs.sources && Boolean(inputs.sources.scheduleBPartThree);
      const attachDividend = Boolean(inputs.paper.dividend && new Decimal(inputs.paper.dividend.federalWithheld).gt(0));
      return { result, marketplace, tuition, americanOpportunity:hasGuidedAotc(state), attachDividend,
        separateDividendCopy: attachDividend && !inputs.paper.originalDividendCopy, cdPenalty, scheduleB, hsa, pension, homeowner, stockSale, business, loan, senior, overtime, educator, bank, government, saver, childlessEic, delivery: inputs.paper.originalW2.copyBDelivery };
    } catch {
      return { message: "Your confirmed facts require a calculation beyond the single-W-2 paper return." };
    }
  }, [experimentalEstimate, loanProof, marketplaceVerified, reviewDetails, state, studentLoanVerified, verifiedStatements, wageProof, wageProofs, workspace]);
  if (!summary) return null;
  const lines = summary.result?.lines;
  const sideBusinessEstimate = experimentalEstimate && summary.business;
  const showIncomeAndTotalTax = experimentalEstimate && (summary.business || summary.tuition);
  const childHousehold = summary.headHousehold || summary.jointChild;
  const refundableFamily = Boolean(childHousehold && lines?.["28"] && lines["28"] !== "0");
  const eicWithFullCtc = experimentalEstimate && childHousehold
    && Boolean(lines?.["27a"] && lines["27a"] !== "0" && lines["28"] === "0");
  const showEarnedIncomeCredit = summary.childlessEic || refundableFamily || eicWithFullCtc;
  const ira = summary.pension && state.sectionData["income-retirement"]?.entries[0]?.isIraSepSimple === true;
  const statementWithholding = ira ? "IRA withholding" : summary.pension ? "Pension withholding" : summary.government ? "Form 1099-G withholding"
    : lines?.["6a"] !== undefined ? "Benefit withholding" : lines?.["3b"] !== undefined && lines["25b"] !== "0" ? (lines["2b"] !== undefined ? "Forms 1099 withholding" : "Form 1099-DIV withholding")
    : summary.bank && lines?.["25b"] && lines["25b"] !== "0" ? "Form 1099-INT withholding" : undefined;
  const stockLoss = summary.stockSale && lines?.["7a"]?.startsWith("-");
  const deductionLabel = summary.homeowner ? "Itemized deductions"
    : summary.result?.primaryClaimedAsDependent ? "Dependent standard deduction" : "Standard deduction";
  const method = summary.result?.authority.regularTaxMethod;
  const gainsWorksheet = method === "qualified-dividends" ? "Qualified Dividends and Capital Gain Tax Worksheet"
    : method === "schedule-d" ? "Schedule D Tax Worksheet" : undefined;
  const ordinaryMethod = method === "computation-worksheet" ? "tax computation worksheet" : "tax table";
  const assembly = <>
    {summary.scheduleB && !summary.cdPenalty && <p>Attach the printed Schedule B behind Form 1040.</p>}
    {summary.attachDividend && <p>{summary.separateDividendCopy
      ? "Attach the original Form 1099-DIV Copy B you confirmed separately."
      : "Attach the payer’s Form 1099-DIV Copy B showing federal income tax withheld."}</p>}
    {summary.pension && state.federalOrdinaryPaperDraft?.pension?.copyBDelivery !== "not-required" &&
      <p>Attach the payer’s Form 1099-R Copy B showing federal income tax withheld.</p>}
    <p>{summary.cdPenalty ? `Sign and date Form 1040. Attach Schedule 1${summary.scheduleB ? ", Schedule B" : ""} and your original W-2 Copy B.` : summary.stockSale ? "Attach Schedule D and your original W-2 Copy B to Form 1040. Keep the brokerage statement and any capital gain tax worksheet with your records." : summary.tuition && summary.joint ? "Both spouses must sign and date Form 1040. Attach the original W-2 Copy B, Schedule 3, Form 8863 and any required Schedule 3-A. Keep the Form 1098-T and tuition ledger." : summary.tuition ? "Sign and date Form 1040. Attach W-2 Copy B to the front and Schedule 3 and Form 8863 behind it. Keep Form 1098-T, the payment ledger and your credit limit worksheet." : summary.saver ? "Attach Schedule 3, Form 8880 and the W-2 Copy B to the signed Form 1040. Keep the credit limit worksheet with your records." : summary.daycare && summary.joint ? "Both spouses must sign and date Form 1040. Attach Form 2441, Schedule 3, Schedule 8812 and both original W-2 Copies B." : summary.daycare ? "Sign and date Form 1040. Attach Schedule 3, Form 2441, Schedule 8812 and the original W-2 Copy B." : refundableFamily && summary.joint ? "Both spouses must sign and date Form 1040. Attach Schedule EIC, Schedule 8812, the original W-2 Copy B and any applicable Schedule 3-A." : refundableFamily ? "Sign and date Form 1040. Attach Schedule EIC, Schedule 8812, your W-2 Copy B and any applicable Schedule 3-A." : summary.headHousehold ? "Sign and date Form 1040 and attach Schedule 8812 and your W-2 Copy B." : summary.jointChild ? `Both spouses must sign and date Form 1040. Attach Schedule 8812${summary.jointScheduleB ? ", Schedule B" : ""} and each original W-2 Copy B.` : summary.jointDividend ? `Both spouses must sign and date Form 1040. Attach the original W-2 Copy B${summary.attachDividend ? summary.jointScheduleB ? ", Form 1099-DIV Copy B" : " and Form 1099-DIV Copy B" : ""}${summary.jointScheduleB ? " and Schedule B" : ""}. Keep ${summary.attachDividend ? "the tax worksheet" : "Form 1099-DIV and the tax worksheet"} with your records.` : summary.jointScheduleB ? "Both spouses must sign and date Form 1040. Attach Schedule B and each employee Copy B." : summary.joint ? "Both spouses must sign and date the printed Form 1040. Attach each employee W-2 Copy B to the front of the return." : summary.two ? "Keep both employers’ confirmed W-2 Copy B originals to attach to your signed return." : summary.delivery === "separate-paper" ? "Sign and date Form 1040. Attach your paper W-2 Copy B to the front of the return." : "Sign and date Form 1040. Print your uploaded W-2 Copy B and attach it to the front of the return."}</p>
  </>;
  return (
    <section aria-label={annualHold ? "Federal Form 1040 estimate" : "Federal paper filing copy"}>
      <h3>Federal Form 1040</h3>
      {lines ? (
        <>
          <p>{gainsWorksheet
            ? `${annualHold ? "Estimated 2026 amounts. " : ""}Line 16 uses the ${gainsWorksheet}.`
            : `${annualHold ? "Estimated amounts" : "Amounts"} using the final ${state.taxYear} IRS ${ordinaryMethod}.`}</p>
          <dl className="fact-list">
            <div><dt>Wages · line 1a</dt><dd>${lines["1a"]}</dd></div>
            {ira && <div><dt>Taxable IRA distribution · line 4b</dt><dd>${lines["4b"]}</dd></div>}
            {summary.pension && !ira && <div><dt>Taxable pension · line 5b</dt><dd>${lines["5b"]}</dd></div>}
            {lines["6a"] && <><div><dt>Social Security benefits · line 6a</dt><dd>${lines["6a"]}</dd></div><div><dt>Taxable benefits · line 6b</dt><dd>${lines["6b"]}</dd></div></>}
            {summary.business && <div><dt>Business profit · Schedule C line 31</dt><dd>${lines["8"]}</dd></div>}
            {sideBusinessEstimate && <>
              <div><dt>Deductible part of self-employment tax · Schedule SE line 13</dt><dd>${lines["10"]}</dd></div>
              <div><dt>Adjusted gross income · line 11b</dt><dd>${lines["11b"]}</dd></div>
            </>}
            {summary.government && <div><dt>Unemployment compensation · Schedule 1 line 7 and Form 1040 line 8</dt><dd>${lines["8"]}</dd></div>}
            {summary.stockSale && <div><dt>Long-term capital {stockLoss ? "loss" : "gain"} · Schedule D and Form 1040 line 7a</dt><dd>{stockLoss ? `-$${lines["7a"]?.slice(1)}` : `$${lines["7a"]}`}</dd></div>}
            {lines["3a"] && <>
              <div><dt>Qualified dividends · line 3a</dt><dd>${lines["3a"]}</dd></div>
              <div><dt>Ordinary dividends · line 3b</dt><dd>${lines["3b"]}</dd></div>
              {lines["7a"] !== undefined && <div><dt>Capital gain distributions · line 7a</dt><dd>${lines["7a"]}</dd></div>}
            </>}
            {lines["2b"] && <>
              <div><dt>Taxable interest · line 2b</dt><dd>${lines["2b"]}</dd></div>
              <div><dt>Adjusted gross income · line 11b</dt><dd>${lines["11b"]}</dd></div>
            </>}
            <div><dt>{deductionLabel} · line 12e</dt><dd>${lines["12e"]}</dd></div>
            {summary.business && <div><dt>Qualified business income deduction</dt><dd>${lines[annualHold ? "13b" : "13a"]}</dd></div>}
            {lines["12f"] !== undefined && <div><dt>Cash gift deduction · line 12f</dt><dd>${lines["12f"]}</dd></div>}
            {summary.senior && <div><dt>Enhanced senior deduction · Schedule 1-A</dt><dd>${lines["13b"] ?? lines["13a"]}</dd></div>}
            {summary.overtime && <div><dt>Qualified overtime · Schedule 1-A</dt><dd>${lines["13b"] ?? lines["13a"]}</dd></div>}
            {summary.cdPenalty && <div><dt>Early withdrawal penalty · Schedule 1 line 18 and Form 1040 line 10</dt><dd>${lines["10"]}</dd></div>}
            {summary.loan && <div><dt>Student loan interest · Schedule 1 line 21 and Form 1040 line 10</dt><dd>${lines["10"]}</dd></div>}
            {summary.hsa && lines["10"] && lines["10"] !== "0" && <div><dt>HSA deduction · Schedule 1 line 13</dt><dd>${lines["10"]}</dd></div>}
            {summary.educator && <div><dt>Educator expenses · Schedule 1 line 11 and Form 1040 line 10</dt><dd>${lines["10"]}</dd></div>}
            {summary.daycare && <div><dt>Child and dependent care credit · Schedule 3 and Form 1040 line 20</dt><dd>${lines["20"]}</dd></div>}
            {lines["19"] && <div><dt>{eicWithFullCtc ? "Nonrefundable child tax credit" : "Child tax credit"} · Schedule 8812 and line 19</dt><dd>${lines["19"]}</dd></div>}
            <div><dt>Taxable income · line 15</dt><dd>${lines["15"]}</dd></div>
            <div><dt>{showIncomeAndTotalTax ? "Income tax" : "Tax"} · line 16</dt><dd>${lines["16"]}</dd></div>
            {summary.business && <div><dt>Self-employment tax · Schedule SE line 12</dt><dd>${lines["23"]}</dd></div>}
            {refundableFamily && <div><dt>Additional child tax credit · line 28</dt><dd>${lines["28"]}</dd></div>}
            {showEarnedIncomeCredit && <div><dt>{eicWithFullCtc ? "Earned income credit (refundable)" : "Earned income credit"} · line 27a</dt><dd>${lines["27a"]}</dd></div>}
            {summary.marketplace && <><div><dt>Net premium tax credit · line 31</dt><dd>${lines["31"] ?? "0"}</dd></div><div><dt>Excess advance premium tax credit repayment · line 17</dt><dd>${lines["17"] ?? "0"}</dd></div></>}
            {summary.tuition && <div><dt>{summary.americanOpportunity ? "Nonrefundable American Opportunity Credit" : "Lifetime Learning Credit"} · line 20</dt><dd>${lines["20"]}</dd></div>}
            {showIncomeAndTotalTax && <div><dt>Total tax · line 24a</dt><dd>${lines["24a"]}</dd></div>}
            {summary.americanOpportunity && <div><dt>Refundable American Opportunity Credit · line 29</dt><dd>${lines["29"]}</dd></div>}
            {summary.saver && <>
              <div><dt>Retirement savings contributions credit · Schedule 3 and Form 1040 line 20</dt><dd>${lines["20"]}</dd></div>
              <div><dt>Total tax after credits · line {annualHold ? "24c" : "24"}</dt><dd>${lines[annualHold ? "24c" : "24"]}</dd></div>
            </>}
            <div><dt>W-2 withholding · line 25a</dt><dd>${lines["25a"]}</dd></div>
            {statementWithholding && <>
              <div><dt>{statementWithholding} · line 25b</dt><dd>${lines["25b"]}</dd></div>
              <div><dt>Total withholding · line 25d</dt><dd>${lines["25d"]}</dd></div>
            </>}
            {lines["34"] ? <div><dt>Overpayment · line 34</dt><dd>${lines["34"]}</dd></div>
              : <div><dt>Amount due · line 37</dt><dd>${lines["37"] ?? "0"}</dd></div>}
          </dl>
          {showEarnedIncomeCredit && <p>The earned income credit uses the final {state.taxYear} IRS EIC table.</p>}
          {annualHold ? <>
            <p>Keep your original tax documents with your records.</p>
            {privatePaperRehearsal && <details>
              <summary>Paper assembly after approval</summary>
              {assembly}
            </details>}
          </> : assembly}
          {!annualHold && <p>
            Find your <a href="https://www.irs.gov/filing/where-to-file-paper-tax-returns-with-or-without-a-payment" target="_blank" rel="noreferrer">IRS mailing address for Form 1040</a>.
            {" "}Choose your state and whether you enclose a payment.
          </p>}
        </>
      ) : <p>{summary.message}</p>}
      {annualHold && privatePaperRehearsal && <>
        {(summary.childlessEic || refundableFamily) && <p>Filing still requires the final annual instructions and verification of any required Schedule 3-A.</p>}
        {summary.americanOpportunity && lines?.["29"] && lines["29"] !== "0" && <p>Refundable American Opportunity Credit also requires the final Schedule 3-A. The available schedule is a draft.</p>}
        {summary.marketplace && <p>The final 2026 Form 8962 and its instructions are pending. Keep your Marketplace statement with your records.</p>}
        {summary.tuition && <p>The 2026 Form 8863 is final. Its annual instructions are pending.</p>}
        {summary.stockSale && <p>The 2026 Schedule D is a draft. The final schedule is required for filing.</p>}
      </>}
      <p>{experimentalEstimate ? "Viva La Tax does not provide a filing copy for this 2026 estimate." : annualHold
        ? "A filing copy is unavailable until the final 2026 Form 1040 instructions are verified and this return passes independent filing review."
        : "A filing copy is unavailable until this return has passed independent filing review."}</p>
    </section>
  );
}
