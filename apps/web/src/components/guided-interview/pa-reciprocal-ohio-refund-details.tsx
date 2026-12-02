"use client";
/** Spec: state/pa-reciprocal-ohio-refund.yaml#guided-intake. PA resident's records for the Ohio refund of Ohio tax
 * withheld on reciprocal wages. No amount is overridden here; the confirm action runs the calculator. */
import { useState } from 'react';
import type { TaxYearInput } from '@/models/inputs';
import {
  buildGuidedPAReciprocalOhioRefundSources, confirmGuidedPAReciprocalOhioRefundSources, emptyGuidedPAReciprocalOhioRefundOriginal,
  emptyGuidedPAReciprocalOhioRefundSources, updateGuidedPAReciprocalOhioRefundSources, type GuidedPAReciprocalOhioRefundOriginal,
  type GuidedPAReciprocalOhioRefundSources,
} from '@/lib/guided-pa-reciprocal-ohio-refund';
import { BooleanFact, TextFact } from './fact-fields';
import { parseCurrencyInput } from './currency-field';
import { CurrencyField } from './source-currency-field';

type Claim = GuidedPAReciprocalOhioRefundSources['ohioRefundClaim'];
function Year({ label, value, onChange }: { label: string; value: number | null; onChange: (value: number | null) => void }) {
  return <label className="guided-field"><span className="guided-field-label">{label}</span><input className="guided-input" type="number" step="1" value={value === null ? '' : value} onChange={event => onChange(event.target.value === '' ? null : Number(event.target.value))} /></label>;
}
function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (value: T) => void }) {
  return <label className="guided-field"><span className="guided-field-label">{label}</span><select className="guided-input" value={value} onChange={event => onChange(event.target.value as T)}>{options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>;
}
const ownership = [['', 'Confirm from actual records'], ['not_pass_through_owner', 'Not an owner of a pass-through employer'],
  ['pass_through_owner_below_20_percent', 'Owner of less than 20 percent of a pass-through employer'],
  ['pass_through_owner_20_percent_or_more', 'Owner of 20 percent or more of a pass-through employer']] as const;

export function PAReciprocalOhioRefundDetails({ originalInput, ordinaryFacts, data, onChange }: {
  originalInput: TaxYearInput | null; ordinaryFacts?: unknown; data?: GuidedPAReciprocalOhioRefundSources;
  onChange: (data: GuidedPAReciprocalOhioRefundSources | undefined) => void;
}) {
  const [message, setMessage] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  if (!data) return <button type="button" onClick={() => onChange(emptyGuidedPAReciprocalOhioRefundSources())}>Add Ohio withholding refund records</button>;
  const d = data;
  const update = (patch: Partial<GuidedPAReciprocalOhioRefundSources>) => { setMessage(null); onChange(updateGuidedPAReciprocalOhioRefundSources(d, patch)); };
  const claim = (patch: Partial<Claim>) => update({ ohioRefundClaim: { ...d.ohioRefundClaim, ...patch } });
  let current = false, stale = '';
  if (d.sourceFactsConfirmed === true && originalInput) {
    try { buildGuidedPAReciprocalOhioRefundSources(originalInput, d, ordinaryFacts); current = true; }
    catch { stale = 'Ohio refund records no longer match the current W-2s or return facts; check the records and confirm again.'; }
  }
  const status = message?.kind === 'error' ? message.text : stale || (current ? (message?.text ?? 'Ohio refund records confirmed.') : 'Ohio refund records need confirmation.');
  return <fieldset aria-label="Ohio tax withheld in error"><legend>Ohio tax withheld from reciprocal wages</legend>
    <p className="guided-hint">Pennsylvania has a reciprocal agreement with Ohio for employee pay. Ohio refunds Ohio tax withheld from a Pennsylvania resident's wages; it is not Pennsylvania withholding and not a resident credit. Record each W-2 with an Ohio row, including one whose employer withheld no Ohio tax, and the Ohio IT 1040 you file to claim the refund.</p>
    <p className="guided-hint">With the Ohio IT 1040 that claims the refund, complete the Schedule of Ohio Withholding and include copies of the W-2s that show the Ohio tax withheld (Ohio 2025 IT 1040 instructions, pages 5 and 17).</p>
    <Year label="Ohio refund records tax year" value={d.sourceTaxYear} onChange={sourceTaxYear => update({ sourceTaxYear })} />
    <TextFact label="Ohio refund records reference" value={d.sourceReference} onChange={sourceReference => update({ sourceReference })} />
    {d.originals.map((proof, index) => {
      const label = `Ohio refund W-2 ${index + 1}`;
      const edit = (patch: Partial<GuidedPAReciprocalOhioRefundOriginal>) => update({ originals: d.originals.map((row, i) => i === index ? { ...row, ...patch } : row) });
      return <fieldset className="guided-card" key={index}><legend>{label}</legend>
        <Year label={`${label} current W-2`} value={proof.originalIndex} onChange={originalIndex => edit({ originalIndex })} />
        <TextFact label={`${label} reference`} value={proof.sourceReference} onChange={sourceReference => edit({ sourceReference })} />
        <CurrencyField label={`${label} Ohio tax withheld`} value={proof.ohioWithheld} onChange={value => edit({ ohioWithheld: parseCurrencyInput(value) })} />
        <BooleanFact label={`${label} records checked`} value={proof.sourceFactsConfirmed} onChange={sourceFactsConfirmed => edit({ sourceFactsConfirmed })} />
        <BooleanFact label={`${label} employee pay only`} value={proof.employeeCompensationOnlyConfirmed} onChange={employeeCompensationOnlyConfirmed => edit({ employeeCompensationOnlyConfirmed })} />
        <BooleanFact label={`${label} Ohio work while a Pennsylvania resident`} value={proof.ohioServicesWhilePAResidentConfirmed} onChange={ohioServicesWhilePAResidentConfirmed => edit({ ohioServicesWhilePAResidentConfirmed })} />
        <Choice label={`${label} employer ownership`} value={proof.employerOwnership} options={ownership} onChange={employerOwnership => edit({ employerOwnership })} />
        <CurrencyField label={`${label} Box 1 wages paid while a Pennsylvania resident (movers only)`} value={proof.paPeriodFederalWages ?? ''} onChange={value => edit({ paPeriodFederalWages: parseCurrencyInput(value) || undefined })} />
        <button type="button" onClick={() => update({ originals: d.originals.filter((_, i) => i !== index) })}>Remove {label}</button>
      </fieldset>;
    })}
    <button type="button" onClick={() => update({ originals: [...d.originals, emptyGuidedPAReciprocalOhioRefundOriginal()] })}>Add Ohio refund W-2</button>
    <Year label="Ohio IT 1040 refund claim tax year" value={d.ohioRefundClaim.sourceTaxYear} onChange={sourceTaxYear => claim({ sourceTaxYear })} />
    <TextFact label="Ohio IT 1040 refund claim reference" value={d.ohioRefundClaim.sourceReference} onChange={sourceReference => claim({ sourceReference })} />
    <Choice label="Ohio refund claim form" value={d.ohioRefundClaim.form} options={[['', 'Confirm from actual records'], ['IT 1040', 'Ohio IT 1040']] as const} onChange={form => claim({ form })} />
    <Choice label="Ohio refund claim residency" value={d.ohioRefundClaim.ohioResidency} options={[['', 'Confirm from actual records'], ['nonresident', 'Nonresident'], ['part_year_resident', 'Part-year resident'], ['full_year_resident', 'Full-year resident']] as const} onChange={ohioResidency => claim({ ohioResidency })} />
    <Choice label="Ohio refund claim status" value={d.ohioRefundClaim.status} options={[['', 'Confirm from actual records'], ['will_file', 'Will file'], ['filed', 'Filed']] as const} onChange={status => claim({ status })} />
    <TextFact label="Ohio refund claim filed date" type="date" value={d.ohioRefundClaim.filedOn} onChange={filedOn => claim({ filedOn })} />
    <BooleanFact label="Ohio refund claim has no other Ohio income" value={d.ohioRefundClaim.noOtherOhioIncomeConfirmed} onChange={noOtherOhioIncomeConfirmed => claim({ noOtherOhioIncomeConfirmed })} />
    <CurrencyField label="Ohio Schedule of Adjustments line 14 deduction" value={d.ohioRefundClaim.reciprocityWagesDeducted} onChange={value => claim({ reciprocityWagesDeducted: parseCurrencyInput(value) })} />
    <CurrencyField label="Ohio refund requested" value={d.ohioRefundClaim.refundRequested} onChange={value => claim({ refundRequested: parseCurrencyInput(value) })} />
    <button type="button" onClick={() => {
      try {
        if (!originalInput) throw new Error('Complete the current W-2s before confirming the Ohio refund records.');
        onChange(confirmGuidedPAReciprocalOhioRefundSources(originalInput, d, ordinaryFacts));
        setMessage({ kind: 'success', text: 'Ohio refund records confirmed.' });
      } catch (error) { setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'Complete the Ohio refund records.' }); }
    }}>Confirm Ohio refund records</button>
    <p role="status">{status}</p>
    <button type="button" onClick={() => { setMessage(null); onChange(undefined); }}>Remove Ohio withholding refund records</button>
  </fieldset>;
}
