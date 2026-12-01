/** Spec: spec/federal/form-5695-2026-template.yaml. Private draft review only. */
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateForm5695 } from "@/engine/forms/form-5695.js";
import { markReviewPdf } from "../../export-policy.js";
import { SCHEDULE_3_2026_CANDIDATE } from "./schedule-3-candidate.js";

const formPage = "topmostSubform[0].Page1[0].";

export const FORM_5695_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  mappingVersion: "2026.2-draft-candidate",
  sourceUrl: "https://www.irs.gov/pub/irs-dft/f5695--dft.pdf",
  sourceRevision: "Created 4/1/26",
  retrievedAt: "2026-12-01",
  sha256: "f01a8e0555c804f5fd9460ba9e19172549f8c311661ab8d0107bd560f63ea586",
  reviewStatus: "independent-review-pending",
  exportsEnabled: false,
  filingQualified: false,
  fields: Object.freeze({
    names: formPage + "f1_01[0]",
    ssn: formPage + "f1_02[0]",
    line1: formPage + "f1_3[0]",
    line2: formPage + "f1_4[0]",
    line3: formPage + "f1_5[0]",
    line4: formPage + "f1_6[0]",
  }),
  schedule3: Object.freeze({
    sha256: SCHEDULE_3_2026_CANDIDATE.sha256,
    line5a: formPage + "f1_07[0]",
  }),
});

const recordReference = z.string().trim().min(1);
const originalsSchema = z.strictObject({
  originalsConfirmed: z.literal(true),
  filedCarryforward: z.strictObject({
    taxYear: z.literal(2025),
    recordReference,
    line16: z.string().regex(/^[1-9]\d{0,14}$/),
  }),
  limitWorksheet: z.strictObject({
    taxYear: z.literal(2026),
    recordReference,
    line3: z.string().regex(/^(0|[1-9]\d{0,14})$/),
  }),
});

export async function renderPrivateForm56952026CarryforwardReview(
  rawOriginals: unknown,
  blank: Uint8Array,
): Promise<{ bytes: Uint8Array; schedule3Line5a: Decimal }> {
  const candidate = FORM_5695_2026_CANDIDATE;
  if (createHash("sha256").update(blank).digest("hex") !== candidate.sha256) {
    throw new Error("Unreviewed Form 5695 draft template revision.");
  }
  const originals = originalsSchema.safeParse(rawOriginals);
  if (!originals.success) {
    throw new Error("Form 5695 review requires confirmed filed 2025 and completed 2026 worksheet records.");
  }
  const { filedCarryforward, limitWorksheet } = originals.data;
  const taxLiabilityLimit = new Decimal(limitWorksheet.line3);
  const result = calculateForm5695({
    priorYearCarryforward: filedCarryforward.line16,
    carryforwardSourceTaxYear: filedCarryforward.taxYear,
    carryforwardConfirmed: true,
  }, { taxYear: candidate.taxYear, taxLiabilityLimit });

  const document = await PDFDocument.load(blank);
  const form = document.getForm();
  const { line1, line2, line3, line4 } = candidate.fields;
  form.getTextField(line1).setText(result.priorYearCarryforward.toFixed(0));
  form.getTextField(line2).setText(taxLiabilityLimit.toFixed(0));
  form.getTextField(line3).setText(result.residentialCleanEnergyCredit.toFixed(0));
  if (result.residentialCleanEnergyCarryforward.gt(0)) {
    form.getTextField(line4).setText(result.residentialCleanEnergyCarryforward.toFixed(0));
  }
  await markReviewPdf(document);
  return { bytes: await document.save(), schedule3Line5a: result.residentialCleanEnergyCredit };
}

export async function renderPrivateForm56952026Schedule3Review(
  rawOriginals: unknown,
  form5695Template: Uint8Array,
  schedule3Template: Uint8Array,
) {
  const { schedule3 } = FORM_5695_2026_CANDIDATE;
  const companionBytes = Uint8Array.from(schedule3Template);
  if (createHash("sha256").update(companionBytes).digest("hex") !== schedule3.sha256) {
    throw new Error("Unreviewed Schedule 3 template revision.");
  }

  const review = await renderPrivateForm56952026CarryforwardReview(rawOriginals, Uint8Array.from(form5695Template));
  const companion = await PDFDocument.load(companionBytes);
  companion.getForm().getTextField(schedule3.line5a).setText(review.schedule3Line5a.toFixed(0));
  await markReviewPdf(companion);
  return { ...review, schedule3: await companion.save() };
}
