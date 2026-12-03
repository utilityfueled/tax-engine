/** Spec: state/oh-sd-100-district-register.yaml#non-wage-income-bases. Expected lines hand-derived from the 2025 booklet before running. */
import { describe, expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { bindSchoolDistrictFixture, schoolW2, type SchoolDistrictFixtureInput } from '../../fixtures/oh-school-district-sources.js';
import { withW2 } from "../../fixtures/oh-sd-100-reviewer.js";
import { CryptoIncomeInputSchema, Form1099NecSchema, ScheduleCInputSchema } from '@/models/inputs.js';
import { crestlineEarned, hillsdaleToWooster, talawandaTraditional } from '../../fixtures/oh-sd-100-district-register.js';
import { retireeCrestline, retireeTalawanda, reviewerB2, talawandaWithInterest, withInterest } from '../../fixtures/oh-sd-100-non-wage-income.js';

function calculate(input: SchoolDistrictFixtureInput) {
  return calculateOhioResidentReturn(buildOhioResidentReturnInput(input, calculateFederalTax(input), {}));
}
const lines = (input: SchoolDistrictFixtureInput) => {
  const s = calculate(input).sd100;
  if (!s) throw new Error('Expected SD 100');
  return { lines: [s.line1_ohioAgi, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions, s.line6_traditionalTax, s.line7_earnedIncomeTax,
    s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue, s.line21_refund].map(v => v.toFixed(0)),
    base: s.districtDetails.map(row => [row.districtNumber, row.taxType, row.taxBase.toFixed(0)]) };
};

describe('OH SD non-wage income', () => {
  const cases = [
    // [L1, L3, L4, L5, L6, L7, L10, L11, L16, L21]
    { kind: 'Talawanda traditional taxes bank interest', build: talawandaWithInterest,
      lines: ['81284', '81284', '1900', '79384', '794', '0', '794', '800', '0', '6'], base: [['0909', 'traditional', '79384']] },
    { kind: 'reviewer B2 Amanda-Clearcreek earned excludes bank interest', build: reviewerB2,
      lines: ['53594', '53594', '2150', '51444', '0', '1046', '1046', '1046', '0', '0'], base: [['2301', 'earned_income', '52310']] },
    { kind: 'retiree Talawanda traditional taxes the pension', build: retireeTalawanda,
      lines: ['42130', '42130', '2150', '39980', '400', '0', '400', '0', '400', '0'], base: [['0909', 'traditional', '39980']] },
    { kind: 'retiree Crestline earned does not tax the pension', build: retireeCrestline,
      lines: ['42130', '42130', '2150', '39980', '0', '0', '0', '0', '0', '0'], base: [['1704', 'earned_income', '0']] },
  ];
  it.each(cases)('OH SD non-wage income follows the district base: $kind', ({ build, lines: expected, base }) => {
    const input = build(), before = JSON.stringify(input);
    expect(lines(input)).toEqual({ lines: expected, base });
    expect(JSON.stringify(input)).toBe(before);
  });

  // Spec: state/oh-w2-paper-extensions.yaml#resident-two-employers-bank.
  it.each([
    { make: talawandaWithInterest, code: '0909', base: '34100', traditionalTax: '341', earnedTax: '0' },
    { make: reviewerB2, code: '2301', base: '35000', traditionalTax: '0', earnedTax: '700' },
  ])('uses both wages and the verified district treatment of bank interest in $code', ({ make, code, base, traditionalTax, earnedTax }) => {
    const input = withInterest(withW2(make(), {
      wages: '17500', fitw: '1000', stateWithheld: '300', localWages: '17500', localWithheld: '400',
    }), '1500.01');
    const first = schoolW2(input);
    Object.assign(first, { socialSecurityWithheld: '1085', medicareWithheld: '253.75' });
    const second = structuredClone(first);
    second.employer = { ...first.employer, name: 'FICTIONAL SECOND SCHOOL DISTRICT EMPLOYER', ein: '91-0000303' };
    const secondState = second.stateLocalSources?.stateRows[0];
    const coverage = input.ohioSchoolDistrict.w2Sources[0];
    const wages = input.ohioResidency.owners[0]?.amounts?.wages;
    if (!coverage || !secondState || !wages) throw new Error('The fixture requires an employer, residency wages and school rows');
    secondState.employerStateID = 'PRIVATE-OH-SECOND-SCHOOL-EMPLOYER';
    input.w2s.push(second);
    input.ohioSchoolDistrict.w2Sources.push({ ...structuredClone(coverage), w2Index: 1, sourceReference: 'PRIVATE-SECOND-SCHOOL-W2' });
    Object.assign(wages, { federalAmount: '35000', residentAmount: '35000' });
    bindSchoolDistrictFixture(input);

    const result = calculate(input);
    expect(result.sd100?.districtDetails.map(row => [row.districtNumber, row.taxBase.toFixed(0)])).toEqual([[code, base]]);
    const s = result.sd100!;
    expect([s.line1_ohioAgi, s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line11_sdWithholding].map(v => v.toFixed(0)))
      .toEqual(['36500', traditionalTax, earnedTax, '800']);
  });

  const reject = (mutate: (input: SchoolDistrictFixtureInput) => void, build: () => SchoolDistrictFixtureInput = talawandaWithInterest) => {
    const input = build(); mutate(input); bindSchoolDistrictFixture(input); return input;
  };
  const rejections: Array<[string, () => SchoolDistrictFixtureInput, RegExp]> = [
    ['tax-exempt interest on the 1099-INT', () => reject(f => Object.assign(f.form1099Int?.[0] ?? {}, { taxExemptInterest: '10', privateActivityBondInterest: '0' })), /ordinary taxable interest|tax-exempt interest requires/],
    ['Ohio tax withheld on the 1099-INT', () => reject(f => Object.assign(f.form1099Int?.[0] ?? {}, { state: 'OH', stateWithheld: '5' })), /ordinary taxable interest/],
    ['interest without its classification', () => reject(f => { Reflect.deleteProperty(f.ohioSchoolDistrict.income, 'ordinaryInterest1099IntConfirmed'); }), /interest.*classification|confirm/],
    ['an early pension distribution code', () => reject(f => Object.assign(f.form1099R?.[0] ?? {}, { distributionCode: '1' }), retireeTalawanda), /code 7/],
    ['school district tax withheld on the 1099-R', () => reject(f => Object.assign(f.form1099R?.[0] ?? {}, { localTaxWithheld: '50', locality: '0909' }), retireeTalawanda), /code 7/],
    ['a taxable amount below the gross distribution', () => reject(f => Object.assign(f.form1099R?.[0] ?? {}, { taxableAmount: '40000' }), retireeTalawanda), /code 7/],
    ['interest with an in-Ohio move', () => withInterest(hillsdaleToWooster(), '100'), /separate method/],
  ];
  it.each(rejections)('OH SD non-wage income rejects %s', (_label, build, message) => {
    const input = build();
    expect(() => calculate(input)).toThrow(message);
  });

  // Spec: state/oh-sd-100-district-register.yaml#stale-confirmations.
  const selfEmployed: Array<[string, () => SchoolDistrictFixtureInput]> = [
    ['a Schedule C in the earned-income Crestline district', () => { const f = crestlineEarned(); f.scheduleC = ScheduleCInputSchema.parse({ accountHolder: 'primary', businessName: 'FICTIONAL CRESTLINE REPAIR', accountingMethod: 'cash', grossReceipts: '10000', expenses: {} }); bindSchoolDistrictFixture(f); return f; }],
    ['a 1099-NEC in the earned-income Crestline district', () => { const f = crestlineEarned(); f.form1099Nec = [Form1099NecSchema.parse({ payer: 'FICTIONAL CLIENT', nonemployeeCompensation: '3000' })]; bindSchoolDistrictFixture(f); return f; }],
    ['a business crypto mining activity in Crestline', () => { const f = crestlineEarned(); f.cryptoIncome = CryptoIncomeInputSchema.parse({ isMiningBusiness: true }); bindSchoolDistrictFixture(f); return f; }],
    ['a Schedule C in the traditional Talawanda district', () => { const f = talawandaTraditional(); f.scheduleC = ScheduleCInputSchema.parse({ accountHolder: 'primary', businessName: 'FICTIONAL OXFORD DESIGN', accountingMethod: 'cash', grossReceipts: '10000', expenses: {} }); bindSchoolDistrictFixture(f); return f; }],
  ];
  it.each(selfEmployed)('OH SD holds %s beside the confirmed no-self-employment scope', (_label, build) => {
    const input = build();
    expect(input.ohioSchoolDistrict.income.noSelfEmploymentIncomeConfirmed).toBe(true);
    // The Ohio IT residency source holds a Schedule C or F first with its own message; the SD source holds the rest.
    expect(() => calculate(input)).toThrow(/contradict the confirmed no self-employment income|confirmed no business income conflicts with the Schedule C or Schedule F originals/);
  });
});
