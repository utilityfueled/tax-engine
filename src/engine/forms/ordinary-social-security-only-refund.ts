/** Spec: spec/federal/ordinary-social-security-only-refund.yaml */
import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { TaxpayerSchema } from "@/models/inputs.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { regularIncomeTaxSource } from "@/utils/tax-math.js";
import { calculateSchedule1A } from "../schedules/schedule-1-a.js";
import type { OrdinaryW2Form1040Result } from "./form-1040-ordinary-w2-candidate.js";
import { reconcileRetirementBenefits, RetirementEvidence, RetirementStatement } from "./ordinary-retirement-benefits.js";
import { calculateStandardDeduction } from "./standard-deduction.js";

const refundSources = z.strictObject({
  taxpayer: TaxpayerSchema,
  standardFacts: z.strictObject({
    primaryBlind: z.boolean(), primaryCanBeClaimedAsDependent: z.literal(false), primaryDeathDate: z.null(),
    nonresidentAlien: z.literal(false), dualStatusAlien: z.literal(false), shortTaxYear: z.literal(false),
  }),
  retirement: z.strictObject({ statement: RetirementStatement, evidence: RetirementEvidence }),
  checkedAllSourcesThrough: z.literal("2025-12-31"),
});

export function calculateOrdinarySocialSecurityOnlyRefund(raw: unknown) {
  const { taxpayer, standardFacts, retirement, checkedAllSourcesThrough } = refundSources.parse(raw);
  const { taxYear, filingStatus, primary } = taxpayer;
  if (taxYear !== 2025 || filingStatus !== "single" || taxpayer.spouse || taxpayer.dependents.length ||
      !isActualDate(primary.dateOfBirth) || !primary.firstName.trim() || !primary.lastName.trim()) {
    throw new Error("Confirm one single resident taxpayer, no dependents and all income sources for 2025.");
  }
  if (!d(retirement.statement.benefitsRepaid).isZero()) throw new Error("Reconcile Social Security repayments before preparing this return.");
  // This calculation admits only an SSA-1099 and no other source. The existing
  // owner/statement reconciliation also checks that the exact amounts tie.
  const worksheet = reconcileRetirementBenefits(taxpayer, "0", retirement.statement, retirement.evidence, "", true);
  if (!worksheet.taxableBenefits.isZero()) throw new Error("Review taxable benefits before preparing this refund return.");
  const exactWithholding = d(retirement.statement.federalWithheld);
  const withholding = roundDollar(exactWithholding);
  if (!withholding.gt(0)) throw new Error("This refund copy requires positive whole-dollar federal withholding from Box 6.");

  const constants = getConstants(taxYear);
  const standard = calculateStandardDeduction({ taxpayer, facts: standardFacts, constants, asOfDate: checkedAllSourcesThrough });
  const seniorAge = primary.dateOfBirth <= "1961-01-01";
  if (seniorAge && primary.employmentValidSsnIssuedByDueDate === undefined) throw new Error("Confirm the senior's Social Security number eligibility.");
  const seniorSsn = primary.employmentValidSsnIssuedByDueDate === true;
  const schedule1A = seniorAge && seniorSsn ? calculateSchedule1A({ taxpayer, agi: d(0), foreignExcludedIncome: d(0),
    standardDeductionFacts: standardFacts, facts: { primarySsnEligible: true, spouseSsnEligible: false, seniorOwners: ["primary"],
      excludedPuertoRicoIncome: "0", form4563Exclusion: "0", employeeTips: [], businessTips: [], overtime: [], vehicleLoans: [] } }) : undefined;
  const enhancedDeduction = roundDollar(schedule1A?.seniorDeduction ?? d(0));
  const refund = withholding.toFixed();
  const form1040: OrdinaryW2Form1040Result = {
    taxYear, authority: { annualInstructions: "final", taxTable: regularIncomeTaxSource(constants) },
    ...(standardFacts.primaryBlind ? { primaryBlind: true as const } : {}),
    lines: { "6a": roundDollar(d(retirement.statement.netBenefits)).toFixed(), "6b": "0", "9": "0", "11a": "0", "11b": "0",
      "12e": standard.standardDeduction.toFixed(), "13b": schedule1A ? enhancedDeduction.toFixed() : undefined,
      "14": standard.standardDeduction.plus(enhancedDeduction).toFixed(), "15": "0", "16": "0", "18": "0", "22": "0", "24": "0",
      "25b": refund, "25d": refund, "33": refund, "34": refund, "35a": refund },
  };
  return { form1040, worksheet, exactWithholding, schedule1A, seniorAge };
}
