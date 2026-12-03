/** Spec: spec/federal/ordinary-single-senior-retiree-paper.yaml */
import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { TaxpayerSchema } from "@/models/inputs.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { isActualDate } from "@/utils/civil-date.js";
import { regularIncomeTaxSource } from "@/utils/tax-math.js";
import type { OrdinaryW2Form1040Result } from "./form-1040-ordinary-w2-candidate.js";
import { calculateOrdinaryEmployerPension, PensionEvidence, PensionStatement } from "./ordinary-employer-pension.js";
import { reconcileRetirementBenefits, RetirementEvidence, RetirementStatement } from "./ordinary-retirement-benefits.js";
import { OrdinarySeniorWorksheet } from "./ordinary-w2-senior.js";
import { figureOrdinarySeniorRetireeAmounts } from "./ordinary-single-senior-retiree-amounts.js";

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
  const constants = getConstants(2025);
  const { reportedBenefits, agi, standardDeduction, senior, allowed, totalDeductions, taxable, tax, withholding, refund, due } =
    figureOrdinarySeniorRetireeAmounts({ taxpayer, constants, standardDeductionFacts: standardFacts, schedule1A,
      reportedPension, worksheetTaxableBenefits: worksheet.taxableBenefits, pensionWithholding: statement.federalWithheld,
      benefitsWithholding: retirement.statement.federalWithheld });
  const form1040: OrdinaryW2Form1040Result = {
    taxYear, authority: { annualInstructions: "final", taxTable: regularIncomeTaxSource(constants) },
    lines: {
      "5b": reportedPension.toFixed(), "6a": roundDollar(d(retirement.statement.netBenefits)).toFixed(),
      "6b": reportedBenefits.toFixed(), "9": agi.toFixed(), "11a": agi.toFixed(), "11b": agi.toFixed(),
      "12e": standardDeduction.toFixed(), "13b": allowed.toFixed(),
      "14": totalDeductions.toFixed(), "15": taxable.toFixed(), "16": tax.toFixed(), "18": tax.toFixed(),
      "22": tax.toFixed(), "24": tax.toFixed(), "25b": withholding.toFixed(),
      "25d": withholding.toFixed(), "33": withholding.toFixed(), "34": refund.gt(0) ? refund.toFixed() : undefined, "35a": refund.gt(0) ? refund.toFixed() : undefined,
      "37": due.gt(0) ? due.toFixed() : undefined,
    },
  };
  return { form1040, worksheet, senior };
}
