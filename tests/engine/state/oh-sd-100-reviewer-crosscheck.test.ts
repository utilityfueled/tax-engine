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
import { bindSchoolDistrictFixture, type SchoolDistrictFixtureInput } from '../../fixtures/oh-school-district-sources.js';
import { withSpecificPayroll } from '../../fixtures/oh-sd-100-district-register.js';
import { b1, b3, b4a, b4b, payroll, unpaidBalance } from '../../fixtures/oh-sd-100-reviewer.js';

function calculate(input: SchoolDistrictFixtureInput) {
  return calculateOhioResidentReturn(buildOhioResidentReturnInput(input, calculateFederalTax(input), {}));
}
const sdLines = (input: SchoolDistrictFixtureInput) => {
  const s = calculate(input).sd100;
  if (!s) throw new Error('Expected SD 100');
  return [s.line1_ohioAgi, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions, s.line6_traditionalTax, s.line7_earnedIncomeTax,
    s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue, s.line21_refund].map(v => v.toFixed(0));
};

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

  it('OH SD reviewer B4a move with pay records identifies wages specifically', () => {
    // Reviewer B4a: 14 checks of 2,812.20 paid while in Wyoming = 39,370.80; L22 = round(39,370.80 - 2,150 x .5808) = 38,122; tax 477; 11 due.
    const result = calculate(withSpecificPayroll(b4a(), payroll('2812.20'))), s = result.sd100;
    if (!s) throw new Error('Expected SD 100');
    expect([s.line1_ohioAgi, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions, s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue, s.line21_refund].map(v => v.toFixed(0)))
      .toEqual(['67493', '67493', '2150', '65343', '477', '0', '477', '466', '11', '0']);
    expect(s.districtDetails.map(row => [row.districtNumber, row.residencyFactor.toFixed(4), row.taxBase.toFixed(0), row.grossTax.toFixed(0)])).toEqual([['3122', '0.5808', '38122', '477']]);
    expect(result.schoolDistrictSource?.methodVersion).toBe('oh-2025-sd100-timely-balance-sources-v1');
    expect(result.schoolDistrictSource?.residencySchedule?.map(row => [row.district.code, row.residentDays])).toEqual([['3122', 212], ['3101', 153]]);
  });

  it('OH SD reviewer B4a move without pay records keeps the proration alternative', () => {
    // Reviewer U-OH2 proration alternative: L22 = 65,343 x .5808 = 37,951; tax 474; 8 due (specific identification gives 477 and 11 due).
    const result = calculate(b4a()), s = result.sd100;
    if (!s) throw new Error('Expected SD 100');
    expect([s.line1_ohioAgi, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions, s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue, s.line21_refund].map(v => v.toFixed(0)))
      .toEqual(['67493', '67493', '2150', '65343', '474', '0', '474', '466', '8', '0']);
    expect(s.districtDetails.map(row => [row.districtNumber, row.residencyFactor.toFixed(4), row.taxBase.toFixed(0)])).toEqual([['3122', '0.5808', '37951']]);
    expect(result.schoolDistrictSource?.residencySchedule?.map(row => [row.district.code, row.residentDays])).toEqual([['3122', 212], ['3101', 153]]);
  });

  it('OH SD reviewer B4b two taxing districts with pay records', () => {
    // Reviewer B4b: Yellow Springs L22 24,114, tax 482; Athens L29/L32/L33 49,666, tax 497; L10 979; L11 497 + 480 = 977; 2 due.
    const result = calculate(unpaidBalance(withSpecificPayroll(b4b(), payroll('3104.10')))), s = result.sd100;
    if (!s) throw new Error('Expected SD 100');
    expect([s.line1_ohioAgi, s.line3_magi, s.line4_exemptions, s.line5_magiLessExemptions, s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue, s.line21_refund].map(v => v.toFixed(0)))
      .toEqual(['74498', '74498', '2150', '72348', '482', '497', '979', '977', '2', '0']);
    expect(s.districtDetails.map(row => [row.districtNumber, row.taxType, row.taxBase.toFixed(0), row.grossTax.toFixed(0)])).toEqual([['0502', 'earned_income', '49666', '497'], ['2907', 'traditional', '24114', '482']]);
    expect(result.schoolDistrictSource?.residencySchedule?.map(row => [row.district.code, row.residentDays])).toEqual([['0502', 243], ['2907', 122]]);
  });

  it.each([['2907', true], ['0502', false]] as const)('OH SD reviewer B4b balance payment names the first column-A district %s', (district, accepted) => {
    // Booklet p.58: the first school district number from column A; page 3 prints the traditional schedule (2907) first.
    const input = withSpecificPayroll(b4b(), payroll('3104.10'));
    Object.assign(input.ohioSchoolDistrict.payments, {
      currentTiming: { kind: 'filed', filedDate: '2026-04-10', asOfDate: '2026-04-10' },
      remainingTaxPayment: { status: 'actual_payment', sourceReference: 'PRIVATE-SD-BALANCE-RECEIPT', sourceFactsConfirmed: true, date: '2026-04-10', amountAppliedToTax: '2', currentOriginalReturnConfirmed: true,
        original: { accountName: `${input.taxpayer.primary.firstName} ${input.taxpayer.primary.lastName}`, accountSsn: input.taxpayer.primary.ssn, taxYear: 2025, returnType: 'sd100', districtCode: district, kind: 'balance', date: '2026-04-10', amount: '2', confirmationNumber: 'PRIVATE-SD-BALANCE-CONFIRMATION' } },
    });
    Object.assign(input.ohioSchoolDistrict.payments.account, { asOfDate: '2026-04-10', currentOriginalReturnPaymentCredited: '2' });
    bindSchoolDistrictFixture(input);
    if (accepted) expect(calculate(input).sd100?.line16_taxDue.toFixed(0)).toBe('2');
    else expect(() => calculate(input)).toThrow(/owner\/year\/district\/date contradicts/);
  });

  it('OH SD reviewer B4b two taxing districts without pay records prorates with truncated factors', () => {
    // Reviewer U-OH2 proration alternative: 980 / 3 due (reviewer factors .6658 / .3342). Product factors follow the Department
    // calculator: Athens 243/365 = .6657, line 29 = line 32 = round(74,498 x .6657 = 49,593.32) = 49,593, tax 496;
    // Yellow Springs .3342, line 22 = round(72,348 x .3342 = 24,178.70) = 24,179, tax 484. Same 980 / 3 due.
    const s = calculate(unpaidBalance(b4b())).sd100;
    if (!s) throw new Error('Expected SD 100');
    expect([s.line6_traditionalTax, s.line7_earnedIncomeTax, s.line10_totalLiability, s.line11_sdWithholding, s.line16_taxDue].map(v => v.toFixed(0))).toEqual(['484', '496', '980', '977', '3']);
    expect(s.districtDetails.map(row => [row.districtNumber, row.residencyFactor.toFixed(4), row.taxBase.toFixed(0)])).toEqual([['0502', '0.6657', '49593'], ['2907', '0.3342', '24179']]);
  });
});
