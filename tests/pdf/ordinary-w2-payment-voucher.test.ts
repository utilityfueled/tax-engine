/** Spec: spec/federal/ordinary-w2-payment-voucher.yaml. */
import { readFile } from "node:fs/promises";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderSingleWagePaymentVoucher } from "@/pdf/ordinary-w2-payment-voucher.js";
import { printedRows } from "./printed-page-text.js";

const taxpayer = { firstName: "Fictional", middleInitial: "J", lastName: "Sample", ssn: "123456789",
  street: "10 Example Road", apt: "2A", city: "Harrisburg", state: "PA", zip: "17101" };
const blank = (year: number) => readFile(new URL(`../../forms/blank/${year}/f1040v.pdf`, import.meta.url));

describe.each([2025, 2026] as const)("single W-2 paper payment for %i", year => {
  it("prints the confirmed single filer and the chosen payment on the original annual voucher", async () => {
    const template = await blank(year);
    const bytes = await renderSingleWagePaymentVoucher(template, { ...taxpayer, taxYear: year },
      "75", { method: "money-order", amount: "20.09" });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(2);
    expect(pdf.getForm().getFields()).toHaveLength(0);
    const [voucher, instructions] = await printedRows(bytes, [1, 2]);
    for (const [value, left, right, bottom, top] of [
      ["123456789", 36, 180, 132, 144], ["20.09", 461, 574, 132, 144],
      ["Fictional J", 37, 294, 108, 122], ["Sample", 296, 576, 108, 122],
      ["10 Example Road", 37, 251, 60, 74], ["2A", 252, 295, 60, 74], ["Harrisburg", 296, 489, 60, 74],
      ["PA", 490, 518, 60, 74], ["17101", 518, 576, 60, 74],
    ] as const) {
      expect(voucher.some(item => item.str.trim() === value && item.transform[4] >= left && item.transform[4] < right
        && item.transform[5] >= bottom && item.transform[5] < top), value).toBe(true);
    }
    expect(instructions.map(item => item.str).join(" ")).toContain("Pennsylvania");
  });
  it("rejects a mismatched year or invalid payment before producing a voucher", async () => {
    const identity = { ...taxpayer, taxYear: year };
    const template = await blank(year);
    await expect(renderSingleWagePaymentVoucher(await blank(year === 2025 ? 2026 : 2025), identity,
      "75", { method: "check", amount: "75" })).rejects.toThrow(/annual|revision/i);
    for (const amount of ["", "0", "75.01", "-1", "0.005"]) {
      await expect(renderSingleWagePaymentVoucher(template, identity, "75", { method: "check", amount })).rejects.toThrow();
    }
    await expect(renderSingleWagePaymentVoucher(template, identity, "0", { method: "check", amount: "1" })).rejects.toThrow();
  });
});
