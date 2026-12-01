import { calculatePA2026OrdinaryDraft } from "@/engine/state/pa-ordinary-return";
import type { TaxYearInput } from "@/models/inputs";
import { PAOrdinaryReturnFactsSchema } from "@/models/pa-ordinary-return-facts";
import { currentLocalCivilDate } from "@/utils/civil-date";
import type { StateReturnData } from "./guided-interview-flow";
import { buildGuidedPAOrdinaryReturnCompletionSources } from "./guided-pa-ordinary-return-completion";
import { buildGuidedPAOrdinaryReturnFacts } from "./guided-pa-ordinary-return-facts";
import {
  assertSavedStateEstimatesMatchReceipts, statePaymentFactErrors, sumAdditionalStateWithholding,
} from "./guided-state-facts";

/** Replays the current guided sources without binding, saving or qualifying a return. */
export function reviewGuidedPA2026OrdinaryDraft(input: TaxYearInput | null, data: StateReturnData) {
  if (Object.keys(statePaymentFactErrors(data, 2026, "PA")).length || !sumAdditionalStateWithholding(data).isZero()) {
    throw new Error("Reconcile the saved Pennsylvania payment and withholding entries with their original records.");
  }
  if (data.stateEstimatedPayments.length) {
    const { payments } = PAOrdinaryReturnFactsSchema.parse(data.paOrdinaryReturnFacts);
    assertSavedStateEstimatesMatchReceipts(data.stateEstimatedPayments, payments.rows.map(row => row.original));
  }
  if (input?.taxpayer.taxYear !== 2026 || !input.paResidencySources
    || data.paOrdinaryReturnFacts?.sourceFactsConfirmed !== true
    || data.paOrdinaryReturnCompletionSources?.sourceFactsConfirmed !== true) {
    throw new Error("Review the confirmed Pennsylvania residency, return and completion records.");
  }
  const facts = buildGuidedPAOrdinaryReturnFacts(input, data.paOrdinaryReturnFacts);
  const observedOn = facts.timing.asOfDate;
  const today = currentLocalCivilDate();
  if (today < "2027-01-01" || observedOn < "2026-12-31" || observedOn > today) {
    throw new Error("Use an actual observation covering the end of 2026 and dated no later than today.");
  }
  const completion = buildGuidedPAOrdinaryReturnCompletionSources(input, data.paOrdinaryReturnCompletionSources, facts);
  return { observedOn, result: calculatePA2026OrdinaryDraft(input, facts, completion) };
}
