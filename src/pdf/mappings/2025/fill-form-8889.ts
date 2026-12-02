import { assertPdfExportAllowed } from "../../export-policy.js";
/**
 * PDF filler for IRS Form 8889 — Health Savings Accounts (HSAs).
 *
 * Field names are from the official IRS fillable PDF (2025 tax year).
 * Field mapping was derived by inspecting field names in the blank PDF.
 *
 * To verify or update mappings, run the debug utility:
 *   fillDebugLabels('forms/blank/2025/f8889.pdf', 'forms/filled/f8889-debug.pdf')
 */

import { PDFDocument } from "pdf-lib";
import type { TaxReturnResult } from "@/models/outputs.js";
import type { TaxYearInput } from "@/models/inputs.js";
import type { Form8889Result } from "@/engine/forms/form-8889.js";
import {
  loadReviewTemplate,
  setTextField,
  setCurrencyField,
  setCheckBox,
} from "../../pdf-utils.js";

import { FORM_8889_PAPER_FIELDS as FORM_8889_FIELDS } from "../form-8889-fields.js";
export { FORM_8889_FIELDS };

const F = FORM_8889_FIELDS;

/**
 * Fill Form 8889 PDF from engine results.
 * Returns the filled PDFDocument (caller saves it).
 *
 * @param ownerKey - "primary" or "spouse" — determines which name/SSN go in the header.
 *   For single/HoH filers, always "primary". For MFJ with two HSAs, call once per owner.
 */
export async function fillForm8889(
  input: TaxYearInput,
  result: TaxReturnResult,
  blankPdfPath: string,
  ownerKey: "primary" | "spouse" = "primary",
): Promise<PDFDocument> {
  assertPdfExportAllowed(input.taxpayer.taxYear, result.taxYear);
  const doc = await loadReviewTemplate(blankPdfPath, 2025);
  const form = doc.getForm();

  // Resolve the correct Form 8889 result for this owner
  const f8889: Form8889Result | undefined =
    result.form8889ByOwner?.[ownerKey] ?? (ownerKey === "primary" ? result.form8889 : undefined);

  if (!f8889) return doc;

  // ── Header ──
  const person = ownerKey === "spouse" ? input.taxpayer.spouse : input.taxpayer.primary;
  if (person) {
    setTextField(form, F.name, `${person.firstName} ${person.lastName}`);
    setTextField(form, F.ssn, person.ssn.replace(/-/g, ""));
  }

  // ── Line 1: Coverage type ──
  if (f8889.coverageType === "self_only") {
    setCheckBox(form, F.selfOnly, true);
  } else if (f8889.coverageType === "family") {
    setCheckBox(form, F.family, true);
  }

  // ── Part I: HSA Contributions and Deduction (Lines 2–13) ──
  setCurrencyField(form, F.line2, f8889.line2);
  setCurrencyField(form, F.line3, f8889.line3);
  setCurrencyField(form, F.line4, f8889.line4);
  setCurrencyField(form, F.line5, f8889.line5);
  setCurrencyField(form, F.line6, f8889.line6);
  setCurrencyField(form, F.line7, f8889.line7);
  setCurrencyField(form, F.line8, f8889.line8);
  setCurrencyField(form, F.line9, f8889.line9);
  setCurrencyField(form, F.line10, f8889.line10);
  setCurrencyField(form, F.line11, f8889.line11);
  setCurrencyField(form, F.line12, f8889.line12);
  setCurrencyField(form, F.line13, f8889.line13);

  // ── Part II: HSA Distributions (Lines 14a–17b) ──
  setCurrencyField(form, F.line14a, f8889.line14a);
  setCurrencyField(form, F.line14b, f8889.line14b);
  setCurrencyField(form, F.line14c, f8889.line14c);
  setCurrencyField(form, F.line15, f8889.line15);
  setCurrencyField(form, F.line16, f8889.line16);
  setCheckBox(form, F.line17a, f8889.line17aHasException);
  setCurrencyField(form, F.line17b, f8889.line17b);

  // ── Part III: Failure to Maintain HDHP (Lines 18–21) ──
  setCurrencyField(form, F.line18, f8889.line18);
  setCurrencyField(form, F.line19, f8889.line19);
  setCurrencyField(form, F.line20, f8889.line20);
  setCurrencyField(form, F.line21, f8889.line21);

  return doc;
}
