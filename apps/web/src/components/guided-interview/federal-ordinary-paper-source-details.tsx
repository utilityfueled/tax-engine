"use client";
import { marketplaceOriginal2026Hold, marketplaceStatement2026Documents } from "@/lib/federal-marketplace-statement-original";
import { useVerifiedMarketplaceOriginal } from "@/lib/use-verified-marketplace-original";
import { matchesStudentLoanOriginalDocument, studentLoanOriginalDocuments } from "@/lib/federal-student-loan-original";
import { useVerifiedStudentLoanOriginal } from "@/lib/use-verified-student-loan-original";
import { matchesCachedOrdinaryStatementOriginal } from "@/lib/ordinary-statement-original-bytes";
import { canSelectJointTuitionOriginal, inspectJointTuitionOriginal, isJointTuitionOriginalDocument, jointTuitionNeedsBox5Remainder, tuitionOriginalHold } from "@/lib/guided-joint-aotc-original";
import { guidedSourceValuesChanged } from "@/lib/guided-source-confirmation";
import { hasGuidedAotc, hasGuidedEducationPaper } from "@/lib/guided-llc-paper";
import { OrdinaryLlcPaperFields } from "./ordinary-llc-paper-fields";
import { ssaPaperDocuments } from "@/lib/ordinary-ssa-original";
import { governmentPaperDocuments } from "@/lib/federal-government-paper-original";
import { dividendPaperDocuments } from "@/lib/federal-dividend-paper-original";
import { coveredStockSaleOriginalDocuments } from "@/lib/federal-covered-stock-sale-paper-original";
import { inspectGuided2026MarketplaceOriginal, inspectGuided2026StudentLoanOriginal, inspectSelectedCoveredStockSaleOriginal, inspectSelectedGovernmentOriginal, inspectSelectedDividendOriginal, inspectSelectedSsaOriginal } from "@/lib/guided-federal-ordinary-paper-sources";

import { CoveredStockSalePaperFields } from "./covered-stock-sale-paper-fields";
import { hasGuidedCoveredStockSale, hasGuidedStockLoss } from "@/lib/guided-covered-stock-sale";
import { OrdinaryWithholdingReview } from "./ordinary-withholding-review";
import { OrdinaryHsaDepositFields } from "./ordinary-hsa-deposit-fields";
import { hasGuidedEmployerHsa } from "@/lib/guided-federal-ordinary-paper-sources";
import { confirmedPensionEstimateOriginal, hasGuidedEmployerPension, pensionCopyBOriginalHold } from "@/lib/guided-employer-pension";
import { OrdinaryEmployerPensionFields } from "./ordinary-employer-pension-fields";
import { canSelectHomeownerOriginal, hasGuidedHomeowner, homeownerOriginalDocuments, homeownerOriginalHold,
  inspectGuidedHomeownerOriginal } from "@/lib/guided-homeowner-paper";
import { OrdinaryHomeownerFields } from "./ordinary-homeowner-fields";
import { OrdinaryCashGiftFields } from "./ordinary-cash-gift-fields";
import { hasGuidedOrdinaryCashGift } from "@/lib/guided-ordinary-cash-gift";
import { OrdinarySideBusinessFields } from "./ordinary-side-business-fields";
import { hasGuidedSideBusinessPaperFacts } from "@/lib/guided-federal-ordinary-paper-sources";
import { hasGuidedDependentStudentFacts } from "@/lib/guided-dependent-student";
import { OrdinaryDependentStudentFields } from "./ordinary-dependent-student-fields";
import { HeadHouseholdPaperFields } from "./head-household-paper-fields";
import { JointWagePaperFields } from "./joint-wage-paper-fields";
import { canSelectJointBankOriginal, confirmedJointFamilyW2EstimateOriginals, hasHouseholdWagePaperFacts, inspectJointBankOriginal, inspectJointDividendOriginal, confirmJointWagePaperDraft, prepareGuidedJointWageReturn } from "@/lib/guided-joint-wage-paper";
import { inspectSingleEmployerBankOriginal } from "@/lib/guided-federal-ordinary-paper-sources";
import { workspaceMatchesHomeownerOriginals, workspaceMatchesOrdinaryW2Original } from "@/lib/ordinary-w2-workspace-original";
import { bankPaperDocuments, confirmedTwoEmployerW2EstimateOriginals, hasTwoEmployerPaperFacts, inspectTwoEmployerBankOriginal, inspectTwoEmployerOriginal, confirmTwoEmployerPaperDraft, prepareGuidedTwoEmployerPaperReturn, workspaceMatchesTwoW2Originals } from "@/lib/guided-two-employer-paper";
import { PaperW2OriginalFields, blankW2Original } from "./paper-w2-original-fields";
import { hasGuidedQualifiedDividendPaperFacts, hasJointQualifiedDividendPaperFacts, separateDividendPaperSourceDigest } from "@/lib/guided-qualified-dividend-paper";
import { parseGuidedDisplayAmount } from "@/lib/guided-currency";
import { enteredInterestSources } from "@/lib/guided-interest-originals";
import { hasJointBankInterestPaperFacts, hasGuidedBankInterestPaperFacts, hasGuidedCombinedInvestmentPaperFacts } from "@/lib/guided-bank-interest-paper";
import { hasGuidedUnemploymentPaperFacts } from "@/lib/guided-unemployment-paper";
import { ordinaryPlanPayrollFields } from "@/engine/forms/ordinary-w2-traditional-401k";
import { canConfirmJointEmployeePlans, canConfirmSingleEmployeePlan, isSingleWagePlanReturn } from "@/lib/guided-traditional-401k-paper";
import { OrdinaryMinimumTaxPaperFields } from "./ordinary-minimum-tax-paper-fields";
import { needsSingleWageMinimumTaxCheck } from "@/lib/guided-w2-minimum-tax";
import { Traditional401kPaperFields, TwoTraditional401kPaperFields } from "./traditional-401k-paper-fields";
import { hasGuidedSaverCreditPaperFacts } from "@/lib/guided-single-w2-saver-credit";
import {hasGuidedRetirementBenefits} from "@/lib/guided-retirement-benefits";
import { hasGuidedSeniorPaperFacts } from "@/lib/guided-senior-paper";
import { OrdinarySeniorPaperFields } from "./ordinary-senior-paper-fields";
import { hasGuidedOvertimePaperFacts } from "@/lib/guided-overtime-paper";
import { hasGuidedChildlessEicPaperFacts } from "@/lib/guided-childless-eic-paper";
import { OrdinaryOvertimePaperFields } from "./ordinary-overtime-paper-fields";
import { OrdinaryChildlessEicPaperFields } from "./ordinary-childless-eic-paper-fields";
import { OrdinarySaverCreditPaperFields } from "./ordinary-saver-credit-paper-fields";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import {
  canChoosePrivatePrimaryIpPin, canCollectGuidedFederalOrdinaryPaperSources, confirmGuidedFederalOrdinaryPaperDraft,
  confirmedOrdinaryW2EstimateOriginal, ordinaryW2OriginalHold,
  emptyGuidedFederalOrdinaryPaperDraft, federalOrdinaryW2CopyBDocuments, guidedFederalOrdinaryMainHome,
  hasGuidedStudentLoanPaperFacts, hasGuidedEducatorPaperFacts, inspectGuidedFederalOrdinaryW2Attachment, readConfirmedGuidedFederalPaperSources,
  type GuidedFederalOrdinaryPaperDraft,
} from "@/lib/guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { isStartedW2 } from "@/lib/guided-w2-facts";
import { BooleanFact, TextFact } from "./fact-fields";

const questions = [
  ["digitalAssetAnswer", "Do you need to answer Yes to the Form 1040 digital asset question?"],
  ["presidentialElectionFund", "Do you want $3 to go to the Presidential Election Campaign Fund?"],
  ["thirdPartyDesignee", "Do you want to name a third-party designee?"],
  ["ipPinAssigned", "Did the IRS assign you an IP PIN to use for this return?"],
  ["selfPrepared", "Are you preparing this return yourself?"],
] as const;

type PensionUpload = { state: GuidedFlowState; workspaceId: string; cache: string };

export function FederalOrdinaryPaperSourceDetails({ state, workspace, documentCacheWorkspaceId, onStateChange, privatePaperRehearsal = false }: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  documentCacheWorkspaceId?: string | null;
  onStateChange: (state: GuidedFlowState) => void | boolean;
  privatePaperRehearsal?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [request, setRequest] = useState<{ state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cache: string | null } | null>(null);
  const [pensionUpload, setPensionUpload] = useState<PensionUpload | null>(null);
  const activePensionUpload = useRef<PensionUpload | null>(null);
  const cache = documentCacheWorkspaceId === undefined && workspace.storageMode === "local-browser"
    ? workspace.id : documentCacheWorkspaceId ?? null;
  const pending = request?.state === state && request.workspace === workspace && request.cache === cache;
  const pensionUploadPending = pensionUpload?.state === state && pensionUpload.workspaceId === workspace.id && pensionUpload.cache === cache;
  const currentProbe = useRef(0);
  useLayoutEffect(() => {
    // Invalidate before browser work resumes after the old Review panel leaves the page.
    return () => { currentProbe.current += 1; };
  }, [state, workspace, cache]);
  useLayoutEffect(() => {
    const upload = activePensionUpload.current;
    if (upload && (upload.state !== state || upload.workspaceId !== workspace.id || upload.cache !== cache)) {
      activePensionUpload.current = null;
    }
  }, [state, workspace.id, cache]);
  useLayoutEffect(() => () => { activePensionUpload.current = null; }, []);

  const draft = state.federalOrdinaryPaperDraft;
  const marketplaceProof = state.taxYear === 2026 && draft?.confirmation ? draft.marketplaceAttachment : undefined;
  const marketplaceVerified = useVerifiedMarketplaceOriginal(cache, marketplaceProof);
  const experimentalEstimate = state.taxYear === 2026 && !privatePaperRehearsal;
  const two = hasTwoEmployerPaperFacts(state);
  const twoEmployerBankProof = experimentalEstimate && draft?.confirmation && two && hasGuidedBankInterestPaperFacts(state)
    ? draft.bankAttachment : undefined;
  const canSelectTuition = experimentalEstimate && canSelectJointTuitionOriginal(state);
  const tuitionProof = canSelectTuition && draft?.confirmation ? draft.tuitionAttachment : undefined;
  const wageProof = experimentalEstimate ? confirmedOrdinaryW2EstimateOriginal(state) : undefined;
  const pensionProof = useMemo(() => experimentalEstimate ? confirmedPensionEstimateOriginal(state) : undefined,
    [experimentalEstimate, state]);
  const wageProofs = useMemo(() => experimentalEstimate
    ? [...confirmedTwoEmployerW2EstimateOriginals(state), ...confirmedJointFamilyW2EstimateOriginals(state)] : [],
    [experimentalEstimate, state]);
  const canSelectHomeowner = experimentalEstimate && canSelectHomeownerOriginal(state);
  const homeownerProof = canSelectHomeowner && draft?.confirmation ? draft.homeownerAttachment : undefined;
  const estimateOriginalChecks = useMemo(() => [
    tuitionProof && { proof: tuitionProof, hold: tuitionOriginalHold,
      available: workspace.documents.some(doc => doc.id === tuitionProof.documentId && isJointTuitionOriginalDocument(doc)) },
    ...[wageProof, ...wageProofs].flatMap(proof => proof ? [{ proof, hold: ordinaryW2OriginalHold,
      available: federalOrdinaryW2CopyBDocuments(workspace, 2026).some(doc => doc.id === proof.documentId) }] : []),
    twoEmployerBankProof && { proof: twoEmployerBankProof,
      hold: "Restore the confirmed original Form 1099-INT in this browser or confirm the current statement again.",
      available: bankPaperDocuments(workspace, 2026).some(doc => doc.id === twoEmployerBankProof.documentId) },
    pensionProof && { proof: pensionProof, hold: pensionCopyBOriginalHold, available: true },
    homeownerProof && { proof: homeownerProof, hold: homeownerOriginalHold,
      available: homeownerOriginalDocuments(workspace).some(doc => doc.id === homeownerProof.documentId) },
  ].filter(check => check !== undefined), [homeownerProof, pensionProof, tuitionProof, twoEmployerBankProof, wageProof, wageProofs, workspace]);
  const [checkedEstimateOriginals, setCheckedEstimateOriginals] = useState<{
    checks: typeof estimateOriginalChecks; cache: string; hold?: string;
  } | null>(null);
  useEffect(() => {
    if (!cache || !estimateOriginalChecks.length || estimateOriginalChecks.some(check => !check.available)) return;
    let current = true;
    async function checkOriginals(cacheId: string) {
      for (const { proof, hold } of estimateOriginalChecks) {
        const verified = await matchesCachedOrdinaryStatementOriginal(cacheId, proof).catch(() => false);
        if (!current) return;
        if (!verified) {
          setCheckedEstimateOriginals({ checks: estimateOriginalChecks, cache: cacheId, hold });
          return;
        }
      }
      setCheckedEstimateOriginals({ checks: estimateOriginalChecks, cache: cacheId });
    }
    void checkOriginals(cache);
    return () => { current = false; };
  }, [cache, estimateOriginalChecks]);
  const estimateOriginalResult = checkedEstimateOriginals?.checks === estimateOriginalChecks && checkedEstimateOriginals.cache === cache
    ? checkedEstimateOriginals : null;
  const unavailableOriginal = estimateOriginalChecks.find(check => !cache || !check.available);
  const estimateOriginalReady = !estimateOriginalChecks.length || (estimateOriginalResult && !estimateOriginalResult.hold);
  const estimateOriginalStatus = unavailableOriginal?.hold ?? estimateOriginalResult?.hold ??
    (pensionProof ? "Checking the saved wage and pension originals…" : homeownerProof ? "Checking the saved homeowner originals…" :
      tuitionProof ? "Checking the saved Form 1098-T…" : twoEmployerBankProof ? "Checking the saved wage and bank originals…" :
        "Checking the saved W-2 Copy B…");
  const loanProof = experimentalEstimate && draft?.confirmation ? draft.studentLoanAttachment : undefined;
  const studentLoanVerified = useVerifiedStudentLoanOriginal(cache, loanProof);
  const bankEntries = enteredInterestSources(state.sectionData["income-investments"]?.interestEntries);
  const combinedInvestments = hasGuidedCombinedInvestmentPaperFacts(state);
  const hasFundGain = hasGuidedQualifiedDividendPaperFacts(state) && state.sectionData["income-investments"]?.dividendEntries?.some(
    entry => parseGuidedDisplayAmount(entry.capitalGainDistributions).gt(0));
  const combinedStatementSelection = experimentalEstimate && combinedInvestments && bankEntries.length === 1 && !hasFundGain;
  const sources = readConfirmedGuidedFederalPaperSources(state);
  const matchingInvestmentDocuments = combinedStatementSelection && sources && workspaceMatchesOrdinaryW2Original(workspace, sources, true)
    ? workspace.documents : null;
  const bankProof = sources?.originalBank;
  const dividendProof = sources?.originalDividendCopy;
  const investmentCheck = useMemo(() => matchingInvestmentDocuments && (bankProof || dividendProof)
    ? { cache, bankProof, dividendProof, documents: matchingInvestmentDocuments } : null,
  [cache, bankProof, dividendProof, matchingInvestmentDocuments]);
  const [checkedInvestments, setCheckedInvestments] = useState<{
    request: NonNullable<typeof investmentCheck>;
    missingForm: string | null;
  } | null>(null);
  useEffect(() => {
    if (!investmentCheck) return;
    const { cache, bankProof, dividendProof } = investmentCheck;
    let current = true;
    async function findUnavailableOriginal() {
      for (const [proof, form] of [[bankProof, "Form 1099-INT"], [dividendProof, "Form 1099-DIV"]] as const) {
        if (proof && !(cache && await matchesCachedOrdinaryStatementOriginal(cache, proof).catch(() => false))) return form;
        if (!current) return null;
      }
      return null;
    }
    void findUnavailableOriginal().then(missingForm => {
      if (current) setCheckedInvestments({ request: investmentCheck, missingForm });
    });
    return () => { current = false; };
  }, [investmentCheck]);
  const investmentVerification = checkedInvestments?.request === investmentCheck ? checkedInvestments : null;
  const joint = hasHouseholdWagePaperFacts(state);
  const jointDividend = hasJointQualifiedDividendPaperFacts(state);
  const jointBank = canSelectJointBankOriginal(state);
  const payroll = state.sectionData["income-w2"]?.entries.filter(isStartedW2) ?? [];
  const multiple = two || (joint && payroll.length === 2);
  const supported = canCollectGuidedFederalOrdinaryPaperSources(state);
  if (!draft && !supported) return null;

  const sectionTitle = experimentalEstimate ? "Federal estimate details" : "Federal paper return details";
  const marketplaceOriginals = state.taxYear === 2026 && state.sectionData.credits?.premiumTaxCredit
    ? marketplaceStatement2026Documents(workspace) : [];

  function save(paper: GuidedFederalOrdinaryPaperDraft | undefined) {
    setError(null);
    onStateChange({ ...state, federalOrdinaryPaperDraft: paper });
  }

  if (!draft) return (
    <button className="utility-button" type="button" onClick={() => save(emptyGuidedFederalOrdinaryPaperDraft())}>
      {experimentalEstimate ? "Add federal estimate details" : "Add federal paper return details"}
    </button>
  );

  const edit = (patch: Partial<GuidedFederalOrdinaryPaperDraft>) => {
    save({ ...draft, ...patch, confirmation: undefined, attachment: undefined, marketplaceAttachment: undefined,
      studentLoanAttachment: undefined, tuitionAttachment: undefined, homeownerAttachment: undefined });
  };

  async function replacePensionCopyB(file: File) {
    if (!cache || !draft?.pension) return;
    const pension = { ...draft.pension, copyBDelivery: "local-copy-b" as const, copyBSha256: undefined };
    const unconfirmed = { ...draft, confirmation: undefined, pension };
    const nextState = { ...state, federalOrdinaryPaperDraft: unconfirmed };
    const upload = { state: nextState, workspaceId: workspace.id, cache };
    // An earlier confirmation may still be reading the previous file.
    currentProbe.current += 1;
    setRequest(null);
    setError(null);
    activePensionUpload.current = upload;
    setPensionUpload(upload);
    try {
      if (onStateChange(nextState) === false) return;
      const { inspectEmployerPensionCopyB } = await import("@/lib/ordinary-pension-copy-b");
      const { storePensionCopyB } = await import("@/lib/workspace-document-file-cache");
      const copyBSha256 = await inspectEmployerPensionCopyB(file, nextState, pension);
      if (activePensionUpload.current !== upload) return;
      await storePensionCopyB(cache, copyBSha256, file);
      if (activePensionUpload.current !== upload) return;
      onStateChange({ ...nextState, federalOrdinaryPaperDraft: { ...unconfirmed, pension: { ...pension, copyBSha256 } } });
    } catch (failure) {
      if (activePensionUpload.current === upload) setError(failure instanceof Error ? failure.message : "Review the original pension Copy B.");
    } finally {
      if (activePensionUpload.current === upload) activePensionUpload.current = null;
      setPensionUpload(current => current === upload ? null : current);
    }
  }

  async function confirm(paper: GuidedFederalOrdinaryPaperDraft) {
    if (activePensionUpload.current) return;
    const probe = ++currentProbe.current;
    const attempt = { state, workspace, cache };
    setError(null);
    setRequest(attempt);
    try {
      if (joint || two) {
        if (multiple && !paper.secondW2) throw new Error("Enter the second employer’s Copy B details.");
        const [first, second] = await Promise.all([
          inspectTwoEmployerOriginal(state, workspace, cache, paper, 0),
          paper.secondW2 ? inspectTwoEmployerOriginal(state, workspace, cache, paper.secondW2, 1) : undefined,
        ]);
        const originals = { ...paper, ...first, secondW2: second };
        const bankAttachment = jointBank ? await inspectJointBankOriginal(state, workspace, cache, originals)
          : two && !joint ? await inspectTwoEmployerBankOriginal(state, workspace, cache, originals) : undefined;
        const dividendAttachment = jointDividend ? await inspectJointDividendOriginal(state, workspace, cache, originals) : undefined;
        const tuitionAttachment = canSelectTuition ? await inspectJointTuitionOriginal(state, workspace, cache, originals) : undefined;
        if (currentProbe.current !== probe) return;
        const withBank = { ...originals, ...(bankAttachment && { bankAttachment }) };
        save(joint ? confirmJointWagePaperDraft(state, { ...withBank, ...(dividendAttachment && { dividendAttachment }), tuitionAttachment },
          workspace, experimentalEstimate ? "estimate" : "paper")
          : confirmTwoEmployerPaperDraft(state, withBank, workspace));
        return;
      }
      if (paper.pension?.copyBDelivery === "local-copy-b") {
        const { readConfirmedPensionCopyB } = await import("@/lib/ordinary-pension-copy-b");
        if (currentProbe.current !== probe) return;
        await readConfirmedPensionCopyB(state, paper.pension, cache);
        if (currentProbe.current !== probe) return;
      }
      const attachment = paper.copyBDelivery === "uploaded-original"
        ? await inspectGuidedFederalOrdinaryW2Attachment(state, workspace, cache, paper.copyBDocumentId) : undefined;
      if (currentProbe.current !== probe) return;
      const unboundPaper = { ...paper };
      delete unboundPaper.marketplaceAttachment;
      delete unboundPaper.studentLoanAttachment;
      delete unboundPaper.homeownerAttachment;
      const checked = attachment ? { ...unboundPaper, sourceReference: `workspace-copy-b:${attachment.documentId}` } : unboundPaper;
      const bankAttachment = await inspectSingleEmployerBankOriginal(state, workspace, cache, { ...checked, attachment });
      const governmentAttachment = await inspectSelectedGovernmentOriginal(state, workspace, cache, { ...checked, attachment });
      const dividendAttachment = await inspectSelectedDividendOriginal(state, workspace, cache, { ...checked, attachment });
      const coveredStockSaleAttachment = experimentalEstimate
        ? await inspectSelectedCoveredStockSaleOriginal(state, workspace, cache, { ...checked, attachment }) : undefined;
      const ssaAttachment = await inspectSelectedSsaOriginal(state, workspace, cache, { ...checked, attachment });
      const marketplaceAttachment = await inspectGuided2026MarketplaceOriginal(state, workspace, cache, { ...checked, attachment });
      const studentLoanAttachment = experimentalEstimate
        ? await inspectGuided2026StudentLoanOriginal(state, workspace, cache, { ...checked, attachment }) : undefined;
      const homeownerAttachment = canSelectHomeowner
        ? await inspectGuidedHomeownerOriginal(state, workspace, cache, { ...checked, attachment }) : undefined;
      if (currentProbe.current !== probe) return;
      save(confirmGuidedFederalOrdinaryPaperDraft(state, { ...checked, homeownerAttachment, ...(marketplaceAttachment && { marketplaceAttachment }),
        ...(studentLoanAttachment && { studentLoanAttachment }), ...(governmentAttachment && { governmentAttachment }),
        ...(bankAttachment && { bankAttachment }), ...(ssaAttachment && { ssaAttachment }),
        ...(dividendAttachment && { dividendAttachment }), ...(coveredStockSaleAttachment && { coveredStockSaleAttachment }) },
        attachment, workspace, experimentalEstimate ? "estimate" : "paper"));
    } catch (failure) {
      if (currentProbe.current === probe) setError(failure instanceof Error ? failure.message : "Review the original documents and try again.");
    } finally {
      setRequest(current => current === attempt ? null : current);
    }
  }

  const existingMainHome = guidedFederalOrdinaryMainHome(state);
  const documents = federalOrdinaryW2CopyBDocuments(workspace, state.taxYear);
  const educator = hasGuidedEducatorPaperFacts(state);
  const senior = hasGuidedSeniorPaperFacts(state);
  const retirement = hasGuidedRetirementBenefits(state);
  const overtime = hasGuidedOvertimePaperFacts(state);
  const childlessEic = hasGuidedChildlessEicPaperFacts(state);
  const saver = hasGuidedSaverCreditPaperFacts(state);
  const bankDocuments = bankEntries.length === 1 && (jointBank || (!joint && hasGuidedBankInterestPaperFacts(state)) || combinedStatementSelection)
    ? bankPaperDocuments(workspace, state.taxYear) : [];
  const bankSelection = <>
    {(bankPaperDocuments(workspace, undefined).length > 0 || ((jointBank || combinedStatementSelection) && bankPaperDocuments(workspace, null).length > 0)) && <p>An uploaded document has no confirmed tax year. If it is your bank statement, open it in Your Documents and choose “Confirm document year” using the year printed on the statement.</p>}
    {(bankDocuments.length > 0 || draft.bankCopyDocumentId) && <label className="guided-field">
      <span className="guided-field-label">Original bank Form 1099-INT PDF</span>
      <select className="guided-input" value={draft.bankCopyDocumentId ?? ""} onChange={event => edit({
        bankCopyDocumentId: event.target.value, bankAttachment: undefined, bankInterestReturnConfirmed: null,
        ...(combinedStatementSelection && { combinedInvestmentReturnConfirmed: null }),
        ...(jointBank && draft.jointWages && { jointWages: { ...draft.jointWages, jointWagesAndInterestOnlyConfirmed: null } }),
      })}>
        <option value="">My original is outside this workspace</option>
        {bankDocuments.map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
      </select>
    </label>}
  </>;
  const twoBanks = bankEntries.length === 2;
  const sameBank = twoBanks && bankEntries[0].payer.trim().toLowerCase() === bankEntries[1].payer.trim().toLowerCase();
  const statementLabel = (index: number) => {
    const base = `Original Form 1099-INT reference for ${bankEntries[index].payer}`;
    return sameBank ? `${base} (${index === 0 ? "first" : "second"} account)` : base;
  };
  const bankWithholding = bankEntries.length === 1 && parseGuidedDisplayAmount(bankEntries[0].federalWithheld).gt(0);
  const hasTreasuryInterest = hasGuidedBankInterestPaperFacts(state) && state.sectionData["income-investments"]?.interestEntries?.some(
    entry => parseGuidedDisplayAmount(entry.usSavingsBondInterest).gt(0));
  const treasury = draft.treasuryInterest;
  const hasCdPenalty = hasGuidedBankInterestPaperFacts(state) && state.sectionData["income-investments"]?.interestEntries?.some(
    entry => parseGuidedDisplayAmount(entry.earlyWithdrawalPenalty).gt(0));
  const cd = draft.cdPenalty;
  const withheldDividend = state.sectionData["income-investments"]?.dividendEntries?.find(
    entry => parseGuidedDisplayAmount(entry.federalWithheld).gt(0));
  const dividendWithholding = Boolean(withheldDividend);
  const separateDividendDigest = !jointDividend && withheldDividend && !draft.dividendCopyDocumentId
    ? separateDividendPaperSourceDigest(state, draft) : undefined;
  const separateDividendPayer = withheldDividend?.payer.trim();
  const hasQualifiedDividend = state.sectionData["income-investments"]?.dividendEntries?.some(
    entry => parseGuidedDisplayAmount(entry.qualifiedDividends).gt(0));
  const exception = draft.capitalDistributionException;
  const combined = joint ? prepareGuidedJointWageReturn(state) : two && prepareGuidedTwoEmployerPaperReturn(state);
  const contributors = payroll.filter(entry => ordinaryPlanPayrollFields.some(field => parseGuidedDisplayAmount(entry[field]).gt(0)));
  const planEmployers = canConfirmSingleEmployeePlan(state, payroll.length) ? contributors : [];
  const twoRegularPlans = two && state.taxYear === 2026 && state.segmentation.incomeTypes.length === 1 && planEmployers.length === 2
    && planEmployers.every(entry => parseGuidedDisplayAmount(entry.box12CodeD).gt(0) &&
      ordinaryPlanPayrollFields.every(field => field === "box12CodeD" || parseGuidedDisplayAmount(entry[field]).isZero()));
  const minimumTaxCheck = needsSingleWageMinimumTaxCheck(state, payroll.length, payroll[0]?.wages);
  const dependentStudent = hasGuidedDependentStudentFacts(state) || Boolean(draft.dependentStudent);
  const plainWageWithholdingReview = isSingleWagePlanReturn(state, payroll.length) && !contributors.length
    && !draft.traditional401k && !dependentStudent && !minimumTaxCheck;
  const studentLoanOriginals = experimentalEstimate && sources?.studentLoan ? studentLoanOriginalDocuments(workspace) : [];
  const studentLoanReady = studentLoanOriginals.length || loanProof
    ? loanProof && studentLoanVerified && matchesStudentLoanOriginalDocument(studentLoanOriginals, loanProof) : true;
  const tuitionOriginals = canSelectTuition ? workspace.documents.filter(isJointTuitionOriginalDocument) : [];
  const homeownerOriginals = canSelectHomeowner ? homeownerOriginalDocuments(workspace) : [];
  const confirmed = estimateOriginalReady && (combined ? workspaceMatchesTwoW2Originals(workspace, combined.paper, experimentalEstimate)
    : sources && studentLoanReady &&
    (sources.homeowner && experimentalEstimate ? workspaceMatchesHomeownerOriginals(workspace, sources) :
    sources.originalHomeowner ? false : combinedStatementSelection ? matchingInvestmentDocuments && (!investmentCheck || investmentVerification?.missingForm === null) :
      sources.government ? workspaceMatchesOrdinaryW2Original(workspace, sources, true) :
      (sources.bankInterest && !sources.dividend) || (experimentalEstimate && sources.stockSale)
        ? workspaceMatchesOrdinaryW2Original(workspace, sources) :
      sources.originalW2.copyBDelivery === "separate-paper" || documents.some(document => document.id === sources.originalW2.copyBDocumentId)));

  const dividendFields = <>
    <p className="guided-hint">If taxable interest or ordinary dividends exceed $1,500, answer the annual foreign account and trust questions for Schedule B on this review screen.</p>
    {combinedStatementSelection && <p className="guided-hint">Select any Form 1099-INT or Form 1099-DIV you uploaded. Enter a reference for each statement.</p>}
    {(!combinedInvestments || combinedStatementSelection) && <>
      {dividendPaperDocuments(workspace, null).length>0 && <p>Confirm the original statement’s printed calendar year in Your Documents.</p>}
      <label className="guided-field"><span className="guided-field-label">Original Form 1099-DIV PDF</span>
        <select className="guided-input" value={draft.dividendCopyDocumentId??""} onChange={e=>edit({
          dividendCopyDocumentId: e.target.value || undefined, dividendAttachment: undefined, dividendSeparatePaper: null,
          ...(combinedStatementSelection && { combinedInvestmentReturnConfirmed: null }),
        })}>
          <option value="">{jointDividend ? "Select the uploaded original" : "My original is outside this workspace"}</option>
          {dividendPaperDocuments(workspace,state.taxYear).map(doc=><option key={doc.id} value={doc.id}>{doc.name}</option>)}
        </select>
      </label>
    </>}
    <TextFact label="Reference for your original Form 1099-DIV" value={draft.dividendStatementReference ?? ""}
      onChange={dividendStatementReference => edit({dividendStatementReference, dividendWithholdingRecipientLastFour:undefined, dividendSeparatePaper:null, dividendReturnConfirmed: null, combinedInvestmentReturnConfirmed:null, capitalDistributionException:undefined,combinedFundBankRecipientLastFour:undefined})} />
    {dividendWithholding && <TextFact label="Last four digits of the recipient TIN on the Form 1099-DIV showing Box 4 withholding"
      value={draft.dividendWithholdingRecipientLastFour ?? ""} onChange={dividendWithholdingRecipientLastFour =>
        edit({dividendWithholdingRecipientLastFour, dividendSeparatePaper:null, dividendReturnConfirmed:null, combinedInvestmentReturnConfirmed:null})} />}
    {separateDividendDigest && withheldDividend &&
      <BooleanFact
        label={`I have the original ${withheldDividend.sourceTaxYear?.trim() || state.taxYear || ""} Form 1099-DIV Copy B${separateDividendPayer ? ` from ${separateDividendPayer}` : ""} showing $${parseGuidedDisplayAmount(withheldDividend.federalWithheld).toFixed(2)} in Box 4. I will attach it to my paper return.`}
        value={draft.dividendSeparatePaper?.sourceSha256 === separateDividendDigest ? draft.dividendSeparatePaper.confirmed : null}
        onChange={confirmed => edit({ dividendSeparatePaper: confirmed === null ? null : { confirmed, sourceSha256: separateDividendDigest } })} />}
    {hasQualifiedDividend && <BooleanFact label={jointDividend
      ? "I checked the dividend recipient’s stock records. The recipient held the domestic common shares for more than 60 days in the 121-day period beginning 60 days before the ex-dividend date, excluding purchase days and days with reduced risk. The recipient had no sales or related payment obligations."
      : "I checked my stock records. I held the domestic common shares for more than 60 days in the 121-day period beginning 60 days before the ex-dividend date. I excluded purchase days and days with reduced risk. I had no sales or related payment obligations."}
      value={draft.dividendHoldingConfirmed ?? null} onChange={dividendHoldingConfirmed => edit({dividendHoldingConfirmed})} />}
  </>;
  return (
    <section className="guided-form-section" aria-label={sectionTitle}>
      {!(combinedInvestments && (hasFundGain || bankWithholding)) && draft.combinedFundBankRecipientLastFour && <button className="utility-button" type="button"
        onClick={() => edit({combinedFundBankRecipientLastFour:undefined,combinedInvestmentReturnConfirmed:null})}>Clear prior bank statement confirmation</button>}
      {joint && !jointBank && draft.bankCopyDocumentId && <button className="utility-button" type="button"
        onClick={() => edit({ bankCopyDocumentId: undefined, bankAttachment: undefined })}>Clear prior uploaded bank original</button>}
      {draft.coveredStockSale && !hasGuidedCoveredStockSale(state) && <button type="button" className="utility-button" onClick={() => edit({
        coveredStockSale: undefined, coveredStockSaleCopyDocumentId: undefined, coveredStockSaleAttachment: undefined,
      })}>Clear prior stock sale answers</button>}
      {exception && !hasFundGain && <button className="utility-button" type="button"
        onClick={() => edit({capitalDistributionException:undefined,dividendReturnConfirmed:null,combinedFundBankRecipientLastFour:undefined})}>Clear prior fund capital gain answers</button>}
      <h2>{sectionTitle}</h2>
      <p>Use your completed employee Copy B. These details stay in this browser and in your encrypted backup.</p>
      {!supported ? <p role="status">{experimentalEstimate
        ? "Review your filing status and income sources before confirming the saved federal estimate details."
        : "The saved paper details are for the single W-2 return path. Review your filing status and income sources to use them."}</p> : (
        <fieldset disabled={pending || pensionUploadPending}>
          <legend>{experimentalEstimate ? "Review the original W-2 and your tax answers" : "Review the original W-2 and your filing answers"}</legend>
          <PaperW2OriginalFields draft={draft} documents={documents} entry={payroll[0]} number={1} edit={edit} experimentalEstimate={experimentalEstimate} />
          {multiple && <PaperW2OriginalFields draft={draft.secondW2 ?? blankW2Original} documents={documents} entry={payroll[1]} number={2} experimentalEstimate={experimentalEstimate}
            edit={patch => edit({ secondW2: { ...(draft.secondW2 ?? blankW2Original), ...patch, attachment: undefined }, twoEmployersConfirmed: null })} />}
          <div className="guided-form-grid">
            <TextFact label="Your occupation" value={draft.occupation} onChange={occupation => edit({ occupation })} />
            {existingMainHome === null ? <BooleanFact label={`Was your main home in the United States for more than half of ${state.taxYear}?`}
              value={draft.usMainHomeMoreThanHalfYear} onChange={usMainHomeMoreThanHalfYear => edit({ usMainHomeMoreThanHalfYear })} /> : (
              <div>
                <p>Main home in the United States for more than half the year, from About You: {existingMainHome ? "Yes" : "No"}.</p>
                {draft.usMainHomeMoreThanHalfYear !== null && draft.usMainHomeMoreThanHalfYear !== existingMainHome && (
                  <button className="utility-button" type="button" onClick={() => edit({ usMainHomeMoreThanHalfYear: null })}>Use the current About You answer</button>
                )}
              </div>
            )}
            {state.taxYear === 2026 && <BooleanFact label="At filing, are you a U.S. citizen, U.S. national, or an alien lawfully authorized to work in the United States?"
              value={draft.workAuthorizedAtFiling} onChange={workAuthorizedAtFiling => edit({ workAuthorizedAtFiling })} />}
            {questions.map(([key, label]) => <BooleanFact key={key} label={label} value={draft[key]} onChange={answer => edit({ [key]: answer, ...(key === "ipPinAssigned" && { ipPinAtPrint: undefined }) })} />)}
            {draft.ipPinAssigned && canChoosePrivatePrimaryIpPin(state) && <BooleanFact
              label={experimentalEstimate ? "Will you enter your IRS IP PIN privately if you file elsewhere?" : "Will you enter your IRS IP PIN privately when you prepare the federal paper copy?"}
              value={draft.ipPinAtPrint ?? null} onChange={value => edit({ ipPinAtPrint: value ?? undefined })} />}
            {state.segmentation.filingStatus === "hoh" ? <HeadHouseholdPaperFields employeeBenefits={Boolean(state.sectionData.credits?.dependentCareBenefits)} year={state.taxYear ?? null} value={draft.household} onChange={household => edit({ household })} /> : joint ? <><JointWagePaperFields experimentalEstimate={experimentalEstimate} dividend={jointDividend} education={hasGuidedAotc(state)} ohio2025={state.taxYear === 2025 && state.segmentation.stateCode === "OH"} planEmployers={canConfirmJointEmployeePlans(state) ? contributors : []} oneW2={payroll.length === 1} twoW2Estimate={experimentalEstimate && payroll.length === 2} primaryName={state.sectionData["personal-info"]?.firstName} spouseName={state.sectionData["personal-info"]?.spouse?.firstName} bankInterest={hasJointBankInterestPaperFacts(state)} childrenNames={state.sectionData["personal-info"]?.dependents?.map(person => person.firstName) ?? []} year={state.taxYear ?? null} value={draft.jointWages} onChange={jointWages => edit({ jointWages })} />
            {jointBank && bankSelection}
            {jointDividend && <>
              {dividendFields}
              <BooleanFact label="Neither spouse received nominee dividends, had a foreign account or signature authority over one, or received a distribution from, granted property to, or transferred property to a foreign trust."
                value={draft.jointWages?.noOtherDividendScheduleBTriggersConfirmed}
                onChange={noOtherDividendScheduleBTriggersConfirmed => edit({ jointWages: {
                  spouseMiddleInitial: "", spouseOccupation: "", ...draft.jointWages, noOtherDividendScheduleBTriggersConfirmed,
                } })} />
              <BooleanFact label="We checked the original 2025 W-2 and Form 1099-DIV for both spouses. We are preparing our original return using the standard deduction. These are our only income and withholding, and we have no dependents, adjustments, credits, additional taxes or other federal payments."
                value={draft.dividendReturnConfirmed ?? null} onChange={dividendReturnConfirmed => edit({ dividendReturnConfirmed })} />
            </>}
              {hasGuidedAotc(state) && <OrdinaryLlcPaperFields degree joint year={state.taxYear} value={draft.tuition} onChange={tuition => {
                const updated = { ...tuition, kind: "american-opportunity" as const };
                const sourcesChanged = guidedSourceValuesChanged(
                  { ...draft.tuition, recordsConfirmed: undefined }, { ...updated, recordsConfirmed: undefined },
                );
                edit({ tuition: updated, ...(sourcesChanged && { tuitionBox5Remainder: undefined }) });
              }}/>}
              {canSelectTuition && <>
                <p className="guided-hint">Use the Form 1098-T you keep separately, or upload it in Your Documents and confirm the year printed on it.</p>
                {(tuitionOriginals.length > 0 || draft.tuitionCopyDocumentId) && <label className="guided-field">
                  <span className="guided-field-label">Original Form 1098-T PDF</span>
                  <select className="guided-input" value={draft.tuitionCopyDocumentId ?? ""} onChange={event => edit({
                    tuitionCopyDocumentId: event.target.value || undefined, tuitionPrintedBox5: undefined, tuitionBox5Remainder: undefined,
                  })}>
                    <option value="">My original is outside this workspace</option>
                    {draft.tuitionCopyDocumentId && !tuitionOriginals.some(document => document.id === draft.tuitionCopyDocumentId) &&
                      <option value={draft.tuitionCopyDocumentId}>Previously selected original is unavailable</option>}
                    {tuitionOriginals.map(document => <option key={document.id} value={document.id}>{document.name}</option>)}
                  </select>
                </label>}
                {draft.tuitionCopyDocumentId && <TextFact label="Gross scholarships or grants printed on Form 1098-T Box 5"
                  value={draft.tuitionPrintedBox5 ?? ""} onChange={tuitionPrintedBox5 => edit({ tuitionPrintedBox5, tuitionBox5Remainder: undefined })} />}
                {draft.tuitionCopyDocumentId && jointTuitionNeedsBox5Remainder(draft) && <fieldset>
                  <legend>Box 5 aid outside this credit</legend>
                  <TextFact label="Tax-free Box 5 aid used for other qualified expenses" value={draft.tuitionBox5Remainder?.amount ?? ""}
                    onChange={amount => edit({ tuitionBox5Remainder: { amount, sourceReference: draft.tuitionBox5Remainder?.sourceReference } })} />
                  <TextFact label="Reference for the grant terms and other paid expenses" value={draft.tuitionBox5Remainder?.sourceReference ?? ""}
                    onChange={sourceReference => edit({ tuitionBox5Remainder: { amount: draft.tuitionBox5Remainder?.amount, sourceReference } })} />
                  <p className="guided-hint" id="joint-tuition-box5-qualified-use">Check the grant terms and paid receipts for required tuition, fees, or course materials outside this credit. Exclude room and board, future payments, expenses counted elsewhere, and aid that required services.</p>
                  <BooleanFact label="Did the grant terms and your paid receipts confirm that the remaining Box 5 aid was tax-free?"
                    describedBy="joint-tuition-box5-qualified-use" value={draft.tuitionBox5Remainder?.qualifyingUseConfirmed}
                    onChange={qualifyingUseConfirmed => edit({ tuitionBox5Remainder: { ...draft.tuitionBox5Remainder, qualifyingUseConfirmed } })} />
                  <BooleanFact label="Did any Box 5 aid have to be reported as taxable income?" value={draft.tuitionBox5Remainder?.taxableAid}
                    onChange={taxableAid => edit({ tuitionBox5Remainder: { ...draft.tuitionBox5Remainder, taxableAid } })} />
                </fieldset>}
              </>}</> : two && hasGuidedBankInterestPaperFacts(state) ? <>
              <BooleanFact label="I checked both original W-2s from different employers. These W-2s and one domestic bank Form 1099-INT are my only income. I have no dependents, adjustments, credits, additional taxes or other federal payments."
                value={draft.twoEmployersConfirmed} onChange={twoEmployersConfirmed => edit({ twoEmployersConfirmed })} />
              {bankSelection}
              <TextFact label="Reference for your original bank Form 1099-INT" value={draft.bankStatementReference ?? ""}
                onChange={bankStatementReference => edit({ bankStatementReference, bankInterestReturnConfirmed: null })} />
              <BooleanFact label="I checked the bank statement recipient, payer and taxable interest in Box 1. All other boxes are empty or zero."
                value={draft.bankInterestReturnConfirmed} onChange={bankInterestReturnConfirmed => edit({ bankInterestReturnConfirmed })} />
              <BooleanFact label="I have no other Schedule B filing reason, including nominee interest, bond adjustments, a foreign account or signature authority, or foreign trust activity."
                value={draft.noScheduleBTriggersConfirmed} onChange={noScheduleBTriggersConfirmed => edit({ noScheduleBTriggersConfirmed })} />
            </> : two ? <BooleanFact label="I checked both original W-2s from different employers. They are my only income. I have no dependents, adjustments, credits, additional taxes or other federal payments."
              value={draft.twoEmployersConfirmed ?? null} onChange={twoEmployersConfirmed => edit({ twoEmployersConfirmed })} />
              : hasGuidedEmployerPension(state) ? <OrdinaryEmployerPensionFields state={state} cacheId={cache} value={draft.pension}
                localCopyVerified={pensionProof ? estimateOriginalReady === true : undefined}
                onLocalCopySelected={file => void replacePensionCopyB(file)} onChange={pension => edit({pension})} />
              : hasGuidedHomeowner(state) ? <>
                {canSelectHomeowner && <>
                  <p>Use the Form 1098 you keep separately, or upload it in Your Documents and confirm the year printed on it.</p>
                  <label className="guided-field"><span className="guided-field-label">Original Form 1098 PDF</span>
                    <select className="guided-input" value={draft.homeownerCopyDocumentId ?? ""} onChange={event =>
                      edit({ homeownerCopyDocumentId: event.target.value || undefined })}>
                      <option value="">My original is outside this workspace</option>
                      {draft.homeownerCopyDocumentId && !homeownerOriginals.some(doc => doc.id === draft.homeownerCopyDocumentId) &&
                        <option value={draft.homeownerCopyDocumentId}>Saved original unavailable</option>}
                      {homeownerOriginals.map(doc => <option value={doc.id} key={doc.id}>{doc.name}</option>)}
                    </select>
                  </label>
                </>}
                <OrdinaryHomeownerFields year={state.taxYear ?? null} value={draft.homeowner} onChange={homeowner => edit({ homeowner })} />
              </>
              : hasGuidedOrdinaryCashGift(state) ? <OrdinaryCashGiftFields value={draft.cashGift}
                acknowledgmentRequired={state.taxYear === 2026 && parseGuidedDisplayAmount(state.sectionData.deductions?.donationEntries?.[0]?.amount).gte(250)}
                onChange={cashGift => edit({ cashGift })} />
              : retirement ? <>
                {ssaPaperDocuments(workspace, null).length > 0 && <p>Open the SSA-1099 in Your Documents and confirm the printed year before selecting it here.</p>}
                <label className="guided-field"><span className="guided-field-label">Original SSA-1099 PDF</span>
                  <select className="guided-input" value={draft.ssaCopyDocumentId??""} onChange={e=>edit({ssaCopyDocumentId:e.target.value||undefined,ssaAttachment:undefined})}>
                    <option value="">My original is outside this workspace</option>
                    {ssaPaperDocuments(workspace,state.taxYear).map(doc=><option key={doc.id} value={doc.id}>{doc.name}</option>)}
                  </select></label>
                <TextFact label="Beneficiary SSN on your original SSA-1099" value={draft.socialSecurity?.recipientSsn ?? ""}
                  onChange={recipientSsn=>edit({socialSecurity:{...draft.socialSecurity,recipientSsn}})} />
                <TextFact label="Medicare premiums included in SSA-1099 Box 3" value={draft.socialSecurity?.medicarePremiums ?? ""}
                  onChange={medicarePremiums=>edit({socialSecurity:{...draft.socialSecurity,medicarePremiums}})} />
                <BooleanFact label="I checked my own current-year Social Security retirement benefits and premiums against the original SSA-1099. I did not use my bank deposits as Box 5."
                  value={draft.socialSecurity?.retirementOnlyConfirmed} onChange={retirementOnlyConfirmed=>edit({socialSecurity:{...draft.socialSecurity,retirementOnlyConfirmed}})} />
                <BooleanFact label="My only income is this W-2 and my own retirement benefits. I use the standard deduction and have no disability, survivor, foreign, lump-sum or other benefits, dependents, other deductions, credits, additional taxes or payments except my withholding and any age-based deductions."
                  value={draft.socialSecurity?.noOtherItemsConfirmed} onChange={noOtherItemsConfirmed=>edit({socialSecurity:{...draft.socialSecurity,noOtherItemsConfirmed}})} />
              </>              : hasGuidedUnemploymentPaperFacts(state) ? <>
                {governmentPaperDocuments(workspace, null).length > 0 && <p>Confirm the printed calendar year in Your Documents to select your original Form 1099-G.</p>}
                <label className="guided-field"><span className="guided-field-label">Original Form 1099-G Copy B PDF</span>
                  <select className="guided-input" value={draft.governmentCopyDocumentId ?? ""} onChange={e => edit({
                    governmentCopyDocumentId: e.target.value || undefined, governmentAttachment: undefined, governmentReturnConfirmed: null,
                  })}>
                    <option value="">My original is outside this workspace</option>
                    {governmentPaperDocuments(workspace, state.taxYear).map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
                  </select>
                </label>
                <BooleanFact
                label="I checked my government Form 1099-G against the payer, recipient, benefits and withholding in Government Payments. This W-2 and those benefits are my only income. I have no dependents, adjustments, credits, additional taxes or other federal payments."
                value={draft.governmentReturnConfirmed ?? null} onChange={governmentReturnConfirmed => edit({ governmentReturnConfirmed })} /></>
              : hasGuidedCoveredStockSale(state) ? <>
                {experimentalEstimate && <>
                  {coveredStockSaleOriginalDocuments(workspace, null).length > 0 &&
                    <p>Confirm the original Form 1099-B’s printed calendar year in Your Documents.</p>}
                  <label className="guided-field">
                    <span className="guided-field-label">Original Form 1099-B Copy B PDF</span>
                    <select className="guided-input" value={draft.coveredStockSaleCopyDocumentId ?? ""} onChange={e => edit({
                      coveredStockSaleCopyDocumentId: e.target.value || undefined, coveredStockSaleAttachment: undefined,
                    })} aria-describedby="covered-stock-sale-original-help">
                      <option value="">My original is outside this workspace</option>
                      {coveredStockSaleOriginalDocuments(workspace).map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
                    </select>
                    <span id="covered-stock-sale-original-help" className="guided-hint">
                      Use a standalone printed 2026 Copy B for one covered lot, with readable amounts and X marks. Keep other layouts outside the workspace and enter the reviewed facts here.
                    </span>
                  </label>
                </>}
                <CoveredStockSalePaperFields isLoss={hasGuidedStockLoss(state)} value={draft.coveredStockSale} onChange={coveredStockSale => edit({ coveredStockSale })} />
              </>
              : hasGuidedQualifiedDividendPaperFacts(state) ? <>
              {dividendFields}
              {hasFundGain && <>
                <TextFact label="Reference for your capital gain and loss records" value={exception?.capitalRecordsReference ?? ""}
                  onChange={capitalRecordsReference => edit({capitalDistributionException:{...exception,capitalRecordsReference}})} />
                <TextFact label="Last four digits of the recipient TIN on the fund statement" value={exception?.statementRecipientLastFour ?? ""}
                  onChange={statementRecipientLastFour => edit({capitalDistributionException:{...exception,statementRecipientLastFour}})} />
                <BooleanFact label="My only capital gain was the Box 2a distribution from this U.S. fund. I checked that Boxes 2b, 2c and 2d have no amounts."
                  value={exception?.onlyGainFromThisDomesticFundConfirmed} onChange={onlyGainFromThisDomesticFundConfirmed => edit({capitalDistributionException:{...exception,onlyGainFromThisDomesticFundConfirmed}})} />
                <BooleanFact label="I checked my capital records and prior return. I have no capital losses this year and no capital loss carryover."
                  value={exception?.noCapitalLossOrCarryoverConfirmed} onChange={noCapitalLossOrCarryoverConfirmed => edit({capitalDistributionException:{...exception,noCapitalLossOrCarryoverConfirmed}})} />
                <BooleanFact label="I am not deferring any capital gain through a qualified opportunity fund."
                  value={exception?.noQofDeferralConfirmed} onChange={noQofDeferralConfirmed => edit({capitalDistributionException:{...exception,noQofDeferralConfirmed}})} />
              </>}
              {combinedInvestments ? <>
                {combinedStatementSelection && bankSelection}
                <TextFact label={twoBanks ? statementLabel(0) : "Reference for your original bank Form 1099-INT"} value={draft.bankStatementReference ?? ""}
                  onChange={bankStatementReference => edit({bankStatementReference, combinedInvestmentReturnConfirmed:null, combinedFundBankRecipientLastFour:undefined})} />
                {(hasFundGain || bankWithholding) && <TextFact label="Last four digits of the recipient TIN on the bank statement" value={draft.combinedFundBankRecipientLastFour ?? ""}
                  onChange={combinedFundBankRecipientLastFour => edit({combinedFundBankRecipientLastFour,combinedInvestmentReturnConfirmed:null})}/>}
                <BooleanFact label={hasFundGain
                  ? "I matched my name, account, payer and amounts on both original statements. My only income is this W-2, domestic savings interest in Box 1, and domestic fund income in Boxes 1a, 1b or 2a. I have no other statement income, sales, dependents, adjustments, credits, additional taxes or other payments."
                  : "I matched the recipient, payer and amounts on both original statements to my records. My only income is this W-2, domestic bank interest in Box 1 of Form 1099-INT and domestic dividends in Boxes 1a and 1b of Form 1099-DIV. I checked Box 4 withholding on each statement. All other statement amounts are zero or blank. I had no sales, dependents, adjustments, credits, additional taxes or other payments."}
                  value={draft.combinedInvestmentReturnConfirmed ?? null} onChange={combinedInvestmentReturnConfirmed => edit({
                    combinedInvestmentReturnConfirmed,
                    ...(bankEntries.length === 1 ? { secondBankStatementReference: undefined, twoBankStatementsConfirmed: undefined } : {}),
                  })} />
                <BooleanFact label="I have no seller-financed mortgage interest, accrued bond interest, original issue discount adjustment, bond premium adjustment, savings bond exclusion, nominee income, foreign account or signature authority, or foreign trust activity."
                  value={draft.noScheduleBTriggersConfirmed ?? null} onChange={noScheduleBTriggersConfirmed => edit({noScheduleBTriggersConfirmed})} />
              </> : hasFundGain ? <BooleanFact label="I matched the fund statement to my name, account and taxpayer ID. Only Boxes 1a, 1b or 2a have income. This fund and my W-2 are my only income. I have no nominee income, foreign accounts or signature authority, foreign trusts, dependents, adjustments, credits, additional taxes or other payments."
                  value={draft.dividendReturnConfirmed} onChange={dividendReturnConfirmed => edit({dividendReturnConfirmed})} /> : <BooleanFact label={hasQualifiedDividend
                ? "I checked my only Form 1099-DIV. Boxes 1a and 1b show all my dividend income. I checked any withholding in box 4. This dividend and my W-2 are my only income. I have no nominee income, foreign accounts, signature authority, foreign trusts, dependents, adjustments, credits, additional taxes or other payments."
                : "I checked my only Form 1099-DIV. Box 1a is my domestic ordinary dividend. Box 1b is zero. I checked any withholding in box 4. All other amounts are zero or blank. I had no sales. This dividend and my W-2 are my only income. I have no nominee income, foreign accounts, signature authority, foreign trusts, dependents, adjustments, credits, additional taxes or other payments."}
                value={draft.dividendReturnConfirmed ?? null} onChange={dividendReturnConfirmed => edit({dividendReturnConfirmed})} />}
            </> : hasGuidedBankInterestPaperFacts(state) ? <>
              {!hasTreasuryInterest && !hasCdPenalty && !twoBanks && bankSelection}
              {sameBank && <p className="guided-hint">In Interest income, enter the last four printed account digits in each Form 1099-INT card. Confirm that the statements cover different accounts.</p>}
              <p className="guided-hint">For more than $1,500 of taxable interest, answer both annual questions under Foreign accounts and trusts (Schedule B) on this review screen.</p>
              <TextFact label={twoBanks ? statementLabel(0) : "Reference for your original bank Form 1099-INT"} value={draft.bankStatementReference ?? ""}
                onChange={bankStatementReference => edit({ bankStatementReference, bankInterestReturnConfirmed: null, twoBankStatementsConfirmed: null })} />
              {twoBanks && <TextFact label={statementLabel(1)}
                value={draft.secondBankStatementReference ?? ""} onChange={secondBankStatementReference =>
                  edit({secondBankStatementReference, twoBankStatementsConfirmed: null})} />}
              {hasTreasuryInterest && <>
                <TextFact label="Last four digits of the recipient TIN on the Form 1099-INT with Box 3 interest"
                  value={treasury?.recipientTinLastFour ?? ""} onChange={recipientTinLastFour =>
                    edit({treasuryInterest:{...treasury,recipientTinLastFour}, bankInterestReturnConfirmed:null})} />
                <TextFact label="Reference for the records you checked for prior reporting of Box 3 interest"
                  value={treasury?.reportingHistoryReference ?? ""} onChange={reportingHistoryReference =>
                    edit({treasuryInterest:{...treasury,reportingHistoryReference}, bankInterestReturnConfirmed:null})} />
                <BooleanFact label="I checked my records. None of this Box 3 interest was reported on an earlier return."
                  value={treasury?.noPreviouslyReportedInterest} onChange={noPreviouslyReportedInterest =>
                    edit({treasuryInterest:{...treasury,noPreviouslyReportedInterest}, bankInterestReturnConfirmed:null})} />
                <BooleanFact label="The entire Box 3 amount is taxable to me this year. I am not claiming an education savings bond exclusion."
                  value={treasury?.entireBox3TaxableThisYear} onChange={entireBox3TaxableThisYear =>
                    edit({treasuryInterest:{...treasury,entireBox3TaxableThisYear}, bankInterestReturnConfirmed:null})} />
              </>}
              {hasCdPenalty && <>
                <TextFact label="Last four digits of the recipient TIN on the Form 1099-INT with the Box 2 penalty"
                  value={cd?.recipientTinLastFour ?? ""} onChange={recipientTinLastFour =>
                    edit({cdPenalty:{...cd, recipientTinLastFour}, bankInterestReturnConfirmed:null})} />
                <BooleanFact label="My bank charged the Box 2 penalty for withdrawing money early from my certificate of deposit."
                  value={cd?.bankTimeDepositConfirmed} onChange={bankTimeDepositConfirmed =>
                    edit({cdPenalty:{...cd, bankTimeDepositConfirmed}, bankInterestReturnConfirmed:null})} />
              </>}
              {bankWithholding && <TextFact label="Last four digits of the recipient TIN on the Form 1099-INT showing Box 4 withholding"
                value={draft.bankWithholdingRecipientLastFour ?? ""}
                onChange={bankWithholdingRecipientLastFour => edit({bankWithholdingRecipientLastFour, bankInterestReturnConfirmed: null})} />}
              <BooleanFact label={twoBanks
                ? "I matched both domestic Forms 1099-INT to my name, taxpayer ID and accounts. Only Box 1 has income. These statements and my W-2 are my only income. I have no dependents, adjustments, credits, additional taxes or other federal payments."
                : bankWithholding
                ? "I matched my Form 1099-INT recipient, gross interest in Box 1 and federal tax withheld in Box 4. All other amount boxes are empty or zero. My only income is my W-2 wages and this interest. I have no dependents, adjustments, credits, additional taxes or other federal payments."
                : hasCdPenalty
                ? "I checked my Form 1099-INT. Box 1 shows the gross interest and Box 2 shows my only adjustment. All other boxes are empty or zero. This interest and my W-2 are my only income. I have no dependents, credits, additional taxes or other federal payments."
                : hasTreasuryInterest
                ? "I checked Boxes 1 and 3 on my Form 1099-INT. All other boxes are empty or zero. My only income is these amounts and my W-2 wages. I have no dependents, adjustments, credits, additional taxes or other federal payments."
                : "I checked my domestic bank statement. Box 1 is my only interest, all other boxes are empty or zero, and this W-2 and bank interest are my only income. I have no dependents, adjustments, credits, additional taxes or other federal payments."}
                value={twoBanks ? draft.twoBankStatementsConfirmed : draft.bankInterestReturnConfirmed} onChange={answer => edit(twoBanks ? {twoBankStatementsConfirmed: answer} : {bankInterestReturnConfirmed: answer, twoBankStatementsConfirmed: null, secondBankStatementReference: ""})} />
              <BooleanFact label="I have no seller-financed mortgage interest, accrued bond interest, original issue discount adjustment, bond premium adjustment, savings bond exclusion, nominee income, foreign account or signature authority, or foreign trust activity."
                value={draft.noScheduleBTriggersConfirmed ?? null} onChange={noScheduleBTriggersConfirmed => edit({ noScheduleBTriggersConfirmed })} />
            </> : hasGuidedSideBusinessPaperFacts(state) ? <OrdinarySideBusinessFields value={draft.sideBusiness ?? {}} onChange={sideBusiness=>edit({sideBusiness})}/> : hasGuidedEmployerHsa(state) ? <OrdinaryHsaDepositFields contributionsMade={state.sectionData.adjustments?.hsaAccounts?.[0]?.contributionsMade} draft={draft} edit={edit} /> : hasGuidedStudentLoanPaperFacts(state) ? <BooleanFact label="I checked that my name and taxpayer ID match my borrower Form 1098-E and that the loan worksheet matches my records. This W-2 is my only income and withholding. Student loan interest is my only adjustment. I have no dependents, credits, additional taxes or other payments."
              value={draft.studentLoanReturnConfirmed ?? null} onChange={studentLoanReturnConfirmed => edit({ studentLoanReturnConfirmed })} /> : educator ? <>
              <TextFact label="Reference for your educator worksheet and receipts" value={draft.educatorWorksheetReference ?? ""}
                onChange={educatorWorksheetReference => edit({ educatorWorksheetReference, educatorReturnConfirmed: null })} />
              <BooleanFact label="I checked that this W-2 covers my work at the school on my worksheet, and I checked the receipts. My classroom expenses are my only adjustment, and I have no dependents, other income, credits, additional taxes or other federal payments."
                value={draft.educatorReturnConfirmed ?? null} onChange={educatorReturnConfirmed => edit({ educatorReturnConfirmed })} />
            </> : state.sectionData.credits?.premiumTaxCredit ? <fieldset><legend>{state.taxYear === 2026 ? "Original Marketplace statement for the 2026 estimate" : "Original Marketplace statement for the filing copy"}</legend>
              {state.taxYear === 2026 && <p className="guided-hint">{marketplaceOriginals.length === 1
                ? "The browser checks your uploaded Form 1095-A against these answers and all twelve months when you confirm."
                : "Upload your original Form 1095-A in Your Documents or use the statement you keep separately."}</p>}
              {marketplaceProof && (!marketplaceVerified || marketplaceOriginals.length !== 1 || marketplaceOriginals[0].id !== marketplaceProof.documentId) && <p role="status" className="guided-hint">{marketplaceOriginal2026Hold}</p>}
              {([["recipientName","Recipient full name on Form 1095-A"],["recipientSsn","Recipient SSN or last four digits as shown on Form 1095-A"],
                ["enrolleeName","Sole covered individual's full name"],["enrolleeSsn","Sole covered individual's SSN or last four digits as shown"],["policyNumber","Policy number on the original Form 1095-A"],
                ["annualPremium","Annual enrollment premium, line 33 column A"],["annualBenchmark","Annual benchmark premium, line 33 column B"],
                ["annualAdvance","Annual advance credit, line 33 column C"]] as const).map(([key,label]) =>
                <TextFact key={key} label={label} value={draft.marketplacePaper?.[key] ?? ""} onChange={value => edit({marketplacePaper:{...draft.marketplacePaper,[key]:value,confirmed:null}})} />)}
              <BooleanFact label="Do you have a qualifying child for the earned income credit, including a child the other parent claims as a dependent?"
                value={draft.hasQualifyingEicChild ?? null} onChange={hasQualifyingEicChild => edit({ hasQualifyingEicChild })} />
              <BooleanFact label="I checked this original Marketplace policy against my twelve months of coverage. I was its only enrollee all year. My W-2 and this policy are my only federal items."
                value={draft.marketplacePaper?.confirmed ?? null} onChange={confirmed => edit({marketplacePaper:{...draft.marketplacePaper,confirmed}})} />
            </fieldset> : hasGuidedEducationPaper(state) ? <OrdinaryLlcPaperFields degree={hasGuidedAotc(state)} year={state.taxYear} value={draft.tuition} onChange={tuition=>edit({tuition:{...tuition,kind:hasGuidedAotc(state)?"american-opportunity":undefined}})}/> : childlessEic || overtime || senior ? null : saver ? <BooleanFact label="I checked my federal records. My only income and withholding are on this W-2 and my only credit is the retirement savings contributions credit. I have no dependents, adjustments or additional taxes or payments."
              value={draft.noOtherItemsExceptSaverCreditConfirmed} onChange={noOtherItemsExceptSaverCreditConfirmed => edit({ noOtherItemsExceptSaverCreditConfirmed })} />
            : <>{state.sectionData["personal-info"]?.standardDeductionFacts?.primaryBlind && <>
              <label>How did you confirm blindness on the last day of the tax year?
                <select className="guided-input" value={draft.blindnessEvidence ?? ""} onChange={event => {
                  const answer = event.currentTarget.value;
                  edit({ blindnessEvidence: answer === "total" || answer === "statement-kept" ? answer : undefined });
                }}>
                  <option value="">Select an answer</option>
                  <option value="total">I was totally blind</option>
                  <option value="statement-kept">I kept the required certified statement with my records</option>
                </select>
              </label>
              <p className="guided-hint">If a statement is required, keep it in your records. <a href="https://www.irs.gov/publications/p501" target="_blank" rel="noreferrer">IRS blindness requirements</a></p>
            </>}
              <BooleanFact label="Do you have a qualifying child for the earned income credit, including a child the other parent claims as a dependent?"
              value={draft.hasQualifyingEicChild ?? null} onChange={hasQualifyingEicChild => edit({ hasQualifyingEicChild })} />
              <BooleanFact label="I reviewed my federal records and confirm I have no dependents, other income, adjustments, credits, additional taxes or other federal payments."
              value={draft.ordinaryReturnConfirmed} onChange={ordinaryReturnConfirmed => edit({ ordinaryReturnConfirmed })} />
              {state.taxYear && plainWageWithholdingReview && <OrdinaryWithholdingReview year={state.taxYear}
                value={draft.withholdingReview} onChange={withholdingReview => edit({ withholdingReview })} />}
            </>}
          </div>
          {minimumTaxCheck &&
            <OrdinaryMinimumTaxPaperFields value={draft.minimumTax} onChange={minimumTax => edit({ minimumTax })} />}
          {twoRegularPlans ? <TwoTraditional401kPaperFields employers={planEmployers} value={draft.twoTraditional401kPlans}
              onChange={twoTraditional401kPlans => edit({ twoTraditional401kPlans, traditional401k: undefined })} />
            : two && planEmployers.length > 1 ? <p>Both W-2s report retirement contributions. Review both plan records and the combined annual limit before preparing the return.</p>
            : (planEmployers.length > 0 || draft.traditional401k) &&
              <Traditional401kPaperFields employerName={two ? planEmployers[0]?.employerName : undefined}
                value={draft.traditional401k} onChange={traditional401k => edit({ traditional401k, twoTraditional401kPlans: undefined })} />}
          {!twoRegularPlans && draft.twoTraditional401kPlans && <button className="utility-button" type="button"
            onClick={() => edit({ twoTraditional401kPlans: undefined })}>Clear both plan records</button>}
          {dependentStudent && <OrdinaryDependentStudentFields value={draft.dependentStudent} onChange={dependentStudent => edit({ dependentStudent })} />}
          {(senior || draft.seniorEvidence) && <OrdinarySeniorPaperFields retirement={retirement} value={draft.seniorEvidence} onChange={seniorEvidence => edit({ seniorEvidence })} />}
          {(overtime || draft.overtimePayroll) && state.taxYear && <OrdinaryOvertimePaperFields year={state.taxYear} value={draft.overtimePayroll}
            onChange={overtimePayroll => edit({ overtimePayroll })} />}
          {(childlessEic || draft.childlessEic) && state.taxYear && <OrdinaryChildlessEicPaperFields year={state.taxYear} value={draft.childlessEic}
            onChange={childlessEic => edit({ childlessEic })} />}
          {(saver || draft.saverCredit) && state.taxYear && <OrdinarySaverCreditPaperFields year={state.taxYear} value={draft.saverCredit}
            onChange={saverCredit => edit({ saverCredit, noOtherItemsExceptSaverCreditConfirmed: null })} />}
          <p>Check that the original has no payroll items that require additional federal reporting. {experimentalEstimate
            ? "Keep your W-2 Copy B with your records."
            : "If you use a separate paper Copy B, keep it to attach to the signed Form 1040."}</p>
          <button className="utility-button" type="button" onClick={() => { void confirm(draft); }}>
            {pending ? "Checking the originals…" : experimentalEstimate ? "Confirm federal estimate details" : "Confirm federal paper sources"}
          </button>
        </fieldset>
      )}
      {confirmed && <p role="status">{experimentalEstimate ? "Federal estimate details confirmed."
        : "Federal paper sources confirmed. Sign and date the printed return when the paper filing path is available."}</p>}
      {pensionUploadPending && <p role="status">Checking the selected pension Copy B…</p>}
      {!confirmed && draft.confirmation && <p role="status">{!estimateOriginalReady ? estimateOriginalStatus
        : investmentVerification?.missingForm
        ? `Restore the confirmed original ${investmentVerification.missingForm} in this browser or confirm the current statement again.`
        : investmentCheck && !investmentVerification ? "Checking the saved investment originals…"
          : experimentalEstimate ? "Review the saved documents against your current answers before confirming the estimate details."
            : "Review the saved paper sources against the current return before using them."}</p>}
      {error && <p role="alert">{error}</p>}
      <button className="utility-button" type="button" disabled={pending || pensionUploadPending} onClick={() => save(undefined)}>
        {experimentalEstimate ? "Remove federal estimate details" : "Remove federal paper details"}
      </button>
    </section>
  );
}
