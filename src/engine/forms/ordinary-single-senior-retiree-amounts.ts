/** Spec: spec/federal/ordinary-single-senior-retiree-paper.yaml */
import type { Decimal } from "decimal.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { d, roundDollar, zeroFloor } from "@/utils/decimal.js";
import { calculateRegularIncomeTax } from "@/utils/tax-math.js";
import { calculateStandardDeduction } from "./standard-deduction.js";
import { calculateSchedule1A } from "../schedules/schedule-1-a.js";

type RetireeAmounts = Pick<TaxYearInput, "taxpayer" | "standardDeductionFacts"> & {
  constants: NonNullable<Parameters<typeof calculateStandardDeduction>[0]["constants"]>;
  schedule1A: NonNullable<TaxYearInput["schedule1A"]>;
  reportedPension: Decimal;
  worksheetTaxableBenefits: Decimal;
  pensionWithholding: string;
  benefitsWithholding: string;
};

/** Shared arithmetic after the caller checks the cohort, actual sources and authority. */
export function figureOrdinarySeniorRetireeAmounts({ taxpayer, constants, standardDeductionFacts, schedule1A,
  reportedPension, worksheetTaxableBenefits, pensionWithholding, benefitsWithholding }: RetireeAmounts) {
  const reportedBenefits = roundDollar(worksheetTaxableBenefits);
  const agi = reportedPension.plus(reportedBenefits);
  // The regular standard deduction is added back for AMT. With no other
  // adjustments, using AGI as the bound is conservative even before Schedule 1-A.
  if (agi.gt(constants.amt.exemption.single)) throw new Error("Review Form 6251 before calculating this return.");
  const standard = calculateStandardDeduction({ taxpayer, facts: standardDeductionFacts, constants });
  const enhanced = calculateSchedule1A({ taxpayer, agi, foreignExcludedIncome: d(0), facts: schedule1A, standardDeductionFacts });
  if (!standard.eligibleForStandardDeduction || standard.additionalBoxes !== 1 ||
      !enhanced.seniorDeduction.gt(0) || !enhanced.totalDeduction.eq(enhanced.seniorDeduction)) {
    throw new Error("Verify the age and qualifying Social Security number for the senior deductions.");
  }
  const senior = {
    magi: enhanced.magi, excess: zeroFloor(enhanced.magi.minus(75000)),
    reduction: enhanced.seniorPhaseoutReduction, allowed: enhanced.seniorDeduction,
  };
  const allowed = roundDollar(senior.allowed);
  const totalDeductions = standard.standardDeduction.plus(allowed);
  const taxable = zeroFloor(agi.minus(totalDeductions));
  const tax = roundDollar(calculateRegularIncomeTax(taxable, "single", constants));
  const withholding = roundDollar(d(pensionWithholding).plus(benefitsWithholding));
  return { reportedBenefits, agi, standardDeduction: standard.standardDeduction, senior, allowed, totalDeductions, taxable,
    tax, withholding, refund: zeroFloor(withholding.minus(tax)), due: zeroFloor(tax.minus(withholding)) };
}
