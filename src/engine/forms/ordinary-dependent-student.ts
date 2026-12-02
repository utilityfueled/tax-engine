import { z } from "zod";
import { isActualDate } from "@/utils/civil-date.js";
import { d } from "@/utils/decimal.js";

export const DependentStudentEvidence = z.strictObject({
  sourceTaxYear: z.enum(["2025", "2026"]), parentClaimReference: z.string().trim().min(1).optional(),
  studentDateOfBirth: z.string().refine(isActualDate).optional(),
  studentSsn: z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u).optional(),
  parentClaimedStudentConfirmed: z.boolean().nullish(), noQualifiedEducationExpensesConfirmed: z.literal(true).optional(),
  qualifyingChildConfirmed: z.literal(true), fullTimeFiveMonthsConfirmed: z.literal(true), noOtherIncomeOrEducationCreditConfirmed: z.literal(true),
});

export function verifyOrdinaryDependentStudent(proof: z.output<typeof DependentStudentEvidence>, year: number,
  student: { ssn: string; dateOfBirth: string }, wages: string, worksheet: string | undefined, wageReference: string, observed: string) {
  const actualClaim = proof.parentClaimedStudentConfirmed === true;
  if (proof.sourceTaxYear !== String(year) || !isActualDate(student.dateOfBirth) ||
      student.dateOfBirth <= `${year - 24}-12-31` || student.dateOfBirth > `${year - 19}-12-31` ||
      worksheet === undefined || !d(worksheet).eq(wages)) {
    throw new Error("Check the student's age and match the dependent earned-income worksheet to the original W-2.");
  }
  if (actualClaim) {
    if (observed <= `${year}-12-31` || !proof.parentClaimReference || proof.parentClaimReference === wageReference ||
        proof.studentSsn?.replaceAll("-", "") !== student.ssn.replaceAll("-", "") || proof.studentDateOfBirth !== student.dateOfBirth) {
      throw new Error("Reconcile the student named on the parent's return for the selected tax year.");
    }
  } else if (proof.noQualifiedEducationExpensesConfirmed !== true || proof.parentClaimReference || proof.studentSsn || proof.studentDateOfBirth) {
    throw new Error("Review education credits when no actual parental claim has been confirmed.");
  }
}
