import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFDocument } from "pdf-lib";
import type { OrdinaryW2EducatorForm1040Result } from "@/engine/forms/form-1040-ordinary-w2-candidate.js";
import { flattenForm } from "./flatten-form.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

const blanks = {
  2025: "8dafec719f6a4716c259a2bdaca546d9bb9e262d1eabef885fe116a7327458fa",
  2026: "975a0829bf951d2fd8e9120a7e24b795eed4d7651b0fd5969cca2c7188cb62c7",
};

export async function renderOrdinarySchedule1(
  input: Uint8Array, year: 2025 | 2026, name: string, ssn: string, result: OrdinaryW2EducatorForm1040Result & { schedule1: { lines: { "7"?: string; "13"?: string; "18"?: string; "21"?: string } } },
) {
  const template = Uint8Array.from(input);
  if (bytesToHex(sha256(template)) !== blanks[year]) throw new Error("Unexpected Schedule 1 revision.");
  const lines = result.schedule1.lines;
  const adjustments = [lines["13"], lines["18"], lines["21"]].filter(value => value !== undefined);
  const [adjustment] = adjustments;
  if (adjustments.length > 1) throw new Error("This paper return supports one adjustment source.");
  if (result.form1040.taxYear !== year || lines["10"] !== result.form1040.lines["8"] ||
      (lines["7"] !== undefined && lines["7"] !== lines["10"]) || (adjustment !== undefined ? lines["11"] !== "0" || adjustment !== lines["26"] : lines["11"] !== lines["26"]) || lines["26"] !== result.form1040.lines["10"]) {
    throw new Error("The Schedule 1 and Form 1040 transfers must agree.");
  }
  const document = await PDFDocument.load(template);
  removeTrustedTemplateLegacyFormData(document);
  const write = await officialPaperTextWriter(document);
  if (lines["7"] !== undefined) write("topmostSubform[0].Page1[0].f1_12[0]", lines["7"]);
  if (lines["13"] !== undefined) write("topmostSubform[0].Page2[0].f2_03[0]", lines["13"]);
  if (lines["18"] !== undefined) write("topmostSubform[0].Page2[0].f2_08[0]", lines["18"]);
  if (lines["21"] !== undefined) write("topmostSubform[0].Page2[0].f2_13[0]", lines["21"]);
  for (const [page, field, value] of [
    [1, "f1_01", name], [1, "f1_02", ssn], [1, "f1_37", lines["9"]], [1, "f1_38", lines["10"]],
    [2, "f2_01", lines["11"]], [2, "f2_29", lines["25"]], [2, "f2_30", lines["26"]],
  ] as const) write(`topmostSubform[0].Page${page}[0].${field}[0]`, value);
  await flattenForm(document.getForm(), { requireCurrentAppearances: true });
  return document.save();
}
