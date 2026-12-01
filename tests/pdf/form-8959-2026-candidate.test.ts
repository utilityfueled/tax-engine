/** Spec: spec/federal/form-8959-2026-template.yaml. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { decodePDFRawStream, PDFCheckBox, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, PDFTextField } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { assertPdfExportAllowed, PDF_MAPPING_PACKS, REVIEW_PDF_NOTICE } from "@/pdf/export-policy.js";
import { simpleW2Fixture } from "../fixtures/simple-w2.js";

const form8959 = readFileSync(new URL("../../forms/blank/2026/f8959-draft.pdf", import.meta.url));
const form1040 = readFileSync(new URL("../../forms/blank/2026/f1040.pdf", import.meta.url));
const schedule2 = readFileSync(new URL("../../forms/blank/2026/f1040s2.pdf", import.meta.url));
const schedule2Draft = readFileSync(new URL("../../forms/blank/2026/f1040s2-draft.pdf", import.meta.url));
const templates = { form8959, schedule2 };
const loadCandidate = () => import("@/pdf/mappings/2026/form-8959-candidate.js");

const childLine12 = "topmostSubform[0].Page1[0].f1_14[0]";
const childLine18 = "topmostSubform[0].Page1[0].f1_20[0]";
const parentLine11 = "form1[0].Page1[0].f1_22[0]";
const parentLine17b = "form1[0].Page2[0].f2_12[0]";

type PrintedItem = { str: string; transform: number[] };
type PdfTextTask = {
  promise: Promise<{ getPage: (pageNumber: number) => Promise<{ getTextContent: () => Promise<{ items: unknown[] }> }> }>;
  destroy: () => Promise<void>;
};

async function printedRows(bytes: Uint8Array, pageNumbers: number[]): Promise<PrintedItem[][]> {
  const webRequire = createRequire(new URL("../../apps/web/package.json", import.meta.url));
  const entry = pathToFileURL(webRequire.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href;
  const { getDocument }: { getDocument: (options: { data: Uint8Array; useWorkerFetch: boolean }) => PdfTextTask }
    = await import(/* @vite-ignore */ entry);
  const load = getDocument({ data: Uint8Array.from(bytes), useWorkerFetch: false });
  try {
    const doc = await load.promise;
    return await Promise.all(pageNumbers.map(async pageNumber => {
      const page = await doc.getPage(pageNumber);
      const { items } = await page.getTextContent();
      return items.filter((item): item is PrintedItem => typeof item === "object" && item !== null && "str" in item);
    }));
  } finally {
    await load.destroy();
  }
}

const input = TaxYearInputSchema.parse({
  ...simpleW2Fixture,
  taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: 2026 },
  w2s: [{
    ...simpleW2Fixture.w2s[0], taxYear: 2026, accountHolder: "primary", wages: "220000",
    socialSecurityWages: "184500", socialSecurityTips: "0", socialSecurityWithheld: "11439",
    medicareWages: "220000", medicareWithheld: "3370", federalWithheld: "60000",
  }],
  form1099Nec: [{ payer: "Fictional client", taxYear: 2026, accountHolder: "primary", nonemployeeCompensation: "10000" }],
});

const originals = {
  originalsConfirmed: true,
  form1040AttachmentConfirmed: true,
  noOtherMedicareTaxSourcesConfirmed: true,
  ordinaryNecOnlyWithoutExpensesConfirmed: true,
  regularScheduleSEWithoutExceptionsConfirmed: true,
  w2: { taxYear: 2026, recordReference: "Fictional W-2", box5: "220000.00", box6: "3370.00" },
  form1099Nec: { taxYear: 2026, recordReference: "Fictional Form 1099-NEC", box1a: "10000.00" },
  scheduleSE: { taxYear: 2026, recordReference: "Fictional completed Schedule SE", line6: "9235" },
};

function contents(doc: PDFDocument) {
  return doc.getPages().map((page) => page.node.normalizedEntries().Contents?.asArray().flatMap((reference) => {
    const stream = doc.context.lookup(reference);
    return stream instanceof PDFRawStream ? [stream] : [];
  }) ?? []);
}

const decoded = (stream: PDFRawStream) => Buffer.from(decodePDFRawStream(stream).decode());

function expectReviewedPages(source: PDFDocument, completed: PDFDocument) {
  expect(completed.getSubject()).toBe(REVIEW_PDF_NOTICE);
  const noticeKey = PDFName.of("TaxEngineReviewNotice");
  const original = contents(source);
  expect(completed.getPageCount()).toBe(source.getPageCount());
  for (const [index, page] of contents(completed).entries()) {
    const notices = page.filter(stream => stream.dict.has(noticeKey));
    const retained = page.filter(stream => !stream.dict.has(noticeKey)).map(decoded);
    expect(retained.at(0)?.toString("ascii")).toBe("q\n");
    expect(retained.at(-1)?.toString("ascii")).toBe("Q\n");
    expect(retained.slice(1, -1)).toEqual(original[index].map(decoded));
    expect(notices).toHaveLength(1);
    expect(decoded(notices[0]).toString("ascii")).toContain(Buffer.from(REVIEW_PDF_NOTICE).toString("hex").toUpperCase());
  }
}

function expectVisibleText(field: PDFTextField, amount: string) {
  expect(field.acroField.getValue()?.decodeText()).toBe(amount);
  const [widget] = field.acroField.getWidgets();
  const appearance = widget.getAppearances()?.normal;
  expect(appearance).toBeInstanceOf(PDFRawStream);
  expect(decoded(appearance as PDFRawStream).toString("ascii")).toContain(Buffer.from(amount).toString("hex").toUpperCase());
}

describe("Draft Form 8959 and final Schedule 2 private 2026 review candidate", () => {
  it("pins the official draft child and final parent and identifies the printed transfer widgets", async () => {
    const { FORM_8959_2026_CANDIDATE: candidate } = await loadCandidate();
    const [child, parent] = await Promise.all([PDFDocument.load(form8959), PDFDocument.load(schedule2)]);
    expect(child.getTitle()).toBe("2026 Form 8959");
    expect(parent.getTitle()).toBe("2026 Schedule 2 (Form 1040)");
    expect([form8959.length, schedule2.length]).toEqual([194202, 102770]);
    expect(createHash("sha256").update(form8959).digest("hex"))
      .toBe("8f663b2ca3dd052537a4d8aea4ae9aada0606b0f7dc7711fa8948489ef870d2f");
    expect(createHash("sha256").update(schedule2).digest("hex"))
      .toBe("f77ecdf5d4cd5096e544e4f93c3263bbb0bd444f4dc20b08c627b6d01190ae88");
    expect(candidate).toMatchObject({
      fields: { 12: childLine12, 18: childLine18 },
      schedule2: { 11: parentLine11, "17b": parentLine17b, sha256: "f77ecdf5d4cd5096e544e4f93c3263bbb0bd444f4dc20b08c627b6d01190ae88" },
    });
    for (const [doc, name, page, x, y] of [
      [child, childLine12, 1, 505, 384.469],
      [child, childLine18, 1, 505, 240.469],
      [parent, parentLine11, 0, 505, 288.5],
      [parent, parentLine17b, 1, 411.4, 504.5],
    ] as const) {
      const field = doc.getForm().getTextField(name);
      const [widget] = field.acroField.getWidgets();
      expect(widget.P()).toBe(doc.getPage(page).ref);
      expect(widget.getRectangle()).toMatchObject({ x, y });
    }
    for (const [name, label] of [
      [childLine12, /12\. .*Schedule 2 .*line 17b/],
      [childLine18, /18\. Additional Medicare Tax on self-employment income.*Schedule 2 .*line 11/],
    ] as const) {
      const field = child.getForm().getTextField(name);
      expect(field.acroField.dict.lookupMaybe(PDFName.of("TU"), PDFString, PDFHexString)?.decodeText()).toMatch(label);
    }
  });

  it("matches the printed final Schedule 2 rows and both Form 1040 transfers", async () => {
    const [[partI, partII], [returnPage]] = await Promise.all([printedRows(schedule2, [1, 2]), printedRows(form1040, [2])]);
    const lineAt = (items: PrintedItem[], y: number) => items
      .filter(({ transform }) => Math.abs(transform[5] - y) < 0.5)
      .map(({ str }) => str).join(" ").replace(/ +/g, " ").trim();
    expect(lineAt(partI, 290.574)).toMatch(/^11 Additional Medicare Tax on self-employment income.*Form 8959/);
    expect(lineAt(partII, 530.577)).toMatch(/^17 ?a Household employment taxes.*Schedule H/);
    expect(lineAt(partII, 517.874)).toMatch(/^17 ?b Additional Medicare tax on Medicare wages and RRTA compensation/);
    expect(lineAt(partI, 435.074)).toMatch(/^3 Add lines 1z and 2.*line 17/);
    expect(`${lineAt(partII, 362.372)} ${lineAt(partII, 351.572)}`).toMatch(/^21 Add lines 15 and 20.*Form 1040 or 1040-SR.*line 23/);
    expect(lineAt(returnPage, 602.289)).toMatch(/^17 Amount from Schedule 2, line 3/);
    expect(lineAt(returnPage, 530.289)).toMatch(/^23 Additional taxes, including self-employment tax, from Schedule 2, line 21/);
  });

  it("renders distinct wage and self-employment transfers on both saved private copies", async () => {
    const { renderPrivateForm89592026Schedule2Review: render } = await loadCandidate();
    const bytes = await render(input, originals, templates);
    const [child, parent, childSource, parentSource] = await Promise.all([
      PDFDocument.load(bytes.form8959), PDFDocument.load(bytes.schedule2), PDFDocument.load(form8959), PDFDocument.load(schedule2),
    ]);
    expect([child.getPageCount(), parent.getPageCount()]).toEqual([2, 2]);
    expectReviewedPages(childSource, child);
    expectReviewedPages(parentSource, parent);

    const wages = child.getForm().getTextField(childLine12);
    const selfEmployment = child.getForm().getTextField(childLine18);
    expectVisibleText(wages, "180");
    expectVisibleText(selfEmployment, "83");
    expectVisibleText(parent.getForm().getTextField(parentLine17b), "180");
    expectVisibleText(parent.getForm().getTextField(parentLine11), "83");
    expect(child.getForm().getFields().map(field => (field as PDFTextField).getText())).toEqual([
      undefined, undefined, "220000", undefined, undefined, "220000", "200000", "20000", "180",
      undefined, undefined, undefined, undefined, "180", "9235", "200000", "220000", "0", "9235", "83",
      "3370", "220000", "3190", "180", undefined, "180",
    ]);
    const populated = parent.getForm().getFields().flatMap((field) => {
      if (field instanceof PDFTextField && field.getText()) return [[field.getName(), field.getText()]];
      if (field instanceof PDFCheckBox && field.isChecked()) return [[field.getName(), true]];
      return [];
    });
    expect(populated).toEqual([[parentLine11, "83"], [parentLine17b, "180"]]);
  });

  it("rejects missing or conflicting originals and unsupported sources", async () => {
    const { renderPrivateForm89592026Schedule2Review: render } = await loadCandidate();
    for (const evidence of [
      undefined, { ...originals, originalsConfirmed: false }, { ...originals, noOtherMedicareTaxSourcesConfirmed: false },
      { ...originals, w2: { ...originals.w2, box6: undefined } }, { ...originals, w2: { ...originals.w2, taxYear: 2025 } },
      { ...originals, w2: { ...originals.w2, box6: "3370.01" } }, { ...originals, scheduleSE: undefined },
      { ...originals, scheduleSE: { ...originals.scheduleSE, recordReference: " " } },
      { ...originals, scheduleSE: { ...originals.scheduleSE, line6: "0" } },
    ]) {
      await expect(render(input, evidence, templates)).rejects.toThrow(/original|Schedule SE/);
    }
    await expect(render({ ...input, w2s: [] }, originals, templates)).rejects.toThrow(/original/);
    await expect(render({ ...input, form8919: { wagesNotReportedOnW2: "100" } }, originals, templates)).rejects.toThrow(/original|support/);
  });

  it("binds the completed Schedule SE line to the confirmed Form 1099-NEC return", async () => {
    const { renderPrivateForm89592026Schedule2Review: render } = await loadCandidate();
    const conflicting = { ...originals, scheduleSE: { ...originals.scheduleSE, line6: "9999" } };
    await expect(render(input, conflicting, templates)).rejects.toThrow(/Schedule SE line 6/);
    const changedCompensation = {
      ...input, form1099Nec: [{ ...input.form1099Nec[0], nonemployeeCompensation: "11000" }],
    };
    await expect(render(changedCompensation, originals, templates)).rejects.toThrow(/matching original.*1099-NEC/);
    await expect(render(changedCompensation, {
      ...originals, form1099Nec: { ...originals.form1099Nec, box1a: "11000" },
    }, templates)).rejects.toThrow(/Schedule SE line 6/);
    await expect(render(input, { ...originals, form1099Nec: undefined }, templates)).rejects.toThrow(/original/);
    await expect(render(input, { ...originals, regularScheduleSEWithoutExceptionsConfirmed: false }, templates)).rejects.toThrow(/original/);
    await expect(render({ ...input, scheduleC: { expenses: { officeExpense: "500" } } }, originals, templates))
      .rejects.toThrow(/other business sources/);
  });

  it("rejects either unreviewed blank and keeps public PDF exports gated", async () => {
    const { FORM_8959_2026_CANDIDATE: candidate, renderPrivateForm89592026Schedule2Review: render } = await loadCandidate();
    for (const name of ["form8959", "schedule2"] as const) {
      const modified = Uint8Array.from(templates[name]);
      modified[modified.length - 1] ^= 1;
      await expect(render(input, originals, { ...templates, [name]: modified })).rejects.toThrow(/unreviewed/i);
    }
    await expect(render(input, originals, { form8959, schedule2: schedule2Draft })).rejects.toThrow(/unreviewed/i);
    expect(candidate).toMatchObject({ taxYear: 2026, exportsEnabled: false, filingQualified: false });
    expect(PDF_MAPPING_PACKS[2026]).toMatchObject({ reviewAvailable: false, filingQualified: false });
    expect(() => assertPdfExportAllowed(2026, 2026)).toThrow(/no qualified review/i);
    expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/filing exports are unavailable/i);
  });
});
