/** Spec: spec/federal/form-1040-2026-settlement-draft.yaml. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PDFBool, PDFDocument, PDFName, PDFStream } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";
import { StandardDeductionFactsSchema, TaxpayerSchema, W2Schema } from "@/models/inputs.js";
import { assertPdfExportAllowed, PDF_MAPPING_PACKS, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { FORM_1040_2026_SETTLEMENT_CANDIDATE, renderPrivateForm10402026SettlementReview } from "@/pdf/mappings/2026/form-1040-settlement-candidate.js";
import { assertReviewTemplateBytes, REVIEW_TEMPLATE_PACKS } from "@/pdf/template-registry.js";

const blank = readFileSync(new URL("../../forms/blank/2026/f1040.pdf", import.meta.url));
const draft = readFileSync(new URL("../../forms/blank/2026/f1040-draft.pdf", import.meta.url));
const page2 = "topmostSubform[0].Page2[0].";
const input = {
  taxpayer: {
    taxYear: 2026,
    filingStatus: "single",
    primary: { firstName: "Test", lastName: "Taxpayer", ssn: "123-45-6789", dateOfBirth: "1980-01-01" },
    address: { street: "1 Review St", city: "Harrisburg", state: "PA", zip: "17101" },
    dependents: [],
  },
  standardDeductionFacts: {
    primaryBlind: false, primaryCanBeClaimedAsDependent: false, dualStatusAlien: false,
    nonresidentAlien: false, shortTaxYear: false, primaryDeathDate: null,
  },
  w2: {
    taxYear: 2026, accountHolder: "primary", employer: { name: "Example Employer", ein: "12-3456789" },
    wages: "35000.00", federalWithheld: "2200.49", medicareWages: "35000.00", medicareWithheld: "507.50",
  },
};

function confirmed(candidate: typeof input) {
  const canonical = {
    taxpayer: TaxpayerSchema.parse(candidate.taxpayer),
    standardDeductionFacts: StandardDeductionFactsSchema.parse(candidate.standardDeductionFacts),
    w2: W2Schema.parse(candidate.w2),
  };
  return {
    taxYear: 2026,
    canonicalInputSha256: createHash("sha256").update(JSON.stringify(canonical)).digest("hex"),
    originalW2: {
      sourceTaxYear: 2026,
      sourceReference: "Original 2026 W-2 A",
      originalEmployee: { firstName: "Test", lastName: "Taxpayer", ssn: "123456789" },
      record: candidate.w2,
    },
    settlementWorkpaperReference: "Original 2026 tax and payment inventory",
    reconciledCurrentYearOriginalsConfirmed: true,
    onlyOrdinaryWagesAndWithholdingConfirmed: true,
    noQualifyingEicChildConfirmed: true,
    noOtherTaxDeductionsCreditsOrPaymentsConfirmed: true,
    noSection1062ElectionOrTransferConfirmed: true,
    coveredCredits: { eic: "0", actc: "0.00", americanOpportunity: "0", adoption: "0" },
    fullRefundRequested: true,
  };
}

describe("Private 2026 Form 1040 settlement review", () => {
  it("requires the final official blank while keeping public exports closed", async () => {
    const hash = "b9c7d6f6027374fdd5dc4688bd9c8b1098084fabe719910aa2607c8e897ee2ef";
    expect(blank.byteLength).toBe(279773);
    expect(createHash("sha256").update(blank).digest("hex")).toBe(hash);
    const { form1040 } = await renderPrivateForm10402026SettlementReview(input, confirmed(input), blank);
    expect((await PDFDocument.load(form1040)).getPageCount()).toBe(2);
    await expect(renderPrivateForm10402026SettlementReview(input, confirmed(input), draft)).rejects.toThrow(/template revision/);
    expect(FORM_1040_2026_SETTLEMENT_CANDIDATE).toMatchObject({
      sha256: hash,
      sourceRevision: "Created 11/17/26",
      taxTableSourceUrl: "https://www.irs.gov/pub/irs-prior/p1040--2026.pdf",
      reviewStatus: "independent-review-pending",
      exportsEnabled: false,
      filingQualified: false,
    });
    expect(PDF_MAPPING_PACKS[2026].reviewAvailable).toBe(false);
    expect(Object.hasOwn(REVIEW_TEMPLATE_PACKS, 2026)).toBe(false);
    expect(() => assertReviewTemplateBytes("f1040.pdf", blank, 2026)).toThrow(/No qualified review/);
    expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/Filing exports are unavailable/);
  });

  it("projects exact overpayment, balance due, and even settlements onto the pinned lines", async () => {
    for (const [withholding, payments, overpayment, balance] of [
      ["2200.49", "2200", "177", undefined],
      ["1999.50", "2000", undefined, "23"],
      ["2022.50", "2023", undefined, undefined],
    ] as const) {
      const candidate = { ...input, w2: { ...input.w2, federalWithheld: withholding } };
      const { form1040, lines } = await renderPrivateForm10402026SettlementReview(candidate, confirmed(candidate), blank);
      expect(lines).toEqual({
        "22": "2023", "23": "0", "24a": "2023", "24b": "0", "24c": "2023",
        "25a": payments, "25b": "0", "25c": "0", "25d": payments, "26": "0",
        "27a": "0", "28": "0", "29": "0", "30": "0", "31": "0",
        "32a": "0", "32b": "0", "32c": "0", "33": payments,
        "34": overpayment, "35a": overpayment, "37": balance,
      });
      const doc = await PDFDocument.load(form1040);
      expect(doc.getPageCount()).toBe(2);
      expect(doc.getSubject()).toBe(REVIEW_PDF_NOTICE);
      for (const page of doc.getPages()) {
        const streams = page.node.normalizedEntries().Contents?.asArray() ?? [];
        expect(streams.map(ref => doc.context.lookup(ref)).filter(stream => stream instanceof PDFStream &&
          stream.dict.get(PDFName.of("TaxEngineReviewNotice")) === PDFBool.True)).toHaveLength(1);
      }
      const form = doc.getForm();
      for (const [field, expected] of Object.entries({
        f2_15: "2023", f2_17: "2023", f2_18: undefined, f2_19: "2023", "Line25_ReadOrder[0].f2_20": payments, f2_23: payments,
        f2_26: undefined, f2_27: undefined, f2_28: undefined, f2_29: undefined,
        "Line31-32_ReadOrder[0].f2_31": "0", f2_32: undefined, f2_33: "0", f2_34: payments, f2_35: overpayment, f2_36: overpayment,
        "RoutingNo[0].f2_37": undefined, "AccountNo[0].f2_38": undefined, f2_39: undefined, f2_40: balance, f2_41: undefined,
      })) expect(form.getTextField(`${page2}${field}[0]`).getText()).toBe(expected);
      expect(form.getFields().map(field => String(field.acroField.getValue())).join(" ")).not.toContain("123-45-6789");
    }
  });

  it("requires each covered credit original to be exactly zero", async () => {
    const originals = confirmed(input);
    for (const key of Object.keys(originals.coveredCredits)) {
      for (const amount of ["0.01", "-0.01", undefined]) {
        await expect(renderPrivateForm10402026SettlementReview(input, {
          ...originals, coveredCredits: { ...originals.coveredCredits, [key]: amount },
        }, blank)).rejects.toThrow(/confirmed 2026/);
      }
    }
  });

  it("refuses misbound and unsupported original facts", async () => {
    const originals = confirmed(input);
    for (const wrong of [
      { ...originals, taxYear: 2025 }, { ...originals, noSection1062ElectionOrTransferConfirmed: false },
      { ...originals, noOtherTaxDeductionsCreditsOrPaymentsConfirmed: undefined },
      { ...originals, noQualifyingEicChildConfirmed: false }, { ...originals, originalW2: { ...originals.originalW2, sourceReference: " " } },
    ]) await expect(renderPrivateForm10402026SettlementReview(input, wrong, blank)).rejects.toThrow(/confirmed 2026/);
    const altered = { ...input, w2: { ...input.w2, federalWithheld: "2200.48" } };
    await expect(renderPrivateForm10402026SettlementReview(altered, originals, blank)).rejects.toThrow(/source facts/);
    for (const wrong of [
      { ...input, taxpayer: { ...input.taxpayer, taxYear: 2025 } },
      { ...input, taxpayer: { ...input.taxpayer, primary: { ...input.taxpayer.primary, dateOfBirth: "1962-01-01" } } },
      { ...input, w2: { ...input.w2, taxYear: 2025 } },
      { ...input, w2: { ...input.w2, accountHolder: "spouse" } },
      { ...input, w2: { ...input.w2, federalWithheld: "2200.001" } },
      { ...input, w2: { ...input.w2, wages: "19539.99" } },
      { ...input, w2: { ...input.w2, wages: "90100.01" } },
      { ...input, w2: { ...input.w2, medicareWages: "200001.00" } },
      { ...input, w2: { ...input.w2, medicareWithheld: "1500.00" } },
      { ...input, w2: { ...input.w2, box12CodeTT: "1" } },
      { ...input, form1099Int: [{ interestIncome: "20" }] },
    ]) await expect(renderPrivateForm10402026SettlementReview(wrong, confirmed(wrong), blank)).rejects.toThrow(/Form 1040/);
    await expect(renderPrivateForm10402026SettlementReview({ ...input, w2: { ...input.w2, medicareWithheld: undefined } }, originals, blank)).rejects.toThrow(/actual ordinary 2026/);
    const { dependents: _omitted, ...taxpayer } = input.taxpayer;
    await expect(renderPrivateForm10402026SettlementReview({ ...input, taxpayer }, originals, blank)).rejects.toThrow(/actual ordinary 2026/);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2026, 11, 1, 12));
      const unborn = { ...input, taxpayer: { ...input.taxpayer, primary: { ...input.taxpayer.primary, dateOfBirth: "2026-12-20" } } };
      await expect(renderPrivateForm10402026SettlementReview(unborn, confirmed(unborn), blank)).rejects.toThrow(/birth date/);
    } finally {
      vi.useRealTimers();
    }
    await expect(renderPrivateForm10402026SettlementReview(input, originals, Uint8Array.of(1))).rejects.toThrow(/template revision/);
  });

  it("binds the W-2 employee and employer without exposing private identity", async () => {
    const workpaper = confirmed(input);
    const { originalW2 } = workpaper;
    const { originalEmployee } = originalW2;
    const { form1040 } = await renderPrivateForm10402026SettlementReview(input, workpaper, blank);
    const fields = (await PDFDocument.load(form1040)).getForm().getFields();
    const serializedValues = fields.map(field => String(field.acroField.getValue())).join(" ");
    for (const privateValue of ["123456789", "123-45-6789", "12-3456789", "Taxpayer", "Example Employer", "Original 2026 W-2 A"]) {
      expect(serializedValues).not.toContain(privateValue);
    }
    for (const original of [
      { ...originalW2, sourceTaxYear: 2025 },
      { ...originalW2, originalEmployee: { ...originalEmployee, firstName: " " } },
      { ...originalW2, originalEmployee: { ...originalEmployee, lastName: "Another" } },
      { ...originalW2, originalEmployee: { ...originalEmployee, ssn: "123456788" } },
      { ...originalW2, originalEmployee: { ...originalEmployee, ssn: "123-456-789" } },
      { ...originalW2, record: { ...originalW2.record, taxYear: 2025 } },
      { ...originalW2, record: { ...originalW2.record, employer: { name: "Wrong Employer", ein: "12-3456789" } } },
      { ...originalW2, record: { ...originalW2.record, employer: { name: "Example Employer", ein: "12-3456788" } } },
      { ...originalW2, record: { ...originalW2.record, federalWithheld: "2200.48" } },
    ]) await expect(renderPrivateForm10402026SettlementReview(input, { ...workpaper, originalW2: original }, blank)).rejects.toThrow(/Form 1040/);
    for (const primary of [
      { ...input.taxpayer.primary, firstName: "" }, { ...input.taxpayer.primary, lastName: "  " },
      { ...input.taxpayer.primary, ssn: "000-00-0000" }, { ...input.taxpayer.primary, ssn: "123456789x" },
    ]) {
      const candidate = { ...input, taxpayer: { ...input.taxpayer, primary } };
      await expect(renderPrivateForm10402026SettlementReview(candidate, confirmed(candidate), blank)).rejects.toThrow(/Form 1040/);
    }
  });

  it("leaves refund disposition unset without a confirmed full refund instruction", async () => {
    const { form1040, lines } = await renderPrivateForm10402026SettlementReview(input, {
      ...confirmed(input), fullRefundRequested: false,
    }, blank);
    expect(lines["34"]).toBe("177");
    expect(lines["35a"]).toBeUndefined();
    const form = (await PDFDocument.load(form1040)).getForm();
    for (const field of ["f2_36", "RoutingNo[0].f2_37", "AccountNo[0].f2_38", "f2_39"]) {
      expect(form.getTextField(`${page2}${field}[0]`).getText()).toBeUndefined();
    }
  });
});
