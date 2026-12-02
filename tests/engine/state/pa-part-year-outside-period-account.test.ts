/** Spec: state/pa-ordinary-return.yaml (part-year-outside-period-account). Expected amounts were hand-derived first. */
import { afterEach, expect, it, vi } from 'vitest';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { paMoverNonresidentFixture, rebindPAMover, withSecondW2 } from '../../fixtures/pa-ordinary-movers-nonresidents.js';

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
