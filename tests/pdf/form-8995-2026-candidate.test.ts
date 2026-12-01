// Spec: spec/federal/form-8995-2026-template.yaml.
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderPrivateForm89952026Review } from "@/pdf/mappings/2026/form-8995-candidate.js";

const page1 = "topmostSubform[0].Page1[0].";
const page2 = "topmostSubform[0].Page2[0].";
const blank = (name: string) => readFileSync(new URL(`../../forms/blank/2026/${name}-draft.pdf`, import.meta.url));
const blanks = { form8995: blank("f8995"), form1040: blank("f1040") };
const originals = {
  originalsConfirmed: true,
  business: {
    taxYear: 2026, recordReference: "Reconciled sole proprietor original worksheet",
    qualifiedIncome: "1000.00", materiallyParticipated: true, onlyQualifiedSoleProprietorshipConfirmed: true,
    notCooperativePatronConfirmed: true,
  },
  returnWorksheet: {
    taxYear: 2026, filingStatus: "single", recordReference: "Completed 2026 taxable income worksheet",
    taxableIncomeBeforeQbi: "20000", netCapitalGain: "0", qualifiedDividends: "0",
    noQbiLossCarryoverConfirmed: true, noReitOrPtpComponentConfirmed: true,
  },
};

describe("Draft 2026 Form 8995 review", () => {
  it("shows the new minimum only when the original active amount reaches the threshold", async () => {
    for (const [income, active, taxable, ordinary, minimum, deduction] of [
      ["999.99", true, "20000", "200", "0", "200"],
      ["1000.00", true, "20000", "200", "400", "400"],
      ["1000.00", true, "-40", "0", "400", "400"],
      ["1000.00", false, "20000", "200", "0", "200"],
      ["2500.00", true, "20000", "500", "400", "500"],
    ] as const) {
      const packet = await renderPrivateForm89952026Review({
        ...originals, business: { ...originals.business, qualifiedIncome: income, materiallyParticipated: active },
        returnWorksheet: { ...originals.returnWorksheet, taxableIncomeBeforeQbi: taxable },
      }, blanks);
      const [deductionDoc, returnDoc] = await Promise.all([PDFDocument.load(packet.form8995), PDFDocument.load(packet.form1040)]);
      expect(deductionDoc.getPageCount()).toBe(2);
      expect(returnDoc.getPageCount()).toBe(3);
      const deductionForm = deductionDoc.getForm();
      const form1040 = returnDoc.getForm();
      for (const [field, amount] of [["f1_31[0]", ordinary], ["f1_32[0]", minimum], ["f1_33[0]", deduction]]) {
        expect(deductionForm.getTextField(page1 + field).getText()).toBe(amount);
      }
      expect(deductionForm.getTextField(page1 + "f1_27[0]").getText()).toBe(taxable);
      expect(form1040.getTextField(page2 + "f2_05[0]").getText()).toBe(deduction);
      expect(packet.form1040Line13b.toFixed()).toBe(deduction);
      for (const field of ["f1_1[0]", "f1_2[0]", "Table[0].Row1i[0].f1_3[0]", "Table[0].Row1i[0].f1_4[0]"]) {
        expect(deductionForm.getTextField(page1 + field).getText()).toBeUndefined();
      }
      for (const doc of [deductionDoc, returnDoc]) {
        expect(doc.getForm().getFields().filter(field => String(field.acroField.getValue()).includes("Reconciled"))).toEqual([]);
      }
    }
  });

  it("holds unsupported original facts and changed draft templates", async () => {
    const { business, returnWorksheet } = originals;
    for (const input of [
      { ...originals, originalsConfirmed: false },
      { ...originals, business: { ...business, recordReference: " " } },
      { ...originals, business: { ...business, taxYear: 2025 } },
      { ...originals, business: { ...business, materiallyParticipated: undefined } },
      { ...originals, business: { ...business, notCooperativePatronConfirmed: false } },
      { ...originals, returnWorksheet: { ...returnWorksheet, noQbiLossCarryoverConfirmed: undefined } },
      { ...originals, returnWorksheet: { ...returnWorksheet, noReitOrPtpComponentConfirmed: false } },
      { ...originals, returnWorksheet: { ...returnWorksheet, filingStatus: "married_filing_jointly" } },
      { ...originals, returnWorksheet: { ...returnWorksheet, taxableIncomeBeforeQbi: "201751" } },
    ]) await expect(renderPrivateForm89952026Review(input, blanks)).rejects.toThrow(/Form 8995/);
    for (const form of Object.keys(blanks)) {
      await expect(renderPrivateForm89952026Review(originals, { ...blanks, [form]: Uint8Array.of(1) }))
        .rejects.toThrow(/template revision/);
    }
  });
});
