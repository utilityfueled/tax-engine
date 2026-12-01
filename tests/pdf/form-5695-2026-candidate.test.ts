/** Spec: spec/federal/form-5695-2026-template.yaml. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { assertPdfExportAllowed, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import {
  FORM_5695_2026_CANDIDATE as candidate,
  renderPrivateForm56952026CarryforwardReview,
} from "@/pdf/mappings/2026/form-5695-candidate.js";

const blank = readFileSync(new URL("../../forms/blank/2026/f5695-draft.pdf", import.meta.url));
const originals = {
  filedCarryforward: { taxYear: 2025, recordReference: "Synthetic filed Form 5695", line16: "200" },
  limitWorksheet: { taxYear: 2026, recordReference: "Synthetic completed credit-limit worksheet", line3: "3595" },
  originalsConfirmed: true,
};

function contents(doc: PDFDocument) {
  return doc.getPages().map((page) =>
    page.node.normalizedEntries().Contents?.asArray().flatMap((reference) => {
      const stream = doc.context.lookup(reference);
      return stream instanceof PDFRawStream ? [stream] : [];
    }) ?? []
  );
}

function decoded(stream: PDFRawStream): Buffer {
  return Buffer.from(decodePDFRawStream(stream).decode());
}

describe("Form 5695 draft 2026 review candidate", () => {
  it("preserves the pinned draft and logical and visible fields", async () => {
    const source = await PDFDocument.load(blank);
    expect(source.getTitle()).toBe("2026 Form 5695");
    expect(blank.byteLength).toBe(180140);
    expect(createHash("sha256").update(blank).digest("hex")).toBe(candidate.sha256);
    expect(source.getForm().getFields().map((field) => field.getName())).toEqual(Object.values(candidate.fields));

    const rendered = await renderPrivateForm56952026CarryforwardReview(originals, blank);
    const pdf = await PDFDocument.load(rendered.bytes);
    expect(pdf.getPageCount()).toBe(2);
    const form = pdf.getForm();
    expect(form.getTextField(candidate.fields.names).getText()).toBeUndefined();
    expect(form.getTextField(candidate.fields.ssn).getText()).toBeUndefined();
    expect(form.getTextField(candidate.fields.line4).getText()).toBeUndefined();
    expect(rendered.schedule3Line5a.toFixed(0)).toBe("200");
    for (const [line, amount] of [["line1", "200"], ["line2", "3595"], ["line3", "200"]] as const) {
      const field = form.getTextField(candidate.fields[line]);
      expect(field.acroField.getValue()?.decodeText()).toBe(amount);
      const [widget] = field.acroField.getWidgets();
      const appearance = widget.getAppearances()?.normal;
      expect(appearance).toBeInstanceOf(PDFRawStream);
      expect(decoded(appearance as PDFRawStream).toString("ascii")).toContain(Buffer.from(amount).toString("hex").toUpperCase());
    }

    // The original cover and form contents (including the draft marks) remain.
    const before = contents(source);
    const after = contents(pdf);
    const noticeKey = PDFName.of("TaxEngineReviewNotice");
    for (const [index, page] of after.entries()) {
      const notice = page.filter((stream) => stream.dict.has(noticeKey));
      const originalContents = page.filter((stream) => !stream.dict.has(noticeKey)).map(decoded);
      expect(originalContents.at(0)?.toString("ascii")).toBe("q\n");
      expect(originalContents.at(-1)?.toString("ascii")).toBe("Q\n");
      expect(originalContents.slice(1, -1)).toEqual(before[index].map(decoded));
      expect(notice).toHaveLength(1);
      expect(decoded(notice[0]).toString("ascii")).toContain(Buffer.from(REVIEW_PDF_NOTICE).toString("hex").toUpperCase());
    }
  });

  it("maps partial and zero use with the exact unused amount", async () => {
    for (const [limit, used, carry] of [["125", "125", "75"], ["0", "0", "200"]] as const) {
      const rendered = await renderPrivateForm56952026CarryforwardReview({
        ...originals,
        limitWorksheet: { ...originals.limitWorksheet, line3: limit },
      }, blank);
      expect(rendered.schedule3Line5a.toFixed(0)).toBe(used);
      const form = (await PDFDocument.load(rendered.bytes)).getForm();
      expect(form.getTextField(candidate.fields.line2).getText()).toBe(limit);
      expect(form.getTextField(candidate.fields.line3).getText()).toBe(used);
      expect(form.getTextField(candidate.fields.line4).getText()).toBe(carry);
    }
  });

  it("holds missing or inconsistent source and release evidence", async () => {
    const { filedCarryforward, limitWorksheet } = originals;
    const invalid = [
      { ...originals, originalsConfirmed: false },
      { ...originals, filedCarryforward: { ...filedCarryforward, taxYear: 2024 } },
      { ...originals, filedCarryforward: { ...filedCarryforward, line16: "0" } },
      { ...originals, filedCarryforward: { ...filedCarryforward, line16: "200.49" } },
      { ...originals, limitWorksheet: { ...limitWorksheet, taxYear: 2025 } },
      { ...originals, limitWorksheet: { ...limitWorksheet, recordReference: "  " } },
      { ...originals, limitWorksheet: { ...limitWorksheet, line3: undefined } },
      { ...originals, limitWorksheet: { ...limitWorksheet, line3: "-1" } },
      { ...originals, limitWorksheet: { ...limitWorksheet, line3: "1e3" } },
      { ...originals, newPropertyCredits: "200" },
    ];
    for (const input of invalid) {
      await expect(renderPrivateForm56952026CarryforwardReview(input, blank)).rejects.toThrow(/confirmed.*records/i);
    }
    const edited = new Uint8Array(blank);
    edited[edited.length - 1] ^= 1;
    await expect(renderPrivateForm56952026CarryforwardReview(originals, edited)).rejects.toThrow(/unreviewed.*revision/i);
    expect(candidate.exportsEnabled).toBe(false);
    expect(candidate.filingQualified).toBe(false);
    expect(() => assertPdfExportAllowed(2026, 2026, "review")).toThrow(/no qualified review/i);
    expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/unavailable/i);
  });
});
