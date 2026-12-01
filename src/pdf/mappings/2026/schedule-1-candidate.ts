/** Spec: spec/federal/schedule-1-2026-template.yaml. Private transfer review. */
import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import type { TaxReturnResult } from "@/models/outputs.js";
import { roundDollar } from "@/utils/decimal.js";
import { markReviewPdf } from "../../export-policy.js";
import { formatCurrency, loadPdfDocumentQuietly } from "../../pdf-utils.js";
import { removeTrustedTemplateLegacyFormData } from "../../trusted-review-template-cleanup.js";
import { FORM_1040_2026_SETTLEMENT_CANDIDATE } from "./form-1040-settlement-candidate.js";

const schedule1Sha256 = "975a0829bf951d2fd8e9120a7e24b795eed4d7651b0fd5969cca2c7188cb62c7";

function auditAmount(rows: TaxReturnResult["allLines"], form: string, line: string): Decimal {
  const matches = rows.filter(row => row.form === form && row.line === line);
  const value = matches[0]?.value;
  if (matches.length !== 1 || !Decimal.isDecimal(value) || !value.isFinite()) {
    throw new Error(`${form} line ${line} requires a unique finite audit amount.`);
  }
  return value;
}

export async function renderPrivateSchedule12026TransferReview(
  result: TaxReturnResult,
  scheduleTemplate: Uint8Array,
  returnTemplate: Uint8Array,
) {
  const scheduleBlank = Uint8Array.from(scheduleTemplate);
  const returnBlank = Uint8Array.from(returnTemplate);
  if (createHash("sha256").update(scheduleBlank).digest("hex") !== schedule1Sha256) {
    throw new Error("Unreviewed 2026 Schedule 1 template revision.");
  }
  if (createHash("sha256").update(returnBlank).digest("hex") !== FORM_1040_2026_SETTLEMENT_CANDIDATE.sha256) {
    throw new Error("Unreviewed 2026 Form 1040 template revision.");
  }
  if (result.taxYear !== 2026) throw new Error("Schedule 1 transfer review requires a 2026 return.");
  const schedule = result.schedule1;
  if (!schedule) throw new Error("Schedule 1 transfer review requires a completed Schedule 1 audit.");

  const summary = [
    ["9", schedule.totalOtherIncome, "Page1[0].f1_37[0]"],
    ["10", schedule.totalAdditionalIncome, "Page1[0].f1_38[0]", "Page1[0].f1_72[0]"],
    ["25", schedule.otherAdjustmentsTotal, "Page2[0].f2_29[0]"],
    ["26", schedule.totalAdjustments, "Page2[0].f2_30[0]", "Page1[0].f1_74[0]"],
  ] as const;
  for (const [line, amount] of summary) {
    if (!auditAmount(schedule.lines, "Sched 1", line).eq(amount)
      || !auditAmount(result.allLines, "Sched 1", line).eq(amount)) {
      throw new Error(`Schedule 1 line ${line} does not reconcile with its return audit.`);
    }
  }
  if (!schedule.totalAdditionalIncome.eq(result.otherIncome)
    || !schedule.totalAdditionalIncome.eq(auditAmount(result.allLines, "1040", "8"))
    || !schedule.totalAdjustments.eq(result.adjustmentsToIncome)
    || !schedule.totalAdjustments.eq(auditAmount(result.allLines, "1040", "10"))) {
    throw new Error("Schedule 1 transfers do not reconcile with Form 1040.");
  }

  const [schedulePdf, returnPdf] = await Promise.all([
    loadPdfDocumentQuietly(scheduleBlank), loadPdfDocumentQuietly(returnBlank),
  ]);
  removeTrustedTemplateLegacyFormData(schedulePdf);
  removeTrustedTemplateLegacyFormData(returnPdf);
  const scheduleForm = schedulePdf.getForm();
  const returnForm = returnPdf.getForm();
  for (const [, amount, field, destination] of summary) {
    const text = formatCurrency(roundDollar(amount)) || "0";
    scheduleForm.getTextField(`topmostSubform[0].${field}`).setText(text);
    if (destination) returnForm.getTextField(`topmostSubform[0].${destination}`).setText(text);
  }
  await Promise.all([markReviewPdf(schedulePdf), markReviewPdf(returnPdf)]);
  const [schedule1, form1040] = await Promise.all([schedulePdf.save(), returnPdf.save()]);
  return { schedule1, form1040 };
}
