import { assertPdfExportAllowed } from "../../export-policy.js";
/**
 * PDF filler for IRS Schedule 3 (Form 1040) — Additional Credits and Payments.
 *
 * Field names from the official 2025 IRS fillable PDF, verified via debug label fill.
 */

import { PDFDocument } from "pdf-lib";
import type { TaxReturnResult } from "@/models/outputs.js";
import type { TaxYearInput } from "@/models/inputs.js";
import {
  loadReviewTemplate,
  setTextField,
  setCurrencyField,
} from "../../pdf-utils.js";

import { SCHEDULE_3_2025_FIELDS as FIELDS } from "../saver-credit-fields.js";

// ─── Fill Logic ────────────────────────────────────────────────────────────

/**
 * Fill IRS Schedule 3 PDF from engine calculation results.
 * Returns the filled PDFDocument (caller saves it).
 */
export async function fillSchedule3(
  input: TaxYearInput,
  result: TaxReturnResult,
  blankPdfPath: string,
): Promise<PDFDocument> {
  assertPdfExportAllowed(input.taxpayer.taxYear, result.taxYear);
  const doc = await loadReviewTemplate(blankPdfPath, 2025);
  const form = doc.getForm();
  const F = FIELDS;
  const s3 = result.schedule3;

  // ── Header ──
  const name = input.taxpayer.spouse
    ? `${input.taxpayer.primary.firstName} ${input.taxpayer.primary.lastName} & ${input.taxpayer.spouse.firstName} ${input.taxpayer.spouse.lastName}`
    : `${input.taxpayer.primary.firstName} ${input.taxpayer.primary.lastName}`;
  setTextField(form, F.name, name);
  setTextField(form, F.ssn, input.taxpayer.primary.ssn.replace(/-/g, ""));

  if (!s3) return doc;

  // Copy each printed line from the engine audit. In particular line 7 is
  // only the line-6 subtotal, and extension payments belong on line 10.
  for (const line of ["1", "2", "3", "4", "5a", "5b", "6a", "6b", "6c", "6d", "6f", "6m", "7", "8", "9", "10", "11", "13b", "14", "15"] as const) {
    const matches = s3.lines.filter(entry => entry.line === line);
    if (matches.length !== 1 || !matches[0].value.isFinite()) {
      throw new Error(`Missing, duplicate or invalid Schedule 3 audit entry ${line}`);
    }
    setCurrencyField(form, F[`line${line}`], matches[0].value);
  }

  return doc;
}

/** Exported field map for testing and inspection. */
export { FIELDS as SCHEDULE_3_FIELDS };
