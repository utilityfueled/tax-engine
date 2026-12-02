/** Spec: spec/state/oh-official-review-hold.yaml. Expected amounts were derived by hand from the 2025 booklet first. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, basename } from 'node:path';
import { execFileSync } from 'node:child_process';
import type { TaxYearInput } from '@/models/inputs.js';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { moverIntoOhioTwoEmployers, ohioMoverWithHeader, residentTwoEmployers, type OhioMoverShape } from '../fixtures/oh-mover-official-review.js';
import { retireeWithSocialSecurity } from '../fixtures/oh-retiree-official-review.js';
import { allocate, tp8Shape, withScheduleC } from '../fixtures/oh-schedule-c-official-review.js';
import { reciprocalOfficialReviewFixture, reciprocalPaperCases } from '../fixtures/oh-reciprocal-official-review.js';
import { reciprocalWithBankInterest2025, reciprocalWithPennsylvaniaW2 } from '../fixtures/oh-pa-reciprocal-other-income.js';
import { businessPaperCases, businessPaperFixture } from '../fixtures/oh-business-official-review.js';
import { ohioResidentCreditOfficialReviewFixture } from '../fixtures/oh-resident-credit-official-review.js';
import { bindSchoolDistrictFixture, schoolW2Packet, type SchoolDistrictFixtureInput } from '../fixtures/oh-school-district-sources.js';
import { talawandaTraditional } from '../fixtures/oh-sd-100-district-register.js';
import { b1 } from '../fixtures/oh-sd-100-reviewer.js';

vi.setConfig({ testTimeout: 120_000 });
const python = process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3';
/** Printed amounts on every page, in extraction order, without the form's barcode numbers. */
function amounts(path: string): string[] {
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
  return text.split('\n').map(line => line.trim()).filter(line => /^(?:\d+|\.\d{4})$/u.test(line) && !/^25\d{6}$/u.test(line));
}
function inOrder(page: string[], values: readonly string[]) {
  let at = 0;
  for (const value of values) {
    const found = page.indexOf(value, at);
    expect(found, `${value} after position ${at} in ${page.slice(at, at + 12).join(' | ')}`).toBeGreaterThanOrEqual(0);
    at = found + 1;
  }
}
async function packet(input: TaxYearInput) {
  const dir = await mkdtemp(join(tmpdir(), 'oh-review-hold-'));
  const out = await fillOhioReferenceForms(redactReviewIdentifiers(input), calculateFederalTax(input), dir, {}, prepareOhioResidencyReview(input));
  const reviews = out.filledForms.map(file => basename(file)).filter(name => name.endsWith('-review.pdf')).sort();
  return { out, dir, reviews, page: (name: string) => amounts(join(dir, name)) };
}

const statement = (employer: string, ein: string, wages: string, federalWithheld: string, rows: Array<{ state: string; wages: string; withheld: string }>) => ({ employer, ein, wages, federalWithheld, rows });
const tp4: OhioMoverShape = { ...residentTwoEmployers, wages: '29203', residentWages: '29203', balanceDue: '46', statements: [
  statement('FICTIONAL A', '90-7000612', '17941', '610', [{ state: 'OH', wages: '17941', withheld: '201' }]),
  statement('FICTIONAL B', '90-7000613', '11262', '240', [{ state: 'OH', wages: '11262', withheld: '96' }])] };
const sevenAtThreshold: OhioMoverShape = { ...residentTwoEmployers, wages: '32396', residentWages: '32396', balanceDue: '81',
  statements: Array.from({ length: 7 }, (_, index) => statement(`FICTIONAL EMPLOYER ${index + 1}`, `90-70006${20 + index}`, '4628', '100', [{ state: 'OH', wages: '4628', withheld: '50' }])) };
const zeroTax: OhioMoverShape = { ...residentTwoEmployers, wages: '20000', residentWages: '20000',
  statements: [statement('FICTIONAL A', '90-7000612', '20000', '300', [{ state: 'OH', wages: '20000', withheld: '100' }])] };
const firstOhio = residentTwoEmployers.statements?.[0];
if (!firstOhio) throw new Error('Fictional first W-2 required');
const texasRow: OhioMoverShape = { ...residentTwoEmployers, balanceDue: '347', statements: [firstOhio,
  statement('FICTIONAL TEXAS EMPLOYER', '90-7000613', '15200', '900', [{ state: 'TX', wages: '15200', withheld: '0' }])] };
const partialOhioRow: OhioMoverShape = { ...residentTwoEmployers, statements: [firstOhio,
  statement('FICTIONAL SECOND OHIO EMPLOYER', '90-7000613', '15200', '900', [{ state: 'OH', wages: '15000', withheld: '400' }])] };
const newJerseyMover: OhioMoverShape = { ...moverIntoOhioTwoEmployers,
  periods: [{ from: '2025-01-01', to: '2025-06-30', domicileState: 'NJ' }, { from: '2025-07-01', to: '2025-12-31', domicileState: 'OH' }],
  wages: '61000', residentWages: '34000', box12: { box12CodeE: '3000' }, statements: [
    statement('FICTIONAL NJ SCHOOL', '90-7000614', '27000', '2000', [{ state: 'NJ', wages: '30000', withheld: '900' }]),
    statement('FICTIONAL COLUMBUS EMPLOYER', '90-7000615', '34000', '3000', [{ state: 'OH', wages: '34000', withheld: '800' }])] };

const credits = {
  'reviewer TP4': { shape: tp4, forms: ['oh-it-1040-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf'],
    // Exact: L1, L3 (2a and 2b blank), L4, exemptions, L5, L6, L7 | L8a, L8b, L8c, L9, L10, L11, L12, L13, L14, L15, L16, L17, L7a, L19, L20, L21, L22, L23, L24, L26 (25a-g blank).
    it1040: ['2503', '43215', '29203', '29203', '2400', '1', '26803', '0', '26803', '363', '0', '363', '20', '343', '0', '0', '343', '297', '0', '0', '297', '26803', '297', '46', '0', '46', '0', '0', '0'],
    credits: ['363', '20', '20', '343', '20'] },
  'seven W-2s at the $30,000 threshold': { shape: sevenAtThreshold, forms: ['oh-it-1040-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf'],
    it1040: ['32396', '32396', '2400', '1', '29996', '0', '29996', '451', '0', '451', '20', '431', '350', '81'], credits: ['451', '20', '20', '431', '20'] },
  'zero tax with the nominal credit': { shape: zeroTax, forms: ['oh-it-1040-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf'],
    it1040: ['2503', '43215', '20000', '20000', '2400', '1', '17600', '0', '17600', '0', '0', '0', '20', '0', '0', '0', '0', '100', '0', '0', '100', '17600', '100', '100', '0', '100'],
    credits: ['0', '20', '20', '0', '20'] },
} as const;
it.each(Object.keys(credits) as Array<keyof typeof credits>)('OH exemption credit prints %s', async label => {
  const c = credits[label], { out, dir, reviews, page } = await packet(ohioMoverWithHeader(c.shape));
  try {
    expect(out.officialReviewHold).toBeUndefined();
    expect(reviews).toEqual(c.forms);
    if (label === 'seven W-2s at the $30,000 threshold') inOrder(page('oh-it-1040-review.pdf'), c.it1040);
    else expect(page('oh-it-1040-review.pdf')).toEqual(c.it1040);
    inOrder(page('oh-schedule-credits-review.pdf'), c.credits);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

const residentRows = {
  'with no Ohio row (Texas employer, no withholding)': { shape: texasRow, it1040: ['50200', '50200', '2150', '1', '48050', '0', '48050', '947', '0', '947', '0', '947', '0', '0', '947', '600', '347'],
    withholding: ['600', '35000', '2000', '35000', '600'] },
  'with Ohio box 16 below box 1': { shape: partialOhioRow, it1040: ['50200', '50200', '2150', '1', '48050', '0', '48050', '947', '0', '947', '0', '947', '0', '0', '947', '1000', '53'],
    withholding: ['1000', '35000', '2000', '35000', '600', '15200', '900', '15000', '400'] },
} as const;
it.each(Object.keys(residentRows) as Array<keyof typeof residentRows>)('OH resident W-2 %s prints', async label => {
  const c = residentRows[label], { out, dir, reviews, page } = await packet(ohioMoverWithHeader(c.shape));
  try {
    expect(out.officialReviewHold).toBeUndefined();
    expect(reviews).toEqual(['oh-it-1040-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    inOrder(page('oh-it-1040-review.pdf'), c.it1040);
    // Schedule W lists only statements with Ohio withholding; the extracted row numbers 1.-7. are filtered out.
    expect(page('oh-schedule-of-withholding-review.pdf')).toEqual(c.withholding);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('OH mover with a NJ box 16 above box 1 prints', async () => {
  const { out, dir, reviews, page } = await packet(ohioMoverWithHeader(newJerseyMover));
  try {
    expect(out.officialReviewHold).toBeUndefined();
    expect(reviews).toEqual(['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf']);
    inOrder(page('oh-it-1040-review.pdf'), ['61000', '61000', '2150', '1', '58850', '0', '58850', '1244', '0', '1244', '551', '693', '800', '107']);
    inOrder(page('oh-it-nrc-review.pdf'), ['61000', '34000', '61000', '34000', '27000', '.4426', '551']);
    // Schedule W prints box 1, box 2 and the Ohio row only; the NJ box 16 never prints.
    expect(page('oh-schedule-of-withholding-review.pdf')).toEqual(['800', '34000', '3000', '34000', '800']);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

it('OH IT 1040 line 3 is whole dollars for cents wages', () => {
  const input = b1(), federal = calculateFederalTax(input);
  const result = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, federal, {}));
  expect([federal.agi.toFixed(2), result.it1040.line1_federalAgi.toFixed(), result.it1040.line3_ohioAgi.toFixed(), result.it1040.line5_ohioTaxableIncome.toFixed()])
    .toEqual(['68450.37', '68450', '68450', '66300']);
});

it('OH ordinary renderer has no silent empty return', async () => {
  const source = await readFile(join('src', 'pdf', 'mappings', '2025', 'fill-oh-reference-forms.ts'), 'utf8');
  const start = source.indexOf('async function renderOhioOrdinaryOfficialReview('), end = source.indexOf('export async function fillOhioReferenceForms(');
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  const body = source.slice(start, end);
  expect(body).not.toMatch(/return\s*\[\s*\]/u);
  expect(body.match(/held\(/gu)?.length ?? 0).toBeGreaterThan(30);
});

function withEmployerId(input: SchoolDistrictFixtureInput) {
  const state = schoolW2Packet(input).stateRows[0];
  if (!state) throw new Error('Fictional Ohio state row required');
  state.employerStateID = '12345678';
  bindSchoolDistrictFixture(input);
  return input;
}
const tp8 = () => {
  const raw = withScheduleC(tp8Shape, '97860.00', '29448.00'), federal = calculateFederalTax(raw);
  return allocate(raw, federal.scheduleC?.netProfit.toFixed() ?? '', federal.adjustmentsToIncome.toFixed());
};
const reciprocalCase = reciprocalPaperCases[0], businessCase = businessPaperCases[0], partYearBusiness = businessPaperCases.find(c => c.status === 'part_year_resident');
if (!reciprocalCase || !businessCase || !partYearBusiness) throw new Error('Fictional cohort cases required');
const sweep: Array<[string, () => TaxYearInput, RegExp | 'prints']> = [
  ['reviewer TP4', () => ohioMoverWithHeader(tp4), 'prints'],
  ['a resident W-2 with no Ohio row', () => ohioMoverWithHeader(texasRow), 'prints'],
  ['the NJ mover', () => ohioMoverWithHeader(newJerseyMover), 'prints'],
  ['the retiree with Social Security', () => retireeWithSocialSecurity(), 'prints'],
  ['the resident Schedule C', tp8, 'prints'],
  ['the PA reciprocal refund', () => reciprocalOfficialReviewFixture(reciprocalCase).input, 'prints'],
  ['the resident credit', () => ohioResidentCreditOfficialReviewFixture(), 'prints'],
  // Ohio lane: the calculation admits other Ohio AGI beside reciprocal wages; the reciprocal review has no IT NRC page.
  ['the PA reciprocal claim with bank interest', () => reciprocalWithBankInterest2025('141.48').input, /reciprocal wages beside other Ohio AGI .* IT NRC page/u],
  ['the PA reciprocal claim with a W-2 for Pennsylvania work', () => reciprocalWithPennsylvaniaW2('8000.00', '245.60').input, /reciprocal wages beside other Ohio AGI .* IT NRC page/u],
  ['the nonresident business apportionment', () => businessPaperFixture(businessCase).input, 'prints'],
  ['the part-year business apportionment without a header', () => businessPaperFixture(partYearBusiness).input, /business review prints the IT NRC and schedules but not the IT 1040/u],
  ['a school district return', () => withEmployerId(talawandaTraditional()), /school district packet does not print IT 1040 review pages/u],
  ['a resident W-2 with Virginia withholding', () => ohioMoverWithHeader({ ...residentTwoEmployers, balanceDue: '347', statements: [firstOhio,
    statement('FICTIONAL VIRGINIA EMPLOYER', '90-7000613', '15200', '900', [{ state: 'VA', wages: '15200', withheld: '300' }])] }), /resident credit|other-state|Virginia|separate/u],
  ['a 1099-INT with tax-exempt interest', () => ohioMoverWithHeader({ ...residentTwoEmployers, interest: { amount: '400', residentAmount: '400', taxExempt: '25' } }),
    /tax-exempt interest|1099-INT has boxes other than box 1/u],
];
it.each(sweep)('OH packet prints the IT 1040 or names its hold for %s', async (_label, make, expected) => {
  let input: TaxYearInput;
  // A return the engine itself rejects is held loudly before any packet exists.
  try { input = make(); calculateFederalTax(input); } catch (error) { expect((error as Error).message).toMatch(/\w/u); expect(expected).not.toBe('prints'); return; }
  let dir = '';
  try {
    const built = await packet(input);
    dir = built.dir;
    const printed = built.reviews.includes('oh-it-1040-review.pdf');
    expect(printed).toBe(built.out.officialReviewHold === undefined);
    if (expected === 'prints') expect(printed, built.out.officialReviewHold).toBe(true);
    else expect(built.out.officialReviewHold).toMatch(new RegExp(`^Ohio official review pages not printed: .*(?:${expected.source})`, 'u'));
  } catch (error) {
    // A packet that cannot be prepared throws its own message; it never returns without the IT 1040 silently.
    if (expected === 'prints') throw error;
    expect((error as Error).message).toMatch(expected);
  } finally { if (dir) await rm(dir, { recursive: true, force: true }); }
});
