"use client";

import { useId, useState } from "react";
import { formatGuidedCurrency } from "@/lib/guided-currency";
import type { StateReturnData } from "@/lib/guided-interview-flow";
import { reviewGuidedPA2026OrdinaryDraft } from "@/lib/guided-pa-2026-ordinary-draft";
import type { TaxYearInput } from "@/models/inputs";

const residencyLabels = {
  resident: "Full-year resident",
  part_year: "Part-year resident",
  nonresident: "Nonresident",
};

export function PA2026OrdinaryDraftReview({ originalInput, data }: {
  originalInput: TaxYearInput | null;
  data: StateReturnData;
}) {
  const [expanded, setExpanded] = useState(false);
  const reviewId = useId();
  return <section aria-label="2026 Pennsylvania draft review" className="guided-card">
    <h3>2026 Pennsylvania draft</h3>
    <p>Private state-only review of confirmed Pennsylvania records. Full federal calculation, prepared PDFs and filing are unavailable.</p>
    <button type="button" className="utility-button" aria-expanded={expanded} aria-controls={reviewId}
      onClick={() => setExpanded(!expanded)}>
      {expanded ? "Hide 2026 Pennsylvania draft" : "Review 2026 Pennsylvania draft"}
    </button>
    <div id={reviewId} hidden={!expanded}>
      {expanded && draftAmounts(originalInput, data)}
    </div>
  </section>;
}

function draftAmounts(input: TaxYearInput | null, data: StateReturnData) {
  try {
    const { observedOn, result } = reviewGuidedPA2026OrdinaryDraft(input, data);
    const { pa40, residencyStatus, scheduleSP } = result.pa;
    const payment = result.actualBalancePayment;
    return <dl>
      <dt>Pennsylvania residency</dt><dd>{residencyLabels[residencyStatus]}</dd>
      <dt>Source observation date</dt><dd><time dateTime={observedOn}>{observedOn}</time></dd>
      <dt>Pennsylvania taxable income</dt><dd>{formatGuidedCurrency(pa40.totalPATaxableIncome)}</dd>
      <dt>Worldwide Schedule SP income</dt><dd>{formatGuidedCurrency(scheduleSP.eligibilityIncome)}</dd>
      <dt>Pennsylvania income tax</dt><dd>{formatGuidedCurrency(pa40.netTaxLiability)}</dd>
      <dt>Pennsylvania withholding</dt><dd>{formatGuidedCurrency(pa40.stateWithholding)}</dd>
      <dt>Calculated overpayment</dt><dd>{formatGuidedCurrency(pa40.netOverpayment)}</dd>
      {payment ? <>
        <dt>Recorded remaining-tax payment</dt><dd>{formatGuidedCurrency(payment.actualBalancePaymentApplied)}</dd>
        <dt>Balance after recorded payment</dt><dd>{formatGuidedCurrency(payment.outstandingTaxBalance)}</dd>
      </> : <>
        <dt>Calculated balance due</dt><dd>{formatGuidedCurrency(pa40.totalAmountDue)}</dd>
      </>}
    </dl>;
  } catch (error) {
    return <p role="status">{error instanceof Error ? error.message : "Review the current Pennsylvania source records."}</p>;
  }
}
