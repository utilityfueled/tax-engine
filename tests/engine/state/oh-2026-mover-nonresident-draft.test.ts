// Spec: spec/state/oh-2026-mover-nonresident-draft.yaml. Hand-derived from R.C. 5747.02(A)(3)(c) and the IT NRC method.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import { mover2026Into, mover2026IntoTwoEmployers, mover2026OutOf, newYork2026Nonresident, ohio2026MoverFixture, resident2026TwoEmployers, type Ohio2026MoverShape } from '../../fixtures/oh-2026-mover-draft.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 3, 16, 12)));
afterEach(() => vi.useRealTimers());

function draft(shape: Ohio2026MoverShape, balancePaid?: string) {
  const packet = ohio2026MoverFixture(shape, balancePaid), before = structuredClone(packet);
  const result = calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
  expect(packet).toEqual(before);
  expect(result.filingQualified).toBe(false);
  expect(result.calculationStatus).toBe('incomplete');
  return result;
}
const money = (result: ReturnType<typeof draft>) => ({ agi: result.federalAgi.toFixed(), exemptions: result.exemptions.toFixed(), tax: result.taxBeforeCredits.toFixed(),
  ratio: result.nonresidentRatio.toFixed(4), credit: result.nonresidentCredit.toFixed(), incomeTax: result.incomeTax.toFixed(), withholding: result.withholding.toFixed(),
  due: result.amountDue.toFixed(), refund: result.refund.toFixed() });

it('drafts the 2026 mover into Ohio with Virginia withholding on the W-2', () => {
  expect(money(draft(mover2026Into))).toEqual({ agi: '61000', exemptions: '2150', tax: '1234', ratio: '0.4000', credit: '494', incomeTax: '740', withholding: '800', due: '0', refund: '60' });
});

it('drafts the 2026 mover out of Ohio with a paid balance', () => {
  expect(money(draft(mover2026OutOf, '60'))).toEqual({ agi: '62150', exemptions: '2150', tax: '1266', ratio: '0.4000', credit: '506', incomeTax: '760', withholding: '700', due: '60', refund: '0' });
});

it('drafts the 2026 New York nonresident with New York withholding on the W-2', () => {
  expect(money(draft(newYork2026Nonresident))).toEqual({ agi: '70200', exemptions: '2150', tax: '1487', ratio: '0.8000', credit: '1190', incomeTax: '297', withholding: '350', due: '0', refund: '53' });
});

it.each([
  ['wages that overlap Ohio resident-period payroll', { ...mover2026Into, rows: [{ state: 'VA', wages: '61000', withheld: '2900' }, { state: 'OH', wages: '36600', withheld: '800' }] }, /overlap.*resident credit/i],
  ['a state that is not an actual domicile state', { ...newYork2026Nonresident, rows: [{ state: 'NJ', wages: '70200', withheld: '2600' }, { state: 'OH', wages: '14040', withheld: '350' }] }, /separate method/i],
  ['a reciprocal-state row', { ...mover2026OutOf,
    periods: [{ from: '2026-01-01', to: '2026-07-31', domicileState: 'OH' }, { from: '2026-08-01', to: '2026-12-31', domicileState: 'IN' }],
    rows: [{ state: 'OH', wages: '37290', withheld: '700' }, { state: 'IN', wages: '24860', withheld: '1000' }],
    service: [{ from: '2026-01-01', to: '2026-07-31', serviceState: 'OH', wages: '37290' }, { from: '2026-08-01', to: '2026-12-31', serviceState: 'IN', wages: '24860' }] }, /separate method/i],
] as const)('holds 2026 other-state withholding for %s', (_label, shape, message) => {
  expect(() => draft(shape as Ohio2026MoverShape)).toThrow(message);
});

it('drafts 2026 returns with two employers for a full-year resident and a mover', () => {
  expect(money(draft(resident2026TwoEmployers))).toEqual({ agi: '50200', exemptions: '2150', tax: '937', ratio: '0.0000', credit: '0', incomeTax: '937', withholding: '950', due: '0', refund: '13' });
  expect(money(draft(mover2026IntoTwoEmployers))).toEqual({ agi: '61000', exemptions: '2150', tax: '1234', ratio: '0.4000', credit: '494', incomeTax: '740', withholding: '800', due: '0', refund: '60' });
});

// Spec state/oh-official-review-hold.yaml#other-state-box16: NJ includes 403(b) deferrals in its box 16, so it exceeds box 1.
it('drafts the 2026 New Jersey mover whose box 16 includes a 403(b) deferral', () => {
  const newJersey: Ohio2026MoverShape = { ...mover2026Into, ohioWages: '34000', rows: [], service: [], box12: { box12CodeE: '3000' },
    periods: [{ from: '2026-01-01', to: '2026-06-30', domicileState: 'NJ' }, { from: '2026-07-01', to: '2026-12-31', domicileState: 'OH' }],
    employers: [
      { wages: '27000', rows: [{ state: 'NJ', wages: '30000', withheld: '900' }], service: [{ from: '2026-01-01', to: '2026-06-30', serviceState: 'NJ', wages: '27000' }] },
      { wages: '34000', rows: [{ state: 'OH', wages: '34000', withheld: '800' }], service: [{ from: '2026-07-01', to: '2026-12-31', serviceState: 'OH', wages: '34000' }] },
    ] };
  expect(money(draft(newJersey))).toEqual({ agi: '61000', exemptions: '2150', tax: '1234', ratio: '0.4426', credit: '546', incomeTax: '688', withholding: '800', due: '0', refund: '112' });
});
