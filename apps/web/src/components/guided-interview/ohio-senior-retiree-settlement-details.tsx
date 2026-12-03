"use client";

import { useEffect, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { formatGuidedCurrency } from "@/lib/guided-currency";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import {
  confirmOhioSeniorRetireeSettlement,
  readOhioSeniorRetireeSettlement,
  type OhioSeniorRetireeSettlementDraft,
} from "@/lib/guided-ohio-senior-retiree-settlement";
import { BooleanFact, TextFact } from "./fact-fields";

const emptyDraft: OhioSeniorRetireeSettlementDraft = {
  taxYear: "", accountOwnerLast4: "", sourceReference: "", observationDate: "",
  estimatedPayments: "", extensionPayments: "", appliedPriorOverpayment: "",
  originalReturnAndNoOtherActivityConfirmed: null, payElectronicallyWithReturn: null,
};
const textFields = [
  ["taxYear", "Tax year shown in Ohio account records"],
  ["accountOwnerLast4", "Last four digits of SSN in Ohio account records"],
  ["sourceReference", "Ohio account activity and notices reference"],
  ["observationDate", "Date you checked Ohio records and plan to file", "date"],
  ["estimatedPayments", "2025 Ohio estimated payments"],
  ["extensionPayments", "2025 Ohio extension payments"],
  ["appliedPriorOverpayment", "Prior overpayment applied to 2025"],
] as const;

export function OhioSeniorRetireeSettlementDetails({ state, workspace, cacheWorkspaceId, onChange }: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string | null;
  onChange: (draft: OhioSeniorRetireeSettlementDraft) => void;
}) {
  const draft = state.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.settlement ?? emptyDraft;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<{
    request: { state: GuidedFlowState; workspace: ReturnWorkspaceRecord; cacheWorkspaceId: string | null };
    result: Awaited<ReturnType<typeof readOhioSeniorRetireeSettlement>>["result"];
  }>();
  const current = useRef({ state, workspace, cacheWorkspaceId });

  useEffect(() => {
    const request = { state, workspace, cacheWorkspaceId };
    current.current = request;
    if (!draft.confirmation) return;
    let active = true;
    void readOhioSeniorRetireeSettlement(state, workspace, cacheWorkspaceId).then(
      ({ result }) => { if (active) setReview({ request, result }); },
      (failure: unknown) => { if (active) setError(failure instanceof Error ? failure.message : "Review today's Ohio account records."); },
    );
    return () => { active = false; };
  }, [state, workspace, cacheWorkspaceId, draft.confirmation]);

  function edit<Key extends keyof OhioSeniorRetireeSettlementDraft>(name: Key, value: OhioSeniorRetireeSettlementDraft[Key]) {
    setError("");
    onChange({ ...draft, [name]: value, confirmation: undefined });
  }

  async function confirm() {
    const request = current.current;
    setError("");
    setBusy(true);
    try {
      const saved = await confirmOhioSeniorRetireeSettlement(state, workspace, cacheWorkspaceId, draft);
      if (current.current === request) onChange(saved);
    } catch (failure) {
      if (current.current === request) setError(failure instanceof Error ? failure.message : "Check the Ohio account records.");
    } finally {
      setBusy(false);
    }
  }

  const totals = review?.request.state === state && review.request.workspace === workspace &&
    review.request.cacheWorkspaceId === cacheWorkspaceId ? review.result : undefined;
  return <section className="space-y-4" aria-label="2025 Ohio retirement payments">
    <h4 className="guided-card-title">2025 Ohio retirement payments</h4>
    <p>Enter amounts from your Ohio account activity and notices as of today, including $0 when the records confirm it.</p>
    <fieldset disabled={busy} className="grid gap-3 md:grid-cols-2">
      {textFields.map(([field, label, type]) => <TextFact key={field} label={label} type={type} value={draft[field]} onChange={value => edit(field, value)} />)}
      <BooleanFact label="This is my first 2025 Ohio return. I have no federal or Ohio filing extension, payment extension, other state or school payments, Ohio use tax, assessments, penalties, refundable credits, or other account adjustments."
        value={draft.originalReturnAndNoOtherActivityConfirmed} onChange={value => edit("originalReturnAndNoOtherActivityConfirmed", value)} />
      <BooleanFact label="I plan to pay any Ohio balance electronically on the day I file"
        value={draft.payElectronicallyWithReturn} onChange={value => edit("payElectronicallyWithReturn", value)} />
    </fieldset>
    <button type="button" className="utility-button" disabled={busy} onClick={() => void confirm()}>Confirm Ohio retirement payments</button>
    {error && <p role="alert">{error}</p>}
    {totals && <dl className="grid gap-2 md:grid-cols-2" aria-live="polite">
      <div><dt>Ohio withholding (line 14)</dt><dd>{formatGuidedCurrency(totals.line14_ohioWithholding)}</dd></div>
      <div><dt>Estimated payment penalty (line 11)</dt><dd>{formatGuidedCurrency(totals.line11_underpaymentPenalty)}</dd></div>
      <div><dt>Late payment interest (line 21)</dt><dd>{formatGuidedCurrency(totals.line21_latePaymentInterest)}</dd></div>
      <div><dt>Ohio amount due on {draft.observationDate} (line 22)</dt><dd>{formatGuidedCurrency(totals.line22_totalAmountDue)}</dd></div>
    </dl>}
  </section>;
}
