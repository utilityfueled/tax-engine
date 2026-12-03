import { calculateForm2210InvestmentElectionSources } from './forms/form-2210-investment-election.js';
import { assertDistinctFederalW2Originals, assertW2StateLocalSources } from "./forms/w2-state-local.js";
import { getFutureScheduleK1SourceIssue } from "./assert-statement-year.js";
import { buildForm2210OwnerSourceContext } from './forms/form-2210-owner-source.js';
import { calculateMarketplaceActualPaidRepayment, type MarketplaceActualPaidAdjustment } from "./forms/marketplace-actual-paid-repayment.js";
import { calculateMarketplaceActualPaidSources } from "./forms/marketplace-actual-paid-sources.js";
import { calculateMarketplaceActualCashSources, calculateMarketplaceActualCashHealth } from './forms/marketplace-actual-cash-health.js';
import { calculateMarketplaceCoverageFamilySources } from "./forms/marketplace-coverage-family-sources.js";
import { calculateMarketplaceReportedRepaymentPayment, type MarketplaceReportedRepaymentPayment } from "./forms/marketplace-reported-repayment-payment.js";
import { calculateMarketplaceFullAdvanceRepayment, hasBindingOwnerFullRepaymentSources } from "./forms/marketplace-full-advance-repayment.js";
import { calculateBrokerageWithholding } from "./forms/form-1099-b-withholding.js";
import { calculateForm1099DASources } from "./forms/form-1099-da-sources.js";
import { normalizeDigitalAssetCapitalInput } from "./forms/digital-asset-capital-input.js";
import { calculateForm172Return } from "./forms/form-172-return.js";
import { calculateForm172CharitableSources } from "./forms/form-172-charitable-sources.js";
import { validateQofDispositionFacts } from "./forms/qof-disposition-facts.js";
import { assertNoDerivedCapitalFields, assertQofStateMethod, calculateQofInclusion } from "./forms/qof-inclusion.js";
import { assertClaimOfRightStateMethod, calculateClaimOfRightSources, claimOfRightNetRefund, claimOfRightStage, withClaimOfRightStage } from "./forms/claim-of-right.js";
import { calculateEducationCreditRecapture } from "./forms/education-credit-recapture-2026.js";
/**
 * Federal tax calculation orchestrator.
 * Coordinates all schedules, forms, and worksheets to produce a complete Form 1040.
 *
 * Delegates to standalone schedule/form modules where available.
 */

import Decimal from "decimal.js";
import { duplicate2026ReturnTaxIdentifierIndexes, HOUSEHOLD_TAX_IDENTIFIER_CONFLICT } from "@/utils/household-tax-identifiers.js";
import { reportSavingsBondRatios } from "@/utils/savings-bond-ratios.js";
import type { CharitableNolContributionLimit } from "@/utils/charitable-nol-source.js";
import { usesDeterminedCharitableNolOrigins } from "@/utils/charitable-nol-origins.js";
import { resolveCharitableRecipient } from "@/utils/charitable-recipient.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date.js";
import type {
  Form1099B,
  Form1099Div,
  Form1099K,
  Form1099G,
  Form1099Int,
  Form1099Misc,
  Form1099Nec,
  Form1099R,
  FormW2G,
  Form5329Input,
  Form8606Input,
  IllinoisStateReturnInput,
  TaxYearInput,
  W2,
} from "@/models/inputs.js";
import { Form5329FirstHomeSourceSchema } from "@/models/inputs.js";
import { resolveForm5329EducationSource } from "./forms/form-5329-education-source.js";
import { readForm8880AnnualSources } from "@/models/form-8880-sources.js";
import type { TaxReturnResult } from "@/models/outputs.js";
import { getConstants, type FilingStatus } from "@/models/constants.js";
import { assertFederalPaymentSources } from "./forms/federal-payment-date-sources.js";
import { assertObservedCharitableSources } from "./forms/charitable-current-sources.js";
import { assertCode3DisabilityPensionSources } from "./forms/form-1099-r-disability-source.js";
import { d, sum, zeroFloor, min, roundDollar } from "@/utils/decimal.js";
import { sumSourceMoney, sumSourceMoneyValues } from "@/utils/sum-source-money.js";
import { educationStudentReturnName } from "@/utils/education-student-return-name.js";
import { sumSourceMoneyRatios } from "@/utils/sum-source-money-ratios.js";
import { AuditTrail } from "@/utils/audit.js";
import { resolveForm2555Sources } from "./forms/form-2555-source-binding.js";
import { resolveForm2555AllForeignCapitalLoss } from "./forms/form-2555-all-foreign-capital-loss.js";
import {
  calculateCapitalGainsTax,
  calculateRegularIncomeTax,
  regularIncomeTaxSource,
} from "@/utils/tax-math.js";
import { isBeforeAge59AndHalfDate } from "@/utils/retirement-age.js";
import { calculateQBISourceDeductions, type QBIDeductionSource } from "./forms/qbi-source-deductions.js";
import { calculateForm8812 } from "./forms/form-8812.js";
import { calculatePersonalCreditOrdering } from "./forms/personal-credit-ordering.js";
import { calculateChildCreditEligibility } from "./forms/child-credit-eligibility.js";
import { resolveForm8812CombatPay } from "./child-credit-combat-pay.js";
import { resolveEicCombatPay } from "./eic-combat-pay.js";
import { calculateForm8959 } from "./forms/form-8959.js";
import { assertObserved2026StateTaxRefundDates, calculateForm1099G } from "./forms/form-1099-g.js";
import { calculateForm8960 } from "./forms/form-8960.js";
import { resolveForm8960OrdinarySources } from "./forms/form-8960-ordinary-sources.js";
import {
  calculateForm1116,
  estimateForeignSourceIncome,
  estimateForeignSourceIncomeFrom1099Div,
  estimateForeignSourceIncomeFrom1099Int,
  estimateForeignSourceIncomeFromScheduleK1Form1041,
  type FTCCarryforwardEntry,
} from "./forms/form-1116.js";
import { calculateForeignTaxDeductionCarryover, type ForeignTaxHypotheticalContext } from "./forms/foreign-tax-deduction-carryover.js";
import { calculateForeignTaxDirectCredit } from "./forms/foreign-tax-direct-credit.js";
import { calculateForeignTaxOrdinaryCredit } from "./forms/foreign-tax-ordinary-credit.js";
import { validateForeignTaxDeductionScope } from "./forms/foreign-tax-deduction-scope.js";
import { calculateScheduleB } from "./schedules/schedule-b.js";
import { calculateScheduleC } from "./schedules/schedule-c.js";
import { assertObservedProfessionalWageringDates } from "./schedules/schedule-c-wagering-sources.js";
import { calculateScheduleD, recomputeCarryforward } from "./schedules/schedule-d.js";
import { calculateK1CharitableReturnSources } from "./forms/k1-charitable-return-sources.js";
import { calculateScheduleE } from "./schedules/schedule-e.js";
import { rentalUseAllocationIssue } from "./schedules/rental-use-allocation-2026.js";
import { calculateK1PassiveCapitalSources } from "./forms/k1-passive-capital-sources.js";
import { calculateK1Form461Classification } from "./forms/k1-form461-classification.js";
import { calculateK1PassiveDistributionSources } from "./forms/k1-passive-distribution-sources.js";
import { calculateK1OrdinarySelfEmployment } from "./forms/k1-ordinary-self-employment.js";
import { calculateScheduleSE, k1SelfEmploymentAmount } from "./schedules/schedule-se.js";
import { assertObservedMortgageSources, calculateHomeMortgageInterest } from "./forms/home-mortgage-interest.js";
import { assertObservedMedicalMileageDates, calculateScheduleA, TERRITORY_DEDUCTION_ALLOCATION_REQUIRED } from "./schedules/schedule-a.js";
import { calculateSelectedCharitableCarryover } from "./forms/selected-charitable-carryover.js";
import { calculateFederalDeductionSelection } from "./forms/federal-deduction-selection.js";
import { calculateSchedule1AReturn } from "./forms/schedule-1-a-return.js";
import { assertObservedVehicleLoanDates } from "./schedules/schedule-1-a.js";
import { calculateItemizedDeductionLimit } from "./forms/itemized-deduction-limit.js";
import { assertObservedTaxpayerDeathDates, calculateStandardDeduction } from "./forms/standard-deduction.js";
import { calculateStateLocalIncomeTaxDeduction } from "./forms/state-local-income-tax-deduction.js";
import { calculateForm1099OID } from "./forms/form-1099-oid.js";
import { calculateForm6251, type Form6251Input, type Form6251IncomeInput } from "./forms/form-6251.js";
import { calculateForm8801 } from "./forms/form-8801.js";
import { calculateCurrentMinimumTaxCredit } from "./forms/current-minimum-tax-credit.js";
import { calculateCodZeroMinimumTaxCreditBound } from "./forms/cod-zero-minimum-tax-credit-bound.js";
import { calculateForm8582 } from "./forms/form-8582.js";
import { calculatePassiveLossQBI, type PassiveLossQBIResult } from "./forms/passive-loss-qbi.js";
import { calculateK1QbiLossReturn } from "./forms/k1-qbi-loss-return.js";
import type { PassiveActivity } from "./forms/form-8582.js";
import { calculateForm2441, hasForm2441MfsException } from "./forms/form-2441.js";
import { calculateForm2441Benefits } from "./forms/form-2441-benefits.js";
import {
  assertCareQualifyingPersonCount, CARE_DEPENDENT_PROVIDER_CONFLICT, hasCarePersonBirthDateConflict,
  hasCareProviderDependentConflict,
} from "./forms/form-2441-qualifying-person.js";
import { calculateForm3903 } from "./forms/form-3903.js";
import { assertMovingCodePReconciliation } from "./moving-code-p-sources.js";
import { calculateDependentCareBenefitSources } from "./forms/dependent-care-benefit-sources.js";
import { calculateForm8863 } from "./forms/form-8863.js";
import type { calculateForm8962 } from "./forms/form-8962.js";
import { calculatePremiumTaxCreditReturn } from "./forms/premium-tax-credit-return.js";
import { calculateMarketplaceHealthDeduction, type MarketplaceHealthDeductionResult } from "./forms/marketplace-health-deduction.js";
import { calculateMarketplaceHealthReentry } from "./forms/marketplace-health-reentry.js";
import type { MarketplaceHealthPremiumGroup } from "./forms/marketplace-health-premiums.js";
import { calculateMarketplaceHealthLimit, type MarketplaceHealthLimitResult } from "./forms/marketplace-health-limit.js";
import { calculateUnreportedTipPayroll } from "./forms/unreported-tip-payroll.js";
import { calculateForm8919 } from "./forms/form-8919.js";
import { reconcileForm8919NecSources } from "./forms/form-8919-nec-sources.js";
import { calculateSchedule3, calculateExcessSSWithholding } from "./schedules/schedule-3.js";
import { calculateSchedule1 } from "./schedules/schedule-1.js";
import { finalizeSchedule1 } from "./forms/schedule-1-return.js";
import { calculateSchedule2 } from "./schedules/schedule-2.js";
import { calculateForm2210 } from "./forms/form-2210.js";
import { getForm2210DistributionOnlyBounds } from "./forms/form-2210-schedule-ai.js";
import { calculateForm3800 } from "./forms/form-3800.js";
import { allocateOrdinarySection39Carryback } from "./forms/section39-ordinary-carryback.js";
import { calculateForm5695 } from "./forms/form-5695.js";
import { calculateForm8911 } from "./forms/form-8911.js";
import { calculateForm8815, type Form8815Result } from "./forms/form-8815.js";
import { validateSavingsBondReturnIdentity } from "./forms/savings-bond-return-identity.js";
import { reconcileEducatorEducationExclusions } from "./forms/educator-education-exclusions.js";
import { calculateEducatorBondSources } from "./forms/educator-bond-sources.js";
import { assertObserved2026EducatorPaymentDates, calculateEducatorExpensesDeduction } from "./forms/educator-expenses.js";
import { calculateForm7206Return } from "./forms/form-7206-return.js";
import { calculateForm8995 } from "./forms/form-8995.js";
import { calculateForm8995A } from "./forms/form-8995-a.js";
import type { QBIBusinessSource } from "./forms/form-8995-a.js";
import { reconcileQualifiedPtpLossSource } from "./qbi-ptp-loss-source.js";
import { assertUniqueDirectReitDividend, resolveQualifiedReitBox5 } from "./qbi-reit-dividend-source.js";
import { resolveDirectQualifiedDividend } from "./qualified-dividend-source.js";
import {
  assert2026QcdTransferDates,
  assert2026SimplifiedMethodPensionObservation,
  calculateForm1099R,
  isIraForm1099RDistribution,
  resolveQualifiedRothDistributionAmount,
  resolveForm1099RTaxableAmount,
} from "./forms/form-1099-r.js";
import { calculateForm1099SA } from "./forms/form-1099-sa.js";
import type { Form8889Result } from "./forms/form-8889.js";
import { calculateForm5329, validateObserved2026RmdShortfall, type Form5329Result } from "./forms/form-5329.js";
import { calculateForm4797 } from "./forms/form-4797.js";
import {
  calculateForm8880,
  mergeW2RetirementContributionsIntoForm8880Input,
} from "./forms/form-8880.js";
import { calculateForm8606, type Form8606Result, type ValidatedOrdinaryIraBasis } from "./forms/form-8606.js";
import { calculateIraBasisSources } from "./forms/ira-basis-sources.js";
import { calculateSocialSecurityBenefitsWorksheet } from "./forms/social-security-benefits-worksheet.js";
import { calculateIraReturnWorksheet } from "./forms/ira-return-worksheet.js";
import { calculateScheduleR } from "./forms/schedule-r.js";
import { calculateForm8839 } from "./forms/form-8839.js";
import { calculateEic } from "./forms/schedule-eic.js";
import { calculateEicDisallowanceHistory } from "./forms/eic-disallowance-history.js";
import { calculateForm8862 } from "./forms/form-8862.js";
import { calculateEicScheduleEInvestment } from "./forms/eic-schedule-e-investment.js";
import { calculateEicSeparatedSpouseSources } from "./forms/eic-separated-spouse-sources.js";
import { calculateForm8936 } from "./forms/form-8936.js";
import { prepareSection45WCurrentYearCredit } from "./forms/form-3800-section45w-current-year-2026.js";
import { calculateScheduleH } from "./forms/schedule-h.js";
import { calculateForm2555 } from "./forms/form-2555.js";
import { calculateForm4684 } from "./forms/form-4684.js";
import { calculateForm4952 } from "./forms/form-4952.js";
import { calculateForm8615 } from "./forms/form-8615.js";
import { aggregateForm8814Results } from "./forms/form-8814.js";
import { calculateForm8814AmtSources } from "./forms/form-8814-amt-sources.js";
import { calculateForm4952ChildSources } from "./forms/form-4952-child-sources.js";
import { calculateForm8814Election } from "./forms/form-8814-election.js";
import { calculateForm8814IncomeCharacter } from "./forms/form-8814-income-character.js";
import { calculateForm6251BondSources } from "./forms/form-6251-bond-sources.js";
import { calculateScheduleF } from "./schedules/schedule-f.js";
import { assertObserved2026CashFarmReceiptDates } from "./schedules/schedule-se-crp-sources.js";
import { calculateForm461 } from "./forms/form-461.js";
import type { AggregatedForm8814 } from "./forms/form-8814.js";
import { calculateForm1099Q } from "./forms/form-1099-q.js";
import { calculateForm1099K } from "./forms/form-1099-k.js";
import { calculateForm1099C } from "./forms/form-1099-c.js";
import { calculateForm982 } from "./forms/form-982.js";
import { calculateCodNolReduction } from "./forms/cod-nol-reductions.js";
import { calculateCodPrincipalResidenceReduction } from "./forms/cod-principal-residence.js";
import { hasCompleteEmptyForeignNolSources } from "./forms/empty-nol-foreign-sources.js";
import { calculateCodAttributeReturn } from "./forms/cod-attribute-return.js";
import { calculateSEHealthInsuranceWorksheet, type SEHealthInsuranceWorksheetResult } from "./forms/se-health-insurance-worksheet.js";
import { calculateMarketplaceNonspecifiedStop } from "./forms/marketplace-nonspecified-stop.js";
import { calculateScheduleJ } from "./forms/schedule-j.js";
import { calculateForm8915F, type Form8915FResult } from "./forms/form-8915-f.js";
import { calculateTaxableRefundWorksheet, type TaxableRefundWorksheetResult } from "./forms/taxable-refund-worksheet.js";
import {assertObservedCombinedMortgageRecovery, assertSeparateScalarRefundRecoveries, calculateTaxableStateRefundRecoveries, type TaxableStateRefundRecoveriesResult} from "./forms/taxable-state-refund-recoveries.js";
import { assertObservedStudentLoanOriginations, calculateStudentLoanInterestDeduction, linkStudentLoanPaymentDates } from "./forms/student-loan-interest.js";
import { calculateNetOperatingLossReturn, type NetOperatingLossReturnResult, type NolIncomeContext, type NolAlternativeIncomeContext } from "./forms/net-operating-loss-return.js";
import { calculateQbiEblNol } from "./forms/qbi-ebl-nol.js";
import { calculateForm1098E, type Form1098EResult } from "./forms/form-1098-e.js";
import { calculateSalesTaxDeduction, type SalesTaxDeductionResult } from "./forms/state-sales-tax-deduction-worksheet.js";
import { calculateForm8824Aggregate } from "./forms/form-8824.js";
import {
  calculateCryptoIncome,
  calculateCryptoLendingIncome,
  calculateCryptoDonations,
  calculateYieldRewards,
  initializeLots,
  matchLots,
  processCryptoLiquidations,
  processDeFiLPPositions,
  processDeFiTokenSwaps,
  processNFTTransactions,
  trackWashSaleCarryforward,
  type CryptoIncomeResult,
  type CryptoLendingResult,
  type CryptoDonationResult,
  type DeFiSwapResult,
  type LPPositionResult,
  type LiquidationResult,
  type MatchedDisposition,
  type NFTResult,
  type WashSaleCarryforwardResult,
  type YieldRewardResult,
} from "./forms/crypto-lot-matching.js";
import { calculateIllinoisReturn, type ILStateInput } from "./state/il-orchestrator.js";
import type { ILScheduleWITRecord } from "./state/il-schedule-il-wit.js";
import { calculatePAMarriedOrdinaryReturnWithFederal } from "./state/pa-married-ordinary-return.js";
import { verifyOhioSchoolScheduleAPayments } from "./state/oh-source-adapter-invocation.js";

type OhioSchoolScheduleAPayments = ReturnType<typeof verifyOhioSchoolScheduleAPayments>["payments"];
const ohioSchoolScheduleAPaymentProof = Symbol("verified Ohio school district deductions");
type OhioSchoolCalculation = { readonly phase: "preliminary" }
  | { readonly phase: "final"; readonly payments: OhioSchoolScheduleAPayments };
type FederalInputWithOhioSchoolProof = TaxYearInput & { readonly [ohioSchoolScheduleAPaymentProof]?: OhioSchoolCalculation };

/** Read only during the federal calculation on the exact immutable verified originals. */
export function readOhioSchoolScheduleAPayments(input: TaxYearInput): OhioSchoolScheduleAPayments | undefined {
  const school = (input as FederalInputWithOhioSchoolProof)[ohioSchoolScheduleAPaymentProof];
  return school?.phase === "final" ? school.payments : undefined;
}

function withOhioSchoolCalculation(input: TaxYearInput, proof: OhioSchoolCalculation): TaxYearInput {
  return Object.freeze({ ...input, [ohioSchoolScheduleAPaymentProof]: Object.freeze(proof) });
}

export function requiresOhioSchoolScheduleAPaymentProof(input: TaxYearInput): boolean {
  if (input.taxpayer.taxYear !== 2025 || !input.ohioSchoolDistrict
    || input.deductionElection === "standard" || input.deductionElection === "nonitemized") return false;
  const payments = input.ohioSchoolDistrict.payments;
  const knownZero = (amount: unknown) => typeof amount === "string" && /^0+(?:\.0{1,2})?$/.test(amount.trim());
  return !Array.isArray(payments?.paymentRows) || payments.paymentRows.length > 0
    || payments.priorCreditCarryforward?.status !== "none"
    || payments.priorReturn?.status === "filed_return" && !knownZero(payments.priorReturn.electedCreditCarryforward)
    || !knownZero(payments.account?.estimatedPaymentsCredited)
    || !knownZero(payments.account?.priorCreditApplied);
}

import { federalRetirementProof, originalRetirementInputDigest, retirementCalculationDigest } from "./federal-retirement-reporting.js";
import { redactReviewIdentifiers } from "@/pdf/redact-review-identifiers.js";

interface FederalCalculationContext {
  asOfDate?: string;
  retirementIncomeReporting?: "whole-dollars";
}

const reportedRetirementLines = Symbol("reportedRetirementLines");
type FederalInputWithReportedRetirement = TaxYearInput & { [reportedRetirementLines]?: true };

function fractionalRetirementIncome(result: TaxReturnResult): boolean {
  return !result.iraDistributionsTaxable.isInteger() || !result.pensionDistributionsTaxable.isInteger();
}

interface RetirementCalculationProof {
  asOfDate?: string;
  reported: boolean;
  source: string;
  result: string;
  redactedSource: string;
  redactedResult: string;
}
const retirementProofs = new WeakMap<object, RetirementCalculationProof>();

/** Additional state results are independently bound by their own paper adapters. */
function retirementFederalMaterial(result: TaxReturnResult) {
  const {stateReturns, ...federal} = result;
  return stateReturns?.illinois ? {...federal, stateReturns: {illinois:stateReturns.illinois}} : federal;
}

function bindRetirementCalculation(input: TaxYearInput, result: TaxReturnResult, context?: FederalCalculationContext): TaxReturnResult {
  const reported = context?.retirementIncomeReporting === "whole-dollars";
  if (!fractionalRetirementIncome(result) || !reported && context?.asOfDate === undefined) return result;
  if (reported && originalRetirementInputDigest(input)) throw new Error("The original retirement sources are required before redacting this paper calculation.");
  const bound: TaxReturnResult = reported ? {...result, retirementIncomeReporting: "whole-dollars"} : result;
  const federal = retirementFederalMaterial(bound);
  const token = Object.freeze({});
  retirementProofs.set(token, {asOfDate:context?.asOfDate, reported,
    source:retirementCalculationDigest(input), result:retirementCalculationDigest(federal),
    redactedSource:retirementCalculationDigest(redactReviewIdentifiers(input)),
    redactedResult:retirementCalculationDigest(redactReviewIdentifiers(federal))});
  Object.defineProperty(bound, federalRetirementProof, { value:token, enumerable:reported });
  return bound;
}

function currentRetirementProof(input: TaxYearInput, result: TaxReturnResult, context?: FederalCalculationContext) {
  const token: unknown = Reflect.get(result, federalRetirementProof);
  const proof = token && typeof token === "object" ? retirementProofs.get(token) : undefined;
  const reported = result.retirementIncomeReporting === "whole-dollars";
  if (!proof && !reported) return undefined;
  const source = retirementCalculationDigest(input);
  const federal = retirementCalculationDigest(retirementFederalMaterial(result));
  if (!proof || proof.reported !== reported || context?.asOfDate !== undefined && context.asOfDate !== proof.asOfDate
    || !(source === proof.source && (federal === proof.result || federal === proof.redactedResult)
      || source === proof.redactedSource && originalRetirementInputDigest(input) === proof.source && federal === proof.redactedResult)) {
    throw new Error("The federal retirement calculation differs from the current original return.");
  }
  return proof;
}

/** Verify the calculation basis and the date originally used for a paper/state replay. */
export function federalRetirementCalculationDate(input: TaxYearInput, result: TaxReturnResult): string | undefined {
  return currentRetirementProof(input, result)?.asOfDate;
}

/** Recalculate dependent worksheets before carrying the reported 4b and 5b to a whole-dollar return. */
export function reportedFederalRetirementResult(input: TaxYearInput, result: TaxReturnResult, context?: FederalCalculationContext): TaxReturnResult {
  if (!fractionalRetirementIncome(result) && result.retirementIncomeReporting !== "whole-dollars" && !Reflect.has(result, federalRetirementProof)) return result;
  const proof = currentRetirementProof(input, result, context);
  if (proof?.reported) return result;
  const asOfDate = proof?.asOfDate ?? context?.asOfDate;
  if (proof ? retirementCalculationDigest(input) !== proof.source :
    retirementCalculationDigest(retirementFederalMaterial(result)) !== retirementCalculationDigest(retirementFederalMaterial(calculateFederalTax(input, {asOfDate})))) {
    throw new Error("The federal retirement calculation differs from the current original return.");
  }
  const reported = calculateFederalTax(input, {asOfDate, retirementIncomeReporting: "whole-dollars"});
  return result.stateReturns ? {...reported, stateReturns: {...result.stateReturns, ...reported.stateReturns}} : reported;
}

/** Spec: state/oh-sd-100-federal-schedule-a.yaml. Resolve the local account before final deductions. */
export function calculateFederalTax(input: TaxYearInput, context?: FederalCalculationContext): TaxReturnResult {
  if (!requiresOhioSchoolScheduleAPaymentProof(input)) return calculateFederalTaxReturn(input, context);
  return calculateFederalTaxWithOhioSchoolProof(input, context).federal;
}

/** Complete the federal calculation with the school projection verified in this invocation. */
export function calculateFederalTaxWithOhioSchoolProof(input: TaxYearInput, context?: FederalCalculationContext) {
  const { current, payments, adapted, beforeSchoolDeduction } = verifyOhioSchoolScheduleAPayments(
    input, current => calculateFederalTaxBeforeOhioSchoolScheduleA(current, {asOfDate: context?.asOfDate}),
    current => calculateFederalTaxBeforeOhioSchoolScheduleA(current, {...context, retirementIncomeReporting: "whole-dollars"}),
  );
  const finalInput = d(payments.estimatedPrincipal).isZero() && d(payments.appliedPriorCredit).isZero()
    ? current : withOhioSchoolCalculation(current, { phase: "final", payments });
  return { federal: calculateFederalTaxReturn(finalInput, context), adapted, beforeSchoolDeduction };
}

/** For the private Ohio source replay only. Final settlement uses the completed deduction. */
function calculateFederalTaxBeforeOhioSchoolScheduleA(input: TaxYearInput, context?: FederalCalculationContext): TaxReturnResult {
  return calculateFederalTaxReturn(withOhioSchoolCalculation(input, { phase: "preliminary" }), context);
}

const rentalUseAsOfDate = Symbol("rentalUseAsOfDate");
type FederalInputWithRentalUseDate = TaxYearInput & { [rentalUseAsOfDate]?: string };
const cashQtpAsOfDate = Symbol("cashQtpAsOfDate");
type FederalInputWithCashQtpDate = TaxYearInput & { [cashQtpAsOfDate]?: string };
const medicalAsOfDate = Symbol("medicalAsOfDate");
type FederalInputWithMedicalDate = TaxYearInput & { [medicalAsOfDate]?: string };
const observedRmdExciseYear = Symbol("observedRmdExciseYear");
type FederalInputWithObservedRmd = TaxYearInput & { [observedRmdExciseYear]?: 2026 };
const form4137AsOfDate = Symbol("form4137AsOfDate");
type FederalInputWithForm4137Date = TaxYearInput & { [form4137AsOfDate]?: string };
const adoptionAsOfDate = Symbol("adoptionAsOfDate");
type FederalInputWithAdoptionDate = TaxYearInput & { [adoptionAsOfDate]?: string };
const retirementAsOfDate = Symbol("retirementAsOfDate");
type FederalInputWithRetirementDate = TaxYearInput & { [retirementAsOfDate]?: string };
const educationRecaptureCalculation = Symbol("educationRecaptureCalculation");
type FederalInputWithEducationRecapture = TaxYearInput & { [educationRecaptureCalculation]?: ReturnType<typeof calculateEducationCreditRecapture> };

/** Spec: claim-of-right.yaml. Pub525 compares each method's tax for the year of repayment. */
function calculateFederalTaxReturn(input: TaxYearInput, context?: FederalCalculationContext): TaxReturnResult {
  if (context?.retirementIncomeReporting !== "whole-dollars") return bindRetirementCalculation(input, calculateFederalTaxFromSources(input, context), context);
  const marked: FederalInputWithReportedRetirement = {...input, [reportedRetirementLines]: true};
  const result = calculateFederalTaxFromSources(marked, context);
  return bindRetirementCalculation(input, result, context);
}

function calculateFederalTaxFromSources(input: TaxYearInput, context?: FederalCalculationContext): TaxReturnResult {
  if (duplicate2026ReturnTaxIdentifierIndexes(input.taxpayer).length) {
    throw new Error(HOUSEHOLD_TAX_IDENTIFIER_CONFLICT);
  }
  if (input.taxpayer.taxYear === 2026 && input.adjustments?.educatorExpenseSources?.length) {
    assertObserved2026EducatorPaymentDates(input.adjustments.educatorExpenseSources, currentLocalCivilDate(), context?.asOfDate);
  }
  if (input.taxpayer.taxYear === 2026 && input.form1099Div.some(row => d(row.qualifiedDividends).gt(0))) {
    if (input.form2210?.calculationMethod === "annualized") {
      throw new Error("Form 1099-DIV Box 1b requires a separately reconciled Schedule AI period method.");
    }
    const asOfDate = context?.asOfDate;
    if (asOfDate !== undefined && (!isActualDate(asOfDate) || asOfDate > currentLocalCivilDate()
      || input.form1099Div.some(row => row.directQualifiedDividendFacts2026 && row.directQualifiedDividendFacts2026.sourceAsOfDate > asOfDate))) {
      throw new Error("The Box 1b source observation must be on or before the actual calculation as-of date.");
    }
  }
  if (input.educationCreditRecapture2026 !== undefined) {
    const { taxpayer, educationExpenses, form2210 } = input;
    if (form2210?.calculationMethod === "annualized" || input.form8615 || input.form8814?.length || input.scheduleJ
      || input.form2555 || input.foreignTaxElection || input.form8801 || input.form8911
      || d(educationExpenses?.llcExpenses).gt(0) || [...(educationExpenses?.aocStudents ?? []), ...(educationExpenses?.llcStudents ?? [])]
        .some(student => d(student.qualifiedExpenses).gt(0))) {
      throw new Error("Education credit recapture requires a separate method for competing tax or credit worksheets");
    }
    const recapture = calculateEducationCreditRecapture(input.educationCreditRecapture2026, {
      year: taxpayer.taxYear, filingStatus: taxpayer.filingStatus, taxpayerTin: taxpayer.primary.ssn, asOfDate: context?.asOfDate,
    });
    const { form1040Line11b, form1040Line24, form1040Line32 } = input.educationCreditRecapture2026.priorReturn;
    if (form2210 !== undefined && (form1040Line32 === undefined || !d(form1040Line32).isZero())) {
      throw new Error("Education credit recapture with Form 2210 requires actual zero on 2025 Form 1040 line 32 or a separate prior-tax worksheet");
    }
    if (form2210?.priorYearAgiForForm2210 !== undefined && !d(form1040Line11b).eq(form2210.priorYearAgiForForm2210)) {
      throw new Error("Education credit recapture and Form 2210 must use the same filed 2025 AGI");
    }
    const filedTax = d(form1040Line24);
    if (form2210?.priorYearTaxStatus === "no-return" || form2210?.priorYearJointReturn === true
      || (form2210?.priorYearTaxStatus === "no-tax-liability" && !filedTax.isZero())
      || (form2210?.priorYearTaxForForm2210 !== undefined && !filedTax.eq(form2210.priorYearTaxForForm2210))) {
      throw new Error("Education credit recapture and Form 2210 must use the same filed 2025 tax liability");
    }
    const withRecapture: FederalInputWithEducationRecapture = { ...input, [educationRecaptureCalculation]: recapture };
    input = withRecapture;
  }
  if (input.taxpayer.taxYear === 2026 && input.schedule1A?.overtime.some(claim =>
    claim.compensationSourceId?.trim().startsWith("form1099Misc:") && claim.requiredByFlsa && d(claim.qualifiedPremium).gt(0)
  )) {
    throw new Error("Form 1099-MISC overtime requires verified Box 3 income classification and any applicable self-employment treatment.");
  }
  if (input.taxpayer.taxYear === 2026 && input.schedule1A?.vehicleLoans?.length) {
    const today = currentLocalCivilDate();
    assertObservedVehicleLoanDates(input.schedule1A.vehicleLoans, context?.asOfDate ?? today, today);
  }
  if (input.taxpayer.taxYear === 2026 && input.standardDeductionFacts) {
    const { primaryDeathDate, spouseDeathDate } = input.standardDeductionFacts;
    if (primaryDeathDate != null || spouseDeathDate != null) {
      const today = currentLocalCivilDate();
      assertObservedTaxpayerDeathDates([primaryDeathDate, spouseDeathDate], context?.asOfDate ?? today, today);
    }
  }
  if (input.taxpayer.taxYear === 2026 && (input.scheduleA?.medicalMileage || input.scheduleA?.medicalReceipt)) {
    const today = currentLocalCivilDate();
    const asOfDate = context?.asOfDate ?? today;
    if (input.scheduleA.medicalMileage) assertObservedMedicalMileageDates(input.scheduleA.medicalMileage.entries, today, asOfDate);
    const datedInput: FederalInputWithMedicalDate = { ...input, [medicalAsOfDate]: asOfDate };
    input = datedInput;
  }
  if (input.taxpayer.taxYear === 2026 && input.form1099Q?.length && context?.asOfDate !== undefined) {
    const datedInput: FederalInputWithCashQtpDate = { ...input, [cashQtpAsOfDate]: context.asOfDate };
    input = datedInput;
  }
  const studentLoanFacts = input.studentLoanInterestFacts;
  if (input.taxpayer.taxYear === 2026 && studentLoanFacts?.sourceTaxYear === 2026 && studentLoanFacts.loans?.length) {
    const today = currentLocalCivilDate();
    const asOfDate = context?.asOfDate ?? today;
    if (!isActualDate(asOfDate) || asOfDate > today) {
      throw new Error("Student loan sources require a valid calculation as-of date on or before today.");
    }
    assertObservedStudentLoanOriginations(studentLoanFacts.loans, asOfDate);
  }
  const professionalW2G = input.scheduleC?.professionalWagering?.w2gSources;
  if (input.taxpayer.taxYear === 2026 && professionalW2G) {
    const today = currentLocalCivilDate();
    const asOfDate = context?.asOfDate ?? today;
    if (!isActualDate(asOfDate) || asOfDate > today) {
      throw new Error("Professional Form W-2G requires a valid calculation as-of date on or before today.");
    }
    const originals = input.formW2G?.filter(form => "winningDate" in form) ?? [];
    assertObservedProfessionalWageringDates([...professionalW2G.statements, ...originals], asOfDate);
  }
  if (input.taxpayer.taxYear === 2026 && input.rentalProperties?.some(property => property.rentalUseAllocationSources !== undefined)) {
    const today = currentLocalCivilDate();
    const asOfDate = context?.asOfDate ?? today;
    if (!isActualDate(asOfDate) || asOfDate > today) rentalUseAllocationIssue("Supply a valid calculation as-of date no later than today.");
    const datedInput: FederalInputWithRentalUseDate = { ...input, [rentalUseAsOfDate]: asOfDate };
    input = datedInput;
  }
  assertCode3DisabilityPensionSources(input, context?.asOfDate);
  assert2026QcdTransferDates(input, context?.asOfDate);
  assert2026SimplifiedMethodPensionObservation(input.form1099R ?? [], input.taxpayer.taxYear, context?.asOfDate);
  const form8880Receipt = input.form8880?.sourceFacts2026?.currentYearOrdinaryIraDistribution?.issuerPayment?.receivedDate;
  if (input.taxpayer.taxYear === 2026 && form8880Receipt !== undefined) {
    const today = currentLocalCivilDate();
    const asOfDate = context?.asOfDate ?? today;
    if (!isActualDate(asOfDate) || asOfDate > today) {
      throw new Error("Form 8880 current IRA proof requires a valid calculation as-of date on or before today.");
    }
    if (!isActualDate(form8880Receipt) || form8880Receipt > asOfDate) {
      throw new Error("Form 8880 requires an actual IRA receipt on or before the calculation as-of date.");
    }
  }
  if (input.taxpayer.taxYear === 2026 && input.form1099R?.length && context?.asOfDate !== undefined) {
    const datedInput: FederalInputWithRetirementDate = { ...input, [retirementAsOfDate]: context.asOfDate };
    input = datedInput;
  }
  assertObservedMortgageSources(input, context?.asOfDate);
  if (input.taxpayer.taxYear === 2026 && input.form5329HsaByOwner !== undefined) {
    const receiptDates = Object.values(input.form5329HsaByOwner)
      .map(facts => facts?.timelyPersonalContributionReturn?.receivedDate)
      .filter(date => date !== undefined);
    if (receiptDates.length) {
      const today = currentLocalCivilDate();
      const asOfDate = context?.asOfDate ?? today;
      if (!isActualDate(asOfDate) || asOfDate > today) {
        throw new Error("Form 5329 HSA correction requires a valid observation date on or before today.");
      }
      if (receiptDates.some(date => isActualDate(date) && date > asOfDate)) {
        throw new Error("Form 5329 HSA correction receipt must occur on or before the calculation observation date.");
      }
    }
  }
  const domesticAdoptionAttempt = input.form8839?.singleDomesticAttempt2026;
  if (domesticAdoptionAttempt && context?.asOfDate !== undefined) {
    const { asOfDate } = context;
    if (!isActualDate(asOfDate) || asOfDate > currentLocalCivilDate() || domesticAdoptionAttempt.closedUnsuccessfullyOn > asOfDate) {
      throw new Error("The domestic attempt must have closed unsuccessfully on or before the valid calculation as-of date.");
    }
  }
  if (input.taxpayer.taxYear === 2026 && input.form8839?.children.length && context?.asOfDate !== undefined) {
    const { asOfDate } = context;
    if (!isActualDate(asOfDate) || asOfDate > currentLocalCivilDate()) {
      throw new Error("Form 8839 requires a valid observation date on or before today.");
    }
    const datedInput: FederalInputWithAdoptionDate = { ...input, [adoptionAsOfDate]: asOfDate };
    input = datedInput;
  }
  const form8919ReceiptDate = input.form8919?.reasonANecSource?.determinationReceivedDate;
  if (form8919ReceiptDate !== undefined && context?.asOfDate !== undefined) {
    const { asOfDate } = context;
    if (!isActualDate(asOfDate) || asOfDate > currentLocalCivilDate() || form8919ReceiptDate > asOfDate) {
      throw new Error("Form 8919 requires the received IRS determination on or before the valid calculation as-of date.");
    }
  }
  if (input.form8911 !== undefined) {
    const today = currentLocalCivilDate();
    const asOfDate = context?.asOfDate ?? today;
    if (!isActualDate(asOfDate) || asOfDate > today) throw new Error("Form 8911 requires a valid as-of date on or before today.");
    const ports = [input.form8911, ...(input.form8911.additionalPortSources?.ports ?? [])];
    if (ports.some(({ placedInServiceDate }) => !isActualDate(placedInServiceDate) || placedInServiceDate > asOfDate)) {
      throw new Error("Form 8911 requires the actual date the charger was ready for use on or before the calculation as-of date.");
    }
  }
  if (input.form8936?.commercialCleanVehicleCurrentCredit !== undefined) {
    const today = currentLocalCivilDate();
    const asOfDate = context?.asOfDate ?? today;
    if (!isActualDate(asOfDate) || asOfDate > today) throw new Error("Current Section 45W credit requires a valid calculation as-of date on or before today.");
    if (input.form8936.commercialCleanVehicles?.some(({ datePlacedInService }) => !isActualDate(datePlacedInService) || datePlacedInService > asOfDate)) {
      throw new Error("Current Section 45W credit requires actual vehicle possession on or before the calculation as-of date.");
    }
    const priorYear = input.form8936.commercialCleanVehicleCurrentCredit.priorYearCarryback;
    if (priorYear && (!isActualDate(priorYear.filedReturnDate) || priorYear.filedReturnDate <= "2025-12-31" || priorYear.filedReturnDate > asOfDate)) {
      throw new Error("Section 45W carryback requires a prior return filing date after 2025 and on or before the calculation as-of date.");
    }
  }
  if (input.taxpayer.taxYear === 2026 && input.form5329 && context?.asOfDate !== undefined
    && validateObserved2026RmdShortfall(input.form5329, context.asOfDate, currentLocalCivilDate())) {
    const observedInput: FederalInputWithObservedRmd = { ...input, [observedRmdExciseYear]: 2026 };
    input = observedInput;
  }
  if (input.taxpayer.taxYear === 2026 && context?.asOfDate !== undefined && (input.form4137 || input.form4137ByOwner)) {
    const datedInput: FederalInputWithForm4137Date = { ...input, [form4137AsOfDate]: context.asOfDate };
    input = datedInput;
  }
  const firstHomeSource = input.form5329FirstHomeSource;
  if (input.taxpayer.taxYear === 2026 && firstHomeSource && context?.asOfDate !== undefined) {
    const { asOfDate } = context;
    if (!isActualDate(asOfDate) || asOfDate > currentLocalCivilDate()) {
      throw new Error("Form 5329 first-home calculation requires a valid as-of date on or before today.");
    }
    const { distributionReceivedDate, bindingContractDate, qualifiedPayment } = firstHomeSource;
    if (distributionReceivedDate > asOfDate || bindingContractDate > asOfDate || qualifiedPayment.date > asOfDate) {
      throw new Error("Form 5329 first-home receipt, contract, and payment dates must be on or before the calculation as-of date.");
    }
  }
  if (input.taxpayer.taxYear === 2026 && context?.asOfDate !== undefined && !firstHomeSource && !input.form5329EducationSource) {
    const { asOfDate } = context;
    const today = currentLocalCivilDate();
    for (const form of input.form1099R ?? []) {
      const receiptDate = form.distributionDate;
      if (receiptDate === undefined || form.distributionCode?.trim() !== "1" || form.iraSepSimple !== true
        || form.trumpAccount === true || form.qcdSource || isReturnedContributionByDueDate(form)
        || form.excessContributionReturnedWithoutEarnings || !d(form.grossDistribution).gt(0)) continue;
      if (!isActualDate(asOfDate) || asOfDate > today) {
        throw new Error("Form 1099-R Code 1 IRA replay requires a valid as-of date on or before today.");
      }
      if (!isActualDate(receiptDate) || !receiptDate.startsWith("2026-")) {
        throw new Error("The actual Form 1099-R Code 1 IRA receipt date must be a valid date in 2026.");
      }
      if (receiptDate > asOfDate) {
        throw new Error("The actual Form 1099-R Code 1 IRA receipt date must be on or before the calculation as-of date.");
      }
    }
  }
  if (input.paMarriedOrdinarySources?.paymentSources !== undefined) {
    return calculatePAMarriedOrdinaryReturnWithFederal(input, input.paMarriedOrdinarySources).federal;
  }
  if (input.form5329EducationSource) {
    const today = currentLocalCivilDate();
    // This observation date belongs to the calculation caller, outside return data.
    const asOfDate = context?.asOfDate ?? today;
    if (!isActualDate(asOfDate) || asOfDate > today) {
      throw new Error("Form 5329 education calculation as-of date must be a valid date on or before today.");
    }
    const { distribution, tuition } = input.form5329EducationSource;
    if (distribution.receiptDate > asOfDate || tuition.paymentDate > asOfDate) {
      throw new Error("Form 5329 education receipt and tuition payment dates must be on or before the calculation as-of date.");
    }
  }
  assertFederalPaymentSources(input, context?.asOfDate);
  assertObservedCharitableSources(input, context?.asOfDate);
  if (input.taxpayer.taxYear === 2026 && input.form1099G?.length) {
    const singleYearRefundWorksheet = input.taxableRefundWorksheet !== undefined && input.taxableStateRefundRecoveries === undefined;
    assertObserved2026StateTaxRefundDates(input.form1099G, currentLocalCivilDate(), context?.asOfDate, singleYearRefundWorksheet);
  }
  assertObservedCombinedMortgageRecovery(input, context?.asOfDate);
  const cashFarmReceipts = input.scheduleF?.agriculturalPaymentSources?.payments;
  if (input.taxpayer.taxYear === 2026 && input.scheduleF?.accountingMethod === "cash" && cashFarmReceipts?.length) {
    assertObserved2026CashFarmReceiptDates(cashFarmReceipts, currentLocalCivilDate(), context?.asOfDate);
  }
  // Validate retained actual row packets even when Schedule A is not selected.
  input.w2s.forEach((w2, index) => {
    const packet = (w2 as typeof w2 & { stateLocalSources?: unknown }).stateLocalSources;
    if (packet !== undefined) assertW2StateLocalSources(input, index, packet);
  });
  const returnYear = input.taxpayer.taxYear;
  const scheduleK1SourceIssue = getFutureScheduleK1SourceIssue(returnYear, input.scheduleK1, input.scheduleK1Form1041);
  if (scheduleK1SourceIssue) {
    getConstants(returnYear);
    throw new Error(scheduleK1SourceIssue);
  }
  for (const [formName, statements] of [
    ["Form W-2", input.w2s],
    ["Form 1099-INT", input.form1099Int],
    ["Form 1099-DIV", input.form1099Div],
    ["Form 1099-MISC", input.form1099Misc],
    ["Form 1099-NEC", input.form1099Nec],
    ["Form W-2G", input.formW2G ?? []],
    ["Form 1099-K", input.form1099K ?? []],
    ["Form RRB-1099", input.formRRB1099 ?? []],
    ["Form 1098-E", input.form1098E ?? []],
  ] as const) {
    const mismatch = statements.find(statement => statement.taxYear !== undefined && statement.taxYear !== returnYear);
    if (mismatch) {
      // A corrected statement cannot make an unavailable rule pack usable.
      getConstants(returnYear);
      throw new Error(`${formName} source year ${mismatch.taxYear} must match the ${returnYear} return`);
    }
  }
  assertDistinctFederalW2Originals(input);
  const mismatchedSsa = input.formSSA1099?.find(original =>
    original.sourceTaxYear !== undefined && original.sourceTaxYear !== returnYear,
  );
  if (mismatchedSsa) {
    getConstants(returnYear);
    throw new Error(`Form SSA-1099 source year ${mismatchedSsa.sourceTaxYear} must match the ${returnYear} return`);
  }
  if (claimOfRightStage(input)) return calculateFederalTaxForSources(input);
  const claim = calculateClaimOfRightSources(input);
  if (input.scheduleC?.sourceFacts?.section45WSecondYear !== undefined) {
    if (claim || (input as FederalInputWithOhioSchoolProof)[ohioSchoolScheduleAPaymentProof]) {
      throw new Error("Second-year Section 45W depreciation requires separately reconciled staged tax-base computations for this return.");
    }
    return calculateFederalTaxForSources(input, context?.asOfDate ?? currentLocalCivilDate());
  }
  if (!claim) return compareAutomaticReitCashDeduction(input, calculateFederalTaxForSources(input));
  if (input.form7206?.plans?.some(plan => plan.marketplaceCoverage === true)) throw new Error("Repaid earlier-year income with Marketplace worksheets needs a separate method");
  if (claim.eligibleAmount.isZero()) return { ...calculateFederalTaxForSources(input), claimOfRight: { ...claim, method: "not_deductible" } };
  // Both stages must complete, so a single entered worksheet figure cannot match both.
  if (input.form2210?.calculationMethod === "annualized" || input.form2210?.returnPaidInFullDate !== undefined || (input.form8814?.length ?? 0) > 0) throw new Error("Repaid earlier-year income with Schedule AI, an early-return payment date or Form 8814 needs a separate method");
  const deduction = calculateFederalTaxForSources(withClaimOfRightStage(input, { deduction: claim.eligibleAmount, credit: d("0") }));
  const credit = calculateFederalTaxForSources(withClaimOfRightStage(input, { deduction: d("0"), credit: claim.availableCredit }));
  if (deduction.deductionUsed !== "itemized" && claim.availableCredit.isZero()) return { ...credit, claimOfRight: { ...claim, method: "no_benefit" } };
  return claimOfRightNetRefund(credit).gt(claimOfRightNetRefund(deduction))
    ? { ...credit, claimOfRight: { ...claim, method: "credit" } } : { ...deduction, claimOfRight: { ...claim, method: "deduction" } };
}

/** Spec: itemized-deduction-limit.yaml, automatic-reit-cash-election. */
function compareAutomaticReitCashDeduction(input: TaxYearInput, itemized: TaxReturnResult): TaxReturnResult {
  if (itemized.taxYear !== 2026 || itemized.filingStatus !== "single"
    || (input.deductionElection ?? "automatic") !== "automatic" || itemized.deductionUsed !== "itemized"
    || !itemized.standardDeductionWorksheet?.eligibleForStandardDeduction || !itemized.itemizedDeductionReduction?.gt(0)
    || input.priorYear || input.charitableCarryoverSources || input.k1CharitableSources || input.qbiLossSources
    || input.netOperatingLoss || input.form172 || input.form982NolSources
    || input.form1095A.length || input.form8962 || input.form7206 || input.form8615) return itemized;

  const qbi = itemized.form8995A;
  const calculationDate = currentLocalCivilDate();
  // Schedule B retains cents, while Form 8995-A line 17 rounds the aggregate.
  if (!qbi?.qualifiedReitDividends.gt(0) || qbi.businesses.length || qbi.ptpBusinesses.length
    || !qbi.cooperativeDPAD.isZero() || input.scheduleK1.length || input.scheduleK1Form1041.length
    || input.form1099Div.some(statement =>
      !d(statement.ordinaryDividends).eq(resolveQualifiedReitBox5(statement, itemized.taxYear, calculationDate)))
    || !sum(...input.form1099Div.map(statement => d(statement.ordinaryDividends))).eq(itemized.totalDividends)
    || !roundDollar(itemized.totalDividends).eq(qbi.qualifiedReitDividends)
    || !itemized.totalIncome.eq(itemized.totalDividends)
    || [itemized.totalWages, itemized.totalInterest, itemized.taxExemptInterest, itemized.qualifiedDividends,
      itemized.iraDistributionsGross, itemized.pensionDistributionsGross, itemized.socialSecurityBenefitsGross,
      itemized.capitalGainLoss, itemized.otherIncome, itemized.adjustmentsToIncome].some(amount => !amount.isZero())) return itemized;

  const charity = itemized.scheduleA;
  const positiveDonations = input.donations.filter(donation => d(donation.amount).gt(0));
  if (!charity?.charitableCurrentCash.gt(0) || !charity.totalItemized.eq(charity.charitableCurrentCash)
    || !charity.nonitemizerCharitableDeduction.gt(0) || !itemized.carryforwards.charitableContributions.isZero()
    || !positiveDonations.length || !positiveDonations.every(donation => donation.type === "cash"
      && donation.qualifiedOrganization === true && donation.supportingOrganization === false
      && donation.donorAdvisedFund === false && resolveCharitableRecipient(donation, itemized.taxYear).percentageCategory === "fifty-percent")) return itemized;

  const penaltyFacts = input.form2210;
  const penalty = itemized.form2210;
  if (penaltyFacts?.priorYearTaxStatus !== "no-tax-liability" || penaltyFacts.calculationMethod !== "regular"
    || penaltyFacts.withholdingMethod !== "equal-installments" || penaltyFacts.farmerOrFisher !== false
    || penaltyFacts.waiverRequested || penaltyFacts.returnFiledDate || penaltyFacts.returnPaidInFullDate || input.scheduleH
    || penaltyFacts.withholdingPayments?.length || penaltyFacts.priorYearCreditPayments?.length || penaltyFacts.returnPayments?.length
    || !penalty?.sourceFactsVerified || !penalty.safeHarborMet || !penalty.requiredAnnualPayment.isZero()
    || !penalty.penalty.isZero() || penalty.requiresForm2210) return itemized;

  const standard = calculateFederalTaxForSources({ ...input, deductionElection: "standard" });
  const itemizedBalance = itemized.refund.minus(itemized.amountOwed);
  const standardBalance = standard.refund.minus(standard.amountOwed);
  const useStandard = standardBalance.gt(itemizedBalance);
  const winner = useStandard ? standard : itemized;
  const audit = new AuditTrail();
  audit.record("Deduction Selection", "automatic-comparison", "Automatic selection by completed return balance",
    useStandard ? standardBalance : itemizedBalance,
    useStandard ? "Standard return has the higher refund less amount owed" : "Itemized return has the higher refund less amount owed or ties",
    { "Itemized refund less amount owed": itemizedBalance, "Standard refund less amount owed": standardBalance });
  return { ...winner, allLines: [...winner.allLines, ...audit.getLines()] };
}

function calculateFederalTaxForSources(input: TaxYearInput, section45WSecondYearAsOfDate?: string): TaxReturnResult {
  const section45WCurrentRequested = input.form8936?.commercialCleanVehicleCurrentCredit !== undefined;
  if (section45WCurrentRequested && (input.netOperatingLoss || input.form172 || input.scheduleJ
    || claimOfRightStage(input) || input.form2210?.calculationMethod === "annualized")) {
    throw new Error("Current Section 45W credit requires separately reconciled staged tax-base computations for this return.");
  }
  if (input.k1CharitableSources && (input.form982NolSources
    || [input.priorYear?.nolCarryforward, input.priorYear?.excessBusinessLossNOL,
      ...(input.scheduleK1Form1041 ?? []).map(row => row.finalYearNOLCarryover)].some(value => !d(value).isZero()))) {
    throw new Error("K1 charitable NOL coordination requires its original source replay method");
  }
  if (input.deductionElection === "nonitemized" && (input.netOperatingLoss || input.form172)
    && !usesDeterminedCharitableNolOrigins(input)
    && !(input.form172 && input.netOperatingLoss?.vintages?.length === 0
      && input.netOperatingLoss.alternativeTax?.vintages?.length === 0 && !input.form982NolSources
      && calculateForm172CharitableSources(input)?.sourceKind === "current")) {
    throw new Error("Explicit nonitemized NOL coordination requires its separate source method");
  }
  validateQofDispositionFacts(input.qofDispositionFacts, input.taxpayer.taxYear);
  assertNoDerivedCapitalFields(input);
  calculateQofInclusion(input);
  // Spec: cod-bankruptcy-source-admission.yaml. Legacy exclusion amounts and
  // elections do not prove eligibility, attribute ownership or complete history.
  const principalResidence = calculateCodPrincipalResidenceReduction(input);
  if (principalResidence) input = { ...input, codExclusion: principalResidence.codExclusion };
  const codClaim = input.codExclusion;
  if (!input.form982NolSources && !principalResidence && codClaim && (codClaim.bankruptcy || codClaim.electBasisReductionFirst
    || (codClaim.insolvency && d(codClaim.insolvency.totalLiabilities).gt(d(codClaim.insolvency.totalAssets)))
    || !d(codClaim.qualifiedPrincipalResidence?.dischargedAmount).isZero()
    || !d(codClaim.qualifiedFarmExclusion).isZero() || !d(codClaim.qualifiedRealPropertyBusinessExclusion).isZero())) {
    throw new Error("COD exclusions require actual complete original debt, eligibility, case history and vintage attribute source records");
  }
  if (input.form982AttributeSources && !input.form982NolSources) throw new Error("COD later attributes require actual complete original debt and NOL sources");
  if (input.form982NolSources) calculateCodNolReduction(input);
  const marketplace = input.form7206?.plans?.some(plan => plan.marketplaceCoverage === true && plan.premiumTaxCreditInvolved === true);
  if (input.scheduleC?.sourceFacts?.section45WSecondYear !== undefined) {
    const historicalNol = [input.priorYear?.nolCarryforward, input.priorYear?.excessBusinessLossNOL].some(amount => !d(amount).isZero());
    if (section45WSecondYearAsOfDate === undefined || marketplace || input.netOperatingLoss || input.form172 || historicalNol
      || input.scheduleJ || input.codExclusion || input.form982NolSources || input.qofDispositionFacts
      || input.form2210?.calculationMethod === "annualized") {
      throw new Error("Second-year Section 45W depreciation requires separately reconciled staged tax-base computations for this return.");
    }
    return calculateFederalTaxCore(input, undefined, undefined, undefined, section45WSecondYearAsOfDate);
  }
  if (!marketplace) return calculateFederalTaxWithNol(input);
  if (section45WCurrentRequested) throw new Error("Current Section 45W credit requires separately reconciled Marketplace health deduction and premium credit computations.");
  if (![2025,2026].includes(input.taxpayer.taxYear)) throw new Error("Marketplace health coordination supports actual2025 and2026 sources.");
  const familySources = calculateMarketplaceCoverageFamilySources(input);
  if (calculateMarketplaceActualPaidSources(input)) {
    const candidate = calculateFederalTaxWithNol(input, { stage: 'actual-paid' });
    const payment = calculateMarketplaceActualPaidRepayment(input, candidate, 'candidate').reportedPayment;
    const result = payment ? calculateFederalTaxWithNol(input, { stage: 'actual-paid', actualPaidAdjustment: payment }) : candidate;
    result.marketplaceActualPaidRepaymentHealth = calculateMarketplaceActualPaidRepayment(input, result);
    result.allLines.push(...result.marketplaceActualPaidRepaymentHealth.lines);
    return result;
  }
  if (calculateMarketplaceActualCashSources(input)) {
    const result = calculateFederalTaxWithNol(input, { stage: 'actual-cash' });
    result.marketplaceActualCashHealth = calculateMarketplaceActualCashHealth(input, result);
    result.allLines.push(...result.marketplaceActualCashHealth.lines);
    return result;
  }
  const bindingOwnerFullRepayment = hasBindingOwnerFullRepaymentSources(input);
  if (bindingOwnerFullRepayment || familySources?.some(plan => plan.months.some(row => row.ownNoncoverageAdvance.gt(0)))) {
    // This is an internal ordinary-premium candidate, never an entered credit
    // or repayment. Acceptance depends on the completed actual final return.
    const result = calculateFederalTaxWithNol(input, { stage: "full-repayment" });
    const exactAdvances = bindingOwnerFullRepayment
      ? sum(...input.form1095A.flatMap(policy => policy.monthlyPremiums.map(row => d(row.advancePremiumTaxCredit))))
      : sum(...familySources!.flatMap(plan => plan.months.map(row => row.ownAdvance)));
    if (!bindingOwnerFullRepayment && result.form8962 && !exactAdvances.eq(result.form8962.advancePTCTotal)) {
      const reportedPayment = calculateMarketplaceReportedRepaymentPayment(input, result, "candidate");
      const paidResult = calculateFederalTaxWithNol(input, { stage: "full-repayment", reportedPayment });
      paidResult.marketplaceReportedRepaymentHealth = calculateMarketplaceReportedRepaymentPayment(input, paidResult);
      paidResult.allLines.push(...paidResult.marketplaceReportedRepaymentHealth.lines);
      return paidResult;
    }
    result.marketplaceFullRepaymentHealth = calculateMarketplaceFullAdvanceRepayment(input, result);
    result.allLines.push(...result.marketplaceFullRepaymentHealth.lines);
    return result;
  }
  // Discover the passive special method from actual Form8582 PartI in the first
  // canonical pass; do not infer its net-loss condition from raw property signs.
  const kinds: MarketplaceOrderedKind[] = ["passive"];
  if (d(input.adjustments?.iraDeduction).gt(0) && !input.iraDeductionWorksheet) throw new Error("Pub974 ordered IRA claims require actual contribution and participation sources.");
  if (input.iraDeductionWorksheet && (input.iraDeductionWorksheet.primaryIsActiveParticipant || input.iraDeductionWorksheet.spouseIsActiveParticipant)) kinds.push("ira");
  if ((input.savingsBondRedemptions?.length ?? 0) > 0) kinds.push("bond");
  if (input.studentLoanInterestFacts || (input.form1098E?.length ?? 0) > 0 || d(input.adjustments?.studentLoanInterest).gt(0)) {
    if (!input.studentLoanInterestFacts) throw new Error("Pub974 ordered student-loan claims require actual borrower and loan sources.");
    kinds.push("studentLoan");
  }
  let ordered: MarketplaceOrderedState = { kinds };
  let historicalLimit: MarketplaceHealthLimitResult | undefined;
  const completeNonspecifiedStop = (initial: MarketplaceInterim): TaxReturnResult => {
    const fixed = calculateMarketplaceHealthDeduction({ input, groups: initial.groups, credit: initial.credit });
    // P/7206 explicitly stops before the special ordering. Recalculate actual
    // ordinary claims at the fixed nonspecified amount, with no retained state.
    const result = calculateFederalTaxWithNol(input, { stage: "final", deduction: fixed });
    if (!result.form8962 || result.form8962.orderedDeductionInterim) throw new Error("Pub974 nonspecified stop requires the actual final credit.");
    const final = calculateMarketplaceHealthDeduction({ input, groups: initial.groups, credit: result.form8962 });
    if (!final.specifiedDeduction.isZero() || !final.nonspecifiedDeduction.eq(fixed.nonspecifiedDeduction)
      || !result.schedule1?.seHealthInsurance.eq(roundDollar(final.nonspecifiedDeduction))) throw new Error("Pub974 stopped deduction must reconcile its completed actual business claims.");
    for (const owner of ["primary", "spouse"] as const) {
      const actual = final.businesses.filter(row => row.accountHolder === owner);
      const premiums = sumSourceMoney(...actual.map(row => row.specifiedPremiums), ...(result.form7206?.businesses ?? []).filter(row => row.accountHolder === owner).map(row => row.eligiblePremiums));
      if (roundDollar(sumSourceMoney(...actual.flatMap(row => [row.nonspecifiedDeduction, row.allocatedCredit]))).gt(roundDollar(premiums))) {
        throw new Error("Pub974 stopped deduction and credit exceed the actual owner's premium sources; separate coverage-family coordination is required.");
      }
    }
    result.marketplaceHealthInsurance = { ...final, step2Credit: result.form8962.ptcAllowed,
      finalCredit: result.form8962.ptcAllowed, maximumDeduction: final.nonspecifiedDeduction };
    result.allLines.push(...final.lines);
    return result;
  };
  if (input.taxpayer.taxYear === 2025) {
    const initial = calculateFederalTaxWithNol(input, { stage: "worksheet-w", ordered });
    if (calculateMarketplaceNonspecifiedStop(initial.groups)) return completeNonspecifiedStop(initial);
    if (!initial.passiveSpecialRequired) kinds.splice(kinds.indexOf("passive"), 1);
    historicalLimit = calculateMarketplaceHealthLimit({ taxYear: 2025, filingStatus: input.taxpayer.filingStatus, groups: initial.groups,
      householdIncomeAfterW: initial.credit.canonicalTaxpayerModifiedAGI.plus(d(input.form8962?.requiredFilingDependentsModifiedAGI)), federalPovertyLine: initial.credit.federalPovertyLine });
  }
  let intermediate = calculateFederalTaxWithNol(input, { stage: "maximum", historicalLimit, ordered, orderedDeductionInterim: kinds.length > 0 });
  if (calculateMarketplaceNonspecifiedStop(intermediate.groups)) return completeNonspecifiedStop(intermediate);
  if (kinds.includes("passive") && !intermediate.passiveSpecialRequired) kinds.splice(kinds.indexOf("passive"), 1);
  let deduction: MarketplaceHealthDeductionResult = calculateMarketplaceHealthDeduction({ input, groups: intermediate.groups, credit: intermediate.credit, historicalLimit });
  const orderedAmounts: { kind: MarketplaceOrderedKind; amount: Decimal }[] = [];
  const orderedAudit = new AuditTrail();
  for (const [index, kind] of kinds.entries()) {
    // Compute one next worksheet at the preceding Step3 health amount. Earlier
    // completed worksheets stay fixed; later claims stay excluded from income.
    const next = calculateFederalTaxWithNol(input, { stage: "ordered", deduction, ordered: { ...ordered, calculating: kind } });
    const value = next.deductions[kind];
    if (!value) throw new Error(`Pub974 actual ordered ${kind} worksheet is incomplete.`);
    ordered = { ...ordered, [kind]: value };
    const amount = kind === "passive" ? next.deductions.passive?.allowedLoss
      : kind === "ira" ? next.deductions.ira?.totalDeduction
      : kind === "bond" ? next.deductions.bond?.excludableSavingsBondInterest : next.deductions.studentLoan?.result.deduction;
    if (!amount || !amount.isFinite() || amount.lt(0)) throw new Error("Pub974 ordered deduction must be finite and nonnegative.");
    orderedAmounts.push({ kind, amount });
    orderedAudit.record("Pub974 Ordered Deductions", kind, "Interim ordered deduction or exclusion", amount,
      "Actual next worksheet using preceding Step3 health; retained unless finalStep2 requires ordinary no-credit refiguring",
      { "Preceding Step3 health": roundDollar(sumSourceMoney(deduction.specifiedDeduction, deduction.nonspecifiedDeduction)),
        "Auxiliary Step2 percentage": intermediate.credit.fplPercentageForTable,
        "Auxiliary actual household income": intermediate.credit.modifiedAGI });
    if (historicalLimit) historicalLimit = calculateMarketplaceHealthLimit({ taxYear: 2025, filingStatus: input.taxpayer.filingStatus,
      groups: intermediate.groups, householdIncomeAfterW: historicalLimit.householdIncomeAfterW,
      federalPovertyLine: historicalLimit.federalPovertyLine, orderedDeductions: orderedAmounts });
    intermediate = calculateFederalTaxWithNol(input, { stage: "maximum", historicalLimit, ordered, orderedDeductionInterim: index < kinds.length - 1 });
    deduction = calculateMarketplaceHealthDeduction({ input, groups: intermediate.groups, credit: intermediate.credit, historicalLimit });
  }
  const ordinary = deduction.method.startsWith("ordinary-no-ptc-");
  // Pub974 Simplified Step2: when the final iteration is ineligible, stop this
  // method and refigure the listed deductions using actual ordinary Form7206.
  let reentered = false;
  if (ordinary) {
    // This is a private eligibility probe, so a supplied final source MAGI is
    // reconciled only after choosing the method actually used on the return.
    const refigured = calculateFederalTaxWithNol(input, { stage: "ordered", deduction });
    if (refigured.credit.taxpayerEligible) {
      deduction = calculateMarketplaceHealthReentry({ input, groups: refigured.groups,
        credit: refigured.credit, ordinaryDeduction: deduction });
      intermediate = refigured;
      reentered = true;
    }
  }
  const result = calculateFederalTaxWithNol(input, { stage: "final", deduction, ordered: ordinary ? undefined : ordered });
  if (ordinary && !reentered && kinds.length) orderedAudit.record("Pub974 Ordered Deductions", "ordinary-refigure", "Ordinary health deduction used to refigure all listed claims",
    roundDollar(sumSourceMoney(deduction.specifiedDeduction, deduction.nonspecifiedDeduction)), "FinalStep2 ineligible: discard retained interim claims and recalculate ordinary source worksheets");
  if (!result.form8962 || result.form8962.orderedDeductionInterim) throw new Error("Pub974 final premium tax credit is incomplete.");
  if (ordinary && !reentered && result.form8962.taxpayerEligible) throw new Error("Pub974 ordinary-method eligibility changed after the actual refiguring calculation.");
  const finalAllocation = calculateMarketplaceHealthDeduction({ input, groups: intermediate.groups, credit: result.form8962, historicalLimit });
  if (roundDollar(sumSourceMoney(deduction.specifiedDeduction, ...finalAllocation.businesses.map(row => row.allocatedCredit)))
    .gt(roundDollar(sumSourceMoney(...deduction.businesses.map(row => row.specifiedPremiums))))) throw new Error("Pub974 final deduction plus actual allocated credit exceeds source premiums.");
  result.marketplaceHealthInsurance = { ...deduction, step2Credit: intermediate.credit.ptcAllowed, finalCredit: result.form8962.ptcAllowed,
    maximumDeduction: sumSourceMoney(deduction.maximumSpecifiedDeduction, deduction.nonspecifiedDeduction) };
  result.allLines.push(...(historicalLimit?.lines ?? []), ...(reentered ? [] : orderedAudit.getLines()), ...deduction.lines);
  return result;
}

type MarketplaceOrderedKind = "passive" | "ira" | "bond" | "studentLoan";
interface MarketplaceOrderedState {
  kinds: MarketplaceOrderedKind[];
  calculating?: MarketplaceOrderedKind;
  passive?: ReturnType<typeof calculateForm8582>;
  ira?: NonNullable<TaxReturnResult["iraDeductionWorksheet"]>;
  bond?: Form8815Result;
  studentLoan?: { result: ReturnType<typeof calculateStudentLoanInterestDeduction>; modifiedAgi: Decimal };
}
type MarketplaceContext = ({ stage: "actual-paid"; actualPaidAdjustment?: MarketplaceActualPaidAdjustment } | { stage: "actual-cash" } | { stage: "full-repayment"; reportedPayment?: MarketplaceReportedRepaymentPayment } | { stage: "worksheet-w" } | { stage: "maximum"; historicalLimit?: MarketplaceHealthLimitResult }
  | { stage: "ordered"; deduction: MarketplaceHealthDeductionResult }
  | { stage: "final"; deduction: MarketplaceHealthDeductionResult }) & { ordered?: MarketplaceOrderedState; orderedDeductionInterim?: boolean };
interface MarketplaceInterim {
  passiveSpecialRequired: boolean;
  groups: MarketplaceHealthPremiumGroup[];
  credit: ReturnType<typeof calculatePremiumTaxCreditReturn>;
  deductions: Omit<MarketplaceOrderedState, "kinds" | "calculating">;
}
function calculateFederalTaxWithNol(input: TaxYearInput, marketplace: MarketplaceContext & { stage: "worksheet-w" | "maximum" | "ordered" }): MarketplaceInterim;
function calculateFederalTaxWithNol(input: TaxYearInput, marketplace?: MarketplaceContext & { stage: "final" | "full-repayment" | "actual-cash" | "actual-paid" }): TaxReturnResult;
function calculateFederalTaxWithNol(input: TaxYearInput, marketplace?: MarketplaceContext): TaxReturnResult | MarketplaceInterim {
  if (input.form172 && !input.netOperatingLoss) throw new Error("Form172 requires the actual complete prior regular and separate AMT carry packet");
  const complete = (worksheet?: NetOperatingLossReturnResult): TaxReturnResult | MarketplaceInterim => {
    const context = worksheet ? { stage: "final" as const, deduction: worksheet.deduction, modified: false as const, worksheet } : undefined;
    return marketplace && marketplace.stage !== "final" && marketplace.stage !== "full-repayment" && marketplace.stage !== "actual-cash" && marketplace.stage !== "actual-paid"
      ? calculateFederalTaxCore(input, marketplace, undefined, context)
      : calculateFederalTaxCore(input, marketplace, undefined, context);
  };
  if (!input.netOperatingLoss) return complete();
  // A statutory NOL replay recomputes enabled claims rather than freezing a
  // Pub974 retained amount into a different AGI. Future ordered claims stay
  // omitted; only actual final income retains completed Pub974 amounts.
  const retained = marketplace?.ordered;
  const refigured = retained && marketplace ? { ...marketplace, ordered: { kinds: retained.kinds.filter(kind =>
    retained[kind] === undefined && retained.calculating !== kind) } } : marketplace;
  const worksheet = calculateNetOperatingLossReturn(input, (deduction, modified, purpose, charitableContributionLimit, sourceInput) =>
    calculateFederalTaxCore(sourceInput ?? input, sourceInput ? undefined : purpose === "final" ? marketplace : refigured, undefined, { stage: "income", deduction, modified, charitableContributionLimit }),
  (deduction, modified, charitableContributionLimit, actualRegularNol, actualRegularDeductionMethod, actualRegularQbiDeduction, sourceInput) => calculateFederalTaxCore(sourceInput ?? input, sourceInput ? undefined : modified ? refigured : marketplace, undefined,
    { stage: "alternative-income", deduction, modified, charitableContributionLimit, actualRegularNol, actualRegularDeductionMethod, actualRegularQbiDeduction }));
  if (!worksheet.calculationComplete || worksheet.deduction === undefined) throw new Error("Actual NOL calculation is incomplete");
  return complete(worksheet);
}
type ForeignTaxHypotheticalRequest = { purpose: "foreign-deduction-carryover" };
type NolReturnContext = { stage: "income" | "alternative-income"; deduction: Decimal; modified: boolean; charitableContributionLimit?: CharitableNolContributionLimit;
  actualRegularNol?: import("./forms/net-operating-loss.js").NetOperatingLossResult;
  actualRegularDeductionMethod?: NolIncomeContext["deductionUsed"]; actualRegularQbiDeduction?: Decimal }
  | { stage: "final"; deduction: Decimal; modified: false; worksheet: NetOperatingLossReturnResult };
function calculateFederalTaxCore(input: TaxYearInput, marketplace: MarketplaceContext | undefined, hypothetical: undefined, nol: NolReturnContext & { stage: "income" }): NolIncomeContext;
function calculateFederalTaxCore(input: TaxYearInput, marketplace: MarketplaceContext | undefined, hypothetical: undefined, nol: NolReturnContext & { stage: "alternative-income" }): NolAlternativeIncomeContext;
function calculateFederalTaxCore(input: TaxYearInput, marketplace: (MarketplaceContext & { stage: "final" | "full-repayment" | "actual-cash" | "actual-paid" }) | undefined, hypothetical?: undefined, nol?: NolReturnContext & { stage: "final" }, section45WSecondYearAsOfDate?: string): TaxReturnResult;
function calculateFederalTaxCore(input: TaxYearInput, marketplace: undefined, hypothetical: ForeignTaxHypotheticalRequest): ForeignTaxHypotheticalContext;
function calculateFederalTaxCore(input: TaxYearInput, marketplace: MarketplaceContext & { stage: "worksheet-w" | "maximum" | "ordered" }, hypothetical?: undefined, nol?: NolReturnContext & { stage: "final" }): MarketplaceInterim;
function calculateFederalTaxCore(input: TaxYearInput, marketplace?: MarketplaceContext & { stage: "final" | "full-repayment" | "actual-cash" | "actual-paid" }): TaxReturnResult;
function calculateFederalTaxCore(sourceInput: TaxYearInput, marketplace?: MarketplaceContext, hypothetical?: ForeignTaxHypotheticalRequest, nol?: NolReturnContext, section45WSecondYearAsOfDate?: string): TaxReturnResult | MarketplaceInterim | ForeignTaxHypotheticalContext | NolIncomeContext | NolAlternativeIncomeContext {
  validateForeignTaxDeductionScope(sourceInput);
  const ordered = marketplace?.ordered;
  const calculateOrdered = (kind: MarketplaceOrderedKind) => !ordered?.kinds.includes(kind) || ordered.calculating === kind || ordered[kind] !== undefined;
  const year = sourceInput.taxpayer.taxYear;
  const constants = getConstants(year);
  const today = currentLocalCivilDate();
  const { businessInput: input, form8919NecSource } = reconcileForm8919NecSources(sourceInput, today);
  if (year === 2026 && input.form3903 && input.form2555) {
    throw new Error("Form 3903 and Form 2555 require a separate allocation from the original foreign income and moving expense records.");
  }
  if (input.form3903?.taxYear === 2026 && input.form3903.moves.some(move => move.accountHolder === "spouse")
    && (!input.taxpayer.spouse || input.taxpayer.filingStatus !== "married_filing_jointly")) {
    throw new Error("Spouse moving expenses require the spouse on an actual joint return.");
  }
  const filingStatus = input.taxpayer.filingStatus as FilingStatus;
  const educationCreditRecapture = (sourceInput as FederalInputWithEducationRecapture)[educationRecaptureCalculation];
  const saverCreditSources = input.form8880
    ? readForm8880AnnualSources(
      input.form8880, year, filingStatus === "married_filing_jointly", Boolean(input.taxpayer.spouse), input.standardDeductionFacts,
      {
        taxpayer: input.taxpayer,
        form1099R: input.form1099R,
        hasForm8606: Boolean(input.form8606 || input.form8606ByOwner || input.iraBasisSources),
        form8915F: input.form8915F,
      },
    )
    : undefined;
  if (year === 2025 && input.form8880 && !input.form8880.sourceFacts2026
    && input.form1099R?.some(form => form.taxYear === year && !form.iraSepSimple
      && form.distributionCode?.trim() === "1" && d(form.grossDistribution).gt(0))) {
    const { primaryRecentDistributions, spouseRecentDistributions } = input.form8880;
    const line4Totals = filingStatus === "married_filing_jointly"
      ? [primaryRecentDistributions, spouseRecentDistributions]
      : [primaryRecentDistributions];
    if (line4Totals.some(total => total === undefined || d(total).lt(0))) {
      throw new Error("2025 Form 8880 requires confirmed nonnegative testing-period Line 4 totals for each filing column");
    }
  }
  const audit = new AuditTrail();
  const principalResidence = calculateCodPrincipalResidenceReduction(input);
  if (principalResidence) audit.merge(principalResidence.lines);
  if (nol?.stage === "final") audit.merge(nol.worksheet.lines);

  // ═══════════════════════════════════════════════════════════
  // Pre-aggregate input arrays in single passes to avoid
  // repeated iterations over the same arrays throughout the
  // calculation. Each array is walked once; every field needed
  // later is accumulated into a summary object.
  // ═══════════════════════════════════════════════════════════

  // ── W-2 aggregation (single pass) ──
  const w2Agg = (() => {
    let ssWages = new Decimal(0);
    let ssTips = new Decimal(0);
    let wages = new Decimal(0);
    let federalWithheld = new Decimal(0);
    let statePlusLocal = new Decimal(0);
    for (const w2 of input.w2s) {
      ssWages = ssWages.plus(d(w2.socialSecurityWages));
      ssTips = ssTips.plus(d(w2.socialSecurityTips));
      wages = wages.plus(d(w2.wages));
      federalWithheld = federalWithheld.plus(d(w2.federalWithheld));
      statePlusLocal = statePlusLocal.plus(d(w2.stateTaxWithheld)).plus(d(w2.localTaxWithheld));
    }
    return { ssWages, ssTips, wages, federalWithheld, statePlusLocal };
  })();

  const hasVerifiedDirectDividendCohort = year === 2026
    && input.form1099Div.some(row => row.directQualifiedDividendFacts2026 && d(row.qualifiedDividends).gt(0));
  // ── 1099-DIV original checks and aggregation ──
  const divAgg = (() => {
    let exemptInterestDividends = new Decimal(0);
    let qualifiedDividends = new Decimal(0);
    let section199ADividends = new Decimal(0);
    let section1250Gain = new Decimal(0);
    let collectiblesGain = new Decimal(0);
    let foreignTaxPaid = new Decimal(0);
    let federalWithheld = new Decimal(0);
    const reitOriginals = new Set<string>();
    const directQualifiedOriginals = new Set<string>();
    const calculationDate = year === 2026 ? currentLocalCivilDate() : "";
    const dividendContext = { taxYear: year, filingStatus, spousePresent: input.taxpayer.spouse !== undefined, asOfDate: calculationDate };
    for (const [index, f] of input.form1099Div.entries()) {
      const reportedQualified = d(f.qualifiedDividends);
      if (reportedQualified.lt(0)) {
        // Preserve the separate actual REIT-source reconciliation when both boxes are present.
        resolveQualifiedReitBox5(f, year, calculationDate);
        throw new Error(`Form 1099-DIV statement ${index + 1}: Box 1b cannot be negative.`);
      }
      if (reportedQualified.gt(0) && reportedQualified.gt(d(f.ordinaryDividends))) {
        throw new Error(`Form 1099-DIV statement ${index + 1}: Box 1b cannot exceed Box 1a.`);
      }
    }
    for (const [index, f] of input.form1099Div.entries()) {
      const qualifiedReit = resolveQualifiedReitBox5(f, year, calculationDate);
      exemptInterestDividends = exemptInterestDividends.plus(d(f.exemptInterestDividends));
      const direct = resolveDirectQualifiedDividend(f, dividendContext, directQualifiedOriginals);
      if (direct.determination) audit.merge(direct.determination.lines);
      qualifiedDividends = qualifiedDividends.plus(direct.amount);
      if (year === 2026 && f.directReitDividendFacts) {
        assertUniqueDirectReitDividend(f, filingStatus === "married_filing_jointly", reitOriginals);
        audit.record("Section 199A REIT", `dividend-${index + 1}`, "Qualified direct REIT dividend", qualifiedReit,
          "Actual distribution after reviewing the holding-period and related-payment rules");
      }
      section199ADividends = section199ADividends.plus(qualifiedReit);
      section1250Gain = section1250Gain.plus(d(f.section1250Gain));
      collectiblesGain = collectiblesGain.plus(d(f.collectiblesGain));
      foreignTaxPaid = foreignTaxPaid.plus(d(f.foreignTaxPaid));
      federalWithheld = federalWithheld.plus(d(f.federalWithheld));
    }
    return { exemptInterestDividends, qualifiedDividends, section199ADividends, section1250Gain, collectiblesGain, foreignTaxPaid, federalWithheld };
  })();

  // ── 1099-INT aggregation (single pass) ──
  const intAgg = (() => {
    let taxExemptInterest = new Decimal(0);
    let earlyWithdrawalPenalty = new Decimal(0);
    let foreignTaxPaid = new Decimal(0);
    let federalWithheld = new Decimal(0);
    for (const f of input.form1099Int) {
      taxExemptInterest = taxExemptInterest.plus(d(f.taxExemptInterest));
      earlyWithdrawalPenalty = earlyWithdrawalPenalty.plus(d(f.earlyWithdrawalPenalty));
      foreignTaxPaid = foreignTaxPaid.plus(d(f.foreignTaxPaid));
      federalWithheld = federalWithheld.plus(d(f.federalWithheld));
    }
    return { taxExemptInterest, earlyWithdrawalPenalty, foreignTaxPaid, federalWithheld };
  })();

  // ── 1099-MISC aggregation (single pass) ──
  const miscAgg = (() => {
    let otherIncome = new Decimal(0);
    let rents = new Decimal(0);
    let federalWithheld = new Decimal(0);
    for (const f of input.form1099Misc) {
      otherIncome = otherIncome.plus(d(f.otherIncome));
      rents = rents.plus(d(f.rents));
      federalWithheld = federalWithheld.plus(d(f.federalWithheld));
    }
    return { otherIncome, rents, federalWithheld };
  })();

  // ── 1099-NEC aggregation (single pass) ──
  const necAgg = (() => {
    let federalWithheld = new Decimal(0);
    for (const f of sourceInput.form1099Nec) {
      federalWithheld = federalWithheld.plus(d(f.federalWithheld));
    }
    return { federalWithheld };
  })();

  // ── Schedule K-1 aggregation (single pass over all 20+ needed fields) ──
  const k1Agg = (() => {
    let taxExemptInterest = new Decimal(0);
    let qualifiedDividends = new Decimal(0);
    let excessBusinessInterestPartnership = new Decimal(0);
    let investmentInterestExpense = new Decimal(0);
    let investmentIncome = new Decimal(0);
    let excessBusinessInterestIncomePartnership = new Decimal(0);
    let investmentExpenses = new Decimal(0);
    let charitableCash = new Decimal(0);
    let charitableCapitalGain30 = new Decimal(0);
    let charitableCapitalGain20 = new Decimal(0);
    let selfEmploymentEarnings = new Decimal(0);
    let guaranteedPayments = new Decimal(0);
    let section199AQualifiedReitDividends = new Decimal(0);
    let unrecapturedSection1250Gain = new Decimal(0);
    let collectiblesGain = new Decimal(0);
    let amtDepreciationAdjustment = new Decimal(0);
    let amtAdjustedGainOrLoss = new Decimal(0);
    let amtDepletion = new Decimal(0);
    let amtOtherItems = new Decimal(0);
    let foreignTaxPaid = new Decimal(0);
    let foreignTaxPassive = new Decimal(0);
    let foreignTaxGeneral = new Decimal(0);
    let passiveCount = 0;
    for (const k1 of input.scheduleK1) {
      const isSCorp = k1.entityType === "s_corporation";
      taxExemptInterest = taxExemptInterest.plus(d(k1.taxExemptInterest));
      qualifiedDividends = qualifiedDividends.plus(d(k1.qualifiedDividends));
      if (!isSCorp) excessBusinessInterestPartnership = excessBusinessInterestPartnership.plus(d(k1.excessBusinessInterest));
      investmentInterestExpense = investmentInterestExpense.plus(d(k1.investmentInterestExpense));
      investmentIncome = investmentIncome.plus(d(k1.investmentIncome));
      if (!isSCorp) excessBusinessInterestIncomePartnership = excessBusinessInterestIncomePartnership.plus(d(k1.excessBusinessInterestIncome));
      investmentExpenses = investmentExpenses.plus(d(k1.investmentExpenses));
      charitableCash = charitableCash.plus(d(k1.charitableCash));
      charitableCapitalGain30 = charitableCapitalGain30.plus(d(k1.charitableCapitalGain30));
      charitableCapitalGain20 = charitableCapitalGain20.plus(d(k1.charitableCapitalGain20));
      selfEmploymentEarnings = selfEmploymentEarnings.plus(d(k1.selfEmploymentEarnings));
      guaranteedPayments = guaranteedPayments.plus(d(k1.guaranteedPayments));
      section199AQualifiedReitDividends = section199AQualifiedReitDividends.plus(d(k1.section199AQualifiedReitDividends));
      unrecapturedSection1250Gain = unrecapturedSection1250Gain.plus(d(k1.unrecapturedSection1250Gain));
      collectiblesGain = collectiblesGain.plus(d(k1.collectiblesGain));
      amtDepreciationAdjustment = amtDepreciationAdjustment.plus(d(k1.amtDepreciationAdjustment));
      amtAdjustedGainOrLoss = amtAdjustedGainOrLoss.plus(d(k1.amtAdjustedGainOrLoss));
      amtDepletion = amtDepletion.plus(d(k1.amtDepletion));
      amtOtherItems = amtOtherItems.plus(d(k1.amtOtherItems));
      const ftpVal = d(k1.foreignTaxPaid);
      foreignTaxPaid = foreignTaxPaid.plus(ftpVal);
      const category = k1.foreignTaxCategory ?? "general";
      if (category === "passive") foreignTaxPassive = foreignTaxPassive.plus(ftpVal);
      else foreignTaxGeneral = foreignTaxGeneral.plus(ftpVal);
      if (k1.isPassiveActivity) passiveCount++;
    }
    return {
      taxExemptInterest, qualifiedDividends,
      excessBusinessInterestPartnership, investmentInterestExpense,
      investmentIncome, excessBusinessInterestIncomePartnership,
      investmentExpenses, charitableCash, charitableCapitalGain30,
      charitableCapitalGain20, selfEmploymentEarnings, guaranteedPayments,
      section199AQualifiedReitDividends,
      unrecapturedSection1250Gain, collectiblesGain,
      amtDepreciationAdjustment, amtAdjustedGainOrLoss, amtDepletion, amtOtherItems,
      foreignTaxPaid, foreignTaxPassive, foreignTaxGeneral, passiveCount,
    };
  })();

  // ═══════════════════════════════════════════════════════════
  // Phase 1: Income Assembly (Form 1040 Lines 1-9)
  // ═══════════════════════════════════════════════════════════

  // Bind the original IRA owner packet before admitting unresolved payer amounts.
  const iraBasisSources = calculateIraBasisSources(input);
  const iraObservationDate = (input as FederalInputWithRetirementDate)[retirementAsOfDate];
  const form1099R = calculateForm1099R(input.form1099R ?? [], {
    taxYear: year,
    asOfDate: iraObservationDate,
    qcdAnnualLimit: constants.qcd.annualLimit,
    hasValidatedIraBasisSources: iraBasisSources !== undefined,
    qcdReturnContext: year === 2026 ? input : undefined,
    isJointReturn: filingStatus === "married_filing_jointly",
    hasJointSpouse: filingStatus === "married_filing_jointly" && input.taxpayer.spouse !== undefined,
  });
  audit.merge(form1099R.lines);
  const hasUnreportedPayroll = input.form4137 !== undefined || input.form4137ByOwner !== undefined || input.form8919 !== undefined;
  const hasActualPayrollOwner = input.form4137?.accountHolder !== undefined || input.form8919?.accountHolder !== undefined;
  if (hasUnreportedPayroll && filingStatus === "married_filing_jointly"
    && (year >= 2026 || hasActualPayrollOwner) && input.w2s.some(w2 => w2.accountHolder === undefined)) {
    throw new Error("Actual W-2 owner attribution is required with separately owned unreported payroll");
  }
  if (hasUnreportedPayroll && year >= 2026 && input.w2s.some(w2 =>
    w2.socialSecurityWages === undefined || w2.socialSecurityTips === undefined)) {
    throw new Error("2026 unreported payroll requires actual W-2 Boxes3 and7, including known zero");
  }
  const payrollForOwner = (owner: "primary" | "spouse" | undefined) => {
    const wages = owner === undefined ? input.w2s : input.w2s.filter(w2 =>
      (w2.accountHolder ?? (filingStatus !== "married_filing_jointly" ? "primary" : undefined)) === owner);
    return {
      wages: sum(...wages.map(w2 => d(w2.socialSecurityWages))),
      tips: sum(...wages.map(w2 => d(w2.socialSecurityTips))),
    };
  };
  if (year >= 2026 && filingStatus === "married_filing_jointly"
    && ((input.form4137 && !input.form4137.accountHolder) || (input.form8919 && !input.form8919.accountHolder))) {
    throw new Error("2026 unreported payroll forms require actual taxpayer ownership");
  }
  const tipAsOfDate = (sourceInput as FederalInputWithForm4137Date)[form4137AsOfDate];
  const tipPayroll = calculateUnreportedTipPayroll(input, constants, tipAsOfDate === undefined ? undefined : { asOfDate: tipAsOfDate, today });
  const form4137 = tipPayroll.singular;
  audit.merge(tipPayroll.lines);
  const unreportedPayroll = payrollForOwner(input.form8919?.accountHolder);
  const sameOwnerTips = sum(...tipPayroll.forms.filter(form => !form.accountHolder || !input.form8919?.accountHolder || form.accountHolder === input.form8919.accountHolder).map(form => form.line10));
  const form8919 = input.form8919
    ? calculateForm8919(input.form8919, constants, {
      socialSecurityWagesAndTipsAlreadyReported: unreportedPayroll.wages,
      w2SocialSecurityTipsAlreadyReported: unreportedPayroll.tips,
      form4137SocialSecurityTipsAlreadyReported: sameOwnerTips,
    })
    : undefined;
  if (form8919) {
    audit.merge(form8919.lines);
  }

  // PartIII precedes wages, business profits, SE/QBI and PartII. Source binding
  // preserves amounts already reported and never fabricates a credit claim.
  const careProviders = [...(input.dependentCare?.providers ?? []), ...(input.dependentCareBenefits?.providers ?? [])];
  const hasPaidDependentCareProvider = () => careProviders.some(provider =>
    hasCareProviderDependentConflict(provider, input.taxpayer.dependents, d(provider.amountPaid)));
  const spouseDeathDate = input.standardDeductionFacts?.spouseDeathDate;
  const partIIISpouseDied = input.dependentCareBenefits?.spouseDiedDuringYear;
  if (year === 2026 && filingStatus === "married_filing_jointly"
    && partIIISpouseDied !== undefined && spouseDeathDate !== undefined
    && partIIISpouseDied !== (spouseDeathDate?.startsWith(`${year}-`) === true)) {
    throw new Error("Reconcile the Form 2441 Part III spouse death answer with the household death record.");
  }
  const form2441Benefits = input.dependentCareBenefits
    ? calculateForm2441Benefits({ taxYear: year, filingStatus, facts: input.dependentCareBenefits }) : undefined;
  if (form2441Benefits?.totalBenefitsApplied.gt(0) && hasPaidDependentCareProvider()) {
    throw new Error(CARE_DEPENDENT_PROVIDER_CONFLICT);
  }
  const careBenefitSources = calculateDependentCareBenefitSources(input, form2441Benefits);
  if (form2441Benefits) audit.merge(form2441Benefits.lines);
  const taxableCareBenefits = form2441Benefits?.taxableBenefits ?? new Decimal(0);
  audit.record("1040", "1e", "Taxable dependent-care benefits", taxableCareBenefits,
    "Form 2441 line 26 after subtracting actual benefits already in W2 Box1");

  // Line 1: Wages
  const totalWagesBeforeExclusion = w2Agg.wages
    .plus(tipPayroll.income)
    .plus(form8919?.line6 ?? new Decimal(0))
    .plus(form1099R.disabilityPensionWages);

  audit.record("1040", "1a", "W-2 wages", w2Agg.wages, "Sum W-2 box 1");
  audit.record("1040", "1c", "Unreported tips", tipPayroll.income, "Supported Form 4137 tips not included in line 1a");
  audit.record("1040", "1g", "Wages from Form 8919", form8919?.line6 ?? new Decimal(0), "Form 8919 line 6");

  // ── Form 2555: Foreign Earned Income Exclusion ────────
  // Compute before MAGI worksheets. Net line45 reduces Schedule1line8d;
  // it never changes the gross wages reported on Form1040line1z.
  if (input.form2555?.taxYear !== undefined && input.form2555.taxYear !== year) {
    throw new Error("Foreign income source tax year does not match the return");
  }
  const foreignIncomeSources = resolveForm2555Sources(input);
  audit.merge(foreignIncomeSources.lines);
  const form2555 = input.form2555
    ? calculateForm2555({...input.form2555,taxYear:year}, constants)
    : undefined;
  if (form2555) {
    form2555.sourceFactsVerified = form2555.sourceFactsVerified && foreignIncomeSources.sourceFactsVerified;
    audit.merge(form2555.lines);
  }
  const form2555IncomeReduction = form2555?.totalIncomeReduction ?? new Decimal(0);
  const form2555HousingDeduction = form2555?.housingDeduction ?? new Decimal(0);
  const foreignEmploymentNotOnW2 = d(input.form2555?.incomeSources?.foreignEmploymentIncomeNotOnW2);
  if (input.form2555?.incomeSources && input.form2555.incomeSourceMappingConfirmed !== true) {
    throw new Error("Foreign income source mapping is unconfirmed");
  }
  if (d(input.form2555?.incomeSources?.foreignEmploymentIncomeIncludedOnW2).gt(w2Agg.wages)) {
    throw new Error("Foreign employment attributed to W2 exceeds actual W2 wages");
  }
  if (!foreignEmploymentNotOnW2.isFinite() || foreignEmploymentNotOnW2.lt(0)) {
    throw new Error("Foreign employment income absent from W2 must be finite and nonnegative");
  }
  const form3903 = input.form3903 ? calculateForm3903(input.form3903, year) : undefined;
  assertMovingCodePReconciliation(input.w2s, year,
    filingStatus === "married_filing_jointly" && !!input.taxpayer.spouse, input.form3903, form3903);
  if (form3903 && form3903.totalTaxableReimbursement === undefined) {
    throw new Error("Form 3903 requires confirmed line amounts before reporting excess moving reimbursement.");
  }
  const movingReimbursement = form3903?.totalTaxableReimbursement ?? new Decimal(0);
  const otherWages = form1099R.disabilityPensionWages.plus(foreignEmploymentNotOnW2);
  audit.record("1040", "1h", "Other earned income", movingReimbursement.isZero() ? otherWages : otherWages.plus(movingReimbursement),
    movingReimbursement.isZero() ? "Supported disability pensions and actual foreign employment income not reported on W2"
      : "Supported disability pensions, foreign employment and taxable Form 3903 reimbursements absent from W-2 wages",
    movingReimbursement.isZero() ? undefined : { disabilityPensionWages: form1099R.disabilityPensionWages, foreignEmploymentNotOnW2, movingReimbursement });

  // Adoption benefit exclusion must precede AGI. The completed Part III MAGI
  // worksheet is an actual input; final credit MAGI is calculated later from AGI.
  const adoptionObservationDate = (sourceInput as FederalInputWithAdoptionDate)[adoptionAsOfDate];
  const calculateAdoption = (creditAgi: Decimal, taxLiabilityLimit: Decimal) => input.form8839
    ? calculateForm8839({
      ...input.form8839,
      taxYear: year, filingStatus, agi: creditAgi, taxLiabilityLimit,
      asOfDate: input.form8839.singleDomesticAttempt2026 ? today
        : adoptionObservationDate ?? (input.form8839.mfsCarryforward2026 ? today : undefined),
      sourceTaxpayer: input.taxpayer,
      form2555Source: form2555,
      foreignEarnedIncomeExclusion: form2555 ? form2555IncomeReduction : d(input.form8839.foreignEarnedIncomeExclusion),
      foreignHousingExclusion: form2555 ? form2555HousingDeduction : d(input.form8839.foreignHousingExclusion),
      possessionIncomeExclusion: d(input.form8839.possessionIncomeExclusion),
      exclusionMagi: input.form8839.exclusionMagi === undefined ? undefined : d(input.form8839.exclusionMagi),
      carryforwards: input.form8839.carryforwards?.map(entry => ({...entry,amount:d(entry.amount)})),
      constants: constants.adoptionCredit,
    }) : undefined;
  if (year === 2026 && input.form8839?.children.some(child => child.sourceFactsComplete !== true)) {
    throw new Error("Adoption classification, employer benefits or prior lifetime history is unknown");
  }
  const reportedAdoptionBenefits = sum(...input.w2s.map(w2 => d(w2.box12CodeT)));
  if (input.form8839?.singleDomesticAttempt2026 && input.w2s.some(w2 => !d(w2.box12CodeT).isZero())) {
    throw new Error("The domestic attempt cannot be combined with Form W-2 Box 12 Code T adoption benefits.");
  }
  if (input.form8839?.mfsCarryforward2026 && input.w2s.some(w2 => !d(w2.box12CodeT).isZero())) {
    throw new Error("The separate adoption carryforward cannot be combined with current W-2 adoption benefits (Box 12 Code T).");
  }
  if (reportedAdoptionBenefits.gt(0) && !input.form8839) throw new Error("Reported W-2 adoption benefits require actual Form 8839 facts");
  if (reportedAdoptionBenefits.gt(0) && input.form8839 && !reportedAdoptionBenefits.eq(sum(...input.form8839.children.map(child => d(child.employerBenefits))))) {
    throw new Error("Reported W-2 adoption benefits do not reconcile with actual child benefit amounts");
  }
  const hasAdoptionBenefitCalculation = input.form8839?.children.some(child =>
    d(child.employerBenefits).gt(0) || d(child.priorYearForeignBenefits).gt(0) || child.priorYearForeignBenefitHistory !== undefined
      || (child.isSpecialNeeds && child.employerPlanQualified === true)) ?? false;
  if (hasAdoptionBenefitCalculation && input.form8839?.exclusionMagi === undefined) {
    throw new Error("Adoption exclusion MAGI worksheet is unknown");
  }
  if (year === 2026 && input.form8839 && input.form8839.possessionIncomeExclusion === undefined) {
    throw new Error("2026 adoption possession-income exclusion is unknown");
  }
  // Only Part III exclusion is consumed here. Credit calculations and audit are
  // discarded until final AGI and actual credit limits are known.
  const adoptionBenefitResult = hasAdoptionBenefitCalculation
    ? calculateAdoption(d(input.form8839?.exclusionMagi), new Decimal(0)) : undefined;
  const taxableAdoptionBenefits = adoptionBenefitResult?.adoptionIncomeAdjustment ?? new Decimal(0);
  audit.record("1040", "1f", "Taxable adoption benefits", taxableAdoptionBenefits,
    adoptionBenefitResult?.priorYearEmployerBenefits.gt(0)
      ? "Form 8839 physical line31 less historical benefit worksheet9; signed reporting continuation from 2023 instructions"
      : "Signed Form 8839 line 31");
  const totalWagesWithoutMovingReimbursement = totalWagesBeforeExclusion.plus(taxableAdoptionBenefits).plus(foreignEmploymentNotOnW2).plus(taxableCareBenefits);
  const totalWages = movingReimbursement.isZero() ? totalWagesWithoutMovingReimbursement : totalWagesWithoutMovingReimbursement.plus(movingReimbursement);
  audit.record("1040", "1", "Wages, salaries, tips", totalWages,
    [
      "Sum of all W-2 Box 1",
      taxableCareBenefits.isZero() ? undefined : `additional taxable dependent-care benefits $${taxableCareBenefits}`,
      foreignEmploymentNotOnW2.isZero() ? undefined : "actual foreign employment income not reported on W2",
      movingReimbursement.isZero() ? undefined : "taxable Form 3903 reimbursements absent from W-2 wages",
      taxableAdoptionBenefits.isZero() ? undefined : `signed taxable adoption benefits $${taxableAdoptionBenefits}`,
      tipPayroll.income.greaterThan(0)
        ? "supported Form 4137 unreported tip income"
        : undefined,
      form8919?.line6.greaterThan(0)
        ? "supported Form 8919 wages"
        : undefined,
      form1099R.disabilityPensionWages.isZero()
        ? undefined
        : form1099R.disabilityPensionPublicSafetyOfficerPremiumExclusion.greaterThan(0)
          ? "disability pensions taxable as wages before minimum retirement age, net of the retired public safety officer insurance premium exclusion"
          : "disability pensions taxable as wages before minimum retirement age",
    ].filter((part): part is string => part !== undefined).join(" plus "),
    {
      w2Count: input.w2s.length.toString(),
      foreignEmploymentNotOnW2,
      ...(movingReimbursement.isZero() ? {} : { movingReimbursement }),
      form4137UnreportedTipIncome: tipPayroll.income,
      form8919Wages: form8919?.line6 ?? new Decimal(0),
      disabilityPensionWages: form1099R.disabilityPensionWages,
      disabilityPensionPublicSafetyOfficerPremiumExclusion:
        form1099R.disabilityPensionPublicSafetyOfficerPremiumExclusion,
    });

  // ── Form 8814: Parents' Election To Report Child's Interest and Dividends ──
  let parentTaxableIncomeWithoutChild: Decimal | undefined;
  if (input.form8814?.some(child => ['married_separate', 'custodial_separate_stepparent', 'surviving_separate_stepparent', 'never_married_together_all_year'].includes(child.electionFacts?.parentSituation ?? ''))) {
    // Parent selection uses this same completed return with every child election
    // removed. Recursion terminates because the counterfactual has no elections.
    // A claimed child's excess returns to the dependent MAGI worksheet; it does
    // not disappear from the actual PTC household when the election is removed.
    const dependentIdentities = new Set(input.taxpayer.dependents.map(child => child.ssn.replace(/-/g, '')));
    const restoredDependentIncome = sum(...input.form8814.filter(child => dependentIdentities.has(child.electionFacts?.child.ssn.replace(/-/g, '') ?? '')).map(child =>
      zeroFloor(sum(d(child.taxableInterest), d(child.ordinaryDividends), d(child.capitalGainDistributions)).minus(constants.form8814.baseAmount))));
    const counterfactual: TaxYearInput = { ...input, form8814: [],
      form8962: input.form8962 ? { ...input.form8962, taxpayerModifiedAGI: undefined,
        requiredFilingDependentsModifiedAGI: input.form8962.requiredFilingDependentsModifiedAGI === undefined ? undefined
          : d(input.form8962.requiredFilingDependentsModifiedAGI).plus(restoredDependentIncome).toFixed() } : undefined };
    parentTaxableIncomeWithoutChild = calculateFederalTax(counterfactual).taxableIncome;
  }
  audit.merge(calculateForm8814Election(input.form8814 ?? [], input.taxpayer, constants, parentTaxableIncomeWithoutChild).lines);
  const form8814IncomeCharacter = calculateForm8814IncomeCharacter(input.form8814 ?? [], constants);
  audit.merge(form8814IncomeCharacter.lines);
  if ((form8814IncomeCharacter.collectiblesGain.gt(0) || form8814IncomeCharacter.unrecapturedSection1250Gain.gt(0)) && !input.scheduleDSpecialGainSources) {
    throw new Error("Child special gain netting requires the completed ScheduleD18/19 source worksheets");
  }
  const form8814: AggregatedForm8814 | undefined = (input.form8814?.length ?? 0) > 0
    ? aggregateForm8814Results(input.form8814, constants)
    : undefined;
  if (form8814) {
    audit.merge(form8814.lines);
  }
  const form8814AmtSources = calculateForm8814AmtSources(input.form8814 ?? [], year);
  audit.merge(form8814AmtSources.lines);

  const form1099OID = calculateForm1099OID(input.form1099OID ?? [], year);
  audit.merge(form1099OID.lines);
  const form6251BondSources = calculateForm6251BondSources(input.form1099Int, input.form1099Div, year, filingStatus,
    [...(input.form1099OID ?? []).flatMap(source => source.sourceId ? [source.sourceId] : []),
      ...(input.form8814 ?? []).flatMap(child => child.amtSources?.statements.map(source => source.sourceId) ?? [])],
    form1099OID.privateActivityBondInterest.toFixed());
  audit.merge(form6251BondSources.lines);
  // Line2a includes actual source-classified exempt OID and stated interest.
  const taxExemptInterest = sum(
    intAgg.taxExemptInterest,
    divAgg.exemptInterestDividends,
    k1Agg.taxExemptInterest,
    ...(input.scheduleK1Form1041 ?? []).map((k) => d(k.taxExemptInterest)),
    form1099OID.taxExemptInterest
  );
  audit.record("1040", "2a", "Tax-exempt interest", taxExemptInterest,
    "Sum 1099-INT Box 8 + 1099-DIV Box 12 + source-classified 1099-OID Box11 and stated interest + K-1 Box 18A + K-1 1041 Box 14A");

  // Lines 2b, 3a, 3b: Interest and dividends via Schedule B
  const form8814QualifiedDividends = form8814?.totalQualifiedDividends ?? new Decimal(0);
  const preliminaryScheduleB = calculateScheduleB(input, undefined, form8814QualifiedDividends);
  const totalInterestBeforeSavingsBondExclusion = preliminaryScheduleB.totalInterest;

  // Form 8814 Line 9 is part of both qualified and ordinary dividends.
  const qualifiedDividends = sum(
    divAgg.qualifiedDividends,
    k1Agg.qualifiedDividends,
    ...(input.scheduleK1Form1041 ?? []).map((k) => d(k.qualifiedDividends)),
    form8814QualifiedDividends
  );
  audit.record("1040", "3a", "Qualified dividends", qualifiedDividends,
    "Sum 1099-DIV Box 1b + K-1 Box 6b + K-1 1041 Box 2b + Form 8814 Line 9");

  const totalDividends = preliminaryScheduleB.totalOrdinaryDividends;

  const form1099SA = calculateForm1099SA(input.form1099SA, year);
  audit.merge(form1099SA.lines);
  // ── Form 8606 calculation ──────────────────────────────────────────
  // Actual source packets bind each owner's prior basis and every IRA account
  // before entering the existing separate-owner calculation.
  if (iraBasisSources) audit.merge(iraBasisSources.lines);
  const ownerForm8606Inputs = iraBasisSources?.form8606ByOwner ?? input.form8606ByOwner;
  const validatedOrdinaryBasis = iraBasisSources ? input.iraBasisSources : undefined;
  // Legacy source modes remain available:
  // 1. form8606ByOwner: Per-spouse Form 8606 on MFJ returns (each spouse's IRA basis computed independently)
  // 2. form8606: Single combined Form 8606 (backward-compatible, used for single filers or pre-split MFJ)
  // 3. Neither: No Form 8606, IRA taxable amounts come directly from Form 1099-R
  let form8606: Form8606Result | undefined;
  let form8606ByOwnerResults: Partial<Record<"primary" | "spouse", Form8606Result>> | undefined;
  let usedDefaultForm8606TraditionalDistributions = false;
  let usedDefaultForm8606RothConversions = false;
  let usedDefaultForm8606RothDistributions = false;
  let usedDefaultForm8606QualifiedRothDistributionsExcludedFromLine19 = false;
  let form8606OwnerDefaultsSuppressionReason: string | undefined;
  let form8606QualifiedHsaFundingSuppressionReason: string | undefined;
  // Hoisted default values used in audit trail (populated in single-form path)
  let defaultForm8606TraditionalDistributions = new Decimal(0);
  let defaultForm8606RothDistributions = new Decimal(0);
  let defaultForm8606QualifiedRothDistributionsExcludedFromLine19 = new Decimal(0);
  let defaultForm8606RothConversions = new Decimal(0);
  // When form8606ByOwner is used but one spouse has no Form 8606, that spouse's
  // IRA distributions are fully taxable. Track these separately so they add to iraTaxable.
  let nonForm8606OwnerIraTaxable = new Decimal(0);
  let ownerAmbiguousJointReturnIraGrossOutsideForm8606 = new Decimal(0);
  let ownerAmbiguousJointReturnIraTaxableOutsideForm8606 = new Decimal(0);

  if (ownerForm8606Inputs !== undefined) {
    // ── Per-owner Form 8606 path ──────────────────────────────────
    const allForms = input.form1099R ?? [];
    const ownerSpecificMfJPath =
      input.taxpayer.filingStatus === "married_filing_jointly" && input.taxpayer.spouse !== undefined;
    const ownerAmbiguousForms = ownerSpecificMfJPath
      ? allForms.filter((f) => f.accountHolder === undefined)
      : [];
    const primaryForms = ownerSpecificMfJPath
      ? allForms.filter((f) => f.accountHolder === "primary")
      : allForms.filter((f) => f.accountHolder === "primary" || f.accountHolder === undefined);
    const spouseForms = allForms.filter((f) => f.accountHolder === "spouse");
    form8606ByOwnerResults = {};

    const primaryInput = ownerForm8606Inputs.primary;
    const spouseInput = ownerForm8606Inputs.spouse;
    const retirementOwnerOptions = { qcdAnnualLimit: constants.qcd.annualLimit, taxpayer: input.taxpayer, asOfDate: iraObservationDate };

    if (primaryInput !== undefined) {
      const primaryHsa = input.form8889ByOwner?.primary ?? (input.form8889 ?? undefined);
      const defaults = deriveForm8606DefaultsForOwner(primaryForms, primaryHsa, retirementOwnerOptions);
      const primaryResult = calculateForm8606ForOwner(primaryInput, defaults,
        validatedOrdinaryBasis && { sources: validatedOrdinaryBasis, owner: "primary" });
      form8606ByOwnerResults.primary = primaryResult;
      audit.merge(primaryResult.lines);
    }

    if (spouseInput !== undefined) {
      const spouseHsa = input.form8889ByOwner?.spouse ?? undefined;
      const defaults = deriveForm8606DefaultsForOwner(spouseForms, spouseHsa, retirementOwnerOptions);
      const spouseResult = calculateForm8606ForOwner(spouseInput, defaults,
        validatedOrdinaryBasis && { sources: validatedOrdinaryBasis, owner: "spouse" });
      form8606ByOwnerResults.spouse = spouseResult;
      audit.merge(spouseResult.lines);
    }

    // For owners WITHOUT Form 8606, their IRA distributions are fully taxable (no basis)
    if (primaryInput === undefined && primaryForms.length > 0) {
      const primaryIra = calculateForm1099R(primaryForms, retirementOwnerOptions);
      nonForm8606OwnerIraTaxable = nonForm8606OwnerIraTaxable.plus(primaryIra.iraTaxable);
    }
    if (spouseInput === undefined && spouseForms.length > 0) {
      const spouseIra = calculateForm1099R(spouseForms, retirementOwnerOptions);
      nonForm8606OwnerIraTaxable = nonForm8606OwnerIraTaxable.plus(spouseIra.iraTaxable);
    }
    if (ownerAmbiguousForms.length > 0) {
      const ambiguousIra = calculateForm1099R(ownerAmbiguousForms, retirementOwnerOptions);
      ownerAmbiguousJointReturnIraGrossOutsideForm8606 = sum(
        ...ownerAmbiguousForms
          .filter((form) => isIraForm1099RDistribution(form) && !isPriorYearTaxableDistribution(form))
          .map((form) => d(form.grossDistribution))
      );
      ownerAmbiguousJointReturnIraTaxableOutsideForm8606 = ambiguousIra.iraTaxable;
      nonForm8606OwnerIraTaxable = nonForm8606OwnerIraTaxable.plus(ambiguousIra.iraTaxable);
    }

    // Combine per-owner results into a single form8606 for downstream use
    const results = [form8606ByOwnerResults.primary, form8606ByOwnerResults.spouse].filter(
      (r): r is Form8606Result => r !== undefined
    );
    if (results.length === 2) {
      form8606 = combineForm8606Results(results[0], results[1]);
    } else if (results.length === 1) {
      form8606 = results[0];
    }
  } else if (input.form8606 !== undefined) {
    // ── Single Form 8606 path (backward-compatible) ───────────────
    form8606OwnerDefaultsSuppressionReason = deriveForm8606OwnerDefaultsSuppressionReason(
      input.taxpayer,
      input.form1099R ?? []
    );
    const form8606OwnerDefaultsAreAmbiguous = form8606OwnerDefaultsSuppressionReason !== undefined;
    form8606QualifiedHsaFundingSuppressionReason = deriveForm8606QualifiedHsaFundingSuppressionReason(
      input.form8889,
      input.form8889ByOwner
    );
    defaultForm8606TraditionalDistributions = form8606OwnerDefaultsAreAmbiguous
      ? new Decimal(0)
      : deriveDefaultForm8606TraditionalDistributions(input.form1099R ?? []);
    const defaultForm8606QualifiedCharitableDistributions = form8606OwnerDefaultsAreAmbiguous
      ? new Decimal(0)
      : form1099R.iraQualifiedCharitableDistributions;
    const defaultForm8606RolledOverDistributions = form8606OwnerDefaultsAreAmbiguous
      ? new Decimal(0)
      : form1099R.iraRolledOverDistributions;
    defaultForm8606RothConversions = form8606OwnerDefaultsAreAmbiguous
      ? new Decimal(0)
      : form1099R.iraRothConversions;
    defaultForm8606RothDistributions = form8606OwnerDefaultsAreAmbiguous
      ? new Decimal(0)
      : deriveDefaultForm8606RothDistributions(input.form1099R ?? []);
    const defaultForm8606RothRolledOverDistributions = form8606OwnerDefaultsAreAmbiguous
      ? new Decimal(0)
      : deriveDefaultForm8606RothRolledOverDistributions(input.form1099R ?? []);
    const defaultForm8606TraditionalReturnedContributionsByDueDate =
      form8606OwnerDefaultsAreAmbiguous
        ? new Decimal(0)
        : deriveDefaultForm8606TraditionalReturnedContributionsByDueDate(input.form1099R ?? []);
    const defaultForm8606TraditionalReturnedExcessContributions =
      form8606OwnerDefaultsAreAmbiguous
        ? new Decimal(0)
        : deriveDefaultForm8606TraditionalReturnedExcessContributions(input.form1099R ?? []);
    const defaultForm8606RothReturnedContributionsByDueDate =
      form8606OwnerDefaultsAreAmbiguous
        ? new Decimal(0)
        : deriveDefaultForm8606RothReturnedContributionsByDueDate(input.form1099R ?? []);
    const defaultForm8606RothReturnedExcessContributions =
      form8606OwnerDefaultsAreAmbiguous
        ? new Decimal(0)
        : deriveDefaultForm8606RothReturnedExcessContributions(input.form1099R ?? []);
    defaultForm8606QualifiedRothDistributionsExcludedFromLine19 =
      form8606OwnerDefaultsAreAmbiguous
        ? new Decimal(0)
        : deriveDefaultForm8606QualifiedRothDistributionsExcludedFromLine19(input.form1099R ?? []);
    const defaultForm8606TraditionalQualifiedHsaFundingDistributions =
      deriveDefaultForm8606TraditionalQualifiedHsaFundingDistributions(input.form8889, input.form8889ByOwner);
    const defaultForm8606RothQualifiedHsaFundingDistributions =
      deriveDefaultForm8606RothQualifiedHsaFundingDistributions(input.form8889, input.form8889ByOwner);
    usedDefaultForm8606TraditionalDistributions = input.form8606.traditionalDistributions === undefined;
    usedDefaultForm8606RothConversions = input.form8606.rothConversions === undefined;
    usedDefaultForm8606RothDistributions = input.form8606.rothDistributions === undefined;
    usedDefaultForm8606QualifiedRothDistributionsExcludedFromLine19 =
      input.form8606.rothDistributions === undefined
      && input.form8606.qualifiedRothDistributionsExcludedFromLine19 === undefined;
    form8606 = calculateForm8606({
      ...input.form8606,
      traditionalDistributions:
        input.form8606.traditionalDistributions ?? defaultForm8606TraditionalDistributions.toString(),
      qualifiedCharitableDistributions:
        input.form8606.qualifiedCharitableDistributions ?? defaultForm8606QualifiedCharitableDistributions.toString(),
      rolledOverDistributions:
        input.form8606.rolledOverDistributions ?? defaultForm8606RolledOverDistributions.toString(),
      returnedContributionsByDueDate:
        input.form8606.returnedContributionsByDueDate
        ?? defaultForm8606TraditionalReturnedContributionsByDueDate.toString(),
      returnedExcessContributions:
        input.form8606.returnedExcessContributions
        ?? defaultForm8606TraditionalReturnedExcessContributions.toString(),
      qualifiedHsaFundingDistributions:
        input.form8606.qualifiedHsaFundingDistributions
        ?? defaultForm8606TraditionalQualifiedHsaFundingDistributions.toString(),
      rothConversions:
        input.form8606.rothConversions ?? defaultForm8606RothConversions.toString(),
      rothDistributions:
        input.form8606.rothDistributions ?? defaultForm8606RothDistributions.toString(),
      qualifiedRothDistributionsExcludedFromLine19:
        input.form8606.qualifiedRothDistributionsExcludedFromLine19
        ?? defaultForm8606QualifiedRothDistributionsExcludedFromLine19.toString(),
      rothRolledOverDistributions:
        input.form8606.rothRolledOverDistributions
        ?? defaultForm8606RothRolledOverDistributions.toString(),
      rothReturnedContributionsByDueDate:
        input.form8606.rothReturnedContributionsByDueDate
        ?? defaultForm8606RothReturnedContributionsByDueDate.toString(),
      rothReturnedExcessContributions:
        input.form8606.rothReturnedExcessContributions
        ?? defaultForm8606RothReturnedExcessContributions.toString(),
      rothQualifiedHsaFundingDistributions:
        input.form8606.rothQualifiedHsaFundingDistributions
        ?? defaultForm8606RothQualifiedHsaFundingDistributions.toString(),
    });
    audit.merge(form8606.lines);
  }
  const totalIraGrossDistributions = sum(
    ...(input.form1099R ?? [])
      .filter((form) => isIraForm1099RDistribution(form) && !isPriorYearTaxableDistribution(form))
      .map((form) => d(form.grossDistribution))
  );
  const form8606GrossDistributions = form8606
    ? form8606.line7
      .plus(form8606.line16)
      .plus(form8606.line7Exclusions)
      .plus(form8606.line19Exclusions)
      .plus(form8606.line19)
    : new Decimal(0);
  const iraGrossReported = form8606
    ? Decimal.max(totalIraGrossDistributions, form8606GrossDistributions)
    : form1099R.iraGrossReported;
  let iraTaxable = form8606
    ? form8606.taxableTraditionalDistributions
      .plus(form8606.taxableRothConversions)
      .plus(form8606.taxableRothDistributions)
      .plus(form1099R.iraReturnedContributionsByDueDateTaxableEarnings)
      .plus(nonForm8606OwnerIraTaxable)
    : form1099R.iraTaxable;
  audit.record("1040", "4a", "IRA distributions", iraGrossReported,
    iraGrossReported.isZero()
      ? "Blank because all IRA distributions are fully taxable or absent"
      : form8606
        ? "Gross IRA distributions reported from the larger of IRA Form 1099-R Box 1 totals or Form 8606 Lines 7 + 16 + 19 plus excluded QCDs, rollovers, returned contributions by due date, returned excess contributions, qualified HSA funding distributions, qualified Roth distributions, Roth rollovers, and Roth qualified HSA funding distributions"
        : form1099R.iraQualifiedCharitableDistributions.greaterThan(0)
          ? "Form 1099-R IRA gross distributions including qualified charitable distributions"
          : "Form 1099-R IRA gross distributions",
    form8606
      ? {
        "IRA Form 1099-R Box 1 total": totalIraGrossDistributions,
        "Form 8606 Line 7": form8606.line7,
        "Form 8606 Line 16": form8606.line16,
        "Form 8606 Line 19": form8606.line19,
        ...(usedDefaultForm8606TraditionalDistributions
          ? {
            "Defaulted Form 8606 Line 7 gross distributions from attached IRA 1099-R": defaultForm8606TraditionalDistributions,
          }
          : {}),
        ...(usedDefaultForm8606RothDistributions
          ? {
            "Defaulted Form 8606 Line 19 from attached Roth IRA 1099-R": defaultForm8606RothDistributions,
          }
          : {}),
        ...(usedDefaultForm8606QualifiedRothDistributionsExcludedFromLine19
          ? {
            "Defaulted Form 8606 qualified Roth distributions excluded from Line 19":
              defaultForm8606QualifiedRothDistributionsExcludedFromLine19,
          }
          : {}),
        ...(usedDefaultForm8606RothConversions
          ? {
            "Defaulted Form 8606 Line 8 from attached IRA 1099-R Roth conversions": defaultForm8606RothConversions,
          }
          : {}),
        ...(ownerAmbiguousJointReturnIraGrossOutsideForm8606.isZero()
          ? {}
          : {
            "Owner-ambiguous joint-return IRA gross distributions outside Form 8606":
              ownerAmbiguousJointReturnIraGrossOutsideForm8606,
          }),
        ...(form8606OwnerDefaultsSuppressionReason === undefined
          ? {}
          : {
            "Form 8606 owner-specific IRA defaults": form8606OwnerDefaultsSuppressionReason,
          }),
        ...(form8606QualifiedHsaFundingSuppressionReason === undefined
          ? {}
          : {
            "Form 8606 owner-specific HSA funding defaults": form8606QualifiedHsaFundingSuppressionReason,
          }),
        "Form 8606 qualified charitable distributions": form8606.qualifiedCharitableDistributions,
        "Form 8606 rolled over distributions": form8606.rolledOverDistributions,
        "Form 8606 returned contributions by due date": form8606.returnedContributionsByDueDate,
        "Form 8606 returned excess contributions": form8606.returnedExcessContributions,
        "Form 8606 qualified HSA funding distributions": form8606.qualifiedHsaFundingDistributions,
        "Form 8606 qualified Roth distributions excluded from Line 19": form8606.qualifiedRothDistributionsExcludedFromLine19,
        "Form 8606 Roth rolled over distributions": form8606.rothRolledOverDistributions,
        "Form 8606 Roth returned contributions by due date": form8606.rothReturnedContributionsByDueDate,
        "Form 8606 returned Roth excess contributions": form8606.rothReturnedExcessContributions,
        "Form 8606 Roth qualified HSA funding distributions": form8606.rothQualifiedHsaFundingDistributions,
      }
      : {
        "IRA Form 1099-R Box 1 total": totalIraGrossDistributions,
      });
  audit.record("1040", "4b", "Taxable IRA distributions", iraTaxable,
    form8606
      ? ownerAmbiguousJointReturnIraTaxableOutsideForm8606.isZero()
        ? form1099R.iraReturnedContributionsByDueDateTaxableEarnings.isZero()
          ? "Form 8606 Line 15c + Line 18 + Line 25c after excluding any QCDs, rollovers, returned contributions by due date, returned excess contributions, and qualified HSA funding distributions from Line 7"
          : "Form 8606 Line 15c + Line 18 + Line 25c, plus taxable Box 2a earnings from current-year IRA contributions returned by the due date that stay outside Form 8606 Line 7"
        : form1099R.iraReturnedContributionsByDueDateTaxableEarnings.isZero()
          ? "Form 8606 Line 15c + Line 18 + Line 25c, plus owner-ambiguous joint-return IRA amounts that stay outside both spouse-specific Form 8606 defaults"
          : "Form 8606 Line 15c + Line 18 + Line 25c, plus taxable Box 2a earnings from current-year IRA contributions returned by the due date and owner-ambiguous joint-return IRA amounts that stay outside both spouse-specific Form 8606 defaults"
      : form1099R.iraQualifiedCharitableDistributions.greaterThan(0)
        ? "Form 1099-R taxable IRA distributions after subtracting qualified charitable distributions"
        : "Form 1099-R taxable IRA distributions",
    form8606
      ? {
        "Form 8606 Line 15c": form8606.taxableTraditionalDistributions,
        "Form 8606 Line 18": form8606.taxableRothConversions,
        "Form 8606 Line 25c": form8606.taxableRothDistributions,
        ...(usedDefaultForm8606TraditionalDistributions
          ? {
            "Defaulted Form 8606 Line 7 gross distributions from attached IRA 1099-R": defaultForm8606TraditionalDistributions,
          }
          : {}),
        ...(usedDefaultForm8606RothConversions
          ? {
            "Defaulted Form 8606 Line 8 from attached IRA 1099-R Roth conversions": defaultForm8606RothConversions,
          }
          : {}),
        ...(ownerAmbiguousJointReturnIraTaxableOutsideForm8606.isZero()
          ? {}
          : {
            "Owner-ambiguous joint-return IRA taxable amount outside Form 8606":
              ownerAmbiguousJointReturnIraTaxableOutsideForm8606,
          }),
        ...(form8606OwnerDefaultsSuppressionReason === undefined
          ? {}
          : {
            "Form 8606 owner-specific IRA defaults": form8606OwnerDefaultsSuppressionReason,
          }),
        ...(form8606QualifiedHsaFundingSuppressionReason === undefined
          ? {}
          : {
            "Form 8606 owner-specific HSA funding defaults": form8606QualifiedHsaFundingSuppressionReason,
          }),
        "Taxable earnings from returned contributions by due date": form1099R.iraReturnedContributionsByDueDateTaxableEarnings,
      }
      : {
        "Form 1099-R taxable IRA distributions": form1099R.iraTaxable,
      });
  audit.record("1040", "5a", "Pensions and annuities", form1099R.pensionGrossReported,
    form1099R.pensionGrossReported.isZero()
      ? "Blank because all pension and annuity distributions are fully taxable or absent"
      : "Form 1099-R pension and annuity gross distributions");
  let pensionTaxable = form1099R.pensionTaxable;
  audit.record("1040", "5b", "Taxable pensions and annuities", pensionTaxable,
    "Form 1099-R taxable pensions and annuities");

  // ── Form 8915-F: Qualified Disaster Retirement Plan Distributions ──
  // Adjusts Lines 4b/5b by deferring current-year disaster distributions (3-year spread)
  // and including prior-year deferred amounts.
  let form8915FResult: Form8915FResult | undefined;
  let form982: ReturnType<typeof calculateForm982> | undefined;
  let codAttributeReduction: TaxReturnResult["codAttributeReduction"];
  if (input.form8915F) {
    form8915FResult = calculateForm8915F(input.form8915F);
    audit.merge(form8915FResult.lines);

    // Current-year IRA/pension amounts already in iraTaxable/pensionTaxable via 1099-R pipeline.
    // Form 8915-F defers 2/3 and includes prior-year deferred 1/3 portions.
    const currentYearIraDeferred = sum(
      ...form8915FResult.currentYearDetail.map((r) =>
        roundDollar(r.deferredToFutureYears.times(r.iraFraction))
      )
    );
    const currentYearPensionDeferred = sum(
      ...form8915FResult.currentYearDetail.map((r) =>
        r.deferredToFutureYears.minus(roundDollar(r.deferredToFutureYears.times(r.iraFraction)))
      )
    );
    const priorYearIraIncludable = sum(
      ...form8915FResult.priorYearDetail.map((r) => r.iraPortionOfIncludable)
    );
    const priorYearPensionIncludable = sum(
      ...form8915FResult.priorYearDetail.map((r) => r.pensionPortionOfIncludable)
    );

    // Adjust IRA taxable: subtract deferred, add prior-year inclusions
    const iraAdjustment = priorYearIraIncludable.minus(currentYearIraDeferred);
    if (!iraAdjustment.isZero()) {
      iraTaxable = zeroFloor(iraTaxable.plus(iraAdjustment));
      audit.record("1040", "4b-8915F", "Form 8915-F IRA disaster distribution adjustment", iraAdjustment,
        "Prior-year IRA inclusions minus current-year IRA deferrals",
        {
          "Prior-year IRA includable": priorYearIraIncludable,
          "Current-year IRA deferred": currentYearIraDeferred,
          "Adjusted IRA taxable": iraTaxable,
        });
    }

    // Adjust pension taxable: subtract deferred, add prior-year inclusions
    const pensionAdjustment = priorYearPensionIncludable.minus(currentYearPensionDeferred);
    if (!pensionAdjustment.isZero()) {
      pensionTaxable = zeroFloor(pensionTaxable.plus(pensionAdjustment));
      audit.record("1040", "5b-8915F", "Form 8915-F pension disaster distribution adjustment", pensionAdjustment,
        "Prior-year pension inclusions minus current-year pension deferrals",
        {
          "Prior-year pension includable": priorYearPensionIncludable,
          "Current-year pension deferred": currentYearPensionDeferred,
          "Adjusted pension taxable": pensionTaxable,
        });
    }
  }

  const form8824 = (input.form8824 ?? []).length > 0
    ? calculateForm8824Aggregate(input.form8824 ?? [])
    : undefined;
  if (form8824) {
    audit.merge(form8824.lines);
  }

  const form4797 = calculateForm4797(input, {
    supportedForm8824Section1231GainOrLoss: form8824?.totalSection1231RecognizedGainOrLoss ?? new Decimal(0),
    supportedForm8824OrdinaryIncome: form8824?.totalOrdinaryIncome ?? new Decimal(0),
  });
  audit.merge(form4797.lines);

  // ── Crypto / Digital Asset Processing ─────────────────────
  // Process 1099-DA transactions: convert to Form 8949 entries via Form 1099-B path.
  // Also process mining/staking/airdrop income.
  let cryptoIncomeResult: CryptoIncomeResult | undefined;
  const cryptoInput = input.cryptoIncome;
  if (cryptoInput) {
    cryptoIncomeResult = calculateCryptoIncome({
      miningIncome: cryptoInput.miningIncome,
      stakingIncome: cryptoInput.stakingIncome,
      airdropIncome: cryptoInput.airdropIncome,
      isMiningBusiness: cryptoInput.isMiningBusiness,
      isStakingBusiness: cryptoInput.isStakingBusiness,
    });
    audit.merge(cryptoIncomeResult.lines);
  }

  // Convert 1099-DA transactions to 1099-B CapitalTransaction entries for Form 8949
  const form1099DAForms = input.form1099DA ?? [];
  const needsLotMatching = form1099DAForms.some((form) =>
    form.sourceFactsConfirmed !== true && form.transactions.some((t) => !t.basisReportedToIRS && d(t.costBasis).isZero())
  );

  // When the taxpayer provides lots and has 1099-DA transactions without broker-reported
  // basis, use lot matching to determine cost basis per the elected method.
  const cryptoBasisMethod = cryptoInput?.cryptoCostBasisMethod ?? "fifo";
  const userLots = cryptoInput?.lots ? initializeLots(cryptoInput.lots) : [];
  // Also include lots established from mining/staking/airdrop income events
  const allLots = [...userLots, ...(cryptoIncomeResult?.newLots ?? [])];

  // Process DeFi token swaps (DEX trades, wrapping, bridging) before 1099-DA lot matching
  // so that swap-created lots are available for further matching.
  let defiSwapResult: DeFiSwapResult | undefined;
  const tokenSwaps = cryptoInput?.tokenSwaps ?? [];
  const lpPositions = cryptoInput?.lpPositions ?? [];
  const liquidations = cryptoInput?.liquidations ?? [];
  const taxableTokenSwaps = tokenSwaps.filter(swap =>
    !swap.isWrappingEvent && !swap.isBridgeTransaction && !d(swap.fromQuantity).isZero()
  );
  for (const { dateSwapped } of taxableTokenSwaps) {
    const date = new Date(dateSwapped);
    if (!dateSwapped.startsWith(`${year}-`) || !Number.isFinite(date.getTime())
      || date.toISOString().slice(0, 10) !== dateSwapped) {
      throw new Error("Taxable DEX swaps require a valid calendar execution date in the return year.");
    }
  }
  const hasWalletDocumentedSwap = year >= 2025 && taxableTokenSwaps.some(swap => swap.walletSource);
  if (hasWalletDocumentedSwap && (needsLotMatching || lpPositions.length > 0 || liquidations.length > 0)) {
    throw new Error("Wallet-documented swaps combined with other crypto lot allocations require a separate lot method.");
  }
  if (tokenSwaps.length > 0) {
    defiSwapResult = processDeFiTokenSwaps(tokenSwaps, allLots, cryptoBasisMethod);
    audit.merge(defiSwapResult.lines);
    // Add lots created by swaps to the pool for 1099-DA lot matching
    allLots.push(...defiSwapResult.newLots);
  }

  // Process DeFi LP positions (enter/exit) — entry is non-taxable, exit generates Form 8949
  let lpResult: LPPositionResult | undefined;
  if (lpPositions.length > 0) {
    lpResult = processDeFiLPPositions(lpPositions, allLots, cryptoBasisMethod);
    audit.merge(lpResult.lines);
    allLots.push(...lpResult.newLots);
  }

  // Process DeFi yield/liquidity mining rewards → ordinary income
  let yieldResult: YieldRewardResult | undefined;
  const yieldRewards = cryptoInput?.yieldRewards ?? [];
  if (yieldRewards.length > 0) {
    yieldResult = calculateYieldRewards(yieldRewards);
    audit.merge(yieldResult.lines);
    allLots.push(...yieldResult.newLots);
  }

  // Process NFT transactions (buy/sell/mint/airdrop/gift)
  let nftResult: NFTResult | undefined;
  const nftTransactions = cryptoInput?.nftTransactions ?? [];
  if (nftTransactions.length > 0) {
    nftResult = processNFTTransactions(nftTransactions);
    audit.merge(nftResult.lines);
    allLots.push(...nftResult.newLots);
  }

  // Process crypto lending interest income → ordinary income
  let lendingResult: CryptoLendingResult | undefined;
  const lendingIncome = cryptoInput?.lendingIncome ?? [];
  if (lendingIncome.length > 0) {
    lendingResult = calculateCryptoLendingIncome(lendingIncome);
    audit.merge(lendingResult.lines);
    allLots.push(...lendingResult.newLots);
  }

  // Process crypto collateral liquidations → Form 8949
  let liquidationResult: LiquidationResult | undefined;
  if (liquidations.length > 0) {
    liquidationResult = processCryptoLiquidations(liquidations, allLots, cryptoBasisMethod);
    audit.merge(liquidationResult.lines);
  }

  // Process crypto charitable donations → Schedule A deduction
  let donationResult: CryptoDonationResult | undefined;
  const cryptoDonations = cryptoInput?.donations ?? [];
  if (cryptoDonations.length > 0) {
    donationResult = calculateCryptoDonations(cryptoDonations, year);
    audit.merge(donationResult.lines);
  }

  // Confirmed rows carry their own basis and consume no lot, so a lot path could reuse it.
  const rowNames = (row: { ticker?: string; digitalAssetCode?: string; digitalAssetName: string }) => [row.ticker, row.digitalAssetCode, row.digitalAssetName].flatMap((name) => name?.trim() ? [name.trim().toUpperCase()] : []);
  const confirmedRows = form1099DAForms.filter((form) => form.sourceFactsConfirmed === true).flatMap((form) => form.transactions);
  const consumedAssets = new Set([
    ...(cryptoInput?.tokenSwaps ?? []).map((swap) => swap.fromAsset.trim().toUpperCase()),
    ...(cryptoInput?.lpPositions ?? []).flatMap((position) => position.underlyingAssetsDeposited.map((deposit) => deposit.asset.trim().toUpperCase())),
    ...(cryptoInput?.liquidations ?? []).map((liquidation) => liquidation.collateralAsset.trim().toUpperCase()),
    ...form1099DAForms.filter((form) => form.sourceFactsConfirmed !== true).flatMap((form) => form.transactions.filter((t) => !t.basisReportedToIRS && d(t.costBasis).isZero()).flatMap(rowNames)),
  ]);
  // A row with no ticker cannot be tied to a lot symbol, so any consumed lot could be its own.
  if (allLots.some((lot) => consumedAssets.has(lot.asset.trim().toUpperCase())
    && confirmedRows.some((row) => !row.ticker?.trim() || rowNames(row).includes(lot.asset.trim().toUpperCase())))) {
    throw new Error("Form1099DA confirmed rows and lot-consuming crypto sources for the same asset need a separate lot method.");
  }

  let lotMatchedBasis: Map<string, { costBasis: Decimal; dateAcquired: string }> | undefined;
  let lotMatchedDispositions: MatchedDisposition[] = [];
  if (needsLotMatching && allLots.length > 0) {
    const transactionsForMatching = form1099DAForms.flatMap((form) =>
      form.transactions
        .filter((t) => form.sourceFactsConfirmed !== true && !t.basisReportedToIRS && d(t.costBasis).isZero())
        .map((t) => ({ transaction: t, broker: form.brokerName }))
    );
    const lotResult = matchLots(transactionsForMatching, allLots, cryptoBasisMethod);
    audit.merge(lotResult.lines);
    lotMatchedDispositions = lotResult.dispositions;
    // Index matched dispositions by broker+asset+dateSold for lookup
    lotMatchedBasis = new Map();
    for (const disp of lotResult.dispositions) {
      lotMatchedBasis.set(`${disp.description}|${disp.dateSold}`, {
        costBasis: disp.costBasis,
        dateAcquired: disp.dateAcquired,
      });
    }
  }

  // Merge 1099-DA + DeFi swap + LP exit + NFT sell + liquidation dispositions into Form 8949 / Schedule D
  const mapDispositionsToSyntheticTx = (disps: typeof defiSwapResult extends undefined ? never : NonNullable<typeof defiSwapResult>["dispositions"]) =>
    disps.map((disp) => ({
      description: disp.description,
      dateAcquired: disp.dateAcquired,
      dateSold: disp.dateSold,
      proceeds: disp.proceeds.toString(),
      costBasis: disp.costBasis.toString(),
      adjustments: disp.adjustments.toString(),
      basisReportedToIRS: false,
      holdingPeriod: disp.holdingPeriod,
      washSale: disp.washSale,
      washSaleDisallowed: disp.washSaleDisallowed.toString(),
      digitalAsset: true,
    }));

  const defiSwapTransactions = mapDispositionsToSyntheticTx(defiSwapResult?.dispositions ?? []);
  const lpExitTransactions = mapDispositionsToSyntheticTx(lpResult?.dispositions ?? []);
  const nftSellTransactions = mapDispositionsToSyntheticTx(nftResult?.dispositions ?? []);
  const liquidationTransactions = mapDispositionsToSyntheticTx(liquidationResult?.dispositions ?? []);

  const phase2Dispositions = [
    ...defiSwapTransactions,
    ...lpExitTransactions,
    ...nftSellTransactions,
    ...liquidationTransactions,
  ];

  const inputWithCrypto = normalizeDigitalAssetCapitalInput(input, {
    resolvedLegacyBasis: lotMatchedBasis, additionalDispositions: phase2Dispositions,
  });

  const k1CharitableSources = calculateK1CharitableReturnSources(input);
  if (k1CharitableSources) audit.merge(k1CharitableSources.lines);

  // Line 7: Capital gains/losses via Schedule D (includes Form 8949)
  const schedD = calculateScheduleD(inputWithCrypto, filingStatus, constants, form4797, {
    k1CharitableSources,
    originalDigitalAssetSources: input.form1099DA,
    form8824CapitalGainLoss: form8824?.totalCapitalRecognizedGainOrLoss ?? new Decimal(0),
    childCapitalGainDistributions: form8814?.totalCapitalGains ?? new Decimal(0),
    childCollectiblesGain: form8814IncomeCharacter.collectiblesGain,
    childUnrecapturedSection1250Gain: form8814IncomeCharacter.unrecapturedSection1250Gain,
  });
  audit.merge(schedD.lines);
  // Track wash sale carryforward for crypto dispositions (IRC §1091)
  // Include 1099-DA lot-matched dispositions so broker-reported wash sales
  // also flow through carryforward tracking.
  let washSaleCarryforward: WashSaleCarryforwardResult | undefined;
  const allCryptoDispositions: MatchedDisposition[] = [
    ...lotMatchedDispositions,
    ...(defiSwapResult?.dispositions ?? []),
    ...(lpResult?.dispositions ?? []),
    ...(nftResult?.dispositions ?? []),
    ...(liquidationResult?.dispositions ?? []),
  ];
  if (allCryptoDispositions.some((d) => d.washSale)) {
    washSaleCarryforward = trackWashSaleCarryforward(allCryptoDispositions, allLots);
    audit.merge(washSaleCarryforward.lines);
  }

  // Child line10 is already netted inside ScheduleD before losses/carryovers.
  const capitalGainLoss = schedD.capitalLossDeduction;
  audit.record("1040", "7", "Capital gain or loss", capitalGainLoss,
    form8814?.totalCapitalGains.gt(0)
      ? "Schedule D Line 21, including child election distributions once"
      : "Schedule D Line 21");

  // Schedule C: Self-employment income (net profit)
  const schedC = calculateScheduleC(input, input.scheduleC, {
    dependentCareBenefitsAdjustment: careBenefitSources.scheduleCAdjustment,
    section45WSecondYearAsOfDate,
  });
  const section45WCurrentCredit = prepareSection45WCurrentYearCredit(input, schedC);
  if (section45WCurrentCredit && hypothetical?.purpose === "foreign-deduction-carryover") {
    throw new Error("Current Section 45W credit requires separately reconciled foreign-tax deduction-year calculations.");
  }
  // Add crypto business income (mining/staking + NFT creator sales) to Schedule C net profit
  const cryptoBusinessGross = sum(
    cryptoIncomeResult?.businessMiningGrossReceipts ?? new Decimal(0),
    cryptoIncomeResult?.businessStakingGrossReceipts ?? new Decimal(0),
    nftResult?.mintSaleIncome ?? new Decimal(0),
  );
  const cryptoBusinessExpenses = sum(
    cryptoIncomeResult?.businessMiningExpenses ?? new Decimal(0),
    cryptoIncomeResult?.businessStakingExpenses ?? new Decimal(0)
  );
  const cryptoBusinessNet = cryptoBusinessGross.minus(cryptoBusinessExpenses);
  const schedCNetProfit = schedC.netProfit.plus(cryptoBusinessNet);
  audit.merge(schedC.lines);
  if (cryptoBusinessNet.greaterThan(0)) {
    audit.record("Sched C", "crypto", "Crypto business income (mining/staking/NFT minting)",
      cryptoBusinessNet,
      "Digital asset business gross receipts minus expenses → Schedule C (IRS Notice 2014-21 Q&A 9, Rev. Rul. 2023-14)", {
        "Business mining gross receipts": cryptoIncomeResult?.businessMiningGrossReceipts ?? new Decimal(0),
        "Business mining expenses": cryptoIncomeResult?.businessMiningExpenses ?? new Decimal(0),
        "Business staking gross receipts": cryptoIncomeResult?.businessStakingGrossReceipts ?? new Decimal(0),
        "Business staking expenses": cryptoIncomeResult?.businessStakingExpenses ?? new Decimal(0),
        "NFT mint sale income": nftResult?.mintSaleIncome ?? new Decimal(0),
      });
  }
  audit.record("1040", "8-sched-c", "Business income (Schedule C)", schedCNetProfit, "Schedule C Line 31" +
    (cryptoBusinessNet.greaterThan(0) ? ` + crypto business net $${cryptoBusinessNet}` : ""));

  // Schedule F: Farm income (net profit)
  const schedF = calculateScheduleF(input.scheduleF, {
    dependentCareBenefitsAdjustment: careBenefitSources.scheduleFAdjustment,
  });
  const schedFNetProfit = schedF.netFarmProfit;
  audit.merge(schedF.lines);
  audit.record("1040", "8-sched-f", "Farm income (Schedule F)", schedFNetProfit, "Schedule F Line 34");

  // Schedule E: Supplemental income (rental + partnership)
  const schedE = calculateScheduleE(input, k1CharitableSources, { asOfDate: (sourceInput as FederalInputWithRentalUseDate)[rentalUseAsOfDate] ?? today });
  for (const { basisResult, name } of schedE.partnerships) {
    // Legacy dollar rounding can move a small suspension between categories, so test the real shortfall.
    if (basisResult?.totalSuspendedLosses.gt(0) && basisResult.lossCategories.some(row => row.key === 'foreignTax' && row.total.gt(0))) {
      throw new Error(`${name} leaves foreign tax suspended by basis; a later allowance needs a separate method.`);
    }
  }
  audit.merge(schedE.lines);
  const passiveCapital = calculateK1PassiveCapitalSources(input, schedE);
  if (passiveCapital) audit.merge(passiveCapital.lines);

  // ── IRC §280F(b)(2) recapture: aggregate from Schedule C and Schedule E Form 4562 ──
  const section280FRecapture = sum(
    schedC.form4562?.section280FRecaptureIncome ?? new Decimal(0),
    schedE.section280FRecaptureIncome,
  );
  if (section280FRecapture.greaterThan(0)) {
    audit.record("Form 4797", "Part IV §280F",
      "IRC §280F(b)(2) recapture — listed property business use dropped to ≤50%",
      section280FRecapture,
      "Sum of Form 4562 §280F recapture from Schedule C and Schedule E listed-property assets", {
        "Schedule C Form 4562 recapture": schedC.form4562?.section280FRecaptureIncome ?? new Decimal(0),
        "Schedule E Form 4562 recapture": schedE.section280FRecaptureIncome,
      });
  }

  // ── IRC §163(j) partnership EBIE release tracking ────────────────────────
  // Current slice: only partnership K-1 excess items release prior suspended
  // partnership EBIE. S-corp ETI/EBII are deferred until shareholder-level
  // Form 8990 support exists.
  // Step 1: Aggregate current-year per-partnership amounts from K-1s
  const section163jByEntity = new Map<string, {
    partnershipName: string;
    currentYearEBIE: Decimal;
    excessTaxableIncome: Decimal;
    excessBusinessInterestIncome: Decimal;
  }>();
  for (const k1 of input.scheduleK1) {
    if (k1.entityType === "s_corporation") {
      continue;
    }
    const existing = section163jByEntity.get(k1.partnershipEIN) ?? {
      partnershipName: k1.partnershipName,
      currentYearEBIE: new Decimal(0),
      excessTaxableIncome: new Decimal(0),
      excessBusinessInterestIncome: new Decimal(0),
    };
    existing.currentYearEBIE = existing.currentYearEBIE.plus(d(k1.excessBusinessInterest));
    existing.excessTaxableIncome = existing.excessTaxableIncome.plus(d(k1.excessTaxableIncome));
    existing.excessBusinessInterestIncome = existing.excessBusinessInterestIncome.plus(d(k1.excessBusinessInterestIncome));
    section163jByEntity.set(k1.partnershipEIN, existing);
  }

  // Step 2: Compute per-entity deduction from prior-year suspended EBIE
  const priorSuspendedEBIE = input.priorYear?.suspendedBusinessInterest ?? [];
  let totalSection163jDeduction = new Decimal(0);
  const section163jCarryforward: Array<{ partnershipName: string; partnershipEIN: string; amount: Decimal }> = [];

  // Process entities that have prior-year suspended EBIE
  const processedEINs = new Set<string>();
  for (const prior of priorSuspendedEBIE) {
    const priorAmount = d(prior.amount);
    if (priorAmount.isZero()) continue;
    processedEINs.add(prior.partnershipEIN);
    const current = section163jByEntity.get(prior.partnershipEIN);
    const eti = current?.excessTaxableIncome ?? new Decimal(0);
    const ebii = current?.excessBusinessInterestIncome ?? new Decimal(0);
    const capacity = eti.plus(ebii);
    const deducted = Decimal.min(priorAmount, capacity);
    const remaining = priorAmount.minus(deducted);
    const newEBIE = current?.currentYearEBIE ?? new Decimal(0);
    const totalSuspended = remaining.plus(newEBIE);

    if (deducted.greaterThan(0)) {
      totalSection163jDeduction = totalSection163jDeduction.plus(deducted);
      audit.record("§163(j)", prior.partnershipEIN, `§163(j) EBIE deduction — ${current?.partnershipName ?? prior.partnershipName}`,
        deducted,
        `min(prior suspended $${priorAmount}, ETI $${eti} + EBII $${ebii} = $${capacity}) per IRC §163(j)(4)(B)(ii)`, {
          "Partnership": current?.partnershipName ?? prior.partnershipName,
          "Prior-year suspended EBIE": priorAmount,
          "Current-year ETI (Partnership K-1 Box 20 Code AE)": eti,
          "Current-year EBII (Partnership K-1 Box 20 Code AF)": ebii,
          "Deductible amount": deducted,
          "Remaining suspended EBIE": remaining,
          "New current-year EBIE (Box 13 Code K)": newEBIE,
          "Total suspended carried forward": totalSuspended,
        });
    }

    if (totalSuspended.greaterThan(0)) {
      section163jCarryforward.push({
        partnershipName: current?.partnershipName ?? prior.partnershipName,
        partnershipEIN: prior.partnershipEIN,
        amount: totalSuspended,
      });
    }
  }

  // Step 3: Process entities with new current-year EBIE but no prior suspended balance
  for (const [ein, entity] of section163jByEntity) {
    if (processedEINs.has(ein)) continue;
    if (entity.currentYearEBIE.greaterThan(0)) {
      section163jCarryforward.push({
        partnershipName: entity.partnershipName,
        partnershipEIN: ein,
        amount: entity.currentYearEBIE,
      });
    }
  }

  // Audit trail for aggregate tracking
  const k1ExcessBusinessInterest = k1Agg.excessBusinessInterestPartnership;
  if (!k1ExcessBusinessInterest.isZero()) {
    audit.record("K-1", "13K", "Partnership K-1 Box 13 Code K excess business interest expense (§163(j))",
      k1ExcessBusinessInterest,
      totalSection163jDeduction.greaterThan(0)
        ? `Current-year EBIE added to per-entity suspended balance; $${totalSection163jDeduction} of prior suspended EBIE deducted this year`
        : "Suspended for future deduction when partner receives excess taxable income from the same partnership");
  }
  if (totalSection163jDeduction.greaterThan(0) && k1ExcessBusinessInterest.isZero()) {
    audit.record("§163(j)", "total", "Total §163(j) partnership EBIE deduction",
      totalSection163jDeduction,
      "Prior-year suspended EBIE deducted against current-year ETI/EBII from the same partnership(s)");
  }

  // Adjusted Schedule E total after §163(j) deduction — used for all income computations
  const adjustedScheduleETotal = schedE.totalSupplementalIncome.minus(totalSection163jDeduction);

  // Other income (1099-MISC)
  // Note: royalties (Box 2) flow through Schedule E Part I, not here
  // Crypto ordinary income → Schedule 1 Line 8v (or Schedule C if business)
  // Phase 1: mining/staking/airdrop hobby income
  // Phase 2: yield rewards, lending interest, NFT airdrop income
  const cryptoHobbyIncome = sum(
    cryptoIncomeResult?.hobbyMiningIncome ?? new Decimal(0),
    cryptoIncomeResult?.hobbyStakingIncome ?? new Decimal(0),
    cryptoIncomeResult?.airdropIncome ?? new Decimal(0),
    yieldResult?.totalOrdinaryIncome ?? new Decimal(0),
    lendingResult?.totalInterestIncome ?? new Decimal(0),
    nftResult?.airdropIncome ?? new Decimal(0),
  );
  if (cryptoHobbyIncome.greaterThan(0)) {
    audit.record("Schedule1 Sources", "digital-assets", "Crypto hobby income (mining/staking/airdrop)",
      cryptoHobbyIncome,
      "Digital asset ordinary income → Schedule 1 Line 8v (IRS Notice 2014-21, Rev. Rul. 2019-24, Rev. Rul. 2023-14)");
  }
  const miscOtherIncome = sum(
    miscAgg.otherIncome,
    miscAgg.rents,
    cryptoHobbyIncome
  );

  // Schedule C already includes every reconciled professional W-2G payment.
  // The remaining W-2G and manual winnings flow to Schedule 1 line 8b.
  const w2gForms = input.formW2G ?? [];
  const reportedGamblingWinnings = w2gForms.map(form => {
    const amount = d(form.reportableWinnings);
    if (!amount.isFinite() || amount.lt(0)) throw new Error("Form W-2G Box 1 winnings must be finite and nonnegative");
    return amount;
  });
  const w2gWinnings = schedC.professionalW2GWithholding === undefined
    ? sum(...reportedGamblingWinnings) : d(0);
  const manualGamblingWinnings = d(input.scheduleA?.gamblingWinnings);
  const totalGamblingWinnings = w2gWinnings.plus(manualGamblingWinnings);

  // Form 1099-K: aggregate payment card/third-party network transactions
  // 1099-K is a reporting mechanism — income should already appear on the return
  // (Schedule C, Schedule F, etc.). The engine aggregates for withholding and audit trail.
  const form1099KResult = calculateForm1099K(input.form1099K ?? []);
  audit.merge(form1099KResult.lines);

  // Schedule SE for SE tax deduction
  // Pass Schedule C net profit (Line 31) and Schedule F net profit (Line 34)
  // so SE tax is assessed on net, not gross amounts.
  const ordinaryK1SelfEmployment = calculateK1OrdinarySelfEmployment(input, schedE);
  audit.merge(ordinaryK1SelfEmployment.lines);
  const seSourceInput = ordinaryK1SelfEmployment.scheduleK1 === input.scheduleK1 ? input
    : { ...input, scheduleK1: ordinaryK1SelfEmployment.scheduleK1 };
  const schedSE = calculateScheduleSE(seSourceInput, constants, schedC.netProfit, schedFNetProfit, {
    additionalNonfarmIncome: cryptoBusinessNet,
    additionalNonfarmOwner: input.cryptoIncome?.businessAccountHolder,
    auditOwners: input.form2210?.selfEmploymentOwnerPeriods === undefined ? undefined : ["primary", "spouse"],
  });
  const excludedCashFarmCrp = d(schedSE.excludedCashFarmCrp);
  if (excludedCashFarmCrp.gt(0) && (input.form2210?.calculationMethod === "annualized"
    || input.form2210?.selfEmploymentOwnerPeriods || input.form2555 || marketplace
    || d(input.adjustments?.seRetirementContributions).gt(0))) {
    throw new Error("Schedule F CRP with annualized, foreign, Marketplace or retirement-plan sources needs its own attribution method.");
  }
  const farmSeNetProfit = schedFNetProfit.minus(excludedCashFarmCrp);
  // Spec: qbi-foreign-profit. Actual foreign business profit remains outside QBI.
  const foreignQbiProfit = new Map(foreignIncomeSources.qbiForeignProfit.map((row) => [row.sourceId, row.amount]));
  // Actual expense location determines foreign profit; a gross-receipts ratio cannot invent it.
  const actualForeignBusinessExpenses = new Map<typeof foreignIncomeSources.scheduleCForeignShare[number], Decimal>();
  const validatedForeignCapitalLoss = new Set<typeof foreignIncomeSources.scheduleCForeignShare[number]>();
  for (const share of foreignIncomeSources.scheduleCForeignShare) {
    const totalExpenses = share.grossIncome.minus(schedC.netProfit);
    if (share.mixedCapitalTotalExpenses && !share.mixedCapitalTotalExpenses.eq(totalExpenses)) throw new Error("Form2555 mixed capital actual domestic and foreign expenses must reconcile to canonical total expenses");
    const allForeign = share.foreign.eq(share.grossIncome);
    if (totalExpenses.lt(0)) throw new Error("Form2555 canonical business expenses must be nonnegative");
    const expenses = share.foreignBusinessExpenses ?? (allForeign ? totalExpenses : totalExpenses.isZero() ? d("0") : undefined);
    if (expenses === undefined) throw new Error("Form2555 mixed business requires actual foreign business expenses and their confirmed original source");
    if (share.allForeignCapitalLoss !== undefined) {
      resolveForm2555AllForeignCapitalLoss({ input, source: share.allForeignCapitalLoss, grossIncome: share.grossIncome,
        netProfit: schedC.netProfit, foreignGrossIncome: share.foreign, foreignBusinessExpenses: expenses,
        currentForeignEarned: share.earned, actualExcludedIncome: form2555?.foreignEarnedIncomeExclusion ?? d("0"),
        actualSeDeduction: schedSE.deductibleHalf, materialLossBoundary: constants.excessBusinessLoss.threshold.single.div(2) });
      validatedForeignCapitalLoss.add(share);
    }
    if (expenses.gt(totalExpenses) || (expenses.gt(share.foreign) && !validatedForeignCapitalLoss.has(share)) || (allForeign && !expenses.eq(totalExpenses))) throw new Error("Form2555 actual foreign business expenses contradict the canonical business or need a foreign loss method");
    actualForeignBusinessExpenses.set(share, expenses);
    foreignQbiProfit.set("scheduleC", share.foreign.minus(expenses));
  }
  if (foreignQbiProfit.get("scheduleC")?.gt(0) && (d(input.scheduleC?.w2WagesPaid).gt(0) || d(input.scheduleC?.ubiaQualifiedProperty).gt(0))) throw new Error("Form2555 foreign profit inside Schedule C QBI needs its wages and UBIA apportioned");
  // Spec: se-deduction-allocation. Only the U.S. share of this deduction lowers QBI.
  // A K-1 can only shed earnings it has, so adjustments below its receipts cap the share.
  const foreignK1Earnings = new Map(foreignIncomeSources.qbiForeignProfit.map((row) => { const k1 = input.scheduleK1[Number(row.sourceId.replace("scheduleK1:", ""))];
    return [row.sourceId, Decimal.min(row.receipts, k1 ? zeroFloor(k1SelfEmploymentAmount(k1)) : d("0"))] as const; }));
  const foreignSelfEmployment = sum(foreignQbiProfit.get("scheduleC") ?? d("0"), ...foreignK1Earnings.values());
  // QBI loses all the foreign profit, which can pass the earned receipts where capital is material.
  const foreignK1QbiEarnings = new Map(foreignIncomeSources.qbiForeignProfit.map((row) => { const k1 = input.scheduleK1[Number(row.sourceId.replace("scheduleK1:", ""))];
    return [row.sourceId, Decimal.min(Decimal.max(row.receipts, row.amount), k1 ? zeroFloor(k1SelfEmploymentAmount(k1)) : d("0"))] as const; }));
  const foreignQbiSelfEmployment = sum(foreignQbiProfit.get("scheduleC") ?? d("0"), ...foreignK1QbiEarnings.values());
  // A joint return's other spouse never stands in for an owner with no self-employment row.
  const foreignSeOwner = schedSE.perTaxpayer.find((row) => row.accountHolder === input.form2555?.accountHolder)
    ?? (filingStatus === "married_filing_jointly" ? undefined : schedSE.perTaxpayer[0]);
  if (!foreignSeOwner && foreignSelfEmployment.gt(0) && schedSE.perTaxpayer.some((row) => row.accountHolder === undefined)) throw new Error("Form2555 foreign self-employment on a joint return needs an owner on every self-employment source");
  const foreignSeShare = (foreign: Decimal) => foreignSeOwner && foreign.gt(0) && foreignSeOwner.netSEEarnings.gt(0)
    ? foreignSeOwner.deductibleHalf.times(Decimal.min(1, foreign.div(foreignSeOwner.netSEEarnings))) : d("0");
  const foreignSeDeduction = foreignSeShare(foreignSelfEmployment), foreignQbiSeDeduction = foreignSeShare(foreignQbiSelfEmployment);
  // Spec: partnership-capital-limit. Thirty percent of the share of net profits after this K-1's deduction.
  for (const row of foreignIncomeSources.qbiForeignProfit) {
    if (!row.capitalMaterial) continue;
    const k1 = input.scheduleK1[Number(row.sourceId.replace("scheduleK1:", ""))];
    const share = d(k1?.ordinaryIncome).plus(d(k1?.guaranteedPayments));
    const earnings = k1 ? zeroFloor(k1SelfEmploymentAmount(k1)) : d("0");
    const deduction = foreignSeOwner?.netSEEarnings.gt(0) ? foreignSeOwner.deductibleHalf.times(Decimal.min(1, earnings.div(foreignSeOwner.netSEEarnings))) : d("0");
    const limit = zeroFloor(share.minus(deduction)).times("0.3");
    if (row.receipts.gt(limit)) throw new Error(`Form2555 partnership receipts exceed the 30 percent limit of ${limit.toDecimalPlaces(0, Decimal.ROUND_DOWN).toFixed()}`);
  }
  // Spec: business-capital-limit.
  for (const share of foreignIncomeSources.scheduleCForeignShare) {
    if (!share.capitalMaterialEarned || validatedForeignCapitalLoss.has(share)) continue;
    const profit = zeroFloor(schedC.netProfit);
    if (profit.isZero()) throw new Error("Form2555 a business with no net profit where capital is material needs a separate method");
    const limit = zeroFloor(profit.minus(foreignSeShare(profit))).times("0.3");
    if (share.capitalMaterialEarned.gt(limit)) throw new Error(`Form2555 business receipts exceed the 30 percent limit of ${limit.toDecimalPlaces(0, Decimal.ROUND_DOWN).toFixed()}`);
  }
  // Spec: allocable-deduction-floor. Pub54 How To Report Deductions charges both to the excluded income.
  // Reg1.911-6(a): exclusions include a pro rata share of each earned-income source.
  const exclusionFraction = form2555 && form2555.foreignEarnedIncome.gt(0)
    ? Decimal.min(1, form2555.foreignEarnedIncomeExclusion.div(form2555.foreignEarnedIncome)) : d("0");
  const businessExpenseFloor = foreignIncomeSources.scheduleCForeignShare.reduce((total, share) => {
    const expenses = actualForeignBusinessExpenses.get(share)!;
    // Capital's allowance is only part of foreign gross; Pub54 Example3 uses that gross denominator.
    const sourceFraction = share.foreign.isZero() ? d("0") : share.earned.div(share.foreign);
    return total.plus(expenses.times(sourceFraction).times(exclusionFraction));
  }, d("0"));
  if (form2555 && form2555.foreignEarnedIncome.gt(0) && (foreignSeDeduction.gt(0) || businessExpenseFloor.gt(0))) {
    const seFloor = foreignSeDeduction.times(exclusionFraction);
    const minimum = roundDollar(seFloor.plus(businessExpenseFloor));
    if (roundDollar(d(input.form2555?.deductionsAllocableToExcludedIncome)).lt(minimum)) throw new Error(`Form2555 deductions allocable to excluded income must include at least ${minimum.toFixed()} of the self-employment tax deduction and business expenses`);
  }
  audit.merge(schedSE.lines);
  const netSEEarnings = schedSE.netSEEarnings;

  // Educator expenses: computed in Schedule 1 with the split or aggregate path

  // SE health insurance: either computed from the Pub 535 worksheet or capped manual amount
  // Per IRS Schedule 1 Instructions, Line 17: "You can't deduct more than the net
  // profit you earned from the trade or business under which the insurance plan was
  // established (reduced by any deductions you claim on Schedule 1, lines 15 and 16)."
  if ((year >= 2026 || excludedCashFarmCrp.gt(0)) && !input.form7206
    && (input.seHealthInsuranceWorksheet || d(input.adjustments?.selfEmployedHealthInsurance).gt(0))) {
    throw new Error("SE health insurance requires actual Form7206 source facts and canonical business context for 2026 or a cash-farm CRP exclusion.");
  }
  const seCombinedNetProfit = schedCNetProfit.plus(schedFNetProfit);
  let seHealthInsurance: Decimal;
  let seHealthInsuranceWorksheetResult: SEHealthInsuranceWorksheetResult | undefined;
  let actualHealthInsurance: ReturnType<typeof calculateForm7206Return> | undefined;
  if (input.form7206) {
    actualHealthInsurance = calculateForm7206Return({ input: seSourceInput, scheduleCProfit: schedC.netProfit,
      scheduleFProfit: schedFNetProfit, cryptoBusinessProfit: cryptoBusinessNet,
      selfEmploymentDeductions: schedSE.perTaxpayer.map(row => ({ accountHolder: row.accountHolder, amount: row.deductibleHalf })),
      foreignIncomeExclusion: form2555IncomeReduction, form2555Source: form2555, selfEmploymentSourcesVerified: schedSE.sourceFactsVerified, marketplace,
      businessGrossIncomes: [{ sourceId: "scheduleC", amount: schedC.grossIncome }, { sourceId: "scheduleF", amount: schedF.grossFarmIncome }, { sourceId: "cryptoBusiness", amount: cryptoBusinessGross }] });
    seHealthInsurance = actualHealthInsurance.form7206.deductionToSchedule1;
    audit.merge(actualHealthInsurance.form7206.lines);
  } else if (input.seHealthInsuranceWorksheet) {
    // Compute from detailed Pub 535 worksheet inputs
    seHealthInsuranceWorksheetResult = calculateSEHealthInsuranceWorksheet(
      {
        ...input.seHealthInsuranceWorksheet,
        // Override net profit and SE deductions from computed values if not explicitly set
        netProfit: input.seHealthInsuranceWorksheet.netProfit ?? seCombinedNetProfit.toString(),
        deductibleSETax: input.seHealthInsuranceWorksheet.deductibleSETax ?? schedSE.deductibleHalf.toString(),
        seRetirementContributions: input.seHealthInsuranceWorksheet.seRetirementContributions
          ?? d(input.adjustments?.seRetirementContributions).toString(),
      },
      constants
    );
    seHealthInsurance = seHealthInsuranceWorksheetResult.deductibleAmount;
    audit.merge(seHealthInsuranceWorksheetResult.lines);
  } else {
    const seHealthInsuranceRaw = d(input.adjustments?.selfEmployedHealthInsurance);
    const seHealthInsuranceCap = zeroFloor(seCombinedNetProfit.minus(schedSE.deductibleHalf));
    seHealthInsurance = min(seHealthInsuranceRaw, seHealthInsuranceCap);
  }

  // Early withdrawal penalty: auto-sum from 1099-INT Box 2 + 1099-OID Box 3 + manual adjustments
  const earlyWithdrawalPenalty = sum(
    intAgg.earlyWithdrawalPenalty,
    form1099OID.earlyWithdrawalPenalty,
    d(input.adjustments?.earlyWithdrawalPenalty)
  );

  // MFS filers cannot deduct alimony paid (pre-2019 divorce decrees)
  const alimonyPaid = d(input.adjustments?.alimonyPaid);

  // IRA deduction is coordinated once after all income components are known.
  let iraDeductionWorksheetResult: TaxReturnResult["iraDeductionWorksheet"];

  // ── Form 1098-E aggregation (student loan interest) ──
  let form1098EResult: Form1098EResult | undefined;
  let combinedStudentLoanInterest: string | undefined;
  if ((input.form1098E ?? []).length > 0) {
    form1098EResult = calculateForm1098E(
      input.form1098E ?? [],
      input.adjustments?.studentLoanInterest
    );
    audit.merge(form1098EResult.lines);
    combinedStudentLoanInterest = form1098EResult.totalStudentLoanInterest.toString();
  }

  // Preserve actual aggregated student-loan source amounts for Schedule1.
  const adjustmentOverrides: Record<string, string> = {};
  if (combinedStudentLoanInterest !== undefined) {
    adjustmentOverrides.studentLoanInterest = combinedStudentLoanInterest;
  }
  const sched1Input = Object.keys(adjustmentOverrides).length > 0
    ? {
      ...input,
      adjustments: {
        ...(input.adjustments ?? {}),
        ...adjustmentOverrides,
      } as NonNullable<typeof input.adjustments>,
    }
    : input;

  assertSeparateScalarRefundRecoveries(input);
  const form1099G = calculateForm1099G(input.form1099G ?? [], year, filingStatus, input);
  if (form1099G.sources.some(source => source.accountHolder === "spouse") && !input.taxpayer.spouse) {
    throw new Error("Government spouse sources require actual joint-return spouse facts");
  }
  const historicalRefundForms = (input.form1099G ?? []).map(form => {
    const current = d(form.stateOrLocalTaxRefund), legacy = d(form.stateLocalIncomeTaxRefund);
    if (![current, legacy].every(value => value.isFinite() && value.gte(0))
      || (current.gt(0) && legacy.gt(0) && !current.eq(legacy))) {
      throw new Error("Form1099G refund source aliases must be finite, nonnegative and reconciled");
    }
    if (current.plus(legacy).gt(0) && (form.refundExpenseTaxYear ?? form.refundTaxYear) === year
      && !form1099G.refundSources.some(source => source.sourceId === form.sourceId)) {
      throw new Error("Same-year refund requires complete actual government source facts");
    }
    return { stateLocalIncomeTaxRefund: Decimal.max(current, legacy).toString(), refundTaxYear: form.refundTaxYear, refundExpenseTaxYear: form.refundExpenseTaxYear };
  }).filter(form => (form.refundExpenseTaxYear ?? form.refundTaxYear) !== year);
  if (form1099G.refundSources.some(source => source.refundExpenseTaxYear < year && source.amount.gt(0))
    && !input.taxableRefundWorksheet && !input.taxableStateRefundRecoveries) {
    throw new Error("Actual prior-year refund requires its historical tax-benefit worksheet");
  }

  if ((input.form1099G ?? []).some(form => form.refundPaymentBasis !== undefined) && !input.taxableStateRefundRecoveries) {
    throw new Error("Actual refund payment-basis allocations require their complete original recovery collection");
  }
  // ── Taxable Refund Worksheet (Schedule 1 Line 1) ──
  let taxableRefundWorksheetResult: TaxableRefundWorksheetResult | undefined;
  let taxableStateRefund: Decimal | undefined;
  let taxableStateRefundRecoveriesResult: TaxableStateRefundRecoveriesResult | undefined;
  if (input.taxableStateRefundRecoveries) {
    taxableStateRefundRecoveriesResult = calculateTaxableStateRefundRecoveries(input);
    taxableStateRefund = taxableStateRefundRecoveriesResult.taxableRefund;
    audit.merge(taxableStateRefundRecoveriesResult.lines);
  } else if (input.taxableRefundWorksheet) {
    taxableRefundWorksheetResult = calculateTaxableRefundWorksheet(
      historicalRefundForms,
      input.taxableRefundWorksheet,
      input.taxpayer.taxYear,
    );
    audit.merge(taxableRefundWorksheetResult.lines);
    taxableStateRefund = taxableRefundWorksheetResult.taxableRefund;
  }

  // Schedule 1 — formal line-by-line for audit trail
  const educatorBondSources = calculateEducatorBondSources(input);
  const sched1Context = {
    form1099R: year === 2026 ? form1099R : undefined,
    educatorBondSources,
    schedCNetProfit: schedCNetProfit,
    schedFNetProfit: schedFNetProfit,
    schedETotal: adjustedScheduleETotal,
    capitalGainLoss: capitalGainLoss,
    seDeductibleHalf: schedSE.deductibleHalf,
    earlyWithdrawalPenalty,
    alimonyPaid,
    gamblingIncome: totalGamblingWinnings,
    form2555IncomeReduction, form2555Source: form2555,
    form2555HousingDeduction,
    seHealthInsurance: actualHealthInsurance?.form7206.deductionToSchedule1 ?? seHealthInsuranceWorksheetResult?.deductibleAmount,
    taxableStateRefund,
    seRetirementContributions: d(input.adjustments?.seRetirementContributions),
  };
  let sched1 = calculateSchedule1(sched1Input, {
    ...sched1Context,
    iraDeductionOverride: input.iraDeductionWorksheet ? new Decimal(0) : undefined,
    studentLoanDeductionOverride: new Decimal(0),
  }, form4797, form3903);
  // Form 8814 Line 12 other income flows to Schedule 1 Line 8z
  const form8814OtherIncome = form8814?.totalOtherIncome ?? new Decimal(0);

  // ── Form 461: Excess Business Loss Limitation (IRC §461(l)) ──
  // Computed after Schedule 1 so SE deductions are known. The excess
  // is added back to other income on Schedule 1 Line 8p.
  const eblSources = input.form461;
  const k1Form461Classification = calculateK1Form461Classification(input, {
    scheduleE: schedE, scheduleCNetProfit: schedCNetProfit, capitalGainOrLoss: capitalGainLoss, deductibleSETax: schedSE.deductibleHalf,
    seHealthInsurance: sched1.seHealthInsurance, seRetirementContributions: sched1.seRetirementContributions,
  }, constants);
  if (eblSources) {
    if (eblSources.sourceTaxYear !== year || eblSources.sourceFactsConfirmed !== true
      || !eblSources.sourceReference?.trim() || eblSources.atRiskAndPassiveLimitationsApplied !== true) {
      throw new Error("Form461 requires current-year actual sources after at-risk and passive limitations");
    }
    for (const field of ["scheduleESupplementalIncome", "tradeOrBusinessCapitalGainNetIncome", "noncapitalNonbusinessIncome",
      "noncapitalNonbusinessLoss", "noncapitalBusinessNet", "otherBusinessIncome", "otherBusinessDeductions"] as const) {
      if (eblSources[field] === undefined) throw new Error(`Form461 actual source classification is required: ${field}`);
    }
    if (d(eblSources.otherBusinessIncome).lt(0) || d(eblSources.otherBusinessIncome).gt(zeroFloor(miscOtherIncome))
      || d(eblSources.otherBusinessDeductions).gt(zeroFloor(sched1.earlyWithdrawalPenalty.plus(d(input.adjustments?.otherAdjustmentsTotal))))) {
      throw new Error("Form461 other business sources must reconcile with separately reported income and deductions");
    }
  }
  const eblHasPassiveOrRentalSources = schedE.rentalProperties.length > 0 || schedE.partnerships.some(partnership => partnership.isPassive)
    || (input.priorYear?.suspendedPassiveLosses ?? []).some(loss => d(loss.amount).gt(0))
    || (input.priorYear?.suspendedPTPLosses ?? []).some(loss => d(loss.amount).gt(0));
  const form461 = k1Form461Classification?.form461 ?? calculateForm461(
    {
      totalWages,
      scheduleCNetProfit: schedCNetProfit,
      scheduleFNetProfit: schedFNetProfit,
      form4797OrdinaryGainOrLoss: form4797.ordinaryGainOrLoss.plus(section280FRecapture),
      nonpassiveK1Income: schedE.totalNonpassiveIncome,
      nonpassiveK1Loss: schedE.totalNonpassiveLoss,
      sourceFactsConfirmed: eblSources?.sourceFactsConfirmed ?? (input.form172 ? true : undefined),
      atRiskAndPassiveLimitationsApplied: eblSources?.atRiskAndPassiveLimitationsApplied ?? (input.form172 ? true : undefined),
      capitalGainOrLoss: capitalGainLoss,
      tradeOrBusinessCapitalGainNetIncome: eblSources ? d(eblSources.tradeOrBusinessCapitalGainNetIncome) : form4797.longTermCapitalGain,
      scheduleESupplementalIncome: eblSources ? d(eblSources.scheduleESupplementalIncome)
        : eblHasPassiveOrRentalSources ? schedE.totalNonpassiveIncome.plus(schedE.totalNonpassiveLoss).minus(totalSection163jDeduction) : adjustedScheduleETotal,
      noncapitalNonbusinessIncome: eblSources ? d(eblSources.noncapitalNonbusinessIncome) : new Decimal(0),
      noncapitalNonbusinessLoss: eblSources ? d(eblSources.noncapitalNonbusinessLoss) : new Decimal(0),
      noncapitalBusinessNet: eblSources ? d(eblSources.noncapitalBusinessNet)
        : input.form172 ? roundDollar(schedCNetProfit).minus(roundDollar(sum(schedSE.deductibleHalf, sched1.seHealthInsurance, sched1.seRetirementContributions)))
          : undefined,
      otherBusinessIncome: eblSources ? d(eblSources.otherBusinessIncome) : new Decimal(0),
      otherBusinessDeductions: eblSources ? d(eblSources.otherBusinessDeductions) : new Decimal(0),
      deductibleSETax: schedSE.deductibleHalf,
      seHealthInsurance: sched1.seHealthInsurance,
      seRetirementContributions: sched1.seRetirementContributions,
      priorYearEBLNol: d(input.priorYear?.excessBusinessLossNOL),
    },
    filingStatus,
    constants
  );
  if (!eblSources && !k1Form461Classification && eblHasPassiveOrRentalSources
    && (form461.requiresForm461 || adjustedScheduleETotal.lt(constants.excessBusinessLoss.threshold.single.div(2).negated()))) {
    throw new Error("Form461 material supplemental business loss requires actual post-passive source classification");
  }
  if (eblSources && eblHasPassiveOrRentalSources && eblSources.passiveLossModifiedAgi === undefined) {
    throw new Error("Form461 passive coordination requires the actual completed passive-loss MAGI worksheet");
  }
  audit.merge(form461.lines);
  const excessBusinessLossAddback = form461.line16ExcessBusinessLoss;

  // ── Form 1099-Q: Qualified Education Program Distributions ──
  const form1099QForms = input.form1099Q ?? [];
  const form1099Q = form1099QForms.length > 0
    ? calculateForm1099Q(form1099QForms, input.qualifiedEducationExpenses, {
      taxYear: year,
      taxpayer: input.taxpayer,
      originalInterestStatements: input.form1099Int,
      educationExpenses: input.educationExpenses ?? {aocStudents:[],llcExpenses:"0"},
      cashExpenseObservation: year === 2026 ? { today, asOfDate: (sourceInput as FederalInputWithCashQtpDate)[cashQtpAsOfDate] } : undefined,
    })
    : undefined;
  if (form1099Q) {
    if (form1099Q.sourceFactsVerified && (d(input.form5329?.educationAccountDistributionsIncludedInIncome).gt(0)
      || d(input.form5329?.educationAccountDistributionsExcepted).gt(0))) {
      throw new Error("Actual education distribution sources require reconciliation of legacy Form5329 education totals");
    }
    if (form1099Q.sourceFactsVerified && form1099Q.perRecipient.some(recipient => recipient.owner === "spouse")
      && (filingStatus !== "married_filing_jointly" || !input.taxpayer.spouse)) {
      throw new Error("Form1099Q spouse recipient requires an actual joint-return spouse");
    }
    if (!input.studentLoanInterestFacts && form1099Q.loanInterestSourceAdjustments.some(
      item => item.owner !== "other" && item.interestClaimedElsewhere.gt(0))) {
      throw new Error("Form1099Q own-return interest claims require actual student-loan source facts");
    }
    if (form1099Q.loanInterestAdjustments.some(item => item.owner !== "other" && item.taxFreeEarningsUsedForInterest.gt(0))
      && d(combinedStudentLoanInterest ?? input.adjustments?.studentLoanInterest).gt(0) && !input.studentLoanInterestFacts) {
      throw new Error("Form1099Q excluded earnings require actual student-loan interest source coordination before a deduction");
    }
    audit.merge(form1099Q.lines);
  }
  const form1099QTaxableEarnings = form1099Q?.taxableEarnings ?? new Decimal(0);
  const studentLoanSourceOptions = input.studentLoanInterestFacts ? {
    taxYear: year, filingStatus, facts: input.studentLoanInterestFacts,
    forms: input.form1098E, educationLoanInterest: linkStudentLoanPaymentDates(form1099Q, input.qualifiedEducationExpenses),
    legacyAdditionalInterest: input.adjustments?.studentLoanInterest,
  } : undefined;
  const studentLoanSourceResult = studentLoanSourceOptions
    ? calculateStudentLoanInterestDeduction(studentLoanSourceOptions) : undefined;
  if (year >= 2026 && !studentLoanSourceResult && d(combinedStudentLoanInterest ?? input.adjustments?.studentLoanInterest).gt(0)) {
    throw new Error("Student-loan deduction requires actual borrower and loan source facts for2026");
  }
  let studentLoanInterestWorksheetResult: ReturnType<typeof calculateStudentLoanInterestDeduction> | undefined;
  let studentLoanWorksheetMagi: Decimal | undefined;

  // ── K-1 Form 1041: Estate/Trust Beneficiary Income ─────
  // Aggregate income items from trust/estate K-1s that route through
  // Schedule 1 or directly to Form 1040 lines not covered by Schedule B/D.
  const k1Form1041s = input.scheduleK1Form1041 ?? [];
  const k1Form1041OtherPortfolio = sum(
    ...k1Form1041s.map((k) => d(k.otherPortfolioIncome))
  );

  // Box 11 Code A: §67(e) excess deductions on termination (above-the-line adjustment)
  const k1Form1041Section67eDeductions = sum(
    ...k1Form1041s.filter((k) => k.isFinalK1).map((k) => d(k.finalYearSection67eDeductions))
  );

  // Box 11 Code E: NOL carryover from terminating estate/trust
  const k1Form1041FinalNOL = sum(
    ...k1Form1041s.filter((k) => k.isFinalK1).map((k) => d(k.finalYearNOLCarryover))
  );
  // Box 10: Estate tax deduction (IRC §691(c)) — flows to Schedule A
  const k1Form1041EstateTaxDeduction = sum(
    ...k1Form1041s.map((k) => d(k.estateTaxDeduction))
  );
  // Box 11 Code B: Non-miscellaneous itemized deductions from termination — flows to Schedule A
  const k1Form1041FinalNonMiscItemized = sum(
    ...k1Form1041s.filter((k) => k.isFinalK1).map((k) => d(k.finalYearNonMiscItemized))
  );
  // Box 12: AMT adjustment — flows to Form 6251
  const k1Form1041AmtAdjustment = sum(
    ...k1Form1041s.map((k) => d(k.amtAdjustment))
  );
  // Box 14 Code B: Foreign taxes paid — flows to Form 1116
  const k1Form1041ForeignTaxesPaid = sum(
    ...k1Form1041s.map((k) => d(k.foreignTaxesPaid))
  );
  // Summary for sub-result
  const k1Form1041Summary = k1Form1041s.length > 0 ? {
    numberOfK1s: k1Form1041s.length,
    totalInterest: sum(...k1Form1041s.map((k) => d(k.interestIncome))),
    totalOrdinaryDividends: sum(...k1Form1041s.map((k) => d(k.ordinaryDividends))),
    totalQualifiedDividends: sum(...k1Form1041s.map((k) => d(k.qualifiedDividends))),
    totalShortTermCapitalGain: sum(...k1Form1041s.map((k) => d(k.netShortTermCapitalGain))),
    totalLongTermCapitalGain: sum(...k1Form1041s.map((k) => d(k.netLongTermCapitalGain))),
    totalOtherPortfolioIncome: k1Form1041OtherPortfolio,
    totalEstateTaxDeduction: k1Form1041EstateTaxDeduction,
    totalSection67eDeductions: k1Form1041Section67eDeductions,
    totalTaxExemptInterest: sum(...k1Form1041s.map((k) => d(k.taxExemptInterest))),
    totalForeignTaxesPaid: k1Form1041ForeignTaxesPaid,
    totalQBI: sum(...k1Form1041s.map((k) => d(k.section199AQBI))),
    totalQualifiedReitDividends: sum(...k1Form1041s.map((k) => d(k.section199AQualifiedReitDividends))),
    totalQualifiedPTPIncome: sum(...k1Form1041s.map((k) => d(k.section199AQualifiedPTPIncome))),
  } : undefined;

  const mortgageSourceResult = calculateHomeMortgageInterest(input);
  const mortgageInterestRecovery = mortgageSourceResult.additionalTaxableInterestRecovery;
  if (taxableStateRefundRecoveriesResult?.taxableMortgageRecovery !== undefined
    && !taxableStateRefundRecoveriesResult.taxableMortgageRecovery.eq(mortgageInterestRecovery)) {
    throw new Error("Combined recovery must reconcile to the normal Schedule 1 mortgage interest transfer.");
  }
  const nolCapitalLossModification = nol?.modified ? zeroFloor(capitalGainLoss.negated()) : d("0");
  // Section172(d)(2)(A)/(B): restore excluded gains before limiting capital
  // losses. The exclusion can overlap the already restored current loss; only
  // its remaining increase in nonnegative capital income is added separately.
  const nolSection1202Modification = nol?.modified
    ? zeroFloor(schedD.netCapitalGainLoss.plus(schedD.section1202Exclusion)).minus(zeroFloor(schedD.netCapitalGainLoss)) : d("0");
  const otherIncome = sum(
    nolCapitalLossModification, nolSection1202Modification, nol?.deduction.negated() ?? d("0"),
    mortgageInterestRecovery,
    form1099G.otherIncome,
    miscOtherIncome,
    sched1.taxableRefunds,
    sched1.otherGainsOrLosses,
    sched1.unemploymentCompensation,
    sched1.alimonyReceived,
    sched1.gamblingIncome,
    sched1.cancelledDebtIncome,
    sched1.hsaTaxableDistributions,
    form1099SA.hsaReturnedExcessContributionEarnings,
    form1099SA.hsaPostDeathEarnings,
    d(input.form5329?.supportedHsaReturnedExcessContributionEarningsUnder9100Relief),
    sched1.hsaReliefEarnings,
    sched1.hsaExcessEmployerIncome,
    form8814OtherIncome,
    excessBusinessLossAddback,
    form1099QTaxableEarnings,
    section280FRecapture,
    k1Form1041OtherPortfolio,
    sched1.foreignIncomeExclusion.negated()
  );

  const socialSecurityBenefitsGross = sum(
    ...(input.formSSA1099 ?? []).map((form) => d(form.netBenefits)),
    ...(input.formRRB1099 ?? []).map((form) => d(form.netSocialSecurityEquivalentBenefitPortion))
  );
  const possessionExclusions = input.socialSecurityFacts;
  const requiresPossessionSources = possessionExclusions !== undefined || (year === 2026 && socialSecurityBenefitsGross.gt(0));
  if (requiresPossessionSources) {
    if (possessionExclusions?.sourceFactsConfirmed !== true
      || possessionExclusions.puertoRicoIncomeExclusion === undefined
      || possessionExclusions.americanSamoaIncomeExclusion === undefined) {
      throw new Error("Social Security possession exclusion sources require both actual amounts and confirmation");
    }
    for (const value of [possessionExclusions.puertoRicoIncomeExclusion, possessionExclusions.americanSamoaIncomeExclusion]) {
      if (!d(value).isFinite() || d(value).lt(0)) throw new Error("Social Security possession exclusions must be finite and nonnegative");
    }
  }
  // Form8582 MAGI excludes taxable benefits and the IRA, student-loan and
  // savings-bond adjustments. Resolve allowed passive income first so those
  // later worksheets never use suspended rental losses as current deductions.
  // Form 1040 lines 4b and 5b each combine their own taxable payments before whole-dollar reporting.
  // Keep the exact distribution totals for retirement-specific basis and penalty computations.
  const wholeRetirementLines = (sourceInput as FederalInputWithReportedRetirement)[reportedRetirementLines];
  const reportedTaxableIra = wholeRetirementLines ? roundDollar(iraTaxable) : iraTaxable;
  const reportedTaxablePension = wholeRetirementLines ? roundDollar(pensionTaxable) : pensionTaxable;
  const passiveSourceAgi = sum(totalWages, totalInterestBeforeSavingsBondExclusion, totalDividends,
    reportedTaxableIra, reportedTaxablePension, capitalGainLoss, schedCNetProfit, schedFNetProfit, adjustedScheduleETotal, otherIncome)
    .minus(sched1.totalAdjustments).minus(k1Form1041Section67eDeductions);
  // ── Form 8582: Passive Activity Loss Limitations ────────
  // Build passive activities from K-1s marked as passive
  const passiveDistribution = calculateK1PassiveDistributionSources(input, schedE);
  audit.merge(passiveDistribution.lines);
  const passiveActivities: PassiveActivity[] = schedE.partnerships
    .flatMap((partnership, k1Index) => partnership.isPassive ? [{
      name: partnership.name,
      reportingFormAndLine: "Schedule E, line 28",
      income: passiveCapital?.rows.find(row => row.k1Index === k1Index)?.currentIncome
        ?? partnership.passiveIncome.plus(passiveDistribution.rows.find(row => row.k1Index === k1Index)?.gain ?? 0),
      loss: passiveCapital?.rows.find(row => row.k1Index === k1Index)?.currentLoss ?? partnership.passiveLoss,
      isRentalRealEstate: partnership.isRentalRealEstate,
      isActiveParticipant: partnership.isRentalRealEstate, // simplified assumption
      isPubliclyTradedPartnership: partnership.isPubliclyTradedPartnership,
      ptpFullyDisposedInTaxableTransaction: partnership.ptpFullyDisposedInTaxableTransaction,
      ptpDispositionGainOrLoss: partnership.ptpDispositionGainOrLoss,
    }] : []);

  // A residence limited under section 280A(c)(5) stays outside Form 8582.
  const passiveRentals = schedE.rentalProperties.flatMap((rental, propertyIndex) => rental.isPassive ? [{ rental, propertyIndex }] : []);
  for (const { rental } of passiveRentals) {
    const net = rental.netRentalIncome;
    passiveActivities.push({
      name: rental.description,
      reportingFormAndLine: "Schedule E, line 22",
      income: net.isPositive() ? net : new Decimal(0),
      loss: net.isNegative() ? net : new Decimal(0),
      isRentalRealEstate: true,
      isActiveParticipant: rental.isActiveParticipant,
    });
  }

  // Line6 removes the NET passive activity loss, not each property's gross
  // loss. Replace the preliminary ScheduleE passive contribution before
  // adding back the specifically excluded deductions and taxable benefits.
  const k1PassiveCount = schedE.partnerships.filter(partnership => partnership.isPassive).length;
  const preliminaryPassiveIncome = sum(...passiveRentals.map(({ rental }) => rental.netRentalIncome),
    zeroFloor(schedE.totalPassiveIncome.plus(schedE.totalPassiveLoss)));
  const regularPassiveNet = sum(...passiveActivities.filter(activity => !activity.isPubliclyTradedPartnership)
    .map(activity => roundDollar(activity.income).plus(roundDollar(activity.loss))))
    .minus(sum(...(input.priorYear?.suspendedPassiveLosses ?? []).map(loss => roundDollar(d(loss.amount)))));
  // PTP net income includes its own prior losses before it enters regular
  // Form8582 modified AGI. The PTP-only calculation never uses Part II; only
  // the final combined calculation below contributes official form audits.
  const ptpSourceResult = calculateForm8582({
    activities: passiveActivities.filter(activity => activity.isPubliclyTradedPartnership),
    agi: passiveSourceAgi, filingStatus,
    priorYearPTPSuspendedLosses: input.priorYear?.suspendedPTPLosses?.map(loss => ({
      name: loss.partnershipName, amount: d(loss.amount),
    })),
  });
  // Disposition gain/loss source routing remains the separate existing path.
  const currentPtpIncome = ptpSourceResult.ptpNetIncome.plus(sum(...passiveActivities
    .filter(activity => activity.isPubliclyTradedPartnership && activity.ptpFullyDisposedInTaxableTransaction)
    .map(activity => zeroFloor(activity.income.plus(activity.loss)))));
  const form8582MAGI = eblSources?.passiveLossModifiedAgi !== undefined ? d(eblSources.passiveLossModifiedAgi) : passiveSourceAgi
    .minus(preliminaryPassiveIncome).minus(passiveDistribution.gain).plus(zeroFloor(regularPassiveNet)).plus(currentPtpIncome)
    .plus(sched1.iraDeduction).plus(sched1.studentLoanInterest).plus(schedSE.deductibleHalf)
    .plus(adoptionBenefitResult?.allowableExclusion ?? new Decimal(0));

  const calculatedForm8582 = passiveCapital ? { ...passiveCapital.passive, modifiedAgi: form8582MAGI } : calculateForm8582({
    activities: passiveActivities,
    agi: form8582MAGI,
    filingStatus,
    mfsLivedApartFromSpouseAllYear:
      filingStatus === "married_filing_separately"
        && input.taxpayer.livedWithSpouseAtAnyTimeDuringYear === false,
    priorYearSuspendedLosses: input.priorYear?.suspendedPassiveLosses?.map((s) => ({
      name: s.partnershipName,
      amount: d(s.amount),
    })),
    priorYearPTPSuspendedLosses: input.priorYear?.suspendedPTPLosses?.map((s) => ({
      name: s.partnershipName,
      amount: d(s.amount),
    })),
  });
  const passiveSpecialRequired = calculatedForm8582.netRental.lt(0) && calculatedForm8582.combinedLoss.lt(0);
  if (marketplace && passiveSpecialRequired && (k1PassiveCount > 0 || eblSources !== undefined)) {
    throw new Error("Pub974 passive ordering requires separate actual K1 participation, disposition or business-loss source coordination.");
  }
  const form8582 = ordered?.passive ?? calculatedForm8582;
  for (const earlier of [k1Form461Classification?.passive, ordinaryK1SelfEmployment.passive, passiveCapital?.passive]) {
    if (!earlier) continue;
    const sourceRows = (value: typeof earlier) => value.activityRows.map(row => [row.sourceIndex, row.name,
      row.sourceCurrentIncome.toFixed(), row.sourceCurrentLoss.toFixed(), row.sourcePriorYearSuspendedLoss.toFixed()]);
    const allocations = (value: typeof earlier) => value.activityAllocations.map(row => [row.sourceIndex, row.name,
      row.allowedLoss.toFixed(), row.suspendedLoss.toFixed(), row.specialAllowance.toFixed()]);
    if (!form8582.allowedLoss.eq(earlier.allowedLoss) || !form8582.suspendedLoss.eq(earlier.suspendedLoss)
      || !form8582.passiveIncome.eq(earlier.passiveIncome) || !form8582.rentalAllowance.isZero()
      || JSON.stringify(sourceRows(form8582)) !== JSON.stringify(sourceRows(earlier))
      || JSON.stringify(allocations(form8582)) !== JSON.stringify(allocations(earlier))) {
      throw new Error("K1 calculated source classification must reconcile with final actual Form8582 sources and allowances");
    }
  }
  // The first W/X/Simplified pass excludes losses, retaining positive rental
  // income. Subsequent passes use the allowance fixed at preceding Step3.
  const passiveLossForIncome = passiveSpecialRequired && !calculateOrdered("passive") ? new Decimal(0) : form8582.allowedLoss;
  audit.merge(form8582.lines);

  // Transfer all regular allowed current/prior losses once. The preliminary
  // ScheduleE calculation has already limited K1 losses, but not rental losses.
  // A signed replacement handles both suspended current losses and released
  // prior losses, including activities whose current income is positive.
  const allowedPassiveIncome = form8582.rentalIncome.plus(form8582.passiveIncome)
    .minus(passiveLossForIncome).plus(currentPtpIncome).minus(passiveCapital?.ordinaryTransferExclusion ?? passiveDistribution.ordinaryTransferExclusion);
  const passiveIncomeAdjustment = allowedPassiveIncome.minus(preliminaryPassiveIncome);
  // ── PTP disposition: released losses reduce AGI (IRC §469(g)(1)) ──
  // When a PTP is fully disposed of in a taxable transaction, accumulated
  // suspended losses become nonpassive and reduce AGI directly.
  const ptpReleasedTotal = form8582.ptpDispositionReleasedLosses.reduce(
    (acc, p) => acc.plus(p.totalReleased), new Decimal(0)
  );
  if (ptpReleasedTotal.greaterThan(0)) {
    audit.record("1040", "8-ptp-disposition", "PTP disposition released losses (nonpassive)",
      ptpReleasedTotal.negated(),
      `IRC §469(g)(1) — ${form8582.ptpDispositionReleasedLosses.length} PTP(s) fully disposed; $${ptpReleasedTotal} suspended losses released as nonpassive`,
      Object.fromEntries(form8582.ptpDispositionReleasedLosses.map((p) => [p.name, p.totalReleased.negated()]))
    );
  }

  const allowedScheduleETotal = adjustedScheduleETotal.plus(passiveIncomeAdjustment).minus(ptpReleasedTotal);

  const incomeBeforeSocialSecurity = sum(totalWages,totalInterestBeforeSavingsBondExclusion,totalDividends,
    reportedTaxableIra,reportedTaxablePension,capitalGainLoss,schedCNetProfit,schedFNetProfit,allowedScheduleETotal,otherIncome);
  if (input.iraDeductionWorksheet && calculateOrdered("ira")) {
    const hasNol = sum(d(input.priorYear?.nolCarryforward),d(input.priorYear?.excessBusinessLossNOL),k1Form1041FinalNOL).gt(0);
    if (hasNol && !nol) throw new Error("IRA and NOL coordination requires a supported completed source worksheet");
    if (input.socialSecurityLumpSumElection) throw new Error("IRA and lump-sum Social Security coordination requires a supported completed source worksheet");
    if (iraGrossReported.gt(0) && (d(input.iraDeductionWorksheet.primaryContributions).gt(0) || d(input.iraDeductionWorksheet.spouseContributions).gt(0))) {
      throw new Error("IRA distributions and current contributions require Publication590-B taxable-distribution coordination");
    }
    const nonIraAdjustments = sched1.totalAdjustments.minus(sched1.iraDeduction).minus(sched1.studentLoanInterest).plus(k1Form1041Section67eDeductions);
    const iraMagiBase = incomeBeforeSocialSecurity.minus(nonIraAdjustments);
    const noIraSocialSecurity = socialSecurityBenefitsGross.gt(0) ? calculateSocialSecurityBenefitsWorksheet({
      taxYear:year,filingStatus,benefitsReceived:socialSecurityBenefitsGross,otherIncome:iraMagiBase,taxExemptInterest,
      exclusionsAdjustments:sum(form2555IncomeReduction,form2555HousingDeduction,
        adoptionBenefitResult?.allowableExclusion ?? new Decimal(0),d(possessionExclusions?.puertoRicoIncomeExclusion),d(possessionExclusions?.americanSamoaIncomeExclusion)),
      livedWithSpouseAtAnyTimeDuringYear:input.taxpayer.livedWithSpouseAtAnyTimeDuringYear,
    }).taxableBenefits : new Decimal(0);
    const iraMagi = sum(iraMagiBase,noIraSocialSecurity,form2555IncomeReduction,form2555HousingDeduction,
      adoptionBenefitResult?.allowableExclusion ?? new Decimal(0));
    iraDeductionWorksheetResult = ordered?.ira ?? calculateIraReturnWorksheet(input,iraMagi);
    audit.merge(iraDeductionWorksheetResult.primary.lines);
    if (iraDeductionWorksheetResult.spouse) audit.merge(iraDeductionWorksheetResult.spouse.lines);
    audit.record("IRA MAGI Worksheet","total","Complete IRA modified adjusted gross income",iraDeductionWorksheetResult.magi,
      ordered?.ira ? "Retained Pub974 ordered IRA worksheet MAGI using its preceding Step3 health deduction"
        : "Full pre-bond income less non-IRA/non-student-loan adjustments plus AppendixB benefits before IRA and actual foreign/adoption addbacks");
    sched1 = calculateSchedule1(sched1Input,{ ...sched1Context,iraDeductionOverride:iraDeductionWorksheetResult.totalDeduction,studentLoanDeductionOverride:new Decimal(0) },form4797,form3903);
  }
  const socialSecurityBenefitsWorksheet = socialSecurityBenefitsGross.greaterThan(0)
    ? calculateSocialSecurityBenefitsWorksheet({
      taxYear: year,
      filingStatus,
      benefitsReceived: socialSecurityBenefitsGross,
      otherIncome: sum(
        totalWages,
        totalInterestBeforeSavingsBondExclusion,
        totalDividends,
        reportedTaxableIra,
        reportedTaxablePension,
        capitalGainLoss,
        schedCNetProfit,
        schedFNetProfit,
        allowedScheduleETotal,
        otherIncome
      ),
      taxExemptInterest,
      exclusionsAdjustments: sum(
        form2555IncomeReduction,
        form2555HousingDeduction,
        adoptionBenefitResult?.allowableExclusion ?? new Decimal(0),
        d(possessionExclusions?.puertoRicoIncomeExclusion),
        d(possessionExclusions?.americanSamoaIncomeExclusion)
      ),
      livedWithSpouseAtAnyTimeDuringYear: input.taxpayer.livedWithSpouseAtAnyTimeDuringYear,
      adjustments: {
        businessExpenseAdjustments: sched1.businessExpenseAdjustments,
        hsaDeduction: sched1.hsaDeduction,
        armedForcesMovingExpenses: sched1.armedForcesMovingExpenses,
        seDeduction: sched1.seDeduction,
        seRetirementContributions: sched1.seRetirementContributions,
        seHealthInsurance: sched1.seHealthInsurance,
        earlyWithdrawalPenalty: sched1.earlyWithdrawalPenalty,
        alimonyPaid: sched1.alimonyPaid,
        iraDeduction: sched1.iraDeduction,
        archerMSADeduction: sched1.archerMSADeduction,
        educatorExpenses: sched1.educatorExpenses,
        otherAdjustmentsTotal: sum(sched1.otherAdjustmentsTotal, k1Form1041Section67eDeductions),
        studentLoanInterest: sched1.studentLoanInterest,
      },
      lumpSumElection: input.socialSecurityLumpSumElection === undefined
        ? undefined
        : {
          currentYearExclusionsAdjustments: d(input.socialSecurityLumpSumElection.currentYearExclusionsAdjustments),
          earlierYears: input.socialSecurityLumpSumElection.earlierYears.map((earlierYear) => ({
            taxYear: earlierYear.taxYear,
            filingStatus: earlierYear.filingStatus,
            livedWithSpouseAtAnyTimeDuringYear: earlierYear.livedWithSpouseAtAnyTimeDuringYear,
            benefitsReceivedInEarlierYear: d(earlierYear.benefitsReceivedInEarlierYear),
            delayedBenefitsReceivedInCurrentYear: d(earlierYear.delayedBenefitsReceivedInCurrentYear),
            adjustedGrossIncome: d(earlierYear.adjustedGrossIncome),
            taxExemptInterest: d(earlierYear.taxExemptInterest),
            exclusionsAdjustments: d(earlierYear.exclusionsAdjustments),
            taxableBenefitsPreviouslyReported: d(earlierYear.taxableBenefitsPreviouslyReported),
          })),
        },
    })
    : undefined;
  const socialSecurityBenefitsTaxable = socialSecurityBenefitsWorksheet?.taxableBenefits ?? new Decimal(0);
  audit.record("1040", "6a", "Social Security benefits", socialSecurityBenefitsGross,
    "Sum SSA-1099 Box 5 benefits and RRB-1099 tier 1 equivalent Box 5 benefits");
  audit.record("1040", "6b", "Taxable Social Security benefits", socialSecurityBenefitsTaxable,
    socialSecurityBenefitsWorksheet
      ? socialSecurityBenefitsWorksheet.worksheetKind === "publication915"
        ? "Publication 915 Worksheet 1 line 19, subject to any lower Worksheet 4 lump-sum election"
        : totalInterestBeforeSavingsBondExclusion.eq(preliminaryScheduleB.taxableInterest)
        ? "Social Security Benefits Worksheet Line 18"
        : "Social Security Benefits Worksheet Line 18 using pre-exclusion Schedule B Line 2 interest because Form 8815 reduced Form 1040 Line 2b"
      : "No Social Security benefits reported");

  const preliminaryTotalIncome = sum(
    totalWages,
    totalInterestBeforeSavingsBondExclusion,
    totalDividends,
    reportedTaxableIra,
    reportedTaxablePension,
    socialSecurityBenefitsTaxable,
    capitalGainLoss,
    schedCNetProfit,
    schedFNetProfit,
    allowedScheduleETotal,
    otherIncome
  );

  // ═══════════════════════════════════════════════════════════
  // Phase 2: Adjustments to Income (Form 1040 Line 10)
  // ═══════════════════════════════════════════════════════════

  // K-1 Form 1041 Box 11 Code A (§67(e) excess deductions) is above-the-line
  let adjustments = sched1.totalAdjustments.plus(k1Form1041Section67eDeductions);

  // Form 8815 uses AGI before applying the savings bond exclusion on Schedule B Line 3.
  const preliminaryAgi = preliminaryTotalIncome.minus(adjustments);

  // ── Form 8815: Savings Bond Interest Exclusion ──────────
  // Per IRS Form 8815 Instructions, Line 9: modified AGI = AGI + student loan
  // interest deduction + net foreign income/housing and adoption-benefit exclusions.
  // preliminaryAgi already has SLI subtracted, so we add it back for the MAGI.
  let form8815: Form8815Result | undefined;
  let savingsBondExclusion = new Decimal(0);
  if (input.savingsBondRedemptions && input.savingsBondRedemptions.length > 0 && calculateOrdered("bond")) {
    validateSavingsBondReturnIdentity({
      taxYear: year, filingStatus, primary: input.taxpayer.primary,
      spouse: input.taxpayer.spouse, dependents: input.taxpayer.dependents,
      redemptions: input.savingsBondRedemptions, facts: input.form8815,
    });
    const bondMagiFacts = input.form8815;
    const verifiedBondFacts = filingStatus !== "married_filing_separately" && (year === 2026 || bondMagiFacts !== undefined);
    if (verifiedBondFacts) {
      for (const key of ["americanSamoaIncomeExclusion", "puertoRicoIncomeExclusion", "royaltyInterestAdjustment"] as const) {
        const value = bondMagiFacts?.[key];
        if (value === undefined || !d(value).isFinite() || (key !== "royaltyInterestAdjustment" && d(value).isNegative())) {
          throw new Error(`Form 8815 requires an actual finite MAGI fact: ${key}`);
        }
      }
    }
    // Final Form8815 Line9 footnote: replace only the educator deduction
    // with its amount before the bond-exclusion reduction. The original
    // source declaration and completed deductions used elsewhere stay intact.
    const preBondEducator = calculateEducatorExpensesDeduction(input.adjustments, filingStatus, year, { purpose: "form8815_magi" });
    const educatorMagiChange = preBondEducator.amount.minus(sched1.educatorExpenses);
    const form8815MAGI = sum(preliminaryAgi.minus(educatorMagiChange), sched1.studentLoanInterest,
      form2555IncomeReduction, form2555HousingDeduction,
      adoptionBenefitResult?.allowableExclusion ?? new Decimal(0),
      d(bondMagiFacts?.americanSamoaIncomeExclusion), d(bondMagiFacts?.puertoRicoIncomeExclusion),
      d(bondMagiFacts?.royaltyInterestAdjustment));
    form8815 = ordered?.bond ?? calculateForm8815(input.savingsBondRedemptions, form8815MAGI, filingStatus, { taxYear: year, facts: bondMagiFacts, sourceTaxpayer: input.taxpayer });
    if (input.adjustments?.educatorExpenseSources?.length) audit.record("Form 8815 MAGI Worksheet", "educator", "Educator deduction before bond exclusion reduction", preBondEducator.amount,
      "Line9 footnote uses actual qualified educator expenses without the Form8815line14 reduction", {
        ...preBondEducator.inputs, "Final Schedule1 educator deduction": sched1.educatorExpenses,
        "Additional MAGI deduction": educatorMagiChange,
      });
    savingsBondExclusion = form8815.excludableSavingsBondInterest;
    if (form8815.sourceFactsVerified) {
      const remainingStatementInterest = sum(...input.form1099Int.map(form => d(form.usSavingsBondInterest)))
        .minus(preliminaryScheduleB.previouslyReportedSavingsBondInterest);
      const sourcedCurrentInterest = form8815.reissueSourcesVerified
        ? reportSavingsBondRatios(form8815.redemptionResults.map(redemption => redemption.currentYearInterestRatio
          ?? { numerator: redemption.currentYearInterest ?? new Decimal(0), denominator: new Decimal(1) }))
        : sum(...form8815.redemptionResults.map(redemption => redemption.currentYearInterest ?? new Decimal(0)));
      const statementBound = form8815.reissueSourcesVerified ? reportSavingsBondRatios([
        ...input.form1099Int.map(form => ({ numerator: d(form.usSavingsBondInterest), denominator: d(1) })),
        { numerator: preliminaryScheduleB.previouslyReportedSavingsBondInterest.negated(), denominator: d(1) },
      ]) : remainingStatementInterest;
      const reportedExclusionBound = educatorBondSources && !form8815.reissueSourcesVerified
        ? reportSavingsBondRatios([
          ...input.form1099Int.map(form => ({ numerator: d(form.usSavingsBondInterest), denominator: d(1) })),
          { numerator: preliminaryScheduleB.previouslyReportedSavingsBondInterest.negated(), denominator: d(1) },
        ]) : statementBound;
      if (savingsBondExclusion.gt(reportedExclusionBound) || sourcedCurrentInterest.gt(statementBound)) {
        throw new Error("Form 8815 current bond interest and exclusion must reconcile to remaining reported Box 3 statement interest");
      }
    }
    audit.merge(form8815.lines);
  }
  if (input.adjustments?.educatorExpenseSources?.length && (!marketplace || marketplace.stage === "final" || marketplace.stage === "full-repayment" || marketplace.stage === "actual-cash" || marketplace.stage === "actual-paid" || (educatorBondSources && form8815))) {
    const educatorExclusions = reconcileEducatorEducationExclusions({
      taxYear: year,
      filingStatus,
      educatorSources: input.adjustments.educatorExpenseSources,
      educationDistributions: form1099Q,
      savingsBondResult: form8815,
      savingsBondRedemptions: input.savingsBondRedemptions,
      taxpayer: input.taxpayer,
      form8815: input.form8815,
      bondSourceContext: educatorBondSources,
    });
    audit.merge(educatorExclusions.lines);
  }
  const schedB = calculateScheduleB(input, savingsBondExclusion, form8814QualifiedDividends);
  audit.merge(schedB.lines);
  const totalTaxableInterest = schedB.taxableInterest;
  audit.record("1040", "2b", "Taxable interest", totalTaxableInterest, "Schedule B Line 4");
  audit.record("1040", "3b", "Ordinary dividends", totalDividends, "Schedule B Part II total");

  // Line 9: Total income
  let totalIncome = sum(
    totalWages,
    totalTaxableInterest,
    totalDividends,
    reportedTaxableIra,
    reportedTaxablePension,
    socialSecurityBenefitsTaxable,
    capitalGainLoss,
    schedCNetProfit,
    schedFNetProfit,
    allowedScheduleETotal,
    otherIncome
  );

  let agi = totalIncome.minus(adjustments);

  if ((eblSources || k1Form461Classification) && !form461.line5ScheduleE.eq(roundDollar(adjustedScheduleETotal.plus(passiveIncomeAdjustment).minus(ptpReleasedTotal)))) {
    throw new Error("Form461 actual supplemental income must reconcile with final post-passive Schedule1 line5");
  }

  // Pub970 uses completed income after the bond exclusion and allowed passive
  // losses. Those upstream worksheets add back or exclude this deduction.
  if ((studentLoanSourceResult || d(combinedStudentLoanInterest ?? input.adjustments?.studentLoanInterest).gt(0)) && calculateOrdered("studentLoan")) {
    if (!nol && studentLoanSourceResult?.qualifiedInterest.gt(0)
      && sum(d(input.priorYear?.nolCarryforward), d(input.priorYear?.excessBusinessLossNOL), k1Form1041FinalNOL).gt(0)) {
      throw new Error("Actual student-loan and NOL claims require the coupled NOL and deduction source computation");
    }
    const studentLoanMagi = ordered?.studentLoan?.modifiedAgi ?? sum(agi, sched1.studentLoanInterest, form2555IncomeReduction,
      form2555HousingDeduction, studentLoanSourceResult?.possessionIncomeAddback ?? new Decimal(0));
    studentLoanWorksheetMagi = studentLoanMagi;
    if (studentLoanSourceOptions) {
      studentLoanInterestWorksheetResult = ordered?.studentLoan?.result ?? calculateStudentLoanInterestDeduction({
        ...studentLoanSourceOptions, modifiedAgi: studentLoanMagi,
      });
      if (!studentLoanInterestWorksheetResult.calculationComplete) throw new Error("Student-loan canonical MAGI calculation is incomplete");
      audit.merge(studentLoanInterestWorksheetResult.lines);
    }
    const previousDeduction = sched1.studentLoanInterest;
    sched1 = calculateSchedule1(sched1Input, {
      ...sched1Context, iraDeductionOverride: sched1.iraDeduction,
      studentLoanDeductionOverride: studentLoanInterestWorksheetResult?.deduction,
      studentLoanModifiedAgi: studentLoanMagi,
    }, form4797, form3903);
    const change = sched1.studentLoanInterest.minus(previousDeduction);
    adjustments = adjustments.plus(change);
    agi = agi.minus(change);
    audit.record("Student Loan MAGI Worksheet", "magi", "Canonical student-loan modified AGI", studentLoanMagi,
      ordered?.studentLoan ? "Retained Pub974 ordered student-loan worksheet using its preceding Step3 health deduction"
        : "Complete income less non-student-loan adjustments plus actual foreign/housing and possession addbacks",
      ordered?.studentLoan ? { "Retained source MAGI": studentLoanMagi } : { "Income after bond and passive worksheets": totalIncome,
        "Other Schedule1 adjustments": adjustments.minus(sched1.studentLoanInterest),
        "Form2555 excluded income": form2555IncomeReduction, "Housing deduction": form2555HousingDeduction,
        "Actual possession exclusions": studentLoanSourceResult?.possessionIncomeAddback ?? new Decimal(0) });
  }
  if (socialSecurityBenefitsWorksheet) {
    // Benefits deliberately exclude this deduction. Attach its final source
    // amount only after the canonical loan worksheet has been completed.
    socialSecurityBenefitsWorksheet.lines = socialSecurityBenefitsWorksheet.lines.map(line =>
      line.inputs["Excluded Schedule 1 student loan interest"] === undefined ? line : {
        ...line, inputs: { ...line.inputs, "Excluded Schedule 1 student loan interest": sched1.studentLoanInterest },
      });
    audit.merge(socialSecurityBenefitsWorksheet.lines);
  }
  audit.record("1040", "10", "Adjustments to income", adjustments,
    k1Form1041Section67eDeductions.gt(0)
      ? "SE deduction + other adjustments + K-1 1041 §67(e) excess deductions"
      : "SE deduction + other adjustments");

  if (marketplace && marketplace.stage !== "final" && marketplace.stage !== "full-repayment" && marketplace.stage !== "actual-cash" && marketplace.stage !== "actual-paid" && (!nol || nol.stage === "final")) {
    if (!actualHealthInsurance?.marketplacePremiums) throw new Error("Pub974 source calculation is incomplete.");
    if (!nol && sum(d(input.priorYear?.nolCarryforward), d(input.priorYear?.excessBusinessLossNOL), k1Form1041FinalNOL).gt(0)) throw new Error("Pub974 NOL coordination requires the actual circular taxable-income worksheet.");
    const repaymentLimit = marketplace.stage === "maximum" ? marketplace.historicalLimit?.repaymentLimit
      : marketplace.stage === "ordered" && !marketplace.deduction.method.startsWith("ordinary-no-ptc-") ? marketplace.deduction.historicalLimit?.repaymentLimit : undefined;
    const credit = calculatePremiumTaxCreditReturn({ input, agi, taxExemptInterest,
      foreignIncomeReduction: form2555IncomeReduction, foreignHousingDeduction: form2555HousingDeduction,
      socialSecurityBenefitsGross, socialSecurityBenefitsTaxable }, { method: year === 2025 ? "pub974-simplified-2025" : "pub974-simplified-2026", stage: marketplace.stage, repaymentLimit: repaymentLimit ?? undefined, orderedDeductionInterim: marketplace.orderedDeductionInterim
        && (passiveSpecialRequired || ordered?.kinds.some(kind => kind !== "passive")) });
    return { passiveSpecialRequired, groups: actualHealthInsurance.marketplacePremiums.groups, credit,
      deductions: { passive: passiveSpecialRequired && calculateOrdered("passive") ? form8582 : undefined, ira: iraDeductionWorksheetResult, bond: form8815,
      studentLoan: studentLoanInterestWorksheetResult && studentLoanWorksheetMagi ? { result: studentLoanInterestWorksheetResult, modifiedAgi: studentLoanWorksheetMagi } : undefined } };
  }

  // ═══════════════════════════════════════════════════════════
  // Phase 3: Deductions (Form 1040 Lines 12-15)
  // ═══════════════════════════════════════════════════════════

  const standardDeductionWorksheet = calculateStandardDeduction({
    taxpayer: input.taxpayer, facts: input.standardDeductionFacts, constants,
  });
  audit.merge(standardDeductionWorksheet.lines);
  const standardDeduction = standardDeductionWorksheet.standardDeduction;
  const deductionElection = nol?.stage === "alternative-income" && nol.actualRegularDeductionMethod
    ? nol.actualRegularDeductionMethod : input.deductionElection ?? "automatic";
  if (deductionElection === "standard" && !standardDeductionWorksheet.eligibleForStandardDeduction) {
    throw new Error("Standard deduction election is ineligible for the actual taxpayer facts");
  }

  // Form 4952: Investment interest expense deduction
  // Aggregate semantic K-1 investment interest (partnership Box 13 H or
  // S-corporation Box 12 H),
  // investment income (partnership Box 20 A or S-corporation Box 17 A),
  // partnership-only Box 20 Code AF
  // (excess business interest income that also counts as Form 4952 investment
  // income in this supported historical slice). Actual completed source
  // worksheets already include these amounts; Box 20 Code B needs a separate
  // determination that the expense is deductible on the return.
  const k1InvestmentInterestExpense = k1Agg.investmentInterestExpense;
  const k1InvestmentIncome = k1Agg.investmentIncome;
  const k1PartnershipExcessBusinessInterestIncomeForForm4952 = k1Agg.excessBusinessInterestIncomePartnership;
  const k1InvestmentExpenses = k1Agg.investmentExpenses;
  const hasK1InvestmentAmounts = !k1InvestmentInterestExpense.isZero()
    || !k1InvestmentIncome.isZero()
    || !k1PartnershipExcessBusinessInterestIncomeForForm4952.isZero()
    || !k1InvestmentExpenses.isZero();

  // Compute Form 4952 when explicit input is provided OR K-1 investment amounts exist
  const form4952Input = input.form4952;
  const needsForm4952 = form4952Input !== undefined || hasK1InvestmentAmounts;
  const form4952HasActualSources = year >= 2026
    || form4952Input?.sourceFactsConfirmed !== undefined
    || form4952Input?.sourceTaxYear !== undefined;
  let form4952: ReturnType<typeof calculateForm4952> | undefined;
  if (needsForm4952) {
    if ((input.form8814?.length ?? 0) > 0 || form4952Input?.childIncomeSources) {
      if (!form4952Input) throw new Error("Form4952 requires the actual child source partition");
      audit.merge(calculateForm4952ChildSources(form4952Input, input.form8814 ?? [], constants).lines);
    }
    if (form4952HasActualSources) {
      if (!form4952Input) throw new Error("Form4952 requires the actual completed investment source worksheet");
      form4952 = calculateForm4952(form4952Input, year);
    } else {
      form4952 = calculateForm4952({
        ...form4952Input,
        investmentInterestExpense: d(form4952Input?.investmentInterestExpense).plus(k1InvestmentInterestExpense).toString(),
        priorYearDisallowed: d(form4952Input?.priorYearDisallowed).toString(),
        grossInvestmentIncome: sum(d(form4952Input?.grossInvestmentIncome), k1InvestmentIncome, k1PartnershipExcessBusinessInterestIncomeForForm4952).toString(),
        qualifiedDividendsIncluded: d(form4952Input?.qualifiedDividendsIncluded).toString(),
        netGainFromInvestmentProperty: d(form4952Input?.netGainFromInvestmentProperty).toString(),
        electedPreferentialIncome: d(form4952Input?.electedPreferentialIncome).toString(),
        investmentExpenses: d(form4952Input?.investmentExpenses).toString(),
      }, year);
    }
  }
  if (form4952) {
    audit.merge(form4952.lines);
  }
  let form4952Amt: ReturnType<typeof calculateForm4952> | undefined;
  if (input.form4952Amt) {
    if (!form4952) throw new Error("AMT Form4952 requires the actual regular investment source worksheet");
    if ((input.form8814?.length ?? 0) > 0 || input.form4952Amt.childIncomeSources) {
      audit.merge(calculateForm4952ChildSources(input.form4952Amt, input.form8814 ?? [], constants, "amt").lines);
    }
    const calculated = calculateForm4952(input.form4952Amt, year);
    if (!calculated.sourceFactsVerified) throw new Error("AMT Form4952 actual source facts are required");
    const requiredElection = min(form4952.line4g, calculated.line4b.plus(calculated.line4e));
    if (!calculated.line4g.eq(requiredElection)) {
      throw new Error("AMT Form4952 election must equal the regular election limited to actual AMT preferential income");
    }
    form4952Amt = {
      ...calculated,
      lines: calculated.lines.map(line => ({...line,form:line.form.replace("Form 4952","Form 4952 AMT")})),
    };
    audit.merge(form4952Amt.lines);
  } else if (form4952 && (year >= 2026 || (input.form8814?.length ?? 0) > 0 || form4952Input?.childIncomeSources)) {
    throw new Error("AMT Form4952 requires separate actual investment source facts");
  }
  if (hasK1InvestmentAmounts) {
    audit.record("K-1", "inv", "K-1 investment amounts aggregated for Form 4952",
      k1InvestmentInterestExpense
        .plus(k1InvestmentIncome)
        .plus(k1PartnershipExcessBusinessInterestIncomeForForm4952)
        .plus(k1InvestmentExpenses),
      form4952HasActualSources ? "Actual completed Form4952 includes source K1 amounts once; no second aggregation" : "Historical interest/income aggregation; investment-expense information retained pending actual deductible expense classification", {
        "Investment interest expense (semantic amount → Line 1)": k1InvestmentInterestExpense,
        "Investment income (semantic amount → Line 4a)": k1InvestmentIncome,
        "Partnership Box 20 Code AF (EBII → Line 4a)": k1PartnershipExcessBusinessInterestIncomeForForm4952,
        "Investment expenses (semantic source information; actual deductible total on Line 5)": k1InvestmentExpenses,
      });
  }

  // Form 4684: Casualty and theft losses (if provided)
  const form4684 = input.form4684 ? calculateForm4684(input.form4684, agi) : undefined;
  if (form4684) {
    audit.merge(form4684.lines);
  }

  // Aggregate semantic charitable amounts for Schedule A; partnership Box 13
  // and S-corporation Box 12 use A/E/F for these categories.
  const k1CashCharitable = k1CharitableSources?.amounts.cashPublic ?? k1Agg.charitableCash;
  const k1AppreciatedProperty30 = k1CharitableSources?.amounts.capitalGainPublic ?? k1Agg.charitableCapitalGain30;
  const k1AppreciatedProperty20 = k1CharitableSources?.amounts.capitalGainPrivate ?? k1Agg.charitableCapitalGain20;
  const hasK1Charitable = !k1CashCharitable.isZero()
    || !k1AppreciatedProperty30.isZero()
    || !k1AppreciatedProperty20.isZero();
  if (hasK1Charitable) {
    audit.record("K-1", "13", "K-1 semantic charitable amounts routed to Schedule A",
      k1CashCharitable.plus(k1AppreciatedProperty30).plus(k1AppreciatedProperty20),
      "Cash (60%) + capital gain property (30%) + capital gain property (20%)", {
        "Cash (60% AGI limit)": k1CashCharitable,
        "Capital gain property (30% AGI limit)": k1AppreciatedProperty30,
        "Capital gain property (20% AGI limit)": k1AppreciatedProperty20,
      });
  }

  // ── Sales Tax Deduction Worksheet (Schedule A Line 5a alternative) ──
  let salesTaxResult: SalesTaxDeductionResult | undefined;
  let salesTaxDeductionAmount: Decimal | undefined;
  let salesTaxElectedForLine5a = false;
  if (input.salesTaxDeduction) {
    // Number of exemptions: 1 (primary) + 1 (spouse if MFJ/QSS) + dependents
    const spouseExemption = (filingStatus === "married_filing_jointly" || filingStatus === "qualifying_surviving_spouse") ? 1 : 0;
    const dependentCount = input.taxpayer.dependents?.length ?? 0;
    const exemptions = 1 + spouseExemption + dependentCount;

    salesTaxResult = calculateSalesTaxDeduction(input.salesTaxDeduction, agi, exemptions);
    audit.merge(salesTaxResult.lines);
    salesTaxDeductionAmount = salesTaxResult.totalSalesTaxDeduction;

    // Determine whether to use sales tax or income tax
    if (input.salesTaxDeduction.autoCompare) {
      // Auto-compare: compute income taxes and use whichever is larger
      const incomeTaxes = calculateStateLocalIncomeTaxDeduction(input).total;
      salesTaxElectedForLine5a = salesTaxDeductionAmount.greaterThan(incomeTaxes);
      audit.record("Sales Tax WS", "cmp", "Income tax vs sales tax comparison",
        salesTaxElectedForLine5a ? salesTaxDeductionAmount : incomeTaxes,
        salesTaxElectedForLine5a
          ? `Sales tax $${salesTaxDeductionAmount} > income tax $${incomeTaxes} → elected sales tax`
          : `Income tax $${incomeTaxes} >= sales tax $${salesTaxDeductionAmount} → using income tax`);
    } else {
      // Unconditional election
      salesTaxElectedForLine5a = true;
    }
  }

  // Schedule A for itemized deductions
  const form4952DeductibleAmount = form4952?.deductibleAmount;
  const form4684DeductibleLoss = form4684?.deductibleLoss;
  const nolContributionLimit = nol?.stage === "income" || nol?.stage === "alternative-income" ? nol.charitableContributionLimit : undefined;
  if (nolContributionLimit && nolContributionLimit.ledger !== (nol?.stage === "alternative-income" ? "alternative" : "regular")) {
    throw new Error("Charitable NOL comparison ledger must match the actual regular or alternative context");
  }
  const hasScheduleAExtra = input.scheduleA !== undefined
    || educatorBondSources !== undefined
    || nolContributionLimit !== undefined
    || input.form2555 !== undefined
    || form4952DeductibleAmount !== undefined
    || form4684DeductibleLoss !== undefined
    || hasK1Charitable
    || donationResult !== undefined
    || salesTaxElectedForLine5a;
  const schedA = calculateScheduleA(
    input,
    agi,
    filingStatus,
    constants,
    !hasScheduleAExtra
      ? undefined
      : {
        educatorBondSources,
        medicalExpenses: input.scheduleA?.medicalExpenses === undefined ? undefined : d(input.scheduleA.medicalExpenses),
        medicalMileageAsOfDate: (sourceInput as FederalInputWithMedicalDate)[medicalAsOfDate],
        medicalReceiptAsOfDate: (sourceInput as FederalInputWithMedicalDate)[medicalAsOfDate],
        personalPropertyTaxes: d(input.scheduleA?.personalPropertyTaxes),
        saltMagiAdditions: form2555IncomeReduction.plus(form2555HousingDeduction),
        investmentInterestExpense: form4952DeductibleAmount ?? d(input.scheduleA?.investmentInterestExpense),
        casualtyLossDeduction: form4684DeductibleLoss,
        gamblingWinnings: totalGamblingWinnings,
        gamblingLosses: d(input.scheduleA?.gamblingLosses),
        gamblingExpenses: d(input.scheduleA?.gamblingExpenses),
        k1CashCharitable: hasK1Charitable ? k1CashCharitable : undefined,
        k1AppreciatedProperty30: hasK1Charitable ? k1AppreciatedProperty30 : undefined,
        k1AppreciatedProperty20: hasK1Charitable ? k1AppreciatedProperty20 : undefined,
        cryptoCharitableAmounts: donationResult?.contributionAmounts,
        nolContributionLimit,
        salesTaxDeduction: salesTaxElectedForLine5a ? salesTaxDeductionAmount : undefined,
        salesTaxElected: salesTaxElectedForLine5a,
      }
  );
  audit.merge(schedA.lines);
  // Add K-1 Form 1041 deductions to Schedule A
  let itemizedDeductions = schedA.totalItemized;
  // Box 11 Code B: Non-miscellaneous itemized deductions from terminating trust/estate
  if (k1Form1041FinalNonMiscItemized.greaterThan(0)) {
    itemizedDeductions = itemizedDeductions.plus(k1Form1041FinalNonMiscItemized);
    audit.record("Sched A", "16b", "Final year non-misc itemized deductions (K-1 1041)", k1Form1041FinalNonMiscItemized,
      "K-1 (Form 1041) Box 11 Code B — non-miscellaneous itemized deductions on termination per IRC §642(h)");
  }
  const hasK1Form1041ItemizedAdditions = k1Form1041EstateTaxDeduction.greaterThan(0) || k1Form1041FinalNonMiscItemized.greaterThan(0);
  audit.record("Sched A", "17", "Total itemized deductions", itemizedDeductions,
    hasK1Form1041ItemizedAdditions
      ? "Medical + SALT + mortgage + limited charitable contributions + K-1 1041 estate/trust deductions"
      : "Medical + SALT + mortgage + charitable");
  // Collect all Form 8889 results for auto-deriving Form 5329 Part VII HSA excess contributions
  const allForm8889Results: Form8889Result[] = [
    ...(sched1.form8889 ? [sched1.form8889] : []),
    ...(sched1.form8889ByOwner
      ? Object.values(sched1.form8889ByOwner).filter(
          (r): r is Form8889Result => r !== undefined
        )
      : []),
  ];
  const educationException = resolveForm5329EducationSource(input, iraTaxable);
  const firstHome = resolveForm5329FirstHomeSource(input, iraTaxable);
  const normalizedForm5329 = buildForm5329Input(
    input.form5329,
    input.taxpayer,
    input.form1099R ?? [],
    form8606,
    schedA.medicalDeduction,
    input.form5329HsaByOwner ? [] : allForm8889Results,
    firstHome,
    educationException,
  );
  if (firstHome) {
    const { source, taxableDistribution } = firstHome;
    audit.record("Form 5329 first home", "09-source", "Qualified acquisition payment from the owner's IRA proceeds",
      d(source.qualifiedPayment.amount), "Verified purchase and payment within 120 days of the owner receiving the IRA distribution",
      {
        "Taxable distribution": taxableDistribution,
        "Distribution received": source.distributionReceivedDate,
        "Binding purchase contract": source.bindingContractDate,
        "Acquisition payment": source.qualifiedPayment.date,
        "Prior lifetime qualifying distributions": d(source.priorQualifiedFirstTimeHomebuyerDistributions),
      });
  }

  const deductionSelection = calculateFederalDeductionSelection({ taxYear: year, election: deductionElection,
    eligibleForStandardDeduction: standardDeductionWorksheet.eligibleForStandardDeduction, standardDeduction,
    itemizedDeductions, nonitemizerCharitableDeduction: schedA.nonitemizerCharitableDeduction });
  let { deductionUsed, deductionAmount } = deductionSelection;

  // Section 199A deductions follow the individual and the contributing trade.
  const k1QbiLosses = calculateK1QbiLossReturn(input, { scheduleE: schedE, form8582, form461 });
  audit.merge(k1QbiLosses.lines);
  const actualRegularNolForQbi = nol?.stage === "final" ? nol.worksheet
    : nol?.stage === "alternative-income" && !nol.modified ? nol.actualRegularNol : undefined;
  const eblQbi = calculateQbiEblNol(input, actualRegularNolForQbi ? { regular: actualRegularNolForQbi } : undefined);
  if (nol?.stage === "alternative-income" && !nol.modified) {
    if (eblQbi.vintages.length && !eblQbi.calculationComplete) throw new Error("Actual AMT QBI replay requires the completed regular EBL deduction by vintage");
    audit.merge(eblQbi.lines);
  }
  const ownerOf = (owner?: "primary" | "spouse") => owner ?? (filingStatus !== "married_filing_jointly" ? "primary" : undefined);
  const necOwnersForQBI = new Set(input.form1099Nec.filter(f => !d(f.nonemployeeCompensation).isZero()).map(f => f.accountHolder));
  const cOwnerForQBI = input.scheduleC?.accountHolder ?? (necOwnersForQBI.size === 1 ? [...necOwnersForQBI][0] : undefined);
  const deductionSources: QBIDeductionSource[] = [];
  const zeroQbiSourceNames: string[] = [];
  if (input.scheduleC || !schedC.netProfit.isZero()) deductionSources.push({id:"scheduleC",name:input.scheduleC?.businessName ?? "Schedule C",
    qbi:schedC.netProfit.minus(foreignQbiProfit.get("scheduleC") ?? d("0")),netSEEarnings:schedC.netProfit.minus(foreignQbiProfit.get("scheduleC") ?? d("0")),accountHolder:ownerOf(cOwnerForQBI),materiallyParticipated:input.scheduleC?.qbiMateriallyParticipated,
    form8995ALimits: { w2Wages: d(input.scheduleC?.w2WagesPaid), ubia: d(input.scheduleC?.ubiaQualifiedProperty), isSST: input.scheduleC?.isSST ?? false } });
  if (input.scheduleF || !schedFNetProfit.isZero()) deductionSources.push({id:"scheduleF",name:input.scheduleF?.principalCropOrActivity ?? "Schedule F",
    qbi:schedFNetProfit,netSEEarnings:farmSeNetProfit,accountHolder:ownerOf(input.scheduleF?.accountHolder),
    materiallyParticipated:excludedCashFarmCrp.gt(0) ? true : input.scheduleF?.qbiMateriallyParticipated,
    form8995ALimits: { w2Wages: d(input.scheduleF?.w2WagesPaid), ubia: d(input.scheduleF?.ubiaQualifiedProperty), isSST: false } });
  if (!cryptoBusinessNet.isZero()) deductionSources.push({id:"cryptoBusiness",name:"Cryptocurrency business",
    qbi:cryptoBusinessNet,netSEEarnings:cryptoBusinessNet,accountHolder:ownerOf(input.cryptoIncome?.businessAccountHolder)});
  seSourceInput.scheduleK1.forEach((k1,index)=>{
    const qbi=(k1QbiLosses.activities.find(source=>source.k1Index===index)?.currentQbi ?? d(k1.section199AQBI)).minus(foreignQbiProfit.get(`scheduleK1:${index}`) ?? d("0"));
    // Foreign earnings carry no U.S. share of the deduction, so they take none of it here.
    const netSEEarnings=k1.entityType === "s_corporation" ? d("0") : (foreignK1Earnings.has(`scheduleK1:${index}`) ? k1SelfEmploymentAmount(k1) : d(k1.selfEmploymentNetEarningsAfterAdjustments ?? k1.selfEmploymentEarnings))
      .minus(foreignK1QbiEarnings.get(`scheduleK1:${index}`) ?? d("0"));
    if (!qbi.isZero() || !netSEEarnings.isZero()) {
      deductionSources.push({id:`scheduleK1:${index}`,name:k1.partnershipName,
        qbi,netSEEarnings,accountHolder:ownerOf(k1.accountHolder),materiallyParticipated:k1.qbiMateriallyParticipated,
        excludedSEIncome:!d(k1.guaranteedPayments).isZero() || qbi.isZero(),
        form8995ALimits: { w2Wages: d(k1.section199AW2Wages), ubia: d(k1.section199AUBIA), isSST: k1.section199AIsSST ?? false } });
    } else {
      // Canonical K-1 amounts default to zero. Keep the original name for
      // collision checks when a legacy election supplies only a display name.
      zeroQbiSourceNames.push(k1.partnershipName);
    }
  });
  let qbiAllocation = input.qbiDeductionAllocations;
  if (excludedCashFarmCrp.gt(0)) {
    const farmOwner = input.scheduleF?.accountHolder;
    const farmOwnerDeduction = schedSE.perTaxpayer.find(row => row.accountHolder === farmOwner)?.deductibleHalf ?? d(0);
    if (farmOwnerDeduction.gt(0)) {
      const sameOrUnassigned = (owner?: "primary" | "spouse") => ownerOf(owner) === undefined || ownerOf(owner) === farmOwner;
      const hasOtherTrade = (sameOrUnassigned(cOwnerForQBI) && (!schedC.grossIncome.isZero() || !schedC.netProfit.isZero()))
        || (sameOrUnassigned(input.cryptoIncome?.businessAccountHolder) && (!cryptoBusinessGross.isZero() || !cryptoBusinessNet.isZero()))
        || seSourceInput.scheduleK1.some(k1 => k1.entityType !== "s_corporation" && sameOrUnassigned(k1.accountHolder));
      if (!farmSeNetProfit.gt(0) || hasOtherTrade) {
        throw new Error("Cash-farm CRP requires separate QBI gross income attribution for the owner's contributing trades.");
      }
      if (qbiAllocation) {
        const amounts = qbiAllocation.rows.filter(row => row.accountHolder === farmOwner && d(row.deductibleSelfEmploymentTax).gt(0));
        if (amounts.length !== 1 || amounts[0].sourceId !== "scheduleF" || !d(amounts[0].deductibleSelfEmploymentTax).eq(farmOwnerDeduction)) {
          throw new Error("Cash-farm CRP QBI deduction must reconcile to the owner's contributing trade.");
        }
      }
    }
  }
  if (marketplace && nol && nol.stage !== "final" && actualHealthInsurance && qbiAllocation) {
    // An actual final-return allocation is not a claim to the same health amount
    // in every statutory income replay. Recompute its health column from this
    // context's canonical gross-income allocation; validate the original at final.
    const sources = actualHealthInsurance.healthSources;
    if (deductionSources.some(source => source.excludedSEIncome && sources.some(row => row.sourceId === source.id && row.amount.gt(0)))) {
      throw new Error("Pub974 NOL with mixed QBI income needs its context-specific health allocation method.");
    }
    qbiAllocation = { ...qbiAllocation, rows: qbiAllocation.rows.map(row => ({ ...row,
      selfEmployedHealthInsurance: sum(...sources.filter(source => source.accountHolder === row.accountHolder
        && (row.sourceId === "nonQbi" ? source.nonQbi : !source.nonQbi && source.sourceId === row.sourceId)).map(source => source.amount)).toFixed(),
    })) };
  }
  const qbiSourceDeductions=calculateQBISourceDeductions({taxYear:year,sources:deductionSources,
    selfEmploymentDeductions:schedSE.perTaxpayer.map(row=>({accountHolder:row.accountHolder,amount:row===foreignSeOwner ? row.deductibleHalf.minus(foreignQbiSeDeduction) : row.deductibleHalf})),
    healthInsuranceDeduction:seHealthInsurance,retirementPlanDeduction:d(input.adjustments?.seRetirementContributions),
    sourceFactsVerified:schedSE.sourceFactsVerified,allocation:qbiAllocation,
    healthInsuranceSources:actualHealthInsurance?.healthSources,retirementPlanSources:actualHealthInsurance?.retirementSources});
  audit.merge(qbiSourceDeductions.lines);
  if (foreignQbiProfit.get("scheduleC")?.gt(0) && input.schedule1A?.businessTips?.length) throw new Error("Schedule 1-A business tips with foreign Schedule C profit need a separate method");
  const schedule1AReturn = input.schedule1A ? calculateSchedule1AReturn({
    input: sourceInput, form8919NecSource, agi, foreignExcludedIncome: form2555IncomeReduction.plus(form2555HousingDeduction), tipPayroll, scheduleC: schedC,
    businessSources: deductionSources, adjustedBusinessSources: qbiSourceDeductions.sources,
    businessDeductionsVerified: qbiSourceDeductions.sourceFactsVerified,
  }) : undefined;
  const schedule1A = schedule1AReturn?.schedule1A;
  let nonitemizerCharitableDeduction = deductionSelection.nonitemizerCharitableDeduction;
  let additionalDeductions = (schedule1A?.totalDeduction ?? d("0")).plus(nonitemizerCharitableDeduction);
  if (nol?.modified) additionalDeductions = additionalDeductions.minus(schedule1A?.seniorDeduction ?? d("0"));
  if (schedule1A) audit.merge(schedule1A.lines);
  if (schedule1AReturn) audit.merge(schedule1AReturn.lines);
  audit.record("1040", year === 2026 ? "13a" : "13b", "Additional deductions from Schedule 1-A", schedule1A?.totalDeduction ?? d("0"),
    `Schedule 1-A line ${year === 2026 ? "44" : "38"}; no change to AGI or payroll taxes`);
  const noQbiLimits = { w2Wages: d(0), ubia: d(0), isSST: false };
  const adjustedQbiSources: QBIBusinessSource[] = qbiSourceDeductions.sources.map(source => ({ ...source,
    ...(source.form8995ALimits ?? noQbiLimits),
    qbi: source.qbi.minus(schedule1AReturn?.businessQbiExclusions.find(row => row.sourceId === source.id)?.amount ?? d("0")),
  }));
  const qbiSources = adjustedQbiSources.filter(source => !source.qbi.isZero());
  zeroQbiSourceNames.push(...adjustedQbiSources.filter(source => source.qbi.isZero()).map(source => source.name));
  // K-1 Form 1041 Box 14 Code I: QBI from estates/trusts
  // Trust QBI is NOT self-employment income — no SE tax adjustment needed
  for (const k1 of k1Form1041s) {
    const k1QBI = d(k1.section199AQBI);
    if (!k1QBI.isZero()) {
      qbiSources.push({
        name: k1.estateTrustName, qbi: k1QBI, materiallyParticipated: k1.qbiMateriallyParticipated,
        w2Wages: d(k1.section199AW2Wages), ubia: d(k1.section199AUBIA), isSST: k1.section199AIsSST ?? false,
      });
    } else {
      zeroQbiSourceNames.push(k1.estateTrustName);
    }
  }

  // Prior released qualified losses retain their origin-year character and
  // enter the separate prior-loss amount, not the current rental's QBI.
  const rentalLossQbi = new Map<number, PassiveLossQBIResult>();
  let releasedPriorQualifiedRentalLoss = k1QbiLosses.priorQualifiedLoss.plus(eblQbi.currentQualifiedDeduction ?? 0);
  let releasedPriorActiveRentalLoss: Decimal | undefined = (eblQbi.currentQualifiedDeduction?.gt(0) && eblQbi.currentActiveQualifiedDeduction === undefined)
    || k1QbiLosses.priorActiveQualifiedLoss === undefined ? undefined
    : k1QbiLosses.priorActiveQualifiedLoss.plus(eblQbi.currentActiveQualifiedDeduction ?? 0);
  for (const prior of input.priorYear?.suspendedPassiveLosses ?? []) {
    if (prior.qbiLossTracking && !passiveRentals.some(({ rental }) => rental.description === prior.partnershipName)
      && !k1QbiLosses.activities.some(source => input.scheduleK1[source.k1Index].partnershipName === prior.partnershipName)) {
      throw new Error("Actual passive QBI tracking requires its supported rental source; partnership loss character needs its separate source method");
    }
  }
  for (const [ri, { rental, propertyIndex }] of passiveRentals.entries()) {
    const prop = input.rentalProperties[propertyIndex];
    const row = form8582.activityRows.find(activity => activity.sourceIndex === k1PassiveCount + ri);
    const alloc = form8582.activityAllocations.find(activity => activity.sourceIndex === k1PassiveCount + ri);
    const priorSources = (input.priorYear?.suspendedPassiveLosses ?? []).filter(prior => prior.partnershipName === rental.description);
    const tracking = priorSources.find(prior => prior.qbiLossTracking)?.qbiLossTracking;
    const actualQbiSource = prop?.qualifiesForQBI || prop?.sourceFactsConfirmed === true || tracking !== undefined
      || (year === 2026 && row?.priorYearSuspendedLoss.gt(0));
    if (!actualQbiSource) continue; // Historical unqualified 2025 preview remains unverified.
    if (!row || (tracking && priorSources.length !== 1)) throw new Error("Passive QBI tracking requires unambiguous actual rental source identity");
    const tracked = calculatePassiveLossQBI({ taxYear: year, activityName: rental.description,
      currentIncome: row.currentIncome, currentLoss: row.currentLoss.abs(), priorLoss: row.priorYearSuspendedLoss,
      totalAllowedLoss: alloc?.allowedLoss ?? d("0"), currentQualifiesForQbi: prop?.qualifiesForQBI === true, tracking });
    if (tracked.priorQualifiedLoss.gt(0) && excessBusinessLossAddback.gt(0)) {
      throw new Error("Released passive QBI losses require actual post-passive limitation allocation before entering QBI");
    }
    rentalLossQbi.set(k1PassiveCount + ri, tracked);
    audit.merge(tracked.lines);
    releasedPriorQualifiedRentalLoss = releasedPriorQualifiedRentalLoss.plus(tracked.priorQualifiedLoss);
    if (tracked.priorActiveQualifiedLoss === undefined) releasedPriorActiveRentalLoss = undefined;
    else if (releasedPriorActiveRentalLoss !== undefined) releasedPriorActiveRentalLoss = releasedPriorActiveRentalLoss.plus(tracked.priorActiveQualifiedLoss);
    const rentalQBI = tracked.currentYearQbi;
    if (!rentalQBI.isZero()) {
      qbiSources.push({
        name: rental.description, qbi: rentalQBI, materiallyParticipated: prop.qbiMateriallyParticipated,
        w2Wages: d(prop.qbiW2Wages), ubia: d(prop.qbiUBIA), isSST: prop.qbiIsSST ?? false,
      });
      audit.record("1040", "13-QBI-rental", `Rental QBI: ${rental.description}`,
        rentalQBI,
        "Qualified current income less current losses allowed after FIFO prior use; released prior qualified losses transferred separately");
    } else if (prop?.qualifiesForQBI) {
      zeroQbiSourceNames.push(rental.description);
    }
  }

  // Aggregate qualified REIT dividends from 1099-DIV Box 5, K-1 1065/1120S, and K-1 1041 statements
  const qualifiedReitDividends = sum(
    divAgg.section199ADividends,
    k1Agg.section199AQualifiedReitDividends,
    ...k1Form1041s.map((k1) => d(k1.section199AQualifiedReitDividends))
  );

  // Carry signed current PTP amounts into both forms after any actual section 469(k) reconciliation.
  const ptpSources: QBIBusinessSource[] = [];
  let releasedPriorQualifiedPtpLoss = new Decimal(0);
  let unknownPtpSstb = false;
  let reviewedPtpLoss = false;
  for (const [sourceIndex, k1] of input.scheduleK1.entries()) {
    const allowance = k1.isPubliclyTradedPartnership && k1.isPassiveActivity
      ? ptpSourceResult.ptpLossAllowances?.find(row => row.name === k1.partnershipName) : undefined;
    const { currentAmount: ptpIncome, releasedPriorQualifiedLoss: releasedQualifiedLoss, reviewed } =
      reconcileQualifiedPtpLossSource(year, k1, schedE.partnerships[sourceIndex], allowance);
    if (reviewed) {
      reviewedPtpLoss = true;
      releasedPriorQualifiedPtpLoss = releasedPriorQualifiedPtpLoss.plus(releasedQualifiedLoss);
      audit.record("Section 199A PTP", `${sourceIndex + 1}-current`, "Allowed current qualified PTP amount", ptpIncome,
        "Confirmed signed statement amount after excluding current suspended losses");
      audit.record("Section 199A PTP", `${sourceIndex + 1}-released`, "Released prior qualified PTP loss", releasedQualifiedLoss,
        "Actual originally qualified portion of a now-allowed passive loss, reported separately from the filed section 199A carry");
    }
    if (!ptpIncome.isZero()) {
      unknownPtpSstb ||= k1.section199APTPIsSST === undefined;
      ptpSources.push({
        name: `${k1.partnershipName} (PTP)`,
        qbi: ptpIncome,
        w2Wages: d(k1.section199APTPW2Wages ?? "0"),
        ubia: d(k1.section199APTPUBIA ?? "0"),
        isSST: k1.section199APTPIsSST ?? false,
      });
    }
  }
  // K-1 Form 1041 PTP sources
  for (const k1 of k1Form1041s) {
    const ptpIncome = d(k1.section199AQualifiedPTPIncome);
    if (!ptpIncome.isZero()) {
      unknownPtpSstb ||= k1.section199APTPIsSST === undefined;
      ptpSources.push({
        name: `${k1.estateTrustName} (PTP)`,
        qbi: ptpIncome,
        w2Wages: new Decimal(0),
        ubia: new Decimal(0),
        isSST: k1.section199APTPIsSST ?? false,
      });
    }
  }

  const qualifiedPTPIncome = sum(...ptpSources.map(source => source.qbi));
  const reitPtpLossSource = input.priorYear?.reitPtpLossSource;
  const filedReitPtpLoss = d(reitPtpLossSource?.amount);
  if (reitPtpLossSource) {
    if (reitPtpLossSource.sourceFactsConfirmed !== true || !reitPtpLossSource.sourceReference.trim()
      || !["form_8995", "form_8995_a"].includes(reitPtpLossSource.sourceForm)) {
      throw new Error("Prior REIT and PTP loss requires a confirmed filed source");
    }
    if (reitPtpLossSource.sourceTaxYear !== year - 1) {
      throw new Error("Prior REIT and PTP loss must come from the immediately preceding return year");
    }
    const continuingOwnership = filingStatus === "married_filing_jointly"
      ? reitPtpLossSource.owner === "joint" && reitPtpLossSource.sameJointFilersConfirmed === true
      : reitPtpLossSource.owner === "primary";
    if (!continuingOwnership) throw new Error("Prior REIT and PTP loss requires confirmed continuing filer ownership");
    if (!filedReitPtpLoss.isFinite() || filedReitPtpLoss.lt(0)) throw new Error("Prior REIT and PTP loss must be finite and nonnegative");
  }
  const priorYearReitPtpLoss = filedReitPtpLoss.plus(releasedPriorQualifiedPtpLoss);
  const hasReitPtpSource = reitPtpLossSource !== undefined || !qualifiedReitDividends.isZero()
    || ptpSources.length > 0 || reviewedPtpLoss;

  function computeQBI(selectedDeduction: Decimal, otherDeductions: Decimal) {
    let qbiDeduction = new Decimal(0);
    const taxableIncomeBeforeQBI = zeroFloor(agi.minus(selectedDeduction).minus(otherDeductions));
    let form8995Result: import("./forms/form-8995.js").Form8995Result | undefined;
    let form8995AResult: import("./forms/form-8995-a.js").Form8995AResult | undefined;
    if (nol?.stage === "income" || (nol?.stage === "alternative-income" && nol.modified)) return { qbiDeduction, form8995Result, form8995AResult };
    if (nol?.stage === "alternative-income" && nol.actualRegularQbiDeduction !== undefined) {
      if (!nol.actualRegularQbiDeduction.isFinite() || nol.actualRegularQbiDeduction.lt(0)) throw new Error("Actual AMT replay requires the completed nonnegative regular199A deduction");
      return { qbiDeduction: nol.actualRegularQbiDeduction, form8995Result, form8995AResult };
    }

    const hasQBISources = qbiSources.length > 0 || qualifiedReitDividends.greaterThan(0) || !qualifiedPTPIncome.isZero()
      || ptpSources.length > 0 || priorYearReitPtpLoss.gt(0)
      || d(input.priorYear?.qbiLossCarryforward).gt(0) || releasedPriorQualifiedRentalLoss.gt(0);
    const hasReitPtpLoss = priorYearReitPtpLoss.gt(0) || qualifiedReitDividends.plus(qualifiedPTPIncome).lt(0);
    if (hasQBISources && (year === 2026 || taxableIncomeBeforeQBI.greaterThan(0) || input.qbiLossSources !== undefined || hasReitPtpLoss)) {
      const qbiThreshold = constants.qbi.simplifiedThreshold[filingStatus];
      const priorQBILoss = d(input.priorYear?.qbiLossCarryforward).plus(releasedPriorQualifiedRentalLoss);
      const priorYearActiveQBILoss = releasedPriorActiveRentalLoss !== undefined
        && (!d(input.priorYear?.qbiLossCarryforward).gt(0) || input.priorYear?.activeQbiLossCarryforward !== undefined)
        ? d(input.priorYear?.activeQbiLossCarryforward).plus(releasedPriorActiveRentalLoss) : undefined;

      if (taxableIncomeBeforeQBI.lte(qbiThreshold)) {
        // Simplified Form 8995: no W-2/UBIA limitations, no SSTB phase-out
        form8995Result = calculateForm8995({
          taxYear: year,
          priorYearActiveQBILoss,
          qbiSources,
          qualifiedReitDividends,
          qualifiedPTPIncome,
          priorYearReitPtpLoss,
          priorYearQBILoss: priorQBILoss,
          taxableIncomeBeforeQBI,
          netCapitalGain: min(schedD.netLongTerm, schedD.netCapitalGainLoss),
          qualifiedDividends,
        });
        qbiDeduction = form8995Result.qbiDeduction;
      } else {
        if (year === 2026 && unknownPtpSstb) {
          throw new Error("2026 detailed QBI requires the actual SSTB designation for each qualified PTP amount");
        }
        // Detailed Form 8995-A: W-2/UBIA limitations and SSTB phase-out apply
        // Part IV aggregation elections from taxpayer input
        const aggregationElections = (input.priorYear?.qbiAggregationElections ?? []).map((e) => ({
          name: e.name,
          componentBusinessNames: e.componentBusinessNames,
        }));

        form8995AResult = calculateForm8995A({
          taxYear: year,
          priorYearActiveQBILoss,
          qbiSources,
          ptpSources: ptpSources.length > 0 ? ptpSources : undefined,
          qualifiedReitDividends,
          priorYearReitPtpLoss,
          aggregationElections: aggregationElections.length > 0 ? aggregationElections : undefined,
          zeroQbiSourceNames,
          priorYearQBILoss: priorQBILoss,
          taxableIncomeBeforeQBI,
          netCapitalGain: min(schedD.netLongTerm, schedD.netCapitalGainLoss),
          qualifiedDividends,
          simplifiedThreshold: qbiThreshold,
          phaseInRange: constants.qbi.phaseInRange[filingStatus],
        });
        qbiDeduction = form8995AResult.qbiDeduction;
      }
    }
    return { qbiDeduction, form8995Result, form8995AResult };
  }
  let qbiCalculation = computeQBI(deductionAmount, additionalDeductions);
  let itemizedDeductionReduction = new Decimal(0);
  if (year === 2026) {
    const availableHistoricalNol = d(input.priorYear?.nolCarryforward ?? input.priorYear?.excessBusinessLossNOL).plus(k1Form1041FinalNOL);
    if (availableHistoricalNol.gt(0) && !nol) throw new Error("2026 NOL and deduction coordination is not yet supported");
    if (deductionUsed === "itemized") {
      const topBracket = constants.taxBrackets[filingStatus].find(bracket => bracket.rate.eq("0.37"));
      if (!topBracket) throw new Error("Missing 37% bracket for itemized limitation");
      const limitation = calculateItemizedDeductionLimit({
        taxYear: year, itemizedDeductions,
        taxableIncomeBeforeItemized: agi.minus(qbiCalculation.qbiDeduction).minus(schedule1A?.totalDeduction ?? d("0"))
          .plus(nol?.modified ? schedule1A?.seniorDeduction ?? d("0") : d("0")),
        topBracketThreshold: topBracket.min,
      });
      audit.merge(limitation.lines);
      itemizedDeductionReduction = limitation.reduction;
      itemizedDeductions = limitation.allowedDeduction;
      if (deductionElection === "automatic" && standardDeductionWorksheet.eligibleForStandardDeduction
        && itemizedDeductions.lte(standardDeduction.plus(schedA.nonitemizerCharitableDeduction))) {
        deductionUsed = "standard";
        deductionAmount = standardDeduction;
        nonitemizerCharitableDeduction = schedA.nonitemizerCharitableDeduction;
        additionalDeductions = (schedule1A?.totalDeduction ?? d("0")).plus(nonitemizerCharitableDeduction);
        if (nol?.modified) additionalDeductions = additionalDeductions.minus(schedule1A?.seniorDeduction ?? d("0"));
        qbiCalculation = computeQBI(deductionAmount, additionalDeductions);
      } else {
        deductionAmount = itemizedDeductions;
      }
    }
  }
  const { qbiDeduction, form8995Result, form8995AResult } = qbiCalculation;
  if (section45WSecondYearAsOfDate !== undefined && (
    form8995AResult || qbiSources.some(source => !("id" in source) || source.id !== "scheduleC") || hasReitPtpSource
    || input.qbiLossSources || input.qbiDeductionAllocations || !releasedPriorQualifiedRentalLoss.isZero()
    || input.priorYear?.qbiAggregationElections.length || !d(input.priorYear?.qbiLossCarryforward).isZero()
    || !d(input.priorYear?.activeQbiLossCarryforward).isZero()
  )) {
    throw new Error("Second-year Section 45W depreciation requires a separately reconciled Section 199A computation for this return.");
  }
  if (section45WCurrentCredit && form8995AResult) {
    throw new Error("Current Section 45W credit requires separate actual Section 199A basis, wages and activity classification for Form 8995-A.");
  }
  if (year === 2026 && deductionUsed !== "itemized" && schedA.charitableCarryforward.gt(0)
    && !schedA.nonitemizedCharitableCarryover && !schedA.currentCharitableCandidates && !schedA.priorCashCurrentProperty && !schedA.determinedCharitableFloor) {
    throw new Error("Nonitemized charitable carry requires the complete supported otherwise-allowable source method; retained sources cannot bypass current/prior floor proof");
  }
  audit.merge(calculateFederalDeductionSelection({ taxYear: year, election: deductionElection,
    eligibleForStandardDeduction: standardDeductionWorksheet.eligibleForStandardDeduction, standardDeduction,
    itemizedDeductions, nonitemizerCharitableDeduction: schedA.nonitemizerCharitableDeduction }).lines);
  if (input.charitableCarryoverSources) {
    schedA.charitableTreatment = calculateSelectedCharitableCarryover({ taxYear: year, deductionMethod: deductionUsed, scheduleA: schedA });
    audit.merge(schedA.charitableTreatment.lines);
  }
  // A newly suspended SSTB loss retains this year's applicable percentage.
  // Future utilization must not substitute that future year's SSTB status.
  const originatingQbiTaxableIncome = form8995Result?.taxableIncomeBeforeQBI ?? form8995AResult?.taxableIncomeBeforeQBI
    ?? zeroFloor(agi.minus(deductionAmount).minus(additionalDeductions));
  const originatingSstPercentage = Decimal.max(0, Decimal.min(1, d("1").minus(
    Decimal.max(0, originatingQbiTaxableIncome.minus(constants.qbi.simplifiedThreshold[filingStatus]))
      .div(constants.qbi.phaseInRange[filingStatus]))));
  for (const [sourceIndex, tracked] of rentalLossQbi) {
    const source = passiveRentals[sourceIndex - k1PassiveCount];
    const prop = source && input.rentalProperties[source.propertyIndex];
    if (!prop?.qualifiesForQBI || !prop.qbiIsSST) continue;
    tracked.remainingVintages = tracked.remainingVintages.map(vintage => {
      if (vintage.taxYear !== year) return vintage;
      const qualifiedOriginalLoss = roundDollar(vintage.originalLoss.times(originatingSstPercentage));
      // A new columnA vintage is only the loss actually suspended this year.
      // No utilization precedes its opening columnI qualified balance.
      const qualifiedRemainingLoss = qualifiedOriginalLoss;
      audit.record("Passive Loss QBI", `${prop.description}:originating-SSTB`, "Originating-year suspended SSTB qualified loss", qualifiedOriginalLoss,
        "Actual originating-year taxable income determines the fixed qualified percentage retained for future release",
        { "Taxable income before QBI": originatingQbiTaxableIncome, "Applicable percentage": originatingSstPercentage,
          "Original loss": vintage.originalLoss, "Qualified loss remaining": qualifiedRemainingLoss });
      return { ...vintage, qualifiedOriginalLoss, qualifiedRemainingLoss };
    });
  }
  for (const activity of k1QbiLosses.activities) {
    if (!input.scheduleK1[activity.k1Index].section199AIsSST) continue;
    for (const stage of activity.stages) {
      stage.remainingVintages = stage.remainingVintages.map(vintage => {
        if (vintage.taxYear !== year || stage.sourceCurrentLoss.isZero()) return vintage;
        const rawSuspendedLoss = stage.sourceCurrentLoss.minus(stage.currentAllowedLoss);
        const qualifiedOriginalLoss = roundDollar(rawSuspendedLoss.times(stage.sourceCurrentQualifiedLoss)
          .div(stage.sourceCurrentLoss).times(originatingSstPercentage));
        audit.record("QBI Loss Character", `${activity.sourceId}:${stage.limitation}:originating-SSTB`,
          "Originating-year suspended SSTB qualified loss", qualifiedOriginalLoss,
          "Actual original source fraction and originating taxable-income percentage; fixed character retained for future release",
          { "Taxable income before QBI": originatingQbiTaxableIncome, "Applicable percentage": originatingSstPercentage,
            "Original loss": vintage.originalLoss });
        return { ...vintage, qualifiedOriginalLoss, qualifiedRemainingLoss: qualifiedOriginalLoss };
      });
    }
    if (activity.excessBusinessLossVintage && activity.excessBusinessLossCurrentOrigin) {
      const original = input.scheduleK1[activity.k1Index];
      const vintage = activity.excessBusinessLossVintage;
      const qualifiedOriginalLoss = roundDollar(vintage.originalLoss.times(d(original.section199AQBI).abs())
        .div(d(original.ordinaryIncome).abs()).times(originatingSstPercentage));
      activity.excessBusinessLossVintage = { ...vintage, qualifiedOriginalLoss, qualifiedRemainingLoss: qualifiedOriginalLoss };
      audit.record("QBI EBL Character", `${activity.sourceId}:originating-SSTB`, "Originating-year EBL suspended SSTB character", qualifiedOriginalLoss,
        "Actual current EBL source fraction and originating taxable-income percentage; prior released character is never requalified",
        { "Original loss": vintage.originalLoss, "Applicable percentage": originatingSstPercentage });
    }
  }
  if (form8995Result) audit.merge(form8995Result.lines);
  if (form8995AResult) audit.merge(form8995AResult.lines);
  audit.record("1040", year === 2026 ? "12e" : "12", "Standard or itemized deduction", deductionAmount, `${deductionUsed} deduction selected after applicable limitations`);
  audit.record("1040", year === 2026 ? "12f" : "nonitemizer-charity", "Nonitemizer charitable deduction", nonitemizerCharitableDeduction,
    "2026 current eligible cash under section170(p); actual nonitemization is distinct from standard deduction eligibility");
  audit.record("1040", year === 2026 ? "13b" : "13", "Section 199A deduction", qbiDeduction,
    qbiDeduction.isZero() ? "No QBI sources or zero deduction" :
    form8995AResult ? `Form 8995-A: $${qbiDeduction}` : `Form 8995: $${qbiDeduction}`);

  const totalDeduction = deductionAmount.plus(qbiDeduction).plus(additionalDeductions);
  audit.record("1040", "14", "Total deductions", totalDeduction,
    year === 2026 ? "Line 12e + Line 12f + Line 13a + Line 13b" : "Line 12 + Line 13a QBI + Line 13b Schedule 1-A");

  // Line 15: Taxable income (preliminary, before NOL deduction)
  const rawTaxableIncome = agi.minus(totalDeduction);
  const preNolTaxableIncome = zeroFloor(rawTaxableIncome);
  const amtIncomeInput = (income: Decimal, regularNolDeduction?: Decimal, alternativeTaxNolDeduction?: Decimal): Form6251IncomeInput => ({
    taxableIncome: income, regularNolDeduction, alternativeTaxNolDeduction, totalDeductions: totalDeduction,
    standardDeductionAmount: deductionUsed === "standard" ? deductionAmount : d("0"),
    seniorDeduction: nol?.modified ? d("0") : schedule1A?.seniorDeduction,
    saltDeduction: schedA.saltDeduction.plus(schedA.foreignIncomeTaxDeduction),
    investmentInterestAdjustment: form4952Amt && form4952
      ? deductionUsed === "itemized" ? form4952.line8.minus(form4952Amt.line8) : d("0") : undefined,
    depletionAdjustment: k1Agg.amtDepletion,
    specifiedPrivateActivityBondInterest: form6251BondSources.privateActivityBondInterest.plus(form8814AmtSources.privateActivityBondInterest),
    section1202Preference: nol?.modified ? d("0") : schedD.section1202AmtPreference,
    dispositionAdjustment: k1Agg.amtAdjustedGainOrLoss,
    depreciationAdjustment: k1Agg.amtDepreciationAdjustment,
    otherAdjustments: k1Agg.amtOtherItems.plus(k1Form1041AmtAdjustment)
      .plus(nol?.stage === "final" ? nol.worksheet.priorCharitableAlternativeAdjustment?.amount ?? d("0") : d("0"))
      .minus(deductionUsed === "itemized" ? itemizedDeductionReduction : d("0")),
    filingStatus, isItemizing: deductionUsed === "itemized",
  });
  if (nol?.stage === "income") return {
    agi, taxableIncome: rawTaxableIncome, iraDeduction: sched1.iraDeduction, socialSecurityBenefitsTaxable,
    allowedPassiveLoss: form8582.allowedLoss, medicalDeduction: schedA.medicalDeduction,
    charitableDeduction: schedA.charitableTotal, charitableCarryforward: schedA.charitableCarryforward,
    deductionUsed,
    currentExcessBusinessLoss: excessBusinessLossAddback,
    seniorDeduction: nol.modified ? schedule1A?.seniorDeduction ?? d("0") : d("0"),
    capitalLossModification: nolCapitalLossModification, section1202Modification: nolSection1202Modification,
    lines: audit.getLines(),
  };
  if (nol?.stage === "alternative-income") return {
    ...calculateForm6251(amtIncomeInput(rawTaxableIncome, nol.deduction, d("0")), constants, { incomeOnly: true }), qbiDeduction,
  };
  if (marketplace && marketplace.stage !== "final" && marketplace.stage !== "full-repayment" && marketplace.stage !== "actual-cash" && marketplace.stage !== "actual-paid") throw new Error("Interim Marketplace income must return before final tax calculations.");

  // ── IRC §172: Net Operating Loss Deduction ──────────────
  // For post-2017 NOLs, the deduction is limited to 80% of taxable income
  // computed without regard to the NOL deduction (IRC §172(a)(2)).
  // The available NOL comes from prior-year excess business losses (Form 461)
  // or a general NOL carryforward input when the taxpayer has NOLs from
  // sources outside this engine.
  // Available NOL from prior years plus any K-1 Form 1041 Box 11 Code E
  // (final year NOL carryover from a terminating estate/trust)
  const availableNOL = Decimal.max(
    new Decimal(0),
    d(input.priorYear?.nolCarryforward ?? input.priorYear?.excessBusinessLossNOL)
      .plus(k1Form1041FinalNOL)
  );
  const nolLimit = preNolTaxableIncome.times(new Decimal("0.8"));
  const nolDeduction = nol?.deduction ?? Decimal.min(availableNOL, nolLimit);

  let taxableIncome = preNolTaxableIncome;
  if (nolDeduction.greaterThan(0) && !nol) {
    taxableIncome = zeroFloor(preNolTaxableIncome.minus(nolDeduction));
    // Adjust AGI to reflect the NOL deduction for output purposes.
    // The NOL deduction enters Schedule 1 as negative other income, reducing AGI.
    agi = agi.minus(nolDeduction);
    audit.record("NOL Deduction Worksheet", "deduction", "Net operating loss deduction", nolDeduction,
      "IRC §172 NOL deduction limited to 80% of pre-NOL taxable income",
      {
        "Available NOL carryforward": availableNOL,
        "Pre-NOL taxable income": preNolTaxableIncome,
        "80% limitation": nolLimit,
        "NOL deduction claimed": nolDeduction,
      });
    audit.record("1040", "11-nol", "AGI adjusted for NOL deduction", agi,
      `Reduced by $${nolDeduction} NOL deduction on Schedule 1 Line 8a`);
  }
  sched1 = finalizeSchedule1(sched1, {
    supplementalIncome: adjustedScheduleETotal.plus(passiveIncomeAdjustment).minus(ptpReleasedTotal),
    nolDeduction,
    excessBusinessLoss: excessBusinessLossAddback,
    digitalAssetIncome: cryptoHobbyIncome,
    estateTerminationDeduction: k1Form1041Section67eDeductions,
    otherIncomeItems: [
      { source: "Government RTAA", amount: form1099G.taxableRtaa },
      { source: "Government nonbusiness taxable grants", amount: form1099G.taxableGrants },
      { source: "State PFML family-leave benefits", amount: form1099G.taxableFamilyLeave },
      { source: "Form1099-MISC other income", amount: miscAgg.otherIncome },
      { source: "Form1099-MISC unclassified rents", amount: miscAgg.rents },
      { source: "HSA returned-excess earnings", amount: form1099SA.hsaReturnedExcessContributionEarnings },
      { source: "HSA post-death earnings", amount: form1099SA.hsaPostDeathEarnings },
      { source: "HSA9100 returned-excess earnings", amount: d(input.form5329?.supportedHsaReturnedExcessContributionEarningsUnder9100Relief).plus(sched1.hsaReliefEarnings) },
      { source: "HSA excess employer contributions not in wages", amount: sched1.hsaExcessEmployerIncome },
      { source: "Form8814 child election income", amount: form8814OtherIncome },
      { source: "QTP/Coverdell taxable earnings", amount: form1099QTaxableEarnings },
      { source: "Actual prior-year mortgage interest recovery", amount: mortgageInterestRecovery },
      { source: "Section280F recapture compatibility", amount: section280FRecapture },
      { source: "K1(Form1041) other portfolio income", amount: k1Form1041OtherPortfolio },
    ],
  });
  if (!nol) totalIncome = totalIncome.minus(nolDeduction);
  const reconciledTotalIncome = sum(totalWages,totalTaxableInterest,totalDividends,reportedTaxableIra,
    reportedTaxablePension,socialSecurityBenefitsTaxable,capitalGainLoss,sched1.totalAdditionalIncome);
  if (!totalIncome.eq(reconciledTotalIncome) || !sched1.totalAdjustments.eq(adjustments)
    || !totalIncome.minus(adjustments).eq(agi)) {
    throw new Error("Final Schedule1 income and adjustments must reconcile with Form1040");
  }
  audit.merge(sched1.lines);
  audit.record("1040", "8", "Additional income", sched1.totalAdditionalIncome, "Final Schedule1line10");
  audit.record("1040", "9", "Total income", totalIncome, "Sum final Lines1z,2b,3b,4b,5b,6b,7,8");
  audit.record("1040", "11", "Adjusted gross income", agi, "Line 9 - Line 10");
  audit.record("1040", "15", "Taxable income", taxableIncome,
    nolDeduction.greaterThan(0) && !nol
      ? "AGI - total deductions - NOL deduction"
      : "AGI - total deductions");

  // The capital loss worksheet uses the final, unfloored Form 1040 line 15.
  const capitalCarryforwardIncome = agi.minus(totalDeduction);
  const adjustedCarryforward = recomputeCarryforward(schedD, capitalCarryforwardIncome);
  if (!schedD.carryforwardShortTerm.eq(adjustedCarryforward.carryforwardShortTerm)
    || !schedD.carryforwardLongTerm.eq(adjustedCarryforward.carryforwardLongTerm)) {
    const inputs = {
      "Unfloored Form 1040 line 15": capitalCarryforwardIncome,
      "Schedule D line 7": schedD.netShortTerm,
      "Schedule D line 15": schedD.netLongTerm,
      "Schedule D line 21": schedD.capitalLossDeduction,
    };
    // Both audit views share these entries. Amend only changed values in place
    // to preserve the order and existing evidence of unaffected returns.
    for (const [id, worksheetLine, value] of [
      ["carryforward-short-term", "8", adjustedCarryforward.carryforwardShortTerm],
      ["carryforward-long-term", "13", adjustedCarryforward.carryforwardLongTerm],
    ] as const) {
      const line = audit.getLine("Sched D", id);
      if (!line || line.value.eq(value)) continue;
      Object.assign(line, { value, formula: `Capital Loss Carryover Worksheet line ${worksheetLine}, before any Form 982 attribute reduction`, inputs });
    }
    Object.assign(schedD, adjustedCarryforward);
  }

  // ═══════════════════════════════════════════════════════════
  // Phase 4: Tax Computation (Form 1040 Line 16)
  // ═══════════════════════════════════════════════════════════

  // QDCG Worksheet Line 3: "Enter the smaller of Schedule D line 15 or line 16.
  // If either line 15 or line 16 is blank or a loss, enter -0-."
  // When ST losses partially offset LT gains, netCapitalGainLoss < netLongTerm,
  // and only the net capital gain enters the preferential rate computation.
  // Form 8814 Line 10 capital gain distributions are long-term and must enter
  // the QDCG preferential-rate computation alongside Schedule D amounts.
  const netLTCG = zeroFloor(min(schedD.netLongTerm, schedD.netCapitalGainLoss));

  // Aggregate special-rate capital gains from 1099-DIV, K-1, home sale depreciation recapture,
  // and Form 4797 Part III unrecaptured section 1250 gain from business property sales
  const homeSaleDepreciationRecapture = schedD.homeSales?.totalDepreciationRecapture ?? new Decimal(0);
  const section1250Gain = schedD.specialGainWorksheets?.unrecapturedSection1250Gain ?? sum(
    form8814IncomeCharacter.unrecapturedSection1250Gain,
    divAgg.section1250Gain,
    k1Agg.unrecapturedSection1250Gain,
    ...(input.scheduleK1Form1041 ?? []).map((k) => d(k.unrecapturedSection1250Gain)),
    homeSaleDepreciationRecapture,
    form4797.totalUnrecapturedSection1250Gain
  );
  const collectiblesGain = schedD.specialGainWorksheets?.collectiblesGain ?? sum(
    form8814IncomeCharacter.collectiblesGain,
    divAgg.collectiblesGain,
    k1Agg.collectiblesGain,
    ...(input.scheduleK1Form1041 ?? []).map((k) => d(k.collectiblesGain))
  );

  if (form4952 && (form4952HasActualSources || form4952.line4g.gt(0) || hasVerifiedDirectDividendCohort)
    && form4952.line4b.gt(roundDollar(qualifiedDividends))) {
    throw new Error("Form4952 qualified-dividend sources exceed actual reported qualified dividends");
  }
  const investmentIncomeElection = form4952?.line4g ?? new Decimal(0);
  const electionCapitalGainAmount = form4952?.hasExplicitCapitalGainElection
    ? form4952.electedNetCapitalGain : form4952?.line4e ?? new Decimal(0);
  const electedCapitalGain = form4952?.electedNetCapitalGain ?? new Decimal(0);
  const electedQualifiedDividends = form4952?.electedQualifiedDividends ?? new Decimal(0);
  if (investmentIncomeElection.gt(0) && (input.form8615 || input.scheduleJ)) {
    throw new Error("Form4952 election requires separate Form8615 or ScheduleJ source coordination");
  }

  // When Form 2555 is present, apply the Foreign Earned Income Tax Worksheet
  // stacking rule: compute tax as if excluded income were still included, then
  // subtract the tax on just the excluded amount. This ensures remaining income
  // is taxed at the higher bracket positions.
  let incomeTax: Decimal;
  let ordinaryTax: Decimal;
  let preferentialTax: Decimal;
  let regularCapitalGainsWorksheet: ReturnType<typeof calculateCapitalGainsTax>;
  const form2555WorksheetAmount = form2555IncomeReduction.plus(form2555HousingDeduction);
  const foreignDisallowedDeductionsInput = input.form2555?.foreignEarnedIncomeTaxWorksheetDisallowedDeductions;
  if (form2555 && year === 2026 && foreignDisallowedDeductionsInput === undefined) {
    throw new Error("Foreign earned income tax worksheet disallowed deductions are unknown");
  }
  const foreignDisallowedDeductions = d(foreignDisallowedDeductionsInput);
  if (!foreignDisallowedDeductions.isFinite() || foreignDisallowedDeductions.lt(0)) {
    throw new Error("Foreign earned income tax worksheet disallowed deductions must be finite and nonnegative");
  }
  const form2555StackingAmount = zeroFloor(form2555WorksheetAmount.minus(foreignDisallowedDeductions));

  if (form2555 && form2555StackingAmount.greaterThan(0) && taxableIncome.gt(0)) {
    const stackedIncome = taxableIncome.plus(form2555StackingAmount);
    // Worksheet footnote: deductions may consume preferential income. Adding
    // excluded foreign earnings must not restore those untaxed capital gains.
    const postElectionPreferentialIncome = zeroFloor(qualifiedDividends.minus(electedQualifiedDividends)).plus(zeroFloor(netLTCG.minus(electedCapitalGain)));
    const capitalGainExcess = zeroFloor(postElectionPreferentialIncome.minus(taxableIncome));
    const taxWithExclusion = calculateCapitalGainsTax(
      stackedIncome, qualifiedDividends, netLTCG, filingStatus, constants,
      {
        section1250Gain: zeroFloor(section1250Gain.minus(capitalGainExcess)),
        collectiblesGain: zeroFloor(collectiblesGain.minus(capitalGainExcess)),
        investmentIncomeElection, electionCapitalGainAmount,
        foreignCapitalGainExcess: capitalGainExcess,
      }
    );
    regularCapitalGainsWorksheet = taxWithExclusion;
    const taxOnExcluded = calculateRegularIncomeTax(
      form2555StackingAmount, filingStatus, constants
    );
    audit.merge(taxWithExclusion.lines);
    incomeTax = zeroFloor(taxWithExclusion.tax.minus(taxOnExcluded));
    ordinaryTax = zeroFloor(taxWithExclusion.ordinaryTax.minus(taxOnExcluded));
    preferentialTax = incomeTax.minus(ordinaryTax);
    for (const [line, label, value, formula] of [
      ["1", "Taxable income", taxableIncome, "Form1040line15"],
      ["2a", "Net exclusion and housing deduction", form2555WorksheetAmount, "Form2555lines45+50"],
      ["2b", "Disallowed itemized deductions or exclusions", foreignDisallowedDeductions, "Actual source worksheet amount"],
      ["2c", "Adjusted excluded amount", form2555StackingAmount, "max(0,line2a-line2b)"],
      ["3", "Income including adjusted exclusion", stackedIncome, "line1+line2c"],
      ["4", "Tax on income including exclusion", taxWithExclusion.tax, "Applicable tax computation after capital-gain-excess adjustment"],
      ["5", "Tax on adjusted excluded amount", taxOnExcluded, "Ordinary tax on line2c"],
      ["6", "Tax after foreign exclusion", incomeTax, "max(0,line4-line5)"],
      ["capitalGainExcess", "Capital gain excess", capitalGainExcess, "max(0,preferential gains-line1)"],
    ] as const) audit.record("FEI Tax WS",line,label,value,formula);
    audit.record("1040", "16", "Tax", incomeTax,
      `Foreign Earned Income Tax Worksheet: tax on $${stackedIncome} minus tax on adjusted excluded $${form2555StackingAmount}`,
      { stackedIncome, taxWithExclusion: taxWithExclusion.tax, taxOnExcluded, form2555StackingAmount });
  } else {
    const result = calculateCapitalGainsTax(
      taxableIncome, qualifiedDividends, netLTCG, filingStatus, constants,
      { section1250Gain, collectiblesGain, investmentIncomeElection, electionCapitalGainAmount }
    );
    regularCapitalGainsWorksheet = result;
    incomeTax = educationCreditRecapture ? result.tax.plus(educationCreditRecapture.amount) : result.tax;
    ordinaryTax = result.ordinaryTax;
    preferentialTax = result.preferentialTax;
    audit.merge(result.lines);
    if (educationCreditRecapture) {
      audit.merge(educationCreditRecapture.lines);
      audit.record("1040", "16", "Tax", incomeTax, `${result.method}; ${result.regularTaxSource}; add ECR`,
        { regularTax: result.tax, educationCreditRecapture: educationCreditRecapture.amount });
    } else {
      audit.record("1040", "16", "Tax", incomeTax, `${result.method}; ${result.regularTaxSource}`);
    }
  }

  // ── Form 8615: Kiddie Tax ────────────────────────────────
  // When Form 8615 input is provided, replace the income tax with the
  // Form 8615 computation that taxes net unearned income at the parent's rate.
  let form8615Result: ReturnType<typeof calculateForm8615> | undefined;
  const { form8615 } = input;
  if (form8615) {
    const childItemizes = form8615.childItemizesDeductions === true;
    if (childItemizes !== (deductionUsed === "itemized")) {
      throw new Error("Form 8615 child itemization fact must match the selected deduction");
    }
    if (childItemizes && d(form8615.childDirectlyConnectedItemizedDeductions).gt(itemizedDeductions)) {
      throw new Error("Form 8615 directly connected deductions cannot exceed Schedule A line 17");
    }
    const reportedQualifiedDividends = d(form8615.childQualifiedDividends);
    const reportedNetCapitalGain = d(form8615.childNetLTCG);
    const hasPreferentialSources = [qualifiedDividends, netLTCG, reportedQualifiedDividends, reportedNetCapitalGain]
      .some(amount => amount.gt(0));
    let requiresSeparatePreferentialMethod = false;
    if (hasPreferentialSources && taxableIncome.gt(0)) {
      const supportsEarlyWithdrawalPenalty = year === 2025;
      const allowedEarlyWithdrawalPenalty = supportsEarlyWithdrawalPenalty ? sched1.earlyWithdrawalPenalty : d("0");
      const otherTaxableIncome = [tipPayroll.income, form8919?.line6, form1099R.disabilityPensionWages,
        taxableAdoptionBenefits, foreignEmploymentNotOnW2, taxableCareBenefits, movingReimbursement,
        iraTaxable, pensionTaxable, socialSecurityBenefitsTaxable]
        .some(amount => amount !== undefined && !amount.isZero());
      const otherSchedule1Items = sched1.lines.some(line => line.form === "Sched 1" && !line.value.isZero()
        && !(supportsEarlyWithdrawalPenalty && (line.line === "18" || line.line === "26")));
      requiresSeparatePreferentialMethod = Boolean(
        !totalWages.eq(w2Agg.wages) || otherTaxableIncome || otherSchedule1Items
        || allowedEarlyWithdrawalPenalty.lt(0) || !adjustments.eq(allowedEarlyWithdrawalPenalty)
        || capitalGainLoss.lt(0) || input.form2555 || input.scheduleJ
        || input.form8814?.length || input.scheduleK1.length || input.scheduleK1Form1041?.length
        || section1250Gain.gt(0) || collectiblesGain.gt(0),
      );
      const reconciled = d(form8615.childUnearnedIncome).eq(totalIncome.minus(totalWages).minus(allowedEarlyWithdrawalPenalty))
        && reportedQualifiedDividends.eq(qualifiedDividends) && reportedNetCapitalGain.eq(netLTCG);
      // The supported income sources can verify Line 1 even before the form's stop rules.
      if ((!childItemizes || !requiresSeparatePreferentialMethod) && (requiresSeparatePreferentialMethod || !reconciled)) {
        throw new Error("Form 8615 preferential-income worksheet facts must reconcile with the supported federal investment-income sources");
      }
    }
    form8615Result = calculateForm8615(
      form8615,
      taxableIncome,
      filingStatus,
      constants,
      { adjustedGrossIncome: agi, selectedDeduction: deductionAmount },
    );
    if (form8615Result.applies && requiresSeparatePreferentialMethod) {
      throw new Error("Form 8615 preferential income from these sources requires a separate worksheet method");
    }
    audit.merge(form8615Result.lines);
    if (form8615Result.applies) {
      incomeTax = form8615Result.tax;
      // Decompose into ordinary/preferential for downstream consumers — use the
      // Form 8615 total as "ordinary" since the parent-rate computation already
      // accounts for QDCG internally.
      ordinaryTax = form8615Result.tax;
      preferentialTax = new Decimal(0);
      audit.record("1040", "16", "Tax (Form 8615)", incomeTax,
        "Kiddie tax replaces normal Line 16 computation");
    }
  }

  // ── Form 8814 Line 15 tax addition to Line 16 ──────────
  const form8814Tax = form8814?.totalTax ?? new Decimal(0);
  if (form8814Tax.greaterThan(0)) {
    incomeTax = incomeTax.plus(form8814Tax);
    ordinaryTax = ordinaryTax.plus(form8814Tax);
    audit.record("1040", "16", "Tax (with Form 8814)", incomeTax,
      `Regular tax plus Form 8814 Line 15 tax $${form8814Tax} on child(ren)'s first $${constants.form8814.baseAmount} tier`);
  }

  // ── Schedule J: Farm Income Averaging (IRC §1301) ────────
  // When provided, Schedule J replaces incomeTax (Line 16) if the averaged
  // tax is lower. The regular tax WITHOUT Schedule J is preserved for
  // Form 6251 (AMT ignores income averaging).
  const taxWithoutScheduleJ = incomeTax;
  let scheduleJResult: ReturnType<typeof calculateScheduleJ> | undefined;
  if (input.scheduleJ) {
    scheduleJResult = calculateScheduleJ(
      input.scheduleJ,
      taxableIncome,
      incomeTax,
      filingStatus,
      constants,
      qualifiedDividends.greaterThan(0) || netLTCG.greaterThan(0)
        ? { qualifiedDividends, netLongTermCapitalGain: netLTCG, section1250Gain, collectiblesGain }
        : undefined
    );
    audit.merge(scheduleJResult.lines);
    if (scheduleJResult.isbeneficial) {
      incomeTax = scheduleJResult.line23;
      ordinaryTax = incomeTax;
      preferentialTax = new Decimal(0);
      audit.record("1040", "16", "Tax (Schedule J income averaging)", incomeTax,
        `Schedule J Line 23 replaces regular tax $${taxWithoutScheduleJ}`);
    }
  }

  // A deduction-year carryover uses the credit-election regular tax and actual
  // deduction choice, with no second complete return or hypothetical filing tax.
  const foreignTaxOrdinaryIncomeOnly = totalIncome.eq(sum(totalWages, totalTaxableInterest, totalDividends))
    && adjustments.isZero() && qualifiedDividends.isZero() && capitalGainLoss.isZero()
    && nolDeduction.isZero() && qbiDeduction.isZero() && nonitemizerCharitableDeduction.isZero()
    && additionalDeductions.eq(schedule1A?.seniorDeduction ?? d("0"))
    && !marketplace && !input.form8962 && !input.form8936 && !input.form2555;
  const foreignTaxOrdinaryContext = (): ForeignTaxHypotheticalContext => {
    if (!foreignTaxOrdinaryIncomeOnly) throw new Error("Foreign credit requires the supported actual ordinary-income source method");
    const sourceLine = (id: string): Decimal => {
      const matches = schedA.lines.filter(line => line.form === "Sched A" && line.line === id);
      if (matches.length !== 1) throw new Error(`Foreign credit requires unique actual ScheduleA line${id}`);
      return matches[0].value;
    };
    return {
      taxYear: year, filingStatus, totalIncome, agi, totalDeductions: totalDeduction,
      seniorDeduction: schedule1A?.seniorDeduction ?? d("0"), deductionUsed, deductionAmount, incomeTax,
      ordinaryIncomeOnly: foreignTaxOrdinaryIncomeOnly,
      scheduleA: { medical: schedA.medicalDeduction, incomeOrSalesTaxes: sourceLine("5a"),
        realPropertyTaxes: sourceLine("5b"), personalPropertyTaxes: sourceLine("5c"),
        saltDeduction: schedA.saltDeduction, salesTaxElected: schedA.salesTaxElected,
        mortgageInterest: schedA.mortgageInterest, investmentInterest: schedA.investmentInterestDeduction,
        charitableContributions: schedA.charitableTotal,
        otherDeductions: sum(schedA.otherItemizedDeductions, schedA.casualtyLossDeduction, schedA.mortgageInsurancePremiums),
        itemizedReduction: itemizedDeductionReduction },
    };
  };

  let amtCapitalGainsSources: Form6251Input["capitalGainsSources"];
  const amtGainFacts = input.amtCapitalGains ?? (schedD.specialGainWorksheets && input.scheduleDSpecialGainSources?.amtBasisAndCarryoversSameAsRegularConfirmed && qualifiedDividends.plus(netLTCG).gt(0) ? {
    sourceFactsConfirmed: true, sourceTaxYear: year, sourceReference: "Verified same-basis ScheduleD source worksheets",
    qualifiedDividends: qualifiedDividends.toFixed(), netCapitalGain: netLTCG.toFixed(),
    section1250Gain: section1250Gain.toFixed(), collectiblesGain: collectiblesGain.toFixed(),
  } : undefined);
  if (hasVerifiedDirectDividendCohort && form4952Amt?.line4b.gt(roundDollar(qualifiedDividends))) {
    throw new Error("AMT Form4952 qualified dividends exceed the verified 2026 Box 1b sources.");
  }
  if (amtGainFacts) {
    if (amtGainFacts.sourceFactsConfirmed !== true || amtGainFacts.sourceTaxYear !== year || !amtGainFacts.sourceReference?.trim()) {
      throw new Error("Actual AMT capital-gain source confirmation and matching source year are required");
    }
    if (form2555) throw new Error("Actual AMT foreign-income capital-gain source coordination is required");
    if (form4952 && !form4952Amt) throw new Error("Actual AMT capital-gain sources require separate AMT Form4952");
    const amount = (field: "qualifiedDividends" | "netCapitalGain" | "section1250Gain" | "collectiblesGain"): Decimal => {
      const value = amtGainFacts[field];
      if (value === undefined) throw new Error(`Actual AMT capital-gain source ${field} is unknown`);
      const parsed = d(value);
      if (!parsed.isFinite() || parsed.lt(0)) throw new Error(`Actual AMT capital-gain source ${field} must be finite and nonnegative`);
      return roundDollar(parsed);
    };
    const amtQualifiedDividends = amount("qualifiedDividends");
    if (hasVerifiedDirectDividendCohort && !amtQualifiedDividends.eq(roundDollar(qualifiedDividends))) {
      throw new Error("The AMT qualified dividend amount must reconcile with the verified 2026 Box 1b sources.");
    }
    const amtNetCapitalGain = amount("netCapitalGain");
    const amt1250 = amount("section1250Gain");
    const amtCollectibles = amount("collectiblesGain");
    if (schedD.specialGainWorksheets && input.scheduleDSpecialGainSources?.amtBasisAndCarryoversSameAsRegularConfirmed
      && (!amtQualifiedDividends.eq(roundDollar(qualifiedDividends)) || !amtNetCapitalGain.eq(roundDollar(netLTCG))
        || !amt1250.eq(section1250Gain) || !amtCollectibles.eq(collectiblesGain))) {
      throw new Error("Actual AMT gain sources conflict with the confirmed same-basis ScheduleD worksheets");
    }
    if (form4952Amt?.line4b.gt(amtQualifiedDividends)) {
      throw new Error("AMT Form4952 dividend source exceeds the actual AMT gain worksheet");
    }
    const dividendsAfterElection = zeroFloor(amtQualifiedDividends.minus(form4952Amt?.electedQualifiedDividends ?? d("0")));
    const gainsAfterElection = zeroFloor(amtNetCapitalGain.minus(form4952Amt?.electedNetCapitalGain ?? d("0")));
    const totalPreferential = dividendsAfterElection.plus(gainsAfterElection);
    const regularSource = (scheduleDLine: string): Decimal => {
      if (regularCapitalGainsWorksheet.method === "ordinary") return taxableIncome;
      const form = regularCapitalGainsWorksheet.method === "schedule-d" ? "Sched D Tax WS" : "QDCG WS";
      const id = regularCapitalGainsWorksheet.method === "schedule-d" ? scheduleDLine : "5";
      const entry = regularCapitalGainsWorksheet.lines.find(line => line.form === form && line.line === id);
      if (!entry) throw new Error("Actual regular capital-gain tax worksheet is required for AMT");
      return entry.value;
    };
    const preferentialIncome = totalPreferential.minus(min(gainsAfterElection,amt1250.plus(amtCollectibles)));
    amtCapitalGainsSources = {
      preferentialIncome,
      section1250Gain: amt1250,
      totalCapitalGainRatesIncome: min(preferentialIncome.plus(amt1250),totalPreferential),
      regularZeroRateOrdinaryIncome: regularSource("14"),
      regularFifteenRateOrdinaryIncome: regularSource("21"),
    };
  } else if (form4952Amt && qualifiedDividends.plus(netLTCG).gt(0)) {
    throw new Error("Actual AMT capital-gain source worksheets are required with AMT investment interest");
  }

  // Form 6251 feeds Schedule 2 Line 2, which in turn increases Form 1040 Line 18
  // before the saver's credit limitation on Form 8880 Line 11 is applied.
  // Actual business-credit sources also determine whether no-AMT returns need
  // net statutory TMT; the optional6251line8 skip must not reduce later credits.
  const hasK1Box15Credits = input.scheduleK1.some((k1) =>
    d(k1.lowIncomeHousingCredit42j5).greaterThan(0) ||
    d(k1.lowIncomeHousingCreditOther).greaterThan(0) ||
    d(k1.qualifiedRehabilitationExpenditures).greaterThan(0) ||
    d(k1.otherRentalRealEstateCredits).greaterThan(0) ||
    d(k1.otherRentalCredits).greaterThan(0) ||
    d(k1.otherCredits).greaterThan(0)
  );
  const hasForm3800Input = input.form3800 !== undefined && (
    d(input.form3800.currentYearCredits).greaterThan(0) ||
    d(input.form3800.passiveActivityCredits).greaterThan(0) ||
    d(input.form3800.carryforward).greaterThan(0)
  );
  const hasGBCCarryforward = d(input.priorYear?.generalBusinessCreditCarryforward).greaterThan(0);
  if (educationCreditRecapture && (hasK1Box15Credits || hasForm3800Input || hasGBCCarryforward || section45WCurrentCredit)) {
    throw new Error("Education credit recapture requires a separate general business credit method");
  }
  if (section45WCurrentCredit && (hasK1Box15Credits || input.form3800 || hasGBCCarryforward || input.form8801)) {
    throw new Error("Current Section 45W credit requires a separate method for any competing business or minimum-tax credit.");
  }
  const calculateReturnAMT = (
    directCredit?: Decimal,
    schedule2PartIAdditions = d("0"),
    ordinaryCredits?: Form6251Input["ordinaryForeignTaxCredits"],
  ) => calculateForm6251(
    {
      // Form 6251 starts from AGI less deductions even when Form 1040 floors at zero.
      ...amtIncomeInput(nol ? rawTaxableIncome : rawTaxableIncome.minus(nolDeduction),
        nol ? nolDeduction : undefined, nol?.stage === "final" ? nol.worksheet.alternativeTax.deduction : undefined),
      // Per Form 6251 instructions: if Schedule J is used, Form 6251 must
      // use the tax computed WITHOUT Schedule J (income averaging does not
      // apply to AMT).
      regularTax: taxWithoutScheduleJ.plus(schedule2PartIAdditions),
      directCreditElectionForeignTaxCredit: directCredit,
      ordinaryForeignTaxCredits: ordinaryCredits,
      requiresTentativeMinimumTaxForCredits: input.form8911 !== undefined || input.form8801 !== undefined
        || hasK1Box15Credits || hasForm3800Input || hasGBCCarryforward || section45WCurrentCredit !== undefined,
      filingStatus,
      isItemizing: deductionUsed === "itemized",
      qualifiedDividends,
      netLongTermCapitalGain: netLTCG,
      section1250Gain,
      collectiblesGain,
      capitalGainsSources: amtCapitalGainsSources,
    },
    constants
  );
  if (hypothetical?.purpose === "foreign-deduction-carryover") {
    const amtContext = calculateReturnAMT();
    return { ...foreignTaxOrdinaryContext(), amt: { amti: amtContext.amti, grossIncome: totalIncome,
      taxBeforeCredit: amtContext.tentativeMinimumTax, taxableExcess: amtContext.amtBase,
      rate26Limit: constants.amt.rate26Limit[filingStatus] } };
  }

  // ── Form 8959: Additional Medicare Tax ────────────────
  // Form 8959 Line 8 requires each person's Schedule SE line6 after the filing threshold.
  // Using pre-multiplier netSEEarnings would overstate the SE contribution.
  const form8959 = calculateForm8959(input, schedSE.earningsSubjectToSETax, filingStatus, constants);
  const additionalMedicareTax = form8959.additionalMedicareTax;
  audit.merge(form8959.lines);

  // ── Line 27a: Earned Income Credit ──────────────────────
  // Computed before Form 2210 so EIC is included in refundable credits for
  // accurate estimated tax penalty calculation.
  const eicCombatPay = resolveEicCombatPay(input);
  // IRC §32(c)(2) includes all elected section 112 pay for each electing filer.
  const eicEarnedIncome = sum(totalWages, netSEEarnings, eicCombatPay ?? d(0)).minus(schedSE.deductibleHalf);
  if (eicCombatPay !== undefined) audit.record("1040", "1i", "Nontaxable combat pay election", eicCombatPay,
    "Actual W-2 Box 12 Code Q total for electing filers under IRC32(c)(2)(B)(vi)");

  // Pub. 596 Worksheet 1 lines 5–7 remove the Form 4797 business gain
  // from capital gain net income. Form 4797 always computes line 9 here;
  // without lookback losses, it is the positive line 7 amount.
  const eicNetCapitalGain = Decimal.max(new Decimal(0), capitalGainLoss);
  const eicBusinessCapitalGain = form4797.line9;
  const eicInvestmentCapitalGain = Decimal.max(new Decimal(0), eicNetCapitalGain.minus(eicBusinessCapitalGain));
  audit.record("EIC Investment Income Worksheet", "5", "Positive capital gain net income", eicNetCapitalGain,
    "Form 1040 line 7a, floored at zero", { "Form 1040 line 7a": capitalGainLoss });
  audit.record("EIC Investment Income Worksheet", "6", "Business gain excluded from investment capital", eicBusinessCapitalGain,
    "Form 4797 line 9 after the section 1231 lookback", { "Form 4797 line 9": form4797.line9 });
  audit.record("EIC Investment Income Worksheet", "7", "Investment capital gain", eicInvestmentCapitalGain,
    "Worksheet line 5 minus line 6, floored at zero", {
      "Line 5": eicNetCapitalGain, "Line 6": eicBusinessCapitalGain,
    });

  const eicTaxExemptInterest = taxExemptInterest.plus(form8814?.totalTaxExemptInterest ?? new Decimal(0));
  const eicChildOrdinaryIncome = form8814IncomeCharacter.eicOrdinaryInvestmentIncome;
  audit.record("EIC Investment Income Worksheet", "2", "Parent and child tax-exempt interest", eicTaxExemptInterest,
    "Form 1040 line 2a plus each elected child's Form 8814 line 1b", {
      "Parent exempt interest": taxExemptInterest,
      "Child exempt interest": form8814?.totalTaxExemptInterest ?? new Decimal(0),
    });
  audit.record("EIC Investment Income Worksheet", "4", "Child ordinary investment income", eicChildOrdinaryIncome,
    "Child Form 8814 line 12 after each applicable Publication 596 Worksheet 2 Alaska allocation");

  const eicScheduleEInvestment = calculateEicScheduleEInvestment({ input: seSourceInput, scheduleE: schedE,
    passive: form8582, allowedPassiveLoss: passiveLossForIncome, section163jDeduction: totalSection163jDeduction });
  audit.merge(eicScheduleEInvestment.lines);
  // Every known component is nonnegative. This is only a lower bound when
  // an actual earned/passive source partition remains unresolved.
  const eicKnownInvestmentIncome = sum(totalTaxableInterest, eicTaxExemptInterest, totalDividends,
    eicChildOrdinaryIncome, eicInvestmentCapitalGain, eicScheduleEInvestment.royaltyIncome);
  const eicInvestmentIncome = input.eic?.investmentIncomeOverride !== undefined
    ? d(input.eic.investmentIncomeOverride)
    : eicKnownInvestmentIncome.plus(eicScheduleEInvestment.passiveIncome ?? new Decimal(0));

  // Actual Rule3 child qualification precedes the separate SSN amount count.
  const eicSeparated = calculateEicSeparatedSpouseSources(input);
  const eicCurrentInput = input.eic?.recertificationSources === undefined ? undefined : { ...input, sources: input.eic.recertificationSources };
  const eicCurrent = eicCurrentInput ? calculateForm8862(eicCurrentInput) : undefined;
  // Spec: return-agi. These source functions run before AGI exists in the guide, so the entered figure is tied here.
  for (const row of [...(input.eic?.separatedSpouseSources?.children ?? []), ...(input.eic?.recertificationSources?.children ?? [])]) {
    if (row.taxpayerTiebreakAgi !== undefined && !roundDollar(d(row.taxpayerTiebreakAgi)).eq(roundDollar(agi))) throw new Error(`EIC tiebreaker AGI must match Form 1040 line 11, currently ${roundDollar(agi).toFixed()}`);
  }
  const eicTiebreakLost = eicCurrent?.tiebreakLostChildSourceIds ?? eicSeparated.tiebreakLostChildSourceIds ?? [];
  if (eicTiebreakLost.length > 0) {
    audit.record("EIC", "tiebreaker", "Children treated as another claimant's qualifying child", new Decimal(eicTiebreakLost.length), "IRC152(c)(4) on the actual child sources");
    // Dependent care is one of the five shared benefits and its people are entered separately.
    const careIdentity = (taxId: string | undefined, firstName: string, lastName: string) => [taxId?.replace(/\D/g, ""), `${firstName} ${lastName}`.trim().toLowerCase()];
    if (input.dependentCare && !input.dependentCare.qualifyingPersons) throw new Error("EIC child treated as another claimant's needs the dependent care person list, not a count");
    const carePeople = (input.dependentCare?.qualifyingPersons ?? []).map((person) => careIdentity(person.taxId, person.firstName, person.lastName));
    for (const sourceId of eicTiebreakLost) {
      const child = input.taxpayer.dependents[Number(sourceId.replace("dependent:", ""))];
      const [id, name] = child ? careIdentity(child.ssn, child.firstName, child.lastName) : [];
      // Different identifiers are different people, even with one name.
      if (carePeople.some(([taxId, personName]) => (id && taxId ? taxId === id : personName === name))) throw new Error("EIC child treated as another claimant's conflicts with its dependent care benefit");
    }
  }
  const qualifyingEicChildren = eicCurrent?.ssnCountedChildSourceIds?.length ?? eicSeparated.ssnCountedChildSourceIds.length;
  const actualEicChildPresent = eicCurrent?.qualifyingChildPresent ?? (eicSeparated.sourceFactsComplete ? eicSeparated.qualifyingChildPresent : undefined);
  audit.merge(eicSeparated.lines);
  const eicDisallowanceInput = { taxpayer: input.taxpayer, sources: input.eic?.disallowanceSources,
    qualifyingChildPresent: actualEicChildPresent };

  // IRC §32(c)(1)(C): Filing Form 2555 disqualifies the taxpayer from EIC
  let eic: Decimal;
  let scheduleEIC: ReturnType<typeof calculateEic> | undefined;
  if (form2555) {
    // A zero credit does not discard contradictory supplied source records.
    audit.merge(calculateEicDisallowanceHistory(eicDisallowanceInput).lines);
    eic = new Decimal(0);
    audit.record("1040", "27a", "Earned Income Credit", eic,
      "Disqualified: taxpayer filed Form 2555 (IRC §32(c)(1)(C))");
  } else {
    scheduleEIC = calculateEic({
      filingStatus,
      qualifyingChildren: qualifyingEicChildren,
      qualifyingChildPresent: actualEicChildPresent,
      marriedNonjoint: eicSeparated.sourceFactsComplete,
      earnedIncome: eicEarnedIncome,
      agi,
      investmentIncome: eicInvestmentIncome,
      claimantInput: input,
      disallowanceInput: eicDisallowanceInput,
      recertificationInput: eicCurrentInput,
      mfsEicEligible: eicSeparated.separatedSpouseEligible ?? false,
    }, constants);
    if (input.eic?.investmentIncomeOverride === undefined && eicScheduleEInvestment.unresolved.length) {
      if (scheduleEIC.credit.gt(0)) {
        throw new Error(`EIC investment income requires a complete source method: ${eicScheduleEInvestment.unresolved.join('; ')}`);
      }
      // A zero from the known lower bound cannot become positive by adding
      // unknown nonnegative investment income. Do not publish that bound as
      // a completed worksheet or a made-up actual investment amount.
      const unresolvedAudit = new AuditTrail();
      unresolvedAudit.record('EIC','investmentSourceUnresolved','No credit independently of unresolved investment sources',new Decimal(0),
        `Known eligibility/income rules produce zero; investment classification remains unresolved: ${eicScheduleEInvestment.unresolved.join('; ')}`);
      scheduleEIC = { ...scheduleEIC, lines: unresolvedAudit.getLines() };
    }
    audit.merge(scheduleEIC.lines);
    eic = scheduleEIC.credit;
  }

  // ═══════════════════════════════════════════════════════════
  // Phase 5: Credits (Form 1040 Lines 19-21)
  // ═══════════════════════════════════════════════════════════

  // CTC calculation moved after Schedule 3 (needs tax liability after other credits)

  // ── Form 1116: Foreign Tax Credit (IRC §904(d) multi-category) ──────
  const foreignTaxFromDiv = divAgg.foreignTaxPaid;
  const foreignTaxFromInt = intAgg.foreignTaxPaid;
  const foreignTaxFromK1 = k1Agg.foreignTaxPaid;
  const foreignTaxPaid = foreignTaxFromDiv.plus(foreignTaxFromInt).plus(foreignTaxFromK1).plus(k1Form1041ForeignTaxesPaid);

  // Categorize K-1 foreign tax by IRC §904(d) category
  const foreignTaxK1Passive = k1Agg.foreignTaxPassive;
  const foreignTaxK1General = k1Agg.foreignTaxGeneral;

  // Per-category foreign tax totals
  // K-1 Form 1041 foreign taxes default to passive category (trust investment income)
  const passiveForeignTax = foreignTaxFromDiv.plus(foreignTaxFromInt).plus(foreignTaxK1Passive).plus(k1Form1041ForeignTaxesPaid);
  const generalForeignTax = foreignTaxK1General;

  // Per-category foreign source income estimation
  // When explicit foreignSourceIncome (Box 16 Codes D/E/F) is provided on a K-1,
  // use it instead of the heuristic sum of all K-1 income fields.
  const k1ForeignSourceIncomeForCategory = (category: "passive" | "general") =>
    input.scheduleK1
      .filter((k1) => (k1.foreignTaxCategory ?? "general") === category && d(k1.foreignTaxPaid).greaterThan(0))
      .map((k1) => {
        if (k1.foreignSourceIncome !== undefined) {
          return Decimal.max(new Decimal(0), d(k1.foreignSourceIncome));
        }
        return sum(
          ...[k1.ordinaryIncome, k1.netRentalIncome, k1.otherNetRentalIncome,
              k1.guaranteedPayments, k1.interestIncome, k1.ordinaryDividends,
              k1.royalties, k1.netShortTermCapitalGain, k1.netLongTermCapitalGain,
              k1.section1231Gain, k1.otherIncome]
            .map((v) => Decimal.max(new Decimal(0), d(v)))
        );
      });
  const passiveSourceIncome = sum(
    estimateForeignSourceIncomeFrom1099Div(input),
    estimateForeignSourceIncomeFrom1099Int(input),
    ...k1ForeignSourceIncomeForCategory("passive"),
    estimateForeignSourceIncomeFromScheduleK1Form1041(input),
  );
  const generalSourceIncome = sum(
    ...k1ForeignSourceIncomeForCategory("general"),
  );

  // Resolve per-category carryforward
  const perCategoryCarryforward = input.priorYear?.foreignTaxCreditCarryforwardByCategory;
  const legacyCarryforward = d(input.priorYear?.foreignTaxCreditCarryforward);
  const legacyCarryforwardByYear = (input.priorYear?.foreignTaxCreditCarryforwardByYear ?? [])
    .map((entry) => ({ taxYear: entry.taxYear, amount: d(entry.amount) }));

  // Determine which categories have activity (current-year tax or carryforward)
  const hasPassiveActivity = passiveForeignTax.greaterThan(0)
    || (perCategoryCarryforward?.passive ?? []).some((e) => d(e.amount).greaterThan(0));
  const hasGeneralActivity = generalForeignTax.greaterThan(0)
    || (perCategoryCarryforward?.general ?? []).some((e) => d(e.amount).greaterThan(0));
  const hasLegacyCarryforward = legacyCarryforward.greaterThan(0)
    || legacyCarryforwardByYear.length > 0;
  const isMultiCategory = hasPassiveActivity && hasGeneralActivity;

  let foreignTaxCredit: Decimal;
  let foreignTaxCreditCarryforward = new Decimal(0);
  let foreignTaxDeductionCarryover: TaxReturnResult["foreignTaxDeductionCarryover"];
  let foreignTaxDirectCredit: TaxReturnResult["foreignTaxDirectCredit"];
  let foreignTaxOrdinaryCredit: TaxReturnResult["foreignTaxOrdinaryCredit"];
  const directCreditSources = schedA.foreignTaxElection.directCreditSources;
  const ordinaryCreditSources = schedA.foreignTaxElection.ordinaryCreditSources;
  const foreignTaxCreditCarryforwardByCategory: Record<string, Array<{ taxYear: number; amount: Decimal }>> = {};
  const hasForeignTaxActivity = foreignTaxPaid.greaterThan(0) || hasLegacyCarryforward
    || hasPassiveActivity || hasGeneralActivity;
  if (educationCreditRecapture && hasForeignTaxActivity) {
    throw new Error("Education credit recapture requires a separate foreign tax method");
  }
  if (nol && hasForeignTaxActivity && !directCreditSources && schedA.foreignTaxElection.election !== "deduction"
    && !(ordinaryCreditSources && hasCompleteEmptyForeignNolSources(input))) {
    throw new Error("Actual NOL with general Form1116 requires the originating foreign-source loss allocation worksheet");
  }

  if (directCreditSources || ordinaryCreditSources) {
    // The exact elected credit requires actual PartI additions, computed below.
    // Do not run the legacy foreign-income estimate or consume any prior carry.
    foreignTaxCredit = d("0");
  } else if (schedA.foreignTaxElection.election === "deduction" || !hasForeignTaxActivity) {
    // The actual annual election remains a deduction, including when standard
    // deduction is better. Only prior balances can be absorbed or expire here.
    foreignTaxCredit = new Decimal(0);
    if (input.foreignTaxElection?.deductionYearCarryover) {
      if (!foreignTaxOrdinaryIncomeOnly) throw new Error("Foreign carryover requires the supported actual ordinary-income hypothetical method");
      // The original annual election has already reconciled the saved AMT
      // ledger. This private request stops before any credit or carry use;
      // only pre-credit income/tax are recomputed, so no saved credit is an input.
      const hypotheticalInput: TaxYearInput = { ...input,
        priorYear: input.priorYear ? { ...input.priorYear, amtForeignTaxCreditCarryforwardByCategory: undefined } : undefined,
        foreignTaxElection: {
        ...input.foreignTaxElection, election: "credit", sources: undefined, deductionYearCarryover: undefined,
      } };
      const context = calculateFederalTaxCore(hypotheticalInput, undefined, { purpose: "foreign-deduction-carryover" });
      foreignTaxDeductionCarryover = calculateForeignTaxDeductionCarryover(input, context);
      foreignTaxCreditCarryforward = foreignTaxDeductionCarryover.carryforward;
      Object.assign(foreignTaxCreditCarryforwardByCategory, foreignTaxDeductionCarryover.carryforwardByCategory);
      audit.merge(foreignTaxDeductionCarryover.lines);
    }
  } else if (!isMultiCategory) {
    // Single category — backward-compatible path
    const foreignSourceIncome = estimateForeignSourceIncome(input);
    const priorYearCarryforwardByYear = perCategoryCarryforward
      ? [...(perCategoryCarryforward.passive ?? []), ...(perCategoryCarryforward.general ?? [])]
          .map((entry) => ({ taxYear: entry.taxYear, amount: d(entry.amount) }))
      : legacyCarryforwardByYear;
    const form1116 = calculateForm1116({
      foreignSourceIncome,
      totalTaxableIncome: taxableIncome,
      taxBeforeCredits: incomeTax,
      foreignTaxesPaid: foreignTaxPaid,
      filingStatus,
      currentTaxYear: input.taxpayer.taxYear,
      priorYearCarryforward: perCategoryCarryforward ? undefined : legacyCarryforward,
      priorYearCarryforwardByYear: priorYearCarryforwardByYear.length > 0 ? priorYearCarryforwardByYear : undefined,
      hasDisqualifyingForeignTaxSources: foreignTaxFromK1.greaterThan(0),
      deductionAmount,
      agi,
    });
    foreignTaxCredit = form1116.creditAllowed;
    foreignTaxCreditCarryforward = form1116.carryforward;
    audit.merge(form1116.lines);
    // Track carryforward under whichever category is active
    const activeCategory = hasPassiveActivity ? "passive" : "general";
    if (form1116.carryforwardByYear.length > 0) {
      foreignTaxCreditCarryforwardByCategory[activeCategory] = form1116.carryforwardByYear.map(
        (e) => ({ taxYear: e.taxYear, amount: e.amount })
      );
    }
  } else {
    // Multi-category — compute per-category Form 1116 and aggregate
    let totalCredit = new Decimal(0);
    let totalCarryforward = new Decimal(0);

    const categories: Array<{
      name: string;
      tax: Decimal;
      income: Decimal;
      carryforwardEntries: FTCCarryforwardEntry[];
      legacyCf: Decimal;
    }> = [
      {
        name: "passive",
        tax: passiveForeignTax,
        income: passiveSourceIncome,
        carryforwardEntries: (perCategoryCarryforward?.passive ?? [])
          .map((e) => ({ taxYear: e.taxYear, amount: d(e.amount) })),
        // When no per-category carryforward is provided, assign legacy to general (not passive)
        legacyCf: new Decimal(0),
      },
      {
        name: "general",
        tax: generalForeignTax,
        income: generalSourceIncome,
        carryforwardEntries: (perCategoryCarryforward?.general ?? [])
          .map((e) => ({ taxYear: e.taxYear, amount: d(e.amount) })),
        // When no per-category carryforward, assign legacy carryforward to general
        legacyCf: perCategoryCarryforward ? new Decimal(0) : legacyCarryforward,
      },
    ];

    for (const cat of categories) {
      const hasCatActivity = cat.tax.greaterThan(0)
        || cat.carryforwardEntries.length > 0
        || cat.legacyCf.greaterThan(0);
      if (!hasCatActivity) continue;

      // Merge legacy per-year entries into this category if no per-category carryforward was provided
      const carryforwardByYearEntries = cat.carryforwardEntries.length > 0
        ? cat.carryforwardEntries
        : (cat.legacyCf.greaterThan(0) && !perCategoryCarryforward)
          ? legacyCarryforwardByYear
          : [];

      const catResult = calculateForm1116({
        foreignSourceIncome: cat.income,
        totalTaxableIncome: taxableIncome,
        taxBeforeCredits: incomeTax,
        foreignTaxesPaid: cat.tax,
        filingStatus,
        currentTaxYear: input.taxpayer.taxYear,
        priorYearCarryforward: cat.carryforwardEntries.length > 0 ? undefined : cat.legacyCf,
        priorYearCarryforwardByYear: carryforwardByYearEntries.length > 0 ? carryforwardByYearEntries : undefined,
        hasDisqualifyingForeignTaxSources: true, // multi-category means simplified method is unavailable
        deductionAmount,
        agi,
      });

      totalCredit = totalCredit.plus(catResult.creditAllowed);
      totalCarryforward = totalCarryforward.plus(catResult.carryforward);

      // Relabel audit lines with category
      for (const line of catResult.lines) {
        line.form = `Form 1116 (${cat.name})`;
      }
      audit.merge(catResult.lines);

      if (catResult.carryforwardByYear.length > 0) {
        foreignTaxCreditCarryforwardByCategory[cat.name] = catResult.carryforwardByYear.map(
          (e) => ({ taxYear: e.taxYear, amount: e.amount })
        );
      }
    }

    foreignTaxCredit = totalCredit;
    foreignTaxCreditCarryforward = totalCarryforward;
  }

  // ── Form 8962: Premium Tax Credit ──────────────────────
  let netPremiumTaxCredit = new Decimal(0);
  let excessAPTCRepayment = new Decimal(0);
  let form8962: ReturnType<typeof calculateForm8962> | undefined;
  if (input.form1095A.length > 0 || input.form8962) {
    form8962 = calculatePremiumTaxCreditReturn({
      input, agi, taxExemptInterest, foreignIncomeReduction: form2555IncomeReduction, form2555Source: form2555,
      foreignHousingDeduction: form2555HousingDeduction,
      socialSecurityBenefitsGross, socialSecurityBenefitsTaxable,
    }, marketplace?.stage === "actual-paid" ? { method: "ordinary-actual-paid-repayment", stage: "final" } : marketplace?.stage === "actual-cash" ? { method: "ordinary-actual-cash-zero-credit", stage: "final" } : marketplace?.stage === "full-repayment" ? { method: marketplace.reportedPayment ? "ordinary-reported-advance-repayment" : "ordinary-full-advance-repayment", stage: "final" } : marketplace ? { method: marketplace.deduction.method === "pub974-alternative-reentry-2026" ? marketplace.deduction.method
      : year === 2025 ? "pub974-simplified-2025" : "pub974-simplified-2026", stage: marketplace.stage,
      repaymentLimit: marketplace.deduction.method.startsWith("ordinary-no-ptc-") ? undefined : marketplace.deduction.historicalLimit?.repaymentLimit ?? undefined } : undefined);
    netPremiumTaxCredit = form8962.netPTC;
    excessAPTCRepayment = form8962.excessAPTCRepayment;
    audit.merge(form8962.lines);
  }
  if (!marketplace && input.form7206?.plans?.some(plan => plan.marketplaceCoverage === true && plan.premiumTaxCreditInvolved === false)
    && form8962 && (form8962.ptcAllowed.gt(0) || form8962.advancePTCTotal.gt(0))) {
    throw new Error("Marketplace health sources contradict positive credit or advance payments; actual policy coordination is required.");
  }


  const vehicleClaims = [...(input.form8936?.newCleanVehicles ?? []), ...(input.form8936?.previouslyOwnedCleanVehicles ?? [])];
  const verifiedVehicles = year === 2026 || vehicleClaims.some(vehicle => vehicle.datePlacedInService !== undefined);
  if (verifiedVehicles && vehicleClaims.some(vehicle => vehicle.sourceFactsComplete !== true)) {
    throw new Error("Original vehicle price, type, use or transfer facts are unknown");
  }
  const calculateVehicles = (taxLiabilityLimit: Decimal, incomeTaxBeforeCredits: Decimal) => input.form8936
    ? calculateForm8936({
      ...input.form8936, taxYear: year, filingStatus, agi,
      foreignEarnedIncomeExclusion: form2555 ? form2555IncomeReduction : input.form8936.foreignEarnedIncomeExclusion,
      foreignHousingDeduction: form2555 ? form2555HousingDeduction : input.form8936.foreignHousingDeduction,
      constants: constants.cleanVehicleCredit, taxLiabilityLimit, incomeTaxBeforeCredits,
    }) : undefined;
  // Transfer repayments are independent of credit limits and enter Part I before
  // credits. Discard this preliminary credit/audit; emit the final worksheet below.
  const vehicleReconciliation = calculateVehicles(new Decimal(0), new Decimal(0));
  if (vehicleReconciliation?.requiresTransferReconciliation) throw new Error("Actual vehicle transfer reconciliation facts are required");
  const newVehicleTransferRepayment = vehicleReconciliation?.transferredNewVehicleCreditRepayment ?? new Decimal(0);
  const usedVehicleTransferRepayment = vehicleReconciliation?.transferredPreviouslyOwnedCreditRepayment ?? new Decimal(0);
  const partIAdditions = sum(excessAPTCRepayment, newVehicleTransferRepayment, usedVehicleTransferRepayment);
  if (educationCreditRecapture && !partIAdditions.isZero()) {
    throw new Error("Education credit recapture requires a separate method for nonzero Schedule 2 Part I additions");
  }

  if (directCreditSources) {
    foreignTaxDirectCredit = calculateForeignTaxDirectCredit(directCreditSources, incomeTax.plus(partIAdditions));
    foreignTaxCredit = foreignTaxDirectCredit.creditAllowed;
    foreignTaxCreditCarryforward = foreignTaxDirectCredit.carryforward;
    Object.assign(foreignTaxCreditCarryforwardByCategory, foreignTaxDirectCredit.carryforwardByCategory);
    audit.merge(foreignTaxDirectCredit.lines);
  }
  if (ordinaryCreditSources) {
    if (!partIAdditions.isZero()) throw new Error("Ordinary foreign credit requires its separate actual Schedule2 PartI source method");
    // Calculate actual AMTI and pre-credit tax once for both credit worksheets;
    // only the final credit-aware6251 audit is added to the return.
    const provisionalAMT = calculateReturnAMT();
    foreignTaxOrdinaryCredit = calculateForeignTaxOrdinaryCredit({
      taxYear: year, filingStatus, sourceFactsConfirmed: true, context: foreignTaxOrdinaryContext(),
      countries: ordinaryCreditSources.countries, passiveGroup: ordinaryCreditSources.passiveGroup,
      noCfcOrQbuIncomeConfirmed: true, itemizedAllocation: ordinaryCreditSources.itemizedAllocation,
      regularCarryovers: ordinaryCreditSources.carryovers, amtCarryovers: ordinaryCreditSources.amtCarryovers,
      regularCarryback: ordinaryCreditSources.regularCarryback, amtCarryback: ordinaryCreditSources.amtCarryback,
      amt: { ...ordinaryCreditSources.amt, amti: provisionalAMT.amti, grossIncome: totalIncome,
        taxBeforeCredit: provisionalAMT.tentativeMinimumTax, taxableExcess: provisionalAMT.amtBase,
        rate26Limit: constants.amt.rate26Limit[filingStatus] },
    });
    foreignTaxCredit = foreignTaxOrdinaryCredit.regular.creditAllowed;
    foreignTaxCreditCarryforward = foreignTaxOrdinaryCredit.regular.carryforward;
    Object.assign(foreignTaxCreditCarryforwardByCategory, foreignTaxOrdinaryCredit.regular.carryforwardByCategory);
    audit.merge(ordinaryCreditSources.lines);
    audit.merge(foreignTaxOrdinaryCredit.lines);
  }
  const form6251 = calculateReturnAMT(
    directCreditSources ? foreignTaxCredit : undefined,
    partIAdditions,
    foreignTaxOrdinaryCredit ? { regular: foreignTaxOrdinaryCredit.regular.creditAllowed, amt: foreignTaxOrdinaryCredit.amt.creditAllowed } : undefined,
  );
  const amt = form6251.amt;
  audit.merge(form6251.lines);
  audit.record("Sched 2", "2", "Alternative Minimum Tax", amt, "Form 6251 Line 11");

  // ── Line 17-18: Tax before credits includes Schedule 2 Part I ──
  // Per IRS Form 1040: Line 17 = AMT + excess APTC (Schedule 2 Part I)
  // Line 18 = Line 16 + Line 17. Nonrefundable credits reduce Line 18.
  const taxBeforeCredits = incomeTax.plus(amt).plus(partIAdditions);
  audit.record("1040", "17", "Schedule 2 Part I", amt.plus(partIAdditions),
    `AMT $${amt} + APTC and actual vehicle transfer repayments $${partIAdditions}`);
  audit.record("1040", "18", "Tax before credits", taxBeforeCredits,
    `Line 16 $${incomeTax} + Line 17 $${amt.plus(partIAdditions)}`);

  // ── Form 2441: Dependent Care Credit ────────────────────
  let dependentCareCredit = new Decimal(0);
  let form2441: ReturnType<typeof calculateForm2441> | undefined;
  const spouseBirthDate = input.taxpayer.spouse?.dateOfBirth;
  const primarySurvivingSpouse = year === 2026 && filingStatus === "married_filing_jointly"
    && input.standardDeductionFacts?.primaryDeathDate === null
    && spouseDeathDate?.startsWith(`${year}-`) === true
    && spouseBirthDate !== undefined && isActualDate(spouseBirthDate) && spouseDeathDate >= spouseBirthDate;
  const useDeceasedSpouseEarnedIncome = input.dependentCare?.useDeceasedSpouseEarnedIncome;
  if (useDeceasedSpouseEarnedIncome !== undefined && !primarySurvivingSpouse) {
    throw new Error("Form 2441 surviving spouse choice requires a 2026 joint return with an actual spouse death and surviving primary filer");
  }
  if (input.dependentCare && (filingStatus !== "married_filing_separately"
    || hasForm2441MfsException(input.dependentCare, input.dependentCareBenefits)
    || (year === 2026 && input.dependentCare.mfsPriorYearExpenseEligibilityConfirmed === true))) {
    const currentCareExpenses = d(input.dependentCare.expenses);
    const { excludedDependentCareBenefits, qualifyingIndividuals, qualifyingPersons } = input.dependentCare;
    const excludedCareBenefits = excludedDependentCareBenefits === undefined ? undefined : d(excludedDependentCareBenefits);
    if (input.dependentCare.eligibilityConfirmed !== false && currentCareExpenses.gt(0) && hasPaidDependentCareProvider()) {
      throw new Error(CARE_DEPENDENT_PROVIDER_CONFLICT);
    }
    if (year === 2026 && input.dependentCare.eligibilityConfirmed === true && currentCareExpenses.gt(0)
      && qualifyingPersons !== undefined) {
      assertCareQualifyingPersonCount(qualifyingIndividuals, qualifyingPersons);
      if (qualifyingPersons.some(person => hasCarePersonBirthDateConflict(person, input.taxpayer.dependents, year))) {
        throw new Error("Reconcile current qualifying care with the dependent's birth date and incapacity answer.");
      }
      const personExpenses = qualifyingPersons.map(person => d(person.qualifiedExpenses));
      if (personExpenses.some(expenses => expenses.lt(0))) {
        throw new Error("Form 2441 per-person qualified expenses must be nonnegative. Reconcile the confirmed records.");
      }
      const partIIIPaidExpenses = input.dependentCareBenefits?.qualifiedExpensesPaidForCredit;
      const netPaidExpenses = partIIIPaidExpenses !== undefined ? d(partIIIPaidExpenses)
        : excludedCareBenefits?.isFinite() && !excludedCareBenefits.isNegative()
          ? zeroFloor(sumSourceMoney(currentCareExpenses, excludedCareBenefits.negated())) : undefined;
      if (netPaidExpenses !== undefined && !sumSourceMoneyValues(personExpenses).eq(netPaidExpenses)) {
        throw new Error("Reconcile Form 2441 per-person qualified expenses with the actual current net paid expenses after excluded benefits.");
      }
    }
    // Per IRS Form 2441 Instructions (Lines 4-5), SE earned income =
    // Schedule SE Line 3 (net SE earnings) minus Schedule 1 Line 15
    // (deductible half of SE tax). IRC §21(d)(1) → §32(c)(2)(A)(i)(II).
    if (year === 2026 && input.dependentCare.primaryEarnedIncome === undefined) {
      throw new Error("2026 dependent-care primary earned income is unknown");
    }
    const earnedIncome = input.dependentCare.primaryEarnedIncome === undefined
      ? sum(totalWages, netSEEarnings).minus(schedSE.deductibleHalf).minus(form2555IncomeReduction).minus(form2555HousingDeduction)
      : d(input.dependentCare.primaryEarnedIncome);
    form2441 = calculateForm2441({
      dependentCareBenefits: input.dependentCareBenefits,
      receivedBenefits: input.dependentCare.receivedBenefits,
      mfsLivingApart: input.dependentCare.mfsLivingApart,
      taxYear: year,
      filingStatus,
      eligibilityConfirmed: input.dependentCare.eligibilityConfirmed,
      priorYearExpenseCredit: input.dependentCare.priorYearExpenseCredit === undefined ? undefined : d(input.dependentCare.priorYearExpenseCredit),
      mfsPriorYearExpenseEligibilityConfirmed: year === 2026 ? input.dependentCare.mfsPriorYearExpenseEligibilityConfirmed : undefined,
      primarySurvivingSpouse,
      useDeceasedSpouseEarnedIncome,
      earnedIncomeFactsVerified: input.dependentCare.primaryEarnedIncome !== undefined
        && (filingStatus !== "married_filing_jointly" || input.dependentCare.spouseEarnedIncome !== undefined
          || (primarySurvivingSpouse && useDeceasedSpouseEarnedIncome === false)),
      spouseEarnedIncome: input.dependentCare.spouseEarnedIncome === undefined ? undefined : d(input.dependentCare.spouseEarnedIncome),
      excludedDependentCareBenefits: excludedCareBenefits,
      taxLiabilityLimit: zeroFloor(taxBeforeCredits.minus(foreignTaxCredit)),
      careExpenses: currentCareExpenses,
      qualifyingIndividuals,
      earnedIncome,
      agi,
    });
    dependentCareCredit = form2441.credit;
    audit.merge(form2441.lines);
  }

  // ── Schedule R: Credit for the Elderly or the Disabled ──
  const scheduleR = input.scheduleR
    ? calculateScheduleR({
        taxYear: year,
        creditLimitWorksheet: {taxBeforeCredits, foreignTaxCredit, dependentCareCredit,
          // No Form8978/Schedule3 line6l input is admitted by this return model.
          // The refundable section1341 credit belongs to line13b, not this worksheet.
          schedule3Line6l: new Decimal(0)},
        filingStatus,
        agi,
        nontaxableSocialSecurity: zeroFloor(socialSecurityBenefitsGross.minus(socialSecurityBenefitsTaxable)),
        scheduleRInput: input.scheduleR,
        livedWithSpouse: input.taxpayer.livedWithSpouseAtAnyTimeDuringYear,
        constants: constants.elderlyOrDisabledCredit,
      })
    : undefined;
  if (scheduleR) {
    audit.merge(scheduleR.lines);
  }
  const elderlyOrDisabledCredit = scheduleR?.allowedCredit ?? new Decimal(0);

  // ── Form 8863: actual education facts and Credit Limit Worksheet ──
  let educationNonrefundable = new Decimal(0);
  let educationRefundable = new Decimal(0);
  let form8863: ReturnType<typeof calculateForm8863> | undefined;
  if (input.educationExpenses) {
    const education = input.educationExpenses;
    const householdPrimarySsnEligible = input.taxpayer.primary.employmentValidSsnIssuedByDueDate;
    const householdSpouseSsnEligible = input.taxpayer.spouse?.employmentValidSsnIssuedByDueDate;
    const primarySsnEligible = education.primarySsnEligible ?? householdPrimarySsnEligible;
    const spouseSsnEligible = education.spouseSsnEligible ?? householdSpouseSsnEligible;
    if (year >= 2026 && education.possessionIncomeExclusion === undefined) throw new Error("Form8863 actual possession-income exclusion is unknown");
    const educationStudents = [...education.aocStudents, ...(education.llcStudents ?? [])];
    if (year >= 2026) {
      if (d(education.llcExpenses).gt(0) || educationStudents.some(student => d(student.qualifiedExpenses).gt(0))) {
        if (householdPrimarySsnEligible !== undefined && education.primarySsnEligible !== undefined &&
            householdPrimarySsnEligible !== education.primarySsnEligible) {
          throw new Error("Form 8863 primary employment-valid SSN answers conflict with the return household");
        }
        if (filingStatus === "married_filing_jointly" && householdSpouseSsnEligible !== undefined &&
            education.spouseSsnEligible !== undefined && householdSpouseSsnEligible !== education.spouseSsnEligible) {
          throw new Error("Form 8863 spouse employment-valid SSN answers conflict with the return household");
        }
        if (primarySsnEligible === true && input.taxpayer.primary.tinIssuedByDueDate === false) {
          throw new Error("Form 8863 primary employment-valid SSN conflicts with the household timely TIN answer");
        }
        if (filingStatus === "married_filing_jointly" && spouseSsnEligible === true && input.taxpayer.spouse?.tinIssuedByDueDate === false) {
          throw new Error("Form 8863 spouse employment-valid SSN conflicts with the household timely TIN answer");
        }
      }
    }
    function educationStudentForCalculation<Student extends (typeof educationStudents)[number]>(student: Student, isAocStudent: boolean) {
      const qualifiedExpenses = d(student.qualifiedExpenses);
      if (year < 2025 || !qualifiedExpenses.gt(0) || !student.studentTaxId) return { ...student, qualifiedExpenses };
      const studentTin = year === 2025 ? student.studentTaxId.trim() : student.studentTaxId;
      const id = studentTin.replaceAll("-", "");
      let name = student.name;
      const isJointSpouseStudent = student.studentRole === "spouse" && filingStatus === "married_filing_jointly";
      if (year === 2025 && isAocStudent && student.studentRole === "dependent" && student.studentTinEligible === true
        && /^\d{9}$/.test(id) && input.taxpayer.dependents.some(dependent => dependent.ssn.trim().replaceAll("-", "") === id
          && dependent.qualifiesForODC === true && dependent.odcTinEligible === false)) {
        throw new Error("Form 8863: reconcile the dependent student's timely TIN answer with the Credit for Other Dependents answer.");
      }
      if (year >= 2026) {
        const people = student.studentRole === "primary" ? [input.taxpayer.primary] : student.studentRole === "spouse" ? [input.taxpayer.spouse] : input.taxpayer.dependents;
        const actual = people.find(person => person?.ssn.replaceAll("-", "") === id);
        if (!actual) throw new Error("Form8863 student identity does not match the actual return household role");
        if (year === 2026) {
          const returnName = educationStudentReturnName(student.name, actual);
          if (returnName === undefined) throw new Error("Form 8863 student name must match the name on the return");
          name = returnName;
          if (student.studentRole === "dependent" && student.studentSsnEligible === true && /^\d{9}$/.test(id)
            && "qualifiesForODC" in actual && actual.qualifiesForODC === true && actual.odcTinEligible === false) {
            throw new Error("Form 8863: reconcile the dependent student's timely SSN answer with the Credit for Other Dependents TIN answer.");
          }
        }
        const claimantSsnEligible = student.studentRole === "primary" ? primarySsnEligible
          : isJointSpouseStudent ? spouseSsnEligible : undefined;
        if (claimantSsnEligible !== undefined && student.studentSsnEligible !== undefined &&
            student.studentSsnEligible !== claimantSsnEligible) {
          throw new Error(`Form 8863 ${student.studentRole} student employment-valid SSN answer conflicts with the return claimant facts`);
        }
      }
      const adult = student.studentRole === "primary" ? input.taxpayer.primary : isJointSpouseStudent ? input.taxpayer.spouse : undefined;
      const adultTin = year === 2025 ? adult?.ssn.trim() : adult?.ssn;
      const matched = adultTin?.replaceAll("-", "") === id && (year !== 2025 || /^\d{9}$/.test(id));
      const householdTinEligible = matched ? adult?.tinIssuedByDueDate : undefined;
      if (householdTinEligible !== undefined && student.studentTinEligible !== undefined &&
          student.studentTinEligible !== householdTinEligible) {
        throw new Error(`Form 8863 ${student.studentRole} student timely TIN answer conflicts with the return taxpayer record`);
      }
      const knownIneligible = householdTinEligible === false && student.studentTinEligible === undefined &&
        (year === 2025 || student.studentSsnEligible === true);
      return { ...student, name, ...(knownIneligible ? { studentTinEligible: false } : {}), qualifiedExpenses };
    }
    const aocStudents = education.aocStudents.map(student => educationStudentForCalculation(student, true));
    const llcStudents = education.llcStudents?.map(student => educationStudentForCalculation(student, false));
    const educationPossession = d(education.possessionIncomeExclusion);
    if (!educationPossession.isFinite() || educationPossession.isNegative()) throw new Error("Form8863 possession exclusion must be finite and nonnegative");
    form8863 = calculateForm8863({
      ...education,
      taxYear: year,
      requireAocPriorClaimHistory: year === 2025,
      primarySsnEligible,
      spouseSsnEligible,
      primaryTinEligible: education.primaryTinEligible ?? input.taxpayer.primary.tinIssuedByDueDate,
      primaryDateOfBirth: input.taxpayer.primary.dateOfBirth,
      refundableAocFacts: education.refundableAocFacts ? {...education.refundableAocFacts,earnedIncome:d(education.refundableAocFacts.earnedIncome),totalSupport:d(education.refundableAocFacts.totalSupport)} : undefined,
      aocStudents,
      llcStudents,
      llcExpenses: d(education.llcExpenses),
      magi: sum(agi,form2555IncomeReduction,form2555HousingDeduction,educationPossession),
      filingStatus,
      taxLiabilityLimit: zeroFloor(taxBeforeCredits.minus(sum(foreignTaxCredit,dependentCareCredit,elderlyOrDisabledCredit))),
    });
    educationNonrefundable = form8863.totalNonrefundable;
    educationRefundable = form8863.totalRefundable;
    audit.merge(form8863.lines);
  }
  for (const allocation of form1099Q?.creditAllocations ?? []) {
    if (!allocation.taxableEarningsCausedByCredit.gt(0)) continue;
    const identity = input.qualifiedEducationExpenses?.sourceFacts?.beneficiaries
      ?.find(beneficiary => beneficiary.id === allocation.beneficiaryId)?.studentTaxId?.replaceAll("-", "");
    const aocIndex = input.educationExpenses?.aocStudents.findIndex(student => identity && student.studentTaxId?.replaceAll("-", "") === identity) ?? -1;
    const llcIndex = input.educationExpenses?.llcStudents?.findIndex(student => identity && student.studentTaxId?.replaceAll("-", "") === identity) ?? -1;
    const aocBenefit = aocIndex >= 0 && form8863?.aocPerStudent[aocIndex]?.tentativeCredit.gt(0)
      && form8863.aocAfterPhaseOut.gt(0) && (form8863.totalRefundable.gt(0) || form8863.totalNonrefundable.gt(0));
    const llcBenefit = llcIndex >= 0 && form8863?.llcPerStudent[llcIndex]?.eligibleExpenses.gt(0)
      && form8863.llcAfterPhaseOut.gt(0) && form8863.totalNonrefundable.gt(0);
    if (!aocBenefit && !llcBenefit) {
      throw new Error("Form1099Q taxable credit allocation has no allowed linked education credit; actual expense allocation must be reconciled");
    }
  }

  // ── Excess Social Security Withholding ──────────────────
  const excessSSWithholding = calculateExcessSSWithholding(
    input.w2s,
    constants.selfEmploymentTax.socialSecurityWageBase,
    constants.selfEmploymentTax.socialSecurityRate.dividedBy(2), // employee portion = half
    { taxYear: year, filingStatus }
  );

  // ── Form 8880: Retirement Savings Contributions Credit ─
  const normalizedForm8880Input = mergeW2RetirementContributionsIntoForm8880Input(
    input.form8880,
    input.w2s,
    filingStatus,
    year
  );
  const form8880 = normalizedForm8880Input
    ? calculateForm8880({
      ...normalizedForm8880Input,
      filingStatus,
      agi,
      taxYear: year,
      primaryDateOfBirth: input.taxpayer.primary.dateOfBirth,
      spouseDateOfBirth: input.taxpayer.spouse?.dateOfBirth,
      ...(saverCreditSources && {
        primaryRecentDistributions: saverCreditSources.primary.testingPeriodDistributionReduction,
        primaryIsFullTimeStudent: saverCreditSources.primary.qualifyingStudentMonths >= 5,
        primaryCanBeClaimedAsDependent: saverCreditSources.primary.dependentDeductionAllowedToAnotherTaxpayer,
        spouseRecentDistributions: saverCreditSources.spouse?.testingPeriodDistributionReduction,
        spouseIsFullTimeStudent: (saverCreditSources.spouse?.qualifyingStudentMonths ?? 0) >= 5,
        spouseCanBeClaimedAsDependent: saverCreditSources.spouse?.dependentDeductionAllowedToAnotherTaxpayer,
        agiRestorations: {
          foreignIncomeReduction: form2555IncomeReduction,
          foreignHousingDeduction: form2555HousingDeduction,
          americanSamoa: d(saverCreditSources.americanSamoaAgiRestoration),
          puertoRico: d(saverCreditSources.puertoRicoAgiRestoration),
        },
      }),
      taxLiabilityBeforeCredit: taxBeforeCredits,
      priorNonrefundableCredits: sum(foreignTaxCredit, dependentCareCredit, elderlyOrDisabledCredit, educationNonrefundable),
    })
    : undefined;
  const retirementSavingsCredit = form8880?.line12 ?? new Decimal(0);
  if (form8880) {
    audit.merge(form8880.lines);
  }

  const improvementTaxLiabilityLimit = zeroFloor(taxBeforeCredits.minus(sum(
    foreignTaxCredit, dependentCareCredit, elderlyOrDisabledCredit, educationNonrefundable, retirementSavingsCredit)));
  // Preliminary energy calculation determines the independent improvement credit
  // and available clean-energy amount; only final calculated lines are emitted.
  const preliminaryEnergy = calculateForm5695(input.energyCredits, {
    taxYear: year, filingStatus, taxLiabilityLimit: new Decimal(0), improvementTaxLiabilityLimit,
  });
  const vehicleTaxLiabilityLimit = zeroFloor(improvementTaxLiabilityLimit.minus(preliminaryEnergy.energyImprovementCredit));
  const form8936 = calculateVehicles(vehicleTaxLiabilityLimit, taxBeforeCredits);
  if (form8936?.requiresTransferReconciliation) throw new Error("Actual vehicle transfer reconciliation facts are required");
  if (form8936?.requiresForm3800 && !section45WCurrentCredit) throw new Error("Business clean-vehicle credit requires supported Form 3800 attribution");
  if (section45WCurrentCredit && (!form8936?.tentativeCommercialCleanVehicleCredit?.eq(section45WCurrentCredit) || !partIAdditions.isZero())) {
    throw new Error("Current Section 45W credit requires the matched direct claim and a separately supported Schedule 2 Part I tax base.");
  }
  if (form8936) audit.merge(form8936.lines);

  // ── Form 8812: Child Tax Credit (nonrefundable + refundable ACTC) ──
  const {qualifyingChildren, otherDependents, shortTaxYearDisallowed} = calculateChildCreditEligibility(input);
  const nontaxableCombatPay = qualifyingChildren > 0 ? resolveForm8812CombatPay(input) : undefined;
  let childCreditPuertoRico = input.childTaxCredit?.puertoRicoExcludedIncome === undefined ? undefined : d(input.childTaxCredit.puertoRicoExcludedIncome);
  let childCreditForm4563 = input.childTaxCredit?.form4563ExcludedIncome === undefined ? undefined : d(input.childTaxCredit.form4563ExcludedIncome);
  let childCreditPossessionTotal = input.childTaxCredit?.possessionIncomeExclusion === undefined ? undefined : d(input.childTaxCredit.possessionIncomeExclusion);
  if (childCreditPuertoRico !== undefined && childCreditForm4563 !== undefined) {
    const componentTotal = childCreditPuertoRico.plus(childCreditForm4563);
    if (childCreditPossessionTotal !== undefined && !childCreditPossessionTotal.eq(componentTotal)) throw new Error("Child-credit possession amounts do not reconcile");
    childCreditPossessionTotal = componentTotal;
  }
  if (childCreditPossessionTotal?.isZero()) {
    if (childCreditPuertoRico?.gt(0) || childCreditForm4563?.gt(0)) throw new Error("Child-credit possession amounts do not reconcile");
    childCreditPuertoRico = new Decimal(0);
    childCreditForm4563 = new Decimal(0);
  }
  if (year === 2026 && qualifyingChildren + otherDependents > 0) {
    if (childCreditPossessionTotal === undefined) throw new Error("2026 child-credit possession-income exclusion is unknown");
    if (childCreditPuertoRico === undefined || childCreditForm4563 === undefined) throw new Error("2026 child-credit possession source split is unknown");
  }
  if (year === 2026 && qualifyingChildren > 0 && input.childTaxCredit?.bonaFidePuertoRicoResident === undefined) {
    throw new Error("2026 child-credit Puerto Rico residency is unknown");
  }
  if (year === 2026 && [childCreditPuertoRico, childCreditForm4563, childCreditPossessionTotal].some(amount => amount?.gt(0))) {
    throw new Error(TERRITORY_DEDUCTION_ALLOCATION_REQUIRED);
  }
  const selfEmploymentAdditionalMedicareTax = form8959.schedule2TaxComponents2026?.additionalMedicareTaxOnSelfEmployment
    ?? form8959.lines.find(line => line.line === "13")?.value
    ?? new Decimal(0);
  const calculateChildCredit = (taxLiability: Decimal) => calculateForm8812({
    taxYear: year,
    filesForm2555: form2555 !== undefined,
    bonaFidePuertoRicoResident: input.childTaxCredit?.bonaFidePuertoRicoResident,
    payrollTaxes: sum(...input.w2s.map(w2 => d(w2.socialSecurityWithheld).plus(d(w2.medicareWithheld))))
      .plus(form8959.lines.find(line => line.line === "7")?.value ?? new Decimal(0))
      .minus(form8959.lines.find(line => line.line === "22")?.value ?? new Decimal(0))
      .plus(selfEmploymentAdditionalMedicareTax.div(2)),
    additionalPayrollTaxes: sum(schedSE.deductibleHalf, tipPayroll.tax, form8919?.line13 ?? new Decimal(0)),
    earnedIncomeCredit: eic,
    excessSocialSecurityWithholding: excessSSWithholding,
    qualifyingChildren,
    otherDependents,
    shortTaxYearDisallowed,
    adjustedGrossIncome: agi,
    puertoRicoExcludedIncome: childCreditPuertoRico,
    form4563ExcludedIncome: childCreditForm4563,
    foreignExcludedIncome: form2555IncomeReduction.plus(form2555HousingDeduction), form2555Source: form2555,
    agi: sum(agi, form2555IncomeReduction, form2555HousingDeduction, childCreditPossessionTotal ?? new Decimal(0)),
    // Schedule 8812 includes section 112 combat pay once, independently of EIC treatment.
    earnedIncome: sum(totalWages, netSEEarnings, nontaxableCombatPay ?? new Decimal(0)).minus(schedSE.deductibleHalf),
    nontaxableCombatPay,
    taxLiability,
    filingStatus,
  }, constants);

  const potentialChildCredit = calculateChildCredit(new Decimal(0));
  const preliminaryAdoption = calculateAdoption(agi, new Decimal(0));
  const earlierPersonalCredits = sum(foreignTaxCredit, dependentCareCredit, elderlyOrDisabledCredit,
    educationNonrefundable, retirementSavingsCredit, preliminaryEnergy.energyImprovementCredit,
    form8936?.totalNewVehicleCredit ?? new Decimal(0), form8936?.totalPreviouslyOwnedCredit ?? new Decimal(0));
  const personalCreditLimits = calculatePersonalCreditOrdering({
    taxBeforeCredits, earlierCredits: earlierPersonalCredits,
    ctcBeforeLimitation: potentialChildCredit.ctcBeforeLimitation, potentialActc: potentialChildCredit.potentialActc,
    qualifyingChildren, filesForm2555: form2555 !== undefined,
    adoptionAvailable: preliminaryAdoption?.nonrefundableCreditAvailable ?? new Decimal(0),
    cleanEnergyAvailable: preliminaryEnergy.residentialCleanEnergyCreditBeforeLimit,
  });
  const form8839 = calculateAdoption(agi, personalCreditLimits.adoptionTaxLiability);
  if (form8839) audit.merge(form8839.lines);
  const adoptionCredit = form8839?.nonrefundableAdoptionCredit ?? new Decimal(0);
  const refundableAdoptionCredit = form8839?.refundableAdoptionCredit ?? new Decimal(0);
  const form5695 = calculateForm5695(input.energyCredits, {
    taxYear: year, filingStatus, taxLiabilityLimit: personalCreditLimits.cleanEnergyTaxLiability, improvementTaxLiabilityLimit,
  });
  audit.merge(form5695.lines);
  const form8812 = calculateChildCredit(personalCreditLimits.ctcTaxLiability);
  audit.merge(form8812.lines);
  const childTaxCredit = form8812.nonrefundableCTC;
  audit.record("1040", "19", "Child tax credit / ODC", childTaxCredit,
    `Nonrefundable CTC: ${childTaxCredit} (${qualifyingChildren} children, ${otherDependents} other dependents)`);


  const priorPersonalCredits = sum(earlierPersonalCredits, adoptionCredit, form5695.residentialCleanEnergyCredit);
  const form8911 = input.form8911 === undefined ? undefined : calculateForm8911(input.form8911, {
    taxYear: year, filingStatus, spousePresent: input.taxpayer.spouse !== undefined,
    incomeTax, schedule2PartIAdditions: partIAdditions, foreignTaxCredit,
    priorAllowableCredits: priorPersonalCredits.minus(foreignTaxCredit).plus(childTaxCredit),
    tentativeMinimumTax: form6251.tentativeMinimumTax,
  });
  if (form8911) audit.merge(form8911.lines);
  const otherCredits = priorPersonalCredits.plus(form8911?.personalCredit ?? d(0));

  // ── Form 3800: General Business Credit ──────────────────
  // Computed after CTC so the limitation can use CTC + other personal credits.
  // Use the source-bound direct credit or the existing K-1 and Form 3800 sources.
  let form3800: ReturnType<typeof calculateForm3800> | undefined;
  let generalBusinessCredit = new Decimal(0);
  if (hasK1Box15Credits || hasForm3800Input || hasGBCCarryforward || section45WCurrentCredit) {
    // Carryforward from priorYear overrides form3800.carryforward if both provided
    const gbcCarryforward = hasGBCCarryforward
      ? d(input.priorYear?.generalBusinessCreditCarryforward)
      : d(input.form3800?.carryforward);

    form3800 = calculateForm3800({
      filingStatus,
      scheduleK1s: input.scheduleK1,
      currentYearCredits: section45WCurrentCredit ?? d(input.form3800?.currentYearCredits),
      passiveActivityCredits: d(input.form3800?.passiveActivityCredits),
      carryforward: gbcCarryforward,
      regularTax: incomeTax,
      amt: form6251.amt,
      tentativeMinimumTax: form6251.tentativeMinimumTax,
      childTaxCredit,
      otherNonrefundableCredits: otherCredits,
    });
    if (section45WCurrentCredit) {
      const section45WAudit = new AuditTrail();
      section45WAudit.record("Form 3800", "ordinary-section38-limitation", "Ordinary current-year business credit limitation",
        form3800.creditLimitation, "Net income tax less the greater of tentative minimum tax or 25% of net regular tax above the statutory threshold", {
          "Net income tax": form3800.netIncomeTax,
          "Earlier allowable credits": form3800.personalCredits,
          "Tentative minimum tax": form3800.tentativeMinimumTax,
          "25% of net regular tax above $25,000": form3800.twentyFivePercentExcess,
        });
      section45WAudit.record("Form 3800", "current-year-section45w", "Allowable direct commercial clean vehicle credit",
        form3800.allowableCredit, "Verified direct credit allowed within the current ordinary limitation", {
          "Verified tentative direct credit": section45WCurrentCredit,
        });
      const unused = section45WCurrentCredit.minus(form3800.allowableCredit);
      let potentialCarryforward = unused;
      if (unused.gt(0)) {
        const current = input.form8936?.commercialCleanVehicleCurrentCredit;
        const priorYear = current?.priorYearCarryback;
        if (!priorYear) throw new Error("Unused current Section 45W credit requires actual 2025 Section 39 capacity before federal calculation.");
        if (filingStatus !== "single" || input.taxpayer.spouse) {
          throw new Error("The Section 45W carryback workpaper requires the same single filing status; other statuses need separate attribution.");
        }
        const priorTin = priorYear.filedReturnTaxpayerTin.replace(/[-\s]/gu, "");
        if (priorYear.taxpayerReference !== current.creditInventory.taxpayerReference
          || priorTin !== input.taxpayer.primary.ssn.replace(/[-\s]/gu, "")) {
          throw new Error("Section 45W carryback evidence must match the original 2025 taxpayer and verified current taxpayer.");
        }
        const priorVehicleStatus = input.form8936?.priorYearFilingStatus;
        if ((priorVehicleStatus !== undefined && priorVehicleStatus !== priorYear.filingStatus)
          || input.form2210?.priorYearTaxStatus === "no-return" || input.form2210?.priorYearFullYear === false
          || input.form2210?.priorYearJointReturn === true) {
          throw new Error("Section 45W carryback evidence conflicts with the recorded prior return status.");
        }
        const allocation = allocateOrdinarySection39Carryback(unused, priorYear);
        potentialCarryforward = allocation.potentialCarryforward;
        section45WAudit.record("Form 3800", "section45w-unused-2026", "2026 direct commercial clean vehicle credit not used",
          unused, "Verified tentative direct credit less the amount allowed in 2026");
        section45WAudit.record("Form 3800", "section45w-carryback-to-2025", "Commercial clean vehicle credit eligible for 2025 carryback",
          allocation.carryback, "Smaller of the unused 2026 credit and verified 2025 Section 39 capacity", {
            "Verified 2025 Section 39 capacity": allocation.priorYearSection39Capacity,
          });
        section45WAudit.record("Form 3800", "section45w-potential-carryforward-to-2027", "Potential commercial clean vehicle carryforward to 2027",
          potentialCarryforward, "Unused 2026 credit after the 2025 carryback amount");
      }
      form3800 = { ...form3800, carryforwardToNextYear: potentialCarryforward, lines: section45WAudit.getLines() };
    }
    generalBusinessCredit = form3800.allowableCredit;
    audit.merge(form3800.lines);
  }

  let priorYearMinimumTaxCredit = new Decimal(0);
  let form8801: ReturnType<typeof calculateForm8801> | undefined;
  if (input.form8801) {
    const facts = input.form8801;
    if ((year === 2026 || facts.sourceFactsConfirmed !== undefined)
      && [facts.priorYearAMT, facts.priorYearExclusionItemAdjustments, facts.unusedMinimumTaxCreditCarryforward].some(value => value === undefined)) {
      throw new Error("Form 8801 original required source amounts are unknown");
    }
    const optionalAmount = (value: string | undefined) => value === undefined ? undefined : d(value);
    form8801 = calculateForm8801({
      taxYear: year, priorYear: facts.priorYear,
      sourceFactsComplete: facts.sourceFactsComplete, sourceFactsConfirmed: facts.sourceFactsConfirmed,
      priorYearFilingStatus: facts.priorYearFilingStatus,
      priorYearTaxableIncome: optionalAmount(facts.priorYearTaxableIncome),
      priorYearExclusionItemAdjustments: d(facts.priorYearExclusionItemAdjustments),
      priorYearAMT: d(facts.priorYearAMT),
      priorYearRegularTax: optionalAmount(facts.priorYearRegularTax),
      unusedMinimumTaxCreditCarryforward: optionalAmount(facts.unusedMinimumTaxCreditCarryforward),
      priorYearForm6251Line1And2e: optionalAmount(facts.priorYearForm6251Line1And2e),
      priorYearMinimumTaxCreditNOLDeduction: optionalAmount(facts.priorYearMinimumTaxCreditNOLDeduction),
      priorYearMinimumTaxForeignTaxCredit: optionalAmount(facts.priorYearMinimumTaxForeignTaxCredit),
      priorYearForm6251Line10: optionalAmount(facts.priorYearForm6251Line10),
      priorYearUnallowedQualifiedElectricVehicleCredit: optionalAmount(facts.priorYearUnallowedQualifiedElectricVehicleCredit),
      priorYearFiledForm2555: facts.priorYearFiledForm2555,
      priorYearFiledForm1040NR: facts.priorYearFiledForm1040NR,
      priorYearNetUSRealPropertyGain: optionalAmount(facts.priorYearNetUSRealPropertyGain),
      priorYearCapitalGainsRequired: facts.priorYearCapitalGainsRequired,
      priorYearQualifiedDividends: optionalAmount(facts.priorYearQualifiedDividends),
      priorYearNetLTCG: optionalAmount(facts.priorYearNetLTCG),
      priorYearUnrecapturedSection1250Gain: optionalAmount(facts.priorYearUnrecapturedSection1250Gain),
      priorYearCollectiblesGain: optionalAmount(facts.priorYearCollectiblesGain),
      priorYearCapitalGainsWorksheet: facts.priorYearCapitalGainsWorksheet && {
        method: facts.priorYearCapitalGainsWorksheet.method,
        preferentialIncome: d(facts.priorYearCapitalGainsWorksheet.preferentialIncome),
        ordinaryIncomeForZeroRate: d(facts.priorYearCapitalGainsWorksheet.ordinaryIncomeForZeroRate),
        ordinaryIncomeForFifteenRate: d(facts.priorYearCapitalGainsWorksheet.ordinaryIncomeForFifteenRate),
        section1250Gain: optionalAmount(facts.priorYearCapitalGainsWorksheet.section1250Gain),
        scheduleDTaxWorksheetLine10: optionalAmount(facts.priorYearCapitalGainsWorksheet.scheduleDTaxWorksheetLine10),
      },
      priorYearForeignEarnedIncome: facts.priorYearForeignEarnedIncome && {
        form2555Lines45And50: d(facts.priorYearForeignEarnedIncome.form2555Lines45And50),
        disallowedDeductions: d(facts.priorYearForeignEarnedIncome.disallowedDeductions),
        capitalGainAdjustmentsConfirmed: facts.priorYearForeignEarnedIncome.capitalGainAdjustmentsConfirmed,
      },
      currentYearRegularTaxAfterCredits: zeroFloor(incomeTax.plus(partIAdditions).minus(sum(childTaxCredit,otherCredits,generalBusinessCredit))),
      currentYearTMT: form6251.tentativeMinimumTax,
    });
    priorYearMinimumTaxCredit = form8801.creditAllowed;
    audit.merge(form8801.lines);
  }
  const currentMinimumTaxCredit = calculateCurrentMinimumTaxCredit(input, { form6251, form8801,
    otherAdjustmentComponents: [k1Agg.amtOtherItems, k1Form1041AmtAdjustment,
      nol?.stage === "final" ? nol.worksheet.priorCharitableAlternativeAdjustment?.amount ?? d("0") : d("0"),
      deductionUsed === "itemized" ? itemizedDeductionReduction.negated() : d("0")] });
  if (currentMinimumTaxCredit) audit.merge(currentMinimumTaxCredit.lines);
  const codZeroMinimumTaxCreditBound = calculateCodZeroMinimumTaxCreditBound(input, { form6251, form8801 });
  if (codZeroMinimumTaxCreditBound) audit.merge(codZeroMinimumTaxCreditBound.lines);
  const qofInclusion = calculateQofInclusion(input);
  if (qofInclusion) audit.merge(qofInclusion.lines);
  const sched3 = calculateSchedule3(input, {
    foreignTaxCredit, childDependentCareCredit: dependentCareCredit, educationCredits: educationNonrefundable,
    retirementSavingsCredit, residentialCleanEnergyCredit: form5695.residentialCleanEnergyCredit,
    energyImprovementCredit: form5695.energyImprovementCredit, priorYearMinimumTaxCredit, generalBusinessCredit,
    adoptionCredit, elderlyOrDisabledCredit, newCleanVehicleCredit: form8936?.totalNewVehicleCredit,
    previouslyOwnedCleanVehicleCredit: form8936?.totalPreviouslyOwnedCredit, alternativeFuelRefuelingCredit: form8911?.personalCredit, netPremiumTaxCredit,
    excessSocialSecurityWithholding: excessSSWithholding, section1341Credit: claimOfRightStage(input)?.credit,
  });
  audit.merge(sched3.lines);
  const totalOtherCredits = sched3.totalNonrefundableCredits;
  audit.record("1040", "20", "Schedule 3 nonrefundable credits", totalOtherCredits, "Schedule 3 line 8");

  const totalCredits = childTaxCredit.plus(totalOtherCredits);
  audit.record("1040", "21", "Total credits", totalCredits, "Line 19 + Line 20");
  // Line 22 = max(0, Line 18 - Line 21). Credits reduce the combined base (income tax + AMT + excess APTC).
  const taxAfterCredits = zeroFloor(taxBeforeCredits.minus(totalCredits));
  audit.record("1040", "22", "Tax after credits", taxAfterCredits,
    `max(0, $${taxBeforeCredits} - $${totalCredits})`);

  // ═══════════════════════════════════════════════════════════
  // Phase 5b: Withholding & Estimated Payments (needed by Form 2210)
  // ═══════════════════════════════════════════════════════════

  const brokerageWithholding = calculateBrokerageWithholding(input.form1099B, {
    taxYear: year, filingStatus, spousePresent: input.taxpayer.spouse !== undefined,
  });
  audit.merge(brokerageWithholding.lines);
  const digitalAssetSources = calculateForm1099DASources(input, { resolvedLegacyBasis: lotMatchedBasis });
  audit.merge(digitalAssetSources.lines);
  const withholdingFrom1099 = sum(
    brokerageWithholding.federalWithheld,
    digitalAssetSources.federalWithheld,
    intAgg.federalWithheld,
    divAgg.federalWithheld,
    form1099OID.federalWithheld,
    form1099R.federalWithholding,
    ...(input.formSSA1099 ?? []).map((f) => d(f.federalWithheld)),
    ...(input.formRRB1099 ?? []).map((f) => d(f.federalWithheld)),
    necAgg.federalWithheld,
    miscAgg.federalWithheld,
    form1099G.federalWithheld,
    form1099KResult.federalWithholding
  );
  const k1FederalWithholding = [...input.scheduleK1, ...k1Form1041s].map(k1 => d(k1.federalIncomeTaxWithheld));
  if (k1FederalWithholding.some(value => !value.isFinite() || value.lt(0))) throw new Error("K-1 federal withholding must be finite and nonnegative");
  const w2gWithholding = schedC.professionalW2GWithholding === undefined
    ? w2gForms.map(f => d(f.federalWithheld)) : [schedC.professionalW2GWithholding];
  const withholdingFromOtherForms = sum(form8959.withholdingCredit, ...w2gWithholding, ...k1FederalWithholding);
  const federalWithholding = sum(w2Agg.federalWithheld, withholdingFrom1099, withholdingFromOtherForms);
  audit.record("1040", "25a", "Federal withholding from Forms W-2", w2Agg.federalWithheld, "Sum W-2 box 2");
  audit.record("1040", "25b", "Federal withholding from Forms 1099", withholdingFrom1099, "Forms 1099 including original Form1099-B and Form1099-DA Box4, Form 1099-K, SSA-1099 and RRB-1099",
    year === 2025 && input.form1099Int.length === 1 && input.form1099Div.length === 1
      && (!intAgg.federalWithheld.isZero() || !divAgg.federalWithheld.isZero())
      ? { bankWithheld: intAgg.federalWithheld, dividendWithheld: divAgg.federalWithheld } : undefined);
  audit.record("1040", "25c", "Federal withholding from other forms", withholdingFromOtherForms, "W-2G, reported K-1 federal withholding and Form 8959 line 24");
  audit.record(
    "1040",
    "25d",
    "Federal tax withheld",
    federalWithholding,
    "Lines 25a + 25b + 25c"
  );

  const line26Sources = [...(input.adjustments?.estimatedTaxPayments ?? []), ...(input.adjustments?.priorYearAppliedCredits ?? [])];
  const estimatedPayments = sumSourceMoneyValues(line26Sources.filter(payment => payment.type === "federal").map(payment => d(payment.amount)));
  audit.record("1040", "26", "Estimated tax payments and prior-year applied credit", estimatedPayments, "Actual federal estimates + prior return overpayment applied to this return");

  // ═══════════════════════════════════════════════════════════
  // Phase 6: Additional Taxes — Schedule 2 Part II (Form 1040 Line 23)
  // AMT and excess APTC are in Schedule 2 Part I (already included in
  // taxBeforeCredits / Line 18, computed in Phase 4b).
  // ═══════════════════════════════════════════════════════════

  const selfEmploymentTax = schedSE.totalSETax;
  audit.record("Sched SE", "12", "Self-employment tax", selfEmploymentTax, "SS portion + Medicare portion");

  // ── Form 8960: Net Investment Income Tax ──────────────
  // Per IRS Form 8960 instructions, allowed passive losses (after Form 8582)
  // reduce NII. Suspended losses do NOT reduce NII.
  // Formula: netPassive + netRental + suspendedLoss = net allowed passive income.
  // netPassive/netRental include ALL losses; adding back suspendedLoss removes
  // the disallowed portion, leaving only allowed losses to reduce NII.
  const netAllowedPassive = sum(
    form8582.netPassive, form8582.netRental, form8582.suspendedLoss, form8582.ptpNetIncome
  );
  const niitSources = input.form8960Sources;
  if (niitSources && (niitSources.sourceTaxYear !== year || niitSources.sourceFactsConfirmed !== true || !niitSources.sourceReference?.trim())) {
    throw new Error("Form8960 requires actual source year, reference and confirmation");
  }
  const niitAmount = (value: string | undefined, name: string) => {
    const amount = d(value);
    if (value === undefined || !amount.isFinite()) throw new Error(`Form8960 requires actual finite ${name}`);
    return amount;
  };
  // Section 1411(d) includes the section 911(a)(1) exclusion in the receipt year.
  const niitPriorServiceExclusion = form2555?.priorYearIncomeExclusion ?? d("0");
  const niitFeie = (form2555?.foreignEarnedIncomeExclusion ?? d("0")).plus(niitPriorServiceExclusion);
  let niitFeieDeduction = d("0");
  if (form2555) {
    const line44 = form2555.lines.find(line => line.form === "2555" && line.line === "44")?.value ?? d("0");
    if (niitSources?.feieAllocableDeductions !== undefined) {
      niitFeieDeduction = niitAmount(niitSources.feieAllocableDeductions, "FEIE deduction allocation");
      if (niitFeieDeduction.lt(0) || niitFeieDeduction.gt(line44)
        || (niitFeie.isZero() && !niitFeieDeduction.isZero())
        || (niitFeie.gt(0) && form2555.housingExclusion.isZero() && !niitFeieDeduction.eq(line44))) {
        throw new Error("Form8960 FEIE deduction allocation must reconcile with the actual exclusion and Form2555line44");
      }
    } else if (line44.isZero() || niitFeie.isZero()) {
      niitFeieDeduction = d("0");
    } else if (form2555.housingExclusion.isZero()) {
      niitFeieDeduction = line44;
    } else {
      throw new Error("Form8960 requires an actual FEIE deduction allocation when line44 also covers housing exclusion");
    }
  } else if (niitSources?.feieAllocableDeductions !== undefined && !niitAmount(niitSources.feieAllocableDeductions, "FEIE allocation").isZero()) {
    throw new Error("Form8960 FEIE allocation requires an actual Form2555 source");
  }
  const niitMagi = agi.plus(niitFeie).minus(niitFeieDeduction);
  audit.record("Form8960 MAGI WS", "1", "Adjusted gross income", agi, "Actual Form1040 AGI");
  audit.record("Form8960 MAGI WS", "2a", "Foreign earned income exclusion", niitFeie,
    niitPriorServiceExclusion.isZero() ? "Form2555line42 only" : "Form2555line42 plus the prior-service exclusion from the line45 statement");
  audit.record("Form8960 MAGI WS", "2b", "FEIE-allocable deductions", niitFeieDeduction, "Actual Form2555line44 allocation; housing excluded");
  audit.record("Form8960 MAGI WS", "4", "Modified adjusted gross income", niitMagi, "Line1+2a-2b; no represented CFC/PFIC source");
  const disposition = niitSources?.dispositions;
  const hasBusinessDisposition = !form4797.ordinaryGainOrLoss.isZero()
    || !form4797.longTermCapitalGain.isZero()
    || form4797.propertyResults.some(property => !property.totalGainOrLoss.isZero())
    || !form4797.supportedK1Section1231Gains.isZero()
    || !form4797.supportedK1Section1231NonpassiveLosses.isZero();
  if (hasBusinessDisposition && !disposition) throw new Error("Form8960 business disposition sources require the actual completed adjustment worksheet");
  if (disposition && (!niitAmount(disposition.regularCapitalGainOrLoss, "regular capital gain/loss").eq(capitalGainLoss)
    || !niitAmount(disposition.regularOrdinaryGainOrLoss, "regular ordinary gain/loss").eq(sched1.otherGainsOrLosses))) {
    throw new Error("Form8960 disposition sources must reconcile with actual Form1040line7a and Schedule1line4");
  }
  const niitTaxSource = (lineNumber: string) => {
    const lines = schedA.lines.filter(line => line.form === "Sched A" && line.line === lineNumber);
    const actual = lines[0];
    if (lines.length !== 1 || !actual || !actual.value.isFinite()) throw new Error(`Form8960 requires one actual ScheduleA${lineNumber} source`);
    return actual.value;
  };
  const niitOrdinarySources = resolveForm8960OrdinarySources(input, {
    filingStatus, magi: niitMagi, niitThreshold: constants.niit.threshold[filingStatus],
    deductions: {
      itemized: deductionUsed === "itemized", allowedItemizedDeductions: itemizedDeductions,
      investmentInterest: schedA.investmentInterestDeduction, ordinaryLoss: schedA.oidOrdinaryLossDeduction,
      saltDeduction: schedA.saltDeduction, incomeOrSalesTaxes: niitTaxSource("5a"),
      realPropertyTaxes: niitTaxSource("5b"), personalPropertyTaxes: niitTaxSource("5c"),
      salesTaxElected: schedA.salesTaxElected,
      foreignIncomeTaxes: schedA.foreignIncomeTaxDeduction,
      foreignInvestmentTaxes: schedA.foreignTaxElection.niitForeignIncomeTaxes,
    },
  });
  audit.merge(niitOrdinarySources.lines);
  const niitBusinessIncome = sum(sched1.businessIncome, sched1.supplementalIncome, sched1.farmIncome);
  // Portfolio royalties are outside the section 469 pool but remain investment
  // income under section 1411(c)(1)(A)(i). Line 4b must not remove them along
  // with excluded active business income already included on line 4a.
  const niitScheduleEIncome = netAllowedPassive.minus(passiveCapital?.ordinaryTransferExclusion ?? passiveDistribution.ordinaryTransferExclusion).plus(schedE.totalRoyaltyIncome);
  audit.record("Form8960 Source", "portfolio-royalties", "Portfolio royalties retained in investment income", schedE.totalRoyaltyIncome,
    "Completed Schedule E portfolio royalty component, included once outside the passive activity pool");
  const form8960 = calculateForm8960(
    {
      taxableInterest: totalTaxableInterest,
      ordinaryDividends: totalDividends,
      annuityIncome: niitOrdinarySources.annuityIncome,
      netCapitalGain: capitalGainLoss.plus(sched1.otherGainsOrLosses),
      excludedDispositionAdjustment: disposition ? niitAmount(disposition.excludedGainOrLossAdjustment, "excluded disposition adjustment") : d("0"),
      passthroughDispositionAdjustment: disposition ? niitAmount(disposition.passthroughAdjustment, "pass-through disposition adjustment") : d("0"),
      tradeOrBusinessIncome: niitBusinessIncome,
      nonInvestmentBusinessAdjustment: niitScheduleEIncome.minus(niitBusinessIncome),
      investmentInterestExpense: niitOrdinarySources.investmentInterestExpense,
      investmentIncomeTaxes: niitOrdinarySources.investmentIncomeTaxes,
      additionalModifications: niitOrdinarySources.ordinaryLossDeduction,
      otherModifications: form8814IncomeCharacter.ordinaryInvestmentIncome.minus(nol?.stage === "final" ? nol.worksheet.section1411Deduction : d("0")),
      magi: niitMagi,
    },
    filingStatus,
    constants
  );
  const niitTax = form8960.niitTax;
  audit.merge(form8960.lines);

  const form5329 = normalizedForm5329 ? calculateForm5329(normalizedForm5329, {
    observedRmdExciseYear: (sourceInput as FederalInputWithObservedRmd)[observedRmdExciseYear],
  }) : undefined;
  if (sched1.form5329HsaByOwner && filingStatus === "married_filing_jointly" && form5329?.totalAdditionalTax.gt(0)) {
    throw new Error("Separate HSA5329 sources with other joint5329 taxes require actual owner allocation for those other parts");
  }
  if (form5329) {
    audit.merge(form5329.lines);
  }
  const hsaOwnerResults = Object.values(sched1.form5329HsaByOwner ?? {});

  // ── Schedule H: Household Employment Taxes ──────────
  const scheduleH = input.scheduleH
    ? calculateScheduleH({
        employees: input.scheduleH.employees.map((emp) => ({
          name: emp.name,
          cashWages: emp.cashWages,
          isSpouse: emp.isSpouse,
          isChildUnder21: emp.isChildUnder21,
          isParent: emp.isParent,
          parentCareExceptionApplies: emp.parentCareExceptionApplies,
          isUnder18NonPrincipal: emp.isUnder18NonPrincipal,
          federalIncomeTaxWithheld: emp.federalIncomeTaxWithheld,
        })),
        taxYear: year,
        futaApplies: input.scheduleH.futaApplies,
        futaSectionA: input.scheduleH.futaSectionA,
        stateUnemploymentContributions: input.scheduleH.stateUnemploymentContributions,
        futaStatePeriods: input.scheduleH.futaStatePeriods,
        stateUnemploymentContributionsPaidLate: input.scheduleH.stateUnemploymentContributionsPaidLate,
        futaCreditReduction: input.scheduleH.futaCreditReduction,
        constants: constants.householdEmployment,
      })
    : undefined;
  if (scheduleH) {
    audit.merge(scheduleH.lines);
  }

  // Form2210 uses only the other taxes enumerated in its line2 instructions.
  // In particular, employee payroll tax and excess-contribution excise taxes
  // are not estimated-tax liabilities merely because they appear on Schedule2.
  const estimatedTaxBase = taxAfterCredits.plus(sum(selfEmploymentTax,
    form5329?.line4 ?? d("0"), form5329?.line8 ?? d("0"), form1099Q?.netPenalty ?? d("0"),
    additionalMedicareTax,niitTax,sched1.hsaAdditionalTax,sched1.hsaRecaptureTax));
  const estimatedTaxRefundableCredits = sum(educationRefundable,refundableAdoptionCredit,netPremiumTaxCredit,form8812.actc,eic,sched3.section1341Credit);
  const ohioSchoolPreliminary = (input as FederalInputWithOhioSchoolProof)[ohioSchoolScheduleAPaymentProof]?.phase === "preliminary";
  const form2210Facts = ohioSchoolPreliminary ? undefined : input.form2210;
  const scheduleAiInvestmentElection = ohioSchoolPreliminary ? undefined : calculateForm2210InvestmentElectionSources(input, form4952, {
    qualifiedDividends, netCapitalGain: netLTCG, grossInvestmentIncome: totalTaxableInterest.plus(totalDividends),
    itemizedDeductions: deductionUsed === "itemized" ? deductionAmount : undefined,
    ordinaryCohort: section1250Gain.isZero() && collectiblesGain.isZero() && !input.section1202Sources && schedD.section1202Exclusion.isZero()
      && !input.form1099Div.some(statement => d(statement.section1202Gain).gt(0)) && !input.form8615 && !input.scheduleJ && !input.form2555,
  });
  const scheduleAiOrdinaryPreferentialIncome = form2210Facts?.calculationMethod === "annualized"
    && form2210Facts.ordinaryPreferentialPeriodsConfirmed === true
    && section1250Gain.isZero() && collectiblesGain.isZero() && (investmentIncomeElection.isZero() || scheduleAiInvestmentElection !== undefined)
    && !input.section1202Sources && schedD.section1202Exclusion.isZero()
    && !input.form1099Div.some(statement => d(statement.section1202Gain).gt(0))
    ? { qualifiedDividends, netCapitalGain: netLTCG } : undefined;
  const scheduleAiSpecialLines = schedD.specialGainWorksheets?.lines;
  const scheduleAi1250BeforeLosses = scheduleAiSpecialLines?.find(row => row.form === "Unrecaptured Section1250 Gain Worksheet" && row.line === "13")?.value;
  const scheduleAiSpecialPreferentialIncome = form2210Facts?.calculationMethod === "annualized"
    && form2210Facts.specialRatePeriodsConfirmed === true && scheduleAiSpecialLines && scheduleAi1250BeforeLosses !== undefined
    && investmentIncomeElection.isZero() && !input.section1202Sources && schedD.section1202Exclusion.isZero()
    && !input.form1099Div.some(statement => d(statement.section1202Gain).gt(0))
    ? { qualifiedDividends, netCapitalGain: netLTCG,
      rate28GainLoss: sum(...scheduleAiSpecialLines.filter(row => row.form === "28% Rate Gain Worksheet" && /^[1-6]$/.test(row.line)).map(row => row.value)),
      unrecaptured1250BeforeLosses: scheduleAi1250BeforeLosses } : undefined;
  const estimatedTaxInput = {
    taxYear:year,incomeTaxAfterCredits:taxAfterCredits,currentYearTax:estimatedTaxBase,
    withholding:federalWithholding.plus(excessSSWithholding),estimatedPayments,
    refundableCredits:estimatedTaxRefundableCredits,
    priorYearTax:input.priorYear?.priorYearTax === undefined ? undefined : d(input.priorYear.priorYearTax),
    priorYearAGI:input.priorYear?.priorYearAGI === undefined ? undefined : d(input.priorYear.priorYearAGI),
    filingStatus,facts:form2210Facts,
    scheduleAiReturn:{standardDeduction,agi,taxableIncome,itemizedDeductions:deductionUsed === "itemized" ? deductionAmount : undefined,
      preferentialIncome:qualifiedDividends.gt(0) || netLTCG.gt(0),selfEmployedOwners:schedSE.perTaxpayer.filter(row => row.netSEEarnings.gt(0)).length,
      ...(scheduleAiOrdinaryPreferentialIncome ? { ordinaryPreferentialIncome: scheduleAiOrdinaryPreferentialIncome } : {}),
      ...(scheduleAiInvestmentElection ? { investmentElection: scheduleAiInvestmentElection } : {}),
      ...(scheduleAiSpecialPreferentialIncome ? { specialRatePreferentialIncome: scheduleAiSpecialPreferentialIncome,
        distributionOnlyCapitalBounds: getForm2210DistributionOnlyBounds(input) } : {}),
      specialTaxMethod:Boolean(input.form8615 || input.scheduleJ || input.form2555),schedule1ADeduction:schedule1A?.totalDeduction,
      ownerSources: ohioSchoolPreliminary ? undefined : buildForm2210OwnerSourceContext(input,schedSE,
        estimatedTaxBase.minus(taxAfterCredits).minus(selfEmploymentTax).plus(amt).plus(partIAdditions),
        taxBeforeCredits.minus(taxAfterCredits).plus(estimatedTaxRefundableCredits))},
    payments:[
      ...(input.adjustments?.estimatedTaxPayments ?? []).filter(payment=>payment.type === "federal")
        .map(payment=>({date:payment.date,amount:payment.amount,kind:"estimated" as const})),
      ...(form2210Facts?.priorYearCreditPayments ?? []).map(payment=>({...payment,kind:"prior-year-credit" as const})),
      ...(input.adjustments?.extensionPayments ?? []).filter(payment=>payment.type === "federal")
        .map(payment=>({date:payment.date,amount:payment.amount,kind:"extension" as const})),
      ...(form2210Facts?.returnPayments ?? []).map(({ date, amount })=>({date,amount,kind:"return" as const})),
    ],
  };
  const householdTax = scheduleH?.totalTax ?? d("0");
  let form2210: ReturnType<typeof calculateForm2210> | undefined;
  if (!ohioSchoolPreliminary) {
    if (householdTax.gt(0) && federalWithholding.gt(0)) {
      form2210=calculateForm2210({...estimatedTaxInput,currentYearTax:estimatedTaxBase.plus(householdTax)});
    } else {
      // A waiver amount is tested against the final penalty, not this first pass.
      const firstPass=householdTax.gt(0) && form2210Facts ? {...estimatedTaxInput,facts:{...form2210Facts,waiverRequested:false}} : estimatedTaxInput;
      form2210=calculateForm2210(firstPass);
      const paymentsRequiredWithoutHousehold=estimatedTaxBase.minus(estimatedTaxRefundableCredits).gte(1000)
        && form2210.requiredAnnualPayment.gt(0);
      if (householdTax.gt(0)) {
        form2210=calculateForm2210(paymentsRequiredWithoutHousehold ? {...estimatedTaxInput,currentYearTax:estimatedTaxBase.plus(householdTax)} : estimatedTaxInput);
      }
    }
    audit.merge(form2210.lines);
  }
  const estimatedTaxPenalty=form2210?.penalty ?? d("0");

  // ── Schedule 2: Aggregate Additional Taxes ───────────
  const schedule2CommonInputs = {
    amt,
    excessAPTCRepayment,
    newVehicleTransferRepayment,
    usedVehicleTransferRepayment,
    selfEmploymentTax,
    unreportedSSTax: tipPayroll.tax,
    form8919Tax: form8919?.line13,
    householdEmploymentTax: scheduleH?.totalTax,
    niitTax,
    hsaAdditionalTax: sched1.hsaAdditionalTax,
    hsaRecaptureTax: sched1.hsaRecaptureTax,
  };
  const separateOwnerHsaExcessTax = sum(...hsaOwnerResults.map(value => value?.line49 ?? d("0")));
  const educationDistributionTax = form1099Q?.netPenalty ?? d("0");
  const medicareComponents2026 = form8959.schedule2TaxComponents2026;
  const sched2 = calculateSchedule2(medicareComponents2026 ? {
    ...schedule2CommonInputs,
    ...medicareComponents2026,
    taxYear: 2026,
    taxOnDistributions: form5329 ? sum(form5329.line4, form5329.line8, educationDistributionTax) : educationDistributionTax,
    taxOnExcessContributionsAndAccumulations: form5329
      ? sum(form5329.line17, form5329.line25, form5329.line33, form5329.line41,
        form5329.line49, form5329.line53, form5329.line57, separateOwnerHsaExcessTax)
      : separateOwnerHsaExcessTax,
  } : {
    ...schedule2CommonInputs,
    additionalMedicareTax,
    penaltyTax: sum(form5329?.totalAdditionalTax ?? d("0"), separateOwnerHsaExcessTax, educationDistributionTax),
  });
  audit.merge(sched2.lines);

  // Line 23: Only Schedule 2 Part II; estimated-tax penalty belongs on line 38.
  // AMT and excess APTC (Part I) are already included in Line 17 → Line 18.
  const totalAdditionalTaxes = sched2.partIITotal;
  audit.record("1040", "23", "Other taxes", totalAdditionalTaxes, "Schedule 2 Part II only");

  // ═══════════════════════════════════════════════════════════
  // Phase 7: Total Tax (Form 1040 Line 24)
  // Line 24 = Line 22 (taxAfterCredits) + Line 23 (Schedule 2 Part II)
  // ═══════════════════════════════════════════════════════════

  const totalTax = taxAfterCredits.plus(totalAdditionalTaxes);
  const paidInFullDate = form2210Facts?.returnPaidInFullDate;
  if (paidInFullDate) {
    const paid = sum(estimatedTaxInput.withholding, ...estimatedTaxInput.payments.filter((payment) => payment.date <= paidInFullDate).map((payment) => d(payment.amount)));
    const due = totalTax.minus(estimatedTaxRefundableCredits);
    if (paid.lt(min(due, roundDollar(due)))) throw new Error("Form 2210 claimed full return payment does not reconcile to total tax due");
  }
  audit.record("1040", "24", "Total tax", totalTax,
    `Line 22 $${taxAfterCredits} + Line 23 $${totalAdditionalTaxes}`);

  // ═══════════════════════════════════════════════════════════
  // Phase 8: Payments (Form 1040 Lines 25-33)
  // ═══════════════════════════════════════════════════════════

  // Line 27a: Earned Income Credit (computed earlier, before Form 2210)
  audit.record("1040", "27a", "Earned Income Credit", eic,
    `${qualifyingEicChildren} qualifying child(ren), earned $${eicEarnedIncome}`);

  // Line 28: Additional Child Tax Credit (refundable)
  const actc = form8812.actc;
  audit.record("1040", "28", "Additional Child Tax Credit", actc,
    "Form 8812 Line 27 (refundable ACTC)");

  audit.record("1040", "29", "Refundable American opportunity credit", educationRefundable, "Form 8863 line 8");
  audit.record("1040", "30", "Refundable adoption credit", refundableAdoptionCredit, "Form 8839 line 13; subject to applicable public-benefit limitations");
  audit.record("1040", "31", "Schedule 3 refundable credits and other payments", sched3.totalRefundableCredits,
    "Schedule 3 line 15; excludes American opportunity credit");
  const refundableCredits = sum(educationRefundable, refundableAdoptionCredit, sched3.totalRefundableCredits);

  const totalPayments = sum(federalWithholding, estimatedPayments, eic, actc, refundableCredits);
  audit.record("1040", "33", "Total payments", totalPayments, "Withholding + estimated + EIC + ACTC + refundable credits");

  // ═══════════════════════════════════════════════════════════
  // Phase 9: Refund or Amount Owed
  // ═══════════════════════════════════════════════════════════

  const difference = totalPayments.minus(totalTax);
  const overpayment = zeroFloor(difference);
  const refund = zeroFloor(difference.minus(estimatedTaxPenalty));
  const amountOwed = zeroFloor(difference.negated().plus(estimatedTaxPenalty));

  audit.record("1040", "34", "Overpayment before estimated-tax penalty", overpayment, "max(0, total payments - total tax)");
  audit.record("1040", "35a", "Refund after estimated-tax penalty", refund, "max(0, total payments - total tax - line 38 penalty)");
  audit.record("1040", "37", "Amount you owe", amountOwed, "max(0, total tax - total payments + line 38 penalty)");
  audit.record("1040", "38", "Estimated-tax penalty", estimatedTaxPenalty, "Form 2210; excluded from total tax");

  // ── Form 1040 Digital Asset Question ──────────
  // "At any time during 2025, did you: (a) receive (as a reward, award, or
  // payment for property or services); or (b) sell, exchange, gift, or otherwise
  // dispose of a digital asset?"
  const digitalAssetQuestion =
    form1099DAForms.length > 0
    || input.form1099B.some((f) => f.transactions.some((t) => t.digitalAsset))
    || tokenSwaps.length > 0
    || lpPositions.length > 0
    || yieldRewards.length > 0
    || nftTransactions.length > 0
    || lendingIncome.length > 0
    || liquidations.length > 0
    || cryptoDonations.length > 0
    || (cryptoInput !== undefined && (
      (cryptoInput.miningIncome ?? []).length > 0
      || (cryptoInput.stakingIncome ?? []).length > 0
      || (cryptoInput.airdropIncome ?? []).length > 0
    ));
  audit.record("1040", "digital-asset", "Digital asset question", new Decimal(digitalAssetQuestion ? 1 : 0),
    digitalAssetQuestion
      ? "Yes — taxpayer received, sold, exchanged, or disposed of digital assets"
      : "No digital asset activity reported");

  if (input.form172 && nol?.stage !== "final") throw new Error("Form172 current origin requires the completed independent carry calculations");
  const form172 = input.form172 && nol?.stage === "final" ? calculateForm172Return(input, {
    agi, totalIncome, totalWages, taxableInterest: totalTaxableInterest, ordinaryDividends: totalDividends,
    iraTaxable, pensionTaxable, taxableSocialSecurity: socialSecurityBenefitsTaxable, capitalGainLoss, scheduleD: schedD,
    deductionUsed, deductionAmount, qbiDeduction, additionalDeductions, nonitemizerCharitableDeduction,
    schedule1: sched1, scheduleA: schedA, scheduleF: schedF, currentExcessBusinessLoss: excessBusinessLossAddback,
    alternativeTaxIncome: form6251.amti,
    alternativeTaxPrivateActivityInterest: form6251BondSources.privateActivityBondInterest.plus(form8814AmtSources.privateActivityBondInterest),
    investmentIncome: sum(totalTaxableInterest, totalDividends, niitOrdinarySources.annuityIncome),
    unverifiedAnnuitySourceIds: niitOrdinarySources.unverifiedAnnuitySourceIds, priorLoss: nol.worksheet,
  }) : undefined;
  if (form172) audit.merge(form172.lines);
  if ((ordinaryCreditSources || foreignTaxDeductionCarryover) && input.netOperatingLoss
    && (excessBusinessLossAddback.gt(0) || form172?.regular.netOperatingLoss.gt(0) || form172?.alternativeTax.netOperatingLoss.gt(0))) {
    throw new Error("Foreign empty-NOL composition cannot contain a newly calculated current regular or AMT loss");
  }
  const codNolReduction = input.form982NolSources && nol?.stage === "final"
    ? calculateCodNolReduction(input, { priorLoss: nol.worksheet, currentOrigin: form172 }) : undefined;
  if (codNolReduction) audit.merge(codNolReduction.lines);
  const finalEblQbi = codNolReduction?.regular && nol?.stage === "final"
    ? calculateQbiEblNol(input, { regular: nol.worksheet, codVintages: codNolReduction.regular.vintages }) : eblQbi;
  if (finalEblQbi.currentQualifiedDeduction?.eq(eblQbi.currentQualifiedDeduction ?? 0) === false) throw new Error("After-tax EBL character reduction cannot change current QBI");
  audit.merge(finalEblQbi.lines);
  const baseResult: TaxReturnResult = {
    taxYear: year,
    filingStatus,
    digitalAssetQuestion,
    ...(input.qbiLossSources ? { qbiEblNol: finalEblQbi } : {}),

    totalWages,
    totalInterest: totalTaxableInterest,
    taxExemptInterest,
    totalDividends,
    qualifiedDividends,
    iraDistributionsGross: iraGrossReported,
    iraDistributionsTaxable: iraTaxable,
    pensionDistributionsGross: form1099R.pensionGrossReported,
    pensionDistributionsTaxable: pensionTaxable,
    socialSecurityBenefitsGross,
    socialSecurityBenefitsTaxable,
    capitalGainLoss,
    otherIncome: sched1.totalAdditionalIncome,
    nolDeduction,
    netOperatingLoss: nol?.stage === "final" ? nol.worksheet : undefined,
    form172,
    codNolReduction,
    totalIncome,

    adjustmentsToIncome: adjustments,
    agi,

    standardDeduction,
    standardDeductionWorksheet,
    itemizedDeductions,
    ...(year === 2026 ? { itemizedDeductionReduction } : {}),
    deductionUsed,
    deductionAmount,
    taxableIncome,

    ordinaryTax,
    capitalGainsTax: preferentialTax,
    incomeTaxSourceStatus: regularIncomeTaxSource(constants),
    totalTaxBeforeCredits: incomeTax,

    childTaxCredit,
    foreignTaxCredit,
    otherCredits: totalOtherCredits,
    totalCredits,

    earnedIncomeCredit: eic,

    amt,
    selfEmploymentTax,
    additionalMedicareTax,
    niitTax,
    estimatedTaxPenalty,
    totalAdditionalTaxes,

    totalTax,
    totalPayments,
    totalWithholding: federalWithholding,
    estimatedTaxPayments: estimatedPayments,
    amountOwed,
    refund,

    carryforwards: (() => {
      // ── Form 982: Reduce tax attributes when COD income is excluded ──
      const form1099CForms = input.form1099C ?? [];
      const codExclusion = input.codExclusion;
      const form1099CResult = form1099CForms.length > 0
        ? calculateForm1099C(form1099CForms, codExclusion, filingStatus, constants)
        : undefined;
      const hasCodExclusions = form1099CResult && form1099CResult.totalExclusions.greaterThan(0);
      if (hasCodExclusions && section45WCurrentCredit && form3800 && section45WCurrentCredit.gt(form3800.allowableCredit)) {
        throw new Error("Unused Section 45W credit and cancellation-of-debt exclusions require separate Section 108 attribute reconciliation.");
      }
      if (codNolReduction && (!form1099CResult
        || !form1099CResult.totalCancelledDebt.eq(codNolReduction.sourceDischargedAmount)
        || !form1099CResult.totalInterestIncluded.eq(codNolReduction.sourceIncludedInterest)
        || !form1099CResult.totalExclusions.eq(codNolReduction.sourceExcludedAmount)
        || !form1099CResult.taxableCodIncome.eq(codNolReduction.sourceTaxableAmount))) {
        throw new Error("COD complete original discharge, included interest, exclusion and current taxable income must reconcile");
      }

      if (principalResidence && (!form1099CResult
        || !form1099CResult.totalCancelledDebt.eq(principalResidence.canceled)
        || !form1099CResult.totalInterestIncluded.isZero()
        || !form1099CResult.totalExclusions.eq(principalResidence.excluded)
        || !form1099CResult.taxableCodIncome.eq(principalResidence.taxable))) {
        throw new Error("QPR original principal, known-zero interest and derived exclusion must reconcile exactly");
      }

      // Pre-reduction carryforward values
      // Preserve the same selected prior source used for the deduction, including
      // estate carry. Form461's aggregate also contains its prior EBL alias;
      // add only the current disallowance here so that prior carry is not doubled.
      let cfNol = (nol?.stage === "final" ? nol.worksheet.carryforward : zeroFloor(availableNOL.minus(nolDeduction)))
        .plus(excessBusinessLossAddback).plus(form172?.regular.netOperatingLoss ?? d("0"));
      let cfGbc = form3800?.carryforwardToNextYear ?? new Decimal(0);
      let cfMtc = form8801?.carryforwardToNextYear ?? new Decimal(0);
      let cfShortTermCapitalLoss = adjustedCarryforward.carryforwardShortTerm;
      let cfLongTermCapitalLoss = adjustedCarryforward.carryforwardLongTerm;
      let cfCapitalLoss = cfShortTermCapitalLoss.plus(cfLongTermCapitalLoss);
      let cfPassiveRows = form8582.activityAllocations
        .filter((a) => a.suspendedLoss.greaterThan(0))
        .map((a) => ({ partnershipName: a.name, amount: a.suspendedLoss,
          qbiVintages: a.sourceIndex === undefined ? undefined : rentalLossQbi.get(a.sourceIndex)?.remainingVintages
            ?? k1QbiLosses.activities.find(source => source.passiveSourceIndex === a.sourceIndex)?.stages.find(stage => stage.limitation === "469")?.remainingVintages }));
      let cfForeignByCategory = foreignTaxCreditCarryforwardByCategory;
      let cfAlternativeForeignByCategory = foreignTaxDirectCredit?.amtCarryforwardByCategory ?? foreignTaxOrdinaryCredit?.amt.carryforwardByCategory
        ?? foreignTaxDeductionCarryover?.amt?.carryforwardByCategory;
      const cfPassive = sum(...form8582.activityAllocations.filter((a) => a.suspendedLoss.greaterThan(0)).map((a) => a.suspendedLoss));
      let cfFtc = foreignTaxCreditCarryforward;

      if (hasCodExclusions && codExclusion) {
        if (codNolReduction?.calculationComplete && codNolReduction.regular && codNolReduction.alternativeTax) {
          if (!form1099CResult.totalExclusions.eq(codNolReduction.sourceExcludedAmount)
            || !cfNol.eq(codNolReduction.regular.carryforwardBeforeReduction)) throw new Error("COD actual excluded debt and canonical loss carries must reconcile");
          cfNol = codNolReduction.regular.carryforward;
          if (input.form982AttributeSources) {
            if ((input.scheduleK1Form1041 ?? []).some(row => row.isFinalK1
              && (!d(row.finalYearShortTermCapitalLoss).isZero() || !d(row.finalYearLongTermCapitalLoss).isZero()))) {
              throw new Error("COD transferred estate capital carry requires its actual original-year and use history");
            }
            // Sufficient zero-current-generation proof only. Form8801's current
            // carry contains older generation, not a calculated discharge-year
            // PartI difference. In particular an omitted physical6251line8 does
            // not erase an actual904(j) AMT foreign credit.
            const actualAlternativeForeignCredit = foreignTaxDirectCredit?.creditAllowed
              ?? foreignTaxOrdinaryCredit?.amt.creditAllowed ?? d("0");
            const currentMinimumTaxCreditZeroProven = amt.isZero() && actualAlternativeForeignCredit.isZero()
              && nol?.stage === "final" && nol.worksheet.alternativeTax.deduction.isZero()
              && !input.form2555 && form6251.investmentInterestAdjustment.isZero()
              && form6251.depreciationAdjustment.isZero() && form6251.dispositionAdjustment.isZero()
              && form6251.otherAdjustments.isZero()
              && input.scheduleK1.every(row => [row.amtDepreciationAdjustment, row.amtAdjustedGainOrLoss, row.amtOtherItems].every(value => d(value).isZero()))
              && (input.scheduleK1Form1041 ?? []).every(row => d(row.amtAdjustment).isZero())
              && (!amtGainFacts || d(amtGainFacts.qualifiedDividends).eq(roundDollar(qualifiedDividends))
                && d(amtGainFacts.netCapitalGain).eq(roundDollar(netLTCG))
                && d(amtGainFacts.section1250Gain).eq(section1250Gain) && d(amtGainFacts.collectiblesGain).eq(collectiblesGain));
            codAttributeReduction = calculateCodAttributeReturn(input, {
              nol: codNolReduction, generalBusinessCredit: cfGbc, generalBusinessAvailable: form3800?.totalCredit ?? d("0"),
              generalBusinessUsed: form3800?.allowableCredit ?? d("0"), minimumTaxCredit: cfMtc,
              minimumTaxAvailable: form8801?.totalAvailableCredit ?? d("0"), minimumTaxUsed: form8801?.creditAllowed ?? d("0"),
              currentMinimumTaxCreditZeroProven, currentMinimumTaxCredit, codZeroMinimumTaxCreditBound,
              shortTermCapitalLoss: cfShortTermCapitalLoss, longTermCapitalLoss: cfLongTermCapitalLoss,
              capitalOpenings: {
                short: { prior: zeroFloor(d(input.priorYear?.shortTermCapitalLoss).negated()),
                  current: zeroFloor(schedD.netShortTerm.minus(d(input.priorYear?.shortTermCapitalLoss)).negated()) },
                long: { prior: zeroFloor(d(input.priorYear?.longTermCapitalLoss).negated()),
                  current: zeroFloor(schedD.netLongTerm.minus(d(input.priorYear?.longTermCapitalLoss)).negated()) },
              },
              passiveLosses: cfPassiveRows.map(row => ({ name: row.partnershipName, amount: row.amount,
                qualifiedCarryPresent: Boolean(row.qbiVintages?.some(vintage => vintage.remainingLoss.gt(0))) })),
              passiveCreditUsed: d(input.form3800?.passiveActivityCredits), foreignCreditUsed: foreignTaxCredit,
              alternativeForeignCreditUsed: actualAlternativeForeignCredit,
              foreignCredit: cfFtc, foreignCreditByCategory: cfForeignByCategory,
              alternativeForeignCreditByCategory: cfAlternativeForeignByCategory,
              foreignDeemedAbsorption: foreignTaxDeductionCarryover?.amt ? {
                regular: foreignTaxDeductionCarryover.details, alternativeTax: foreignTaxDeductionCarryover.amt.details,
              } : undefined,
            });
            if (!codAttributeReduction) throw new Error("COD actual later-attribute calculation is missing");
            const rows = codAttributeReduction.regular.records;
            const closing = (kind: typeof rows[number]['kind']) => sumSourceMoneyRatios(rows.filter(row => row.kind === kind && row.expiredAfterReduction.isZero()).map(row => row.remainingRatio));
            cfGbc = closing('general_business_credit');
            cfMtc = codAttributeReduction.regular.minimumTaxCreditPool?.remaining ?? closing('minimum_tax_credit');
            cfShortTermCapitalLoss = sumSourceMoney(...rows.filter(row => row.kind === 'capital_loss' && row.term === 'short').map(row => row.remaining)).negated();
            cfLongTermCapitalLoss = sumSourceMoney(...rows.filter(row => row.kind === 'capital_loss' && row.term === 'long').map(row => row.remaining)).negated();
            cfCapitalLoss = sumSourceMoney(cfShortTermCapitalLoss, cfLongTermCapitalLoss);
            cfPassiveRows = cfPassiveRows.map(row => ({ ...row,
              amount: sumSourceMoney(...rows.filter(source => source.kind === 'passive_loss' && source.activityName === row.partnershipName).map(source => source.remaining)),
            })).filter(row => row.amount.gt(0));
            cfFtc = closing('foreign_tax_credit');
            const foreignRows = (ledger: NonNullable<typeof codAttributeReduction>['regular']) => {
              const result: typeof cfForeignByCategory = {};
              for (const row of ledger.records.filter(source => source.kind === 'foreign_tax_credit' && source.remaining.gt(0))) {
                const category = row.foreignCategory!;
                const group = result[category] ?? (result[category] = []);
                const existing = group.find(source => source.taxYear === row.originTaxYear);
                if (!existing) group.push({ taxYear: row.originTaxYear, amount: sumSourceMoneyRatios(ledger.records
                  .filter(source => source.kind === 'foreign_tax_credit' && source.foreignCategory === category && source.originTaxYear === row.originTaxYear && source.expiredAfterReduction.isZero())
                  .map(source => source.remainingRatio)) });
              }
              return result;
            };
            cfForeignByCategory = foreignRows(codAttributeReduction.regular);
            cfAlternativeForeignByCategory = foreignRows(codAttributeReduction.alternativeTax);
            for (const [taxSystem, ledger] of [['Regular', codAttributeReduction.regular], ['Alternative', codAttributeReduction.alternativeTax]] as const) {
              for (const stage of ledger.stages) audit.record(`${taxSystem} COD Attribute Worksheet`, stage.kind,
                'Excluded income applied to an original later attribute', stage.incomeApplied,
                'After current tax and actual NOL reduction; original stage order and independent source records', { 'Attribute reduction': stage.attributeReduction });
            }
          }
        } else {
          if (nol && !principalResidence) throw new Error("Actual NOL carry with current debt cancellation requires its regular and AMT vintage attribute-reduction worksheets");
          if (form1099CResult.insolvencyExclusion.gt(0) && !codExclusion.bankruptcy && !codExclusion.electBasisReductionFirst
            && form1099CResult.qualifiedPrincipalResidenceExclusion.isZero() && form1099CResult.qualifiedFarmExclusion.isZero()
            && form1099CResult.qualifiedRealPropertyBusinessExclusion.isZero()) {
            throw new Error("COD ordinary insolvency requires actual complete attribute sources before reducing or claiming exhausted balances");
          }
          form982 = calculateForm982({
            bankruptcyExclusion: form1099CResult.bankruptcyExclusion,
            insolvencyExclusion: form1099CResult.insolvencyExclusion,
            qualifiedPrincipalResidenceExclusion: form1099CResult.qualifiedPrincipalResidenceExclusion,
            qualifiedFarmExclusion: form1099CResult.qualifiedFarmExclusion,
            qualifiedRealPropertyBusinessExclusion: form1099CResult.qualifiedRealPropertyBusinessExclusion,
            electBasisReductionFirst: codExclusion.electBasisReductionFirst ?? false,
            attributes: {
              nolCarryforward: cfNol,
              generalBusinessCreditCarryforward: cfGbc,
              minimumTaxCreditCarryforward: cfMtc,
              capitalLossCarryforward: cfCapitalLoss,
              aggregateBasisOfProperty: d(codExclusion.aggregateBasisOfProperty),
              passiveActivityLossCarryforward: cfPassive,
              foreignTaxCreditCarryforward: cfFtc,
              basisOfDepreciableProperty: d(codExclusion.basisOfDepreciableProperty),
              basisOfPrincipalResidence: d(codExclusion.basisOfPrincipalResidence),
              basisOfDepreciableRealProperty: d(codExclusion.basisOfDepreciableRealProperty),
            },
          });
          audit.merge(form982.lines);
          cfNol = form982.reducedAttributes.nolCarryforward;
          cfGbc = form982.reducedAttributes.generalBusinessCreditCarryforward;
          cfMtc = form982.reducedAttributes.minimumTaxCreditCarryforward;
          cfCapitalLoss = form982.reducedAttributes.capitalLossCarryforward;
          cfFtc = form982.reducedAttributes.foreignTaxCreditCarryforward;
          // Note: passive loss reduction is applied to the aggregate; individual
          // activity allocations are not rebalanced — the aggregate reduction is
          // informational for the carryforward totals.
        }
      }

      const regularCharity = nol?.stage === "final" ? nol.worksheet.priorCharitableCarryover ?? nol.worksheet.charitableCarryover : undefined;
      const determinedRegularCharity = nol?.stage === "final" ? nol.worksheet.determinedCharitableCarryover : undefined;
      const determinedAlternativeCharity = nol?.stage === "final" ? nol.worksheet.determinedAlternativeCharitableCarryover : undefined;
      const alternativeCharity = nol?.stage === "final" ? nol.worksheet.priorAlternativeCharitableCarryover ?? nol.worksheet.alternativeCharitableCarryover ?? regularCharity : undefined;
      const alternativeCharityCarry = nol?.stage === "final"
        ? nol.worksheet.priorAlternativeCharitableCarryover?.carryforward ?? nol.worksheet.alternativeCharitableCarryover?.carryforward
          ?? nol.worksheet.charitableCarryover?.alternativeTaxCarryforward : undefined;
      const regularCharityYear = nol?.stage === "final" ? nol.worksheet.priorCharitableCarryover?.contributionYear ?? year : year;
      const alternativeCharityYear = nol?.stage === "final" ? nol.worksheet.priorAlternativeCharitableCarryover?.contributionYear ?? year : year;
      if ((regularCharity?.carryforward.gt(0) && (!regularCharity.category || !regularCharity.medium))
        || (alternativeCharityCarry?.gt(0) && (!alternativeCharity?.category || !alternativeCharity.medium))) {
        throw new Error("Positive charitable NOL carry requires the actual category and medium");
      }
      return {
        capitalLoss: cfCapitalLoss,
        shortTermCapitalLoss: cfShortTermCapitalLoss,
        longTermCapitalLoss: cfLongTermCapitalLoss,
        suspendedPassiveLosses: cfPassiveRows,
        ...(codAttributeReduction ? { suspendedPassiveCredits: codAttributeReduction.regular.records
          .filter(row => row.kind === 'passive_credit' && row.remaining.gt(0))
          .map(row => ({ sourceId: row.sourceId, activityName: row.activityName!, originTaxYear: row.originTaxYear,
            creditKind: row.creditKind!, amount: row.remaining })) } : {}),
        ...(passiveCapital ? { k1PassiveByCharacter: passiveCapital.rows.map(row => ({
          k1SourceId: `scheduleK1:${row.k1Index}`, accountHolder: row.accountHolder,
          taxYear: year, ordinary: row.ordinarySuspended, shortTermCapital: row.shortTermSuspended, longTermCapital: row.longTermSuspended,
        })) } : {}),
        suspendedPTPLosses: form8582.ptpSuspendedLosses
          .filter((p) => p.netSuspended.greaterThan(0))
          .map((p) => ({ partnershipName: p.name, amount: p.netSuspended })),
        foreignTaxCreditCarryforward: cfFtc,
        foreignTaxCreditCarryforwardByCategory: cfForeignByCategory,
        ...(cfAlternativeForeignByCategory ? { amtForeignTaxCreditCarryforwardByCategory: cfAlternativeForeignByCategory } : {}),
        qbiLossCarryforward: form8995Result?.qbiLossCarryforward ?? form8995AResult?.qbiLossCarryforward ?? new Decimal(0),
        ...(hasReitPtpSource ? {
          reitPtpLossCarryforward: form8995Result?.reitPtpLossCarryforward ?? form8995AResult?.reitPtpLossCarryforward ?? new Decimal(0),
        } : {}),
        ...(input.qbiLossSources ? { qbiSuspendedLosses: k1QbiLosses.activities.flatMap(activity => [
          ...activity.stages.filter(stage => stage.remainingVintages.length > 0).map(stage => ({
            sourceId: activity.sourceId, accountHolder: activity.accountHolder, limitation: stage.limitation,
            vintages: stage.remainingVintages,
          })), ...(activity.excessBusinessLossVintage ? [{ sourceId: activity.sourceId, accountHolder: activity.accountHolder,
            limitation: "461(l)" as const, vintages: [activity.excessBusinessLossVintage] }] : []),
        ]) } : {}),
        investmentInterestExpense: form4952?.disallowedCarryforward ?? new Decimal(0),
        minimumTaxCredit: cfMtc,
        charitableContributions: determinedRegularCharity ? determinedRegularCharity.carryforward : regularCharity
          ? regularCharity.carryforward
          : schedA.charitableTreatment ? sum(...schedA.charitableTreatment.carryforwards.map(row => row.amount)) : schedA.charitableCarryforward,
        charitableContributionsByYear: determinedRegularCharity ? determinedRegularCharity.carryforwards.map(({taxYear, category, medium, amount}) => ({taxYear, category, medium, amount})) : regularCharity
          ? regularCharity.carryforward.gt(0)
            ? [{ taxYear: regularCharityYear, category: regularCharity.category, medium: regularCharity.medium, amount: regularCharity.carryforward }] : []
          : schedA.charitableTreatment?.carryforwards ?? schedA.charitableCarryforwardByYear,
        ...(k1CharitableSources?.statements.some(row => row.atRiskAllocation) ? { k1AtRiskByCharacter: k1CharitableSources.statements.flatMap(row => {
          const risk = row.atRiskAllocation;
          if (!risk) return [];
          const identity = { k1SourceId: `scheduleK1:${row.k1Index}`, accountHolder: row.accountHolder };
          return [{ ...identity, taxYear: year,
            ordinary: risk.currentOrdinarySuspended, shortTermCapital: risk.currentShortTermSuspended, longTermCapital: risk.currentLongTermSuspended,
            charitable: risk.charitable }, ...[...new Set(risk.prior.map(item => item.taxYear))].sort((a,b)=>a-b).map(taxYear => {
              const priorRecords = risk.prior.filter(item=>item.taxYear===taxYear);
              return { ...identity, taxYear,
                ordinary: sum(...priorRecords.filter(item=>item.character==='ordinary').map(item=>item.suspended)),
                shortTermCapital: sum(...priorRecords.filter(item=>item.character==='short_term_capital').map(item=>item.suspended)),
                longTermCapital: sum(...priorRecords.filter(item=>item.character==='long_term_capital').map(item=>item.suspended)),
                charitable: priorRecords.flatMap(item=>item.gift?[{ sourceId:item.gift.basisSourceId, basisOriginTaxYear:item.gift.basisOriginTaxYear,
                  contributionDate:item.gift.contributionDate, category:item.gift.category, amountAfterBasis:item.remaining,
                  allowed:item.allowed, suspended:item.suspended }]:[]), priorRecords };
            })];
        }) } : {}),
        ...(determinedAlternativeCharity ? {
          amtCharitableContributions: determinedAlternativeCharity.carryforward,
          amtCharitableContributionsByYear: determinedAlternativeCharity.carryforwards.map(({taxYear, category, medium, amount}) => ({taxYear, category, medium, amount})),
        } : alternativeCharityCarry !== undefined ? {
          amtCharitableContributions: alternativeCharityCarry,
          amtCharitableContributionsByYear: alternativeCharityCarry.gt(0)
            ? [{ taxYear: alternativeCharityYear, category: alternativeCharity?.category, medium: alternativeCharity?.medium, amount: alternativeCharityCarry }] : [],
        } : form172?.charitableSources ? {
          // Only a validated same-basis current source with independently empty
          // histories supplies this amount. An old-NOL comparison takes priority.
          amtCharitableContributions: form172.charitableSources.percentageCarryforward,
          amtCharitableContributionsByYear: form172.charitableSources.percentageCarryforwards,
        } : {}),
        excessBusinessLossNOL: form461.nolCarryforward,
        nolCarryforward: cfNol,
        ...(codNolReduction?.alternativeTax ? { alternativeTaxNolCarryforward: codNolReduction.alternativeTax.carryforward }
          : form172 ? { alternativeTaxNolCarryforward: form172.alternativeClosingCarryforward } : {}),
        generalBusinessCredit: cfGbc,
        suspendedBusinessInterest: section163jCarryforward,
        partnerBasis: schedE.partnerships
          .filter((p) => p.basisResult !== undefined)
          .map((p) => ({
            partnershipName: p.name,
            partnershipEIN: p.ein,
            entityType: p.basisResult!.entityType,
            endingBasis: p.basisResult!.endingBasis,
            excessDistributionGain: p.basisResult!.excessDistributionGain,
            suspendedLosses: Object.fromEntries(
              p.basisResult!.lossCategories
                .filter((c) => c.suspended.greaterThan(0))
                .map((c) => [c.key, c.suspended])
            ),
          })),
        cryptoWashSaleDisallowed: washSaleCarryforward?.totalDisallowedLoss ?? new Decimal(0),
        disasterDistributionDeferrals: form8915FResult?.carryforwardDeferrals ?? [],
        hsaExcessByOwner: sched1.form5329HsaByOwner ? Object.fromEntries(Object.entries(sched1.form5329HsaByOwner).map(([owner, value]) => [owner, value?.line48 ?? d("0")])) : undefined,
        excessContributions: {
          traditionalIRA: form5329?.line16 ?? new Decimal(0),
          rothIRA: form5329?.line24 ?? new Decimal(0),
          coverdellESA: form5329?.line32 ?? new Decimal(0),
          archerMSA: form5329?.line40 ?? new Decimal(0),
          hsa: (form5329?.line48 ?? d("0")).plus(sum(...hsaOwnerResults.map(value => value?.line48 ?? d("0")))),
          // ABLE section: total excess = max(0, Line 50 - Line 51) + Line 52
          able: form5329
            ? Decimal.max(new Decimal(0), form5329.line50.minus(form5329.line51)).plus(form5329.line52)
            : new Decimal(0),
        },
      };
    })(),

    // Sub-results
    foreignTaxDeductionCarryover,
    foreignTaxDirectCredit,
    foreignTaxOrdinaryCredit,
    scheduleA: schedA,
    schedule1: sched1,
    scheduleB: schedB,
    scheduleC: schedC,
    scheduleD: schedD,
    scheduleF: schedF,
    scheduleE: schedE,
    scheduleSE: schedSE,
    form6251,
    form8582,
    form1099R,
    form2441,
    form2441Benefits,
    form1099SA,
    form4137,
    form4137ByOwner: tipPayroll.forms.some(form => form.sourceFactsVerified) ? tipPayroll.byOwner : undefined,
    form8919,
    form4797,
    form5329,
    form5329HsaByOwner: sched1.form5329HsaByOwner,
    form8880,
    form8606,
    form8606ByOwner: form8606ByOwnerResults,
    form8889: sched1.form8889,
    form8889ByOwner: sched1.form8889ByOwner,
    seHealthInsuranceWorksheet: seHealthInsuranceWorksheetResult,
    form7206: actualHealthInsurance?.form7206,
    socialSecurityBenefitsWorksheet,
    iraDeductionWorksheet: iraDeductionWorksheetResult,
    form8959,
    form8962,
    form8960,
    form982,
    codAttributeReduction,
    form8824,
    form2210,
    form8815,
    form8812,
    form8863,
    schedule1A,
    nonitemizerCharitableDeduction,
    form8995: form8995Result,
    form8995A: form8995AResult,
    form8936,
    form8801,
    currentMinimumTaxCredit,
    codZeroMinimumTaxCreditBound,
    qofInclusion,
    form4684,
    form4952,
    form4952Amt,
    scheduleH,
    schedule2: sched2,
    schedule3: sched3,
    scheduleR,
    scheduleEIC,
    form2555,
    form8615: form8615Result,
    form8814,
    form8839,
    form5695,
    ...(form8911 === undefined ? {} : { form8911 }),
    form461,
    scheduleJ: scheduleJResult,
    form3800,
    form1099Q,
    form1099OID: form1099OID.sources.length ? form1099OID : undefined,
    form1099K: form1099KResult.numberOfForms > 0 ? form1099KResult : undefined,
    form8915F: form8915FResult,
    form1098ESummary: form1098EResult,
    studentLoanInterestWorksheet: studentLoanInterestWorksheetResult,
    form1099G: (input.form1099G ?? []).length ? form1099G : undefined,
    taxableRefundWorksheet: taxableRefundWorksheetResult,
    taxableStateRefundRecoveries: taxableStateRefundRecoveriesResult,
    salesTaxDeduction: salesTaxResult,
    scheduleK1Form1041Summary: k1Form1041Summary,

    // Crypto / DeFi Phase 2 sub-results
    cryptoDeFiSwaps: defiSwapResult,
    cryptoLPPositions: lpResult,
    cryptoYieldRewards: yieldResult,
    cryptoNFT: nftResult,
    cryptoLending: lendingResult,
    cryptoLiquidations: liquidationResult,
    cryptoDonations: donationResult,
    cryptoWashSaleCarryforward: washSaleCarryforward,

    allLines: audit.getLines(),
  };

  const illinoisInput = input.stateReturns?.illinois;
  if (!illinoisInput) {
    return baseResult;
  }

  assertQofStateMethod(input, "Illinois");
  assertClaimOfRightStateMethod(input, "Illinois");
  return {
    ...baseResult,
    stateReturns: {
      illinois: calculateIllinoisReturn(
        baseResult,
        normalizeIllinoisStateInput(illinoisInput, input),
      ),
    },
  };
}

function normalizeIllinoisStateInput(input: IllinoisStateReturnInput, taxInput: TaxYearInput): ILStateInput {
  const explicitIllinoisWithholding = d(input.ilWithholding);
  const derivedIllinoisScheduleILWITRecords =
    input.scheduleILWIT === undefined && explicitIllinoisWithholding.isZero()
      ? deriveIllinoisScheduleILWITRecordsFromInput(taxInput)
      : undefined;
  const derivedIllinoisWithholding = deriveIllinoisWithholdingFromInput(taxInput);
  const effectiveIllinoisWithholding =
    input.scheduleILWIT === undefined && explicitIllinoisWithholding.isZero()
      ? derivedIllinoisWithholding
      : explicitIllinoisWithholding;
  const normalizeDualColumnAmount = (amount: { columnA: string; columnB: string }) => ({
    columnA: d(amount.columnA),
    columnB: d(amount.columnB),
  });

  return {
    claimedAsDependent: input.claimedAsDependent,
    spouseClaimedAsDependent: input.spouseClaimedAsDependent,
    age65OrOlderCount: input.age65OrOlderCount,
    blindCount: input.blindCount,
    dependentCount: input.dependentCount,
    hasChildUnder12: input.hasChildUnder12,
    ilRefundSubtraction: d(input.ilRefundSubtraction),
    additionalRetirementIncome: d(input.additionalRetirementIncome),
    k1RetirementPaymentsSubtraction: d(input.k1RetirementPaymentsSubtraction),
    illinoisExemptTaxExemptInterest: d(input.illinoisExemptTaxExemptInterest),
    investmentCreditRecapture: d(input.investmentCreditRecapture),
    schedule1299CCredit: d(input.schedule1299CCredit),
    schedule1299C: input.schedule1299C ? {
      taxYear: input.schedule1299C.taxYear,
      credits: input.schedule1299C.credits.map((credit) => ({
        yearsLeftToCarry: credit.yearsLeftToCarry,
        carryforwardPeriodYears: credit.carryforwardPeriodYears,
        creditCode: credit.creditCode,
        creditYearEnding: credit.creditYearEnding,
        identifyingNumber: credit.identifyingNumber,
        creditEarnedOrCarried: d(credit.creditEarnedOrCarried),
        distributiveShareOrTransfer: d(credit.distributiveShareOrTransfer),
      })),
    } : undefined,
    scheduleM: input.scheduleM ? {
      taxYear: input.scheduleM.taxYear,
      filingStatus: input.scheduleM.filingStatus,
      recapture529OutOfStateDetail: input.scheduleM.recapture529OutOfStateDetail ? {
        priorDeductionsClaimed: d(input.scheduleM.recapture529OutOfStateDetail.priorDeductionsClaimed),
        priorYearRecaptures: d(input.scheduleM.recapture529OutOfStateDetail.priorYearRecaptures),
        transferAmount: d(input.scheduleM.recapture529OutOfStateDetail.transferAmount),
      } : undefined,
      recapture529NonqualifiedDetail: input.scheduleM.recapture529NonqualifiedDetail ? {
        priorDeductionsClaimed: d(input.scheduleM.recapture529NonqualifiedDetail.priorDeductionsClaimed),
        priorYearRecaptures: d(input.scheduleM.recapture529NonqualifiedDetail.priorYearRecaptures),
        withdrawalAmount: d(input.scheduleM.recapture529NonqualifiedDetail.withdrawalAmount),
      } : undefined,
      childTaxExemptInterest: d(input.scheduleM.childTaxExemptInterest),
      distributiveShareAdditions: d(input.scheduleM.distributiveShareAdditions),
      lloydsLoss: d(input.scheduleM.lloydsLoss),
      nonIL529Earnings: d(input.scheduleM.nonIL529Earnings),
      ilDepreciationAddition: d(input.scheduleM.ilDepreciationAddition),
      recapture529OutOfState: d(input.scheduleM.recapture529OutOfState),
      recapture529Nonqualified: d(input.scheduleM.recapture529Nonqualified),
      studentAssistanceCreditRecapture: d(input.scheduleM.studentAssistanceCreditRecapture),
      otherAdditions: d(input.scheduleM.otherAdditions),
      il529Contributions: d(input.scheduleM.il529Contributions),
      distributiveShareSubtractions: d(input.scheduleM.distributiveShareSubtractions),
      restorationClaimOfRight: d(input.scheduleM.restorationClaimOfRight),
      jobTrainingContributions: d(input.scheduleM.jobTrainingContributions),
      federalCreditRelatedExpenses: d(input.scheduleM.federalCreditRelatedExpenses),
      medicalDebtRelief: d(input.scheduleM.medicalDebtRelief),
      ilDepreciationSubtraction: d(input.scheduleM.ilDepreciationSubtraction),
      ableContributions: d(input.scheduleM.ableContributions),
      militaryPay: d(input.scheduleM.militaryPay),
      usGovernmentInterest: d(input.scheduleM.usGovernmentInterest),
      recoveryOfItemsDeducted: d(input.scheduleM.recoveryOfItemsDeducted),
      ridesharing: d(input.scheduleM.ridesharing),
      lifeInsurancePayment: d(input.scheduleM.lifeInsurancePayment),
      lloydsIncome: d(input.scheduleM.lloydsIncome),
      funeralTrustIncome: d(input.scheduleM.funeralTrustIncome),
      healthCareProviderLoanRepayment: d(input.scheduleM.healthCareProviderLoanRepayment),
      naziPersecutionReparations: d(input.scheduleM.naziPersecutionReparations),
      ilBondInterest: d(input.scheduleM.ilBondInterest),
      nonUSGovernmentBondInterest: d(input.scheduleM.nonUSGovernmentBondInterest),
      childUSGovernmentInterest: d(input.scheduleM.childUSGovernmentInterest),
      railroadIncome: d(input.scheduleM.railroadIncome),
      unjustImprisonmentCompensation: d(input.scheduleM.unjustImprisonmentCompensation),
      plan529DistributionsForCredits: d(input.scheduleM.plan529DistributionsForCredits),
      cannabisDisallowedDeductions: d(input.scheduleM.cannabisDisallowedDeductions),
      fertilityFraudAward: d(input.scheduleM.fertilityFraudAward),
    } : undefined,
    scheduleICR: input.scheduleICR ? {
      taxYear: input.scheduleICR.taxYear,
      residencyType: input.scheduleICR.residencyType,
      propertyTaxPaid: d(input.scheduleICR.propertyTaxPaid),
      propertyTaxProperties: input.scheduleICR.propertyTaxProperties.map((property) => ({
        county: property.county,
        propertyNumber: property.propertyNumber,
      })),
      propertyTaxBusinessDeduction: d(input.scheduleICR.propertyTaxBusinessDeduction),
      propertyTaxCreditClaimedOnOtherReturns: d(input.scheduleICR.propertyTaxCreditClaimedOnOtherReturns),
      k12EducationExpenses: d(input.scheduleICR.k12EducationExpenses),
      k12EducationExpenseWorksheet: input.scheduleICR.k12EducationExpenseWorksheet ? {
        taxYear: input.scheduleICR.k12EducationExpenseWorksheet.taxYear,
        students: input.scheduleICR.k12EducationExpenseWorksheet.students.map((student) => ({
          studentName: student.studentName,
          studentSSN: student.studentSSN,
          grade: student.grade,
          schoolName: student.schoolName,
          schoolCity: student.schoolCity,
          schoolType: student.schoolType,
          tuitionBookLabFees: d(student.tuitionBookLabFees),
        })),
      } : undefined,
      educationCreditClaimedOnOtherReturns: d(input.scheduleICR.educationCreditClaimedOnOtherReturns),
      volunteerEmergencyWorkerCount: input.scheduleICR.volunteerEmergencyWorkerCount,
      volunteerEmergencyWorkerCertificateNumbers: input.scheduleICR.volunteerEmergencyWorkerCertificateNumbers,
    } : undefined,
    scheduleG: input.scheduleG ? {
      taxYear: input.scheduleG.taxYear,
      wildlifePreservationFund: d(input.scheduleG.wildlifePreservationFund),
      alzheimersFund: d(input.scheduleG.alzheimersFund),
      assistanceToHomelessFund: d(input.scheduleG.assistanceToHomelessFund),
      diabetesResearchFund: d(input.scheduleG.diabetesResearchFund),
      hungerReliefFund: d(input.scheduleG.hungerReliefFund),
      ronaldMcDonaldHouseCharitiesFund: d(input.scheduleG.ronaldMcDonaldHouseCharitiesFund),
    } : undefined,
    scheduleCR: input.scheduleCR ? {
      taxYear: input.scheduleCR.taxYear,
      totalBaseIncome: d(input.scheduleCR.totalBaseIncome),
      nonIllinoisBaseIncome: d(input.scheduleCR.nonIllinoisBaseIncome),
      taxPaidToOtherStates: d(input.scheduleCR.taxPaidToOtherStates),
      taxEntries: input.scheduleCR.taxEntries?.map((entry) => ({
        jurisdiction: entry.jurisdiction,
        taxPaid: d(entry.taxPaid),
        incomeType: entry.incomeType,
        taxingAuthority: entry.taxingAuthority,
        dualResident: entry.dualResident,
      })),
    } : undefined,
    scheduleEEIC: input.scheduleEEIC ? {
      taxYear: input.scheduleEEIC.taxYear,
      dependents: input.scheduleEEIC.dependents.map((dep) => ({
        relationship: dep.relationship,
        isUnder12: dep.isUnder12,
        monthsInHome: dep.monthsInHome,
      })),
      qualifyingChildren: input.scheduleEEIC.qualifyingChildren?.map((child) => ({
        relationship: child.relationship,
        isUnder12: child.isUnder12,
        monthsInHome: child.monthsInHome,
      })),
      federalEIC: d(input.scheduleEEIC.federalEIC),
      expandedEITCWorksheetCredit: input.scheduleEEIC.expandedEITCWorksheetCredit === undefined
        ? undefined
        : d(input.scheduleEEIC.expandedEITCWorksheetCredit),
      expandedEITCWorksheet: input.scheduleEEIC.expandedEITCWorksheet ? {
        taxYear: input.scheduleEEIC.expandedEITCWorksheet.taxYear,
        filingStatus: input.scheduleEEIC.expandedEITCWorksheet.filingStatus,
        qualifyingChildCount: input.scheduleEEIC.expandedEITCWorksheet.qualifyingChildCount,
        form1040Line1z: d(input.scheduleEEIC.expandedEITCWorksheet.form1040Line1z),
        excludedMedicaidWaiverPayments: d(
          input.scheduleEEIC.expandedEITCWorksheet.excludedMedicaidWaiverPayments,
        ),
        electedNontaxableCombatPay: d(
          input.scheduleEEIC.expandedEITCWorksheet.electedNontaxableCombatPay,
        ),
        scheduleSELine3: d(input.scheduleEEIC.expandedEITCWorksheet.scheduleSELine3),
        scheduleSELine4bAnd5a: d(
          input.scheduleEEIC.expandedEITCWorksheet.scheduleSELine4bAnd5a,
        ),
        scheduleSELine13: d(input.scheduleEEIC.expandedEITCWorksheet.scheduleSELine13),
        part3NetFarmProfitOrLoss: d(
          input.scheduleEEIC.expandedEITCWorksheet.part3NetFarmProfitOrLoss,
        ),
        part3NetBusinessProfitOrLoss: d(
          input.scheduleEEIC.expandedEITCWorksheet.part3NetBusinessProfitOrLoss,
        ),
        statutoryEmployeeIncome: d(
          input.scheduleEEIC.expandedEITCWorksheet.statutoryEmployeeIncome,
        ),
        agi: d(input.scheduleEEIC.expandedEITCWorksheet.agi),
        investmentIncome: d(input.scheduleEEIC.expandedEITCWorksheet.investmentIncome),
        filedForm2555: input.scheduleEEIC.expandedEITCWorksheet.filedForm2555,
        taxpayerOrSpouseUsResidentHalfYear:
          input.scheduleEEIC.expandedEITCWorksheet.taxpayerOrSpouseUsResidentHalfYear,
        mainHomeInUSMoreThanHalfYear:
          input.scheduleEEIC.expandedEITCWorksheet.mainHomeInUSMoreThanHalfYear,
        canBeClaimedAsDependent:
          input.scheduleEEIC.expandedEITCWorksheet.canBeClaimedAsDependent,
        canBeQualifyingChildOfAnother:
          input.scheduleEEIC.expandedEITCWorksheet.canBeQualifyingChildOfAnother,
        separatedSpouseEitcEligible:
          input.scheduleEEIC.expandedEITCWorksheet.separatedSpouseEitcEligible,
        hasComplexInvestmentIncome:
          input.scheduleEEIC.expandedEITCWorksheet.hasComplexInvestmentIncome,
        primaryAge: input.scheduleEEIC.expandedEITCWorksheet.primaryAge,
        spouseAge: input.scheduleEEIC.expandedEITCWorksheet.spouseAge,
      } : undefined,
      allocationDecimal: input.scheduleEEIC.allocationDecimal === undefined
        ? undefined
        : d(input.scheduleEEIC.allocationDecimal),
    } : undefined,
    scheduleNR: input.scheduleNR ? {
      taxYear: input.scheduleNR.taxYear,
      residencyType: input.scheduleNR.residencyType,
      income: {
        wages: normalizeDualColumnAmount(input.scheduleNR.income.wages),
        interest: normalizeDualColumnAmount(input.scheduleNR.income.interest),
        dividends: normalizeDualColumnAmount(input.scheduleNR.income.dividends),
        taxableRefunds: normalizeDualColumnAmount(input.scheduleNR.income.taxableRefunds),
        alimony: normalizeDualColumnAmount(input.scheduleNR.income.alimony),
        businessIncome: normalizeDualColumnAmount(input.scheduleNR.income.businessIncome),
        capitalGains: normalizeDualColumnAmount(input.scheduleNR.income.capitalGains),
        otherGains: normalizeDualColumnAmount(input.scheduleNR.income.otherGains),
        iraDistributions: normalizeDualColumnAmount(input.scheduleNR.income.iraDistributions),
        pensions: normalizeDualColumnAmount(input.scheduleNR.income.pensions),
        rentalAndPartnership: normalizeDualColumnAmount(input.scheduleNR.income.rentalAndPartnership),
        farmIncome: normalizeDualColumnAmount(input.scheduleNR.income.farmIncome),
        unemployment: normalizeDualColumnAmount(input.scheduleNR.income.unemployment),
        socialSecurity: normalizeDualColumnAmount(input.scheduleNR.income.socialSecurity),
        otherIncome: normalizeDualColumnAmount(input.scheduleNR.income.otherIncome),
      },
      adjustments: {
        educatorExpenses: normalizeDualColumnAmount(input.scheduleNR.adjustments.educatorExpenses),
        certainBusinessExpenses: normalizeDualColumnAmount(input.scheduleNR.adjustments.certainBusinessExpenses),
        hsaDeduction: normalizeDualColumnAmount(input.scheduleNR.adjustments.hsaDeduction),
        movingExpenses: normalizeDualColumnAmount(input.scheduleNR.adjustments.movingExpenses),
        seTaxDeduction: normalizeDualColumnAmount(input.scheduleNR.adjustments.seTaxDeduction),
        sepSimpleDeduction: normalizeDualColumnAmount(input.scheduleNR.adjustments.sepSimpleDeduction),
        seHealthInsurance: normalizeDualColumnAmount(input.scheduleNR.adjustments.seHealthInsurance),
        earlyWithdrawalPenalty: normalizeDualColumnAmount(input.scheduleNR.adjustments.earlyWithdrawalPenalty),
        alimonyPaid: normalizeDualColumnAmount(input.scheduleNR.adjustments.alimonyPaid),
        iraDeduction: normalizeDualColumnAmount(input.scheduleNR.adjustments.iraDeduction),
        studentLoanInterest: normalizeDualColumnAmount(input.scheduleNR.adjustments.studentLoanInterest),
        archerMSA: normalizeDualColumnAmount(input.scheduleNR.adjustments.archerMSA),
        otherAdjustments: normalizeDualColumnAmount(input.scheduleNR.adjustments.otherAdjustments),
      },
      additionsSubtractions: {
        taxExemptInterest: normalizeDualColumnAmount(input.scheduleNR.additionsSubtractions.taxExemptInterest),
        otherAdditions: normalizeDualColumnAmount(input.scheduleNR.additionsSubtractions.otherAdditions),
        retirementSubtraction: normalizeDualColumnAmount(input.scheduleNR.additionsSubtractions.retirementSubtraction),
        ilRefundSubtraction: normalizeDualColumnAmount(input.scheduleNR.additionsSubtractions.ilRefundSubtraction),
        otherSubtractions: normalizeDualColumnAmount(input.scheduleNR.additionsSubtractions.otherSubtractions),
      },
      // IL-1040 computes Schedule NR Lines 47 and 49 from the current return
      // before invoking calculateScheduleNR, so the shared payload does not carry them.
      fullBaseIncome: d(0),
      totalExemptions: d(0),
    } : undefined,
    useTaxWorksheet: input.useTaxWorksheet ? {
      taxYear: input.useTaxWorksheet.taxYear,
      filingStatus: input.useTaxWorksheet.filingStatus,
      federalAGI: d(input.useTaxWorksheet.federalAGI),
      generalMerchandisePurchases: d(input.useTaxWorksheet.generalMerchandisePurchases),
      qualifyingFoodDrugMedicalPurchases: d(input.useTaxWorksheet.qualifyingFoodDrugMedicalPurchases),
      salesTaxPaidToOtherStates: d(input.useTaxWorksheet.salesTaxPaidToOtherStates),
    } : undefined,
    householdEmploymentTax: d(input.householdEmploymentTax),
    useTax: d(input.useTax),
    compassionateUseSurcharge: d(input.compassionateUseSurcharge),
    ilWithholding: effectiveIllinoisWithholding,
    scheduleILWIT: input.scheduleILWIT ? {
      records: input.scheduleILWIT.records.map((record) => ({
        taxpayer: record.taxpayer,
        formType: record.formType,
        payerId: record.payerId,
        federalAmount: d(record.federalAmount),
        illinoisAmount: d(record.illinoisAmount),
        illinoisWithheld: d(record.illinoisWithheld),
      })),
    } : derivedIllinoisScheduleILWITRecords && derivedIllinoisScheduleILWITRecords.length > 0
      ? {
          records: derivedIllinoisScheduleILWITRecords,
        }
      : undefined,
    estimatedPayments: d(input.estimatedPayments),
    passThroughWithholding: d(input.passThroughWithholding),
    passThroughEntityTaxCredit: d(input.passThroughEntityTaxCredit),
    voluntaryCharitableDonations: d(input.voluntaryCharitableDonations),
    refundAmountRequested: input.refundAmountRequested !== undefined
      ? d(input.refundAmountRequested)
      : undefined,
    refundMethod: input.refundMethod,
    directDeposit: input.directDeposit,
    creditForwardAmount: input.creditForwardAmount !== undefined
      ? d(input.creditForwardAmount)
      : undefined,
    firstYearIllinoisReturn: input.firstYearIllinoisReturn,
    healthInsuranceCheckbox: input.healthInsuranceCheckbox,
    il2210: input.il2210 ? {
      priorYearTax: d(input.il2210.priorYearTax),
      priorYearReturnFiled: input.il2210.priorYearReturnFiled,
      qualifiesAsFarmer: input.il2210.qualifiesAsFarmer,
      is65OrOlderAndPermanentlyInNursingHome: input.il2210.is65OrOlderAndPermanentlyInNursingHome,
      notRequiredToFilePriorYearReturn: input.il2210.notRequiredToFilePriorYearReturn,
      estimatedPaymentsByQuarter: input.il2210.estimatedPaymentsByQuarter.map((payment) => d(payment)) as [Decimal, Decimal, Decimal, Decimal],
      annualizedInstallmentMethod: input.il2210.annualizedInstallmentMethod ? {
        periods: input.il2210.annualizedInstallmentMethod.periods.map((period) => ({
          baseIncome: d(period.baseIncome),
          exemptions: d(period.exemptions),
          surcharges: d(period.surcharges),
          credits: d(period.credits),
          ilChildTaxCredit: d(period.ilChildTaxCredit),
        })) as [
          {
            baseIncome: Decimal;
            exemptions: Decimal;
            surcharges: Decimal;
            credits: Decimal;
            ilChildTaxCredit: Decimal;
          },
          {
            baseIncome: Decimal;
            exemptions: Decimal;
            surcharges: Decimal;
            credits: Decimal;
            ilChildTaxCredit: Decimal;
          },
          {
            baseIncome: Decimal;
            exemptions: Decimal;
            surcharges: Decimal;
            credits: Decimal;
            ilChildTaxCredit: Decimal;
          },
          {
            baseIncome: Decimal;
            exemptions: Decimal;
            surcharges: Decimal;
            credits: Decimal;
            ilChildTaxCredit: Decimal;
          },
        ],
      } : undefined,
    } : undefined,
  };
}

function deriveIllinoisWithholdingFromInput(input: TaxYearInput): Decimal {
  return sum(
    ...input.w2s
      .filter((w2) => isIllinoisStateCode(w2.state))
      .map((w2) => d(w2.stateTaxWithheld)),
    ...input.formW2G
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
    ...(input.form1099R ?? [])
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
    ...input.form1099G
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
    ...input.form1099Misc
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
    ...input.form1099K
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
    ...input.form1099Nec
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
    ...input.form1099Int
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
    ...input.form1099Div
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
    ...input.form1099B
      .filter((form) => isIllinoisStateCode(form.state))
      .map((form) => d(form.stateWithheld)),
  );
}

function deriveIllinoisScheduleILWITRecordsFromInput(input: TaxYearInput): ILScheduleWITRecord[] | undefined {
  const records: ILScheduleWITRecord[] = [];
  let derivableWithholding = new Decimal(0);

  for (const w2 of input.w2s) {
    const record = deriveIllinoisScheduleILWITRecordFromW2(w2, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const w2StateWithholding = d(w2.stateTaxWithheld);
      if (w2StateWithholding.greaterThan(0) && w2.state?.trim().toUpperCase() === "IL") {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.formW2G) {
    const record = deriveIllinoisScheduleILWITRecordFromW2G(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const formW2GStateWithholding = d(form.stateWithheld);
      if (formW2GStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.form1099R ?? []) {
    const record = deriveIllinoisScheduleILWITRecordFrom1099R(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const form1099RStateWithholding = d(form.stateWithheld);
      if (form1099RStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.form1099G) {
    const record = deriveIllinoisScheduleILWITRecordFrom1099G(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const form1099GStateWithholding = d(form.stateWithheld);
      if (form1099GStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.form1099Misc) {
    const record = deriveIllinoisScheduleILWITRecordFrom1099Misc(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const form1099MiscStateWithholding = d(form.stateWithheld);
      if (form1099MiscStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.form1099K) {
    const record = deriveIllinoisScheduleILWITRecordFrom1099K(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const form1099KStateWithholding = d(form.stateWithheld);
      if (form1099KStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.form1099Nec) {
    const record = deriveIllinoisScheduleILWITRecordFrom1099Nec(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const form1099NecStateWithholding = d(form.stateWithheld);
      if (form1099NecStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.form1099Int) {
    const record = deriveIllinoisScheduleILWITRecordFrom1099Int(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const form1099IntStateWithholding = d(form.stateWithheld);
      if (form1099IntStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.form1099Div) {
    const record = deriveIllinoisScheduleILWITRecordFrom1099Div(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const form1099DivStateWithholding = d(form.stateWithheld);
      if (form1099DivStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  for (const form of input.form1099B) {
    const record = deriveIllinoisScheduleILWITRecordFrom1099B(form, input.taxpayer.filingStatus as FilingStatus);
    if (record === undefined) {
      const form1099BStateWithholding = d(form.stateWithheld);
      if (form1099BStateWithholding.greaterThan(0) && isIllinoisStateCode(form.state)) {
        return undefined;
      }
      continue;
    }

    records.push(record);
    derivableWithholding = derivableWithholding.plus(record.illinoisWithheld);
  }

  const totalDerivedWithholding = deriveIllinoisWithholdingFromInput(input);
  if (!derivableWithholding.equals(totalDerivedWithholding)) {
    return undefined;
  }

  return records;
}

function deriveIllinoisScheduleILWITRecordFromW2(
  w2: W2,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const isIllinoisW2 = isIllinoisStateCode(w2.state);
  const illinoisWithheld = d(w2.stateTaxWithheld);
  if (!isIllinoisW2 || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = w2.employer.ein.trim();
  if (payerId.length === 0 || w2.stateWages === undefined) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && w2.accountHolder === undefined) {
    return undefined;
  }

  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, w2.accountHolder),
    formType: "W-2",
    payerId,
    federalAmount: d(w2.wages),
    illinoisAmount: d(w2.stateWages),
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFromW2G(
  form: FormW2G,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = form.payerTin?.trim();
  if (!payerId || form.stateWinnings === undefined) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "W-2G",
    payerId,
    // 2025 IL-WIT instructions use Form W-2G Box 1 for Column C,
    // Box 14 for Column D, and Box 15 for Column E.
    federalAmount: d(form.reportableWinnings),
    illinoisAmount: d(form.stateWinnings),
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFrom1099R(
  form: Form1099R,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = form.payerTin?.trim();
  if (!payerId || form.stateDistribution === undefined) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "1099-R",
    payerId,
    // 2025 IL-WIT instructions use Form 1099-R Box 1 for Column C,
    // Box 16 for Column D, and Box 14 for Column E.
    federalAmount: d(form.grossDistribution),
    illinoisAmount: d(form.stateDistribution),
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFrom1099G(
  form: Form1099G,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  if (!isIllinoisDepartmentOfEmploymentSecurityPayer(form.payer)) {
    return undefined;
  }

  const payerId = form.payerTin?.trim();
  if (!payerId) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  const federalAmount = d(form.unemploymentCompensation);
  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "1099-G",
    payerId,
    federalAmount,
    // 2025 IL-WIT instructions use Form 1099-G Box 1 for both Columns C and D
    // when the issuer is the Illinois Department of Employment Security.
    illinoisAmount: federalAmount,
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFrom1099Misc(
  form: Form1099Misc,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = form.payerTin?.trim();
  if (!payerId || form.stateIncome === undefined) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "1099-MISC",
    payerId,
    federalAmount: d(form.rents).plus(d(form.royalties)).plus(d(form.otherIncome)),
    illinoisAmount: d(form.stateIncome),
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFrom1099K(
  form: Form1099K,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = form.statePayerNumber?.trim();
  if (!payerId) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  const grossAmount = d(form.grossAmount);
  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "1099-K",
    payerId,
    federalAmount: grossAmount,
    illinoisAmount: grossAmount,
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFrom1099Nec(
  form: Form1099Nec,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = form.payerTin?.trim();
  if (!payerId || form.stateIncome === undefined) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "1099-NEC",
    payerId,
    federalAmount: d(form.nonemployeeCompensation),
    illinoisAmount: d(form.stateIncome),
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFrom1099Int(
  form: Form1099Int,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = form.payerTin?.trim();
  if (!payerId) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  const interestIncome = d(form.interestIncome);
  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "1099-INT",
    payerId,
    federalAmount: interestIncome,
    illinoisAmount: interestIncome,
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFrom1099Div(
  form: Form1099Div,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = form.payerTin?.trim();
  if (!payerId) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "1099-DIV",
    payerId,
    federalAmount: d(form.ordinaryDividends),
    illinoisAmount: d(form.qualifiedDividends),
    illinoisWithheld,
  };
}

function deriveIllinoisScheduleILWITRecordFrom1099B(
  form: Form1099B,
  filingStatus: FilingStatus,
): ILScheduleWITRecord | undefined {
  const illinoisWithheld = d(form.stateWithheld);
  if (!isIllinoisStateCode(form.state) || illinoisWithheld.lte(0)) {
    return undefined;
  }

  const payerId = form.payerTin?.trim();
  if (!payerId) {
    return undefined;
  }

  if (filingStatus === "married_filing_jointly" && form.accountHolder === undefined) {
    return undefined;
  }

  // The shared 1099-B schema stores detailed transactions, so infer the
  // schedule's Box 1d amount from total proceeds.
  const totalProceeds = sum(...form.transactions.map((transaction) => d(transaction.proceeds)));
  return {
    taxpayer: resolveIllinoisScheduleILWITTaxpayer(filingStatus, form.accountHolder),
    formType: "1099-B",
    payerId,
    federalAmount: totalProceeds,
    illinoisAmount: totalProceeds,
    illinoisWithheld,
  };
}

function resolveIllinoisScheduleILWITTaxpayer(
  filingStatus: FilingStatus,
  accountHolder?: "primary" | "spouse",
): "primary" | "spouse" {
  return filingStatus === "married_filing_jointly" && accountHolder === "spouse"
    ? "spouse"
    : "primary";
}

function isIllinoisStateCode(state?: string): boolean {
  return state?.trim().toUpperCase() === "IL";
}

function isIllinoisDepartmentOfEmploymentSecurityPayer(payer: string): boolean {
  const normalizedPayer = payer.trim().toUpperCase().replace(/[^A-Z]/g, " ");
  const collapsedPayer = normalizedPayer.replace(/\s+/g, " ").trim();

  return collapsedPayer.includes("ILLINOIS DEPARTMENT OF EMPLOYMENT SECURITY")
    || collapsedPayer.includes("DEPARTMENT OF EMPLOYMENT SECURITY");
}

function deriveDefaultForm8606TraditionalDistributions(forms: Form1099R[] = []): Decimal {
  return sum(
    ...forms
      .filter(shouldDefaultToForm8606TraditionalDistribution)
      .map(resolveTraditionalIraDistributionAmountForForm8606Default)
  );
}

function deriveForm8606OwnerDefaultsSuppressionReason(
  taxpayer: TaxYearInput["taxpayer"],
  forms: Form1099R[] = []
): string | undefined {
  if (taxpayer.filingStatus !== "married_filing_jointly" || taxpayer.spouse === undefined) {
    return undefined;
  }

  const defaultRelevantForms = forms.filter((form) => (
    shouldDefaultToForm8606TraditionalDistribution(form)
    || shouldDefaultToForm8606TraditionalReturnedContributionByDueDate(form)
    || shouldDefaultToForm8606TraditionalReturnedExcessContribution(form)
    || d(form.rothConversionAmount).greaterThan(0)
    || shouldDefaultToForm8606RothDistribution(form)
    || shouldDefaultToForm8606RothReturnedContributionByDueDate(form)
    || shouldDefaultToForm8606RothReturnedExcessContribution(form)
  ));

  if (defaultRelevantForms.length === 0) {
    return undefined;
  }

  const taggedOwners = defaultRelevantForms
    .map((form) => form.accountHolder)
    .filter((owner): owner is NonNullable<Form1099R["accountHolder"]> => owner !== undefined);
  const hasTaggedOwners = taggedOwners.length > 0;
  const hasUntaggedOwners = taggedOwners.length !== defaultRelevantForms.length;

  if (new Set(taggedOwners).size > 1) {
    return "Suppressed because separate spouse-specific Form 8606 defaults would mix primary and spouse IRA activity";
  }

  if (hasTaggedOwners && hasUntaggedOwners) {
    return "Suppressed because separate spouse-specific Form 8606 defaults would mix owner-tagged and untagged IRA activity";
  }

  return undefined;
}

function allocateProportionalTraditionalIraShare(
  amount: Decimal,
  subsetBase: Decimal,
  totalBase: Decimal
): Decimal {
  if (amount.isZero() || subsetBase.isZero() || totalBase.isZero()) {
    return new Decimal(0);
  }

  return Decimal.min(
    amount,
    Decimal.max(
      new Decimal(0),
      amount.times(subsetBase.dividedBy(totalBase))
    )
  );
}

function allocateProportionalRothIraShare(
  amount: Decimal,
  subsetBase: Decimal,
  totalBase: Decimal
): Decimal {
  if (amount.isZero() || subsetBase.isZero() || totalBase.isZero()) {
    return new Decimal(0);
  }

  return Decimal.min(
    amount,
    Decimal.max(
      new Decimal(0),
      amount.times(subsetBase.dividedBy(totalBase))
    )
  );
}

function resolveTraditionalIraDistributionAmountForForm8606Default(form: Form1099R): Decimal {
  return Decimal.max(
    new Decimal(0),
    d(form.grossDistribution).minus(
      Decimal.min(
        d(form.grossDistribution),
        Decimal.max(new Decimal(0), d(form.rothConversionAmount))
      )
    )
  );
}

function shouldDefaultToForm8606TraditionalDistribution(form: Form1099R): boolean {
  if (!isIraForm1099RDistribution(form) || isPriorYearTaxableDistribution(form)) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return !upperCode.includes("J")
    && !upperCode.includes("N")
    && !upperCode.includes("Q")
    && !upperCode.includes("R")
    && !upperCode.includes("T");
}

function deriveDefaultForm8606TraditionalReturnedContributionsByDueDate(forms: Form1099R[] = []): Decimal {
  return sum(
    ...forms
      .filter(shouldDefaultToForm8606TraditionalReturnedContributionByDueDate)
      .map((form) => d(form.grossDistribution))
  );
}

function deriveDefaultForm8606TraditionalReturnedExcessContributions(forms: Form1099R[] = []): Decimal {
  return sum(
    ...forms
      .filter(shouldDefaultToForm8606TraditionalReturnedExcessContribution)
      .map((form) => d(form.grossDistribution))
  );
}

function deriveDefaultForm8606RothDistributions(forms: Form1099R[] = []): Decimal {
  return sum(
    ...forms
      .filter(shouldDefaultToForm8606RothDistribution)
      .map((form) => d(form.grossDistribution))
  );
}

function deriveDefaultForm8606QualifiedRothDistributionsExcludedFromLine19(forms: Form1099R[] = []): Decimal {
  return sum(
    ...forms
      .filter((form) => shouldDefaultToForm8606RothDistribution(form))
      .map(resolveQualifiedRothDistributionAmount)
  );
}

function deriveDefaultForm8606RothRolledOverDistributions(forms: Form1099R[] = []): Decimal {
  return sum(
    ...forms
      .filter((form) => shouldDefaultToForm8606RothDistribution(form))
      .map(resolveValidatedRothIraRolloverAmountForForm8606Default)
  );
}

function deriveDefaultForm8606RothReturnedContributionsByDueDate(forms: Form1099R[] = []): Decimal {
  return sum(
    ...forms
      .filter(shouldDefaultToForm8606RothReturnedContributionByDueDate)
      .map((form) => d(form.grossDistribution))
  );
}

function deriveDefaultForm8606RothReturnedExcessContributions(forms: Form1099R[] = []): Decimal {
  return sum(
    ...forms
      .filter(shouldDefaultToForm8606RothReturnedExcessContribution)
      .map((form) => d(form.grossDistribution))
  );
}

function deriveDefaultForm8606TraditionalQualifiedHsaFundingDistributions(
  form8889: TaxYearInput["form8889"] | undefined,
  form8889ByOwner: TaxYearInput["form8889ByOwner"] | undefined
): Decimal {
  if (deriveForm8606QualifiedHsaFundingSuppressionReason(form8889, form8889ByOwner) !== undefined) {
    return new Decimal(0);
  }

  return sum(
    ...[
      form8889,
      form8889ByOwner?.primary,
      form8889ByOwner?.spouse,
    ]
      .filter((candidate): candidate is NonNullable<typeof form8889> => candidate !== undefined)
      .filter((candidate) => candidate.qualifiedFundingDistributionSource === "traditional_ira")
      .map((candidate) => Decimal.max(new Decimal(0), d(candidate.qualifiedFundingDistribution)))
  );
}

function deriveDefaultForm8606RothQualifiedHsaFundingDistributions(
  form8889: TaxYearInput["form8889"] | undefined,
  form8889ByOwner: TaxYearInput["form8889ByOwner"] | undefined
): Decimal {
  if (deriveForm8606QualifiedHsaFundingSuppressionReason(form8889, form8889ByOwner) !== undefined) {
    return new Decimal(0);
  }

  return sum(
    ...[
      form8889,
      form8889ByOwner?.primary,
      form8889ByOwner?.spouse,
    ]
      .filter((candidate): candidate is NonNullable<typeof form8889> => candidate !== undefined)
      .filter((candidate) => candidate.qualifiedFundingDistributionSource === "roth_ira")
      .map((candidate) => Decimal.max(new Decimal(0), d(candidate.qualifiedFundingDistribution)))
  );
}

function deriveForm8606QualifiedHsaFundingSuppressionReason(
  form8889: TaxYearInput["form8889"] | undefined,
  form8889ByOwner: TaxYearInput["form8889ByOwner"] | undefined
): string | undefined {
  const mainFormQualifiedFundingDistribution = hasQualifiedFundingDistribution(form8889);
  const ownerSpecificQualifiedFundingStatements = [
    form8889ByOwner?.primary,
    form8889ByOwner?.spouse,
  ].filter(hasQualifiedFundingDistribution);

  if (
    mainFormQualifiedFundingDistribution
    && ownerSpecificQualifiedFundingStatements.length > 0
  ) {
    return "Suppressed because a main Form 8889 qualified funding distribution and an owner-specific Form 8889 statement both exist, and one Form 8606 cannot safely infer whether any qualified funding distribution belongs on that spouse's separate Form 8606 or another spouse-specific form";
  }

  if (
    form8889ByOwner?.primary !== undefined
    && form8889ByOwner.spouse !== undefined
    && ownerSpecificQualifiedFundingStatements.length > 0
  ) {
    return "Suppressed because owner-specific Form 8889 inputs exist for both spouses and one Form 8606 cannot safely infer whether any qualified funding distribution belongs on that spouse's separate Form 8606 or the other spouse's separate form";
  }

  return undefined;
}

function hasQualifiedFundingDistribution(
  form8889:
    | TaxYearInput["form8889"]
    | NonNullable<TaxYearInput["form8889ByOwner"]>["primary"]
    | NonNullable<TaxYearInput["form8889ByOwner"]>["spouse"]
    | undefined
): boolean {
  return form8889 !== undefined && d(form8889.qualifiedFundingDistribution).greaterThan(0);
}

function shouldDefaultToForm8606RothDistribution(form: Form1099R): boolean {
  if (
    !isRothIraDistributionForForm8606(form)
    || isPriorYearTaxableDistribution(form)
  ) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  if (upperCode.includes("N") || upperCode.includes("Q") || upperCode.includes("R")) {
    return false;
  }

  if (upperCode.includes("T") && form.rothContributionOrConversionMadeBefore2021) {
    return false;
  }

  return upperCode.includes("J") || upperCode.includes("T");
}

function shouldDefaultToForm8606TraditionalReturnedContributionByDueDate(form: Form1099R): boolean {
  return isIraForm1099RDistribution(form)
    && isReturnedContributionByDueDate(form)
    && !isRothIraDistributionForForm8606(form);
}

function shouldDefaultToForm8606TraditionalReturnedExcessContribution(form: Form1099R): boolean {
  if (
    !isIraForm1099RDistribution(form)
    || isPriorYearTaxableDistribution(form)
    || !form.excessContributionReturnedWithoutEarnings
    || isRothIraDistributionForForm8606(form)
  ) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return upperCode === "" || upperCode.includes("1") || upperCode.includes("7") || upperCode.includes("S");
}

function shouldDefaultToForm8606RothReturnedContributionByDueDate(form: Form1099R): boolean {
  return isRothIraDistributionForForm8606(form)
    && isReturnedContributionByDueDate(form);
}

function shouldDefaultToForm8606RothReturnedExcessContribution(form: Form1099R): boolean {
  return isRothIraDistributionForForm8606(form)
    && !isPriorYearTaxableDistribution(form)
    && form.excessContributionReturnedWithoutEarnings;
}

function isRothIraDistributionForForm8606(form: Form1099R): boolean {
  if (!isIraForm1099RDistribution(form)) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return upperCode.includes("J")
    || upperCode.includes("N")
    || upperCode.includes("Q")
    || upperCode.includes("R")
    || upperCode.includes("T");
}

function resolveValidatedRothIraRolloverAmountForForm8606Default(form: Form1099R): Decimal {
  if (resolveQualifiedRothDistributionAmount(form).greaterThan(0)) {
    return new Decimal(0);
  }

  return Decimal.min(
    Decimal.max(new Decimal(0), d(form.rothIraRolledOverAmount)),
    d(form.grossDistribution)
  );
}

function deriveForm5329HsaDefaults(
  form8889Results: Form8889Result[]
): {
  contributionRoom: Decimal;
  distributions: Decimal;
  currentYearExcess: Decimal;
  supportedReturnedExcessContributionsByDueDate: Decimal;
} {
  let contributionRoom = new Decimal(0);
  let distributions = new Decimal(0);
  let currentYearExcess = new Decimal(0);
  let supportedReturnedExcessContributionsByDueDate = new Decimal(0);

  for (const result of form8889Results) {
    // Room per owner = max(0, limit - total contributions)
    // = max(0, Line 8 - Line 2 - Line 11)
    contributionRoom = contributionRoom.plus(
      Decimal.max(new Decimal(0), result.line8.minus(result.line2).minus(result.line11))
    );

    // Distributions per owner = Line 16 (taxable HSA distributions)
    distributions = distributions.plus(result.line16);

    // Excess per owner = max(0, total contributions - limit)
    // = max(0, Line 2 + Line 11 - Line 8)
    const rawOwnerExcess = Decimal.max(new Decimal(0), result.line2.plus(result.line11).minus(result.line8));
    currentYearExcess = currentYearExcess.plus(rawOwnerExcess);
    supportedReturnedExcessContributionsByDueDate = supportedReturnedExcessContributionsByDueDate.plus(
      Decimal.min(rawOwnerExcess, result.supportedReturnedExcessContributionPrincipal)
    );
  }

  return {
    contributionRoom,
    distributions,
    currentYearExcess,
    supportedReturnedExcessContributionsByDueDate,
  };
}

function parseForm5329ReviewDate(value: string): Date | undefined {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : undefined;
}

/** Bind one documented first-home purchase to its actual taxable IRA distribution. */
function resolveForm5329FirstHomeSource(input: TaxYearInput, iraTaxable: Decimal) {
  if (input.form5329FirstHomeSource === undefined) return undefined;
  const source = Form5329FirstHomeSourceSchema.parse(input.form5329FirstHomeSource);
  const { taxpayer } = input;
  if (taxpayer.taxYear !== source.sourceTaxYear || taxpayer.filingStatus === "married_filing_jointly") {
    throw new Error("Form 5329 first-home source requires a matching tax year and a nonjoint return");
  }
  if (input.form5329 || input.form8606 || input.form8606ByOwner || input.iraBasisSources) {
    throw new Error("Form 5329 first-home source requires a separate Part I reconciliation with other retirement worksheets");
  }
  if (input.form1099R?.length !== 1) throw new Error("Form 5329 first-home source requires one Form 1099-R");
  const [form] = input.form1099R;
  const taxableDistribution = d(form.grossDistribution);
  if (!form.payer.trim() || form.accountHolder !== source.owner || form.accountReference !== source.accountReference
    || form.taxYear !== source.sourceTaxYear || form.distributionDate !== source.distributionReceivedDate
    || !source.distributionReceivedDate.startsWith(`${source.sourceTaxYear}-`)) {
    throw new Error("Form 5329 first-home source must match the actual IRA payer statement, owner, account, year and distribution date");
  }
  if (form.iraSepSimple !== true || form.distributionCode?.trim() !== "1" || form.eligibleGovernmental457bPlan
    || form.trumpAccount === true || !d(form.excessContributionEarnings).isZero()
    || form.returnedContributionByDueDate || form.excessContributionReturnedWithoutEarnings
    || !d(form.rothConversionAmount).isZero() || form.iraBasisConfirmedZero !== true || !d(form.employeeContributions).isZero()
    || form.taxableAmountNotDetermined !== false || !taxableDistribution.gt(0)
    || !taxableDistribution.eq(d(form.taxableAmount)) || !taxableDistribution.eq(iraTaxable)) {
    throw new Error("Form 5329 first-home source requires a fully taxable traditional IRA Code 1 distribution with confirmed zero basis");
  }
  const birthDate = parseForm5329ReviewDate(taxpayer.primary.dateOfBirth);
  const receiptDate = new Date(`${source.distributionReceivedDate}T00:00:00Z`);
  if (!birthDate || receiptDate < birthDate || !isBeforeAge59AndHalfDate(birthDate, receiptDate)) {
    throw new Error("Form 5329 first-home source requires an actual birth date and an owner under age 59 1/2 on receipt");
  }
  const deadline = new Date(receiptDate);
  deadline.setUTCDate(deadline.getUTCDate() + 120);
  const { date, amount } = source.qualifiedPayment;
  if (date < source.distributionReceivedDate || date < source.bindingContractDate || date > deadline.toISOString().slice(0, 10)) {
    throw new Error("Form 5329 first-home source requires a payment on or after receipt and contract, through day 120 after receipt");
  }
  if (d(amount).gt(taxableDistribution)) throw new Error("Form 5329 first-home payment cannot exceed the matched IRA distribution");
  return { source, taxableDistribution };
}

/** Identify the owner of a fully source-derived joint Part I for 2025 review. */
export function findJointForm5329ReviewPartIOwner(
  input: TaxYearInput,
  aggregate: Form5329Result | undefined,
): "primary" | "spouse" | undefined {
  const { taxpayer } = input;
  if (taxpayer.taxYear !== 2025 || taxpayer.filingStatus !== "married_filing_jointly" || !taxpayer.spouse
    || input.form5329 !== undefined || !aggregate || aggregate.line2ExceptionNumber !== "20"
    || !aggregate.line1.gt(0) || !aggregate.line1.eq(aggregate.line2)) {
    return undefined;
  }

  const statements = (input.form1099R ?? []).filter(form => form.taxYear === taxpayer.taxYear
    && form.distributionCode?.trim() === "1" && form.iraSepSimple === false && !form.eligibleGovernmental457bPlan
    && form.taxableAmountNotDetermined === false && d(form.grossDistribution).gt(0) && d(form.taxableAmount).gt(0)
    && form.terminalIllnessExceptionApplies);
  const owner = statements[0]?.accountHolder;
  if (!owner || statements.some(form => form.accountHolder !== owner)) return undefined;

  const birthDate = parseForm5329ReviewDate((owner === "spouse" ? taxpayer.spouse : taxpayer.primary).dateOfBirth);
  if (!birthDate || statements.some(form => {
    // Without a source date, age must be conclusive for the entire tax year.
    const sourceDate = form.distributionDate === undefined ? `${taxpayer.taxYear}-12-31` : form.distributionDate;
    const date = parseForm5329ReviewDate(sourceDate);
    return !date || date.getUTCFullYear() !== taxpayer.taxYear || date < birthDate
      || !isBeforeAge59AndHalfDate(birthDate, date);
  })) return undefined;

  const normalized = buildForm5329Input(undefined, taxpayer, statements);
  if (!normalized) return undefined;
  const ownPart = calculateForm5329(normalized);
  return ownPart.line2ExceptionNumber === aggregate.line2ExceptionNumber
    && (["line1", "line2", "line3", "line4"] as const).every(line => ownPart[line].eq(aggregate[line]))
    ? owner : undefined;
}

function buildForm5329Input(
  input: TaxYearInput["form5329"] | undefined,
  taxpayer: TaxYearInput["taxpayer"],
  forms: Form1099R[] = [],
  form8606?: Form8606Result,
  supportedMedicalExpenseExceptionAmount: Decimal = new Decimal(0),
  form8889Results: Form8889Result[] = [],
  firstHome?: ReturnType<typeof resolveForm5329FirstHomeSource>,
  educationException?: ReturnType<typeof resolveForm5329EducationSource>,
): Form5329Input | undefined {
  const defaults = deriveDefaultForm5329Amounts(
    forms,
    taxpayer,
    form8606,
    supportedMedicalExpenseExceptionAmount
  );
  if (firstHome && (!defaults.earlyDistributionsIncludedInIncome.eq(firstHome.taxableDistribution)
    || defaults.distributionsNotSubjectToAdditionalTax.gt(0))) {
    throw new Error("Form 5329 first-home source requires reconciliation of the taxable amount and any competing Part I exception");
  }
  if (educationException && !defaults.earlyDistributionsIncludedInIncome.eq(educationException.taxableDistribution)) {
    throw new Error("Form 5329 education source must reconcile with the taxable early distribution.");
  }
  const hsaDefaults = form8889Results.length > 0
    ? deriveForm5329HsaDefaults(form8889Results)
    : {
      contributionRoom: new Decimal(0),
      distributions: new Decimal(0),
      currentYearExcess: new Decimal(0),
      supportedReturnedExcessContributionsByDueDate: new Decimal(0),
    };
  const suppressAmbiguousMfJAggregate9100Relief =
    input?.hsaCurrentYearExcessContributions === undefined
    && taxpayer.filingStatus === "married_filing_jointly"
    && taxpayer.spouse !== undefined
    && form8889Results.length > 1;
  const defaultDistributionsNotSubjectToAdditionalTax = Decimal.max(
    new Decimal(0),
    defaults.distributionsNotSubjectToAdditionalTax
      .minus(
        input?.medicalExpenseExceptionAmount === undefined
          ? new Decimal(0)
          : defaults.supportedMedicalExpenseExceptionAmount
      )
      .minus(
        input?.deathDistributionExceptionAmount === undefined
          ? new Decimal(0)
          : defaults.supportedDeathDistributionAmount
      )
      .minus(
        input?.terminalIllnessExceptionAmount === undefined
          ? new Decimal(0)
          : defaults.supportedTerminalIllnessDistributionAmount
      )
  );
  const normalized: Form5329Input = {
    earlyDistributionsIncludedInIncome:
      input?.earlyDistributionsIncludedInIncome ?? defaults.earlyDistributionsIncludedInIncome.toString(),
    rothConversionRecaptureAmount:
      input?.rothConversionRecaptureAmount ?? "0",
    // The tuition source has no manual Line 2 amount. Automatic medical is supplied below.
    distributionsNotSubjectToAdditionalTax:
      educationException ? "0" : input?.distributionsNotSubjectToAdditionalTax ?? defaultDistributionsNotSubjectToAdditionalTax.toString(),
    distributionExceptionNumber: input?.distributionExceptionNumber,
    substantiallyEqualPeriodicPaymentsExceptionAmount:
      input?.substantiallyEqualPeriodicPaymentsExceptionAmount ?? "0",
    deathDistributionExceptionAmount:
      input?.deathDistributionExceptionAmount ?? "0",
    qualifiedDomesticRelationsOrderDistributionAmount:
      input?.qualifiedDomesticRelationsOrderDistributionAmount ?? "0",
    medicalExpenseExceptionAmount:
      input?.medicalExpenseExceptionAmount ?? "0",
    unemployedHealthInsurancePremiumExceptionAmount:
      input?.unemployedHealthInsurancePremiumExceptionAmount ?? "0",
    qualifiedHigherEducationExpenseExceptionAmount:
      educationException?.exceptionAmount.toFixed() ?? input?.qualifiedHigherEducationExpenseExceptionAmount ?? "0",
    qualifiedFirstTimeHomebuyerDistributionAmount:
      firstHome?.source.qualifiedPayment.amount ?? input?.qualifiedFirstTimeHomebuyerDistributionAmount ?? "0",
    priorQualifiedFirstTimeHomebuyerDistributions:
      firstHome?.source.priorQualifiedFirstTimeHomebuyerDistributions ?? input?.priorQualifiedFirstTimeHomebuyerDistributions ?? "0",
    irsLevyDistributionExceptionAmount:
      input?.irsLevyDistributionExceptionAmount ?? "0",
    qualifiedReservistDistributionExceptionAmount:
      input?.qualifiedReservistDistributionExceptionAmount ?? "0",
    eligibleGovernmental457bDistributionExceptionAmount:
      input?.eligibleGovernmental457bDistributionExceptionAmount ?? "0",
    pre1986EmployerPlanDistributionExceptionAmount:
      input?.pre1986EmployerPlanDistributionExceptionAmount ?? "0",
    section404kDividendDistributionExceptionAmount:
      input?.section404kDividendDistributionExceptionAmount ?? "0",
    section72qAnnuityExceptionAmount:
      input?.section72qAnnuityExceptionAmount ?? "0",
    federalPhasedRetirementAnnuityExceptionAmount:
      input?.federalPhasedRetirementAnnuityExceptionAmount ?? "0",
    permissibleEacaWithdrawalExceptionAmount:
      input?.permissibleEacaWithdrawalExceptionAmount ?? "0",
    qualifiedBirthOrAdoptionExceptionAmount:
      input?.qualifiedBirthOrAdoptionExceptionAmount ?? "0",
    terminalIllnessExceptionAmount:
      input?.terminalIllnessExceptionAmount ?? "0",
    returnedContributionByDueDateTaxableEarningsExceptionAmount:
      input?.returnedContributionByDueDateTaxableEarningsExceptionAmount ?? "0",
    domesticAbuseExceptionAmount:
      input?.domesticAbuseExceptionAmount ?? "0",
    emergencyPersonalExpenseExceptionAmount:
      input?.emergencyPersonalExpenseExceptionAmount ?? "0",
    supportedMedicalExpenseExceptionAmount:
      input?.supportedMedicalExpenseExceptionAmount
      ?? (input?.medicalExpenseExceptionAmount === undefined
        ? defaults.supportedMedicalExpenseExceptionAmount.toString()
        : "0"),
    supportedDeathDistributionAmount:
      input?.deathDistributionExceptionAmount === undefined
        ? defaults.supportedDeathDistributionAmount.toString()
        : "0",
    supportedTerminalIllnessDistributionAmount:
      input?.terminalIllnessExceptionAmount === undefined
        ? defaults.supportedTerminalIllnessDistributionAmount.toString()
        : "0",
    simpleIRADistributionsWithinFirstTwoYears:
      input?.simpleIRADistributionsWithinFirstTwoYears ?? defaults.simpleIRADistributionsWithinFirstTwoYears.toString(),
    supportedSeparationFromServiceAfterAge55Amount:
      defaults.supportedSeparationFromServiceAfterAge55Amount.toString(),
    supportedDisabilityDistributionAmount:
      defaults.supportedDisabilityDistributionAmount.toString(),
    supportedQualifiedDomesticRelationsOrderDistributionAmount:
      defaults.supportedQualifiedDomesticRelationsOrderDistributionAmount.toString(),
    supportedIncorrectEarlyDistributionAge59AndHalfAmount:
      defaults.supportedIncorrectEarlyDistributionAge59AndHalfAmount.toString(),
    supportedQualifiedDisasterRecoveryDistributionsIncludedInIncome:
      defaults.supportedQualifiedDisasterRecoveryDistributionsIncludedInIncome.toString(),
    supportedEligibleGovernmental457bDistributionsExcludedFromLine1:
      defaults.supportedEligibleGovernmental457bDistributionsExcludedFromLine1.toString(),
    supportedReturnedContributionByDueDateTaxableEarnings:
      defaults.supportedReturnedContributionByDueDateTaxableEarnings.toString(),
    supportedQualifiedFirstTimeHomebuyerDistribution:
      defaults.supportedQualifiedFirstTimeHomebuyerDistribution.toString(),
    supportedRepaymentEligibleTraditionalDistributionTaxableShare:
      defaults.supportedRepaymentEligibleTraditionalDistributionTaxableShare.toString(),
    supportedRepaymentEligibleTraditionalDistributionExceptionNumber:
      defaults.supportedRepaymentEligibleTraditionalDistributionExceptionNumber,
    supportedRepaymentEligibleRothDistributionTaxableShare:
      defaults.supportedRepaymentEligibleRothDistributionTaxableShare.toString(),
    supportedRepaymentEligibleRothDistributionExceptionNumber:
      defaults.supportedRepaymentEligibleRothDistributionExceptionNumber,

    // Part II: pass through education account distribution inputs
    educationAccountDistributionsIncludedInIncome: input?.educationAccountDistributionsIncludedInIncome ?? "0",
    educationAccountDistributionsExcepted: input?.educationAccountDistributionsExcepted ?? "0",

    // Part III: pass through excess contribution inputs
    traditionalIRAPriorYearExcessContributions: input?.traditionalIRAPriorYearExcessContributions ?? "0",
    traditionalIRAContributionRoom: input?.traditionalIRAContributionRoom ?? "0",
    traditionalIRADistributionsIncludedInIncome: input?.traditionalIRADistributionsIncludedInIncome ?? "0",
    traditionalIRAPriorYearExcessReturned: input?.traditionalIRAPriorYearExcessReturned ?? "0",
    traditionalIRACurrentYearExcessContributions: input?.traditionalIRACurrentYearExcessContributions ?? "0",
    traditionalIRAValueDec31: input?.traditionalIRAValueDec31 ?? "0",

    // Part V: pass through Coverdell ESA excess contribution inputs
    coverdellESAPriorYearExcessContributions: input?.coverdellESAPriorYearExcessContributions ?? "0",
    coverdellESAContributionRoom: input?.coverdellESAContributionRoom ?? "0",
    coverdellESADistributions: input?.coverdellESADistributions ?? "0",
    coverdellESACurrentYearExcessContributions: input?.coverdellESACurrentYearExcessContributions ?? "0",
    coverdellESAValueDec31: input?.coverdellESAValueDec31 ?? "0",

    // Part VI: pass through Archer MSA excess contribution inputs
    archerMSAPriorYearExcessContributions: input?.archerMSAPriorYearExcessContributions ?? "0",
    archerMSAContributionRoom: input?.archerMSAContributionRoom ?? "0",
    archerMSADistributions: input?.archerMSADistributions ?? "0",
    archerMSACurrentYearExcessContributions: input?.archerMSACurrentYearExcessContributions ?? "0",
    archerMSAValueDec31: input?.archerMSAValueDec31 ?? "0",

    // Part VII: HSA excess contribution inputs — auto-derived from Form 8889 when available
    hsaPriorYearExcessContributions: input?.hsaPriorYearExcessContributions ?? "0",
    hsaContributionRoom: input?.hsaContributionRoom ?? hsaDefaults.contributionRoom.toString(),
    hsaDistributions: input?.hsaDistributions ?? hsaDefaults.distributions.toString(),
    hsaCurrentYearExcessContributions: input?.hsaCurrentYearExcessContributions
      ?? hsaDefaults.currentYearExcess.toString(),
    supportedHsaReturnedExcessContributionsByDueDate:
      input?.hsaCurrentYearExcessContributions === undefined
        ? input?.supportedHsaReturnedExcessContributionsByDueDate
          ?? hsaDefaults.supportedReturnedExcessContributionsByDueDate.toString()
        : "0",
    supportedHsaReturnedExcessContributionsUnder9100Relief:
      input?.hsaCurrentYearExcessContributions === undefined
        ? suppressAmbiguousMfJAggregate9100Relief
          ? "0"
          : input?.supportedHsaReturnedExcessContributionsUnder9100Relief ?? "0"
        : "0",
    supportedHsaReturnedExcessContributionEarningsUnder9100Relief:
      input?.supportedHsaReturnedExcessContributionEarningsUnder9100Relief ?? "0",
    hsaValueDec31: input?.hsaValueDec31 ?? "0",

    // Part VIII: pass through ABLE account excess contribution inputs
    ablePriorYearExcessContributions: input?.ablePriorYearExcessContributions ?? "0",
    ableReductions: input?.ableReductions ?? "0",
    ableCurrentYearExcessContributions: input?.ableCurrentYearExcessContributions ?? "0",
    ableValueDec31: input?.ableValueDec31 ?? "0",

    // Part IV: pass through Roth excess contribution inputs
    rothIRAPriorYearExcessContributions: input?.rothIRAPriorYearExcessContributions ?? "0",
    rothIRAContributionRoom: input?.rothIRAContributionRoom ?? "0",
    rothIRADistributions: input?.rothIRADistributions ?? "0",
    rothIRACurrentYearExcessContributions: input?.rothIRACurrentYearExcessContributions ?? "0",
    rothIRAValueDec31: input?.rothIRAValueDec31 ?? "0",

    // Part IX: pass through RMD excess accumulation inputs
    requiredMinimumDistribution: input?.requiredMinimumDistribution ?? "0",
    actualDistributionsForRMD: input?.actualDistributionsForRMD ?? "0",
    rmdShortfallCorrectedWithinWindow: input?.rmdShortfallCorrectedWithinWindow ?? false,
  };

  const defaultLine1Base = Decimal.max(
    new Decimal(0),
    defaults.earlyDistributionsIncludedInIncome.minus(
      defaults.supportedQualifiedDisasterRecoveryDistributionsIncludedInIncome
    )
      .minus(defaults.supportedEligibleGovernmental457bDistributionsExcludedFromLine1)
  );

  return (
    input !== undefined
    || defaultLine1Base.greaterThan(0)
    || defaults.distributionsNotSubjectToAdditionalTax.greaterThan(0)
    || defaults.simpleIRADistributionsWithinFirstTwoYears.greaterThan(0)
  )
    ? normalized
    : undefined;
}

function deriveDefaultForm5329Amounts(
  forms: Form1099R[] = [],
  taxpayer: TaxYearInput["taxpayer"],
  form8606?: Form8606Result,
  supportedMedicalExpenseExceptionAmount: Decimal = new Decimal(0)
): {
  earlyDistributionsIncludedInIncome: Decimal;
  distributionsNotSubjectToAdditionalTax: Decimal;
  simpleIRADistributionsWithinFirstTwoYears: Decimal;
  supportedMedicalExpenseExceptionAmount: Decimal;
  supportedDeathDistributionAmount: Decimal;
  supportedTerminalIllnessDistributionAmount: Decimal;
  supportedSeparationFromServiceAfterAge55Amount: Decimal;
  supportedDisabilityDistributionAmount: Decimal;
  supportedQualifiedDomesticRelationsOrderDistributionAmount: Decimal;
  supportedIncorrectEarlyDistributionAge59AndHalfAmount: Decimal;
  supportedQualifiedDisasterRecoveryDistributionsIncludedInIncome: Decimal;
  supportedEligibleGovernmental457bDistributionsExcludedFromLine1: Decimal;
  supportedReturnedContributionByDueDateTaxableEarnings: Decimal;
  supportedQualifiedFirstTimeHomebuyerDistribution: Decimal;
  supportedRepaymentEligibleTraditionalDistributionTaxableShare: Decimal;
  supportedRepaymentEligibleTraditionalDistributionExceptionNumber?: string;
  supportedRepaymentEligibleRothDistributionTaxableShare: Decimal;
  supportedRepaymentEligibleRothDistributionExceptionNumber?: string;
} {
  const returnedContributionTaxableEarnings = sum(
    ...forms.map(resolveReturnedContributionByDueDateTaxableAmountForForm5329)
  );

  const earlyRothDistributionForms = forms.filter((form) => isEarlyRothDistribution(form));
  const totalRothIraDistributions = deriveDefaultForm8606RothDistributions(forms);
  const rothEarlyDistributionGross = sum(...earlyRothDistributionForms.map((form) => d(form.grossDistribution)));
  const useForm8606ForRothEarlyDistributions =
    form8606 !== undefined
    && rothEarlyDistributionGross.greaterThan(0)
    && rothEarlyDistributionGross.eq(totalRothIraDistributions);
  const canUsePartialForm8606RothEarlyDistributionAllocation =
    form8606 !== undefined
    && totalRothIraDistributions.greaterThan(0)
    && rothEarlyDistributionGross.greaterThan(0)
    && rothEarlyDistributionGross.lessThan(totalRothIraDistributions);
  const rothEarlyDistributionsQualifyingForAge59AndHalfException = sum(
    ...earlyRothDistributionForms
      .filter((form) => qualifiesForSupportedAge59AndHalfException(form, taxpayer))
      .map((form) => d(form.grossDistribution))
  );
  const allRothEarlyDistributionsQualifyForAge59AndHalfException =
    earlyRothDistributionForms.length > 0
    && earlyRothDistributionForms.every((form) => qualifiesForSupportedAge59AndHalfException(form, taxpayer));
  const rothEarlyDistributionsIncludedInIncome = useForm8606ForRothEarlyDistributions
    ? form8606.line25c.plus(form8606.line20)
    : canUsePartialForm8606RothEarlyDistributionAllocation
      ? allocateProportionalRothIraShare(
        form8606.line25c.plus(form8606.line20),
        rothEarlyDistributionGross,
        totalRothIraDistributions
      )
    : sum(
      ...earlyRothDistributionForms
        .map(resolveTaxableAmountForForm5329)
    );
  const supportedIncorrectEarlyRothDistributionAge59AndHalfAmount = useForm8606ForRothEarlyDistributions
    ? allRothEarlyDistributionsQualifyForAge59AndHalfException
      ? rothEarlyDistributionsIncludedInIncome
      : rothEarlyDistributionsQualifyingForAge59AndHalfException.greaterThan(0)
        ? allocateProportionalRothIraShare(
          rothEarlyDistributionsIncludedInIncome,
          rothEarlyDistributionsQualifyingForAge59AndHalfException,
          totalRothIraDistributions
        )
        : new Decimal(0)
    : canUsePartialForm8606RothEarlyDistributionAllocation
      ? rothEarlyDistributionsQualifyingForAge59AndHalfException.greaterThan(0)
        ? allocateProportionalRothIraShare(
          rothEarlyDistributionsIncludedInIncome,
          rothEarlyDistributionsQualifyingForAge59AndHalfException,
          totalRothIraDistributions
        )
        : new Decimal(0)
    : sum(
      ...earlyRothDistributionForms
        .filter((form) => qualifiesForSupportedAge59AndHalfException(form, taxpayer))
        .map(resolveTaxableAmountForForm5329)
    );
  const rothExceptionAmount = supportedIncorrectEarlyRothDistributionAge59AndHalfAmount.greaterThan(0)
    ? new Decimal(0)
    : useForm8606ForRothEarlyDistributions
      ? form8606.line20
      : canUsePartialForm8606RothEarlyDistributionAllocation
        ? allocateProportionalRothIraShare(
          form8606.line20,
          rothEarlyDistributionGross,
          totalRothIraDistributions
        )
      : new Decimal(0);

  const totalTraditionalIraDistributions = deriveDefaultForm8606TraditionalDistributions(forms);
  const earlyTraditionalIraForms = forms.filter(
    isNonRothIraEarlyDistribution
  );
  const allTraditionalIraEarlyDistributionsQualifyForAge59AndHalfException =
    earlyTraditionalIraForms.length > 0
    && earlyTraditionalIraForms.every((form) => qualifiesForSupportedAge59AndHalfException(form, taxpayer));
  const earlyTraditionalIraDistributions = sum(
    ...earlyTraditionalIraForms
      .map(resolveTraditionalIraDistributionAmountForForm8606Default)
  );
  const earlyTraditionalIraDistributionsQualifyingForAge59AndHalfException = sum(
    ...earlyTraditionalIraForms
      .filter((form) => qualifiesForSupportedAge59AndHalfException(form, taxpayer))
      .map(resolveTraditionalIraDistributionAmountForForm8606Default)
  );
  const disabilityTraditionalIraForms = forms.filter(isSupportedTraditionalIraDisabilityDistribution);
  const disabilityTraditionalIraDistributions = sum(
    ...disabilityTraditionalIraForms.map(resolveTraditionalIraDistributionAmountForForm8606Default)
  );
  const useForm8606ForTraditionalEarlyDistributions =
    form8606 !== undefined
    && earlyTraditionalIraDistributions.greaterThan(0)
    && earlyTraditionalIraDistributions.eq(totalTraditionalIraDistributions);
  const canUsePartialForm8606TraditionalEarlyDistributionLine1Allocation =
    form8606 !== undefined
    && totalTraditionalIraDistributions.greaterThan(0)
    && earlyTraditionalIraDistributions.greaterThan(0)
    && earlyTraditionalIraDistributions.lessThan(totalTraditionalIraDistributions);
  const canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions =
    canUsePartialForm8606TraditionalEarlyDistributionLine1Allocation
    && form8606 !== undefined;
  const nonRothIraEarlyDistributions = useForm8606ForTraditionalEarlyDistributions
    ? form8606.line15c.plus(form8606.line15b)
    : canUsePartialForm8606TraditionalEarlyDistributionLine1Allocation && form8606
      ? allocateProportionalTraditionalIraShare(
        form8606.line15a,
        earlyTraditionalIraDistributions,
        totalTraditionalIraDistributions
      )
    : sum(
      ...earlyTraditionalIraForms
        .map(resolveTaxableAmountForForm5329)
    );
  const supportedIncorrectTraditionalIraDistributionAge59AndHalfAmount = useForm8606ForTraditionalEarlyDistributions
    ? allTraditionalIraEarlyDistributionsQualifyForAge59AndHalfException
      ? form8606.line15c
      : earlyTraditionalIraDistributionsQualifyingForAge59AndHalfException.greaterThan(0)
        ? allocateProportionalTraditionalIraShare(
          form8606.line15c,
          earlyTraditionalIraDistributionsQualifyingForAge59AndHalfException,
          totalTraditionalIraDistributions
        )
        : new Decimal(0)
    : canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions
      ? allocateProportionalTraditionalIraShare(
        form8606.line15a,
        earlyTraditionalIraDistributionsQualifyingForAge59AndHalfException,
        totalTraditionalIraDistributions
      )
    : sum(
      ...earlyTraditionalIraForms
      .filter((form) => qualifiesForSupportedAge59AndHalfException(form, taxpayer))
      .map(resolveTaxableAmountForForm5329)
    );
  const supportedTraditionalIraDisabilityDistributionAmount =
    form8606 !== undefined
    && disabilityTraditionalIraDistributions.greaterThan(0)
    && disabilityTraditionalIraDistributions.eq(totalTraditionalIraDistributions)
      ? form8606.line15c.plus(form8606.line15b)
      : canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions
        ? allocateProportionalTraditionalIraShare(
          form8606.line15a,
          disabilityTraditionalIraDistributions,
          totalTraditionalIraDistributions
        )
        : sum(
          ...disabilityTraditionalIraForms.map(resolveTaxableAmountForForm5329)
        );
  const iraProhibitedTransactionEarlyDistributions = sum(
    ...forms
      .filter((form) => isIraProhibitedTransactionEarlyDistribution(form, taxpayer))
      .map(resolveTaxableAmountForForm5329)
  );
  const nonIraEarlyDistributionForms = forms.filter(
    (form) => !isIraForm1099RDistribution(form) && isStandardEarlyDistribution(form)
  );
  const nonIraEarlyDistributions = sum(
    ...nonIraEarlyDistributionForms
      .map(resolveTaxableAmountForForm5329)
  );
  const supportedIncorrectNonIraDistributionAge59AndHalfAmount = sum(
    ...nonIraEarlyDistributionForms
      .filter((form) => qualifiesForSupportedAge59AndHalfException(form, taxpayer))
      .map((form) =>
        Decimal.max(
          new Decimal(0),
          resolveTaxableAmountForForm5329(form).minus(
            resolveEligibleGovernmental457bDistributionExcludedFromForm5329(form)
          )
        )
      )
  );
  const supportedSeparationFromServiceAfterAge55Amount = sum(
    ...nonIraEarlyDistributionForms
      .filter((form) =>
        qualifiesForSupportedSeparationFromServiceException(form)
        && !qualifiesForSupportedAge59AndHalfException(form, taxpayer)
      )
      .map((form) =>
        Decimal.max(
          new Decimal(0),
          resolveTaxableAmountForForm5329(form).minus(
            resolveEligibleGovernmental457bDistributionExcludedFromForm5329(form)
          )
        )
      )
  );
  const supportedQualifiedDomesticRelationsOrderDistributionAmount = sum(
    ...nonIraEarlyDistributionForms
      .filter((form) =>
        qualifiesForSupportedQualifiedDomesticRelationsOrderException(form)
        && !qualifiesForSupportedAge59AndHalfException(form, taxpayer)
      )
      .map((form) =>
        Decimal.max(
          new Decimal(0),
          resolveTaxableAmountForForm5329(form).minus(
            resolveEligibleGovernmental457bDistributionExcludedFromForm5329(form)
          )
        )
      )
  );
  const supportedNonIraDisabilityDistributionLine1Amount = sum(
    ...forms
      .filter(isSupportedNonIraDisabilityDistribution)
      .map(resolveTaxableAmountForForm5329)
  );
  const supportedNonIraDisabilityDistributionAmount = sum(
    ...forms
      .filter(isSupportedNonIraDisabilityDistribution)
      .map(resolveSupportedAutomaticDistributionAmountForForm5329)
  );
  const supportedDeathDistributionLine1Amount = sum(
    ...forms
      .filter(isSupportedDeathDistribution)
      .map(resolveTaxableAmountForForm5329)
  );
  const supportedDeathDistributionAmount = sum(
    ...forms
      .filter(isSupportedDeathDistribution)
      .map(resolveSupportedAutomaticDistributionAmountForForm5329)
  );
  const supportedTerminalIllnessDistributionAmount = sum(
    ...nonIraEarlyDistributionForms
      .filter((form) =>
        qualifiesForSupportedTerminalIllnessException(form)
        && !qualifiesForSupportedAge59AndHalfException(form, taxpayer)
        && !qualifiesForSupportedSeparationFromServiceException(form)
        && !qualifiesForSupportedQualifiedDomesticRelationsOrderException(form)
      )
      .map((form) =>
        Decimal.max(
          new Decimal(0),
          resolveTaxableAmountForForm5329(form).minus(
            resolveEligibleGovernmental457bDistributionExcludedFromForm5329(form)
          )
        )
      )
  );
  const supportedEligibleGovernmental457bCode2DistributionsIncludedInIncome = sum(
    ...forms
      .filter(isEligibleGovernmental457bCode2Distribution)
      .map(resolveTaxableAmountForForm5329)
  );
  const supportedEligibleGovernmental457bDistributionsExcludedFromLine1 = sum(
    ...forms
      .filter(isEligibleGovernmental457bEarlyDistribution)
      .map(resolveEligibleGovernmental457bDistributionExcludedFromForm5329)
  );
  const partialTraditionalIraRepaymentEligibleDistributions = canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions
    ? Decimal.min(form8606.repaymentEligibleDistributions, earlyTraditionalIraDistributions)
    : new Decimal(0);
  const partialTraditionalIraRepaymentEligibleTaxableShare = canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions
    ? allocateProportionalTraditionalIraShare(
      form8606.line15cRepaymentEligibleTaxableShare,
      partialTraditionalIraRepaymentEligibleDistributions,
      form8606.repaymentEligibleDistributions
    )
    : new Decimal(0);
  const partialTraditionalIraRepaymentReduction = canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions
    ? allocateProportionalTraditionalIraShare(
      form8606.line15cRepaymentReduction,
      partialTraditionalIraRepaymentEligibleTaxableShare,
      form8606.line15cRepaymentEligibleTaxableShare
    )
    : new Decimal(0);
  const partialRothIraRepaymentEligibleDistributions = canUsePartialForm8606RothEarlyDistributionAllocation
    ? allocateProportionalRothIraShare(
      form8606.rothRepaymentEligibleDistributions,
      rothEarlyDistributionGross,
      totalRothIraDistributions
    )
    : new Decimal(0);
  const partialRothIraRepaymentEligibleTaxableShare = canUsePartialForm8606RothEarlyDistributionAllocation
    ? allocateProportionalRothIraShare(
      form8606.line25cRepaymentEligibleTaxableShare,
      partialRothIraRepaymentEligibleDistributions,
      form8606.rothRepaymentEligibleDistributions
    )
    : new Decimal(0);
  const partialRothIraRepaymentReduction = canUsePartialForm8606RothEarlyDistributionAllocation
    ? allocateProportionalRothIraShare(
      form8606.line25cRepaymentReduction,
      partialRothIraRepaymentEligibleTaxableShare,
      form8606.line25cRepaymentEligibleTaxableShare
    )
    : new Decimal(0);

  const simpleNonRothIraEarlyDistributions = sum(
    ...earlyTraditionalIraForms
      .filter((form) => isSimpleIraFirstTwoYearDistribution(form))
      .map(resolveTraditionalIraDistributionAmountForForm8606Default)
  );
  const simpleRothIraEarlyDistributions = sum(
    ...earlyRothDistributionForms
      .filter((form) => isSimpleIraFirstTwoYearDistribution(form))
      .map((form) => d(form.grossDistribution))
  );
  const rothEarlyDistributionsSubjectToAdditionalTax = Decimal.max(
    new Decimal(0),
    rothEarlyDistributionsIncludedInIncome
      .minus(rothExceptionAmount)
      .minus(supportedIncorrectEarlyRothDistributionAge59AndHalfAmount)
  );
  const simpleIRADistributionsWithinFirstTwoYears = (
    useForm8606ForTraditionalEarlyDistributions
    && earlyTraditionalIraDistributions.greaterThan(0)
      ? nonRothIraEarlyDistributions.times(
        simpleNonRothIraEarlyDistributions.dividedBy(earlyTraditionalIraDistributions)
      )
      : canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions
        ? allocateProportionalTraditionalIraShare(
          form8606.line15a,
          simpleNonRothIraEarlyDistributions,
          totalTraditionalIraDistributions
        )
      : simpleNonRothIraEarlyDistributions
  ).plus(
    (useForm8606ForRothEarlyDistributions || canUsePartialForm8606RothEarlyDistributionAllocation)
    && rothEarlyDistributionGross.greaterThan(0)
      ? rothEarlyDistributionsSubjectToAdditionalTax.times(
        simpleRothIraEarlyDistributions.dividedBy(rothEarlyDistributionGross)
      )
      : sum(
        ...earlyRothDistributionForms
          .filter((form) => isSimpleIraFirstTwoYearDistribution(form))
          .map(resolveTaxableAmountForForm5329)
      )
  );
  const supportedQualifiedDisasterRecoveryDistributionsIncludedInIncome =
    useForm8606ForTraditionalEarlyDistributions
      ? form8606.line15b
      : canUsePartialForm8606TraditionalEarlyDistributionLine1Allocation && form8606
        ? allocateProportionalTraditionalIraShare(
          form8606.line15b,
          earlyTraditionalIraDistributions,
          totalTraditionalIraDistributions
        )
        : new Decimal(0);
  const supportedDisabilityDistributionAmount = supportedTraditionalIraDisabilityDistributionAmount
    .plus(supportedNonIraDisabilityDistributionAmount);
  const supportedIncorrectEarlyDistributionAge59AndHalfAmount =
    supportedIncorrectTraditionalIraDistributionAge59AndHalfAmount
      .plus(supportedIncorrectNonIraDistributionAge59AndHalfAmount)
      .plus(supportedIncorrectEarlyRothDistributionAge59AndHalfAmount);
  const supportedRepaymentEligibleTraditionalDistributionTaxableShare =
    useForm8606ForTraditionalEarlyDistributions
    && supportedIncorrectTraditionalIraDistributionAge59AndHalfAmount.isZero()
      ? form8606.line15cRepaymentEligibleRemainingTaxableShare
      : canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions
        && supportedIncorrectTraditionalIraDistributionAge59AndHalfAmount.isZero()
        ? Decimal.max(
          new Decimal(0),
          partialTraditionalIraRepaymentEligibleTaxableShare.minus(partialTraditionalIraRepaymentReduction)
        )
      : new Decimal(0);
  const supportedRepaymentEligibleTraditionalDistributionExceptionNumber =
    useForm8606ForTraditionalEarlyDistributions
    && supportedIncorrectTraditionalIraDistributionAge59AndHalfAmount.isZero()
    && supportedRepaymentEligibleTraditionalDistributionTaxableShare.greaterThan(0)
      ? form8606.line15cExceptionNumber
      : canUsePartialForm8606BasisAllocationForTraditionalEarlyDistributions
        && supportedIncorrectTraditionalIraDistributionAge59AndHalfAmount.isZero()
        && supportedRepaymentEligibleTraditionalDistributionTaxableShare.greaterThan(0)
        ? form8606.line15cExceptionNumber
      : undefined;
  const supportedRepaymentEligibleRothDistributionTaxableShare =
    supportedIncorrectEarlyRothDistributionAge59AndHalfAmount.greaterThan(0)
      ? new Decimal(0)
      : useForm8606ForRothEarlyDistributions
        ? form8606.line25cRepaymentEligibleRemainingTaxableShare
        : canUsePartialForm8606RothEarlyDistributionAllocation
          ? Decimal.max(
            new Decimal(0),
            partialRothIraRepaymentEligibleTaxableShare.minus(partialRothIraRepaymentReduction)
          )
          : new Decimal(0);
  const supportedRepaymentEligibleRothDistributionExceptionNumber =
    supportedRepaymentEligibleRothDistributionTaxableShare.greaterThan(0)
      ? form8606?.line25cExceptionNumber
      : undefined;

  return {
    earlyDistributionsIncludedInIncome: nonRothIraEarlyDistributions
      .plus(supportedTraditionalIraDisabilityDistributionAmount)
      .plus(supportedDeathDistributionLine1Amount)
      .plus(iraProhibitedTransactionEarlyDistributions)
      .plus(nonIraEarlyDistributions)
      .plus(supportedNonIraDisabilityDistributionLine1Amount)
      .plus(supportedEligibleGovernmental457bCode2DistributionsIncludedInIncome)
      .plus(returnedContributionTaxableEarnings)
      .plus(rothEarlyDistributionsIncludedInIncome),
    distributionsNotSubjectToAdditionalTax: supportedSeparationFromServiceAfterAge55Amount
      .plus(supportedDisabilityDistributionAmount)
      .plus(supportedDeathDistributionAmount)
      .plus(supportedTerminalIllnessDistributionAmount)
      .plus(supportedQualifiedDomesticRelationsOrderDistributionAmount)
      .plus(supportedMedicalExpenseExceptionAmount)
      .plus(supportedIncorrectEarlyDistributionAge59AndHalfAmount)
      .plus(returnedContributionTaxableEarnings)
      .plus(rothExceptionAmount)
      .plus(supportedRepaymentEligibleTraditionalDistributionTaxableShare)
      .plus(supportedRepaymentEligibleRothDistributionTaxableShare),
    simpleIRADistributionsWithinFirstTwoYears,
    supportedMedicalExpenseExceptionAmount,
    supportedDeathDistributionAmount,
    supportedTerminalIllnessDistributionAmount,
    supportedSeparationFromServiceAfterAge55Amount,
    supportedDisabilityDistributionAmount,
    supportedQualifiedDomesticRelationsOrderDistributionAmount,
    supportedIncorrectEarlyDistributionAge59AndHalfAmount,
    supportedQualifiedDisasterRecoveryDistributionsIncludedInIncome,
    supportedEligibleGovernmental457bDistributionsExcludedFromLine1,
    supportedReturnedContributionByDueDateTaxableEarnings: returnedContributionTaxableEarnings,
    supportedQualifiedFirstTimeHomebuyerDistribution: rothExceptionAmount,
    supportedRepaymentEligibleTraditionalDistributionTaxableShare,
    supportedRepaymentEligibleTraditionalDistributionExceptionNumber,
    supportedRepaymentEligibleRothDistributionTaxableShare,
    supportedRepaymentEligibleRothDistributionExceptionNumber,
  };
}

function isStandardEarlyDistribution(form: Form1099R): boolean {
  if (isPriorYearTaxableDistribution(form) || isReturnedContributionByDueDate(form) || form.excessContributionReturnedWithoutEarnings) {
    return false;
  }

  if (form.disabilityPensionBeforeMinimumRetirementAge) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return upperCode.includes("1") || upperCode.includes("S");
}

function qualifiesForSupportedSeparationFromServiceException(form: Form1099R): boolean {
  return !form.iraSepSimple
    && !form.eligibleGovernmental457bPlan
    && (
      form.separationFromServiceAfterAge55ExceptionApplies
      || form.qualifiedPublicSafetyEmployeeOrPrivateSectorFirefighterExceptionApplies
    );
}

function qualifiesForSupportedQualifiedDomesticRelationsOrderException(form: Form1099R): boolean {
  return !form.iraSepSimple
    && !form.eligibleGovernmental457bPlan
    && form.qualifiedDomesticRelationsOrderExceptionApplies;
}

function qualifiesForSupportedTerminalIllnessException(form: Form1099R): boolean {
  return !form.iraSepSimple
    && !form.eligibleGovernmental457bPlan
    && form.terminalIllnessExceptionApplies;
}

function isSupportedDisabilityDistribution(form: Form1099R): boolean {
  if (
    isPriorYearTaxableDistribution(form)
    || isReturnedContributionByDueDate(form)
    || form.excessContributionReturnedWithoutEarnings
    || form.disabilityPensionBeforeMinimumRetirementAge
  ) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return upperCode.includes("3");
}

function isSupportedDeathDistribution(form: Form1099R): boolean {
  if (
    isPriorYearTaxableDistribution(form)
    || isReturnedContributionByDueDate(form)
    || form.excessContributionReturnedWithoutEarnings
    || form.disabilityPensionBeforeMinimumRetirementAge
    // The inherited QCD reconciliation has already verified the beneficiary's age of at least 70½.
    || (form.taxYear === 2026 && form.qcdSource?.inheritedIra !== undefined)
  ) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return upperCode.includes("4");
}

function isSupportedTraditionalIraDisabilityDistribution(form: Form1099R): boolean {
  return isSupportedDisabilityDistribution(form)
    && isIraForm1099RDistribution(form)
    && !isEarlyRothDistribution(form);
}

function isSupportedNonIraDisabilityDistribution(form: Form1099R): boolean {
  return isSupportedDisabilityDistribution(form) && !isIraForm1099RDistribution(form);
}

function isNonRothIraEarlyDistribution(form: Form1099R): boolean {
  return isIraForm1099RDistribution(form)
    && isStandardEarlyDistribution(form)
    && !isEarlyRothDistribution(form);
}

function isIraProhibitedTransactionEarlyDistribution(
  form: Form1099R,
  taxpayer: TaxYearInput["taxpayer"]
): boolean {
  if (
    !isIraForm1099RDistribution(form)
    || isPriorYearTaxableDistribution(form)
    || isReturnedContributionByDueDate(form)
    || form.excessContributionReturnedWithoutEarnings
  ) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return upperCode.includes("5") && isKnownUnderAge59AndHalfOnFirstDayOfTaxYear(taxpayer, form.accountHolder);
}

function isKnownUnderAge59AndHalfOnFirstDayOfTaxYear(
  taxpayer: TaxYearInput["taxpayer"],
  accountHolder?: Form1099R["accountHolder"]
): boolean {
  const primaryUnderAge59AndHalf = isUnderAge59AndHalfOnFirstDayOfTaxYear(
    taxpayer.primary.dateOfBirth,
    taxpayer.taxYear
  );

  if (accountHolder === "primary") {
    return primaryUnderAge59AndHalf;
  }

  if (accountHolder === "spouse") {
    return taxpayer.spouse
      ? isUnderAge59AndHalfOnFirstDayOfTaxYear(taxpayer.spouse.dateOfBirth, taxpayer.taxYear)
      : false;
  }

  if (taxpayer.filingStatus !== "married_filing_jointly" || !taxpayer.spouse) {
    return primaryUnderAge59AndHalf;
  }

  const spouseUnderAge59AndHalf = isUnderAge59AndHalfOnFirstDayOfTaxYear(
    taxpayer.spouse.dateOfBirth,
    taxpayer.taxYear
  );

  return primaryUnderAge59AndHalf === spouseUnderAge59AndHalf
    ? primaryUnderAge59AndHalf
    : false;
}

function isKnownAge59AndHalfOrOlderOnFirstDayOfTaxYear(
  taxpayer: TaxYearInput["taxpayer"],
  accountHolder?: Form1099R["accountHolder"]
): boolean {
  const primaryAge59AndHalfOrOlder = !isUnderAge59AndHalfOnFirstDayOfTaxYear(
    taxpayer.primary.dateOfBirth,
    taxpayer.taxYear
  );

  if (accountHolder === "primary") {
    return primaryAge59AndHalfOrOlder;
  }

  if (accountHolder === "spouse") {
    return taxpayer.spouse
      ? !isUnderAge59AndHalfOnFirstDayOfTaxYear(taxpayer.spouse.dateOfBirth, taxpayer.taxYear)
      : false;
  }

  if (taxpayer.filingStatus !== "married_filing_jointly" || !taxpayer.spouse) {
    return primaryAge59AndHalfOrOlder;
  }

  const spouseAge59AndHalfOrOlder = !isUnderAge59AndHalfOnFirstDayOfTaxYear(
    taxpayer.spouse.dateOfBirth,
    taxpayer.taxYear
  );

  return primaryAge59AndHalfOrOlder === spouseAge59AndHalfOrOlder
    ? primaryAge59AndHalfOrOlder
    : false;
}

function isKnownAge59AndHalfOrOlderOnDate(
  taxpayer: TaxYearInput["taxpayer"],
  comparisonDate: string,
  accountHolder?: Form1099R["accountHolder"]
): boolean {
  const primaryAge59AndHalfOrOlder = !isUnderAge59AndHalfOnDate(
    taxpayer.primary.dateOfBirth,
    comparisonDate
  );

  if (accountHolder === "primary") {
    return primaryAge59AndHalfOrOlder;
  }

  if (accountHolder === "spouse") {
    return taxpayer.spouse
      ? !isUnderAge59AndHalfOnDate(taxpayer.spouse.dateOfBirth, comparisonDate)
      : false;
  }

  if (taxpayer.filingStatus !== "married_filing_jointly" || !taxpayer.spouse) {
    return primaryAge59AndHalfOrOlder;
  }

  const spouseAge59AndHalfOrOlder = !isUnderAge59AndHalfOnDate(
    taxpayer.spouse.dateOfBirth,
    comparisonDate
  );

  return primaryAge59AndHalfOrOlder === spouseAge59AndHalfOrOlder
    ? primaryAge59AndHalfOrOlder
    : false;
}

function isUnderAge59AndHalfOnFirstDayOfTaxYear(dateOfBirth: string, taxYear: number): boolean {
  const birthDate = new Date(`${dateOfBirth}T00:00:00Z`);
  const firstDayOfTaxYear = new Date(Date.UTC(taxYear, 0, 1));
  return isBeforeAge59AndHalfDate(birthDate, firstDayOfTaxYear);
}

function isUnderAge59AndHalfOnDate(dateOfBirth: string, comparisonDate: string): boolean {
  const birthDate = new Date(`${dateOfBirth}T00:00:00Z`);
  const comparison = new Date(`${comparisonDate}T00:00:00Z`);

  if (Number.isNaN(comparison.getTime())) {
    return true;
  }

  return isBeforeAge59AndHalfDate(birthDate, comparison);
}

function qualifiesForSupportedAge59AndHalfException(
  form: Form1099R,
  taxpayer: TaxYearInput["taxpayer"]
): boolean {
  if (
    isPriorYearTaxableDistribution(form)
    || isReturnedContributionByDueDate(form)
    || form.excessContributionReturnedWithoutEarnings
    || form.disabilityPensionBeforeMinimumRetirementAge
  ) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  const isIncorrectlyReportedEarlyDistribution =
    upperCode.includes("1")
    || upperCode.includes("J")
    || upperCode.includes("S");

  return isIncorrectlyReportedEarlyDistribution
    && (
      form.distributionDate
        ? isKnownAge59AndHalfOrOlderOnDate(taxpayer, form.distributionDate, form.accountHolder)
        : isKnownAge59AndHalfOrOlderOnFirstDayOfTaxYear(taxpayer, form.accountHolder)
    );
}

function isSimpleIraFirstTwoYearDistribution(form: Form1099R): boolean {
  if (!isStandardEarlyDistribution(form)) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return upperCode.includes("S");
}

function isEligibleGovernmental457bEarlyDistribution(form: Form1099R): boolean {
  return form.eligibleGovernmental457bPlan
    && !isIraForm1099RDistribution(form)
    && (
      isStandardEarlyDistribution(form)
      || isEligibleGovernmental457bCode2Distribution(form)
      || isSupportedDisabilityDistribution(form)
      || isSupportedDeathDistribution(form)
    );
}

function isEligibleGovernmental457bCode2Distribution(form: Form1099R): boolean {
  if (
    !form.eligibleGovernmental457bPlan
    || isIraForm1099RDistribution(form)
    || isPriorYearTaxableDistribution(form)
    || isReturnedContributionByDueDate(form)
    || form.excessContributionReturnedWithoutEarnings
    || form.disabilityPensionBeforeMinimumRetirementAge
  ) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  return upperCode.includes("2");
}

function isEarlyRothDistribution(form: Form1099R): boolean {
  if (
    !isIraForm1099RDistribution(form)
    || isPriorYearTaxableDistribution(form)
    || isReturnedContributionByDueDate(form)
    || form.excessContributionReturnedWithoutEarnings
  ) {
    return false;
  }

  const upperCode = form.distributionCode?.toUpperCase() ?? "";
  // Code T still needs Form 8606 when the five-year qualified-distribution
  // branch is unresolved, but it already certifies that an exception applies
  // for Form 5329 purposes.
  return upperCode.includes("J");
}

function resolveTaxableAmountForForm5329(form: Form1099R): Decimal {
  return resolveForm1099RTaxableAmount(form);
}

function resolveSupportedAutomaticDistributionAmountForForm5329(form: Form1099R): Decimal {
  const taxableAmount = resolveTaxableAmountForForm5329(form);

  if (!form.eligibleGovernmental457bPlan || isIraForm1099RDistribution(form)) {
    return taxableAmount;
  }

  return Decimal.min(
    taxableAmount,
    Decimal.max(new Decimal(0), d(form.eligibleGovernmental457bTransferredFromQualifiedPlanTaxableAmount))
  );
}

function resolveEligibleGovernmental457bDistributionExcludedFromForm5329(form: Form1099R): Decimal {
  if (!isEligibleGovernmental457bEarlyDistribution(form)) {
    return new Decimal(0);
  }

  const taxableAmount = resolveTaxableAmountForForm5329(form);
  const transferredQualifiedPlanTaxableAmount = Decimal.min(
    taxableAmount,
    Decimal.max(new Decimal(0), d(form.eligibleGovernmental457bTransferredFromQualifiedPlanTaxableAmount))
  );

  return Decimal.max(new Decimal(0), taxableAmount.minus(transferredQualifiedPlanTaxableAmount));
}

function resolveReturnedContributionByDueDateTaxableAmountForForm5329(form: Form1099R): Decimal {
  if (
    !isIraForm1099RDistribution(form)
    || !isReturnedContributionByDueDate(form)
    || form.taxableAmount === undefined
  ) {
    return new Decimal(0);
  }

  return Decimal.max(new Decimal(0), d(form.taxableAmount));
}

function isPriorYearTaxableDistribution(form: Form1099R): boolean {
  return form.distributionCode?.toUpperCase().includes("P") ?? false;
}

function isReturnedContributionByDueDate(form: Form1099R): boolean {
  return isIraForm1099RDistribution(form)
    && (
      form.returnedContributionByDueDate
      || (
        !isPriorYearTaxableDistribution(form)
        && (form.distributionCode?.toUpperCase().includes("8") ?? false)
      )
    );
}

/** Returns true if the person is age 50 or older by December 31 of the tax year. */


/**
 * Combine two per-spouse Form 8606 results into a single combined result.
 * Sums all Decimal fields and merges audit lines.
 */
function combineForm8606Results(a: Form8606Result, b: Form8606Result): Form8606Result {
  return {
    line1: a.line1.plus(b.line1),
    line2: a.line2.plus(b.line2),
    line3: a.line3.plus(b.line3),
    line4: a.line4.plus(b.line4),
    line5: a.line5.plus(b.line5),
    line6: a.line6.plus(b.line6),
    outstandingRollovers: a.outstandingRollovers.plus(b.outstandingRollovers),
    currentYearRepaymentsTreatedAsRollovers: a.currentYearRepaymentsTreatedAsRollovers.plus(b.currentYearRepaymentsTreatedAsRollovers),
    qualifiedCharitableDistributions: a.qualifiedCharitableDistributions.plus(b.qualifiedCharitableDistributions),
    rolledOverDistributions: a.rolledOverDistributions.plus(b.rolledOverDistributions),
    returnedContributionsByDueDate: a.returnedContributionsByDueDate.plus(b.returnedContributionsByDueDate),
    returnedExcessContributions: a.returnedExcessContributions.plus(b.returnedExcessContributions),
    qualifiedHsaFundingDistributions: a.qualifiedHsaFundingDistributions.plus(b.qualifiedHsaFundingDistributions),
    qualifiedDisasterDistributions: a.qualifiedDisasterDistributions.plus(b.qualifiedDisasterDistributions),
    repaymentEligibleDistributions: a.repaymentEligibleDistributions.plus(b.repaymentEligibleDistributions),
    line15cExceptionNumber: a.line15cExceptionNumber ?? b.line15cExceptionNumber,
    repaymentWithin3YearWindow: a.repaymentWithin3YearWindow.plus(b.repaymentWithin3YearWindow),
    priorYearLine15cBasisAdjustment: a.priorYearLine15cBasisAdjustment.plus(b.priorYearLine15cBasisAdjustment),
    line7Exclusions: a.line7Exclusions.plus(b.line7Exclusions),
    line7: a.line7.plus(b.line7),
    line8: a.line8.plus(b.line8),
    line9: a.line9.plus(b.line9),
    line10: a.line10.plus(b.line10),
    line11: a.line11.plus(b.line11),
    line12: a.line12.plus(b.line12),
    line13: a.line13.plus(b.line13),
    line14: a.line14.plus(b.line14),
    line15a: a.line15a.plus(b.line15a),
    line15b: a.line15b.plus(b.line15b),
    line15c: a.line15c.plus(b.line15c),
    line15cRepaymentEligibleTaxableShare: a.line15cRepaymentEligibleTaxableShare.plus(b.line15cRepaymentEligibleTaxableShare),
    line15cRepaymentEligibleRemainingTaxableShare: a.line15cRepaymentEligibleRemainingTaxableShare.plus(b.line15cRepaymentEligibleRemainingTaxableShare),
    line15cRepaymentReduction: a.line15cRepaymentReduction.plus(b.line15cRepaymentReduction),
    line15cBasisAdjustment: a.line15cBasisAdjustment.plus(b.line15cBasisAdjustment),
    line16: a.line16.plus(b.line16),
    line17: a.line17.plus(b.line17),
    line18: a.line18.plus(b.line18),
    qualifiedRothDistributionsExcludedFromLine19: a.qualifiedRothDistributionsExcludedFromLine19.plus(b.qualifiedRothDistributionsExcludedFromLine19),
    rothRolledOverDistributions: a.rothRolledOverDistributions.plus(b.rothRolledOverDistributions),
    rothReturnedContributionsByDueDate: a.rothReturnedContributionsByDueDate.plus(b.rothReturnedContributionsByDueDate),
    rothReturnedExcessContributions: a.rothReturnedExcessContributions.plus(b.rothReturnedExcessContributions),
    rothQualifiedHsaFundingDistributions: a.rothQualifiedHsaFundingDistributions.plus(b.rothQualifiedHsaFundingDistributions),
    line19Exclusions: a.line19Exclusions.plus(b.line19Exclusions),
    priorQualifiedFirstTimeHomebuyerDistributions: a.priorQualifiedFirstTimeHomebuyerDistributions.plus(b.priorQualifiedFirstTimeHomebuyerDistributions),
    priorYearLine25cBasisAdjustment: a.priorYearLine25cBasisAdjustment.plus(b.priorYearLine25cBasisAdjustment),
    rothContributionBasis: a.rothContributionBasis.plus(b.rothContributionBasis),
    rothConversionBasis: a.rothConversionBasis.plus(b.rothConversionBasis),
    rothQualifiedDisasterDistributions: a.rothQualifiedDisasterDistributions.plus(b.rothQualifiedDisasterDistributions),
    rothRepaymentEligibleDistributions: a.rothRepaymentEligibleDistributions.plus(b.rothRepaymentEligibleDistributions),
    line25cExceptionNumber: a.line25cExceptionNumber ?? b.line25cExceptionNumber,
    rothRepaymentsWithin3YearWindow: a.rothRepaymentsWithin3YearWindow.plus(b.rothRepaymentsWithin3YearWindow),
    line19: a.line19.plus(b.line19),
    line20: a.line20.plus(b.line20),
    line21: a.line21.plus(b.line21),
    line22: a.line22.plus(b.line22),
    line23: a.line23.plus(b.line23),
    line24: a.line24.plus(b.line24),
    line25a: a.line25a.plus(b.line25a),
    line25b: a.line25b.plus(b.line25b),
    line25c: a.line25c.plus(b.line25c),
    line25cRepaymentEligibleTaxableShare: a.line25cRepaymentEligibleTaxableShare.plus(b.line25cRepaymentEligibleTaxableShare),
    line25cRepaymentEligibleRemainingTaxableShare: a.line25cRepaymentEligibleRemainingTaxableShare.plus(b.line25cRepaymentEligibleRemainingTaxableShare),
    line25cRepaymentReduction: a.line25cRepaymentReduction.plus(b.line25cRepaymentReduction),
    line25cBasisAdjustment: a.line25cBasisAdjustment.plus(b.line25cBasisAdjustment),
    taxableTraditionalDistributions: a.taxableTraditionalDistributions.plus(b.taxableTraditionalDistributions),
    taxableRothConversions: a.taxableRothConversions.plus(b.taxableRothConversions),
    taxableRothDistributions: a.taxableRothDistributions.plus(b.taxableRothDistributions),
    lines: [...a.lines, ...b.lines],
  };
}

/**
 * Derive Form 8606 defaults for a specific owner's 1099-R forms and HSA input.
 */
function deriveForm8606DefaultsForOwner(
  ownerForms: Form1099R[],
  ownerForm8889: TaxYearInput["form8889"] | undefined,
  retirementOptions: { qcdAnnualLimit: Decimal; taxpayer: TaxYearInput["taxpayer"]; asOfDate?: string },
): {
  traditionalDistributions: Decimal;
  qualifiedCharitableDistributions: Decimal;
  rolledOverDistributions: Decimal;
  rothConversions: Decimal;
  rothDistributions: Decimal;
  rothRolledOverDistributions: Decimal;
  traditionalReturnedContributionsByDueDate: Decimal;
  traditionalReturnedExcessContributions: Decimal;
  rothReturnedContributionsByDueDate: Decimal;
  rothReturnedExcessContributions: Decimal;
  qualifiedRothDistributionsExcludedFromLine19: Decimal;
  traditionalQualifiedHsaFundingDistributions: Decimal;
  rothQualifiedHsaFundingDistributions: Decimal;
} {
  const ownerIraResult = calculateForm1099R(ownerForms, retirementOptions);
  return {
    traditionalDistributions: deriveDefaultForm8606TraditionalDistributions(ownerForms),
    qualifiedCharitableDistributions: ownerIraResult.iraQualifiedCharitableDistributions,
    rolledOverDistributions: ownerIraResult.iraRolledOverDistributions,
    rothConversions: ownerIraResult.iraRothConversions,
    rothDistributions: deriveDefaultForm8606RothDistributions(ownerForms),
    rothRolledOverDistributions: deriveDefaultForm8606RothRolledOverDistributions(ownerForms),
    traditionalReturnedContributionsByDueDate: deriveDefaultForm8606TraditionalReturnedContributionsByDueDate(ownerForms),
    traditionalReturnedExcessContributions: deriveDefaultForm8606TraditionalReturnedExcessContributions(ownerForms),
    rothReturnedContributionsByDueDate: deriveDefaultForm8606RothReturnedContributionsByDueDate(ownerForms),
    rothReturnedExcessContributions: deriveDefaultForm8606RothReturnedExcessContributions(ownerForms),
    qualifiedRothDistributionsExcludedFromLine19: deriveDefaultForm8606QualifiedRothDistributionsExcludedFromLine19(ownerForms),
    traditionalQualifiedHsaFundingDistributions:
      ownerForm8889 !== undefined && ownerForm8889.qualifiedFundingDistributionSource === "traditional_ira"
        ? Decimal.max(new Decimal(0), d(ownerForm8889.qualifiedFundingDistribution))
        : new Decimal(0),
    rothQualifiedHsaFundingDistributions:
      ownerForm8889 !== undefined && ownerForm8889.qualifiedFundingDistributionSource === "roth_ira"
        ? Decimal.max(new Decimal(0), d(ownerForm8889.qualifiedFundingDistribution))
        : new Decimal(0),
  };
}

/**
 * Build a Form 8606 result for one owner by merging explicit input with defaults.
 */
function calculateForm8606ForOwner(
  ownerInput: Form8606Input,
  defaults: ReturnType<typeof deriveForm8606DefaultsForOwner>,
  ordinaryBasis?: ValidatedOrdinaryIraBasis,
): Form8606Result {
  return calculateForm8606({
    ...ownerInput,
    traditionalDistributions: ownerInput.traditionalDistributions ?? defaults.traditionalDistributions.toString(),
    qualifiedCharitableDistributions: ownerInput.qualifiedCharitableDistributions ?? defaults.qualifiedCharitableDistributions.toString(),
    rolledOverDistributions: ownerInput.rolledOverDistributions ?? defaults.rolledOverDistributions.toString(),
    returnedContributionsByDueDate: ownerInput.returnedContributionsByDueDate ?? defaults.traditionalReturnedContributionsByDueDate.toString(),
    returnedExcessContributions: ownerInput.returnedExcessContributions ?? defaults.traditionalReturnedExcessContributions.toString(),
    qualifiedHsaFundingDistributions: ownerInput.qualifiedHsaFundingDistributions ?? defaults.traditionalQualifiedHsaFundingDistributions.toString(),
    rothConversions: ownerInput.rothConversions ?? defaults.rothConversions.toString(),
    rothDistributions: ownerInput.rothDistributions ?? defaults.rothDistributions.toString(),
    qualifiedRothDistributionsExcludedFromLine19: ownerInput.qualifiedRothDistributionsExcludedFromLine19 ?? defaults.qualifiedRothDistributionsExcludedFromLine19.toString(),
    rothRolledOverDistributions: ownerInput.rothRolledOverDistributions ?? defaults.rothRolledOverDistributions.toString(),
    rothReturnedContributionsByDueDate: ownerInput.rothReturnedContributionsByDueDate ?? defaults.rothReturnedContributionsByDueDate.toString(),
    rothReturnedExcessContributions: ownerInput.rothReturnedExcessContributions ?? defaults.rothReturnedExcessContributions.toString(),
    rothQualifiedHsaFundingDistributions: ownerInput.rothQualifiedHsaFundingDistributions ?? defaults.rothQualifiedHsaFundingDistributions.toString(),
  }, ordinaryBasis);
}
