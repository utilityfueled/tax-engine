// Spec: state/oh-whole-dollar-thresholds.yaml#independent-credit-inputs and #mixed-retirement-income.
import { expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioIT1040 } from '@/engine/state/oh-it-1040.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { calculateOhioScheduleOfCredits } from '@/engine/state/oh-schedule-credits.js';
import { roundDollar } from '@/utils/decimal.js';
import { ohioMoverFixture } from '../../fixtures/oh-mover-official-review.js';
import { retireeShape } from '../../fixtures/oh-retiree-official-review.js';

const single = { taxYear: 2025, filingStatus: 'single' as const, exemptions: 1 };

it('direct 2025 credit and exemption thresholds use reported figures', () => {
  const retiree = calculateOhioResidentReturn({ ...single, federalAgi: '48000', retirementIncome: '8000.40' });
  expect(retiree.scheduleOfCredits.line2_retirementIncomeCredit.toFixed()).toBe('130');
  const simple = calculateOhioResidentReturn({ ...single, federalAgi: '40000.40' });
  expect(simple.it1040.line1_federalAgi.toFixed()).toBe('40000');
  expect(simple.it1040.line4_exemptions.toFixed()).toBe('2400');
});

it('direct 2025 credit schedule uses Ohio MAGI less exemptions for senior and retirement eligibility', () => {
  const income = { ...single, federalAgi: '101900', magi: '101900', taxBeforeCredits: '2400', isSenior: true, retirementIncome: '8000' };
  for (const [magiLessExemptions, retirement, senior] of [['99999.49','130','50'], ['99999.50','0','0'], ['99999.60','0','0']] as const) {
    const result = calculateOhioScheduleOfCredits({ ...income, magiLessExemptions }, 'reported');
    expect([result.line2_retirementIncomeCredit.toFixed(), result.line4_seniorCitizenCredit.toFixed()]).toEqual([retirement, senior]);
  }
  const priorYear = calculateOhioScheduleOfCredits({ ...income, taxYear: 2024, magiLessExemptions: '99999.60' });
  expect(priorYear.line4_seniorCitizenCredit.toFixed()).toBe('50');
});

it('the direct IT 1040 adds the separately reported adjustment and business deduction lines', () => {
  const it = calculateOhioIT1040({ ...single, federalAgi: '39999.40', additions: '1.40', deductions: '1.40', businessIncomeDeduction: '1.40' }, 'reported');
  expect([it.line1_federalAgi, it.magi, it.line4_exemptions].map(value => value.toFixed())).toEqual(['39999', '40000', '2400']);
});

it('a pension and traditional IRA feed distinct federal lines and one Ohio retirement credit', () => {
  const input = ohioMoverFixture({ ...retireeShape, balanceDue: undefined, pension: { gross: '4000.40', ohioWithheld: '0', federalWithheld: '0' } });
  // This independently supplied federal input exercises the Ohio adapter without a residency or payment allocation.
  const { ohioResidency: _residency, ohioPayments: _payments, ...federalInput } = input;
  const pension = federalInput.form1099R?.[0];
  if (!pension) throw new Error('Fictional pension expected');
  federalInput.form1099R = [pension, { ...pension, payer: 'FICTIONAL IRA CUSTODIAN', payerTin: '90-7000710',
    iraSepSimple: true, iraBasisConfirmedZero: true }];
  const federal = calculateFederalTax(federalInput);
  expect([federal.iraDistributionsTaxable, federal.pensionDistributionsTaxable].map(x => roundDollar(x).toFixed())).toEqual(['4000', '4000']);
  const adapted = buildOhioResidentReturnInput(federalInput, federal);
  expect(adapted.retirementIncome?.toString()).toBe('8001');
  expect(calculateOhioResidentReturn(adapted).scheduleOfCredits.line2_retirementIncomeCredit.toFixed()).toBe('200');
});

it('the care and tuition thresholds use separately reported Ohio MAGI and federal AGI', () => {
  const result = calculateOhioScheduleOfCredits({ ...single, federalAgi: '49999.60', magi: '39999.60', magiLessExemptions: '37600',
    taxBeforeCredits: '2000', federal2441Line9c: '200', federal2441Line11: '200', noncharteredSchoolTuition: '1600' }, 'reported');
  expect([result.line6_childDependentCareCredit.toFixed(), result.line16_noncharteredSchoolTuitionCredit.toFixed()]).toEqual(['0', '1500']);
});

it('distinguishes exact MAGI from Ohio reported form inputs at the statutory ceiling', () => {
  for (const [federalAgi, exact, reported] of [
    ['749999.49', '1900', '1900'], ['749999.50', '1900', '0'], ['749999.99', '1900', '0'], ['750000', '0', '0'],
  ] as const) {
    const taxpayer = { ...single, federalAgi };
    expect(calculateOhioIT1040(taxpayer).line4_exemptions.toFixed()).toBe(exact);
    expect(calculateOhioIT1040(taxpayer, 'reported').line4_exemptions.toFixed()).toBe(reported);
    expect(calculateOhioResidentReturn(taxpayer, 'exact').it1040.line4_exemptions.toFixed()).toBe(exact);
    expect(calculateOhioResidentReturn(taxpayer).it1040.line4_exemptions.toFixed()).toBe(reported);
    const joint = { ...taxpayer, filingStatus: 'married_filing_jointly' as const, exemptions: 2,
      magi: federalAgi, magiLessExemptions: '746199', taxBeforeCredits: '10000',
      primaryQualifyingIncome: '500', spouseQualifyingIncome: '500' };
    expect(calculateOhioScheduleOfCredits(joint).line12_jointFilingCredit.toFixed()).toBe(exact === '0' ? '0' : '500');
    expect(calculateOhioScheduleOfCredits(joint, 'reported').line12_jointFilingCredit.toFixed()).toBe(reported === '0' ? '0' : '500');
  }
});
