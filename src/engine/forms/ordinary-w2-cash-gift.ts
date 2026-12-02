/** Spec: spec/federal/ordinary-w2-cash-gift.yaml. */
import { z } from "zod";
import { TaxYearInputSchema, type Taxpayer } from "@/models/inputs.js";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { d, roundDollar } from "@/utils/decimal.js";
import { assertObservedCharitableDates } from "./charitable-current-sources.js";
import { calculateScheduleA } from "../schedules/schedule-a.js";

const text = z.string().trim().min(1);
export const OrdinaryCashGift = z.strictObject({
  type: z.literal("cash"), dateOfDonation: text, organization: text,
  amount: z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/u).refine(value => d(value).gt(0)),
  recipientCategory: z.literal("fifty-percent"), qualifiedOrganization: z.literal(true),
  supportingOrganization: z.literal(false), donorAdvisedFund: z.literal(false),
  isPrivateFoundation: z.literal(false).optional(),
});
export const CashGiftEvidence = z.strictObject({
  donorName: text, sourceReference: text, paymentAndEligibilityConfirmed: z.literal(true),
  onlyGiftAndNoOtherItemsConfirmed: z.literal(true), contemporaneousAcknowledgmentConfirmed: z.boolean().nullish(),
});

export function calculateOrdinaryCashGift(taxpayer: Taxpayer, wages: string, gift: z.output<typeof OrdinaryCashGift>,
  evidence: z.output<typeof CashGiftEvidence>, wageReference: string, observedThrough: string) {
  const name = (value: string) => value.normalize("NFKC").trim().replace(/\s+/gu, " ").toUpperCase();
  if (name(evidence.donorName) !== name(taxpayer.primary.firstName + " " + taxpayer.primary.lastName) ||
      name(evidence.sourceReference) === name(wageReference)) {
    throw new Error("Check the donor and the distinct payment record for this contribution.");
  }
  if (taxpayer.taxYear === 2026 && d(gift.amount).gte(250) && evidence.contemporaneousAcknowledgmentConfirmed !== true) {
    throw new Error("Confirm the charity’s contemporaneous written acknowledgment for the contribution of $250 or more.");
  }
  assertObservedCharitableDates([gift.dateOfDonation], observedThrough);
  const agi = roundDollar(d(wages));
  if (d(gift.amount).gt(agi.times("0.60"))) throw new Error("Review charitable percentage limits and carryover records for this payment.");
  const input = TaxYearInputSchema.parse({ taxpayer, deductionElection: "standard", donations: [gift] });
  const constants = taxpayer.taxYear === 2025 ? getConstants(2025) : FEDERAL_2026_CONSTANTS;
  return calculateScheduleA(input, agi, "single", constants).nonitemizerCharitableDeduction;
}
