/** Spec: spec/state/oh-pension-nonresident-official-review.yaml. Expected amounts were derived by hand from the 2025 booklet first. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { moverIntoOhio, newYorkNonresident, ohioMoverFixture, ohioMoverWithHeader, type OhioMoverShape } from '../fixtures/oh-mover-official-review.js';
import { rebind } from '../fixtures/oh-cents-source-rounding.js';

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

const pension = { gross: '12000', federalWithheld: '1000', ohioWithheld: '0' };
const cases = {
  'mover with a pension': { shape: { ...moverIntoOhio, dateOfBirth: '1958-03-01', pension: { ...pension, residentAmount: '6000' } } as OhioMoverShape,
    it1040: ['VA', '73000', '0', '0', '73000', '2150', '1', '70850', '0', '70850', '1574', '0', '1574', '801', '773', '0', '0', '773', '800', '0', '0', '800', '70850', '800', '27'],
    credits: ['1574', '200', '0', '50', '0', '0', '0', '0', '0', '250', '1324', '1324', '551', '801'],
    nrc: ['61000', '36600', '36600', '12000', '6000', '6000', '73000', '42600', '30400', '.4164', '551'] },
  'New York nonresident with a pension': { shape: { ...newYorkNonresident, dateOfBirth: '1958-03-01', pension: { ...pension, residentAmount: '0' } } as OhioMoverShape,
    it1040: ['NY', '82200', '0', '0', '82200', '1900', '1', '80300', '0', '80300', '1834', '0', '1834', '1563', '271', '0', '0', '271', '350', '0', '0', '350', '80300', '350', '79'],
    credits: ['1834', '200', '0', '50', '0', '0', '0', '0', '0', '250', '1584', '1584', '1313', '1563'],
    nrc: ['70200', '14040', '14040', '82200', '14040', '68160', '.8291', '1313'] },
} as const;

it.each(Object.keys(cases) as Array<keyof typeof cases>)('OH pension official review prints the %s', async label => {
  const { shape, it1040, credits, nrc } = cases[label];
  const input = shape.status === 'nonresident' ? ohioMoverFixture(shape) : ohioMoverWithHeader(shape);
  const federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-pension-review-'));
  try {
    const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
    expect(out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort())
      .toEqual(['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    inOrder(lines(join(dir, 'oh-it-1040-review.pdf')), it1040);
    inOrder(lines(join(dir, 'oh-schedule-credits-review.pdf')), credits);
    const nrcPage = lines(join(dir, 'oh-it-nrc-review.pdf'));
    inOrder(nrcPage, nrc);
    // A full-year nonresident leaves Part B (lines 10-15) blank: the pension never prints on the IT NRC.
    if (shape.status === 'nonresident') expect(nrcPage).not.toContain('12000');
  } finally { await rm(dir, { recursive: true, force: true }); }
});

function withResidentPension(shape: OhioMoverShape, residentAmount: string, federalAmount = '12000') {
  const input = ohioMoverFixture({ ...shape, dateOfBirth: '1958-03-01', pension: { ...pension, residentAmount } });
  const owner = input.ohioResidency.owners[0];
  if (!owner) throw new Error('owner');
  owner.amounts.pensions.federalAmount = federalAmount;
  return rebind(input);
}
it.each([
  ['a nonresident resident-period pension', () => withResidentPension(newYorkNonresident, '6000'), /nonresident cannot have resident-period income/],
  ['a resident pension above the 1099-R', () => withResidentPension(moverIntoOhio, '12001'), /allocated ordinary amount exceeds actual original source/],
  ['an unreconciled owner pension', () => withResidentPension(moverIntoOhio, '6000', '11000'), /actual owner pensions source amounts do not reconcile/],
] as const)('OH pension official review rejects %s', (_label, build, message) => {
  const input = build();
  expect(() => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) })).toThrow(message);
});
