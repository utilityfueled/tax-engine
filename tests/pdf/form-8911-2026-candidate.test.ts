// Spec: spec/federal/form-8911-2026-template.yaml.
import { readFileSync } from "node:fs";
import { PDFDocument, PDFName, PDFRawStream, PDFTextField, decodePDFRawStream } from "pdf-lib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { renderPrivateForm89112026PersonalReview } from "@/pdf/mappings/2026/form-8911-candidate.js";

const page1 = "topmostSubform[0].Page1[0].";
const template = (filename: string) => readFileSync(new URL(`../../forms/blank/2026/${filename}`, import.meta.url));
const templates = {
  form8911: template("f8911-rev-2025-12.pdf"),
  propertySchedule: template("f8911sa-rev-2025-12.pdf"),
  schedule3: template("f1040s3.pdf"),
};

const originals = {
  observedThrough: "2026-06-30",
  originalsConfirmed: true,
  property: {
    taxYear: 2026, owner: "primary", invoiceReference: "Held invoice 01",
    placedInServiceReference: "Held installation 01",
    censusTractSourceReference: "Held Census record 01", censusTractGeoid: "01001020100",
    placedInServiceDate: "2026-06-30",
    invoiceGrossCost: "6000.42", nonqualifyingInvoiceCost: "1500.12", rebatesAndOtherBasisReductions: "500.30",
    originalUseBeganWithTaxpayer: true, oneNewChargingPortConfirmed: true, domesticMainHomeConfirmed: true,
    personalUseOnlyConfirmed: true, invoiceReconciledConfirmed: true, censusTractMatchesLocationConfirmed: true,
  },
  installation: {
    serviceRecordReference: "Held installation 01", constructionBegan: "2025-12-15",
    noApplicablePermitOrCertificationNumber: true,
  },
  tax: {
    taxYear: 2026, filingStatus: "single", returnRecordReference: "Held 2026 return worksheet",
    amtRecordReference: "Held 2026 Form 6251", noSection30cBusinessCreditConfirmed: true,
    incomeTax: "1200", schedule2PartIAdditions: "100", foreignTaxCredit: "100",
    priorAllowableCredits: "150", tentativeMinimumTax: "300",
  },
};

async function checkNotice(bytes: Uint8Array) {
  const pdf = await PDFDocument.load(bytes);
  for (const page of pdf.getPages()) {
    const marker = page.node.Contents()?.asArray().map(ref => pdf.context.lookup(ref))
      .find(stream => stream instanceof PDFRawStream && stream.dict.has(PDFName.of("TaxEngineReviewNotice")));
    expect(marker).toBeInstanceOf(PDFRawStream);
    const text = Buffer.from(decodePDFRawStream(marker as PDFRawStream).decode()).toString("ascii");
    expect(text).toContain(Buffer.from(REVIEW_PDF_NOTICE).toString("hex").toUpperCase());
  }
  const form = pdf.getForm();
  for (const identifier of ["f1_01[0]", "f1_02[0]"]) {
    expect(form.getTextField(page1 + identifier).getText()).toBeUndefined();
  }
  return pdf;
}

describe("Form 8911 2026 private review", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 1, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("maps the separate IRS attachment and the limited credit on the printed transfer", async () => {
    const rendered = await renderPrivateForm89112026PersonalReview(originals, templates);
    const [parent, attachment, transfer] = await Promise.all([
      checkNotice(rendered.form8911), checkNotice(rendered.propertySchedule), checkNotice(rendered.schedule3),
    ]);
    expect(transfer.getPageCount()).toBe(1);
    expect(parent.getTitle()).toBe("Form 8911 (Rev. December 2025)");
    const parentForm = parent.getForm();
    // $4,000 eligible cost has a $1,200 tentative amount capped at $1,000.
    // $1,300 regular tax less $250 preceding credits and $300 TMT permits $750.
    const lineValues = ["1", "", "", "", "1000", "1300", "100", "150", "250", "1050", "300", "750", "750"];
    for (const [index, amount] of lineValues.entries()) {
      expect(parentForm.getTextField(page1 + `f1_${String(index + 3).padStart(2, "0")}[0]`).getText()).toBe(amount || undefined);
    }
    const schedule = attachment.getForm();
    for (const [field, value] of Object.entries({
      "f1_14[0]": "12/15/2025", "f1_15[0]": "06/30/2026", "GEOID-Comb_Ln6b[0].f1_16[0]": "01001020100",
      "f1_18[0]": "4000", "f1_19[0]": "0", "f1_20[0]": "0",
      "f1_26[0]": "4000", "f1_27[0]": "1200", "f1_29[0]": "1000",
    })) {
      expect(schedule.getTextField(page1 + field).getText()).toBe(value);
    }
    expect(schedule.getCheckBox(page1 + "c1_1[0]").isChecked()).toBe(true);
    expect(schedule.getCheckBox(page1 + "Line17_ReadOrder[0].c1_3[0]").isChecked()).toBe(true);
    expect(schedule.getTextField(page1 + "f1_07[0]").getText()).toBeUndefined();
    const transferForm = transfer.getForm();
    const target = transferForm.getTextField(page1 + "f1_18[0]");
    expect(target.acroField.getValue()?.decodeText()).toBe("750");
    const [widget] = target.acroField.getWidgets();
    expect(widget.P()).toBe(transfer.getPage(0).ref);
    expect(widget.getRectangle()).toMatchObject({ x: 411.4, y: 468.5 });
    const appearance = widget.getAppearances()?.normal;
    expect(appearance).toBeInstanceOf(PDFRawStream);
    expect(Buffer.from(decodePDFRawStream(appearance as PDFRawStream).decode()).toString("ascii"))
      .toContain(Buffer.from("750").toString("hex").toUpperCase());
    expect(transferForm.getFields().flatMap(field => field instanceof PDFTextField && field.getText()
      ? [[field.getName(), field.getText()]] : [])).toEqual([[target.getName(), "750"]]);
    expect(rendered.schedule3Line6j.toFixed()).toBe("750");
  });

  it("holds incomplete originals, excluded property, no claim and unfamiliar templates", async () => {
    for (const input of [
      { ...originals, originalsConfirmed: false },
      { ...originals, observedThrough: "2026-06-29" },
      { ...originals, observedThrough: "2026-12-02" },
      { ...originals, installation: { ...originals.installation, serviceRecordReference: "Different record" } },
      { ...originals, installation: { ...originals.installation, constructionBegan: "2026-07-01" } },
      { ...originals, installation: { ...originals.installation, noApplicablePermitOrCertificationNumber: undefined } },
      { ...originals, property: { ...originals.property, censusTractGeoid: "01001020300" } },
      { ...originals, property: { ...originals.property, owner: "spouse" } },
      { ...originals, observedThrough: "2026-07-01", property: { ...originals.property, placedInServiceDate: "2026-07-01" } },
      { ...originals, tax: { ...originals.tax, amtRecordReference: "" } },
      { ...originals, tax: { ...originals.tax, noSection30cBusinessCreditConfirmed: undefined } },
      { ...originals, tax: { ...originals.tax, noSection30cBusinessCreditConfirmed: false } },
      { ...originals, tax: { ...originals.tax, incomeTax: "0", schedule2PartIAdditions: "0" } },
      { ...originals, tax: { ...originals.tax, tentativeMinimumTax: "1050" } },
    ]) {
      await expect(renderPrivateForm89112026PersonalReview(input, templates)).rejects.toThrow(/Form 8911/);
    }
    for (const templateName of Object.keys(templates)) {
      await expect(renderPrivateForm89112026PersonalReview(originals, {
        ...templates, [templateName]: Uint8Array.of(1),
      })).rejects.toThrow(/template revision/);
    }
    await expect(renderPrivateForm89112026PersonalReview(originals, {
      ...templates, schedule3: template("f1040s3-draft.pdf"),
    })).rejects.toThrow(/template revision/);
  });
});
