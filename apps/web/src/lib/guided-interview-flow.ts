import {computeGuidedPreviewEvaluation} from './guided-preview-compute';
import type { GuidedPALocalEITDraft } from './guided-pa-local-eit-sources';
import type { FederalPriorReturnOwner } from '@/engine/forms/federal-payment-date-sources';
import { buildGuidedScheduleBPartThree, scheduleBPartThreeMissingAnswer, type ScheduleBPartThreeDraft } from './guided-schedule-b-part-three';
import { codPrincipalResidenceNavigationFactErrors, invalidateGuidedCodPrincipalResidence, type CodPrincipalResidenceData } from './guided-cod-principal-residence';
import { invalidateMarketDiscount } from './guided-market-discount-sources';
import { invalidateDigitalAssetNoticeLots, invalidateEditedDigitalAssetNoticeLots } from './guided-digital-asset-facts';
import {rrtaDraftValues,rrtaPaperDraftValues} from './guided-rrta-payroll-sources';
import { guidedRefundRecoveryDraftErrors } from "./guided-tax-refund-recoveries";
import {ohio2026SchoolActualValues,type Ohio2026SchoolDraft} from './guided-ohio-2026-school-sources';
import { buildGuidedOhio2026OrdinaryEmployment, ohioOrdinaryEmploymentValues, type Ohio2026OrdinaryEmploymentDraft } from './guided-ohio-2026-ordinary-employment';
import {invalidateMortgagePrepaid} from './guided-mortgage-insurance-prepaid';
import {buildGuidedMortgageInputs} from './guided-mortgage-worksheet';
import {calculateMortgageInsurancePrepaid} from '@/engine/forms/mortgage-insurance-prepaid';
import { calculateHomeMortgageInterest } from "@/engine/forms/home-mortgage-interest";
import {buildGuidedOhioReturnHeaderSources,type OhioReturnHeaderDraft} from './guided-ohio-return-header-sources';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import {buildGuidedOhioReciprocalWages,clearGuidedOhio2026ReciprocalConfirmation,validateGuidedOhio2026ReciprocalSourceFacts,type OhioReciprocalWagesDraft} from './guided-oh-reciprocal-wages';
import {ohioBusinessActualValues,invalidateOhioBusiness} from './guided-ohio-business-facts';
import {buildGuidedOhioResidentCreditSources,ohioResidentCreditActualValues,invalidateOhioResidentCredit,type OhioResidentCreditDraft} from './guided-ohio-resident-credit-sources';
import {buildGuidedOhioSchoolDistrictFacts,guidedOhioSchoolScheduleAPaymentClaim,type OhioSchoolDistrictDraft} from './guided-ohio-school-district-facts';
import { ohioSeniorRetireeSettlementNavigationErrors } from "./guided-ohio-senior-retiree-settlement";
import { hasGuidedSingleSeniorRetiree } from "./guided-single-senior-retiree";
import type { OhioSeniorRetireeDistrictDraft } from "./guided-ohio-senior-retiree-district";
import {buildGuidedPAMarriedOrdinarySources,assertMarriedPASavedLedger,reviewGuidedPA2026MarriedWageDraft,supportsGuidedPA2026MarriedWageDraft} from './guided-pa-married-ordinary-sources';
import {PAMarriedPaymentSourcesSchema} from '@/models/pa-married-payment-sources';
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from "./guided-interview-bridge";
import { TaxYearInputSchema, type TaxYearInput } from "@/models/inputs";
import type { PAOrdinaryReturnFacts } from "@/models/pa-ordinary-return-facts";
import { buildGuidedOhioResidencyFacts } from "./guided-ohio-residency-facts";
import { buildGuidedOhioPaymentFacts, guidedOhioScheduleAPaymentClaim } from "./guided-ohio-payment-facts";
import { buildGuidedOhioRetirementIncome, type OhioRetirementCreditDraft } from "./guided-ohio-retirement-credit";
import { buildGuidedPAResidencySources } from "./guided-pa-residency-facts";
import { buildGuidedPAReciprocitySources } from "./guided-pa-reciprocity-facts";
import { assertGuidedPAPaperName, buildGuidedPAOrdinaryReturnFacts } from "./guided-pa-ordinary-return-facts";
import { buildGuidedPAOrdinaryReturnCompletionSources, type GuidedPAOrdinaryReturnCompletionSources } from "./guided-pa-ordinary-return-completion";
import { requireGuidedPA2026CareHouseholdReview, requireGuidedPA2026CareReview } from "./guided-pa-care-sources";
import { assertW2StateLocalSources } from "@/engine/forms/w2-state-local";
import type { W2StateLocalSources } from "@/models/w2-state-local";
import type { OhioResidencyDraft } from "./guided-ohio-residency-facts";
import type { OhioPaymentDraft } from "./guided-ohio-payment-facts";
import type { PAResidencySources } from "@/models/pa-residency";
import type { PAReciprocitySources } from "@/models/pa-reciprocity";
import { cryptoDonationFactErrors, type CryptoDonationData } from './guided-crypto-donations';
import { royaltySourceFactErrors, invalidateRoyaltySources, type RoyaltyIncomeData } from "./guided-royalty-sources";
import {marriedThirdFamilyOriginalsChanged} from "./guided-married-third-family";
import { invalidateSharedPolicySources } from "./guided-shared-policy";
import { invalidateMarriageSources } from "./guided-marriage-policy";
import { foreignIncomeFactErrors, type ForeignIncomeData } from "./guided-foreign-income";
import { netOperatingLossFactErrors, netOperatingLossNavigationFactErrors, invalidateNetOperatingLossSources, type NetOperatingLossData } from "./guided-net-operating-loss";
import { currentLossOriginNavigationFactErrors, invalidateCurrentLossOrigin, type CurrentLossOriginData } from "./guided-current-loss-origin";
import { codNolNavigationFactErrors, invalidateGuidedCodNol, type CodNolData } from "./guided-cod-nol";
import { k1LossSourceFactErrors, invalidateK1LossSources } from "./guided-k1-qbi-sources";
import { guidedForm6198PartIIFactErrors, invalidateEditedGuidedForm6198PartII, type GuidedForm6198PartIIData } from "./guided-form-6198-part-ii";
import type { K1LossSourcesData } from "./guided-qbi-loss-data";
import { charitableCarryoverFactErrors, type CharitableCarryoverData } from "./guided-charitable-carryover";
import { k1CharitableSourceFactErrors, invalidateK1CharitableSources } from "./guided-k1-charitable-sources";
import type { K1CharitableSourcesData } from "./guided-k1-charitable-data";
import { estimatedTaxFactErrors, type EstimatedTaxFactsData } from "./guided-estimated-tax-facts";
import { minimumTaxCreditFactErrors, type MinimumTaxCreditData } from "./guided-minimum-tax-credit";
import { investmentInterestFactErrors, type InvestmentInterestSourceData } from "./guided-investment-interest";
import { guidedForeignTaxFactErrors, type ForeignTaxElectionData } from "./guided-foreign-tax-election";
import { foreignCreditKnownFacts } from './guided-foreign-tax-direct-credit';
import { premiumTaxCreditFactErrors, type PremiumTaxCreditData } from "./guided-premium-tax-credit-facts";
import { clearSchedule1ACardTipConfirmations, invalidateEditedVehicleInterestAllocation, invalidateEditedVehicleInterestAssignment, invalidateEditedVehicleLoanCredit, invalidateVehicleInterestAllocation, invalidateVehicleRefundPaymentEvidence, schedule1AFactErrors, type VehicleInterestData } from "./guided-schedule-1-a-facts";
import { tipIncomeFactErrors, type AdditionalDeductionsData } from "./guided-tip-income-facts";
import { form8919ReasonAFactErrors } from "./guided-form-8919-reason-a";
import { hasMovingW2Source, invalidateMovingExpenses, movingExpenseFactErrors, type MovingExpensesDraft } from './guided-moving-expenses';
import { healthInsuranceSourceErrors, invalidateHealthInsuranceSources, type HealthInsuranceData } from "./guided-health-insurance-facts";
import { hsaFactErrors, invalidateEditedHsaAccount, invalidateEditedHsaAccounts, type HsaAccountData } from "./guided-hsa-facts";
import { invalidateEditedShortAccountingPeriod, withoutPrivateShortAccountingPeriod, type StandardDeductionData } from "./guided-standard-deduction-facts";
import { educatorFactErrors, educatorBondFactErrors, type EducatorSourceData } from "./guided-educator-facts";
import { studentLoanFactErrors, studentLoanEducationSources, type StudentLoanData, type StudentLoanEducationSources } from "./guided-student-loan-facts";
/**
 * Guided interview flow — state model, section routing, skip logic, and progress.
 *
 * Pure functions, no React, no DOM. The UI components consume this module.
 */

import Decimal from "decimal.js";
import { TAX_CONSTANTS } from "@/models/constants";
import { FEDERAL_2026_INDEXED } from "@/models/federal-2026-indexed";
import { sumSourceMoney } from "@/utils/sum-source-money";
import { parseGuidedCurrency, hasGuidedCurrency, parseGuidedDisplayAmount } from "./guided-currency";
import { clearGuidedDependentAnnualFacts, invalidateEditedDependentOriginals, personalFactErrors } from "./guided-taxpayer-facts";
import type { EicClaimantEligibilityData } from "./guided-eic-eligibility";
import { eicHistorySourceValuesChanged, invalidateEicHistorySources } from "./guided-eic-disallowance-history";
import { allPaymentFactErrors, currentLocalCivilDate, deductionAmountYearErrors, deductionFactErrors, directItemizedAmountFields, educationFactErrors, guidedAmountChanged, guidedDonationValue, hasEnteredAmount, invalidateEditedNoncashDonationDates, normalizeFederalPaymentReceiptReference, retirementFactErrors } from "./guided-required-facts";
import { clearMedicalMileageConfirmations, guidedMedicalMileageErrors, medicalMileageOriginals, type MedicalMileageDraft } from "./guided-medical-mileage";
import { buildGuidedMedicalReceipt, clearMedicalReceiptConfirmations, guidedMedicalReceiptErrors, type MedicalReceiptDraft } from "./guided-medical-receipt";
import { nonitemizedElectionFactErrors } from "./guided-nonitemized-election";
import {
  adjustmentFactErrors, alimonySourceFactsChanged, clearStaleScheduleHCreditReductionWages, hasAlimonyAmounts, hasHouseholdAmounts,
  hasRetainedAlimonyContext, hasRetainedHouseholdContext, householdFactErrors, householdSourceFactsChanged,
} from "./guided-adjustment-facts";
import { assertSavedStateEstimatesMatchReceipts, validateStatePaymentFacts } from "./guided-state-facts";
import {zeroIncomeMiscSourceFactErrors,type ZeroIncomeMiscSourceDraft} from './guided-zero-income-misc-sources';
import { guidedOhioInterestFactErrors, type OhioInterestAllocation } from "./guided-ohio-interest-facts";
import { careBenefitsFactErrors, guidedCareBenefitSources, type CareBenefitsData } from "./guided-dependent-care-benefits";
import { careFactErrors, clearGuidedCareSurvivingSpouseChoice, clearGuidedMfsPriorYearCareConfirmation } from "./guided-credit-facts";
import { energyFactErrors } from "./guided-energy-facts";
import { combatPayElectionErrors, isStartedW2, retainCombatPayElection, w2FactErrors } from "./guided-w2-facts";
import { investmentFactErrors, investmentRowsStarted, type InvestmentSourceData, type InvestmentData } from "./guided-investment-facts";
import { guidedQofDiscovery, qofDispositionFactErrors } from "./guided-qof-facts";
import { businessFactErrors, hasBusinessSourceData, type BusinessSourceData } from "./guided-business-facts";
import { clearWageringConfirmations, professionalWageringDraftSchema } from "./guided-professional-wagering";
import { businessMileageDraftSchema, businessMileageOriginals, clearBusinessMileageConfirmations } from "./guided-business-mileage";
import { isStartedRental, rentalFactErrors, type RentalSourceData } from "./guided-rental-facts";
import { nonW2TaxAllocationErrors } from "./guided-salt-facts";
import { isStartedUnemployment, unemploymentEntries, unemploymentFactErrors, type UnemploymentSourceData } from "./guided-unemployment-facts";
import type { MortgageSourceData } from "./guided-mortgage-facts";
import type { MortgageWorksheetData } from "./guided-mortgage-worksheet";
import type { UnreportedMortgageData } from "./guided-mortgage-unreported";
import { guidedSocialSecurityFactContext, socialSecurityFactErrors, socialSecurityEntries, isSmall2026SocialSecurityRepayment, isStartedSocialSecurity, type SocialSecuritySourceData } from "./guided-social-security-facts";
import { clearGuidedPensionCoverage, updateGuidedPensionCoverage, type RetirementSourceData } from "./guided-retirement-facts";
import { invalidateEditedGuidedQcdSource, replayGuidedQcdOwnerReview, updateGuidedBeneficiaryRothRolloverReview, updateGuidedQcdEntries } from "./guided-retirement-source-inputs";
import type { GuidedIraBasisData, GuidedIraBasisContext } from "./guided-ira-basis";
import { guidedCommercialScheduleCContext, reviewCommercialScheduleCLink } from "./guided-commercial-vehicle-schedule-c";
import { reopenCommercialVehicleWorkpaper, reviewCommercialVehicleWorkpaper } from "./guided-commercial-vehicle-workpaper";
import { commercialVehicleOriginalFactError, vehicleFactErrors, type VehicleCreditData } from "./guided-vehicle-facts";
import { adoptionFactErrors, clearMfsAdoptionCarryforwardConfirmations, invalidateEditedMfsAdoptionCarryforward, type AdoptionCreditData } from "./guided-adoption-facts";
import { invalidateAdoptionHistories } from "./guided-adoption-prior-benefits";
import { educationOriginalValues } from "./guided-coverdell-bank-interest";
import { educationDistributionSourcesChanged, educationDistributionFactErrors, guidedEducationDistributionContext, invalidateEducationPeriodSources, type EducationDistributionData } from "./guided-education-distributions";
import { savingsBondFactErrors, type SavingsBondEducationData } from "./guided-savings-bond-facts";
import { invalidateSavingsBondSources, savingsBondSourceValuesChanged } from "./guided-savings-bond-reissues";
import { buildActualEducationInput, LLC_YEAR_FACTS_VERSION, requiresLlcYearReview } from "./guided-education-facts";
import { educationRecaptureFactErrors, invalidateEducationRecapture, type GuidedEducationRecapture } from "./guided-education-recapture";
import { guidedSourceValuesChanged } from "./guided-source-confirmation";
import { invalidateEditedReitPtpLossSource, reitPtpLossSourceFactErrors, type GuidedReitPtpLossSource } from "./guided-reit-ptp-loss";
import { invalidateEditedGuidedDirectReitDividend, invalidateGuidedDirectReitDividend, type GuidedDirectReitDividendFacts } from "./guided-direct-reit-dividend";
import { invalidateEditedGuidedDirectQualifiedDividend, invalidateGuidedDirectQualifiedDividend, type GuidedDirectQualifiedDividendFacts } from "./guided-direct-qualified-dividend";
import { cardTipStatementFactsChanged, clearCardTipStatementConfirmation, type GuidedCardTipSource } from "./guided-card-tip-source";
import { invalidateEditedPersonalEvCharger, invalidatePersonalEvChargerSource, personalEvChargerFactError, type GuidedPersonalEvCharger } from "./guided-personal-ev-charger";
import { guidedSaversCreditContext, guidedSaversCreditFactErrors, guidedSaversDistributionEvidence, requireGuidedSaversReview, type GuidedSaversCreditData } from "./guided-savers-credit";
import { guidedNiitFactErrors, type NiitSourceData } from "./guided-niit-facts";

import { formatPendingW2SuggestionValueLabel, isOfficialFixtureSourceType } from "@/lib/document-fixture-copy";

// ── Filing status ──────────────────────────────────────────────────────────

export type FilingStatus = "single" | "mfj" | "mfs" | "hoh" | "qss";

export const filingStatusOptions: { value: FilingStatus; label: string; description: string }[] = [
  { value: "single", label: "Single", description: "Unmarried or legally separated on Dec 31" },
  { value: "mfj", label: "Married Filing Jointly", description: "Married and filing a combined return" },
  { value: "mfs", label: "Married Filing Separately", description: "Married but filing your own return" },
  { value: "hoh", label: "Head of Household", description: "Unmarried and paid more than half the cost of keeping up a home for a qualifying person" },
  { value: "qss", label: "Qualifying Surviving Spouse", description: "Spouse died in the prior two tax years and you have a dependent child" },
];

// ── Income types ───────────────────────────────────────────────────────────

export type IncomeType =
  | "w2-wages"
  | "self-employment"
  | "investments"
  | "rental"
  | "royalties"
  | "retirement"
  | "social-security"
  | "unemployment";

export const incomeTypeOptions: { value: IncomeType; label: string; hint: string }[] = [
  { value: "w2-wages", label: "W-2 wages or salary", hint: "Most common — you received a W-2 from an employer" },
  { value: "self-employment", label: "Self-employment or freelance", hint: "1099-NEC, Schedule C business income" },
  { value: "investments", label: "Investment income", hint: "Stocks, bonds, crypto — 1099-B, 1099-DIV, 1099-INT" },
  { value: "royalties", label: "Royalty income", hint: "Original 1099-MISC and actual nonbusiness property expenses" },
  { value: "rental", label: "Rental property income", hint: "Schedule E rental income and expenses" },
  { value: "retirement", label: "Retirement distributions", hint: "IRA, 401(k), pension — 1099-R" },
  { value: "social-security", label: "Social Security benefits", hint: "SSA-1099" },
  { value: "unemployment", label: "Unemployment compensation", hint: "Form 1099-G, including USDA agricultural payments" },
];

// ── Life events ────────────────────────────────────────────────────────────

export type LifeEvent =
  | "k1-loss-sources"
  | "reit-ptp-loss-carryforward"
  | "bought-home"
  | "sold-home"
  | "had-baby"
  | "got-married"
  | "got-divorced"
  | "paid-alimony"
  | "household-employment"
  | "started-business"
  | "student-loans"
  | "hsa-contributions"
  | "educator-expenses"
  | "moving-expenses"
  | "self-employed-health-insurance"
  | "additional-deductions"
  | "net-operating-loss"
  | "current-year-loss"
  | "cancelled-debt"
  | "foreign-earned-income";

export const lifeEventOptions: { value: LifeEvent; label: string; hint: string }[] = [
  { value: "k1-loss-sources", label: "Have K-1 income or suspended business losses", hint: "Original partnership or S corporation statements, including a current-year K-1 loss" },
  { value: "reit-ptp-loss-carryforward", label: "Have a prior-year REIT or PTP loss carryforward", hint: "Filed Form 8995 or 8995-A from the preceding tax year" },
  { value: "cancelled-debt", label: "Had personal debt canceled while insolvent or in chapter 13 bankruptcy", hint: "Original debt statements, complete asset and liability records, and actual loss carry histories" },
  { value: "current-year-loss", label: "Calculate a current-year net operating loss", hint: "Actual current business, deduction and independent AMT source records" },
  { value: "net-operating-loss", label: "Have a net operating loss carryforward", hint: "Actual filed regular and AMT loss worksheets and complete carry history" },
  { value: "foreign-earned-income", label: "Worked abroad", hint: "Actual foreign earnings, tax home and qualification records" },
  { value: "additional-deductions", label: "Tips, overtime, vehicle loan interest or senior deduction", hint: "Actual tip records, Form 8919 wages and Schedule 1-A eligibility" },
  { value: "bought-home", label: "Bought a home", hint: "Mortgage interest deduction may apply" },
  { value: "sold-home", label: "Sold a home", hint: "Capital gains exclusion may apply" },
  { value: "had-baby", label: "Had or adopted a child", hint: "Child tax credit, dependent exemption" },
  { value: "got-married", label: "Got married", hint: "Filing status change, possible joint return" },
  { value: "got-divorced", label: "Got divorced", hint: "Filing status change, alimony considerations" },
  { value: "paid-alimony", label: "Paid alimony", hint: "Payments under a divorce or separation agreement" },
  { value: "household-employment", label: "Paid a household employee", hint: "Household wages, withholding and Schedule H" },
  { value: "started-business", label: "Started a business", hint: "Schedule C, self-employment tax" },
  { value: "student-loans", label: "Paid student loan interest", hint: "Above-the-line deduction up to $2,500" },
  { value: "hsa-contributions", label: "HSA contributions or distributions", hint: "Actual HSA statements and eligibility" },
  { value: "educator-expenses", label: "Paid educator expenses", hint: "Actual school work and paid classroom or professional development costs" },
  { value: "moving-expenses", label: "Had a qualifying military or intelligence-community move", hint: "Actual 2026 moving orders, expense and reimbursement records" },
  { value: "self-employed-health-insurance", label: "Paid self-employed or shareholder health insurance", hint: "Actual policies, premiums and monthly eligibility" },
];

// ── State of residence ─────────────────────────────────────────────────────

export const supportedStates = [
  { code: "AL", name: "Alabama" },
  { code: "AK", name: "Alaska" },
  { code: "AZ", name: "Arizona" },
  { code: "AR", name: "Arkansas" },
  { code: "CA", name: "California" },
  { code: "CO", name: "Colorado" },
  { code: "CT", name: "Connecticut" },
  { code: "DE", name: "Delaware" },
  { code: "DC", name: "District of Columbia" },
  { code: "FL", name: "Florida" },
  { code: "GA", name: "Georgia" },
  { code: "HI", name: "Hawaii" },
  { code: "ID", name: "Idaho" },
  { code: "IL", name: "Illinois" },
  { code: "IN", name: "Indiana" },
  { code: "IA", name: "Iowa" },
  { code: "KS", name: "Kansas" },
  { code: "KY", name: "Kentucky" },
  { code: "LA", name: "Louisiana" },
  { code: "ME", name: "Maine" },
  { code: "MD", name: "Maryland" },
  { code: "MA", name: "Massachusetts" },
  { code: "MI", name: "Michigan" },
  { code: "MN", name: "Minnesota" },
  { code: "MS", name: "Mississippi" },
  { code: "MO", name: "Missouri" },
  { code: "MT", name: "Montana" },
  { code: "NE", name: "Nebraska" },
  { code: "NV", name: "Nevada" },
  { code: "NH", name: "New Hampshire" },
  { code: "NJ", name: "New Jersey" },
  { code: "NM", name: "New Mexico" },
  { code: "NY", name: "New York" },
  { code: "NC", name: "North Carolina" },
  { code: "ND", name: "North Dakota" },
  { code: "OH", name: "Ohio" },
  { code: "OK", name: "Oklahoma" },
  { code: "OR", name: "Oregon" },
  { code: "PA", name: "Pennsylvania" },
  { code: "RI", name: "Rhode Island" },
  { code: "SC", name: "South Carolina" },
  { code: "SD", name: "South Dakota" },
  { code: "TN", name: "Tennessee" },
  { code: "TX", name: "Texas" },
  { code: "UT", name: "Utah" },
  { code: "VT", name: "Vermont" },
  { code: "VA", name: "Virginia" },
  { code: "WA", name: "Washington" },
  { code: "WV", name: "West Virginia" },
  { code: "WI", name: "Wisconsin" },
  { code: "WY", name: "Wyoming" },
] as const;

export type SupportedStateCode = (typeof supportedStates)[number]["code"];

// ── Segmentation answers ───────────────────────────────────────────────────

export interface SegmentationAnswers {
  filingStatus: FilingStatus | null;
  incomeTypes: IncomeType[];
  lifeEvents: LifeEvent[];
  stateCode: SupportedStateCode | null;
}

export const emptySegmentation: SegmentationAnswers = {
  filingStatus: null,
  incomeTypes: [],
  lifeEvents: [],
  stateCode: null,
};

export function isSegmentationComplete(answers: SegmentationAnswers): boolean {
  return answers.filingStatus !== null;
}

// ── Standard deduction lookup ─────────────────────────────────────────────

const deductionFilingStatuses = {
  single: "single",
  mfj: "married_filing_jointly",
  mfs: "married_filing_separately",
  hoh: "head_of_household",
  qss: "qualifying_surviving_spouse",
} as const;

export function getStandardDeductionAmount(filingStatus: FilingStatus | null, taxYear?: number | null): number {
  if (!filingStatus || !Object.hasOwn(deductionFilingStatuses, filingStatus)) return 0;
  const rules = taxYear === 2026 ? FEDERAL_2026_INDEXED : taxYear === 2025 ? TAX_CONSTANTS[2025] : undefined;
  return rules?.standardDeduction[deductionFilingStatuses[filingStatus]].toNumber() ?? 0;
}

export interface DeductionComparison {
  standardAmount: number;
  itemizedTotal: string;
  recommendation: "standard" | "itemized" | "equal";
  savings: string;
}

export function computeDeductionComparison(
  filingStatus: FilingStatus | null,
  deductions: DeductionData | undefined,
  taxYear?: number | null,
): DeductionComparison {
  const standardAmount = getStandardDeductionAmount(filingStatus, taxYear);
  const data = deductions ?? emptyDeductionData;
  if (buildGuidedMedicalReceipt(data, taxYear, filingStatus)) {
    throw new Error("The medical receipt needs adjusted gross income to apply the medical expense floor.");
  }

  let mortgageInterest = data.mortgageInterest;
  if (data.method === "itemized" && data.unreportedMortgage) {
    const sources = buildGuidedMortgageInputs(data, taxYear, filingStatus);
    const mortgageFilingStatus = filingStatus && deductionFilingStatuses[filingStatus];
    if (!mortgageFilingStatus || taxYear !== 2026) throw new Error("Confirm the actual 2026 filing status before comparison.");
    mortgageInterest = calculateHomeMortgageInterest({
      ...sources, taxpayer: { taxYear, filingStatus: mortgageFilingStatus }, form1099Misc: [],
    }).line8b.toFixed();
  }
  const originalAllocations = new Map<MortgageEntryData,string>();
  if(data.mortgageEntries?.some(entry=>entry.insuranceAllocationMethod==='current-original-prepaid')) {
    if(taxYear!==2026 || !filingStatus)throw new Error('Confirm the actual 2026 context and original premium sources before comparison.');
    const sources=buildGuidedMortgageInputs(data,taxYear,filingStatus);
    for(const entry of data.mortgageEntries)if(entry.insuranceAllocationMethod==='current-original-prepaid') {
      const allocated=calculateMortgageInsurancePrepaid({...sources,form1099Misc:sources.form1099Misc??[],taxpayer:{taxYear,filingStatus:deductionFilingStatuses[filingStatus]}},`${entry.lender.trim()}:${entry.accountReference?.trim()??''}`);
      originalAllocations.set(entry,allocated.allocatedPremium.toFixed());
    }
  }

  const fields: string[] = [
    taxYear === 2026 ? "" : data.medicalExpenses,
    data.stateLocalTaxes,
    data.realEstateTaxes,
    data.personalPropertyTaxes ?? "",
    mortgageInterest,
    ...(data.mortgageEntries ?? []).flatMap(entry => [entry.pointsPaid ?? "", entry.propertyTaxPaid ?? "", ...(taxYear === 2026 && entry.hasMortgageInsuranceAllocation === true ? [originalAllocations.get(entry) ?? entry.insurancePremiumsAllocableToYear ?? ""] : [])]),
    data.donationEntries?.length ? sumSourceMoney(...data.donationEntries.map(entry => guidedDonationValue(entry, taxYear, true))).toFixed() : data.charitableContributions,
    data.casualtyLosses,
    ...(data.investmentInterestExpense !== undefined || data.gamblingLosses !== undefined || data.gamblingExpenses !== undefined
      ? [data.investmentInterestExpense ?? "", data.gamblingLosses ?? "", data.gamblingExpenses ?? ""]
      : [data.otherItemized]),
  ];

  const itemizedTotal = sumSourceMoney(...fields.map(parseGuidedCurrency));
  const diff = sumSourceMoney(itemizedTotal, new Decimal(standardAmount).negated());
  return {
    standardAmount,
    itemizedTotal: itemizedTotal.toFixed(),
    recommendation: diff.gt(0) ? "itemized" : diff.lt(0) ? "standard" : "equal",
    savings: diff.abs().toFixed(),
  };

}

// ── Interview sections ─────────────────────────────────────────────────────

export type InterviewSectionId =
  | "personal-info"
  | "income-w2"
  | "income-self-employment"
  | "income-investments"
  | "income-rental"
  | "income-royalties"
  | "income-retirement"
  | "income-social-security"
  | "income-unemployment"
  | "adjustments"
  | "deductions"
  | "additional-deductions"
  | "credits"
  | "other-taxes"
  | "payments"
  | "review"
  | "state-return"
  | "final-review";

export interface InterviewSectionDefinition {
  id: InterviewSectionId;
  label: string;
  eyebrow: string;
  description: string;
  groupLabel: string;
}

const allSections: InterviewSectionDefinition[] = [
  { id: "additional-deductions", label: "Tips & Additional Deductions", eyebrow: "ADDITIONAL DEDUCTIONS", description: "Actual tip records and additional deduction sources", groupLabel: "Deductions" },
  {
    id: "personal-info",
    label: "About You",
    eyebrow: "PERSONAL",
    description: "Your name, address, and filing details",
    groupLabel: "Basics",
  },
  {
    id: "income-w2",
    label: "W-2 Wages",
    eyebrow: "INCOME",
    description: "Let's get your employer wage info",
    groupLabel: "Income",
  },
  {
    id: "income-self-employment",
    label: "Self-Employment",
    eyebrow: "INCOME",
    description: "Freelance and business income",
    groupLabel: "Income",
  },
  {
    id: "income-investments",
    label: "Investments",
    eyebrow: "INCOME",
    description: "Stocks, dividends, and interest",
    groupLabel: "Income",
  },
  { id: "income-royalties", label: "Royalty Income", eyebrow: "INCOME", description: "Original royalty statements and property expenses", groupLabel: "Income" },
  {
    id: "income-rental",
    label: "Rental Income",
    eyebrow: "INCOME",
    description: "Rental property income and expenses",
    groupLabel: "Income",
  },
  {
    id: "income-retirement",
    label: "Retirement Income",
    eyebrow: "INCOME",
    description: "IRA, 401(k), and pension distributions",
    groupLabel: "Income",
  },
  {
    id: "income-social-security",
    label: "Social Security",
    eyebrow: "INCOME",
    description: "Social Security benefit payments",
    groupLabel: "Income",
  },
  {
    id: "income-unemployment",
    label: "Unemployment",
    eyebrow: "INCOME",
    description: "Unemployment compensation received",
    groupLabel: "Income",
  },
  {
    id: "adjustments",
    label: "Adjustments",
    eyebrow: "ADJUSTMENTS",
    description: "HSA, student loans, and other above-the-line deductions",
    groupLabel: "Adjustments",
  },
  {
    id: "deductions",
    label: "Deductions",
    eyebrow: "DEDUCTIONS",
    description: "Standard or itemized — we'll help you pick the better option",
    groupLabel: "Deductions",
  },
  {
    id: "credits",
    label: "Tax Credits",
    eyebrow: "CREDITS",
    description: "Child tax credit, education, energy, and more",
    groupLabel: "Credits",
  },
  {
    id: "other-taxes",
    label: "Other Taxes",
    eyebrow: "OTHER TAXES",
    description: "Self-employment tax, household employment, and more",
    groupLabel: "Other Taxes",
  },
  {
    id: "payments",
    label: "Payments & Withholding",
    eyebrow: "PAYMENTS",
    description: "Tax already paid through withholding and estimated payments",
    groupLabel: "Payments",
  },
  {
    id: "review",
    label: "Review & Summary",
    eyebrow: "REVIEW",
    description: "Check everything before we finalize",
    groupLabel: "Review",
  },
  {
    id: "state-return",
    label: "State Return",
    eyebrow: "STATE",
    description: "Your state tax return",
    groupLabel: "State",
  },
  {
    id: "final-review",
    label: "Final Review",
    eyebrow: "FINAL REVIEW",
    description: "Confirm your summary and open the full return",
    groupLabel: "Review",
  },
];

// ── Section routing (skip logic) ───────────────────────────────────────────

const incomeTypeToSection: Record<IncomeType, InterviewSectionId> = {
  "w2-wages": "income-w2",
  "self-employment": "income-self-employment",
  "investments": "income-investments",
  "rental": "income-rental",
  "royalties": "income-royalties",
  "retirement": "income-retirement",
  "social-security": "income-social-security",
  "unemployment": "income-unemployment",
};

export function buildSectionRoute(segmentation: SegmentationAnswers, hasSavedAdjustmentRecords = false, needsQofInvestments = false, hasSavedHouseholdRecords = false, hasSavedUnreportedWages = false): InterviewSectionDefinition[] {
  const sections: InterviewSectionDefinition[] = [];

  // Personal info is always included
  const personalInfo = allSections.find((s) => s.id === "personal-info");
  if (personalInfo) sections.push(personalInfo);

  // Income sections — only include those the user indicated
  for (const incomeType of segmentation.incomeTypes) {
    const sectionId = incomeTypeToSection[incomeType];
    const section = allSections.find((s) => s.id === sectionId);
    if (section) sections.push(section);
  }

  if (needsQofInvestments && !segmentation.incomeTypes.includes("investments")) {
    const investments = allSections.find(section => section.id === "income-investments");
    if (investments) sections.push(investments);
  }

  // Adjustments — include when the taxpayer selects a supported source route.
  const needsAdjustments =
    segmentation.lifeEvents.includes("k1-loss-sources") ||
    segmentation.lifeEvents.includes("reit-ptp-loss-carryforward") ||
    segmentation.incomeTypes.includes("self-employment") ||
    segmentation.lifeEvents.includes("student-loans") ||
    segmentation.lifeEvents.includes("hsa-contributions") ||
    segmentation.lifeEvents.includes("educator-expenses") ||
    segmentation.lifeEvents.includes("paid-alimony") ||
    hasSavedAdjustmentRecords ||
    segmentation.lifeEvents.includes("moving-expenses") ||
    segmentation.lifeEvents.includes("self-employed-health-insurance") ||
    segmentation.lifeEvents.includes("foreign-earned-income") ||
    segmentation.lifeEvents.includes("net-operating-loss") ||
    segmentation.lifeEvents.includes("current-year-loss") ||
    segmentation.lifeEvents.includes("cancelled-debt");
  if (needsAdjustments) {
    const adj = allSections.find((s) => s.id === "adjustments");
    if (adj) sections.push(adj);
  }

  // Deductions — always included
  const deductions = allSections.find((s) => s.id === "deductions");
  if (deductions) sections.push(deductions);

  if (segmentation.lifeEvents.includes("additional-deductions") || hasSavedUnreportedWages) {
    const additional = allSections.find(section => section.id === "additional-deductions");
    if (additional) sections.push(additional);
  }

  // Credits — include if had a baby or has dependents (always show for now)
  const credits = allSections.find((s) => s.id === "credits");
  if (credits) sections.push(credits);

  // Actual retirement and investment sources may need the NIIT worksheet.
  if (hasSavedHouseholdRecords || segmentation.lifeEvents.includes("household-employment")
    || segmentation.lifeEvents.includes("k1-loss-sources")
    || segmentation.incomeTypes.some(type => ["self-employment", "investments", "rental", "royalties", "retirement"].includes(type))) {
    const otherTaxes = allSections.find((s) => s.id === "other-taxes");
    if (otherTaxes) sections.push(otherTaxes);
  }

  // Payments — always included
  const payments = allSections.find((s) => s.id === "payments");
  if (payments) sections.push(payments);

  // Review — always included
  const review = allSections.find((s) => s.id === "review");
  if (review) sections.push(review);

  // State return — only if a state was selected
  if (segmentation.stateCode !== null) {
    const stateReturn = allSections.find((s) => s.id === "state-return");
    if (stateReturn) sections.push(stateReturn);
  }

  const finalReview = allSections.find((s) => s.id === "final-review");
  if (finalReview) sections.push(finalReview);

  return sections;
}

// ── Section data (form values captured during the interview) ───────────────

export type DependentRelationship =
  | "child"
  | "stepchild"
  | "foster-child"
  | "sibling"
  | "step-sibling"
  | "grandchild"
  | "niece-nephew"
  | "parent"
  | "other";

export const dependentRelationshipOptions: { value: DependentRelationship; label: string }[] = [
  { value: "child", label: "Son or daughter" },
  { value: "stepchild", label: "Stepchild" },
  { value: "foster-child", label: "Foster child" },
  { value: "sibling", label: "Brother or sister" },
  { value: "step-sibling", label: "Stepbrother or stepsister" },
  { value: "grandchild", label: "Grandchild" },
  { value: "niece-nephew", label: "Niece or nephew" },
  { value: "parent", label: "Parent or grandparent" },
  { value: "other", label: "Other qualifying relative" },
];

export interface SurvivingSpouseLiveBirthRecord {
  recordType?: "birth_certificate" | "death_certificate" | "hospital_record" | "";
  showsLiveBirth?: boolean | null;
  copyAvailableForReturnAttachment?: boolean | null;
  noSsnAssignedConfirmed?: boolean | null;
}

export interface DependentEntryData {
  firstName: string;
  lastName: string;
  ssn: string;
  dateOfBirth: string;
  relationship: DependentRelationship | "";
  monthsLivedWithYou: string;
  confirmedSurvivingSpouseChild?: boolean | null;
  survivingSpouseAdoption?: { eventDate: string; confirmed?: boolean | null };
  survivingSpouseLifetime?: { deathDate?: string; confirmed?: boolean | null; liveBirthRecord?: SurvivingSpouseLiveBirthRecord };
  survivingSpouseKidnapping?: {
    kidnappedOn: string;
    returnedOn?: string;
    nonfamilyPresumptionConfirmed?: boolean | null;
    priorMajorityResidenceConfirmed?: boolean | null;
    missingAtYearEndConfirmed?: boolean | null;
    postReturnMajorityResidenceConfirmed?: boolean | null;
    otherwiseEligibleConfirmed?: boolean | null;
  };
  qualifiesForCTC: boolean | null;
  qualifiesForODC: boolean | null;
  qualifiesForEIC: boolean | null;
  ctcSsnEligible?: boolean | null;
  odcTinEligible?: boolean | null;
}

export const emptyDependentEntry: DependentEntryData = {
  firstName: "",
  lastName: "",
  ssn: "",
  dateOfBirth: "",
  relationship: "",
  monthsLivedWithYou: "",
  qualifiesForCTC: null,
  qualifiesForODC: null,
  qualifiesForEIC: null,
};

export interface SpouseInfoData {
  firstName: string;
  lastName: string;
  ssn: string;
  dateOfBirth: string;
  usResidencyMonths: string;
  employmentValidSsnIssuedByDueDate?: boolean | null;
  tinIssuedByDueDate?: boolean | null;
}

export const emptySpouseInfo: SpouseInfoData = { firstName: "", lastName: "", ssn: "", dateOfBirth: "", usResidencyMonths: "" };

export interface UnlistedSurvivingSpouseChildIdentity {
  firstName?: string;
  lastName?: string;
  relationship?: "child" | "stepchild" | "";
  principalHomeAllYear?: boolean | null;
}

export interface UnlistedSurvivingSpouseOtherwiseClaimableChild extends UnlistedSurvivingSpouseChildIdentity {
  otherwiseClaimable?: boolean | null;
}

export interface UnlistedSurvivingSpouseChild extends UnlistedSurvivingSpouseOtherwiseClaimableChild {
  filedJointly?: boolean | null;
  refundOnly?: boolean | null;
  confirmedForDependentTaxpayer?: boolean | null;
}

export interface UnlistedSurvivingSpouseGrossIncomeChild extends UnlistedSurvivingSpouseChildIdentity {
  grossIncome?: string;
  meetsOtherQualifyingRelativeTests?: boolean | null;
  confirmedForDependentTaxpayer?: boolean | null;
}

export interface UnlistedSurvivingSpouseCombinedExceptionChild extends UnlistedSurvivingSpouseGrossIncomeChild {
  filedJointly?: boolean | null;
  refundOnly?: boolean | null;
}

function unlistedSurvivingSpouseIdentityChanged(
  previous: UnlistedSurvivingSpouseChildIdentity,
  next: UnlistedSurvivingSpouseChildIdentity,
): boolean {
  return previous.firstName !== next.firstName || previous.lastName !== next.lastName || previous.relationship !== next.relationship;
}

export interface QualifyingSurvivingSpouseData {
  taxYear: number;
  spouseDeathDate?: string;
  jointReturnEligibleInDeathYear?: boolean | null;
  remarriedByYearEnd?: boolean | null;
  totalHomeCosts?: string;
  homeCostsPaidByTaxpayer?: string;
  unlistedJointReturnChild?: UnlistedSurvivingSpouseChild;
  unlistedGrossIncomeChild?: UnlistedSurvivingSpouseGrossIncomeChild;
  unlistedTaxpayerDependentChild?: UnlistedSurvivingSpouseOtherwiseClaimableChild;
  unlistedCombinedExceptionChild?: UnlistedSurvivingSpouseCombinedExceptionChild;
}

export interface PersonalInfoData {
  qualifyingSurvivingSpouse?: QualifyingSurvivingSpouseData;
  eicRecertificationSources?: import('./guided-form-8862').Form8862Data;
  eicDisallowanceHistory?: import('./guided-eic-disallowance-history').EicDisallowanceHistoryData;
  eicSeparatedSpouseSources?: import('./guided-eic-separated-spouse').EicSeparatedSpouseData;
  eicClaimantEligibility?: EicClaimantEligibilityData;
  standardDeductionFacts?: StandardDeductionData;
  employmentValidSsnIssuedByDueDate?: boolean | null;
  tinIssuedByDueDate?: boolean | null;
  childTaxCredit?: {
    bonaFidePuertoRicoResident?: boolean | null;
    possessionIncomeExclusion?: string;
    puertoRicoExcludedIncome?: string;
    form4563ExcludedIncome?: string;
    nonTaxableCombatPayElection?: string;
  };
  dateOfBirth?: string;
  usResidencyMonths?: string;
  stateResidency?: "full-year" | "part-year" | "nonresident" | null;
  spouse?: SpouseInfoData;
  livedWithSpouseAtAnyTimeDuringYear?: boolean;
  firstName: string;
  middleName?: string;
  lastName: string;
  ssn: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  zip: string;
  dependentCount: string;
  dependentCountConfirmedForYear?: 2026;
  dependents?: DependentEntryData[];
}

export const emptyPersonalInfo: PersonalInfoData = {
  dateOfBirth: "",
  usResidencyMonths: "",
  stateResidency: null,
  firstName: "",
  middleName: "",
  lastName: "",
  ssn: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  zip: "",
  dependentCount: "0",
  dependents: [],
};

export type EicCombatPayElection = Partial<Record<"primary" | "spouse", boolean>>;

export interface W2EntryData {
  stateLocalSources?: W2StateLocalSources;
  localWages?: string; localTaxWithheld?: string; localityName?: string;
  sourceTaxYear?: string;
  requiresSourceYearConfirmation?: boolean;
  box12CodeTP?: string; box12CodeTT?: string; treasuryTippedOccupationCodes?: string[];
  box12CodeD?: string; box12CodeE?: string; box12CodeF?: string; box12CodeG?: string; box12CodeH?: string; box12CodeS?: string; box12CodeAA?: string; box12CodeBB?: string; box12CodeEE?: string; box12CodeT?: string;
  box12CodeDD?: string;
  box12CodeW?: string;
  box12CodeP?: string;
  box12CodeQ?: string;
  box10DependentCareBenefits?: string;
  accountHolder?: "primary" | "spouse" | "";
  stateTaxReporting?: "none" | "single" | "multiple" | "";
  state?: string;
  employerName: string;
  employerEin: string;
  wages: string;
  federalWithheld: string;
  socialSecurityWages: string;
  socialSecurityTips?: string;
  allocatedTips?: string;
  socialSecurityWithheld: string;
  medicareWages: string;
  medicareWithheld: string;
  stateWages: string;
  stateWithheld: string;
  aiSuggestedFields?: Partial<Record<W2SuggestedField, GuidedSuggestedFieldState>>;
}

export type W2SuggestedField =
  | "accountHolder"
  | "state"
  | "employerName"
  | "employerEin"
  | "wages"
  | "federalWithheld"
  | "socialSecurityWages"
  | "socialSecurityTips"
  | "box10DependentCareBenefits"
  | "box12CodeDD"
  | "box12CodeW"
  | "socialSecurityWithheld"
  | "medicareWages"
  | "medicareWithheld"
  | "stateWages"
  | "stateWithheld";

const w2SuggestedFieldLabels: Record<W2SuggestedField, string> = {
  accountHolder: "W-2 recipient",
  state: "Box 15 state",
  employerName: "Employer name",
  employerEin: "Employer EIN",
  wages: "Box 1 wages",
  federalWithheld: "Box 2 federal tax withheld",
  socialSecurityWages: "Box 3 social security wages",
  socialSecurityTips: "Box 7 social security tips",
  box10DependentCareBenefits: "Box 10 dependent care benefits",
  box12CodeDD: "Box 12 code DD cost of employer-sponsored health coverage",
  box12CodeW: "Box 12 code W employer HSA contributions",
  socialSecurityWithheld: "Box 4 social security tax withheld",
  medicareWages: "Box 5 medicare wages",
  medicareWithheld: "Box 6 medicare tax withheld",
  stateWages: "Box 16 state wages",
  stateWithheld: "Box 17 state income tax",
};

function getW2SuggestedFieldLabel(field: W2SuggestedField): string {
  return w2SuggestedFieldLabels[field];
}

export interface GuidedSuggestedFieldState {
  sourceLabel: string;
  sourceType?: string;
  status: "pending-confirmation" | "confirmed";
}

export const emptyW2Entry: W2EntryData = {
  accountHolder: "",
  stateTaxReporting: "",
  state: "",
  employerName: "",
  employerEin: "",
  wages: "",
  federalWithheld: "",
  socialSecurityWages: "",
  socialSecurityTips: "",
  socialSecurityWithheld: "",
  medicareWages: "",
  medicareWithheld: "",
  stateWages: "",
  stateWithheld: "",
  aiSuggestedFields: {},
};

export interface NecEntryData {
  sourceTaxYear?: string;
  cashTips?: string; qualifiedOvertimeCompensation?: string; treasuryTippedOccupationCodes?: string[];
  payerName: string;
  payerTin: string;
  nonemployeeCompensation: string;
  federalWithheld: string;
  accountHolder?: "primary" | "spouse" | "";
  stateTaxReporting?: "none" | "single" | "multiple" | "";
  state?: string;
  stateIncome?: string;
  stateWithheld?: string;
}

export const emptyNecEntry: NecEntryData = {
  payerName: "",
  payerTin: "",
  nonemployeeCompensation: "",
  federalWithheld: "",
};

export interface ScheduleCExpenseData {
  employeeBenefitPrograms?: string;
  advertising: string;
  carAndTruck: string;
  insurance: string;
  officeExpense: string;
  supplies: string;
  travel: string;
  meals: string;
  utilities: string;
  otherExpenses: string;
}

export const emptyScheduleCExpenses: ScheduleCExpenseData = {
  advertising: "",
  carAndTruck: "",
  insurance: "",
  officeExpense: "",
  supplies: "",
  travel: "",
  meals: "",
  utilities: "",
  otherExpenses: "",
};

export type ScheduleCExpenseSuggestionCategory =
  | keyof ScheduleCExpenseData
  | "not-business"
  | "needs-review";

export interface ScheduleCBankStatementSuggestion {
  id: string;
  date: string;
  description: string;
  amount: string;
  sourceSection?: string;
  sourceQuote?: string;
  suggestedCategory: ScheduleCExpenseSuggestionCategory;
  suggestedBusinessUse: boolean;
  confidence: "high" | "low";
  reason: string;
  appliedCategory?: keyof ScheduleCExpenseData | null;
  dismissed?: boolean;
}

export interface ScheduleCBankStatementAnalysis {
  id: string;
  fileName: string;
  label: string;
  uploadedAt: string;
  summary: string;
  institution?: string;
  statementPeriod?: string;
  suggestions: ScheduleCBankStatementSuggestion[];
  /** Unconfirmed source proposals; never included in expense totals automatically. */
  sourceFacts?: import("@tax-engine/engine/src/ai-application-schemas").AiSourceFact[];
}

export interface SelfEmploymentIncomeDocumentSuggestion {
  id: string;
  date: string;
  description: string;
  amount: string;
  sourceQuote?: string;
  confidence: "high" | "low";
  reason: string;
  applied: boolean;
  dismissed?: boolean;
}

export interface SelfEmploymentIncomeDocumentAnalysis {
  id: string;
  fileName: string;
  label: string;
  uploadedAt: string;
  summary: string;
  payer?: string;
  documentPeriod?: string;
  suggestions: SelfEmploymentIncomeDocumentSuggestion[];
  /** Unconfirmed source proposals; never included in gross receipts automatically. */
  sourceFacts?: import("@tax-engine/engine/src/ai-application-schemas").AiSourceFact[];
}

// ── Investment income data ────────────────────────────────────────────────

export interface InterestEntryData extends InvestmentSourceData {
  payer: string;
  interestIncome: string;
  federalWithheld: string;
  earlyWithdrawalPenalty?: string;
  usSavingsBondInterest?: string;
  foreignTaxPaid?: string;
  foreignCountry?: string;
  taxExemptInterest?: string;
  privateActivityBondInterest?: string;
  paDirectObligationInterest?: string;
  marketDiscount?: string;
  bondPremium?: string;
  treasuryBondPremium?: string;
  taxExemptBondPremium?: string;
}

export const emptyInterestEntry: InterestEntryData = {
  payer: "",
  interestIncome: "",
  federalWithheld: "",
};

export interface DividendEntryData extends InvestmentSourceData {
  payer: string;
  ordinaryDividends: string;
  qualifiedDividends: string;
  capitalGainDistributions: string;
  federalWithheld: string;
  section199ADividends: string;
  directReitDividendFacts?: GuidedDirectReitDividendFacts;
  originalStatementReference?: string;
  directQualifiedDividendFacts2026?: GuidedDirectQualifiedDividendFacts;
  foreignTaxPaid: string;
  foreignCountry?: string;
  section1250Gain?: string;
  section1202Gain?: string;
  collectiblesGain?: string;
  nondividendDistributions?: string;
  exemptInterestDividends?: string;
  specifiedPrivateActivityBondInterest?: string;
  section897OrdinaryDividends?: string;
  section897CapitalGain?: string;
}

export const emptyDividendEntry: DividendEntryData = {
  payer: "",
  ordinaryDividends: "",
  qualifiedDividends: "",
  capitalGainDistributions: "",
  federalWithheld: "",
  section199ADividends: "",
  foreignTaxPaid: "",
};

export interface CapitalGainTransactionData {
  description: string;
  dateAcquired: string;
  dateSold: string;
  proceeds: string;
  costBasis: string;
  holdingPeriod: "" | "short" | "long";
  basisReportedToIRS: boolean | null;
  digitalAsset: boolean | null;
  washSale?: boolean | null;
  washSaleDisallowed?: string;
  adjustments?: string;
  sourceClassificationConfirmed?: boolean | null;
  specialGainCharacter?: "" | "ordinary" | "collectible" | "qsbs" | "other";
}

export const emptyCapitalGainTransaction: CapitalGainTransactionData = {
  description: "",
  dateAcquired: "",
  dateSold: "",
  proceeds: "",
  costBasis: "",
  holdingPeriod: "",
  basisReportedToIRS: null,
  digitalAsset: null,
  washSale: null,
  washSaleDisallowed: "",
  adjustments: "",
  sourceClassificationConfirmed: null,
  specialGainCharacter: "",
};

export interface BrokerageEntryData extends InvestmentSourceData {
  broker: string;
  sourceId?: string;
  sourceTaxYear?: string;
  federalWithheld?: string;
  withholdingOnlyOpenShortSale?: {
    description: string; openedDate: string;
    stillOpenAtYearEndConfirmed: boolean | null; otherNumberedBoxesBlankConfirmed: boolean | null;
  };
  transactions: CapitalGainTransactionData[];
}

export const emptyBrokerageEntry: BrokerageEntryData = {
  broker: "",
  transactions: [emptyCapitalGainTransaction],
};

// ── Deductions data ─────────────────────────────────────────────────────────

export type DeductionMethod = "standard" | "itemized" | "nonitemized";

export interface MortgageEntryData extends MortgageSourceData {
  lender: string;
  mortgageInterest: string;
  outstandingPrincipal: string;
  originationDate: string;
}

export const emptyMortgageEntry: MortgageEntryData = { lender: "", mortgageInterest: "", outstandingPrincipal: "", originationDate: "" };

export interface DonationEntryData {
  organization: string;
  type: "" | "cash" | "appreciated_stock" | "property" | "other";
  amount: string;
  cashAmountBasis?: "net-contribution" | "gross-payment" | null;
  cashBenefitValue?: string;
  cashExcessGiftIntended?: boolean | null;
  cashStateLocalTaxCredit?: string;
  cashStateLocalTaxCreditMaximum?: string;
  /** Whether any credit was applied against tax for the year of payment or the preceding year. */
  cashStateLocalTaxCreditApplied?: boolean | null;
  tangiblePropertyUse?: {
    sourceReference?: string;
    doneeUse?: "related" | "unrelated" | null;
    ordinaryWholeInterestConfirmed?: boolean | null;
    noAdditionalValuationRuleConfirmed?: boolean | null;
  };
  date: string;
  costBasis: string;
  isLongTermCapitalGain: boolean | null;
  /** Saved legacy provenance; true does not establish a recipient tax category. */
  isPrivateFoundation: boolean | null;
  recipientCategory?: "fifty-percent" | "private-nonoperating" | "other-thirty-percent" | null;
  qualifiedOrganization?: boolean | null;
  supportingOrganization?: boolean | null;
  donorAdvisedFund?: boolean | null;
  qualifiedAppreciatedStock?: boolean | null;
}

export const emptyDonationEntry: DonationEntryData = { organization: "", type: "", amount: "", date: "", costBasis: "", isLongTermCapitalGain: null, isPrivateFoundation: null };

export interface DeductionData {
  method: DeductionMethod;
  manualWinningsTaxYear?: number | null;
  withholdingAllocationTaxYear?: number | null;
  directItemizedAmountsTaxYear?: number | null;
  medicalExpenses: string;
  medicalMileage?: MedicalMileageDraft;
  medicalReceipt?: MedicalReceiptDraft;
  stateLocalTaxes: string;
  nonW2IncomeTaxesDeductedElsewhere?: string;
  realEstateTaxes: string;
  mortgageInterest: string;
  charitableContributions: string;
  casualtyLosses: string;
  otherItemized: string;
  personalPropertyTaxes?: string;
  investmentInterestExpense?: string;
  investmentInterestSources?: InvestmentInterestSourceData;
  gamblingWinnings?: string;
  gamblingLosses?: string;
  gamblingExpenses?: string;
  mortgageEntries?: MortgageEntryData[];
  mortgageWorksheet?: MortgageWorksheetData;
  unreportedMortgage?: UnreportedMortgageData;
  donationEntries?: DonationEntryData[];
  charitableCarryoverSources?: CharitableCarryoverData;
  k1CharitableSources?: K1CharitableSourcesData;
  cryptoDonations?: CryptoDonationData[];
}

export const emptyDeductionData: DeductionData = {
  method: "standard",
  medicalExpenses: "",
  stateLocalTaxes: "",
  realEstateTaxes: "",
  mortgageInterest: "",
  charitableContributions: "",
  casualtyLosses: "",
  otherItemized: "",
};

// ── Adjustments data ──────────────────────────────────────────────────────

export interface AdjustmentData {
  alimonyAmountsTaxYear?: number | null;
  movingExpenses?: MovingExpensesDraft;
  movingExpensesNotApplicable?: true;
  k1LossSources?: K1LossSourcesData;
  form6198PartII?: GuidedForm6198PartIIData;
  reitPtpLossSource?: GuidedReitPtpLossSource;
  codNolSources?: CodNolData;
  codPrincipalResidenceSources?: CodPrincipalResidenceData;
  currentLossOrigin?: CurrentLossOriginData;
  netOperatingLossSources?: NetOperatingLossData;
  foreignIncome?: ForeignIncomeData;
  hsaAccounts?: HsaAccountData[];
  hsaDeduction: string;
  studentLoanInterest: string;
  studentLoanFacts?: StudentLoanData;
  selfEmployedHealthInsurance: string;
  healthInsuranceFacts?: HealthInsuranceData;
  educatorExpenses: string;
  educatorExpenseSources?: EducatorSourceData[];
  iraDeduction: string;
  alimonyPaid: string;
  iraContributions?: {
    primaryContributions: string;
    primaryIsActiveParticipant: boolean | null;
    spouseContributions: string;
    spouseIsActiveParticipant: boolean | null;
    primaryCompensation?: string;
    spouseCompensation?: string;
    primaryRothContributions?: string;
    spouseRothContributions?: string;
    primarySection501c18Contributions?: string;
    spouseSection501c18Contributions?: string;
    contributionTaxYear?: string;
    contributionTimingConfirmed?: boolean | null;
    specialContributionRulesRequired?: boolean | null;
    sourceFactsConfirmed?: boolean | null;
  };
  alimonyQualification?: {
    instrumentDate: string;
    post2018ModificationAppliesNewRules: boolean | null;
    paidInCash: boolean | null;
    notDesignatedNondeductible: boolean | null;
    notChildSupport: boolean | null;
    noJointReturnWithRecipient: boolean | null;
    householdRequirementMet: boolean | null;
    noPaymentsAfterRecipientDeath: boolean | null;
    recipientSsn: string;
  };
}

export const emptyAdjustmentData: AdjustmentData = {
  hsaDeduction: "",
  studentLoanInterest: "",
  selfEmployedHealthInsurance: "",
  educatorExpenses: "",
  iraDeduction: "",
  alimonyPaid: "",
};

// ── Payments data ───────────────────────────────────────────────────────────

export interface EstimatedPaymentEntry {
  date: string;
  amount: string;
  receiptReference?: string;
  application?: { taxYear: string; confirmed: boolean | null };
}

export const emptyEstimatedPayment: EstimatedPaymentEntry = {
  date: "",
  amount: "",
};

export interface PaymentData {
  estimatedTaxFacts?: EstimatedTaxFactsData;
  estimatedPayments: EstimatedPaymentEntry[];
  otherPayments: string;
  extensionPayments?: EstimatedPaymentEntry[];
  priorYearAppliedCredits?: { sourceTaxYear: string; amount: string; priorReturnOwner?: FederalPriorReturnOwner }[];
}

export const emptyPaymentData: PaymentData = {
  estimatedPayments: [],
  otherPayments: "",
};

// ── Credits data ────────────────────────────────────────────────────────────

export interface CareProviderData {
  name: string; address: string;
  identifierType: "tin" | "tax_exempt" | "foreign_no_us_tin" | "employer_furnished" | "withheld" | "";
  taxId?: string; dueDiligenceStatement?: string;
  householdEmployee?: boolean | null; amountPaid: string;
}
export interface CareQualifyingPersonData {
  firstName: string; lastName: string; identifierType: "tax_id" | "died" | ""; taxId?: string;
  over12Disabled?: boolean | null; qualifyingPersonConfirmed?: boolean | null; qualifiedExpenses: string;
}
export interface DependentCareData {
  expenses: string;
  qualifyingIndividuals: string;
  primaryEarnedIncome?: string;
  spouseEarnedIncome?: string;
  useDeceasedSpouseEarnedIncome?: boolean | null;
  excludedDependentCareBenefits?: string;
  eligibilityConfirmed?: boolean | null;
  priorYearExpenseCredit?: string;
  mfsPriorYearExpenseEligibilityConfirmed?: boolean | null;
  sourceFactsConfirmed?: boolean | null;
  receivedBenefits?: boolean | null;
  usesDeemedIncome?: boolean | null;
  mfsLivingApart?: {
    spouseLivedApartLast6Months?: boolean | null;
    paidOverHalfHomeCost?: boolean | null;
    qualifyingPersonMainHomeOverHalfYear?: boolean | null;
  };
  providers?: CareProviderData[];
  qualifyingPersons?: CareQualifyingPersonData[];
}

export const emptyDependentCareData: DependentCareData = {
  expenses: "",
  qualifyingIndividuals: "",
};

export interface EducationInstitutionData {
  name: string; address: string; ein?: string;
  receivedCurrentYear1098T?: boolean | null;
  receivedPriorYear1098TWithBox7?: boolean | null;
}
export interface EducationStudentSourceData {
  name: string;
  qualifiedExpenses: string;
  studentTaxId?: string;
  studentRole?: "primary" | "spouse" | "dependent" | "";
  studentTinEligible?: boolean | null;
  studentSsnEligible?: boolean | null;
  institutionEligible?: boolean | null;
  expensesEligibilityConfirmed?: boolean | null;
  form1098TRequirementMet?: boolean | null;
  institutions?: EducationInstitutionData[];
}
export interface EducationLlcStudentData extends EducationStudentSourceData { courseEligibilityConfirmed?: boolean | null }
export interface EducationStudentData extends EducationStudentSourceData {
  priorYearsClaimed: string;
  completedFirstFourYearsBeforeYear?: boolean | null;
  enrolledAtLeastHalfTime?: boolean | null;
  pursuingDegreeOrCredential?: boolean | null;
  felonyDrugConviction?: boolean | null;
  studentSsnEligible?: boolean | null;
  institutionEin?: string;
  requiresPriorYearsConfirmation?: boolean;
  sourceFactsConfirmed?: boolean | null;
}

export const emptyEducationStudent: EducationStudentData = {
  name: "",
  qualifiedExpenses: "",
  priorYearsClaimed: "",
};

export interface EducationCreditData {
  aocStudents: EducationStudentData[];
  llcStudents?: EducationLlcStudentData[];
  llcExpenses: string;
  aotcClaimantFactsTaxYear?: number;
  refundableAocEligible?: boolean | null;
  primarySsnEligible?: boolean | null;
  spouseSsnEligible?: boolean | null;
  primaryTinEligible?: boolean | null;
  canBeClaimedAsDependent?: boolean | null;
  claimedAsDependent?: boolean | null;
  nonresidentAlien?: boolean | null;
  residentJointElection?: boolean | null;
  aocBanInEffect?: boolean | null;
  form8862Required?: boolean | null;
  form8862Completed?: boolean | null;
  possessionIncomeExclusion?: string;
  refundableAocFacts?: { fullTimeStudent?: boolean | null; earnedIncome?: string; totalSupport?: string; parentAlive?: boolean | null };
}

export const emptyEducationCreditData: EducationCreditData = {
  aocStudents: [],
  llcExpenses: "",
};

export interface EnergyHomeData {
  id: string;
  owner?: "primary" | "spouse" | "joint" | "";
  address: { street: string; unit?: string; city: string; state: string; zip: string };
  locatedInUnitedStates?: boolean | null; usedAsResidence?: boolean | null;
  mainHomeFor?: "primary" | "spouse" | "both" | "neither" | "";
  mainHomeStartDate?: string; mainHomeEndDate?: string;
  ownedByTaxpayer?: boolean | null; jointOccupancyWithOtherReturn?: boolean | null;
  allOccupantCostsComplete?: boolean | null;
}
export interface EnergyPropertySourceData {
  sourceId?: string; homeId?: string;
  totalCostPaidByAllOccupants?: string;
  associationCostShare?: boolean | null;
  associationAllocation?: { totalQualifiedCost: string; numerator: string; denominator: string; sourceReference: string };
}
export interface EnergyCreditData {
  sourceFactsConfirmed?: boolean | null;
  separateSpousalMainHomes?: boolean | null;
  homes?: EnergyHomeData[];
  solarElectricCost: string;
  solarWaterHeatingCost: string;
  insulationCost: string;
  exteriorDoorsWindowsCost: string;
  roofCost: string;
  energyEfficientHvacCost: string;
  waterHeaterHeatPumpCost: string;
  qualifiedImprovements?: EnergyImprovementData[];
  cleanEnergyProperties?: CleanEnergyPropertyData[];
  residenceEligibilityConfirmed?: boolean | null;
  priorYearCarryforward?: string;
  carryforwardSourceTaxYear?: string;
  carryforwardConfirmed?: boolean | null;
  legacyRoofTreatment?: "" | "not_eligible" | "qualified_solar_component";
}

export type EnergyImprovementCategory = "insulation" | "exterior_door" | "windows_skylights" | "central_ac" | "gas_water_heater" | "furnace_boiler" | "electrical_panel" | "heat_pump" | "heat_pump_water_heater" | "biomass" | "home_energy_audit";
export interface EnergyImprovementData extends EnergyPropertySourceData {
  originalUseByTaxpayer?: boolean | null; expectedFiveYearUse?: boolean | null;
  newConstruction?: boolean | null; auditReportCertified?: boolean | null;
  enabledPropertyIds?: string[]; panelLoadAmps?: string;
  panelCodeComplianceConfirmed?: boolean | null; consecutiveYearElection?: boolean | null;
  priorYearCreditClaimed?: boolean | null;
  category: EnergyImprovementCategory | "";
  qualifiedCost: string;
  installationCompletedDate: string;
  qualificationConfirmed: boolean | null;
  manufacturerQualifiedId?: string;
}
export type CleanEnergyCategory = "solar_electric" | "solar_water" | "fuel_cell" | "small_wind" | "geothermal" | "battery";
export interface CleanEnergyPropertyData extends EnergyPropertySourceData {
  batteryKilowattHours?: string;
  category: CleanEnergyCategory | "";
  qualifiedCost: string;
  installationCompletedDate: string;
  qualificationConfirmed: boolean | null;
  fuelCellKilowattCapacity?: string;
}

export const emptyEnergyCreditData: EnergyCreditData = {
  solarElectricCost: "",
  solarWaterHeatingCost: "",
  insulationCost: "",
  exteriorDoorsWindowsCost: "",
  roofCost: "",
  energyEfficientHvacCost: "",
  waterHeaterHeatPumpCost: "",
};

export interface CreditsData {
  personalEvCharger?: GuidedPersonalEvCharger;
  saversCredit?: GuidedSaversCreditData;
  minimumTaxCredit?: MinimumTaxCreditData;
  premiumTaxCredit?: PremiumTaxCreditData;
  dependentCare: DependentCareData;
  dependentCareBenefits?: CareBenefitsData;
  education: EducationCreditData;
  educationRecapture?: GuidedEducationRecapture;
  educationDistributions?: EducationDistributionData;
  savingsBondEducation?: SavingsBondEducationData;
  energy: EnergyCreditData;
  vehicles?: VehicleCreditData;
  adoption?: AdoptionCreditData;
}

export const emptyCreditsData: CreditsData = {
  dependentCare: emptyDependentCareData,
  education: emptyEducationCreditData,
  energy: emptyEnergyCreditData,
};

// ── Other taxes data ──────────────────────────────────────────────────────

export interface OtherTaxesData {
  householdAmountsTaxYear?: number | null;
  niitSources?: NiitSourceData;
  foreignTaxElection?: ForeignTaxElectionData;
  householdEmploymentWages: string;
  acknowledgedSETax: boolean;
  acknowledgedAdditionalMedicare: boolean;
  acknowledgedNIIT: boolean;
  householdEmployees?: HouseholdEmployeeData[];
  futaApplies?: boolean | null;
  futaSectionA?: boolean | null;
  stateUnemploymentContributions?: string;
  stateUnemploymentContributionsPaidLate?: string;
  futaStatePeriods?: {
    state: string; periodStart: string; periodEnd: string; taxableWages: string;
    hasAssignedExperienceRate: boolean | null; experienceRatePercent: string; contributionsPaidTimely: string;
    futaCreditReductionWages?: string;
  }[];
  futaCreditReduction?: string;
}

export interface HouseholdEmployeeData {
  name: string;
  cashWages: string;
  federalIncomeTaxWithheld: string;
  isSpouse: boolean | null;
  isChildUnder21: boolean | null;
  isParent: boolean | null;
  parentCareExceptionApplies?: boolean | null;
  isUnder18NonPrincipal: boolean | null;
}

export const emptyHouseholdEmployee: HouseholdEmployeeData = { name: "", cashWages: "", federalIncomeTaxWithheld: "", isSpouse: null, isChildUnder21: null, isParent: null, isUnder18NonPrincipal: null };

export const emptyOtherTaxesData: OtherTaxesData = {
  householdEmploymentWages: "",
  acknowledgedSETax: false,
  acknowledgedAdditionalMedicare: false,
  acknowledgedNIIT: false,
};

// ── State return data ────────────────────────────────────────────────────────

export interface StateEstimatedPaymentEntry {
  date: string;
  amount: string;
  state?: string;
  application?: EstimatedPaymentEntry["application"];
}

export const emptyStateEstimatedPayment: StateEstimatedPaymentEntry = {
  date: "",
  amount: "",
};

export interface StateReturnData {
  pa2026CommuterWages?: import("@/engine/state/pa-2026-commuter-wage-estimate").PACommuterDraft;
  paMarriedOrdinarySources?: import('@/models/pa-married-ordinary-sources').PAMarriedOrdinarySources;
  /** Year of a deductible payment in the last confirmed paired PA inventory. */
  lastConfirmedPAMarriedPaymentYear?: number;
  zeroIncomeMiscSources?: ZeroIncomeMiscSourceDraft[];
  stateEstimatedPayments: StateEstimatedPaymentEntry[];
  additionalStateWithholding: string;
  additionalStateWithholdingEntries?: StateWithholdingEntry[];
  ohioInterestAllocation?: OhioInterestAllocation;
  ohioRetirementCredit?: OhioRetirementCreditDraft;
  ohioResidency?: OhioResidencyDraft;
  ohioPayments?: OhioPaymentDraft;
  lastConfirmedOHScheduleAPaymentYear?: number;
  /** Last verified cash-year school receipt or applied refund until the district inventory is reconciled. */
  lastConfirmedOHSchoolScheduleAPaymentYear?: number;
  ohioReturnHeaderSources?: OhioReturnHeaderDraft;
  ohioSchoolDistrict?: OhioSchoolDistrictDraft;
  ohioSeniorRetireeDistrict?: OhioSeniorRetireeDistrictDraft;
  ohio2026SchoolSources?: Ohio2026SchoolDraft;
  ohio2026OrdinaryEmployment?: Ohio2026OrdinaryEmploymentDraft;
  pa2026RetirementEstimate?: import('./guided-pa-2026-retirement').PA2026RetirementEstimateDraft;
  ohio2026Retirement?: import('./guided-ohio-2026-retirement').Ohio2026RetirementReviewDraft;
  ohioReciprocalWages?: OhioReciprocalWagesDraft;
  paResidencySources?: PAResidencySources;
  paReciprocitySources?: PAReciprocitySources;
  paOrdinaryReturnFacts?: PAOrdinaryReturnFacts;
  /** Existing storage key for the year of a positive estimate or applied refund in the last confirmed PA inventory. */
  lastConfirmedPAEstimateYear?: number;
  paOrdinaryReturnCompletionSources?: GuidedPAOrdinaryReturnCompletionSources;
  /** Spec: state/pa-local-eit-final-return.yaml#guided-interview. Act 32 local earned income tax records. */
  paLocalEITSources?: GuidedPALocalEITDraft;
}

export interface StateWithholdingEntry {
  payer: string;
  documentType: string;
  state: string;
  taxYear: string;
  amount: string;
}

export const emptyStateWithholdingEntry: StateWithholdingEntry = { payer: "", documentType: "", state: "", taxYear: "", amount: "" };

export const emptyStateReturnData: StateReturnData = {
  stateEstimatedPayments: [],
  additionalStateWithholding: "",
};

// ── Section data map ────────────────────────────────────────────────────────

export interface SectionDataMap {
  "personal-info"?: PersonalInfoData;
  "income-w2"?: { entries: W2EntryData[]; combatPayElection?: EicCombatPayElection };
  "income-self-employment"?: {
    necEntries: NecEntryData[];
    cardTipSource?: GuidedCardTipSource;
    manualGrossReceipts: string;
    expenses: ScheduleCExpenseData;
    bankStatementAnalyses?: ScheduleCBankStatementAnalysis[];
    incomeDocumentAnalyses?: SelfEmploymentIncomeDocumentAnalysis[];
    qbiMateriallyParticipated?: boolean | null;
    businessFacts?: BusinessSourceData;
  };
  "income-investments"?: InvestmentData;
  "income-retirement"?: { entries: RetirementEntryData[]; basisSources?: GuidedIraBasisData };
  "income-rental"?: { entries: RentalPropertyEntryData[] };
  "income-royalties"?: RoyaltyIncomeData;
  "income-social-security"?: SocialSecurityData;
  "income-unemployment"?: UnemploymentData;
  "deductions"?: DeductionData;
  "additional-deductions"?: AdditionalDeductionsData;
  "adjustments"?: AdjustmentData;
  "credits"?: CreditsData;
  "other-taxes"?: OtherTaxesData;
  "payments"?: PaymentData;
  "review"?: {
    scheduleBPartThreeByYear?: Partial<Record<2025 | 2026, ScheduleBPartThreeDraft>>;
    qof2026Disclosure?: boolean | null;
    ordinary2026JointWageDividend?: import("./guided-2026-joint-wage-dividend-preview").JointWageDividend2026Confirmation;
  };
  "state-return"?: StateReturnData;
  [key: string]: unknown;
}

export type SelfEmploymentSectionData = NonNullable<SectionDataMap["income-self-employment"]>;

// ── Flow state ─────────────────────────────────────────────────────────────

export type GuidedFlowPhase = "segmentation" | "interview" | "complete";

export interface GuidedFlowState {
  factsVersion?: 2 | typeof LLC_YEAR_FACTS_VERSION;
  /** This optional paper workpaper lives only in the browser's private draft and encrypted recovery. */
  federalOrdinaryPaperDraft?: import("./guided-federal-ordinary-paper-sources").GuidedFederalOrdinaryPaperDraft;
  /** Null or absent means the year has not been confirmed; never default in the adapter. */
  taxYear?: number | null;
  phase: GuidedFlowPhase;
  segmentation: SegmentationAnswers;
  /** Index into the routed section list (0-based) */
  currentSectionIndex: number;
  /** Completed section IDs */
  completedSections: InterviewSectionId[];
  /** User-entered data keyed by section ID */
  sectionData: SectionDataMap;
}

export const initialFlowState: GuidedFlowState = {
  factsVersion: 2,
  taxYear: null,
  phase: "segmentation",
  segmentation: emptySegmentation,
  currentSectionIndex: 0,
  completedSections: [],
  sectionData: {},
};

function addCurrencyStrings(left: string, right: string) {
  const total = parseGuidedCurrency(left).plus(parseGuidedCurrency(right));
  return total.toFixed(Math.max(2, total.decimalPlaces()));
}

export function acceptSelfEmploymentIncomeSuggestion(
  section: SelfEmploymentSectionData,
  analysisId: string,
  suggestionId: string,
): SelfEmploymentSectionData {
  const analysis = section.incomeDocumentAnalyses?.find((entry) => entry.id === analysisId);
  const suggestion = analysis?.suggestions.find((entry) => entry.id === suggestionId);

  if (!analysis || !suggestion || suggestion.applied || suggestion.dismissed) {
    return section;
  }

  return {
    ...section,
    manualGrossReceipts: addCurrencyStrings(section.manualGrossReceipts, suggestion.amount),
    ...(section.businessFacts ? { businessFacts: { ...section.businessFacts, incomeReconciled: null } } : {}),
    incomeDocumentAnalyses: section.incomeDocumentAnalyses?.map((entry) => (
      entry.id !== analysisId
        ? entry
        : {
            ...entry,
            suggestions: entry.suggestions.map((candidate) => (
              candidate.id !== suggestionId
                ? candidate
                : {
                    ...candidate,
                    applied: true,
                  }
            )),
          }
    )),
  };
}

export function dismissSelfEmploymentIncomeSuggestion(
  section: SelfEmploymentSectionData,
  analysisId: string,
  suggestionId: string,
): SelfEmploymentSectionData {
  return {
    ...section,
    incomeDocumentAnalyses: section.incomeDocumentAnalyses?.map((entry) => (
      entry.id !== analysisId
        ? entry
        : {
            ...entry,
            suggestions: entry.suggestions.map((candidate) => (
              candidate.id !== suggestionId
                ? candidate
                : {
                    ...candidate,
                    dismissed: true,
                  }
            )),
          }
    )),
  };
}

function withDefaultSectionData(sectionData: SectionDataMap): SectionDataMap {
  return {
    ...sectionData,
    deductions: sectionData.deductions ?? { ...emptyDeductionData },
  };
}

// ── Progress calculation ───────────────────────────────────────────────────

export interface FlowProgress {
  currentSectionIndex: number;
  totalSections: number;
  completedSections: number;
  percentComplete: number;
  currentSection: InterviewSectionDefinition | null;
  sections: InterviewSectionDefinition[];
}

export function getGuidedSectionRoute(state: GuidedFlowState): InterviewSectionDefinition[] {
  const adjustments = state.sectionData.adjustments;
  const hasSavedAdjustmentRecords = hasAlimonyAmounts(adjustments) || adjustments?.movingExpenses !== undefined
    || adjustments?.movingExpensesNotApplicable === true || hasMovingW2Source(state)
    || adjustments?.reitPtpLossSource !== undefined
    || adjustments?.form6198PartII !== undefined
    || Boolean(adjustments?.iraContributions || state.sectionData.credits?.saversCredit);
  return buildSectionRoute(
    state.segmentation, hasSavedAdjustmentRecords, guidedQofDiscovery(state).needsDetails,
    hasHouseholdAmounts(state.sectionData["other-taxes"]), !!state.sectionData["additional-deductions"]?.form8919ReasonA,
  );
}

export function clearGuidedReitPtpLossSelection(state: GuidedFlowState): GuidedFlowState {
  if (state.sectionData.adjustments?.reitPtpLossSource !== undefined
    || !state.segmentation.lifeEvents.includes("reit-ptp-loss-carryforward")) return state;
  return { ...state, segmentation: {
    ...state.segmentation,
    lifeEvents: state.segmentation.lifeEvents.filter(event => event !== "reit-ptp-loss-carryforward"),
  } };
}

export type VisitedSectionStatus = "not-started" | "complete" | "skipped" | "needs-review";

const SKIPPED_WHEN_EMPTY_SECTIONS = new Set<InterviewSectionId>(["personal-info"]);

export interface FlowCompletionSummary {
  totalSections: number;
  completedSections: number;
  skippedSections: number;
  needsReviewSections: number;
  sections: InterviewSectionDefinition[];
}

export interface GuidedReviewIssue {
  sectionId: InterviewSectionId;
  sectionLabel: string;
  status: "skipped" | "needs-review";
  message: string;
  actionLabel: string;
}

export function computeFlowProgress(state: GuidedFlowState): FlowProgress {
  const completion = summarizeFlowCompletion(state);
  const totalSections = completion.totalSections;
  const completedSections = completion.completedSections;
  const percentComplete = totalSections > 0
    ? Math.round((completedSections / totalSections) * 100)
    : 0;
  const currentSection = completion.sections[state.currentSectionIndex] ?? null;

  return {
    currentSectionIndex: state.currentSectionIndex,
    totalSections,
    completedSections,
    percentComplete,
    currentSection,
    sections: completion.sections,
  };
}

/** Display analysis of the entire current state, shared only within one render. */
export interface GuidedRenderAnalysis {
  completion: FlowCompletionSummary;
  progress: FlowProgress;
  sectionStatuses: ReadonlyMap<InterviewSectionId, VisitedSectionStatus>;
}

export function analyzeGuidedRender(state: GuidedFlowState): GuidedRenderAnalysis {
  return analyzeGuidedRenderUsing(state, section => getVisitedSectionStatus(state, section));
}

function analyzeGuidedRenderUsing(state: GuidedFlowState, statusFor: (section: InterviewSectionId) => VisitedSectionStatus): GuidedRenderAnalysis {
  const sections = getGuidedSectionRoute(state);
  const sectionStatuses = new Map(sections.map(section =>
    [section.id, statusFor(section.id)] as const));
  const completion = sections.reduce<FlowCompletionSummary>((summary, section) => {
    const status = sectionStatuses.get(section.id);
    if (status === "complete") summary.completedSections += 1;
    else if (status === "skipped") summary.skippedSections += 1;
    else if (status === "needs-review") summary.needsReviewSections += 1;
    return summary;
  }, {
    totalSections: sections.length,
    completedSections: 0,
    skippedSections: 0,
    needsReviewSections: 0,
    sections,
  });
  return {
    completion,
    sectionStatuses,
    progress: {
      currentSectionIndex: state.currentSectionIndex,
      totalSections: completion.totalSections,
      completedSections: completion.completedSections,
      percentComplete: completion.totalSections > 0
        ? Math.round((completion.completedSections / completion.totalSections) * 100)
        : 0,
      currentSection: sections[state.currentSectionIndex] ?? null,
      sections,
    },
  };
}

// ── Navigation helpers ─────────────────────────────────────────────────────

export function canGoBack(state: GuidedFlowState): boolean {
  return state.phase === "interview" && state.currentSectionIndex > 0;
}

export function canGoForward(state: GuidedFlowState): boolean {
  const sections = getGuidedSectionRoute(state);
  return state.phase === "interview" && state.currentSectionIndex < sections.length - 1;
}

export function goToNextSection(state: GuidedFlowState): GuidedFlowState {
  const sections = getGuidedSectionRoute(state);
  const currentSection = sections[state.currentSectionIndex];
  const nextIndex = state.currentSectionIndex + 1;

  const completedSections = currentSection && !state.completedSections.includes(currentSection.id)
    ? [...state.completedSections, currentSection.id]
    : state.completedSections;

  if (nextIndex >= sections.length) {
    return {
      ...state,
      phase: "complete",
      completedSections,
    };
  }

  return {
    ...state,
    currentSectionIndex: nextIndex,
    completedSections,
  };
}

export function goToPreviousSection(state: GuidedFlowState): GuidedFlowState {
  if (state.currentSectionIndex <= 0) {
    return state;
  }

  return {
    ...state,
    currentSectionIndex: state.currentSectionIndex - 1,
  };
}

export function startInterview(segmentation: SegmentationAnswers, taxYear: number | null = null): GuidedFlowState {
  return {
    factsVersion: initialFlowState.factsVersion,
    phase: "interview",
    taxYear,
    segmentation,
    currentSectionIndex: 0,
    completedSections: [],
    sectionData: withDefaultSectionData({}),
  };
}

function invalidateStudentLoanYearFacts(draft: StudentLoanData): StudentLoanData {
  return {
    ...draft,
    sourceFactsConfirmed: null,
    primaryClaimedAsDependent: null,
    spouseClaimedAsDependent: null,
    ...(draft.loans?.length ? { loans: draft.loans.map(loan => ({ ...loan, paymentsInTaxYearConfirmed: null })) } : {}),
  };
}

function clearCommercialScheduleCLink(vehicles: VehicleCreditData): VehicleCreditData {
  const original = vehicles.commercialOriginal;
  if (!original?.scheduleCLink) return vehicles;
  return {
    ...vehicles,
    commercialOriginal: {
      ...original,
      scheduleCLink: {
        ...original.scheduleCLink,
        reviewedFingerprint: undefined,
        sameOwnerAndVehicleConfirmed: original.scheduleCLink.sameOwnerAndVehicleConfirmed === false ? false : null,
        scopeAndAmountsConfirmed: original.scheduleCLink.scopeAndAmountsConfirmed === false ? false : null,
      },
      ...(original.workpaper ? { workpaper: { records: original.workpaper.records } } : {}),
    },
  };
}

export function setInterviewTaxYear(state: GuidedFlowState, taxYear: number | null): GuidedFlowState {
  if ((state.taxYear ?? null) === taxYear) return state;
  const wages = state.sectionData["income-w2"];
  const socialSecurity = state.sectionData["income-social-security"];
  const payments = state.sectionData.payments;
  const deductions = state.sectionData.deductions;
  const stateReturn = state.sectionData["state-return"];
  const reciprocal = stateReturn?.ohioReciprocalWages;
  const reciprocalConfirmation = reciprocal && (reciprocal.completed2026Confirmation !== undefined ||
    reciprocal.completed2026DocumentId !== undefined || reciprocal.completed2026Original !== undefined);
  const paCompletion = stateReturn?.paOrdinaryReturnCompletionSources;
  const paCare = paCompletion?.care?.careSources;
  const paHouseholdNeedsReview = paCare?.headOfHousehold2026 !== undefined;
  function requirePaymentApplication(entry: EstimatedPaymentEntry): EstimatedPaymentEntry {
    if (entry.application !== undefined || !(entry.date?.trim() || entry.amount?.trim())) return entry;
    return { ...entry, application: { taxYear: "", confirmed: null } };
  }
  const personal = state.sectionData["personal-info"];
  const spouse = personal?.spouse;
  const shortAccountingPeriod = personal?.standardDeductionFacts?.shortAccountingPeriod;
  const filerYearFactsEntered = personal && [
    personal.usResidencyMonths, personal.stateResidency, personal.livedWithSpouseAtAnyTimeDuringYear,
    personal.employmentValidSsnIssuedByDueDate, personal.tinIssuedByDueDate,
    spouse?.usResidencyMonths, spouse?.employmentValidSsnIssuedByDueDate, spouse?.tinIssuedByDueDate,
  ].some(answer => answer != null && answer !== "");
  const credits = state.sectionData.credits;
  const requireCareReview = credits?.dependentCare?.mfsPriorYearExpenseEligibilityConfirmed != null
    || credits?.dependentCare?.useDeceasedSpouseEarnedIncome != null
    || (credits?.dependentCare?.sourceFactsConfirmed === true &&
      (Number.isInteger(state.taxYear) || state.segmentation.filingStatus === "mfs"));
  const education = credits?.education;
  const aotcSourcesEntered = education && (education.aocStudents.length > 0 ||
    [education.aotcClaimantFactsTaxYear, education.aocBanInEffect, education.form8862Required, education.form8862Completed,
      education.refundableAocFacts, education.refundableAocEligible].some(answer => answer !== undefined));
  const llcSourcesEntered = !!education?.llcStudents?.length;
  const bankInterestSourcesEntered = credits?.educationDistributions?.forms?.some(row => row.bankInterestConversion);
  const selfEmployment = state.sectionData["income-self-employment"];
  const additionalDeductions = state.sectionData["additional-deductions"];
  const cardTipSchedule = additionalDeductions?.schedule1A?.businessTips.some(row => row.form1099KProof) ? additionalDeductions.schedule1A : undefined;
  const businessFacts = selfEmployment?.businessFacts;
  const renterHomeOffice = businessFacts?.homeOfficeRenter;
  const ownedHomeOffice = businessFacts?.homeOfficeOwned;
  const scheduleCForm6198 = businessFacts?.form6198PartII2026;
  const rentals = state.sectionData["income-rental"];
  const royalties = state.sectionData["income-royalties"];
  const investments = state.sectionData["income-investments"];
  const digitalAssetYearReview = investments?.digitalAssetEntries?.some(entry =>
    entry.transactions?.some(row => row.marketDiscountFacts || row.notice202620Lot));
  const dividendYearReview = investments?.dividendEntries?.some(entry => entry.directReitDividendFacts?.sourceFactsConfirmed != null
    || entry.directQualifiedDividendFacts2026?.sourceFactsConfirmed != null);
  const savedOtherTaxes = state.sectionData["other-taxes"];
  const otherTaxes = savedOtherTaxes && clearStaleScheduleHCreditReductionWages(savedOtherTaxes, null);
  const k3Election = otherTaxes?.foreignTaxElection;
  const adjustments = state.sectionData.adjustments;
  const codSources = adjustments?.codPrincipalResidenceSources;
  const studentLoanFactsToReconfirm = Number.isInteger(state.taxYear) && adjustments?.studentLoanFacts;
  const clearStudentLoanEducationDependency = studentLoanFactsToReconfirm && typeof education?.claimedAsDependent === "boolean";
  const requireAlimonyReview = Number.isInteger(state.taxYear) && hasRetainedAlimonyContext(adjustments);
  const requireHouseholdReview = Number.isInteger(state.taxYear) && hasRetainedHouseholdContext(savedOtherTaxes);
  const paperDraft = state.federalOrdinaryPaperDraft;
  const hasHomeownerOriginalDraft = paperDraft && (paperDraft.homeownerCopyDocumentId !== undefined || paperDraft.homeownerAttachment !== undefined);
  const hasTuitionOriginalDraft = paperDraft && (paperDraft.tuitionCopyDocumentId !== undefined ||
    paperDraft.tuitionAttachment !== undefined || paperDraft.tuitionPrintedBox5 !== undefined || paperDraft.tuitionBox5Remainder !== undefined);
  return {
    ...state,
    taxYear,
    ...(paperDraft && (paperDraft.confirmation || hasTuitionOriginalDraft || hasHomeownerOriginalDraft) ? {
      federalOrdinaryPaperDraft: { ...paperDraft, confirmation: undefined,
        ...(hasHomeownerOriginalDraft && { homeownerCopyDocumentId: undefined, homeownerAttachment: undefined }),
        ...(hasTuitionOriginalDraft && { tuitionCopyDocumentId: undefined, tuitionAttachment: undefined, tuitionPrintedBox5: undefined,
          tuitionBox5Remainder: undefined }),
      },
    } : {}),
    ...(llcSourcesEntered ? { factsVersion: LLC_YEAR_FACTS_VERSION } : {}),
    sectionData: {
      ...state.sectionData,
      ...(state.sectionData.review?.ordinary2026JointWageDividend ? {
        review: { ...state.sectionData.review, ordinary2026JointWageDividend: undefined },
      } : {}),
      ...(socialSecurity && (socialSecurity.ssaOnly2026 || socialSecurity.noOtherPriorYearRepaymentsConfirmed != null) ? {
        "income-social-security": {
          ...socialSecurity,
          ...(socialSecurity.ssaOnly2026 && { ssaOnly2026: undefined }),
          ...(socialSecurity.noOtherPriorYearRepaymentsConfirmed != null && { noOtherPriorYearRepaymentsConfirmed: null }),
        },
      } : {}),
      ...(stateReturn && (stateReturn.ohioRetirementCredit || stateReturn.ohio2026OrdinaryEmployment?.confirmation || stateReturn.ohio2026Retirement?.confirmation || paHouseholdNeedsReview || reciprocalConfirmation) ? { "state-return": { ...stateReturn,
        ...(reciprocalConfirmation ? { ohioReciprocalWages: clearGuidedOhio2026ReciprocalConfirmation(reciprocal) } : {}),
        ...(stateReturn.ohioRetirementCredit ? { ohioRetirementCredit: { ...stateReturn.ohioRetirementCredit, sourceFactsConfirmed: null } } : {}),
        ...(stateReturn.ohio2026OrdinaryEmployment?.confirmation ? { ohio2026OrdinaryEmployment: { ...stateReturn.ohio2026OrdinaryEmployment, confirmation: undefined } } : {}),
        ...(stateReturn.ohio2026Retirement?.confirmation ? { ohio2026Retirement: { ...stateReturn.ohio2026Retirement, confirmation: undefined } } : {}),
        ...(paCompletion && paCare && paHouseholdNeedsReview ? { paOrdinaryReturnCompletionSources: { ...paCompletion, sourceFactsConfirmed: null,
          care: { ...paCompletion.care, careSources: requireGuidedPA2026CareReview(paCare) },
        } } : {}),
      } } : {}),
      ...(Number.isInteger(state.taxYear) && wages?.entries?.some(isStartedW2) ? {
        "income-w2": {
          ...wages,
          entries: wages.entries.map(entry => isStartedW2(entry) ? { ...entry, requiresSourceYearConfirmation: true } : entry),
        },
      } : {}),
      ...(Number.isInteger(state.taxYear) && payments ? {
        payments: {
          ...payments,
          ...(payments.estimatedPayments?.length ? { estimatedPayments: payments.estimatedPayments.map(requirePaymentApplication) } : {}),
          ...(payments.extensionPayments?.length ? { extensionPayments: payments.extensionPayments.map(requirePaymentApplication) } : {}),
        },
      } : {}),
      ...(Number.isInteger(state.taxYear) && deductions ? {
        deductions: {
          ...deductions,
          ...(deductions.medicalReceipt ? { medicalReceipt: clearMedicalReceiptConfirmations(deductions.medicalReceipt) } : {}),
          ...(deductions.unreportedMortgage ? { unreportedMortgage: { ...deductions.unreportedMortgage, sourceFactsConfirmed: null } } : {}),
          ...(hasEnteredAmount(deductions.gamblingWinnings) ? { manualWinningsTaxYear: null } : {}),
          ...(hasEnteredAmount(deductions.nonW2IncomeTaxesDeductedElsewhere) ? { withholdingAllocationTaxYear: null } : {}),
          ...(directItemizedAmountFields.some(field => hasEnteredAmount(deductions[field])) ? { directItemizedAmountsTaxYear: null } : {}),
        },
      } : {}),
      ...(personal && (filerYearFactsEntered || personal.dependents?.length || personal.dependentCountConfirmedForYear !== undefined || personal.qualifyingSurvivingSpouse || shortAccountingPeriod?.sourceFactsConfirmed === true) ? {
        "personal-info": {
          ...personal,
          ...(personal.dependentCountConfirmedForYear === undefined ? {} : { dependentCountConfirmedForYear: undefined }),
          ...(personal.qualifyingSurvivingSpouse ? { qualifyingSurvivingSpouse: undefined } : {}),
          ...(shortAccountingPeriod?.sourceFactsConfirmed === true ? {
            standardDeductionFacts: { ...personal.standardDeductionFacts, shortAccountingPeriod: { ...shortAccountingPeriod, sourceFactsConfirmed: null } },
          } : {}),
          ...(filerYearFactsEntered ? {
            usResidencyMonths: "",
            stateResidency: null,
            livedWithSpouseAtAnyTimeDuringYear: undefined,
            employmentValidSsnIssuedByDueDate: undefined,
            tinIssuedByDueDate: undefined,
            ...(spouse ? { spouse: {
              ...spouse,
              usResidencyMonths: "",
              employmentValidSsnIssuedByDueDate: undefined,
              tinIssuedByDueDate: undefined,
            } } : {}),
          } : {}),
          ...(personal.dependents?.length ? {
            dependents: personal.dependents.map(clearGuidedDependentAnnualFacts),
          } : {}),
        },
      } : {}),
      ...(selfEmployment && (selfEmployment.cardTipSource || businessFacts?.incomeReconciled === true || businessFacts?.expensesReconciled === true || renterHomeOffice?.confirmed === true || ownedHomeOffice?.confirmed === true || scheduleCForm6198) ? {
        "income-self-employment": {
          ...selfEmployment,
          ...(selfEmployment.cardTipSource ? { cardTipSource: clearCardTipStatementConfirmation(selfEmployment.cardTipSource) } : {}),
          ...(businessFacts ? { businessFacts: {
            ...businessFacts,
            ...(businessFacts.incomeReconciled === true ? { incomeReconciled: null } : {}),
            ...(businessFacts.expensesReconciled === true ? { expensesReconciled: null } : {}),
            ...(renterHomeOffice?.confirmed === true ? { homeOfficeRenter: { ...renterHomeOffice, confirmed: false } } : {}),
            ...(ownedHomeOffice?.confirmed === true ? { homeOfficeOwned: { ...ownedHomeOffice, confirmed: false } } : {}),
            ...(scheduleCForm6198 ? { form6198PartII2026: { ...scheduleCForm6198, sourceFactsConfirmed: null } } : {}),
          } } : {}),
        },
      } : {}),
      ...(cardTipSchedule ? { "additional-deductions": { ...additionalDeductions, schedule1A: clearSchedule1ACardTipConfirmations(cardTipSchedule) } } : {}),
      ...(rentals?.entries?.some(entry => entry.sourceFactsConfirmed === true) ? {
        "income-rental": {
          ...rentals,
          entries: rentals.entries.map(entry => entry.sourceFactsConfirmed === true ? { ...entry, sourceFactsConfirmed: null } : entry),
        },
      } : {}),
      ...(investments && (digitalAssetYearReview || dividendYearReview) ? { "income-investments": {
        ...investments,
        ...(dividendYearReview ? { dividendEntries: investments.dividendEntries.map(entry =>
          invalidateGuidedDirectQualifiedDividend(invalidateGuidedDirectReitDividend(entry))) } : {}),
        ...(digitalAssetYearReview ? { digitalAssetEntries: investments.digitalAssetEntries?.map(entry => invalidateDigitalAssetNoticeLots({
          ...entry, sourceFactsConfirmed: null,
          transactions: entry.transactions?.map(row => ({ ...row, marketDiscountFacts: invalidateMarketDiscount(row.marketDiscountFacts) })),
        })) } : {}),
      } } : {}),
      ...(adjustments && (codSources || requireAlimonyReview || studentLoanFactsToReconfirm || adjustments.reitPtpLossSource || adjustments.form6198PartII) ? {
        adjustments: {
          ...adjustments,
          ...(adjustments.reitPtpLossSource ? { reitPtpLossSource: { ...adjustments.reitPtpLossSource, sourceFactsConfirmed: null } } : {}),
          ...(adjustments.form6198PartII ? { form6198PartII: { ...adjustments.form6198PartII, sourceFactsConfirmed: null } } : {}),
          ...(codSources ? { codPrincipalResidenceSources: invalidateGuidedCodPrincipalResidence(codSources) } : {}),
          ...(requireAlimonyReview ? { alimonyAmountsTaxYear: null } : {}),
          ...(studentLoanFactsToReconfirm ? { studentLoanFacts: invalidateStudentLoanYearFacts(studentLoanFactsToReconfirm) } : {}),
        },
      } : {}),
      ...(royalties ? { "income-royalties": invalidateRoyaltySources(royalties) } : {}),
      ...(otherTaxes && (requireHouseholdReview || otherTaxes !== savedOtherTaxes || k3Election?.qualifiedK3Statements?.length) ? {
        "other-taxes": {
          ...otherTaxes,
          ...(requireHouseholdReview ? { householdAmountsTaxYear: null } : {}),
          ...(k3Election?.qualifiedK3Statements?.length ? { foreignTaxElection: {
            ...k3Election,
            sourceFactsConfirmed: null,
            qualifiedK3Statements: k3Election.qualifiedK3Statements.map(row => ({ ...row, sourceFactsConfirmed: null })),
            ...(k3Election.creditWithoutForm1116 ? { creditWithoutForm1116: { ...k3Election.creditWithoutForm1116, sourceFactsConfirmed: null } } : {}),
          } } : {}),
        },
      } : {}),
      ...(credits && (requireCareReview || aotcSourcesEntered || llcSourcesEntered || clearStudentLoanEducationDependency || bankInterestSourcesEntered || credits.saversCredit || credits.personalEvCharger || credits.vehicles?.commercialOriginal?.scheduleCLink || credits.adoption?.mfsCarryforward2026 || credits.educationRecapture) ? { credits: { ...credits,
        ...(credits.vehicles?.commercialOriginal?.scheduleCLink ? { vehicles: clearCommercialScheduleCLink(credits.vehicles) } : {}),
        ...(credits.adoption?.mfsCarryforward2026 ? { adoption: clearMfsAdoptionCarryforwardConfirmations(credits.adoption) } : {}),
        ...(credits.educationRecapture ? { educationRecapture: invalidateEducationRecapture(credits.educationRecapture) } : {}),
        ...(requireCareReview ? { dependentCare: {
          ...clearGuidedCareSurvivingSpouseChoice(clearGuidedMfsPriorYearCareConfirmation(credits.dependentCare)), sourceFactsConfirmed: null,
        } } : {}),
        ...(credits.saversCredit ? { saversCredit: requireGuidedSaversReview(credits.saversCredit, Boolean(guidedSaversDistributionEvidence(credits.saversCredit))) } : {}),
        ...(credits.personalEvCharger ? { personalEvCharger: invalidatePersonalEvChargerSource(credits.personalEvCharger) } : {}),
        ...(education && (aotcSourcesEntered || llcSourcesEntered || clearStudentLoanEducationDependency) ? { education: {
          ...(llcSourcesEntered ? invalidateLlcYearSources(education) : education),
          ...(clearStudentLoanEducationDependency ? { claimedAsDependent: null } : {}),
          ...(aotcSourcesEntered ? {
            ...invalidateEducationClaimantYearSources(),
            aocStudents: education.aocStudents.map(requireAotcSourceReview),
            aocBanInEffect: undefined, form8862Required: undefined, form8862Completed: undefined,
            refundableAocFacts: undefined, refundableAocEligible: undefined,
          } : {}),
        } } : {}),
        ...(bankInterestSourcesEntered ? { educationDistributions: invalidateEducationPeriodSources(credits.educationDistributions) } : {}),
      } } : {}),
    },
  };
}

/** Current source-only originals for explicit PA ordinary confirmation.
 * Residency controls use separate federal-only originals, avoiding a confirmation
 * cycle. This reads/replays existing proof; it never confirms either ordinary packet. */
export function buildGuidedPAOrdinarySourceInput(state: GuidedFlowState): TaxYearInput | null {
  return buildPAOrdinarySourceInputUsing(state, () => {
    const raw = buildTaxInputFromGuidedData(state);
    const parsed = raw ? TaxYearInputSchema.safeParse(raw) : undefined;
    return parsed?.success ? parsed.data : null;
  });
}

function buildPAOrdinarySourceInputUsing(state: GuidedFlowState, currentInput: () => TaxYearInput | null): TaxYearInput | null {
  if (state.segmentation.stateCode !== "PA") return null;
  const data = state.sectionData["state-return"];
  if(state.segmentation.filingStatus==='mfj'||data?.paMarriedOrdinarySources){
    try{return currentInput();}catch{return null;}
  }
  if (!data?.paResidencySources) return null;
  try {
    const input = currentInput();
    if (!input) return null;
    if (data.paReciprocitySources) {
      const bound = buildGuidedPAReciprocitySources(input, data.paResidencySources, data.paReciprocitySources);
      return { ...input, paResidencySources: bound.residencySources, paReciprocitySources: bound.reciprocitySources };
    }
    return { ...input, paResidencySources: buildGuidedPAResidencySources(input, data.paResidencySources) };
  } catch { return null; }
}

/** Automatic original snapshots and confirmation headers are not new user facts. */
function paOrdinarySourceValues(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(paOrdinarySourceValues);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !["sourceFactsConfirmed", "originalFederalSources", "originalTaxpayer", "originalFederalDependent", "paperName"].includes(key))
    .map(([key, child]) => [key, paOrdinarySourceValues(child)]));
  return value;
}
function paMarriedSourceValues(value:StateReturnData['paMarriedOrdinarySources']):unknown{
 if(!value)return value;
 return paOrdinarySourceValues({...value,wages:value.wages.map(({original:_original,originalRecipientSsn:_recipient,...facts})=>facts)});
}
function paCompletionSourceValues(value: GuidedPAOrdinaryReturnCompletionSources | undefined): unknown {
  if (!value) return value;
  const { owner: _boundOwner, ...facts } = value;
  return paOrdinarySourceValues(facts);
}
/** Only top-level OH confirmation/snapshot fields are automatic metadata. */
function ohioActualSourceValues(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  function stable(item: unknown): unknown {
    if (Array.isArray(item)) return item.map(stable);
    if (item && typeof item === "object") return Object.fromEntries(Object.entries(item)
      .filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)]));
    return item;
  }
  // Encode after excluding only the top header; the generic cross-section
  // comparator intentionally ignores recursive confirmation metadata.
  return JSON.stringify(stable(Object.fromEntries(Object.entries(value).filter(([key]) => key !== "sourceFactsConfirmed" && key !== "originalFederalSources").map(([key,child])=>[key,key==='businessSources'?ohioBusinessActualValues(child as import('./guided-ohio-business-facts').OhioBusinessDraft|undefined):key==='residentCreditSources'?ohioResidentCreditActualValues(child as OhioResidentCreditDraft|undefined):child]))));
}

function ohioHeaderActualSourceValues(value: OhioReturnHeaderDraft | undefined): unknown {
  if (!value) return value;
  const {originalFederalSources:_f,originalOhioResidencySources:_r,originalOhioPaymentSources:_p,originalOhioSchoolDistrictSources:_s,confirmedHeaderSources:_h,...actual}=value;
  return ohioActualSourceValues(actual);
}

function ohioReciprocalActualSourceValues(value: OhioReciprocalWagesDraft | undefined): unknown {
  if (!value) return value;
  const {originalResidencySources:_residency,originalPaymentSources:_payments,completed2026Confirmation:_confirmation,completed2026DocumentId:_document,completed2026Original:_file,...actual}=value;
  return ohioActualSourceValues(actual);
}

function ohioDraftSourceValuesChanged<T>(
  previous: T | undefined,
  next: T | undefined,
  project: (value: T | undefined) => unknown = ohioActualSourceValues,
): boolean {
  // An edit replaces its affected draft and shares untouched drafts within this update.
  return previous !== next && guidedSourceValuesChanged(project(previous), project(next));
}

function paStateDependencyValues(value: StateReturnData | undefined): unknown {
  if (!value) return value;
  const { paMarriedOrdinarySources: _married, lastConfirmedPAMarriedPaymentYear: _marriedPayment,
    paOrdinaryReturnFacts: _ordinary, lastConfirmedPAEstimateYear: _estimate,
    paOrdinaryReturnCompletionSources: _completion,
    // Spec: state/pa-local-eit-final-return.yaml#guided-interview. The PA-40 never reads the local records.
    paLocalEITSources: _local, ...dependencies } = value;
  return dependencies;
}

function retainedOhioScheduleAPaymentYear(year: number, nextState: GuidedFlowState, previous: StateReturnData | undefined): number | undefined {
  const prior = previous?.ohioPayments;
  const current = nextState.sectionData["state-return"]?.ohioPayments;
  let pending = previous?.lastConfirmedOHScheduleAPaymentYear === year;
  if (!pending && prior?.sourceFactsConfirmed === true && guidedOhioScheduleAPaymentClaim(prior, year) === "deductible") {
    const snapshot = TaxYearInputSchema.safeParse(prior.originalFederalSources);
    if (snapshot.success) {
      try {
        buildGuidedOhioPaymentFacts(prior, snapshot.data);
        pending = true;
      } catch { /* An incomplete legacy packet cannot establish prior verification. */ }
    }
  }
  if (current === prior || current?.sourceFactsConfirmed !== true) return pending ? year : undefined;
  const hasPayment = guidedOhioScheduleAPaymentClaim(current, year) === "deductible";
  if (!pending && !hasPayment) return undefined;
  if (!hasPayment) return computeGuidedPreviewEvaluation(nextState).sourceReplaySucceeded ? undefined : year;
  try {
    const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(nextState));
    buildGuidedOhioPaymentFacts(current, input);
    return year;
  } catch {
    return pending ? year : undefined;
  }
}

function retainedOhioSchoolScheduleAPaymentYear(year: number, nextState: GuidedFlowState, previous: StateReturnData | undefined): number | undefined {
  const prior = previous?.ohioSchoolDistrict;
  const data = nextState.sectionData["state-return"];
  const school = data?.ohioSchoolDistrict;
  let pending = previous?.lastConfirmedOHSchoolScheduleAPaymentYear === year;
  if (!pending && prior?.sourceFactsConfirmed === true && guidedOhioSchoolScheduleAPaymentClaim(prior, year)) {
    const snapshot = TaxYearInputSchema.safeParse(prior.originalFederalSources);
    if (snapshot.success) {
      try {
        buildGuidedOhioSchoolDistrictFacts(snapshot.data, prior, previous?.ohioResidency, previous?.ohioPayments);
        pending = true;
      } catch { /* An incomplete legacy packet cannot establish prior verification. */ }
    }
  }
  const residency = data?.ohioResidency;
  if (pending && data && !school && residency?.sourceFactsConfirmed === true
    && residency.schoolDistrictStatus === "no_ohio_taxing_district_residency") {
    // Test the corrected return without the school hold. Keep any independent IT 1040 hold.
    const replacement = { ...data, lastConfirmedOHSchoolScheduleAPaymentYear: undefined };
    const candidate = { ...nextState, sectionData: { ...nextState.sectionData, "state-return": replacement } };
    return computeGuidedPreviewEvaluation(candidate).sourceReplaySucceeded ? undefined : year;
  }
  if (school?.sourceFactsConfirmed !== true) return pending ? year : undefined;
  const hasPayment = guidedOhioSchoolScheduleAPaymentClaim(school, year);
  if (!pending && !hasPayment) return undefined;
  if (hasPayment && pending && school === prior) return year;
  try {
    const current = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(nextState));
    buildGuidedOhioSchoolDistrictFacts(current, school, data?.ohioResidency, data?.ohioPayments);
    return hasPayment ? year : undefined;
  } catch {
    return pending ? year : undefined;
  }
}

function retainedPAIndividualPaymentYear(year: number, nextState: GuidedFlowState, previous: StateReturnData | undefined): number | undefined {
  const isConfirmed = (facts: PAOrdinaryReturnFacts | undefined): facts is PAOrdinaryReturnFacts =>
    facts?.sourceTaxYear === year && facts.sourceFactsConfirmed === true && facts.originalFederalSources != null;
  const positiveAmount = (amount: unknown) => typeof amount === "string" && /^\d+(\.\d+)?$/u.test(amount) && parseGuidedCurrency(amount).gt(0);
  const hasInYearEstimate = (facts: PAOrdinaryReturnFacts) => Array.isArray(facts.payments?.rows)
    && facts.payments.rows.some(row => {
      const original = row?.original;
      return original?.kind === "estimated" && typeof original.date === "string" && original.date.startsWith(`${year}-`)
        && positiveAmount(original.amount);
    });
  const hasAppliedRefund = (facts: PAOrdinaryReturnFacts) => {
    const credit = facts.payments?.priorCredit;
    return credit?.status === "available" && facts.payments.priorReturn?.status === "return"
      && credit.priorOriginalElection?.taxYear === year - 1 && credit.currentOriginalAccount?.taxYear === year
      && credit.currentOriginalAccount.noOffsetsReversalsOrRefundsConfirmed === true
      && positiveAmount(credit.currentOriginalAccount.availableCredit);
  };
  const hasDeductiblePayment = (facts: PAOrdinaryReturnFacts) => hasInYearEstimate(facts) || hasAppliedRefund(facts);
  const facts = nextState.sectionData["state-return"]?.paOrdinaryReturnFacts;
  const confirmed = isConfirmed(facts);
  if (confirmed && hasDeductiblePayment(facts)) return year;
  const prior = previous?.paOrdinaryReturnFacts;
  // Older drafts have no marker, but a still-confirmed inventory can establish it.
  const hadPayment = previous?.lastConfirmedPAEstimateYear === year || (isConfirmed(prior) && hasDeductiblePayment(prior));
  if (!hadPayment) return undefined;
  if (!confirmed) return year;

  // A retained payment can be cleared only by a current, replayed confirmation.
  const input = buildGuidedPAOrdinarySourceInput(nextState);
  if (!input) return year;
  try {
    buildGuidedPAOrdinaryReturnFacts(input, facts);
    return undefined;
  } catch {
    return year;
  }
}

export function hasConfirmedPAMarriedFederalOriginals(
  facts: StateReturnData['paMarriedOrdinarySources'], year: number,
): facts is NonNullable<StateReturnData['paMarriedOrdinarySources']> {
  if (facts?.sourceTaxYear !== year || facts.sourceFactsConfirmed !== true) return false;
  const originals = facts.originalFederalSources;
  if (!Array.isArray(originals?.w2s)) return false;
  const snapshot = TaxYearInputSchema.safeParse(originals);
  if (!snapshot.success) return false;
  const { taxpayer } = snapshot.data;
  return taxpayer.taxYear === year && taxpayer.filingStatus === 'married_filing_jointly' && taxpayer.spouse !== undefined;
}

function retainedPAMarriedPaymentYear(year: number, nextState: GuidedFlowState, priorState: GuidedFlowState): number | undefined {
  const actualAmount = (amount: string) => /^\d+(\.\d+)?$/u.test(amount);
  const hasDeductiblePayment = (facts: StateReturnData['paMarriedOrdinarySources']): boolean | undefined => {
    if (!hasConfirmedPAMarriedFederalOriginals(facts, year)) return undefined;
    if (facts.paymentSources === undefined) {
      return Array.isArray(facts.owners) && facts.owners.length === 2 && facts.owners.every(owner => {
        const payments = owner?.payments;
        return payments?.allCurrentPaymentsReviewedConfirmed === true && payments.estimatedPaymentsStatus === 'known_none'
          && payments.extensionPaymentsStatus === 'known_none' && payments.priorCreditStatus === 'known_none'
          && Array.isArray(payments.originalReceipts) && payments.originalReceipts.length === 0;
      }) ? false : undefined;
    }
    const packet = PAMarriedPaymentSourcesSchema.safeParse(facts.paymentSources);
    if (facts.filingMode !== 'M' || !packet.success || packet.data.sourceTaxYear !== year
      || packet.data.sourceFactsConfirmed !== true || packet.data.accounts.length !== 2) return undefined;
    const {accounts} = packet.data;
    if (accounts.some(account => !actualAmount(account.originalAccount.availablePriorCredit)
      || account.receipts.some(({original}) => !actualAmount(original.amount) || !/^\d{4}-\d{2}-\d{2}$/u.test(original.date)))) return undefined;
    return accounts.some(account => account.receipts.some(({ original }) => original.kind === 'estimated'
      && original.date.startsWith(`${year}-`) && parseGuidedCurrency(original.amount).gt(0))
      || account.priorCredit.status === 'actual_credit' && parseGuidedCurrency(account.originalAccount.availablePriorCredit).gt(0));
  };
  const current = nextState.sectionData['state-return'];
  const previous = priorState.sectionData['state-return'];
  const currentPayments = hasDeductiblePayment(current?.paMarriedOrdinarySources);
  const previousPayments = previous?.lastConfirmedPAMarriedPaymentYear === year
    || (hasDeductiblePayment(previous?.paMarriedOrdinarySources) === true && replaysConfirmedHousehold(priorState, previous));
  if (currentPayments !== undefined && currentPayments !== previousPayments && replaysConfirmedHousehold(nextState, current)) {
    return currentPayments ? year : undefined;
  }
  return previousPayments ? year : undefined;
}

/** Changing the retained year requires fresh replay against the guided originals. */
function replaysConfirmedHousehold(state: GuidedFlowState, data: StateReturnData | undefined): boolean {
  if (!data?.paMarriedOrdinarySources) return false;
  const input = buildGuidedPAOrdinarySourceInput(state);
  if (!input) return false;
  try {
    assertMarriedPASavedLedger(data);
    buildGuidedPAMarriedOrdinarySources(input, data.paMarriedOrdinarySources);
    return true;
  } catch {
    return false;
  }
}

/** PA statement fields and refreshed PA custody snapshots do not change a federal K-1. */
function paNrk1FederalDependencies(value: StateReturnData) {
  const { paResidencySources, paOrdinaryReturnFacts, lastConfirmedPAEstimateYear: _estimate, lastConfirmedPAMarriedPaymentYear: _marriedPayment,
    paOrdinaryReturnCompletionSources, paLocalEITSources: _local, ...stateSources } = value;
  return {
    ...stateSources,
    paResidencySources: paResidencySources && {
      ...paResidencySources, nrk1Source: undefined,
      owner: paResidencySources.owner && { accountHolder: paResidencySources.owner.accountHolder },
      wages: Array.isArray(paResidencySources.wages) ? paResidencySources.wages.map(row => ({ ...row, original: undefined })) : paResidencySources.wages,
      interest: Array.isArray(paResidencySources.interest) ? paResidencySources.interest.map(row => ({ ...row, original: undefined })) : paResidencySources.interest,
      dividends: Array.isArray(paResidencySources.dividends) ? paResidencySources.dividends.map(row => ({ ...row, original: undefined })) : paResidencySources.dividends,
    },
    paOrdinaryReturnFacts: paOrdinarySourceValues(paOrdinaryReturnFacts),
    paOrdinaryReturnCompletionSources: paOrdinaryReturnCompletionSources && {
      ...paOrdinaryReturnCompletionSources, nrk1: undefined, owner: undefined, originalFederalSources: undefined,
    },
  };
}


/** Reuse only the already computed comparison of identical plain source material.
 * Both old and incoming PA packets must be absent; retained/unknown packets keep
 * their existing dependency projection, including its malformed-value behavior. */
function canReusePAStateDependencyComparison(previous: unknown, next: unknown): boolean {
  const packetsAbsent = (value: unknown): boolean => {
    if (value === undefined || value === null) return true;
    if (typeof value !== "object" || Array.isArray(value)) return false;
    const stateReturn = value as Partial<StateReturnData>;
    return stateReturn.paMarriedOrdinarySources === undefined
      && stateReturn.paOrdinaryReturnFacts === undefined
      && stateReturn.paOrdinaryReturnCompletionSources === undefined;
  };
  return next !== null && typeof next === "object" && !Array.isArray(next)
    && packetsAbsent(previous) && packetsAbsent(next);
}

function w2OriginalFields(entry: W2EntryData | undefined) {
  if (!entry) return undefined;
  const { stateLocalSources: _source, aiSuggestedFields: _suggestions, ...original } = entry;
  return original;
}

function hsaPayrollW2Originals(entries: W2EntryData[] | undefined, owner: HsaAccountData["accountOwner"]): string[] {
  if (!owner) return [];
  return (entries ?? []).flatMap(entry => {
    const original = w2OriginalFields(entry);
    if (!original || original.accountHolder !== owner || !hasEnteredAmount(original.box12CodeW)) return [];
    const amount = parseGuidedDisplayAmount(original.box12CodeW);
    return [JSON.stringify([
      original.sourceTaxYear?.trim() || null,
      original.employerName.trim().replace(/\s+/g, " ").toLowerCase(),
      original.employerEin.trim().replaceAll("-", ""),
      amount.isFinite() ? amount.toFixed() : original.box12CodeW?.trim(),
    ])];
  }).sort();
}

function aotcStudentSources(student: EducationStudentData, compare2026Sources = false) {
  const { name: _name, studentTaxId: _tin, priorYearsClaimed: _history,
    requiresPriorYearsConfirmation: _historyPending, qualifiedExpenses, ...sources } = student;
  const text = qualifiedExpenses.trim();
  if (!compare2026Sources) return { ...sources, qualifiedExpenses: text.replaceAll(",", "") };
  const amount = parseGuidedDisplayAmount(text);
  return {
    ...sources,
    qualifiedExpenses: text && amount.isFinite() ? amount.toFixed() : text,
    institutionEin: educationTin(student.institutionEin),
    institutions: student.institutions?.map(school => JSON.stringify([
      educationInstitutionIdentity(school), school.receivedCurrentYear1098T, school.receivedPriorYear1098TWithBox7,
    ])).sort(),
  };
}

function educationTin(value: string | undefined): string {
  return value?.trim().replaceAll("-", "") ?? "";
}

function requireAotcSourceReview(student: EducationStudentData): EducationStudentData {
  const requiresPriorYearsConfirmation = Boolean(student.priorYearsClaimed) || student.requiresPriorYearsConfirmation;
  const hasRetainedSources = student.sourceFactsConfirmed !== undefined || guidedSourceValuesChanged(
    aotcStudentSources(student), aotcStudentSources(emptyEducationStudent),
  );
  return {
    ...student,
    ...(requiresPriorYearsConfirmation ? { requiresPriorYearsConfirmation: true } : {}),
    ...(requiresPriorYearsConfirmation || hasRetainedSources ? { sourceFactsConfirmed: null } : {}),
  };
}

function invalidateEducationClaimantYearSources() {
  return {
    aotcClaimantFactsTaxYear: undefined,
    primarySsnEligible: null,
    spouseSsnEligible: null,
    primaryTinEligible: null,
    canBeClaimedAsDependent: null,
    claimedAsDependent: null,
    nonresidentAlien: null,
    residentJointElection: null,
    possessionIncomeExclusion: undefined,
  };
}

function clearEducationInstitutionReceipts(institution: EducationInstitutionData): EducationInstitutionData {
  return { ...institution, receivedCurrentYear1098T: null, receivedPriorYear1098TWithBox7: null };
}

function clearLlcStudentQualifications(student: EducationLlcStudentData): EducationLlcStudentData {
  return {
    ...student,
    studentTinEligible: null,
    studentSsnEligible: null,
    institutionEligible: null,
    expensesEligibilityConfirmed: null,
    form1098TRequirementMet: null,
    courseEligibilityConfirmed: null,
    institutions: student.institutions?.map(clearEducationInstitutionReceipts),
  };
}

function invalidateLlcYearSources(education: EducationCreditData): EducationCreditData {
  return {
    ...education,
    ...invalidateEducationClaimantYearSources(),
    llcStudents: education.llcStudents?.map(clearLlcStudentQualifications),
  };
}

function llcStudentTin(student: EducationLlcStudentData): string {
  return educationTin(student.studentTaxId);
}

function educationInstitutionIdentity(institution: EducationInstitutionData): string {
  const normalizeText = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");
  return JSON.stringify([educationTin(institution.ein), normalizeText(institution.name), normalizeText(institution.address)]);
}

function educationSourceCounts(identities: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const identity of identities) counts.set(identity, (counts.get(identity) ?? 0) + 1);
  return counts;
}

function invalidateEditedLlcSources(previous: CreditsData | undefined, next: CreditsData | undefined): CreditsData | undefined {
  const previousStudents = previous?.education?.llcStudents;
  const currentStudents = next?.education?.llcStudents;
  if (!previousStudents?.length || !next || !currentStudents?.length) return next;

  const previousByTin = new Map(previousStudents.map(student => [llcStudentTin(student), student]));
  const previousStudentCounts = educationSourceCounts(previousStudents.map(llcStudentTin));
  const currentStudentCounts = educationSourceCounts(currentStudents.map(llcStudentTin));
  const removedStudent = [...previousByTin.keys()].some(tin => !currentStudentCounts.has(tin));
  // Match source records across reordering and clear answers when duplicates make their origin ambiguous.
  const students = currentStudents.map(student => {
    const tin = llcStudentTin(student);
    const former = previousByTin.get(tin);
    if (!former) return removedStudent ? clearLlcStudentQualifications(student) : student;
    if ((former.studentRole || "") !== (student.studentRole || "")
      || previousStudentCounts.get(tin) !== currentStudentCounts.get(tin)) {
      return clearLlcStudentQualifications(student);
    }

    const previousSchools = educationSourceCounts((former.institutions ?? []).map(educationInstitutionIdentity));
    const currentSchools = educationSourceCounts((student.institutions ?? []).map(educationInstitutionIdentity));
    if (previousSchools.size !== currentSchools.size
      || [...currentSchools].some(([identity, count]) => previousSchools.get(identity) !== count)) {
      return {
        ...student,
        institutionEligible: null,
        expensesEligibilityConfirmed: null,
        form1098TRequirementMet: null,
        courseEligibilityConfirmed: null,
        institutions: student.institutions?.map(institution => {
          const identity = educationInstitutionIdentity(institution);
          return previousSchools.get(identity) === currentSchools.get(identity)
            ? institution : clearEducationInstitutionReceipts(institution);
        }),
      };
    }
    return guidedAmountChanged(former.qualifiedExpenses, student.qualifiedExpenses)
      ? { ...student, expensesEligibilityConfirmed: null } : student;
  });
  return { ...next, education: { ...next.education, llcStudents: students } };
}

function invalidateEditedAotcInstitutions(former: EducationStudentData, student: EducationStudentData): EducationStudentData {
  const previous = former.institutions ?? [];
  const previousSchools = educationSourceCounts(previous.map(educationInstitutionIdentity));
  const currentSchools = educationSourceCounts((student.institutions ?? []).map(educationInstitutionIdentity));
  function identityCountChanged(institution: EducationInstitutionData) {
    const identity = educationInstitutionIdentity(institution);
    return previousSchools.get(identity) !== currentSchools.get(identity);
  }
  if (!previous.some(school => school.name.trim() && school.address.trim()
    && /^\d{9}$/u.test(educationTin(school.ein)) && identityCountChanged(school))) return student;

  return {
    ...student,
    institutionEligible: null,
    expensesEligibilityConfirmed: null,
    form1098TRequirementMet: null,
    institutions: student.institutions?.map(school => identityCountChanged(school) ? clearEducationInstitutionReceipts(school) : school),
  };
}

function aotcClaimantOriginals(education: EducationCreditData) {
  const { refundableAocFacts } = education;
  const amount = (entered: string | undefined) => {
    const text = entered?.trim();
    if (!text) return undefined;
    try { return parseGuidedCurrency(text).toString(); } catch { return text; }
  };
  return {
    primarySsnEligible: education.primarySsnEligible,
    spouseSsnEligible: education.spouseSsnEligible,
    primaryTinEligible: education.primaryTinEligible,
    canBeClaimedAsDependent: education.canBeClaimedAsDependent,
    claimedAsDependent: education.claimedAsDependent,
    nonresidentAlien: education.nonresidentAlien,
    residentJointElection: education.residentJointElection,
    aocBanInEffect: education.aocBanInEffect,
    form8862Required: education.form8862Required,
    form8862Completed: education.form8862Completed,
    possessionIncomeExclusion: amount(education.possessionIncomeExclusion),
    refundableAocEligible: education.refundableAocEligible,
    refundableAocFacts: refundableAocFacts && {
      ...refundableAocFacts,
      earnedIncome: amount(refundableAocFacts.earnedIncome),
      totalSupport: amount(refundableAocFacts.totalSupport),
    },
  };
}

function retainAotcSources(previous: CreditsData | undefined, next: CreditsData | undefined, taxYear: GuidedFlowState["taxYear"]): CreditsData | undefined {
  const formerClaimant = previous?.education;
  const currentClaimant = next?.education;
  if (next && formerClaimant && currentClaimant?.aotcClaimantFactsTaxYear !== undefined
    && guidedSourceValuesChanged(aotcClaimantOriginals(formerClaimant), aotcClaimantOriginals(currentClaimant))) {
    next = { ...next, education: { ...currentClaimant, aotcClaimantFactsTaxYear: undefined } };
  }
  const previousStudents = previous?.education?.aocStudents;
  if (!previousStudents?.length || !next?.education?.aocStudents.length) return next;
  const studentTin = (entry: EducationStudentData) => educationTin(entry.studentTaxId);
  const compare2026Sources = taxYear === 2026;
  const studentSourcesChanged = (before: EducationStudentData, after: EducationStudentData) =>
    guidedSourceValuesChanged(aotcStudentSources(before, compare2026Sources), aotcStudentSources(after, compare2026Sources));
  const students = next.education.aocStudents.map((student, index) => {
    const former = previousStudents[index];
    const tin = studentTin(student);
    if (!former) return student;
    if (studentTin(former) === tin) {
      const reviewChangedOriginals = compare2026Sources && /^\d{9}$/u.test(tin);
      const editedExpenses = reviewChangedOriginals
        && typeof former.expensesEligibilityConfirmed === "boolean"
        && hasEnteredAmount(former.qualifiedExpenses) && parseGuidedDisplayAmount(former.qualifiedExpenses).gte(0)
        && guidedAmountChanged(former.qualifiedExpenses, student.qualifiedExpenses);
      const withCurrentExpenses = editedExpenses ? { ...student, expensesEligibilityConfirmed: null } : student;
      const current = reviewChangedOriginals ? invalidateEditedAotcInstitutions(former, withCurrentExpenses) : withCurrentExpenses;
      const confirmation = current.sourceFactsConfirmed === undefined ? former.sourceFactsConfirmed : current.sourceFactsConfirmed;
      if (confirmation === undefined) return current;
      return { ...current, sourceFactsConfirmed: studentSourcesChanged(former, current) ? null : confirmation };
    }
    // Removing a student can shift a different, unchanged student's row.
    const retained = /^\d{9}$/.test(tin) && previousStudents.find(row => studentTin(row) === tin &&
      row.priorYearsClaimed === student.priorYearsClaimed &&
      Boolean(row.requiresPriorYearsConfirmation) === Boolean(student.requiresPriorYearsConfirmation) &&
      (student.sourceFactsConfirmed === undefined || row.sourceFactsConfirmed === student.sourceFactsConfirmed) &&
      !studentSourcesChanged(row, student));
    if (!retained) return requireAotcSourceReview(student);
    return retained.sourceFactsConfirmed === undefined ? student : { ...student, sourceFactsConfirmed: retained.sourceFactsConfirmed };
  });
  return { ...next, education: { ...next.education, aocStudents: students } };
}

function annualConfirmationAfterEdit(previous: number | null, next: number | null | undefined, changed: boolean): number | null {
  if (changed) return null;
  return next === undefined ? previous : next;
}

function guidedTaxpayerIdentity(person?: PersonalInfoData | SpouseInfoData) {
  if (!person) return undefined;
  const name = (value?: string) => value?.trim().replace(/\s+/g, " ").toLowerCase() ?? "";
  return {
    firstName: name(person.firstName),
    middleName: name("middleName" in person ? person.middleName : undefined),
    lastName: name(person.lastName),
    ssn: person.ssn?.replace(/[-\s]/g, "") ?? "",
    dateOfBirth: person.dateOfBirth?.trim() ?? "",
  };
}

function guidedForm6198OwnerIdentity(person?: PersonalInfoData | SpouseInfoData) {
  const identity = guidedTaxpayerIdentity(person);
  if (!identity) return undefined;
  return { firstName: identity.firstName, middleName: identity.middleName, lastName: identity.lastName, ssn: identity.ssn };
}

function invalidateChangedVehicleBorrowers(loans: VehicleInterestData[], before?: PersonalInfoData, after?: PersonalInfoData) {
  const primaryChanged = guidedSourceValuesChanged(guidedTaxpayerIdentity(before), guidedTaxpayerIdentity(after));
  const spouseChanged = guidedSourceValuesChanged(guidedTaxpayerIdentity(before?.spouse), guidedTaxpayerIdentity(after?.spouse));
  if (!primaryChanged && !spouseChanged) return loans;
  const changed = (owner: string | undefined) => owner === "primary" ? primaryChanged : owner === "spouse" && spouseChanged;
  return loans.map(loan => {
    const statement = loan.form1098Vli;
    if (!changed(loan.owner) && !changed(statement?.payer)) return loan;
    return {
      ...invalidateVehicleInterestAllocation(loan),
      borrowerQualificationConfirmed: null,
      ...(statement ? { form1098Vli: {
        ...statement, sourceFactsConfirmed: null,
        ...(statement.assignmentProof ? { assignmentProof: { ...statement.assignmentProof, sourceFactsConfirmed: null } } : {}),
        ...(statement.priorYearRefundProof ? { priorYearRefundProof: invalidateVehicleRefundPaymentEvidence(statement.priorYearRefundProof, true) } : {}),
      } } : {}),
    };
  });
}

function invalidateChangedRetirementOwners(entries: RetirementEntryData[], before?: PersonalInfoData, after?: PersonalInfoData) {
  if (!entries.some(entry => entry.simplifiedMethod || (entry.sourceTaxYear === "2026" && entry.qcdSource))) return entries;
  const primaryChanged = guidedSourceValuesChanged(guidedTaxpayerIdentity(before), guidedTaxpayerIdentity(after));
  const spouseChanged = guidedSourceValuesChanged(guidedTaxpayerIdentity(before?.spouse), guidedTaxpayerIdentity(after?.spouse));
  if (!primaryChanged && !spouseChanged) return entries;
  const updated = entries.map(entry => {
    const ownerChanged = entry.accountHolder === "primary" ? primaryChanged : entry.accountHolder === "spouse" && spouseChanged;
    return ownerChanged ? clearGuidedPensionCoverage(invalidateEditedGuidedQcdSource(entry, entry, true)) : entry;
  });
  return updated.some((entry, index) => entry !== entries[index]) ? updated : entries;
}

function invalidateEditedFederalPaymentReceipts(previous: EstimatedPaymentEntry[] | undefined, rows: EstimatedPaymentEntry[]) {
  if (!previous?.length || !rows.length) return rows;
  return rows.map((entry, index) => {
    const application = entry.application;
    const formerReference = normalizeFederalPaymentReceiptReference(previous[index]?.receiptReference);
    const reference = normalizeFederalPaymentReceiptReference(entry.receiptReference);
    if (application?.confirmed !== true || !formerReference || formerReference === reference) return entry;

    // Deleting or moving a row can put a different, unchanged payment at this index.
    const matchesOriginal = (row: EstimatedPaymentEntry) => normalizeFederalPaymentReceiptReference(row.receiptReference) === reference
      && row.date === entry.date && !guidedAmountChanged(row.amount, entry.amount)
      && row.application?.taxYear === application.taxYear && row.application?.confirmed === true;
    if (previous.filter(matchesOriginal).length === 1 && rows.filter(matchesOriginal).length === 1) return entry;

    return { ...entry, application: { ...application, confirmed: null } };
  });
}

export function updateSectionData(
  state: GuidedFlowState,
  sectionId: string,
  data: unknown,
): GuidedFlowState {
  if (sectionId === "personal-info" && data) {
    const previous = state.sectionData["personal-info"];
    let next = invalidateEditedShortAccountingPeriod(previous, data as PersonalInfoData, state.segmentation.filingStatus, state.taxYear);
    if (state.taxYear === 2026) {
      const before = previous?.qualifyingSurvivingSpouse;
      const after = next.qualifyingSurvivingSpouse;
      if (before?.jointReturnEligibleInDeathYear === true && after && before.spouseDeathDate?.slice(0, 4) !== after.spouseDeathDate?.slice(0, 4)) {
        next = { ...next, qualifyingSurvivingSpouse: { ...after, jointReturnEligibleInDeathYear: null } };
      }
      const claimabilityChanged = previous?.standardDeductionFacts?.primaryCanBeClaimedAsDependent
        !== next.standardDeductionFacts?.primaryCanBeClaimedAsDependent;
      const priorChild = before?.unlistedJointReturnChild;
      let spouseFacts = next.qualifyingSurvivingSpouse;
      const unlisted = spouseFacts?.unlistedJointReturnChild;
      if (priorChild && spouseFacts && unlisted) {
        const identityChanged = unlistedSurvivingSpouseIdentityChanged(priorChild, unlisted);
        const jointFilingChanged = priorChild.filedJointly !== unlisted.filedJointly;
        if (identityChanged || jointFilingChanged || claimabilityChanged || priorChild.refundOnly !== unlisted.refundOnly
            || priorChild.principalHomeAllYear !== unlisted.principalHomeAllYear) {
          const unlistedJointReturnChild = {
            ...unlisted,
            ...(identityChanged ? { principalHomeAllYear: null, otherwiseClaimable: null, filedJointly: null } : {}),
            ...(identityChanged || jointFilingChanged ? { refundOnly: null } : {}),
            confirmedForDependentTaxpayer: null,
          };
          spouseFacts = { ...spouseFacts, unlistedJointReturnChild };
        }
      }
      const priorGrossIncomeChild = before?.unlistedGrossIncomeChild;
      const grossIncomeChild = spouseFacts?.unlistedGrossIncomeChild;
      if (priorGrossIncomeChild && spouseFacts && grossIncomeChild) {
        const originalChanged = unlistedSurvivingSpouseIdentityChanged(priorGrossIncomeChild, grossIncomeChild)
          || priorGrossIncomeChild.grossIncome !== grossIncomeChild.grossIncome;
        if (originalChanged || claimabilityChanged || priorGrossIncomeChild.principalHomeAllYear !== grossIncomeChild.principalHomeAllYear) {
          spouseFacts = { ...spouseFacts, unlistedGrossIncomeChild: {
            ...grossIncomeChild,
            ...(originalChanged ? { principalHomeAllYear: null, meetsOtherQualifyingRelativeTests: null } : {}),
            confirmedForDependentTaxpayer: null,
          } };
        }
      }
      const priorCombinedChild = before?.unlistedCombinedExceptionChild;
      const combinedChild = spouseFacts?.unlistedCombinedExceptionChild;
      if (priorCombinedChild && spouseFacts && combinedChild) {
        const identityChanged = unlistedSurvivingSpouseIdentityChanged(priorCombinedChild, combinedChild);
        const jointFilingChanged = priorCombinedChild.filedJointly !== combinedChild.filedJointly;
        if (identityChanged || jointFilingChanged || priorCombinedChild.refundOnly !== combinedChild.refundOnly
            || priorCombinedChild.grossIncome !== combinedChild.grossIncome || claimabilityChanged) {
          spouseFacts = { ...spouseFacts, unlistedCombinedExceptionChild: {
            ...combinedChild,
            ...(identityChanged ? { principalHomeAllYear: null, filedJointly: null } : {}),
            ...(identityChanged || jointFilingChanged ? { refundOnly: null } : {}),
            meetsOtherQualifyingRelativeTests: null,
          } };
        }
      }
      const priorTaxpayerDependentChild = before?.unlistedTaxpayerDependentChild;
      const taxpayerDependentChild = spouseFacts?.unlistedTaxpayerDependentChild;
      if (priorTaxpayerDependentChild && spouseFacts && taxpayerDependentChild) {
        if (claimabilityChanged) {
          spouseFacts = { ...spouseFacts, unlistedTaxpayerDependentChild: undefined };
        } else if (unlistedSurvivingSpouseIdentityChanged(priorTaxpayerDependentChild, taxpayerDependentChild)) {
          spouseFacts = { ...spouseFacts, unlistedTaxpayerDependentChild: {
            ...taxpayerDependentChild, principalHomeAllYear: null, otherwiseClaimable: null,
          } };
        }
      }
      if (spouseFacts !== next.qualifyingSurvivingSpouse) next = { ...next, qualifyingSurvivingSpouse: spouseFacts };
      data = invalidateEditedDependentOriginals(previous, next);
    } else {
      data = next;
    }
  }
  if (sectionId === "payments" && data && state.taxYear === 2026) {
    const previous = state.sectionData.payments;
    const payments = data as PaymentData;
    data = {
      ...payments,
      estimatedPayments: invalidateEditedFederalPaymentReceipts(previous?.estimatedPayments, payments.estimatedPayments),
      ...(payments.extensionPayments ? { extensionPayments: invalidateEditedFederalPaymentReceipts(previous?.extensionPayments, payments.extensionPayments) } : {}),
    };
  }
  if (sectionId === "credits" && data && state.taxYear === 2026) {
    const previousEnergy = state.sectionData.credits?.energy;
    const credits = data as CreditsData;
    const energy = credits.energy;
    if (previousEnergy?.carryforwardConfirmed === true && energy
      && (previousEnergy.priorYearCarryforward !== energy.priorYearCarryforward
        || previousEnergy.carryforwardSourceTaxYear !== energy.carryforwardSourceTaxYear)) {
      data = { ...credits, energy: { ...energy, carryforwardConfirmed: null } };
    }
  }
  if (sectionId === "income-self-employment" && data) {
    const before = state.sectionData["income-self-employment"]?.cardTipSource;
    const update = data as SelfEmploymentSectionData;
    const after = update.cardTipSource;
    if (before && after && cardTipStatementFactsChanged(before, after)) {
      data = { ...update, cardTipSource: clearCardTipStatementConfirmation(after) };
    }
  }
  const previousDeductions = state.sectionData.deductions;
  if (sectionId === "deductions" && data && previousDeductions) {
    const next = data as DeductionData;
    const unreportedMortgageChanged = previousDeductions.unreportedMortgage && next.unreportedMortgage && guidedSourceValuesChanged(
      [previousDeductions.unreportedMortgage, previousDeductions.mortgageEntries, previousDeductions.mortgageWorksheet, previousDeductions.mortgageInterest],
      [next.unreportedMortgage, next.mortgageEntries, next.mortgageWorksheet, next.mortgageInterest],
    );
    data = {
      ...next,
      ...(unreportedMortgageChanged && next.unreportedMortgage ? { unreportedMortgage: { ...next.unreportedMortgage, sourceFactsConfirmed: null } } : {}),
      ...(state.taxYear === 2026 && next.donationEntries ? { donationEntries: invalidateEditedNoncashDonationDates(previousDeductions.donationEntries, next.donationEntries) } : {}),
      ...(previousDeductions.manualWinningsTaxYear !== undefined ? { manualWinningsTaxYear: annualConfirmationAfterEdit(
        previousDeductions.manualWinningsTaxYear, next.manualWinningsTaxYear,
        guidedAmountChanged(previousDeductions.gamblingWinnings, next.gamblingWinnings),
      ) } : {}),
      ...(previousDeductions.withholdingAllocationTaxYear !== undefined ? { withholdingAllocationTaxYear: annualConfirmationAfterEdit(
        previousDeductions.withholdingAllocationTaxYear, next.withholdingAllocationTaxYear,
        guidedAmountChanged(previousDeductions.nonW2IncomeTaxesDeductedElsewhere, next.nonW2IncomeTaxesDeductedElsewhere),
      ) } : {}),
      ...(previousDeductions.directItemizedAmountsTaxYear !== undefined ? { directItemizedAmountsTaxYear: annualConfirmationAfterEdit(
        previousDeductions.directItemizedAmountsTaxYear, next.directItemizedAmountsTaxYear,
        directItemizedAmountFields.some(field => guidedAmountChanged(previousDeductions[field], next[field])),
      ) } : {}),
    };
  } else if (sectionId === "adjustments" && data) {
    const previous = state.sectionData.adjustments;
    const next = data as AdjustmentData;
    const hsaAccounts = invalidateEditedHsaAccounts(previous?.hsaAccounts, next.hsaAccounts);
    const reitPtpLossSource = invalidateEditedReitPtpLossSource(previous?.reitPtpLossSource, next.reitPtpLossSource);
    const form6198PartII = invalidateEditedGuidedForm6198PartII(previous?.form6198PartII, next.form6198PartII);
    const reviewed = hsaAccounts === next.hsaAccounts && reitPtpLossSource === next.reitPtpLossSource && form6198PartII === next.form6198PartII ? next : {
      ...next,
      hsaAccounts,
      reitPtpLossSource,
      form6198PartII,
    };
    data = reviewed;
    if (previous?.alimonyAmountsTaxYear !== undefined) {
      data = {
        ...reviewed,
        alimonyAmountsTaxYear: annualConfirmationAfterEdit(previous.alimonyAmountsTaxYear, next.alimonyAmountsTaxYear, alimonySourceFactsChanged(previous, next)),
      };
    }
  } else if (sectionId === "other-taxes" && data) {
    const previous = state.sectionData["other-taxes"];
    const next = clearStaleScheduleHCreditReductionWages(data as OtherTaxesData, state.taxYear, previous);
    data = next;
    if (previous?.householdAmountsTaxYear !== undefined) {
      data = {
        ...next,
        householdAmountsTaxYear: annualConfirmationAfterEdit(previous.householdAmountsTaxYear, next.householdAmountsTaxYear, householdSourceFactsChanged(previous, next)),
      };
    }
  }
  const credits = state.sectionData.credits;
  const adjustments = state.sectionData.adjustments;
  const iraSourcesChanged = ["income-w2", "income-self-employment", "income-retirement"].includes(sectionId) && adjustments?.iraContributions;
  // A newly retained RRTA snapshot is custody metadata, not a new deduction fact.
  // Every entered row, owner, year, amount, eligibility answer and reference remains compared.
  const rrtaDocumentaryValues=(value:unknown)=>{if(!value||typeof value!=='object'||!('rrtaPayrollSources' in value))return value;const section=value as AdditionalDeductionsData;return {...section,rrtaPayrollSources:section.rrtaPayrollSources?{...section.rrtaPayrollSources,capturedOriginal:undefined,paperSources:undefined}:undefined};};
  // Refund snapshots preserve custody; adding them is not a source edit.
  // The existing generic comparison ignores only confirmation fields; every
  // entered refund/payment/history fact remains included here.
  const refundDocumentaryValues=(value:unknown)=>{if(!value||typeof value!=='object'||!('refundRecoveries' in value))return value;const section=value as UnemploymentData;return {...section,refundRecoveries:section.refundRecoveries?{...section.refundRecoveries,originalSources:undefined,originalDraft:undefined}:undefined};};
  // Retaining the reviewed bank-original snapshot is custody metadata, not new income.
  const educationDocumentaryValues = (value: unknown) => value && typeof value === "object" ? {
    ...value,
    ...("educationDistributions" in value ? { educationDistributions: educationOriginalValues(value.educationDistributions) } : {}),
    // The prior refund has its own source review and does not change current education expenses.
    educationRecapture: undefined,
  } : value;
  const documentaryValues = (value: unknown) => {
    if (sectionId === "personal-info") return withoutPrivateShortAccountingPeriod(value as PersonalInfoData | undefined);
    if (sectionId === "additional-deductions") return rrtaDocumentaryValues(value);
    if (sectionId === "income-unemployment") return refundDocumentaryValues(value);
    if (sectionId === "credits") return educationDocumentaryValues(value);
    if (sectionId === "income-social-security" && value) return {
      ...(value as SocialSecurityData), noOtherPriorYearRepaymentsConfirmed: undefined, ordinary2026ObservedThrough: undefined, ssaOnly2026: undefined,
    };
    return value;
  };
  const sourceValuesChanged = guidedSourceValuesChanged(documentaryValues(state.sectionData[sectionId as keyof SectionDataMap]),documentaryValues(data));
  if (sectionId === "income-social-security" && sourceValuesChanged) {
    const next = data as SocialSecurityData | undefined;
    if (next?.noOtherPriorYearRepaymentsConfirmed != null) data = { ...next, noOtherPriorYearRepaymentsConfirmed: null };
  }
  const socialSecurity = state.sectionData["income-social-security"];
  const nextSocialSecurity = sectionId === "income-social-security" ? data as SocialSecurityData | undefined : socialSecurity;
  const invalidateRetirementObservation = state.taxYear === 2026 && !!nextSocialSecurity?.ordinary2026ObservedThrough
    && sourceValuesChanged && (sectionId === "income-retirement" || sectionId === "income-social-security");
  const invalidateSsaOnlyCoverage = state.taxYear === 2026 && !!nextSocialSecurity?.ssaOnly2026 && sourceValuesChanged
    && (sectionId === "income-social-security" || sectionId === "personal-info");
  const previousCoverage = socialSecurity?.ssaOnly2026;
  const nextCoverage = nextSocialSecurity?.ssaOnly2026;
  const changedCoveragePeriod = sectionId === "income-social-security" && !!nextCoverage &&
    (previousCoverage?.scope !== nextCoverage.scope || previousCoverage?.observedThrough !== nextCoverage.observedThrough);
  const changedRepaymentOwner = sectionId === "personal-info" && socialSecurity
    && isSmall2026SocialSecurityRepayment(socialSecurity, state.taxYear, state.segmentation.filingStatus)
    && guidedSourceValuesChanged(guidedTaxpayerIdentity(state.sectionData["personal-info"]), guidedTaxpayerIdentity(data as PersonalInfoData | undefined));
  const previousStateReturn = state.sectionData["state-return"];
  const incomingStateReturn = sectionId === "state-return" ? data as StateReturnData : undefined;
  const nextBusiness = sectionId === "income-self-employment" ? data as SelfEmploymentSectionData : state.sectionData["income-self-employment"];
  const previousBusiness = state.sectionData["income-self-employment"];
  const wageringDraft = professionalWageringDraftSchema.safeParse(nextBusiness?.businessFacts?.professionalWagering);
  const wageringOriginals = (value: SelfEmploymentSectionData | undefined) => {
    if (!value) return undefined;
    const draft = professionalWageringDraftSchema.safeParse(value.businessFacts?.professionalWagering);
    return { ...value, bankStatementAnalyses: undefined, incomeDocumentAnalyses: undefined,
      businessFacts: { ...value.businessFacts, professionalWagering: draft.success ? clearWageringConfirmations(draft.data) : undefined } };
  };
  const wageringSourcesChanged = wageringDraft.success && (
    (sectionId === "income-self-employment" && guidedSourceValuesChanged(wageringOriginals(previousBusiness), wageringOriginals(nextBusiness)))
    || (sourceValuesChanged && ["personal-info", "deductions", "adjustments", "credits", "state-return"].includes(sectionId))
  );
  const mileageDraft = businessMileageDraftSchema.safeParse(nextBusiness?.businessFacts?.standardMileage);
  const mileageSourcesChanged = mileageDraft.success && (
    (sectionId === "personal-info" && sourceValuesChanged)
    || (sectionId === "income-self-employment" && guidedSourceValuesChanged(
      businessMileageOriginals(previousBusiness?.businessFacts), businessMileageOriginals(nextBusiness?.businessFacts),
    ))
  );
  const scheduleCValues = (value: SelfEmploymentSectionData | undefined) => value && {
    ...value,
    businessFacts: value.businessFacts && {
      ...value.businessFacts,
      incomeReconciled: undefined,
      expensesReconciled: undefined,
      standardMileage: undefined,
      form6198PartII2026: undefined,
      homeOfficeRenter: value.businessFacts.homeOfficeRenter ? { ...value.businessFacts.homeOfficeRenter, confirmed: undefined } : undefined,
      homeOfficeOwned: value.businessFacts.homeOfficeOwned ? { ...value.businessFacts.homeOfficeOwned, confirmed: undefined } : undefined,
      passengerSources: value.businessFacts.passengerSources ? { ...value.businessFacts.passengerSources, sourceFactsConfirmed: undefined, originalInput: undefined, originalDraft: undefined } : undefined,
      macrsAssets: value.businessFacts.macrsAssets ? { ...value.businessFacts.macrsAssets, sourceFactsConfirmed: undefined, originalBusiness: undefined, originalCollection: undefined } : undefined,
    },
  };
  const previousCreditValues = state.sectionData.credits;
  const nextCreditValues = sectionId === "credits" ? data as CreditsData | undefined : undefined;
  const commercialReviewEntered = state.taxYear === 2026 && sectionId === "credits"
    && (previousCreditValues?.vehicles?.commercialOriginal || nextCreditValues?.vehicles?.commercialOriginal);
  const creditsWithoutCommercialOriginal = (value: CreditsData = emptyCreditsData) => educationDocumentaryValues({ ...value,
    vehicles: value.vehicles ? { ...value.vehicles, entries: value.vehicles.entries?.length ? value.vehicles.entries : undefined, commercialOriginal: undefined } : undefined,
  });
  const scheduleCValuesChanged = sectionId === "income-self-employment"
    ? guidedSourceValuesChanged(scheduleCValues(state.sectionData["income-self-employment"]), scheduleCValues(nextBusiness))
    : commercialReviewEntered
      ? guidedSourceValuesChanged(creditsWithoutCommercialOriginal(previousCreditValues), creditsWithoutCommercialOriginal(nextCreditValues))
      : sourceValuesChanged;
  const renterHomeOfficeChanged = scheduleCValuesChanged && ["personal-info", "income-self-employment"].includes(sectionId) && nextBusiness?.businessFacts?.homeOfficeRenter;
  const ownedHomeOfficeChanged = scheduleCValuesChanged && ["personal-info", "income-self-employment", "deductions"].includes(sectionId)
    && nextBusiness?.businessFacts?.homeOfficeOwned;
  const scheduleCSourcesChanged=scheduleCValuesChanged && ["personal-info","income-self-employment","adjustments","credits"].includes(sectionId) && nextBusiness?.businessFacts?.scheduleCSourceFacts;
  const macrsSourcesChanged=scheduleCValuesChanged && ["personal-info","income-self-employment","income-rental","income-royalties","adjustments","credits"].includes(sectionId) && nextBusiness?.businessFacts?.macrsAssets;
  const passengerSourcesChanged=scheduleCValuesChanged && nextBusiness?.businessFacts?.passengerSources;
  const formerPersonal = state.sectionData["personal-info"];
  const nextPersonal = sectionId === "personal-info" ? data as PersonalInfoData : formerPersonal;
  const scheduleCForm6198 = nextBusiness?.businessFacts?.form6198PartII2026;
  const priorScheduleCForm6198 = previousBusiness?.businessFacts?.form6198PartII2026;
  const scheduleCOriginalsChanged = sectionId === 'income-self-employment' && (
    scheduleCValuesChanged || guidedSourceValuesChanged(priorScheduleCForm6198, scheduleCForm6198)
    || previousBusiness?.businessFacts?.scheduleCSourceFacts?.sourceFactsConfirmed === true
      && nextBusiness?.businessFacts?.scheduleCSourceFacts?.sourceFactsConfirmed !== true
  );
  const scheduleCForm6198ToReview = scheduleCForm6198?.sourceFactsConfirmed != null && (
    scheduleCOriginalsChanged
    || sectionId === 'personal-info' && guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal), guidedTaxpayerIdentity(nextPersonal))
    || ['adjustments', 'credits'].includes(sectionId) && scheduleCValuesChanged
  );
  const cardTipRecipient = nextBusiness?.cardTipSource;
  const cardTipRecipientChanged = sectionId === "personal-info" && cardTipRecipient && (cardTipRecipient.owner === "spouse"
    ? guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal?.spouse), guidedTaxpayerIdentity(nextPersonal?.spouse))
    : guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal), guidedTaxpayerIdentity(nextPersonal)));
  const reitPtpSourceToReconfirm = sectionId === "personal-info" && (
    guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal), guidedTaxpayerIdentity(nextPersonal))
    || (state.segmentation.filingStatus === "mfj" && guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal?.spouse), guidedTaxpayerIdentity(nextPersonal?.spouse)))
  ) ? adjustments?.reitPtpLossSource : undefined;
  const aotcClaimantIdentityChanged = sectionId === "personal-info" && credits?.education?.aotcClaimantFactsTaxYear !== undefined && (
    educationTin(formerPersonal?.ssn) !== educationTin(nextPersonal?.ssn) ||
    (state.segmentation.filingStatus === "mfj" && educationTin(formerPersonal?.spouse?.ssn) !== educationTin(nextPersonal?.spouse?.ssn))
  );
  const eicClaimantSourcesChanged = sourceValuesChanged && sectionId === "personal-info" && nextPersonal?.eicClaimantEligibility;
  const eicSeparatedSourcesChanged = sourceValuesChanged && sectionId === "personal-info" && nextPersonal?.eicSeparatedSpouseSources;
  const eicCurrentSourcesChanged = sourceValuesChanged && sectionId === "personal-info" && nextPersonal?.eicRecertificationSources;
  const eicHistorySourcesChanged = sectionId === "personal-info" && nextPersonal?.eicDisallowanceHistory
    && eicHistorySourceValuesChanged(
      withoutPrivateShortAccountingPeriod(state.sectionData["personal-info"]),
      withoutPrivateShortAccountingPeriod(nextPersonal),
    ) ? nextPersonal.eicDisallowanceHistory : undefined;
  const nextGovernment = sectionId === "income-unemployment" ? data as UnemploymentData : state.sectionData["income-unemployment"];
  const previousGovernment = state.sectionData["income-unemployment"];
  const farmSourcesChanged = nextGovernment?.cashFarm && (
    (sectionId === "personal-info" && sourceValuesChanged)
    || (sectionId === "income-social-security" && sourceValuesChanged
      && nextGovernment.cashFarm.receipts?.some(row => row.program === "crp-annual-rental"))
    || (sectionId === "income-unemployment" && (
      guidedSourceValuesChanged(previousGovernment?.entries, nextGovernment.entries)
      || guidedSourceValuesChanged(previousGovernment?.cashFarm, nextGovernment.cashFarm)
    ))
  );
  const recoverySourcesChanged = sourceValuesChanged && ["personal-info", "income-unemployment", "deductions", "payments", "state-return"].includes(sectionId) && nextGovernment?.refundRecoveries;
  const refundSourcesChanged = sourceValuesChanged && ["personal-info", "income-unemployment", "deductions"].includes(sectionId) && nextGovernment?.taxRefund;
  const formerRetirement = state.sectionData["income-retirement"];
  const nextRetirement = sectionId === "income-retirement" ? data as SectionDataMap["income-retirement"] : formerRetirement;
  let retirementEntries = nextRetirement?.entries;
  if (retirementEntries && sectionId === "income-retirement") {
    const previousEntries = formerRetirement?.entries ?? [];
    retirementEntries = updateGuidedPensionCoverage(previousEntries, retirementEntries);
    retirementEntries = updateGuidedQcdEntries(previousEntries, retirementEntries, formerPersonal);
  } else if (retirementEntries && sectionId === "personal-info") {
    retirementEntries = invalidateChangedRetirementOwners(retirementEntries, formerPersonal, nextPersonal);
  }
  if ((sectionId === "income-retirement" || sectionId === "personal-info")
    && retirementEntries?.some(entry => entry.beneficiaryRothRollover?.directCompletionConfirmed === true)) {
    retirementEntries = retirementEntries.map(entry => updateGuidedBeneficiaryRothRolloverReview(entry, nextPersonal, sectionId === "income-retirement"));
  }
  const iraBasisSourcesChanged = sourceValuesChanged && ["income-retirement", "personal-info", "adjustments"].includes(sectionId) && nextRetirement?.basisSources;
  const nextRoyalties = sectionId === "income-royalties" ? data as RoyaltyIncomeData : state.sectionData["income-royalties"];
  const royaltySourcesChanged = sourceValuesChanged && ["personal-info", "income-royalties"].includes(sectionId) && nextRoyalties;
  const nextRentals = sectionId === "income-rental" ? data as SectionDataMap["income-rental"] : state.sectionData["income-rental"];
  const rentalCarrySourcesChanged = sourceValuesChanged && sectionId !== "final-review" && nextRentals?.entries.some(entry => entry.priorLossSources);
  const nextPayments = sectionId === "payments" ? data as PaymentData : state.sectionData.payments;
  const estimatedTaxSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "payments", "additional-deductions", "other-taxes"].includes(sectionId) && nextPayments?.estimatedTaxFacts;
  const previousEstimatedTax = state.sectionData.payments?.estimatedTaxFacts;
  const ordinaryPeriodsChanged = estimatedTaxSourcesChanged && estimatedTaxSourcesChanged.ordinaryPreferentialPeriodsConfirmed != null && (
    sectionId !== "payments" || previousEstimatedTax?.sourceTaxYear !== estimatedTaxSourcesChanged.sourceTaxYear
    || previousEstimatedTax?.sourceReference !== estimatedTaxSourcesChanged.sourceReference
    || previousEstimatedTax?.calculationMethod !== estimatedTaxSourcesChanged.calculationMethod
    || guidedSourceValuesChanged(previousEstimatedTax?.annualizedIncomePeriods, estimatedTaxSourcesChanged.annualizedIncomePeriods)
  );
  const specialPeriodsChanged = estimatedTaxSourcesChanged && estimatedTaxSourcesChanged.specialRatePeriodsConfirmed != null && (
    sectionId !== "payments" || previousEstimatedTax?.sourceTaxYear !== estimatedTaxSourcesChanged.sourceTaxYear
    || previousEstimatedTax?.sourceReference !== estimatedTaxSourcesChanged.sourceReference
    || previousEstimatedTax?.calculationMethod !== estimatedTaxSourcesChanged.calculationMethod
    || guidedSourceValuesChanged(previousEstimatedTax?.annualizedIncomePeriods, estimatedTaxSourcesChanged.annualizedIncomePeriods)
  );
  const previousInvestments = state.sectionData["income-investments"];
  const nextInvestments = sectionId === "income-investments" ? data as InvestmentData : previousInvestments;
  const dividendEntries = nextInvestments?.dividendEntries;
  const previousDividendEntries = previousInvestments?.dividendEntries;
  let reviewedDividendEntries: DividendEntryData[] | undefined;
  if (dividendEntries?.some(entry => entry.directReitDividendFacts?.sourceFactsConfirmed != null
    || entry.directQualifiedDividendFacts2026?.sourceFactsConfirmed != null)) {
    if (sectionId === "income-investments") {
      reviewedDividendEntries = dividendEntries.map((entry, index) => {
        const before = previousDividendEntries?.find(prior => prior === entry) ?? previousDividendEntries?.[index];
        return invalidateEditedGuidedDirectQualifiedDividend(before, invalidateEditedGuidedDirectReitDividend(before, entry));
      });
    } else if (sectionId === "personal-info") {
      const primaryChanged = guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal), guidedTaxpayerIdentity(nextPersonal));
      const spouseChanged = guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal?.spouse), guidedTaxpayerIdentity(nextPersonal?.spouse));
      reviewedDividendEntries = dividendEntries.map(entry => (entry.accountHolder === "spouse" ? spouseChanged : primaryChanged)
        ? invalidateGuidedDirectQualifiedDividend(invalidateGuidedDirectReitDividend(entry)) : entry);
    }
  }
  const dividendSourcesChanged = reviewedDividendEntries?.some((entry, index) => entry !== dividendEntries?.[index]);
  const digitalAssetHouseholdChanged = sourceValuesChanged && sectionId === "personal-info" && nextInvestments?.digitalAssetEntries?.length;
  const marketDiscountInterestChanged = sectionId === "income-investments" && (guidedSourceValuesChanged(previousInvestments?.interestEntries, nextInvestments?.interestEntries) || guidedSourceValuesChanged(previousInvestments?.oidEntries, nextInvestments?.oidEntries));
  const previousDigitalAssets = previousInvestments?.digitalAssetEntries ?? [];
  const digitalAssetSourcesToReview = sectionId === "income-investments" || digitalAssetHouseholdChanged
    ? nextInvestments?.digitalAssetEntries?.map((entry, index) => {
      let reviewed = entry;
      if (digitalAssetHouseholdChanged) reviewed = invalidateDigitalAssetNoticeLots(entry);
      else {
        const previous = previousDigitalAssets.find(source => source.sourceId && source.sourceId === entry.sourceId) ?? previousDigitalAssets[index];
        if (previous) reviewed = invalidateEditedDigitalAssetNoticeLots(previous, entry);
      }
      if (!digitalAssetHouseholdChanged && !marketDiscountInterestChanged) return reviewed;
      return { ...reviewed, sourceFactsConfirmed: null,
        transactions: reviewed.transactions?.map(row => ({ ...row, marketDiscountFacts: invalidateMarketDiscount(row.marketDiscountFacts) })) };
    }) : undefined;
  const digitalAssetSourcesChanged = digitalAssetSourcesToReview?.some((entry, index) => entry !== nextInvestments?.digitalAssetEntries?.[index]);
  const qofSourcesChanged = sourceValuesChanged && ["personal-info", "income-investments", "income-self-employment"].includes(sectionId) && nextInvestments?.qofDispositionFacts;
  const capitalSourcesChanged = sourceValuesChanged && ["personal-info", "income-investments", "income-self-employment", "income-rental", "income-royalties", "adjustments"].includes(sectionId) && nextInvestments?.scheduleDSources;
  const qsbsSourcesChanged = sourceValuesChanged && ["personal-info", "income-investments", "income-self-employment", "income-rental", "income-royalties", "adjustments"].includes(sectionId) && nextInvestments?.section1202Sources;
  const childElectionSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "payments", "additional-deductions", "other-taxes"].includes(sectionId) && nextInvestments?.childElections?.length;
  const niitOtherTaxes = state.sectionData["other-taxes"];
  const nextOtherTaxes = sectionId === "other-taxes" ? data as OtherTaxesData : niitOtherTaxes;
  const foreignElectionChanged = sectionId === "other-taxes" && guidedSourceValuesChanged(niitOtherTaxes?.foreignTaxElection, nextOtherTaxes?.foreignTaxElection);
  const niitSourcesChanged = (foreignElectionChanged || (sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "payments", "state-return", "additional-deductions"].includes(sectionId))) && nextOtherTaxes?.niitSources;
  const qualifiedK3SourcesChanged = sectionId === "other-taxes" && guidedSourceValuesChanged(niitOtherTaxes?.foreignTaxElection?.qualifiedK3Statements, nextOtherTaxes?.foreignTaxElection?.qualifiedK3Statements);
  const foreignTaxSourcesChanged = (qualifiedK3SourcesChanged || sourceValuesChanged && ["personal-info", "income-investments", "income-self-employment", "adjustments", "credits", "deductions"].includes(sectionId)) && nextOtherTaxes?.foreignTaxElection;
  const tipSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2"].includes(sectionId) && state.sectionData["additional-deductions"];
  const nextAdditional = sectionId === "additional-deductions" ? data as AdditionalDeductionsData : state.sectionData["additional-deductions"];
  const nextUnreportedWages = nextAdditional?.form8919ReasonA;
  const previousUnreportedWages = state.sectionData["additional-deductions"]?.form8919ReasonA;
  const unreportedWagesChanged = nextUnreportedWages && previousUnreportedWages && (
    sectionId === "additional-deductions"
      ? guidedSourceValuesChanged({ ...previousUnreportedWages, confirmed: false }, { ...nextUnreportedWages, confirmed: false })
        || guidedSourceValuesChanged(state.sectionData["additional-deductions"]?.tipIncomeAccounts, nextAdditional?.tipIncomeAccounts)
      : sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-royalties"].includes(sectionId)
  );
  const rrtaParentChanged=sourceValuesChanged&&sectionId!=='additional-deductions'&&nextAdditional?.rrtaPayrollSources;
  const previousRRTA=state.sectionData['additional-deductions']?.rrtaPayrollSources,nextRRTA=nextAdditional?.rrtaPayrollSources;
  const rrtaFactsChanged=sectionId==='additional-deductions'&&nextRRTA&&previousRRTA&&rrtaDraftValues(nextRRTA)!==rrtaDraftValues(previousRRTA);
  const nextPaper=nextRRTA?.paperSources,previousPaper=previousRRTA?.paperSources;
  const paperFactsChanged=!!nextPaper&&(sourceValuesChanged||(sectionId==='additional-deductions'&&(!previousPaper||rrtaPaperDraftValues(previousPaper)!==rrtaPaperDraftValues(nextPaper))));
  const rrtaTipChanged=sectionId==='additional-deductions'&&guidedSourceValuesChanged(state.sectionData['additional-deductions']?.tipIncomeAccounts,nextAdditional?.tipIncomeAccounts)&&nextAdditional?.rrtaPayrollSources;
  const additionalSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-social-security", "adjustments", "credits", "deductions", "additional-deductions"].includes(sectionId) && nextAdditional?.schedule1A;
  const cardTipStatementChanged = sectionId === "income-self-employment" && (previousBusiness?.cardTipSource || nextBusiness?.cardTipSource)
    && (guidedSourceValuesChanged(previousBusiness?.cardTipSource, nextBusiness?.cardTipSource)
      || guidedAmountChanged(previousBusiness?.manualGrossReceipts, nextBusiness?.manualGrossReceipts)
      || previousBusiness?.businessFacts?.accountHolder !== nextBusiness?.businessFacts?.accountHolder);
  const previousVehicleLoans = state.sectionData["additional-deductions"]?.schedule1A?.vehicleLoans;
  const vehicleInterestSources = (business: typeof nextBusiness) => ({
    owner: business?.businessFacts?.accountHolder,
    interest: business?.businessFacts?.scheduleCSourceFacts?.interest,
    aggregateInterest: business?.businessFacts?.businessInterest,
    mileage: businessMileageOriginals(business?.businessFacts).log,
  });
  const linkedVehicleInterestChanged = sectionId === "income-self-employment"
    && guidedSourceValuesChanged(vehicleInterestSources(previousBusiness), vehicleInterestSources(nextBusiness));
  const schedule1AToReconfirm = additionalSourcesChanged && {
    ...(cardTipStatementChanged || cardTipRecipientChanged ? clearSchedule1ACardTipConfirmations(additionalSourcesChanged) : additionalSourcesChanged),
    sourceFactsConfirmed: null,
    ...(sectionId === "personal-info" ? { vehicleLoans: invalidateChangedVehicleBorrowers(additionalSourcesChanged.vehicleLoans, formerPersonal, nextPersonal) } : {}),
    ...(linkedVehicleInterestChanged ? { vehicleLoans: additionalSourcesChanged.vehicleLoans.map(invalidateVehicleInterestAllocation) } : {}),
    ...(sectionId === "additional-deductions" && previousVehicleLoans ? { vehicleLoans: additionalSourcesChanged.vehicleLoans.map((loan, index) => {
      const previous = previousVehicleLoans.find(row => row.vin && row.vin === loan.vin && row.loanAccountReference === loan.loanAccountReference)
        ?? previousVehicleLoans[index];
      if (!previous) return loan;
      const reviewedCredit = invalidateEditedVehicleLoanCredit(previous, loan);
      const reviewedAssignment = invalidateEditedVehicleInterestAssignment(previous, reviewedCredit);
      return invalidateEditedVehicleInterestAllocation(previous, reviewedAssignment);
    }) } : {}),
  };
  const nextAdjustments = sectionId === "adjustments" ? data as AdjustmentData : adjustments;
  const form6198PartII = nextAdjustments?.form6198PartII;
  const form6198Owner = form6198PartII?.accountHolder;
  const form6198OwnerChanged = sectionId === "personal-info" && (form6198Owner === "primary" || form6198Owner === "spouse")
    && guidedSourceValuesChanged(
      guidedForm6198OwnerIdentity(form6198Owner === "spouse" ? formerPersonal?.spouse : formerPersonal),
      guidedForm6198OwnerIdentity(form6198Owner === "spouse" ? nextPersonal?.spouse : nextPersonal),
    );
  const nextMoving = nextAdjustments?.movingExpenses;
  const movingValues = (draft?: MovingExpensesDraft) => draft === undefined ? undefined : invalidateMovingExpenses(draft);
  const movingSourcesChanged = nextMoving && (
    (sourceValuesChanged && ['personal-info', 'income-w2'].includes(sectionId)) ||
    (sectionId === 'adjustments' && guidedSourceValuesChanged(movingValues(adjustments?.movingExpenses), movingValues(nextMoving)))
  );
  const paNrk1OnlyEdit = sourceValuesChanged && nextAdjustments?.k1LossSources && state.taxYear === 2025
    && state.segmentation.stateCode === "PA" && previousStateReturn?.paResidencySources?.residency?.status === "nonresident"
    && incomingStateReturn?.paResidencySources?.residency?.status === "nonresident"
    && (previousStateReturn.paResidencySources.nrk1Source !== undefined || incomingStateReturn.paResidencySources.nrk1Source !== undefined
      || guidedSourceValuesChanged(previousStateReturn.paOrdinaryReturnCompletionSources?.nrk1, incomingStateReturn.paOrdinaryReturnCompletionSources?.nrk1))
    && !guidedSourceValuesChanged(paNrk1FederalDependencies(previousStateReturn), paNrk1FederalDependencies(incomingStateReturn));
  const k1LossSourcesChanged = sourceValuesChanged && sectionId !== "final-review" && !paNrk1OnlyEdit && nextAdjustments?.k1LossSources;
  const principalResidenceCodChanged = nextAdjustments?.codPrincipalResidenceSources && (
    (sectionId === "personal-info" && sourceValuesChanged)
    || (sectionId === "adjustments" && guidedSourceValuesChanged(state.sectionData.adjustments?.codPrincipalResidenceSources, nextAdjustments.codPrincipalResidenceSources))
  );
  const codSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "additional-deductions", "other-taxes"].includes(sectionId) && nextAdjustments?.codNolSources;
  const currentLossSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "additional-deductions", "other-taxes", "state-return"].includes(sectionId) && nextAdjustments?.currentLossOrigin;
  const nolSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "additional-deductions", "other-taxes"].includes(sectionId) && nextAdjustments?.netOperatingLossSources;
  const foreignIncomeSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "adjustments", "credits", "deductions"].includes(sectionId) && nextAdjustments?.foreignIncome;
  const healthSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "credits", "adjustments"].includes(sectionId) && nextAdjustments?.healthInsuranceFacts;
  const savedDeductions = state.sectionData.deductions;
  const mortgageSourcesChanged = sourceValuesChanged && sectionId === "personal-info" &&
    (savedDeductions?.mortgageEntries?.length || savedDeductions?.unreportedMortgage) ? savedDeductions : undefined;
  const nextDeductions = sectionId === "deductions" ? data as DeductionData : state.sectionData.deductions;
  const medicalReceipt = nextDeductions?.medicalReceipt;
  const medicalReceiptChanged = medicalReceipt && (
    (sectionId === "personal-info" && sourceValuesChanged)
    || (sectionId === "deductions" && (savedDeductions?.medicalExpenses !== nextDeductions?.medicalExpenses
      || guidedSourceValuesChanged(savedDeductions?.medicalReceipt && clearMedicalReceiptConfirmations(savedDeductions.medicalReceipt), clearMedicalReceiptConfirmations(medicalReceipt))))
  );
  const medicalMileage = nextDeductions?.medicalMileage;
  const medicalMileageChanged = medicalMileage && (
    (sectionId === "personal-info" && sourceValuesChanged)
    || (sectionId === "deductions" && guidedSourceValuesChanged(medicalMileageOriginals(state.sectionData.deductions?.medicalMileage), medicalMileageOriginals(medicalMileage)))
  );
  const cryptoDonationsChanged = nextDeductions?.cryptoDonations && ((sourceValuesChanged && sectionId === "personal-info") || (sectionId === "deductions" && guidedSourceValuesChanged(state.sectionData.deductions?.cryptoDonations, nextDeductions.cryptoDonations)));
  const k1CharitableSourcesChanged = sourceValuesChanged && ["personal-info", "adjustments", "deductions"].includes(sectionId) && nextDeductions?.k1CharitableSources;
  const charitableCarryoverChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "additional-deductions", "other-taxes", "state-return"].includes(sectionId) && nextDeductions?.charitableCarryoverSources;
  const investmentInterestSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "additional-deductions", "other-taxes"].includes(sectionId) && nextDeductions?.investmentInterestSources;
  const educatorSourcesChanged = sourceValuesChanged && ["income-w2", "personal-info", "credits", "income-investments"].includes(sectionId) && adjustments?.educatorExpenseSources;
  const studentLoanSourcesChanged = sourceValuesChanged && ["income-w2", "personal-info", "credits"].includes(sectionId) && adjustments?.studentLoanFacts;
  const previousStudentLoanYear = adjustments?.studentLoanFacts?.sourceTaxYear ?? "";
  const nextStudentLoanFacts = nextAdjustments?.studentLoanFacts;
  const studentLoanWorksheetYearChanged = sectionId === "adjustments" && nextStudentLoanFacts
    && /^\d{4}$/u.test(previousStudentLoanYear) && previousStudentLoanYear !== nextStudentLoanFacts.sourceTaxYear;
  const benefitSourcesChanged = (sectionId === "income-w2" || sectionId === "income-self-employment") && credits?.dependentCareBenefits;
  const nextCreditsDraft = sectionId === "credits"
    ? invalidateEditedLlcSources(credits, retainAotcSources(credits, data as CreditsData | undefined, state.taxYear)) : credits;
  const charger = nextCreditsDraft?.personalEvCharger;
  const chargerOwnerChanged = sectionId === "personal-info" && charger
    && [charger, ...(charger.additionalPortSources?.ports ?? [])].some(({ owner }) => {
      const chargerOwner = (personal?: PersonalInfoData) => owner === "spouse" ? personal?.spouse : personal;
      return guidedSourceValuesChanged(guidedTaxpayerIdentity(chargerOwner(formerPersonal)), guidedTaxpayerIdentity(chargerOwner(nextPersonal)));
    });
  const nextCredits = sectionId === "credits" && nextCreditsDraft && charger
    ? { ...nextCreditsDraft, personalEvCharger: invalidateEditedPersonalEvCharger(credits?.personalEvCharger, charger) }
    : nextCreditsDraft;
  const nextEducationRecapture = nextCredits?.educationRecapture;
  const educationRecaptureToReview = nextEducationRecapture && (
    sectionId === "credits" ? invalidateEducationRecapture(nextEducationRecapture, credits?.educationRecapture)
      : sectionId === "personal-info" && guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal), guidedTaxpayerIdentity(nextPersonal))
        ? invalidateEducationRecapture(nextEducationRecapture) : nextEducationRecapture
  );
  const educationRecaptureChanged = educationRecaptureToReview !== nextEducationRecapture;
  const savedSaversCredit = nextCredits?.saversCredit;
  const editedSaversDraft = sectionId === "credits" && credits?.saversCredit && sourceValuesChanged;
  const saversSourcesChanged = savedSaversCredit && sourceValuesChanged
    && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-social-security", "adjustments", "additional-deductions"].includes(sectionId);
  const previousSaversOwner = state.sectionData["personal-info"];
  const saversEvidence = guidedSaversDistributionEvidence(savedSaversCredit);
  const hasCurrentSaversProof = saversEvidence?.distributions.some(row => row.currentProof !== undefined);
  const saversProofChanged = (sectionId === "credits" && credits?.saversCredit
    && guidedSourceValuesChanged(guidedSaversDistributionEvidence(credits.saversCredit), saversEvidence))
    || (sectionId === "personal-info" && Boolean(saversEvidence)
      && (previousSaversOwner?.ssn !== nextPersonal?.ssn || previousSaversOwner?.dateOfBirth !== nextPersonal?.dateOfBirth
        || (hasCurrentSaversProof && guidedSourceValuesChanged(guidedTaxpayerIdentity(previousSaversOwner), guidedTaxpayerIdentity(nextPersonal)))))
    || (sectionId === "income-retirement" && sourceValuesChanged && hasCurrentSaversProof);
  const saversCreditToReconfirm = (editedSaversDraft || saversSourcesChanged || saversProofChanged) && savedSaversCredit;
  const addedLlcSources = !credits?.education?.llcStudents?.length && !!nextCredits?.education?.llcStudents?.length;
  const adoptionHistoryChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "deductions", "additional-deductions", "other-taxes"].includes(sectionId)
    && nextCredits?.adoption?.children.some(child => child.priorYearForeignBenefitHistory) ? nextCredits?.adoption : undefined;
  const separateAdoption = nextCredits?.adoption;
  let revisedSeparateAdoption: AdoptionCreditData | undefined;
  if (separateAdoption?.mfsCarryforward2026) {
    if (sectionId === "credits") {
      const revised = invalidateEditedMfsAdoptionCarryforward(credits?.adoption, separateAdoption);
      if (revised !== separateAdoption) revisedSeparateAdoption = revised;
    } else if (sectionId === "personal-info" && (guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal), guidedTaxpayerIdentity(nextPersonal))
      || formerPersonal?.spouse?.ssn !== nextPersonal?.spouse?.ssn)) {
      revisedSeparateAdoption = clearMfsAdoptionCarryforwardConfirmations(separateAdoption);
    } else if (sectionId === "income-w2" && sourceValuesChanged) {
      revisedSeparateAdoption = clearMfsAdoptionCarryforwardConfirmations(separateAdoption, true);
    }
  }
  const minimumTaxCreditSourcesChanged = sourceValuesChanged && ["personal-info", "credits"].includes(sectionId) && nextCredits?.minimumTaxCredit;
  const premiumTaxCreditSourcesChanged = sourceValuesChanged && ["personal-info", "income-w2", "income-self-employment", "income-retirement", "income-investments", "income-rental", "income-royalties", "income-social-security", "income-unemployment", "adjustments", "credits", "additional-deductions"].includes(sectionId) && nextCredits?.premiumTaxCredit;
  const educationSourcesChanged = !!nextCredits?.educationDistributions && (
    ((sectionId === "personal-info" || sectionId === "adjustments") && sourceValuesChanged) ||
    (sectionId === "income-investments" && nextCredits.educationDistributions?.forms?.some(row => row.bankInterestConversion) && sourceValuesChanged) ||
    (sectionId === "credits" && (guidedSourceValuesChanged(credits?.education, nextCredits.education) || guidedSourceValuesChanged(credits?.savingsBondEducation, nextCredits.savingsBondEducation)
      || educationDistributionSourcesChanged(credits?.educationDistributions, nextCredits.educationDistributions)))
  );
  const bondSourcesChanged = !!nextCredits?.savingsBondEducation && (
    (["personal-info", "income-investments", "adjustments"].includes(sectionId) && sourceValuesChanged) ||
    (sectionId === "credits" && (guidedSourceValuesChanged(credits?.education, nextCredits.education) || educationDistributionSourcesChanged(credits?.educationDistributions, nextCredits.educationDistributions)
      || (nextCredits.savingsBondEducation?.reissueSources !== undefined && savingsBondSourceValuesChanged(credits?.savingsBondEducation, nextCredits.savingsBondEducation))))
  );
  const nextW2 = sectionId === "income-w2" ? data as SectionDataMap["income-w2"] : state.sectionData["income-w2"];
  const previousW2 = state.sectionData["income-w2"];
  const hsaSourcesToReview = (sectionId === "income-w2" || sectionId === "personal-info")
    && adjustments?.hsaAccounts?.map(account => {
      const previousOwner = account.accountOwner === "spouse" ? formerPersonal?.spouse : formerPersonal;
      const nextOwner = account.accountOwner === "spouse" ? nextPersonal?.spouse : nextPersonal;
      const ownerChanged = sectionId === "personal-info" && !!account.accountOwner && guidedSourceValuesChanged(
        guidedTaxpayerIdentity(previousOwner), guidedTaxpayerIdentity(nextOwner),
      );
      const payrollChanged = sectionId === "income-w2" && guidedSourceValuesChanged(
        hsaPayrollW2Originals(previousW2?.entries, account.accountOwner), hsaPayrollW2Originals(nextW2?.entries, account.accountOwner),
      );
      return invalidateEditedHsaAccount(account, {
        ...account,
        sourceFactsConfirmed: null,
        ...(payrollChanged ? { employerWorksheetConfirmed: null } : {}),
      }, ownerChanged);
    });
  const care = nextCredits?.dependentCare;
  const careIncomeSourcesChanged = care !== undefined && (
    (sectionId === "income-w2" && guidedSourceValuesChanged(
      previousW2?.entries.map(w2OriginalFields), nextW2?.entries.map(w2OriginalFields),
    )) || (sectionId === "income-self-employment" && sourceValuesChanged)
  );
  const careEarnedIncomeChanged = care?.sourceFactsConfirmed === true && careIncomeSourcesChanged;
  const careWorksheetSources = (value: DependentCareData | undefined) => value && {
    ...value, sourceFactsConfirmed: undefined, mfsPriorYearExpenseEligibilityConfirmed: undefined, useDeceasedSpouseEarnedIncome: undefined,
  };
  const careHouseholdSources = (value: PersonalInfoData | undefined) => ({
    primary: guidedTaxpayerIdentity(value), spouse: guidedTaxpayerIdentity(value?.spouse),
    primaryDeceased: value?.standardDeductionFacts?.primaryDeceased, primaryDeathDate: value?.standardDeductionFacts?.primaryDeathDate,
    spouseDeceased: value?.standardDeductionFacts?.spouseDeceased, spouseDeathDate: value?.standardDeductionFacts?.spouseDeathDate,
  });
  const careSurvivingSpouseSourcesChanged = care?.useDeceasedSpouseEarnedIncome != null && (
    careIncomeSourcesChanged
    || (sectionId === "personal-info" && guidedSourceValuesChanged(careHouseholdSources(formerPersonal), careHouseholdSources(nextPersonal)))
    || (sectionId === "credits" && previousCreditValues?.dependentCare.useDeceasedSpouseEarnedIncome != null
      && (guidedSourceValuesChanged(careWorksheetSources(previousCreditValues.dependentCare), careWorksheetSources(care))
        || guidedSourceValuesChanged(previousCreditValues.dependentCareBenefits, nextCredits?.dependentCareBenefits)))
  );
  const carePriorYearSourceChanged = care?.mfsPriorYearExpenseEligibilityConfirmed === true && (
    careIncomeSourcesChanged || (sectionId === "personal-info" && sourceValuesChanged)
    || (sectionId === "credits" && (nextCredits?.dependentCareBenefits !== undefined
      || (previousCreditValues?.dependentCare.mfsPriorYearExpenseEligibilityConfirmed === true
        && guidedSourceValuesChanged(careWorksheetSources(previousCreditValues.dependentCare), careWorksheetSources(care)))))
  );
  const invalidatedW2 = nextW2 && (sectionId === "income-w2" || sectionId === "personal-info" && sourceValuesChanged) ? {
    ...nextW2,
    ...(nextW2.combatPayElection !== undefined ? { combatPayElection: sectionId === "personal-info" ? undefined
      : retainCombatPayElection(previousW2?.entries, nextW2.entries, nextW2.combatPayElection) } : {}),
    entries: nextW2.entries.map((entry, index) => entry.stateLocalSources && (sectionId === "personal-info" || guidedSourceValuesChanged(w2OriginalFields(previousW2?.entries[index]), w2OriginalFields(entry)))
      ? { ...entry, stateLocalSources: { ...entry.stateLocalSources, sourceFactsConfirmed: null } } : entry),
  } : undefined;
  const ohioStateReturn = previousStateReturn;
  const ohioInterestChanged = sectionId === "income-investments" && ohioStateReturn?.ohioInterestAllocation;
  const stateOriginalsChanged = sourceValuesChanged && sectionId !== "state-return" && ohioStateReturn;
  const paCompletion = ohioStateReturn?.paOrdinaryReturnCompletionSources;
  const paCareSources = paCompletion?.care?.careSources;
  const renewedPACareSources = stateOriginalsChanged && state.taxYear === 2026 && paCareSources
    ? requireGuidedPA2026CareReview(paCareSources) : paCareSources;
  const currentOhioRetirementCredit = incomingStateReturn?.ohioRetirementCredit;
  const ohioRetirementCreditChanged = currentOhioRetirementCredit && ohioDraftSourceValuesChanged(
    ohioStateReturn?.ohioRetirementCredit, currentOhioRetirementCredit,
  );
  const paDependenciesChanged = incomingStateReturn && (canReusePAStateDependencyComparison(ohioStateReturn, incomingStateReturn)
    ? sourceValuesChanged
    : guidedSourceValuesChanged(paStateDependencyValues(ohioStateReturn), paStateDependencyValues(incomingStateReturn)));
  const paOrdinaryChanged = incomingStateReturn && guidedSourceValuesChanged(paOrdinarySourceValues(ohioStateReturn?.paOrdinaryReturnFacts), paOrdinarySourceValues(incomingStateReturn.paOrdinaryReturnFacts));
  const paCompletionChanged = incomingStateReturn && guidedSourceValuesChanged(paCompletionSourceValues(ohioStateReturn?.paOrdinaryReturnCompletionSources), paCompletionSourceValues(incomingStateReturn.paOrdinaryReturnCompletionSources));
  const incomingPACompletion = incomingStateReturn?.paOrdinaryReturnCompletionSources;
  const incomingPACare = incomingPACompletion?.care?.careSources;
  const priorHousehold = paCareSources?.headOfHousehold2026;
  const incomingHousehold = incomingPACare?.headOfHousehold2026;
  const paHouseholdContextChanged = incomingHousehold && (paDependenciesChanged
    || (paOrdinaryChanged && guidedSourceValuesChanged(ohioStateReturn?.paOrdinaryReturnFacts?.filing, incomingStateReturn?.paOrdinaryReturnFacts?.filing))
    || (priorHousehold !== incomingHousehold && guidedSourceValuesChanged(
      priorHousehold ? requireGuidedPA2026CareHouseholdReview(priorHousehold) : undefined,
      requireGuidedPA2026CareHouseholdReview(incomingHousehold),
    )));
  const editedPACare = paHouseholdContextChanged && state.taxYear === 2026 && incomingPACare
    ? requireGuidedPA2026CareReview(incomingPACare) : undefined;
  const paMarriedChanged=incomingStateReturn&&guidedSourceValuesChanged(paMarriedSourceValues(ohioStateReturn?.paMarriedOrdinarySources),paMarriedSourceValues(incomingStateReturn.paMarriedOrdinarySources));
  const invalidatedPAStateReturn = incomingStateReturn && (paDependenciesChanged || paOrdinaryChanged || paCompletionChanged || paMarriedChanged || editedPACare) ? {
    ...incomingStateReturn,
    ...(incomingStateReturn.paMarriedOrdinarySources&&(paDependenciesChanged||paOrdinaryChanged||paCompletionChanged||paMarriedChanged)?{paMarriedOrdinarySources:{...incomingStateReturn.paMarriedOrdinarySources,sourceFactsConfirmed:null}}:{}),
    ...(incomingStateReturn.paOrdinaryReturnFacts && (paDependenciesChanged || paOrdinaryChanged)
      ? { paOrdinaryReturnFacts: { ...incomingStateReturn.paOrdinaryReturnFacts, sourceFactsConfirmed: null } } : {}),
    ...(incomingPACompletion && (paDependenciesChanged || paCompletionChanged || editedPACare)
      ? { paOrdinaryReturnCompletionSources: { ...incomingPACompletion, sourceFactsConfirmed: null,
        ...(editedPACare ? { care: { ...incomingPACompletion.care, careSources: editedPACare } } : {}),
      } } : {}),
  } : undefined;
  const ohio2026SchoolChanged=incomingStateReturn&&guidedSourceValuesChanged(ohio2026SchoolActualValues(ohioStateReturn?.ohio2026SchoolSources),ohio2026SchoolActualValues(incomingStateReturn.ohio2026SchoolSources));
  const incomingSchool = incomingStateReturn?.ohio2026SchoolSources;
  const changedSavingsObservation = incomingStateReturn && guidedSourceValuesChanged(
    ohioStateReturn?.ohio2026SchoolSources?.bankObservation, incomingSchool?.bankObservation,
  );
  // The traditional levy stops before payments. Earned-school settlement still depends on the IT 1040 account.
  const independentOhioPayments = incomingSchool?.traditionalLevy && incomingSchool.residence.finder.taxBase === 'traditional'
    ? { ohioPayments: undefined } : {};
  const ohio2026SchoolDependenciesChanged = incomingSchool && guidedSourceValuesChanged(
    { ...ohioStateReturn, ohio2026SchoolSources: undefined, ohio2026OrdinaryEmployment: undefined, ohio2026Retirement: undefined, ...independentOhioPayments },
    { ...incomingStateReturn, ohio2026SchoolSources: undefined, ohio2026OrdinaryEmployment: undefined, ohio2026Retirement: undefined, ...independentOhioPayments },
  );
  const invalidate2026School=Boolean(incomingStateReturn?.ohio2026SchoolSources&&(ohio2026SchoolChanged||ohio2026SchoolDependenciesChanged));
  const previousOrdinaryEmployment = ohioStateReturn?.ohio2026OrdinaryEmployment;
  const nextOrdinaryEmployment = incomingStateReturn?.ohio2026OrdinaryEmployment;
  const invalidateOrdinaryEmployment = nextOrdinaryEmployment?.confirmation && guidedSourceValuesChanged(
    { ...ohioStateReturn, ohio2026Retirement: undefined, ohio2026OrdinaryEmployment: ohioOrdinaryEmploymentValues(previousOrdinaryEmployment) },
    { ...incomingStateReturn, ohio2026Retirement: undefined, ohio2026OrdinaryEmployment: ohioOrdinaryEmploymentValues(nextOrdinaryEmployment) },
  );
  const previousOhioResidency = ohioStateReturn?.ohioResidency;
  const nextOhioResidency = incomingStateReturn?.ohioResidency;
  const ohioResidencyChanged = incomingStateReturn && ohioDraftSourceValuesChanged(previousOhioResidency, nextOhioResidency);
  const ohioPaymentsChanged = incomingStateReturn && ohioDraftSourceValuesChanged(ohioStateReturn?.ohioPayments, incomingStateReturn.ohioPayments);
  const currentOhioSchoolDistrict = incomingStateReturn?.ohioSchoolDistrict;
  const currentOhioBusiness = nextOhioResidency?.businessSources;
  const currentOhioResidentCredit = nextOhioResidency?.residentCreditSources;
  const currentOhioHeader = incomingStateReturn?.ohioReturnHeaderSources;
  // Spec: state/oh-sd-100-guided.yaml#pending-edit-comparison.
  const needsOhioSchoolComparison = currentOhioSchoolDistrict?.sourceFactsConfirmed !== null
    || currentOhioHeader || incomingStateReturn?.ohioReciprocalWages || currentOhioBusiness || currentOhioResidentCredit;
  const ohioSchoolDistrictChanged = incomingStateReturn && needsOhioSchoolComparison
    && ohioDraftSourceValuesChanged(ohioStateReturn?.ohioSchoolDistrict, currentOhioSchoolDistrict);
  const ohioReciprocalChanged = incomingStateReturn && ohioDraftSourceValuesChanged(
    ohioStateReturn?.ohioReciprocalWages, incomingStateReturn.ohioReciprocalWages, ohioReciprocalActualSourceValues,
  );
  const ohioBusinessDependenciesChanged = currentOhioBusiness && (
    ohioDraftSourceValuesChanged(previousOhioResidency, nextOhioResidency, value =>
      ohioActualSourceValues(value ? { ...value, businessSources: undefined } : undefined),
    ) || ohioPaymentsChanged || ohioSchoolDistrictChanged
  );
  const ohioBusinessChanged = currentOhioBusiness && ohioDraftSourceValuesChanged(
    previousOhioResidency?.businessSources, currentOhioBusiness, ohioBusinessActualValues,
  );
  const invalidateBusiness = Boolean(currentOhioBusiness && (ohioBusinessChanged || ohioBusinessDependenciesChanged));
  const residentCreditDependenciesChanged = currentOhioResidentCredit && (
    ohioDraftSourceValuesChanged(previousOhioResidency, nextOhioResidency, value =>
      ohioActualSourceValues(value ? { ...value, residentCreditSources: undefined } : undefined),
    ) || ohioPaymentsChanged || ohioSchoolDistrictChanged || ohioReciprocalChanged
  );
  const residentCreditChanged = currentOhioResidentCredit && ohioDraftSourceValuesChanged(
    previousOhioResidency?.residentCreditSources, currentOhioResidentCredit, ohioResidentCreditActualValues,
  );
  const invalidateResidentCredit = Boolean(currentOhioResidentCredit && (residentCreditChanged || residentCreditDependenciesChanged));
  const ohioHeaderChanged = incomingStateReturn && ohioDraftSourceValuesChanged(
    ohioStateReturn?.ohioReturnHeaderSources, currentOhioHeader, ohioHeaderActualSourceValues,
  );
  const invalidateHeader=Boolean(currentOhioHeader&&(ohioHeaderChanged||ohioResidencyChanged||ohioPaymentsChanged||ohioSchoolDistrictChanged||ohioReciprocalChanged||invalidateBusiness||invalidateResidentCredit));
  const nextOhioRetirement = incomingStateReturn?.ohio2026Retirement;
  const invalidateOhioRetirement = nextOhioRetirement?.confirmation && guidedSourceValuesChanged(
    { ...ohioStateReturn, ohio2026Retirement: undefined },
    { ...incomingStateReturn, ohio2026Retirement: undefined },
  );
  const invalidatedOhioStateReturn = incomingStateReturn && (invalidateOhioRetirement || ohioResidencyChanged || ohioPaymentsChanged || ohioSchoolDistrictChanged || ohioReciprocalChanged || invalidateBusiness || invalidateResidentCredit || invalidateHeader || invalidate2026School || invalidateOrdinaryEmployment || ohioRetirementCreditChanged) ? {
    ...(invalidatedPAStateReturn ?? incomingStateReturn),
    ...(ohioRetirementCreditChanged ? { ohioRetirementCredit: { ...currentOhioRetirementCredit, sourceFactsConfirmed: null } } : {}),
    ...(incomingStateReturn.ohio2026SchoolSources&&invalidate2026School?{ohio2026SchoolSources:{...incomingStateReturn.ohio2026SchoolSources,sourceFactsConfirmed:null}}:{}),
    ...(nextOrdinaryEmployment && invalidateOrdinaryEmployment ? { ohio2026OrdinaryEmployment: { ...nextOrdinaryEmployment, confirmation: undefined } } : {}),
    ...(nextOhioRetirement && invalidateOhioRetirement ? { ohio2026Retirement: { ...nextOhioRetirement, confirmation: undefined } } : {}),
    ...(currentOhioHeader&&invalidateHeader?{ohioReturnHeaderSources:{...currentOhioHeader,sourceFactsConfirmed:null}}:{}),
    ...(incomingStateReturn.ohioResidency && (ohioResidencyChanged||invalidateBusiness||invalidateResidentCredit) ? { ohioResidency: { ...incomingStateReturn.ohioResidency, sourceFactsConfirmed: null,...(currentOhioBusiness&&invalidateBusiness?{businessSources:invalidateOhioBusiness(currentOhioBusiness)}:{}),...(currentOhioResidentCredit&&invalidateResidentCredit?{residentCreditSources:invalidateOhioResidentCredit(currentOhioResidentCredit)}:{}) } } : {}),
    ...(incomingStateReturn.ohioPayments && ohioPaymentsChanged ? { ohioPayments: { ...incomingStateReturn.ohioPayments, sourceFactsConfirmed: null } } : {}),
    ...(incomingStateReturn.ohioSchoolDistrict && (ohioResidencyChanged || ohioPaymentsChanged || ohioSchoolDistrictChanged || ohioReciprocalChanged || invalidateBusiness || invalidateResidentCredit) ? { ohioSchoolDistrict: { ...incomingStateReturn.ohioSchoolDistrict, sourceFactsConfirmed: null } } : {}),
    ...(incomingStateReturn.ohioReciprocalWages && (ohioResidencyChanged || ohioPaymentsChanged || ohioSchoolDistrictChanged || ohioReciprocalChanged) ? {ohioReciprocalWages: clearGuidedOhio2026ReciprocalConfirmation(incomingStateReturn.ohioReciprocalWages)} : {}),
  } : undefined;
  const blindnessChanged = formerPersonal?.standardDeductionFacts?.primaryBlind !== nextPersonal?.standardDeductionFacts?.primaryBlind;
  const paperDraft = state.federalOrdinaryPaperDraft;
  const federalFactsChanged = (paperDraft?.confirmation || paperDraft?.tuitionAttachment || paperDraft?.homeownerAttachment) &&
    (changedSavingsObservation || (sectionId !== "state-return"
      && (guidedSourceValuesChanged(state.sectionData[sectionId as keyof SectionDataMap], data)
        || (sectionId === "personal-info" && formerPersonal?.dependentCountConfirmedForYear !== nextPersonal?.dependentCountConfirmedForYear))));
  const paperConfirmationChanged = paperDraft?.confirmation && federalFactsChanged;
  const tuitionOriginalChanged = paperDraft?.tuitionAttachment && federalFactsChanged;
  const tuitionRemainderChanged = paperDraft?.tuitionBox5Remainder && (
    (sectionId === "credits" && guidedSourceValuesChanged(credits?.education?.aocStudents, nextCredits?.education?.aocStudents)) ||
    (sectionId === "personal-info" && guidedSourceValuesChanged(guidedTaxpayerIdentity(formerPersonal?.spouse), guidedTaxpayerIdentity(nextPersonal?.spouse)))
  );
  const homeownerOriginalChanged = paperDraft?.homeownerAttachment && federalFactsChanged;
  const nextState: GuidedFlowState = {
    ...state,
    ...(addedLlcSources ? { factsVersion: LLC_YEAR_FACTS_VERSION } : {}),
    ...(paperDraft && (blindnessChanged || paperConfirmationChanged || tuitionOriginalChanged || tuitionRemainderChanged || homeownerOriginalChanged) ? {
        federalOrdinaryPaperDraft: { ...paperDraft, confirmation: undefined, ...(blindnessChanged ? { blindnessEvidence: undefined } : {}),
          ...(tuitionOriginalChanged && { tuitionAttachment: undefined }),
          ...(tuitionRemainderChanged && { tuitionBox5Remainder: undefined }),
          ...(homeownerOriginalChanged && { homeownerAttachment: undefined }),
        },
      } : {}),
    sectionData: {
      ...state.sectionData,
      [sectionId]: sectionId === "credits" ? nextCredits : data,
      ...((invalidateRetirementObservation || invalidateSsaOnlyCoverage || changedCoveragePeriod || changedRepaymentOwner) && nextSocialSecurity ? { "income-social-security": {
        ...nextSocialSecurity,
        ...(invalidateRetirementObservation && { ordinary2026ObservedThrough: undefined }),
        ...(changedCoveragePeriod && { ssaOnly2026: { scope: nextCoverage.scope, observedThrough: nextCoverage.observedThrough } }),
        ...(invalidateSsaOnlyCoverage && { ssaOnly2026: undefined }),
        ...(changedRepaymentOwner && {
          entries: nextSocialSecurity.entries?.map(entry => ({ ...entry, sourceFactsConfirmed: null })),
          sourceFactsConfirmed: null, noOtherPriorYearRepaymentsConfirmed: null,
        }),
      } } : {}),
      ...((invalidatedOhioStateReturn ?? invalidatedPAStateReturn) ? { "state-return": invalidatedOhioStateReturn ?? invalidatedPAStateReturn } : {}),
      ...(invalidatedW2 ? { "income-w2": invalidatedW2 } : {}),
      ...((scheduleCSourcesChanged || macrsSourcesChanged || passengerSourcesChanged || mileageSourcesChanged || wageringSourcesChanged || renterHomeOfficeChanged || ownedHomeOfficeChanged || cardTipRecipientChanged || scheduleCForm6198ToReview) && nextBusiness ? {
        "income-self-employment": {
          ...nextBusiness,
          ...(cardTipRecipientChanged && cardTipRecipient ? { cardTipSource: clearCardTipStatementConfirmation(cardTipRecipient) } : {}),
          businessFacts: {
            ...nextBusiness.businessFacts,
            ...(renterHomeOfficeChanged ? { homeOfficeRenter: { ...renterHomeOfficeChanged, confirmed: false } } : {}),
            ...(ownedHomeOfficeChanged ? { homeOfficeOwned: { ...ownedHomeOfficeChanged, confirmed: false } } : {}),
            ...(scheduleCSourcesChanged ? { scheduleCSourceFacts: { ...scheduleCSourcesChanged, sourceFactsConfirmed: null } } : {}),
            ...(scheduleCForm6198ToReview && scheduleCForm6198 ? { form6198PartII2026: { ...scheduleCForm6198, sourceFactsConfirmed: null } } : {}),
            ...(macrsSourcesChanged ? { macrsAssets: { ...macrsSourcesChanged, sourceFactsConfirmed: null } } : {}),
            ...(passengerSourcesChanged ? { passengerSources: { ...passengerSourcesChanged, sourceFactsConfirmed: null } } : {}),
            ...(mileageSourcesChanged ? { standardMileage: clearBusinessMileageConfirmations(mileageDraft.data) } : {}),
            ...(wageringSourcesChanged ? { professionalWagering: clearWageringConfirmations(wageringDraft.data) } : {}),
          },
        },
      } : {}),
      ...(royaltySourcesChanged ? { "income-royalties": invalidateRoyaltySources(royaltySourcesChanged) } : {}),
      ...((eicClaimantSourcesChanged || eicSeparatedSourcesChanged || eicHistorySourcesChanged || eicCurrentSourcesChanged) && nextPersonal ? { "personal-info": { ...nextPersonal,
        ...(eicClaimantSourcesChanged ? { eicClaimantEligibility: { ...eicClaimantSourcesChanged, sourceFactsConfirmed: null } } : {}),
        ...(eicSeparatedSourcesChanged ? { eicSeparatedSpouseSources: { ...eicSeparatedSourcesChanged, sourceFactsConfirmed: null } } : {}),
        ...(eicHistorySourcesChanged ? { eicDisallowanceHistory: invalidateEicHistorySources(eicHistorySourcesChanged) } : {}),
        ...(eicCurrentSourcesChanged ? { eicRecertificationSources: { ...eicCurrentSourcesChanged, sourceFactsConfirmed: null } } : {}),
      } } : {}),
      ...((refundSourcesChanged || recoverySourcesChanged || farmSourcesChanged) && nextGovernment ? { "income-unemployment": { ...nextGovernment,
        ...(refundSourcesChanged ? { taxRefund: { ...refundSourcesChanged, sourceFactsConfirmed: null } } : {}),
        ...(recoverySourcesChanged ? { refundRecoveries: { ...recoverySourcesChanged, sourceFactsConfirmed: null } } : {}),
        ...(farmSourcesChanged ? { cashFarm: { ...nextGovernment.cashFarm, sourceFactsConfirmed: null } } : {}),
      } } : {}),
      ...(nextRetirement && retirementEntries && (iraBasisSourcesChanged || retirementEntries !== nextRetirement.entries) ? {
        "income-retirement": {
          ...nextRetirement, entries: retirementEntries,
          ...(iraBasisSourcesChanged ? { basisSources: { ...iraBasisSourcesChanged, sourceFactsConfirmed: null } } : {}),
        },
      } : {}),
      ...(rentalCarrySourcesChanged && nextRentals ? { "income-rental": { ...nextRentals, entries: nextRentals.entries.map(entry => entry.priorLossSources ? { ...entry, priorLossSources: { ...entry.priorLossSources, sourceFactsConfirmed: null } } : entry) } } : {}),
      ...(estimatedTaxSourcesChanged && nextPayments ? { payments: { ...nextPayments, estimatedTaxFacts: { ...estimatedTaxSourcesChanged, sourceFactsConfirmed: null, ...(estimatedTaxSourcesChanged.investmentElectionSources?.household ? { investmentElectionSources: { ...estimatedTaxSourcesChanged.investmentElectionSources, household: { ...estimatedTaxSourcesChanged.investmentElectionSources.household, sourceFactsConfirmed: null } } } : {}), ...(ordinaryPeriodsChanged ? { ordinaryPreferentialPeriodsConfirmed: null } : {}), ...(specialPeriodsChanged ? { specialRatePeriodsConfirmed: null } : {}) } } } : {}),
      ...((childElectionSourcesChanged || qofSourcesChanged || capitalSourcesChanged || qsbsSourcesChanged || digitalAssetSourcesChanged || dividendSourcesChanged) && nextInvestments ? { "income-investments": { ...nextInvestments, ...(childElectionSourcesChanged ? { childElections: nextInvestments.childElections?.map(child => ({ ...child, sourceFactsConfirmed: null })) } : {}), ...(qofSourcesChanged ? { qofDispositionFacts: { ...qofSourcesChanged, sourceFactsConfirmed: null, ...(qofSourcesChanged.investments ? { investments: qofSourcesChanged.investments.map(row => ({ ...row, sourceFactsConfirmed: null })) } : {}) } } : {}), ...(capitalSourcesChanged ? { scheduleDSources: { ...capitalSourcesChanged, sourceFactsConfirmed: null } } : {}), ...(qsbsSourcesChanged ? { section1202Sources: { ...qsbsSourcesChanged, sourceFactsConfirmed: null } } : {}), ...(digitalAssetSourcesChanged ? { digitalAssetEntries: digitalAssetSourcesToReview } : {}), ...(dividendSourcesChanged && reviewedDividendEntries ? { dividendEntries: reviewedDividendEntries } : {}) } } : {}),
      ...((niitSourcesChanged || foreignTaxSourcesChanged) && nextOtherTaxes ? { "other-taxes": { ...nextOtherTaxes, ...(niitSourcesChanged ? { niitSources: { ...niitSourcesChanged, sourceFactsConfirmed: null } } : {}), ...(foreignTaxSourcesChanged ? { foreignTaxElection: { ...foreignTaxSourcesChanged, sourceFactsConfirmed: null, ...((qualifiedK3SourcesChanged || sectionId === "personal-info") && foreignTaxSourcesChanged.qualifiedK3Statements ? { qualifiedK3Statements: foreignTaxSourcesChanged.qualifiedK3Statements.map(row => ({ ...row, sourceFactsConfirmed: null })) } : {}), ...(foreignTaxSourcesChanged.creditWithoutForm1116 ? { creditWithoutForm1116: { ...foreignTaxSourcesChanged.creditWithoutForm1116, sourceFactsConfirmed: null } } : {}), ...(foreignTaxSourcesChanged.creditWithForm1116 ? { creditWithForm1116: { ...foreignTaxSourcesChanged.creditWithForm1116, sourceFactsConfirmed: null } } : {}) } } : {}) } } : {}),
      ...((tipSourcesChanged || schedule1AToReconfirm || rrtaParentChanged || rrtaTipChanged || rrtaFactsChanged || paperFactsChanged || unreportedWagesChanged) && nextAdditional ? { "additional-deductions": { ...nextAdditional, ...((nextRRTA&&(rrtaParentChanged||rrtaTipChanged||rrtaFactsChanged))?{rrtaPayrollSources:{...nextRRTA,sourceFactsConfirmed:null,...(nextPaper?{paperSources:{...nextPaper,sourceFactsConfirmed:null}}:{})}}:{}), ...((nextPaper&&paperFactsChanged&&!rrtaParentChanged&&!rrtaTipChanged&&!rrtaFactsChanged)?{rrtaPayrollSources:{...nextRRTA,paperSources:{...nextPaper,sourceFactsConfirmed:null}}}:{}), ...(tipSourcesChanged ? { tipIncomeAccounts: nextAdditional.tipIncomeAccounts?.map(account => ({ ...account, sourceFactsConfirmed: null })) } : {}), ...(schedule1AToReconfirm ? { schedule1A: schedule1AToReconfirm } : {}), ...(unreportedWagesChanged && nextUnreportedWages ? { form8919ReasonA: { ...nextUnreportedWages, confirmed: false } } : {}) } } : {}),
      ...((mortgageSourcesChanged || investmentInterestSourcesChanged || charitableCarryoverChanged || k1CharitableSourcesChanged || cryptoDonationsChanged || medicalMileageChanged || medicalReceiptChanged) && nextDeductions ? { deductions: { ...nextDeductions,
        ...(medicalReceiptChanged && medicalReceipt ? { medicalReceipt: clearMedicalReceiptConfirmations(medicalReceipt) } : {}),
        ...(medicalMileageChanged && medicalMileage ? { medicalMileage: clearMedicalMileageConfirmations(medicalMileage) } : {}),
        ...(cryptoDonationsChanged ? { cryptoDonations: nextDeductions.cryptoDonations?.map(row => ({ ...row, sourceFactsConfirmed: null })) } : {}),
        ...(k1CharitableSourcesChanged ? { k1CharitableSources: invalidateK1CharitableSources(k1CharitableSourcesChanged) } : {}),
        ...(charitableCarryoverChanged ? { charitableCarryoverSources: { ...charitableCarryoverChanged, sourceFactsConfirmed: null,
          ...(charitableCarryoverChanged.filingUnitHistory ? { filingUnitHistory: { ...charitableCarryoverChanged.filingUnitHistory, sourceFactsConfirmed: null } } : {}),
        } } : {}),
        ...(mortgageSourcesChanged ? { mortgageEntries: mortgageSourcesChanged.mortgageEntries?.map(entry => ({ ...entry, sourceFactsConfirmed: null, ...(entry.insurancePrepaid ? {insurancePrepaid:invalidateMortgagePrepaid(entry.insurancePrepaid)} : {}) })), ...(mortgageSourcesChanged.mortgageWorksheet ? { mortgageWorksheet: { ...mortgageSourcesChanged.mortgageWorksheet, sourceFactsConfirmed: null, distinctMortgageLoansConfirmation: undefined } } : {}) } : {}),
        ...(mortgageSourcesChanged?.unreportedMortgage ? { unreportedMortgage: { ...mortgageSourcesChanged.unreportedMortgage, sourceFactsConfirmed: null } } : {}),
        ...(investmentInterestSourcesChanged ? { investmentInterestSources: Object.fromEntries(Object.entries(investmentInterestSourcesChanged).map(([key, worksheet]) => [key, worksheet ? { ...worksheet, sourceFactsConfirmed: null, ...(worksheet.childIncomeSources ? { childIncomeSources: { ...worksheet.childIncomeSources, sourceFactsConfirmed: null } } : {}) } : worksheet])) } : {}),
      } } : {}),
      ...((ohioInterestChanged || stateOriginalsChanged) && ohioStateReturn ? { "state-return": {
        ...ohioStateReturn,
        ...(ohioInterestChanged ? { ohioInterestAllocation: { ...ohioInterestChanged, sourceFactsConfirmed: null } } : {}),
        ...(stateOriginalsChanged ? {
          ...(ohioStateReturn.ohioRetirementCredit && (sectionId === "income-retirement" || sectionId === "personal-info")
            ? { ohioRetirementCredit: { ...ohioStateReturn.ohioRetirementCredit, sourceFactsConfirmed: null } } : {}),
          ...(ohioStateReturn.ohioResidency ? {ohioResidency:{...ohioStateReturn.ohioResidency,sourceFactsConfirmed:null,...(ohioStateReturn.ohioResidency.businessSources?{businessSources:invalidateOhioBusiness(ohioStateReturn.ohioResidency.businessSources)}:{}),...(ohioStateReturn.ohioResidency.residentCreditSources?{residentCreditSources:invalidateOhioResidentCredit(ohioStateReturn.ohioResidency.residentCreditSources)}:{})}} : {}),
          ...(ohioStateReturn.ohioPayments ? {ohioPayments:{...ohioStateReturn.ohioPayments,sourceFactsConfirmed:null}} : {}),
          ...(ohioStateReturn.ohio2026SchoolSources?{ohio2026SchoolSources:{...ohioStateReturn.ohio2026SchoolSources,sourceFactsConfirmed:null}}:{}),
          ...(ohioStateReturn.ohio2026OrdinaryEmployment?.confirmation ? { ohio2026OrdinaryEmployment: { ...ohioStateReturn.ohio2026OrdinaryEmployment, confirmation: undefined } } : {}),
          ...(ohioStateReturn.ohio2026Retirement?.confirmation ? { ohio2026Retirement: { ...ohioStateReturn.ohio2026Retirement, confirmation: undefined } } : {}),
          ...(ohioStateReturn.ohioSchoolDistrict ? {ohioSchoolDistrict:{...ohioStateReturn.ohioSchoolDistrict,sourceFactsConfirmed:null}} : {}),
          ...(ohioStateReturn.ohioReturnHeaderSources ? {ohioReturnHeaderSources:{...ohioStateReturn.ohioReturnHeaderSources,sourceFactsConfirmed:null}} : {}),
          ...(ohioStateReturn.paMarriedOrdinarySources ? {paMarriedOrdinarySources:{...ohioStateReturn.paMarriedOrdinarySources,sourceFactsConfirmed:null}} : {}),
          ...(ohioStateReturn.ohioReciprocalWages ? {ohioReciprocalWages: clearGuidedOhio2026ReciprocalConfirmation(ohioStateReturn.ohioReciprocalWages)} : {}),
          ...(ohioStateReturn.paResidencySources ? {paResidencySources:{...ohioStateReturn.paResidencySources,sourceFactsConfirmed:null}} : {}),
          ...(ohioStateReturn.paReciprocitySources ? {paReciprocitySources:{...ohioStateReturn.paReciprocitySources,sourceFactsConfirmed:null}} : {}),
          ...(ohioStateReturn.paOrdinaryReturnFacts ? { paOrdinaryReturnFacts: { ...ohioStateReturn.paOrdinaryReturnFacts, sourceFactsConfirmed: null } } : {}),
          ...(paCompletion ? { paOrdinaryReturnCompletionSources: {
            ...paCompletion, sourceFactsConfirmed: null,
            ...(renewedPACareSources !== paCareSources ? { care: { ...paCompletion.care, careSources: renewedPACareSources } } : {}),
          } } : {}),
        } : {}),
      } } : {}),
      ...((movingSourcesChanged || iraSourcesChanged || hsaSourcesToReview || educatorSourcesChanged || studentLoanSourcesChanged || studentLoanWorksheetYearChanged || healthSourcesChanged || foreignIncomeSourcesChanged || nolSourcesChanged || currentLossSourcesChanged || codSourcesChanged || principalResidenceCodChanged || k1LossSourcesChanged || reitPtpSourceToReconfirm || form6198OwnerChanged) && nextAdjustments ? { adjustments: { ...nextAdjustments,
        ...(movingSourcesChanged ? { movingExpenses: invalidateMovingExpenses(nextMoving) } : {}),
        ...(reitPtpSourceToReconfirm ? { reitPtpLossSource: { ...reitPtpSourceToReconfirm, sourceFactsConfirmed: null } } : {}),
        ...(k1LossSourcesChanged ? { k1LossSources: invalidateK1LossSources(k1LossSourcesChanged) } : {}),
        ...(form6198OwnerChanged && form6198PartII ? { form6198PartII: { ...form6198PartII, sourceFactsConfirmed: null } } : {}),
        ...(principalResidenceCodChanged ? { codPrincipalResidenceSources: invalidateGuidedCodPrincipalResidence(nextAdjustments.codPrincipalResidenceSources!) } : {}),
        ...(codSourcesChanged ? { codNolSources: invalidateGuidedCodNol(codSourcesChanged) } : {}),
        ...(currentLossSourcesChanged ? { currentLossOrigin: invalidateCurrentLossOrigin(currentLossSourcesChanged) } : {}),
        ...(nolSourcesChanged ? { netOperatingLossSources: invalidateNetOperatingLossSources(nolSourcesChanged) } : {}),
        ...(studentLoanWorksheetYearChanged ? { studentLoanFacts: invalidateStudentLoanYearFacts(nextStudentLoanFacts) }
          : studentLoanSourcesChanged ? { studentLoanFacts: { ...studentLoanSourcesChanged, sourceFactsConfirmed: null } } : {}),
        ...(foreignIncomeSourcesChanged ? { foreignIncome: { ...foreignIncomeSourcesChanged, sourceFactsConfirmed: null } } : {}), ...(healthSourcesChanged ? { healthInsuranceFacts: invalidateHealthInsuranceSources(healthSourcesChanged) } : {}), ...(iraSourcesChanged ? { iraContributions: { ...iraSourcesChanged, sourceFactsConfirmed: null } } : {}), ...(hsaSourcesToReview ? { hsaAccounts: hsaSourcesToReview } : {}), ...(educatorSourcesChanged ? { educatorExpenseSources: educatorSourcesChanged.map(source => ({ ...source, sourceFactsConfirmed: null })) } : {}) } } : {}),
      ...((careEarnedIncomeChanged || carePriorYearSourceChanged || careSurvivingSpouseSourcesChanged || benefitSourcesChanged || educationSourcesChanged || bondSourcesChanged || premiumTaxCreditSourcesChanged || minimumTaxCreditSourcesChanged || adoptionHistoryChanged || revisedSeparateAdoption || saversCreditToReconfirm || aotcClaimantIdentityChanged || chargerOwnerChanged || educationRecaptureChanged) && nextCredits ? { credits: { ...nextCredits,
        ...(educationRecaptureChanged ? { educationRecapture: educationRecaptureToReview } : {}),
        ...(aotcClaimantIdentityChanged ? { education: { ...nextCredits.education, aotcClaimantFactsTaxYear: undefined } } : {}),
        ...(chargerOwnerChanged ? { personalEvCharger: invalidatePersonalEvChargerSource(charger) } : {}),
        ...(saversCreditToReconfirm ? { saversCredit: requireGuidedSaversReview(saversCreditToReconfirm, Boolean(saversProofChanged)) } : {}),
        ...(adoptionHistoryChanged ? { adoption: invalidateAdoptionHistories(revisedSeparateAdoption ?? adoptionHistoryChanged) }
          : revisedSeparateAdoption ? { adoption: revisedSeparateAdoption } : {}),
        ...(minimumTaxCreditSourcesChanged ? { minimumTaxCredit: { ...minimumTaxCreditSourcesChanged, sourceFactsConfirmed: null } } : {}),
        ...(careEarnedIncomeChanged || carePriorYearSourceChanged || careSurvivingSpouseSourcesChanged ? {
          dependentCare: {
            ...(careSurvivingSpouseSourcesChanged ? clearGuidedCareSurvivingSpouseChoice(nextCredits.dependentCare)
              : clearGuidedMfsPriorYearCareConfirmation(nextCredits.dependentCare)),
            sourceFactsConfirmed: null,
          },
        } : {}),
        ...(benefitSourcesChanged ? { dependentCareBenefits: { ...nextCredits.dependentCareBenefits, sourceFactsConfirmed: null, earnedIncomeWorksheetConfirmed: null, creditExpenseCoordinationConfirmed: null } } : {}),
        ...(educationSourcesChanged ? { educationDistributions: invalidateEducationPeriodSources(nextCredits.educationDistributions) } : {}),
        ...(premiumTaxCreditSourcesChanged ? { premiumTaxCredit: { ...premiumTaxCreditSourcesChanged, sourceFactsConfirmed: null, ...(premiumTaxCreditSourcesChanged.sharedPolicyAllocations ? { sharedPolicyAllocations: invalidateSharedPolicySources(premiumTaxCreditSourcesChanged.sharedPolicyAllocations, sectionId !== "credits" || marriedThirdFamilyOriginalsChanged(credits?.premiumTaxCredit, premiumTaxCreditSourcesChanged)) } : {}), ...(premiumTaxCreditSourcesChanged.marriageSources ? { marriageSources: invalidateMarriageSources(premiumTaxCreditSourcesChanged.marriageSources) } : {}) } } : {}),
        ...(bondSourcesChanged ? { savingsBondEducation: invalidateSavingsBondSources(nextCredits.savingsBondEducation) } : {}),
      } } : {}),
    },
  };
  const commercialCredits = nextState.sectionData.credits;
  const commercialVehicles = commercialCredits?.vehicles;
  const commercialOriginal = commercialVehicles?.commercialOriginal;
  const commercialLink = commercialOriginal?.scheduleCLink;
  if (commercialCredits && commercialVehicles && commercialOriginal && commercialLink?.reviewedFingerprint !== undefined
    && (commercialVehicleOriginalFactError(commercialVehicles, nextState.taxYear)
      || reviewCommercialScheduleCLink(commercialOriginal, guidedCommercialScheduleCContext(nextState)).fingerprint !== commercialLink.reviewedFingerprint)) {
    nextState.sectionData.credits = { ...commercialCredits, vehicles: clearCommercialScheduleCLink(commercialVehicles) };
  } else if (commercialCredits && commercialVehicles && commercialOriginal?.workpaper?.reviewedFingerprint !== undefined
    && (commercialVehicles.entries.length || commercialVehicleOriginalFactError(commercialVehicles, nextState.taxYear)
      || !reviewCommercialVehicleWorkpaper(commercialOriginal, guidedCommercialScheduleCContext(nextState)).packet)) {
    nextState.sectionData.credits = { ...commercialCredits, vehicles: { ...commercialVehicles, commercialOriginal: {
      ...commercialOriginal, workpaper: { records: commercialOriginal.workpaper.records },
    } } };
  }
  let nextStateReturn = nextState.sectionData["state-return"];
  if (state.taxYear === 2025 && state.segmentation.stateCode === "OH" && nextStateReturn) {
    const lastConfirmedOHScheduleAPaymentYear = retainedOhioScheduleAPaymentYear(state.taxYear, nextState, previousStateReturn);
    if (lastConfirmedOHScheduleAPaymentYear !== nextStateReturn.lastConfirmedOHScheduleAPaymentYear) {
      const { lastConfirmedOHScheduleAPaymentYear: _previousYear, ...current } = nextStateReturn;
      nextStateReturn = lastConfirmedOHScheduleAPaymentYear === undefined ? current : { ...current, lastConfirmedOHScheduleAPaymentYear };
    }
    const lastConfirmedOHSchoolScheduleAPaymentYear = retainedOhioSchoolScheduleAPaymentYear(state.taxYear, nextState, previousStateReturn);
    if (lastConfirmedOHSchoolScheduleAPaymentYear !== nextStateReturn.lastConfirmedOHSchoolScheduleAPaymentYear) {
      const { lastConfirmedOHSchoolScheduleAPaymentYear: _previousYear, ...current } = nextStateReturn;
      nextStateReturn = lastConfirmedOHSchoolScheduleAPaymentYear === undefined ? current : { ...current, lastConfirmedOHSchoolScheduleAPaymentYear };
    }
  }
  if (state.taxYear === 2025 && state.segmentation.stateCode === "PA" && nextStateReturn && !nextStateReturn.paMarriedOrdinarySources) {
    const lastConfirmedPAEstimateYear = retainedPAIndividualPaymentYear(state.taxYear, nextState, previousStateReturn);
    if (lastConfirmedPAEstimateYear !== nextStateReturn.lastConfirmedPAEstimateYear) {
      const { lastConfirmedPAEstimateYear: _previousYear, ...current } = nextStateReturn;
      nextStateReturn = lastConfirmedPAEstimateYear === undefined ? current : { ...current, lastConfirmedPAEstimateYear };
    }
  }
  if (state.taxYear === 2025 && state.segmentation.stateCode === "PA" && nextStateReturn
    && (nextStateReturn.paMarriedOrdinarySources || previousStateReturn?.paMarriedOrdinarySources || previousStateReturn?.lastConfirmedPAMarriedPaymentYear !== undefined)) {
    const lastConfirmedPAMarriedPaymentYear = retainedPAMarriedPaymentYear(state.taxYear, nextState, state);
    if (lastConfirmedPAMarriedPaymentYear !== nextStateReturn.lastConfirmedPAMarriedPaymentYear) {
      const { lastConfirmedPAMarriedPaymentYear: _previousYear, ...current } = nextStateReturn;
      nextStateReturn = lastConfirmedPAMarriedPaymentYear === undefined ? current : { ...current, lastConfirmedPAMarriedPaymentYear };
    }
  }
  if (nextStateReturn !== nextState.sectionData["state-return"]) nextState.sectionData["state-return"] = nextStateReturn;
  if (sectionId === "credits" && Boolean(credits?.saversCredit) !== Boolean(savedSaversCredit)) {
    const current = getGuidedSectionRoute(state)[state.currentSectionIndex];
    if (current) return jumpToSection(nextState, current.id);
  }
  const previousReview = state.sectionData.review;
  const currentReview = nextState.sectionData.review;
  const jointDividendSourceChanged = sectionId === "review"
    ? guidedSourceValuesChanged(previousReview?.scheduleBPartThreeByYear, currentReview?.scheduleBPartThreeByYear) ||
      previousReview?.qof2026Disclosure !== currentReview?.qof2026Disclosure
    : sourceValuesChanged;
  if (currentReview?.ordinary2026JointWageDividend && jointDividendSourceChanged) {
    nextState.sectionData.review = { ...currentReview, ordinary2026JointWageDividend: undefined };
  }
  return nextState;
}

export function getSectionData<K extends keyof SectionDataMap>(
  state: GuidedFlowState,
  sectionId: K,
): SectionDataMap[K] | undefined {
  return state.sectionData[sectionId] as SectionDataMap[K] | undefined;
}

export function jumpToSection(state: GuidedFlowState, sectionId: InterviewSectionId): GuidedFlowState {
  const sections = getGuidedSectionRoute(state);
  const index = sections.findIndex((s) => s.id === sectionId);

  if (index < 0) {
    return state;
  }

  return {
    ...state,
    currentSectionIndex: index,
  };
}

export function resumeInterviewAtSection(
  state: GuidedFlowState,
  sectionId: InterviewSectionId,
): GuidedFlowState {
  const next = jumpToSection(state, sectionId);
  return {
    ...next,
    phase: "interview",
  };
}

// ── Retirement income data ──────────────────────────────────────────────────

export interface RetirementEntryData extends RetirementSourceData {
  payer: string;
  grossDistribution: string;
  taxableAmount: string;
  federalWithheld: string;
  isIraSepSimple: boolean | null;
  distributionCode: string;
  requiresCodeConfirmation?: boolean;
  requiresIraConfirmation?: boolean;
}

export const emptyRetirementEntry: RetirementEntryData = {
  payer: "",
  grossDistribution: "",
  taxableAmount: "",
  federalWithheld: "",
  isIraSepSimple: null,
  distributionCode: "",
};

// ── Social security data ──────────────────────────────────────────────────

export interface SocialSecurityData extends SocialSecuritySourceData {
  ordinary2026ObservedThrough?: string;
  ssaOnly2026?: {
    scope?: "observed-to-date" | "complete-year";
    observedThrough?: string;
    onlySocialSecurityConfirmed?: boolean | null;
    noBenefits?: Partial<Record<"primary" | "spouse", boolean | null>>;
    original?: { documentId: string; sha256: string };
  };
  netBenefits: string;
  federalWithheld: string;
}

export const emptySocialSecurityData: SocialSecurityData = {
  netBenefits: "",
  federalWithheld: "",
};

// ── Unemployment data ──────────────────────────────────────────────────────

export interface UnemploymentData extends UnemploymentSourceData {
  compensation: string;
  federalWithheld: string;
}

export const emptyUnemploymentData: UnemploymentData = {
  compensation: "",
  federalWithheld: "",
};

// ── Rental property data ────────────────────────────────────────────────────

export type RentalPropertyType = "single_family" | "multi_family" | "vacation" | "commercial" | "land" | "other";

export const rentalPropertyTypeOptions: { value: RentalPropertyType; label: string }[] = [
  { value: "single_family", label: "Single family home" },
  { value: "multi_family", label: "Multi-family (duplex, triplex, etc.)" },
  { value: "vacation", label: "Vacation / short-term rental" },
  { value: "commercial", label: "Commercial property" },
  { value: "land", label: "Land" },
  { value: "other", label: "Other" },
];

export interface RentalPropertyEntryData extends RentalSourceData {
  description: string;
  propertyType: RentalPropertyType | "";
  rents: string;
  mortgageInterest: string;
  taxes: string;
  insurance: string;
  repairs: string;
  utilities: string;
  depreciation: string;
  otherExpenses: string;
  qbiMateriallyParticipated?: boolean | null;
}

export const emptyRentalPropertyEntry: RentalPropertyEntryData = {
  description: "",
  propertyType: "",
  rents: "",
  mortgageInterest: "",
  taxes: "",
  insurance: "",
  repairs: "",
  utilities: "",
  depreciation: "",
  otherExpenses: "",
};

// ── Section validation ─────────────────────────────────────────────────────

export type SectionValidationStatus = "complete" | "partial" | "empty";

export interface SectionValidationResult {
  status: SectionValidationStatus;
  /** Short message for skip-confirmation prompts */
  message: string;
  /** Field-level errors — keys are field names, values are error messages */
  fieldErrors: Record<string, string>;
  /** When false, the user must resolve the issue before moving forward. */
  allowSkip?: boolean;
}

const VALID_SECTION: SectionValidationResult = {
  status: "complete",
  message: "",
  fieldErrors: {},
};

const EMPTY_SECTION = (label: string, allowSkip = true): SectionValidationResult => ({
  status: "empty",
  message: `You haven't entered any ${label} yet.`,
  fieldErrors: {},
  allowSkip,
});

function hasNumericValue(value: string | undefined): boolean {
  try { return hasGuidedCurrency(value); } catch { return false; }
}

function validatePersonalInfo(data: PersonalInfoData | undefined, status: FilingStatus | null, taxYear?: number | null): SectionValidationResult {
  if (!data) return EMPTY_SECTION("personal info");

  const errors = personalFactErrors(data, status, taxYear);

  if (Object.keys(errors).length > 0) {
    const hasAnyData = data.firstName.trim() || data.lastName.trim() || data.ssn.trim() || data.addressLine1.trim();
    return {
      status: hasAnyData ? "partial" : "empty",
      message: hasAnyData
        ? "Some required personal info fields are empty."
        : "You haven't entered any personal info yet.",
      fieldErrors: errors,
    };
  }

  return VALID_SECTION;
}

function validateW2Section(data: SectionDataMap["income-w2"], filingStatus?: FilingStatus | null, returnYear?: number | null, state?: GuidedFlowState, checkedInput?: TaxYearInput | null): SectionValidationResult {
  if (!data?.entries || data.entries.length === 0) return EMPTY_SECTION("W-2 info");

  const filledEntries = data.entries.filter(isStartedW2);

  if (filledEntries.length === 0) return EMPTY_SECTION("W-2 info");

  // The bridge supplied this private input only after checking the W-2 fields, combat pay and every retained row.
  // Standalone status and a render with incomplete sources still produce the original field-specific errors.
  const checkedRows = checkedInput?.w2s.some(entry => entry.stateLocalSources !== undefined);
  const errors = checkedRows ? {} : { ...w2FactErrors(data.entries, filingStatus, returnYear), ...combatPayElectionErrors(data.entries, data.combatPayElection, filingStatus) };

  const pendingSuggestionConfirmations = filledEntries.flatMap((entry, index) =>
    Object.entries(entry.aiSuggestedFields ?? {}).flatMap(([field, suggestion]) =>
      suggestion?.status === "pending-confirmation"
        ? [{
          key: `w2-${index}-${field}`,
          message: `W-2 #${index + 1}: confirm ${getW2SuggestedFieldLabel(field as W2SuggestedField)}`,
        }]
        : []
    )
  );
  const pendingSuggestions = filledEntries.flatMap((entry) =>
    Object.values(entry.aiSuggestedFields ?? {}).filter(
      (suggestion): suggestion is GuidedSuggestedFieldState => suggestion?.status === "pending-confirmation"
    )
  );

  if (pendingSuggestionConfirmations.length > 0) {
    const containsFixtureSuggestions = pendingSuggestions.some((suggestion) =>
      isOfficialFixtureSourceType(suggestion.sourceType)
      || suggestion.sourceLabel.toLowerCase().includes("official info-copy pdf")
    );

    return {
      status: "partial",
      message: `Confirm the highlighted ${formatPendingW2SuggestionValueLabel(pendingSuggestions, pendingSuggestionConfirmations.length)} before continuing.`,
      allowSkip: !containsFixtureSuggestions,
      fieldErrors: { ...errors, ...Object.fromEntries(pendingSuggestionConfirmations.map(({ key, message }) => [key, message])) },
    };
  }

  if (Object.keys(errors).length > 0) return { status: "partial", message: "Complete the actual W-2 identity, payroll and state facts.", fieldErrors: errors };

  if (!checkedRows && state && data.entries.some(entry => entry.stateLocalSources !== undefined)) {
    const context = buildGuidedW2SourceContext(state);
    try {
      if (!context) throw new Error("Complete the current taxpayer and original W-2 before confirming its rows.");
      context.w2s.forEach((entry, index) => { if (entry.stateLocalSources !== undefined) assertW2StateLocalSources(context, index, entry.stateLocalSources); });
    } catch (error) { return { status: "partial", message: "Review the actual W-2 rows after the last edit.", fieldErrors: { "w2-actual-sources": error instanceof Error ? error.message : "Actual source review is required." } }; }
  }
  return VALID_SECTION;
}

function validateSelfEmploymentSection(
  data: SelfEmploymentSectionData | undefined,
  filingStatus?: FilingStatus | null,
  w2s?: W2EntryData[],
  stateData?: StateReturnData,
  returnYear?: number | null,
  flow?: GuidedFlowState,
): SectionValidationResult {
  if (!hasBusinessSourceData(data)) return EMPTY_SECTION("self-employment info");
  const errors = businessFactErrors(data, filingStatus, w2s, stateData, returnYear, flow);
  return Object.keys(errors).length ? { status: "partial", message: "Complete the actual business ownership, source income and qualified expenses.", fieldErrors: errors, allowSkip: true } : VALID_SECTION;
}

function validateInvestmentSection(
  data: InvestmentData | undefined,
  filingStatus?: FilingStatus | null,
  taxYear?: number | null,
  stateData?: StateReturnData,
  stateCode?: string | null,
  personal?: PersonalInfoData,
  qofNotApplicable = false,
): SectionValidationResult {
  if (!data || (!investmentRowsStarted(data) && !data.childElections?.length && !data.scheduleDSources && !data.qofDispositionFacts && !data.section1202Sources)) return EMPTY_SECTION("investment info");
  const errors = investmentFactErrors(data, filingStatus, taxYear, stateData, stateCode, personal, qofNotApplicable);
  if (Object.keys(errors).length) return { status: "partial", message: "Complete the actual investment source amounts, ownership and classifications.", fieldErrors: errors, allowSkip: true };
  return VALID_SECTION;
}

function validateRentalSection(data: { entries: RentalPropertyEntryData[] } | undefined, filingStatus?: FilingStatus | null, taxYear?: number | null, stateCode?: string | null, personal?: PersonalInfoData): SectionValidationResult {
  if (!data?.entries.some(isStartedRental)) return EMPTY_SECTION("rental property info");
  const errors = rentalFactErrors(data.entries, filingStatus, taxYear, stateCode, personal);
  return Object.keys(errors).length ? { status: "partial", message: "Complete the actual rental ownership, use and expense facts.", fieldErrors: errors, allowSkip: true } : VALID_SECTION;
}

/** Source navigation only. The complete composer separately guards unsupported methods. */
function guidedPAOrdinaryReturnSourceErrors(state: GuidedFlowState): Record<string, string> {
  if (state.segmentation.stateCode !== "PA") return {};
  const data = state.sectionData["state-return"], current = buildGuidedPAOrdinarySourceInput(state);
  const errors: Record<string, string> = {};
  if(data?.paMarriedOrdinarySources||state.segmentation.filingStatus==='mfj'){
    try {
      if (!data?.paMarriedOrdinarySources || !current) throw Error('Complete actual current federal and married PA household sources.');
      if (supportsGuidedPA2026MarriedWageDraft(current, data.paMarriedOrdinarySources)) {
        reviewGuidedPA2026MarriedWageDraft(current, data);
      } else {
        assertMarriedPASavedLedger(data);
        buildGuidedPAMarriedOrdinarySources(current, data.paMarriedOrdinarySources);
      }
    } catch (error) {
      errors.paMarriedOrdinarySources = error instanceof Error ? error.message : 'Reconcile actual married PA household sources.';
    }
    return errors;
  }
  if (!current) errors.paResidencySources = "Complete and confirm the actual current federal and Pennsylvania residency sources.";
  let ordinaryFacts: PAOrdinaryReturnFacts | undefined;
  if (!data?.paOrdinaryReturnFacts) errors.paOrdinaryReturnFacts = "Complete and confirm the actual Pennsylvania return records.";
  else if (current) {
    try {
      const replayed = buildGuidedPAOrdinaryReturnFacts(current, data.paOrdinaryReturnFacts);
      assertGuidedPAPaperName(current,replayed,state.sectionData['personal-info']);
      ordinaryFacts = replayed;
    }
    catch (error) { errors.paOrdinaryReturnFacts = error instanceof Error ? error.message : "Reconcile the actual Pennsylvania return records."; }
  }
  if (!data?.paOrdinaryReturnCompletionSources) errors.paOrdinaryReturnCompletionSources = "Complete and confirm the actual Pennsylvania completion records.";
  else if (current) {
    try { buildGuidedPAOrdinaryReturnCompletionSources(current, data.paOrdinaryReturnCompletionSources, data.paOrdinaryReturnFacts); }
    catch (error) { errors.paOrdinaryReturnCompletionSources = error instanceof Error ? error.message : "Reconcile the actual Pennsylvania completion records."; }
  }
  if (state.taxYear === 2025 && ordinaryFacts && data?.stateEstimatedPayments.length) {
    try {
      assertSavedStateEstimatesMatchReceipts(data.stateEstimatedPayments, ordinaryFacts.payments.rows.map(row => row.original));
    } catch (error) {
      errors.stateEstimatedPayments = error instanceof Error ? error.message : "Reconcile saved Pennsylvania estimated payments.";
    }
  }
  return errors;
}

const ohioReturnHeaderConfirmationRequired = "Complete and explicitly confirm the actual residential, Finder and county originals.";

/** Mandatory actual OH source replay, independent of state return calculation. */
function guidedOhioActualSourceErrors(state: GuidedFlowState, savedEstimatesValid: boolean,
  currentInput?: TaxYearInput | null, documents?: readonly WorkspaceDocumentRecord[]): Record<string, string> {
  if (state.segmentation.stateCode !== "OH") return {};
  const data = state.sectionData["state-return"], errors: Record<string, string> = {};
  if (!data?.ohioResidency) errors.ohioResidency = "Complete and explicitly confirm the actual Ohio residency records.";
  if (!data?.ohioPayments) errors.ohioPayments = "Complete and explicitly confirm the actual Ohio payment records.";
  try {
    let input = currentInput;
    if (!input) {
      const raw = buildTaxInputFromGuidedData(state);
      const parsed = raw ? TaxYearInputSchema.safeParse(raw) : undefined;
      if (!parsed?.success) throw new Error("Complete the actual current federal owner, year and source originals before confirming Ohio sources.");
      input = parsed.data;
    }
    let residency: ReturnType<typeof buildGuidedOhioResidencyFacts> | undefined;
    let payments: ReturnType<typeof buildGuidedOhioPaymentFacts> | undefined;
    try { buildGuidedOhioRetirementIncome(input, data?.ohioRetirementCredit); }
    catch (error) { errors.ohioRetirementCredit = error instanceof Error ? error.message : "Reconcile the actual Ohio retirement payment circumstances."; }
    try { residency = buildGuidedOhioResidencyFacts(data?.ohioResidency, input); }
    catch (error) { errors.ohioResidency = error instanceof Error ? error.message : "Reconcile the actual Ohio residency sources."; }
    try { payments = buildGuidedOhioPaymentFacts(data?.ohioPayments, input); }
    catch (error) { errors.ohioPayments = error instanceof Error ? error.message : "Reconcile the actual Ohio payment sources."; }
    if (state.taxYear === 2026 && data?.ohio2026OrdinaryEmployment) {
      try { buildGuidedOhio2026OrdinaryEmployment(input, data); }
      catch (error) { errors.ohio2026OrdinaryEmployment = error instanceof Error ? error.message : "Reconcile the actual Ohio employment originals."; }
    }
    const savedEstimates = data?.stateEstimatedPayments;
    if (payments && savedEstimates?.length && savedEstimatesValid) {
      try { assertSavedStateEstimatesMatchReceipts(savedEstimates, payments.paymentRows, state.taxYear === 2025 ? state.taxYear : undefined); }
      catch (error) { errors.stateEstimatedPayments = error instanceof Error ? error.message : "Reconcile saved Ohio estimated payments."; }
    }
    if(data?.ohioResidency?.residentCreditSources){
      try {
        buildGuidedOhioResidentCreditSources(
          input,
          data.ohioResidency.residentCreditSources,
          residency ?? buildGuidedOhioResidencyFacts(data.ohioResidency, input),
          payments ?? buildGuidedOhioPaymentFacts(data.ohioPayments, input),
        );
      }
      catch(error){errors.ohioResidentCredit=error instanceof Error?error.message:'Complete and explicitly confirm the actual Virginia return and completed account sources.';}
    }
    const schoolDraft = data?.ohioSchoolDistrict;
    let schoolValidatedWithHeader = false;
    if (data?.ohioReturnHeaderSources) {
      try {
        buildGuidedOhioReturnHeaderSources(input, data.ohioReturnHeaderSources, data.ohioResidency, data.ohioPayments, schoolDraft);
        schoolValidatedWithHeader = schoolDraft !== undefined;
      } catch (error) {
        errors.ohioReturnHeader = error instanceof Error ? error.message : ohioReturnHeaderConfirmationRequired;
      }
    }
    if(data?.ohioReciprocalWages){
      try{
        if (input.taxpayer.taxYear !== 2026) buildGuidedOhioReciprocalWages(input,data.ohioReciprocalWages,data.ohioResidency,data.ohioPayments);
        else validateGuidedOhio2026ReciprocalSourceFacts(input, data, documents);
      }
      catch(error){errors.ohioReciprocalWages=error instanceof Error?error.message:'Complete and explicitly confirm the actual reciprocal wage originals.';}
    }
    if (!schoolValidatedWithHeader && (data?.ohioResidency?.schoolDistrictStatus === 'actual_district_sources_required' || schoolDraft)) {
      try{buildGuidedOhioSchoolDistrictFacts(input,schoolDraft,data?.ohioResidency,data?.ohioPayments);}
      catch(error){errors.ohioSchoolDistrict=error instanceof Error?error.message:'Complete and explicitly confirm the actual school district records.';}
    }
  } catch (error) { errors["ohio-current-originals"] = error instanceof Error ? error.message : "Complete actual federal originals before confirming Ohio sources."; }
  return errors;
}

function validateRequiredFacts(errors: Record<string, string>): SectionValidationResult {
  return Object.keys(errors).length ? {
    status: "partial", message: Object.values(errors)[0], fieldErrors: errors, allowSkip: false,
  } : VALID_SECTION;
}

function validateRetirementSection(data: SectionDataMap["income-retirement"], filingStatus?: FilingStatus | null, taxYear?: number | null, stateData?: StateReturnData, basisContext?: GuidedIraBasisContext, credits?: CreditsData): SectionValidationResult {
  if (!data?.entries?.length && !data?.basisSources) return EMPTY_SECTION("retirement info");
  return validateRequiredFacts(retirementFactErrors(data?.entries, true, filingStatus, taxYear, stateData, basisContext, credits));
}

function validateSocialSecuritySection(data: SocialSecurityData | undefined, state: GuidedFlowState): SectionValidationResult {
  if (!socialSecurityEntries(data).some(isStartedSocialSecurity)) return EMPTY_SECTION("Social Security info");
  return validateRequiredFacts(socialSecurityFactErrors(data, guidedSocialSecurityFactContext(state)));
}

function validateUnemploymentSection(data: UnemploymentData | undefined, state: GuidedFlowState): SectionValidationResult {
  if (!data?.cashFarm && !unemploymentEntries(data).some(isStartedUnemployment)) return EMPTY_SECTION("government payment info");
  return validateRequiredFacts({...unemploymentFactErrors(data, state.segmentation.filingStatus, state.taxYear, state.sectionData["personal-info"], state.sectionData["state-return"], state.sectionData.deductions, state.segmentation.stateCode, state.sectionData["income-social-security"]), ...guidedRefundRecoveryDraftErrors(state)});
}

function validateDeductionsSection(data: DeductionData | undefined, taxYear?: number | null, sourceErrors: Record<string, string> = {}, filingStatus?: FilingStatus | null, spouse?: unknown, personal?: PersonalInfoData): SectionValidationResult {
  if (!data && !Object.keys(sourceErrors).length) return EMPTY_SECTION("deductions info");
  return validateRequiredFacts({
    ...deductionAmountYearErrors(data, taxYear),
    ...deductionFactErrors(data, taxYear, filingStatus, spouse, taxYear === 2026 ? currentLocalCivilDate() : undefined),
    ...guidedMedicalMileageErrors(data, taxYear, filingStatus, spouse, personal),
    ...guidedMedicalReceiptErrors(data, taxYear, filingStatus, spouse),
    ...sourceErrors,
  });
}

function validateAdjustmentsSection(data: AdjustmentData | undefined, filingStatus?: FilingStatus | null, taxYear?: number | null, education: StudentLoanEducationSources = [], personal?: PersonalInfoData): SectionValidationResult {
  if (!data) return EMPTY_SECTION("adjustments info", true);
  const errors = adjustmentFactErrors(data, filingStatus, taxYear, education, personal);
  if (Object.keys(errors).length) return validateRequiredFacts(errors);
  if (data.movingExpenses || data.movingExpensesNotApplicable === true || data.iraContributions || data.hsaAccounts?.length || data.educatorExpenseSources?.length || data.studentLoanFacts || data.healthInsuranceFacts || data.foreignIncome || data.netOperatingLossSources || data.currentLossOrigin || data.codNolSources || data.codPrincipalResidenceSources || data.k1LossSources || data.form6198PartII || data.reitPtpLossSource) return VALID_SECTION;
  const hasAny = Object.values(data).some((v) => typeof v === "string" && hasNumericValue(v));
  if (!hasAny) return EMPTY_SECTION("adjustments info", true);
  return VALID_SECTION;
}

function validatePaymentsSection(data: PaymentData | undefined, taxYear: number | null | undefined, filingStatus: FilingStatus | null): SectionValidationResult {
  if (!data) return EMPTY_SECTION("payments info", true);
  const errors = { ...allPaymentFactErrors(data, taxYear, filingStatus), ...estimatedTaxFactErrors(data, taxYear, filingStatus) };
  if (Object.keys(errors).length) return validateRequiredFacts(errors);
  if (!data.estimatedTaxFacts && !data.estimatedPayments?.length && !data.extensionPayments?.length && !data.priorYearAppliedCredits?.length && !hasNumericValue(data.otherPayments)) return EMPTY_SECTION("payments info", true);
  return VALID_SECTION;
}

/**
 * Validate the current section data, returning status and any field errors.
 * Pure function — no side effects.
 */
export function validateSection(state: GuidedFlowState, sectionId: InterviewSectionId): SectionValidationResult {
  return validateSectionUsing(state, sectionId);
}

// Constructed and consumed only inside evaluateGuidedRenderState below. Public
// validation never accepts a projection supplied by its caller.
interface CurrentRenderProjection {
  stateSourcesValidated: boolean;
  ohioReturnHeaderPending: boolean;
  currentInput: TaxYearInput | null;
}
function validateSectionUsing(state: GuidedFlowState, sectionId: InterviewSectionId,
  projection?: CurrentRenderProjection, documents?: readonly WorkspaceDocumentRecord[]): SectionValidationResult {
  switch (sectionId) {
    case "personal-info":
      return validatePersonalInfo(getSectionData(state, "personal-info"), state.segmentation.filingStatus, state.taxYear);
    case "income-w2":
      return validateW2Section(getSectionData(state, "income-w2"), state.segmentation.filingStatus, state.taxYear, state, projection?.currentInput);
    case "income-self-employment":
      return validateSelfEmploymentSection(getSectionData(state, "income-self-employment"), state.segmentation.filingStatus, getSectionData(state, "income-w2")?.entries, getSectionData(state, "state-return"), state.taxYear, state);
    case "income-investments": {
      const discovery = guidedQofDiscovery(state);
      if (discovery.detailIssue) return validateRequiredFacts({ qofDisposition: discovery.detailIssue });
      return validateInvestmentSection(getSectionData(state, "income-investments"), state.segmentation.filingStatus, state.taxYear, getSectionData(state, "state-return"), state.segmentation.stateCode, getSectionData(state, "personal-info"), discovery.answer === false);
    }
    case "income-royalties":
      return validateRequiredFacts(royaltySourceFactErrors(state, true));
    case "income-rental":
      return validateRentalSection(getSectionData(state, "income-rental"), state.segmentation.filingStatus, state.taxYear, state.segmentation.stateCode, state.sectionData["personal-info"]);
    case "income-retirement":
      return validateRetirementSection(getSectionData(state, "income-retirement"), state.segmentation.filingStatus, state.taxYear, getSectionData(state, "state-return"), { data: state.sectionData["income-retirement"]?.basisSources, personal: state.sectionData["personal-info"], adjustments: state.sectionData.adjustments }, state.sectionData.credits);
    case "income-social-security":
      return validateSocialSecuritySection(getSectionData(state, "income-social-security"), state);
    case "income-unemployment":
      return validateUnemploymentSection(getSectionData(state, "income-unemployment"), state);
    case "additional-deductions":
      return getSectionData(state, "additional-deductions") ? validateRequiredFacts({ ...tipIncomeFactErrors(state), ...schedule1AFactErrors(state), ...form8919ReasonAFactErrors(state) }) : EMPTY_SECTION("additional deduction sources");
    case "deductions": {
      // This later section owns the regular charitable history. Navigation from
      // Adjustments must not confirm it, while completion here binds both originals.
      const charitableNolErrors = state.sectionData.adjustments?.netOperatingLossSources?.alternativeTax?.charitableCarryoverHistory?.alternativeCarryoverSources
        ? netOperatingLossFactErrors(state.sectionData.adjustments.netOperatingLossSources, state.taxYear, state.segmentation.filingStatus, state.sectionData["personal-info"], false, state.sectionData.deductions, state.sectionData.adjustments.k1LossSources, state.sectionData.adjustments.codNolSources?.attributeSources) : {};
      return validateDeductionsSection(getSectionData(state, "deductions"), state.taxYear, { ...charitableNolErrors, ...nonitemizedElectionFactErrors(state), ...nonW2TaxAllocationErrors(state), ...investmentInterestFactErrors(state.sectionData.deductions, state.sectionData["income-investments"]?.childElections, state.taxYear), ...charitableCarryoverFactErrors(state.sectionData.deductions?.charitableCarryoverSources, state.taxYear, state.segmentation.filingStatus, state.sectionData["personal-info"]), ...k1CharitableSourceFactErrors(state), ...cryptoDonationFactErrors(state.sectionData.deductions?.cryptoDonations, state.taxYear) }, state.segmentation.filingStatus, state.sectionData["personal-info"]?.spouse, state.sectionData["personal-info"]);
    }
    case "adjustments": {
      const errors = { ...foreignIncomeFactErrors(state), ...healthInsuranceSourceErrors(state), ...hsaFactErrors(getSectionData(state, "adjustments")?.hsaAccounts, state.segmentation.filingStatus, state.taxYear, getSectionData(state, "income-w2")?.entries ?? [], getSectionData(state, "personal-info"), state.segmentation.lifeEvents.includes("hsa-contributions")), ...educatorFactErrors(getSectionData(state, "adjustments"), state.segmentation.filingStatus, state.taxYear, state.segmentation.lifeEvents.includes("educator-expenses")) };
      Object.assign(errors, currentLossOriginNavigationFactErrors(state));
      Object.assign(errors, movingExpenseFactErrors(state));
      Object.assign(errors, codNolNavigationFactErrors(state));
      Object.assign(errors, codPrincipalResidenceNavigationFactErrors(state));
      Object.assign(errors, k1LossSourceFactErrors(state));
      Object.assign(errors, guidedForm6198PartIIFactErrors(state));
      Object.assign(errors, reitPtpLossSourceFactErrors(state));
      Object.assign(errors, netOperatingLossNavigationFactErrors(state.sectionData.adjustments?.netOperatingLossSources, state.taxYear, state.segmentation.filingStatus, state.sectionData["personal-info"], state.segmentation.lifeEvents.includes("net-operating-loss"), state.sectionData.deductions, state.sectionData.adjustments?.k1LossSources, state.sectionData.adjustments?.codNolSources?.attributeSources));
      let loanEducation: StudentLoanEducationSources = [];
      try {
        if (state.sectionData.adjustments?.studentLoanFacts || state.sectionData.credits?.educationDistributions?.expenses?.some(expense => expense.category === "student_loan")) loanEducation = studentLoanEducationSources(state.sectionData.credits, state.segmentation.filingStatus, state.taxYear, state.sectionData["personal-info"], state.sectionData.adjustments?.studentLoanFacts, guidedEducationDistributionContext(state));
      } catch (error) { errors.studentLoanSources = error instanceof Error ? error.message : "Reconcile the actual education sources linked to student-loan interest."; }
      Object.assign(errors, studentLoanFactErrors(state.sectionData.adjustments, state.segmentation.filingStatus, state.taxYear, loanEducation, state.segmentation.lifeEvents.includes("student-loans")));
      return Object.keys(errors).length ? validateRequiredFacts(errors) : validateAdjustmentsSection(getSectionData(state, "adjustments"), state.segmentation.filingStatus, state.taxYear, loanEducation, getSectionData(state, "personal-info"));
    }
    case "credits": {
      const credits = getSectionData(state, "credits");
      const personal = getSectionData(state, "personal-info");
      const chargingPortError = credits?.personalEvCharger && personalEvChargerFactError(credits.personalEvCharger, state.taxYear, state.segmentation.filingStatus);
      const educationErrors = educationFactErrors(credits, state.taxYear, state.segmentation.filingStatus, personal);
      if (requiresLlcYearReview(state)) educationErrors.llcYearReview = "Review the Lifetime Learning Credit records for the selected tax year.";
      let distributionErrors: Record<string, string> = {};
      try {
        const actualEducation = Object.keys(educationErrors).length ? undefined : buildActualEducationInput(credits, state.taxYear, state.segmentation.filingStatus, personal);
        distributionErrors = educationDistributionFactErrors(credits?.educationDistributions, state.taxYear, state.segmentation.filingStatus, actualEducation, guidedEducationDistributionContext(state));
      } catch {
        distributionErrors.educationDistributions = "Complete the actual education credit facts before confirming distribution allocations.";
      }
      const sources = guidedCareBenefitSources(getSectionData(state, "income-w2")?.entries, getSectionData(state, "income-self-employment")?.businessFacts, getSectionData(state, "income-self-employment")?.expenses);
      return validateRequiredFacts({
        ...(chargingPortError ? { personalEvCharger: chargingPortError } : {}),
        ...educationErrors,
        ...educationRecaptureFactErrors(credits?.educationRecapture, state.taxYear, state.segmentation.filingStatus, personal?.ssn),
        ...distributionErrors,
        ...educatorBondFactErrors(state),
        ...premiumTaxCreditFactErrors(state),
        ...minimumTaxCreditFactErrors(credits?.minimumTaxCredit, state.taxYear, state.segmentation.filingStatus, personal),
        ...(credits?.saversCredit ? guidedSaversCreditFactErrors(credits.saversCredit, guidedSaversCreditContext(state)) : {}),
        ...savingsBondFactErrors(credits?.savingsBondEducation, state.taxYear, state.segmentation.filingStatus, getSectionData(state, "income-investments")?.interestEntries, personal),
        ...careBenefitsFactErrors(credits?.dependentCareBenefits, state.taxYear, state.segmentation.filingStatus, sources, personal?.dependents),
        ...careFactErrors(credits?.dependentCare, state.segmentation.filingStatus,
          { data: credits?.dependentCareBenefits, year: state.taxYear, sources, personal }, personal?.dependents),
        ...energyFactErrors(credits?.energy, state.taxYear, state.segmentation.filingStatus),
        ...vehicleFactErrors(credits?.vehicles, state.taxYear, state.segmentation.filingStatus, guidedCommercialScheduleCContext(state)),
        ...adoptionFactErrors(credits?.adoption, state.taxYear, state.segmentation.filingStatus, personal, getSectionData(state, "income-w2")?.entries),
      });
    }
    case "other-taxes":
      return validateRequiredFacts({ ...householdFactErrors(getSectionData(state, "other-taxes"), state.taxYear),
        ...guidedNiitFactErrors(getSectionData(state, "other-taxes")?.niitSources, getSectionData(state, "income-retirement")?.entries, state.taxYear, state.segmentation.filingStatus),
        ...guidedForeignTaxFactErrors(getSectionData(state, "other-taxes")?.foreignTaxElection, getSectionData(state, "income-investments"), state.taxYear, state.segmentation.filingStatus, foreignCreditKnownFacts(state), state) });
    case "payments":
      return validatePaymentsSection(getSectionData(state, "payments"), state.taxYear, state.segmentation.filingStatus);
    case "review":
      return VALID_SECTION; // Review is always valid
    case "state-return": {
      const data = getSectionData(state, "state-return");
      if (state.segmentation.stateCode === "OH" && hasGuidedSingleSeniorRetiree(state) &&
        (data?.ohioSeniorRetireeDistrict || state.federalOrdinaryPaperDraft?.seniorRetiree?.confirmation)) {
        return validateRequiredFacts({ ...zeroIncomeMiscSourceFactErrors(state), ...ohioSeniorRetireeSettlementNavigationErrors(state) });
      }
      const { errors: paymentErrors, savedEstimatesValid } = validateStatePaymentFacts(
        data, state.taxYear, state.segmentation.stateCode,
      );
      const needsOhioEmploymentReview = state.taxYear === 2026 && data?.ohio2026OrdinaryEmployment !== undefined;
      return validateRequiredFacts({
        ...zeroIncomeMiscSourceFactErrors(state),
        ...(projection?.stateSourcesValidated && state.segmentation.stateCode === "PA" ? {} : guidedPAOrdinaryReturnSourceErrors(state)),
        ...(projection?.ohioReturnHeaderPending ? { ohioReturnHeader: ohioReturnHeaderConfirmationRequired }
          : projection?.stateSourcesValidated && state.segmentation.stateCode === "OH" && !needsOhioEmploymentReview ? {}
          : guidedOhioActualSourceErrors(state, savedEstimatesValid, projection?.currentInput, documents)),
        ...paymentErrors,
        ...guidedOhioInterestFactErrors(state),
      });
    }
    case "final-review":
      return VALID_SECTION; // Final review is always available
    default:
      return VALID_SECTION;
  }
}

export function getVisitedSectionStatus(state: GuidedFlowState, sectionId: InterviewSectionId): VisitedSectionStatus {
  return getVisitedSectionStatusUsing(state, sectionId, () => validateSection(state, sectionId));
}
function getVisitedSectionStatusUsing(state: GuidedFlowState, sectionId: InterviewSectionId, validate: () => SectionValidationResult): VisitedSectionStatus {
  if (!state.completedSections.includes(sectionId)) {
    return "not-started";
  }

  const result = validate();
  if (result.status === "complete") {
    return "complete";
  }

  if (result.status === "empty") {
    if (SKIPPED_WHEN_EMPTY_SECTIONS.has(sectionId)) {
      const route = getGuidedSectionRoute(state);
      const sectionIndex = route.findIndex((section) => section.id === sectionId);
      const movedPastSection = state.phase === "complete" || state.currentSectionIndex > sectionIndex;

      return movedPastSection ? "skipped" : "complete";
    }

    return "complete";
  }

  return result.status === "partial" ? "needs-review" : "skipped";
}

export function summarizeFlowCompletion(state: GuidedFlowState): FlowCompletionSummary {
  const sections = getGuidedSectionRoute(state);

  return sections.reduce<FlowCompletionSummary>((summary, section) => {
    const status = getVisitedSectionStatus(state, section.id);

    if (status === "complete") {
      summary.completedSections += 1;
    } else if (status === "skipped") {
      summary.skippedSections += 1;
    } else if (status === "needs-review") {
      summary.needsReviewSections += 1;
    }

    return summary;
  }, {
    totalSections: sections.length,
    completedSections: 0,
    skippedSections: 0,
    needsReviewSections: 0,
    sections,
  });
}

export function collectGuidedReviewIssues(state: GuidedFlowState): GuidedReviewIssue[] {
  const sections = getGuidedSectionRoute(state);

  const issues = sections.flatMap<GuidedReviewIssue>((section) => {
    const status = getVisitedSectionStatus(state, section.id);

    if (status !== "skipped" && status !== "needs-review") {
      return [];
    }

    const validation = validateSection(state, section.id);
    return [{
      sectionId: section.id,
      sectionLabel: section.label,
      status,
      message: validation.message || (status === "needs-review"
        ? `${section.label} still needs review.`
        : `${section.label} was skipped.`),
      actionLabel: status === "needs-review"
        ? `Review ${section.label}`
        : `Finish ${section.label}`,
    }];
  });
  const scheduleBPartThree = buildGuidedScheduleBPartThree(state);
  const missingAnswer = scheduleBPartThree && scheduleBPartThreeMissingAnswer(scheduleBPartThree);
  if (missingAnswer) {
    issues.push({
      sectionId: "review",
      sectionLabel: "Schedule B Part III",
      status: "needs-review",
      message: missingAnswer,
      actionLabel: "Review foreign accounts and trusts",
    });
  }
  const discovery = guidedQofDiscovery(state);
  if (state.taxYear === 2026 || discovery.worksheetIssue) {
    const message = discovery.detailIssue ?? (discovery.answer === null
      ? "Answer the Qualified Opportunity Fund question in Personal information."
      : discovery.needsDetails ? qofDispositionFactErrors(state.sectionData["income-investments"]?.qofDispositionFacts, 2026).qofDisposition : undefined);
    if (message) {
      issues.push({
        sectionId: discovery.worksheetIssue || discovery.answer === true ? "income-investments" : "personal-info",
        sectionLabel: "Qualified Opportunity Fund investments",
        status: "needs-review",
        message,
        actionLabel: discovery.worksheetIssue ? "Correct or remove the QOF worksheet" : "Review Qualified Opportunity Fund investments",
      });
    }
  }
  return issues;
}

/**
 * Check whether the user should see a skip-confirmation prompt before advancing.
 * Returns null if no prompt needed, otherwise the validation result.
 */
export function shouldPromptBeforeAdvance(
  state: GuidedFlowState,
  documents?: readonly WorkspaceDocumentRecord[],
): SectionValidationResult | null {
  const sections = getGuidedSectionRoute(state);
  const currentSection = sections[state.currentSectionIndex];
  if (!currentSection) return null;

  const result = validateSectionUsing(state, currentSection.id, undefined, documents);
  if (result.status === "complete") return null;

  return result;
}

// ── Segmentation step tracking ─────────────────────────────────────────────

export type SegmentationStep = "filing-status" | "income-types" | "life-events" | "state-residence";

export const segmentationSteps: { id: SegmentationStep; label: string }[] = [
  { id: "filing-status", label: "Filing Status" },
  { id: "income-types", label: "Income Types" },
  { id: "life-events", label: "Life Events" },
  { id: "state-residence", label: "State of Residence" },
];

export function getNextSegmentationStep(answers: SegmentationAnswers): SegmentationStep | null {
  if (answers.filingStatus === null) return "filing-status";
  // Income types and life events can be empty (user selected nothing), so we
  // track explicitly whether each step has been "visited" via a separate flag.
  // For the initial build, we walk through all four steps linearly.
  return null;
}

// ── Flow state persistence ─────────────────────────────────────────────────

export const LEGACY_GUIDED_FLOW_STORAGE_KEY = "tax-engine.guided-flow-state.v1";

export type GuidedFlowStorageTarget = string | { storageKey: string };

export function getGuidedFlowStorageKey(target: GuidedFlowStorageTarget): string {
  return typeof target === "string" ? `${LEGACY_GUIDED_FLOW_STORAGE_KEY}:${target}` : target.storageKey;
}

function clearLegacyGuidedFlowState(storage: Storage): void {
  try {
    storage.removeItem(LEGACY_GUIDED_FLOW_STORAGE_KEY);
  } catch {
    // Silently ignore
  }
}

export function saveGuidedFlowState(storage: Storage, target: GuidedFlowStorageTarget, state: GuidedFlowState): boolean {
  try {
    storage.setItem(getGuidedFlowStorageKey(target), JSON.stringify(state));
    if (typeof target === "string") clearLegacyGuidedFlowState(storage);
    return true;
  } catch {
    return false;
  }
}

export function loadGuidedFlowState(storage: Storage, target: GuidedFlowStorageTarget): GuidedFlowState | null {
  try {
    return parseGuidedFlowState(storage.getItem(getGuidedFlowStorageKey(target)));
  } catch {
    return null;
  }
}

export function parseGuidedFlowState(raw: string | null): GuidedFlowState | null {
  try {
    if (!raw) return null;

    const parsed = JSON.parse(raw) as GuidedFlowState;

    // Basic shape validation
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      !["segmentation", "interview", "complete"].includes(parsed.phase) ||
      typeof parsed.segmentation !== "object" ||
      typeof parsed.currentSectionIndex !== "number" ||
      !Array.isArray(parsed.completedSections) ||
      typeof parsed.sectionData !== "object"
    ) {
      return null;
    }

    const sectionData = withDefaultSectionData(parsed.sectionData as SectionDataMap);
    if (sectionData["income-retirement"]) {
      const personal = sectionData["personal-info"];
      sectionData["income-retirement"] = {
        ...sectionData["income-retirement"],
        entries: sectionData["income-retirement"].entries.map(entry => {
          const reviewed = replayGuidedQcdOwnerReview({
            ...entry, requiresIraConfirmation: entry.requiresIraConfirmation || (entry.isIraSepSimple === false && entry.sourceTaxYear === undefined && entry.sourceFactsConfirmed === undefined),
          }, personal);
          return updateGuidedBeneficiaryRothRolloverReview(reviewed, personal);
        }),
      };
    }
    const preV2Facts = parsed.factsVersion !== 2 && parsed.factsVersion !== LLC_YEAR_FACTS_VERSION;
    if (preV2Facts) {
      if (sectionData["income-retirement"]) {
        sectionData["income-retirement"] = { ...sectionData["income-retirement"], entries: sectionData["income-retirement"].entries.map((entry) => ({ ...entry, requiresCodeConfirmation: entry.distributionCode === "7" || entry.requiresCodeConfirmation })) };
      }
    }
    const vehicles = sectionData.credits?.vehicles;
    const original = vehicles?.commercialOriginal;
    if (sectionData.credits && vehicles && original?.workpaper !== undefined) {
      sectionData.credits = {
        ...sectionData.credits,
        vehicles: { ...vehicles, commercialOriginal: {
          ...original,
          workpaper: reopenCommercialVehicleWorkpaper(original.workpaper),
        } },
      };
    }
    const credits = sectionData.credits;
    const llcNeedsYearReview = requiresLlcYearReview(parsed);
    if (credits?.education) {
      const { education } = credits;
      const students = education.aocStudents.length ? education.aocStudents.map(student => {
        const legacyDefault = preV2Facts && student.priorYearsClaimed === "0";
        if (legacyDefault) return requireAotcSourceReview(student);
        return student.requiresPriorYearsConfirmation && student.sourceFactsConfirmed === undefined
          ? { ...student, sourceFactsConfirmed: null } : student;
      }) : education.aocStudents;
      if (llcNeedsYearReview || students !== education.aocStudents) {
        sectionData.credits = { ...credits, education: {
          ...(llcNeedsYearReview ? invalidateLlcYearSources(education) : education), aocStudents: students,
        } };
      }
    }
    return {
      ...parsed,
      factsVersion: llcNeedsYearReview || parsed.factsVersion === LLC_YEAR_FACTS_VERSION ? LLC_YEAR_FACTS_VERSION : 2,
      taxYear: Number.isInteger(parsed.taxYear) ? parsed.taxYear : null,
      sectionData,
    };
  } catch {
    return null;
  }
}

export function clearGuidedFlowState(storage: Storage, target: GuidedFlowStorageTarget): boolean {
  try {
    storage.removeItem(getGuidedFlowStorageKey(target));
    if (typeof target === "string") clearLegacyGuidedFlowState(storage);
    return true;
  } catch {
    return false;
  }
}

/** Display-only observation. No engine, confirmation, export or storage consumer. */
const ohioDisplayMint = Symbol('current Ohio source display');
type OhioDisplayKind = 'school' | 'reciprocal';
type DisplayRecord = {object: object; prototype: object | null; keys: string[]; descriptors: PropertyDescriptorMap};
function ohioDisplayMaterial(roots: unknown[]) {
  const records: DisplayRecord[] = [], visiting = new Set<object>();
  function read(value: unknown): unknown {
    if (value === undefined) return ['undefined'];
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return [typeof value, value];
    if (typeof value === 'number' && Number.isFinite(value)) return ['number', Object.is(value, -0) ? '-0' : String(value)];
    if (typeof value !== 'object' || visiting.has(value)) throw Error('Unsupported display material');
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== Array.prototype && prototype !== null) throw Error('Unsupported display prototype');
    const keys = Reflect.ownKeys(value);
    if (keys.some(key => typeof key !== 'string')) throw Error('Unsupported display key');
    const names = keys as string[], descriptors = Object.getOwnPropertyDescriptors(value);
    visiting.add(value);
    records.push({object: value, prototype, keys: names, descriptors});
    const result = names.map(key => {
      const descriptor = descriptors[key];
      if (!descriptor || !('value' in descriptor)) throw Error('Unsupported display accessor');
      return [key, descriptor.enumerable, descriptor.configurable, descriptor.writable, read(descriptor.value)];
    });
    visiting.delete(value);
    return [Array.isArray(value) ? 'array' : prototype === null ? 'null-object' : 'object', result];
  }
  try {
    const fingerprint = JSON.stringify(roots.map(read));
    return {fingerprint, matches(next: unknown[]) {
      return next.length === roots.length && next.every((value, index) => value === roots[index]) && records.every(record => {
        if (Object.getPrototypeOf(record.object) !== record.prototype) return false;
        const keys = Reflect.ownKeys(record.object);
        if (keys.length !== record.keys.length || keys.some((key, index) => key !== record.keys[index])) return false;
        const descriptors = Object.getOwnPropertyDescriptors(record.object);
        return record.keys.every(key => {
          const before = record.descriptors[key], now = descriptors[key];
          return now && 'value' in now && before && Object.is(now.value, before.value)
            && now.enumerable === before.enumerable && now.configurable === before.configurable && now.writable === before.writable;
        });
      });
    }};
  } catch { return null; }
}
function ohioDisplayOwn(value: unknown, key: string): unknown {
  try {
    if (typeof value !== 'object' || value === null) return undefined;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor && 'value' in descriptor ? descriptor.value : undefined;
  } catch { return undefined; }
}
class OhioDisplayObservation {
  #kind: OhioDisplayKind;
  #material: NonNullable<ReturnType<typeof ohioDisplayMaterial>>;
  constructor(mint: symbol, kind: OhioDisplayKind, material: NonNullable<ReturnType<typeof ohioDisplayMaterial>>) {
    if (mint !== ohioDisplayMint) throw Error('Actual current display observation required');
    this.#kind = kind;
    this.#material = material;
    Object.freeze(this);
  }
  static matches(observation: unknown, kind: OhioDisplayKind, roots: unknown[]): boolean {
    try {
      return typeof observation === 'object' && observation !== null && #material in observation
        && observation.#kind === kind && observation.#material.matches(roots);
    }
    catch { return false; }
  }
}
Object.freeze(OhioDisplayObservation);
Object.freeze(OhioDisplayObservation.prototype);
/** A display hint can never authorize calculations or capture confirmations. */
export function matchesGuidedOhioSchoolDisplayObservation(observation: unknown, input: TaxYearInput | null,
  school: OhioSchoolDistrictDraft | undefined, residency: OhioResidencyDraft | undefined, payments: OhioPaymentDraft | undefined): boolean {
  return OhioDisplayObservation.matches(observation, 'school', [input, school, residency, payments]);
}

export function matchesGuidedOhioReciprocalDisplayObservation(observation: unknown, input: TaxYearInput | null,
  reciprocal: StateReturnData['ohioReciprocalWages'], residency: OhioResidencyDraft | undefined, payments: OhioPaymentDraft | undefined): boolean {
  return OhioDisplayObservation.matches(observation, 'reciprocal', [input, reciprocal, residency, payments]);
}

/** One synchronous read of the actual current state. No context survives this call. */
export function evaluateGuidedRenderState(actual: GuidedFlowState, documents?: readonly WorkspaceDocumentRecord[]) {
  const state = structuredClone(actual);
  const fresh = computeGuidedPreviewEvaluation(state);
  const input = fresh.input;
  const data = state.sectionData["state-return"];
  // Retained canonical state fields and reciprocal/married compositions continue
  // through the original independent validators; this finite optimization does not
  // widen their proof contracts.
  const ordinary = input !== null && input.ohioResidency === undefined
    && input.ohioPayments === undefined && input.ohioSchoolDistrict === undefined
    && input.ohioReturnHeaderSources === undefined && input.paResidencySources === undefined
    && input.paOrdinaryReturnFacts === undefined && input.paOrdinaryReturnCompletionSources === undefined
    && input.paMarriedOrdinarySources === undefined && !data?.ohioReciprocalWages
    && !data?.paMarriedOrdinarySources && state.segmentation.filingStatus !== 'mfj';
  const paInput = buildPAOrdinarySourceInputUsing(state, () => input);
  // The same cloned state just passed the school replay. A literal null header
  // cannot pass its confirmation gate, so its visited status is already partial.
  const ohioReturnHeaderPending = state.segmentation.stateCode === "OH" && fresh.schoolReplaySucceeded
    && ohioDisplayOwn(data?.ohioReturnHeaderSources, "sourceFactsConfirmed") === null;
  const projection: CurrentRenderProjection = {stateSourcesValidated: ordinary && fresh.sourceReplaySucceeded, ohioReturnHeaderPending, currentInput: input};
  const analysis = state.phase === "segmentation" ? null : analyzeGuidedRenderUsing(state, section => getVisitedSectionStatusUsing(state, section,
    () => validateSectionUsing(state, section, projection, documents)));
  const originalInput = input === null ? null : structuredClone(input);
  // Unsupported actual accessors receive the unchanged standalone display guard;
  // observation admission never reads a getter a second time after structuredClone.
  const actualData = ohioDisplayOwn(ohioDisplayOwn(actual, 'sectionData'), 'state-return');
  const actualSchool = ohioDisplayOwn(actualData, 'ohioSchoolDistrict');
  const actualResidency = ohioDisplayOwn(actualData, 'ohioResidency');
  const actualPayments = ohioDisplayOwn(actualData, 'ohioPayments');
  let schoolDisplayObservation: OhioDisplayObservation | undefined;
  if (fresh.schoolReplaySucceeded && originalInput && ohioDisplayOwn(actualSchool, 'sourceFactsConfirmed') === true) {
    const current = ohioDisplayMaterial([originalInput, actualSchool, actualResidency, actualPayments]);
    const validated = ohioDisplayMaterial([originalInput, data?.ohioSchoolDistrict, data?.ohioResidency, data?.ohioPayments]);
    if (current && validated && current.fingerprint === validated.fingerprint)
      schoolDisplayObservation = new OhioDisplayObservation(ohioDisplayMint, 'school', current);
  }
  const evaluation = { preview: fresh.preview, analysis: analysis === null ? null : structuredClone(analysis),
    originalInput, ordinaryOriginalInput: paInput === null ? null : structuredClone(paInput) };
  // Deliberately absent from saved/serialized projections and ordinary result iteration.
  if (schoolDisplayObservation) Object.defineProperty(evaluation, 'schoolDisplayObservation', {value: schoolDisplayObservation});
  if (state.segmentation.stateCode === 'OH' && fresh.sourceReplaySucceeded && input && originalInput
    && input.taxpayer.taxYear === 2025 && input.taxpayer.filingStatus === 'single'
    && input.ohioResidency === undefined && input.ohioPayments === undefined && input.ohioSchoolDistrict === undefined
    && input.ohioReturnHeaderSources === undefined && data?.ohioReciprocalWages?.sourceFactsConfirmed === true
    && !data.ohioReturnHeaderSources && !data.ohioSchoolDistrict && !data.ohioRetirementCredit
    && !data.ohioResidency?.businessSources && !data.ohioResidency?.residentCreditSources) {
    // Only the state panel requests this proof. Compare to the private replay
    // inputs even when the exposed input or native draft changed before access.
    Object.defineProperty(evaluation, 'reciprocalDisplayObservation', {get() {
      const actualReciprocal = ohioDisplayOwn(actualData, 'ohioReciprocalWages');
      const current = ohioDisplayMaterial([originalInput, actualReciprocal, actualResidency, actualPayments]);
      const validated = ohioDisplayMaterial([input, data.ohioReciprocalWages, data.ohioResidency, data.ohioPayments]);
      if (current && validated && current.fingerprint === validated.fingerprint)
        return new OhioDisplayObservation(ohioDisplayMint, 'reciprocal', current);
      return undefined;
    }});
  }
  return evaluation as typeof evaluation & {
    readonly schoolDisplayObservation?: OhioDisplayObservation;
    readonly reciprocalDisplayObservation?: OhioDisplayObservation;
  };
}
