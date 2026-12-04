/** Spec: spec/federal/ordinary-w2-qualified-overtime.yaml. */
import { z } from "zod";
import { Schedule1ASchema, TaxYearInputSchema } from "@/models/inputs.js";
import { isActualDate } from "@/utils/civil-date.js";
import { calculateWageSchedule1A, ordinarySchedule1AFields } from "./ordinary-w2-schedule-1a.js";
import { d } from "@/utils/decimal.js";

const money = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
const zero = money.refine(amount => d(amount).isZero());
const reference = z.string().trim().min(1);

const ItemizedOvertimeStatement = z.strictObject({
  sourceTaxYear: z.enum(["2025", "2026"]),
  statementDate: z.string(),
  employerEin: z.string().regex(/^(?:\d{9}|\d{2}-\d{7})$/u),
  employeeSsn: z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u),
  qualifiedPremium: money,
  employerItemizedPremiumConfirmed: z.literal(true),
  noOtherItemsExceptOvertimeConfirmed: z.literal(true),
});

const AnnualCodeTTConfirmation = z.strictObject({
  sourceTaxYear: z.literal("2026"),
  uncorrectedCodeTTMatchesActualPaid: z.literal(true),
  noOtherItemsExceptOvertimeConfirmed: z.literal(true),
});

// Keep the itemized statement shape for 2025 and already confirmed 2026 drafts.
export const OvertimePayrollProof = z.union([ItemizedOvertimeStatement, AnnualCodeTTConfirmation]);

export const OrdinaryOvertimeWorksheet = Schedule1ASchema.strict().safeExtend({
  ...ordinarySchedule1AFields, seniorOwners: z.tuple([]),
  overtime: z.tuple([z.strictObject({
    owner: z.literal("primary"),
    compensationSourceId: z.literal("formW2:0"),
    requiredByFlsa: z.literal(true),
    qualifiedPremium: money.refine(amount => d(amount).gt(0)),
    reportedCompensation: money,
    compensationExcludedFromWages: zero,
    reportingSourceReference: reference,
  })]),
});

export function calculateOrdinaryOvertimeDeduction(
  input: z.input<typeof TaxYearInputSchema>, proof: z.output<typeof OvertimePayrollProof>,
  originalReference: string, observedThrough: string,
) {
  const canonical = TaxYearInputSchema.parse(input);
  const facts = OrdinaryOvertimeWorksheet.parse(canonical.schedule1A);
  const [row] = facts.overtime;
  const [w2] = canonical.w2s;
  const year = facts.sourceTaxYear;
  if (canonical.w2s.length !== 1 || !w2 || year !== canonical.taxpayer.taxYear || proof.sourceTaxYear !== String(year)
    || d(row.qualifiedPremium).gt(w2.wages) || !d(row.reportedCompensation).eq(w2.wages)
    || (year === 2025 ? w2.box12CodeTT !== undefined : !d(w2.box12CodeTT).eq(row.qualifiedPremium))) {
    throw new Error(year === 2026
      ? "Match the entire qualified overtime amount to Box 12 Code TT on the original 2026 W-2."
      : "Reconcile the employer’s separate FLSA premium with the original annual W-2.");
  }
  const sameOriginal = row.reportingSourceReference.toLowerCase() === originalReference.trim().toLowerCase();
  if ("uncorrectedCodeTTMatchesActualPaid" in proof) {
    if (!sameOriginal) throw new Error("Use the original 2026 W-2 as the source of the qualified overtime amount.");
  } else if (sameOriginal || !isActualDate(proof.statementDate)
    || proof.statementDate < `${year}-01-01` || proof.statementDate > observedThrough
    || proof.employerEin.replaceAll("-", "") !== w2.employer.ein.replaceAll("-", "")
    || proof.employeeSsn.replaceAll("-", "") !== canonical.taxpayer.primary.ssn.replaceAll("-", "")
    || !d(proof.qualifiedPremium).eq(row.qualifiedPremium)) {
    throw new Error("Reconcile the employer’s separate FLSA premium, annual wage statement and employee identifiers with the original records.");
  }
  const result = calculateWageSchedule1A(canonical);
  if (!result.sourceFactsVerified || !result.schedule1A.overtimeDeduction.gt(0)
    || !result.schedule1A.totalDeduction.eq(result.schedule1A.overtimeDeduction)) {
    throw new Error("The annual source worksheet must establish a positive qualified overtime premium deduction.");
  }
  return { schedule1A: result.schedule1A, premium: row.qualifiedPremium, employer: w2.employer };
}
