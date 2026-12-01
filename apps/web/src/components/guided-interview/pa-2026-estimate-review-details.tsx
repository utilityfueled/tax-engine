"use client";

import { useState } from "react";
import type { TaxYearInput } from "@/models/inputs";
import {
  canCollectGuidedPA2026EstimateReview,
  confirmGuidedPA2026EstimateReview,
  emptyGuidedPA2026EstimateReview,
  GuidedPA2026EstimateReviewSchema,
  PA2026_ESTIMATE_PERIOD_ENDS,
  type GuidedPA2026EstimateReview,
  type PA2026EstimateReview,
} from "@/lib/guided-pa-2026-estimate-review";
import { buildGuidedPA2026EstimateReview } from "@/lib/guided-pa-ordinary-return-completion";
import { BooleanFact, TextFact } from "./fact-fields";
import { CurrencyField, isValidCurrencyValue, parseCurrencyInput } from "./currency-field";

export function PA2026EstimateReviewDetails({ originalInput, data, confirmed, onChange }: {
  originalInput: TaxYearInput | null;
  data?: GuidedPA2026EstimateReview;
  confirmed?: PA2026EstimateReview;
  onChange: (draft: GuidedPA2026EstimateReview | undefined, packet?: PA2026EstimateReview) => void;
}) {
  const [message, setMessage] = useState("");
  const available = canCollectGuidedPA2026EstimateReview(originalInput);
  if (!data && !confirmed && !available) return null;
  const parsed = GuidedPA2026EstimateReviewSchema.safeParse(data);
  const draft = parsed.data;
  let current = false;
  if (draft && confirmed && originalInput) {
    try {
      buildGuidedPA2026EstimateReview(originalInput, draft, confirmed);
      current = true;
    } catch {
      // Keep stale originals editable and require explicit reconfirmation.
    }
  }
  const edit = (next: GuidedPA2026EstimateReview) => {
    setMessage("");
    onChange({ ...next, confirmedOriginalDates: undefined });
  };
  return <fieldset aria-label="2026 Pennsylvania estimate records">
    <legend>2026 Pennsylvania estimate records</legend>
    <p className="guided-hint">Use original work or pay records to enter the highest Pennsylvania-taxable wages you reasonably expected during each period. Enter zero only when the records support zero. Use the separate filing and payment records for actual settlement.</p>
    {!draft ? <>
      {data && <p role="status">Saved estimate records need review. Remove them only after checking the originals.</p>}
      {!data && confirmed && <p role="status">The prior estimate review is retained. Add dated originals to review it again here.</p>}
      {!data && available && <button type="button" onClick={() => edit(emptyGuidedPA2026EstimateReview(confirmed))}>Add 2026 Pennsylvania estimate review</button>}
    </> : <>
      {PA2026_ESTIMATE_PERIOD_ENDS.map((end, index) => {
        const row = draft.periods[index];
        const label = `Period ending ${end}`;
        const editPeriod = (patch: Partial<typeof row>) => {
          const next: GuidedPA2026EstimateReview["periods"] = [...draft.periods];
          next[index] = { ...row, ...patch };
          if (next[index].sourceReference === row.sourceReference && next[index].recordDate === row.recordDate
            && next[index].maximumExpectedPATaxableWages === row.maximumExpectedPATaxableWages) return;
          edit({ ...draft, periods: next });
        };
        return <fieldset className="guided-card" key={end}>
          <legend>{label}</legend>
          <TextFact label={label + " original reference"} value={row.sourceReference}
            onChange={sourceReference => editPeriod({ sourceReference })} />
          <TextFact label={label + " original date"} type="date" value={row.recordDate}
            onChange={recordDate => editPeriod({ recordDate })} />
          <CurrencyField label={label + " maximum expected PA-taxable wages"} value={row.maximumExpectedPATaxableWages}
            onChange={raw => editPeriod({ maximumExpectedPATaxableWages: isValidCurrencyValue(raw) ? parseCurrencyInput(raw) : raw })} />
        </fieldset>;
      })}
      <BooleanFact label="All four estimate periods and changes reviewed" value={draft.allPeriodsAndChangesReviewed}
        onChange={allPeriodsAndChangesReviewed => edit({ ...draft, allPeriodsAndChangesReviewed })} />
      {available && originalInput && <button type="button" onClick={() => {
        try {
          const review = confirmGuidedPA2026EstimateReview(originalInput, draft);
          onChange(review.draft, review.packet);
          setMessage("");
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Review the four original estimate records.");
        }
      }}>Confirm four Pennsylvania estimate records</button>}
      <p role="status">{message || (current
        ? "Four estimate records confirmed. Confirm Pennsylvania completion sources after any edit."
        : "Confirm the four estimate records after reviewing the current originals.")}</p>
    </>}
    {(data || confirmed) && <button type="button" onClick={() => {
      setMessage("");
      onChange(undefined);
    }}>Remove Pennsylvania estimate review</button>}
  </fieldset>;
}
