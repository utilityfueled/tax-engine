/** Spec: spec/state/oh-joint-dependents-official-review.yaml. Expected amounts were derived by hand from the 2025 booklet first. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { ohioMoverFixture, residentTwoEmployers, withOhioHeader } from '../fixtures/oh-mover-official-review.js';
import { rebind, reviewerTp5, type Input } from '../fixtures/oh-cents-source-rounding.js';

vi.setConfig({ testTimeout: 60_000 });
const python = process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3';
/** Page text in reading order, one value per line, read back from the flattened review PDF. */
function lines(path: string): string[] {
  const text = execFileSync(python, ['-c', `from pypdf import PdfReader
import sys
reader=PdfReader(sys.argv[1],strict=True)
assert not reader.get_fields()
for page in reader.pages:
 text=page.extract_text() or ''
 assert 'FOR REVIEW ONLY - NOT FOR FILING' in text
 print(text)
`, path], { encoding: 'utf8' });
  expect(text).not.toContain('PRIVATE-');
  expect(text).not.toMatch(/987-?65-?43\d\d/u);
  return text.split('\n').map(line => line.trim()).filter(Boolean);
}

async function render(input: Input) {
  const federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-joint-review-'));
  const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
  const reviews = out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort();
  return { dir, reviews, page: (name: string) => lines(join(dir, name)) };
}

/** The values appear in this order on the page (other printed text may sit between them). */
function inOrder(page: string[], values: readonly string[]) {
  let at = 0;
  for (const value of values) {
    const found = page.indexOf(value, at);
    expect(found, `${value} after position ${at} in ${page.slice(at, at + 12).join(' | ')}`).toBeGreaterThanOrEqual(0);
    at = found + 1;
  }
}

const TP5 = {
  TP5: { w2: ['58214.90', '41377.25', '1050.00', '690.40', '4900.00', '2700.00'], due: '307',
    it1040: ['99592', '0', '0', '99592', '7600', '4', '91992', '0', '91992', '2155', '0', '2155', '108', '2047', '0', '0', '2047', '1740', '0', '0', '1740', '91992', '1740', '307', '0', '307'],
    credits: ['2155', '5', '108'], withholding: ['1740', 'P', '58215', '4900', '58215', '1050', 'S', '41377', '2700', '41377', '690'] },
  'TP5-B80000': { w2: ['46812.40', '33187.60', '820.00', '505.20', '3600.00', '1900.00'], due: '105',
    it1040: ['80000', '80000', '8600', '4', '71400', '0', '71400', '1589', '0', '1589', '159', '1430', '1325', '105'],
    credits: ['1589', '10', '159'], withholding: ['1325', 'P', '46812', '3600', '46812', '820', 'S', '33188', '1900', '33188', '505'] },
  'TP5-B80001': { w2: ['46812.40', '33188.35', '820.00', '505.20', '3600.00', '1900.00'], due: '130',
    it1040: ['80001', '80001', '7600', '4', '72401', '0', '72401', '1617', '0', '1617', '162', '1455', '1325', '130'],
    credits: ['1617', '10', '162'], withholding: ['1325', 'P', '46812', '3600', '46812', '820', 'S', '33188', '1900', '33188', '505'] },
  'TP5-HIGH': { w2: ['331250.40', '268760.35', '9800.00', '7600.00', '68000.00', '52000.00'], due: '',
    it1040: ['600011', '600011', '7600', '4', '592411', '0', '592411', '17782', '0', '17782', '650', '17132', '17400', '268', '268'],
    credits: ['17782', '5', '650'], withholding: ['17400', 'P', '331250', '68000', '331250', '9800', 'S', '268760', '52000', '268760', '7600'] },
} as const;

it.each(Object.keys(TP5) as Array<keyof typeof TP5>)('OH joint official review prints reviewer %s line by line', async variant => {
  const { w2: [p, s, pw, sw, pf, sf], due, it1040, credits, withholding } = TP5[variant];
  const input = withOhioHeader(reviewerTp5(p, s, pw, sw, pf, sf, due));
  const before = structuredClone(input);
  const { dir, reviews, page } = await render(input);
  try {
    expect(input).toEqual(before);
    expect(reviews).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-dependents-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const it1040Page = page('oh-it-1040-review.pdf');
    inOrder(it1040Page, ['2503', 'DREW', 'WHITFIELD', '600 EXAMPLE CT', 'COLUMBUS', 'OH', '43214', 'FRAN', ...it1040]);
    inOrder(page('oh-schedule-credits-review.pdf'), credits);
    inOrder(page('oh-schedule-dependents-review.pdf'), ['09-03-2015', 'DAUGHTER', 'EMERY', 'WHITFIELD', '02-21-2018', 'SON', 'ROWAN', 'WHITFIELD']);
    inOrder(page('oh-schedule-of-withholding-review.pdf'), withholding);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

function singleWithDependent(): Input {
  const input = ohioMoverFixture(residentTwoEmployers);
  input.taxpayer.dependents = [{ firstName: 'EMERY', lastName: 'PAYMENT', ssn: '987-65-4336', relationship: 'daughter', dateOfBirth: '2015-09-03',
    monthsLivedWithYou: 12, qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false }];
  return withOhioHeader(rebind(input));
}

it('OH official review prints a single resident with one dependent', async () => {
  const { dir, reviews, page } = await render(singleWithDependent());
  try {
    expect(reviews).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-dependents-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    inOrder(page('oh-it-1040-review.pdf'), ['50200', '50200', '4300', '2', '45900', '0', '45900', '888', '0', '888', '0', '888', '1000', '112']);
    inOrder(page('oh-schedule-dependents-review.pdf'), ['09-03-2015', 'DAUGHTER', 'EMERY', 'PAYMENT']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

const tp5 = () => reviewerTp5('58214.90', '41377.25', '1050.00', '690.40', '4900.00', '2700.00', '307');
const dependent = (index: number) => ({ firstName: `CHILD${String.fromCharCode(65 + index)}`, lastName: 'WHITFIELD', ssn: `987-65-44${10 + index}`, relationship: 'son',
  dateOfBirth: '2016-01-0' + String(1 + (index % 9)), monthsLivedWithYou: 12, qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false });
const neighbors: Array<[string, () => Input]> = [
  ['a part-year spouse', () => {
    const input = tp5();
    const spouse = input.ohioResidency.owners[1];
    if (!spouse) throw new Error('spouse owner');
    spouse.status = 'part_year_resident';
    spouse.periods = [{ from: '2025-01-01', to: '2025-03-31', domicileState: 'VA' }, { from: '2025-04-01', to: '2025-12-31', domicileState: 'OH' }];
    return withOhioHeader(rebind(input));
  }],
  ['eight dependents', () => {
    const input = tp5();
    input.taxpayer.dependents = Array.from({ length: 8 }, (_, index) => dependent(index));
    return withOhioHeader(rebind(input));
  }],
  ['a spouse who can be claimed as a dependent', () => {
    const input = tp5();
    if (!input.standardDeductionFacts) throw new Error('facts');
    input.standardDeductionFacts.spouseCanBeClaimedAsDependent = true;
    return withOhioHeader(rebind(input));
  }],
  ['spouse bank interest', () => {
    const input = tp5();
    input.form1099Int = [{ taxYear: 2025, payer: 'FICTIONAL SAVINGS BANK', payerTin: '90-7000700', accountHolder: 'spouse', accountReference: 'PRIVATE-FICTIONAL-SPOUSE-SAVINGS',
      interestIncome: '120.00', earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0', foreignTaxPaid: '0', taxExemptInterest: '0',
      privateActivityBondInterest: '0', stateWithheld: '0' }];
    const spouse = input.ohioResidency.owners[1];
    if (!spouse) throw new Error('spouse owner');
    Object.assign(spouse.amounts.interestDividends, { federalAmount: '120.00', residentAmount: '120.00', nonresidentOhioAmount: '0' });
    return withOhioHeader(rebind(input));
  }],
];

it.each(neighbors)('OH joint official review holds %s', async (_label, build) => {
  let input: Input;
  try { input = build(); } catch (error) {
    // A fixture the shared sources already reject is held explicitly.
    expect((error as Error).message).toMatch(/Ohio|actual/u);
    return;
  }
  let reviews: string[] = [];
  let dir = '';
  try {
    ({ dir, reviews } = await render(input));
  } catch (error) {
    expect((error as Error).message).toMatch(/Ohio actual|Ohio official review|joint header|Standard deduction actual dependent/u);
  } finally { if (dir) await rm(dir, { recursive: true, force: true }); }
  expect(reviews).toEqual([]);
});
