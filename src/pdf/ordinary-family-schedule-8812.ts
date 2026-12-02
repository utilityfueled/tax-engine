import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import type { Form8812Result } from "@/engine/forms/form-8812.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const blanks = {
  2025: "6936462d67e2309d14a795aa0b88ef613cc6d79617431cfda3a2edf44aea52db",
  2026: "05b96bd809b37cfd0c223ac0909d2d82645eb8bfd6244701189f40ab8a4ab45c",
};
const partI = { "1": "f1_3", "2a": "f1_4", "2b": "f1_5", "2c": "f1_6", "2d": "f1_7", "3": "f1_8",
  "4": "f1_9", "5": "f1_10", "6": "Line6ReadOrder[0].f1_11", "7": "f1_12", "8": "f1_13", "9": "f1_14",
  "10": "f1_15", "11": "f1_16", "12": "f1_17", "13": "f1_18", "14": "f1_19" };

export async function renderOrdinaryFamilySchedule8812(template: Uint8Array, year: 2025 | 2026, names: string, ssn: string, schedule: Form8812Result) {
  if (bytesToHex(sha256(template)) !== blanks[year] || !schedule.unusedCTC.isZero() || !schedule.nonrefundableCTC.gt(0)) {
    throw new Error("Confirm the annual Schedule 8812 and the full nonrefundable child credit.");
  }
  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const write = await officialPaperTextWriter(doc);
  const p = (field: string) => `topmostSubform[0].Page1[0].${field}[0]`;
  write(p("f1_1"), names);
  write(p("f1_2"), ssn);
  for (const [line, field] of Object.entries(partI)) {
    const entry = schedule.lines.find(row => row.line === line);
    if (!entry) throw new Error("Missing calculated Schedule 8812 line.");
    write(p(field), entry.value.toFixed());
  }
  doc.getForm().getCheckBox("topmostSubform[0].Page1[0].c1_1[1]").check();
  await flattenForm(doc.getForm(), { requireCurrentAppearances: true });
  return doc.save();
}
