/** Spec: state/oh-sd-100-district-register.yaml#it1040-agi-agreement. Round three item d: SD 100 line 1 is the same
 * whole-dollar Ohio AGI the IT 1040 prints on line 3 (booklet p.5 "Round all figures to the nearest dollar").
 * Reviewer B1: W-2 Box 1 68,450.37 -> federal AGI 68,450.37 -> IT 1040 lines 1 and 3 68,450 -> SD 100 line 1 68,450.
 */
import { describe, expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { b1, b3 } from '../../fixtures/oh-sd-100-reviewer.js';
import { reviewerB2, talawandaWithInterest } from '../../fixtures/oh-sd-100-non-wage-income.js';
import { talawandaTraditional } from '../../fixtures/oh-sd-100-district-register.js';
import { calculateOhioSD100 } from '@/engine/state/oh-sd-100.js';
import { marketDiscountInput } from '../../fixtures/form-1099-da-market-discount.js';

describe('OH SD 100 and IT 1040 AGI agreement', () => {
  it.each([['B1 cents wages', b1, '68450'], ['B3 non-taxing', b3, undefined], ['B2 with interest', reviewerB2, undefined],
    ['Talawanda with interest', talawandaWithInterest, '81284'], ['Talawanda whole dollars', talawandaTraditional, '80000']] as const)(
    'OH SD 100 line 1 equals the printed IT 1040 line 3 for %s', (_name, build, expected) => {
      const input = build(), federal = calculateFederalTax(input), state = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, federal));
      const it3 = state.it1040.line3_ohioAgi, sd1 = state.sd100?.line1_ohioAgi;
      expect(it3.isInteger()).toBe(true);
      expect(sd1?.toFixed(0)).toBe(it3.toFixed(0));
      expect(sd1?.toString()).toBe(it3.toString());
      if (expected) expect(it3.toFixed(0)).toBe(expected);
    });
  // Coordinator item 4: the 1099-DA market-discount fixture has no Ohio residency sources, so the adapter keeps the cents AGI
  // (src/engine/state/oh-input-adapter.ts rounds only inside `if(residency)`, around line 1173). The official IT 1040 mapping prints
  // each line with toFixed(0) (src/pdf/mappings/2025/fill-oh-reference-forms.ts, the it1040.lines loop around line 462).
  // Federal AGI 85,200.02: printed IT 1040 lines 1 and 3 read 85200; SD 100 line 1 (whole dollars) 85200. The printed amounts agree;
  // the IT 1040 engine lines 1 and 3 still hold 85200.02 internally, 0.02 more than SD 100 line 1.
  it('OH SD 100 line 1 equals the printed IT 1040 lines 1 and 3 for the 1099-DA market-discount fixture', () => {
    const input = marketDiscountInput(), federal = calculateFederalTax(input), state = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, federal));
    const it1 = state.it1040.line1_federalAgi, it3 = state.it1040.line3_ohioAgi;
    expect([federal.agi.toFixed(), it1.toFixed(), it3.toFixed()]).toEqual(['85200.02', '85200.02', '85200.02']);
    const sd1 = calculateOhioSD100({ taxYear: 2025, ohioAgi: it3, businessIncomeDeduction: '0', exemptionAmount: '0', districts: [{ districtNumber: '2501' }] }).line1_ohioAgi;
    expect([it1.toFixed(0), it3.toFixed(0), sd1.toFixed()]).toEqual(['85200', '85200', '85200']);
    expect(it3.minus(sd1).toFixed()).toBe('0.02');
  });
});
