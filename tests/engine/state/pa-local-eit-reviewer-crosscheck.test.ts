/** Spec: state/pa-local-eit-final-return.yaml#reviewer-crosscheck.
 * Facts and expected lines from the independent reviewer worksheet (expected.md, Part A, prepared 2026-12-02
 * without reading this code). Where the product's method differs (A2 movers), both results are pinned.
 */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns, type PALocalEITFinalReturn } from '@/engine/state/pa-local-eit-final-return.js';
import { paLocalFixture } from '../../fixtures/pa-local-eit-final-return.js';

const lines = (r: PALocalEITFinalReturn | undefined) => {
  if (!r) throw new Error('Expected a municipality return');
  return [r.line1, r.line8, r.line9, r.line10, r.line11, r.line12, r.line13, r.line14, r.line16, r.line19].map(v => v.toFixed(0));
};
const run = (f: ReturnType<typeof paLocalFixture>) => calculatePALocalEITFinalReturns(f.input, f.sources);
const full = (year: number, psdCode: string, municipalityName: string) => [{ from: `${year}-01-01`, through: `${year}-12-31`, psdCode, municipalityName }];

const a1 = (year: 2025 | 2026) => paLocalFixture(year, full(year, '461002', 'NORRISTOWN BORO'), [{ employer: 'FICTIONAL INSTRUMENT CO', ein: '91-1000001',
  box1: '64382.62', box16: '64382.62', box17: '1976.55', local: [{ locality: '461002', wages: '64382.62', withheld: '1352.04', classification: 'act32_eit', workPsdCode: '461902' }] }]);
const a3 = (year: 2025 | 2026) => paLocalFixture(year, full(year, '462001', 'UPPER MORELAND TWP'), [{ employer: 'FICTIONAL REINSURANCE CO', ein: '91-1000003',
  box1: '76800.00', box16: '76800.00', box17: '2357.76', local: [{ locality: 'PHILA', wages: '76800.00', withheld: year === 2025 ? '2638.08' : '2632.32', classification: 'philadelphia_wage_tax' }] }]);
const a4 = (year: 2025 | 2026) => paLocalFixture(year, full(year, '460403', 'WHITEMARSH TWP'), [
  { employer: 'FICTIONAL FREIGHT INC', ein: '91-1000004', box1: '28640.40', box16: '28640.40', box17: '879.26',
    local: [{ locality: '390101', wages: '28640.40', withheld: '366.60', classification: 'act32_eit', workPsdCode: '390101' }] },
  { employer: 'FICTIONAL SOFTWARE CORP', ein: '91-1000005', box1: '35250.05', box16: '41250.05', box17: '1266.38',
    local: [{ locality: '460403', wages: '35250.05', withheld: '440.63', classification: 'act32_eit', workPsdCode: '461902' }] },
]);

describe('PA local reviewer cross-check', () => {
  it.each([2025, 2026] as const)('PA local reviewer A1 Norristown resident working in Upper Merion matches: %s', year => {
    // Reviewer: L1 64,383; L9 1,352; L10 1,352; L13 1,352; L14 0; L16 0; L19 0.
    expect(lines(run(a1(year)).returns[0])).toEqual(['64383', '64383', '1352', '1352', '0', '0', '1352', '0', '0', '0']);
  });

  it('PA local reviewer A2 mover gives one return per municipality, netting to the reviewer refund', () => {
    const f = paLocalFixture(2025, [
      { from: '2025-01-01', through: '2025-06-30', psdCode: '460301', municipalityName: 'CHELTENHAM TWP' },
      { from: '2025-07-01', through: '2025-12-31', psdCode: '460101', municipalityName: 'ABINGTON TWP' },
    ], [{ employer: 'FICTIONAL ANALYTICS LLC', ein: '91-1000002', box1: '58800.36', box16: '58800.36', box17: '1805.17',
      local: [{ locality: '460101', wages: '58800.36', withheld: '759.50', classification: 'act32_eit', workPsdCode: '461801' }] }]);
    const [cheltenham, abington] = run(f).returns;
    // Product (Keystone/DCED: one return per municipality, full months): Cheltenham 29,400 x 1.5% = 441 less 380 = 61 due;
    // Abington 29,400 x 1.0% = 294 less 380 = 86 refund.
    expect(lines(cheltenham)).toEqual(['29400', '29400', '441', '380', '0', '0', '380', '0', '61', '61']);
    expect(lines(abington)).toEqual(['29400', '29400', '294', '380', '0', '0', '380', '86', '0', '0']);
    // Reviewer (single Berkheimer F-1 with the back-page worksheet): L9 735, L10 760, refund 25. Same totals.
    const liability = (cheltenham?.line9.plus(abington?.line9 ?? 0)), withheld = cheltenham?.line10.plus(abington?.line10 ?? 0);
    expect([liability?.toFixed(0), withheld?.toFixed(0), withheld?.minus(liability ?? 0).toFixed(0)]).toEqual(['735', '760', '25']);
  });

  it.each([2025, 2026] as const)('PA local reviewer A3 Philadelphia worker credit is capped at the resident liability: %s', year => {
    // Reviewer: L1 76,800; L9 768; L10 0; L12 768; L13 768; L14 0; L16 0.
    expect(lines(run(a3(year)).returns[0])).toEqual(['76800', '76800', '768', '0', '0', '768', '768', '0', '0', '0']);
  });

  it.each([2025, 2026] as const)('PA local reviewer A4 two employers use Box 16 and disallow the Allentown increment: %s', year => {
    const r = run(a4(year)).returns[0];
    // Reviewer: L1 69,890; L9 874; worksheet col 6 8.59, col 7 358.01; L10 799; L16 75; L19 75.
    expect(lines(r)).toEqual(['69890', '69890', '874', '799', '0', '0', '799', '0', '75', '75']);
    expect(r?.w2Rows.map(row => [row.disallowed.toFixed(2), row.allowed.toFixed(2)])).toEqual([['8.59', '358.01'], ['0.00', '440.63']]);
  });
});
