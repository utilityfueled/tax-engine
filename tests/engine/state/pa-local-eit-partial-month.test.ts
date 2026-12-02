/** Spec: state/pa-local-eit-final-return.yaml#partial-month-move. Round three item g.
 * LTEA 502(b) "Partial domicile": a calendar month counts for the subdivision where the taxpayer was domiciled "for more
 * than half the calendar month"; the day of the change counts in the new domicile; equal days go to the new domicile.
 * Abington (1%) to Cheltenham (1.5%), W-2 Box 16 60,000, Box 19 750, work site Abington. Hand-derived before running.
 */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns } from '@/engine/state/pa-local-eit-final-return.js';
import { abingtonToCheltenham, type PALocalFixture } from '../../fixtures/pa-local-eit-final-return.js';

const run = (f: PALocalFixture) => calculatePALocalEITFinalReturns(f.input, f.sources);
const amounts = (f: PALocalFixture) => run(f).returns.map(r => [r.psdCode, String(r.months), r.line1, r.line9, r.line10, r.line14, r.line16].map(v => typeof v === 'string' ? v : v.toFixed(0)));
function moveOn(day: string) {
  const f = abingtonToCheltenham(), [first, second] = f.sources.residence.periods;
  if (!first || !second) throw new Error('Fictional two-period calendar required');
  first.through = new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  second.from = day;
  return f;
}

describe('PA local partial-month moves', () => {
  // June 15: Abington June 1-14 (14 days), Cheltenham June 15-30 (16 days, move day included) -> June is Cheltenham.
  // Abington 5/12: L1 25000; L9 250; Box 19 750 x 5/12 = 312.50 -> 313; refund 63.
  // Cheltenham 7/12: L1 35000; L9 525; 437.50 -> 438; due 87.
  it('PA local assigns a move month to the new municipality when it has more than half the days', () => {
    expect(amounts(moveOn('2025-06-15'))).toEqual([['460101', '5', '25000', '250', '313', '63', '0'], ['460301', '7', '35000', '525', '438', '0', '87']]);
  });
  // June 16: 15 days each -> "the calendar month shall be included ... in the new domicile".
  it('PA local assigns an evenly split move month to the new municipality', () => {
    expect(amounts(moveOn('2025-06-16'))).toEqual([['460101', '5', '25000', '250', '313', '63', '0'], ['460301', '7', '35000', '525', '438', '0', '87']]);
  });
  // June 17: Abington June 1-16 (16 days) -> June is Abington; 6/6 like the July 1 move.
  it('PA local assigns a move month to the old municipality when it has more than half the days', () => {
    expect(amounts(moveOn('2025-06-17'))).toEqual([['460101', '6', '30000', '300', '375', '75', '0'], ['460301', '6', '30000', '450', '375', '0', '75']]);
  });
  it('PA local still holds two moves in one month and a residence with no assigned month', () => {
    const twice = moveOn('2025-06-10'), periods = twice.sources.residence.periods, last = periods[1];
    if (!last) throw new Error('Fictional period required');
    last.through = '2025-06-20';
    periods.push({ from: '2025-06-21', through: '2025-12-31', psdCode: '460403', municipalityName: 'WHITEMARSH TWP', addressSourceReference: 'PRIVATE-ADDRESS-460403', registerLookupConfirmed: true });
    expect(() => run(twice)).toThrow(/more than one move in a calendar month/);
  });
});
