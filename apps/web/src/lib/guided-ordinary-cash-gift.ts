import { CashGiftEvidence, OrdinaryCashGift } from "@/engine/forms/ordinary-w2-cash-gift";
import type { CharitableDonation } from "@/models/inputs";
import type { GuidedFlowState } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";

export interface GuidedCashGiftEvidence {
  donorName?: string;
  sourceReference?: string;
  paymentAndEligibilityConfirmed?: boolean | null;
  onlyGiftAndNoOtherItemsConfirmed?: boolean | null;
  contemporaneousAcknowledgmentConfirmed?: boolean | null;
}

export function hasGuidedOrdinaryCashGift(state: GuidedFlowState) {
  return Boolean(state.sectionData.deductions?.donationEntries?.length);
}

export function readGuidedOrdinaryCashGift(state: GuidedFlowState, proof: GuidedCashGiftEvidence | undefined,
  records: readonly CharitableDonation[] | undefined) {
  const details = state.sectionData.deductions;
  const gifts = details?.donationEntries;
  const original = gifts?.[0];
  if (gifts?.length !== 1 || !original || records?.length !== 1 || details?.method !== "standard" ||
      state.segmentation.filingStatus !== "single" || state.segmentation.incomeTypes.length !== 1 ||
      state.segmentation.incomeTypes[0] !== "w2-wages" || state.segmentation.lifeEvents.length) {
    throw new Error("Review one cash gift, one W-2 and the standard deduction.");
  }
  const gift = OrdinaryCashGift.parse(JSON.parse(JSON.stringify(records[0])));
  const evidence = CashGiftEvidence.parse(proof);
  const otherConsideration = [original.cashBenefitValue, original.cashStateLocalTaxCredit, original.cashStateLocalTaxCreditMaximum]
    .some(value => value?.trim() && !parseGuidedCurrency(value).isZero());
  if (otherConsideration || original.cashStateLocalTaxCreditApplied === true || !original.cashAmountBasis || !parseGuidedCurrency(original.amount).eq(gift.amount) ||
      !parseGuidedCurrency(details.charitableContributions).eq(gift.amount) ||
      (original.cashAmountBasis === "gross-payment" && (!original.cashBenefitValue?.trim() ||
        !parseGuidedCurrency(original.cashBenefitValue).isZero() || state.taxYear === 2026 &&
        (!original.cashStateLocalTaxCredit?.trim() || !parseGuidedCurrency(original.cashStateLocalTaxCredit).isZero())))) {
    throw new Error("Check the cash contribution against the receipt and any goods, services or state tax credits.");
  }
  return { gift, evidence };
}
