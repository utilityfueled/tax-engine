import { z } from "zod";
import { isUSStateOrTerritoryCode } from "@/models/w2-state-local.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { calculateForm2441 } from "./form-2441.js";

const text = z.string().trim().min(1);
const amount = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/u);
const zero = amount.refine(value => d(value).isZero());
const date = z.string().refine(isActualDate);
const approved = z.literal(true);

const providerRecord = z.strictObject({
  name: text, address: text, taxId: z.string().regex(/^(?:\d{9}|\d{2}-\d{7})$/u).refine(v => v.replace(/-/gu, "") !== "000000000"),
  identifierType:z.literal("tin"), householdEmployee:z.literal(false), amountPaid:amount,
});
export const OrdinaryDaycareFacts = z.strictObject({
  expenses: amount, qualifyingIndividuals: z.literal(1), primaryEarnedIncome: amount,
  excludedDependentCareBenefits: amount.optional(), priorYearExpenseCredit: zero, eligibilityConfirmed: approved,
  sourceFactsConfirmed: approved, receivedBenefits: z.boolean(), usesDeemedIncome: z.literal(false),
  providers: z.tuple([providerRecord]),
  qualifyingPersons: z.tuple([z.strictObject({
    firstName: text, lastName: text, taxId: z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u),
    identifierType: z.literal("tax_id"), over12Disabled: z.literal(false), qualifyingPersonConfirmed: approved, qualifiedExpenses: amount,
  })]),
});
export const JointDaycareFacts = OrdinaryDaycareFacts.extend({
  spouseEarnedIncome: amount, excludedDependentCareBenefits: zero, receivedBenefits: z.literal(false),
});
export const DaycareEmployeeBenefits = z.strictObject({
  sourceFactsConfirmed: approved, exclusionEligibilityConfirmed: approved, usesDeemedIncome: z.literal(false),
  providers: z.tuple([providerRecord.extend({dueDiligenceStatement:z.undefined().optional()})]),
  spouseEarnedIncome:z.undefined().optional(), spouseLivedApartLast6Months:z.undefined().optional(), paidOverHalfHomeCost:z.undefined().optional(),
  qualifyingPersonMainHomeOverHalfYear:z.undefined().optional(), spouseDiedDuringYear:z.undefined().optional(), useDeceasedSpouseEarnedIncome:z.undefined().optional(),
  employeeBenefits: z.tuple([z.strictObject({sourceId:z.literal("w2:0"), owner:z.literal("primary"), benefitsReported:amount,
    alreadyIncludedInWages:zero, priorYearCarryoverUsed:zero, forfeited:zero, carriedForward:zero})]),
  selfEmployedBenefits: z.tuple([]), deductionAllocations: z.tuple([]), planExclusionLimit:amount,
  qualifiedExpensesIncurred:amount, primaryEarnedIncome:amount, earnedIncomeWorksheetConfirmed:approved,
  qualifyingIndividuals:z.literal(1), qualifiedExpensesPaidForCredit:amount, creditExpenseCoordinationConfirmed:approved,
});

export const DaycareReceipt = z.strictObject({
  reference: text, careFrom: date, careThrough: date, paidOn: date,
  street: text, unit: z.string().trim().optional(), city: text, state: z.string().refine(isUSStateOrTerritoryCode), zip: z.string().regex(/^\d{5}(?:-\d{4})?$/u),
  taxpayerPaidEligibleExpensesConfirmed: approved.optional(),
  employeePlanReference:text.optional(), reimbursedOn:date.optional(), reimbursedAmount:amount.optional(), onlyEmployeePlanReimbursementConfirmed:approved.optional(), eligibleCenterAndWorkConfirmed: approved, onlyDaycareAndChildCreditConfirmed: approved,
});
type DaycareInputs = {
  source: z.output<typeof OrdinaryDaycareFacts | typeof JointDaycareFacts>; receipt: z.output<typeof DaycareReceipt>; year: 2025 | 2026; observedThrough: string;
  benefits?: z.output<typeof DaycareEmployeeBenefits>; box10?: string;
  child: { firstName: string; lastName: string; ssn: string; dateOfBirth: string };
  wages: ReturnType<typeof d>; spouseWages?: ReturnType<typeof d>; tax: ReturnType<typeof d>; agi: ReturnType<typeof d>; otherReferences: string[];
};

export function reconciledDaycareBenefit(source: z.output<typeof OrdinaryDaycareFacts>, benefits: z.output<typeof DaycareEmployeeBenefits> | undefined, box10: string | undefined, year: 2025 | 2026) {
  if (!benefits) {
    if (source.receivedBenefits || source.excludedDependentCareBenefits === undefined || !d(source.excludedDependentCareBenefits).isZero() || !d(box10).isZero()) throw new Error("Complete the employee's dependent-care benefit worksheet.");
    return d(0);
  }
  const paid = d(source.expenses);
  const reported = d(benefits.employeeBenefits[0].benefitsReported);
  const net = paid.minus(reported);
  const original = source.providers[0];
  const statement = benefits.providers[0];
  if (!source.receivedBenefits || !reported.gt(0) || !reported.eq(d(box10)) || reported.gt(benefits.planExclusionLimit) ||
      reported.gt(year === 2025 ? 5000 : 7500) || reported.gt(benefits.primaryEarnedIncome) || net.lt(0) ||
      !paid.eq(benefits.qualifiedExpensesIncurred) || !paid.eq(original.amountPaid) || !paid.eq(statement.amountPaid) ||
      original.taxId.replaceAll("-","") !== statement.taxId.replaceAll("-","") || original.name !== statement.name || original.address !== statement.address ||
      !net.eq(benefits.qualifiedExpensesPaidForCredit) || !net.eq(source.qualifyingPersons[0].qualifiedExpenses) ||
      !d(benefits.primaryEarnedIncome).eq(source.primaryEarnedIncome) ||
      (source.excludedDependentCareBenefits !== undefined && !d(source.excludedDependentCareBenefits).eq(roundDollar(reported)))) {
    throw new Error("Match the W-2 benefit to the employee FSA, gross center payment and the child's unreimbursed expenses.");
  }
  return reported;
}

export function calculateOrdinaryDaycare({source, receipt, year, observedThrough, child, wages, spouseWages, tax, agi, otherReferences, benefits, box10}: DaycareInputs) {
  const joint = "spouseEarnedIncome" in source;
  if (joint && (!spouseWages?.gt(0) || !wages.gt(0) || !spouseWages.eq(source.spouseEarnedIncome))) {
    throw new Error("Reconcile each spouse’s actual earned income to their own W-2.");
  }
  const provider = source.providers[0];
  const person = source.qualifyingPersons[0];
  const normalize = (value: string) => value.replace(/[,\s]+/gu, " ").trim().toUpperCase();
  const address = [receipt.street, receipt.unit, receipt.city, receipt.state, receipt.zip].filter(Boolean).join(" ");
  const birthYear = Number(child.dateOfBirth.slice(0, 4));
  const thirteenthBirthday = String(birthYear + 13) + child.dateOfBirth.slice(4);
  const expense = d(source.expenses);
  const reported = reconciledDaycareBenefit(source, benefits, box10, year);
  if (benefits) {
    if (!receipt.onlyEmployeePlanReimbursementConfirmed || receipt.taxpayerPaidEligibleExpensesConfirmed || !receipt.reimbursedOn ||
        !receipt.employeePlanReference || [receipt.reference,...otherReferences].includes(receipt.employeePlanReference) ||
        !receipt.reimbursedOn.startsWith(String(year)+"-") || receipt.reimbursedOn < receipt.paidOn || receipt.reimbursedOn < receipt.careThrough ||
        receipt.reimbursedOn > observedThrough || !reported.eq(d(receipt.reimbursedAmount))) {
      throw new Error("Reconcile the employer FSA statement, reimbursement date and amount with the paid care receipt.");
    }
  } else if (!receipt.taxpayerPaidEligibleExpensesConfirmed || receipt.employeePlanReference || receipt.reimbursedOn || receipt.reimbursedAmount || receipt.onlyEmployeePlanReimbursementConfirmed) {
    throw new Error("Confirm the original care payment and any employee reimbursement.");
  }
  if (otherReferences.includes(receipt.reference) || normalize(provider.address) !== normalize(address) ||
      normalize(person.firstName) !== normalize(child.firstName) || normalize(person.lastName) !== normalize(child.lastName) ||
      person.taxId.replace(/-/gu, "") !== child.ssn.replace(/-/gu, "") || !expense.gt(0) ||
      !expense.minus(reported).eq(person.qualifiedExpenses) || !expense.eq(provider.amountPaid) || !wages.eq(source.primaryEarnedIncome) ||
      [receipt.careFrom, receipt.careThrough, receipt.paidOn].some(value => !value.startsWith(String(year) + "-") || value > observedThrough) ||
      receipt.careFrom > receipt.careThrough || receipt.careFrom < child.dateOfBirth || receipt.careThrough >= thirteenthBirthday) {
    throw new Error("Reconcile the provider receipt, dates, address, qualifying child's identity and age, actual expenses and wages.");
  }
  const calculation = calculateForm2441({ taxYear: year, filingStatus: joint ? "married_filing_jointly" : "head_of_household", careExpenses: roundDollar(expense),
    qualifyingIndividuals: 1, earnedIncome: roundDollar(wages), spouseEarnedIncome: spouseWages && roundDollar(spouseWages), agi, eligibilityConfirmed: true, receivedBenefits: source.receivedBenefits, dependentCareBenefits: benefits,
    earnedIncomeFactsVerified: true, taxLiabilityLimit: tax, excludedDependentCareBenefits: source.excludedDependentCareBenefits === undefined ? undefined : d(source.excludedDependentCareBenefits), priorYearExpenseCredit: d(0) });
  return {source, receipt, calculation};
}
