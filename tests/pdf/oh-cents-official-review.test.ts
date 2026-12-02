/** Spec: spec/state/oh-cents-source-rounding.yaml#official-review-output. Expected amounts were derived from the 2025 booklet first. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { ohioMoverWithHeader, residentTwoEmployers } from '../fixtures/oh-mover-official-review.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { centsMover, centsResident } from '../fixtures/oh-cents-source-rounding.js';

// Each case renders and extracts several official PDFs; allow for a loaded machine.
vi.setConfig({ testTimeout: 30_000 });
const python = process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3';
function words(path: string): string[] {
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
  // No amount prints with cents (the blank's own "$1.00" donation text is not an amount).
  expect(text).not.toMatch(/(?<![$\d.,])\d[\d,]*\.\d{2}(?!\d)/u);
  return text.replaceAll(',', '').split(/\s+/u);
}

it.each([
  ['single resident', centsResident, ['oh-it-1040-review.pdf', 'oh-schedule-of-withholding-review.pdf'], {
    'oh-it-1040-review.pdf': ['2503', 'FRAN', '42716', '2150', '40566', '741', '662', '79'],
    // Rows: box 1, box 2, box 16, box 17 rounded per row; Part A is their sum (451 + 211).
    'oh-schedule-of-withholding-review.pdf': ['30101', '2000', '451', '12400', '800', '211', '662'],
  }, { 'oh-it-1040-review.pdf': ['42717', '661', '80'], 'oh-schedule-of-withholding-review.pdf': ['661', '30100', '450', '210'] }],
  ['mover', centsMover, ['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf'], {
    'oh-it-1040-review.pdf': ['2503', 'FRAN', 'VA', '61401', '59251', '1255', '503', '752', '801', '49'],
    'oh-it-nrc-review.pdf': ['61001', '36600', '400', '200', '61401', '36800', '24601', '.4006', '503'],
    'oh-schedule-of-withholding-review.pdf': ['36600', '3000', '801'],
  }, { 'oh-it-1040-review.pdf': ['800', '48'], 'oh-schedule-of-withholding-review.pdf': ['24400', '900', '800'] }],
] as const)('OH cents official review prints whole dollars for the %s', async (_label, shape, forms, printed, absent) => {
  const input = ohioMoverWithHeader(shape);
  const before = structuredClone(input), federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-cents-review-'));
  try {
    const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
    expect(input).toEqual(before);
    expect(out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort()).toEqual(forms);
    for (const [name, values] of Object.entries(printed)) {
      const found = words(join(dir, name));
      for (const value of values) expect(found, `${name} ${value}`).toContain(value);
    }
    for (const [name, values] of Object.entries(absent)) {
      const found = words(join(dir, name));
      for (const value of values) expect(found, `${name} ${value}`).not.toContain(value);
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('OH cents official review prints one withholding total for two employers with Box 17 cents', async () => {
  // Codex PR #14 review fixture: Box 17 600.49 and 400.49 print as 600 and 400, line 14 is their sum 1,000, refund 1,000 - 947 = 53.
  const shape = { ...residentTwoEmployers, statements: residentTwoEmployers.statements!.map((statement, index) => ({
    ...statement, rows: statement.rows.map(row => ({ ...row, withheld: index === 0 ? '600.49' : '400.49' })) })) };
  const input = ohioMoverWithHeader(shape), federal = calculateFederalTax(input);
  expect(input.w2s.map(w2 => w2.stateLocalSources?.stateRows[0]?.withheld)).toEqual(['600.49', '400.49']);
  const result = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal });
  expect([result.it1040.line10_taxAfterCredits, result.it1040.line14_ohioWithholding, result.it1040.line26_refund].map(value => value.toFixed())).toEqual(['947', '1000', '53']);
  const dir = await mkdtemp(join(tmpdir(), 'oh-cents-review-'));
  try {
    const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
    expect(out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort()).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const it1040 = words(join(dir, 'oh-it-1040-review.pdf')), schedule = words(join(dir, 'oh-schedule-of-withholding-review.pdf'));
    for (const value of ['50200', '2150', '48050', '947', '1000', '53']) expect(it1040, `IT 1040 ${value}`).toContain(value);
    for (const value of ['1001', '54']) expect(it1040, `IT 1040 ${value}`).not.toContain(value);
    for (const value of ['35000', '600', '15200', '400', '1000']) expect(schedule, `Schedule W ${value}`).toContain(value);
    for (const value of ['601', '401', '1001']) expect(schedule, `Schedule W ${value}`).not.toContain(value);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
