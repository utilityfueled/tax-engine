import {assertScheduleCPassengerResult} from './schedule-c-passenger-first-year-sources.js';
import { calculateScheduleCSection45WSecondYear } from './schedule-c-section45w-second-year-sources.js';
import { calculateScheduleCSection45WFirstYear } from './schedule-c-section45w-first-year-sources.js';
/**
 * Schedule C — Profit or Loss From Business (Sole Proprietorship)
 * Spec: spec/federal/schedule-c.yaml
 *
 * Reports income/expenses from self-employment. Net profit flows to
 * Form 1040 and Schedule SE.
 */

import Decimal from "decimal.js";
import { assertStatementYear } from "../assert-statement-year.js";
import {calculateScheduleCSourceFacts} from "./schedule-c-source-facts.js";
import { reconcileProfessionalWageringStatements } from "./schedule-c-wagering-sources.js";
import {
  Schedule1ASchema,
  ScheduleCProfessionalWageringSchema,
  ScheduleCStandardMileageSchema,
  type Form8829Input,
  type TaxYearInput,
  type ScheduleCSourceFacts,
  type ScheduleCProfessionalWagering,
  type ScheduleCStandardMileage,
} from "@/models/inputs.js";
import type { CalculatedLine } from "@/models/outputs.js";
import { d as legacyAmount, min, roundDollar } from "@/utils/decimal.js";
import { sumSourceMoney, sumSourceMoneyValues } from "@/utils/sum-source-money.js";
import { AuditTrail } from "@/utils/audit.js";
import { reconcileScheduleCStandardMileage } from "@/utils/schedule-c-standard-mileage.js";
import { reconcileScheduleCVehicleInterest } from "@/utils/schedule-c-vehicle-interest-allocation.js";
import type { Form4562Result } from "@/engine/forms/form-4562.js";
import { calculateForm4562 } from "@/engine/forms/form-4562.js";
import { calculateForm8829 } from "@/engine/forms/form-8829.js";
import { calculateForm6198ScheduleCPartII2026 } from "@/engine/forms/form-6198-schedule-c-part-ii-2026.js";
import type { Form6198ScheduleCPartII2026Input } from "@/models/form-6198-schedule-c-part-ii-2026.js";

/** Business expense categories matching Schedule C line items */
export interface BusinessExpenses {
  businessInterest?: string;
  commissionsAndFees?: string;
  rentOnBusinessProperty?: string;
  repairsAndMaintenance?: string;
  taxes?: string;
  wages?: string;
  bankCharges?: string;
  duesAndPublications?: string;
  freight?: string;
  laundryAndCleaning?: string;
  managementFees?: string;
  postage?: string;
  telephone?: string;
  advertising?: string; // Line 8
  carAndTruck?: string; // Line 9
  contractLabor?: string; // Line 11
  depreciation?: string; // Line 13
  employeeBenefitPrograms?: string; // Line 14
  insurance?: string; // Line 15
  legalAndProfessional?: string; // Line 17
  officeExpense?: string; // Line 18
  supplies?: string; // Line 22
  travel?: string; // Line 24a
  meals?: string; // Line 24b (input is full amount; 50% deduction applied)
  utilities?: string; // Line 25
  otherExpenses?: string; // Line 27
}

export interface HomeOfficeDeduction {
  method: "simplified" | "actual";
  squareFeet?: number; // For simplified method (max 300)
  actualAmount?: string; // For actual method (Form 8829 result)
  form8829?: Form8829Input; // For actual method calculated from Form 8829 inputs
}

export interface ScheduleCInput {
  accountHolder?: "primary"|"spouse";
  sourceFacts?: ScheduleCSourceFacts;
  form6198PartII2026?: Form6198ScheduleCPartII2026Input;
  professionalWagering?: ScheduleCProfessionalWagering;
  standardMileage?: ScheduleCStandardMileage;
  businessName?: string;
  otherExpenseDescription?: string;
  businessCode?: string; // NAICS code
  ein?: string;
  accountingMethod?: "cash" | "accrual";
  allInvestmentAtRisk?: boolean;
  grossReceipts?: string; // Line 1 (override — otherwise sum of 1099-NEC)
  returnsAndAllowances?: string; // Line 2
  costOfGoodsSold?: string; // Line 4
  otherIncome?: string; // Line 6, separate from gross receipts
  expenses?: BusinessExpenses;
  homeOffice?: HomeOfficeDeduction;
}

export interface ScheduleCResult {
  grossReceipts: Decimal; // Line 1
  returnsAndAllowances: Decimal; // Line 2
  netReceipts: Decimal; // Line 3
  costOfGoodsSold: Decimal; // Line 4
  grossProfit: Decimal; // Line 5
  otherIncome: Decimal; // Line 6
  grossIncome: Decimal; // Line 7

  // Expenses
  depreciationAndSection179Deduction: Decimal; // Line 13
  expenseBreakdown: Record<string, Decimal>;
  totalExpenses: Decimal; // Line 28

  tentativeProfit: Decimal; // Line 29
  homeOfficeDeduction: Decimal; // Line 30
  netProfit: Decimal; // Line 31
  form4562?: Form4562Result;
  form6198PartII2026?: ReturnType<typeof calculateForm6198ScheduleCPartII2026>;
  professionalW2GWithholding?: Decimal;

  lines: CalculatedLine[];
}

const MEAL_DEDUCTION_RATE = new Decimal(0.5);
const SIMPLIFIED_HOME_OFFICE_RATE = new Decimal(5); // $5/sq ft
const SIMPLIFIED_HOME_OFFICE_MAX_SQFT = 300;
const SIMPLIFIED_HOME_OFFICE_MAX = new Decimal(1500);

function calculateProfessionalWagering(
  input: TaxYearInput,
  business: ScheduleCInput | undefined,
  careBenefitAdjustment: Decimal | undefined,
  audit: AuditTrail,
) {
  const packet = business?.professionalWagering;
  if (packet === undefined && input.scheduleC?.professionalWagering === undefined
    && !input.formW2G?.some(form => form.sourceId !== undefined)) return undefined;
  const parsed = ScheduleCProfessionalWageringSchema.safeParse(packet);
  if (!parsed.success || input.taxpayer.taxYear !== parsed.data.taxYear || input.taxpayer.filingStatus !== "single"
    || input.taxpayer.spouse || business?.accountHolder !== "primary" || business.accountingMethod !== "cash") {
    throw new Error("Schedule C professional wagering requires a complete original ledger for the single 2026 cash-basis proprietor");
  }
  const { data: facts } = parsed;
  if (input.scheduleC !== undefined && input.scheduleC !== business) {
    const retained = ScheduleCProfessionalWageringSchema.safeParse(input.scheduleC.professionalWagering);
    if (!retained.success || JSON.stringify(retained.data) !== JSON.stringify(facts)) {
      throw new Error("Schedule C professional wagering differs from the retained ledger facts");
    }
  }
  const recreationalWagering = [input.scheduleA?.gamblingWinnings, input.scheduleA?.gamblingLosses, input.scheduleA?.gamblingExpenses];
  const otherBusinessSources = [business.sourceFacts, business.standardMileage, business.grossReceipts, business.expenses,
    business.homeOffice, input.form4562, input.form2555, input.dependentCareBenefits, input.cryptoIncome];
  const otherBusinessAmounts = [business.returnsAndAllowances, business.costOfGoodsSold, business.otherIncome];
  if (otherBusinessSources.some(source => source !== undefined) || (careBenefitAdjustment && !careBenefitAdjustment.isZero())
    || [...recreationalWagering, ...otherBusinessAmounts].some(amount => !legacyAmount(amount).isZero())
    || [input.form1099Nec, input.form1099Misc, input.form1099K].some(forms => forms?.length)) {
    throw new Error("Schedule C professional wagering requires separate methods for other receipts, expenses or overlapping activity");
  }
  const gains = legacyAmount(facts.grossTaxableWageringGains);
  const withholding = reconcileProfessionalWageringStatements(input, facts.w2gSources, facts.grossTaxableWageringGains);
  const losses = legacyAmount(facts.wageringLosses);
  const expenses = legacyAmount(facts.otherwiseDeductibleWageringExpenses);
  const deduction = min(gains, losses.plus(expenses).times("0.90"));
  audit.record("Schedule C Wagering Worksheet", "165(d)", "Allowed professional wagering deduction", deduction,
    "Lesser of gross taxable wagering gains or 90% of the combined wagering losses and otherwise deductible expenses", {
      "Gross taxable wagering gains": gains,
      "Wagering losses": losses,
      "Otherwise deductible wagering expenses": expenses,
    });
  return { gains, deduction, withholding };
}

function calculateStandardMileage(input: TaxYearInput, business: ScheduleCInput | undefined) {
  const retained = input.scheduleC?.standardMileage;
  const packet = business?.standardMileage;
  if (packet === undefined && retained === undefined) return undefined;
  const parsed = ScheduleCStandardMileageSchema.safeParse(packet);
  if (!parsed.success || input.taxpayer.taxYear !== parsed.data.taxYear || input.taxpayer.filingStatus !== "single"
    || input.taxpayer.spouse || business?.accountHolder !== "primary" || business.accountingMethod !== "cash") {
    throw new Error("Schedule C standard mileage requires a complete original log for the single 2026 cash-basis proprietor");
  }
  const { data: facts } = parsed;
  if (input.scheduleC && input.scheduleC !== business) {
    const original = ScheduleCStandardMileageSchema.safeParse(retained);
    if (!original.success || JSON.stringify(original.data) !== JSON.stringify(facts)) {
      throw new Error("Schedule C standard mileage differs from the retained log");
    }
  }
  const expenses = business.expenses;
  if (input.form4562 || input.form2555
    || business.sourceFacts?.depreciation || business.sourceFacts?.passengerFirstYear
    || [expenses?.carAndTruck, expenses?.depreciation]
      .some(amount => !legacyAmount(amount).isZero())) {
    throw new Error("Schedule C standard mileage requires separate methods for other vehicle expenses, depreciation or foreign use");
  }

  const mileage = reconcileScheduleCStandardMileage(facts);
  const interestSource = business.sourceFacts?.interest;
  const aggregateInterest = legacyAmount(expenses?.businessInterest);
  if (interestSource || !aggregateInterest.isZero()) {
    const schedule1A = Schedule1ASchema.safeParse(input.schedule1A);
    const allocation = schedule1A.success ? reconcileScheduleCVehicleInterest(input, schedule1A.data) : undefined;
    if (business !== input.scheduleC || !allocation || !aggregateInterest.eq(allocation.businessInterest)) {
      throw new Error("Schedule C standard mileage requires a verified same-loan allocation for the separate vehicle interest expense.");
    }
    if (allocation.loan.acquiredDate > facts.placedInService || facts.logReference !== allocation.proof.mileageLogReference
      || !sumSourceMoney(mileage.beforeJuly, mileage.fromJuly).eq(allocation.businessMiles)
      || !sumSourceMoney(legacyAmount(facts.commutingMiles), legacyAmount(facts.otherPersonalMiles)).eq(allocation.personalMiles)
      || !allocation.totalMiles.eq(facts.totalMiles)) {
      throw new Error("Schedule C standard mileage and the mixed-use vehicle interest must reconcile to the same original log and use totals.");
    }
  }
  return mileage;
}

function readScheduleCAtRiskOriginal(input: TaxYearInput, business: ScheduleCInput | undefined, careAdjustment?: Decimal) {
  const canonical = input.scheduleC;
  if (canonical?.form6198PartII2026 === undefined && business?.form6198PartII2026 === undefined) return undefined;
  if (!canonical || business !== canonical) throw new Error("Form 6198 Part II requires the retained canonical Schedule C source without overrides.");
  const proof = canonical.sourceFacts;
  if (canonical.accountingMethod !== "cash" || canonical.grossReceipts === undefined || !proof?.ordinaryExpenses) {
    throw new Error("Form 6198 Part II requires verified ordinary Schedule C source records and actual cash gross receipts.");
  }

  const ordinaryCategories = new Set(proof.ordinaryExpenses.rows?.map(row => row.category));
  const unsupportedExpense = Object.entries(canonical.expenses ?? {}).some(([category, amount]) =>
    category !== "otherExpenses" && !ordinaryCategories.has(category) && !legacyAmount(amount).isZero());
  const necReceipts = input.form1099Nec.map(statement => ({ statement, amount: legacyAmount(statement.nonemployeeCompensation) }))
    .filter(({ amount }) => !amount.isZero());
  const incompatibleReceipts = necReceipts.some(({ statement, amount }) =>
    statement.taxYear !== 2026 || statement.accountHolder !== "primary" || amount.lt(0))
    || sumSourceMoneyValues(necReceipts.map(({ amount }) => amount)).gt(canonical.grossReceipts)
    || input.form1099K?.some(form => !legacyAmount(form.grossAmount).isZero());
  if (unsupportedExpense || proof.interest || proof.depreciation || proof.amortization || proof.passengerFirstYear
    || proof.section45WFirstYear || proof.section45WSecondYear || canonical.professionalWagering || canonical.standardMileage
    || canonical.homeOffice || input.form4562 || input.form4797 || input.form2555 || input.cryptoIncome || input.form8824?.length
    || input.form8919 || incompatibleReceipts || (careAdjustment && !careAdjustment.isZero())
    || [canonical.returnsAndAllowances, canonical.costOfGoodsSold, canonical.otherIncome].some(amount => !legacyAmount(amount).isZero())) {
    throw new Error("Form 6198 Part II holds separate Schedule C allocation methods or activity amounts outside the verified ordinary loss.");
  }
  return { canonical, proof };
}

export function calculateScheduleC(
  input: TaxYearInput,
  scheduleCInput: ScheduleCInput | undefined = input.scheduleC?.professionalWagering !== undefined
    || input.scheduleC?.standardMileage !== undefined || input.scheduleC?.sourceFacts?.section45WFirstYear !== undefined
    || input.scheduleC?.sourceFacts?.section45WSecondYear !== undefined
    || input.scheduleC?.form6198PartII2026 !== undefined
    || (input.taxpayer.taxYear === 2026 && input.scheduleC?.allInvestmentAtRisk === false) ? input.scheduleC : undefined,
  options: { dependentCareBenefitsAdjustment?: Decimal; section45WSecondYearAsOfDate?: string } = {},
): ScheduleCResult {
  assertStatementYear("Form 1099-NEC", input.form1099Nec, input.taxpayer.taxYear);
  const atRiskOriginal = readScheduleCAtRiskOriginal(input, scheduleCInput, options.dependentCareBenefitsAdjustment);
  const audit = new AuditTrail();
  const secondYearSection45W = calculateScheduleCSection45WSecondYear(input, scheduleCInput, {
    asOfDate: options.section45WSecondYearAsOfDate,
    careBenefitAdjustment: options.dependentCareBenefitsAdjustment,
  });
  const section45W = secondYearSection45W ?? calculateScheduleCSection45WFirstYear(input, scheduleCInput, options.dependentCareBenefitsAdjustment);
  const wagering = calculateProfessionalWagering(input, scheduleCInput, options.dependentCareBenefitsAdjustment, audit);
  const mileage = calculateStandardMileage(input, scheduleCInput);
  const sources = calculateScheduleCSourceFacts(input, scheduleCInput);
  const checkAtRiskLoss = input.taxpayer.taxYear === 2026 && scheduleCInput !== undefined
    && (scheduleCInput.allInvestmentAtRisk === false || input.scheduleC?.allInvestmentAtRisk === false);
  const add = (left: Decimal, right: Decimal): Decimal => checkAtRiskLoss
    ? sumSourceMoney(left, right)
    : left.plus(right);
  // Only the admitted documentary passenger path needs the100-character exact
  // projection. Keep historical caller precision/behavior for all other inputs.
  const Exact = sources?.passenger ? Decimal.clone({precision:256,rounding:Decimal.ROUND_HALF_UP}) : undefined;
  const d = (value:Parameters<typeof legacyAmount>[0]):Decimal => Exact
    ? new Exact(value === undefined || value === null || value === '' ? 0 : value)
    : legacyAmount(value);
  if(sources) audit.merge(sources.lines);
  if (section45W) audit.merge(section45W.lines);

  // Line 1: Gross receipts
  const necTotal = checkAtRiskLoss
    ? sumSourceMoneyValues(input.form1099Nec.map(f => d(f.nonemployeeCompensation)))
    : input.form1099Nec.reduce((acc, f) => acc.plus(d(f.nonemployeeCompensation)), d(0));
  const grossReceipts = wagering?.gains ?? (scheduleCInput?.grossReceipts
    ? d(scheduleCInput.grossReceipts)
    : necTotal);
  audit.record("Sched C", "1", "Gross receipts or sales", grossReceipts,
    section45W ? "Gross receipts from the verified cash receipts ledger"
      : wagering ? "Gross taxable wagering gains from the confirmed professional ledger" : "Sum of 1099-NEC + other business income");

  // Line 2: Returns and allowances
  const returnsAndAllowances = d(scheduleCInput?.returnsAndAllowances);
  audit.record("Sched C", "2", "Returns and allowances", returnsAndAllowances, "Refunds/rebates");

  // Lines 3–7: receipts, cost of goods, and separately reported other income.
  const netReceipts = add(grossReceipts, returnsAndAllowances.negated());
  audit.record("Sched C", "3", "Net receipts", netReceipts, "Line 1 - Line 2");
  const costOfGoodsSold = d(scheduleCInput?.costOfGoodsSold);
  audit.record("Sched C", "4", "Cost of goods sold", costOfGoodsSold, "Line 42 (inventory calculation)");
  const grossProfit = add(netReceipts, costOfGoodsSold.negated());
  audit.record("Sched C", "5", "Gross profit", grossProfit, "Line 3 - Line 4");
  const otherIncome = d(scheduleCInput?.otherIncome);
  audit.record("Sched C", "6", "Other business income", otherIncome, "Actual income classified separately from gross receipts");
  const grossIncome = add(grossProfit, otherIncome);
  audit.record("Sched C", "7", "Gross income", grossIncome, "Line 5 + Line 6");

  // ── Expenses (Lines 8-27) ────────────────────────────
  const expenses = scheduleCInput?.expenses ?? {};
  const expenseBreakdown: Record<string, Decimal> = {};
  const form4562 = input.form4562 ? calculateForm4562(input.form4562, input.taxpayer.taxYear) : undefined;
  if (form4562) {
    audit.merge(form4562.lines);
  }

  const addExpense = (line: string, label: string, amount: string | undefined): Decimal => {
    const val = d(amount);
    expenseBreakdown[label] = val;
    audit.record("Sched C", line, label, val, `Business ${label.toLowerCase()}`);
    return val;
  };

  let totalExpenses = d(0);
  totalExpenses = add(totalExpenses, addExpense("8", "Advertising", expenses.advertising));
  if (mileage) {
    expenseBreakdown["Car and truck"] = mileage.deduction;
    audit.record("Sched C", "9", "Car and truck", mileage.deduction,
      "January through June business miles × $0.725 + July through December business miles × $0.76 + business parking and tolls", {
        "January through June business miles": mileage.beforeJuly,
        "July through December business miles": mileage.fromJuly,
        "Business parking and tolls": mileage.parkingAndTolls,
      });
  }
  totalExpenses = add(totalExpenses, mileage?.deduction ?? addExpense("9", "Car and truck", expenses.carAndTruck));
  totalExpenses = add(totalExpenses, addExpense("10", "Commissions and fees", expenses.commissionsAndFees));
  totalExpenses = add(totalExpenses, addExpense("11", "Contract labor", expenses.contractLabor));
  const depreciationAndSection179Deduction = section45W?.line28 ?? form4562?.line22 ?? d(expenses.depreciation);
  expenseBreakdown["Depreciation and section 179"] = depreciationAndSection179Deduction;
  audit.record(
    "Sched C",
    "13",
    "Depreciation and section 179 expense deduction",
    depreciationAndSection179Deduction,
    secondYearSection45W ? "Verified second-year depreciation from the continuing Form 4562 asset"
      : section45W ? "Verified Section 45W vehicle depreciation from the sole Form 4562 asset" : form4562 ? "Form 4562 Line 22" : "Validated manual Schedule C depreciation amount",
    section45W ? { "Verified Form 4562 listed property depreciation": section45W.line28 } : form4562
      ? { "Form 4562 Line 22": form4562.line22 }
      : { "Validated manual Schedule C depreciation amount": d(expenses.depreciation) }
  );
  totalExpenses = add(totalExpenses, depreciationAndSection179Deduction);
  const employeeBenefits = add(d(expenses.employeeBenefitPrograms), options.dependentCareBenefitsAdjustment ?? d(0));
  if (!employeeBenefits.isFinite() || employeeBenefits.lt(0)) {
    throw new Error("Schedule C employee benefit programs must reconcile to a finite nonnegative expense");
  }
  totalExpenses = add(totalExpenses, addExpense("14", "Employee benefit programs", employeeBenefits.toString()));
  totalExpenses = add(totalExpenses, addExpense("15", "Insurance", expenses.insurance));
  if(sources && (sources.interestTotal.gt(0) || scheduleCInput?.sourceFacts?.interest)){
    totalExpenses = add(totalExpenses, sources.interestTotal);
    expenseBreakdown["Business interest"]=sources.interestTotal;
    audit.record("Sched C","16a","Business mortgage interest reported on actual1098 or similar",sources.mortgage,"Actual eligible business mortgage source");
    if (input.taxpayer.taxYear === 2026) {
      audit.record("Sched C", "16b", "Vehicle loan interest", sources.vehicle, "Actual 2026 vehicle loan interest source");
      audit.record("Sched C", "16c", "Other business interest", sources.other, "Actual 2026 other-interest source");
    } else {
      audit.record("Sched C", "16b", "Other business interest", sources.vehicle.plus(sources.other), "Actual source-year interest classification");
    }
  }
  totalExpenses = add(totalExpenses, addExpense("17", "Legal and professional", expenses.legalAndProfessional));
  totalExpenses = add(totalExpenses, addExpense("18", "Office expense", expenses.officeExpense));
  totalExpenses = add(totalExpenses, addExpense("20b", "Rent of business property", expenses.rentOnBusinessProperty));
  totalExpenses = add(totalExpenses, addExpense("21", "Repairs and maintenance", expenses.repairsAndMaintenance));
  totalExpenses = add(totalExpenses, addExpense("23", "Taxes and licenses", expenses.taxes));
  totalExpenses = add(totalExpenses, addExpense("26", "Wages", expenses.wages));
  totalExpenses = add(totalExpenses, addExpense("22", "Supplies", expenses.supplies));
  totalExpenses = add(totalExpenses, addExpense("24a", "Travel", expenses.travel));

  // Meals at 50%
  const fullMeals = d(expenses.meals);
  const meals = checkAtRiskLoss
    ? new (Decimal.clone({ precision: fullMeals.precision() + 2 }))(fullMeals)
    : fullMeals;
  const deductibleMeals = roundDollar(meals.times(MEAL_DEDUCTION_RATE));
  expenseBreakdown["Meals (50%)"] = deductibleMeals;
  audit.record("Sched C", "24b", "Deductible meals (50%)", deductibleMeals, `${fullMeals} × 50%`);
  totalExpenses = add(totalExpenses, deductibleMeals);

  totalExpenses = add(totalExpenses, addExpense("25", "Utilities", expenses.utilities));
  // Classified Part V sources include actual Form4562 amortization, separate from line13.
  const otherExpenses = wagering?.deduction ?? add(d(expenses.otherExpenses), sources?.partV ?? d(0));
  totalExpenses = add(totalExpenses, addExpense("27b", "Other expenses", otherExpenses.toString()));

  // Line 28: Total expenses
  audit.record("Sched C", "28", "Total expenses", totalExpenses, "Sum of Lines 8-27");

  // Line 29: Tentative profit
  const tentativeProfit = add(grossIncome, totalExpenses.negated());
  audit.record("Sched C", "29", "Tentative profit or loss", tentativeProfit, "Line 7 - Line 28");

  // Line 30: Home office deduction
  let homeOfficeDeduction = d(0);
  if (scheduleCInput?.homeOffice) {
    const ho = scheduleCInput.homeOffice;
    if (ho.method === "simplified") {
      const sqft = Math.min(ho.squareFeet ?? 0, SIMPLIFIED_HOME_OFFICE_MAX_SQFT);
      homeOfficeDeduction = min(
        SIMPLIFIED_HOME_OFFICE_RATE.times(sqft),
        SIMPLIFIED_HOME_OFFICE_MAX
      );
      // Simplified method cannot create a loss
      if (tentativeProfit.lessThanOrEqualTo(0)) {
        homeOfficeDeduction = d(0);
      } else {
        homeOfficeDeduction = min(homeOfficeDeduction, tentativeProfit);
      }
    } else if (ho.method === "actual") {
      if (ho.form8829) {
        const form8829 = calculateForm8829({
          ...ho.form8829,
          grossIncomeLimit: ho.form8829.grossIncomeLimit ?? tentativeProfit.toString(),
        });
        audit.merge(form8829.lines);
        homeOfficeDeduction = form8829.line36;
      } else {
        homeOfficeDeduction = d(ho.actualAmount);
      }
    }
  }
  audit.record("Sched C", "30", "Home office deduction", homeOfficeDeduction,
    scheduleCInput?.homeOffice?.method === "actual" && scheduleCInput.homeOffice.form8829
      ? "Form 8829 Line 36 or simplified method"
      : "Form 8829 or simplified method");

  // Line 31: Net profit or loss
  const preAtRiskNetProfit = add(tentativeProfit, homeOfficeDeduction.negated());
  if (section45W && preAtRiskNetProfit.lt(0)) throw new Error("Section 45W Schedule C loss requires a separate loss attribution method.");
  const form6198PartII2026 = atRiskOriginal && calculateForm6198ScheduleCPartII2026(
    atRiskOriginal.canonical.form6198PartII2026, preAtRiskNetProfit, {
      taxYear: input.taxpayer.taxYear,
      primaryOwner: input.taxpayer.primary,
      business: {
        accountHolder: atRiskOriginal.canonical.accountHolder,
        activityDescription: atRiskOriginal.canonical.principalBusinessActivity,
        originalScheduleCReference: atRiskOriginal.proof.sourceReference,
        materiallyParticipated: atRiskOriginal.canonical.qbiMateriallyParticipated,
        allInvestmentAtRisk: atRiskOriginal.canonical.allInvestmentAtRisk,
      },
    },
  );
  if (!form6198PartII2026 && checkAtRiskLoss && preAtRiskNetProfit.lt(0)) {
    throw new Error("2026 Schedule C loss requires actual Form 6198 records when some investment is not at risk.");
  }
  if (form6198PartII2026) audit.merge(form6198PartII2026.lines);
  const netProfit = form6198PartII2026?.allowedLoss ?? preAtRiskNetProfit;
  audit.record("Sched C", "31", "Net profit or loss", netProfit,
    form6198PartII2026 ? "Ordinary loss allowed by Form 6198 line 21" : "Line 29 - Line 30");

  const result:ScheduleCResult = {
    grossReceipts,
    returnsAndAllowances,
    netReceipts,
    costOfGoodsSold,
    grossIncome,
    grossProfit,
    otherIncome,
    depreciationAndSection179Deduction,
    expenseBreakdown,
    totalExpenses,
    tentativeProfit,
    homeOfficeDeduction,
    netProfit,
    form4562,
    ...(form6198PartII2026 ? { form6198PartII2026 } : {}),
    ...(wagering?.withholding !== undefined ? { professionalW2GWithholding: wagering.withholding } : {}),
    lines: audit.getLines(),
  };
  if(sources?.passenger)assertScheduleCPassengerResult(sources.passenger,result,sources.commitment);
  return result;
}
