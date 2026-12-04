import {buildGuidedGoodwill} from "./guided-goodwill-amortization";
import { buildGuidedReitPtpLossSource } from "./guided-reit-ptp-loss";
import { buildGuidedDirectReitDividend } from "./guided-direct-reit-dividend";
import { buildGuidedDirectQualifiedDividend } from "./guided-direct-qualified-dividend";
import { buildGuidedCodPrincipalResidence, codPrincipalResidenceFactErrors } from './guided-cod-principal-residence';
import { buildInterestInputs } from './guided-interest-originals';
export { buildInterestInputs } from './guided-interest-originals';
import { buildGuidedForeignTaxK3Sources } from './guided-foreign-tax-k3';
import {captureGuidedRRTA,bindGuidedRRTA,rrtaParentValues,type GuidedRRTADraft} from './guided-rrta-payroll-sources';
import {buildTipIncomeSourceOriginals} from './guided-tip-income-facts';
import {buildGuidedPassengerForm,bindGuidedPassengerInput,type GuidedPassengerDraft} from './guided-passenger-sources';
import {buildGuidedMacrsAssets} from "./guided-macrs-assets";
import {reconcileGuidedRetirementWithholding}from "./guided-retirement-withholding-reconciliation";
import { TaxYearInputSchema, W2Schema, type Form1099Misc, type Form1099Nec } from "@/models/inputs";
import { reconcileForm8919NecSources } from "@/engine/forms/form-8919-nec-sources";
import { assertW2StateLocalSources, type W2StateLocalSourceContext } from "@/engine/forms/w2-state-local";
import {calculateScheduleCSourceFacts} from "../../../../src/engine/schedules/schedule-c-source-facts.js";
import { calculateScheduleC } from '@/engine/schedules/schedule-c';
import { buildGuidedScheduleCForm6198 } from './guided-schedule-c-form-6198';
import {buildNecInputs} from './guided-business-facts';
import { buildGuidedCardTipSource } from "./guided-card-tip-source";
import { buildGuidedPersonalEvCharger } from "./guided-personal-ev-charger";
export {buildNecInputs} from './guided-business-facts';
import { buildGuidedCurrentMtcOriginals } from './guided-current-minimum-tax-credit';
import type { z } from "zod";
import { buildGuidedCryptoDonations, cryptoDonationFactErrors } from './guided-crypto-donations';
import { buildGuidedRoyaltySources, royaltySourceFactErrors } from "./guided-royalty-sources";
import { buildGuidedQofFacts, guidedQofDiscovery } from "./guided-qof-facts";
import { buildGuidedScheduleDInputs } from "./guided-schedule-d-sources";
import { buildGuidedQsbsSources } from "./guided-qsbs-sources";
import { buildGuidedInvestmentInterestInputs, investmentInterestFactErrors } from "./guided-investment-interest";
import { buildBrokerageWithholdingSource } from "./guided-brokerage-withholding";
import { buildForeignIncomeInput, foreignIncomeFactErrors } from "./guided-foreign-income";
import { buildMovingExpenses } from './guided-moving-expenses';
import { buildGuidedNetOperatingLoss, netOperatingLossFactErrors } from "./guided-net-operating-loss";
import { buildCurrentLossOrigin, currentLossOriginFactErrors } from "./guided-current-loss-origin";
import { k1LossSourceFactErrors } from "./guided-k1-qbi-sources";
import { buildGuidedForm6198PartII } from "./guided-form-6198-part-ii";
import { buildGuidedK1CharitableSources, k1CharitableSourceFactErrors } from "./guided-k1-charitable-sources";
import { buildGuidedCodNol, codNolFactErrors } from "./guided-cod-nol";
import { buildGuidedCharitableCarryover, charitableCarryoverFactErrors } from "./guided-charitable-carryover";
import { buildEstimatedTaxFacts, estimatedTaxFactErrors } from "./guided-estimated-tax-facts";
import { buildEstimatedInvestmentAmtCapitalGains } from "./guided-estimated-investment-election";
import { buildMinimumTaxCreditInput, minimumTaxCreditFactErrors } from "./guided-minimum-tax-credit";
import { buildGuidedForeignTaxElection, guidedForeignTaxFactErrors } from "./guided-foreign-tax-election";
import { foreignCreditKnownFacts } from './guided-foreign-tax-direct-credit';
import { buildGuidedPrivateActivityFacts } from "./guided-private-activity-facts";
import { buildPremiumTaxCreditInputs, premiumTaxCreditFactErrors } from "./guided-premium-tax-credit-facts";
import { buildGuidedChildElections } from "./guided-child-election-facts";
import { buildSchedule1AInput, schedule1AFactErrors } from "./guided-schedule-1-a-facts";
import { actualCompensationSourceYear } from "./guided-compensation-reporting";
import { buildTipIncomeInputs, tipIncomeFactErrors } from "./guided-tip-income-facts";
import { buildGuidedForm8919ReasonA } from "./guided-form-8919-reason-a";
import { buildGuidedRenterHomeOffice } from "./guided-form-8829-renter";
import { buildGuidedOwnedHomeOffice } from "./guided-form-8829-owned-home";
import { buildGuidedSaversCredit, guidedSaversCreditContext } from "./guided-savers-credit";
import { buildHealthInsuranceInput, healthInsuranceSourceErrors } from "./guided-health-insurance-facts";
import { buildHsaInputs, hsaFactErrors } from "./guided-hsa-facts";
import { buildEducatorSources, educatorFactErrors, educatorBondFactErrors } from "./guided-educator-facts";
import { buildStudentLoanInputs, studentLoanFactErrors, studentLoanEducationSources, type StudentLoanEducationSources } from "./guided-student-loan-facts";
import { buildGuidedMortgageInputs } from "./guided-mortgage-worksheet";
import { buildStandardDeductionFacts } from "./guided-standard-deduction-facts";
import { buildActualEducationInput, requiresLlcYearReview } from "./guided-education-facts";
import { buildGuidedEducationRecapture } from "./guided-education-recapture";
import { combineGivenNameWithMiddleInitial } from "./guided-taxpayer-identity";
import { buildEducationDistributionInputs, educationDistributionFactErrors, guidedEducationDistributionContext } from "./guided-education-distributions";
import { buildSavingsBondInputs, savingsBondFactErrors } from "./guided-savings-bond-facts";
/**
 * Bridge between guided interview section data and the tax engine.
 *
 * Converts GuidedFlowState → TaxYearInput. Pure functions — no React, no side
 * effects.  The heavy preview computation (which pulls in the full tax engine
 * + decimal.js) lives in guided-preview-compute.ts so it can be loaded
 * on-demand via dynamic import without bloating the initial client bundle.
 */

import Decimal from "decimal.js";
import { ordinarySourcePrecision } from "@/engine/state/pa-ordinary-source-precision";
import { sumSourceMoneyValues } from "@/utils/sum-source-money";
import { buildGuidedNiitSources, guidedNiitFactErrors } from "./guided-niit-facts";
import { parseGuidedCurrency, hasGuidedCurrency, formatGuidedDollars, sumGuidedDisplayAmounts } from "./guided-currency";
import { childCreditExclusionValues, dependentFactErrors, hasSurvivingSpouseLiveBirthRecord, personalFactErrors } from "./guided-taxpayer-facts";
import { allowsBlankEicChildIdentifier, type EicSeparatedSpouseData } from "./guided-eic-separated-spouse";
import { buildGuidedEicClaimantEligibility } from "./guided-eic-eligibility";
import { allowsBlankForm8862ChildIdentifier, type Form8862Data } from "./guided-form-8862";
import { buildVehicleCreditInput, commercialVehicleOriginalFactError } from "./guided-vehicle-facts";
import { guidedCommercialScheduleCContext } from "./guided-commercial-vehicle-schedule-c";
import { reviewCommercialVehicleWorkpaper } from "./guided-commercial-vehicle-workpaper";
import { buildAdoptionInput, adoptionFactErrors } from "./guided-adoption-facts";
import { allPaymentFacts, assertKnownFacts, currentLocalCivilDate, deductionAmountYearErrors, deductionFactErrors, educationFactErrors, federalPaymentReceiptFacts, guidedDonationValue, hasEnteredAmount, paymentFactErrors, readGuidedTangiblePropertyUse, retirementFactErrors } from "./guided-required-facts";
import { buildGuidedMedicalMileage } from "./guided-medical-mileage";
import { buildGuidedMedicalReceipt } from "./guided-medical-receipt";
import { nonitemizedElectionFactErrors } from "./guided-nonitemized-election";
import { adjustmentFactErrors, householdFactErrors, isDeductibleAlimony, isScheduleH2026CaliforniaPeriod } from "./guided-adjustment-facts";
import { confirmedStateEstimatedPaymentYear, statePaymentFactErrors, sumAdditionalStateWithholding, usesDedicatedStatePaymentReceipts } from "./guided-state-facts";
import {buildGuidedZeroIncomeMiscSources} from './guided-zero-income-misc-sources';
import {reconcileGuidedZeroIncomeMiscOriginalClaims} from './guided-zero-income-misc-withholding-reconciliation';
import { buildCareBenefitsInput, careBenefitsFactErrors, guidedCareBenefitSources, guidedCareProviderPaperIdentity, type CareBenefitSource } from "./guided-dependent-care-benefits";
import { careFactErrors, isGuidedMfsPriorYearCareCandidate, showsGuidedCareSurvivingSpouseChoice, supportsGuidedCarePartIILivingApart } from "./guided-credit-facts";
import { buildActualEnergyInput, energyFactErrors } from "./guided-energy-facts";
import { combatPayElectionErrors, isStartedW2, w2FactErrors } from "./guided-w2-facts";
import { businessFactErrors, hasBusinessSourceData, isStartedNec, sumKnownBusinessAmounts, type BusinessSourceData } from "./guided-business-facts";
import { readGuidedBusinessMileage } from "./guided-business-mileage";
import { readGuidedProfessionalWagering } from "./guided-professional-wagering";
import { isStartedRental, rentalFactErrors, rentalExpenseFields } from "./guided-rental-facts";
import { buildGuidedRentalUseAllocation } from "./guided-rental-use-allocation";
import { buildGuidedRentalCarryovers } from "./guided-rental-carry-sources";
import { paRentalAmountFields } from "./guided-pa-rental-facts";
import { bindGuidedRefundRecoveryInput, captureGuidedRefundRecoveryOriginals } from "./guided-tax-refund-recoveries";
import { isStartedUnemployment, unemploymentEntries, unemploymentFactErrors, governmentSourceTotal } from "./guided-unemployment-facts";
import { buildGuidedTaxRefund } from "./guided-tax-refund";
import { buildGovernmentPaymentSourceRecords } from "./guided-government-payment-inputs";
import { buildGuidedCashFarm, buildGuidedCashFarmBenefitOriginals } from "./guided-cash-farm-box7";
import { nonW2TaxAllocationErrors } from "./guided-salt-facts";
import { guidedSocialSecurityFactContext, socialSecurityEntries, isStartedSocialSecurity, socialSecurityFactErrors, socialSecuritySourceTotal, type SocialSecurityFactContext } from "./guided-social-security-facts";
import { buildGuidedFirstHomeSource } from "./guided-retirement-first-home";
import { buildGuidedIraEducationSource, guidedIraEducationOwnerFingerprint } from "./guided-retirement-education";
import { guidedCode1IraAgeFacts, guidedCode1IraEducationOriginal, guidedCode1IraOriginal, guidedDatedRetirementOwnerBirthDate, isStartedRetirement } from "./guided-retirement-facts";
import { buildGuidedDisabilityPensionSource, guidedDisabilityPensionOriginal } from "./guided-retirement-disability";
import { retirementSourceInput } from "./guided-retirement-source-inputs";
import { buildGuidedIraBasisSources, type GuidedIraBasisContext } from "./guided-ira-basis";
import { investmentFactErrors, isStartedInvestment, type InvestmentData, type InvestmentSourceData } from "./guided-investment-facts";
import { buildOidInputs, buildPaOidSources, isStartedOid, oidFactErrors } from "./guided-oid-facts";
import { buildDigitalAssetInputs, digitalAssetFactErrors, isStartedDigitalAsset } from "./guided-digital-asset-facts";
import { buildGuidedScheduleBPartThree } from "./guided-schedule-b-part-three";

import type {
  AdjustmentData,
  BrokerageEntryData,
  CreditsData,
  DeductionData,
  DependentEntryData,
  DividendEntryData,
  FilingStatus,
  GuidedFlowState,
  NecEntryData,
  OtherTaxesData,
  PaymentData,
  PersonalInfoData,
  RentalPropertyEntryData,
  RetirementEntryData,
  ScheduleCExpenseData,
  SocialSecurityData,
  StateReturnData,
  UnemploymentData,
  W2SuggestedField,
  W2EntryData,
} from "./guided-interview-flow";

// ── Filing-status mapping ───────────────────────────────────────────────────

const engineFilingStatus: Record<FilingStatus, string> = {
  single: "single",
  mfj: "married_filing_jointly",
  mfs: "married_filing_separately",
  hoh: "head_of_household",
  qss: "qualifying_surviving_spouse",
};

export function mapFilingStatus(
  fs: FilingStatus,
): "single" | "married_filing_jointly" | "married_filing_separately" | "head_of_household" | "qualifying_surviving_spouse" {
  return engineFilingStatus[fs] as ReturnType<typeof mapFilingStatus>;
}

// ── Section-data → engine input converters ──────────────────────────────────

function toDecimalString(value: string | undefined): string {
  parseGuidedCurrency(value);
  return (value ?? "").trim().replace(/,/g, "") || "0";
}

function toOptionalDecimalString(value: string | undefined): string | undefined {
  return hasEnteredAmount(value) ? toDecimalString(value) : undefined;
}

const hasValue = hasGuidedCurrency;

function getConfirmedW2FieldValue(
  entry: W2EntryData,
  field: W2SuggestedField,
): string {
  return entry.aiSuggestedFields?.[field]?.status === "pending-confirmation"
    ? ""
    : entry[field] ?? "";
}

function stripPendingW2Suggestions(entry: W2EntryData): W2EntryData {
  return {
    ...entry,
    accountHolder: entry.aiSuggestedFields?.accountHolder?.status === "pending-confirmation" ? undefined : entry.accountHolder,
    state: getConfirmedW2FieldValue(entry, "state"),
    employerName: getConfirmedW2FieldValue(entry, "employerName"),
    employerEin: getConfirmedW2FieldValue(entry, "employerEin"),
    box12CodeDD: getConfirmedW2FieldValue(entry, "box12CodeDD"),
    wages: getConfirmedW2FieldValue(entry, "wages"),
    federalWithheld: getConfirmedW2FieldValue(entry, "federalWithheld"),
    socialSecurityWages: getConfirmedW2FieldValue(entry, "socialSecurityWages"),
    socialSecurityTips: getConfirmedW2FieldValue(entry, "socialSecurityTips"),
    socialSecurityWithheld: getConfirmedW2FieldValue(entry, "socialSecurityWithheld"),
    medicareWages: getConfirmedW2FieldValue(entry, "medicareWages"),
    medicareWithheld: getConfirmedW2FieldValue(entry, "medicareWithheld"),
    stateWages: getConfirmedW2FieldValue(entry, "stateWages"),
    stateWithheld: getConfirmedW2FieldValue(entry, "stateWithheld"),
  };
}

export function buildW2Inputs(
  entries: W2EntryData[] | undefined,
) {
  if (!entries || entries.length === 0) return [];
  return entries
    .map(stripPendingW2Suggestions)
    .filter((e) => hasEnteredAmount(e.wages) || hasEnteredAmount(e.federalWithheld) || e.stateLocalSources !== undefined)
    .map((e) => ({
      employer: {
        name: e.employerName.trim(),
        ein: e.employerEin.trim(),
      },
      accountHolder: e.accountHolder || undefined,
      wages: toOptionalDecimalString(e.wages),
      federalWithheld: toOptionalDecimalString(e.federalWithheld),
      socialSecurityWages: toOptionalDecimalString(e.socialSecurityWages),
      socialSecurityTips: toOptionalDecimalString(e.socialSecurityTips),
      allocatedTips: toOptionalDecimalString(e.allocatedTips),
      taxYear: actualCompensationSourceYear(e.sourceTaxYear),
      box12CodeTP: toOptionalDecimalString(e.box12CodeTP),
      box12CodeTT: toOptionalDecimalString(e.box12CodeTT),
      treasuryTippedOccupationCodes: e.treasuryTippedOccupationCodes === undefined ? undefined : [...e.treasuryTippedOccupationCodes],
      socialSecurityWithheld: toOptionalDecimalString(e.socialSecurityWithheld),
      medicareWages: toOptionalDecimalString(e.medicareWages),
      medicareWithheld: toOptionalDecimalString(e.medicareWithheld),
      box10DependentCareBenefits: toOptionalDecimalString(e.box10DependentCareBenefits),
      ...(hasEnteredAmount(e.box12CodeDD) ? { box12CodeDD: toOptionalDecimalString(e.box12CodeDD) } : {}),
      box12CodeW: toOptionalDecimalString(e.box12CodeW),
      ...(hasEnteredAmount(e.box12CodeP) ? { box12CodeP: toOptionalDecimalString(e.box12CodeP) } : {}),
      ...(hasEnteredAmount(e.box12CodeQ) ? { box12CodeQ: toOptionalDecimalString(e.box12CodeQ) } : {}),
      box12CodeD: toOptionalDecimalString(e.box12CodeD),
      box12CodeE: toOptionalDecimalString(e.box12CodeE),
      box12CodeF: toOptionalDecimalString(e.box12CodeF),
      box12CodeG: toOptionalDecimalString(e.box12CodeG),
      box12CodeH: toOptionalDecimalString(e.box12CodeH),
      box12CodeS: toOptionalDecimalString(e.box12CodeS),
      box12CodeAA: toOptionalDecimalString(e.box12CodeAA),
      box12CodeBB: toOptionalDecimalString(e.box12CodeBB),
      box12CodeEE: toOptionalDecimalString(e.box12CodeEE),
      box12CodeT: toOptionalDecimalString(e.box12CodeT),
      stateWages: e.stateTaxReporting === "none" ? "0" : toOptionalDecimalString(e.stateWages),
      stateTaxWithheld: e.stateTaxReporting === "none" ? "0" : toOptionalDecimalString(e.stateWithheld),
      state: e.state?.trim().toUpperCase() || undefined,
      ...(e.stateLocalSources !== undefined ? { stateLocalSources: structuredClone(e.stateLocalSources) } : {}),
      ...(e.localWages !== undefined ? { localWages: toOptionalDecimalString(e.localWages) } : {}),
      ...(e.localTaxWithheld !== undefined ? { localTaxWithheld: toOptionalDecimalString(e.localTaxWithheld) } : {}),
      ...(e.localityName !== undefined ? { localityName: e.localityName } : {}),
    }));
}


export function buildScheduleCInput(
  necEntries: NecEntryData[] | undefined,
  manualGrossReceipts: string | undefined,
  expenses: ScheduleCExpenseData | undefined,
  qbiMateriallyParticipated?: boolean | null,
  businessFacts?: BusinessSourceData,
  standardMileage?: NonNullable<ReturnType<typeof readGuidedBusinessMileage>>["packet"],
  professionalWagering?: NonNullable<ReturnType<typeof readGuidedProfessionalWagering>>["ledger"],
  homeOffice?: ReturnType<typeof buildGuidedRenterHomeOffice>,
) {
  const sources = (necEntries ?? []).filter(isStartedNec);
  if (!sources.length && !hasEnteredAmount(manualGrossReceipts) && !Object.values(expenses ?? {}).some(hasEnteredAmount) && !businessFacts) return undefined;
  const receiptAmounts = [...sources.map(entry => entry.nonemployeeCompensation), manualGrossReceipts]
    .map(value => hasEnteredAmount(value) ? parseGuidedCurrency(value) : null);
  const totalGross = receiptAmounts.every(value => value !== null)
    ? sumSourceMoneyValues(receiptAmounts) : null;

  return {
    sourceFacts: businessFacts?.scheduleCSourceFacts,
    ...(standardMileage ? { standardMileage } : {}),
    ...(professionalWagering ? { professionalWagering } : {}),
    ...(homeOffice ? { homeOffice } : {}),
    grossReceipts: professionalWagering ? undefined : totalGross?.toFixed(),
    accountHolder: businessFacts?.accountHolder === "primary" || businessFacts?.accountHolder === "spouse" ? businessFacts.accountHolder : undefined,
    principalBusinessActivity: businessFacts?.activityDescription?.trim() || undefined,
    allInvestmentAtRisk: businessFacts?.allInvestmentAtRisk ?? undefined,
    otherExpenseDescription: businessFacts?.otherExpenseDescription?.trim() || undefined,
    businessName: businessFacts?.businessName?.trim() || undefined,
    businessCode: businessFacts?.businessCode || undefined,
    ein: businessFacts?.ein?.trim() || undefined,
    accountingMethod: businessFacts?.accountingMethod || undefined,
    returnsAndAllowances: toOptionalDecimalString(businessFacts?.returnsAndAllowances),
    costOfGoodsSold: toOptionalDecimalString(businessFacts?.costOfGoodsSold),
    otherIncome: toOptionalDecimalString(businessFacts?.otherIncome),
    w2WagesPaid: toOptionalDecimalString(businessFacts?.w2WagesPaid),
    ubiaQualifiedProperty: toOptionalDecimalString(businessFacts?.ubiaQualifiedProperty),
    isSST: businessFacts?.isSST ?? undefined,
    qbiMateriallyParticipated: qbiMateriallyParticipated ?? undefined,
    expenses: expenses && !professionalWagering
      ? {
          ...(businessFacts?.scheduleCSourceFacts?.ordinaryExpenses?.rows? Object.fromEntries(businessFacts.scheduleCSourceFacts.ordinaryExpenses.rows.flatMap(row=>row.category?[[row.category,toOptionalDecimalString(row.amount)]]:[])) : {}),
          businessInterest:toOptionalDecimalString(businessFacts?.businessInterest),
          employeeBenefitPrograms: toOptionalDecimalString(expenses.employeeBenefitPrograms),
          contractLabor: toOptionalDecimalString(businessFacts?.contractLabor),
          depreciation: toOptionalDecimalString(businessFacts?.depreciation),
          legalAndProfessional: toOptionalDecimalString(businessFacts?.legalAndProfessional),
          advertising: toOptionalDecimalString(expenses.advertising),
          carAndTruck: standardMileage ? undefined : toOptionalDecimalString(expenses.carAndTruck),
          insurance: toOptionalDecimalString(expenses.insurance),
          officeExpense: toOptionalDecimalString(expenses.officeExpense),
          supplies: toOptionalDecimalString(expenses.supplies),
          travel: toOptionalDecimalString(expenses.travel),
          meals: toOptionalDecimalString(expenses.meals),
          utilities: toOptionalDecimalString(expenses.utilities),
          otherExpenses: toOptionalDecimalString(expenses.otherExpenses),
        }
      : undefined,
  };
}

// ── Investment income converters ──────────────────────────────────────────

function investmentSourceInput(entry: InvestmentSourceData) {
  const year = entry.sourceTaxYear?.trim();
  return { taxYear: year && /^\d{4}$/.test(year) ? Number(year) : undefined, payerTin: entry.payerTin?.trim() || undefined, accountReference: entry.accountReference?.trim() || undefined, accountHolder: entry.accountHolder === "primary" || entry.accountHolder === "spouse" ? entry.accountHolder : undefined, state: entry.state?.trim().toUpperCase() || undefined, stateWithheld: entry.stateTaxReporting === "none" ? "0" : toOptionalDecimalString(entry.stateWithheld) };
}


export function buildDividendInputs(entries: DividendEntryData[] | undefined, taxYear?: number | null, filingStatus?: FilingStatus | null, spousePresent = filingStatus === "mfj") {
  const directReitDistributions = new Set<string>();
  const directQualifiedDistributions = new Set<string>();
  return (entries ?? []).filter(isStartedInvestment).map(entry => {
    const directReitDividendFacts = buildGuidedDirectReitDividend(entry, taxYear, filingStatus === "mfj", directReitDistributions);
    const directQualifiedDividend = buildGuidedDirectQualifiedDividend(entry, taxYear, filingStatus === "mfj", spousePresent, directQualifiedDistributions);
    return {
      ...investmentSourceInput(entry), payer: entry.payer.trim(),
      ordinaryDividends: toOptionalDecimalString(entry.ordinaryDividends),
      qualifiedDividends: toOptionalDecimalString(entry.qualifiedDividends),
      totalCapitalGainDistributions: toOptionalDecimalString(entry.capitalGainDistributions),
      federalWithheld: toOptionalDecimalString(entry.federalWithheld),
      section199ADividends: toOptionalDecimalString(entry.section199ADividends),
      ...(directReitDividendFacts ? { directReitDividendFacts } : {}),
      ...directQualifiedDividend,
      foreignTaxPaid: toOptionalDecimalString(entry.foreignTaxPaid),
      foreignCountry: entry.foreignCountry?.trim() || undefined,
      section1250Gain: toOptionalDecimalString(entry.section1250Gain),
      section1202Gain: toOptionalDecimalString(entry.section1202Gain),
      collectiblesGain: toOptionalDecimalString(entry.collectiblesGain),
      nondividendDistributions: toOptionalDecimalString(entry.nondividendDistributions),
      exemptInterestDividends: toOptionalDecimalString(entry.exemptInterestDividends),
      specifiedPrivateActivityBondInterest: toOptionalDecimalString(entry.specifiedPrivateActivityBondInterest),
      privateActivityBondFacts: buildGuidedPrivateActivityFacts(entry, entry.specifiedPrivateActivityBondInterest, taxYear),
    };
  });
}

export function buildBrokerageInputs(entries: BrokerageEntryData[] | undefined) {
  return (entries ?? []).filter(entry => isStartedInvestment(entry) || entry.transactions.some(isStartedInvestment)).map(entry => ({
    ...investmentSourceInput(entry), broker: entry.broker.trim(),
    ...buildBrokerageWithholdingSource(entry),
    transactions: entry.transactions.filter(isStartedInvestment).map(transaction => ({
      description: transaction.description.trim(), dateAcquired: transaction.dateAcquired, dateSold: transaction.dateSold,
      proceeds: toOptionalDecimalString(transaction.proceeds), costBasis: toOptionalDecimalString(transaction.costBasis),
      holdingPeriod: transaction.holdingPeriod || undefined,
      basisReportedToIRS: transaction.basisReportedToIRS ?? undefined, digitalAsset: transaction.digitalAsset ?? undefined,
      sourceDocumentType: "1099-b" as const, // This collector explicitly asks for actual1099-B statements.
      washSale: transaction.washSale ?? undefined, washSaleDisallowed: toOptionalDecimalString(transaction.washSaleDisallowed),
      adjustments: toOptionalDecimalString(transaction.adjustments),
    })),
  }));
}

export function buildDependents(
  countStr: string | undefined,
  detailedDependents?: DependentEntryData[],
  separatedSpouseSources?: EicSeparatedSpouseData,
  recertificationSources?: Form8862Data,
  qualifyingSurvivingSpouseTaxYear?: number | null,
) {
  const entries = detailedDependents ?? [];
  const count = countStr ?? String(entries.length);
  if (!/^\d+$/.test(count) || Number(count) > 20 || Number(count) !== entries.length) {
    throw new Error("Enter complete details for every dependent.");
  }
  return entries.map((entry, index) => {
    const errors = dependentFactErrors(entry, index, undefined, {
      blankEicIdentifier: allowsBlankEicChildIdentifier(separatedSpouseSources, entry, index)
        || allowsBlankForm8862ChildIdentifier(recertificationSources, entry, index),
      survivingSpouseLiveBirthRecord: hasSurvivingSpouseLiveBirthRecord(entry, qualifyingSurvivingSpouseTaxYear),
    });
    if (Object.keys(errors).length) throw new Error(Object.values(errors)[0]);
    const {
      confirmedSurvivingSpouseChild: _residenceConfirmation,
      survivingSpouseAdoption: _adoption,
      survivingSpouseLifetime: _lifetime,
      survivingSpouseKidnapping: _kidnapping,
      ...dependent
    } = entry;
    return {
      ...dependent,
      monthsLivedWithYou: Number(entry.monthsLivedWithYou),
      qualifiesForCTC: entry.qualifiesForCTC as boolean,
      qualifiesForODC: entry.qualifiesForODC as boolean,
      qualifiesForEIC: entry.qualifiesForEIC as boolean,
      ctcSsnEligible: entry.ctcSsnEligible ?? undefined,
      odcTinEligible: entry.odcTinEligible ?? undefined,
    };
  });
}

// ── Schedule A (itemized deductions) converter ──────────────────────────────

export function buildScheduleAInput(deductionData: DeductionData | undefined, stateReturnData?: StateReturnData, retirementEntries?:RetirementEntryData[], taxYear?:number, sourceContext?:{state:GuidedFlowState;originals:ReadonlyArray<Form1099Misc>}) {
  if (!deductionData) return undefined;
  assertKnownFacts(deductionAmountYearErrors(deductionData, taxYear));
  assertKnownFacts(deductionFactErrors({ ...deductionData, mortgageInterest: "", mortgageEntries: [], mortgageWorksheet: undefined, unreportedMortgage: undefined }, taxYear));
  const medicalMileage = buildGuidedMedicalMileage(deductionData, taxYear, sourceContext?.state.segmentation.filingStatus, sourceContext?.state.sectionData['personal-info']?.spouse, sourceContext?.state.sectionData['personal-info']);
  const medicalReceipt = buildGuidedMedicalReceipt(deductionData, taxYear, sourceContext?.state.segmentation.filingStatus, sourceContext?.state.sectionData['personal-info']?.spouse);
  let matchedRetirement = new Decimal(0);
  if (stateReturnData?.paResidencySources?.retirementSources !== undefined) {
    assertKnownFacts(statePaymentFactErrors(stateReturnData, taxYear, 'PA'));
    const rows = stateReturnData.additionalStateWithholdingEntries ?? [];
    if (rows.some(row => row.documentType !== '1099-R' && row.documentType !== '1099-MISC')) {
      throw new Error('Additional source types require their separate actual source reconciliation.');
    }
    if (rows.some(row => row.documentType === '1099-MISC') && !stateReturnData.zeroIncomeMiscSources?.length) {
      throw new Error('Actual finite MISC originals are required before mixed-source validation.');
    }
    const retirement = rows.filter(row => row.documentType === '1099-R');
    const Money = Decimal.clone({
      precision: ordinarySourcePrecision(stateReturnData, retirementEntries, rows.map(row => parseGuidedCurrency(row.amount).toFixed())),
      rounding: Decimal.ROUND_HALF_UP,
    });
    const retirementData = {
      ...stateReturnData,
      additionalStateWithholdingEntries: retirement,
      additionalStateWithholding: retirement.reduce((sum, row) => sum.plus(parseGuidedCurrency(row.amount)), new Money(0)).toFixed(),
    };
    matchedRetirement = reconcileGuidedRetirementWithholding(
      (retirementEntries ?? []).filter(isStartedRetirement).map(retirementSourceInput), retirementData, taxYear ?? 0,
    ).matchedAmount;
  }
  let matchedMisc = new Decimal(0);
  const miscClaims = stateReturnData?.additionalStateWithholdingEntries?.filter(row => row.documentType === '1099-MISC') ?? [];
  if (deductionData.method === 'itemized' && stateReturnData?.zeroIncomeMiscSources?.length && miscClaims.length) {
    if (!sourceContext || sourceContext.state.sectionData['state-return'] !== stateReturnData) {
      throw new Error('Actual current MISC original context is required before itemized source reconciliation.');
    }
    matchedMisc = reconcileGuidedZeroIncomeMiscOriginalClaims(
      sourceContext.originals, sourceContext.state, sourceContext.state.segmentation.stateCode ?? '', miscClaims,
    ).matchedAmount;
  }
  let additionalStateLocalIncomeTaxes: string | undefined;
  if (deductionData.method === "itemized" && (hasEnteredAmount(deductionData.stateLocalTaxes) || stateReturnData?.additionalStateWithholdingEntries?.length)) {
    const Money = Decimal.clone({
      precision: ordinarySourcePrecision(deductionData, stateReturnData, matchedRetirement.toFixed(), matchedMisc.toFixed()),
      rounding: Decimal.ROUND_HALF_UP,
    });
    additionalStateLocalIncomeTaxes = new Money(parseGuidedCurrency(deductionData.stateLocalTaxes))
      .plus(sumAdditionalStateWithholding(stateReturnData)).minus(matchedRetirement).minus(matchedMisc).toFixed();
  }
  const fields = {
    nonW2IncomeTaxesDeductedElsewhere: deductionData.nonW2IncomeTaxesDeductedElsewhere,
    gamblingWinnings: deductionData.gamblingWinnings,
    ...(deductionData.method === "itemized" ? {
      medicalExpenses: deductionData.medicalExpenses,
      additionalStateLocalIncomeTaxes,
      realEstateTaxes: deductionData.realEstateTaxes,
      personalPropertyTaxes: deductionData.personalPropertyTaxes,
      investmentInterestExpense: deductionData.investmentInterestExpense,
      gamblingLosses: deductionData.gamblingLosses,
      gamblingExpenses: deductionData.gamblingExpenses,
    } : {}),
  };
  const values = Object.fromEntries(Object.entries(fields).filter(([, value]) => hasEnteredAmount(value)).map(([key, value]) => [key, toDecimalString(value)])) as Partial<Record<keyof typeof fields, string>>;
  if (medicalMileage) return { ...values, medicalMileage };
  if (medicalReceipt) return { ...values, medicalReceipt };
  return Object.keys(values).length ? values : undefined;
}

// ── Mortgage interest (Form 1098) converter ──────────────────────────────────

export function buildForm1098Inputs(deductionData: DeductionData | undefined, taxYear?: number | null, filingStatus?: FilingStatus | null, spouse?: unknown) {
  if (!deductionData || deductionData.method !== "itemized") return [];
  assertKnownFacts(deductionFactErrors({ ...deductionData, charitableContributions: "", donationEntries: [] }, taxYear, filingStatus, spouse));
  return buildGuidedMortgageInputs(deductionData, taxYear, filingStatus, spouse).form1098;
}

// ── Charitable donations converter ──────────────────────────────────────────

export function buildDonationsInput(deductionData: DeductionData | undefined, taxYear?: number | null) {
  if (!deductionData) return [];
  assertKnownFacts(deductionFactErrors({ ...deductionData, mortgageInterest: "", mortgageEntries: [], mortgageWorksheet: undefined, unreportedMortgage: undefined }, taxYear));
  return (deductionData.donationEntries ?? []).map((entry) => ({
    organization: entry.organization.trim(),
    type: entry.type as "cash" | "appreciated_stock" | "property" | "other",
    amount: entry.type === "cash" && entry.cashAmountBasis === "gross-payment"
      ? guidedDonationValue(entry, taxYear, deductionData.method === "itemized").toFixed() : toDecimalString(entry.amount),
    dateOfDonation: entry.date,
    ...(entry.type !== "cash" && hasEnteredAmount(entry.costBasis) ? { costBasis: toDecimalString(entry.costBasis) } : {}),
    ...(entry.type !== "cash" && typeof entry.isLongTermCapitalGain === "boolean" ? { isLongTermCapitalGain: entry.isLongTermCapitalGain } : {}),
    ...(typeof entry.isPrivateFoundation === "boolean" ? { isPrivateFoundation: entry.isPrivateFoundation } : {}),
    ...(entry.recipientCategory != null ? { recipientCategory: entry.recipientCategory } : {}),
    qualifiedOrganization: entry.qualifiedOrganization ?? undefined,
    supportingOrganization: entry.supportingOrganization ?? undefined,
    donorAdvisedFund: entry.donorAdvisedFund ?? undefined,
    qualifiedAppreciatedStock: entry.qualifiedAppreciatedStock ?? undefined,
    tangiblePropertyUse: readGuidedTangiblePropertyUse(entry),
  }));
}

// ── Adjustments converter ───────────────────────────────────────────────────

export function buildAdjustmentsInput(adjustmentData: AdjustmentData | undefined, filingStatus?: FilingStatus | null, taxYear?: number | null, education: StudentLoanEducationSources = [], personal?: PersonalInfoData) {
  if (!adjustmentData) return undefined;
  assertKnownFacts(adjustmentFactErrors(adjustmentData, filingStatus, taxYear, education, personal));

  // The HSA deduction is calculated from the actual Form 8889 facts.
  const hsaDeduction = "0";
  // Actual loan records are forwarded separately; the saved gross amount is not additional interest.
  const studentLoanInterest = "0";
  // Actual Form7206 sources are forwarded separately and deducted once after canonical income limits.
  const selfEmployedHealthInsurance = "0";
  const educatorExpenses = toDecimalString(adjustmentData.educatorExpenses);
  const educatorExpenseSources = buildEducatorSources(adjustmentData.educatorExpenseSources, filingStatus, taxYear, adjustmentData.educatorExpenses);
  const alimony = hasEnteredAmount(adjustmentData.alimonyPaid) ? {
    alimonyPaid: isDeductibleAlimony(adjustmentData) ? toDecimalString(adjustmentData.alimonyPaid) : "0",
    ...(isDeductibleAlimony(adjustmentData) ? { alimonyRecipientSSN: adjustmentData.alimonyQualification?.recipientSsn } : {}),
  } : undefined;

  if (
    hsaDeduction === "0" &&
    studentLoanInterest === "0" &&
    selfEmployedHealthInsurance === "0" &&
    educatorExpenses === "0" && !educatorExpenseSources?.length && !alimony
  ) {
    return undefined;
  }

  return {
    hsaDeduction,
    studentLoanInterest,
    selfEmployedHealthInsurance,
    educatorExpenses,
    educatorExpenseSources,
    ...alimony,
  };
}

// ── Estimated payments converter ────────────────────────────────────────────

function federalPaymentInputs(
  entries: PaymentData["estimatedPayments"] | undefined,
  calculationReferences: ReadonlyMap<number, string>,
  balanceDueReceiptGroups?: ReadonlySet<string>,
  kind: "estimate" | "extension" = "estimate",
) {
  return (entries ?? []).map((entry, index) => {
    const amount = toDecimalString(entry.amount);
    const receiptReference = calculationReferences.get(index) ?? (
      balanceDueReceiptGroups?.size && balanceDueReceiptGroups.has(`${entry.date}:${new Decimal(amount).toFixed()}`)
        ? `guided-${kind}-receipt-${index + 1}` : undefined
    );
    return {
      date: entry.date,
      amount,
      type: "federal" as const,
      ...(receiptReference ? { receiptReference } : {}),
      ...(entry.application?.confirmed === true ? {
        application: { taxYear: Number(entry.application.taxYear), confirmed: true as const },
      } : {}),
    };
  });
}

export function buildEstimatedPaymentsInput(paymentData: PaymentData | undefined, taxYear?: number | null) {
  if (!paymentData) return [];
  const receipts = federalPaymentReceiptFacts(paymentData, taxYear);
  assertKnownFacts({ ...paymentFactErrors(paymentData.estimatedPayments, taxYear, "estimate"), ...receipts.errors });
  return federalPaymentInputs(paymentData.estimatedPayments, receipts.calculationReferences.estimate);
}

// ── Retirement income (1099-R) converter ──────────────────────────────────

export function buildRetirementInputs(entries: RetirementEntryData[] | undefined, filingStatus?: FilingStatus | null, taxYear?: number | null, stateData?: StateReturnData, basisContext?: GuidedIraBasisContext) {
  if (!entries || entries.length === 0) return [];
  assertKnownFacts(retirementFactErrors(entries, false, filingStatus, taxYear, stateData, basisContext));
  const ownerBirthDate = guidedDatedRetirementOwnerBirthDate(entries, filingStatus, taxYear, basisContext?.personal?.dateOfBirth, !!basisContext?.data);
  return entries
    .filter(isStartedRetirement)
    .map(entry => {
      const source = retirementSourceInput(entry);
      if (entry.code3DisabilitySource !== undefined) {
        const personal = basisContext?.personal;
        const returnOwnerFingerprint = guidedIraEducationOwnerFingerprint(personal && {
          firstName: combineGivenNameWithMiddleInitial(personal.firstName, personal.middleName),
          lastName: personal.lastName,
          ssn: personal.ssn,
        });
        return { ...source, ...buildGuidedDisabilityPensionSource(
          entry.code3DisabilitySource,
          guidedDisabilityPensionOriginal(entry, ownerBirthDate, guidedIraEducationOwnerFingerprint(personal)),
          returnOwnerFingerprint,
        ) };
      }
      const distributionDate = guidedCode1IraAgeFacts(entry, ownerBirthDate)?.distributionDate;
      return distributionDate === undefined ? source : { ...source, distributionDate };
    });
}

// ── Social Security (SSA-1099) converter ─────────────────────────────────

export function buildSocialSecurityInputs(data: SocialSecurityData | undefined, context?: SocialSecurityFactContext) {
  assertKnownFacts(socialSecurityFactErrors(data, context));
  return socialSecurityEntries(data).filter(entry => isStartedSocialSecurity(entry) && entry.sourceType === "ssa-1099" && entry.beneficiaryRole !== "other").map(entry => {
    if(typeof entry.recipient!=="string")throw new Error("Enter the actual legal beneficiary's name, which may differ from the representative payee.");
    return {
    recipient: entry.recipient.trim(), netBenefits: toDecimalString(entry.netBenefits), federalWithheld: toDecimalString(entry.federalWithheld),
  };});
}

export function buildRailroadSocialSecurityInputs(data: SocialSecurityData | undefined, context?: SocialSecurityFactContext) {
  assertKnownFacts(socialSecurityFactErrors(data, context));
  return socialSecurityEntries(data).filter(entry => isStartedSocialSecurity(entry) && entry.sourceType === "rrb-1099" && entry.beneficiaryRole !== "other").map(entry => {
    if(typeof entry.recipient!=="string")throw new Error("Enter the actual legal beneficiary's name, which may differ from the representative payee.");
    return {
    recipient: entry.recipient.trim(), netSocialSecurityEquivalentBenefitPortion: toDecimalString(entry.netBenefits), federalWithheld: toDecimalString(entry.federalWithheld),
  };});
}

function buildSocialSecurityElectionInput(data: SocialSecurityData | undefined) {
  if (data?.lumpSumMethod !== "election") return undefined;
  return {
    currentYearExclusionsAdjustments: toDecimalString(data.currentYearExclusionsAdjustments),
    earlierYears: (data.earlierYears ?? []).map(year => ({
      taxYear: Number(year.taxYear), filingStatus: mapFilingStatus(year.filingStatus as FilingStatus),
      livedWithSpouseAtAnyTimeDuringYear: year.livedWithSpouseAtAnyTimeDuringYear ?? undefined,
      benefitsReceivedInEarlierYear: toDecimalString(year.benefitsReceivedInEarlierYear),
      delayedBenefitsReceivedInCurrentYear: toDecimalString(year.delayedBenefitsReceivedInCurrentYear),
      adjustedGrossIncome: toDecimalString(year.adjustedGrossIncome), taxExemptInterest: toDecimalString(year.taxExemptInterest),
      exclusionsAdjustments: toDecimalString(year.exclusionsAdjustments), taxableBenefitsPreviouslyReported: toDecimalString(year.taxableBenefitsPreviouslyReported),
    })),
  };
}

// ── Unemployment (1099-G) converter ──────────────────────────────────────

export function buildUnemploymentInputs(data: UnemploymentData | undefined, context?: { taxYear?: number | null; filingStatus?: FilingStatus | null; personalInfo?: PersonalInfoData; stateData?: StateReturnData; deductions?: DeductionData; stateCode?: string | null; socialSecurity?: SocialSecurityData }) {
  assertKnownFacts(unemploymentFactErrors(data, context?.filingStatus, context?.taxYear, context?.personalInfo, context?.stateData, context?.deductions, context?.stateCode, context?.socialSecurity));
  const singleYearRefundWorksheet = data?.taxRefund !== undefined && data.refundRecoveries === undefined;
  return buildGovernmentPaymentSourceRecords(unemploymentEntries(data).filter(isStartedUnemployment), singleYearRefundWorksheet);
}

// ── Rental property (Schedule E) converter ─────────────────────────────────

export function buildRentalPropertyInputs(entries: RentalPropertyEntryData[] | undefined) {
  if (!entries || entries.length === 0) return [];
  return entries
    .filter(isStartedRental)
    .map((e) => ({
      description: e.description?.trim() ?? "",
      propertyType: e.propertyType || undefined,
      accountHolder: e.accountHolder || undefined,
      sourceFactsConfirmed: e.sourceFactsConfirmed ?? undefined,
      paIncomeExpenses: e.paIncomeExpenses ? {
        ...e.paIncomeExpenses,
        taxYear: /^\d{4}$/.test(e.paIncomeExpenses.taxYear ?? "") ? Number(e.paIncomeExpenses.taxYear) : undefined,
        factsConfirmed: e.paIncomeExpenses.factsConfirmed ?? undefined,
        amountsBeforeOwnershipAllocation: e.paIncomeExpenses.amountsBeforeOwnershipAllocation ?? undefined,
        expensesAreRentalUseOnly: e.paIncomeExpenses.expensesAreRentalUseOnly ?? undefined,
        paRulesApplied: e.paIncomeExpenses.paRulesApplied ?? undefined,
        ...Object.fromEntries(paRentalAmountFields.map(([field]) => [field, toOptionalDecimalString(e.paIncomeExpenses?.[field])])) as Record<typeof paRentalAmountFields[number][0], string | undefined>,
      } : undefined,
      paClassification: e.paClassification ? {
        ...e.paClassification,
        factsConfirmed: e.paClassification.factsConfirmed ?? undefined,
        averageCustomerUseDays: toOptionalDecimalString(e.paClassification.averageCustomerUseDays),
        forProfit: e.heldForRental ?? undefined,
        significantServices: e.substantialServices ?? undefined,
      } : undefined,
      ownershipPercentage: toOptionalDecimalString(e.ownershipPercentage),
      personalUseDays: /^\d+$/.test(e.personalUseDays ?? "") ? Number(e.personalUseDays) : undefined,
      rentalDays: /^\d+$/.test(e.rentalDays ?? "") ? Number(e.rentalDays) : undefined,
      ...(e.rentalUseAllocationSources ? { rentalUseAllocationSources: buildGuidedRentalUseAllocation(e.rentalUseAllocationSources) } : {}),
      isActiveParticipant: e.isActiveParticipant ?? undefined,
      allInvestmentAtRisk: e.allInvestmentAtRisk ?? undefined,
      rents: toOptionalDecimalString(e.rents),
      ...Object.fromEntries(rentalExpenseFields.map(([field]) => [field, toOptionalDecimalString(e[field])])) as Record<typeof rentalExpenseFields[number][0], string | undefined>,
      otherExpenseDescription: e.otherExpenseDescription?.trim() || undefined,
      qualifiesForQBI: e.qualifiesForQBI ?? undefined,
      qbiMateriallyParticipated: e.qbiMateriallyParticipated ?? undefined,
      qbiW2Wages: toOptionalDecimalString(e.qbiW2Wages),
      qbiUBIA: toOptionalDecimalString(e.qbiUBIA),
      qbiIsSST: e.qbiIsSST ?? undefined,
    }));
}

// ── Credits converters ────────────────────────────────────────────────────

export function buildDependentCareInput(creditsData: CreditsData | undefined, filingStatus?: FilingStatus | null,
  taxYear?: number | null, sources?: CareBenefitSource[], personal?: PersonalInfoData) {
  if (!creditsData) return undefined;
  const { dependentCare } = creditsData;
  const hasPartIII = creditsData.dependentCareBenefits !== undefined;
  const context = { data: creditsData.dependentCareBenefits, year: taxYear, sources, personal };
  assertKnownFacts(careFactErrors(dependentCare, filingStatus, context, personal?.dependents));
  if (!hasEnteredAmount(dependentCare.expenses)) return undefined;

  const qualifyingIndividuals = Number.parseInt(dependentCare.qualifyingIndividuals, 10);
  if (Number.isNaN(qualifyingIndividuals) || qualifyingIndividuals < 1) return undefined;

  const livingApart = filingStatus === "mfs" && supportsGuidedCarePartIILivingApart(taxYear, hasPartIII)
    ? dependentCare.mfsLivingApart : undefined;
  const choice = dependentCare.useDeceasedSpouseEarnedIncome;
  const choiceApplies = typeof choice === "boolean" && showsGuidedCareSurvivingSpouseChoice(dependentCare, filingStatus, context);
  const omitSpouseWorksheet = choiceApplies && choice === false;
  return {
    expenses: toDecimalString(dependentCare.expenses),
    qualifyingIndividuals,
    primaryEarnedIncome: toDecimalString(dependentCare.primaryEarnedIncome),
    ...(!omitSpouseWorksheet && hasEnteredAmount(dependentCare.spouseEarnedIncome)
      ? { spouseEarnedIncome: toDecimalString(dependentCare.spouseEarnedIncome) } : {}),
    ...(choiceApplies && { useDeceasedSpouseEarnedIncome: choice }),
    ...(hasEnteredAmount(dependentCare.excludedDependentCareBenefits) ? { excludedDependentCareBenefits: toDecimalString(dependentCare.excludedDependentCareBenefits) } : {}),
    eligibilityConfirmed: dependentCare.eligibilityConfirmed as boolean,
    priorYearExpenseCredit: toDecimalString(dependentCare.priorYearExpenseCredit),
    ...(isGuidedMfsPriorYearCareCandidate(dependentCare, filingStatus, taxYear, hasPartIII) && {
      mfsPriorYearExpenseEligibilityConfirmed: dependentCare.mfsPriorYearExpenseEligibilityConfirmed === true,
    }),
    sourceFactsConfirmed: dependentCare.sourceFactsConfirmed as boolean,
    receivedBenefits: dependentCare.receivedBenefits as boolean,
    usesDeemedIncome: dependentCare.usesDeemedIncome as boolean,
    ...(livingApart ? { mfsLivingApart: {
      spouseLivedApartLast6Months: livingApart.spouseLivedApartLast6Months ?? undefined,
      paidOverHalfHomeCost: livingApart.paidOverHalfHomeCost ?? undefined,
      qualifyingPersonMainHomeOverHalfYear: livingApart.qualifyingPersonMainHomeOverHalfYear ?? undefined,
    } } : {}),
    providers: dependentCare.providers?.map(provider => {
      const { address, taxId, dueDiligenceStatement } = guidedCareProviderPaperIdentity(provider, taxYear);
      return {
        name: provider.name.trim(), address,
        identifierType: provider.identifierType as "tin" | "tax_exempt" | "foreign_no_us_tin" | "employer_furnished" | "withheld",
        ...(taxId ? { taxId } : {}),
        ...(dueDiligenceStatement ? { dueDiligenceStatement } : {}),
        householdEmployee: provider.householdEmployee as boolean, amountPaid: toDecimalString(provider.amountPaid),
      };
    }),
    qualifyingPersons: dependentCare.qualifyingPersons?.map(person => ({
      firstName: person.firstName.trim(), lastName: person.lastName.trim(),
      identifierType: person.identifierType as "tax_id" | "died",
      ...(person.taxId?.trim() ? { taxId: person.taxId.trim() } : {}),
      over12Disabled: person.over12Disabled as boolean, qualifyingPersonConfirmed: person.qualifyingPersonConfirmed as boolean,
      qualifiedExpenses: toDecimalString(person.qualifiedExpenses),
    })),
  };
}

export { buildActualEducationInput as buildEducationInput } from "./guided-education-facts";

export function buildEnergyCreditsInput(creditsData: CreditsData | undefined, taxYear?: number | null, filingStatus?: FilingStatus | null) {
  return buildActualEnergyInput(creditsData?.energy, taxYear, filingStatus);
}

// ── Household employment tax (Schedule H) converter ─────────────────────────

export function buildScheduleHInput(otherTaxesData: OtherTaxesData | undefined, taxYear?: number | null) {
  if (!otherTaxesData) return undefined;
  assertKnownFacts(householdFactErrors(otherTaxesData, taxYear));
  if (!otherTaxesData.householdEmployees?.length) return undefined;
  return {
    employees: otherTaxesData.householdEmployees.map((employee) => ({ ...employee, name: employee.name.trim(), cashWages: toDecimalString(employee.cashWages), federalIncomeTaxWithheld: toDecimalString(employee.federalIncomeTaxWithheld), isSpouse: employee.isSpouse as boolean, isChildUnder21: employee.isChildUnder21 as boolean, isParent: employee.isParent as boolean, parentCareExceptionApplies: employee.parentCareExceptionApplies ?? undefined, isUnder18NonPrincipal: employee.isUnder18NonPrincipal as boolean })),
    futaApplies: otherTaxesData.futaApplies as boolean,
    ...(otherTaxesData.futaApplies ? { futaSectionA: otherTaxesData.futaSectionA as boolean,
      ...(otherTaxesData.futaSectionA === false ? {
        futaStatePeriods: (otherTaxesData.futaStatePeriods ?? []).map(period => ({
          state: period.state, periodStart: period.periodStart, periodEnd: period.periodEnd,
          taxableWages: toDecimalString(period.taxableWages), contributionsPaidTimely: toDecimalString(period.contributionsPaidTimely),
          experienceRate: period.hasAssignedExperienceRate ? parseGuidedCurrency(period.experienceRatePercent).div(100).toFixed() : null,
          ...(isScheduleH2026CaliforniaPeriod(period.state, taxYear) && {
            futaCreditReductionWages: toDecimalString(period.futaCreditReductionWages),
          }),
        })),
        stateUnemploymentContributionsPaidLate: toDecimalString(otherTaxesData.stateUnemploymentContributionsPaidLate),
        ...(hasEnteredAmount(otherTaxesData.futaCreditReduction) && {
          futaCreditReduction: toDecimalString(otherTaxesData.futaCreditReduction),
        }),
      } : {}),
    } : {}),
  };
}

// ── Main builder ────────────────────────────────────────────────────────────

// These are source values before TaxYearInputSchema parsing. Preserve the
// converters' unknown monetary fields and the actual nullable residency answer.
// Naming the contract also keeps declaration generation bounded as sources grow.
type GuidedTaxInputSources = Omit<z.input<typeof TaxYearInputSchema>,
  "taxpayer" | "w2s" | "form1099Nec" | "form1099Int" | "form1099Div" | "form1099B" | "form1099R" | "rentalProperties" | "form8889ByOwner"> & {
  taxpayer: Omit<z.input<typeof TaxYearInputSchema>["taxpayer"], "stateResidency"> & {
    stateResidency: PersonalInfoData["stateResidency"];
  };
  form8889ByOwner?: ReturnType<typeof buildHsaInputs>["form8889ByOwner"];
  w2s: ReturnType<typeof buildW2Inputs>;
  form1099Nec: (ReturnType<typeof buildNecInputs>[number] | Form1099Nec)[];
  form1099Int: ReturnType<typeof buildInterestInputs>;
  form1099Div: ReturnType<typeof buildDividendInputs>;
  form1099B: ReturnType<typeof buildBrokerageInputs>;
  form1099R: ReturnType<typeof buildRetirementInputs>;
  rentalProperties: ReturnType<typeof buildRentalPropertyInputs>;
};

/** Actual W2/owner originals only; not a tax return input or calculation readiness result. */
export function buildGuidedW2SourceContext(state: GuidedFlowState): W2StateLocalSourceContext | null {
  const personal = state.sectionData["personal-info"], status = state.segmentation.filingStatus;
  if (!personal || !personal.dateOfBirth || !status || state.taxYear == null || Object.keys(personalFactErrors(personal, status, state.taxYear)).length) return null;
  const entries = state.sectionData["income-w2"]?.entries;
  if (!entries?.some(isStartedW2) || Object.keys(w2FactErrors(entries, status, state.taxYear, { forSourceConfirmation: true })).length) return null;
  try {
    return currentW2RowContext(personal, status, state.taxYear, buildW2Inputs(entries));
  } catch { return null; }
}

function currentW2RowContext(personal: PersonalInfoData, status: FilingStatus, taxYear: number,
  entries: ReturnType<typeof buildW2Inputs>): W2StateLocalSourceContext {
  if (!personal.dateOfBirth) throw new Error("Complete the current taxpayer birth date.");
  return {
    taxpayer: {
      taxYear, filingStatus: mapFilingStatus(status),
      primary: { firstName: combineGivenNameWithMiddleInitial(personal.firstName, personal.middleName), lastName: personal.lastName, ssn: personal.ssn, dateOfBirth: personal.dateOfBirth },
      ...(personal.spouse && (status === "mfj" || status === "mfs") ? { spouse: { firstName: personal.spouse.firstName, lastName: personal.spouse.lastName, ssn: personal.spouse.ssn, dateOfBirth: personal.spouse.dateOfBirth } } : {}),
    },
    w2s: entries.map(entry => W2Schema.parse(entry)),
  };
}

/** Only the ordinary build returns a tax input; explicit capture returns a source draft. */
export function buildTaxInputFromGuidedData(state:GuidedFlowState):GuidedTaxInputSources|null{return buildGuidedSourceInput(state);}
export function captureGuidedPassengerSources(state:GuidedFlowState):GuidedPassengerDraft{
 const raw=buildGuidedSourceInput(state,true),facts=state.sectionData['income-self-employment']?.businessFacts;
 if(!raw||facts?.depreciationMethod!=='passenger')throw new Error('Complete and reconcile the actual passenger, business and return sources before capture.');
 const captureInput=structuredClone(raw);if(captureInput.scheduleC?.sourceFacts)delete captureInput.scheduleC.sourceFacts.passengerFirstYear;
 const bound=bindGuidedPassengerInput(captureInput,facts,true);if(!bound)throw new Error('Actual passenger sources required');return bound.draft;
}
/** Documentary proof only, private to the two explicit capture actions.
 * No saved confirmation is needed to validate original facts. Both canonical
 * proofs run before returning only the requested draft; ordinary emission below
 * still requires both user confirmations and exact retained originals.
 */
function captureCombinedPayrollAndRefundOriginals(state:GuidedFlowState){
 const rrta=state.sectionData['additional-deductions']?.rrtaPayrollSources;
 const government=state.sectionData['income-unemployment'];
 if(!rrta||!government?.refundRecoveries)throw Error('Both actual documentary collections are required.');
 const raw=buildGuidedSourceInput(state,false,true,true);
 if(!raw)throw Error('Complete actual household, payroll, government and payment originals before capture.');
 const payroll=captureGuidedRRTA(raw,rrta,rrtaParentValues(state));
 const refund=captureGuidedRefundRecoveryOriginals(raw,state);
 // This ephemeral canonical validation does not confirm the guided collection:
 // the unchanged binder checks the actual history/payment packet and calculator.
 // Neither this state nor the other collector's snapshot escapes this function.
 const documentaryValidationState:GuidedFlowState={...state,sectionData:{...state.sectionData,
  'income-unemployment':{...government,refundRecoveries:{...government.refundRecoveries,...refund,sourceFactsConfirmed:true}},
 }};
 bindGuidedRefundRecoveryInput(raw,documentaryValidationState);
 return {payroll,refund};
}
/** Explicit capture returns documentary sources, not an ordinary input or readiness result. */
export function captureGuidedRRTAPayrollSources(state:GuidedFlowState):GuidedRRTADraft{
 const draft=state.sectionData['additional-deductions']?.rrtaPayrollSources;
 if(!draft)throw Error('Enter actual RRTA original sources first.');
 if(state.sectionData['income-unemployment']?.refundRecoveries)return captureCombinedPayrollAndRefundOriginals(state).payroll;
 const raw=buildGuidedSourceInput(state,false,true);if(!raw)throw Error('Complete actual native household, payroll and tip originals before RRTA capture.');
 return captureGuidedRRTA(raw,draft,rrtaParentValues(state));
}
export function captureGuidedRefundRecoverySources(state:GuidedFlowState){
 if(state.sectionData['additional-deductions']?.rrtaPayrollSources&&state.sectionData['income-unemployment']?.refundRecoveries)return captureCombinedPayrollAndRefundOriginals(state).refund;
 const raw=buildGuidedSourceInput(state,false,false,true);
 if(!raw)throw new Error("Complete and confirm the actual household, government statements, deductions and payment originals before capture.");
 return captureGuidedRefundRecoveryOriginals(raw,state);
}
function buildGuidedSourceInput(state: GuidedFlowState, capturePassenger=false,captureRRTA=false,captureRefund=false): GuidedTaxInputSources | null {
  const { segmentation, sectionData } = state;

  if (!segmentation.filingStatus || !Number.isInteger(state.taxYear) || state.taxYear == null) return null;
  if (requiresLlcYearReview(state)) return null;
  const qofDiscovery = guidedQofDiscovery(state);
  if (qofDiscovery.detailIssue) return null;

  const personalInfo = sectionData["personal-info"] as PersonalInfoData | undefined;
  if (!personalInfo?.dateOfBirth || Object.keys(personalFactErrors(personalInfo, segmentation.filingStatus, state.taxYear)).length) return null;
  const w2Data = sectionData["income-w2"];
  const seData = sectionData["income-self-employment"];
  const investData = sectionData["income-investments"];
  const retirementData = sectionData["income-retirement"];
  const rentalData = sectionData["income-rental"] as { entries: RentalPropertyEntryData[] } | undefined;
  const socialSecurityData = sectionData["income-social-security"] as SocialSecurityData | undefined;
  const socialSecurityContext = guidedSocialSecurityFactContext(state);
  const unemploymentData = sectionData["income-unemployment"] as UnemploymentData | undefined;
  const deductionData = sectionData["deductions"] as DeductionData | undefined;
  const adjustmentData = sectionData["adjustments"] as AdjustmentData | undefined;
  const creditsData = sectionData["credits"] as CreditsData | undefined;
  const vehicles = creditsData?.vehicles;
  const commercialOriginal = vehicles?.commercialOriginal;
  let commercialWorkpaper: ReturnType<typeof reviewCommercialVehicleWorkpaper>["packet"];
  let form8936: GuidedTaxInputSources["form8936"];
  const otherTaxesData = sectionData["other-taxes"] as OtherTaxesData | undefined;
  const paymentData = sectionData["payments"] as PaymentData | undefined;
  const stateReturnData = sectionData["state-return"] as StateReturnData | undefined;

  const careBenefitSources = guidedCareBenefitSources(w2Data?.entries, seData?.businessFacts, seData?.expenses);
  const educationDistributionContext = guidedEducationDistributionContext(state);
  let loanEducation: StudentLoanEducationSources = [];
  let form3903: ReturnType<typeof buildMovingExpenses>;
  let standardMileage: ReturnType<typeof readGuidedBusinessMileage>;
  let professionalWagering: ReturnType<typeof readGuidedProfessionalWagering>;
  let homeOffice: ReturnType<typeof buildGuidedRenterHomeOffice>;
  let form8880: ReturnType<typeof buildGuidedSaversCredit>;
  let form8911: ReturnType<typeof buildGuidedPersonalEvCharger>;
  let form8919Sources: ReturnType<typeof buildGuidedForm8919ReasonA>;
  let paymentFacts: ReturnType<typeof allPaymentFacts>;
  let reitPtpLossSource: ReturnType<typeof buildGuidedReitPtpLossSource>;
  let ordinaryAtRiskK1: ReturnType<typeof buildGuidedForm6198PartII>;
  let ordinaryAtRiskScheduleC: ReturnType<typeof buildGuidedScheduleCForm6198>;
  let educationCreditRecapture2026: ReturnType<typeof buildGuidedEducationRecapture>;
  try {
    educationCreditRecapture2026 = buildGuidedEducationRecapture(creditsData?.educationRecapture, state.taxYear, segmentation.filingStatus, personalInfo.ssn);
    reitPtpLossSource = buildGuidedReitPtpLossSource(state);
    form8919Sources = buildGuidedForm8919ReasonA(state);
    form3903 = buildMovingExpenses(state);
    form8911 = buildGuidedPersonalEvCharger(creditsData?.personalEvCharger, state.taxYear, segmentation.filingStatus);
    assertKnownFacts(royaltySourceFactErrors(state));
    if(sectionData['additional-deductions']?.rrtaPayrollSources)buildTipIncomeSourceOriginals(sectionData['additional-deductions']?.tipIncomeAccounts,segmentation.filingStatus,state.taxYear,w2Data?.entries);
    else assertKnownFacts(tipIncomeFactErrors(state));
    assertKnownFacts(schedule1AFactErrors(state));
    assertKnownFacts(w2FactErrors(w2Data?.entries, segmentation.filingStatus, state.taxYear));
    assertKnownFacts(combatPayElectionErrors(w2Data?.entries, w2Data?.combatPayElection, segmentation.filingStatus));
    assertKnownFacts(investmentFactErrors(investData, segmentation.filingStatus, state.taxYear, stateReturnData, segmentation.stateCode, personalInfo, qofDiscovery.answer === false));
    assertKnownFacts(businessFactErrors(seData, segmentation.filingStatus, w2Data?.entries, stateReturnData, state.taxYear, state));
    ordinaryAtRiskScheduleC = buildGuidedScheduleCForm6198(seData, state.taxYear);
    homeOffice = buildGuidedOwnedHomeOffice(seData?.businessFacts?.homeOfficeOwned, state)
      ?? buildGuidedRenterHomeOffice(seData?.businessFacts?.homeOfficeRenter, state.taxYear, segmentation.stateCode);
    if (creditsData?.saversCredit) form8880 = buildGuidedSaversCredit(creditsData.saversCredit, guidedSaversCreditContext(state));
    standardMileage = readGuidedBusinessMileage(seData, state);
    professionalWagering = seData && readGuidedProfessionalWagering(seData, state);
    assertKnownFacts(rentalFactErrors(rentalData?.entries, segmentation.filingStatus, state.taxYear, segmentation.stateCode, personalInfo));
    if (state.taxYear === 2026 && deductionData?.method !== "standard"
      && rentalData?.entries.some(entry => entry.rentalUseAllocationSources?.residenceWorksheet)) {
      throw new Error("This residence worksheet requires an explicit standard deduction election.");
    }
    assertKnownFacts(nonitemizedElectionFactErrors(state));
    assertKnownFacts(deductionAmountYearErrors(deductionData, state.taxYear));
    const paidThroughDate = state.taxYear === 2026 ? currentLocalCivilDate() : undefined;
    assertKnownFacts(deductionFactErrors(deductionData, state.taxYear, segmentation.filingStatus, personalInfo.spouse, paidThroughDate));
    assertKnownFacts(investmentInterestFactErrors(deductionData, investData?.childElections, state.taxYear));
    assertKnownFacts(charitableCarryoverFactErrors(deductionData?.charitableCarryoverSources, state.taxYear, segmentation.filingStatus, personalInfo));
    assertKnownFacts(nonW2TaxAllocationErrors(state));
    paymentFacts = allPaymentFacts(paymentData, state.taxYear, segmentation.filingStatus);
    assertKnownFacts(paymentFacts.errors);
    assertKnownFacts(estimatedTaxFactErrors(paymentData, state.taxYear, segmentation.filingStatus));
    assertKnownFacts(minimumTaxCreditFactErrors(creditsData?.minimumTaxCredit, state.taxYear, segmentation.filingStatus, personalInfo));
    assertKnownFacts(retirementFactErrors(retirementData?.entries, true, segmentation.filingStatus, state.taxYear, stateReturnData, { data: retirementData?.basisSources, personal: personalInfo, adjustments: adjustmentData }, creditsData));
    assertKnownFacts(socialSecurityFactErrors(socialSecurityData, socialSecurityContext));
    assertKnownFacts(unemploymentFactErrors(unemploymentData, segmentation.filingStatus, state.taxYear, personalInfo, stateReturnData, deductionData, segmentation.stateCode, socialSecurityData));
    assertKnownFacts(savingsBondFactErrors(creditsData?.savingsBondEducation, state.taxYear, segmentation.filingStatus, investData?.interestEntries, personalInfo));
    assertKnownFacts(educationFactErrors(creditsData, state.taxYear, segmentation.filingStatus, personalInfo));
    assertKnownFacts(educationDistributionFactErrors(creditsData?.educationDistributions, state.taxYear, segmentation.filingStatus,
      buildActualEducationInput(creditsData, state.taxYear, segmentation.filingStatus, personalInfo),
      educationDistributionContext));
    if (adjustmentData?.studentLoanFacts || creditsData?.educationDistributions?.expenses?.some(expense => expense.category === "student_loan")) loanEducation = studentLoanEducationSources(creditsData, segmentation.filingStatus, state.taxYear, personalInfo, adjustmentData?.studentLoanFacts, educationDistributionContext);
    assertKnownFacts(studentLoanFactErrors(adjustmentData, segmentation.filingStatus, state.taxYear, loanEducation, segmentation.lifeEvents.includes("student-loans")));
    assertKnownFacts(healthInsuranceSourceErrors(state));
    assertKnownFacts(foreignIncomeFactErrors(state));
    assertKnownFacts(netOperatingLossFactErrors(adjustmentData?.netOperatingLossSources, state.taxYear, segmentation.filingStatus, personalInfo, segmentation.lifeEvents.includes("net-operating-loss"), deductionData, adjustmentData?.k1LossSources, adjustmentData?.codNolSources?.attributeSources));
    ordinaryAtRiskK1 = buildGuidedForm6198PartII(state);
    assertKnownFacts(k1LossSourceFactErrors(state));
    assertKnownFacts(k1CharitableSourceFactErrors(state));
    assertKnownFacts(cryptoDonationFactErrors(deductionData?.cryptoDonations, state.taxYear));
    assertKnownFacts(currentLossOriginFactErrors(state));
    assertKnownFacts(codNolFactErrors(state));
    assertKnownFacts(codPrincipalResidenceFactErrors(state));
    assertKnownFacts(premiumTaxCreditFactErrors(state));
    assertKnownFacts(adjustmentFactErrors(adjustmentData, segmentation.filingStatus, state.taxYear, loanEducation, personalInfo));
    assertKnownFacts(educatorFactErrors(adjustmentData, segmentation.filingStatus, state.taxYear, segmentation.lifeEvents.includes("educator-expenses")));
    assertKnownFacts(educatorBondFactErrors(state));
    assertKnownFacts(hsaFactErrors(adjustmentData?.hsaAccounts, segmentation.filingStatus, state.taxYear, w2Data?.entries ?? [], personalInfo, segmentation.lifeEvents.includes("hsa-contributions")));
    assertKnownFacts(householdFactErrors(otherTaxesData, state.taxYear));
    assertKnownFacts(guidedNiitFactErrors(otherTaxesData?.niitSources, retirementData?.entries, state.taxYear, segmentation.filingStatus));
    assertKnownFacts(guidedForeignTaxFactErrors(otherTaxesData?.foreignTaxElection, investData, state.taxYear, segmentation.filingStatus, foreignCreditKnownFacts(state), state));
    assertKnownFacts(statePaymentFactErrors(stateReturnData, state.taxYear, segmentation.stateCode));
    assertKnownFacts(careBenefitsFactErrors(creditsData?.dependentCareBenefits, state.taxYear, segmentation.filingStatus,
      careBenefitSources, personalInfo?.dependents));
    assertKnownFacts(careFactErrors(creditsData?.dependentCare, segmentation.filingStatus,
      { data: creditsData?.dependentCareBenefits, year: state.taxYear, sources: careBenefitSources, personal: personalInfo }, personalInfo?.dependents));
    assertKnownFacts(energyFactErrors(creditsData?.energy, state.taxYear, segmentation.filingStatus));
    if (commercialOriginal !== undefined) {
      if (vehicles?.entries.length || commercialVehicleOriginalFactError(vehicles, state.taxYear)) return null;
      commercialWorkpaper = reviewCommercialVehicleWorkpaper(commercialOriginal, guidedCommercialScheduleCContext(state)).packet;
      if (!commercialWorkpaper) return null;
      form8936 = commercialWorkpaper.form8936;
    } else {
      form8936 = buildVehicleCreditInput(vehicles, state.taxYear, segmentation.filingStatus);
    }
    assertKnownFacts(adoptionFactErrors(creditsData?.adoption, state.taxYear, segmentation.filingStatus, personalInfo, w2Data?.entries));
  } catch { return null; }

  const stateCode = segmentation.stateCode;
  const w2s = buildW2Inputs(w2Data?.entries);
  const necs = buildNecInputs(seData?.necEntries);
  const cardTipStatement = buildGuidedCardTipSource(seData, state.taxYear, segmentation.filingStatus);
  const scheduleCBusiness = buildScheduleCInput(
    seData?.necEntries, seData?.manualGrossReceipts, seData?.expenses, seData?.qbiMateriallyParticipated,
    seData?.businessFacts, standardMileage?.packet, professionalWagering?.ledger,
    homeOffice,
  );
  const scheduleC = scheduleCBusiness && ordinaryAtRiskScheduleC
    ? { ...scheduleCBusiness, form6198PartII2026: ordinaryAtRiskScheduleC }
    : scheduleCBusiness;
  // The admitted card statement has one matching ledger receipt total and no other reported receipts.
  if (cardTipStatement && scheduleC) scheduleC.grossReceipts = parseGuidedCurrency(seData?.manualGrossReceipts).toFixed();
  let actualGoodwill:ReturnType<typeof buildGuidedGoodwill>;
  let actualMacrs:ReturnType<typeof buildGuidedMacrsAssets>;
  let passengerForm:ReturnType<typeof buildGuidedPassengerForm>;
  try{actualGoodwill=buildGuidedGoodwill(seData?.businessFacts,state.taxYear,seData?.expenses.otherExpenses,!!rentalData?.entries?.length||!!sectionData["income-royalties"]);actualMacrs=buildGuidedMacrsAssets(seData?.businessFacts,state.taxYear,!!rentalData?.entries?.length||!!sectionData["income-royalties"]);passengerForm=buildGuidedPassengerForm(seData?.businessFacts,state.taxYear);}catch{return null;}
  if(actualMacrs&&scheduleC){scheduleC.sourceFacts={...scheduleC.sourceFacts,depreciation:actualMacrs.depreciation};}

  if(actualGoodwill&&scheduleC){scheduleC.sourceFacts={...scheduleC.sourceFacts,amortization:actualGoodwill.amortization};}

  const form1099Int = buildInterestInputs(investData?.interestEntries, state.taxYear);
  const form1099OID = buildOidInputs(investData?.oidEntries, segmentation.filingStatus, state.taxYear, stateCode);
  const form1099Div = buildDividendInputs(investData?.dividendEntries, state.taxYear, segmentation.filingStatus, !!personalInfo?.spouse);
  const form1099B = buildBrokerageInputs(investData?.brokerageEntries);
  const form1099DA = buildDigitalAssetInputs(investData?.digitalAssetEntries, segmentation.filingStatus, state.taxYear, personalInfo, form1099B, { interestEntries: investData?.interestEntries, oidEntries: investData?.oidEntries, filingStatus: segmentation.filingStatus, taxYear: state.taxYear, stateCode });
  const retirementEntries = retirementData?.entries;
  const form1099R = buildRetirementInputs(retirementEntries, segmentation.filingStatus, state.taxYear, stateReturnData, { data: retirementData?.basisSources, personal: personalInfo, adjustments: adjustmentData });
  const firstHomeEntry = retirementEntries?.find(entry => entry.code1IraFirstHomeSource !== undefined);
  const educationEntry = retirementEntries?.find(entry => entry.code1IraEducationSource !== undefined);
  const iraExceptionOwnerBirthDate = firstHomeEntry || educationEntry
    ? guidedDatedRetirementOwnerBirthDate(retirementEntries, segmentation.filingStatus, state.taxYear, personalInfo.dateOfBirth, !!retirementData?.basisSources)
    : undefined;
  const form5329FirstHomeSource = firstHomeEntry?.code1IraFirstHomeSource
    ? buildGuidedFirstHomeSource(firstHomeEntry.code1IraFirstHomeSource, guidedCode1IraOriginal(firstHomeEntry, iraExceptionOwnerBirthDate))
    : undefined;
  const primaryFirstName = combineGivenNameWithMiddleInitial(personalInfo.firstName, personalInfo.middleName);
  if (commercialWorkpaper) {
    if (!scheduleC?.sourceFacts) return null;
    const proof = commercialWorkpaper.scheduleC;
    scheduleC.sourceFacts = { ...scheduleC.sourceFacts, section45WFirstYear: {
      ...proof, owner: { ...proof.owner, firstName: primaryFirstName },
    } };
  }
  const educationOwnerFingerprint = educationEntry ? guidedIraEducationOwnerFingerprint({
    firstName: primaryFirstName, lastName: personalInfo.lastName, ssn: personalInfo.ssn,
  }) : undefined;
  const form5329EducationSource = educationEntry?.code1IraEducationSource && educationOwnerFingerprint
    ? { ...buildGuidedIraEducationSource(educationEntry.code1IraEducationSource, guidedCode1IraEducationOriginal(
      educationEntry, iraExceptionOwnerBirthDate, guidedIraEducationOwnerFingerprint(personalInfo),
    ), creditsData), ownerFingerprint: educationOwnerFingerprint }
    : undefined;
  const iraBasisSources = buildGuidedIraBasisSources(retirementData?.basisSources, retirementData?.entries, state.taxYear, segmentation.filingStatus, personalInfo, adjustmentData);
  const rentalProperties = buildRentalPropertyInputs(rentalData?.entries);
  const rentalCarryovers = buildGuidedRentalCarryovers(rentalData?.entries, state.taxYear, segmentation.filingStatus, personalInfo);
  const scheduleDInputs = buildGuidedScheduleDInputs(investData, state.taxYear, segmentation.filingStatus, personalInfo);
  const benefitOriginals = buildGuidedCashFarmBenefitOriginals(unemploymentData?.cashFarm, socialSecurityData, state.taxYear, segmentation.filingStatus, personalInfo);
  const formSSA1099 = benefitOriginals?.map(original => original.input) ?? buildSocialSecurityInputs(socialSecurityData, socialSecurityContext);
  const formRRB1099 = buildRailroadSocialSecurityInputs(socialSecurityData, socialSecurityContext);
  const form1099G = buildUnemploymentInputs(unemploymentData, { taxYear: state.taxYear, filingStatus: segmentation.filingStatus, personalInfo, stateData: stateReturnData, deductions: deductionData, stateCode, socialSecurity: socialSecurityData });
  const scheduleF = buildGuidedCashFarm(unemploymentData?.cashFarm, form1099G, state.taxYear, segmentation.filingStatus, personalInfo, stateCode, benefitOriginals);
  const mortgageInputs = buildGuidedMortgageInputs(deductionData, state.taxYear, segmentation.filingStatus, personalInfo.spouse);
  let royaltyInputs: ReturnType<typeof buildGuidedRoyaltySources>;
  try { royaltyInputs = buildGuidedRoyaltySources(state, "form1099Misc" in mortgageInputs ? mortgageInputs.form1099Misc : undefined); } catch { return null; }
  try { royaltyInputs={...royaltyInputs,form1099Misc:buildGuidedZeroIncomeMiscSources(state,royaltyInputs.form1099Misc)}; } catch { return null; }
  if (cardTipStatement && royaltyInputs.form1099Misc?.length) return null;
  if (form8919Sources && (necs.length > 0 || royaltyInputs.form1099Misc?.length || scheduleC)) return null;
  let scheduleA: ReturnType<typeof buildScheduleAInput>;
  try {
    scheduleA = buildScheduleAInput(deductionData, stateReturnData, retirementData?.entries, state.taxYear, { state, originals: royaltyInputs.form1099Misc });
  } catch { return null; }
  const donations = buildDonationsInput(deductionData, state.taxYear);
  const adjustments = buildAdjustmentsInput(adjustmentData, state.segmentation.filingStatus, state.taxYear, loanEducation, personalInfo);
  const studentLoans = buildStudentLoanInputs(adjustmentData?.studentLoanFacts, segmentation.filingStatus, state.taxYear, loanEducation, adjustmentData?.studentLoanInterest);
  const ira = adjustmentData?.iraContributions;
  const iraDeductionWorksheet = ira ? {
    sourceFactsConfirmed: ira.sourceFactsConfirmed ?? undefined,
    primaryContributions: toDecimalString(ira.primaryContributions),
    primaryIsActiveParticipant: ira.primaryIsActiveParticipant as boolean,
    primaryCompensation: toOptionalDecimalString(ira.primaryCompensation),
    primaryRothContributions: toOptionalDecimalString(ira.primaryRothContributions),
    primarySection501c18Contributions: toOptionalDecimalString(ira.primarySection501c18Contributions),
    ...(personalInfo.spouse && (segmentation.filingStatus === "mfj" || segmentation.filingStatus === "mfs") ? {
      spouseIsActiveParticipant: ira.spouseIsActiveParticipant as boolean,
    } : {}),
    ...(segmentation.filingStatus === "mfj" ? {
      spouseCompensation: toOptionalDecimalString(ira.spouseCompensation),
      spouseRothContributions: toOptionalDecimalString(ira.spouseRothContributions),
      spouseSection501c18Contributions: toOptionalDecimalString(ira.spouseSection501c18Contributions),
    } : {}),
    ...(hasEnteredAmount(ira.spouseContributions) ? { spouseContributions: toDecimalString(ira.spouseContributions) } : {}),
  } : undefined;
  const dependentCare = buildDependentCareInput(creditsData, segmentation.filingStatus, state.taxYear, careBenefitSources, personalInfo);
  const dependentCareBenefits = buildCareBenefitsInput(creditsData?.dependentCareBenefits, state.taxYear, segmentation.filingStatus, careBenefitSources);
  const educationExpenses = buildActualEducationInput(creditsData, state.taxYear, segmentation.filingStatus, personalInfo);
  const savingsBondInputs = buildSavingsBondInputs(creditsData?.savingsBondEducation, state.taxYear, segmentation.filingStatus, investData?.interestEntries, personalInfo);
  const educationDistributions = buildEducationDistributionInputs(creditsData?.educationDistributions, state.taxYear, segmentation.filingStatus, educationExpenses, educationDistributionContext);
  const energyCredits = buildEnergyCreditsInput(creditsData, state.taxYear, segmentation.filingStatus);
  const scheduleH = buildScheduleHInput(otherTaxesData, state.taxYear);
  const usesDedicatedReceipts = usesDedicatedStatePaymentReceipts(segmentation.stateCode);
  const supportsEstimateApplication = !usesDedicatedReceipts || (state.taxYear === 2025 && segmentation.stateCode === "OH");
  const form2210 = buildEstimatedTaxFacts(paymentData, state.taxYear, segmentation.filingStatus);
  const balanceDueReceiptGroups = new Set(form2210?.returnPayments
    ?.filter(payment => payment.receiptReference)
    .map(payment => `${payment.date}:${payment.amount}`));
  const estimatedPayments = [
    ...federalPaymentInputs(paymentData?.estimatedPayments, paymentFacts.calculationReferences.estimate, balanceDueReceiptGroups),
    ...(stateReturnData?.stateEstimatedPayments ?? []).map((entry) => {
      const taxYear = supportsEstimateApplication ? confirmedStateEstimatedPaymentYear(entry) : undefined;
      return {
        date: entry.date,
        amount: toDecimalString(entry.amount),
        type: "state" as const,
        state: entry.state,
        ...(taxYear !== undefined ? { application: { taxYear, confirmed: true as const } } : {}),
      };
    }),
  ];
  const extensionPayments = federalPaymentInputs(paymentData?.extensionPayments, paymentFacts.calculationReferences.extension, balanceDueReceiptGroups, "extension");
  const priorYearAppliedCredits = (paymentData?.priorYearAppliedCredits ?? []).map(entry => ({
    sourceTaxYear: Number(entry.sourceTaxYear), amount: toDecimalString(entry.amount), type: "federal" as const,
    ...(state.taxYear === 2026 && entry.priorReturnOwner ? { priorReturnOwner: entry.priorReturnOwner } : {}),
  }));
  const paymentAdjustments = { estimatedTaxPayments: estimatedPayments, extensionPayments, priorYearAppliedCredits };
  const form172 = buildCurrentLossOrigin(adjustmentData?.currentLossOrigin, state);
  const codSources = buildGuidedCodNol(adjustmentData?.codNolSources, state);
  const residenceCodSources = buildGuidedCodPrincipalResidence(adjustmentData?.codPrincipalResidenceSources, state);
  const k1Sources = buildGuidedK1CharitableSources(state);
  const originalK1s = k1Sources?.scheduleK1 ?? (ordinaryAtRiskK1 ? [ordinaryAtRiskK1]
    : otherTaxesData?.foreignTaxElection?.qualifiedK3Statements?.length ? buildGuidedForeignTaxK3Sources(state) : undefined);
  const cryptoDonations = buildGuidedCryptoDonations(deductionData?.cryptoDonations, state.taxYear);
  const currentCapitalCarry = form172?.capitalSources?.priorCapitalLosses;

  const healthInsurance = buildHealthInsuranceInput(adjustmentData?.healthInsuranceFacts, segmentation.filingStatus, state.taxYear, adjustmentData?.selfEmployedHealthInsurance);
  const eic = buildGuidedEicClaimantEligibility(personalInfo, segmentation.filingStatus, state.taxYear);
  const scheduleBPartThree = buildGuidedScheduleBPartThree(state);
  let builtForeignIncome: ReturnType<typeof buildForeignIncomeInput>;
  let input: GuidedTaxInputSources = {
    taxpayer: {
      taxYear: state.taxYear,
      filingStatus: mapFilingStatus(segmentation.filingStatus),
      primary: {
        firstName: primaryFirstName,
        lastName: personalInfo.lastName,
        ssn: personalInfo.ssn,
        dateOfBirth: personalInfo.dateOfBirth,
        usResidencyMonths: Number(personalInfo.usResidencyMonths),
        employmentValidSsnIssuedByDueDate: personalInfo.employmentValidSsnIssuedByDueDate ?? undefined,
        tinIssuedByDueDate: personalInfo.tinIssuedByDueDate ?? undefined,
      },
      spouse: (segmentation.filingStatus === "mfj" || segmentation.filingStatus === "mfs") && personalInfo.spouse
        ? { ...personalInfo.spouse, usResidencyMonths: Number(personalInfo.spouse.usResidencyMonths), employmentValidSsnIssuedByDueDate: personalInfo.spouse.employmentValidSsnIssuedByDueDate ?? undefined, tinIssuedByDueDate: personalInfo.spouse.tinIssuedByDueDate ?? undefined } : undefined,
      livedWithSpouseAtAnyTimeDuringYear: personalInfo?.livedWithSpouseAtAnyTimeDuringYear,
      stateResidency: form8919Sources?.originalNec ? personalInfo.stateResidency ?? undefined : personalInfo.stateResidency,
      address: {
        street: personalInfo.addressLine1,
        apt: personalInfo.addressLine2 || undefined,
        city: personalInfo.city,
        state: personalInfo.state,
        zip: personalInfo.zip,
      },
      dependents: buildDependents(personalInfo?.dependentCount, personalInfo?.dependents, personalInfo?.eicSeparatedSpouseSources,
        personalInfo?.eicRecertificationSources, segmentation.filingStatus === "qss" ? state.taxYear : undefined),
    },
    w2s,
    ...(scheduleBPartThree ? { scheduleBPartThree } : {}),
    form2210,
    form2555: builtForeignIncome = buildForeignIncomeInput(adjustmentData?.foreignIncome, state),
    ...(form3903 === undefined ? {} : { form3903 }),
    netOperatingLoss: buildGuidedNetOperatingLoss(adjustmentData?.netOperatingLossSources, state.taxYear, segmentation.filingStatus, personalInfo, deductionData, adjustmentData?.k1LossSources, adjustmentData?.codNolSources?.attributeSources),
    ...(cryptoDonations !== undefined ? { cryptoIncome: { donations: cryptoDonations } } : {}),
    scheduleK1: buildGuidedCurrentMtcOriginals(codSources?.form982AttributeSources?.currentMinimumTaxCredit?.sourceYearCalculation, originalK1s),
    qbiLossSources: k1Sources?.qbiLossSources,
    k1CharitableSources: k1Sources?.k1CharitableSources,
    form172,
    ...codSources,
    ...residenceCodSources,
    section1202Sources: buildGuidedQsbsSources(investData, state.taxYear, segmentation.filingStatus, personalInfo),
    form8801: buildMinimumTaxCreditInput(creditsData?.minimumTaxCredit, state.taxYear, segmentation.filingStatus, personalInfo),
    schedule1A: buildSchedule1AInput(sectionData["additional-deductions"]?.schedule1A, state),
    form4137ByOwner: (sectionData['additional-deductions']?.rrtaPayrollSources?buildTipIncomeSourceOriginals:buildTipIncomeInputs)(sectionData["additional-deductions"]?.tipIncomeAccounts, segmentation.filingStatus, state.taxYear, w2Data?.entries),
    ...(form8919Sources ? { form8919: form8919Sources.form8919 } : {}),
    ...buildHsaInputs(adjustmentData?.hsaAccounts, personalInfo),
    form7206: healthInsurance,
    form1099Nec: form8919Sources?.originalNec ? [form8919Sources.originalNec] : necs,
    ...(cardTipStatement ? { form1099K: [cardTipStatement] } : {}),
    ...(professionalWagering?.forms ? { formW2G: professionalWagering.forms } : {}),
    scheduleC: scheduleC ?? undefined,
    form4562:actualGoodwill?.form4562 ?? actualMacrs?.form4562 ?? passengerForm,
    form1099Int,
    form8814: buildGuidedChildElections(investData?.childElections, state.taxYear),
    qofDispositionFacts: buildGuidedQofFacts(investData?.qofDispositionFacts, state.taxYear),
    ...scheduleDInputs,
    priorYear: scheduleDInputs.priorYear || currentCapitalCarry || rentalCarryovers.length || k1Sources?.suspendedPassiveLosses.length || k1Sources?.priorQbiCarry || reitPtpLossSource ? {
      ...scheduleDInputs.priorYear,
      ...k1Sources?.priorQbiCarry,
      ...(reitPtpLossSource ? { reitPtpLossSource } : {}),
      ...(currentCapitalCarry ? { shortTermCapitalLoss: currentCapitalCarry.shortTermCapitalLoss, longTermCapitalLoss: currentCapitalCarry.longTermCapitalLoss } : {}),
      ...(rentalCarryovers.length || k1Sources?.suspendedPassiveLosses.length ? { suspendedPassiveLosses: [...rentalCarryovers, ...(k1Sources?.suspendedPassiveLosses ?? [])] } : {}),
    } : undefined,
    form1099OID,
    paResidentReturn: stateCode === "PA" && form1099OID.length ? { scheduleA: { oidSources: buildPaOidSources(investData?.oidEntries) } } : undefined,
    form1099Div,
    form1099B,
    form1099DA,
    form1099R,
    ...(form5329FirstHomeSource ? { form5329FirstHomeSource } : {}),
    ...(form5329EducationSource ? { form5329EducationSource } : {}),
    iraBasisSources,
    form8960Sources: buildGuidedNiitSources(otherTaxesData?.niitSources, retirementData?.entries, state.taxYear, segmentation.filingStatus),
    foreignTaxElection: buildGuidedForeignTaxElection(otherTaxesData?.foreignTaxElection, investData, state.taxYear, segmentation.filingStatus, foreignCreditKnownFacts(state), state),
    formSSA1099,
    formRRB1099,
    socialSecurityFacts: formSSA1099.length + formRRB1099.length ? { puertoRicoIncomeExclusion: toDecimalString(socialSecurityData?.puertoRicoIncomeExclusion), americanSamoaIncomeExclusion: toDecimalString(socialSecurityData?.americanSamoaIncomeExclusion), sourceFactsConfirmed: socialSecurityData?.sourceFactsConfirmed ?? undefined } : undefined,
    socialSecurityLumpSumElection: formSSA1099.length + formRRB1099.length ? buildSocialSecurityElectionInput(socialSecurityData) : undefined,
    form1099G,
    ...(scheduleF ? { scheduleF } : {}),
    taxableRefundWorksheet: unemploymentData?.refundRecoveries ? undefined : buildGuidedTaxRefund(unemploymentData?.taxRefund, unemploymentEntries(unemploymentData).filter(isStartedUnemployment), state.taxYear, segmentation.filingStatus, personalInfo, deductionData),
    rentalProperties,
    scheduleA,
    ...mortgageInputs,
    ...royaltyInputs,
    donations,
    charitableCarryoverSources: buildGuidedCharitableCarryover(deductionData?.charitableCarryoverSources, state.taxYear, segmentation.filingStatus, personalInfo),
    childTaxCredit: personalInfo.childTaxCredit ? {
      bonaFidePuertoRicoResident: personalInfo.childTaxCredit.bonaFidePuertoRicoResident ?? undefined,
      ...(hasEnteredAmount(personalInfo.childTaxCredit.possessionIncomeExclusion) || hasEnteredAmount(personalInfo.childTaxCredit.puertoRicoExcludedIncome) || hasEnteredAmount(personalInfo.childTaxCredit.form4563ExcludedIncome) ? childCreditExclusionValues(personalInfo.childTaxCredit) : {}),
      ...(hasEnteredAmount(personalInfo.childTaxCredit.nonTaxableCombatPayElection) ? { nonTaxableCombatPayElection: toDecimalString(personalInfo.childTaxCredit.nonTaxableCombatPayElection) } : {}),
    } : undefined,
    dependentCare,
    dependentCareBenefits,
    ...(form8880 ? { form8880 } : {}),
    eic: w2Data?.combatPayElection === undefined ? eic : { ...eic, combatPayElection: w2Data.combatPayElection },
    standardDeductionFacts: buildStandardDeductionFacts(personalInfo?.standardDeductionFacts, segmentation.filingStatus, state.taxYear, personalInfo),
    deductionElection: deductionData?.method ?? "automatic",
    ...buildGuidedInvestmentInterestInputs(deductionData, investData?.childElections, state.taxYear),
    amtCapitalGains: buildEstimatedInvestmentAmtCapitalGains(paymentData?.estimatedTaxFacts?.investmentElectionSources, state.taxYear),
    educationExpenses,
    ...(educationCreditRecapture2026 ? { educationCreditRecapture2026 } : {}),
    ...educationDistributions,
    ...savingsBondInputs,
    ...buildPremiumTaxCreditInputs(creditsData?.premiumTaxCredit, state.taxYear, segmentation.filingStatus, personalInfo, healthInsurance),
    ...studentLoans,
    energyCredits,
    ...(form8911 ? { form8911 } : {}),
    form8936,
    form8839: buildAdoptionInput(creditsData?.adoption, state.taxYear, segmentation.filingStatus, personalInfo, w2Data?.entries),
    scheduleH,
    iraDeductionWorksheet,
    adjustments: adjustments
      ? {
          ...adjustments,
          ...paymentAdjustments,
        }
      : estimatedPayments.length + extensionPayments.length + priorYearAppliedCredits.length > 0
        ? paymentAdjustments
        : undefined,
  };
  // This finite canonical method rejects any additional activity composition.
  // Normalize only the empty-source standard choice (default or explicitly
  // selected; the raw shape is identical) and the known no-child false/zero
  // object. Other entered/unknown meaning keeps the full-input guard closed.
  if (builtForeignIncome?.sourceMapping?.rows?.some(row => row.allForeignCapitalLoss !== undefined)) {
    const child = personalInfo.childTaxCredit;
    const childKeys = new Set(["bonaFidePuertoRicoResident", "puertoRicoExcludedIncome", "form4563ExcludedIncome", "possessionIncomeExclusion"]);
    const zeroOriginal = (value: unknown) => typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value) && new Decimal(value).isZero();
    const noDependents = personalInfo.dependentCount === "0" && personalInfo.dependents?.length === 0;
    const defaultChild = child !== undefined && child !== null
      && Object.keys(child).every(key => childKeys.has(key)) && child.bonaFidePuertoRicoResident === false
      && zeroOriginal(child.puertoRicoExcludedIncome) && zeroOriginal(child.form4563ExcludedIncome)
      && (child.possessionIncomeExclusion === undefined || zeroOriginal(child.possessionIncomeExclusion));
    if (noDependents && defaultChild) input.childTaxCredit = undefined;
    const defaultDeductionKeys = new Set(["method", "medicalExpenses", "stateLocalTaxes", "realEstateTaxes", "mortgageInterest", "charitableContributions", "casualtyLosses", "otherItemized"]);
    if (noDependents && (child === undefined || defaultChild) && input.deductionElection === "standard" && deductionData?.method === "standard"
      && Object.entries(deductionData).every(([key, value]) => defaultDeductionKeys.has(key) && (key === "method" ? value === "standard" : value === ""))) input.deductionElection = undefined;
  }
  if(seData?.businessFacts?.depreciationMethod==='passenger'||seData?.businessFacts?.passengerSources){try{const bound=bindGuidedPassengerInput(input,seData.businessFacts,capturePassenger);if(!bound)return null;Object.assign(input,bound.input);}catch(error){if(capturePassenger)throw error;return null;}}
  if(input.scheduleC?.sourceFacts || input.scheduleC?.expenses?.businessInterest){try{calculateScheduleCSourceFacts(input as Parameters<typeof calculateScheduleCSourceFacts>[0],input.scheduleC);}catch{return null;}}
  if (ordinaryAtRiskScheduleC || (standardMileage && input.scheduleC?.sourceFacts?.interest)) {
    try { calculateScheduleC(TaxYearInputSchema.parse(input)); }
    catch { return null; }
  }
  if (input.w2s.some(entry => entry.stateLocalSources !== undefined)) {
    try {
      // This invocation already validated the personal and W-2 facts and converted the entries.
      const context = currentW2RowContext(personalInfo, segmentation.filingStatus, state.taxYear, w2s);
      context.w2s.forEach((entry, index) => { if (entry.stateLocalSources !== undefined) assertW2StateLocalSources(context, index, entry.stateLocalSources); });
    } catch { return null; }
  }
  if (form8919Sources?.originalNec) {
    try { reconcileForm8919NecSources(TaxYearInputSchema.parse(input), currentLocalCivilDate()); }
    catch { return null; }
  }
  // Both exact-original proofs must observe the same canonical key inventory.
  // Refund custody already uses this JSON wire boundary; applying it once before
  // either combined proof avoids rewriting one packet's taxpayer/W2 originals.
  // Actual guided fields and retained raw snapshots are never rewritten here.
  if(sectionData['additional-deductions']?.rrtaPayrollSources&&unemploymentData?.refundRecoveries)input=JSON.parse(JSON.stringify(input)) as GuidedTaxInputSources;
  if(sectionData['additional-deductions']?.rrtaPayrollSources&&!captureRRTA){try{input.rrtaPayrollSources=bindGuidedRRTA(input,sectionData['additional-deductions'].rrtaPayrollSources,rrtaParentValues(state));}catch{return null;}}
  if(unemploymentData?.refundRecoveries && !captureRefund){try{const bound=bindGuidedRefundRecoveryInput(input,state);return {...input,taxpayer:{...bound.taxpayer,stateResidency:bound.taxpayer.stateResidency},form1099G:bound.form1099G,adjustments:bound.adjustments,taxableStateRefundRecoveries:bound.taxableStateRefundRecoveries};}catch{return null;}}
  return input;
}

// ── Preview metrics ─────────────────────────────────────────────────────────

/** Display-only validated SD100 figures; no raw private source packet or received-refund assertion. */
export interface SchoolDistrictPreviewMetrics {
  /** Spec: state/oh-sd-100-district-register.yaml#guided-preview. The page-3 column district, or the
   * non-taxing residence ('none'); earnedIncome carries that column's tax base (line 33 or line 23). */
  districtCode:string;districtName:string;taxYear:number;taxType:'earned_income'|'traditional'|'none';earnedIncome:string;tax:string;
  withholding:string;estimatedPayments:string;priorCredit:string;totalPayments:string;overpayment:string;
  outgoingCarryforward:string;refund:string;amountOwed:string;
}
/** Spec: state/pa-local-eit-final-return.yaml#guided-interview. Display-only Act 32 figures per municipality, or the hold. */
export type PALocalEITPreviewMetrics =
  | { status: 'held'; message: string }
  | { status: 'calculated'; taxYear: number; provisional: boolean; returns: Array<{ psdCode: string; municipality: string; collector: string | null;
      from: string; through: string; earnedIncome: string; tax: string; withholding: string; totalPayments: string; refund: string; creditNextYear: string; taxDue: string }> };
export interface SingleStatePreviewMetrics {
  kind?: 'single-return';
  schoolDistrict?:SchoolDistrictPreviewMetrics;
  paLocalEIT?: PALocalEITPreviewMetrics;
  stateCode: string;
  stateName: string;
  stateTax: string;
  stateRefund: string;
  /** Requested PA-40 line 30 amount when the 2025 refund minimum prevents issuance. */
  paNonpayableRefund?: string;
  stateAmountOwed: string;
  stateWithholding: string;
}

export interface SeparateStatePreviewMetrics{
 kind:'separate-returns';stateCode:string;stateName:string;
 returns:Array<{accountHolder:'primary'|'spouse';displayName?:string;filingChoice:'M';stateTax:string;stateRefund:string;paNonpayableRefund?:string;stateAmountOwed:string;stateWithholding:string}>;
}
export type StatePreviewMetrics=SingleStatePreviewMetrics|SeparateStatePreviewMetrics;
export function isSeparateStatePreview(value:StatePreviewMetrics|null|undefined):value is SeparateStatePreviewMetrics{return value?.kind==='separate-returns';}
export interface ProvisionalFederalEstimate {
  observedThrough: string;
  jointWageDividend?: true;
  socialSecurityOnly?: {
    scope: "observed-to-date" | "complete-year";
    filingReview: import("@/engine/forms/ordinary-social-security-only-2026-preview").SocialSecurityOnly2026FilingReview;
    exactWithholding: string;
  };
}
export interface GuidedPreviewMetrics {
  provisionalFederal?: ProvisionalFederalEstimate;
  totalIncome: string;
  agi: string;
  taxableIncome: string;
  totalTax: string;
  totalPayments: string;
  refund: string;
  amountOwed: string;
  selfEmploymentTax?: string;
  additionalMedicareTax?: string;
  netInvestmentIncomeTax?: string;
  state: StatePreviewMetrics | null;
}

// ── Guided → workspace fact sync ─────────────────────────────────────────

/**
 * Maps guided section data → seeded fact IDs and answer text.
 * Returns only facts that have meaningful data entered.
 */
export function buildGuidedFactAnswers(
  state: GuidedFlowState,
): { factId: string; answerText: string }[] {
  const answers: { factId: string; answerText: string }[] = [];

  // W-2 wages → "wages" and "withholding" facts
  const w2Data = state.sectionData["income-w2"] as { entries: W2EntryData[] } | undefined;
  if (w2Data?.entries) {
    const filled = w2Data.entries
      .map(stripPendingW2Suggestions)
      .filter((e) => hasValue(e.wages) || hasValue(e.federalWithheld));
    if (filled.length > 0) {
      const totalWages = filled.reduce((sum, e) => sum.plus(numVal(e.wages)), new Decimal(0));
      const totalWithheld = filled.reduce((sum, e) => sum.plus(numVal(e.federalWithheld)), new Decimal(0));
      answers.push({
        factId: "wages",
        answerText: `${filled.length} W-2(s) confirmed. Total wages: $${fmtNum(totalWages)}.`,
      });
      answers.push({
        factId: "withholding",
        answerText: `Federal withholding from ${filled.length} W-2(s): $${fmtNum(totalWithheld)}.`,
      });
    }
  }

  const seData = state.sectionData["income-self-employment"];
  if (seData && hasBusinessSourceData(seData)) {
    if (seData.businessFacts?.professionalWagering !== undefined) {
      let confirmed = false;
      try { confirmed = readGuidedProfessionalWagering(seData, state) !== undefined; }
      catch { /* A partial ledger is still private and requires review. */ }
      answers.push({ factId: "nonemployee-compensation", answerText: confirmed ? "Professional wagering gains confirmed from the annual ledger." : "Professional wagering gains still need ledger review." });
      answers.push({ factId: "schedule-c-expense-review", answerText: confirmed ? "Professional wagering losses and otherwise deductible expenses confirmed from the annual ledger." : "Professional wagering losses and expenses still need ledger review." });
    } else {
      const receipts = sumKnownBusinessAmounts([seData.manualGrossReceipts, ...seData.necEntries.filter(isStartedNec).map(entry => entry.nonemployeeCompensation)]);
      answers.push({ factId: "nonemployee-compensation", answerText: receipts === null ? "Business income source amounts still need review." : `Business gross receipts entered: $${fmtNum(receipts)}.` });
      answers.push({ factId: "schedule-c-expense-review", answerText: seData.businessFacts?.expensesReconciled === true ? "Business expense amounts and qualification checked against source records." : "Business expense amounts and qualification still need source review." });
    }
  }

  // Record source totals only when every contributing amount is known.
  const investData = state.sectionData["income-investments"];
  const sourceTotal = (values: Array<string | undefined>) => {
    if (!values.every(hasEnteredAmount)) return null;
    const total = sumGuidedDisplayAmounts(values);
    return total.isFinite() ? total : null;
  };
  if (investData) {
    const interest = investData.interestEntries.filter(isStartedInvestment);
    if (interest.length) {
      const total = sourceTotal(interest.flatMap(entry => [entry.interestIncome, entry.usSavingsBondInterest]));
      answers.push({ factId: "taxable-interest", answerText: total === null ? "Interest source records entered; some taxable amounts still need review." : `Taxable interest entered: $${fmtNum(total)}.` });
    }
    const dividends = investData.dividendEntries.filter(isStartedInvestment);
    if (dividends.length) {
      for (const [field, factId, label] of [["ordinaryDividends", "ordinary-dividends", "Ordinary dividends"], ["qualifiedDividends", "qualified-dividends", "Qualified dividends"], ["capitalGainDistributions", "capital-gain-distributions", "Capital gain distributions"]] as const) {
        const total = sourceTotal(dividends.map(entry => entry[field]));
        answers.push({ factId, answerText: total === null ? `${label} source records entered; some amounts still need review.` : `${label} entered: $${fmtNum(total)}.` });
      }
    }
    const transactions = investData.brokerageEntries.flatMap(entry => entry.transactions.filter(isStartedInvestment));
    const digitalTransactions = investData.digitalAssetEntries?.filter(isStartedDigitalAsset).flatMap(entry => entry.transactions ?? []) ?? [];
    if (transactions.length || digitalTransactions.length) {
      const total = sourceTotal([...transactions, ...digitalTransactions].map(entry => entry.proceeds));
      answers.push({ factId: "broker-proceeds", answerText: total === null ? "Broker source records entered; some proceeds still need review." : `Broker proceeds entered: $${fmtNum(total)}.` });
      answers.push({ factId: "cost-basis-review", answerText: transactions.every(transaction => transaction.sourceClassificationConfirmed === true) && digitalTransactions.every(row => row.basisFactsConfirmed === true) ? "Cost basis and sale classifications reviewed against source records in the guided interview." : "Cost basis and sale classifications still need source review." });
    }
  }

  // Retirement → "retirement-distribution-review"
  const retData = state.sectionData["income-retirement"];
  if (retData?.entries) {
    const filled = retData.entries.filter(isStartedRetirement);
    if (filled.length > 0) {
      const totalTaxable = sourceTotal(filled.map(entry => entry.taxableAmount));
      const complete = Object.keys(retirementFactErrors(filled, true, state.segmentation.filingStatus, state.taxYear, state.sectionData["state-return"], { data: retData.basisSources, personal: state.sectionData["personal-info"], adjustments: state.sectionData.adjustments }, state.sectionData.credits)).length === 0;
      const methodNotes = [];
      if (retData.basisSources) methodNotes.push("Form 8606 calculates taxable IRA amounts from separate-owner IRA basis history and account values. The original printed amounts are preserved.");
      if (filled.some(entry => entry.simplifiedMethod)) methodNotes.push("The Simplified Method worksheet calculates taxable pension amounts and preserves the original blank Box 2a.");
      answers.push({
        factId: "retirement-distribution-review",
        answerText: complete && methodNotes.length
          ? `${filled.length} retirement source record(s) confirmed. ${methodNotes.join(" ")}`
          : totalTaxable === null ? `${filled.length} retirement source record(s) entered. Taxable amounts still need review.` : `${filled.length} retirement source record(s) ${complete ? "confirmed" : "entered and need review"}. Taxable amount entered is $${fmtNum(totalTaxable)}.`,
      });
    }
  }

  // Social Security → "social-security-benefits-review"
  const ssData = state.sectionData["income-social-security"];
  const ssEntries = socialSecurityEntries(ssData).filter(isStartedSocialSecurity);
  if (ssEntries.length) {
    const total = socialSecuritySourceTotal(ssEntries, "netBenefits");
    const complete = Object.keys(socialSecurityFactErrors(ssData, guidedSocialSecurityFactContext(state))).length === 0;
    answers.push({ factId: "social-security-benefits-review", answerText: total === null ? "Benefit source records entered; some net amounts still need review." : `${ssEntries.length} benefit source record(s) ${complete ? "confirmed" : "entered; source facts need review"}. Net benefits belonging to this return: $${fmtNum(total)}.` });
  }

  // Unemployment → "government-payments-review"
  const unemplData = state.sectionData["income-unemployment"];
  const governmentEntries = unemploymentEntries(unemplData).filter(isStartedUnemployment);
  if (governmentEntries.length) {
    const total = governmentSourceTotal(governmentEntries, "compensation");
    const complete = (Object.keys(unemploymentFactErrors(unemplData, state.segmentation.filingStatus, state.taxYear, state.sectionData["personal-info"], state.sectionData["state-return"], state.sectionData.deductions, state.segmentation.stateCode, ssData)).length + (unemplData?.refundRecoveries && buildTaxInputFromGuidedData(state)===null ? 1 : 0)) === 0;
    answers.push({ factId: "government-payments-review", answerText: total === null ? "Government-payment source records entered; amounts and ownership need review." : `${governmentEntries.length} government-payment source record(s) ${complete ? "confirmed" : "entered; source facts need review"}. Original unemployment compensation: $${fmtNum(total)}.` });
  }

  return answers;
}

const numVal = parseGuidedCurrency;
const fmtNum = formatGuidedDollars;

/**
 * Build synthetic WorkspaceDocumentRecords from guided interview data.
 * These represent the user-entered data as if they had uploaded documents.
 */
export function buildGuidedSyntheticDocuments(
  state: GuidedFlowState,
): import("@tax-engine/contracts").WorkspaceDocumentRecord[] {
  type DocRecord = import("@tax-engine/contracts").WorkspaceDocumentRecord;
  const docs: DocRecord[] = [];
  const now = new Date().toISOString();

  const w2Data = state.sectionData["income-w2"] as { entries: W2EntryData[] } | undefined;
  if (w2Data?.entries?.map(stripPendingW2Suggestions).some((e) => hasValue(e.wages) || hasValue(e.federalWithheld))) {
    docs.push({
      id: "guided:w2",
      name: "Guided Interview — W-2",
      size: 0,
      uploadedAt: now,
      kind: "w2",
      coverage: "supported",
      label: "W-2 (guided interview)",
      notes: "Entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["wages", "withholding"],
    });
  }

  const seData = state.sectionData["income-self-employment"];
  if (seData?.necEntries?.some(isStartedNec)) {
    docs.push({
      id: "guided:1099-nec",
      name: "Guided Interview — 1099-NEC",
      size: 0,
      uploadedAt: now,
      kind: "1099-nec",
      coverage: Object.keys(businessFactErrors(seData, state.segmentation.filingStatus, state.sectionData["income-w2"]?.entries, state.sectionData["state-return"], state.taxYear, state)).length ? "partially-supported" : "supported",
      label: "1099-NEC (guided interview)",
      notes: "Entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["nonemployee-compensation", "schedule-c-expense-review"],
    });
  }
  if (seData && (hasEnteredAmount(seData.manualGrossReceipts) || Object.values(seData.expenses).some(hasEnteredAmount) || seData.businessFacts)) {
    const wagering = seData.businessFacts?.professionalWagering !== undefined;
    docs.push({
      id: "guided:schedule-c",
      name: "Guided Interview — Schedule C",
      size: 0,
      uploadedAt: now,
      kind: "schedule-c-support",
      coverage: Object.keys(businessFactErrors(seData, state.segmentation.filingStatus, state.sectionData["income-w2"]?.entries, state.sectionData["state-return"], state.taxYear, state)).length ? "partially-supported" : "supported",
      label: "Schedule C (guided interview)",
      notes: wagering ? "Professional wagering ledger entered via guided interview." : "Manual Schedule C gross receipts and expenses entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["nonemployee-compensation", "schedule-c-expense-review"],
    });
  }

  const investData = state.sectionData["income-investments"];
  const discovery = guidedQofDiscovery(state);
  const investmentCoverage = (data: InvestmentData) => {
    const personal = state.taxYear === 2026 ? state.sectionData["personal-info"] : undefined;
    const errors = investmentFactErrors(data, state.segmentation.filingStatus, state.taxYear, undefined, undefined, personal, discovery.answer === false);
    return discovery.detailIssue || Object.keys(errors).length ? "partially-supported" : "supported";
  };

  if (investData?.oidEntries?.some(isStartedOid)) {
    docs.push({ id: "guided:1099-oid", name: "Guided Interview — 1099-OID", size: 0, uploadedAt: now,
      kind: "1099-oid", coverage: Object.keys(oidFactErrors(investData.oidEntries, state.segmentation.filingStatus, state.taxYear, state.segmentation.stateCode, state.sectionData["state-return"])).length ? "partially-supported" : "supported",
      label: "1099-OID (guided interview)", notes: "Actual instrument boxes and recipient worksheets entered via guided interview.", matchedFixtureId: null, seededFactIds: [] });
  }

  if (investData?.digitalAssetEntries?.some(isStartedDigitalAsset)) {
    docs.push({ id: "guided:1099-da", name: "Guided Interview — 1099-DA", size: 0, uploadedAt: now,
      kind: "1099-da", coverage: Object.keys(digitalAssetFactErrors(investData.digitalAssetEntries, state.segmentation.filingStatus, state.taxYear, state.sectionData["personal-info"], investData.brokerageEntries, state.sectionData["state-return"], state.segmentation.stateCode, { interestEntries: investData.interestEntries, oidEntries: investData.oidEntries, filingStatus: state.segmentation.filingStatus, taxYear: state.taxYear, stateCode: state.segmentation.stateCode })).length ? "partially-supported" : "supported",
      label: "1099-DA (guided interview)", notes: "Actual original digital-asset statements and independent acquisition/basis records entered via guided interview.", matchedFixtureId: null, seededFactIds: ["broker-proceeds", "cost-basis-review"] });
  }

  if (investData?.interestEntries?.some(isStartedInvestment)) {
    docs.push({
      id: "guided:1099-int",
      name: "Guided Interview — 1099-INT",
      size: 0,
      uploadedAt: now,
      kind: "1099-int",
      coverage: investmentCoverage({ qofDispositionFacts: investData.qofDispositionFacts, interestEntries: investData.interestEntries, dividendEntries: [], brokerageEntries: [] }),
      label: "1099-INT (guided interview)",
      notes: "Entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["taxable-interest"],
    });
  }

  if (investData?.dividendEntries?.some(isStartedInvestment)) {
    docs.push({
      id: "guided:1099-div",
      name: "Guided Interview — 1099-DIV",
      size: 0,
      uploadedAt: now,
      kind: "1099-div",
      coverage: investmentCoverage({ qofDispositionFacts: investData.qofDispositionFacts, interestEntries: [], dividendEntries: investData.dividendEntries, brokerageEntries: [] }),
      label: "1099-DIV (guided interview)",
      notes: "Entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["ordinary-dividends", "qualified-dividends", "capital-gain-distributions"],
    });
  }

  if (investData?.brokerageEntries?.some((e) => isStartedInvestment(e) || e.transactions.some(isStartedInvestment))) {
    docs.push({
      id: "guided:1099-b",
      name: "Guided Interview — 1099-B",
      size: 0,
      uploadedAt: now,
      kind: "1099-b",
      coverage: investmentCoverage({ qofDispositionFacts: investData.qofDispositionFacts, interestEntries: [], dividendEntries: [], brokerageEntries: investData.brokerageEntries }),
      label: "1099-B (guided interview)",
      notes: "Entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["broker-proceeds", "cost-basis-review"],
    });
  }

  const retData = state.sectionData["income-retirement"];
  if (retData?.entries?.some(isStartedRetirement)) {
    docs.push({
      id: "guided:1099-r",
      name: "Guided Interview — 1099-R",
      size: 0,
      uploadedAt: now,
      kind: "1099-r",
      coverage: Object.keys(retirementFactErrors(retData.entries, true, state.segmentation.filingStatus, state.taxYear, state.sectionData["state-return"], { data: retData.basisSources, personal: state.sectionData["personal-info"], adjustments: state.sectionData.adjustments }, state.sectionData.credits)).length ? "partially-supported" : "supported",
      label: "1099-R (guided interview)",
      notes: "Entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["retirement-distribution-review"],
    });
  }

  const ssData = state.sectionData["income-social-security"] as SocialSecurityData | undefined;
  if (socialSecurityEntries(ssData).some(isStartedSocialSecurity)) {
    docs.push({
      id: "guided:ssa-1099",
      name: "Guided Interview — Social Security benefit statements",
      size: 0,
      uploadedAt: now,
      kind: "ssa-1099",
      coverage: Object.keys(socialSecurityFactErrors(ssData, guidedSocialSecurityFactContext(state))).length ? "partially-supported" : "supported",
      label: "SSA-1099 / RRB-1099 (guided interview)",
      notes: "Entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["social-security-benefits-review"],
    });
  }

  const unemplData = state.sectionData["income-unemployment"] as UnemploymentData | undefined;
  if (unemploymentEntries(unemplData).some(isStartedUnemployment)) {
    docs.push({
      id: "guided:1099-g",
      name: "Guided Interview — 1099-G",
      size: 0,
      uploadedAt: now,
      kind: "1099-g",
      coverage: (Object.keys(unemploymentFactErrors(unemplData, state.segmentation.filingStatus, state.taxYear, state.sectionData["personal-info"], state.sectionData["state-return"], state.sectionData.deductions, state.segmentation.stateCode, ssData)).length + (unemplData?.refundRecoveries && buildTaxInputFromGuidedData(state)===null ? 1 : 0)) ? "partially-supported" : "supported",
      label: "1099-G (guided interview)",
      notes: "Entered via guided interview.",
      matchedFixtureId: null,
      seededFactIds: ["government-payments-review"],
    });
  }

  return docs.map((document) => ({ ...document, taxYear: state.taxYear ?? null }));
}
