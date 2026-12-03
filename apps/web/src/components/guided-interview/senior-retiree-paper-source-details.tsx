"use client";

import { useEffect, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { emptyGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import type { GuidedRetirementEvidence } from "@/lib/guided-retirement-benefits";
import { confirmSingleSeniorRetiree, hasGuidedSingleSeniorRetiree, readConfirmedSingleSeniorRetiree,
  type GuidedSeniorRetireeDraft } from "@/lib/guided-single-senior-retiree";
import { ssaPaperDocuments } from "@/lib/ordinary-ssa-original";
import { BooleanFact, TextFact } from "./fact-fields";
import { OrdinaryEmployerPensionFields } from "./ordinary-employer-pension-fields";

export function SeniorRetireePaperSourceDetails({ state, workspace, documentCacheWorkspaceId, onStateChange }: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  documentCacheWorkspaceId: string | null;
  onStateChange: (state: GuidedFlowState) => void;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const version = useRef(0);
  useEffect(() => () => { version.current++; }, [state, workspace, documentCacheWorkspaceId]);
  if (!hasGuidedSingleSeniorRetiree(state)) return null;
  const paper = state.federalOrdinaryPaperDraft ?? emptyGuidedFederalOrdinaryPaperDraft();
  const draft = paper.seniorRetiree;
  const save = (seniorRetiree: GuidedSeniorRetireeDraft) =>
    onStateChange({ ...state, federalOrdinaryPaperDraft: { ...paper, seniorRetiree } });
  function edit(change: Partial<GuidedSeniorRetireeDraft>) {
    version.current++;
    setPending(false);
    setError("");
    save({ ...draft, ...change, confirmation: undefined });
  }
  function editSsa(change: GuidedRetirementEvidence) {
    edit({ retirement: { ...draft?.retirement, ...change }, ssaSha256: undefined });
  }
  async function confirm() {
    if (!draft || pending) return;
    const current = ++version.current;
    setPending(true);
    setError("");
    try {
      const next = await confirmSingleSeniorRetiree(state, draft, workspace, documentCacheWorkspaceId);
      if (current === version.current) save(next);
    } catch (failure) {
      if (current === version.current) setError(failure instanceof Error ? failure.message : "Review both original retirement statements.");
    } finally {
      setPending(false);
    }
  }
  if (!draft) return <button type="button" onClick={() => edit({})}>Add pension and Social Security filing details</button>;
  const documents = ssaPaperDocuments(workspace, 2025);
  const confirmed = readConfirmedSingleSeniorRetiree(state, workspace);
  return <fieldset disabled={pending}>
    <legend>2025 pension and Social Security filing details</legend>
    <OrdinaryEmployerPensionFields state={state} cacheId={documentCacheWorkspaceId} value={draft.pension} requireRetireeOriginal
      onChange={pension => edit({ pension })} />
    <label className="guided-field"><span className="guided-field-label">Original 2025 SSA-1099 PDF</span>
      <select className="guided-input" value={draft.ssaDocumentId ?? ""}
        onChange={event => edit({ ssaDocumentId: event.target.value || undefined, ssaSha256: undefined })}>
        <option value="">Choose your original</option>
        {documents.map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
      </select>
    </label>
    {documents.length === 0 && <p>Upload the original SSA-1099 and confirm its printed year in Your Documents.</p>}
    <TextFact label="Beneficiary SSN on your original SSA-1099" value={draft.retirement?.recipientSsn ?? ""}
      onChange={recipientSsn => editSsa({ recipientSsn })} />
    <TextFact label="Medicare premiums included in SSA-1099 Box 3" value={draft.retirement?.medicarePremiums ?? ""}
      onChange={medicarePremiums => editSsa({ medicarePremiums })} />
    <BooleanFact label="I checked my own current-year Social Security retirement benefits and premiums against the original SSA-1099."
      value={draft.retirement?.retirementOnlyConfirmed} onChange={retirementOnlyConfirmed => editSsa({ retirementOnlyConfirmed })} />
    <BooleanFact label="My only income is this employer pension and my own Social Security retirement benefits. I have no disability, survivor, foreign or prior-year benefits, dependents, credits, or other deductions, taxes or payments."
      value={draft.retirement?.noOtherItemsConfirmed} onChange={noOtherItemsConfirmed => editSsa({ noOtherItemsConfirmed })} />
    <BooleanFact label="Was your main home in the United States for more than half of 2025?"
      value={draft.homeConfirmed} onChange={homeConfirmed => edit({ homeConfirmed })} />
    <BooleanFact label="Do you want $3 to go to the Presidential Election Campaign Fund?"
      value={draft.electionFund} onChange={electionFund => edit({ electionFund })} />
    <BooleanFact label="I am preparing my own return without a third-party designee or an IRS IP PIN, and my answer to the digital assets question on Form 1040 is No."
      value={draft.paperConfirmed} onChange={paperConfirmed => edit({ paperConfirmed })} />
    <button type="button" onClick={() => void confirm()}>Confirm both original retirement statements</button>
    {confirmed && <p role="status">Original retirement statements confirmed for the 2025 federal filing copy.</p>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
