/** Spec: state/pa-ordinary-return.yaml. Expected amounts were hand-derived before product output. */
import { afterEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { paMoverNonresidentFixture, rebindPAMover, withHomeStatePayments, withHomeStateW2Row, type PAMoverShape } from '../../fixtures/pa-ordinary-movers-nonresidents.js';

afterEach(() => vi.useRealTimers());

function compose(f: ReturnType<typeof paMoverNonresidentFixture>) {
  const year = f.input.taxpayer.taxYear;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(year + 1, 0, 2, 12));
  if (year === 2025) return calculatePAOrdinaryReturn(f.input, f.facts, f.sources);
  const draft = calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources);
  expect(draft.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false });
  expect(draft.readiness.blockers).toContain('final-2026-forms-unqualified');
  return draft.pa;
}

const expected: Record<PAMoverShape, [string, string, string]> = {
  inbound: ['part_year', '24000', '737'],
  outbound: ['part_year', '31500', '967'],
  'nonresident-ny': ['nonresident', '52000', '1596'],
  'nonresident-de': ['nonresident', '45000', '1382'],
};

it.each((['inbound', 'outbound', 'nonresident-ny', 'nonresident-de'] as const).flatMap(shape => [[shape, 2025], [shape, 2026]] as const))(
  'PA ordinary single W-2 %s composes the hand-derived PA-40 for %s', (shape, year) => {
    const pa = compose(paMoverNonresidentFixture(shape, year));
    const [status, compensation, tax] = expected[shape];
    expect(pa.residencyStatus).toBe(status);
    expect(pa.schoolDistrictCode).toBe(shape === 'inbound' ? '22275' : '99999');
    const p = pa.pa40;
    expect([p.compensation, p.netCompensation, p.totalPATaxableIncome, p.adjustedPATaxableIncome].map(v => v.toFixed())).toEqual([compensation, compensation, compensation, compensation]);
    expect([p.taxLiability, p.stateWithholding, p.totalPaymentsAndCredits].map(v => v.toFixed())).toEqual([tax, tax, tax]);
    expect([p.interest, p.residentCredit, p.taxForgivenessCredit, p.taxDue, p.netOverpayment].map(v => v.toFixed())).toEqual(['0', '0', '0', '0', '0']);
    expect(pa.readiness.filingEligible).toBe(false);
  });

it.each([
  ['NY', 'nonresident-ny', '2510', '0'],
  ['DE', 'nonresident-de', '1620', '0'],
] as const)('PA ordinary nonresident commuter keeps actual %s home-state tax out of line 22', (_state, shape, taxPaid, withheld) => {
  for (const year of [2025, 2026] as const) {
    const f = withHomeStatePayments(paMoverNonresidentFixture(shape, year), taxPaid, withheld);
    const pa = compose(f);
    expect(pa.residencyStatus).toBe('nonresident');
    expect(pa.residentCreditSources).toBeUndefined();
    expect([pa.pa40.residentCredit, pa.pa40.taxDue, pa.pa40.netOverpayment].map(v => v.toFixed())).toEqual(['0', '0', '0']);
    expect(pa.pa40.taxLiability.toFixed()).toBe(expected[shape][2]);
    expect(pa.lines.some(line => line.line === 'nonresident-home-state-payments' && line.value.toFixed() === taxPaid)).toBe(true);
  }
});

it('PA ordinary nonresident commuter keeps matching home-state W-2 withholding out of line 22', () => {
  for (const year of [2025, 2026] as const) {
    const f = withHomeStateW2Row(withHomeStatePayments(paMoverNonresidentFixture('nonresident-de', year), '1620', '1500'), 'DE', '1500');
    const pa = compose(f);
    expect([pa.pa40.compensation, pa.pa40.taxLiability, pa.pa40.stateWithholding, pa.pa40.residentCredit].map(v => v.toFixed())).toEqual(['45000', '1382', '1382', '0']);
    const mismatch = withHomeStateW2Row(withHomeStatePayments(paMoverNonresidentFixture('nonresident-de', year), '1620', '1499'), 'DE', '1500');
    expect(() => compose(mismatch)).toThrow(/home-state W-2 withholding/);
  }
});

it.each([
  ['a non-domicile state account', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    withHomeStatePayments(f, '2510');
    f.sources.otherStateTaxes.jurisdictions.push({ ...f.sources.otherStateTaxes.jurisdictions[0], state: 'NJ', sourceReference: 'Fictional NJ account', taxPaid: '100' });
  }, /outside the domicile state/],
  ['a no-paid status carrying a positive amount', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    Object.assign(f.sources.otherStateTaxes.jurisdictions[0], { taxPaid: '2510' });
  }, /source-qualified original return|no-paid/],
  ['an actual paid status with only zero amounts', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    withHomeStatePayments(f, '0');
  }, /requires a positive actual payment/],
  ['a part-year mover with home-state tax', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    withHomeStatePayments(f, '400');
  }, /resident-credit or actual full-refund sources/],
] as const)('PA ordinary nonresident holds unsupported home-state payment history: %s', (name, change, message) => {
  const f = paMoverNonresidentFixture(name.startsWith('a part-year') ? 'inbound' : 'nonresident-ny');
  change(f);
  expect(() => compose(f)).toThrow(message);
});

it.each([
  ['an inbound mover claiming full-year residence', 'inbound', (f: ReturnType<typeof paMoverNonresidentFixture>) => { f.input.paResidencySources.residency.status = 'resident'; }, /claimed residency contradicts/],
  ['a nonresident claiming part-year residence', 'nonresident-ny', (f: ReturnType<typeof paMoverNonresidentFixture>) => { f.input.paResidencySources.residency.status = 'part_year'; }, /claimed residency contradicts/],
  ['a PA school district after moving out', 'outbound', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    Object.assign(f.input.paResidencySources.residency, { schoolDistrictCode: '22275', schoolDistrictName: 'Harrisburg City' });
  }, /school code ?99999/],
  ['183 PA days with a PA home', 'inbound', (f: ReturnType<typeof paMoverNonresidentFixture>) => { f.input.paResidencySources.residency.domicilePeriods[0].daysInPA = 18; }, /183 or more confirmed PA days requires a separate residency method/],
  ['pay received before the move for later PA services', 'inbound', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    f.input.paResidencySources.wages[0].payroll[0].paidOn = `${f.input.taxpayer.taxYear}-07-14`;
  }, /cross-period or deferred compensation/],
  ['W-2 Box 16 below the PA payroll', 'outbound', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    f.input.w2s[0].stateWages = '31000.00';
    rebindPAMover(f);
  }, /original reported compensation differ/],
] as const)('PA ordinary single W-2 mover rejects conflicting facts: %s', (_name, shape, change, message) => {
  for (const year of [2025, 2026] as const) {
    const f = paMoverNonresidentFixture(shape, year);
    change(f);
    expect(() => compose(f)).toThrow(message);
  }
});
