/** Spec: spec/federal/form-1040-ordinary-w2-candidate.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { z } from "zod";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS, FEDERAL_2026_INDEXED } from "@/models/federal-2026-indexed.js";
import { DependentSchema, StandardDeductionFactsSchema, TaxpayerSchema, TaxYearInputSchema, W2Schema } from "@/models/inputs.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar, zeroFloor } from "@/utils/decimal.js";
import { calculateRegularIncomeTax, regularIncomeTaxSource, type RegularIncomeTaxSource } from "@/utils/tax-math.js";
import { calculateForm8959 } from "./form-8959.js";
import { calculateStandardDeduction } from "./standard-deduction.js";
import { w2FederalEconomicIdentity } from "./w2-state-local.js";

const supportedYear = z.union([z.literal(2025), z.literal(2026)]);
const dollarsAndCents = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/u);
const originalZero = dollarsAndCents.refine(amount => d(amount).isZero());
const reference = z.string().trim().min(1);
const ssn = z.string().trim().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u)
  .transform(value => value.replaceAll("-", ""))
  .refine(value => !/^(?:000|666|9)|^\d{3}00|0000$/u.test(value));
const ein = z.string().trim().regex(/^(?:\d{9}|\d{2}-\d{7})$/u)
  .transform(value => value.replaceAll("-", "")).refine(value => value !== "000000000");

const ordinaryW2Schema = W2Schema.omit({ stateLocalSources: true }).strict().extend({
  wages: dollarsAndCents,
  federalWithheld: dollarsAndCents,
  medicareWages: dollarsAndCents,
  medicareWithheld: dollarsAndCents,
});
const sourcesSchema = z.strictObject({
  taxpayer: TaxpayerSchema.strict().safeExtend({ dependents: z.array(DependentSchema).length(0) }),
  standardDeductionFacts: StandardDeductionFactsSchema.pick({
    primaryBlind: true, primaryCanBeClaimedAsDependent: true, dualStatusAlien: true,
    nonresidentAlien: true, shortTaxYear: true, primaryDeathDate: true,
  }).strict(),
  w2: ordinaryW2Schema,
});
const workpaperSchema = z.strictObject({
  taxYear: supportedYear,
  canonicalInputSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  originalW2: z.strictObject({
    sourceTaxYear: supportedYear,
    sourceReference: reference,
    originalEmployee: z.strictObject({ firstName: reference, lastName: reference, ssn }),
    record: ordinaryW2Schema,
  }),
  settlementWorkpaperReference: reference,
  reconciledCurrentYearOriginalsConfirmed: z.literal(true),
  onlyOrdinaryWagesAndWithholdingConfirmed: z.literal(true),
  noQualifyingEicChildConfirmed: z.literal(true),
  noOtherTaxDeductionsCreditsOrPaymentsConfirmed: z.literal(true),
  noSection1062ElectionOrTransferConfirmed: z.literal(true),
  coveredCredits: z.strictObject({
    eic: originalZero, actc: originalZero, americanOpportunity: originalZero, adoption: originalZero,
  }),
  fullRefundRequested: z.boolean(),
});

export type OrdinaryW2Form1040Sources = z.input<typeof sourcesSchema>;
export type OrdinaryW2Form1040Workpaper = z.input<typeof workpaperSchema>;
type OrdinaryW2Form1040Line =
  | "1a" | "1z" | "9" | "10" | "11a" | "11b" | "12e" | "14" | "15" | "16" | "17" | "18" | "21" | "22" | "23"
  | "24" | "24a" | "24b" | "24c" | "25a" | "25b" | "25c" | "25d" | "26" | "27a" | "28" | "29" | "30" | "31"
  | "32" | "32a" | "32b" | "32c" | "33" | "34" | "35a" | "37";
export interface OrdinaryW2Form1040Result {
  taxYear: 2025 | 2026;
  authority: {
    annualInstructions: "final" | "awaiting-final";
    taxTable: RegularIncomeTaxSource;
  };
  lines: Readonly<Partial<Record<OrdinaryW2Form1040Line, string | undefined>>>;
}

const specialW2Boxes = [
  "socialSecurityTips", "allocatedTips", "box10DependentCareBenefits", "box12CodeW", "box12CodeP", "box12CodeQ",
  "box12CodeD", "box12CodeE", "box12CodeF", "box12CodeG", "box12CodeH", "box12CodeS", "box12CodeAA",
  "box12CodeBB", "box12CodeEE", "box12CodeT", "box12CodeTP", "box12CodeTT",
] as const;

function normalizeName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
}

function readSources(rawSources: unknown) {
  const sources = sourcesSchema.safeParse(rawSources);
  if (!sources.success) throw new Error("Form 1040 requires actual ordinary taxpayer and W-2 sources.");
  return sources.data;
}

function sourceDigest(sources: z.output<typeof sourcesSchema>): string {
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(sources))));
}

/** Bind a privately retained workpaper to the current schema-normalized source facts. */
export function digestOrdinaryW2Form1040Sources(rawSources: unknown): string {
  return sourceDigest(readSources(rawSources));
}

function hasSpecialPayroll(w2: z.output<typeof ordinaryW2Schema>): boolean {
  return specialW2Boxes.some(box => w2[box] !== undefined && !originalZero.safeParse(w2[box]).success) ||
    Boolean(w2.treasuryTippedOccupationCodes?.length || w2.militaryService);
}

/** Project printed amounts for the finite one-W-2, base-standard-deduction cohort. */
export function calculateOrdinaryW2Form1040(rawSources: unknown, rawWorkpaper: unknown, observedThrough: string): OrdinaryW2Form1040Result {
  const sources = readSources(rawSources);
  const workpaper = workpaperSchema.safeParse(rawWorkpaper);
  if (!workpaper.success) throw new Error("Form 1040 requires confirmed originals and each covered credit to equal zero.");
  const { taxpayer, standardDeductionFacts, w2 } = sources;
  const originals = workpaper.data;
  const { taxYear } = originals;
  if (originals.canonicalInputSha256 !== sourceDigest(sources)) {
    throw new Error("Form 1040 workpaper does not match the current source facts.");
  }
  if (taxpayer.taxYear !== taxYear || taxpayer.filingStatus !== "single" || taxpayer.spouse ||
      standardDeductionFacts.primaryDeathDate !== null || standardDeductionFacts.primaryBlind !== false ||
      standardDeductionFacts.primaryCanBeClaimedAsDependent !== false || standardDeductionFacts.shortTaxYear !== false ||
      standardDeductionFacts.nonresidentAlien !== false || standardDeductionFacts.dualStatusAlien !== false) {
    throw new Error("Form 1040 requires confirmed full-year ordinary single-filer originals.");
  }
  const { primary } = taxpayer;
  if (!isActualDate(observedThrough) || !isActualDate(primary.dateOfBirth) ||
      primary.dateOfBirth > observedThrough || primary.dateOfBirth > `${taxYear}-12-31`) {
    throw new Error("Form 1040 requires an actual birth date by the observation date and tax-year end.");
  }
  const employeeId = ssn.safeParse(primary.ssn);
  const employerId = ein.safeParse(w2.employer.ein);
  const { sourceTaxYear, originalEmployee, record: originalW2 } = originals.originalW2;
  const originalEmployerId = ein.safeParse(originalW2.employer.ein);
  if (sourceTaxYear !== taxYear || w2.taxYear !== taxYear || originalW2.taxYear !== taxYear ||
      w2.accountHolder !== "primary" || originalW2.accountHolder !== "primary" ||
      !employeeId.success || employeeId.data !== originalEmployee.ssn ||
      normalizeName(primary.firstName) !== normalizeName(originalEmployee.firstName) ||
      normalizeName(primary.lastName) !== normalizeName(originalEmployee.lastName) ||
      !employerId.success || !originalEmployerId.success || employerId.data !== originalEmployerId.data ||
      !normalizeName(w2.employer.name) || normalizeName(w2.employer.name) !== normalizeName(originalW2.employer.name) ||
      w2FederalEconomicIdentity(w2, taxYear) !== w2FederalEconomicIdentity(originalW2, taxYear)) {
    throw new Error("Form 1040 requires the original W-2 employee, employer, year, and federal boxes to match.");
  }
  if (hasSpecialPayroll(w2) || hasSpecialPayroll(originalW2)) throw new Error("Form 1040 requires ordinary W-2 boxes and exact original amounts.");

  const constants = taxYear === 2025 ? getConstants(taxYear) : FEDERAL_2026_CONSTANTS;
  const wages = d(w2.wages);
  const withholding = d(w2.federalWithheld);
  // Final 2025 Publication 596 sets the first ineligible childless Single amount.
  const childlessEicEnd = taxYear === 2025 ? d("19104") : FEDERAL_2026_INDEXED.eitc.completedPhaseOutSingleHoH[0];
  if (wages.lt(childlessEicEnd) || wages.gt(constants.amt.exemption.single) || withholding.gt(wages) ||
      d(w2.medicareWages).gt(constants.additionalMedicareTax.threshold.single)) {
    throw new Error("Form 1040 sources are outside the bounded ordinary wage range.");
  }
  const standard = calculateStandardDeduction({ taxpayer, facts: standardDeductionFacts, constants });
  if (!standard.eligibleForStandardDeduction || standard.additionalBoxes !== 0) {
    throw new Error("Form 1040 requires eligibility for the ordinary base standard deduction.");
  }
  const ordinaryInput = TaxYearInputSchema.safeParse({ taxpayer, standardDeductionFacts, w2s: [w2] });
  if (!ordinaryInput.success) throw new Error("Form 1040 requires valid original payroll data.");
  const medicare = calculateForm8959(ordinaryInput.data, d(0), taxpayer.filingStatus, constants);
  if (!medicare.additionalMedicareTax.isZero() || !medicare.withholdingCredit.isZero()) {
    throw new Error("Form 1040 does not cover additional Medicare tax or withholding.");
  }

  const reportedWages = roundDollar(wages);
  const taxable = zeroFloor(reportedWages.minus(standard.standardDeduction));
  const tax = roundDollar(calculateRegularIncomeTax(taxable, taxpayer.filingStatus, constants));
  const payments = roundDollar(withholding);
  const overpayment = payments.gt(tax) ? payments.minus(tax).toFixed() : undefined;
  const owing = tax.gt(payments) ? tax.minus(payments).toFixed() : undefined;
  const income = reportedWages.toFixed();
  const deduction = standard.standardDeduction.toFixed();
  const assessed = tax.toFixed();
  const paid = payments.toFixed();
  return {
    taxYear,
    authority: { annualInstructions: taxYear === 2025 ? "final" : "awaiting-final", taxTable: regularIncomeTaxSource(constants) },
    lines: {
      "1a": income, "1z": income, "9": income, "10": "0", "11a": income, "11b": income,
      "12e": deduction, "14": deduction, "15": taxable.toFixed(), "16": assessed, "17": "0", "18": assessed,
      "21": "0", "22": assessed, "23": "0",
      ...(taxYear === 2025 ? { "24": assessed, "32": "0" } : { "24a": assessed, "24b": "0", "24c": assessed, "32a": "0", "32b": "0", "32c": "0" }),
      "25a": paid, "25b": "0", "25c": "0", "25d": paid, "26": "0", "27a": "0", "28": "0", "29": "0", "30": "0", "31": "0",
      "33": paid, "34": overpayment, "35a": originals.fullRefundRequested ? overpayment : undefined, "37": owing,
    },
  };
}
