/** Spec: spec/state/oh-cents-source-rounding.yaml. Every expected amount was derived by hand from the 2025 booklet first. */
import { describe, expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { ohioMoverFixture } from '../../fixtures/oh-mover-official-review.js';
import { centsMover, centsResident, rebind, reviewerTp5, type Input } from '../../fixtures/oh-cents-source-rounding.js';

function ohio(input: Input) {
  const result = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
  const l = result.it1040;
  return { result, lines: {
    L1: l.line1_federalAgi.toFixed(), L3: l.line3_ohioAgi.toFixed(), L4: l.line4_exemptions.toFixed(), L5: l.line5_ohioTaxableIncome.toFixed(),
    L7: l.line7_taxableNonbusinessIncome.toFixed(), L8a: l.line8a_nonbusinessTax.toFixed(), L8c: l.line8c_totalTax.toFixed(), L9: l.line9_nonrefundableCredits.toFixed(),
    L10: l.line10_taxAfterCredits.toFixed(), L14: l.line14_ohioWithholding.toFixed(), L20: l.line20_taxDue.toFixed(), L22: l.line22_totalAmountDue.toFixed(), L26: l.line26_refund.toFixed() } };
}

describe('OH cents reviewer TP5 family', () => {
  it.each([
    ['TP5', ['58214.90', '41377.25', '1050.00', '690.40', '4900.00', '2700.00', '307'],
      { L1: '99592', L3: '99592', L4: '7600', L5: '91992', L7: '91992', L8a: '2155', L8c: '2155', L9: '108', L10: '2047', L14: '1740', L20: '307', L22: '307', L26: '0' }, '108'],
    ['TP5-B80000', ['46812.40', '33187.60', '820.00', '505.20', '3600.00', '1900.00', '105'],
      { L1: '80000', L3: '80000', L4: '8600', L5: '71400', L7: '71400', L8a: '1589', L8c: '1589', L9: '159', L10: '1430', L14: '1325', L20: '105', L22: '105', L26: '0' }, '159'],
    ['TP5-B80001', ['46812.40', '33188.35', '820.00', '505.20', '3600.00', '1900.00', '130'],
      { L1: '80001', L3: '80001', L4: '7600', L5: '72401', L7: '72401', L8a: '1617', L8c: '1617', L9: '162', L10: '1455', L14: '1325', L20: '130', L22: '130', L26: '0' }, '162'],
  ] as const)('OH cents reviewer %s reaches the reviewer 2025 figures', (_label, [p, s, pw, sw, pf, sf, due], expected, joint) => {
    const { result, lines } = ohio(reviewerTp5(p, s, pw, sw, pf, sf, due));
    expect(lines).toEqual(expected);
    expect(result.scheduleOfCredits.line12_jointFilingCredit.toFixed()).toBe(joint);
  });
});

it('OH cents single resident rounds line 1 once and each withholding row', () => {
  const { lines } = ohio(rebind(ohioMoverFixture(centsResident)));
  expect(lines).toEqual({ L1: '42716', L3: '42716', L4: '2150', L5: '40566', L7: '40566', L8a: '741', L8c: '741', L9: '0', L10: '741', L14: '662', L20: '79', L22: '79', L26: '0' });
});

it('OH cents mover rounds the IT NRC line totals and the withholding row', () => {
  const { result, lines } = ohio(ohioMoverFixture(centsMover));
  expect(lines).toEqual({ L1: '61401', L3: '61401', L4: '2150', L5: '59251', L7: '59251', L8a: '1255', L8c: '1255', L9: '503', L10: '752', L14: '801', L20: '0', L22: '0', L26: '49' });
  const nrc = result.nonresidentCreditResult;
  if (!nrc) throw new Error('IT NRC expected');
  expect([nrc.line1, nrc.line9, nrc.line10, nrc.line15, nrc.line16, nrc.line17, nrc.line18, nrc.line19, nrc.line20].map(value => value.toFixed()))
    .toEqual(['36600', '36600', '200', '200', '61401', '36800', '24601', '0.4006', '503']);
});

describe('OH cents source binding', () => {
  it.each([
    ['an owner wage allocation one cent below the W-2', (input: Input) => {
      const owner = input.ohioResidency.owners[0];
      if (!owner) throw new Error('owner required');
      Object.assign(owner.amounts.wages, { federalAmount: '61000.74', residentAmount: '36600.34' });
    }],
    ['a pre-rounded federal wage allocation', (input: Input) => {
      const owner = input.ohioResidency.owners[0];
      if (!owner) throw new Error('owner required');
      Object.assign(owner.amounts.wages, { federalAmount: '61001', residentAmount: '36600' });
    }],
  ] as const)('OH cents allocations still reject %s', (_label, change) => {
    const input = ohioMoverFixture(centsMover);
    change(input);
    rebind(input);
    expect(() => ohio(input)).toThrow('Ohio actual residency sources: actual owner wages source amounts do not reconcile');
  });
});
