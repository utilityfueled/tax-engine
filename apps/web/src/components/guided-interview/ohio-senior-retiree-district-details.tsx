"use client";

import { useEffect, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import {
  confirmOhioSeniorRetireeDistrict,
  readOhioSeniorRetireeDistrict,
  type OhioSeniorRetireeDistrictDraft,
} from "@/lib/guided-ohio-senior-retiree-district";
import { BooleanFact, TextFact } from "./fact-fields";
import { OhioSeniorRetireeIncomeTaxDetails } from "./ohio-senior-retiree-income-tax-details";

const emptyDraft: OhioSeniorRetireeDistrictDraft = {
  districtCode: "", districtName: "", county: "", lookupDate: "", sourceReference: "", domicileAddressConfirmed: null,
};

export function OhioSeniorRetireeDistrictDetails({ state, workspace, cacheWorkspaceId, onChange }: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  cacheWorkspaceId: string | null;
  onChange: (draft: OhioSeniorRetireeDistrictDraft) => void;
}) {
  const draft = state.sectionData["state-return"]?.ohioSeniorRetireeDistrict ?? emptyDraft;
  const confirmed = readOhioSeniorRetireeDistrict(state, workspace);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = useRef({ state, workspace });
  useEffect(() => {
    current.current = { state, workspace };
  }, [state, workspace]);

  function edit<Key extends keyof OhioSeniorRetireeDistrictDraft>(field: Key, value: OhioSeniorRetireeDistrictDraft[Key]) {
    setError(null);
    onChange({ ...draft, [field]: value, confirmation: undefined });
  }

  async function confirm() {
    setBusy(true);
    try {
      const next = await confirmOhioSeniorRetireeDistrict(state, workspace, cacheWorkspaceId, draft);
      if (current.current.state !== state || current.current.workspace !== workspace) return;
      onChange(next);
      setError(null);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Recheck your Ohio district sources.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="guided-card space-y-4" aria-label="Ohio retiree school district">
    <h3 className="guided-card-title">Ohio retiree school district</h3>
    <p>Confirm your full-year Ohio residence above, then enter the 2025 district result for that home.</p>
    <a href="https://tax.ohio.gov/finder" target="_blank" rel="noreferrer">Open Ohio’s official school district Finder</a>
    <fieldset disabled={busy} className="grid gap-3 md:grid-cols-2">
      <TextFact label="Finder district number" value={draft.districtCode} onChange={value => edit("districtCode", value)} />
      <TextFact label="Finder district name" value={draft.districtName} onChange={value => edit("districtName", value)} />
      <TextFact label="Finder county" value={draft.county} onChange={value => edit("county", value)} />
      <TextFact label="Finder lookup date" type="date" value={draft.lookupDate} onChange={value => edit("lookupDate", value)} />
      <TextFact label="Finder result reference" value={draft.sourceReference} onChange={value => edit("sourceReference", value)} />
      <BooleanFact label="I used my current return address, my Ohio home for all of 2025, in the 2025 lookup"
        value={draft.domicileAddressConfirmed} onChange={value => edit("domicileAddressConfirmed", value)} />
    </fieldset>
    <button type="button" className="utility-button" disabled={busy} onClick={() => void confirm()}>Confirm Ohio retiree district</button>
    {error && <p role="alert">{error}</p>}
    {confirmed && <p role="status">{confirmed.districtName} ({confirmed.districtCode}) confirmed. School district earned-income base: ${confirmed.earnedIncomeBase}.</p>}
    {confirmed && <OhioSeniorRetireeIncomeTaxDetails state={state} workspace={workspace} cacheWorkspaceId={cacheWorkspaceId}
      onChange={incomeTax => onChange({ ...draft, incomeTax })} />}
    <p>Ohio filing copy and payment totals remain unavailable for this return.</p>
  </section>;
}
