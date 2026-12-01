// Spec: spec/federal/form-8995-a-2026-template.yaml.
import { readFileSync } from "node:fs";
import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderPrivateForm8995A2026Review } from "@/pdf/mappings/2026/form-8995-a-candidate.js";
import { REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";

const base = "topmostSubform[0].";
const page1 = `${base}Page1[0].`;
const page2 = `${base}Page2[0].`;
const blank = (name: string) => readFileSync(new URL(`../../forms/blank/2026/${name}-draft.pdf`, import.meta.url));
const blanks = { form8995a: blank("f8995a"), form1040: blank("f1040") };
const originals = {
  originalsConfirmed: true,
  business: {
    taxYear: 2026, recordReference: "Synthetic original business information",
    qualifiedIncome: "1000.00", w2Wages: "200.00", qualifiedPropertyBasis: "0.00",
    materiallyParticipated: true, onlyQualifiedNonSstbSoleProprietorshipConfirmed: true,
  },
  returnWorksheet: {
    taxYear: 2026, filingStatus: "single", recordReference: "Synthetic 2026 return worksheet",
    taxableIncomeBeforeQbiWithoutSection68: "300000", netCapitalGain: "0", qualifiedDividends: "0",
    noQbiLossCarryoverConfirmed: true, noReitOrPtpComponentConfirmed: true, noCooperativePatronageConfirmed: true,
  },
};

describe("2026 detailed QBI private draft review", () => {
  it("prints the wage and property limits and skips Part III above the phase-in range", async () => {
    const packet = await renderPrivateForm8995A2026Review({ ...originals, business: {
      ...originals.business, qualifiedIncome: "5000.00", w2Wages: "1200.00", qualifiedPropertyBasis: "20000.00",
    } }, blanks);
    const pdf = await PDFDocument.load(packet.form8995a);
    const form = pdf.getForm();
    const expected = [
      [2, "09", "5000"], [3, "12", "1000"], [4, "15", "1200"], [5, "18", "600"], [6, "21", "300"],
      [7, "24", "20000"], [8, "27", "500"], [9, "30", "800"], [10, "33", "800"], [11, "36", "800"],
      [12, "39", undefined], [13, "42", "800"], [15, "48", "800"],
      [16, "51", "800"], [16, "52", undefined], [16, "53", undefined],
    ] as const;
    for (const [line, id, value] of expected) {
      expect(form.getTextField(`${page1}Table_PartII[0].Row${line}[0].f1_${id}[0]`).getText()).toBe(value);
    }
    expect(form.getTextField(`${page2}Table_PartIII[0].Row17[0].f2_01[0]`).getText()).toBeUndefined();
    expect(form.getTextField(`${page2}f2_36[0]`).getText()).toBe("800");
    expect(form.getTextField(`${page2}f2_42[0]`).getText()).toBe("300000");
    expect(form.getTextField(`${page2}f2_45[0]`).getText()).toBe("60000");
    expect(form.getCheckBox(`${page2}c2_1[0]`).isChecked()).toBe(false);
    expect(form.getTextField(`${page1}f1_01[0]`).getText()).toBeUndefined();
    expect(form.getTextField(`${page1}Table_PartI[0].RowA[0].f1_03[0]`).getText()).toBeUndefined();
    expect(pdf.getPageCount()).toBe(3);
    expect(pdf.getSubject()).toBe(REVIEW_PDF_NOTICE);
  });

  it("prints lines 39 to 41 and draft Form 1040 line 13b from actual active income", async () => {
    for (const [active, qbi, netCapitalGain, ordinary, minimum, total] of [
      [true, "999.99", "0", "100", "0", "100"], [true, "1000.00", "0", "100", "400", "400"],
      [false, "1000.00", "0", "100", "0", "100"], [true, "5000.00", "0", "800", "400", "800"],
      [true, "1000.00", "300000", "0", "400", "400"],
    ] as const) {
      const packet = await renderPrivateForm8995A2026Review({ ...originals, business: {
        ...originals.business, qualifiedIncome: qbi, materiallyParticipated: active, w2Wages: qbi === "5000.00" ? "1600" : "200",
      }, returnWorksheet: { ...originals.returnWorksheet, netCapitalGain } }, blanks);
      const deduction = (await PDFDocument.load(packet.form8995a)).getForm();
      const parent = await PDFDocument.load(packet.form1040);
      for (const [id, value] of [[48, ordinary], [49, minimum], [50, total]] as const) {
        expect(deduction.getTextField(`${page2}f2_${id}[0]`).getText()).toBe(value);
      }
      expect(parent.getForm().getTextField(`${page2}f2_05[0]`).getText()).toBe(total);
      expect(packet.form1040Line13b.toFixed()).toBe(total);
      expect(parent.getPageCount()).toBe(3);
      expect(parent.getSubject()).toBe(REVIEW_PDF_NOTICE);
    }
  });

  it("holds missing originals, an in-band return and changed draft templates", async () => {
    for (const business of [{ ...originals.business, w2Wages: undefined },
      { ...originals.business, qualifiedPropertyBasis: "-1" },
      { ...originals.business, materiallyParticipated: undefined },
      { ...originals.business, w2Wages: "2", qualifiedPropertyBasis: "20" }]) {
      await expect(renderPrivateForm8995A2026Review({ ...originals, business }, blanks)).rejects.toThrow(/Form 8995-A/);
    }
    for (const returnWorksheet of [{ ...originals.returnWorksheet, noCooperativePatronageConfirmed: false },
      { ...originals.returnWorksheet, taxableIncomeBeforeQbiWithoutSection68: "276750" }]) {
      await expect(renderPrivateForm8995A2026Review({ ...originals, returnWorksheet }, blanks)).rejects.toThrow(/Form 8995-A/);
    }
    for (const name of ["form8995a", "form1040"] as const) {
      await expect(renderPrivateForm8995A2026Review(originals, { ...blanks, [name]: Uint8Array.of(1) }))
        .rejects.toThrow(/draft template revision/);
    }
  });
});
