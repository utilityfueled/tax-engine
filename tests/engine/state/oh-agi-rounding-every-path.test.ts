/** Spec: state/oh-cents-source-rounding.yaml#every-path. IT 1040 line 1 is federal AGI rounded once on every 2025 path,
 * including a return with no Ohio residency sources; the tax is computed on that whole-dollar line, not only printed. */
import { expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { simpleW2Fixture } from '../../fixtures/simple-w2.js';

function wageOnly(wages: string): TaxYearInput {
  const input = structuredClone(simpleW2Fixture);
  const [w2] = input.w2s;
  if (!w2) throw new Error('Fictional W-2 required');
  Object.assign(w2, { wages, socialSecurityWages: wages, medicareWages: wages, state: 'OH', stateWages: wages });
  input.w2s = [w2];
  return input;
}

it('OH 2025 IT 1040 line 1 rounds federal AGI 40,000.40 to 40,000 without residency sources, so the 2,400 exemption tier applies', () => {
  // By hand: federal AGI 40,000.40 -> line 1 40,000 (booklet p.5, round to the nearest dollar). MAGI 40,000 is "$40,000 or
  // less" (booklet p.17) -> exemption 2,400; line 5 37,600; tax 342 + 0.0275 x (37,600 - 26,050) = 659.625 -> 660.
  // On the unrounded 40,000.40 the exemption would be 2,150 and the tax 342 + 0.0275 x 11,800.40 = 666.51 -> 667.
  const input = wageOnly('40000.40'), federal = calculateFederalTax(input);
  expect(input.ohioResidency).toBeUndefined();
  const ohio = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, federal));
  expect([federal.agi.toFixed(), ohio.it1040.line1_federalAgi.toFixed(), ohio.it1040.line3_ohioAgi.toFixed(), ohio.it1040.line4_exemptions.toFixed(),
    ohio.it1040.line5_ohioTaxableIncome.toFixed(), ohio.it1040.line8c_totalTax.toFixed()]).toEqual(['40000.4', '40000', '40000', '2400', '37600', '660']);
});

it('OH 2025 IT 1040 line 1 rounds 40,000.50 up to 40,001, which is the 2,150 exemption tier', () => {
  // 40,000.50 -> 40,001 (half rounds up); exemption 2,150; line 5 37,851; tax 342 + 0.0275 x 11,801 = 666.53 -> 667.
  const input = wageOnly('40000.50'), federal = calculateFederalTax(input);
  const ohio = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, federal));
  expect([ohio.it1040.line1_federalAgi.toFixed(), ohio.it1040.line4_exemptions.toFixed(), ohio.it1040.line5_ohioTaxableIncome.toFixed(),
    ohio.it1040.line8c_totalTax.toFixed()]).toEqual(['40001', '2150', '37851', '667']);
});
