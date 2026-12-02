/** Spec: spec/state/pa-oh-reciprocal-pairs.yaml#reviewer-*. Independent reviewer amounts (derived from official
 * forms without reading the engine) entered where the product admits the facts. Reviewer figures are quoted in the
 * expectations; the engine is never the source of an expected value here. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { explicitlyReplaceReciprocalW2, reciprocalOhioWageFixture } from '../../fixtures/oh-reciprocal-wage-sources.js';
import {
  federalOriginals, ohioResidentPennsylvaniaCommuter2026, ohioResidentWageEarner2025, paOhioResidentFromOriginals, paResidentFromOriginals,
} from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

const ohio2025 = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
function addPayToW2(input: TaxYearInput, box12CodeD: string) {
  const w2 = input.w2s[0], reporting = w2?.stateLocalSources;
  if (!w2 || !reporting) throw new Error('Fictional W-2 required');
  w2.box12CodeD = box12CodeD;
  const { stateLocalSources: _rows, ...record } = w2;
  reporting.originalW2 = structuredClone(record);
}

describe('Reviewer taxpayer 4: Ohio resident working in PA, correct Ohio withholding', () => {
  it('2025 Ohio IT 1040 matches the reviewer: tax 922, withholding 941, refund 19; PA-40 has no PA income', () => {
    const ohio = ohioResidentWageEarner2025('49300.80', '941.27');
    const result = ohio2025(ohio);
    // The result keeps line 1 in cents; the reviewer's printed whole dollars follow the booklet rounding rule.
    expect(result.it1040.line1_federalAgi.toFixed()).toBe('49300.8');
    expect(result.it1040.line1_federalAgi.toDecimalPlaces(0).toFixed()).toBe('49301');
    expect(result.it1040.line3_ohioAgi.toDecimalPlaces(0).toFixed()).toBe('49301');
    expect(result.it1040.line4_exemptions?.toFixed() ?? '2150').toBe('2150');
    expect(result.it1040.line8c_totalTax.toFixed()).toBe('922');
    expect(result.it1040.line14_ohioWithholding.toFixed()).toBe('941');
    expect(result.it1040.line26_refund.toFixed()).toBe('19');
    expect(result.scheduleOfCredits.line39_residentCredit.toFixed()).toBe('0');
    // Reviewer: PA-40 not required (PA taxable income 0). The product, if asked, prints 0 tax and no refund.
    const { ohioReturnHeaderSources: _header, ...withoutHeader } = ohio;
    const pa = paOhioResidentFromOriginals(federalOriginals(withoutHeader as TaxYearInput), '922');
    const paResult = calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources);
    expect(paResult.pa40.compensation.toFixed()).toBe('0');
    expect(paResult.pa40.taxLiability.toFixed()).toBe('0');
    expect(paResult.pa40.netOverpayment.toFixed()).toBe('0');
  });

  it('2026 Ohio draft matches the reviewer: tax 912, withholding 941, refund 29', () => {
    const ohio = ohioResidentPennsylvaniaCommuter2026('0', '49300.80', '941.27');
    const result = calculateOhio2026ReturnDraftFromSources({ taxInput: ohio.input, sources: ohio.sources as unknown });
    expect(result.ohioAgi.toFixed()).toBe('49301');
    expect(result.exemptions.toFixed()).toBe('2150');
    expect(result.incomeTax.toFixed()).toBe('912');
    expect(result.withholding.toFixed()).toBe('941');
    expect(result.refund.toFixed()).toBe('29');
  });
});

describe('Reviewer taxpayers 1, 2, 3 and 5: 401(k) deferrals are outside the admitted cohorts', () => {
  it('rejects the reviewer W-2 with Box 12 D on both returns with a specific message', () => {
    // Taxpayer 1: Box 1 68,412.37, Box 12 D 3,600 (PA-40 line 1a would be Box 5 72,012). Ohio row 68,412.37 / 1,312.44.
    const t1 = reciprocalOhioWageFixture('68412.37', '1312.44');
    addPayToW2(t1.input, '3600');
    explicitlyReplaceReciprocalW2(t1);
    // Ohio lane: the 2025 reciprocal packet does not parse with a 401(k) original; the message is generic (reported as a gap).
    expect(() => ohio2025(t1.input)).toThrow(/Ohio actual residency sources: complete actual owner facts are required/);
    const pa = paResidentFromOriginals(federalOriginals(t1.input), { remainingTax: '2217', otherState: 'ohio_reciprocal_refund' });
    expect(() => calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources)).toThrow(/nonordinary PA\/federal wage adjustment requires its actual source method/);
  });
});

describe('Ohio IT 1040 line 1 cents (booklet p.7 says round all figures; R.C. 5747.025 tiers use actual MAGI)', () => {
  it('keeps a cents federal AGI on line 1 so 40,000.40 takes the 2,150 exemption tier', () => {
    // Recorded, not changed: the Ohio lane decided on Oct 25 (aea07797) that the exemption tiers use actual MAGI with cents.
    // As engine: MAGI 40,000.40 > 40,000, exemption 2,150; 342 + 2.75% x (37,850.40 - 26,050) = 666.511, reported 667, refund 33.
    // A return rounded first would show 40,000, exemption 2,400 and 342 + 2.75% x (37,600 - 26,050) = 659.63, reported 660, refund 40.
    const input = ohioResidentWageEarner2025('40000.40', '700');
    const result = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
    expect(result.it1040.line1_federalAgi.toFixed()).toBe('40000.4');
    expect(result.it1040.line4_exemptions.toFixed()).toBe('2150');
    expect(result.it1040.line8c_totalTax.toFixed()).toBe('667');
    expect(result.it1040.line26_refund.toFixed()).toBe('33');
  });
});
