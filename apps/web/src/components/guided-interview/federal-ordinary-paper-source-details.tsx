"use client";

import { hasGuidedBankInterestPaperFacts } from "@/lib/guided-bank-interest-paper";
import { useEffect, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import {
  canCollectGuidedFederalOrdinaryPaperSources, confirmGuidedFederalOrdinaryPaperDraft,
  emptyGuidedFederalOrdinaryPaperDraft, federalOrdinaryW2CopyBDocuments, guidedFederalOrdinaryMainHome,
  hasGuidedEducatorPaperFacts, inspectGuidedFederalOrdinaryW2Attachment, readConfirmedGuidedFederalPaperSources,
  type GuidedFederalOrdinaryPaperDraft,
} from "@/lib/guided-federal-ordinary-paper-sources";
import type { GuidedFlowState } from "@/lib/guided-interview-flow";
import { isStartedW2 } from "@/lib/guided-w2-facts";
import { BooleanFact, TextFact } from "./fact-fields";

const questions = [
  ["digitalAssetAnswer", "Do you need to answer Yes to the Form 1040 digital asset question?"],
  ["presidentialElectionFund", "Do you want $3 to go to the Presidential Election Campaign Fund?"],
  ["thirdPartyDesignee", "Do you want to name a third-party designee?"],
  ["ipPinAssigned", "Did the IRS assign you an IP PIN to use for this return?"],
  ["selfPrepared", "Are you preparing this return yourself?"],
] as const;

export function FederalOrdinaryPaperSourceDetails({ state, workspace, documentCacheWorkspaceId, onStateChange }: {
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  documentCacheWorkspaceId?: string | null;
  onStateChange: (state: GuidedFlowState) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const cache = documentCacheWorkspaceId === undefined && workspace.storageMode === "local-browser"
    ? workspace.id : documentCacheWorkspaceId ?? null;
  const currentProbe = useRef(0);
  useEffect(() => {
    // A document read must not restore data to a return or revision that the user has left.
    return () => { currentProbe.current += 1; };
  }, [state, workspace, cache]);

  const draft = state.federalOrdinaryPaperDraft;
  const supported = canCollectGuidedFederalOrdinaryPaperSources(state);
  if (!draft && !supported) return null;

  function save(paper: GuidedFederalOrdinaryPaperDraft | undefined) {
    setError(null);
    onStateChange({ ...state, federalOrdinaryPaperDraft: paper });
  }

  if (!draft) return (
    <button className="utility-button" type="button" onClick={() => save(emptyGuidedFederalOrdinaryPaperDraft())}>
      Add federal paper return details
    </button>
  );

  const edit = (patch: Partial<GuidedFederalOrdinaryPaperDraft>) => {
    save({ ...draft, ...patch, confirmation: undefined, attachment: undefined });
  };

  async function confirm(paper: GuidedFederalOrdinaryPaperDraft) {
    const probe = ++currentProbe.current;
    setError(null);
    setPending(true);
    try {
      const attachment = paper.copyBDelivery === "uploaded-original"
        ? await inspectGuidedFederalOrdinaryW2Attachment(state, workspace, cache, paper.copyBDocumentId) : undefined;
      if (currentProbe.current !== probe) return;
      const checked = attachment ? { ...paper, sourceReference: `workspace-copy-b:${attachment.documentId}` } : paper;
      save(confirmGuidedFederalOrdinaryPaperDraft(state, checked, attachment));
    } catch (failure) {
      if (currentProbe.current === probe) setError(failure instanceof Error ? failure.message : "Review the original paper sources and try again.");
    } finally {
      setPending(false);
    }
  }

  const existingMainHome = guidedFederalOrdinaryMainHome(state);
  const documents = federalOrdinaryW2CopyBDocuments(workspace, state.taxYear);
  const educator = hasGuidedEducatorPaperFacts(state);
  const sources = readConfirmedGuidedFederalPaperSources(state);
  const confirmed = sources && (sources.originalW2.copyBDelivery === "separate-paper" || documents.some(document => document.id === sources.originalW2.copyBDocumentId));
  const payroll = state.sectionData["income-w2"]?.entries.filter(isStartedW2) ?? [];
  const reviewedW2 = payroll.length === 1 ? payroll[0] : null;

  return (
    <section className="guided-form-section" aria-label="Federal paper return details">
      <h2>Federal paper return details</h2>
      <p>Use your completed employee Copy B. These details stay in this browser and in your encrypted backup.</p>
      {!supported ? <p role="status">The saved paper details are for the single W-2 return path. Review your filing status and income sources to use them.</p> : (
        <fieldset disabled={pending}>
          <legend>Review the original W-2 and your filing answers</legend>
          {reviewedW2 ? <dl>
            <dt>Recorded W-2 year</dt><dd>{reviewedW2.sourceTaxYear || "Needs original year"}</dd>
            <dt>Recorded employer</dt><dd>{reviewedW2.employerName || "Needs employer"}</dd>
            <dt>Recorded Box 1 wages</dt><dd>{reviewedW2.wages || "Needs amount"}</dd>
            <dt>Recorded Box 2 federal withholding</dt><dd>{reviewedW2.federalWithheld || "Needs amount"}</dd>
          </dl> : <p>Review exactly one original in W-2 Income before confirming here.</p>}
          <div className="guided-form-grid">
            <label className="guided-field">
              <span className="guided-field-label">W-2 Copy B delivery</span>
              <select className="guided-input" value={draft.copyBDelivery} onChange={(event) => {
                const value = event.target.value;
                edit({ copyBDelivery: value === "uploaded-original" || value === "separate-paper" ? value : "", copyBDocumentId: "", sourceReference: "", copyBConfirmed: null });
              }}>
                <option value="">Choose how you will attach Copy B</option>
                <option value="uploaded-original">Attach the original PDF saved in this browser</option>
                <option value="separate-paper">I will attach the separate paper Copy B</option>
              </select>
            </label>
            {draft.copyBDelivery === "uploaded-original" && <label className="guided-field">
              <span className="guided-field-label">Original W-2 Copy B PDF</span>
              <select className="guided-input" value={draft.copyBDocumentId} onChange={(event) => edit({ copyBDocumentId: event.target.value, copyBConfirmed: null })}>
                <option value="">Select the completed Copy B</option>
                {documents.map(document => <option key={document.id} value={document.id}>{document.name}</option>)}
              </select>
              {documents.length === 0 && <small>Attach the completed same-year PDF in W-2 Income first, or keep your separate paper copy.</small>}
            </label>}
            {draft.copyBDelivery === "separate-paper" && <TextFact label="Reference for this W-2 original" value={draft.sourceReference}
              onChange={sourceReference => edit({ sourceReference })} />}
            <TextFact label="Employee first name on W-2 (Box e)" value={draft.employeeFirstName} onChange={employeeFirstName => edit({ employeeFirstName })} />
            <TextFact label="Employee middle initial on W-2 (Box e)" value={draft.employeeMiddleInitial} onChange={employeeMiddleInitial => edit({ employeeMiddleInitial })} />
            <TextFact label="Employee last name on W-2 (Box e)" value={draft.employeeLastName} onChange={employeeLastName => edit({ employeeLastName })} />
            <label className="guided-field">
              <span className="guided-field-label">Employee SSN on W-2 (Box a)</span>
              <input className="guided-input" autoComplete="off" inputMode="numeric" value={draft.employeeSsn}
                onChange={event => edit({ employeeSsn: event.target.value })} />
            </label>
            <TextFact label="Your occupation" value={draft.occupation} onChange={occupation => edit({ occupation })} />
            {existingMainHome === null ? <BooleanFact label={`Was your main home in the United States for more than half of ${state.taxYear}?`}
              value={draft.usMainHomeMoreThanHalfYear} onChange={usMainHomeMoreThanHalfYear => edit({ usMainHomeMoreThanHalfYear })} /> : (
              <div>
                <p>Main home in the United States for more than half the year, from About You: {existingMainHome ? "Yes" : "No"}.</p>
                {draft.usMainHomeMoreThanHalfYear !== null && draft.usMainHomeMoreThanHalfYear !== existingMainHome && (
                  <button className="utility-button" type="button" onClick={() => edit({ usMainHomeMoreThanHalfYear: null })}>Use the current About You answer</button>
                )}
              </div>
            )}
            {state.taxYear === 2026 && <BooleanFact label="At filing, are you a U.S. citizen, U.S. national, or an alien lawfully authorized to work in the United States?"
              value={draft.workAuthorizedAtFiling} onChange={workAuthorizedAtFiling => edit({ workAuthorizedAtFiling })} />}
            {questions.map(([key, label]) => <BooleanFact key={key} label={label} value={draft[key]} onChange={answer => edit({ [key]: answer })} />)}
            <BooleanFact label="I checked the original Copy B against the W-2 information entered above." value={draft.copyBConfirmed}
              onChange={copyBConfirmed => edit({ copyBConfirmed })} />
            {hasGuidedBankInterestPaperFacts(state) ? <>
              <TextFact label="Reference for your original bank Form 1099-INT" value={draft.bankStatementReference ?? ""}
                onChange={bankStatementReference => edit({ bankStatementReference, bankInterestReturnConfirmed: null })} />
              <BooleanFact label="I checked my domestic bank statement. Box 1 is my only interest, all other boxes are empty or zero, and this W-2 and bank interest are my only income. I have no dependents, adjustments, credits, additional taxes or other federal payments."
                value={draft.bankInterestReturnConfirmed ?? null} onChange={bankInterestReturnConfirmed => edit({ bankInterestReturnConfirmed })} />
              <BooleanFact label="I have no seller-financed mortgage interest, accrued bond interest, original issue discount adjustment, bond premium adjustment, savings bond exclusion, nominee income, foreign account or signature authority, or foreign trust activity."
                value={draft.noScheduleBTriggersConfirmed ?? null} onChange={noScheduleBTriggersConfirmed => edit({ noScheduleBTriggersConfirmed })} />
            </> : educator ? <>
              <TextFact label="Reference for your educator worksheet and receipts" value={draft.educatorWorksheetReference ?? ""}
                onChange={educatorWorksheetReference => edit({ educatorWorksheetReference, educatorReturnConfirmed: null })} />
              <BooleanFact label="I checked that this W-2 covers my work at the school on my worksheet, and I checked the receipts. My classroom expenses are my only adjustment, and I have no dependents, other income, credits, additional taxes or other federal payments."
                value={draft.educatorReturnConfirmed ?? null} onChange={educatorReturnConfirmed => edit({ educatorReturnConfirmed })} />
            </> : <BooleanFact label="I reviewed my federal records and confirm I have no dependents, other income, adjustments, credits, additional taxes or other federal payments."
              value={draft.ordinaryReturnConfirmed} onChange={ordinaryReturnConfirmed => edit({ ordinaryReturnConfirmed })} />}
          </div>
          <p>Check that the original has no payroll items that require additional federal reporting. If you use a separate paper Copy B, keep it to attach to the signed Form 1040.</p>
          <button className="utility-button" type="button" onClick={() => { void confirm(draft); }}>
            {pending ? "Checking the original Copy B…" : "Confirm federal paper sources"}
          </button>
        </fieldset>
      )}
      {confirmed && <p role="status">Federal paper sources confirmed. Sign and date the printed return when the paper filing path is available.</p>}
      {!confirmed && draft.confirmation && <p role="status">Review the saved paper sources against the current return before using them.</p>}
      {error && <p role="alert">{error}</p>}
      <button className="utility-button" type="button" disabled={pending} onClick={() => save(undefined)}>Remove federal paper details</button>
    </section>
  );
}
