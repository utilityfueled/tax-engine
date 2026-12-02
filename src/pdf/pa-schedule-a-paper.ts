/** Private official PA-40 Schedule A (04-25). Spec: spec/state/pa-ordinary-w2-private-paper.yaml. */
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFButton, PDFCheckBox, PDFDocument, PDFName } from "pdf-lib";
import type { PAScheduleAResult } from "@/engine/state/pa-schedule-a.js";
import { flattenForm } from "./flatten-form.js";
import { PA_ORDINARY_A_FIELDS as fields } from "./mappings/2025/pa-ordinary-schedule-a-fields.js";
import { preparePA40OfficialWidget, selectPA40OfficialWidget } from "./mappings/2025/pa-40-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

/** PA-40 A (EX) 04-25 (FI), downloaded from pa.gov (forms/blank/2025/pa-schedule-a.pdf). */
export const PA_SCHEDULE_A_TEMPLATE_SHA256 = "dd32da96a856d033725e772c9a7dc4339131b4abe776e4caa4e7de722c0cbfce";

/** The description the Schedule A instructions give for a nonresident period's interest on Line 8. */
export const PA_NONRESIDENCY_PERIOD_INTEREST = "NON-RESIDENCY PERIOD INTEREST";

/** Sixteen whole-dollar lines, each computed by the engine from the rounded lines above it. */
export function paScheduleAPaperLines(schedule: PAScheduleAResult) {
  return [schedule.line1, schedule.line2, schedule.line3, schedule.line4, schedule.line5, schedule.line6, schedule.line7, schedule.line8,
    schedule.line9, schedule.line10, schedule.line11, schedule.line12, schedule.line13, schedule.line14, schedule.line15, schedule.line16]
    .map(value => value.toFixed(0));
}

/** Fills page one of the official Schedule A for the taxpayer oval and returns it flattened, without review marks. */
export async function fillPAScheduleAPaper(args: { template: Uint8Array; name: string; ssn: string; schedule: PAScheduleAResult }) {
  if (bytesToHex(sha256(args.template)) !== PA_SCHEDULE_A_TEMPLATE_SHA256) throw new Error("Unexpected final 2025 PA Schedule A template revision.");
  const lines = paScheduleAPaperLines(args.schedule);
  const doc = await PDFDocument.load(args.template);
  removeTrustedTemplateLegacyFormData(doc);
  const form = doc.getForm();
  const write = await officialPaperTextWriter(doc);
  for (const field of form.getFields()) {
    const screenOnlyButton = field instanceof PDFButton && field.acroField.getWidgets().every(widget => (widget.getFlags() & 4) === 0);
    if (screenOnlyButton) form.removeField(field);
    else if (field instanceof PDFCheckBox) preparePA40OfficialWidget(form, field.getName());
  }
  write(fields.name, args.name);
  write(fields.ssn, args.ssn);
  // Schedule A instructions: "Complete the taxpayer oval to indicate the interest income reported is from the taxpayer".
  selectPA40OfficialWidget(form, fields.owner, "1");
  fields.lines.forEach((field, index) => write(field, lines[index] ?? "0"));
  if (!args.schedule.line8.isZero()) write("8. Description", PA_NONRESIDENCY_PERIOD_INTEREST);
  await flattenForm(form, { requireCurrentAppearances: true });
  for (const page of doc.getPages()) page.node.delete(PDFName.of("Annots"));
  return { doc, lines };
}
