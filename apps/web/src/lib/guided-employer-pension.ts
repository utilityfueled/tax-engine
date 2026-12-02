import { PensionEvidence, PensionStatement } from "@/engine/forms/ordinary-employer-pension";
import type { GuidedFlowState } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
export interface GuidedEmployerPension {
  recipientName?: string; recipientTinLast4?: string; sourceReference?: string; firstPaymentDate?: string; lastPaymentDate?: string;
  ownPeriodicEmployerPensionConfirmed?: boolean | null; noAfterTaxInvestmentOrRolloverConfirmed?: boolean | null;
  otherBoxesAndItemsConfirmed?: boolean | null; copyBDelivery?: "separate-paper" | "local-copy-b" | "not-required" | "";
  distributionDate?: string; ownTraditionalIraConfirmed?: boolean | null; zeroBasisAndNoOtherTransactionsConfirmed?: boolean | null;
  copyBSha256?: string;
}
export function hasGuidedEmployerPension(state:GuidedFlowState) {
  const types=state.segmentation.incomeTypes;
  return state.segmentation.filingStatus==="single" && types.length===2 && types.includes("w2-wages") && types.includes("retirement") && !state.segmentation.lifeEvents.length;
}
export function readGuidedEmployerPension(state: GuidedFlowState, proof: GuidedEmployerPension | undefined,
  records: readonly {payer?: string; grossDistribution?: string; taxableAmount?: string; federalWithheld?: string}[] | undefined) {
  const section=state.sectionData["income-retirement"], row=section?.entries[0], canonical=records?.[0];
  if (!row || section?.entries.length!==1 || section.basisSources || !canonical || records?.length!==1 || !row.sourceFactsConfirmed || row.requiresIraConfirmation || row.requiresCodeConfirmation ||
      row.payer.trim()!==canonical.payer || row.taxableAmountConfirmed!==true || row.stateTaxReporting!=="none" || row.localTaxReporting!=="none" ||
      row.additionalWorksheetRequired!==false || row.qualifiedJointSurvivorAnnuity!==false || row.militaryPensionOrSurvivorBenefit!==false ||
      row.eligibleGovernmental457bPlan!==false || row.simplifiedMethod || row.qcdSource || row.beneficiaryRothRollover || row.qualifiedLumpSumReporting ||
      row.code1IraAgeSource || row.code1IraFirstHomeSource || row.code1IraEducationSource || row.code3DisabilitySource ||
      row.directRolloverConfirmed || row.otherRetirementWorksheetRequired || row.governmental457bTransferredTaxableAmount ||
      row.state || row.stateDistribution || row.stateWithheld || row.locality || row.localDistribution || row.localTaxWithheld) {
    throw new Error("Confirm one original fully taxable retirement statement in Retirement Income.");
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
  return {statement,evidence:PensionEvidence.parse(proof)};
}
