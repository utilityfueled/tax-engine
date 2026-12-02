import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import type { calculateOrdinaryHomeowner } from "@/engine/forms/ordinary-w2-homeowner.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const blank = {
  2025: "c14acf3478f4c33f27ac6e8ecd9f94b6fb25b16745b341728bd27847d2ef56bb",
  2026: "d49acff9afc2faa178b7bf1f70d826d03c2c6def43700880f8ae5bb8bb5a0ffa",
};
export async function renderOrdinaryHomeownerScheduleA(year: 2025 | 2026, template: Uint8Array, name: string,
  ssn: string, lines: ReturnType<typeof calculateOrdinaryHomeowner>["lines"]) {
  if (bytesToHex(sha256(template)) !== blank[year]) throw new Error("Restore the original Schedule A for the selected tax year.");
  const doc = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(doc);
  const write = await officialPaperTextWriter(doc);
  const field = (page: number, slot: number, value: string) => {
    const id = String(slot).padStart(year === 2025 ? 1 : 2, "0");
    write(`form1[0].Page${page}[0].f${page}_${id}[0]`, value);
  };
  field(1, 1, name);
  field(1, 2, ssn);
  for (const [slot, line] of [[7,"5a"],[8,"5b"],[10,"5d"],[11,"5e"],[14,"7"],[15,"8a"],[20,"8e"],[22,"10"]] as const) {
    field(1, slot, lines[line]);
  }
  if (year === 2025) field(1, 30, lines.total);
  else {
    doc.getForm().getCheckBox("form1[0].Page2[0].c2_1[0]").check();
    field(2, 19, lines.total);
  }
  await flattenForm(doc.getForm(), { requireCurrentAppearances: true });
  return doc.save();
}
