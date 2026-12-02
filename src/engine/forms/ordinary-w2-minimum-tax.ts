import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { d } from "@/utils/decimal.js";
import { calculateForm6251 } from "./form-6251.js";

export const OrdinaryW2MinimumTaxSchema = z.strictObject({
  sourceReference: z.string().trim().min(1),
  noOptionExerciseConfirmed: z.literal(true),
  noOtherAmtAdjustmentsOrPreferencesConfirmed: z.literal(true),
  noSeparateForm6251CreditRequirementsConfirmed: z.literal(true),
});

export function singleWagesExceedAmtExemption(year: 2025 | 2026, wages: string): boolean {
  const constants = year === 2025 ? getConstants(year) : FEDERAL_2026_CONSTANTS;
  return d(wages).gt(constants.amt.exemption.single);
}

/** Reconciled single-filer wages with no additional preferences or credit filing triggers. */
export function checkOrdinaryW2MinimumTax(year: 2025 | 2026, agi: ReturnType<typeof d>,
  standardDeduction: ReturnType<typeof d>, regularTax: ReturnType<typeof d>) {
  const constants = year === 2025 ? getConstants(year) : FEDERAL_2026_CONSTANTS;
  const result = calculateForm6251({
    filingStatus: "single", taxableIncome: agi.minus(standardDeduction), isItemizing: false,
    totalDeductions: standardDeduction, standardDeductionAmount: standardDeduction, saltDeduction: d(0), regularTax,
  }, constants);
  if (!result.amti.eq(agi) || result.tentativeMinimumTax.gt(regularTax) || !result.amt.isZero()) {
    throw new Error("Review Form 6251 before preparing the federal filing copy.");
  }
  return result;
}
