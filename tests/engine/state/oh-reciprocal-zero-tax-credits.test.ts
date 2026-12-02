/** Spec: state/oh-official-review-hold.yaml#exemption-credit-reciprocal. A full-year PA resident whose only Ohio income is
 * reciprocity wages deducted on Schedule of Adjustments line 14 (Codex's composed browser journey, engine equivalent).
 * Official 2025 forms: Schedule of Credits "9. Exemption credit", "10. Total (add lines 2 through 9)", "40. Total
 * nonrefundable credits (add lines 10, 36, 38, and 39; enter here and on Ohio IT 1040, line 9)"; IT 1040 "9. Ohio
 * nonrefundable credits - Ohio Schedule of Credits, line 40" and "10. Tax liability after nonrefundable credits (line 8c
 * minus line 9; if negative, enter zero)". Booklet p.28 "Line 9 - Exemption Credit: To qualify, your modified adjusted gross
 * income (MAGI) less exemptions must be less than $30,000. The credit equals $20 for each exemption claimed on your return."
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { paResidentOhioCommuter2025 } from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2026, 3, 1, 12)));
afterEach(() => vi.useRealTimers());

it('OH 2025 PA reciprocal filer with zero tax prints the 20 exemption credit on IT 1040 line 9, line 10 0, and IT NRC lines 1, 16, 19, 20 at 0', () => {
  // Federal AGI 60,000; line 14 60,000; Ohio AGI 0; MAGI less exemptions 0 - 2,400 < 30,000 -> Credits line 9 = 1 x 20 = 20;
  // line 10 20; line 38 (IT NRC line 20) 0; line 40 20; IT 1040 line 9 20; line 10 max(0, 0 - 20) = 0. IT NRC: line 1 Ohio
  // compensation 0 (line 14 pay excluded, booklet p.35), line 16 Ohio AGI 0, line 19 ratio 0, line 20 credit 0.
  const { ohio } = paResidentOhioCommuter2025();
  const r = calculateOhioResidentReturnFromFederal({ taxInput: ohio.input, federalResult: calculateFederalTax(ohio.input) });
  expect([r.it1040.line1_federalAgi, r.it1040.line3_ohioAgi, r.it1040.line8c_totalTax, r.it1040.line9_nonrefundableCredits, r.it1040.line10_taxAfterCredits,
    r.it1040.line26_refund].map(value => value.toFixed())).toEqual(['60000', '0', '0', '20', '0', '2001']);
  expect([r.scheduleOfCredits.line9_exemptionCredit, r.scheduleOfCredits.line10_totalFirstBatch, r.scheduleOfCredits.line11_taxLessFirstBatch,
    r.scheduleOfCredits.line38_nonresidentCredit, r.scheduleOfCredits.line40_totalNonrefundableCredits].map(value => value.toFixed())).toEqual(['20', '20', '0', '0', '20']);
  const nrc = r.nonresidentCreditResult;
  expect([nrc?.line1, nrc?.line16, nrc?.line19, nrc?.line20].map(value => value?.toFixed())).toEqual(['0', '0', '0', '0']);
});
