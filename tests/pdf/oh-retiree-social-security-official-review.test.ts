/** Spec: spec/state/oh-retiree-social-security-official-review.yaml. Expected amounts were derived by hand from the 2025 booklet first. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { calculateOhioReturnHeaderSource } from '@/engine/state/oh-return-header-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { ohioMoverFixture, withOhioHeader } from '../fixtures/oh-mover-official-review.js';
import { rebind, type Input } from '../fixtures/oh-cents-source-rounding.js';
import { retireeShape, retireeWithSocialSecurity } from '../fixtures/oh-retiree-official-review.js';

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
async function render(input: Input) {
  const federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-retiree-review-'));
  const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
  return { dir, reviews: out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort(), page: (name: string) => lines(join(dir, name)) };
}

it('OH retiree official review prints reviewer TP7 line by line', async () => {
  const input = retireeWithSocialSecurity();
  const before = structuredClone(input);
  const { dir, reviews, page } = await render(input);
  try {
    expect(input).toEqual(before);
    expect(reviews).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-adjustments-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    inOrder(page('oh-it-1040-review.pdf'), ['2503', '410 EXAMPLE DR', 'COLUMBUS', 'OH', '43229', 'FRAN', '76618', '0', '24480', '52138', '2150', '1', '49988', '0', '49988',
      '1000', '0', '1000', '250', '750', '0', '0', '750', '540', '0', '0', '540', '49988', '540', '210', '0', '210']);
    // Official line 16 (taxable Social Security) and line 47 carry 24,480; every other adjustment line prints 0.
    const adjustments = page('oh-schedule-adjustments-review.pdf').filter(line => /^\d+$/u.test(line) && !/^250003|^250004/u.test(line));
    expect(adjustments.filter(value => value !== '0')).toEqual(['24480', '24480']);
    expect(adjustments).toHaveLength(47);
    inOrder(page('oh-schedule-credits-review.pdf'), ['1000', '200', '0', '50', '0', '0', '0', '0', '0', '250', '750', '750', '250']);
    inOrder(page('oh-schedule-of-withholding-review.pdf'), ['540', 'P', '52138', '7', '4800', '540']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

const neighbors: Array<[string, () => Input]> = [
  ['a part-year resident with Social Security', () => retireeWithSocialSecurity('28800.00', '24480', { ...retireeShape, status: 'part_year_resident', pension: undefined,
    periods: [{ from: '2025-01-01', to: '2025-03-31', domicileState: 'VA' }, { from: '2025-04-01', to: '2025-12-31', domicileState: 'OH' }] })],
  ['a spouse SSA-1099 on a single return', () => {
    const input = retireeWithSocialSecurity();
    const { ohioReturnHeaderSources: _header, ...rest } = input;
    const changed = { ...rest, formSSA1099: [{ accountHolder: 'spouse' as const, sourceTaxYear: 2025, netBenefits: '28800.00', federalWithheld: '0' }] };
    return withOhioHeader(rebind(changed as Input));
  }],
];
it.each(neighbors)('OH retiree official review holds %s', async (_label, build) => {
  let input: Input;
  try { input = build(); } catch (error) { expect((error as Error).message).toMatch(/Ohio|actual|spouse/u); return; }
  let reviews: string[] = [], dir = '';
  try { ({ dir, reviews } = await render(input)); } catch (error) {
    expect((error as Error).message).toMatch(/Ohio actual|Ohio official review|spouse|Social Security/u);
  } finally { if (dir) await rm(dir, { recursive: true, force: true }); }
  expect(reviews).toEqual([]);
});

it('OH retiree official review holds a full-year resident with no W-2, 1099-R or SSA-1099 at the header', () => {
  const input = withOhioHeader(ohioMoverFixture({ ...retireeShape, pension: undefined, balanceDue: undefined }));
  expect(() => calculateOhioReturnHeaderSource(input, input.ohioReturnHeaderSources)).toThrow(/one to seven actual primary ordinary W2s/);
});
