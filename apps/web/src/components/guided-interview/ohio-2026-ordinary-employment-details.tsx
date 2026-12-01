'use client';

import { useState, type ReactNode } from 'react';
import type { TaxYearInput } from '@/models/inputs';
import type { StateReturnData } from '@/lib/guided-interview-flow';
import {
  buildGuidedOhio2026OrdinaryEmployment, confirmGuidedOhio2026OrdinaryEmployment,
  emptyOhio2026OrdinaryEmploymentDraft, emptyOhioEmploymentOriginal, emptyOhioPayrollOriginal,
  type Ohio2026OrdinaryEmploymentDraft,
} from '@/lib/guided-ohio-2026-ordinary-employment';
import { CurrencyField } from './currency-field';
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
    onChange({ ...draft, ...patch, confirmation: undefined });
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
      {inventoryQuestions.map(([field, label]) => <BooleanFact key={field} label={label} value={draft[field]} onChange={answer => edit({ [field]: answer })} />)}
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
              <CurrencyField label={`${label} wages`} value={row.wages} onChange={value => update('wages', value)} />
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
      <button type="button" className="utility-button" disabled={!originalInput} onClick={confirm}>Confirm ordinary Ohio employment originals</button>
      <button type="button" className="utility-button" onClick={() => { setError(null); onChange(undefined); }}>Remove ordinary Ohio employment originals</button>
      <p role="status">{confirmed ? 'Ohio employment originals confirmed.' : 'Ohio employment originals need current confirmation.'}</p>
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
