/** Spec: spec/federal/ordinary-w2-homeowner.yaml. */
import { z } from "zod";
import { Form1098Schema, MortgageInterestWorksheetSchema, TaxYearInputSchema, type Taxpayer, type W2 } from "@/models/inputs.js";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { calculateScheduleA } from "../schedules/schedule-a.js";

const reference = z.string().trim().min(1);
const amount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
export const HomeownerRecords = z.strictObject({
  statement: Form1098Schema.and(z.object({ mortgageInterestReceived: amount, outstandingMortgagePrincipal: amount,
    refundOfOverpaidInterest: amount, mortgageInsurancePremiums: amount, pointsPaid: amount, propertyTax: amount,
    mortgageAcquisitionDate: z.null() })), worksheet: MortgageInterestWorksheetSchema, directPropertyTax: amount,
});
export const HomeownerEvidence = z.strictObject({
  borrowerName: reference, borrowerTinLast4: z.string().regex(/^\d{4}$/u), propertyAddress: reference,
  propertyTaxRecordReference: reference, taxingAuthority: reference, paidDate: z.iso.date(), paidAmount: amount,
  soleOwnerAndAssessmentConfirmed: z.literal(true), paidFromOwnFundsConfirmed: z.literal(true),
  allPayrollWithholdingReconciled: z.literal(true), eligiblePropertyTaxConfirmed: z.literal(true), onlyHomeownerItemsConfirmed: z.literal(true),
});
export function calculateOrdinaryHomeowner(taxpayer: Taxpayer, w2: W2, records: z.output<typeof HomeownerRecords>,
  proof: z.output<typeof HomeownerEvidence>, wageReference: string, observedThrough: string) {
  const { statement, worksheet, directPropertyTax } = records;
  const year = taxpayer.taxYear;
  const loan = worksheet.loans[0];
  const text = (value: string) => value.normalize("NFKC").toUpperCase().replace(/[.,]/gu, "").trim().replace(/\s+/gu, " ");
  if (worksheet.loans.length !== 1 || worksheet.priorYearInterestRecoveries.length || !worksheet.sourceFactsConfirmed ||
      !worksheet.allHomeDebtIncluded || worksheet.sourceTaxYear !== year || statement.taxYear !== year || !statement.sourceFactsComplete ||
      !statement.loanAccountReference || loan?.loanAccountReference !== statement.loanAccountReference ||
      !statement.sourceId || loan.form1098SourceId !== statement.sourceId || loan.sourceId !== statement.sourceId ||
      loan.lenderName !== statement.lender || loan.originationDate !== statement.mortgageOriginationDate ||
      !d(loan.interestPaid).eq(statement.mortgageInterestReceived) || loan.accountHolder !== "primary" || loan.homeUse !== "main" || !loan.ownershipInterest || !loan.obligationToRepay ||
      !loan.qualifiedResidence || !loan.securedDebt || !loan.acquisitionUse || !loan.currentYearInterestOnly ||
      loan.loanType !== "original" || loan.originationDate < "2018-04-01" || loan.originationDate >= year + "-01-01" ||
      loan.points.method !== "none" || loan.balance.method !== "highest_balance" || !d(loan.balance.amount).gt(0) ||
      d(loan.balance.amount).gt(750000) || !d(statement.outstandingMortgagePrincipal).gt(0) ||
      d(statement.outstandingMortgagePrincipal).gt(loan.balance.amount) || !d(loan.interestPaid).gt(0) ||
      statement.mortgageAcquisitionDate !== null || statement.mortgageInsuranceQualification ||
      [loan.interestPaidByOthers, loan.interestDeductedElsewhere, loan.sameYearInterestRefund, loan.nonqualifiedInterest,
        loan.pointsPaid, loan.pointsPaidByOthers, loan.pointsNotInterest, statement.refundOfOverpaidInterest,
        statement.mortgageInsurancePremiums, statement.pointsPaid].some(value => value === undefined || !d(value).isZero())) {
    throw new Error("Review one original acquisition loan, its annual maximum balance, and the Form 1098 boxes.");
  }
  if (text(proof.borrowerName) !== text(taxpayer.primary.firstName + " " + taxpayer.primary.lastName) ||
      !taxpayer.primary.ssn?.endsWith(proof.borrowerTinLast4) || text(proof.propertyAddress) !== text(loan.homeId) ||
      text(proof.propertyTaxRecordReference) === text(wageReference) || text(worksheet.sourceReference) === text(wageReference) ||
      !isActualDate(proof.paidDate) || !proof.paidDate.startsWith(year + "-") || proof.paidDate > observedThrough ||
      statement.propertyTax === undefined || !d(proof.paidAmount).gt(0) || !d(statement.propertyTax).plus(directPropertyTax).eq(proof.paidAmount) ||
      d(statement.propertyTax).gt(0) && d(directPropertyTax).gt(0)) {
    throw new Error("Reconcile the borrower, property, actual tax payment and its date against the original annual records.");
  }
  const input = TaxYearInputSchema.parse({ taxpayer, w2s: [w2], deductionElection: "itemized",
    form1098: [statement], mortgageInterestWorksheet: worksheet, scheduleA: { realEstateTaxes: directPropertyTax } });
  const constants = year === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
  const schedule = calculateScheduleA(input, roundDollar(d(w2.wages)), "single", constants);
  const sourceLine = (line: string) => {
    const row = schedule.lines.find(value => value.form === "Sched A" && value.line === line);
    if (!row) throw new Error("Missing Schedule A line " + line);
    return roundDollar(row.value);
  };
  const taxes5a = sourceLine("5a"), taxes5b = sourceLine("5b");
  const taxes5d = taxes5a.plus(taxes5b);
  const cap = schedule.lines.find(row => row.form === "SALT WS" && row.line === "10-limit");
  if (!cap) throw new Error("Missing annual SALT limitation.");
  const taxes5e = taxes5d.lt(cap.value) ? taxes5d : cap.value;
  const interest = sourceLine("8a");
  const total = taxes5e.plus(interest);
  return { total, lines: { "5a": taxes5a.toFixed(), "5b": taxes5b.toFixed(), "5d": taxes5d.toFixed(), "5e": taxes5e.toFixed(),
    "7": taxes5e.toFixed(), "8a": interest.toFixed(), "8e": interest.toFixed(), "10": interest.toFixed(), total: total.toFixed() } };
}
