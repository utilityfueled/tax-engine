/** Spec: state/oh-sd-100-district-register.yaml#reviewer-crosscheck.
 * Facts and expected lines from the independent reviewer worksheet (expected.md, Part B, prepared 2026-12-02
 * without reading this code). Cohorts the product does not admit are pinned as explicit rejections.
 */
import { describe, expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import Decimal from 'decimal.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { calculateOhioSD100 } from '@/engine/state/oh-sd-100.js';
import { bindSchoolDistrictFixture, schoolW2, schoolW2Packet, type SchoolDistrictFixtureInput } from '../../fixtures/oh-school-district-sources.js';
import { ohioDistrictCohortFixture, ohioInStateMoveFixture } from '../../fixtures/oh-sd-100-district-register.js';

function calculate(input: SchoolDistrictFixtureInput) {
  return calculateOhioResidentReturn(buildOhioResidentReturnInput(input, calculateFederalTax(input), {}));
}
/** Re-points the W-2 originals at the reviewer's boxes. */
function withW2(input: SchoolDistrictFixtureInput, box: { wages: string; fitw: string; stateWithheld: string; localWages: string; localWithheld: string }) {
  const w2 = schoolW2(input), packet = schoolW2Packet(input), state = packet.stateRows[0], local = packet.localRows[0];
  if (!state || !local) throw new Error('Fictional rows missing');
  Object.assign(w2, { wages: box.wages, federalWithheld: box.fitw, socialSecurityWages: box.wages, medicareWages: box.wages,
    stateWages: box.wages, stateTaxWithheld: box.stateWithheld, localWages: box.localWages, localTaxWithheld: box.localWithheld });
  Object.assign(state, { wages: box.wages, withheld: box.stateWithheld });
  Object.assign(local, { wages: box.localWages, withheld: box.localWithheld });
  const amounts = (input.ohioResidency as { owners: Array<{ amounts?: { wages?: Record<string, string> } }> }).owners[0]?.amounts?.wages;
  if (amounts) Object.assign(amounts, { federalAmount: box.wages, residentAmount: box.wages });
  bindSchoolDistrictFixture(input);
  return input;
}
const sdLines = (input: SchoolDistrictFixtureInput) => {
  const s = calculate(input).sd100;
  if (!s) throw new Error('Expected SD 100');
  return [s.line1_ohioAgi, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions, s.line6_traditionalTax, s.line7_earnedIncomeTax,
    s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue, s.line21_refund].map(v => v.toFixed(0));
};

/** SD balance not yet paid: the account shows nothing credited for this original. */
function unpaidBalance(input: SchoolDistrictFixtureInput) {
  Object.assign(input.ohioSchoolDistrict.payments, { remainingTaxPayment: { status: 'unpaid', sourceReference: 'PRIVATE-EXPLICIT-SD-BALANCE-UNPAID', sourceFactsConfirmed: true } });
  Object.assign(input.ohioSchoolDistrict.payments.account, { currentOriginalReturnPaymentCredited: '0' });
  bindSchoolDistrictFixture(input);
  return input;
}
const wyoming = { code: '3122', name: 'Wyoming CSD', city: 'Wyoming', zip: '45215' };
// Deviations from the reviewer's boxes, none of which changes an SD 100 line the reviewer derived:
// Box 1/16 wages are the federal whole-dollar amounts (the Ohio IT 1040 lane's source path does not admit cents wages yet),
// and Box 17 is 3000 so the separate IT 1040 stays a refund (the reviewer left the IT 1040 out of scope). Box 18/19 cents are kept.
const b1 = () => unpaidBalance(withW2(ohioDistrictCohortFixture({ residence: wyoming, withheldFor: { code: '3122', locality: '3122' }, withheld: '822.18' }),
  { wages: '68450', fitw: '6120.00', stateWithheld: '3000.00', localWages: '68450.37', localWithheld: '822.18' }));
const b3 = () => withW2(ohioDistrictCohortFixture({ residence: { code: '2516', name: 'Worthington CSD', city: 'Worthington', zip: '43085' },
  withheldFor: { code: '2101', locality: '2101' }, withheld: '445.67' }), { wages: '61830', fitw: '5220.00', stateWithheld: '3000.00', localWages: '61830.44', localWithheld: '445.67' });
const b4a = () => unpaidBalance(withW2(ohioInStateMoveFixture({ prior: wyoming, current: { code: '3101', name: 'Cincinnati PSD', city: 'Cincinnati', zip: '45202' },
  through: '2025-07-31', withheldFor: { code: '3122', locality: '3122' }, withheld: '466.10' }), { wages: '67493', fitw: '6030.00', stateWithheld: '3000.00', localWages: '39370.80', localWithheld: '466.10' }));
const b4b = () => withW2(ohioInStateMoveFixture({ prior: { code: '0502', name: 'Athens CSD', city: 'Athens', zip: '45701' }, current: { code: '2907', name: 'Yellow Springs EVSD', city: 'Yellow Springs', zip: '45387' },
  through: '2025-08-31', withheldFor: { code: '0502', locality: '0502' }, withheld: '496.66' }), { wages: '74498', fitw: '6700.00', stateWithheld: '3000.00', localWages: '49665.60', localWithheld: '496.66' });

describe('OH SD reviewer cross-check', () => {
  it('OH SD reviewer B1 Wyoming traditional full year matches with cents rounded per line', () => {
    // Reviewer: L1 68,450; L3 68,450; L4 2,150; L5 66,300; L6 829; L7 0; L10 829; L11 822; L16 7; L21 0.
    expect(sdLines(b1())).toEqual(['68450', '68450', '2150', '66300', '829', '0', '829', '822', '7', '0']);
  });

  it('OH SD reviewer B2 earned base excludes interest by the calculator rule', () => {
    // Not admitted through actual sources: the SD source method is W-2 only and rejects any other income original.
    // Reviewer: MAGI 53,594 includes interest; L29 52,310; L32 53,594; L33 52,310; L35 1,046.
    const s = calculateOhioSD100({ taxYear: 2025, ohioAgi: new Decimal(53594), businessIncomeDeduction: new Decimal(0), exemptionAmount: new Decimal(2150), isSenior: false,
      districts: [{ districtNumber: '2301', taxType: 'earned_income', rate: '0.0200', residencyFactor: 1, wages: new Decimal(52310), netSelfEmployment: new Decimal(0) }],
      sdWithholding: new Decimal(1046), estimatedPayments: new Decimal(0) });
    expect([s.line5_magiLessExemptions, s.districtDetails[0]?.taxBase, s.line7_earnedIncomeTax, s.line16_taxDue, s.line21_refund].map(v => v?.toFixed(0))).toEqual(['51444', '52310', '1046', '0', '0']);
  });

  it('OH SD reviewer B3 non-taxing Worthington refunds the Big Walnut withholding', () => {
    // Reviewer: L1 61,830; L5 59,680; L6-L10 0; L11 446; L21 refund 446.
    expect(sdLines(b3())).toEqual(['61830', '61830', '2150', '59680', '0', '0', '0', '446', '0', '446']);
  });

  it('OH SD reviewer B4a move uses the reviewer proration alternative', () => {
    // Reviewer U-OH2 proration alternative: L22 = 65,343 x .5808 = 37,951; tax 474; 8 due (specific identification gives 477 and 11 due).
    const result = calculate(b4a()), s = result.sd100;
    if (!s) throw new Error('Expected SD 100');
    expect([s.line1_ohioAgi, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions, s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue, s.line21_refund].map(v => v.toFixed(0)))
      .toEqual(['67493', '67493', '2150', '65343', '474', '0', '474', '466', '8', '0']);
    expect(s.districtDetails.map(row => [row.districtNumber, row.residencyFactor.toFixed(4), row.taxBase.toFixed(0)])).toEqual([['3122', '0.5808', '37951']]);
    expect(result.schoolDistrictSource?.residencySchedule?.map(row => [row.district.code, row.residentDays])).toEqual([['3122', 212], ['3101', 153]]);
  });

  it('OH SD reviewer B4b move between two taxing districts is blocked on the factor rounding rule', () => {
    // Reviewer: 979 liability, 977 withheld, 2 due (specific identification); 980 / 3 due prorated. 243/365 rounds to .6658, truncates to .6657.
    expect(() => calculate(b4b())).toThrow(/factor-rounding decision/);
  });
});
