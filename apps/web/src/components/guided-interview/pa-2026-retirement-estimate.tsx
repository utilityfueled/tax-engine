'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import { formatGuidedCurrency } from '@/lib/guided-currency';
import type { GuidedFlowState } from '@/lib/guided-interview-flow';
import { startPAResidentPension } from '@/lib/guided-pa-resident-pension';
import { confirmPA2026RetirementEstimate, currentPA2026RetirementOriginals, emptyPA2026RetirementEstimate,
  readConfirmedPA2026RetirementEstimate, readPA2026RetirementInput, type PA2026RetirementEstimateDraft } from '@/lib/guided-pa-2026-retirement';
import { BooleanFact, TextFact } from './fact-fields';
import { PAPensionQualificationFields } from './pa-resident-retirement-details';

export function PA2026RetirementEstimate({ state, documents, cacheId, onChange }: {
  state: GuidedFlowState;
  documents: readonly WorkspaceDocumentRecord[];
  cacheId: string | null;
  onChange: (draft: PA2026RetirementEstimateDraft) => void;
}) {
  const draft = state.sectionData['state-return']?.pa2026RetirementEstimate ?? emptyPA2026RetirementEstimate;
  const request = useMemo(() => ({ state, draft, documents, cacheId }), [state, draft, documents, cacheId]);
  const current = useRef<typeof request | null>(null);
  useLayoutEffect(() => {
    current.current = request;
    return () => { current.current = null; };
  }, [request]);
  const [reviewed, setReviewed] = useState<{
    request: typeof request;
    estimate: Awaited<ReturnType<typeof readConfirmedPA2026RetirementEstimate>>;
  }>();
  const [error, setError] = useState('');
  const [pending, setPending] = useState<typeof request>();
  const estimate = reviewed?.request === request ? reviewed.estimate : undefined;

  useEffect(() => {
    if (!request.draft.confirmation) return;
    let active = true;
    readConfirmedPA2026RetirementEstimate(request.state, request.draft, request.documents, request.cacheId).then(estimate => {
      if (active) {
        setError('');
        setReviewed({ request, estimate });
      }
    }).catch(failure => {
      if (active) {
        setReviewed(undefined);
        setError(failure instanceof Error ? failure.message : 'Recheck both retirement originals.');
      }
    });
    return () => { active = false; };
  }, [request]);

  function edit(patch: Partial<PA2026RetirementEstimateDraft>) {
    setError('');
    onChange({ ...draft, ...patch, pensionSha256: undefined, ssaSha256: undefined, confirmation: undefined });
  }
  async function confirm() {
    setError('');
    setPending(request);
    try {
      const recorded = await confirmPA2026RetirementEstimate(state, draft, documents, cacheId);
      if (current.current === request) onChange(recorded);
    } catch (failure) {
      if (current.current === request) {
        setError(failure instanceof Error ? failure.message : 'Recheck the completed Pennsylvania retirement records.');
      }
    } finally {
      if (current.current) setPending(active => active === request ? undefined : active);
    }
  }
  const input = readPA2026RetirementInput(state);
  const plan = draft.plan ?? (input ? startPAResidentPension(input) : undefined);
  const row = plan?.statements[0];
  const originals = currentPA2026RetirementOriginals(documents).filter(document => document.taxYear === 2026);

  return <section className="guided-card" aria-label="2026 Pennsylvania completed retirement estimate">
    <h3>2026 Pennsylvania completed retirement estimate</h3>
    <p>Use this estimate after 2026 ends if your only income was a recurring pension from an eligible former employer’s plan and your own Social Security retirement benefit. Upload both originals and confirm the year in Your Documents.</p>
    <TextFact label="Pennsylvania retirement records reviewed as of" type="date" value={draft.observedOn} onChange={observedOn => edit({ observedOn })} />
    <TextFact label="Pennsylvania domicile record reference" value={draft.domicileReference} onChange={domicileReference => edit({ domicileReference })} />
    <BooleanFact label="Pennsylvania was my domicile from January 1 to December 31, 2026, and I maintained no permanent home elsewhere."
      value={draft.fullYearDomicile} onChange={fullYearDomicile => edit({ fullYearDomicile })} />
    <BooleanFact label="I checked my complete 2026 Pennsylvania records. I had no other income or losses, taxes or payments, use tax, credits, or prior Pennsylvania return for 2026."
      value={draft.completeRecords} onChange={completeRecords => edit({ completeRecords })} />
    <label className="guided-field"><span className="guided-field-label">Original 2026 pension Form 1099-R</span>
      <select className="guided-input" value={draft.pensionId ?? ''} onChange={event => edit({ pensionId: event.target.value })}>
        <option value="">Select the matching original</option>
        {originals.filter(doc => doc.kind === '1099-r').map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
      </select>
    </label>
    <label className="guided-field"><span className="guided-field-label">Original 2026 SSA-1099</span>
      <select className="guided-input" value={draft.ssaId ?? ''} onChange={event => edit({ ssaId: event.target.value, originalSocialSecurity: null })}>
        <option value="">Select the matching original</option>
        {originals.filter(doc => doc.kind === 'ssa-1099' || doc.kind === 'unknown').map(doc => <option key={doc.id} value={doc.id}>{doc.name}</option>)}
      </select>
    </label>
    <TextFact label="Medicare premiums printed on the SSA-1099" value={draft.medicarePremiums} onChange={medicarePremiums => edit({ medicarePremiums, originalSocialSecurity: null })} />
    <BooleanFact label="This is my only SSA-1099. It reports my own U.S. retirement benefits for 2026 only, with no earlier-year payment or other benefit."
      value={draft.originalSocialSecurity} onChange={originalSocialSecurity => edit({ originalSocialSecurity })} />
    {plan && row && <fieldset><legend>Former employer pension qualification</legend>
      <PAPensionQualificationFields row={row} year={2026} change={patch => edit({ plan: { ...plan, statements: [{ ...row, ...patch }] } })} />
    </fieldset>}
    <button type="button" className="utility-button" disabled={pending === request} onClick={() => void confirm()}>Confirm records and estimate Pennsylvania income tax</button>
    {error && <p role="status">{error}</p>}
    {estimate && !error && <><dl>
      <dt>Excluded employer pension</dt><dd>{formatGuidedCurrency(estimate.pensionExcluded)}</dd>
      <dt>Excluded Social Security</dt><dd>{formatGuidedCurrency(estimate.socialSecurityExcluded)}</dd>
      <dt>Pennsylvania taxable income</dt><dd>{formatGuidedCurrency(estimate.taxableIncome)}</dd>
      <dt>Estimated Pennsylvania income tax</dt><dd>{formatGuidedCurrency(estimate.tax)}</dd>
    </dl><p>Pennsylvania records reviewed as of {draft.observedOn}.</p></>}
    <p>Final 2026 Pennsylvania filing forms are pending. See <a href="https://www.pacodeandbulletin.gov/secure/pacode/data/061/chapter101/s101.6.html">Pennsylvania’s retirement income rules</a>.</p>
  </section>;
}
