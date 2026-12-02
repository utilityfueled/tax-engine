/** Spec: state/pa-ordinary-return.yaml (part-year-outside-period-account). Expected amounts were hand-derived first. */
import Decimal from 'decimal.js';
import { afterEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { paMoverNonresidentFixture, paResidentBaseFixture, rebindPAMover, withSecondW2 } from '../../fixtures/pa-ordinary-movers-nonresidents.js';

afterEach(() => vi.useRealTimers());

type Fixture = ReturnType<typeof paMoverNonresidentFixture>;

function compose(f: Fixture) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 2, 12));
  return calculatePAOrdinaryReturn(f.input, f.facts, f.sources);
}

/** The settled other-state account: tax paid and withholding recorded for the whole year. */
function withAccount(f: Fixture, state: string, taxPaid: string, withheld: string) {
  f.sources.otherStateTaxes.status = 'actual_payments';
  Object.assign(f.sources.otherStateTaxes.jurisdictions[0], { state, taxPaid, incomeTaxWithheld: withheld });
  return f;
}

const movers = {
  // Codex's PR #14 figures. NY job paid $15,000.00 for January 1 to July 11, ended before the July 15 move,
  // $650.00 NY withheld; PA job from July 21 paid $24,000.00 with $736.80 PA withheld. PA receives neither the
  // $15,000 nor the $650: 1a 24,000; 24,000 x 3.07% = 736.80 -> 737; line 13 737; line 22 0.
  inbound: {
    make: () => withSecondW2(paMoverNonresidentFixture('inbound'), { wages: '15000.00', state: 'NY', stateWages: '15000.00', withheld: '650.00',
      payroll: { paidOn: '2025-07-11', serviceFrom: '2025-01-01', serviceThrough: '2025-07-11', pa: '0', outside: '15000.00' } }),
    state: 'NY', withheld: '650.00', comp: '24000', tax: '737',
  },
  // Mirror: PA job through June 13 paid $31,500.00 with $967.05 PA withheld; moved to North Carolina June 15; NC job
  // from June 23 paid $20,000.00 with $800.00 NC withheld. 31,500 x 3.07% = 967.05 -> 967; line 13 967; line 22 0.
  outbound: {
    make: () => withSecondW2(paMoverNonresidentFixture('outbound'), { wages: '20000.00', state: 'NC', stateWages: '20000.00', withheld: '800.00',
      payroll: { paidOn: '2025-12-31', serviceFrom: '2025-06-23', serviceThrough: '2025-12-31', pa: '0', outside: '20000.00' } }),
    state: 'NC', withheld: '800.00', comp: '31500', tax: '967',
  },
} as const;

it.each(Object.keys(movers) as Array<keyof typeof movers>)(
  'PA ordinary %s mover carries the other-state account for wages outside the PA residency period with no credit', shape => {
    const m = movers[shape];
    for (const taxPaid of [m.withheld, '600.00']) {
      const r = compose(withAccount(m.make(), m.state, taxPaid, m.withheld));
      expect([r.pa40.compensation, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit, r.pa40.taxDue, r.pa40.netOverpayment]
        .map(v => v.toFixed())).toEqual([m.comp, m.tax, m.tax, '0', '0', '0']);
      expect(r.residentCreditSources).toBeUndefined();
      expect(r.otherStateAccountsOutsideResidency?.map(a => [a.state, a.withheld.toFixed(2), a.taxPaid.toFixed(2)]))
        .toEqual([[m.state, m.withheld, taxPaid]]);
    }
  });

const holds: Array<[string, (f: Fixture) => void, RegExp]> = [
  ['account withholding that differs from the W-2', f => withAccount(f, 'NY', '650.00', '649.00'),
    /home-state W-2 withholding must equal the actual home-state account withholding exactly/],
  // Pay for NY work received after the move straddles both periods; the residency sources already refuse it.
  ['a NY job paid after the move into PA', f => {
    withAccount(f, 'NY', '650.00', '650.00');
    Object.assign(f.input.paResidencySources.wages[1].payroll[0], { paidOn: '2025-07-18', serviceThrough: '2025-07-11' });
    rebindPAMover(f);
  }, /cross-period or deferred compensation requires its actual source method/],
  ['an account for a state that was never the domicile', f => {
    withAccount(f, 'NJ', '650.00', '650.00');
    Object.assign(f.input.w2s[1], { state: 'NJ' });
    rebindPAMover(f);
  }, /actual paid history requires complete original resident-credit or actual full-refund sources/],
];

it.each(holds)('PA ordinary part-year mover holds an other-state account it cannot allocate: %s', (_name, change, message) => {
  const f = movers.inbound.make();
  change(f);
  expect(() => compose(f)).toThrow(message);
});

/** Enters the same W-2 originals and payroll rows in the opposite order. */
function reversed(f: Fixture) {
  const n = f.input.w2s.length;
  f.input.w2s.reverse();
  f.input.paResidencySources.wages.reverse();
  for (const row of f.input.paResidencySources.wages) if (row.originalIndex !== null) row.originalIndex = n - 1 - row.originalIndex;
  return rebindPAMover(f);
}

const lines = (f: Fixture) => {
  const r = compose(f);
  return [r.pa40.compensation, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit, r.pa40.taxDue, r.pa40.netOverpayment]
    .map(v => v.toFixed()).concat((r.otherStateAccountsOutsideResidency ?? []).map(a => `${a.state}:${a.withheld.toFixed(2)}`));
};

// Entry order never changes the engine (PR #14 review, class 1). Hand-derived lines for each shape:
// inbound NY job 24000/737/737; outbound NC job 31500/967/967; resident two PA W-2s with a 3,000 code D deferral on the
// second (50,000 + 10,000 + 3,000 = 63,000; with $120 interest 63,120 x 3.07% = 1,937.784 -> 1,938; withheld 1,539 + 399
// = 1,938); DE commuter two PA worksites 45,000 + 8,000 = 53,000 -> 1,627.10 -> 1,627.
const orderShapes: Array<[string, () => Fixture, string[]]> = [
  ['inbound mover with the NY job and its account', () => withAccount(movers.inbound.make(), 'NY', '650.00', '650.00'), ['24000', '737', '737', '0', '0', '0', 'NY:650.00']],
  ['outbound mover with the NC job and its account', () => withAccount(movers.outbound.make(), 'NC', '800.00', '800.00'), ['31500', '967', '967', '0', '0', '0', 'NC:800.00']],
  ['full-year resident with a 401(k) deferral on the second W-2', () => {
    const f = withSecondW2(paResidentBaseFixture(), { wages: '10000.00', state: 'PA', stateWages: '13000.00', withheld: '399.00',
      payroll: { paidOn: '2025-12-31', serviceFrom: '2025-01-01', serviceThrough: '2025-12-31', pa: '13000.00', outside: '0' } });
    Object.assign(f.input.w2s[1], { box12CodeD: '3000.00', medicareWages: '13000.00', socialSecurityWages: '13000.00' });
    Object.assign(f.input.paResidencySources.wages[1].payroll[0], { grossCompensation: '13000.00' });
    return rebindPAMover(f);
  }, ['63000', '1938', '1938', '0', '0', '0']],
  ['DE commuter with two PA worksites', () => withSecondW2(paMoverNonresidentFixture('nonresident-de'), { wages: '8000.00', state: 'PA', stateWages: '8000.00', withheld: '245.60',
    payroll: { paidOn: '2025-12-31', serviceFrom: '2025-01-01', serviceThrough: '2025-12-31', pa: '8000.00', outside: '0' } }), ['53000', '1627', '1627', '0', '0', '0']],
];

it.each(orderShapes)('PA ordinary %s gives the same return whichever W-2 is entered first', (_name, make, want) => {
  expect(lines(make())).toEqual(want);
  expect(lines(reversed(make()))).toEqual(want);
});

// The 2026 state-only draft carries the same account (still non-filing): same hand-derived lines as 2025.
it.each([
  ['inbound', 'NY', '650.00', { paidOn: '2026-07-11', serviceFrom: '2026-01-01', serviceThrough: '2026-07-11' }, '15000.00', ['24000', '737', '737', '0']],
  ['outbound', 'NC', '800.00', { paidOn: '2026-12-31', serviceFrom: '2026-06-23', serviceThrough: '2026-12-31' }, '20000.00', ['31500', '967', '967', '0']],
] as const)('PA 2026 draft %s mover carries the %s account for wages outside the PA residency period with no credit', (shape, state, withheld, dates, wages, want) => {
  const f = withAccount(withSecondW2(paMoverNonresidentFixture(shape, 2026), { wages, state, stateWages: wages, withheld,
    payroll: { ...dates, pa: '0', outside: wages } }), state, withheld, withheld);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 2, 12));
  const draft = calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources);
  expect(draft.readiness.filingEligible).toBe(false);
  const r = draft.pa;
  expect([r.pa40.compensation, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit].map(v => v.toFixed())).toEqual(want);
  expect(r.otherStateAccountsOutsideResidency?.map(a => [a.state, a.withheld.toFixed(2)])).toEqual([[state, withheld]]);
});

// Same class for a full-year nonresident: a NY commuter (PA W-2 $52,000.00, $1,596.40 PA withheld) also worked a New
// Jersey job, $10,000.00 for NJ services only, $300.00 NJ withheld; NJ account 300 withheld and 300 paid; NY tax paid
// $2,510. PA taxes none of the NJ wages and credits no nonresident: 1a 52,000; 52,000 x 3.07% = 1,596.40 -> 1,596.
function commuterWithNJJob(paServices = '0') {
  const f = withSecondW2(paMoverNonresidentFixture('nonresident-ny'), { wages: '10000.00', state: 'NJ', stateWages: '10000.00', withheld: '300.00',
    payroll: { paidOn: '2025-12-31', serviceFrom: '2025-01-01', serviceThrough: '2025-12-31', pa: paServices, outside: new Decimal('10000.00').minus(paServices).toFixed(2) } });
  withAccount(f, 'NY', '2510.00', '0');
  f.sources.otherStateTaxes.jurisdictions.push({ ...structuredClone(f.sources.otherStateTaxes.jurisdictions[0]), state: 'NJ', taxPaid: '300.00', incomeTaxWithheld: '300.00' });
  return f;
}

it('PA ordinary nonresident carries a third-state account for wages with no PA services with no credit', () => {
  const r = compose(commuterWithNJJob());
  expect([r.pa40.compensation, r.pa40.taxLiability, r.pa40.stateWithholding, r.pa40.residentCredit].map(v => v.toFixed())).toEqual(['52000', '1596', '1596', '0']);
  expect(r.otherStateAccountsOutsideResidency?.map(a => [a.state, a.withheld.toFixed(2), a.taxPaid.toFixed(2)])).toEqual([['NJ', '300.00', '300.00']]);
});

it('PA ordinary nonresident holds a third-state account when that job included PA services', () => {
  expect(() => compose(commuterWithNJJob('2000.00'))).toThrow(/a full-year nonresident payment history outside the domicile state requires its separate source method/);
});
