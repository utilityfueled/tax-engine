import Decimal from "decimal.js";
import { EducationCreditRecapture2026Schema } from "@/models/inputs.js";
import { AuditTrail } from "@/utils/audit.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar, zeroFloor } from "@/utils/decimal.js";

/** Spec: education-credit-recapture-2026.yaml. One posted refund of an expense used for the prior LLC. */
export function calculateEducationCreditRecapture(
  source: unknown,
  context: { year: number; filingStatus: string; taxpayerTin: string; asOfDate?: string },
) {
  if (context.year !== 2026 || context.filingStatus !== "single") {
    throw new Error("This education credit recapture method requires a 2026 single return");
  }
  const parsed = EducationCreditRecapture2026Schema.safeParse(source);
  if (!parsed.success) throw new Error("Education credit recapture requires complete filed sources and exactly one refund dated after filing");
  const { priorReturn, tuition, refunds: [refund] } = parsed.data;
  const today = currentLocalCivilDate();
  const asOfDate = context.asOfDate ?? today;
  if (!isActualDate(asOfDate) || asOfDate > today || refund.receivedOn > asOfDate) {
    throw new Error("Education credit recapture requires an observed refund on or before the valid calculation as-of date");
  }

  const filer = context.taxpayerTin.replaceAll("-", "");
  const student = tuition.studentTin.replaceAll("-", "");
  if (priorReturn.taxpayerTin.replaceAll("-", "") !== filer || (tuition.studentRole === "taxpayer") !== (student === filer)
    || refund.studentTin.replaceAll("-", "") !== student || refund.institutionEin.replaceAll("-", "") !== tuition.institutionEin.replaceAll("-", "")
    || refund.studentAccountReference !== tuition.studentAccountReference || refund.paymentReference !== tuition.paymentReference) {
    throw new Error("Education credit recapture must match the filed taxpayer and the original student's tuition account and refund");
  }

  const tuitionPaid = d(tuition.amountPaid);
  const refundReceived = d(refund.amountReceived);
  if (refundReceived.lte(0) || refundReceived.gt(tuitionPaid)) {
    throw new Error("Education credit recapture requires a positive actual refund within the matched tuition payment");
  }
  const originalExpenses = roundDollar(tuitionPaid);
  const refiguredExpenses = roundDollar(tuitionPaid.minus(refundReceived));
  const priorAgi = d(priorReturn.form1040Line11b);
  if (!priorAgi.eq(priorReturn.form8863Line14)) {
    throw new Error("Education credit recapture requires filed Form 8863 line 14 to match the 2025 Form 1040 AGI");
  }
  const phaseout = d(priorReturn.form8863Line17);
  const exactPhaseout = Decimal.min(1, zeroFloor(d("90000").minus(priorAgi)).div("10000"));
  const shownPlaces = priorReturn.form8863Line17.split(".")[1]?.length ?? 0;
  const creditBeforeLimit = (expenses: Decimal) => roundDollar(roundDollar(Decimal.min(expenses, 10000).times("0.20")).times(phaseout));
  const originalTentativeCredit = creditBeforeLimit(originalExpenses);
  const priorTaxBeforeCredit = d(priorReturn.form1040Line18);
  const taxLimit = d(priorReturn.creditLimitWorksheetLine6);
  const originalCredit = Decimal.min(originalTentativeCredit, taxLimit);
  const priorTaxAfterCredit = priorTaxBeforeCredit.minus(originalCredit);

  if (!originalExpenses.eq(priorReturn.form8863Line31) || !originalExpenses.eq(priorReturn.form8863Line10)
    || !phaseout.eq(exactPhaseout.toDecimalPlaces(shownPlaces, Decimal.ROUND_HALF_UP)) || (shownPlaces === 0 && !exactPhaseout.eq(1))
    || !originalTentativeCredit.eq(priorReturn.form8863Line18) || !priorTaxBeforeCredit.eq(priorReturn.creditLimitWorksheetLine4)
    || !taxLimit.eq(priorTaxBeforeCredit) || !priorTaxAfterCredit.eq(priorReturn.form1040Line24)
    || [priorReturn.form1040Line19, priorReturn.form1040Line23, priorReturn.form1040Line29, priorReturn.form8863Line9, priorReturn.creditLimitWorksheetLine5]
      .some(value => !d(value).isZero())
    || originalCredit.lte(0) || [priorReturn.creditLimitWorksheetLine7, priorReturn.form8863Line19, priorReturn.schedule3Line3, priorReturn.form1040Line20]
      .some(value => !originalCredit.eq(value))) {
    throw new Error("Education credit recapture requires reconciled 2025 Form 8863, Credit Limit Worksheet and filed Form 1040 liability");
  }

  const refiguredCredit = Decimal.min(creditBeforeLimit(refiguredExpenses), taxLimit);
  const amount = priorTaxBeforeCredit.minus(refiguredCredit).minus(priorTaxAfterCredit);
  const audit = new AuditTrail();
  audit.record("Education Credit Recapture", "refigured-credit", "Refigured 2025 Lifetime Learning Credit", refiguredCredit,
    "2025 LLC after the matched refund, using the original phaseout and tax limit",
    { originalExpenses, refundReceived, refiguredExpenses, phaseout, taxLimit, originalCredit });
  audit.record("Education Credit Recapture", "ECR", "Education credit recapture for 2026", amount,
    "Refigured 2025 tax liability less the original filed tax liability",
    { priorTaxAfterCredit, refiguredTaxAfterCredit: priorTaxBeforeCredit.minus(refiguredCredit) });
  return { amount, lines: audit.getLines() };
}
