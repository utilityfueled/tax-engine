import { PensionEvidence, PensionStatement } from "@/engine/forms/ordinary-employer-pension";
import type { GuidedFlowState } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { pensionCopyBDocumentId } from "./workspace-document-file-cache";
export interface GuidedEmployerPension {
  recipientName?: string; recipientTinLast4?: string; sourceReference?: string; firstPaymentDate?: string; lastPaymentDate?: string;
  ownPeriodicEmployerPensionConfirmed?: boolean | null; noAfterTaxInvestmentOrRolloverConfirmed?: boolean | null;
  otherBoxesAndItemsConfirmed?: boolean | null; copyBDelivery?: "separate-paper" | "local-copy-b" | "not-required" | "";
  distributionDate?: string; ownTraditionalIraConfirmed?: boolean | null; zeroBasisAndNoOtherTransactionsConfirmed?: boolean | null;
  copyBSha256?: string;
  paStatePayerId?: string;
}
export function hasGuidedEmployerPension(state:GuidedFlowState) {
  const types=state.segmentation.incomeTypes;
  return state.segmentation.filingStatus==="single" && types.length===2 && types.includes("w2-wages") && types.includes("retirement") && !state.segmentation.lifeEvents.length;
}

export const pensionCopyBOriginalHold = "Restore the confirmed original Form 1099-R Copy B in this browser or confirm the current statement again.";

export function confirmedPensionEstimateOriginal(state: GuidedFlowState) {
  const draft = state.federalOrdinaryPaperDraft;
  const pension = draft?.pension;
  if (state.taxYear !== 2026 || !draft?.confirmation || !hasGuidedEmployerPension(state) ||
      pension?.copyBDelivery !== "local-copy-b" || !pension.copyBSha256) return undefined;
  return { documentId: pensionCopyBDocumentId(pension.copyBSha256), sha256: pension.copyBSha256 };
}

export function hasPARetireePensionStateBoxes(state: GuidedFlowState) {
  const { filingStatus, incomeTypes, stateCode } = state.segmentation;
  const row = state.sectionData["income-retirement"]?.entries[0];
  return state.taxYear === 2025 && stateCode === "PA" && filingStatus === "single" && incomeTypes.length === 2 &&
    incomeTypes.includes("retirement") && incomeTypes.includes("social-security") && row?.sourceTaxYear === "2025" &&
    row.distributionCode === "7" && row.isIraSepSimple === false && row.stateTaxReporting === "single" &&
    row.state?.trim().toUpperCase() === "PA" && row.localTaxReporting === "none";
}

export function readPARetireePensionStateBoxes(state: GuidedFlowState, proof: GuidedEmployerPension | undefined) {
  if (!hasPARetireePensionStateBoxes(state)) return null;
  const row = state.sectionData["income-retirement"]?.entries[0];
  const withheld = row?.stateWithheld?.trim().replaceAll(",", "") ?? "";
  const distribution = row?.stateDistribution?.trim().replaceAll(",", "") ?? "";
  const payerId = proof?.paStatePayerId?.trim().toUpperCase() ?? "";
  const amount = /^\d{1,12}(?:\.\d{1,2})?$/u;
  if (!amount.test(withheld) || !parseGuidedCurrency(withheld).gt(0) || (distribution && !amount.test(distribution)) ||
      !/^[0-9A-Z-]{1,30}$/u.test(payerId)) return null;
  return { withheld, jurisdictionAndPayer: `PA ${payerId}`, distribution };
}

export function readGuidedEmployerPension(state: GuidedFlowState, proof: GuidedEmployerPension | undefined,
  records: readonly {payer?: string; grossDistribution?: string; taxableAmount?: string; federalWithheld?: string;
    state?: string; stateWithheld?: string; stateDistribution?: string}[] | undefined) {
  const section=state.sectionData["income-retirement"], row=section?.entries[0], canonical=records?.[0];
  const paStateBoxes = readPARetireePensionStateBoxes(state, proof);
  if (!row || section?.entries.length!==1 || section.basisSources || !canonical || records?.length!==1 || !row.sourceFactsConfirmed || row.requiresIraConfirmation || row.requiresCodeConfirmation ||
      row.payer.trim()!==canonical.payer || row.taxableAmountConfirmed!==true || row.localTaxReporting!=="none" ||
      row.additionalWorksheetRequired!==false || row.qualifiedJointSurvivorAnnuity!==false || row.militaryPensionOrSurvivorBenefit!==false ||
      row.eligibleGovernmental457bPlan!==false || row.simplifiedMethod || row.qcdSource || row.beneficiaryRothRollover || row.qualifiedLumpSumReporting ||
      row.code1IraAgeSource || row.code1IraFirstHomeSource || row.code1IraEducationSource || row.code3DisabilitySource ||
      row.directRolloverConfirmed || row.otherRetirementWorksheetRequired || row.governmental457bTransferredTaxableAmount ||
      row.locality || row.localDistribution || row.localTaxWithheld ||
      (!paStateBoxes && (row.stateTaxReporting!=="none" || row.state || row.stateDistribution || row.stateWithheld))) {
    throw new Error("Confirm one original fully taxable retirement statement in Retirement Income.");
  }
  if (paStateBoxes && (canonical.state !== "PA" || canonical.stateWithheld === undefined ||
      !parseGuidedCurrency(paStateBoxes.withheld).eq(canonical.stateWithheld) ||
      (paStateBoxes.distribution === "" ? canonical.stateDistribution !== undefined :
        canonical.stateDistribution === undefined || !parseGuidedCurrency(paStateBoxes.distribution).eq(canonical.stateDistribution)))) {
    throw new Error("Reconcile the Pennsylvania boxes against the confirmed retirement statement.");
  }
  const money = (value: string | undefined) => value?.trim() ? value.replaceAll(",","") : undefined;
  const statement=PensionStatement.parse({ taxYear:Number(row.sourceTaxYear), payer:row.payer, payerTin:row.payerTin, accountReference:row.accountReference,
    accountHolder:row.accountHolder, distributionCode:row.distributionCode, iraSepSimple:row.isIraSepSimple, taxableAmountNotDetermined:row.taxableAmountNotDetermined,
    ...(row.isIraSepSimple === true ? {iraBasisConfirmedZero:row.iraBasisConfirmedZero} : {}),
    grossDistribution:money(row.grossDistribution), taxableAmount:money(row.taxableAmount), federalWithheld:money(row.federalWithheld),
    employeeContributions:money(row.employeeContributions), capitalGainIncluded:money(row.capitalGainIncluded), netUnrealizedAppreciation:money(row.netUnrealizedAppreciation),
    otherSourceAmount:money(row.otherSourceAmount), inPlanRothRolloverAmount:money(row.inPlanRothRolloverAmount),
    trumpAccount:row.trumpAccount??undefined, excessContributionEarnings:money(row.excessContributionEarnings) });
  for(const key of ["grossDistribution","taxableAmount","federalWithheld"] as const)
    if (!canonical[key] || !parseGuidedCurrency(statement[key]).eq(canonical[key]!)) throw new Error("Reconcile the original Form 1099-R and the confirmed retirement amounts.");
  const { paStatePayerId: _paStatePayerId, ...evidence } = proof ?? {};
  return {statement,evidence:PensionEvidence.parse(evidence)};
}
