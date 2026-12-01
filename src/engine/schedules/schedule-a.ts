import { validateMedicalMileageHohSource } from './schedule-a-medical-mileage-hoh.js';
import { calculateMortgageInsurancePrepaid } from "../forms/mortgage-insurance-prepaid.js";
import { calculateScheduleAMedicalReceipt2026 } from "./schedule-a-medical-receipt-2026.js";
/**
 * Schedule A — Itemized Deductions
 * Spec: spec/federal/schedule-a.yaml
 *
 * Computes itemized deductions: medical, SALT, mortgage interest,
 * and charitable contributions. Compared against standard deduction.
 */

import { claimOfRightStage } from "@/engine/forms/claim-of-right.js";
import Decimal from "decimal.js";
import { calculateHomeMortgageInterest, type HomeMortgageInterestResult } from "../forms/home-mortgage-interest.js";
import { calculateEducatorExpensesDeduction } from "../forms/educator-expenses.js";
import type { EducatorBondSourceContext } from "../forms/educator-bond-sources.js";
import { calculateForm1099OID } from "../forms/form-1099-oid.js";
import { calculateStateLocalIncomeTaxDeduction } from "../forms/state-local-income-tax-deduction.js";
import { resolveForeignTaxElection, type ForeignTaxElectionResult } from "../forms/foreign-tax-election.js";
import { ScheduleAMedicalMileageSchema, type TaxYearInput } from "@/models/inputs.js";
import type { CalculatedLine } from "@/models/outputs.js";
import type { FilingStatus, YearConstants } from "@/models/constants.js";
import { d, sum, zeroFloor, min, roundDollar } from "@/utils/decimal.js";
import { AuditTrail } from "@/utils/audit.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date.js";
import { calculateSALTLimit } from "@/utils/tax-math.js";
import { calculateCharitableContributionWorksheet, type CharitableCategory, type CharitableContributionWorksheetInput } from "@/engine/forms/charitable-contribution-worksheet.js";
import { calculateK1CharitableReturnSources } from "@/engine/forms/k1-charitable-return-sources.js";
import { calculateForm172CharitableSources } from "@/engine/forms/form-172-charitable-sources.js";
import { readCurrentCharitableSourceForNol, validateCharitableNolContributionLimit, type CharitableNolContributionLimit } from "@/utils/charitable-nol-source.js";
import { validatePriorCharitableNolLimit } from "@/utils/charitable-prior-nol-source.js";
import { createCharitableNolOriginLimit, resolveCharitableNolOriginLimit, usesDeterminedCharitableNolOrigins } from "@/utils/charitable-nol-origins.js";
import { validateCharitableCarryoverSources } from "@/engine/forms/charitable-carryover-source-validation.js";
import { charitableSourceDigest } from "@/utils/charitable-source-digest.js";
import { eligibleCurrentCharitableDonations } from "@/engine/forms/charitable-current-sources.js";
import { resolveCharitableRecipient } from "@/utils/charitable-recipient.js";
import { readCurrentCharitableReceiptAmounts } from "@/utils/charitable-current-receipts.js";
import { calculateCharitableCarryover } from "@/engine/forms/charitable-carryover.js";
import { calculateNonitemizedCharitableCarryover, type NonitemizedCharitableCarryoverResult } from "@/engine/forms/nonitemized-charitable-carryover.js";
import { calculateNonitemizedCharitableCategories, type NonitemizedCharitableCategoriesResult } from "@/engine/forms/nonitemized-charitable-categories.js";
import { calculateCurrentCharitableCandidates, type CurrentCharitableCandidates } from "@/engine/forms/current-charitable-candidates.js";
import type { PriorCashCurrentPropertyResult } from "@/engine/forms/prior-cash-current-property.js";
import { calculateCharitableDeterminedFloor, type CharitableDeterminedFloorResult } from "@/engine/forms/charitable-determined-floor.js";
import type { SelectedCharitableCarryover } from "@/engine/forms/selected-charitable-carryover.js";
// calculateDeductibleMortgageInterest is no longer used here — mortgage interest
// is now computed with aggregate debt limits per IRS Pub 936 (see Lines 8a-8d section).

export const TERRITORY_DEDUCTION_ALLOCATION_REQUIRED =
  "Excluded territory income on a 2026 federal return requires a separate deduction allocation using actual gross income and deduction sources.";

export interface ScheduleAInput {
  /** Completed canonical exact educator ownership context, never a taxpayer override. */
  educatorBondSources?: EducatorBondSourceContext;
  medicalExpenses?: Decimal;
  /** Trusted observation date outside the taxpayer's medical mileage records. */
  medicalMileageAsOfDate?: string;
  /** Trusted observation date outside the taxpayer's medical receipt. */
  medicalReceiptAsOfDate?: string;
  personalPropertyTaxes?: Decimal; // Line 5c: annual value-based taxes
  /** Form 2555 lines 45 + 50, computed by the federal orchestrator. */
  saltMagiAdditions?: Decimal;
  investmentInterestExpense?: Decimal; // Line 9: net investment interest expense
  casualtyLossDeduction?: Decimal; // Line 15: Form 4684 deductible casualty/theft loss
  gamblingWinnings?: Decimal; // Line 21b: gambling winnings (limits gambling loss deduction)
  gamblingLosses?: Decimal; // Wagering losses
  gamblingExpenses?: Decimal; // Otherwise deductible expenses incurred carrying on wagering transactions
  // Semantic K-1 charitable amounts: partnership Box 13 or S-corporation Box 12.
  k1CashCharitable?: Decimal; // Code A: cash (60% AGI limit)
  k1AppreciatedProperty30?: Decimal; // Code E: capital gain property to 50% orgs (30% limit)
  k1AppreciatedProperty20?: Decimal; // Code F: capital gain property to non-50% orgs (20% limit)
  /** Actual tentative crypto property values, before the common charitable limits. */
  cryptoCharitableAmounts?: CharitableContributionWorksheetInput["amounts"];
  /** Internal170(d)(1)(B) counterfactual source amount; never a taxpayer override. */
  nolContributionLimit?: CharitableNolContributionLimit;
  /** Pre-computed sales tax deduction amount from the sales tax worksheet.
   *  When provided, Schedule A compares this to income taxes for Line 5a. */
  salesTaxDeduction?: Decimal;
  /** Whether the taxpayer elected the sales tax deduction (vs income tax).
   *  When autoCompare is true, the engine uses whichever is larger. */
  salesTaxElected?: boolean;
}

/** Per-year carryforward entry for charitable contribution vintage tracking (IRC §170(d)(1)) */
export interface CharitableCarryforwardEntry {
  sourceId?: string;
  taxYear: number;
  category?: CharitableCategory;
  medium?: "cash" | "noncash";
  amount: Decimal;
}

/** Reconciliation detail for a single carryforward vintage year */
export interface CharitableCarryforwardYearDetail {
  sourceId?: string;
  taxYear: number;
  category?: CharitableCategory;
  medium?: "cash" | "noncash";
  treatedAsPaid?: Decimal;
  amountAvailable: Decimal;
  amountUsed: Decimal;
  amountExpired: Decimal;
  amountRemaining: Decimal;
}

export interface ScheduleAResult {
  medicalDeduction: Decimal; // Line 4
  saltDeduction: Decimal; // Line 5e
  foreignIncomeTaxDeduction: Decimal; // Line 6: actual annual deduction election, outside SALT cap.
  foreignTaxElection: ForeignTaxElectionResult;
  /** Whether the general sales tax election was used for Line 5a (vs income taxes) */
  salesTaxElected: boolean;
  mortgageInterest: Decimal; // Interest only; reported and unreported
  mortgageWorksheet: HomeMortgageInterestResult;
  mortgageInsurancePremiums: Decimal; // Restored for 2026
  investmentInterestDeduction: Decimal; // Line 9
  casualtyLossDeduction: Decimal; // Line 15
  cashCharitable: Decimal; // Exact computational cash aggregate; includes legacy prior use.
  nonCashCharitable: Decimal; // Exact computational noncash amount.
  charitableCurrentCash: Decimal; // Reported line11 after source-group rounding.
  charitableCurrentNoncash: Decimal; // Reported line12.
  charitablePriorYearUsed: Decimal; // Reported line13; separate from current gifts.
  charitableTotal: Decimal; // Reported line14=sum11–13, transferred to17 and other deduction consumers.
  charitableSourceDigest: string; // Original charitable facts, excluding render-only identifiers.
  /** Internal current-only itemized NOL method after original source validation. */
  currentCharitableNol?: { method: "2026_current_single_category_nol_itemized"; sourceDigest: string };
  charitableTreatment?: SelectedCharitableCarryover; // Set only after canonical deduction selection.
  /** Derived only for the explicit2026 nonitemizer source method; no itemized charity candidate. */
  nonitemizedCharitableCarryover?: NonitemizedCharitableCarryoverResult | NonitemizedCharitableCategoriesResult;
  /** Derived current-only alternatives with an actual empty prior history. */
  currentCharitableCandidates?: CurrentCharitableCandidates;
  /** Actual prior G, with the entire floor attributed to current A only. */
  priorCashCurrentProperty?: PriorCashCurrentPropertyResult;
  determinedCharitableFloor?: CharitableDeterminedFloorResult;
  gamblingLossDeduction: Decimal; // Component of line16
  bondPremiumDeduction: Decimal; // Actual allowable section171 excess
  oidOrdinaryLossDeduction: Decimal; // Actual allowable section1.1275-7(f)(1) ordinary loss
  estateTaxDeduction: Decimal; // Actual K1 Form1041 Box10 section691(c)
  educatorExpenseDeduction: Decimal; // 2026 section67 actual costs not deducted above the line
  otherItemizedDeductions: Decimal; // Line16
  totalItemized: Decimal; // Line 17
  nonitemizerCharitableDeduction: Decimal; // 2026 candidate; federal flow applies only under actual nonitemization
  /** Excess charitable contributions that carry forward to next year (IRC §170(d)) */
  charitableCarryforward: Decimal;
  /** Per-year remaining carryforward after FIFO reconciliation with 5-year expiration */
  charitableCarryforwardByYear: CharitableCarryforwardEntry[];
  /** Total expired carryforward from FIFO reconciliation */
  charitableCarryforwardExpired: Decimal;
  /** Year-by-year reconciliation detail */
  charitableCarryforwardDetail: CharitableCarryforwardYearDetail[];
  lines: CalculatedLine[];
}

const ZERO = new Decimal(0);

/** The caller supplies today's local civil date for actual mileage records. */
export function assertObservedMedicalMileageDates(entries: readonly { date: string }[], today: string, asOfDate = today): void {
  if (!isActualDate(asOfDate) || asOfDate > today) {
    throw new Error("Medical mileage requires a valid calculation as-of date on or before today.");
  }
  if (entries.some(({ date }) => date > asOfDate)) {
    throw new Error("Medical mileage requires the actual trip date on or before the calculation as-of date.");
  }
}

function calculateMedicalExpenses(
  input: TaxYearInput,
  filingStatus: FilingStatus,
  constants: YearConstants,
  extra: ScheduleAInput | undefined,
  audit: AuditTrail,
) {
  const source = input.scheduleA?.medicalMileage;
  const retainedAmount = input.scheduleA?.medicalExpenses;
  const legacyExpenses = extra?.medicalExpenses;
  const receipt = calculateScheduleAMedicalReceipt2026({
    source: input.scheduleA?.medicalReceipt,
    taxYear: input.taxpayer.taxYear,
    singleWithoutSpouse: constants.taxYear === 2026 && filingStatus === "single" && input.taxpayer.filingStatus === filingStatus && !input.taxpayer.spouse,
    hasMileage: source !== undefined,
    retainedAmounts: [retainedAmount === undefined ? undefined : d(retainedAmount), legacyExpenses],
    today: currentLocalCivilDate(),
    asOfDate: extra?.medicalReceiptAsOfDate,
  });
  if (receipt) {
    return audit.record("Sched A", "1", "Medical expenses", receipt.net, "Actual medical payment minus same-year insurance reimbursement", {
      "Medical amount paid": receipt.grossPaid, "Same-year insurance reimbursement": receipt.reimbursed,
    });
  }
  if (source === undefined) {
    return audit.record("Sched A", "1", "Medical expenses", legacyExpenses ?? ZERO, "Total unreimbursed");
  }
  const parsed = ScheduleAMedicalMileageSchema.safeParse(source);
  if (!parsed.success || input.taxpayer.taxYear !== 2026 || constants.taxYear !== 2026
    || !["single", "head_of_household"].includes(filingStatus) || input.taxpayer.filingStatus !== filingStatus || input.taxpayer.spouse
    || !d(input.scheduleA?.medicalExpenses).isZero() || (legacyExpenses && !legacyExpenses.isZero())) {
    throw new Error("Schedule A medical mileage requires complete current own-care sources and no overlapping medical amount");
  }
  const facts = parsed.data;
  if (filingStatus === "head_of_household") validateMedicalMileageHohSource(facts.headOfHouseholdSources, input);
  else if (facts.headOfHouseholdSources !== undefined) throw new Error("A single medical mileage return cannot carry an unconsumed HOH source packet");
  assertObservedMedicalMileageDates(facts.entries, currentLocalCivilDate(), extra?.medicalMileageAsOfDate);
  let beforeJuly = new Decimal(0);
  let fromJuly = new Decimal(0);
  for (const entry of facts.entries) {
    if (entry.date < "2026-07-01") beforeJuly = beforeJuly.plus(entry.miles);
    else fromJuly = fromJuly.plus(entry.miles);
  }
  const other = d(facts.otherEligibleUnreimbursedMedicalExpenses);
  const parkingAndTolls = d(facts.parkingAndTolls);
  const total = beforeJuly.times("0.205").plus(fromJuly.times("0.235")).plus(parkingAndTolls).plus(other);
  return audit.record("Sched A", "1", "Medical expenses", total,
    "January through June medical miles × $0.205 + July through December medical miles × $0.235 + eligible parking and tolls + other eligible medical expenses", {
      "January through June medical miles": beforeJuly,
      "July through December medical miles": fromJuly,
      "Medical parking and tolls": parkingAndTolls,
      "Other eligible unreimbursed medical expenses": other,
    });
}

export function calculateScheduleA(
  input: TaxYearInput,
  agi: Decimal,
  filingStatus: FilingStatus,
  constants: YearConstants,
  extra?: ScheduleAInput
): ScheduleAResult {
  const eligibleDonations = eligibleCurrentCharitableDonations(input);
  const legacyCharity = [d(input.priorYear?.charitableCarryforward), ...(input.priorYear?.charitableCarryforwardByYear ?? []).map(row => d(row.amount))];
  if (legacyCharity.some(value => !value.isFinite() || value.lt(0))) throw new Error("Legacy charitable balances must be finite and nonnegative");
  if (!input.charitableCarryoverSources && legacyCharity.some(value => value.gt(0))) {
    throw new Error("Prior charitable carryover balances require an actual source history packet; their category and origin cannot be inferred");
  }
  const audit = new AuditTrail();

  // ── Medical (Lines 1-4) ────────────────────────────────
  const medicalExpenses = calculateMedicalExpenses(input, filingStatus, constants, extra, audit);
  // Section213(a) allows actual expenses paid. A negative AGI cannot create
  // additional expenses; retain signed return AGI but floor this limitation.
  const medicalThreshold = roundDollar(zeroFloor(agi).times(new Decimal("0.075")));
  const medicalDeduction = zeroFloor(medicalExpenses.minus(medicalThreshold));
  audit.record("Sched A", "4", "Medical deduction", medicalDeduction,
    `Line 1 - (7.5% × AGI = ${medicalThreshold})`);

  // ── SALT (Lines 5a-5d) ─────────────────────────────────
  // Line 5a: State/local income taxes OR general sales taxes (taxpayer elects)
  const salesTaxAmount = extra?.salesTaxDeduction ?? new Decimal(0);
  const hasSalesTaxElection = salesTaxAmount.greaterThan(0) && (extra?.salesTaxElected ?? false);
  const incomeTaxSources = hasSalesTaxElection ? undefined : calculateStateLocalIncomeTaxDeduction(input);
  if (incomeTaxSources) audit.merge(incomeTaxSources.lines);
  const additionalRealEstateTaxes = d(input.scheduleA?.realEstateTaxes);
  if (!additionalRealEstateTaxes.isFinite() || additionalRealEstateTaxes.lt(0)) throw new Error("Additional real estate tax payments must be finite and nonnegative");
  const stateLocalIncomeTaxes = incomeTaxSources?.total ?? new Decimal(0);

  let stateLocalTaxes: Decimal;
  let line5aDescription: string;

  if (hasSalesTaxElection) {
    // Sales tax elected — use sales tax amount
    stateLocalTaxes = salesTaxAmount;
    line5aDescription = `Elected general sales tax deduction $${salesTaxAmount}`;
  } else {
    // Default: income taxes
    stateLocalTaxes = stateLocalIncomeTaxes;
    line5aDescription = "SALT Income Tax WS total: actual W2/non-W2 withholding and in-year payments, excluding source withholding deducted elsewhere";
    if (salesTaxAmount.greaterThan(0)) {
      line5aDescription += ` (income taxes $${stateLocalIncomeTaxes} used over sales taxes $${salesTaxAmount})`;
    }
  }

  audit.record("Sched A", "5a",
    hasSalesTaxElection ? "State/local general sales taxes" : "State/local income taxes",
    stateLocalTaxes, line5aDescription);

  const personalPropertyTaxes = extra?.personalPropertyTaxes ?? new Decimal(0);
  audit.record("Sched A", "5c", "Personal property taxes", personalPropertyTaxes,
    "Vehicle registration, etc.");

  const returnYear = input.taxpayer.taxYear;
  const propertyTaxes = input.form1098.reduce((total, statement) => {
    const paid = d(statement.propertyTax);
    if (statement.taxYear !== undefined && statement.taxYear !== returnYear && paid.gt(0)) {
      throw new Error(`Form 1098 property tax source year ${statement.taxYear} must match the ${returnYear} return`);
    }
    return total.plus(paid);
  }, additionalRealEstateTaxes);
  audit.record("Sched A", "5b", "Real estate taxes", propertyTaxes,
    "Sum Form 1098 property tax + other qualified real estate tax payments");

  // Restore excluded income before applying the SALT MAGI phase-down.
  if (input.form2555 && extra?.saltMagiAdditions === undefined) {
    throw new Error("Schedule A requires computed Form 2555 exclusions and housing deduction for SALT MAGI.");
  }
  const schedule1AFacts = input.schedule1A;
  const territorySources = input.taxpayer.taxYear === 2026 && schedule1AFacts?.sourceTaxYear === 2026
    && schedule1AFacts.sourceFactsConfirmed === true && schedule1AFacts.allSourcesIncluded === true
    && schedule1AFacts.sourceReference?.trim() ? schedule1AFacts : undefined;
  const puertoRicoAlias = input.scheduleA?.excludedPuertoRicoIncome;
  const form4563Alias = input.scheduleA?.form4563ExcludedIncome;
  const puertoRicoExclusion = d(territorySources?.excludedPuertoRicoIncome ?? puertoRicoAlias);
  const form4563Exclusion = d(territorySources?.form4563Exclusion ?? form4563Alias);
  if (territorySources && ((puertoRicoAlias !== undefined && !d(puertoRicoAlias).eq(puertoRicoExclusion))
    || (form4563Alias !== undefined && !d(form4563Alias).eq(form4563Exclusion)))) {
    throw new Error("Schedule A territory exclusions must agree with the confirmed Schedule 1-A source amounts.");
  }
  // Pub. 570 requires allocation for both standard and itemized deductions.
  if (input.taxpayer.taxYear === 2026) {
    const { educationExpenses, form8815, form8839, form8936, socialSecurityFacts, studentLoanInterestFacts } = input;
    const saversCreditSources = input.form8880?.sourceFacts2026;
    const hasNonzeroAmount = (...amounts: (Decimal | string | undefined)[]) => amounts.some(amount => !d(amount).isZero());
    const requiresTerritoryAllocation =
      hasNonzeroAmount(puertoRicoExclusion, form4563Exclusion,
        educationExpenses?.possessionIncomeExclusion, form8839?.possessionIncomeExclusion)
      || (socialSecurityFacts?.sourceFactsConfirmed === true
        && hasNonzeroAmount(socialSecurityFacts.puertoRicoIncomeExclusion, socialSecurityFacts.americanSamoaIncomeExclusion))
      || (studentLoanInterestFacts?.sourceTaxYear === 2026 && studentLoanInterestFacts.sourceFactsConfirmed === true
        && hasNonzeroAmount(studentLoanInterestFacts.puertoRicoIncomeExclusion, studentLoanInterestFacts.americanSamoaIncomeExclusion))
      || (form8815?.sourceFactsConfirmed === true && form8815.currentStatementReconciliationConfirmed === true
        && hasNonzeroAmount(form8815.puertoRicoIncomeExclusion, form8815.americanSamoaIncomeExclusion))
      || (form8936?.agiAdjustmentsConfirmed === true && hasNonzeroAmount(form8936.possessionIncomeExclusion))
      || (saversCreditSources?.taxYear === 2026 && saversCreditSources.testingPeriodComplete
        && hasNonzeroAmount(saversCreditSources.puertoRicoAgiRestoration, saversCreditSources.americanSamoaAgiRestoration));
    if (requiresTerritoryAllocation) {
      throw new Error(TERRITORY_DEDUCTION_ALLOCATION_REQUIRED);
    }
  }
  const saltMagi = agi.plus(extra?.saltMagiAdditions ?? ZERO)
    .plus(puertoRicoExclusion)
    .plus(form4563Exclusion);
  const saltTotal = stateLocalTaxes.plus(personalPropertyTaxes).plus(propertyTaxes);
  const saltCap = calculateSALTLimit(saltMagi, filingStatus, constants);
  const saltDeduction = roundDollar(min(zeroFloor(saltTotal), saltCap));
  audit.record("SALT WS", "4", "MAGI for SALT limitation", saltMagi,
    "AGI + excluded Puerto Rico income + Form 2555 lines 45 and 50 + Form 4563 line 15",
    territorySources ? {
      "Territory exclusion source": "Confirmed Schedule 1-A",
      "Puerto Rico exclusion": puertoRicoExclusion,
      "Form 4563 exclusion": form4563Exclusion,
    } : undefined);
  audit.record("SALT WS", "10-limit", "SALT limit after MAGI phase-down", saltCap,
    "Worksheet line 9, halved after phase-down for MFS");
  audit.record("Sched A", "5d", "State and local taxes before limitation", saltTotal,
    "Line 5a + line 5b + line 5c");
  audit.record("Sched A", "5e", "SALT deduction (capped)", saltDeduction,
    `min(${saltTotal}, $${saltCap})`);

  const foreignTaxElection = resolveForeignTaxElection(input);
  audit.merge(foreignTaxElection.lines);
  const foreignIncomeTaxDeduction = roundDollar(foreignTaxElection.scheduleAForeignIncomeTaxes);
  audit.record("Sched A", "6", "Foreign income taxes", foreignIncomeTaxDeduction,
    "Actual annual deduction election: eligible paid source taxes, outside the state/local tax cap");
  audit.record("Sched A", "7", "Total deductible taxes", saltDeduction.plus(foreignIncomeTaxDeduction), "Line5e+line6");

  // Actual Pub936 sources supply interest and points without reusing Box2 as an average.
  const mortgageWorksheet = calculateHomeMortgageInterest({...input,taxpayer:{...input.taxpayer,filingStatus}});
  audit.merge(mortgageWorksheet.lines);
  const mortgageInterest = mortgageWorksheet.mortgageInterest;
  const pointsPaid = mortgageWorksheet.deductiblePoints;
  audit.record("Sched A", "8a", "Mortgage interest and points reported on Form1098", mortgageWorksheet.line8a, "Allowed current reported amounts from Pub936 source worksheet");
  audit.record("Sched A", "8b", "Mortgage interest not reported on Form1098", mortgageWorksheet.line8b, "Actual qualified unreported interest after Pub936 debt limit");
  audit.record("Sched A", "8c", "Points not reported on current Form1098", mortgageWorksheet.line8c, "Actual qualified unreported points and prior-year amortization after debt limit");

  // Line 8d: Mortgage insurance premiums (PMI)
  const reportedMortgageInsurancePremiums = input.form1098.reduce(
    (acc, f) => acc.plus(d(f.mortgageInsurancePremiums)),
    new Decimal(0)
  );
  let mortgageInsurancePremiums = ZERO;
  if (input.taxpayer.taxYear !== 2026 && input.form1098.some(form => form.mortgageInsuranceQualification?.prepaidSources !== undefined)) throw new Error("Original prepaid mortgage insurance sources require tax year2026");
  if (input.taxpayer.taxYear === 2026) {
    let eligiblePremiums = ZERO;
    for (const mortgage of input.form1098) {
      const reported = d(mortgage.mortgageInsurancePremiums);
      if (!reported.isFinite() || reported.lt(0)) throw new Error("Mortgage insurance premiums must be finite and nonnegative");
      const facts = mortgage.mortgageInsuranceQualification;
      if (!facts) {
        if (reported.gt(0)) throw new Error("Mortgage insurance qualification and current-year allocation are unknown");
        continue;
      }
      const originalAllocation = facts.prepaidSources === undefined ? undefined
        : calculateMortgageInsurancePrepaid({ ...input, taxpayer: { ...input.taxpayer, filingStatus } }, mortgage.sourceId ?? "");
      if (originalAllocation) audit.merge(originalAllocation.lines);
      if (!originalAllocation && facts.premiumsAllocableToYear === undefined) throw new Error("Manual mortgage insurance annual allocation is unknown");
      const allocated = originalAllocation?.allocatedPremium ?? d(facts.premiumsAllocableToYear);
      if (!allocated.isFinite() || allocated.lt(0)) throw new Error("Allocated mortgage insurance premiums must be finite and nonnegative");
      if (facts.allocationTaxYear !== input.taxpayer.taxYear) throw new Error("Mortgage insurance allocation tax year does not match return");
      const issued = new Date(`${facts.contractIssueDate}T00:00:00Z`);
      if (!Number.isFinite(issued.getTime()) || issued.toISOString().slice(0, 10) !== facts.contractIssueDate || facts.contractIssueDate > `${input.taxpayer.taxYear}-12-31`) throw new Error("Invalid mortgage insurance contract date");
      if (facts.qualifiedProvider && facts.acquisitionDebt && facts.qualifiedResidence && facts.contractIssueDate >= "2007-01-01") eligiblePremiums = eligiblePremiums.plus(allocated);
    }
    if (!agi.isFinite()) throw new Error("Mortgage insurance AGI must be finite");
    const separate = filingStatus === "married_filing_separately";
    const steps = zeroFloor(agi.minus(separate ? "50000" : "100000")).div(separate ? "500" : "1000").ceil();
    const retainedFraction = zeroFloor(new Decimal(1).minus(steps.times("0.10")));
    mortgageInsurancePremiums = roundDollar(eligiblePremiums.times(retainedFraction));
    audit.record("Sched A", "8d", "Qualified mortgage insurance premiums", mortgageInsurancePremiums,
      "Current-year allocations from actual originals or entered substantiated allocations, reduced 10% per complete or partial AGI step", { eligiblePremiums, steps, retainedFraction });
  } else {
    audit.record("Sched A", "8d", "Reserved for future use", mortgageInsurancePremiums,
      reportedMortgageInsurancePremiums.greaterThan(0)
        ? `2025 Schedule A line 8d is reserved for future use; ignored Form 1098 Box 5 PMI $${reportedMortgageInsurancePremiums}`
        : "2025 Schedule A line 8d is reserved for future use");
  }

  const totalHomeInterest = sum(mortgageWorksheet.line8a,mortgageWorksheet.line8b,mortgageWorksheet.line8c,mortgageInsurancePremiums);
  audit.record("Sched A", "8e", "Total home mortgage interest and points", totalHomeInterest, "8a+8b+8c+8d");

  // Line 9: Investment interest expense (from Form 4952 or manual input)
  const investmentInterestDeduction = extra?.investmentInterestExpense ?? new Decimal(0);
  audit.record("Sched A", "9", "Investment interest expense", investmentInterestDeduction,
    investmentInterestDeduction.isZero()
      ? "No investment interest expense"
      : "Investment interest expense deduction (Form 4952 or validated manual input)");

  audit.record("Sched A", "10", "Total deductible interest", totalHomeInterest.plus(investmentInterestDeduction), "8e+9");

  // Line 15: Casualty and theft losses (from Form 4684)
  const casualtyLossDeduction = extra?.casualtyLossDeduction ?? new Decimal(0);
  audit.record("Sched A", "15", "Casualty and theft losses", casualtyLossDeduction,
    casualtyLossDeduction.isZero()
      ? "No casualty or theft losses"
      : "Form 4684 Section A deductible casualty loss (federally declared disaster only, post-TCJA)");

  const k1Charitable = calculateK1CharitableReturnSources(input);
  const nonitemizedPriorProperty = input.taxpayer.taxYear === 2026
    && (input.deductionElection === "standard" || input.deductionElection === "nonitemized")
    && k1Charitable?.statements.some(row => row.basis.charitableSources?.records.some(gift => !gift.current && gift.availableAfterBasis.gt(0))
      || row.priorAtRisk.charitable.some(gift => gift.remaining.gt(0)));
  if (nonitemizedPriorProperty && !input.charitableCarryoverSources) {
    throw new Error("Nonitemized prior property release requires complete actual section170 carry history, including none");
  }
  if (k1Charitable) {
    for (const [field, category] of [["k1CashCharitable", "cashPublic"], ["k1AppreciatedProperty30", "capitalGainPublic"], ["k1AppreciatedProperty20", "capitalGainPrivate"]] as const) {
      if (extra?.[field] !== undefined && !extra[field]!.eq(k1Charitable.amounts[category])) throw new Error("K1 charitable ScheduleA handoff conflicts with original validated sources");
    }
  }
  let nonitemizerCharitableDeduction = ZERO;
  const contributionBase = zeroFloor(agi);
  const nolLimit = extra?.nolContributionLimit ?? (usesDeterminedCharitableNolOrigins(input) ? createCharitableNolOriginLimit(input, "regular") : undefined);
  const originLimit = nolLimit?.method === "determined_origins" ? nolLimit : undefined;
  const originView = originLimit ? resolveCharitableNolOriginLimit(input, originLimit) : undefined;
  const currentNolLimit = nolLimit?.method === undefined ? nolLimit : undefined;
  const priorNolLimit = nolLimit?.method === "prior_vintage" ? nolLimit : undefined;
  if (priorNolLimit) validatePriorCharitableNolLimit(input, priorNolLimit);
  const nolSource = currentNolLimit ? validateCharitableNolContributionLimit(input, currentNolLimit) : undefined;
  // The alternative replay selects its independently validated full ledger.
  // Only this internal calculation view changes; original sources and regular
  // AGI are retained by the caller and no input deduction amount is accepted.
  const alternativePriorCharity = input.netOperatingLoss?.alternativeTax?.charitableCarryoverHistory?.alternativeCarryoverSources;
  if (priorNolLimit?.ledger === "alternative" && !alternativePriorCharity) throw new Error("Prior alternative charitable history is required");
  const priorCharityInput = priorNolLimit?.ledger === "alternative" ? { ...input, priorYear: undefined,
    charitableCarryoverSources: alternativePriorCharity } : input;
  const is2026 = input.taxpayer.taxYear === 2026;
  const missingNonitemizerRecipientFacts = is2026 && eligibleDonations.some(donation => donation.type === "cash"
    && (donation.qualifiedOrganization === undefined || donation.supportingOrganization === undefined || donation.donorAdvisedFund === undefined));
  if (missingNonitemizerRecipientFacts && input.deductionElection !== "itemized") {
    throw new Error("Nonitemizer charitable recipient qualification is unknown");
  }
  // Itemized returns can retain a fully sourced comparison without requiring it.
  if (is2026 && !missingNonitemizerRecipientFacts) {
    let eligibleCash = k1Charitable?.nonitemizedEligibleCash ?? ZERO;
    for (const donation of eligibleDonations) {
      const amount = d(donation.amount);
      if (!amount.isFinite() || amount.lt(0)) throw new Error("Charitable contribution must be finite and nonnegative");
      const date = new Date(`${donation.dateOfDonation}T00:00:00Z`);
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== donation.dateOfDonation) throw new Error("Invalid donation date");
      if (!donation.dateOfDonation.startsWith(`${input.taxpayer.taxYear}-`)) throw new Error("Donation date must be in the return tax year");
      const recipient = resolveCharitableRecipient(donation, input.taxpayer.taxYear);
      if (donation.type !== "cash" || amount.isZero()) continue;
      if (donation.qualifiedOrganization && !donation.supportingOrganization && !donation.donorAdvisedFund && recipient.percentageCategory === "fifty-percent") eligibleCash = eligibleCash.plus(amount);
    }
    if (currentNolLimit?.category === "cash_60") eligibleCash = min(eligibleCash, currentNolLimit.amount);
    const nonitemizerCap = Decimal.min(contributionBase.times("0.60"), filingStatus === "married_filing_jointly" ? "2000" : "1000");
    let determinedNonitemizerDeduction: Decimal | undefined;
    if (originView && originLimit && input.deductionElection !== "itemized") {
      const originalCash = createCharitableNolOriginLimit(input, originLimit.ledger).rows.find(row => row.kind === "current" && row.category === "cash_60")?.retainedAmount ?? ZERO;
      const minimumEligible = zeroFloor(originView.current.cashPublic.minus(originalCash.minus(eligibleCash)));
      const maximumEligible = min(eligibleCash, originView.current.cashPublic);
      const minimumDeduction = roundDollar(min(minimumEligible, nonitemizerCap));
      const maximumDeduction = roundDollar(min(maximumEligible, nonitemizerCap));
      if (!minimumDeduction.eq(maximumDeduction)) {
        throw new Error("Charitable NOL cash comparison requires the separate mixed170(p) recipient attribution method");
      }
      determinedNonitemizerDeduction = minimumDeduction;
      audit.record("Determined Charitable NOL Cash", "nonitemizer-bounds", "Source-determined current cash deduction", minimumDeduction,
        "Every retained eligible-cash amount consistent with original receipts gives the same reported deduction; no receipt allocation is chosen",
        { "Original eligible cash": eligibleCash, "Minimum retained eligible cash": minimumEligible, "Maximum retained eligible cash": maximumEligible });
    }
    nonitemizerCharitableDeduction = determinedNonitemizerDeduction ?? roundDollar(min(eligibleCash, nonitemizerCap));
    audit.record("Charitable WS", "nonitemizer", "Nonitemizer charitable deduction candidate", nonitemizerCharitableDeduction,
      "2026 current eligible cash only: min(cash, 60% AGI, 1000 [2000 MFJ]); no floor or carryover");
  }

  let cashCharitable: Decimal;
  let nonCashCharitable: Decimal;
  let charitableCarryforwards: CharitableCarryforwardEntry[];
  let charitableCarryforwardExpired = ZERO;
  let charitableCarryforwardDetail: CharitableCarryforwardYearDetail[] = [];
  let nonitemizedCharitableCarryover: NonitemizedCharitableCarryoverResult | NonitemizedCharitableCategoriesResult | undefined;
  let currentCharitableCandidates: CurrentCharitableCandidates | undefined;
  let determinedCharitableFloor: CharitableDeterminedFloorResult | undefined;
  const crypto = extra?.cryptoCharitableAmounts;
  const amounts = { cashPublic: (k1Charitable?.amounts.cashPublic ?? extra?.k1CashCharitable ?? ZERO).plus(crypto?.cashPublic ?? ZERO), noncashPublic: crypto?.noncashPublic ?? ZERO,
    capitalGainPublic: (k1Charitable?.amounts.capitalGainPublic ?? extra?.k1AppreciatedProperty30 ?? ZERO).plus(crypto?.capitalGainPublic ?? ZERO), cashPrivate: crypto?.cashPrivate ?? ZERO,
    noncashPrivate: crypto?.noncashPrivate ?? ZERO, capitalGainPrivate: (k1Charitable?.amounts.capitalGainPrivate ?? extra?.k1AppreciatedProperty20 ?? ZERO).plus(crypto?.capitalGainPrivate ?? ZERO) };
  const receiptAmounts = readCurrentCharitableReceiptAmounts(input);
  for (const category of Object.keys(receiptAmounts) as (keyof typeof amounts)[]) amounts[category] = amounts[category].plus(receiptAmounts[category]);
  if (currentNolLimit !== undefined && nolSource?.amountKey !== undefined) {
    if (!amounts[nolSource.amountKey].eq(nolSource.amount)) throw new Error("Charitable NOL original source amounts do not reconcile");
    amounts[nolSource.amountKey] = min(amounts[nolSource.amountKey], currentNolLimit.amount);
  }
  if (originView && originLimit) {
    const originalView = resolveCharitableNolOriginLimit(input, createCharitableNolOriginLimit(input, originLimit.ledger));
    if (Object.entries(amounts).some(([key, value]) => !value.eq(originalView.current[key as keyof typeof amounts]))) {
      throw new Error("Determined charitable NOL handoff must reconcile every original source category");
    }
    Object.assign(amounts, originView.current);
  }
  let currentCharitableNol: ScheduleAResult["currentCharitableNol"];
  const currentOrigin = input.taxpayer.taxYear === 2026 && input.form172 && input.netOperatingLoss?.vintages?.length === 0
    && input.netOperatingLoss.alternativeTax?.vintages?.length === 0 && !input.form982NolSources && nolLimit === undefined
    ? calculateForm172CharitableSources(input) : undefined;
  if (input.taxpayer.taxYear === 2026 && input.netOperatingLoss && input.charitableCarryoverSources?.vintages?.length === 0
    && currentOrigin?.sourceKind !== "current" && !originLimit) {
    if (input.deductionElection !== "itemized") throw new Error("Current charitable NOL history requires the explicit itemized method; nonitemized coordination remains separate");
    if (validateCharitableCarryoverSources(input).length !== 0) throw new Error("Current charitable NOL requires actual empty prior history");
    if (!nolSource) readCurrentCharitableSourceForNol(input);
    currentCharitableNol = { method: "2026_current_single_category_nol_itemized", sourceDigest: charitableSourceDigest(input) };
  }
  if (input.charitableCarryoverSources && !currentCharitableNol) {
    if (originLimit && input.taxpayer.taxYear === 2026) {
      if (input.deductionElection === "standard" || input.deductionElection === "nonitemized") {
        nonitemizedCharitableCarryover = calculateNonitemizedCharitableCategories(input, { contributionBase, current: amounts, nolOriginLimit: originLimit });
      } else {
        determinedCharitableFloor = calculateCharitableDeterminedFloor(input, { contributionBase, current: amounts, nolOriginLimit: originLimit });
      }
    } else if (nonitemizedPriorProperty) {
      if (nolLimit !== undefined) throw new Error("Nonitemized prior property release requires its supported NOL replay method");
      nonitemizedCharitableCarryover = calculateNonitemizedCharitableCategories(input, { contributionBase, current: amounts });
    } else if (currentOrigin?.sourceKind === "current") {
      currentCharitableCandidates = calculateCurrentCharitableCandidates(input, { contributionBase, current: amounts, originSourceDigest: currentOrigin.sourceDigest });
    } else if (input.taxpayer.taxYear === 2026 && ((input.deductionElection !== "standard" && input.deductionElection !== "nonitemized")
      || Object.entries(amounts).some(([category, amount]) => category !== "cashPublic" && amount.gt(0))
      || eligibleDonations.some(source => source.type !== "cash"))
      && input.charitableCarryoverSources.vintages?.length === 0) {
      if (nolLimit !== undefined) throw new Error("Current charitable candidates require their separate NOL replay method");
      currentCharitableCandidates = calculateCurrentCharitableCandidates(input, { contributionBase, current: amounts });
    } else if (input.taxpayer.taxYear === 2026 && (input.deductionElection === "standard" || input.deductionElection === "nonitemized")
      && (input.charitableCarryoverSources.vintages?.length ?? 0) > 0) {
      if (nolLimit !== undefined) throw new Error("Nonitemized charitable categories require their separate NOL replay method");
      nonitemizedCharitableCarryover = calculateNonitemizedCharitableCategories(input, { contributionBase, current: amounts });
    } else if (input.taxpayer.taxYear === 2026 && (input.charitableCarryoverSources.vintages?.length ?? 0) > 0) {
      if (nolLimit !== undefined) throw new Error("Determined charitable floor requires its separate NOL replay method");
      determinedCharitableFloor = calculateCharitableDeterminedFloor(input, { contributionBase, current: amounts });
    } else if (input.taxpayer.taxYear === 2026 && (input.deductionElection === "standard" || input.deductionElection === "nonitemized")) {
      if (nolLimit !== undefined) throw new Error("Nonitemized charitable carry requires its separate NOL replay method");
      nonitemizedCharitableCarryover = calculateNonitemizedCharitableCarryover(input, { contributionBase, current: amounts });
    }
    if (currentCharitableCandidates) {
      audit.merge(currentCharitableCandidates.lines);
      cashCharitable = currentCharitableCandidates.itemized.exactCashDeduction;
      nonCashCharitable = currentCharitableCandidates.itemized.exactNonCashDeduction;
      charitableCarryforwards = currentCharitableCandidates.itemized.carryforwards;
    } else {
      const charitable = determinedCharitableFloor ?? nonitemizedCharitableCarryover ?? calculateCharitableCarryover(priorCharityInput, {
        contributionBase, current: amounts, itemizes: true, priorTreatmentLimit: priorNolLimit?.amount, nolOriginLimit: originLimit,
      });
      audit.merge(charitable.lines);
      cashCharitable = charitable.currentCash.plus(charitable.priorCashDeduction);
      nonCashCharitable = charitable.currentNoncash.plus(charitable.priorNoncashDeduction);
      charitableCarryforwards = charitable.carryforwards;
      charitableCarryforwardDetail = charitable.detail;
      charitableCarryforwardExpired = charitable.expired;
    }
  } else {
    const charitable = calculateCharitableContributionWorksheet({ taxYear: input.taxpayer.taxYear, contributionBase, amounts });
    audit.merge(charitable.lines);
    cashCharitable = charitable.exactCashDeduction;
    nonCashCharitable = charitable.exactNonCashDeduction;
    charitableCarryforwards = charitable.carryforwards;
  }
  const limitDescription = nonitemizedCharitableCarryover ? "Actual explicit nonitemization: no ScheduleA charity deduction; section170(p) and otherwise-allowable ordinary carry are separate"
    : input.taxpayer.taxYear === 2026 ? "2026 category worksheet, including 0.5% floor" : "Final2025 Pub526 Worksheet2 current-contribution category limits";
  audit.record("Charitable Computation", "cash", "Cash charitable after applicable limitations", cashCharitable, limitDescription);
  audit.record("Charitable Computation", "noncash", "Noncash charitable after applicable limitations", nonCashCharitable, limitDescription);

  const newCharitableCarryforward = sum(...charitableCarryforwards.map(entry => entry.amount));
  const exactPriorUsed = sum(...charitableCarryforwardDetail.map(entry => entry.amountUsed));
  const exactPriorCash = sum(...charitableCarryforwardDetail.filter(entry => entry.medium === "cash").map(entry => entry.amountUsed));
  const exactPriorNoncash = sum(...charitableCarryforwardDetail.filter(entry => entry.medium === "noncash").map(entry => entry.amountUsed));
  const exactCurrentCash = cashCharitable.minus(exactPriorCash);
  const exactCurrentNoncash = nonCashCharitable.minus(exactPriorNoncash);
  if (!exactPriorUsed.eq(exactPriorCash.plus(exactPriorNoncash)) || [exactCurrentCash, exactCurrentNoncash, exactPriorUsed].some(value => !value.isFinite() || value.lt(0))) {
    throw new Error("Charitable current and prior computational groups must reconcile");
  }
  const charitableCurrentCash = roundDollar(exactCurrentCash);
  const charitableCurrentNoncash = roundDollar(exactCurrentNoncash);
  const charitablePriorYearUsed = roundDollar(exactPriorUsed);
  const charitableTotal = sum(charitableCurrentCash, charitableCurrentNoncash, charitablePriorYearUsed);
  audit.record("Sched A", "11", "Current cash charitable contributions", charitableCurrentCash,
    "Round the completed current-cash group after category limits; preserve original cents", { "Exact current cash": exactCurrentCash });
  audit.record("Sched A", "12", "Current noncash charitable contributions", charitableCurrentNoncash,
    "Round the completed current-noncash group after category limits", { "Exact current noncash": exactCurrentNoncash });
  audit.record("Sched A", "13", "Prior-year charitable carryover used", charitablePriorYearUsed,
    "Round actual prior-year use separately from current gifts", { "Exact prior carry used": exactPriorUsed });
  audit.record("Sched A", "14", "Total charitable contributions", charitableTotal, "Add reported lines11,12,13");

  // Line 28: Gambling losses (limited to gambling winnings per IRC §165(d))
  const gamblingWinnings = extra?.gamblingWinnings ?? new Decimal(0);
  const rawGamblingLosses = extra?.gamblingLosses ?? new Decimal(0);
  const gamblingExpenses = extra?.gamblingExpenses ?? ZERO;
  if ([gamblingWinnings, rawGamblingLosses, gamblingExpenses].some((value) => !value.isFinite() || value.lt(0))) throw new Error("Wagering facts must be finite and nonnegative");
  const deductibleWageringAmount = rawGamblingLosses.plus(gamblingExpenses).times(input.taxpayer.taxYear === 2026 ? "0.90" : "1");
  const cappedWageringAmount = min(deductibleWageringAmount, gamblingWinnings);
  const gamblingLossDeduction = input.taxpayer.taxYear === 2026 ? roundDollar(cappedWageringAmount) : cappedWageringAmount;
  audit.record("Sched A", "28", "Gambling losses (limited to winnings)", gamblingLossDeduction,
    `min(${input.taxpayer.taxYear === 2026 ? "90%" : "100%"} × (losses ${rawGamblingLosses} + expenses ${gamblingExpenses}), winnings ${gamblingWinnings})`);

  const oidSource = calculateForm1099OID(input.form1099OID ?? [], input.taxpayer.taxYear);
  const bondPremiumDeduction = oidSource.bondPremiumDeduction;
  const oidOrdinaryLossDeduction = oidSource.deflationOrdinaryLoss;
  audit.record("OID Deduction Worksheet", "ordinary-loss", "Allowable TIPS ordinary loss", oidOrdinaryLossDeduction,
    "Actual source loss after same-instrument interest offset and prior-inclusion limit; carry excluded");
  if (input.taxpayer.taxYear >= 2026) audit.record("Sched A", "17g", "Ordinary loss on inflation-indexed debt", oidOrdinaryLossDeduction,
    "Draft2026 printed identity; final2025 line16 source rule, not a qualified final mapping");
  const estateTaxAmounts = (input.scheduleK1Form1041 ?? []).map(source => d(source.estateTaxDeduction));
  if (estateTaxAmounts.some(amount => !amount.isFinite() || amount.lt(0))) throw new Error("Estate-tax deductions must be finite and nonnegative");
  const estateTaxDeduction = sum(...estateTaxAmounts);
  const educatorWorksheet = calculateEducatorExpensesDeduction(input.adjustments, filingStatus, input.taxpayer.taxYear, extra?.educatorBondSources);
  if (!educatorWorksheet.itemizedCalculationComplete || educatorWorksheet.itemizedDeduction === undefined) {
    throw new Error("Educator itemized expenses require actual instructional and expense-funding source allocations");
  }
  const educatorExpenseDeduction = roundDollar(educatorWorksheet.itemizedDeduction);
  audit.record("Educator Expense Worksheet", "itemized", "Actual educator costs not deducted on Schedule1", educatorExpenseDeduction,
    "2026 section67 eligible unreimbursed expenses less actual above-line deduction; historical2025 zero", educatorWorksheet.inputs);
  if (input.taxpayer.taxYear >= 2026) audit.record("Sched A", "17k", "Deductible educator expenses not reported on Schedule1", educatorExpenseDeduction,
    "Draft2026 printed identity; actual section67 source worksheet, not a qualified final mapping");
  const claimOfRightDeduction = claimOfRightStage(input)?.deduction ?? new Decimal(0);
  const otherItemizedDeductions = sum(gamblingLossDeduction, bondPremiumDeduction, oidOrdinaryLossDeduction, estateTaxDeduction, educatorExpenseDeduction, claimOfRightDeduction);
  audit.record("Sched A", "16", "Other itemized deductions", otherItemizedDeductions,
    "Allowed wagering deduction + allowable excess bond premium + TIPS ordinary loss + K1 estate tax on IRD + actual educator excess; unused source carries excluded");

  // ── Total (Line 17) ───────────────────────────────────
  const totalItemized = sum(
    medicalDeduction,
    saltDeduction,
    foreignIncomeTaxDeduction,
    mortgageInterest,
    pointsPaid,
    mortgageInsurancePremiums,
    investmentInterestDeduction,
    casualtyLossDeduction,
    charitableTotal,
    otherItemizedDeductions
  );
  audit.record("Sched A", "17", "Total itemized deductions", totalItemized,
    "Medical + SALT + foreign income taxes + mortgage + investment interest + casualty losses + charitable + other itemized deductions");


  return {
    medicalDeduction,
    saltDeduction,
    foreignIncomeTaxDeduction,
    foreignTaxElection,
    salesTaxElected: hasSalesTaxElection,
    mortgageInterest,
    mortgageWorksheet,
    mortgageInsurancePremiums,
    investmentInterestDeduction,
    casualtyLossDeduction,
    cashCharitable,
    nonCashCharitable,
    charitableCurrentCash,
    charitableCurrentNoncash,
    charitablePriorYearUsed,
    charitableTotal,
    charitableSourceDigest: charitableSourceDigest(input),
    ...(nonitemizedCharitableCarryover ? { nonitemizedCharitableCarryover } : {}),
    ...(currentCharitableCandidates ? { currentCharitableCandidates } : {}),
    ...(currentCharitableNol ? { currentCharitableNol } : {}),
    ...(determinedCharitableFloor ? { determinedCharitableFloor } : {}),
    gamblingLossDeduction,
    bondPremiumDeduction,
    oidOrdinaryLossDeduction,
    estateTaxDeduction,
    educatorExpenseDeduction,
    otherItemizedDeductions,
    totalItemized,
    nonitemizerCharitableDeduction,
    charitableCarryforward: newCharitableCarryforward,
    charitableCarryforwardByYear: charitableCarryforwards,
    charitableCarryforwardExpired,
    charitableCarryforwardDetail,
    lines: audit.getLines(),
  };
}
