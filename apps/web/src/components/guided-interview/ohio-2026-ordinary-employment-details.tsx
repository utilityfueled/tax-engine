'use client';

import { useState, type ReactNode } from 'react';
import type { TaxYearInput } from '@/models/inputs';
import type { StateReturnData } from '@/lib/guided-interview-flow';
import {
  buildGuidedOhio2026OrdinaryEmployment, confirmGuidedOhio2026OrdinaryEmployment, supportsCompletedOhio2026WageEstimate,
  emptyOhio2026FederalDependentReviewDraft, emptyOhio2026OrdinaryEmploymentDraft, emptyOhio2026PaWithholdingRefundDraft, emptyOhioEmploymentOriginal, emptyOhioPaRefundOriginal, emptyOhioPayrollOriginal,
  type Ohio2026OrdinaryEmploymentDraft, type Ohio2026PaRefundClaimDraft, type Ohio2026PaRefundOriginalDraft,
} from '@/lib/guided-ohio-2026-ordinary-employment';
import { OhioCompletedWageEstimateDetails, OhioMoverEstimateDetails } from './ohio-mover-estimate-details';
import { OhioCurrencyField } from './ohio-currency-field';
import { BooleanFact, TextFact } from './fact-fields';

type EmploymentDraft = Ohio2026OrdinaryEmploymentDraft['employmentOriginals'][number];
type PayrollDraft = EmploymentDraft['serviceRows'][number];
const inventoryQuestions = [
  ['allIncomeAndAdjustmentOriginalsIncludedConfirmed', 'All actual income and adjustment originals included'],
  ['noOtherIncomeOrAdjustmentSourcesConfirmed', 'No other income or federal adjustments'],
  ['noOhioAdjustmentsConfirmed', 'No Ohio additions or deductions'],
  ['noQualifyingEitcChildrenConfirmed', 'No qualifying children for the earned income credit'],
  ['noOtherOhioCreditSourcesConfirmed', 'No other Ohio nonrefundable credit sources'],
  ['noOtherStateTaxOnOhioResidentIncomeConfirmed', 'No other state tax on Ohio resident income'],
  ['noOtherPaymentOrRefundableCreditSourcesConfirmed', 'No other payments or refundable credits'],
] as const;

function OriginalSelect({ label, value, onChange, children }: {
  label: string; value: string; onChange: (value: string) => void; children: ReactNode;
}) {
  return <label className="guided-field">
    <span className="guided-field-label">{label}</span>
    <select className="guided-input" value={value} onChange={event => onChange(event.target.value)}>
      <option value="">Select from actual records</option>
      {children}
    </select>
  </label>;
}

export function Ohio2026OrdinaryEmploymentDetails({ originalInput, data, onChange }: {
  originalInput: TaxYearInput | null;
  data: StateReturnData;
  onChange: (next: Ohio2026OrdinaryEmploymentDraft | undefined) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const draft = data.ohio2026OrdinaryEmployment;
  const records = draft?.employmentOriginals;
  function edit(patch: Partial<Ohio2026OrdinaryEmploymentDraft>) {
    if (!draft) return;
    setError(null);
    onChange({ ...draft, ...(draft.moverEstimate ? { moverEstimate: { ...draft.moverEstimate, confirmation: undefined } } : {}), ...patch, confirmation: undefined });
  }
  function updateEmployment(index: number, patch: Partial<EmploymentDraft>) {
    if (!records) return;
    edit({ employmentOriginals: records.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row) });
  }
  function confirm() {
    if (!draft) return;
    try {
      onChange(confirmGuidedOhio2026OrdinaryEmployment(originalInput, data, draft));
      setError(null);
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Reconcile the current Ohio employment originals.');
    }
  }
  const refund = draft?.paWithholdingRefund;
  const dependentCount = originalInput?.taxpayer.dependents?.length ?? 0;
  const review = draft?.federalDependentReview ?? emptyOhio2026FederalDependentReviewDraft();
  function updateRefundOriginal(index: number, patch: Partial<Ohio2026PaRefundOriginalDraft>) {
    if (!refund) return;
    edit({ paWithholdingRefund: { ...refund, originals: refund.originals.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row) } });
  }
  function updateRefundClaim(patch: Partial<Ohio2026PaRefundClaimDraft>) {
    if (!refund) return;
    edit({ paWithholdingRefund: { ...refund, claim: { ...refund.claim, ...patch } } });
  }
  let confirmed = false;
  if (draft?.confirmation) {
    try { buildGuidedOhio2026OrdinaryEmployment(originalInput, data); confirmed = true; }
    catch { /* A saved confirmation alone cannot establish current sources. */ }
  }
  return <section className="guided-card" aria-label="2026 Ohio employment originals">
    <h3>2026 Ohio employment originals</h3>
    <p>Save actual payroll for a single or joint ordinary wage return for adults under age 65 outside Ohio taxing school districts. Confirm the W-2 originals in Income and complete the domicile and Ohio payment records. Leave unknowns blank and enter zero only when documented.</p>
    {!draft || !records ? <button type="button" className="utility-button" onClick={() => onChange(emptyOhio2026OrdinaryEmploymentDraft())}>
      Add ordinary Ohio employment originals
    </button> : <>
      <TextFact label="Ohio employment source reference" value={draft.sourceReference} onChange={sourceReference => edit({ sourceReference })} />
      {inventoryQuestions.filter(([field]) => !dependentCount || field !== 'noQualifyingEitcChildrenConfirmed')
        .map(([field, label]) => <BooleanFact key={field} label={label} value={draft[field]} onChange={answer => edit({ [field]: answer })} />)}
      {dependentCount ? <>
        <p>Each dependent claimed on the federal return adds one Ohio exemption. Income must be above the federal earned income credit range for three children; otherwise the earned income credit method applies.</p>
        <TextFact label="Ohio federal dependents source reference" value={review.sourceReference} onChange={sourceReference => edit({ federalDependentReview: { ...review, sourceReference } })} />
        <BooleanFact label={`All ${dependentCount} dependents are claimed on the federal return`} value={review.dependentsClaimedOnFederalReturnConfirmed}
          onChange={answer => edit({ federalDependentReview: { ...review, dependentsClaimedOnFederalReturnConfirmed: answer } })} />
        <BooleanFact label="No other federal dependents" value={review.allFederalDependentsIncludedConfirmed}
          onChange={answer => edit({ federalDependentReview: { ...review, allFederalDependentsIncludedConfirmed: answer } })} />
      </> : null}
      {records.map((record, index) => {
        const label = `Ohio employer ${index + 1}`;
        const employerText = (field: 'sourceReference' | 'sourceTaxYear' | 'employerName' | 'employerTin', suffix: string) =>
          <TextFact label={`${label} ${suffix}`} value={record[field]} onChange={value => updateEmployment(index, { [field]: value })} />;
        return <fieldset key={index}>
          <legend>{label} original</legend>
          <OriginalSelect label={`${label} current W-2`} value={record.w2Index === null ? '' : String(record.w2Index)}
            onChange={value => updateEmployment(index, { w2Index: value === '' ? null : Number(value) })}>
            {originalInput?.w2s.map((w2, w2Index) => w2.stateLocalSources?.sourceFactsConfirmed === true &&
              <option key={w2Index} value={w2Index}>{w2Index + 1}. {w2.employer.name} ({w2.accountHolder}) · {w2.stateLocalSources.sourceReference}</option>)}
          </OriginalSelect>
          {employerText('sourceReference', 'reference')}
          {employerText('sourceTaxYear', 'source year')}
          {employerText('employerName', 'name')}
          {employerText('employerTin', 'EIN')}
          <OriginalSelect label={`${label} owner`} value={record.accountHolder} onChange={accountHolder => updateEmployment(index, { accountHolder })}>
            <option value="primary">Primary taxpayer</option>
            {originalInput?.taxpayer.spouse && <option value="spouse">Spouse</option>}
          </OriginalSelect>
          <OriginalSelect label={`${label} entity type`} value={record.entityType} onChange={entityType => updateEmployment(index, { entityType })}>
            <option value="c_corporation">C corporation</option>
            <option value="other">Other</option>
          </OriginalSelect>
          <BooleanFact label={`${label} regular employee compensation`} value={record.ordinaryEmployeeCompensationConfirmed}
            onChange={ordinaryEmployeeCompensationConfirmed => updateEmployment(index, { ordinaryEmployeeCompensationConfirmed })} />
          <BooleanFact label={`${label} all service and payment periods included`} value={record.allServiceAndPaymentPeriodsIncludedConfirmed}
            onChange={allServiceAndPaymentPeriodsIncludedConfirmed => updateEmployment(index, { allServiceAndPaymentPeriodsIncludedConfirmed })} />
          {record.serviceRows.map((row, rowIndex) => {
            const label = `Ohio payroll ${index + 1}.${rowIndex + 1}`;
            const update = (field: keyof PayrollDraft, value: string) => updateEmployment(index, { serviceRows: record.serviceRows.map((entry, i) => i === rowIndex ? { ...entry, [field]: value } : entry) });
            const text = (field: keyof PayrollDraft, suffix: string, type?: 'date') =>
              <TextFact label={`${label} ${suffix}`} type={type} value={row[field]} onChange={value => update(field, value)} />;
            return <fieldset key={rowIndex}>
              <legend>{label} original</legend>
              {text('sourceId', 'ID')}
              {text('sourceReference', 'reference')}
              {text('serviceState', 'work state code')}
              {text('from', 'service start', 'date')}
              {text('to', 'service end', 'date')}
              {text('paymentDate', 'paid date', 'date')}
              <OhioCurrencyField confirmed={Boolean(draft?.confirmation)} label={`${label} wages`} value={row.wages} onChange={value => update('wages', value)} />
              <button type="button" className="utility-button" onClick={() => updateEmployment(index, { serviceRows: record.serviceRows.filter((_, i) => i !== rowIndex) })}>Remove {label}</button>
            </fieldset>;
          })}
          <button type="button" className="utility-button" disabled={record.serviceRows.length >= 366}
            onClick={() => updateEmployment(index, { serviceRows: [...record.serviceRows, emptyOhioPayrollOriginal()] })}>Add {label} payroll original</button>
          <button type="button" className="utility-button" onClick={() => edit({ employmentOriginals: records.filter((_, i) => i !== index) })}>Remove {label}</button>
        </fieldset>;
      })}
      <button type="button" className="utility-button" disabled={records.length >= 20}
        onClick={() => edit({ employmentOriginals: [...records, emptyOhioEmploymentOriginal()] })}>Add Ohio employer original</button>
      <fieldset aria-label="Pennsylvania tax withheld in error">
        <legend>Pennsylvania tax withheld in error</legend>
        <p className="guided-hint">Only for a full-year Ohio resident whose W-2 shows Pennsylvania income tax withheld from pay for work in Pennsylvania. Under the Ohio and Pennsylvania reciprocal agreement that pay is taxed only by Ohio, so Ohio gives no resident credit; Pennsylvania refunds the withholding on a nonresident PA-40. Leave this out when no Pennsylvania tax was withheld.</p>
        {!refund ? <button type="button" className="utility-button" onClick={() => edit({ paWithholdingRefund: emptyOhio2026PaWithholdingRefundDraft() })}>Add Pennsylvania withholding refund records</button> : <>
          {refund.originals.map((row, index) => {
            const label = `PA refund W-2 ${index + 1}`;
            return <fieldset key={index}>
              <legend>{label}</legend>
              <OriginalSelect label={`${label} current W-2`} value={row.w2Index === null ? '' : String(row.w2Index)}
                onChange={value => updateRefundOriginal(index, { w2Index: value === '' ? null : Number(value) })}>
                {originalInput?.w2s.map((w2, w2Index) => w2.stateLocalSources?.sourceFactsConfirmed === true &&
                  <option key={w2Index} value={w2Index}>{w2Index + 1}. {w2.employer.name} ({w2.accountHolder}) · {w2.stateLocalSources.sourceReference}</option>)}
              </OriginalSelect>
              <TextFact label={`${label} reference`} value={row.sourceReference} onChange={sourceReference => updateRefundOriginal(index, { sourceReference })} />
              <OhioCurrencyField confirmed={Boolean(draft?.confirmation)} label={`${label} Pennsylvania tax withheld`} value={row.paWithheld} onChange={paWithheld => updateRefundOriginal(index, { paWithheld })} />
              <BooleanFact label={`${label} employee pay only (no business or 20 percent owner pay)`} value={row.employeeCompensationOnlyConfirmed}
                onChange={employeeCompensationOnlyConfirmed => updateRefundOriginal(index, { employeeCompensationOnlyConfirmed })} />
              <BooleanFact label={`${label} Pennsylvania work while an Ohio resident`} value={row.paServicesWhileOhioResidentConfirmed}
                onChange={paServicesWhileOhioResidentConfirmed => updateRefundOriginal(index, { paServicesWhileOhioResidentConfirmed })} />
              <button type="button" className="utility-button" onClick={() => edit({ paWithholdingRefund: { ...refund, originals: refund.originals.filter((_, i) => i !== index) } })}>Remove {label}</button>
            </fieldset>;
          })}
          <button type="button" className="utility-button" disabled={refund.originals.length >= 20}
            onClick={() => edit({ paWithholdingRefund: { ...refund, originals: [...refund.originals, emptyOhioPaRefundOriginal()] } })}>Add PA refund W-2</button>
          <TextFact label="PA-40 refund claim tax year" value={refund.claim.sourceTaxYear} onChange={sourceTaxYear => updateRefundClaim({ sourceTaxYear })} />
          <TextFact label="PA-40 refund claim reference" value={refund.claim.sourceReference} onChange={sourceReference => updateRefundClaim({ sourceReference })} />
          <OriginalSelect label="PA-40 refund claim residency" value={refund.claim.residency} onChange={residency => updateRefundClaim({ residency: residency as Ohio2026PaRefundClaimDraft['residency'] })}>
            <option value="nonresident">Nonresident</option>
            <option value="part_year">Part-year resident</option>
            <option value="resident">Resident</option>
          </OriginalSelect>
          <OriginalSelect label="PA-40 refund claim status" value={refund.claim.status} onChange={status => updateRefundClaim({ status: status as Ohio2026PaRefundClaimDraft['status'] })}>
            <option value="will_file">Will file</option>
            <option value="filed">Filed</option>
          </OriginalSelect>
          <TextFact label="PA-40 refund claim filed date" type="date" value={refund.claim.filedOn} onChange={filedOn => updateRefundClaim({ filedOn })} />
          <TextFact label="PA-40 reciprocal residence statement reference" value={refund.claim.reciprocalResidenceStatementSourceReference}
            onChange={reciprocalResidenceStatementSourceReference => updateRefundClaim({ reciprocalResidenceStatementSourceReference })} />
          <TextFact label="PA-40 W-2 copy reference" value={refund.claim.w2CopySourceReference} onChange={w2CopySourceReference => updateRefundClaim({ w2CopySourceReference })} />
          <TextFact label="PA-40 Ohio resident return copy reference" value={refund.claim.ohioResidentReturnCopySourceReference}
            onChange={ohioResidentReturnCopySourceReference => updateRefundClaim({ ohioResidentReturnCopySourceReference })} />
          <OhioCurrencyField confirmed={Boolean(draft?.confirmation)} label="PA-40 refund requested" value={refund.claim.refundRequested} onChange={refundRequested => updateRefundClaim({ refundRequested })} />
          <button type="button" className="utility-button" onClick={() => edit({ paWithholdingRefund: undefined })}>Remove Pennsylvania withholding refund records</button>
        </>}
      </fieldset>
      {originalInput?.taxpayer.filingStatus === 'single' && originalInput.w2s.length === 2 && !data.ohioPayments
        && data.ohioResidency?.owners[0]?.status === 'part_year_resident'
        && data.ohioResidency.owners[0].periods.some(period => period.domicileState === 'VA')
        && <OhioMoverEstimateDetails input={originalInput} data={data} draft={draft}
          onChange={moverEstimate => onChange({ ...draft, moverEstimate })} />}
      <button type="button" className="utility-button" disabled={!originalInput} onClick={confirm}>Confirm ordinary Ohio employment originals</button>
      <button type="button" className="utility-button" onClick={() => { setError(null); onChange(undefined); }}>Remove ordinary Ohio employment originals</button>
      {confirmed && data.ohioPayments && originalInput
        && supportsCompletedOhio2026WageEstimate(originalInput, data.ohioResidency?.owners, Boolean(refund))
        && <OhioCompletedWageEstimateDetails input={originalInput} data={data} />}
      <p role="status">{confirmed ? 'Ohio employment originals confirmed.' : 'Ohio employment originals need current confirmation.'}</p>
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
