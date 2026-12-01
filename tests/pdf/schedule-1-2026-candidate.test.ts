/** Spec: spec/federal/schedule-1-2026-template.yaml. */
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { assertPdfExportAllowed, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { d } from "@/utils/decimal.js";
import { completeInput } from "../fixtures/schedule1-source.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

vi.mock("@/models/constants.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

const final1040 = readFileSync(new URL("../../forms/blank/2026/f1040.pdf", import.meta.url));
const prior1040 = readFileSync(new URL("../../forms/blank/2026/f1040-draft.pdf", import.meta.url));
const finalSchedule = () => readFileSync(new URL("../../forms/blank/2026/f1040s1.pdf", import.meta.url));
const candidate = () => import("@/pdf/mappings/2026/schedule-1-candidate.js");

function originalReturn(extra: Record<string, unknown> = {}) {
  return calculateFederalTax(completeInput({
    taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
    w2s: [{ ...simpleW2Fixture.w2s[0], taxYear: 2026, accountHolder: "primary", socialSecurityTips: "0" }],
    ...extra,
  }));
}

function positiveReturn() {
  return originalReturn({
    form1099Misc: [{ payer: "Synthetic payer", royalties: "3000.49", otherIncome: "600.49" }],
    form1099Div: [{ payer: "Synthetic fund", ordinaryDividends: "0", totalCapitalGainDistributions: "5000" }],
    adjustments: { earlyWithdrawalPenalty: "25.25" },
    scheduleK1Form1041: [{ estateTrustName: "Synthetic estate", estateTrustEIN: "11-1111111",
      isFinalK1: true, finalYearSection67eDeductions: "700.25" }],
  });
}

const scheduleCells = [
  [1, "f1_37", 138.502, "600"], [1, "f1_38", 114.501, "3601"],
  [2, "f2_29", 264.502, "700"], [2, "f2_30", 240.501, "726"],
] as const;
const returnCells = [[1, "f1_72", 66.502, "3601"], [1, "f1_74", 42.501, "726"]] as const;
type Cell = readonly [page: number, field: string, y: number, expected: string];

function readCells(doc: PDFDocument, cells: readonly Cell[], checkGeometry = false) {
  const form = doc.getForm();
  return cells.map(([page, field, y]) => {
    const text = form.getTextField(`topmostSubform[0].Page${page}[0].${field}[0]`);
    if (checkGeometry) {
      const widgets = text.acroField.getWidgets();
      expect(widgets).toHaveLength(1);
      expect(widgets[0].getRectangle().x).toBe(505);
      expect(widgets[0].getRectangle().y).toBeCloseTo(y, 3);
      expect(doc.getPage(page - 1).node.Annots()?.asArray()).toContain(text.ref);
    }
    return text.getText();
  });
}

describe("Final 2026 Schedule 1 private transfer candidate", () => {
  it("prints the paired canonical totals without taxpayer identifiers", async () => {
    const { renderPrivateSchedule12026TransferReview } = await candidate();
    const result = positiveReturn();
    expect(result.capitalGainLoss.toString()).toBe("5000");
    expect(result.otherIncome.toString()).toBe("3600.98");
    expect(result.adjustmentsToIncome.toString()).toBe("725.5");
    const output = await renderPrivateSchedule12026TransferReview(result, finalSchedule(), final1040);
    for (const [bytes, cells, title] of [
      [output.schedule1, scheduleCells, "2026 Schedule 1 (Form 1040)"],
      [output.form1040, returnCells, "2026 Form 1040"],
    ] as const) {
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getTitle()).toBe(title);
      expect(pdf.getPageCount()).toBe(2);
      expect(pdf.getSubject()).toBe(REVIEW_PDF_NOTICE);
      expect(readCells(pdf, cells, true)).toEqual(cells.map(([, , , expected]) => expected));
      const entered = pdf.getForm().getFields().filter(field => "getText" in field && typeof field.getText === "function" && field.getText());
      expect(entered).toHaveLength(cells.length);
    }
  });

  it("keeps the sign of a loss and prints completed zero amounts", async () => {
    const { renderPrivateSchedule12026TransferReview } = await candidate();
    const negative = originalReturn({
      scheduleC: { accountHolder: "primary", grossReceipts: "1000", expenses: { advertising: "5000" } },
    });
    const output = await renderPrivateSchedule12026TransferReview(negative, finalSchedule(), final1040);
    expect(readCells(await PDFDocument.load(output.schedule1), scheduleCells)).toEqual(["0", "(4000)", "0", "0"]);
    expect(readCells(await PDFDocument.load(output.form1040), returnCells)).toEqual(["(4000)", "0"]);
    const zero = await renderPrivateSchedule12026TransferReview(originalReturn(), finalSchedule(), final1040);
    expect(readCells(await PDFDocument.load(zero.schedule1), scheduleCells)).toEqual(["0", "0", "0", "0"]);
    expect(readCells(await PDFDocument.load(zero.form1040), returnCells)).toEqual(["0", "0"]);
  });

  it("rejects missing, duplicate, nonfinite, or contradictory exact audit amounts", async () => {
    const { renderPrivateSchedule12026TransferReview } = await candidate();
    const result = positiveReturn();
    const isIncomeTransfer = ({ form, line }: { form: string; line: string }) => form === "1040" && line === "8";
    const incomeTransfer = result.allLines.find(isIncomeTransfer);
    if (!incomeTransfer || !result.schedule1) throw new Error("Synthetic fixture is missing the completed audits.");
    const invalid = [
      { ...result, schedule1: undefined },
      { ...result, allLines: result.allLines.filter(line => !isIncomeTransfer(line)) },
      { ...result, allLines: [...result.allLines, incomeTransfer] },
      { ...result, allLines: result.allLines.map(line => isIncomeTransfer(line) ? { ...line, value: d("Infinity") } : line) },
      { ...result, allLines: result.allLines.map(line => isIncomeTransfer(line) ? { ...line, value: d("3600.99") } : line) },
      { ...result, schedule1: { ...result.schedule1, lines: result.schedule1.lines.filter(line => line.line !== "25") } },
      { ...result, adjustmentsToIncome: d("725.51") },
    ];
    for (const value of invalid) {
      await expect(renderPrivateSchedule12026TransferReview(value, finalSchedule(), final1040)).rejects.toThrow(/audit|reconcil/i);
    }
  });

  it("requires the final blanks and leaves public review and filing unavailable", async () => {
    const { renderPrivateSchedule12026TransferReview } = await candidate();
    const result = positiveReturn();
    await expect(renderPrivateSchedule12026TransferReview(result, finalSchedule().subarray(1), final1040)).rejects.toThrow(/Schedule 1.*revision/i);
    await expect(renderPrivateSchedule12026TransferReview(result, finalSchedule(), prior1040)).rejects.toThrow(/Form 1040.*revision/i);
    await expect(renderPrivateSchedule12026TransferReview({ ...result, taxYear: 2025 }, finalSchedule(), final1040)).rejects.toThrow(/2026/i);
    expect(() => assertPdfExportAllowed(2026, 2026, "review")).toThrow(/qualified review/i);
    expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/unavailable/i);
  });
});
