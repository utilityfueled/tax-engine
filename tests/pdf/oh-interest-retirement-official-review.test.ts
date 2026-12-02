/** Spec: spec/state/oh-ordinary-interest-retirement-official-review.yaml. Expected amounts were derived from the 2025 booklet first. */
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
import { moverIntoOhio, newYorkNonresident, ohioMoverFixture, ohioMoverWithHeader, residentTwoEmployers, type OhioMoverShape } from '../fixtures/oh-mover-official-review.js';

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

type Input = ReturnType<typeof ohioMoverFixture>;
function ohio(input: Input) {
  const result = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
  return { agi: result.it1040.line3_ohioAgi.toFixed(), exemptions: result.it1040.line4_exemptions.toFixed(), tax: result.it1040.line8c_totalTax.toFixed(),
    credits: result.it1040.line9_nonrefundableCredits.toFixed(), after: result.it1040.line10_taxAfterCredits.toFixed(), withheld: result.it1040.line14_ohioWithholding.toFixed(),
    due: result.it1040.line22_totalAmountDue.toFixed(), refund: result.it1040.line26_refund.toFixed() };
}

async function packet(input: Input, check: (read: (name: string) => string[], names: string[]) => void) {
  const before = structuredClone(input), federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-interest-retirement-'));
  try {
    const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
    expect(input).toEqual(before);
    check(name => words(join(dir, name)), out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort());
  } finally { await rm(dir, { recursive: true, force: true }); }
}

const first = residentTwoEmployers.statements?.[0];
if (!first) throw new Error('Fictional first W-2 required');
const resident: OhioMoverShape = { ...residentTwoEmployers, wages: '35000', residentWages: '35000', statements: [first] };

it.each([
  ['40000', '5000', { agi: '40000', exemptions: '2400', tax: '660', credits: '0', after: '660', withheld: '600', due: '60', refund: '0' }],
  ['40001', '5001', { agi: '40001', exemptions: '2150', tax: '667', credits: '0', after: '667', withheld: '600', due: '67', refund: '0' }],
] as const)('renders resident bank interest at MAGI %s', async (_magi, interest, expected) => {
  const input = ohioMoverWithHeader({ ...resident, interest: { amount: interest, residentAmount: interest }, balanceDue: expected.due });
  expect(ohio(input)).toEqual(expected);
  await packet(input, (read, names) => {
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    for (const value of ['2503', 'FRAN', expected.agi, expected.exemptions, expected.tax, expected.due]) expect(read('oh-it-1040-review.pdf'), value).toContain(value);
  });
});

it('renders the mover with interest in both domicile periods', async () => {
  const input = ohioMoverWithHeader({ ...moverIntoOhio, interest: { amount: '400', residentAmount: '200' } });
  expect(ohio(input)).toEqual({ agi: '61400', exemptions: '2150', tax: '1255', credits: '503', after: '752', withheld: '800', due: '0', refund: '48' });
  await packet(input, (read, names) => {
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    for (const value of ['400', '200', '36800', '61400', '24600', '.4006', '503']) expect(read('oh-it-nrc-review.pdf'), value).toContain(value);
    for (const value of ['VA', '61400', '1255', '503', '752', '48']) expect(read('oh-it-1040-review.pdf'), value).toContain(value);
  });
});

it('renders the New York nonresident with New York interest', async () => {
  const input = ohioMoverFixture({ ...newYorkNonresident, interest: { amount: '500', residentAmount: '0' } });
  expect(ohio(input)).toEqual({ agi: '70700', exemptions: '2150', tax: '1511', credits: '1211', after: '300', withheld: '350', due: '0', refund: '50' });
  await packet(input, (read, names) => {
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    // Booklet: only part-year residents complete IT NRC Part B, so the New York interest prints nowhere on the NRC.
    const nrc = read('oh-it-nrc-review.pdf');
    for (const value of ['14040', '70700', '56660', '.8014', '1211']) expect(nrc, value).toContain(value);
    expect(nrc).not.toContain('500');
    for (const value of ['70700', '68550', '1511', '1211', '300', '50']) expect(read('oh-it-1040-review.pdf'), value).toContain(value);
  });
});

const retiree = (gross: string): OhioMoverShape => ({ ...resident, dateOfBirth: '1958-03-01', pension: { gross, federalWithheld: '1000', ohioWithheld: '300' } });

it('renders the retiree with retirement income and senior credits', async () => {
  const input = ohioMoverWithHeader(retiree('12000'));
  expect(ohio(input)).toEqual({ agi: '47000', exemptions: '2150', tax: '859', credits: '250', after: '609', withheld: '900', due: '0', refund: '291' });
  await packet(input, (read, names) => {
    expect(names).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    for (const value of ['47000', '859', '250', '609', '900', '291']) expect(read('oh-it-1040-review.pdf'), value).toContain(value);
    for (const value of ['859', '200', '50', '250', '609']) expect(read('oh-schedule-credits-review.pdf'), value).toContain(value);
    for (const value of ['900', '35000', '600', '12000', '7', '1000', '300']) expect(read('oh-schedule-of-withholding-review.pdf'), value).toContain(value);
  });
});

it.each([
  ['$8,000', '8000', { agi: '43000', exemptions: '2150', tax: '749', credits: '180', after: '569', withheld: '900', due: '0', refund: '331' }, '130'],
  ['$8,001', '8001', { agi: '43001', exemptions: '2150', tax: '749', credits: '250', after: '499', withheld: '900', due: '0', refund: '401' }, '200'],
] as const)('applies the retirement income credit tier for a %s pension', async (_label, gross, expected, credit) => {
  const input = ohioMoverWithHeader(retiree(gross));
  expect(ohio(input)).toEqual(expected);
  await packet(input, read => { for (const value of [credit, '50', expected.credits]) expect(read('oh-schedule-credits-review.pdf'), value).toContain(value); });
});

it('omits official pages for an early code 1 distribution', async () => {
  await packet(ohioMoverWithHeader({ ...retiree('12000'), pension: { gross: '12000', federalWithheld: '1000', ohioWithheld: '300', code: '1' } }), (_read, names) => expect(names).toEqual([]));
});

it('rejects tax-exempt Box 8 interest without its issuer allocation', () => {
  const input = ohioMoverWithHeader({ ...resident, interest: { amount: '600', residentAmount: '600', taxExempt: '100' } });
  expect(() => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) })).toThrow(/tax-exempt interest requires an actual issuer allocation/);
});

it('rejects a nonresident pension at the residency source', () => {
  // The fixture reports the whole pension as resident-period income; IT NRC Part B is for part-year residents only.
  const input = ohioMoverFixture({ ...newYorkNonresident, dateOfBirth: '1958-03-01', pension: { gross: '12000', federalWithheld: '1000', ohioWithheld: '0' } });
  expect(() => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) })).toThrow(/nonresident cannot have resident-period income/);
});
