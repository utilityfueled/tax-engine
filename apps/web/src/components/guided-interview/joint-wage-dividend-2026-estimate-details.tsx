"use client";

import { useEffect, useRef, useState } from "react";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { currentLocalCivilDate } from "@/utils/civil-date";
import { confirmGuided2026JointWageDividend, hasGuided2026JointWageDividendIncome } from "@/lib/guided-2026-joint-wage-dividend-preview";
import { updateSectionData, type GuidedFlowState } from "@/lib/guided-interview-flow";

export function JointWageDividend2026EstimateDetails({ state, documents, cacheWorkspaceId, onChange }: {
  state: GuidedFlowState;
  documents: readonly WorkspaceDocumentRecord[];
  cacheWorkspaceId?: string | null;
  onChange: (next: GuidedFlowState) => void;
}) {
  const confirmed = state.sectionData.review?.ordinary2026JointWageDividend;
  const [date, setDate] = useState(confirmed?.observedThrough ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), [state, documents, cacheWorkspaceId]);
  if (!hasGuided2026JointWageDividendIncome(state)) return null;

  async function confirm() {
    const request = new AbortController();
    active.current = request;
    setPending(true);
    setError(null);
    try {
      const ordinary2026JointWageDividend = await confirmGuided2026JointWageDividend(state, documents, date, cacheWorkspaceId);
      if (!request.signal.aborted) {
        onChange(updateSectionData(state, "review", { ...state.sectionData.review, ordinary2026JointWageDividend }));
      }
    } catch (problem) {
      if (!request.signal.aborted) setError(problem instanceof Error ? problem.message : "Review the joint wage and dividend records.");
    } finally {
      if (active.current === request) setPending(false);
    }
  }

  return <fieldset className="guided-form-group">
    <legend>Provisional 2026 joint federal estimate</legend>
    <label className="guided-field">
      <span className="guided-field-label">Date through which you checked both spouses’ actual records</span>
      <input className="guided-input" type="date" min="2026-01-01" max={currentLocalCivilDate()} value={date} disabled={pending}
        onChange={event => setDate(event.target.value)} />
    </label>
    <p className="guided-hint">Confirm that you checked the W-2 employer name and EIN and both recipients against the original records, including any fields the upload could not read. Confirm that the W-2 and Form 1099-DIV cover both spouses’ actual income and withholding through this date. Confirm that neither spouse received nominee dividends or had other income, foreign accounts, foreign trusts, adjustments, credits, taxes or payments to include.</p>
    <button className="utility-button" type="button" disabled={!date || pending} onClick={confirm}>Confirm records and calculate estimate</button>
    {error && <p role="status" className="guided-hint">{error}</p>}
  </fieldset>;
}
