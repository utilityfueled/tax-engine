/** Private official PA Schedule C, PA-40 C (EX) 03-26 (FI). Spec: spec/state/pa-ordinary-w2-private-paper.yaml (schedule-c-paper). */
import { sha256 } from "@noble/hashes/sha2.js";
import Decimal from "decimal.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { PDFButton, PDFCheckBox, PDFDocument, PDFName } from "pdf-lib";
import type { PAScheduleCResult } from "@/engine/state/pa-schedule-c.js";
import { flattenForm } from "./flatten-form.js";
import { preparePA40OfficialWidget, selectPA40OfficialWidget } from "./mappings/2025/pa-40-fields.js";
import { officialPaperTextWriter } from "./official-paper-text.js";
import { removeTrustedTemplateLegacyFormData } from "./trusted-review-template-cleanup.js";

/**
 * PA-40 C (EX) 03-26 (FI), downloaded from pa.gov/.../pit/documents/pa-40c.pdf (forms/blank/2025/pa-schedule-c.pdf). The
 * Department publishes one undated Schedule C with a "20__" year box; no 2025-dated revision exists.
 */
export const PA_SCHEDULE_C_TEMPLATE_SHA256 = "520555065fec4b85f757fa5cd2f3564c507464954553e376d1922bc7a75b8098";

const fields = {
  year: "Year", name: "Name of Owner as shown PA tax return", ssn: "Owner's Social Security Number",
  activity: "Main business activity", product: "product or service", businessName: "Business Name",
  street: "Business address (number & street)", cityStateZip: "City, State and Zip Code", naics: "Federal NAICS Code",
  // Item F: the left oval beside "(1) Cash" carries the on-state "2" (located by the printed labels, x 104.6).
  accountingMethod: "F.  Accounting Method(s)", cash: "2",
  // Item H (home office) is the second Yes/No row; "No" is the right-hand oval with on-state "4".
  homeOffice: "C2. Yes/No", homeOfficeNo: "4",
  line1a: "1. a Gross receipts or sales", line1c: "1. c. Balance", line3: "3. Gross profit", line5: "5. Total Income",
  line28: "28. Supplies", line38: "38. Total Expenses. Add Lines 6 through 37", line39: "39. Net Profit of Loss",
} as const;

export interface PAScheduleCPaperBusiness {
  activity: string; product: string; street: string; cityStateZip: string; naics: string;
}

/**
 * Fills page one of the official PA Schedule C for a cash-method service business whose only expense is supplies, and
 * returns it flattened. Lines come from the engine, which rounds each line and computes totals from the rounded lines.
 */
export async function fillPAScheduleCPaper(args: { template: Uint8Array; name: string; ssn: string; schedule: PAScheduleCResult; business: PAScheduleCPaperBusiness }) {
  if (bytesToHex(sha256(args.template)) !== PA_SCHEDULE_C_TEMPLATE_SHA256) throw new Error("Unexpected PA Schedule C template revision.");
  const s = args.schedule;
  const printedExpenses = [s.line28];
  const otherLines = [s.line1b, s.line2, s.line4, s.line6, s.line7, s.line8, s.line9, s.line10, s.line11, s.line12, s.line13a, s.line13b, s.line14,
    s.line15, s.line16, s.line17, s.line18, s.line19, s.line20, s.line21, s.line22, s.line23, s.line24, s.line25, s.line26, s.line27, s.line29,
    s.line30, s.line31, s.line32, s.line33, s.line34, s.line35, s.line36, s.line37];
  if (otherLines.some(value => !value.isZero()) || !s.line39.gt(0) || !s.line1c.eq(s.line1a) || !s.line3.eq(s.line1c) || !s.line5.eq(s.line3)
    || !s.line38.eq(printedExpenses.reduce((sum, value) => sum.plus(value), new Decimal(0))) || !s.line39.eq(s.line5.minus(s.line38))) {
    throw new Error("This PA Schedule C prints only gross receipts and supplies for a profitable cash service business.");
  }
  const lines = { "1a": s.line1a, "1c": s.line1c, "3": s.line3, "5": s.line5, "28": s.line28, "38": s.line38, "39": s.line39 };
  const doc = await PDFDocument.load(args.template);
  removeTrustedTemplateLegacyFormData(doc);
  const form = doc.getForm();
  const write = await officialPaperTextWriter(doc);
  for (const field of form.getFields()) {
    const screenOnlyButton = field instanceof PDFButton && field.acroField.getWidgets().every(widget => (widget.getFlags() & 4) === 0);
    if (screenOnlyButton) form.removeField(field);
    else if (field instanceof PDFCheckBox) preparePA40OfficialWidget(form, field.getName());
  }
  write(fields.year, "25");
  write(fields.name, args.name);
  write(fields.ssn, args.ssn);
  write(fields.activity, args.business.activity);
  write(fields.product, args.business.product);
  write(fields.street, args.business.street);
  write(fields.cityStateZip, args.business.cityStateZip);
  write(fields.naics, args.business.naics);
  selectPA40OfficialWidget(form, fields.accountingMethod, fields.cash);
  selectPA40OfficialWidget(form, fields.homeOffice, fields.homeOfficeNo);
  const printed: Record<string, string> = {};
  for (const [line, value] of Object.entries(lines)) {
    if (line === "28" && value.isZero()) continue;
    printed[line] = value.toFixed(0);
    write(fields[`line${line}` as keyof typeof fields], printed[line]);
  }
  await flattenForm(form, { requireCurrentAppearances: true });
  for (const page of doc.getPages()) page.node.delete(PDFName.of("Annots"));
  return { doc, lines: printed };
}
