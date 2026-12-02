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

export const OrdinaryDaycareFacts = z.strictObject({
  expenses: amount, qualifyingIndividuals: z.literal(1), primaryEarnedIncome: amount,
  excludedDependentCareBenefits: zero, priorYearExpenseCredit: zero, eligibilityConfirmed: approved,
  sourceFactsConfirmed: approved, receivedBenefits: z.literal(false), usesDeemedIncome: z.literal(false),
  providers: z.tuple([z.strictObject({
    name: text, address: text, taxId: z.string().regex(/^(?:\d{9}|\d{2}-\d{7})$/u).refine(v => v.replace(/-/gu, "") !== "000000000"),
    identifierType: z.literal("tin"), householdEmployee: z.literal(false), amountPaid: amount,
  })]),
  qualifyingPersons: z.tuple([z.strictObject({
    firstName: text, lastName: text, taxId: z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u),
    identifierType: z.literal("tax_id"), over12Disabled: z.literal(false), qualifyingPersonConfirmed: approved, qualifiedExpenses: amount,
  })]),
});
export const DaycareReceipt = z.strictObject({
  reference: text, careFrom: date, careThrough: date, paidOn: date,
  street: text, unit: z.string().trim().optional(), city: text, state: z.string().refine(isUSStateOrTerritoryCode), zip: z.string().regex(/^\d{5}(?:-\d{4})?$/u),
  taxpayerPaidEligibleExpensesConfirmed: approved, eligibleCenterAndWorkConfirmed: approved, onlyDaycareAndChildCreditConfirmed: approved,
});
type DaycareInputs = {
  source: z.output<typeof OrdinaryDaycareFacts>; receipt: z.output<typeof DaycareReceipt>; year: 2025 | 2026; observedThrough: string;
  child: { firstName: string; lastName: string; ssn: string; dateOfBirth: string };
  wages: ReturnType<typeof d>; tax: ReturnType<typeof d>; agi: ReturnType<typeof d>; otherReferences: string[];
};

export function calculateOrdinaryDaycare({source, receipt, year, observedThrough, child, wages, tax, agi, otherReferences}: DaycareInputs) {
  const provider = source.providers[0];
  const person = source.qualifyingPersons[0];
  const normalize = (value: string) => value.replace(/[,\s]+/gu, " ").trim().toUpperCase();
  const address = [receipt.street, receipt.unit, receipt.city, receipt.state, receipt.zip].filter(Boolean).join(" ");
  const birthYear = Number(child.dateOfBirth.slice(0, 4));
  const thirteenthBirthday = String(birthYear + 13) + child.dateOfBirth.slice(4);
  const expense = d(source.expenses);
  if (otherReferences.includes(receipt.reference) || normalize(provider.address) !== normalize(address) ||
      normalize(person.firstName) !== normalize(child.firstName) || normalize(person.lastName) !== normalize(child.lastName) ||
      person.taxId.replace(/-/gu, "") !== child.ssn.replace(/-/gu, "") || !expense.isPositive() ||
      !expense.eq(person.qualifiedExpenses) || !expense.eq(provider.amountPaid) || !wages.eq(source.primaryEarnedIncome) ||
      [receipt.careFrom, receipt.careThrough, receipt.paidOn].some(value => !value.startsWith(String(year) + "-") || value > observedThrough) ||
      receipt.careFrom > receipt.careThrough || receipt.careFrom < child.dateOfBirth || receipt.careThrough >= thirteenthBirthday) {
    throw new Error("Reconcile the provider receipt, dates, address, qualifying child's identity and age, actual expenses and wages.");
  }
  const calculation = calculateForm2441({ taxYear: year, filingStatus: "head_of_household", careExpenses: roundDollar(expense),
    qualifyingIndividuals: 1, earnedIncome: roundDollar(wages), agi, eligibilityConfirmed: true, receivedBenefits: false,
    earnedIncomeFactsVerified: true, taxLiabilityLimit: tax, excludedDependentCareBenefits: d(0), priorYearExpenseCredit: d(0) });
  return {source, receipt, calculation};
}
