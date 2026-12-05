'use client';
import { useState } from 'react';
import type { TaxYearInput } from '@/models/inputs';
import { formatGuidedCurrency } from '@/lib/guided-currency';
import type { StateReturnData } from '@/lib/guided-interview-flow';
import { reviewCompletedOhio2026WageEstimate, reviewGuidedOhio2026MoverEstimate, type Ohio2026OrdinaryEmploymentDraft } from '@/lib/guided-ohio-2026-ordinary-employment';
import { BooleanFact, TextFact } from './fact-fields';

export function OhioMoverEstimateDetails({ input, data, draft, onChange }: {
  input: TaxYearInput; data: StateReturnData; draft: Ohio2026OrdinaryEmploymentDraft;
  onChange: (value: Ohio2026OrdinaryEmploymentDraft['moverEstimate']) => void;
}) {
  const [message, setMessage] = useState('');
  const plan = draft.moverEstimate ?? { observedOn: '', noMoreWagesOrChangesExpected: null };
  let result: ReturnType<typeof reviewGuidedOhio2026MoverEstimate>['result'] | undefined;
  let stale = false;
  if (plan.confirmation) {
    try {
      const reviewed = reviewGuidedOhio2026MoverEstimate(input, data, draft);
      if (reviewed.confirmation === plan.confirmation) result = reviewed.result;
      else stale = true;
    } catch { stale = true; }
  }
  function estimate() {
    try {
      const { confirmation } = reviewGuidedOhio2026MoverEstimate(input, data, { ...draft, moverEstimate: plan });
      onChange({ ...plan, confirmation });
      setMessage('');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Check both wage records and the move dates.'); }
  }
  return <fieldset className="guided-card" aria-label="2026 Ohio mover estimate">
    <legend>2026 Ohio mover estimate</legend>
    <p>For a Virginia job followed by an Ohio job after moving. Use both W-2s and the final payroll records for each job.</p>
    <TextFact label="Date payroll records were reviewed" type="date" value={plan.observedOn}
      onChange={observedOn => { setMessage(''); onChange({ ...plan, observedOn, confirmation: undefined, noMoreWagesOrChangesExpected: null }); }} />
    <BooleanFact label="Through December 31, I expect to stay in Ohio with no further wages, other income, withholding, credits or payments."
      value={plan.noMoreWagesOrChangesExpected} onChange={answer => { setMessage(''); onChange({ ...plan, noMoreWagesOrChangesExpected: answer, confirmation: undefined }); }} />
    <button type="button" onClick={estimate}>Estimate Ohio income tax</button>
    {message || stale ? <p role="status">{message || 'The saved employment or residence records changed. Review the estimate again.'}</p> : null}
    {result && <><dl>
      <dt>Wages from both states</dt><dd>{formatGuidedCurrency(result.wages)}</dd>
      <dt>Ohio income tax before credits</dt><dd>{formatGuidedCurrency(result.taxBeforeCredits)}</dd>
      {result.exemptionCredit.gt(0) && <><dt>Personal exemption credit</dt><dd>{formatGuidedCurrency(result.exemptionCredit)}</dd></>}
      <dt>Ohio nonresident credit</dt><dd>{formatGuidedCurrency(result.nonresidentCredit)}</dd>
      <dt>Estimated Ohio income tax</dt><dd>{formatGuidedCurrency(result.incomeTax)}</dd>
      <dt>Ohio withholding</dt><dd>{formatGuidedCurrency(result.withholding)}</dd>
      <dt>{result.withholdingDifference.lt(0) ? 'Estimated withholding shortfall' : 'Estimated excess withholding'}</dt>
      <dd>{formatGuidedCurrency(result.withholdingDifference.abs())}</dd>
    </dl><p>Planning estimate as of {result.observedOn}. The final 2026 Ohio filing forms are pending.</p></>}
  </fieldset>;
}

export function OhioCompletedWageEstimateDetails({ input, data }: { input: TaxYearInput; data: StateReturnData }) {
  const [expanded, setExpanded] = useState(false);
  const fullYearResident = data.ohioResidency?.owners[0]?.status === 'full_year_resident';
  let result: ReturnType<typeof reviewCompletedOhio2026WageEstimate> | undefined, message: string | undefined;
  if (expanded) {
    try { result = reviewCompletedOhio2026WageEstimate(input, data); }
    catch (error) { message = error instanceof Error ? error.message : 'Review the Ohio wage and payment records.'; }
  }
  return <section aria-label="2026 Ohio completed wage estimate">
    <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Hide completed Ohio wage estimate' : 'Review completed Ohio wage estimate'}
    </button>
    {message && <p role="status">{message}</p>}
    {result && <><dl>
      <dt>Ohio income tax before credits</dt><dd>{formatGuidedCurrency(result.taxBeforeCredits)}</dd>
      {result.jointFilingCredit.gt(0) && <><dt>Ohio joint filing credit</dt><dd>{formatGuidedCurrency(result.jointFilingCredit)}</dd></>}
      {!fullYearResident && <><dt>Ohio nonresident credit</dt><dd>{formatGuidedCurrency(result.nonresidentCredit)}</dd></>}
      <dt>Estimated Ohio income tax</dt><dd>{formatGuidedCurrency(result.incomeTax)}</dd>
      <dt>Ohio withholding</dt><dd>{formatGuidedCurrency(result.withholding)}</dd>
      {result.actualBalancePayment ? <>
        <dt>Estimated return balance</dt><dd>{formatGuidedCurrency(result.amountDue)}</dd>
        <dt>Recorded payment</dt><dd>{formatGuidedCurrency(result.actualBalancePayment.actualBalancePaymentApplied)}</dd>
        <dt>Outstanding balance</dt><dd>{formatGuidedCurrency(result.actualBalancePayment.outstandingTaxBalance)}</dd>
      </> : <><dt>Estimated overpayment</dt><dd>{formatGuidedCurrency(result.refund)}</dd></>}
    </dl><p>Ohio account records reviewed as of {result.recordsAsOf}.</p>
    <p>The 2026 Ohio return requires final state forms.</p></>}
  </section>;
}
