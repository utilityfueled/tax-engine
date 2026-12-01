// Spec: spec/federal/taxable-state-refund-recoveries.yaml.
import{it,expect,vi}from'vitest';
vi.mock('@/models/constants.js',async original=>{const real=await original<typeof import('@/models/constants.js')>();const{FEDERAL_2026_CONSTANTS}=await import('@/models/federal-2026-indexed.js');return{...real,getConstants:(year:number)=>year===2026?FEDERAL_2026_CONSTANTS:real.getConstants(year)};});
import{calculateFederalTax}from'@/engine/federal.js';
import{calculateFederalTax as calculatePublicFederalTax,parseInput}from'@/index.js';
import{calculateStateLocalIncomeTaxDeduction}from'@/engine/forms/state-local-income-tax-deduction.js';
import{getRulePack}from'@/models/rule-pack-metadata.js';
import{refundInput,multiOriginRefundInput,refundPayment,refundSource,refundYearFacts}from'../fixtures/taxable-state-refund-recoveries.js';
it('transfers300 toSchedule1 and reduces actual current payments1000 to900 once',()=>{
 const input=refundInput(),original=structuredClone(input),result=calculateFederalTax(input);expect(result.schedule1?.taxableRefunds.toFixed()).toBe('300');expect(result.agi.toFixed()).toBe('50300');expect(calculateStateLocalIncomeTaxDeduction(input).currentYearRefunds.toFixed()).toBe('100');expect(calculateStateLocalIncomeTaxDeduction(input).total.toFixed()).toBe('900');expect(result.form1099G?.refundSources.reduce((sum,x)=>sum.plus(x.amount),result.agi.times(0)).toFixed()).toBe('400');expect(input).toEqual(original);
});
it('transfers different historical years once without opening the2026 public gate',()=>{
 const input=multiOriginRefundInput(),original=structuredClone(input),result=calculateFederalTax(input);expect(result.schedule1?.taxableRefunds.toFixed()).toBe('900');expect(result.agi.toFixed()).toBe('50900');expect(getRulePack(2026).calculationStatus).toBe('incomplete');expect(getRulePack(2026).filingQualified).toBe(false);expect(input).toEqual(original);
});

// Spec: spec/federal/taxable-state-refund-recoveries.yaml#2026-observed-receipt.
it('holds dated 2026 state tax refunds until actually observed', () => {
  vi.setSystemTime(new Date(2026, 8, 20, 12));
  try {
    const original = multiOriginRefundInput();
    const input = parseInput(JSON.parse(JSON.stringify(original)));
    expect(() => calculatePublicFederalTax(input, { asOfDate: '2026-09-19' })).toThrow(/refund receipt.*as-of date/i);
    expect(() => calculatePublicFederalTax(input, { asOfDate: '2026-09-21' })).toThrow(/refund.*valid.*as-of date/i);
    expect(() => calculatePublicFederalTax(input, { asOfDate: '2026-09-31' })).toThrow(/refund.*valid.*as-of date/i);
    const observed = calculatePublicFederalTax(input, { asOfDate: '2026-09-20' });
    expect(observed.schedule1?.taxableRefunds.toFixed()).toBe('900');
    expect(observed.agi.toFixed()).toBe('50900');
    expect(input.form1099G).toEqual(original.form1099G);
    expect(calculatePublicFederalTax(input).schedule1?.taxableRefunds.toFixed()).toBe('900');
    vi.setSystemTime(new Date(2026, 8, 19, 12));
    expect(() => calculatePublicFederalTax(input)).toThrow(/refund receipt.*as-of date/i);
  } finally {
    vi.useRealTimers();
  }
});

// Spec: spec/federal/taxable-state-refund-recoveries.yaml#2025-single-owner-filing-status.
it('uses the actual 2025 filing status for same-owner Single and Head of Household recoveries', () => {
  const build = (current: 'single' | 'head_of_household', prior: 'single' | 'head_of_household', cents: '49' | '50') => {
    const form = {...refundSource(2026, 'refund-2025', '300', [refundPayment('actual-2025-payment', '2025-05-15', '4000')]), refundTaxYear: 2025};
    const input = refundInput(2026, [form], [refundYearFacts(2025, {
      priorYearFilingStatus: prior,
      priorYearStandardDeduction: prior === 'head_of_household' ? '23625' : '15750',
      priorYearItemizedTotal: `23650.${cents}`,
      priorYearOtherItemizedDeductions: `19650.${cents}`,
      priorYearTaxableIncome: cents === '49' ? '36349.51' : '36349.50',
    })]);
    input.taxpayer.filingStatus = current;
    const packet = input.taxableStateRefundRecoveries;
    const history = packet?.years?.[0];
    if (!packet || !history) throw new Error('Missing fictional recovery packet and historical return');
    packet.originalTaxpayer = structuredClone(input.taxpayer);
    return { input, history };
  };
  const replay = (input: ReturnType<typeof refundInput>) => calculatePublicFederalTax(parseInput(JSON.parse(JSON.stringify(input))));
  for (const [current, prior, cents, expected] of [
    ['single', 'head_of_household', '49', '25.49'],
    ['head_of_household', 'single', '50', '300.00'],
    ['head_of_household', 'head_of_household', '50', '25.50'],
  ] as const) {
    const { input } = build(current, prior, cents);
    expect(replay(input).schedule1?.taxableRefunds.toFixed(2)).toBe(expected);
  }
  for (const status of [undefined, 'married_filing_jointly', 'married_filing_separately', 'qualifying_surviving_spouse'] as const) {
    const { input, history } = build('single', 'head_of_household', '49');
    history.priorYearFilingStatus = status;
    expect(() => replay(input)).toThrow(/filing status|historical return/i);
  }
  const { input, history } = build('single', 'head_of_household', '49');
  history.priorYearStandardDeduction = '15750';
  expect(() => replay(input)).toThrow(/standard deduction/i);
  history.priorYearStandardDeduction = '23625';
  history.priorYearPrimarySsn = '555-44-3333';
  expect(() => replay(input)).toThrow(/ownership|owner/i);
});

it('keeps an entirely same-year recovery out of income and preserves actual public constants denial',async()=>{
 const input=refundInput(2025,[refundSource(2025,'current','400',[refundPayment('actual January payment','2025-01-15','1000',{collection:'estimatedTaxPayments',index:0})])],[]);
 const result=calculateFederalTax(input);expect(result.schedule1?.taxableRefunds.toFixed()).toBe('0');expect(result.agi.toFixed()).toBe('50000');expect(calculateStateLocalIncomeTaxDeduction(input).total.toFixed()).toBe('600');expect(result.taxableStateRefundRecoveries?.years).toEqual([]);
 const originalConstants=await vi.importActual<typeof import('@/models/constants.js')>('@/models/constants.js');expect(()=>originalConstants.getConstants(2026)).toThrow();
});
