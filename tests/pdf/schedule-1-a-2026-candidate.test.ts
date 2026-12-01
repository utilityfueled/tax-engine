/** Spec: spec/federal/schedule-1-a.yaml, 2026-physical-summary. */
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { assertPdfExportAllowed } from "@/pdf/export-policy.js";
const blank = new URL("../../forms/blank/2026/f1040s1a.pdf", import.meta.url);
const candidate = () => import("@/pdf/mappings/2026/schedule-1-a-candidate.js");
const amounts = [
  [1, "f1_09", 588.502, "85000"],
  [1, "f1_109", 42.5, "500"],
  [2, "f2_45", 324.5, "200"],
  [3, "f3_14", 354.5, "900"],
  [3, "f3_22", 198.5, "5400"],
  [3, "f3_23", 174.5, "7000"],
] as const;

function confirmedWorkpapers() {
  const common = { taxYear: 2026, returnReference: "Synthetic return A", confirmed: true };
  // $85,000 MAGI gives a $5,400 senior deduction. TP, TT and vehicle interest
  // contribute $500, $200 and $900, for an independently supplied $7,000 on 13a.
  return {
    schedule1A: { ...common, sourceReference: "Synthetic Schedule 1-A", line3: "85000",
      line15: "500", line27: "200", line36: "900", line43: "5400", line44: "7000" },
    form1040: { ...common, sourceReference: "Synthetic Form 1040 page 2", line13a: "7000" },
  };
}

it("projects the confirmed deductions into the six final summary cells", async () => {
  const bytes = await readFile(blank);
  const { projectSchedule1A2026Summary } = await candidate();
  const projection = projectSchedule1A2026Summary(confirmedWorkpapers(), bytes);
  const doc = await PDFDocument.load(bytes);
  expect(doc.getTitle()).toBe("2026 Schedule 1-A (Form 1040)");
  expect(doc.getPageCount()).toBe(3);
  expect(Object.keys(projection.fields)).toHaveLength(amounts.length);
  for (const [page, field, y, expected] of amounts) {
    const name = `form1[0].Page${page}[0].${field}[0]`;
    expect(projection.fields[name]).toBe(expected);
    const text = doc.getForm().getTextField(name);
    const widgets = text.acroField.getWidgets();
    expect(widgets).toHaveLength(1);
    expect(widgets[0]?.getRectangle().x).toBe(505);
    expect(widgets[0]?.getRectangle().y).toBeCloseTo(y, 1);
    expect(doc.getPages()[page - 1]?.node.Annots()?.asArray()).toContain(text.ref);
  }
  expect(projection.form1040Line13a.toFixed()).toBe("7000");
  const withZeroCents = confirmedWorkpapers();
  withZeroCents.schedule1A.line36 = "900.00";
  expect(projectSchedule1A2026Summary(withZeroCents, bytes).fields).toEqual(projection.fields);
  const zero = confirmedWorkpapers();
  Object.assign(zero.schedule1A, { line3: "-1500", line15: "0", line27: "0", line36: "0", line43: "0", line44: "0" });
  zero.form1040.line13a = "0";
  const allZero = projectSchedule1A2026Summary(zero, bytes);
  expect(allZero.form1040Line13a.toFixed()).toBe("0");
  expect(Object.values(allZero.fields).sort()).toEqual(["-1500", "0", "0", "0", "0", "0"]);
});

it("requires the pinned blank, confirmed 2026 facts and whole-dollar summary amounts", async () => {
  const bytes = await readFile(blank);
  const { projectSchedule1A2026Summary } = await candidate();
  const input = confirmedWorkpapers();
  const project = (schedule = {}, other = {}) => projectSchedule1A2026Summary({
    schedule1A: { ...input.schedule1A, ...schedule }, form1040: { ...input.form1040, ...other },
  }, bytes);
  expect(() => projectSchedule1A2026Summary(input, bytes.subarray(1))).toThrow(/revision/i);
  for (const invalid of [{ taxYear: 2025 }, { confirmed: false }, { sourceReference: "" },
    { line3: "85000.01" }, { line3: 85000 }, { line3: "-123456789012" }, { line15: "1234567890123" }, { line27: "-1" }, { line36: undefined }]) {
    expect(() => project(invalid)).toThrow();
  }
  for (const other of [{ taxYear: 2025 }, { returnReference: "Different" }, { confirmed: false },
    { sourceReference: " " }, { line13a: null }, { line13a: "7001" }]) {
    expect(() => project({}, other)).toThrow();
  }
  expect(() => project({ line44: "7001" }, { line13a: "7001" })).toThrow(/sum/i);
  expect(() => assertPdfExportAllowed(2026, 2026, "review")).toThrow(/qualified review/i);
  expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/unavailable/i);
});
