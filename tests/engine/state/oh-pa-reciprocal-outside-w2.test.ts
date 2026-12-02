/** Spec: spec/state/oh-pa-reciprocal-outside-w2.yaml. A full-year PA resident with an Ohio W-2 (reciprocity compensation)
 * and a second W-2 for work done entirely in Pennsylvania. Fictional people and employers; amounts derived by hand first. */
import Decimal from 'decimal.js';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import type { TaxYearInput, W2 } from '@/models/inputs.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import { reciprocalWithPennsylvaniaW2 } from '../../fixtures/oh-pa-reciprocal-other-income.js';
import { paResidentOhioCommuter2026 } from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2026, 3, 1, 12)));
afterEach(() => vi.useRealTimers());

const ohio2025 = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });

const withPennsylvaniaW2 = reciprocalWithPennsylvaniaW2;

it('OH 2025 PA reciprocal claim with a second W-2 for Pennsylvania work keeps it in Ohio AGI and the IT NRC credits it (tax 0)', () => {
  // Federal AGI round(68,000.25) = 68,000; line 14 round(60,000.25) = 60,000; Ohio AGI 8,000; exemption 2,400; taxable 5,600,
  // below 26,050 -> tax 0; withholding round(2,000.60) = 2,001; refund 2,001.
  const r = ohio2025(withPennsylvaniaW2('8000.00', '245.60').input);
  expect([r.it1040.line1_federalAgi, r.scheduleOfAdjustments.line14_reciprocityWages, r.it1040.line3_ohioAgi, r.it1040.line4_exemptions,
    r.it1040.line8c_totalTax, r.it1040.line14_ohioWithholding, r.it1040.line26_refund].map(value => value.toFixed()))
    .toEqual(['68000', '60000', '8000', '2400', '0', '2001', '2001']);
});

it('OH 2025 PA reciprocal claim with a 45,000 Pennsylvania W-2 has tax 804 and an IT NRC credit of 804', () => {
  // Federal AGI round(105,000.25) = 105,000; line 14 60,000; Ohio AGI 45,000; MAGI 45,000 -> exemption 2,150; taxable 42,850;
  // tax 342 + 0.0275 x (42,850 - 26,050) = 342 + 462 = 804; no exemption credit (42,850 >= 30,000). IT NRC: line 14
  // compensation stays out of column B (booklet p.35) and PA wages are not Ohio-sourced for a nonresident, so Ohio-sourced
  // income is 0 and the ratio is 1.0000; credit 804; total Ohio tax 0; refund 2,001.
  const r = ohio2025(withPennsylvaniaW2('45000.00', '1381.50').input);
  expect([r.it1040.line1_federalAgi, r.scheduleOfAdjustments.line14_reciprocityWages, r.it1040.line3_ohioAgi, r.it1040.line4_exemptions,
    r.it1040.line8c_totalTax, r.it1040.line13_totalLiability, r.it1040.line14_ohioWithholding, r.it1040.line26_refund].map(value => value.toFixed()))
    .toEqual(['105000', '60000', '45000', '2150', '804', '0', '2001', '2001']);
  expect([r.nonresidentCreditResult?.line19.toFixed(4), r.nonresidentCreditResult?.line20.toFixed()]).toEqual(['1.0000', '804']);
});

it('OH 2025 PA reciprocal claim holds an unlisted outside W-2, a missing confirmation, and a work state that is not the printed row', () => {
  expect(() => ohio2025(withPennsylvaniaW2('8000.00', '245.60', { list: false }).input))
    .toThrow('a W2 with no Ohio row (pay for work outside Ohio) must be listed with its work state');
  expect(() => ohio2025(withPennsylvaniaW2('8000.00', '245.60', { confirm: false }).input)).toThrow('complete actual owner facts are required');
  expect(() => ohio2025(withPennsylvaniaW2('8000.00', '245.60', { workState: 'NJ' }).input))
    .toThrow('a W2 for work outside Ohio needs exactly one printed state row, for its work state, and no local rows');
});

type Packet2026 = { input: TaxYearInput; sources: Record<string, unknown> & { employmentOriginals: Array<Record<string, unknown>> } };
// The 2026 documents are dated through 2026-12-31; observe them after the year, as the bank-interest drafts do.
const draft = (p: Packet2026) => { vi.setSystemTime(new Date(2027, 3, 16, 12)); return calculateOhio2026ReturnDraftFromSources({ taxInput: p.input, sources: p.sources }); };

/** The 2026 PA reciprocal commuter (Ohio W-2 75,000, OH withheld 1,000) plus a W-2 for work done in Pennsylvania. */
function withPennsylvaniaW2In2026(wages: string, paWithheld: string, { serviceState = 'PA', rowState = 'PA' } = {}) {
  const packet = paResidentOhioCommuter2026().ohio as unknown as Packet2026;
  const first = packet.input.w2s[0];
  const firstEmployment = packet.sources.employmentOriginals[0];
  if (!first?.stateLocalSources || !firstEmployment) throw new Error('Fictional 2026 W-2 required');
  const { stateLocalSources: rows, ...record } = structuredClone(first);
  const second: W2 = { ...record, employer: { name: 'Fictional Keystone Only Corporation', ein: '90-7000623' }, wages, federalWithheld: '0',
    socialSecurityWages: wages, socialSecurityWithheld: '0', medicareWages: wages, medicareWithheld: '0', state: rowState, stateWages: wages, stateTaxWithheld: paWithheld };
  second.stateLocalSources = { ...rows, sourceReference: 'FICTIONAL-2026-PA-ONLY-W2', originalW2: structuredClone(second), stateReporting: 'single',
    stateRows: [{ printedRow: 1, sourceReference: 'FICTIONAL-2026-PA-ONLY-ROW', state: rowState as 'PA', employerStateIDStatus: 'reported', employerStateID: 'FICTIONAL-PA-623', wages, withheld: paWithheld }] };
  packet.input.w2s.push(second);
  packet.sources.employmentOriginals.push({ ...structuredClone(firstEmployment), w2Index: 1, sourceReference: 'FICTIONAL-2026-PA-EMPLOYER',
    employerTin: second.employer.ein, employerName: second.employer.name,
    serviceRows: [{ sourceId: 'FICTIONAL-2026-PA-PAYROLL', sourceReference: 'FICTIONAL-2026-PA-PAYROLL-ORIGINAL', from: '2026-01-01', to: '2026-12-31',
      paymentDate: '2026-12-31', serviceState, wages }] });
  const owner = packet.input.ohioResidency?.owners[0];
  if (!owner?.amounts) throw new Error('Fictional owner categories required');
  owner.amounts.wages.federalAmount = new Decimal('75000').plus(wages).toFixed();
  rebindOhio2026Ordinary(packet as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
  return packet;
}

it('OH 2026 PA reciprocal with a 49,000 Pennsylvania W-2 has tax 904 before the IT NRC, which credits all of it', () => {
  // Federal AGI 124,000; line 14 75,000 (Ohio W-2 only); Ohio AGI 49,000; MAGI 49,000 -> exemption 2,150; taxable 46,850;
  // tax 332 + 0.0275 x (46,850 - 26,050) = 332 + 572 = 904; no exemption credit (46,850 >= 30,000); IT NRC: line 14 pay is
  // not column B and PA work is not Ohio-sourced, ratio 1.0000, credit 904; Ohio tax 0; withholding 1,000; refund 1,000.
  const result = draft(withPennsylvaniaW2In2026('49000', '1504.30'));
  expect([result.federalAgi, result.reciprocalWageExclusion, result.ohioAgi, result.exemptions, result.taxBeforeCredits, result.personalExemptionCredit,
    result.nonresidentCredit, result.incomeTax, result.withholding, result.refund].map(value => value?.toFixed()))
    .toEqual(['124000', '75000', '49000', '2150', '904', '0', '904', '0', '1000', '1000']);
  expect(result.nonresidentRatio.toFixed(4)).toBe('1.0000');
  expect(result).toMatchObject({ ruleVersion: 'oh-2026-pa-reciprocal-employee-draft-v1', filingQualified: false });
});

it('OH 2026 PA reciprocal holds a second W-2 with an Ohio row and an outside W-2 whose service rows include Ohio work', () => {
  expect(() => draft(withPennsylvaniaW2In2026('49000', '0', { rowState: 'OH', serviceState: 'OH' })))
    .toThrow('a second W-2 with an Ohio row (another Ohio employer) needs the multi-employer 2026 reciprocal payroll originals');
  expect(() => draft(withPennsylvaniaW2In2026('49000', '1504.30', { serviceState: 'OH' })))
    .toThrow('a W-2 for work outside Ohio needs exactly one printed state row, for its work state, no local rows, and dated service rows all in that state');
});
