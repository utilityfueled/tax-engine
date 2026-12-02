import { assertPdfExportAllowed } from "../../export-policy.js";
/**
 * PDF filler for IRS Form 8880 — Credit for Qualified Retirement Savings
 * Contributions (Saver's Credit).
 *
 * Field names verified against 2025 Form 8880 fillable PDF field inspection.
 */

import { PDFDocument, PDFTextField } from "pdf-lib";
import type { TaxReturnResult } from "@/models/outputs.js";
import type { TaxYearInput } from "@/models/inputs.js";
import {
  loadReviewTemplate,
  setTextField,
  setCurrencyField,
} from "../../pdf-utils.js";

import { FORM_8880_FIELDS } from "../saver-credit-fields.js";
export { FORM_8880_FIELDS };

// ─── Fill Logic ────────────────────────────────────────────────────────────

/**
 * Fill IRS Form 8880 PDF from engine calculation results.
 * Returns the filled PDFDocument (caller saves it).
 */
export async function fillForm8880(
  input: TaxYearInput,
  result: TaxReturnResult,
  blankPdfPath: string,
): Promise<PDFDocument> {
  assertPdfExportAllowed(input.taxpayer.taxYear, result.taxYear);
  const doc = await loadReviewTemplate(blankPdfPath, 2025);
  const form = doc.getForm();
  const F = FORM_8880_FIELDS;
  const f8880 = result.form8880;

  // ── Header ──
  const name = input.taxpayer.spouse
    ? `${input.taxpayer.primary.firstName} ${input.taxpayer.primary.lastName} & ${input.taxpayer.spouse.firstName} ${input.taxpayer.spouse.lastName}`
    : `${input.taxpayer.primary.firstName} ${input.taxpayer.primary.lastName}`;
  setTextField(form, F.name, name);
  setTextField(form, F.ssn, input.taxpayer.primary.ssn.replace(/-/g, ""));

  if (!f8880) return doc;

  // ── Lines 1–6: Contribution table ──
  setCurrencyField(form, F.line1a, f8880.line1a);
  setCurrencyField(form, F.line1b, f8880.line1b);
  setCurrencyField(form, F.line2a, f8880.line2a);
  setCurrencyField(form, F.line2b, f8880.line2b);
  setCurrencyField(form, F.line3a, f8880.line3a);
  setCurrencyField(form, F.line3b, f8880.line3b);
  setCurrencyField(form, F.line4a, f8880.line4a);
  setCurrencyField(form, F.line4b, f8880.line4b);
  setCurrencyField(form, F.line5a, f8880.line5a);
  setCurrencyField(form, F.line5b, f8880.line5b);
  setCurrencyField(form, F.line6a, f8880.line6a);
  setCurrencyField(form, F.line6b, f8880.line6b);

  // ── Lines 7–12: Computation ──
  setCurrencyField(form, F.line7, f8880.line7);
  setCurrencyField(form, F.line8, f8880.line8);

  // Line 9: Credit rate decimal (e.g., ".50", ".20", ".10")
  // The PDF field has maxLength=1 (IRS quirk from XFA conversion),
  // so we clear the constraint before setting the rate string.
  if (!f8880.line9.isZero()) {
    const rateStr = f8880.line9.toFixed(2).replace(/^0/, "");
    try {
      const rateField = form.getField(F.line9);
      if (rateField instanceof PDFTextField) {
        rateField.setMaxLength(undefined);
        rateField.setText(rateStr);
      }
    } catch {
      // Field not found — skip silently.
    }
  }

  setCurrencyField(form, F.line10, f8880.line10);
  setCurrencyField(form, F.line11, f8880.line11);
  setCurrencyField(form, F.line12, f8880.line12);

  return doc;
}

/** Exported field map for testing and inspection. */
export { FORM_8880_FIELDS as FORM_8880_FIELDS_MAP };
