import { z } from "zod";
import { isActualDate } from "@/utils/civil-date.js";
import { d } from "@/utils/decimal.js";

const reference = z.string().trim().min(1);
export const DependentStudentEvidence = z.strictObject({
  sourceTaxYear: z.enum(["2025", "2026"]), parentClaimReference: reference, schoolRecordReference: reference,
  parentReturnFiledOn: z.string().refine(isActualDate), studentDateOfBirth: z.string().refine(isActualDate),
  studentSsn: z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u),
  parentClaimedStudentConfirmed: z.literal(true), qualifyingChildConfirmed: z.literal(true),
  fullTimeFiveMonthsConfirmed: z.literal(true), noOtherIncomeOrEducationCreditConfirmed: z.literal(true),
});

export function verifyOrdinaryDependentStudent(proof: z.output<typeof DependentStudentEvidence>, year: number,
  student: { ssn: string; dateOfBirth: string }, wages: string, worksheet: string | undefined, wageReference: string, observed: string) {
  if (proof.sourceTaxYear !== String(year) || proof.studentSsn.replaceAll("-", "") !== student.ssn.replaceAll("-", "") ||
      proof.studentDateOfBirth !== student.dateOfBirth || student.dateOfBirth <= `${year - 24}-12-31` ||
      student.dateOfBirth > `${year - 19}-12-31` || proof.parentReturnFiledOn <= `${year}-12-31` ||
      proof.parentReturnFiledOn > observed || new Set([proof.parentClaimReference, proof.schoolRecordReference, wageReference]).size !== 3 ||
      worksheet === undefined || !d(worksheet).eq(wages)) {
    throw new Error("Match the student's identity, earned-income worksheet and same-year parental claim to the original records.");
  }
}
