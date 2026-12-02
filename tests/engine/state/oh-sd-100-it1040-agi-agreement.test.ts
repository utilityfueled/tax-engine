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
});
