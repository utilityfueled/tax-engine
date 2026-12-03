import { z } from "zod";
import Decimal from "decimal.js";

const amount = z.string().regex(/^\d+(?:\.\d{1,2})?$/u);
const reference = z.string().trim().min(1);
const date = z.iso.date();

export const tuitionRecords = z.strictObject({
  schoolStatementReference: reference, paymentLedgerReference: reference,
  statementYear: z.string().regex(/^20[0-9]{2}$/), studentLastFour: z.string().regex(/^\d{4}$/), statementSchoolEin: z.string().regex(/^\d{2}-?\d{7}$/),
  ledgerPayments: amount, annualPayments: amount, scholarships: amount, otherAssistance: amount, refunds: amount, otherBenefitExpenses: amount,
  paymentDate: date, termStart: date, priorAotcFourYears: z.boolean(), halfTimeCredentialProgram: z.boolean().optional(),
  kind: z.literal("american-opportunity").optional(),
  noEicQualifyingChild: z.boolean().optional(),
  spouseUsCitizen: z.boolean().optional(),
  originalReturn: z.boolean().optional(), receiveBenefit:z.boolean().optional(), usCitizen:z.boolean().optional(),
  recordsConfirmed: z.literal(true),
});
export type TuitionDraft = Partial<Omit<z.input<typeof tuitionRecords>, "recordsConfirmed">> & { recordsConfirmed?: boolean };
export function reconcileLlcTuition(raw: unknown, year: number, expectedExpenses: string) {
  const records = tuitionRecords.parse(raw);
  const paid = new Decimal(records.annualPayments);
  const reductions = Decimal.sum(records.scholarships, records.otherAssistance, records.refunds, records.otherBenefitExpenses);
  const net = Decimal.max(0, paid.minus(reductions));
  if (records.schoolStatementReference === records.paymentLedgerReference ||
      records.statementYear !== String(year) || !paid.eq(records.ledgerPayments) ||
      !records.paymentDate.startsWith(year + "-") || records.termStart < year + "-01-01" || records.termStart > (year + 1) + "-03-31" ||
      (records.kind === "american-opportunity"
        ? records.priorAotcFourYears || records.halfTimeCredentialProgram !== true
        : !records.priorAotcFourYears && records.halfTimeCredentialProgram !== false) ||
      !net.isPositive() || !net.eq(expectedExpenses)) {
    throw new Error("Reconcile Form 1098-T with the dated tuition payment and term, assistance, refunds and other education benefits.");
  }
  return { ...records, qualifiedExpenses: net.toFixed() };
}

export const degreeFacts = z.strictObject({
  priorYearsClaimed: z.number().int().min(0).max(3), completedFirstFourYearsBeforeYear: z.literal(false),
  enrolledAtLeastHalfTime:z.literal(true), pursuingDegreeOrCredential:z.literal(true), felonyDrugConviction:z.literal(false),
  aocBanInEffect:z.literal(false), form8862Required:z.literal(false), primaryTinEligible:z.literal(true),
  refundableAocEligible:z.boolean().optional(),
  refundableAocFacts:z.strictObject({fullTimeStudent:z.boolean(),parentAlive:z.boolean(),earnedIncome:amount,totalSupport:amount}).optional(),
});
export const ordinaryLlcClaim = z.strictObject({
  taxYear: z.union([z.literal(2025), z.literal(2026)]),
  name: reference, studentId: z.string().regex(/^\d{9}$/u), qualifiedExpenses: amount,
  schoolName: reference, schoolAddress: reference, schoolEin: z.string().regex(/^\d{2}-?\d{7}$/u),
  institutionEligible: z.literal(true), courseEligibilityConfirmed: z.literal(true), expensesEligibilityConfirmed: z.literal(true),
  form1098TRequirementMet: z.literal(true), current1098T: z.literal(true),
  claimedAsDependent: z.literal(false), nonresidentAlien: z.literal(false),
  timelyStudentTin: z.boolean(), timelyClaimantSsn: z.boolean(),
  jointStudent: z.strictObject({role:z.enum(["primary","spouse"]),spouseSsnEligible:z.boolean().optional(),studentSsnEligible:z.boolean().optional()}).optional(),
  degree:degreeFacts.optional(), prior1098TBox7: z.boolean(), records: tuitionRecords,
});
