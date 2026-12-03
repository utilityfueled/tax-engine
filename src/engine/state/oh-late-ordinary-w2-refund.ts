/** Spec: spec/state/oh-late-ordinary-w2-refund.yaml. */
import { hasOrdinaryOhioW2Sources, hasOrdinaryOhioJointW2Sources } from "@/models/ohio-ordinary-bank-interest.js";
import { OrdinaryOvertimeWorksheet } from "../forms/ordinary-w2-qualified-overtime.js";
import Decimal from "decimal.js";
import type { TaxYearInput } from "@/models/inputs.js";
import type { OhioPaymentFacts } from "@/models/ohio-payments.js";

export const OHIO_LATE_W2_REFUND = "ohio-2025-late-original-w2-refund" as const;

export function lateW2RefundAccount(input: TaxYearInput, facts: OhioPaymentFacts): boolean {
  const { schedule1A, ...wageSources } = input;
  if (!hasOrdinaryOhioW2Sources(wageSources) && (schedule1A || !hasOrdinaryOhioJointW2Sources(wageSources))) return false;
  if (schedule1A) {
    const worksheet = OrdinaryOvertimeWorksheet.safeParse(schedule1A);
    const w2 = input.w2s[0];
    if (!worksheet.success || worksheet.data.sourceTaxYear !== 2025 || !w2 ||
      input.form1099Int.length || w2.box12CodeTT !== undefined ||
      !new Decimal(worksheet.data.overtime[0].reportedCompensation).eq(w2.wages)) return false;
  }
  return facts.currentTiming.kind === "expected" && facts.returnKind === "original"
    && facts.filingExtension.kind === "none" && facts.paymentExtension.kind === "none"
    && facts.remainingTaxPayment.status === "no_remaining_tax" && !facts.paymentRows.length
    && facts.priorCreditCarryforward.status === "none"
    && [facts.balanceFacts.useTax, facts.balanceFacts.outgoingCarryforward, facts.balanceFacts.donations]
      .every(amount => new Decimal(amount).isZero());
}
