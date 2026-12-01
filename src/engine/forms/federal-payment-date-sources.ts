/** Source validation for Form 1040 line 26 and Schedule 3 line 10. */
import type Decimal from "decimal.js";
import { z } from "zod";
import type { TaxYearInput } from "@/models/inputs.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";
import { d } from "@/utils/decimal.js";
import { sumSourceMoneyValues } from "@/utils/sum-source-money.js";

const actualDate = z.iso.date().refine(date => !date.startsWith("0000-"));

function isActualPaymentAmount(amount: string): boolean {
  return typeof amount === "string" && /^\d+(?:\.\d+)?$/u.test(amount) && d(amount).isFinite();
}

export function supportsFederalPaymentReceiptReferences(taxYear: number | null | undefined): boolean {
  return taxYear === 2025 || taxYear === 2026;
}

export function requiresSameYearFederalExtensionApplication(taxYear: number, paidYear: number): boolean {
  return taxYear === 2026 && paidYear === taxYear;
}

export function normalizeFederalPaymentReceiptReference(reference: unknown): string {
  return typeof reference === "string" ? reference.replace(/\s+/g, "").toUpperCase() : "";
}

export type FederalPriorReturnOwner = NonNullable<TaxYearInput["adjustments"]>["priorYearAppliedCredits"][number]["priorReturnOwner"];
type ObservedPriorReturnCredit = { amount: Decimal; priorReturnOwner?: FederalPriorReturnOwner };

/** Each positive amount must come from a distinct preceding individual return. */
export function unresolvedFederalAppliedCreditIndices(
  credits: readonly (ObservedPriorReturnCredit | undefined)[],
  jointReturn: boolean,
): number[] {
  const positive = credits.flatMap((credit, index) => credit?.amount.gt(0) ? [{ index, owner: credit.priorReturnOwner }] : []);
  if (positive.length <= 1) return positive.filter(credit => !jointReturn && credit.owner === "spouse").map(credit => credit.index);
  if (jointReturn && positive.length === 2 && positive.some(credit => credit.owner === "primary")
    && positive.some(credit => credit.owner === "spouse")) return [];
  return positive.map(credit => credit.index);
}

export function assertFederalPriorReturnOwnerHistory(
  credit: ObservedPriorReturnCredit,
  priorYearJointReturn: boolean | null | undefined,
  comparesFiledPriorReturn = false,
): void {
  if (!credit.amount.gt(0) || !credit.priorReturnOwner) return;
  const historyConflicts = typeof priorYearJointReturn === "boolean"
    ? priorYearJointReturn !== (credit.priorReturnOwner === "joint")
    : comparesFiledPriorReturn;
  if (historyConflicts) {
    throw new Error("Confirm that the prior-return ownership agrees with the prior filing history before applying the federal credit.");
  }
}

export function assertOwnedDatedPriorReturnCredits(
  originals: readonly ObservedPriorReturnCredit[],
  payments: NonNullable<TaxYearInput["form2210"]>["priorYearCreditPayments"],
): void {
  const known = originals.filter(original => original.amount.gt(0) && original.priorReturnOwner);
  if (payments === undefined || (!known.length && !payments.some(payment => payment.priorReturnOwner))) return;
  const expected = new Map(known.map(original => [original.priorReturnOwner, original.amount]));
  const datedAmounts = new Map<FederalPriorReturnOwner, Decimal[]>();
  const datedKeys = new Set<string>();
  const error = () => new Error("The dated applied-credit amounts must reconcile to each actual prior return and effective date.");
  for (const payment of payments) {
    if (!isActualPaymentAmount(payment.amount)) throw error();
    const amount = d(payment.amount);
    if (amount.isZero()) continue;
    const owner = payment.priorReturnOwner;
    const key = `${owner}:${payment.date}`;
    if (!owner || !expected.has(owner) || datedKeys.has(key) || !actualDate.safeParse(payment.date).success) throw error();
    datedKeys.add(key);
    datedAmounts.set(owner, [...(datedAmounts.get(owner) ?? []), amount]);
  }
  for (const [owner, amount] of expected) {
    if (!sumSourceMoneyValues(datedAmounts.get(owner) ?? []).eq(amount)) throw error();
  }
}

export function assertPriorReturnCreditSource(
  amount: Decimal,
  priorYearTaxStatus: NonNullable<TaxYearInput["form2210"]>["priorYearTaxStatus"],
  hasSingleTaxpayer: boolean,
): void {
  if (hasSingleTaxpayer && priorYearTaxStatus === "no-return" && amount.gt(0)) {
    throw new Error("A positive prior-return credit conflicts with the reported absence of a prior return. Reconcile the credit and prior-return history.");
  }
}

function actualPaymentAsOfDate(calculationAsOfDate?: string): string {
  const today = currentLocalCivilDate();
  const asOfDate = calculationAsOfDate ?? today;
  if (!actualDate.safeParse(asOfDate).success || asOfDate > today) {
    throw new Error("Federal payment calculation as-of date must be a valid calendar date on or before today.");
  }
  return asOfDate;
}

/** Validate observed return events without assigning dates to an estimate or a projected payment. */
export function assertActualFederalBalanceDueDates(
  taxYear: number,
  facts: {
    returnPayments?: readonly { date: string }[];
    returnFiledDate?: string;
    returnPaidInFullDate?: string;
  } | undefined,
  calculationAsOfDate?: string,
): void {
  if (taxYear !== 2026 || facts === undefined) return;
  const dates = [
    ...(facts.returnPayments ?? []).map(payment => payment.date),
    facts.returnFiledDate,
    facts.returnPaidInFullDate,
  ].filter(date => date !== undefined);
  if (dates.length === 0) return;
  const asOfDate = actualPaymentAsOfDate(calculationAsOfDate);
  if (dates.some(date => !actualDate.safeParse(date).success)) {
    throw new Error("Federal balance-due payment, filing and full-payment dates require actual calendar dates.");
  }
  if (dates.some(date => date < `${taxYear + 1}-01-01` || date > `${taxYear + 1}-12-31`)) {
    throw new Error("Federal balance-due payment, filing and full-payment dates must be within the following calendar year.");
  }
  if (dates.some(date => date > asOfDate)) {
    throw new Error("Federal balance-due payment, filing and full-payment dates must be on or before the calculation as-of date.");
  }
}

export function assertActualFederalWithholdingDates(
  taxYear: number,
  facts: Pick<NonNullable<TaxYearInput["form2210"]>, "withholdingMethod" | "withholdingPayments"> | undefined,
  calculationAsOfDate?: string,
): void {
  if (taxYear !== 2026 || facts?.withholdingMethod !== "actual-dates" || !facts.withholdingPayments?.length) return;
  const asOfDate = actualPaymentAsOfDate(calculationAsOfDate);
  for (const { date } of facts.withholdingPayments) {
    if (!actualDate.safeParse(date).success || !date.startsWith(`${taxYear}-`)) {
      throw new Error("Form 2210 actual withholding requires a valid date within the return year.");
    }
    if (date > asOfDate) {
      throw new Error("Form 2210 actual withholding dates must be on or before the calculation as-of date.");
    }
  }
}

export function assertFederalPaymentSources(
  input: Pick<TaxYearInput, "taxpayer" | "adjustments" | "form2210">,
  calculationAsOfDate?: string,
): void {
  const year = input.taxpayer.taxYear;
  const datedPayments = [
    ...(input.adjustments?.estimatedTaxPayments ?? []).map(payment => ({ payment, kind: "estimate" as const })),
    ...(input.adjustments?.extensionPayments ?? []).map(payment => ({ payment, kind: "extension" as const })),
  ].filter(({ payment }) => payment.type === "federal");
  const paymentAsOfDate = year === 2026 && datedPayments.length > 0 ? actualPaymentAsOfDate(calculationAsOfDate) : undefined;
  assertActualFederalBalanceDueDates(year, input.form2210, paymentAsOfDate ?? calculationAsOfDate);
  assertActualFederalWithholdingDates(year, input.form2210, paymentAsOfDate ?? calculationAsOfDate);
  const receiptReferences = new Set<string>();
  const receiptByDateAndAmount = new Map<string, boolean>();
  const assertDistinctPositiveReceipt = (payment: { date: string; amount: string; receiptReference?: string }) => {
    const amount = d(payment.amount);
    if (!supportsFederalPaymentReceiptReferences(year) || !amount.gt(0)) return;
    const reference = normalizeFederalPaymentReceiptReference(payment.receiptReference);
    if (reference) {
      if (receiptReferences.has(reference)) {
        throw new Error("More than one positive federal payment uses the same actual payment receipt reference. Reconcile the original payment before calculating.");
      }
      receiptReferences.add(reference);
    }
    if (year === 2026) {
      const key = `${payment.date}:${amount.toFixed()}`;
      const priorHasReference = receiptByDateAndAmount.get(key);
      if (priorHasReference !== undefined && (!priorHasReference || !reference)) {
        throw new Error("Federal payments with the same date and amount require distinct actual receipt references. Reconcile the original payments before calculating.");
      }
      receiptByDateAndAmount.set(key, Boolean(reference));
    }
  };

  for (const { payment, kind } of datedPayments) {
    if (!actualDate.safeParse(payment.date).success) {
      throw new Error("Federal estimated or extension payment requires its actual calendar date.");
    }
    if (paymentAsOfDate !== undefined && payment.date > paymentAsOfDate) {
      throw new Error("Federal estimated or extension payment date must be on or before the calculation as-of date.");
    }
    if (!isActualPaymentAmount(payment.amount)) {
      throw new Error("Federal estimated or extension payment requires a confirmed nonnegative amount.");
    }
    if (payment.application !== undefined) {
      if (payment.application?.taxYear !== year || payment.application.confirmed !== true) {
        throw new Error("Federal payment application must be confirmed for this return's tax year.");
      }
    } else {
      const paidYear = Number(payment.date.slice(0, 4));
      if (kind === "extension" && requiresSameYearFederalExtensionApplication(year, paidYear)) {
        throw new Error("Federal extension payment made during 2026 requires its confirmed IRS application to this tax year.");
      }
      if (paidYear !== year && paidYear !== year + 1) {
        throw new Error("Federal payment outside the return year and following year requires its confirmed tax-year application.");
      }
    }
    assertDistinctPositiveReceipt(payment);
  }
  if (year === 2026) {
    for (const payment of input.form2210?.returnPayments ?? []) {
      if (!isActualPaymentAmount(payment.amount)) {
        throw new Error("Federal balance-due payment requires a confirmed nonnegative amount.");
      }
      assertDistinctPositiveReceipt(payment);
    }
  }
  const appliedCredits: ObservedPriorReturnCredit[] = [];
  const jointReturn = input.taxpayer.filingStatus === "married_filing_jointly";
  for (const credit of input.adjustments?.priorYearAppliedCredits ?? []) {
    if (credit.type !== "federal") continue;
    if (credit.sourceTaxYear !== year - 1) {
      throw new Error("Federal prior-return applied credit has an invalid source year.");
    }
    if (!isActualPaymentAmount(credit.amount)) {
      throw new Error("Federal prior-return applied credit requires a confirmed nonnegative amount.");
    }
    const amount = d(credit.amount);
    // An ownerless credit on a joint return may come from a spouse's separate prior return.
    assertPriorReturnCreditSource(amount, input.form2210?.priorYearTaxStatus, !jointReturn);
    appliedCredits.push({ amount, priorReturnOwner: credit.priorReturnOwner });
  }
  if (year === 2026) {
    const unresolved = unresolvedFederalAppliedCreditIndices(appliedCredits, jointReturn);
    if (unresolved.length === 1) throw new Error("A spouse-only prior-return credit requires a joint current federal return.");
    if (unresolved.length) {
      throw new Error("Entries may duplicate the same prior-year federal applied credit. Use one credit or confirm each spouse's separate prior return on a joint return.");
    }
    const history = input.form2210;
    const comparesFiledPriorReturn = history?.priorYearTaxStatus === "return-filed" || history?.priorYearTaxStatus === "no-tax-liability";
    for (const credit of appliedCredits) {
      assertFederalPriorReturnOwnerHistory(credit, history?.priorYearJointReturn, comparesFiledPriorReturn);
    }
    assertOwnedDatedPriorReturnCredits(appliedCredits, input.form2210?.priorYearCreditPayments);
  }
}
