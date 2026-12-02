/** Spec: state/pa-local-eit-final-return.yaml#w2-without-pa-row, #low-income-annual-test, #part-year-per-municipality, #printed-locality-spellings.
 * Adversarial review leads F3, F6, F7 and F8 run with the reviewer's own inputs. Expected amounts hand-derived before running.
 */
import { describe, expect, it } from 'vitest';
import { calculatePALocalEITFinalReturns } from '@/engine/state/pa-local-eit-final-return.js';
import { bindPALocalW2s, paLocalFixture, type PALocalFixture } from '../../fixtures/pa-local-eit-final-return.js';

const run = (f: PALocalFixture) => calculatePALocalEITFinalReturns(f.input, f.sources);
const amounts = (f: PALocalFixture) => run(f).returns.map(r => [r.psdCode, r.line1, r.line9, r.line10, r.line14, r.line16].map(v => typeof v === 'string' ? v : v.toFixed(0)));
const abington = (from = '2025-01-01', through = '2025-12-31') => ({ from, through, psdCode: '460101', municipalityName: 'ABINGTON TWP' });
const cheltenham = (from: string, through: string) => ({ from, through, psdCode: '460301', municipalityName: 'CHELTENHAM TWP' });
const act32 = (locality: string, wages: string, withheld: string, workPsdCode = '460101') => ({ locality, wages, withheld, classification: 'act32_eit' as const, workPsdCode });

describe('PA local adversarial leads', () => {
  // F3: W-2 #2 is from a remote employer with Boxes 15-17 blank. Line 1 is PA compensation (LTEA 501 earned income, TRC 303);
  // the CLGS-32-1 instruction only says Box 16 "if W-2 has PA in Box 15". Without a PA row the product cannot derive line 1.
  function remoteEmployer(local: Array<ReturnType<typeof act32>> = []) {
    const f = paLocalFixture(2025, [abington()], [
      { employer: 'FICTIONAL PA EMPLOYER', ein: '91-0000301', box1: '40000', box16: '40000', box17: '1228', local: [act32('460101', '40000', '400.00')] },
      { employer: 'FICTIONAL REMOTE EMPLOYER', ein: '91-0000302', box1: '20000', box16: '20000', box17: '0', local },
    ]);
    const remote = f.input.w2s[1], packet = remote?.stateLocalSources;
    if (!remote || !packet) throw new Error('Fictional remote W-2 required');
    Object.assign(remote, { state: undefined, stateWages: undefined, stateTaxWithheld: undefined });
    packet.stateReporting = 'none';
    packet.stateRows = [];
    bindPALocalW2s(f.input);
    return f;
  }
  it('PA local holds a W-2 without a PA Box 15-16 row instead of dropping its wages from line 1', () => {
    expect(() => run(remoteEmployer())).toThrow(/W-2 2 has no PA Box 15-16 row; line 1 needs its PA compensation/);
  });
  it('PA local holds a W-2 without a PA row even when it carries Act 32 withholding', () => {
    expect(() => run(remoteEmployer([act32('460101', '20000', '200.00')]))).toThrow(/W-2 2 has no PA Box 15-16 row/);
  });

  // F6: LTEA 301.1(b) exempts a person "whose total income from all sources is less than twelve thousand dollars ($12,000) per annum".
  // Annual earned income 20,000 > Cheltenham LIE 2,000, so the one-month Cheltenham return is not a low-income claim.
  // Abington 11/12: line1 round(20000 x 11/12) = 18333; line9 183; Box19 200 x 11/12 = 183.33 -> 183; due 0.
  // Cheltenham 1/12: line1 1667; line9 round(1667 x .015 = 25.005) = 25; withholding 16.67 -> 17; line16 8.
  it('PA local tests the low-income exemption against annual income, not a prorated part-year share', () => {
    const f = paLocalFixture(2025, [abington('2025-01-01', '2025-11-30'), cheltenham('2025-12-01', '2025-12-31')],
      [{ employer: 'FICTIONAL ABINGTON EMPLOYER', ein: '91-0000303', box1: '20000', box16: '20000', box17: '614', local: [act32('460101', '20000', '200.00')] }]);
    expect(amounts(f)).toEqual([['460101', '18333', '183', '183', '0', '0'], ['460301', '1667', '25', '17', '0', '8']]);
  });
  it('PA local still holds a taxpayer whose annual earned income is at or below the resident low-income exemption', () => {
    const f = paLocalFixture(2025, [cheltenham('2025-01-01', '2025-12-31')],
      [{ employer: 'FICTIONAL PART-TIME EMPLOYER', ein: '91-0000304', box1: '1900', box16: '1900', box17: '58', local: [act32('460101', '1900', '19.00')] }]);
    expect(() => run(f)).toThrow(/low-income exemption/);
  });

  // F7 (A2): two municipalities in one TCD. LTEA 502(b) apportions "taxable income" per political subdivision; Keystone:
  // "File one local earned income tax return for each municipality"; no official text nets one municipality's overpayment
  // against another's liability. Reviewer inputs: Box 16 58,800.36, Box 19 759.50.
  // Cheltenham 6/12: line1 round(29400.18) = 29400; line9 441; withholding 379.75 -> 380; due 61.
  // Abington 6/12: line1 29400; line9 294; withholding 380; refund 86.
  it('PA local keeps one return per municipality for a same-collector move', () => {
    const f = paLocalFixture(2025, [cheltenham('2025-01-01', '2025-06-30'), abington('2025-07-01', '2025-12-31')],
      [{ employer: 'FICTIONAL MONTGOMERY EMPLOYER', ein: '91-0000305', box1: '58800.36', box16: '58800.36', box17: '1805.17', local: [act32('460101', '58800.36', '759.50')] }]);
    expect(amounts(f)).toEqual([['460301', '29400', '441', '380', '0', '61'], ['460101', '29400', '294', '380', '86', '0']]);
  });

  // F8: printed Box 20 spellings. The register prints "CHELTENHAM TWP"; employers also print "CHELTENHAM TOWNSHIP".
  // LST was the Emergency and Municipal Services Tax (EMST) until Act 7 of 2008.
  const printed = (locality: string, classification: 'act32_eit' | 'local_services_tax' = 'act32_eit') => paLocalFixture(2025, [cheltenham('2025-01-01', '2025-12-31')],
    [{ employer: 'FICTIONAL CHELTENHAM EMPLOYER', ein: '91-0000306', box1: '60000', box16: '60000', box17: '1842', local: [
      { locality: classification === 'act32_eit' ? locality : '460301', wages: '60000', withheld: '950.00', classification: 'act32_eit', workPsdCode: '460301' },
      ...(classification === 'local_services_tax' ? [{ locality, wages: '60000', withheld: '52.00', classification }] : []),
    ] }]);
  it.each(['CHELTENHAM TOWNSHIP', 'CHELTENHAM TWP.', 'Cheltenham Twp'])('PA local accepts the printed Act 32 locality %s', locality => {
    expect(amounts(printed(locality))).toEqual([['460301', '60000', '900', '950', '50', '0']]);
  });
  it.each(['EMST', 'CHELTENHAM LOCAL SVC TAX', 'LOCAL SERVICE TAX'])('PA local accepts the printed LST locality %s', locality => {
    expect(amounts(printed(locality, 'local_services_tax'))).toEqual([['460301', '60000', '900', '950', '50', '0']]);
  });
  it('PA local still rejects a postal place name that is not a municipality', () => {
    expect(() => run(printed('ELKINS PARK'))).toThrow(/printed locality does not identify/);
  });
});
