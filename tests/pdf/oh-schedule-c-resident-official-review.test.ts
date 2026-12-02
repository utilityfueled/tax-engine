/** Spec: spec/state/oh-schedule-c-resident-official-review.yaml. Expected amounts were derived by hand from the 2025 booklet first. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { moverIntoOhio } from '../fixtures/oh-mover-official-review.js';
import { rebind, type Input } from '../fixtures/oh-cents-source-rounding.js';
import { allocate, tp8HighShape, tp8Shape, withScheduleC } from '../fixtures/oh-schedule-c-official-review.js';

vi.setConfig({ testTimeout: 60_000 });
const python = process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3';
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
  return text.split('\n').map(line => line.trim()).filter(Boolean);
}
function inOrder(page: string[], values: readonly string[]) {
  let at = 0;
  for (const value of values) {
    const found = page.indexOf(value, at);
    expect(found, `${value} after position ${at} in ${page.slice(at, at + 12).join(' | ')}`).toBeGreaterThanOrEqual(0);
    at = found + 1;
  }
}
/** Build, then allocate the federal Schedule C profit and the half SE tax to the owner exactly as the federal return reports them. */
function build(shape: typeof tp8Shape, gross: string, expenses: string, estimated: readonly string[] = []): Input {
  const raw = withScheduleC(shape, gross, expenses, estimated), federal = calculateFederalTax(raw);
  return allocate(raw, federal.scheduleC?.netProfit.toFixed() ?? '', federal.adjustmentsToIncome.toFixed());
}

const cases = {
  TP8: { input: () => build(tp8Shape, '97860.00', '29448.00'),
    forms: ['oh-it-1040-review.pdf', 'oh-schedule-adjustments-review.pdf', 'oh-schedule-business-income-review.pdf', 'oh-schedule-of-withholding-review.pdf'],
    it1040: ['2503', '1200 EXAMPLE AVE', 'COLUMBUS', '43201', 'FRAN', '115997', '0', '68412', '47585', '1900', '1', '45685', '0', '45685',
      '882', '0', '882', '0', '882', '0', '0', '882', '905', '0', '0', '905', '45685', '905', '23', '0', '0', '0', '0', '0', '0', '0', '23'],
    bus: ['0', '68412', '0', '0', '0', '0', '0', '0', '0', '68412', '68412', '250000', '68412', '0', '0', '0'], adjustments: ['68412', '68412'],
    withholding: ['905', 'P', '52418', '4400', '52418', '905'] },
  'TP8-HIGH': { input: () => build(tp8HighShape, '412905.00', '125265.00', ['175.00', '175.00', '175.00', '175.00']),
    forms: ['oh-it-1040-review.pdf', 'oh-schedule-adjustments-review.pdf', 'oh-schedule-business-income-review.pdf'],
    it1040: ['273920', '0', '250000', '23920', '1900', '1', '22020', '22020', '0', '0', '661', '661', '0', '661', '0', '0', '661', '0', '700', '0', '700', '0', '700', '39', '0', '0', '0', '0', '0', '0', '0', '39'],
    bus: ['0', '287640', '0', '0', '0', '0', '0', '0', '0', '287640', '273920', '250000', '250000', '23920', '22020', '661'], adjustments: ['250000', '250000'],
    withholding: [] },
} as const;

it.each(Object.keys(cases) as Array<keyof typeof cases>)('OH Schedule C official review prints reviewer %s line by line', async label => {
  const { input: make, forms, it1040, bus, adjustments, withholding } = cases[label];
  const input = make();
  const federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-schedule-c-review-'));
  try {
    const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
    expect(out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort()).toEqual(forms);
    inOrder(lines(join(dir, 'oh-it-1040-review.pdf')), it1040);
    const business = lines(join(dir, 'oh-schedule-business-income-review.pdf'));
    inOrder(business.filter(line => /^\d+$/u.test(line) && !/^2500[56]/u.test(line)), bus);
    inOrder(business, ['AVERY PAYMENT', '100']);
    const adjustmentValues = lines(join(dir, 'oh-schedule-adjustments-review.pdf')).filter(line => /^\d+$/u.test(line) && !/^250003|^250004/u.test(line));
    expect(adjustmentValues.filter(value => value !== '0')).toEqual(adjustments);
    if (withholding.length) inOrder(lines(join(dir, 'oh-schedule-of-withholding-review.pdf')), withholding);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

const neighbors: Array<[string, () => Input]> = [
  ['a part-year resident Schedule C without apportionment sources', () => build({ ...moverIntoOhio, dateOfBirth: '1982-12-01' }, '97860.00', '29448.00')],
  ['a spouse Schedule C on a single return', () => {
    const input = build(tp8Shape, '97860.00', '29448.00');
    const { ohioReturnHeaderSources: _header, ...rest } = input;
    const changed = { ...rest, scheduleC: { ...rest.scheduleC, accountHolder: 'spouse' } } as Input;
    return rebind(changed);
  }],
  ['the no-business confirmation kept true', () => {
    const raw = withScheduleC(tp8Shape, '97860.00', '29448.00');
    raw.ohioResidency.noBusinessIncomeConfirmed = true;
    return allocate(raw, '68412', '4833');
  }],
];
it.each(neighbors)('OH Schedule C official review holds %s', async (_label, make) => {
  let input: Input;
  try { input = make(); } catch (error) { expect((error as Error).message).toMatch(/Ohio|actual|business/u); return; }
  let reviews: string[] = [], dir = '';
  try {
    dir = await mkdtemp(join(tmpdir(), 'oh-schedule-c-held-'));
    const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), calculateFederalTax(input), dir, {}, prepareOhioResidencyReview(input));
    reviews = out.filledForms.filter(file => file.endsWith('-review.pdf'));
  } catch (error) {
    expect((error as Error).message).toMatch(/Ohio actual|business|Schedule C/u);
  } finally { if (dir) await rm(dir, { recursive: true, force: true }); }
  expect(reviews).toEqual([]);
});
