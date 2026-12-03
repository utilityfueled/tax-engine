/** Spec: spec/state/oh-late-ordinary-w2-refund.yaml. */
import { hasOrdinaryOhioW2Sources } from "@/models/ohio-ordinary-bank-interest.js";
import Decimal from "decimal.js";
import type { TaxYearInput } from "@/models/inputs.js";
import type { OhioPaymentFacts } from "@/models/ohio-payments.js";

export const OHIO_LATE_W2_REFUND = "ohio-2025-late-original-w2-refund" as const;

export function lateW2RefundAccount(input: TaxYearInput, facts: OhioPaymentFacts): boolean {
  if (!hasOrdinaryOhioW2Sources(input)) return false;
  return facts.currentTiming.kind === "expected" && facts.returnKind === "original"
    && facts.filingExtension.kind === "none" && facts.paymentExtension.kind === "none"
    && facts.remainingTaxPayment.status === "no_remaining_tax" && !facts.paymentRows.length
    && facts.priorCreditCarryforward.status === "none"
    && [facts.balanceFacts.useTax, facts.balanceFacts.outgoingCarryforward, facts.balanceFacts.donations]
      .every(amount => new Decimal(amount).isZero());
}
