import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const annualHash = { 2025: "b6dab52511ece16e710899542d952db578bf6c872d2580ee6760fb88ed77c4ba",
  2026: "c46a19f4dc50bfaa6d676579a529602653a4035dabdfeb6112a2a32ce4de631c" };
export async function renderOrdinaryFamilyScheduleEic(template: Uint8Array | undefined, year: 2025 | 2026, name: string, ssn: string,
  child: {firstName: string; lastName: string; ssn: string; dateOfBirth: string; relationship: string }, months: number) {
  if (!template || bytesToHex(sha256(template)) !== annualHash[year]) throw new Error("Load the original annual Schedule EIC.");
  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const write = await officialPaperTextWriter(doc);
  const cell = (id: string) => `topmostSubform[0].Page1[0].${id}[0]`;
  write(cell("f1_01"), name);
  write(cell("f1_02"), ssn);
  write(cell("f1_03"), child.firstName + " " + child.lastName);
  write(cell("f1_06"), child.ssn);
  for (const [index, digit] of Array.from(child.dateOfBirth.slice(0, 4)).entries()) {
    write(cell("Year1_ReadOrder[0].f1_" + String(9 + index).padStart(2, "0")), digit);
  }
  write(cell("f1_21"), child.relationship);
  write(cell("Line6_Child1_ReadOrder[0].f1_24"), String(months));
  await flattenForm(doc.getForm(), { requireCurrentAppearances: true });
  doc.removePage(1);
  return doc.save();
}
