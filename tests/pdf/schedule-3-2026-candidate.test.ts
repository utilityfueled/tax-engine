/** Spec: spec/federal/schedule-3-2026-template.yaml. */
import { createHash } from "node:crypto";
import { lstat, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { decodePDFRawStream, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import type { Form1062Input } from "@/engine/forms/form-1062.js";
import { assertPdfExportAllowed, PDF_MAPPING_PACKS, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { SCHEDULE_3_2026_CANDIDATE, renderPrivateSchedule32026Section1062Review } from "@/pdf/mappings/2026/schedule-3-candidate.js";
import { assertReviewTemplateBytes, REVIEW_TEMPLATE_PACKS } from "@/pdf/template-registry.js";
import { qualifiedFarmlandSale } from "../fixtures/form-1062-direct-sale.js";

const folder = new URL("../../forms/blank/", import.meta.url);
const readBlank = (file = "2026/f1040s3.pdf") => readFile(new URL(file, folder));
const { fields } = SCHEDULE_3_2026_CANDIDATE;
const credits = { foreignTax: "0", nonrefundablePersonal: "0", generalBusiness: "0", otherApplicable: "0" };
// Published IRS ATS scenario 13. The original references are synthetic.
const { grossProceeds: _gross, sellingExpenses: _expenses, unadjustedBasis: _basis, adjustedBasis: _adjusted, ...qualifications } = qualifiedFarmlandSale;
const form1062 = {
  taxYear: 2026, electionConfirmed: true, taxableIncome: "144468",
  sale: { ...qualifications, transactionType: "partnership_sale", saleDate: "2026-10-01", independentlyReportedGain: "56516",
    partnerAllocation: { sourceForm: "1065", sourceBox: "20", sourceCode: "ZZ", sourceTaxYear: 2026, section1062StatementConfirmed: true,
      entityScheduleAMatched: true, taxpayerAndEntityMatched: true, allocatedGain: "56516" } },
  withGain: { regularIncomeTax: "16896", additions: "1413", credits },
  withoutGain: { taxableIncome: "87952", regularIncomeTax: "3275", additions: "1413", credits },
} satisfies Form1062Input;
const workpaper = {
  taxYear: 2026, returnReference: "synthetic-ats-13-return", noPartICreditsConfirmed: true, noOtherPartIIPaymentsConfirmed: true,
  completedForm1062: { taxYear: 2026, returnReference: "synthetic-ats-13-return", sourceReference: "synthetic-ats-13-form-1062", confirmed: true,
    line5: "18309", line7: "56516", line13: "4688", line14: "13621" },
  completedForm4136: { taxYear: 2026, returnReference: "synthetic-ats-13-return", sourceReference: "synthetic-ats-13-aggregate-4136", confirmed: true,
    line17: "1007" },
};

describe("Final 2026 Schedule 3 private section 1062 candidate", () => {
  it("pins and inspects the final one-page Schedule 3", async () => {
    const blank = await readBlank();
    expect(blank).toHaveLength(68311);
    expect(createHash("sha256").update(blank).digest("hex")).toBe("86c6d0c15c80a287c61cbc01fa9c15690aaa4bec6f4d5a918eef2c3b1703f92c");
    const pdf = await PDFDocument.load(blank);
    expect(pdf.getTitle()).toBe("2026 Schedule 3 (Form 1040)");
    expect(pdf.getPages().map(page => page.getSize())).toEqual([{ width: 612, height: 792 }]);
    expect(pdf.getPage(0).node.Annots()?.size()).toBe(38);
    expect(pdf.catalog.getAcroForm()?.dict.has(PDFName.of("XFA"))).toBe(true);
    pdf.catalog.getAcroForm()?.dict.delete(PDFName.of("XFA"));
    const form = pdf.getForm();
    expect(form.getFields()).toHaveLength(38);
    const printedPositions = [[fields.line12, 505, 312.501], [fields.line13e, 411.4, 216.5],
      [fields.line14, 505, 168.501], [fields.line15, 505, 156.502]] as const;
    for (const [name, x, y] of printedPositions) {
      const [widget] = form.getTextField(name).acroField.getWidgets();
      expect(widget.P()).toEqual(pdf.getPage(0).ref);
      expect(widget.getRectangle().x).toBeCloseTo(x, 3);
      expect(widget.getRectangle().y).toBeCloseTo(y, 3);
    }
    const changed = Uint8Array.from(blank);
    changed[changed.length - 1] ^= 1;
    for (const wrong of [changed, await readBlank("2025/f1040s3.pdf"), await readBlank("2026/f1040s3-draft.pdf")]) {
      await expect(renderPrivateSchedule32026Section1062Review(workpaper, form1062, wrong)).rejects.toThrow(/template revision/);
    }
  });

  it("reproduces the IRS ATS scenario 13 transfer and visible review fields", async () => {
    const { bytes, form1040Line31 } = await renderPrivateSchedule32026Section1062Review(workpaper, form1062, await readBlank());
    expect(form1040Line31.toFixed()).toBe("14628");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getSubject()).toBe(REVIEW_PDF_NOTICE);
    expect(pdf.catalog.getAcroForm()?.dict.has(PDFName.of("XFA"))).toBe(false);
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getPage(0).node.Annots()?.size()).toBe(38);
    const form = pdf.getForm();
    const expected = new Map([[fields.line12, "1007"], [fields.line13e, "13621"], [fields.line14, "13621"], [fields.line15, "14628"]]);
    expect(form.getFields()).toHaveLength(38);
    for (const field of form.getFields()) {
      const text = form.getTextField(field.getName());
      const printed = expected.get(field.getName());
      expect(text.getText()).toBe(printed);
      expect(text.acroField.getValue()?.decodeText()).toBe(printed);
      if (printed !== undefined) {
        const [widget] = text.acroField.getWidgets();
        expect(widget.getAppearances()?.normal).toBeInstanceOf(PDFRawStream);
        expect(decodePDFRawStream(widget.getAppearances()?.normal as PDFRawStream).decode().length).toBeGreaterThan(0);
      }
    }
    const output = process.env.TAX_CANDIDATE_ARTIFACT_DIR;
    if (output) {
      const directory = await lstat(output);
      if (!directory.isDirectory() || directory.isSymbolicLink()) throw new Error("Artifact directory must be a real directory");
      await writeFile(join(output, "schedule-3-2026-election-review.pdf"), bytes, { mode: 0o600, flag: "wx" });
    }
  });

  it("distinguishes absent fuel credit from known zero and adds exact cents", async () => {
    const blank = await readBlank();
    const verify = async (fuelCredit: typeof workpaper.completedForm4136 | null, line12: string | undefined) => {
      const facts = { ...form1062, withGain: { ...form1062.withGain, regularIncomeTax: "16896.49" } };
      const source = { ...workpaper, completedForm1062: { ...workpaper.completedForm1062, line5: "18309.49", line14: "13621.49" },
        completedForm4136: fuelCredit };
      const result = await renderPrivateSchedule32026Section1062Review(source, facts, blank);
      const output = (await PDFDocument.load(result.bytes)).getForm();
      expect(output.getTextField(fields.line12).getText()).toBe(line12);
      expect(output.getTextField(fields.line13e).getText()).toBe("13621");
      return { exact: result.form1040Line31.toFixed(), printed: output.getTextField(fields.line15).getText() };
    };
    expect(await verify(null, undefined)).toEqual({ exact: "13621.49", printed: "13621" });
    expect(await verify({ ...workpaper.completedForm4136, line17: "0" }, "0")).toEqual({ exact: "13621.49", printed: "13621" });
    expect(await verify({ ...workpaper.completedForm4136, line17: "0.49" }, "0")).toEqual({ exact: "13621.98", printed: "13622" });
    const zeroFacts = { ...form1062, withGain: { ...form1062.withGain, regularIncomeTax: "3275" } };
    const zero = await renderPrivateSchedule32026Section1062Review({ ...workpaper, completedForm1062: {
      ...workpaper.completedForm1062, line5: "4688", line14: "0" }, completedForm4136: null }, zeroFacts, blank);
    expect(zero.form1040Line31.toFixed()).toBe("0");
    expect((await PDFDocument.load(zero.bytes)).getForm().getTextField(fields.line13e).getText()).toBe("0");
  });

  it("holds changed originals and unsupported credits or payments", async () => {
    const blank = await readBlank();
    for (const bad of [
      { taxYear: 2025 }, { noPartICreditsConfirmed: false }, { noOtherPartIIPaymentsConfirmed: false }, { completedForm4136: undefined },
      { completedForm1062: { ...workpaper.completedForm1062, line14: "3405.25" } },
      { completedForm1062: { ...workpaper.completedForm1062, line7: "56516.01" } },
      { completedForm1062: { ...workpaper.completedForm1062, confirmed: false } },
      { completedForm1062: { ...workpaper.completedForm1062, sourceReference: " " } },
      { completedForm4136: { ...workpaper.completedForm4136, returnReference: "another-return" } },
      { completedForm4136: { ...workpaper.completedForm4136, taxYear: 2025 } },
      { completedForm4136: { ...workpaper.completedForm4136, sourceReference: workpaper.completedForm1062.sourceReference } },
      { completedForm4136: { ...workpaper.completedForm4136, line17: "-1" } }, { extraPayment: "12.50" },
    ]) {
      await expect(renderPrivateSchedule32026Section1062Review({ ...workpaper, ...bad }, form1062, blank)).rejects.toThrow(/Schedule 3/);
    }
    const changedCredit = { ...form1062, withGain: { ...form1062.withGain, credits: { ...credits, foreignTax: "0.01" } } };
    await expect(renderPrivateSchedule32026Section1062Review(workpaper, changedCredit, blank)).rejects.toThrow(/Part I/);
  });

  it("keeps public 2026 review and filing closed", async () => {
    expect(SCHEDULE_3_2026_CANDIDATE).toMatchObject({ exportsEnabled: false, filingQualified: false, reviewStatus: "independent-review-pending" });
    expect(PDF_MAPPING_PACKS[2026].reviewAvailable).toBe(false);
    expect(Object.hasOwn(REVIEW_TEMPLATE_PACKS, 2026)).toBe(false);
    expect(() => assertPdfExportAllowed(2026, 2026)).toThrow(/No qualified review/);
    expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/unavailable/);
    const final = await readBlank();
    expect(() => assertReviewTemplateBytes("f1040s3.pdf", final, 2025)).toThrow(/Unreviewed template revision/);
    assertReviewTemplateBytes("f1040s3.pdf", await readBlank("2025/f1040s3.pdf"), 2025);
  });
});
