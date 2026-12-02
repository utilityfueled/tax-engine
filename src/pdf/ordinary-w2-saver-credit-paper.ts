import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import type { Form8880Result } from "@/engine/forms/form-8880.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { flattenForm } from "./flatten-form.js";
import { FORM_8880_FIELDS, FORM_8880_WORKSHEET_FIELDS, SCHEDULE_3_2025_FIELDS } from "./mappings/saver-credit-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const templates = {
  2025: {
    form8880: "ba2b28770bc82d318ab0b884e56a572771030ce1a3ec80d85bafd2eea3a2778e",
    schedule3: "008cfd3fe3ebd0860452069b90fd0a3d53dda6dd8a5d870278370aa899a63f82",
  },
  2026: {
    form8880: "a85be44f0743eb3c4df9cb7523b452553275fc6725e6cf9ad28b63c7354a4802",
    schedule3: "86c6d0c15c80a287c61cbc01fa9c15690aaa4bec6f4d5a918eef2c3b1703f92c",
  },
};
type SaverPaperInput = {
  year: 2025 | 2026;
  name: string;
  ssn: string;
  taxBeforeCredits: string;
  form8880: Form8880Result;
  schedule3Template: Uint8Array;
  form8880Template: Uint8Array;
};

async function openTemplate(template: Uint8Array, digest: string) {
  const bytes = Uint8Array.from(template);
  if (bytesToHex(sha256(bytes)) !== digest) throw new Error("Check the official template for the selected year.");
  const doc = await PDFDocument.load(bytes);
  removeTrustedTemplateLegacyFormData(doc);
  return doc;
}

async function filingPage(doc: PDFDocument, index: number) {
  const separate = await PDFDocument.create();
  const [page] = await separate.copyPages(doc, [index]);
  separate.addPage(page);
  return separate.save();
}

/** Spec: federal/ordinary-w2-saver-credit-paper.yaml. Caller supplies the verified 1040 identity and calculated Form 8880. */
export async function renderOrdinaryW2SaverCreditAttachments(input: SaverPaperInput) {
  const { year, name, ssn, taxBeforeCredits, form8880: credit } = input;
  if (!name.trim() || !/^\d{9}$/u.test(ssn)) throw new Error("Confirm the complete taxpayer name and SSN from Form 1040.");
  const worksheetTax = d(taxBeforeCredits);
  if (!credit.line2a.gt(0) || !credit.line12.gt(0) || !credit.line11.eq(worksheetTax) ||
      ![credit.line1a, credit.line4a, credit.line1b, credit.line2b, credit.line3b, credit.line4b, credit.line5b, credit.line6b].every(v => v.isZero())) {
    throw new Error("Confirm a single taxpayer with only eligible Code D contributions, no distributions and no earlier credits.");
  }
  const rateDigit = credit.line9.times(10).toFixed();
  if (!["1", "2", "5"].includes(rateDigit)) throw new Error("The original Form 8880 requires a positive annual credit rate.");
  const form = await openTemplate(input.form8880Template, templates[year].form8880);
  const writeForm = await officialPaperTextWriter(form);
  writeForm(FORM_8880_FIELDS.name, name);
  writeForm(FORM_8880_FIELDS.ssn, ssn);
  const amounts = ["line1a", "line2a", "line3a", "line4a", "line5a", "line6a", "line7", "line8", "line10", "line11", "line12"] as const;
  for (const line of amounts) writeForm(FORM_8880_FIELDS[line], roundDollar(credit[line]).toFixed());
  writeForm(FORM_8880_FIELDS.line9, rateDigit);
  writeForm(FORM_8880_WORKSHEET_FIELDS.worksheet1, roundDollar(worksheetTax).toFixed());
  writeForm(FORM_8880_WORKSHEET_FIELDS.worksheet2, "0");
  writeForm(FORM_8880_WORKSHEET_FIELDS.worksheet3, roundDollar(credit.line11).toFixed());
  await flattenForm(form.getForm(), { requireCurrentAppearances: true });

  const schedule = await openTemplate(input.schedule3Template, templates[year].schedule3);
  const writeSchedule = await officialPaperTextWriter(schedule);
  // Only these four Schedule 3 fields are shared by the two verified annual blanks.
  writeSchedule(SCHEDULE_3_2025_FIELDS.name, name);
  writeSchedule(SCHEDULE_3_2025_FIELDS.ssn, ssn);
  const allowedCredit = roundDollar(credit.line12).toFixed();
  writeSchedule(SCHEDULE_3_2025_FIELDS.line4, allowedCredit);
  writeSchedule(SCHEDULE_3_2025_FIELDS.line8, allowedCredit);
  await flattenForm(schedule.getForm(), { requireCurrentAppearances: true });

  return { schedule3: await schedule.save(), form8880: await filingPage(form, 0), creditLimitWorksheet: await filingPage(form, 1) };
}
