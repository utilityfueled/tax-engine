/** Spec: spec/state/oh-employee-entity.yaml. Cross-state lane leads 1-5, reproduced before the change. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import { ohio2026PaReciprocalFixture } from '../../fixtures/oh-2026-pa-reciprocal-return.js';
import { addPennsylvaniaRowToOhio2026Reciprocal } from '../../fixtures/pa-oh-reciprocal-pairs.js';
import { mover2026Into, ohio2026MoverFixture, resident2026TwoEmployers, type Ohio2026MoverShape } from '../../fixtures/oh-2026-mover-draft.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 3, 16, 12)));
afterEach(() => vi.useRealTimers());

type Entity = { entityType: 'c_corporation' | 'pass_through_entity' | 'government' | 'tax_exempt_organization'; notPEOConfirmed?: true;
  employeeOwnership?: 'not_owner' | 'owner_below_20_percent' | 'owner_20_percent_or_more' };
const money = (result: ReturnType<typeof calculateOhio2026ReturnDraftFromSources>) => [result.federalAgi, result.taxBeforeCredits, result.incomeTax, result.withholding, result.refund].map(value => value.toFixed());

const ordinaryEntities: Array<[string, Entity, RegExp | 'drafts']> = [
  ['an LLC (pass-through) non-owner employee', { entityType: 'pass_through_entity', notPEOConfirmed: true, employeeOwnership: 'not_owner' }, 'drafts'],
  ['an S corporation employee owning 10%', { entityType: 'pass_through_entity', notPEOConfirmed: true, employeeOwnership: 'owner_below_20_percent' }, 'drafts'],
  ['a government employee', { entityType: 'government', notPEOConfirmed: true, employeeOwnership: 'not_owner' }, 'drafts'],
  ['a nonprofit employee', { entityType: 'tax_exempt_organization', notPEOConfirmed: true, employeeOwnership: 'not_owner' }, 'drafts'],
  ['a 20% owner of a partnership employer', { entityType: 'pass_through_entity', notPEOConfirmed: true, employeeOwnership: 'owner_20_percent_or_more' }, /20 percent or more owner of a pass-through employer is business income under R\.C\. 5747\.01\(B\)/],
  ['a pass-through employer without the ownership answer', { entityType: 'pass_through_entity' }, /confirm the employee ownership of the employer and that the W-2 employer is not a PEO/],
];
it.each(ordinaryEntities)('OH 2026 ordinary employee method admits or holds %s', (_label, entity, expected) => {
  // Resident with two Ohio employers: AGI 50,200; exemption 2,150; 332 + 0.0275 x 22,000 = 937; withholding 950; refund 13.
  const packet = ohio2026MoverFixture(resident2026TwoEmployers);
  for (const employment of packet.sources.employmentOriginals) Object.assign(employment, entity);
  rebindOhio2026Ordinary(packet);
  const run = () => calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
  if (expected === 'drafts') expect(money(run())).toEqual(['50200', '937', '937', '950', '13']);
  else expect(run).toThrow(expected);
});

it.each([
  ['an S corporation non-owner employee', { entityType: 'pass_through_entity', notPEOConfirmed: true, employeeOwnership: 'not_owner' }, 'drafts'],
  ['a 20% owner of an S corporation employer', { entityType: 'pass_through_entity', notPEOConfirmed: true, employeeOwnership: 'owner_20_percent_or_more' }, /does not qualify for the reciprocity wage deduction and needs the pass-through owner method/],
] as Array<[string, Entity, RegExp | 'drafts']>)('OH 2026 PA reciprocal method admits or holds %s', (_label, entity, expected) => {
  // PA resident, Ohio wages 50,000 deducted on Schedule of Adjustments line 14: Ohio AGI 0, refund of the 1,000 withheld.
  const packet = ohio2026PaReciprocalFixture('1000');
  const reciprocal = packet.input.ohioResidency?.reciprocalWageSources;
  if (!reciprocal) throw new Error('Fictional reciprocal sources required');
  for (const original of [reciprocal.employerEntityOriginal, packet.sources.reciprocalWageSources.employerEntityOriginal]) {
    const { notPassThroughOrPEOConfirmed: _confirmed, ...rest } = original;
    Object.keys(original).forEach(key => delete (original as Record<string, unknown>)[key]);
    Object.assign(original, rest, entity);
  }
  for (const employment of packet.sources.employmentOriginals) Object.assign(employment, entity);
  rebindOhio2026Ordinary(packet);
  const run = () => calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
  if (expected === 'drafts') expect([run().ohioAgi.toFixed(), run().refund.toFixed()]).toEqual(['0', '1000']);
  else expect(run).toThrow(expected);
});

it('OH 2026 PA reciprocal admits a PA row of box 1 plus a 401(k) deferral', () => {
  // PA box 16 = box 1 50,000 + box 12 D 3,000 = 53,000 (PA taxes elective deferrals). Ohio still refunds the 1,000.
  const packet = ohio2026PaReciprocalFixture('1000'), w2 = packet.input.w2s[0];
  if (!w2) throw new Error('Fictional W-2 required');
  w2.box12CodeD = '3000';
  addPennsylvaniaRowToOhio2026Reciprocal(packet, '53000', '1627');
  const result = calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
  expect([result.federalAgi.toFixed(), result.ohioAgi.toFixed(), result.refund.toFixed()]).toEqual(['50000', '0', '1000']);
  const wrong = ohio2026PaReciprocalFixture('1000'), w2b = wrong.input.w2s[0];
  if (!w2b) throw new Error('Fictional W-2 required');
  w2b.box12CodeD = '3000';
  addPennsylvaniaRowToOhio2026Reciprocal(wrong, '54000', '1658');
  expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: wrong.input, sources: wrong.sources })).toThrow(/Box 1 plus the Box 12 D, E, G and S elective deferrals/);
});

// A W-2 for work outside Ohio is admitted (spec state/oh-pa-reciprocal-outside-w2.yaml); a second Ohio employer still holds.
it('OH 2026 PA reciprocal names the missing allocation for a second W-2', () => {
  const packet = ohio2026PaReciprocalFixture('1000'), w2 = packet.input.w2s[0];
  if (!w2) throw new Error('Fictional W-2 required');
  packet.input.w2s.push(structuredClone(w2));
  expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources })).toThrow(/a second W-2 with an Ohio row \(another Ohio employer\) needs the multi-employer 2026 reciprocal payroll originals/);
});

it('OH 2026 ordinary mover classifies a paycheck paid after the move by its payment date', () => {
  // Texas (no income tax) to Columbus, July 1. Payroll: Jan 1-Jun 15 paid Jun 15, 22,000; Jun 16-Jun 30 paid Jul 3, 2,400;
  // Jul 1-Dec 31, 36,600. IT NRC line 1 ("paid to you while you were an Ohio resident"): Ohio 39,000, non-Ohio 22,000.
  // AGI 61,000; exemption 2,150; tax 332 + 0.0275 x 32,800 = 1,234; ratio 22,000 / 61,000 = .36065 -> .3606;
  // credit 1,234 x .3606 = 444.98 -> 445; Ohio tax 789; withholding 800; refund 11.
  const texas: Ohio2026MoverShape = { ...mover2026Into, ohioWages: '39000',
    periods: [{ from: '2026-01-01', to: '2026-06-30', domicileState: 'TX' }, { from: '2026-07-01', to: '2026-12-31', domicileState: 'OH' }],
    rows: [{ state: 'OH', wages: '36600', withheld: '800' }],
    service: [{ from: '2026-01-01', to: '2026-06-15', serviceState: 'TX', wages: '22000' }, { from: '2026-06-16', to: '2026-06-30', serviceState: 'TX', wages: '2400' },
      { from: '2026-07-01', to: '2026-12-31', serviceState: 'OH', wages: '36600' }] };
  const packet = ohio2026MoverFixture(texas), rows = packet.sources.employmentOriginals[0]?.serviceRows;
  const late = rows?.[1];
  if (!late) throw new Error('Fictional late paycheck required');
  late.paymentDate = '2026-07-03';
  rebindOhio2026Ordinary(packet);
  const result = calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
  expect([result.federalAgi, result.taxBeforeCredits, result.nonresidentRatio.toFixed(4), result.nonresidentCredit, result.incomeTax, result.withholding, result.refund]
    .map(value => typeof value === 'string' ? value : value.toFixed())).toEqual(['61000', '1234', '0.3606', '445', '789', '800', '11']);
});
