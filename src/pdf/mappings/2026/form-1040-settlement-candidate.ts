/** Spec: spec/federal/form-1040-2026-settlement-draft.yaml. Private review only. */
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateForm8959 } from "@/engine/forms/form-8959.js";
import { calculateStandardDeduction } from "@/engine/forms/standard-deduction.js";
import { w2FederalEconomicIdentity } from "@/engine/forms/w2-state-local.js";
import { FEDERAL_2026_CONSTANTS, FEDERAL_2026_INDEXED } from "@/models/federal-2026-indexed.js";
import { DependentSchema, StandardDeductionFactsSchema, TaxpayerSchema, TaxYearInputSchema, W2Schema } from "@/models/inputs.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date.js";
import { d, roundDollar, zeroFloor } from "@/utils/decimal.js";
import { calculateRegularIncomeTax } from "@/utils/tax-math.js";
import { markReviewPdf } from "../../export-policy.js";

export const FORM_1040_2026_SETTLEMENT_CANDIDATE = Object.freeze({
  taxYear: 2026,
  mappingVersion: "2026.2-final-template-candidate",
  sourceUrl: "https://www.irs.gov/pub/irs-prior/f1040--2026.pdf",
  sourceRevision: "Created 11/17/26",
  sha256: "b9c7d6f6027374fdd5dc4688bd9c8b1098084fabe719910aa2607c8e897ee2ef",
  taxTableSourceUrl: "https://www.irs.gov/pub/irs-prior/p1040--2026.pdf",
  reviewStatus: "independent-review-pending",
  filingQualified: false,
  exportsEnabled: false,
});

const dollarsAndCents = z.string().regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,2})?$/u);
const originalZero = dollarsAndCents.refine(amount => d(amount).isZero());
const reference = z.string().trim().min(1);
const ssn = z.string().trim().regex(/^(?:\d{9}|\d{3}-\d{2}-\d{4})$/u)
  .transform(value => value.replaceAll("-", ""))
  .refine(value => !/^(?:000|666|9)|^\d{3}00|0000$/u.test(value));
const ein = z.string().trim().regex(/^(?:\d{9}|\d{2}-\d{7})$/u)
  .transform(value => value.replaceAll("-", "")).refine(value => value !== "000000000");
const ordinaryW2Schema = W2Schema.omit({ stateLocalSources: true }).strict().extend({
  wages: dollarsAndCents, federalWithheld: dollarsAndCents, medicareWages: dollarsAndCents, medicareWithheld: dollarsAndCents,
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
  taxYear: z.literal(FORM_1040_2026_SETTLEMENT_CANDIDATE.taxYear),
  canonicalInputSha256: z.string().regex(/^[a-f0-9]{64}$/u),
  originalW2: z.strictObject({
    sourceTaxYear: z.literal(FORM_1040_2026_SETTLEMENT_CANDIDATE.taxYear),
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

const specialW2Boxes = [
  "socialSecurityTips", "allocatedTips", "box10DependentCareBenefits", "box12CodeW", "box12CodeP", "box12CodeQ",
  "box12CodeD", "box12CodeE", "box12CodeF", "box12CodeG", "box12CodeH", "box12CodeS", "box12CodeAA",
  "box12CodeBB", "box12CodeEE", "box12CodeT", "box12CodeTP", "box12CodeTT",
] as const;

// The source-backed zeros remain in the diagnostic lines. Unsupported or absent
// attachments and unselected allocations stay blank on the physical review.
const printedFields = {
  "22": "f2_15", "24a": "f2_17", "24c": "f2_19", "25a": "Line25_ReadOrder[0].f2_20", "25d": "f2_23",
  "32a": "Line31-32_ReadOrder[0].f2_31", "32c": "f2_33", "33": "f2_34", "34": "f2_35", "35a": "f2_36", "37": "f2_40",
} as const;

function normalizeName(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
}

function projectSettlement(rawSources: unknown, rawWorkpaper: unknown) {
  const { taxYear } = FORM_1040_2026_SETTLEMENT_CANDIDATE;
  const sources = sourcesSchema.safeParse(rawSources);
  if (!sources.success) throw new Error("Form 1040 settlement review requires actual ordinary 2026 taxpayer and W-2 sources.");
  const workpaper = workpaperSchema.safeParse(rawWorkpaper);
  if (!workpaper.success) throw new Error("Form 1040 settlement review requires confirmed 2026 originals and each covered credit to equal zero.");
  const { taxpayer, standardDeductionFacts, w2 } = sources.data;
  const originals = workpaper.data;
  if (originals.canonicalInputSha256 !== createHash("sha256").update(JSON.stringify(sources.data)).digest("hex")) {
    throw new Error("Form 1040 settlement workpaper does not match the current source facts.");
  }
  if (taxpayer.taxYear !== taxYear || taxpayer.filingStatus !== "single" || taxpayer.spouse ||
      standardDeductionFacts.primaryDeathDate !== null || standardDeductionFacts.primaryBlind !== false ||
      standardDeductionFacts.primaryCanBeClaimedAsDependent !== false || standardDeductionFacts.shortTaxYear !== false ||
      standardDeductionFacts.nonresidentAlien !== false || standardDeductionFacts.dualStatusAlien !== false) {
    throw new Error("Form 1040 settlement review requires confirmed full-year ordinary single-filer originals.");
  }
  const { primary } = taxpayer;
  if (!isActualDate(primary.dateOfBirth) || primary.dateOfBirth > currentLocalCivilDate()) {
    throw new Error("Form 1040 settlement review requires an actual birth date on or before the observation date.");
  }
  const employeeId = ssn.safeParse(primary.ssn);
  const employerId = ein.safeParse(w2.employer.ein);
  const { originalEmployee, record: originalW2 } = originals.originalW2;
  const originalEmployerId = ein.safeParse(originalW2.employer.ein);
  if (w2.taxYear !== taxYear || originalW2.taxYear !== taxYear || w2.accountHolder !== "primary" || originalW2.accountHolder !== "primary" ||
      !employeeId.success || employeeId.data !== originalEmployee.ssn ||
      normalizeName(primary.firstName) !== normalizeName(originalEmployee.firstName) ||
      normalizeName(primary.lastName) !== normalizeName(originalEmployee.lastName) ||
      !employerId.success || !originalEmployerId.success || employerId.data !== originalEmployerId.data || !normalizeName(w2.employer.name) ||
      normalizeName(w2.employer.name) !== normalizeName(originalW2.employer.name) ||
      w2FederalEconomicIdentity(w2, taxYear) !== w2FederalEconomicIdentity(originalW2, taxYear)) {
    throw new Error("Form 1040 settlement review requires the original W-2 employee, employer, year, and federal boxes to match.");
  }
  if (specialW2Boxes.some(box => w2[box] !== undefined && !originalZero.safeParse(w2[box]).success) ||
      w2.treasuryTippedOccupationCodes?.length || w2.militaryService) {
    throw new Error("Form 1040 settlement review requires ordinary W-2 boxes and exact original amounts.");
  }

  const constants = FEDERAL_2026_CONSTANTS;
  const wages = d(w2.wages);
  const withholding = d(w2.federalWithheld);
  if (wages.lt(FEDERAL_2026_INDEXED.eitc.completedPhaseOutSingleHoH[0]) || wages.gt(constants.amt.exemption.single) || withholding.gt(wages) ||
      d(w2.medicareWages).gt(constants.additionalMedicareTax.threshold.single)) {
    throw new Error("Form 1040 settlement review is outside the bounded ordinary wage range.");
  }
  const standardDeduction = calculateStandardDeduction({ taxpayer, facts: standardDeductionFacts, constants });
  if (!standardDeduction.eligibleForStandardDeduction || standardDeduction.additionalBoxes !== 0) {
    throw new Error("Form 1040 settlement review requires eligibility for the ordinary base standard deduction.");
  }
  const zero = d(0);
  const ordinaryInput = TaxYearInputSchema.safeParse({ taxpayer, standardDeductionFacts, w2s: [w2] });
  if (!ordinaryInput.success) throw new Error("Form 1040 settlement review requires valid original payroll data.");
  const medicare = calculateForm8959(ordinaryInput.data, zero, taxpayer.filingStatus, constants);
  if (!medicare.additionalMedicareTax.isZero() || !medicare.withholdingCredit.isZero()) {
    throw new Error("Form 1040 settlement review does not cover additional Medicare tax or withholding.");
  }

  const netIncomeTax = calculateRegularIncomeTax(roundDollar(wages).minus(standardDeduction.standardDeduction), taxpayer.filingStatus, constants);
  const additionalTaxes = zero;
  const deferredTaxTransfer = zero;
  const totalTax = netIncomeTax.plus(additionalTaxes);
  const settlementTax = totalTax.plus(deferredTaxTransfer);
  const wagesWithholding = roundDollar(withholding);
  const totalWithholding = wagesWithholding;
  const estimatedPayments = zero;
  const { eic, actc, americanOpportunity, adoption } = originals.coveredCredits;
  const refundableCredits = d(eic).plus(actc).plus(americanOpportunity).plus(adoption);
  const excessCoveredCredits = zero;
  const netRefundableCredits = refundableCredits.minus(excessCoveredCredits);
  const payments = totalWithholding.plus(estimatedPayments).plus(netRefundableCredits);
  const overpayment = zeroFloor(payments.minus(settlementTax));
  const balance = zeroFloor(settlementTax.minus(payments));

  return {
    "22": netIncomeTax.toFixed(), "23": additionalTaxes.toFixed(),
    "24a": totalTax.toFixed(), "24b": deferredTaxTransfer.toFixed(), "24c": settlementTax.toFixed(),
    "25a": wagesWithholding.toFixed(), "25b": "0", "25c": "0", "25d": totalWithholding.toFixed(),
    "26": estimatedPayments.toFixed(), "27a": d(eic).toFixed(), "28": d(actc).toFixed(),
    "29": d(americanOpportunity).toFixed(), "30": d(adoption).toFixed(), "31": "0",
    "32a": refundableCredits.toFixed(), "32b": excessCoveredCredits.toFixed(), "32c": netRefundableCredits.toFixed(),
    "33": payments.toFixed(), "34": overpayment.gt(0) ? overpayment.toFixed() : undefined,
    "35a": originals.fullRefundRequested && overpayment.gt(0) ? overpayment.toFixed() : undefined,
    "37": balance.gt(0) ? balance.toFixed() : undefined,
  };
}

export async function renderPrivateForm10402026SettlementReview(rawSources: unknown, rawWorkpaper: unknown, template: Uint8Array) {
  const blank = Uint8Array.from(template);
  if (createHash("sha256").update(blank).digest("hex") !== FORM_1040_2026_SETTLEMENT_CANDIDATE.sha256) {
    throw new Error("Unreviewed Form 1040 template revision.");
  }
  const lines = projectSettlement(rawSources, rawWorkpaper);
  const pdf = await PDFDocument.load(blank);
  const form = pdf.getForm();
  for (const line of Object.keys(printedFields) as (keyof typeof printedFields)[]) {
    const amount = lines[line];
    if (amount !== undefined) form.getTextField(`topmostSubform[0].Page2[0].${printedFields[line]}[0]`).setText(amount);
  }
  await markReviewPdf(pdf);
  return { form1040: await pdf.save(), lines };
}
