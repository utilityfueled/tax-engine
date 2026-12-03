"use client";

import { useEffect, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { emptyGuidedFederalOrdinaryPaperDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import type { GuidedRetirementEvidence } from "@/lib/guided-retirement-benefits";
import { ssaPaperDocuments } from "@/lib/ordinary-ssa-original";
import { confirmSocialSecurityOnlyPaper, hasGuidedSocialSecurityOnlyPaper, readConfirmedSocialSecurityOnlyPaper,
  type GuidedSocialSecurityOnlyPaperDraft } from "@/lib/saved-social-security-only-paper";
import { BooleanFact, TextFact } from "./fact-fields";

export function SocialSecurityOnlyPaperSourceDetails({ state, workspace, documentCacheWorkspaceId, onStateChange }: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  documentCacheWorkspaceId: string | null;
  onStateChange: (state: GuidedFlowState) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  useEffect(() => () => { request.current++; }, [state, workspace, documentCacheWorkspaceId]);
  if (!hasGuidedSocialSecurityOnlyPaper(state)) return null;
  const paper = state.federalOrdinaryPaperDraft ?? emptyGuidedFederalOrdinaryPaperDraft();
  const draft = paper.socialSecurityOnly;
  const save = (socialSecurityOnly: GuidedSocialSecurityOnlyPaperDraft) => onStateChange({
    ...state, federalOrdinaryPaperDraft: { ...paper, socialSecurityOnly },
  });
  function edit(patch: Partial<GuidedSocialSecurityOnlyPaperDraft>) {
    setError("");
    save({ ...draft, ...patch, confirmation: undefined });
  }
  function retirement(patch: Partial<GuidedRetirementEvidence>) {
    edit({ retirement: { ...draft?.retirement, ...patch }, ssaSha256: undefined });
  }
  async function confirm() {
    if (!draft || pending) return;
    const id = ++request.current;
    setPending(true);
    setError("");
    try {
      const next = await confirmSocialSecurityOnlyPaper(state, draft, workspace, documentCacheWorkspaceId);
      if (request.current === id) save(next);
    } catch (failure) {
      if (request.current === id) setError(failure instanceof Error ? failure.message : "Check the original Social Security statement.");
    } finally {
      setPending(false);
    }
  }
  if (!draft) return <button type="button" onClick={() => edit({})}>Add Social Security-only filing details</button>;
  const documents = ssaPaperDocuments(workspace, 2025);
  const confirmed = readConfirmedSocialSecurityOnlyPaper(state, workspace);
  return <fieldset disabled={pending}>
    <legend>2025 Social Security-only filing details</legend>
    <label className="guided-field"><span className="guided-field-label">Original 2025 SSA-1099 PDF</span>
      <select className="guided-input" value={draft.ssaDocumentId ?? ""}
        onChange={event => edit({ ssaDocumentId: event.target.value || undefined, ssaSha256: undefined })}>
        <option value="">Choose your original</option>
        {documents.map(document => <option key={document.id} value={document.id}>{document.name}</option>)}
      </select>
    </label>
    {!documents.length && <p>Upload the original SSA-1099 and confirm its printed tax year in Your Documents.</p>}
    <TextFact label="Beneficiary SSN on your original SSA-1099" value={draft.retirement?.recipientSsn ?? ""}
      onChange={recipientSsn => retirement({ recipientSsn })} />
    <TextFact label="Medicare premiums included in SSA-1099 Box 3" value={draft.retirement?.medicarePremiums ?? ""}
      onChange={medicarePremiums => retirement({ medicarePremiums })} />
    <BooleanFact label="I checked my own current-year Social Security retirement benefits and premiums against the original SSA-1099."
      value={draft.retirement?.retirementOnlyConfirmed} onChange={retirementOnlyConfirmed => retirement({ retirementOnlyConfirmed })} />
    <BooleanFact label="I checked all records through December 31, 2025. I received only my own Social Security retirement benefits and had no repayments, other income or benefits, dependents, credits, other deductions, taxes or payments."
      value={draft.retirement?.noOtherItemsConfirmed}
      onChange={noOtherItemsConfirmed => edit({ retirement: { ...draft.retirement, noOtherItemsConfirmed },
        checkedAllSourcesThrough: noOtherItemsConfirmed === true ? "2025-12-31" : undefined })} />
    <BooleanFact label="This is my first original 2025 federal return. I have not filed a 2025 federal return."
      value={draft.firstOriginalConfirmed} onChange={firstOriginalConfirmed => edit({ firstOriginalConfirmed })} />
    <TextFact label="Occupation for Form 1040" value={draft.occupation ?? ""} onChange={occupation => edit({ occupation })} />
    <BooleanFact label="Was your main home in the United States for more than half of 2025?"
      value={draft.homeConfirmed} onChange={homeConfirmed => edit({ homeConfirmed })} />
    <BooleanFact label="Do you want $3 to go to the Presidential Election Campaign Fund?"
      value={draft.electionFund} onChange={electionFund => edit({ electionFund })} />
    <BooleanFact label="I am preparing my own return without a third-party designee or an IRS IP PIN, and my answer to the digital assets question on Form 1040 is No."
      value={draft.paperConfirmed} onChange={paperConfirmed => edit({ paperConfirmed })} />
    <button type="button" onClick={() => void confirm()}>Confirm original SSA-1099 for the refund return</button>
    {confirmed && <p role="status">Original SSA-1099 confirmed for the 2025 federal filing copy.</p>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
