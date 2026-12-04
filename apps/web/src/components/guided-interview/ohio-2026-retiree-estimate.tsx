'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import { formatGuidedCurrency } from '@/lib/guided-currency';
import type { GuidedFlowState } from '@/lib/guided-interview-flow';
import { confirmGuidedOhio2026Retirement, currentOhioRetirementDocuments, emptyOhio2026RetirementReview,
  reviewGuidedOhio2026Retirement, type Ohio2026RetirementReviewDraft } from '@/lib/guided-ohio-2026-retirement';
import { BooleanFact, TextFact } from './fact-fields';

const title = '2026 Ohio completed retirement estimate';

export function Ohio2026RetireeEstimate({ state, documents, cacheId, onChange }: {
  state: GuidedFlowState;
  documents: readonly WorkspaceDocumentRecord[];
  cacheId: string | null;
  onChange: (draft: Ohio2026RetirementReviewDraft) => void;
}) {
  const draft = state.sectionData['state-return']?.ohio2026Retirement ?? emptyOhio2026RetirementReview;
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const request = useMemo(() => ({ state, draft, documents, cacheId }), [state, draft, documents, cacheId]);
  const [reviewed, setReviewed] = useState<{
    request: typeof request;
    estimate: Awaited<ReturnType<typeof reviewGuidedOhio2026Retirement>>;
  }>();
  const current = useRef<typeof request | null>(null);
  useLayoutEffect(() => {
    current.current = request;
    return () => { current.current = null; };
  }, [request]);
  const result = reviewed?.request === request ? reviewed.estimate : undefined;

  useEffect(() => {
    if (!request.draft.confirmation) return;
    let live = true;
    reviewGuidedOhio2026Retirement(request.state, request.draft, request.documents, request.cacheId).then(estimate => {
      if (live) {
        setError('');
        setReviewed({ request, estimate });
      }
    }).catch(failure => {
      if (live) {
        setReviewed(undefined);
        setError(failure instanceof Error ? failure.message : 'Recheck the saved retirement originals.');
      }
    });
    return () => { live = false; };
  }, [request]);

  function edit(patch: Partial<Ohio2026RetirementReviewDraft>) {
    setError('');
    onChange({ ...draft, ...patch, confirmation: undefined, pensionSha256: undefined, ssaSha256: undefined });
  }

  async function confirm() {
    setError('');
    setPending(true);
    try {
      const saved = await confirmGuidedOhio2026Retirement(state, draft, documents, cacheId);
      if (current.current === null) return;
      if (current.current !== request) {
        throw new Error('The return or original records changed during review. Check them again.');
      }
      onChange(saved);
    } catch (failure) {
      if (current.current !== null) setError(failure instanceof Error ? failure.message : 'Recheck your Ohio retirement records.');
    } finally {
      if (current.current !== null) setPending(false);
    }
  }

  const originals = currentOhioRetirementDocuments(documents).filter(document => document.taxYear === 2026);
  return <section aria-label={title} className="guided-card">
    <h3>{title}</h3>
    <p>For a single full-year Ohio resident with one employer pension and Social Security. Confirm your full-year Ohio domicile and no residence in a taxing Ohio school district above. Review completed annual records after 2026 ends.</p>
    <TextFact label="Ohio retirement records reviewed as of" type="date" value={draft.observedOn}
      onChange={observedOn => edit({ observedOn })} />
    <TextFact label="Ohio credit history source reference" value={draft.creditHistoryReference}
      onChange={creditHistoryReference => edit({ creditHistoryReference })} />
    <label className="guided-field"><span className="guided-field-label">Retirement originals location</span>
      <select className="guided-input" value={draft.originalsLocation}
        onChange={event => edit({ originalsLocation: event.target.value as Ohio2026RetirementReviewDraft['originalsLocation'],
          pensionId: undefined, ssaId: undefined, ohioPayerId: undefined, medicarePremiums: undefined, originalsChecked: null })}>
        <option value="">Choose from actual records</option>
        <option value="separate-paper">I keep both original statements separately</option>
        <option value="uploaded">Both originals are uploaded in Your Documents</option>
      </select>
    </label>
    {draft.originalsLocation === 'uploaded' && <>
      <label className="guided-field"><span className="guided-field-label">Original 2026 pension Form 1099-R</span>
        <select className="guided-input" value={draft.pensionId ?? ''} onChange={event => edit({ pensionId: event.target.value, originalsChecked: null })}>
          <option value="">Select the matching original</option>
          {originals.filter(document => document.kind === '1099-r').map(document => <option key={document.id} value={document.id}>{document.name}</option>)}
        </select>
      </label>
      <TextFact label="Ohio payer ID from 1099-R Box 15" value={draft.ohioPayerId ?? ''} onChange={ohioPayerId => edit({ ohioPayerId, originalsChecked: null })} />
      <label className="guided-field"><span className="guided-field-label">Original 2026 SSA-1099</span>
        <select className="guided-input" value={draft.ssaId ?? ''} onChange={event => edit({ ssaId: event.target.value, originalsChecked: null })}>
          <option value="">Select the matching original</option>
          {originals.filter(document => document.kind === 'ssa-1099' || document.kind === 'unknown').map(document =>
            <option key={document.id} value={document.id}>{document.name}</option>)}
        </select>
      </label>
    </>}
    {draft.originalsLocation && <TextFact label="Medicare premiums printed on the SSA-1099" value={draft.medicarePremiums ?? ''}
      onChange={medicarePremiums => edit({ medicarePremiums, originalsChecked: null })} />}
    <BooleanFact label="I checked both originals, including their 2026 payer, owner, amounts and Ohio withholding."
      value={draft.originalsChecked} onChange={originalsChecked => edit({ originalsChecked })} />
    <BooleanFact label="The pension was periodic employer retirement pay and my SSA-1099 contains only current-year Title II retirement benefits."
      value={draft.retirementFactsChecked} onChange={retirementFactsChecked => edit({ retirementFactsChecked })} />
    <p>Use this estimate only if you have no other Ohio deductions, including an Ohio medical expense deduction, or income tax paid to another state.</p>
    <BooleanFact label="These are my only 2026 income, adjustment, Ohio credit and payment records. I had no senior or retirement lump-sum election."
      value={draft.completeOhioRecords} onChange={completeOhioRecords => edit({ completeOhioRecords })} />
    <button type="button" className="utility-button" disabled={pending} onClick={() => void confirm()}>
      Confirm records and estimate Ohio retirement tax
    </button>
    {error && <p role="status">{error}</p>}
    {result && !error && <><dl>
      <dt>Ohio adjusted gross income</dt><dd>{formatGuidedCurrency(result.result.ohioAgi)}</dd>
      <dt>Estimated Ohio income tax</dt><dd>{formatGuidedCurrency(result.result.incomeTax)}</dd>
      <dt>Ohio pension withholding</dt><dd>{formatGuidedCurrency(result.result.withholding)}</dd>
      <dt>Estimated overpayment</dt><dd>{formatGuidedCurrency(result.result.refund)}</dd>
    </dl><p>Ohio account records reviewed as of {result.asOf}.</p></>}
    <p>See <a href="https://codes.ohio.gov/ohio-revised-code/section-5747.055">Ohio’s enacted retirement and senior credit rules</a>. Final 2026 Ohio filing forms are pending.</p>
  </section>;
}
