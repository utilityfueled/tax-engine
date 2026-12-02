/**
 * Spec: state/oh-whole-dollar-thresholds.yaml. Every 2025 Ohio table band and cap is read from whole-dollar figures (booklet p.5
 * "Round all figures to the nearest dollar"; the Schedule of Adjustments and Schedule of Credits print "Use whole dollars only").
 * Expected amounts were derived by hand from the 2025 booklet before the engine ran. Fictional data only.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import Decimal from 'decimal.js';
import { expect, it, vi } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { buildOhioResidentReturnInput, determineBothSpousesQualifyingIncome } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { calculateOhioLumpSumRetirementCredit } from '@/engine/state/oh-lump-sum-retirement-credit.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import type { W2 } from '@/models/inputs.js';
import { ohioMoverFixture, withOhioHeader } from '../../fixtures/oh-mover-official-review.js';
import { retireeShape } from '../../fixtures/oh-retiree-official-review.js';
import { rebind } from '../../fixtures/oh-cents-source-rounding.js';

vi.setConfig({ testTimeout: 60_000 });

/** Reviewer D1: single full-year Columbus resident born 1958-03-14, W-2 40,000.00 (Ohio 40,000 / 600) and code 7 pensions. */
function retiree(pensions: string[], ohioWithheld = '600', balanceDue?: string) {
  const [first, ...rest] = pensions;
  if (first === undefined) throw new Error('Fictional pension required');
  const input = ohioMoverFixture({ ...retireeShape, wages: '40000', residentWages: '40000', balanceDue, rows: [{ state: 'OH', wages: '40000', withheld: ohioWithheld }],
    statements: [{ employer: 'FICTIONAL RETIREE EMPLOYER', ein: '90-7000901', wages: '40000', federalWithheld: '0', rows: [{ state: 'OH', wages: '40000', withheld: ohioWithheld }] }],
    pension: { gross: first, federalWithheld: '0', ohioWithheld: '100.00' } });
  const [form] = input.form1099R ?? [];
  if (!form) throw new Error('Fictional 1099-R required');
  rest.forEach((gross, index) => input.form1099R?.push({ ...form, payerTin: `90-70007${10 + index}`, grossDistribution: gross, taxableAmount: gross,
    stateDistribution: gross, stateWithheld: '0' }));
  const owner = input.ohioResidency.owners[0];
  if (!owner) throw new Error('Fictional owner required');
  const total = pensions.reduce((sum, gross) => sum.plus(gross), new Decimal(0)).toFixed();
  Object.assign(owner.amounts.pensions, { federalAmount: total, residentAmount: total });
  return withOhioHeader(rebind(input));
}
function ohio(input: ReturnType<typeof retiree>) {
  const federal = calculateFederalTax(input);
  const result = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal });
  return { federal, result, adapted: buildOhioResidentReturnInput(input, federal) };
}

it('OH reviewer D1: a pension of 8,000.40 is 8,000 on Table 2 (130, not 200) and the review prints line 10 707 with 7 due', async () => {
  const input = retiree(['8000.40'], '600', '7');
  const { federal, result } = ohio(input);
  // AGI 48,000.40 -> 48,000; exemption 2,150; line 5 45,850; tax 342 + .0275 x 19,800 = 886.5 -> 887.
  // Credits: retirement 130 (5,001-8,000), senior 50; total 180; line 10 707; withholding 600 + 100 = 700; due 7.
  expect(federal.pensionDistributionsTaxable.toFixed()).toBe('8000.4');
  expect(result.scheduleOfCredits.line2_retirementIncomeCredit.toFixed()).toBe('130');
  expect(result.scheduleOfCredits.line4_seniorCitizenCredit.toFixed()).toBe('50');
  expect(result.it1040.line8c_totalTax.toFixed()).toBe('887');
  expect(result.it1040.line10_taxAfterCredits.toFixed()).toBe('707');
  expect(result.it1040.line22_totalAmountDue.toFixed()).toBe('7');
  expect(result.it1040.line26_refund.toFixed()).toBe('0');
  // The same return with exactly 8,000.00 is identical.
  const whole = ohio(retiree(['8000.00'], '600', '7')).result;
  expect(whole.it1040.line10_taxAfterCredits.toFixed()).toBe('707');
  expect(whole.scheduleOfCredits.line2_retirementIncomeCredit.toFixed()).toBe('130');
  const dir = await mkdtemp(join(tmpdir(), 'oh-d1-'));
  try {
    const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
    const review = out.filledForms.find(file => basename(file) === 'oh-it-1040-review.pdf');
    expect(review, 'IT 1040 review printed without a hold').toBeDefined();
    const text = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c',
      'import sys\nfrom pypdf import PdfReader\nprint("\\n".join(p.extract_text() or "" for p in PdfReader(sys.argv[1]).pages))', review ?? ''], { encoding: 'utf8' });
    const words = text.replaceAll(',', '').split(/\s+/u);
    expect(words).toContain('707');
    expect(words).toContain('180');
    expect(words).not.toContain('637');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

// Table 2 (booklet printed page 44): 0-500 -> 0; 501-1,500 -> 25; 1,501-3,000 -> 50; 3,001-5,000 -> 80; 5,001-8,000 -> 130; 8,001+ -> 200.
it.each([
  ['500.40', '0'], ['500.60', '25'], ['1500.40', '25'], ['1500.60', '50'], ['3000.40', '50'], ['3000.60', '80'],
  ['5000.40', '80'], ['5000.60', '130'], ['8000.40', '130'], ['8000.60', '200'],
] as const)('OH 2025 retirement income credit reads a pension of %s at the whole-dollar Table 2 band (%s)', (gross, credit) => {
  const { federal, result, adapted } = ohio(retiree([gross], '2000'));
  expect(adapted.retirementIncome?.toString()).toBe(new Decimal(gross).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed());
  expect(federal.pensionDistributionsTaxable.toFixed()).toBe(new Decimal(gross).toFixed());
  expect(result.scheduleOfCredits.line2_retirementIncomeCredit.toFixed()).toBe(credit);
});

it.each([
  // Summed with cents, then rounded once, like federal line 5b: 8,000.80 -> 8,001 (200). Rounding each first would give 8,000 (130).
  [['4000.40', '4000.40'], '8001', '200'],
  // 2,499.50 + 2,500.50 = 5,000.00 (80). Rounding each first would give 2,500 + 2,501 = 5,001 (130).
  [['2499.50', '2500.50'], '5000', '80'],
] as const)('OH 2025 retirement income from two pensions %j sums the cents and rounds once (%s, credit %s)', (pensions, income, credit) => {
  const { federal, result, adapted } = ohio(retiree([...pensions], '2000'));
  expect(federal.pensionDistributionsTaxable.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed()).toBe(income);
  expect(adapted.retirementIncome?.toString()).toBe(income);
  expect(result.scheduleOfCredits.line2_retirementIncomeCredit.toFixed()).toBe(credit);
});

// Direct engine inputs below use a whole-dollar IT 1040 line 1 (the adapter's every-path rounding) and a cents Schedule of
// Adjustments figure, the way a taxable Social Security amount reaches line 16.
const base = { taxYear: 2025, filingStatus: 'single' as const, exemptions: 1 };

it.each([
  // 50,000 - 9,999.60 -> line 16 10,000, MAGI 40,000: 2,400 (unrounded 40,000.40 would take 2,150).
  ['40,000 band', '50000', '9999.60', '10000', '2400'],
  // 90,000 - 9,999.60 -> MAGI 80,000: 2,150 (unrounded 80,000.40 would take 1,900).
  ['80,000 band', '90000', '9999.60', '10000', '2150'],
  // 50,000 - 10,000.40 -> line 16 10,000, MAGI 40,000: 2,400 either way; line 16 still prints whole dollars.
  ['Social Security .40', '50000', '10000.40', '10000', '2400'],
] as const)('OH 2025 Social Security deduction is a whole-dollar line and the exemption reads whole-dollar MAGI: %s', (_label, federalAgi, taxableSocialSecurity, line16, exemption) => {
  const r = calculateOhioResidentReturn({ ...base, federalAgi, taxableSocialSecurity });
  expect(r.scheduleOfAdjustments.line27_socialSecurityDeduction.toFixed()).toBe(line16);
  expect(r.scheduleOfAdjustments.line47_totalDeductions.toFixed()).toBe(line16);
  expect(r.it1040.magi.isInteger()).toBe(true);
  expect(r.it1040.line4_exemptions.toFixed()).toBe(exemption);
});

it('OH 2025 exemption credit tests whole-dollar MAGI less exemptions against 30,000', () => {
  // 42,400 - 10,000.40 -> MAGI 32,400; less 2,400 = 30,000, not under 30,000: no $20 (unrounded 29,999.60 would allow it).
  const r = calculateOhioResidentReturn({ ...base, federalAgi: '42400', taxableSocialSecurity: '10000.40' });
  expect(r.it1040.magi.toFixed()).toBe('32400');
  expect(r.scheduleOfCredits.line9_exemptionCredit.toFixed()).toBe('0');
});

it('OH 2025 senior and retirement credits test whole-dollar MAGI less exemptions against 100,000', () => {
  // 111,900 - 10,000.40 -> MAGI 101,900; exemption 1,900; 100,000 is not under 100,000 (unrounded 99,999.60 would allow both).
  const r = calculateOhioResidentReturn({ ...base, federalAgi: '111900', taxableSocialSecurity: '10000.40', isSenior: true, retirementIncome: '9000' });
  expect(r.it1040.magi.toFixed()).toBe('101900');
  expect(r.scheduleOfCredits.line4_seniorCitizenCredit.toFixed()).toBe('0');
  expect(r.scheduleOfCredits.line2_retirementIncomeCredit.toFixed()).toBe('0');
});

it('OH 2025 joint filing credit reads whole-dollar MAGI less exemptions at the 75,000 band', () => {
  // MFJ 2 exemptions. 89,300 - 9,999.60 -> MAGI 79,300; exemptions 2 x 2,150 = 4,300; MAGI less exemptions 75,000 -> 10%
  // (unrounded 75,000.40 would take 5%). Line 5 75,000; tax 342 + .0275 x 48,950 = 1,688.125 -> 1,688; 10% = 168.80 -> 169.
  const r = calculateOhioResidentReturn({ taxYear: 2025, filingStatus: 'married_filing_jointly', exemptions: 2, federalAgi: '89300',
    taxableSocialSecurity: '9999.60', primaryQualifyingIncome: '40000', spouseQualifyingIncome: '39300' });
  expect(r.it1040.line8c_totalTax.toFixed()).toBe('1688');
  expect(r.scheduleOfCredits.line12_jointFilingCredit.toFixed()).toBe('169');
});

it('OH 2025 joint filing credit tests each spouse\'s whole-dollar qualifying income against 500', () => {
  // A spouse W-2 of 499.60 is 500 of qualifying income, which meets the $500 test; 499.40 is 499 and does not.
  const w2 = (accountHolder: 'primary' | 'spouse', wages: string) => ({ accountHolder, wages }) as W2;
  expect(determineBothSpousesQualifyingIncome('married_filing_jointly', [w2('primary', '30000'), w2('spouse', '499.60')])).toBe(true);
  expect(determineBothSpousesQualifyingIncome('married_filing_jointly', [w2('primary', '30000'), w2('spouse', '499.40')])).toBe(false);
  // The Schedule of Credits applies the same test to explicit amounts. MFJ 60,000, 2 exemptions x 2,150 = 4,300; line 5 55,700;
  // tax 342 + .0275 x 29,650 = 1,157.375 -> 1,157; MAGI less exemptions 55,700 -> 10% = 115.70 -> 116.
  const joint = (spouseQualifyingIncome: string) => calculateOhioResidentReturn({ taxYear: 2025, filingStatus: 'married_filing_jointly', exemptions: 2,
    federalAgi: '60000', primaryQualifyingIncome: '59500.40', spouseQualifyingIncome }).scheduleOfCredits.line12_jointFilingCredit.toFixed();
  expect(joint('499.60')).toBe('116');
  expect(joint('499.40')).toBe('0');
});

it.each([
  // MFS cap 125,000 is not this case; single cap 250,000. 250,000.40 -> 250,000: deduction 250,000, taxable business 0.
  ['250000.40', '250000', '0'],
  // 250,000.60 -> 250,001: deduction 250,000, taxable business 1.
  ['250000.60', '250000', '1'],
] as const)('OH 2025 business income deduction caps whole-dollar qualifying business income %s', (qualifyingBusinessIncome, deduction, taxable) => {
  const r = calculateOhioResidentReturn({ ...base, federalAgi: '300000', qualifyingBusinessIncome });
  expect(r.scheduleOfAdjustments.line15_businessIncomeDeduction.toFixed()).toBe(deduction);
  expect(r.scheduleOfAdjustments.taxableBusinessIncome.toFixed()).toBe(taxable);
  expect(r.it1040.magi.isInteger()).toBe(true);
});

it('OH 2025 lump sum retirement worksheet reads Table 2 from a whole-dollar line 3', () => {
  // Age 65 multiple (Table 1). Line 1 = multiple x 8,000.40, so line 3 = 8,000.40 -> 8,000 -> 130 (unrounded would take 200).
  // The booklet rounds every figure except worksheet line 9 ("Do not round").
  const multiple = calculateOhioLumpSumRetirementCredit({ taxYear: 2025, recipients: [{ age: 65, retirementIncome: '1' }] }).recipients[0]?.multiple;
  if (!multiple) throw new Error('Table 1 multiple required');
  const line1 = multiple.times('8000.40').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const r = calculateOhioLumpSumRetirementCredit({ taxYear: 2025, recipients: [{ age: 65, retirementIncome: line1 }] });
  const row = r.recipients[0];
  expect(row?.derivedRetirementIncome.isInteger()).toBe(true);
  expect(row?.retirementIncomeCredit.toFixed()).toBe('130');
});
