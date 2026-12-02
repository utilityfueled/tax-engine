/** Spec: state/pa-local-eit-final-return.yaml#married-columns. Round three item b (PA).
 * CLGS-32-1 (04/2024) page 4: "The calculations reported in the first column MUST pertain to the name printed in the column,
 * regardless of which spouse appears first. Combining income is NOT permitted." Each spouse's lines are computed alone.
 * Cheltenham (1.5%) couple: taxpayer W-2 Box 16 60,000 / Box 19 950 (Abington work site); spouse W-2 Box 16 40,000 /
 * Box 19 500 (Cheltenham work site). Taxpayer: L9 900, L10 950, refund 50. Spouse: L9 600, L10 500, due 100.
 * The taxpayer's 50 overpayment does not reduce the spouse's 100 due.
 */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns, type PALocalEITFinalReturnColumn } from '@/engine/state/pa-local-eit-final-return.js';
import { cheltenhamCouple, cheltenhamFullYear, type PALocalFixture } from '../../fixtures/pa-local-eit-final-return.js';

const run = (f: PALocalFixture) => calculatePALocalEITFinalReturns(f.input, f.sources);
const column = (c: PALocalEITFinalReturnColumn | undefined) => c && [c.line1, c.line8, c.line9, c.line10, c.line11, c.line13, c.line14, c.line16].map(v => v.toFixed(0));

describe('PA local married households', () => {
  it('PA local computes the taxpayer and spouse columns separately without combining or offsetting', () => {
    const [r] = run(cheltenhamCouple()).returns;
    expect(column(r)).toEqual(['60000', '60000', '900', '950', '0', '950', '50', '0']);
    expect(column(r?.spouse)).toEqual(['40000', '40000', '600', '500', '0', '500', '0', '100']);
  });
  it('PA local credits a spouse estimated payment only to the spouse column', () => {
    const f = cheltenhamCouple();
    f.sources.payments.estimatedPayments = [{ psdCode: '460301', date: '2025-04-15', amount: '100', confirmationNumber: 'PRIVATE-SPOUSE-EST', owner: 'spouse' }];
    const [r] = run(f).returns;
    expect(column(r)).toEqual(['60000', '60000', '900', '950', '0', '950', '50', '0']);
    expect(column(r?.spouse)).toEqual(['40000', '40000', '600', '500', '100', '600', '0', '0']);
  });
  it('PA local single-owner returns carry no spouse column', () => {
    expect(run(cheltenhamFullYear()).returns[0]).not.toHaveProperty('spouse');
  });
  const holds: Array<[string, (f: PALocalFixture) => void, RegExp]> = [
    ['a spouse W-2 without the spouse facts', f => { delete f.sources.spouse; }, /spouse W-2 needs the spouse column facts/],
    ['spouse facts naming another person', f => { if (f.sources.spouse) f.sources.spouse.originalTaxpayer.ssn = '900-71-0099'; }, /spouse identity differs/],
    ['spouse facts on a single return', f => { f.input.taxpayer.filingStatus = 'single'; delete f.input.taxpayer.spouse; }, /spouse/],
  ];
  it.each(holds)('PA local married hold: %s', (_label, edit, message) => {
    const f = cheltenhamCouple();
    edit(f);
    expect(() => run(f)).toThrow(message);
  });
});
