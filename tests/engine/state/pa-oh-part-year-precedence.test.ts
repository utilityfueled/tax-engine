/** Spec: state/pa-oh-reciprocal-pairs.yaml (part-year-precedence, mover-pay-after-move). Fictional movers; expected
 * amounts derived by hand in the spec before the engine ran. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { calculatePAOrdinaryReturn, calculatePA2026OrdinaryDraft } from '@/engine/state/pa-ordinary-return.js';
import { calculatePAReciprocalCompensation } from '@/engine/state/pa-reciprocity.js';
import { paMoverNonresidentFixture, rebindPAMover, withSecondW2 } from '../../fixtures/pa-ordinary-movers-nonresidents.js';
import { paPartYearReciprocityFixture } from '../../fixtures/pa-reciprocity.js';
import { federalOriginals, ohioToPennsylvaniaMover2025, ohioToPennsylvaniaMover2026, paMoverFromOriginals, paOhioToPennsylvaniaMover2025 } from '../../fixtures/pa-oh-reciprocal-pairs.js';

afterEach(() => vi.useRealTimers());

/** Ohio-to-PA mover on July 15: an Ohio-only W-2 for 1/1-7/11 paid 7/11 (Ohio withheld 650.00) and a PA job from 7/21. */
function ohioInbound(taxPaid: string) {
  const f = withSecondW2(paMoverNonresidentFixture('inbound'), { wages: '15000.00', state: 'OH', stateWages: '15000.00', withheld: '650.00',
    payroll: { paidOn: '2025-07-11', serviceFrom: '2025-01-01', serviceThrough: '2025-07-11', pa: '0', outside: '15000.00' } });
  const [ohioPeriod] = f.input.paResidencySources.residency.domicilePeriods;
  if (!ohioPeriod) throw new Error('Fictional domicile periods required');
  ohioPeriod.state = 'OH';
  rebindPAMover(f);
  f.sources.otherStateTaxes.status = 'actual_payments';
  Object.assign(f.sources.otherStateTaxes.jurisdictions[0], { state: 'OH', taxPaid, incomeTaxWithheld: '650.00' });
  return f;
}

describe('Both part-year methods apply: the PA lane outside-period account and the Ohio prior-home method', () => {
  it('uses the outside-period account when the Ohio W-2 has only its Ohio row, earned and paid before the move', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 0, 2, 12));
    // Hand-derived: 1a 24,000 (PA job only); 24,000 x 3.07% = 736.80 -> 737; line 13 737; line 22 0; due 0. Ohio tax kept 600.
    const r = calculatePAOrdinaryReturn(...Object.values((f => [f.input, f.facts, f.sources] as const)(ohioInbound('600.00'))) as Parameters<typeof calculatePAOrdinaryReturn>);
    expect([r.pa40.compensation, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit, r.pa40.taxDue, r.pa40.netOverpayment].map(v => v.toFixed()))
      .toEqual(['24000', '737', '737', '0', '0', '0']);
    expect(r.otherStateAccountsOutsideResidency?.map(a => [a.state, a.withheld.toFixed(2), a.taxPaid.toFixed(2)])).toEqual([['OH', '650.00', '600.00']]);
    expect(r.lines.some(line => line.line === 'part-year-home-state-payments')).toBe(false);
  });

  it('keeps the prior-home method for one W-2 that prints both OH and PA rows (job moves to PA with the home)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 2, 2, 12));
    const pa = paOhioToPennsylvaniaMover2025(federalOriginals(ohioToPennsylvaniaMover2025('workMovesToPA')), 'workMovesToPA', { refund: '0', taxPaid: '766', withheld: '700' });
    const r = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    // pair mover-2025-work-moves-to-pa: 1a 24,860, tax 763, line 13 763, line 22 0.
    expect([r.pa40.compensation, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit].map(v => v.toFixed())).toEqual(['24860', '763', '763', '0']);
    expect(r.otherStateAccountsOutsideResidency ?? []).toEqual([]);
    expect(r.lines.find(line => line.line === 'part-year-home-state-payments')?.value.toFixed()).toBe('766');
  });
});

describe('F5 PA side, run: pay for one residency period received in the other', () => {
  it('pa-reciprocity: a PA-to-Ohio mover whose last PA-period paycheck is paid three days after the move', () => {
    // Domicile PA 1/1-6/30, Ohio 7/1-12/31. Services 1/1-6/30 paid 7/3.
    const f = paPartYearReciprocityFixture(2025);
    const [first] = f.residencySources.wages[0].payroll;
    if (!first) throw new Error('Fictional payroll required');
    first.paidOn = '2025-07-03';
    expect(() => calculatePAReciprocalCompensation(f.input, f.residencySources, f.reciprocalSources)).toThrow('cross-period/deferred payroll requires its actual source method');
  });

  it('pa-residency-sources: the 2026 Ohio-to-PA mover whose Ohio-period paycheck is paid after the July 1 move', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 2, 2, 12));
    const ohio = ohioToPennsylvaniaMover2026('50000', '25000');
    const pa = paMoverFromOriginals(federalOriginals(ohio.input), '68', '50000', '25000');
    const residency = pa.input.paResidencySources as { wages: Array<{ payroll: Array<{ paidOn: string }> }> };
    const [ohioPeriodPay] = residency.wages[0]?.payroll ?? [];
    if (!ohioPeriodPay) throw new Error('Fictional payroll required');
    ohioPeriodPay.paidOn = '2026-07-03';
    expect(() => calculatePA2026OrdinaryDraft(pa.input, pa.facts, pa.sources)).toThrow(/cross-period/);
  });
});
