/** Spec: state/pa-ordinary-return.yaml. Expected amounts were hand-derived before product output. */
import { afterEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { W2Schema } from '@/models/inputs.js';
import { paMoverNonresidentFixture, paResidentBaseFixture, rebindPAMover } from '../../fixtures/pa-ordinary-movers-nonresidents.js';

afterEach(() => vi.useRealTimers());

type Fixture = ReturnType<typeof paMoverNonresidentFixture>;
type Box12 = 'box12CodeD' | 'box12CodeE' | 'box12CodeG' | 'box12CodeH' | 'box12CodeAA' | 'box12CodeBB' | 'box12CodeDD' | 'box12CodeW';

function compose(f: Fixture) {
  const year = f.input.taxpayer.taxYear;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(year + 1, 0, 2, 12));
  if (year === 2025) return calculatePAOrdinaryReturn(f.input, f.facts, f.sources);
  const draft = calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources);
  expect(draft.readiness.filingEligible).toBe(false);
  return draft.pa;
}

/** Sets one W-2's federal, Medicare and PA boxes and the payroll ledger that pays the PA compensation. */
function withBoxes(f: Fixture, w: { box1: string; box5: string; box16: string; withheld: string; code: Box12; amount: string }) {
  const w2 = f.input.w2s[0];
  Object.assign(w2, { wages: w.box1, medicareWages: w.box5, socialSecurityWages: w.box5, stateWages: w.box16, stateTaxWithheld: w.withheld, [w.code]: w.amount });
  const [payroll] = f.input.paResidencySources.wages[0].payroll;
  Object.assign(payroll, { grossCompensation: w.box5, paServicesCompensation: w.box5, outsidePAServicesCompensation: '0' });
  rebindPAMover(f);
  // Box 1 above $70,000 proves 2026 EIC phase-out for the resident's interest method without a child inventory.
  if (f.input.form1099Int.length) delete f.sources.eitcChildInventory;
  return f;
}

// PA-40 IN 2025 page 12: "The contributions you make to your employer's sponsored retirement plan are PA-taxable
// compensation, even if your contributions are not taxable for federal purposes."
const shapes = {
  // Full-year Harrisburg resident: $77,000.00 Box 1 + $3,000.00 deferral = $80,000.00 Boxes 5 and 16; $120 interest;
  // 80,120 x 3.07% = 2,459.684 -> 2,460; withheld $2,460.00.
  resident: { make: (y: 2025 | 2026) => paResidentBaseFixture(y), box1: '77000.00', box5: '80000.00', withheld: '2460.00', amount: '3000.00', comp: '80000', tax: '2460' },
  // PA-to-NC mover on June 15: $29,500.00 Box 1 + $2,000.00 = $31,500.00 PA wages; 31,500 x 3.07% = 967.05 -> 967.
  outbound: { make: (y: 2025 | 2026) => paMoverNonresidentFixture('outbound', y), box1: '29500.00', box5: '31500.00', withheld: '967.05', amount: '2000.00', comp: '31500', tax: '967' },
  // Delaware commuter: $42,000.00 Box 1 + $3,000.00 = $45,000.00 PA wages; 45,000 x 3.07% = 1,381.50 -> 1,382.
  'nonresident-de': { make: (y: 2025 | 2026) => paMoverNonresidentFixture('nonresident-de', y), box1: '42000.00', box5: '45000.00', withheld: '1381.50', amount: '3000.00', comp: '45000', tax: '1382' },
} as const;

it.each((Object.keys(shapes) as Array<keyof typeof shapes>).flatMap(shape =>
  (['box12CodeD', 'box12CodeE', 'box12CodeG'] as const).flatMap(code => [[shape, code, 2025], [shape, code, 2026]] as const)))(
  'PA ordinary %s return counts a Box 12 %s elective deferral as compensation for %s', (shape, code, year) => {
    const s = shapes[shape];
    const pa = compose(withBoxes(s.make(year), { box1: s.box1, box5: s.box5, box16: s.box5, withheld: s.withheld, code, amount: s.amount }));
    expect([pa.pa40.compensation, pa.pa40.taxLiability, pa.pa40.stateWithholding, pa.pa40.taxDue, pa.pa40.netOverpayment].map(v => v.toFixed()))
      .toEqual([s.comp, s.tax, s.tax, '0', '0']);
  });

// Roth deferrals (codes AA and BB) and section 501(c)(18)(D) deferrals (code H) are already inside Box 1, so
// Box 1 = Box 5 = Box 16 and nothing is added: 80,120 x 3.07% -> 2,460.
it.each((['box12CodeAA', 'box12CodeBB', 'box12CodeH'] as const).flatMap(code => [[code, 2025], [code, 2026]] as const))(
  'PA ordinary admits Box 12 %s already reflected in Box 1 without an adjustment for %s', (code, year) => {
    const pa = compose(withBoxes(paResidentBaseFixture(year), { box1: '80000.00', box5: '80000.00', box16: '80000.00', withheld: '2460.00', code, amount: '3000.00' }));
    expect([pa.pa40.compensation, pa.pa40.taxLiability].map(v => v.toFixed())).toEqual(['80000', '2460']);
  });

it('PA ordinary holds a code H deferral treated as if it were outside Box 1', () => {
  expect(() => compose(withBoxes(paResidentBaseFixture(2025), { box1: '77000.00', box5: '80000.00', box16: '80000.00', withheld: '2460.00', code: 'box12CodeH', amount: '3000.00' })))
    .toThrow(/actual payroll ledger does not reconcile current original W2 compensation|PA payroll and original reported compensation differ/);
});

it.each([
  ['a code W health savings account contribution', { box1: '80000.00', box5: '80000.00', box16: '80000.00', code: 'box12CodeW', amount: '1000.00' }, /code W health savings account contributions require their PA HSA contribution source method/],
  ['a code D deferral that does not explain Box 5', { box1: '77000.00', box5: '80000.00', box16: '80000.00', code: 'box12CodeD', amount: '2500.00' }, /Box 5 Medicare wages equal to Box 1 plus the Box 12 deferrals/],
  ['a Box 16 below Box 1 plus the code D deferral', { box1: '77000.00', box5: '80000.00', box16: '79000.00', code: 'box12CodeD', amount: '3000.00' }, /PA payroll and original reported compensation differ/],
] as const)('PA ordinary holds %s', (_name, w, message) => {
  for (const year of [2025, 2026] as const) {
    expect(() => compose(withBoxes(paResidentBaseFixture(year), { ...w, withheld: '2460.00' }))).toThrow(message);
  }
});

// Code DD is the cost of employer-sponsored health coverage, reported for information only and "not taxable" (2026
// General Instructions for Forms W-2 and W-3, box 12 code DD). It is never PA compensation: 72 P.S. 7301(d)(vi), quoted
// in the PA PIT Guide Gross Compensation chapter, says compensation "shall not mean or include ... payments made by
// employers ... including payments made pursuant to a cafeteria plan qualifying under section 125 ... for employee
// benefit programs covering hospitalization, sickness, disability or death". DD is outside Boxes 1, 5 and 16, so PA
// compensation, tax and the payroll reconciliation are exactly what they are without it: 80,120 x 3.07% -> 2,460.
it.each([2025, 2026] as const)('PA ordinary carries a code DD health coverage amount without changing PA compensation for %s', year => {
  const baseline = compose(withBoxes(paResidentBaseFixture(year), { box1: '80000.00', box5: '80000.00', box16: '80000.00', withheld: '2460.00', code: 'box12CodeAA', amount: '0' }));
  const pa = compose(withBoxes(paResidentBaseFixture(year), { box1: '80000.00', box5: '80000.00', box16: '80000.00', withheld: '2460.00', code: 'box12CodeDD', amount: '9123.45' }));
  expect([pa.pa40.compensation, pa.pa40.taxLiability, pa.pa40.stateWithholding].map(v => v.toFixed())).toEqual(['80000', '2460', '2460']);
  expect(pa.pa40.compensation.toFixed()).toBe(baseline.pa40.compensation.toFixed());
  expect(W2Schema.shape.box12CodeDD.parse('9123.45')).toBe('9123.45');
});
