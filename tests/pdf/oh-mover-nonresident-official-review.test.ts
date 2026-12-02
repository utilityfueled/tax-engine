/** Spec: spec/state/oh-mover-nonresident-official-review.yaml. Expected amounts were derived from the 2025 booklet first. */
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
import { moverIntoOhio, moverOutOfOhio, newYorkNonresident, ohioMoverFixture, ohioMoverWithHeader } from '../fixtures/oh-mover-official-review.js';

// Each case renders and extracts several official PDFs; allow for a loaded machine.
vi.setConfig({ testTimeout: 30_000 });
const python = process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3';
function pageText(path: string, pages: number): string {
  return execFileSync(python, ['-c', `from pypdf import PdfReader
import sys
reader=PdfReader(sys.argv[1],strict=True)
assert len(reader.pages)==int(sys.argv[2]) and not reader.get_fields()
for page in reader.pages:
 assert all(a.get_object().get('/Subtype')!='/Widget' for a in page.get('/Annots',[]))
 text=page.extract_text() or ''
 assert 'FOR REVIEW ONLY - NOT FOR FILING' in text
 print(text)
`, path, String(pages)], { encoding: 'utf8' });
}
const tokens = (text: string) => text.replaceAll(',', '').split(/\s+/u);

async function render(input: ReturnType<typeof ohioMoverFixture>) {
  const federal = calculateFederalTax(input);
  const dir = await mkdtemp(join(tmpdir(), 'oh-mover-paper-'));
  const packet = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, dir, {}, prepareOhioResidencyReview(input));
  return { dir, names: packet.filledForms.map(file => basename(file)) };
}

const officialPages = { 'oh-it-1040-review.pdf': 2, 'oh-it-nrc-review.pdf': 1, 'oh-schedule-credits-review.pdf': 2, 'oh-schedule-of-withholding-review.pdf': 2 } as const;

async function expectPacket(input: ReturnType<typeof ohioMoverFixture>, printed: Record<keyof typeof officialPages, string[]>, absent: Partial<Record<keyof typeof officialPages, string[]>> = {}) {
  const before = structuredClone(input);
  const { dir, names } = await render(input);
  try {
    expect(names.filter(name => name.endsWith('-review.pdf')).sort()).toEqual(Object.keys(officialPages).sort());
    for (const [name, pages] of Object.entries(officialPages) as Array<[keyof typeof officialPages, number]>) {
      const text = pageText(join(dir, name), pages), words = tokens(text);
      for (const value of printed[name]) expect(words, `${name} ${value}`).toContain(value);
      for (const value of absent[name] ?? []) expect(words, `${name} ${value}`).not.toContain(value);
      expect(text).not.toContain(input.taxpayer.primary.ssn);
      expect(text).not.toContain('PRIVATE-');
    }
    expect(input).toEqual(before);
  } finally { await rm(dir, { recursive: true, force: true }); }
}

it('renders the part-year mover into Ohio with dates, credit and refund', async () => {
  const input = ohioMoverWithHeader(moverIntoOhio);
  const federal = calculateFederalTax(input);
  const ohio = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal });
  expect(federal.agi.toFixed()).toBe('61000');
  expect(ohio.it1040.line4_exemptions.toFixed()).toBe('2150');
  expect(ohio.it1040.line7_taxableNonbusinessIncome.toFixed()).toBe('58850');
  expect(ohio.it1040.line8c_totalTax.toFixed()).toBe('1244');
  expect(ohio.nonresidentCreditResult?.line19.toFixed(4)).toBe('0.4000');
  expect(ohio.nonresidentCreditResult?.line20.toFixed()).toBe('498');
  expect(ohio.it1040.line10_taxAfterCredits.toFixed()).toBe('746');
  expect(ohio.it1040.line14_ohioWithholding.toFixed()).toBe('800');
  expect(ohio.it1040.line26_refund.toFixed()).toBe('54');
  await expectPacket(input, {
    'oh-it-1040-review.pdf': ['2503', 'FRAN', 'VA', 'AVERY', 'PAYMENT', '61000', '2150', '58850', '1244', '498', '746', '800', '54'],
    'oh-it-nrc-review.pdf': ['07', '01', '25', '12', '31', '36600', '61000', '24400', '.4000', '498'],
    'oh-schedule-credits-review.pdf': ['1244', '498'],
    'oh-schedule-of-withholding-review.pdf': ['61000', '36600', '800'],
  }, { 'oh-schedule-of-withholding-review.pdf': ['900', '24400'] });
});

it('renders the part-year mover out of Ohio with a balance due', async () => {
  const input = ohioMoverWithHeader(moverOutOfOhio);
  const federal = calculateFederalTax(input);
  const ohio = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal });
  expect(ohio.it1040.line7_taxableNonbusinessIncome.toFixed()).toBe('60000');
  expect(ohio.it1040.line8c_totalTax.toFixed()).toBe('1276');
  expect(ohio.nonresidentCreditResult?.line20.toFixed()).toBe('510');
  expect(ohio.it1040.line10_taxAfterCredits.toFixed()).toBe('766');
  expect(ohio.it1040.line22_totalAmountDue.toFixed()).toBe('66');
  expect(ohio.it1040.line26_refund.toFixed()).toBe('0');
  await expectPacket(input, {
    'oh-it-1040-review.pdf': ['2503', 'FRAN', 'NC', 'RALEIGH', '62150', '60000', '1276', '510', '766', '700', '66'],
    'oh-it-nrc-review.pdf': ['01', '25', '07', '31', '37290', '62150', '24860', '.4000', '510'],
    'oh-schedule-credits-review.pdf': ['1276', '510'],
    'oh-schedule-of-withholding-review.pdf': ['62150', '37290', '700'],
  });
});

it('renders the New York nonresident with Ohio-service wages', async () => {
  const input = ohioMoverFixture(newYorkNonresident);
  const federal = calculateFederalTax(input);
  const ohio = calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: federal });
  expect(ohio.it1040.line7_taxableNonbusinessIncome.toFixed()).toBe('68050');
  expect(ohio.it1040.line8c_totalTax.toFixed()).toBe('1497');
  expect(ohio.nonresidentCreditResult?.line19.toFixed(4)).toBe('0.8000');
  expect(ohio.nonresidentCreditResult?.line20.toFixed()).toBe('1198');
  expect(ohio.it1040.line10_taxAfterCredits.toFixed()).toBe('299');
  expect(ohio.it1040.line14_ohioWithholding.toFixed()).toBe('350');
  expect(ohio.it1040.line26_refund.toFixed()).toBe('51');
  await expectPacket(input, {
    'oh-it-1040-review.pdf': ['9999', 'NY', 'BUFFALO', '70200', '2150', '68050', '1497', '1198', '299', '350', '51'],
    'oh-it-nrc-review.pdf': ['14040', '70200', '56160', '.8000', '1198'],
    'oh-schedule-credits-review.pdf': ['1497', '1198'],
    'oh-schedule-of-withholding-review.pdf': ['70200', '14040', '350'],
  }, { 'oh-it-1040-review.pdf': ['2600'], 'oh-schedule-of-withholding-review.pdf': ['2600'] });
});

it('omits official pages for an unrecognized nonresident domicile code', async () => {
  const input = ohioMoverFixture({ ...newYorkNonresident, periods: [{ from: '2025-01-01', to: '2025-12-31', domicileState: 'ZZ' }],
    rows: [{ state: 'OH', wages: '14040', withheld: '350' }] });
  const { dir, names } = await render(input);
  try {
    expect(names).toContain('oh-it-1040-reference.pdf');
    expect(names).toContain('oh-it-nrc-reference.pdf');
    expect(names.filter(name => name.endsWith('-review.pdf'))).toEqual([]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('omits official part-year pages without actual Ohio residence header records', async () => {
  const { dir, names } = await render(ohioMoverFixture(moverIntoOhio));
  try {
    expect(names).toContain('oh-it-nrc-reference.pdf');
    expect(names.filter(name => name.endsWith('-review.pdf'))).toEqual([]);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
