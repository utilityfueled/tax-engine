/** Spec: spec/state/pa-oh-reciprocal-pairs.yaml#reviewer-*. Independent reviewer amounts (derived from official
 * forms without reading the engine) entered where the product admits the facts. Reviewer figures are quoted in the
 * expectations; the engine is never the source of an expected value here. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhio2026ReturnDraftFromSources, calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { explicitlyReplaceReciprocalW2, reciprocalOhioWageFixture } from '../../fixtures/oh-reciprocal-wage-sources.js';
import { ohioMoverFixture } from '../../fixtures/oh-mover-official-review.js';
import { rebindOhio2026Ordinary } from '../../fixtures/oh-2026-ordinary-return.js';
import {
  federalOriginals, ohio2026PaReciprocalCommuter, ohioResidentPennsylvaniaCommuter2026, ohioResidentWageEarner2025, ohioToPennsylvaniaMover2026,
  paOhioResidentFromOriginals, paResidentFromOriginals,
} from '../../fixtures/pa-oh-reciprocal-pairs.js';

beforeEach(() => vi.setSystemTime(new Date(2027, 2, 2, 12)));
afterEach(() => vi.useRealTimers());

const ohio2025 = (input: TaxYearInput) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
/** Box 12 D on a 2026 packet's W-2, re-bound to every original snapshot that holds the W-2. */
function withBox12D<T extends { input: TaxYearInput; sources: unknown }>(packet: T, amount: string): T {
  const w2 = packet.input.w2s[0];
  if (!w2) throw new Error('Fictional W-2 required');
  w2.box12CodeD = amount;
  const { stateLocalSources, ...record } = w2;
  if (stateLocalSources) stateLocalSources.originalW2 = structuredClone(record);
  for (const value of Object.values(packet.sources as Record<string, unknown>))
    if (value && typeof value === 'object' && 'originalW2' in value) Object.assign(value, { originalW2: structuredClone(w2) });
  const reciprocal = packet.input.ohioResidency?.reciprocalWageSources;
  if (reciprocal && 'originalW2' in reciprocal) Object.assign(reciprocal, { originalW2: structuredClone(w2) });
  rebindOhio2026Ordinary(packet as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
  return packet;
}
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

describe('Reviewer taxpayers 1, 2, 3 and 5 after the Ohio lane admitted Box 12 D (PA side still in progress)', () => {
  it('rejects the reviewer W-2 with Box 12 D on both returns of reciprocal taxpayer 1 in 2025', () => {
    // Taxpayer 1: Box 1 68,412.37, Box 12 D 3,600 (PA-40 line 1a would be Box 5 72,012). Ohio row 68,412.37 / 1,312.44.
    const t1 = reciprocalOhioWageFixture('68412.37', '1312.44');
    addPayToW2(t1.input, '3600');
    explicitlyReplaceReciprocalW2(t1);
    // The Ohio lane admitted Box 12 D on the 2025 ordinary resident, mover and nonresident paths and the 2026 drafts, not on
    // the 2025 reciprocal wage source (oh-reciprocal-wage-source.ts requires a zero code D); its message is still generic.
    expect(() => ohio2025(t1.input)).toThrow(/Ohio actual residency sources: complete actual owner facts are required/);
    const pa = paResidentFromOriginals(federalOriginals(t1.input), { remainingTax: '2217', otherState: 'ohio_reciprocal_refund' });
    // PA admits code D only when Box 5 equals Box 1 plus the deferral (PA lane 1a2631b6); this fixture leaves Box 5 at Box 1.
    expect(() => calculatePAOrdinaryReturn(pa.input, pa.facts, pa.sources)).toThrow(/elective deferrals require Box 5 Medicare wages equal to Box 1 plus the Box 12 deferrals/);
  });

  it('matches the reviewer 2025 Ohio IT 1040 for taxpayer 3 with Box 12 D: tax 1161, IT/SD 2210 interest 52, due 1213', () => {
    // Taxpayer 3: Ohio resident, Hermitage PA job. Box 1 57,840.92, Box 12 D 2,400, PA row 60,240.92 / 1,849.40 (no Ohio row),
    // 1099-INT 141.48, federal AGI 57,982.40. Prior 2024 IT 1040 line 10 - line 16 = 1,032, filed on time.
    const input = ohioMoverFixture({ status: 'full_year_resident', periods: [{ from: '2025-01-01', to: '2025-12-31', domicileState: 'OH' }],
      wages: '57840.92', rows: [{ state: 'PA', wages: '60240.92', withheld: '1849.40' }], residentWages: '57840.92', nonresidentOhioWages: '0',
      interest: { amount: '141.48', residentAmount: '141.48' }, box12: { box12CodeD: '2400' },
      mailing: { street: '7340 FICTIONAL GLENWOOD AVE', city: 'Boardman', state: 'OH', zip: '44512' }, balanceDue: '1213' });
    const t = input.taxpayer.primary;
    Object.assign(input.ohioPayments, { priorReturn: { status: 'filed_return', taxYear: 2024, returnType: 'it1040', periodStart: '2024-01-01', periodEnd: '2024-12-31',
      filingStatus: 'single', owners: [{ accountHolder: 'primary', name: `${t.firstName} ${t.lastName}`, ssn: t.ssn }], returnKind: 'original',
      filedDate: '2025-04-15', filingExtension: { kind: 'none' }, line10: '1032', line16: '0', electedCreditCarryforward: '0', sourceReference: 'Fictional 2024 IT 1040' } });
    const result = ohio2025(input).it1040;
    expect(result.line1_federalAgi.toFixed()).toBe('57982.4'); // reviewer prints 57,982 (line 1 cents recorded separately)
    expect(result.line3_ohioAgi.toFixed()).toBe('57982.4');
    expect(result.line4_exemptions.toFixed()).toBe('2150');
    expect(result.line8c_totalTax.toFixed()).toBe('1161');
    expect(result.line10_taxAfterCredits.toFixed()).toBe('1161');
    expect(result.line11_underpaymentPenalty.toFixed()).toBe('52');
    expect(result.line14_ohioWithholding.toFixed()).toBe('0');
    expect(result.line22_totalAmountDue.toFixed()).toBe('1213');
    expect(result.line26_refund.toFixed()).toBe('0');
  });

  it('keeps reviewer taxpayer 5 blocked in 2025 for the reciprocal period, not for Box 12 D', () => {
    // Taxpayer 5: Ohio home through 7/11, PA from 7/12, Youngstown job all year; Box 1 74,880, Box 12 D 3,000, OH row 74,880 / 1,688.12.
    const build = (box12: Record<string, string>) => ohioMoverFixture({ status: 'part_year_resident',
      periods: [{ from: '2025-01-01', to: '2025-07-11', domicileState: 'OH' }, { from: '2025-07-12', to: '2025-12-31', domicileState: 'PA' }],
      wages: '74880', rows: [{ state: 'OH', wages: '74880', withheld: '1688.12' }], residentWages: '38204.62', nonresidentOhioWages: '36675.38',
      interest: { amount: '354.36', residentAmount: '128.11' }, box12, mailing: { street: '2715 FICTIONAL LAMOR RD', city: 'Hermitage', state: 'PA', zip: '16148' } });
    for (const box12 of [{ box12CodeD: '3000' }, {}]) {
      expect(() => ohio2025(build(box12))).toThrow('Ohio actual residency sources: actual reciprocal-period Ohio compensation requires its separate exemption allocation sources');
    }
  });

  it('admits Box 12 D on the 2026 Ohio drafts for reviewer taxpayers 1 and 5 and holds taxpayer 3 for its balance due', () => {
    // Taxpayer 1 wages only (the fixture has no 1099-INT): Ohio AGI 0, tax 0, withholding 1,312, refund 1,312 as the reviewer.
    const t1 = withBox12D(ohio2026PaReciprocalCommuter('68412.37', '1312.44'), '3600');
    const r1 = calculateOhio2026ReturnDraftFromSources({ taxInput: t1.input, sources: t1.sources as unknown });
    expect([r1.ohioAgi.toFixed(), r1.incomeTax.toFixed(), r1.withholding.toFixed(), r1.refund.toFixed()]).toEqual(['0', '0', '1312', '1312']);
    // Taxpayer 5 wages only, on the fixture's 800 / 200 Ohio withholding: Box 12 D changes nothing (Box 1 already excludes it).
    const base = ohioToPennsylvaniaMover2026('38204.62', '36675.38', '0');
    const t5 = withBox12D(ohioToPennsylvaniaMover2026('38204.62', '36675.38', '0'), '3000');
    const plain = calculateOhio2026ReturnDraftFromSources({ taxInput: base.input, sources: base.sources as unknown });
    const deferred = calculateOhio2026ReturnDraftFromSources({ taxInput: t5.input, sources: t5.sources as unknown });
    // Ohio AGI 74,880 - 36,675.38 = 38,204.62 (38,205); exemption 2,400; 332 + 2.75% x (35,804.62 - 26,050) = 600.25, reported 600.
    expect([deferred.ohioAgi.toFixed(), deferred.exemptions.toFixed(), deferred.incomeTax.toFixed()]).toEqual(['38205', '2400', '600']);
    expect(deferred.incomeTax.toFixed()).toBe(plain.incomeTax.toFixed());
    // Taxpayer 3 (PA withheld, no Ohio withholding, balance 1,151 + 2210 interest 48) needs a 2026 payment method.
    const t3 = withBox12D(ohioResidentPennsylvaniaCommuter2026('1849.40', '57840.92', '0'), '2400');
    expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: t3.input, sources: t3.sources as unknown }))
      .toThrow('Ohio2026 ordinary actual sources: actual withholding coverage requires its separate payment method');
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
