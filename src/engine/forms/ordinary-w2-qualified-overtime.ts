/** Spec: spec/federal/ordinary-w2-qualified-overtime.yaml. */
import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { Schedule1ASchema, TaxYearInputSchema } from "@/models/inputs.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { calculateScheduleC } from "../schedules/schedule-c.js";
import { calculateSchedule1AReturn } from "./schedule-1-a-return.js";
import { calculateUnreportedTipPayroll } from "./unreported-tip-payroll.js";

const money = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u);
const zero = money.refine(amount => d(amount).isZero());
const reference = z.string().trim().min(1);

export const OvertimePayrollProof = z.strictObject({
  sourceTaxYear: z.enum(["2025", "2026"]),
  statementDate: z.string(),
  employerEin: z.string().regex(/^(?:\d{9}|\d{2}-\d{7})$/u),
  employeeSsn: z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u),
  qualifiedPremium: money,
  employerItemizedPremiumConfirmed: z.literal(true),
  noOtherItemsExceptOvertimeConfirmed: z.literal(true),
});

export const OrdinaryOvertimeWorksheet = Schedule1ASchema.strict().safeExtend({
  sourceTaxYear: z.union([z.literal(2025), z.literal(2026)]),
  sourceFactsConfirmed: z.literal(true),
  allSourcesIncluded: z.literal(true),
  sourceReference: reference,
  primarySsnEligible: z.literal(true),
  spouseSsnEligible: z.never().optional(),
  employeeTips: z.tuple([]),
  businessTips: z.tuple([]),
  vehicleLoans: z.tuple([]),
  seniorOwners: z.tuple([]),
  excludedPuertoRicoIncome: zero,
  form4563Exclusion: zero,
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
    || !isActualDate(proof.statementDate) || proof.statementDate < `${year}-01-01` || proof.statementDate > observedThrough
    || proof.employerEin.replaceAll("-", "") !== w2.employer.ein.replaceAll("-", "")
    || proof.employeeSsn.replaceAll("-", "") !== canonical.taxpayer.primary.ssn.replaceAll("-", "")
    || !d(proof.qualifiedPremium).eq(row.qualifiedPremium) || d(row.qualifiedPremium).gt(w2.wages)
    || row.reportingSourceReference.toLowerCase() === originalReference.trim().toLowerCase()
    || !d(row.reportedCompensation).eq(w2.wages)
    || (year === 2025 ? w2.box12CodeTT !== undefined : !d(w2.box12CodeTT).eq(row.qualifiedPremium))) {
    throw new Error("Reconcile the employer’s separate FLSA premium, annual wage statement and employee identifiers with the original records.");
  }
  const result = calculateSchedule1AReturn({
    input: canonical, agi: roundDollar(d(w2.wages)), foreignExcludedIncome: d(0),
    tipPayroll: calculateUnreportedTipPayroll(canonical, year === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS),
    scheduleC: calculateScheduleC(canonical, canonical.scheduleC),
    businessSources: [], adjustedBusinessSources: [], businessDeductionsVerified: true,
  });
  if (!result.sourceFactsVerified || !result.schedule1A.overtimeDeduction.gt(0)
    || !result.schedule1A.totalDeduction.eq(result.schedule1A.overtimeDeduction)) {
    throw new Error("The annual source worksheet must establish a positive qualified overtime premium deduction.");
  }
  return { schedule1A: result.schedule1A, premium: row.qualifiedPremium, employer: w2.employer };
}
