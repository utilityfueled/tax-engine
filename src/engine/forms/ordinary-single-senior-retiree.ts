/** Spec: spec/federal/ordinary-single-senior-retiree-paper.yaml */
import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { TaxpayerSchema } from "@/models/inputs.js";
import { d, roundDollar, zeroFloor } from "@/utils/decimal.js";
import { isActualDate } from "@/utils/civil-date.js";
import { calculateRegularIncomeTax, regularIncomeTaxSource } from "@/utils/tax-math.js";
import type { OrdinaryW2Form1040Result } from "./form-1040-ordinary-w2-candidate.js";
import { calculateOrdinaryEmployerPension, PensionEvidence, PensionStatement } from "./ordinary-employer-pension.js";
import { reconcileRetirementBenefits, RetirementEvidence, RetirementStatement } from "./ordinary-retirement-benefits.js";
import { OrdinarySeniorWorksheet } from "./ordinary-w2-senior.js";
import { calculateStandardDeduction } from "./standard-deduction.js";
import { calculateSchedule1A } from "../schedules/schedule-1-a.js";

const cohort = z.strictObject({
  taxpayer: TaxpayerSchema,
  pension: z.strictObject({ statement: PensionStatement, evidence: PensionEvidence }),
  retirement: z.strictObject({ statement: RetirementStatement, evidence: RetirementEvidence }),
  schedule1A: OrdinarySeniorWorksheet,
  standardFacts: z.strictObject({
    primaryBlind: z.literal(false), primaryCanBeClaimedAsDependent: z.literal(false), primaryDeathDate: z.null(),
    nonresidentAlien: z.literal(false), dualStatusAlien: z.literal(false), shortTaxYear: z.literal(false),
  }),
  observedThrough: z.iso.date(),
});

export function calculateOrdinarySeniorRetiree(raw: z.input<typeof cohort>) {
  const { taxpayer, pension, retirement, schedule1A, standardFacts, observedThrough } = cohort.parse(raw);
  const { taxYear, primary, filingStatus } = taxpayer;
  const { evidence, statement } = pension;
  const references = [evidence.sourceReference, retirement.statement.accountReference, schedule1A.sourceReference]
    .map(reference => reference.trim().toLowerCase());
  if (taxYear !== 2025 || filingStatus !== "single" || taxpayer.spouse || taxpayer.dependents.length ||
      !isActualDate(observedThrough) || observedThrough < "2025-12-31" ||
      primary.employmentValidSsnIssuedByDueDate !== true || statement.iraSepSimple || evidence.copyBDelivery !== "local-copy-b" || schedule1A.sourceTaxYear !== 2025 ||
      new Set(references).size !== references.length || !/^\d{9}$/u.test(primary.ssn.replaceAll("-", ""))) {
    throw new Error("Review the 2025 single senior return and both original retirement statements.");
  }
  const { taxable: reportedPension } = calculateOrdinaryEmployerPension(
    taxpayer, statement, evidence, retirement.statement.accountReference, observedThrough,
  );
  const worksheet = reconcileRetirementBenefits(
    taxpayer, reportedPension.toFixed(), retirement.statement, retirement.evidence, evidence.sourceReference, true,
  );
  const reportedBenefits = roundDollar(worksheet.taxableBenefits);
  const agi = reportedPension.plus(reportedBenefits);
  const constants = getConstants(2025);
  // The regular standard deduction is added back for AMT. With no other
  // adjustments, using AGI as the bound is conservative even before Schedule 1-A.
  if (agi.gt(constants.amt.exemption.single)) throw new Error("Review Form 6251 before preparing this filing copy.");
  const standard = calculateStandardDeduction({ taxpayer, facts: standardFacts, constants });
  const enhanced = calculateSchedule1A({ taxpayer, agi, foreignExcludedIncome: d(0), facts: schedule1A, standardDeductionFacts: standardFacts });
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
  const withholding = roundDollar(d(statement.federalWithheld).plus(retirement.statement.federalWithheld));
  const refund = withholding.gt(tax) ? withholding.minus(tax).toFixed() : undefined;
  const due = tax.gt(withholding) ? tax.minus(withholding).toFixed() : undefined;
  const form1040: OrdinaryW2Form1040Result = {
    taxYear, authority: { annualInstructions: "final", taxTable: regularIncomeTaxSource(constants) },
    lines: {
      "5b": reportedPension.toFixed(), "6a": roundDollar(d(retirement.statement.netBenefits)).toFixed(),
      "6b": reportedBenefits.toFixed(), "9": agi.toFixed(), "11a": agi.toFixed(), "11b": agi.toFixed(),
      "12e": standard.standardDeduction.toFixed(), "13b": allowed.toFixed(),
      "14": totalDeductions.toFixed(), "15": taxable.toFixed(), "16": tax.toFixed(), "18": tax.toFixed(),
      "22": tax.toFixed(), "24": tax.toFixed(), "25b": withholding.toFixed(),
      "25d": withholding.toFixed(), "33": withholding.toFixed(), "34": refund, "35a": refund, "37": due,
    },
  };
  return { form1040, worksheet, senior };
}
