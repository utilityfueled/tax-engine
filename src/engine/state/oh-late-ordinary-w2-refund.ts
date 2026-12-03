/** Spec: spec/state/oh-late-ordinary-w2-refund.yaml. */
import { hasOrdinaryOhioPennsylvaniaW2Sources, hasOrdinaryOhioSchoolWageSources, hasOrdinaryOhioW2Sources, hasOrdinaryOhioJointW2Sources } from "@/models/ohio-ordinary-bank-interest.js";
import { OrdinaryOvertimeWorksheet } from "../forms/ordinary-w2-qualified-overtime.js";
import Decimal from "decimal.js";
import type { TaxYearInput } from "@/models/inputs.js";
import type { OhioPaymentFacts } from "@/models/ohio-payments.js";

export const OHIO_LATE_W2_REFUND = "ohio-2025-late-original-w2-refund" as const;

export const OHIO_LATE_PA_COMMUTER_REFUND = "ohio-2025-late-pa-commuter-refund" as const;

export const OHIO_LATE_JOINT_W2_BALANCE = "ohio-2025-late-joint-w2-balance" as const;

/** Spec state/oh-ordinary-w2-private-paper.yaml#joint-two-earners-late-balance. */
export function lateJointW2BalanceAccount(input: TaxYearInput, facts: OhioPaymentFacts): boolean {
  const payment = facts.remainingTaxPayment, timing = facts.currentTiming;
  return !input.taxpayer.dependents.length && input.w2s.length === 2 && hasOrdinaryOhioJointW2Sources(input) && timing.kind === "expected"
    && payment.status === "expected_payment" && payment.noAssessmentAndFullElectronicPaymentConfirmed === true
    && timing.expectedDate === timing.asOfDate && payment.date === timing.expectedDate && payment.date > "2026-04-15" && payment.date <= "2026-12-31"
    && new Decimal(payment.amountAppliedToTax).gt(1) && new Decimal(payment.amountAppliedToTax).lte(500)
    && !facts.paymentRows.length && facts.priorCreditCarryforward.status === "none"
    && [facts.balanceFacts.useTax, facts.balanceFacts.outgoingCarryforward, facts.balanceFacts.donations].every(value => new Decimal(value).isZero());
}

export function lateW2RefundAccount(input: TaxYearInput, facts: OhioPaymentFacts): boolean {
  const { schedule1A, ...wageSources } = input;
  const residence = input.ohioResidency;
  const residentWithPennsylvaniaRow = !schedule1A && residence?.owners.length === 1 &&
    residence.owners[0]?.status === "full_year_resident" && residence.owners[0].accountHolder === "primary" &&
    input.w2s[0]?.stateLocalSources?.stateRows.length === 2 && hasOrdinaryOhioPennsylvaniaW2Sources(wageSources);
  if (!residentWithPennsylvaniaRow && !hasOrdinaryOhioW2Sources(wageSources) &&
    (schedule1A || !hasOrdinaryOhioSchoolWageSources(wageSources)) &&
    (schedule1A || !hasOrdinaryOhioJointW2Sources(wageSources))) return false;
  if (schedule1A) {
    const worksheet = OrdinaryOvertimeWorksheet.safeParse(schedule1A);
    const w2 = input.w2s[0];
    if (!worksheet.success || worksheet.data.sourceTaxYear !== 2025 || !w2 ||
      input.form1099Int.length || w2.box12CodeTT !== undefined ||
      !new Decimal(worksheet.data.overtime[0].reportedCompensation).eq(w2.wages)) return false;
  }
  return originalWageRefundAccount(facts);
}

export function latePACommuterRefundAccount(input: TaxYearInput, facts: OhioPaymentFacts): boolean {
  return hasOrdinaryOhioPennsylvaniaW2Sources(input) && originalWageRefundAccount(facts);
}

function originalWageRefundAccount(facts: OhioPaymentFacts): boolean {
  return facts.currentTiming.kind === "expected" && facts.returnKind === "original"
    && facts.filingExtension.kind === "none" && facts.paymentExtension.kind === "none"
    && facts.remainingTaxPayment.status === "no_remaining_tax" && !facts.paymentRows.length
    && facts.priorCreditCarryforward.status === "none"
    && [facts.balanceFacts.useTax, facts.balanceFacts.outgoingCarryforward, facts.balanceFacts.donations]
      .every(amount => new Decimal(amount).isZero());
}
