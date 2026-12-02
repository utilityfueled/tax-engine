/** Spec: state/oh-sd-100-district-register.yaml#married-filing-jointly and #married-filing-jointly-holds.
 * Expected amounts hand-derived from the final 2025 IT 1040/SD 100 booklet before running.
 */
import { describe, expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { Form1099IntSchema } from '@/models/inputs.js';
import type { SchoolDistrictFixtureInput } from '../../fixtures/oh-school-district-sources.js';
import { hillsdaleToWooster, talawandaTraditional } from '../../fixtures/oh-sd-100-district-register.js';
import { crestlineCouple, fictionalSpouse, marryCohort, rebindMarried, talawandaCouple } from '../../fixtures/oh-sd-100-married.js';

function calculate(input: SchoolDistrictFixtureInput) {
  return calculateOhioResidentReturn(buildOhioResidentReturnInput(input, calculateFederalTax(input), {}));
}
const text = (value: { toFixed: (digits: number) => string }) => value.toFixed(0);
type Owner = { accountHolder: string; status: string; periods: Array<{ from: string; to: string; domicileState: string }> };
const spouseOwner = (input: SchoolDistrictFixtureInput) => {
  const owner = (input.ohioResidency.owners as Owner[]).find(row => row.accountHolder === 'spouse');
  if (!owner) throw new Error('Fictional spouse owner missing');
  return owner;
};
const spouseFacts = (input: SchoolDistrictFixtureInput) => Reflect.get(input.ohioSchoolDistrict, 'spouse') as { originalTaxpayer: typeof fictionalSpouse };

describe('OH SD 100 married filing jointly, one district, full year', () => {
  // Talawanda 0909 traditional 1.00%. Line 1 = 50,000 + 30,000 = 80,000; MAGI 80,000 is in the $40,001-$80,000 tier,
  // so line 4 = 2 x 2,150 = 4,300; line 5 = 75,700 = line 22 = line 23; tax 757; withholding 500 + 300 = 800; refund 43.
  it('OH SD married couple in Talawanda computes the hand-derived joint traditional refund', () => {
    const result = calculate(talawandaCouple()), s = result.sd100;
    if (!s) throw new Error('Expected SD 100');
    expect(result.it1040.line4_exemptions.toFixed(0)).toBe('4300');
    expect([s.line1_ohioAgi, s.line2_businessIncomeDeduction, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions].map(text))
      .toEqual(['80000', '0', '80000', '4300', '75700']);
    expect(s.districtDetails.map(row => [row.districtNumber, row.taxType, row.taxBase.toFixed(0), row.grossTax.toFixed(0)]))
      .toEqual([['0909', 'traditional', '75700', '757']]);
    expect([s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line8_totalTaxAfterCredits, s.line10_totalLiability, s.line11_sdWithholding, s.line19_overpayment, s.line21_refund].map(text))
      .toEqual(['757', '0', '757', '757', '800', '43', '43']);
    expect(result.schoolDistrictSource?.methodVersion).toBe('oh-2025-sd100-ordinary-sources-v1');
    expect(result.it1040.line14_ohioWithholding.toFixed(0)).toBe('3000');
  });

  // Crestline 1704 earned 0.25%. Line 29 = both spouses' wages 80,000; line 31 80,000; line 32 = line 3 = 80,000;
  // line 33 80,000; tax 200; withholding 150 + 100 = 250; refund 50.
  it('OH SD married couple in Crestline computes the hand-derived joint earned-income refund', () => {
    const result = calculate(crestlineCouple()), s = result.sd100, income = result.schoolDistrictSource?.residentIncome;
    if (!s || !income) throw new Error('Expected SD 100');
    expect([income.line29, income.line30, income.line31, income.line32, income.line33].map(text)).toEqual(['80000', '0', '80000', '80000', '80000']);
    expect(s.districtDetails.map(row => [row.districtNumber, row.taxType, row.taxBase.toFixed(0), row.grossTax.toFixed(0)]))
      .toEqual([['1704', 'earned_income', '80000', '200']]);
    expect([s.line4_exemptions, s.line5_magiLessExemptions, s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line8_totalTaxAfterCredits, s.line11_sdWithholding, s.line19_overpayment, s.line21_refund].map(text))
      .toEqual(['4300', '75700', '0', '200', '200', '250', '50', '50']);
  });
});

const holds: Array<[string, () => SchoolDistrictFixtureInput, RegExp]> = [
  ['a spouse with a different residence calendar', () => rebindMarried(talawandaCouple(), input => {
    Object.assign(spouseOwner(input), { status: 'part_year_resident', periods: [{ from: '2025-01-01', to: '2025-06-30', domicileState: 'VA' }, { from: '2025-07-01', to: '2025-12-31', domicileState: 'OH' }] });
  }), /spouses with different residence calendars/],
  ['a spouse who is 65 or older', () => rebindMarried(talawandaCouple(), input => {
    const born = '1958-03-01';
    if (input.taxpayer.spouse) input.taxpayer.spouse.dateOfBirth = born;
    spouseFacts(input).originalTaxpayer.dateOfBirth = born;
  }), /senior/],
  ['dependents', () => rebindMarried(talawandaCouple(), input => {
    input.taxpayer.dependents = [{ firstName: 'Riley', lastName: 'School', ssn: '900-70-0911', relationship: 'son', dateOfBirth: '2016-05-05', monthsLivedWithYou: 12,
      qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false }];
  }), /dependents need their separate method/],
  ['married filing separately', () => rebindMarried(talawandaTraditional(), input => {
    input.taxpayer.filingStatus = 'married_filing_separately';
    input.taxpayer.spouse = { ...fictionalSpouse };
  }), /the first single primary ordinary cohort requires its separate actual owner method/],
  ['a missing spouse source identity', () => rebindMarried(talawandaCouple(), input => {
    Reflect.deleteProperty(input.ohioSchoolDistrict, 'spouse');
  }), /spouse identity/],
  ['a spouse source identity that differs from the return', () => rebindMarried(talawandaCouple(), input => {
    spouseFacts(input).originalTaxpayer.ssn = '900-70-0999';
  }), /spouse identity/],
  ['spouse interest income', () => rebindMarried(talawandaCouple(), input => {
    input.form1099Int = [Form1099IntSchema.parse({ taxYear: 2025, payer: 'FICTIONAL SAVINGS BANK', accountHolder: 'spouse', interestIncome: '100' })];
    Object.assign(input.ohioSchoolDistrict.income, { ordinaryInterest1099IntConfirmed: true });
    Object.assign(Reflect.get(Reflect.get(spouseOwner(input), 'amounts') as object, 'interestDividends') as object, { federalAmount: '100', residentAmount: '100' });
  }), /married couple's non-W-2 income needs its separate method/],
  ['an in-Ohio move', () => marryCohort(hillsdaleToWooster(),
    { wages: '50000', fitw: '5000', stateWithheld: '1800', localWithheld: '600' }, { wages: '30000', fitw: '3000', stateWithheld: '1200', localWithheld: '400' }),
  /married couple's move or part-year calendar needs its separate method/],
  ['a couple where only the taxpayer has a W-2', () => rebindMarried(talawandaCouple(), input => {
    input.w2s.pop();
    input.ohioSchoolDistrict.w2Sources.pop();
    Object.assign(Reflect.get(Reflect.get(spouseOwner(input), 'amounts') as object, 'wages') as object, { federalAmount: '0', residentAmount: '0' });
  }), /a joint return needs a W-2 for each spouse in this method/],
  ['joint estimated payments', () => rebindMarried(talawandaCouple(), input => {
    const p = input.ohioSchoolDistrict.payments, ssn = input.taxpayer.primary.ssn;
    p.paymentRows = [{ sourceId: 'PRIVATE-SD-ESTIMATE-1', sourceReference: 'PRIVATE-SD-RECEIPT-1', accountHolder: 'primary', taxYear: 2025, returnType: 'sd100', kind: 'estimated',
      date: '2025-04-15', amount: '100', appliedToThisReturnConfirmed: true,
      original: { accountName: 'Avery School', accountSsn: ssn, taxYear: 2025, returnType: 'sd100', kind: 'estimated', date: '2025-04-15', amount: '100', confirmationNumber: 'PRIVATE-SD-CASH-1' } }];
    p.account.estimatedPaymentsCredited = '100';
  }), /joint SD 100 estimated, prior-year and balance payment accounts need their separate married method/],
];

describe('OH SD 100 married filing jointly holds', () => {
  it.each(holds)('OH SD married couple holds %s', (_kind, build, message) => {
    expect(() => calculate(build())).toThrow(message);
  });
});
