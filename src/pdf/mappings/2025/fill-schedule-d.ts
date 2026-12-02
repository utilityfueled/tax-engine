import { validateQofDispositionFacts } from "@/engine/forms/qof-disposition-facts.js";
import { assertPdfExportAllowed } from "../../export-policy.js";
import { charitableReviewOriginalSourceInput, type PreparedCharitableReview } from "../../charitable-review-context.js";
/**
 * PDF filler for IRS Schedule D (Form 1040) — Capital Gains and Losses.
 *
 * Field names from the official 2025 IRS fillable PDF.
 * Schedule D uses "topmostSubform[0]" as root.
 *
 * Part I: Short-Term (Lines 1a-7)
 * Part II: Long-Term (Lines 8a-15)
 * Part III: Summary (Lines 16-22, Page 2)
 */

import { PDFDocument } from "pdf-lib";
import Decimal from "decimal.js";
import type { TaxReturnResult } from "@/models/outputs.js";
import type { TaxYearInput } from "@/models/inputs.js";
import {
  loadReviewTemplate,
  setTextField,
  setCurrencyField,
  setCheckBox,
} from "../../pdf-utils.js";

import { SCHEDULE_D_FIELDS } from "../schedule-d-fields.js";

/** Look up a calculated line value from the audit trail. */
function getLineValue(result: TaxReturnResult, formName: string, line: string): Decimal | undefined {
  return result.allLines.find((item) => item.form === formName && item.line === line)?.value;
}

/** Fill the review-only ScheduleD from calculated, year-matched audit records. */
export async function fillScheduleD(
  input: TaxYearInput,
  result: TaxReturnResult,
  blankPdfPath: string,
  charitableReview?: PreparedCharitableReview,
): Promise<PDFDocument> {
  assertPdfExportAllowed(input.taxpayer.taxYear, result.taxYear);
  charitableReviewOriginalSourceInput(input, result, charitableReview);
  const qofDisposition = validateQofDispositionFacts(input.qofDispositionFacts, input.taxpayer.taxYear);
  const doc = await loadReviewTemplate(blankPdfPath, 2025);
  const form = doc.getForm();
  const F = SCHEDULE_D_FIELDS;
  const sd = result.scheduleD;
  const name = input.taxpayer.spouse
    ? `${input.taxpayer.primary.firstName} ${input.taxpayer.primary.lastName} & ${input.taxpayer.spouse.firstName} ${input.taxpayer.spouse.lastName}`
    : `${input.taxpayer.primary.firstName} ${input.taxpayer.primary.lastName}`;
  setTextField(form, F.name, name);
  setTextField(form, F.ssn, input.taxpayer.primary.ssn.replace(/-/g, ""));
  if (!sd) return doc;

  // An omitted answer remains unknown. A positive event needs complete records.
  if (qofDisposition === false) setCheckBox(form, F.qofDispositionNo, true);
  if (qofDisposition === true) setCheckBox(form, F.qofDispositionYes, true);

  // All current dispositions appear on8949. Combine both original reporting
  // categories printed on each ScheduleD row before whole-dollar presentation.
  for (const [categories, fields] of [
    [["Part I Box A", "Part I Box G"], [F.line1bProceeds, F.line1bCostBasis, F.line1bAdjustments, F.line1bGainLoss]],
    [["Part I Box B", "Part I Box H"], [F.line2Proceeds, F.line2CostBasis, F.line2Adjustments, F.line2GainLoss]],
    [["Part I Box C", "Part I Box I"], [F.line3Proceeds, F.line3CostBasis, F.line3Adjustments, F.line3GainLoss]],
    [["Part II Box D", "Part II Box J"], [F.line8bProceeds, F.line8bCostBasis, F.line8bAdjustments, F.line8bGainLoss]],
    [["Part II Box E", "Part II Box K"], [F.line9Proceeds, F.line9CostBasis, F.line9Adjustments, F.line9GainLoss]],
    [["Part II Box F", "Part II Box L"], [F.line10Proceeds, F.line10CostBasis, F.line10Adjustments, F.line10GainLoss]],
  ] as const) {
    const totals = fields.map(() => new Decimal(0));
    let present = false;
    for (const category of categories) {
      const line = result.allLines.find(item => item.form === "Form 8949" && item.line === category);
      if (!line) continue;
      present = true;
      const values = [line.inputs.proceeds, line.inputs.cost, line.inputs.adjustments, line.value];
      values.forEach((value, index) => {
        if (!Decimal.isDecimal(value)) throw new Error("Form8949 monetary audit inputs must be Decimal values");
        totals[index] = totals[index].plus(value);
      });
    }
    if (present) fields.forEach((field, index) => setCurrencyField(form, field, totals[index]));
  }
  for (const [line, field] of [["4", F.line4], ["5", F.line5], ["11", F.line11], ["12", F.line12], ["13", F.line13]] as const) {
    const value = getLineValue(result, "Sched D", line);
    if (value !== undefined) setCurrencyField(form, field, value);
  }
  // These fields already have parentheses printed on the physical form.
  for (const [line, field] of [["6", F.line6], ["14", F.line14]] as const) {
    const value = getLineValue(result, "Sched D", line);
    if (value !== undefined) setCurrencyField(form, field, value.abs());
  }
  setCurrencyField(form, F.line7, sd.netShortTerm);
  setCurrencyField(form, F.line15, sd.netLongTerm);
  setCurrencyField(form, F.line16, sd.netCapitalGainLoss);

  // Only net gains reach17. Loss/zero paths skip17-20.
  const bothGains = sd.netLongTerm.gt(0) && sd.netCapitalGainLoss.gt(0);
  if (sd.netCapitalGainLoss.gt(0)) {
    setCheckBox(form, F.line17Yes, bothGains);
    setCheckBox(form, F.line17No, !bothGains);
  }
  if (bothGains) {
    const line18 = getLineValue(result, "Sched D", "18");
    const line19 = getLineValue(result, "Sched D", "19");
    if (line18 !== undefined) setCurrencyField(form, F.line18, line18);
    if (line19 !== undefined) setCurrencyField(form, F.line19, line19);
    // A missing special-gain worksheet is unknown, not a zero certificate.
    if (result.form4952 || (line18 !== undefined && line19 !== undefined)) {
      const ordinaryWorksheet = !result.form4952 && line18?.isZero() === true && line19?.isZero() === true;
      setCheckBox(form, F.line20Yes, ordinaryWorksheet);
      setCheckBox(form, F.line20No, !ordinaryWorksheet);
    }
  }
  if (sd.netCapitalGainLoss.lt(0)) {
    setCurrencyField(form, F.line21, sd.capitalLossDeduction.abs());
  }
  // Both-gain paths stop at20; otherwise22 asks only about qualified dividends.
  if (!bothGains) {
    const hasQualifiedDividends = result.qualifiedDividends.gt(0);
    setCheckBox(form, F.line22Yes, hasQualifiedDividends);
    setCheckBox(form, F.line22No, !hasQualifiedDividends);
  }
  return doc;
}

export { SCHEDULE_D_FIELDS };
