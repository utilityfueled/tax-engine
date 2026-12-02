/** Spec: state/pa-local-eit-final-return.yaml#philadelphia-same-items (pre-merge finding D2).
 * CLGS-32-1 (04/2024) instructions, Line 12 general rules: "(2) ... wage taxes paid to Philadelphia may be taken directly against
 * your local earned income tax liability. (3) In calculating your credit for income taxes paid to another state or to a political
 * subdivision, note that the same items of income must be subject to both your local earned income tax and the out-of state tax.
 * (4) No credit ... may exceed your total local earned income tax liability." Page 3: "No refunds or credits will be allowed for
 * any overpayment made to Philadelphia."
 * Line 12 = whole(min(Philadelphia wage tax paid, Philadelphia Box 18 wages x resident rate)), not above line 9, each prorated by
 * the residence months like line 1 and in each spouse's own column. Amounts hand-derived before running:
 * Cheltenham (460301) resident 1.5% / nonresident 1%; Abington (460101) resident 1% / nonresident 1%. All values fictional.
 */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns, type PALocalEITFinalReturnColumn } from '@/engine/state/pa-local-eit-final-return.js';
import { bindPALocalW2s, cheltenhamCouple, cheltenhamPhiladelphia, paLocalFixture, type PALocalFixture } from '../../fixtures/pa-local-eit-final-return.js';

const run = (f: PALocalFixture) => calculatePALocalEITFinalReturns(f.input, f.sources);
// [line1, line9, line10, line12, line13, line14, line16]
const lines = (c: PALocalEITFinalReturnColumn | undefined) => c && [c.line1, c.line9, c.line10, c.line12, c.line13, c.line14, c.line16].map(v => v.toFixed(0));
const cheltenham = [{ from: '2025-01-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP' }];
type Local = { locality: string; wages: string; withheld: string; classification: 'act32_eit' | 'philadelphia_wage_tax'; workPsdCode?: string };
const w2 = (ein: string, box16: string, local: Local[]) => ({ employer: `FICTIONAL EMPLOYER ${ein}`, ein, box1: box16, box16, box17: '0', local });
const philly = (wages: string, withheld: string): Local => ({ locality: 'PHILADELPHIA', wages, withheld, classification: 'philadelphia_wage_tax' });
const act32 = (withheld: string): Local => ({ locality: '460301', wages: '30000', withheld, classification: 'act32_eit', workPsdCode: '460301' });
/** The reviewer's case: a Philadelphia job and a Cheltenham job, 30,000 each. */
const twoJobs = (act32Withheld: string) => paLocalFixture(2025, cheltenham, [w2('91-0000101', '30000', [philly('30000', '1122.00')]), w2('91-0000102', '30000', [act32(act32Withheld)])]);

describe('PA local Philadelphia credit same-items limit', () => {
  // L1 60,000; L9 900; L10 0; credit limit 30,000 x 1.5% = 450 < 1,122 paid -> L12 450, L13 450, L16 450.
  it('PA local limits the Philadelphia credit to the Philadelphia wages times the resident rate', () => {
    expect(lines(run(twoJobs('0')).returns[0])).toEqual(['60000', '900', '0', '450', '450', '0', '450']);
  });
  // All wages Philadelphia: limit 60,000 x 1.5% = 900 = L9; paid 2,061 -> L12 900, nothing due, nothing refunded (unchanged).
  it('PA local all-Philadelphia credit is unchanged', () => {
    expect(lines(run(cheltenhamPhiladelphia()).returns[0])).toEqual(['60000', '900', '0', '900', '900', '0', '0']);
  });
  // Box 16 60,000, Philadelphia Box 18 40,000 (part of the year worked outside the city), paid 1,372: limit 40,000 x 1.5% = 600.
  it('PA local uses the Philadelphia Box 18 wages when they are less than Box 16', () => {
    const f = paLocalFixture(2025, cheltenham, [w2('91-0000103', '60000', [philly('40000', '1372.00')])]);
    expect(lines(run(f).returns[0])).toEqual(['60000', '900', '0', '600', '600', '0', '300']);
  });
  // Philadelphia job plus a Cheltenham job withholding 450: L10 450 (Cheltenham nonresident 1% < resident 1.5%, nothing
  // disallowed), L12 450, L13 900, nothing due. Over-withheld 600: L10 600, L12 still 450, L13 1,050, refund 150; the refund is
  // Act 32 withholding, never Philadelphia tax (the credit only covers the tax on Philadelphia-taxed wages).
  it('PA local combines a Philadelphia job and an Act 32 job with withholding', () => {
    expect(lines(run(twoJobs('450.00')).returns[0])).toEqual(['60000', '900', '450', '450', '900', '0', '0']);
    expect(lines(run(twoJobs('600.00')).returns[0])).toEqual(['60000', '900', '600', '450', '1050', '150', '0']);
  });
  // Abington Jan-Jun (1%), Cheltenham Jul-Dec (1.5%); Box 16 60,000, Philadelphia Box 18 40,000 / 1,372, each prorated 6/12:
  // Abington L1 30,000, L9 300, limit 20,000 x 1% = 200 (paid 686) -> L12 200, due 100.
  // Cheltenham L1 30,000, L9 450, limit 20,000 x 1.5% = 300 -> L12 300, due 150.
  it('PA local prorates the Philadelphia credit for a mover', () => {
    const f = paLocalFixture(2025, [
      { from: '2025-01-01', through: '2025-06-30', psdCode: '460101', municipalityName: 'ABINGTON TWP' },
      { from: '2025-07-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP' },
    ], [w2('91-0000104', '60000', [philly('40000', '1372.00')])]);
    const [abington, cheltenhamReturn] = run(f).returns;
    expect(lines(abington)).toEqual(['30000', '300', '0', '200', '200', '0', '100']);
    expect(lines(cheltenhamReturn)).toEqual(['30000', '450', '0', '300', '300', '0', '150']);
  });
  // Couple: the spouse's W-2 (Box 16 40,000) has a Philadelphia row 30,000 / 1,029 instead of the Act 32 row.
  // Spouse L9 600, limit 30,000 x 1.5% = 450 -> L12 450, due 150. Taxpayer unchanged: L9 900, L10 950, refund 50.
  it('PA local limits the spouse Philadelphia credit in the spouse column', () => {
    const f = cheltenhamCouple(), spouseW2 = f.input.w2s[1], local = spouseW2?.stateLocalSources?.localRows[0], row = f.sources.w2LocalRows[1];
    if (!spouseW2 || !local || !row) throw new Error('Fictional spouse W-2 missing');
    Object.assign(local, { localityName: 'PHILADELPHIA', wages: '30000', withheld: '1029.00' });
    Object.assign(spouseW2, { localityName: 'PHILADELPHIA', localWages: '30000', localTaxWithheld: '1029.00' });
    row.classification = 'philadelphia_wage_tax'; delete row.workPsdCode;
    bindPALocalW2s(f.input);
    const [r] = run(f).returns;
    expect(lines(r)).toEqual(['60000', '900', '950', '0', '950', '50', '0']);
    expect(lines(r?.spouse)).toEqual(['40000', '600', '0', '450', '450', '0', '150']);
  });
  const holds: Array<[string, () => PALocalFixture, RegExp]> = [
    // The same wages carrying both Philadelphia tax and Act 32 withholding: which one covers the liability is not settled here.
    ['one W-2 with a Philadelphia row and Act 32 withholding', () => paLocalFixture(2025, cheltenham, [w2('91-0000105', '60000', [philly('60000', '2061.00'), { ...act32('450.00'), wages: '60000' }])]),
      /W-2 1 has a Philadelphia row and Act 32 withholding on the same wages; the credit needs the separate ordering method/],
    ['Philadelphia Box 18 wages above the W-2 PA wages', () => paLocalFixture(2025, cheltenham, [w2('91-0000106', '60000', [philly('65000', '2230.00')])]),
      /W-2 1 Philadelphia wages exceed its PA compensation; the same-items credit needs the separate method/],
    ['Philadelphia tax with no Box 18 wages', () => paLocalFixture(2025, cheltenham, [w2('91-0000107', '60000', [philly('0', '2061.00')])]),
      /W-2 1 Philadelphia tax withheld needs its Box 18 Philadelphia wages for the same-items credit/],
  ];
  it.each(holds)('PA local Philadelphia hold: %s', (_label, build, message) => {
    expect(() => run(build())).toThrow(message);
  });
});
