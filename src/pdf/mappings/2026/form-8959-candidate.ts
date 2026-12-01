/** Spec: spec/federal/form-8959-2026-template.yaml. Private draft review only. */
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateForm8959 } from "@/engine/forms/form-8959.js";
import { calculateScheduleSE } from "@/engine/schedules/schedule-se.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { markReviewPdf } from "../../export-policy.js";
import { SCHEDULE_2_2026_FINAL_SOURCE } from "./schedule-2-final-source.js";

const printedField = (number: number) => `topmostSubform[0].Page1[0].f1_${number}[0]`;

export const FORM_8959_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  mappingVersion: "2026.2-draft-candidate",
  sourceUrl: "https://www.irs.gov/pub/irs-dft/f8959--dft.pdf",
  sourceRevision: "Created 5/27/26",
  retrievedAt: "2026-12-01",
  sha256: "8f663b2ca3dd052537a4d8aea4ae9aada0606b0f7dc7711fa8948489ef870d2f",
  reviewStatus: "independent-review-pending",
  exportsEnabled: false,
  filingQualified: false,
  fields: Object.freeze({
    "1": printedField(3), "4": printedField(6), "5": printedField(7), "6": printedField(8), "7": printedField(9),
    "12": printedField(14), "13": printedField(15), "14": printedField(16), "15": printedField(17),
    "16": printedField(18), "17": printedField(19), "18": printedField(20),
    "19": printedField(21), "20": printedField(22), "21": printedField(23), "22": printedField(24), "24": printedField(26),
  }),
  schedule2: Object.freeze({
    ...SCHEDULE_2_2026_FINAL_SOURCE,
    11: "form1[0].Page1[0].f1_22[0]",
    "17b": "form1[0].Page2[0].f2_12[0]",
  }),
});

const originalReference = z.string().trim().min(1);
const dollarsAndCents = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/);
const originalsSchema = z.strictObject({
  originalsConfirmed: z.literal(true),
  form1040AttachmentConfirmed: z.literal(true),
  noOtherMedicareTaxSourcesConfirmed: z.literal(true),
  ordinaryNecOnlyWithoutExpensesConfirmed: z.literal(true),
  regularScheduleSEWithoutExceptionsConfirmed: z.literal(true),
  w2: z.strictObject({ taxYear: z.literal(2026), recordReference: originalReference, box5: dollarsAndCents, box6: dollarsAndCents }),
  form1099Nec: z.strictObject({ taxYear: z.literal(2026), recordReference: originalReference, box1a: dollarsAndCents }),
  scheduleSE: z.strictObject({ taxYear: z.literal(2026), recordReference: originalReference, line6: z.string().regex(/^[1-9]\d{0,11}$/) }),
});

export async function renderPrivateForm89592026Schedule2Review(
  input: TaxYearInput,
  rawOriginals: unknown,
  blanks: { form8959: Uint8Array; schedule2: Uint8Array },
) {
  const candidate = FORM_8959_2026_CANDIDATE;
  const childBlank = Uint8Array.from(blanks.form8959);
  const parentBlank = Uint8Array.from(blanks.schedule2);
  if (createHash("sha256").update(childBlank).digest("hex") !== candidate.sha256
    || createHash("sha256").update(parentBlank).digest("hex") !== candidate.schedule2.sha256) {
    throw new Error("Unreviewed Form 8959 or Schedule 2 template revision.");
  }

  const originals = originalsSchema.safeParse(rawOriginals);
  const [w2] = input.w2s;
  if (!originals.success || input.taxpayer.taxYear !== 2026 || input.taxpayer.filingStatus !== "single"
    || input.w2s.length !== 1 || w2.taxYear !== 2026 || w2.accountHolder === "spouse"
    || input.form4137 || input.form4137ByOwner || input.form8919 || input.rrtaPayrollSources) {
    throw new Error("Form 8959 review requires the supported 2026 single-filer return and confirmed W-2, Form 1099-NEC and Schedule SE originals.");
  }
  const originalWages = new Decimal(originals.data.w2.box5);
  if (typeof w2.medicareWages !== "string" || typeof w2.medicareWithheld !== "string"
    || !originalWages.gt(0) || !originalWages.eq(w2.medicareWages)
    || !new Decimal(originals.data.w2.box6).eq(w2.medicareWithheld)) {
    throw new Error("Form 8959 review requires positive Box 5 and matching original W-2 Boxes 5 and 6.");
  }
  const [nec] = input.form1099Nec;
  const otherBusinessSchedules = input.scheduleC || input.scheduleF || input.form4562 || input.form2555
    || input.cryptoIncome || input.dependentCareBenefits;
  const otherBusinessIncome = input.scheduleK1.length || input.form1099Misc.length || input.form1099K?.length || input.formW2G?.length;
  if (input.form1099Nec.length !== 1 || nec.taxYear !== 2026 || nec.accountHolder !== "primary"
    || nec.originalForForm8919 || otherBusinessSchedules || otherBusinessIncome
    || !new Decimal(originals.data.form1099Nec.box1a).eq(nec.nonemployeeCompensation)) {
    throw new Error("Form 8959 review requires one matching original 2026 Form 1099-NEC and no other business sources.");
  }
  const scheduleSE = calculateScheduleSE(input, FEDERAL_2026_CONSTANTS);
  const earnings = scheduleSE.earningsSubjectToSETax;
  if (!scheduleSE.sourceFactsVerified || !earnings.eq(originals.data.scheduleSE.line6)) {
    throw new Error("Form 8959 review requires the completed Schedule SE line 6 to match the return calculation.");
  }
  const result = calculateForm8959(input, earnings, "single", FEDERAL_2026_CONSTANTS);
  const components = result.schedule2TaxComponents2026;
  if (!components) throw new Error("Form 8959 review requires the two 2026 tax components.");

  const [child, parent] = await Promise.all([PDFDocument.load(childBlank), PDFDocument.load(parentBlank)]);
  const childForm = child.getForm();
  for (const { line, value } of result.lines) {
    const field = candidate.fields[line as keyof typeof candidate.fields];
    if (field) childForm.getTextField(field).setText(value.toFixed(0));
  }
  const parentForm = parent.getForm();
  parentForm.getTextField(candidate.schedule2[11]).setText(components.additionalMedicareTaxOnSelfEmployment.toFixed(0));
  parentForm.getTextField(candidate.schedule2["17b"]).setText(components.additionalMedicareTaxOnWagesAndRRTA.toFixed(0));
  await Promise.all([markReviewPdf(child), markReviewPdf(parent)]);
  const [form8959, schedule2] = await Promise.all([child.save(), parent.save()]);
  return { form8959, schedule2 };
}
