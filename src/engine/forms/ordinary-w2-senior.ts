/** Spec: spec/federal/ordinary-w2-senior-paper.yaml */
import {d} from "@/utils/decimal.js";
import { z } from "zod";
import { Schedule1ASchema, TaxYearInputSchema } from "@/models/inputs.js";
import { calculateWageSchedule1A, ordinarySchedule1AFields } from "./ordinary-w2-schedule-1a.js";

export const SeniorEvidence = z.strictObject({
  sourceTaxYear: z.enum(["2025", "2026"]),
  dateOfBirth: z.string(),
  ssn: z.string().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u),
  identityReference: z.string().trim().min(1),
  noForeignExclusionsConfirmed: z.literal(true),
  noOtherItemsExceptSeniorConfirmed: z.literal(true),
});

export const OrdinarySeniorWorksheet = Schedule1ASchema.strict().safeExtend({
  ...ordinarySchedule1AFields, overtime: z.tuple([]), seniorOwners: z.tuple([z.literal("primary")]),
});

export function calculateOrdinarySeniorDeduction(input: z.input<typeof TaxYearInputSchema>, evidence: z.output<typeof SeniorEvidence>,
  wageReference: string, additionalTaxableIncome = d(0)) {
  const canonical = TaxYearInputSchema.parse(input);
  const worksheet = OrdinarySeniorWorksheet.parse(canonical.schedule1A);
  const { primary, taxYear } = canonical.taxpayer;
  const separateReferences = new Set([evidence.identityReference, wageReference, worksheet.sourceReference].map(ref => ref.trim().toLowerCase()));
  if (canonical.w2s.length !== 1 || taxYear !== worksheet.sourceTaxYear || evidence.sourceTaxYear !== String(taxYear)
    || primary.dateOfBirth !== evidence.dateOfBirth || primary.ssn.replaceAll("-", "") !== evidence.ssn.replaceAll("-", "")
    || separateReferences.size !== 3 || canonical.standardDeductionFacts?.primaryDeathDate !== null) {
    throw new Error("Reconcile the birth record, Social Security card, annual W-2 and MAGI worksheet for the living primary taxpayer.");
  }
  const result = calculateWageSchedule1A(canonical, additionalTaxableIncome);
  if (!result.sourceFactsVerified || !result.schedule1A.seniorDeduction.gt(0)
    || !result.schedule1A.totalDeduction.eq(result.schedule1A.seniorDeduction)) {
    throw new Error("Verify the taxpayer’s age, SSN eligibility and enhanced senior deduction.");
  }
  const { magi, seniorPhaseoutReduction, seniorDeduction } = result.schedule1A;
  return { magi, excess: magi.minus(75000), reduction: seniorPhaseoutReduction, allowed: seniorDeduction };
}
