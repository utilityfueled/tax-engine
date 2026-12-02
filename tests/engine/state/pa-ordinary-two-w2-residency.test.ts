/** Spec: state/pa-ordinary-return.yaml. Expected amounts were hand-derived before product output. */
import { afterEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { calculatePARetirementSources } from '@/engine/state/pa-retirement-sources.js';
import { guidedPARetirementSourceFixture } from '../../fixtures/guided-pa-bridge-complete.js';
import { pa2026OrdinaryBusinessDraftFixture } from '../../fixtures/pa-2026-ordinary-business-draft.js';
import { paMoverNonresidentFixture, paResidentBaseFixture, rebindPAMover, withSecondW2 } from '../../fixtures/pa-ordinary-movers-nonresidents.js';

afterEach(() => vi.useRealTimers());

type Fixture = ReturnType<typeof paMoverNonresidentFixture>;

function compose(f: Fixture) {
  const year = f.input.taxpayer.taxYear;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(year + 1, 0, 2, 12));
  if (year === 2025) return calculatePAOrdinaryReturn(f.input, f.facts, f.sources);
  const draft = calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources);
  expect(draft.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false });
  expect(draft.readiness.blockers).toContain('final-2026-forms-unqualified');
  return draft.pa;
}

const cases = {
  // $50,000 + $30,000 PA wages and $120 interest: 80,120 x 3.07% = 2,459.684 -> 2,460; $1,539 + $921 withheld = 2,460.
  'full-year resident with two PA employers': {
    make: (y: 2025 | 2026) => {
      const f = withSecondW2(paResidentBaseFixture(y), { wages: '30000.00', state: 'PA', stateWages: '30000.00', withheld: '921.00',
        payroll: { paidOn: `${y}-05-31`, serviceFrom: `${y}-03-01`, serviceThrough: `${y}-05-31`, pa: '30000.00', outside: '0' } });
      // The 2026 bank-interest draft uses the high-wage single method, where $80,000 of wages proves EIC phase-out for every child count without a child inventory.
      delete f.sources.eitcChildInventory;
      return f;
    },
    status: 'resident', compensation: '80000', interest: '120', tax: '2460', withheld: '2460',
  },
  // The $15,000 New York job before the July 15 move is nonresident-period, non-PA compensation: line 1a stays $24,000; 24,000 x 3.07% = 736.80 -> 737.
  'inbound mover with a pre-move New York employer': {
    make: (y: 2025 | 2026) => withSecondW2(paMoverNonresidentFixture('inbound', y), { wages: '15000.00', state: 'NY', stateWages: '15000.00', withheld: '0',
      payroll: { paidOn: `${y}-06-30`, serviceFrom: `${y}-01-01`, serviceThrough: `${y}-06-30`, pa: '0', outside: '15000.00' } }),
    status: 'part_year', compensation: '24000', interest: '0', tax: '737', withheld: '737',
  },
  // Delaware commuter with a second PA worksite: 45,000 + 8,000 = 53,000 x 3.07% = 1,627.10 -> 1,627; $1,381.50 + $245.60 = 1,627.10 -> 1,627.
  'nonresident commuter with two PA employers': {
    make: (y: 2025 | 2026) => withSecondW2(paMoverNonresidentFixture('nonresident-de', y), { wages: '8000.00', state: 'PA', stateWages: '8000.00', withheld: '245.60',
      payroll: { paidOn: `${y}-08-31`, serviceFrom: `${y}-06-01`, serviceThrough: `${y}-08-31`, pa: '8000.00', outside: '0' } }),
    status: 'nonresident', compensation: '53000', interest: '0', tax: '1627', withheld: '1627',
  },
} as const;

it.each(Object.keys(cases).flatMap(name => [[name, 2025], [name, 2026]] as const))('PA ordinary two W-2 %s composes the hand-derived PA-40 for %s', (name, year) => {
  const c = cases[name as keyof typeof cases];
  const pa = compose(c.make(year));
  expect(pa.residencyStatus).toBe(c.status);
  const p = pa.pa40;
  expect([p.compensation, p.netCompensation].map(v => v.toFixed())).toEqual([c.compensation, c.compensation]);
  expect(p.interest.toFixed()).toBe(c.interest);
  expect([p.taxLiability, p.stateWithholding, p.totalPaymentsAndCredits].map(v => v.toFixed())).toEqual([c.tax, c.withheld, c.withheld]);
  expect([p.taxDue, p.netOverpayment, p.residentCredit].map(v => v.toFixed())).toEqual(['0', '0', '0']);
});

it.each([
  ['a second W-2 whose PA Box 16 differs from its payroll', 'nonresident-de', { wages: '8000.00', stateWages: '9000.00', paidOn: '08-31', from: '06-01', through: '08-31' }, /original reported compensation differ/],
  ['a second PA employer paying before the move for later PA services', 'inbound', { wages: '2000.00', stateWages: '2000.00', paidOn: '07-01', from: '08-01', through: '08-31' }, /cross-period or deferred compensation/],
] as const)('PA ordinary two W-2 return rejects %s', (_name, shape, w, message) => {
  for (const y of [2025, 2026] as const) {
    const f = withSecondW2(paMoverNonresidentFixture(shape, y), { wages: w.wages, state: 'PA', stateWages: w.stateWages, withheld: '0',
      payroll: { paidOn: `${y}-${w.paidOn}`, serviceFrom: `${y}-${w.from}`, serviceThrough: `${y}-${w.through}`, pa: w.wages, outside: '0' } });
    expect(() => compose(f)).toThrow(message);
  }
});

// The eligible code 7 exclusion applies to everyone; part-year needs actual resident periods to date the receipt.
it('PA retirement exclusion admits an eligible code 7 pension for a nonresident and holds a part-year one without resident periods', () => {
  const f = guidedPARetirementSourceFixture();
  const r = calculatePARetirementSources(f.input, f.source, { status: 'nonresident' });
  expect([r.excludedEligibleRetirement, r.paTaxableCompensation, r.paWithholding].map(v => v.toFixed())).toEqual(['5000', '0', '500']);
  expect(() => calculatePARetirementSources(f.input, f.source, { status: 'part_year' })).toThrow(/actual part-year resident periods required/);
});

it('PA retirement exclusion holds a 2026 pension until a 2026 method is qualified', () => {
  const f = guidedPARetirementSourceFixture();
  const input = { ...f.input, taxpayer: { ...f.input.taxpayer, taxYear: 2026 } };
  expect(() => calculatePARetirementSources(input, { ...f.source, sourceTaxYear: 2026 }, { status: 'resident' })).toThrow(/complete actual2025 source confirmations required/);
});

it.each((['inbound', 'nonresident-ny'] as const).flatMap(shape => [['Schedule C business', shape], ['code 7 pension', shape]] as const))(
  'PA 2026 draft holds a %s for the %s shape', (kind, shape) => {
    const f = paMoverNonresidentFixture(shape, 2026);
    if (kind === 'Schedule C business') {
      // The complete 2026 resident Schedule C originals are admitted for a full-year resident only.
      const b = pa2026OrdinaryBusinessDraftFixture();
      const t = f.input.taxpayer.primary;
      f.input.form1099Nec = b.input.form1099Nec;
      f.input.scheduleC = b.input.scheduleC;
      f.input.paResidencySources.businesses = [{ ...b.business, owner: { ...b.business.owner, originalTaxpayer: { firstName: t.firstName, lastName: t.lastName, ssn: t.ssn } } }];
    } else {
      const r = guidedPARetirementSourceFixture();
      f.input.form1099R = r.input.form1099R;
      f.input.paResidencySources.retirementSources = r.source;
    }
    rebindPAMover(f);
    expect(() => compose(f)).toThrow(kind === 'Schedule C business' ? /Schedule C requires a full-year Pennsylvania resident/ : /complete actual2025 source confirmations required/);
  });

// PA-40 IN 2025 page 12: employee contributions to an employer plan are PA compensation even when excluded from
// federal wages. $77,000.00 Box 1 + $3,000.00 code D = $80,000.00 Boxes 5 and 16; with $120 interest
// 80,120 x 3.07% = 2,459.684 -> 2,460, matched by $2,460.00 withheld.
function withDeferral(f: Fixture, box1: string, codeD: string) {
  Object.assign(f.input.w2s[0], { wages: box1, box12CodeD: codeD, medicareWages: '80000.00', socialSecurityWages: '80000.00',
    stateWages: '80000.00', stateTaxWithheld: '2460.00' });
  Object.assign(f.input.paResidencySources.wages[0].payroll[0], { grossCompensation: '80000.00', paServicesCompensation: '80000.00', outsidePAServicesCompensation: '0' });
  rebindPAMover(f);
  // The 2026 bank-interest draft uses the high-wage single method; $77,000 of Box 1 wages proves EIC phase-out.
  delete f.sources.eitcChildInventory;
  return f;
}

it.each([2025, 2026] as const)('PA ordinary counts a 401k elective deferral as compensation for %s', year => {
  const p = compose(withDeferral(paResidentBaseFixture(year), '77000.00', '3000.00')).pa40;
  expect([p.compensation, p.interest, p.taxLiability, p.stateWithholding, p.taxDue, p.netOverpayment].map(v => v.toFixed()))
    .toEqual(['80000', '120', '2460', '2460', '0', '0']);
});

it('PA ordinary rejects deferrals that do not explain the Box 1 to Box 5 difference', () => {
  const f = withDeferral(paResidentBaseFixture(2025), '77000.00', '2500.00');
  expect(() => compose(f)).toThrow(/Box 5 Medicare wages equal to Box 1 plus the Box 12 deferrals/);
});
