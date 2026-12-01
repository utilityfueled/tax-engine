import { z } from "zod";
import type { TaxYearInput } from "@/models/inputs";
import type { PAOrdinaryReturnCompletionSources } from "@/models/pa-ordinary-return-completion";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date";

export const PA2026_ESTIMATE_PERIOD_ENDS = ["2026-04-01", "2026-06-01", "2026-09-01", "2026-12-31"] as const;
type PeriodIndex = 0 | 1 | 2 | 3;
export type PA2026EstimateReview = NonNullable<PAOrdinaryReturnCompletionSources["estimatedTaxReview2026"]>;

const original = z.strictObject({
  sourceReference: z.string(),
  recordDate: z.string(),
  maximumExpectedPATaxableWages: z.string(),
});
export const GuidedPA2026EstimateReviewSchema = z.strictObject({
  periods: z.tuple([original, original, original, original]),
  allPeriodsAndChangesReviewed: z.boolean().nullable(),
  confirmedOriginalDates: z.tuple([z.string(), z.string(), z.string(), z.string()]).optional(),
});
export type GuidedPA2026EstimateReview = z.infer<typeof GuidedPA2026EstimateReviewSchema>;

export function canCollectGuidedPA2026EstimateReview(input: TaxYearInput | null): boolean {
  return input?.taxpayer.taxYear === 2026
    && input.taxpayer.filingStatus === "single" && !input.taxpayer.spouse
    && (input.taxpayer.stateResidency === "part-year" || input.taxpayer.stateResidency === "nonresident")
    && input.paResidencySources?.sourceFactsConfirmed === true
    && input.w2s.length === 1 && input.w2s[0].taxYear === 2026 && input.w2s[0].accountHolder === "primary";
}

export function emptyGuidedPA2026EstimateReview(retained?: PA2026EstimateReview): GuidedPA2026EstimateReview {
  function draftPeriod(index: PeriodIndex) {
    return {
      sourceReference: retained?.periods[index].sourceReference ?? "",
      recordDate: "",
      maximumExpectedPATaxableWages: retained?.periods[index].maximumExpectedPATaxableWages ?? "",
    };
  }
  return {
    periods: [draftPeriod(0), draftPeriod(1), draftPeriod(2), draftPeriod(3)],
    allPeriodsAndChangesReviewed: null,
  };
}

export function confirmGuidedPA2026EstimateReview(input: TaxYearInput, raw: unknown): {
  draft: GuidedPA2026EstimateReview;
  packet: PA2026EstimateReview;
} {
  const draft = GuidedPA2026EstimateReviewSchema.parse(raw);
  const residency = input.paResidencySources;
  const { firstName, lastName, ssn } = input.taxpayer.primary;
  if (!canCollectGuidedPA2026EstimateReview(input) || !residency
    || !firstName.trim() || !lastName.trim() || !/^\d{9}$/u.test(ssn.replace(/[-\s]/gu, ""))) {
    throw new Error("Confirm the current 2026 taxpayer, Pennsylvania residency and wage originals first.");
  }
  if (currentLocalCivilDate() <= PA2026_ESTIMATE_PERIOD_ENDS[3]) {
    throw new Error("Confirm all estimate periods after the end of 2026.");
  }
  if (draft.allPeriodsAndChangesReviewed !== true) {
    throw new Error("Confirm that all four estimate periods and changes were reviewed.");
  }
  function checkedPeriod<End extends (typeof PA2026_ESTIMATE_PERIOD_ENDS)[number]>(index: PeriodIndex, throughDate: End) {
    const { sourceReference, recordDate, maximumExpectedPATaxableWages } = draft.periods[index];
    if (!sourceReference.trim()) throw new Error(`Enter the original reference for the period ending ${throughDate}.`);
    if (!isActualDate(recordDate) || recordDate > throughDate) {
      throw new Error(`Enter an actual original date no later than ${throughDate}.`);
    }
    if (!/^\d+(?:\.\d+)?$/u.test(maximumExpectedPATaxableWages)) {
      throw new Error(`Enter the maximum expected PA-taxable wages for the period ending ${throughDate}, including a documented zero.`);
    }
    return { throughDate, sourceReference, maximumExpectedPATaxableWages };
  }
  return {
    draft: { ...draft, confirmedOriginalDates: [
      draft.periods[0].recordDate, draft.periods[1].recordDate, draft.periods[2].recordDate, draft.periods[3].recordDate,
    ] },
    packet: {
      sourceTaxYear: 2026,
      sourceFactsConfirmed: true,
      allDeterminationPeriodsAndChangesReviewedConfirmed: true,
      owner: { firstName, lastName, ssn },
      originalPAResidencySources: structuredClone(residency),
      periods: [
        checkedPeriod(0, PA2026_ESTIMATE_PERIOD_ENDS[0]),
        checkedPeriod(1, PA2026_ESTIMATE_PERIOD_ENDS[1]),
        checkedPeriod(2, PA2026_ESTIMATE_PERIOD_ENDS[2]),
        checkedPeriod(3, PA2026_ESTIMATE_PERIOD_ENDS[3]),
      ],
    },
  };
}
