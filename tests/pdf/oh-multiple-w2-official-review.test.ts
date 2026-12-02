/** Spec: spec/state/oh-ordinary-multiple-w2-official-review.yaml. Expected amounts were derived from the 2025 booklet first. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { calculateOhioReturnHeaderSource } from '@/engine/state/oh-return-header-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { moverIntoOhioTwoEmployers, newYorkNonresidentTwoEmployers, ohioMoverFixture, ohioMoverWithHeader, residentTwoEmployers, type OhioMoverShape } from '../fixtures/oh-mover-official-review.js';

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
  return text.replaceAll(',', '').split(/\s+/u);
}

async function packet(input: ReturnType<typeof ohioMoverFixture>) {
  const before = structuredClone(input), federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-multi-w2-'));
  const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
  expect(input).toEqual(before);
  return { dir, names: out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort() };
}

function ohio(input: ReturnType<typeof ohioMoverFixture>) {
  const result = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
  return { tax: result.it1040.line8c_totalTax.toFixed(), credit: result.it1040.line9_nonrefundableCredits.toFixed(), after: result.it1040.line10_taxAfterCredits.toFixed(),
    withheld: result.it1040.line14_ohioWithholding.toFixed(), refund: result.it1040.line26_refund.toFixed() };
}

it('renders a full-year resident with two Ohio employers', async () => {
  const input = ohioMoverWithHeader(residentTwoEmployers);
  expect(ohio(input)).toEqual({ tax: '947', credit: '0', after: '947', withheld: '1000', refund: '53' });
  const { dir, names } = await packet(input);
  try {
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const it1040 = words(join(dir, 'oh-it-1040-review.pdf'));
    for (const value of ['2503', 'FRAN', '50200', '2150', '48050', '947', '1000', '53']) expect(it1040, value).toContain(value);
    const schedule = words(join(dir, 'oh-schedule-of-withholding-review.pdf'));
    for (const value of ['1000', '35000', '2000', '600', '15200', '900', '400']) expect(schedule, value).toContain(value);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('renders the mover with separate Virginia and Ohio employers', async () => {
  const input = ohioMoverWithHeader(moverIntoOhioTwoEmployers);
  expect(ohio(input)).toEqual({ tax: '1244', credit: '498', after: '746', withheld: '800', refund: '54' });
  const { dir, names } = await packet(input);
  try {
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const schedule = words(join(dir, 'oh-schedule-of-withholding-review.pdf'));
    for (const value of ['800', '36600', '3000']) expect(schedule, value).toContain(value);
    for (const value of ['24400', '900']) expect(schedule, value).not.toContain(value);
    for (const value of ['61000', '36600', '24400', '.4000', '498']) expect(words(join(dir, 'oh-it-nrc-review.pdf')), value).toContain(value);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('renders the New York nonresident with two employers', async () => {
  const input = ohioMoverFixture(newYorkNonresidentTwoEmployers);
  expect(ohio(input)).toEqual({ tax: '1497', credit: '1198', after: '299', withheld: '350', refund: '51' });
  const { dir, names } = await packet(input);
  try {
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const schedule = words(join(dir, 'oh-schedule-of-withholding-review.pdf'));
    for (const value of ['350', '14040', '1000']) expect(schedule, value).toContain(value);
    expect(schedule).not.toContain('56160');
    for (const value of ['70200', '14040', '56160', '.8000', '1198']) expect(words(join(dir, 'oh-it-nrc-review.pdf')), value).toContain(value);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

const eight: OhioMoverShape = { ...residentTwoEmployers, wages: '40000', residentWages: '40000',
  statements: Array.from({ length: 8 }, (_, index) => ({ employer: `FICTIONAL EMPLOYER ${index + 1}`, ein: `90-70007${String(index).padStart(2, '0')}`,
    wages: '5000', federalWithheld: '100', rows: [{ state: 'OH', wages: '5000', withheld: '50' }] })) };
const partialRow: OhioMoverShape = { ...residentTwoEmployers,
  statements: [residentTwoEmployers.statements?.[0] ?? (() => { throw new Error('Fictional first W-2 required'); })(),
    { employer: 'FICTIONAL SECOND OHIO EMPLOYER', ein: '90-7000613', wages: '15200', federalWithheld: '900', rows: [{ state: 'OH', wages: '15000', withheld: '400' }] }] };
it('fills all seven Schedule of Withholding W-2 rows', async () => {
  const seven: OhioMoverShape = { ...eight, wages: '35000', residentWages: '35000', balanceDue: '172', statements: eight.statements?.slice(0, 7) };
  const input = ohioMoverWithHeader(seven);
  expect(ohio(input)).toEqual({ tax: '522', credit: '0', after: '522', withheld: '350', refund: '0' });
  const { dir, names } = await packet(input);
  try {
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    const schedule = words(join(dir, 'oh-schedule-of-withholding-review.pdf'));
    expect(schedule.filter(word => word === '5000')).toHaveLength(14); // box 1 and Ohio wages on each of seven rows
    expect(schedule.filter(word => word === '50')).toHaveLength(7);
    for (const value of ['35000', '2400', '32600', '522', '350', '172']) expect(words(join(dir, 'oh-it-1040-review.pdf')), value).toContain(value);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('rejects eight W-2 originals at header confirmation', () => {
  const input = ohioMoverWithHeader(eight);
  expect(() => calculateOhioReturnHeaderSource(input, input.ohioReturnHeaderSources)).toThrow(/one to seven actual primary ordinary W2s/);
});

// Spec state/oh-official-review-hold.yaml#resident-w2-rows (adversarial F3): a resident's line 1 is federal AGI whatever box 16
// says, so the Ohio row below box 1 now prints (its box 16 on Schedule W); it used to drop every official page silently.
it('prints official pages for a resident Ohio row below box 1 wages', async () => {
  const { dir, names } = await packet(ohioMoverWithHeader(partialRow));
  try { expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-of-withholding-review.pdf']); } finally { await rm(dir, { recursive: true, force: true }); }
});
