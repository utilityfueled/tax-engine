/** Spec: spec/federal/schedule-3-2026-template.yaml. Private review only. */
import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import { calculateForm1062, type Form1062Input } from "@/engine/forms/form-1062.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { markReviewPdf } from "../../export-policy.js";

const page1 = "topmostSubform[0].Page1[0].";
export const SCHEDULE_3_2026_CANDIDATE = Object.freeze({
  taxYear: 2026,
  mappingVersion: "2026.1-private-candidate",
  sourceUrl: "https://www.irs.gov/pub/irs-pdf/f1040s3.pdf",
  sourceRevision: "Created 4/27/26",
  retrievedAt: "2026-12-01",
  sha256: "86c6d0c15c80a287c61cbc01fa9c15690aaa4bec6f4d5a918eef2c3b1703f92c",
  reviewStatus: "independent-review-pending",
  exportsEnabled: false,
  filingQualified: false,
  fields: Object.freeze({
    line12: page1 + "f1_29[0]",
    line13e: page1 + "f1_34[0]",
    line14: page1 + "f1_37[0]",
    line15: page1 + "f1_38[0]",
  }),
});

const reference = z.string().trim().min(1);
const amount = z.string().regex(/^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/u);
const completedOriginal = z.strictObject({
  taxYear: z.literal(2026), returnReference: reference, sourceReference: reference, confirmed: z.literal(true),
});
const workpaperSchema = z.strictObject({
  taxYear: z.literal(2026),
  returnReference: reference,
  noPartICreditsConfirmed: z.literal(true),
  noOtherPartIIPaymentsConfirmed: z.literal(true),
  completedForm1062: completedOriginal.extend({ line5: amount, line7: amount, line13: amount, line14: amount }),
  completedForm4136: completedOriginal.extend({ line17: amount }).nullable(),
});

export async function renderPrivateSchedule32026Section1062Review(
  rawWorkpaper: unknown,
  form1062Facts: Form1062Input,
  blank: Uint8Array,
) {
  const candidate = SCHEDULE_3_2026_CANDIDATE;
  const template = Uint8Array.from(blank);
  if (createHash("sha256").update(template).digest("hex") !== candidate.sha256) {
    throw new Error("Unreviewed 2026 Schedule 3 template revision.");
  }
  const workpaper = workpaperSchema.safeParse(rawWorkpaper);
  if (!workpaper.success) {
    throw new Error("Schedule 3 requires confirmed 2026 transfer originals and a complete credit and payment review.");
  }
  const { returnReference, completedForm1062, completedForm4136 } = workpaper.data;
  if (completedForm1062.returnReference !== returnReference ||
    (completedForm4136 && (completedForm4136.returnReference !== returnReference ||
      completedForm4136.sourceReference === completedForm1062.sourceReference))) {
    throw new Error("Schedule 3 requires distinct originals from the same 2026 return.");
  }
  const transfer = calculateForm1062(form1062Facts);
  const calculated = new Map(transfer.lines.map(({ line, value }) => [line, value]));
  if (["4a", "4b", "4c", "4d", "12a", "12b", "12c", "12d"].some(line => !calculated.get(line)?.isZero())) {
    throw new Error("Schedule 3 Part I credits are outside this private review.");
  }
  for (const line of ["5", "7", "13", "14"] as const) {
    if (!calculated.get(line)?.eq(completedForm1062[`line${line}`])) {
      throw new Error(`Schedule 3 transfer does not match original Form 1062 line ${line}.`);
    }
  }

  const fuelCredit = completedForm4136 ? d(completedForm4136.line17) : undefined;
  const otherPayments = transfer.applicableNetTaxLiability;
  const form1040Line31 = otherPayments.plus(fuelCredit ?? 0);
  const document = await PDFDocument.load(template);
  await markReviewPdf(document);
  const form = document.getForm();
  const { line12, line13e, line14, line15 } = candidate.fields;
  if (fuelCredit !== undefined) form.getTextField(line12).setText(roundDollar(fuelCredit).toFixed());
  form.getTextField(line13e).setText(roundDollar(otherPayments).toFixed());
  form.getTextField(line14).setText(roundDollar(otherPayments).toFixed());
  form.getTextField(line15).setText(roundDollar(form1040Line31).toFixed());
  return { bytes: await document.save(), form1040Line31 };
}
