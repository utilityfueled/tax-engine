"use client";

import { useEffect, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { formatGuidedCurrency } from "@/lib/guided-currency";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import {
  confirmOhioSeniorRetireeIncomeTax,
  readOhioSeniorRetireeIncomeTax,
  type OhioSeniorRetireeIncomeTaxDraft,
} from "@/lib/guided-ohio-senior-retiree-income-tax";
import type { OhioSeniorRetireeSettlementDraft } from "@/lib/guided-ohio-senior-retiree-settlement";
import { OhioSeniorRetireeSettlementDetails } from "./ohio-senior-retiree-settlement-details";
import { BooleanFact } from "./fact-fields";

const fields = [
  ["pensionOnAccountOfRetirement", "Did you receive this pension on account of retirement?"],
  ["priorLumpSumRetirementCredit", "Have you ever claimed the Ohio lump-sum retirement credit?"],
  ["priorLumpSumDistributionCredit", "Have you ever claimed the Ohio lump-sum distribution credit?"],
  ["otherOhioAdjustmentsOrCredits", "Do you have Ohio income adjustments beyond Social Security and the Medicare premiums below, or credits beyond retirement, senior citizen, and exemption credits?"],
  ["onlyUnreimbursedSsaMedicare", "Are the Medicare premiums shown on your SSA-1099 your only eligible Ohio medical expenses? Answer Yes only if you paid all of those premiums, received no premium refunds, reimbursements, or dividends, and did not deduct or exclude the premiums from federal income. If your statement shows zero and you had no eligible expenses, answer Yes."],
] as const;

const emptyDraft: OhioSeniorRetireeIncomeTaxDraft = {
  pensionOnAccountOfRetirement: null,
  priorLumpSumRetirementCredit: null,
  priorLumpSumDistributionCredit: null,
  otherOhioAdjustmentsOrCredits: null,
  onlyUnreimbursedSsaMedicare: null,
};

type IncomeTaxReview = Awaited<ReturnType<typeof readOhioSeniorRetireeIncomeTax>>;

export function OhioSeniorRetireeIncomeTaxDetails({ state, workspace, cacheWorkspaceId, onChange, onSettlementChange }: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string | null;
  onChange: (draft: OhioSeniorRetireeIncomeTaxDraft) => void;
  onSettlementChange: (draft: OhioSeniorRetireeSettlementDraft) => void;
}) {
  const draft = state.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.incomeTax ?? emptyDraft;
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState<{ state: GuidedFlowState; workspace: ReturnWorkspaceRecord;
    cacheWorkspaceId: string | null; result: IncomeTaxReview } | null>(null);
  const current = useRef({ state, workspace, cacheWorkspaceId });
  const currentReview = verified?.state === state && verified.workspace === workspace &&
    verified.cacheWorkspaceId === cacheWorkspaceId ? verified : null;

  useEffect(() => {
    current.current = { state, workspace, cacheWorkspaceId };
    if (!draft.confirmation) return;
    let active = true;
    void readOhioSeniorRetireeIncomeTax(state, workspace, cacheWorkspaceId).then(result => {
      if (active) setVerified({ state, workspace, cacheWorkspaceId, result });
    });
    return () => { active = false; };
  }, [draft.confirmation, state, workspace, cacheWorkspaceId]);

  async function confirm() {
    const request = current.current;
    setError(null);
    setBusy(true);
    try {
      const next = await confirmOhioSeniorRetireeIncomeTax(state, workspace, cacheWorkspaceId, draft);
      if (current.current === request) onChange(next);
    } catch (failure) {
      if (current.current === request) {
        setError(failure instanceof Error ? failure.message : "Recheck your Ohio retirement sources.");
      }
    } finally {
      setBusy(false);
    }
  }

  const lines = currentReview?.result?.lines;
  return <section className="space-y-4" aria-label="2025 Ohio retirement income tax">
    <h4 className="guided-card-title">2025 Ohio retirement income tax</h4>
    <fieldset disabled={busy} className="grid gap-3 md:grid-cols-2">
      {fields.map(([field, label]) => <BooleanFact key={field} label={label} value={draft[field]}
        onChange={value => { setError(null); onChange({ ...draft, [field]: value, confirmation: undefined }); }} />)}
    </fieldset>
    <button type="button" className="utility-button" disabled={busy} onClick={() => void confirm()}>
      Confirm answers and calculate Ohio income tax
    </button>
    {error && <p role="alert">{error}</p>}
    {draft.confirmation && currentReview && !lines &&
      <p role="status">Restore both retirement originals and reconfirm the district and Ohio answers to view this calculation.</p>}
    {lines && <dl className="grid gap-2 md:grid-cols-2" aria-live="polite">
      <div><dt>Federal adjusted gross income</dt><dd>{formatGuidedCurrency(lines.federalAgi)}</dd></div>
      <div><dt>Ohio Social Security deduction</dt><dd>{formatGuidedCurrency(lines.socialSecurityDeduction)}</dd></div>
      <div><dt>Ohio medical deduction</dt><dd>{formatGuidedCurrency(lines.medicalDeduction)}</dd></div>
      <div><dt>Ohio nonrefundable credits (line 9)</dt><dd>{formatGuidedCurrency(lines.nonrefundableCredits)}</dd></div>
      <div><dt>Ohio income tax after credits (IT 1040 line 10)</dt><dd>{formatGuidedCurrency(lines.taxAfterCredits)}</dd></div>
    </dl>}
    {draft.confirmation && <OhioSeniorRetireeSettlementDetails state={state} workspace={workspace} cacheWorkspaceId={cacheWorkspaceId}
      onChange={onSettlementChange} />}
  </section>;
}
