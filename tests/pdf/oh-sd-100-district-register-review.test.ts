/** Spec: state/oh-sd-100-district-register.yaml#official-review-output. Text read back from the saved PDFs. */
import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { schoolW2Packet, bindSchoolDistrictFixture, type SchoolDistrictFixtureInput } from '../fixtures/oh-school-district-sources.js';
import { crestlineEarned, hillsdaleToTalawanda, hillsdaleToWooster, talawandaTraditional, withSpecificPayroll, woosterNonTaxingErroneous, woosterToTalawanda } from '../fixtures/oh-sd-100-district-register.js';
import { b4a, b4b, payroll, unpaidBalance } from '../fixtures/oh-sd-100-reviewer.js';
import { retireeCrestline, retireeTalawanda, reviewerB2, talawandaWithInterest } from '../fixtures/oh-sd-100-non-wage-income.js';

const readText = String.raw`
import sys,json
from pypdf import PdfReader
r=PdfReader(sys.argv[1],strict=True)
assert not r.get_fields()
print(json.dumps([p.extract_text() or '' for p in r.pages]))
`;
function pages(path: string): string[] {
  return JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', readText, path], { encoding: 'utf8' })) as string[];
}
function withEmployerId(input: SchoolDistrictFixtureInput) {
  const state = schoolW2Packet(input).stateRows[0];
  if (!state) throw new Error('Fictional Ohio state row required');
  state.employerStateID = '12345678';
  bindSchoolDistrictFixture(input);
  return input;
}
const tokens = (text: string) => new Set(text.split(/\s+/u).filter(Boolean));

const cases = [
  { kind: 'traditional Talawanda', build: talawandaTraditional, residence: '0909', withheldFor: '0909', page1: ['0909', '12-31', '365'],
    page3: ['0909', '77850', '.0100', '779'], amounts: ['80000', '2150', '77850', '779', '800', '21'] },
  { kind: 'earned Crestline', build: crestlineEarned, residence: '1704', withheldFor: '1704', page1: ['1704', '12-31', '365'],
    page3: ['1704', '80000', '.0025', '200'], amounts: ['80000', '200', '250', '50'] },
  { kind: 'non-taxing Wooster', build: woosterNonTaxingErroneous, residence: '8510', withheldFor: '0302', page1: ['8510', '12-31', '365'],
    page3: [], amounts: ['80000', '2150', '77850', '1100'] },
  // Spec: state/oh-sd-100-district-register.yaml#in-ohio-move. Row factors as the form's own script truncates them.
  { kind: 'move Hillsdale to Wooster', build: hillsdaleToWooster, residence: '8510', withheldFor: '0302',
    page1: ['0302', '07-31', '212', '.5808', '8510', '08-01', '12-31', '153', '.4191'],
    page3: ['0302', '46464', '.0125', '581'], amounts: ['80000', '581', '1000', '419'] },
  { kind: 'move Wooster to Talawanda', build: woosterToTalawanda, residence: '0909', withheldFor: '0909',
    page1: ['8510', '03-31', '90', '.2465', '0909', '04-01', '12-31', '275', '.7534'],
    page3: ['0909', '58652', '.0100', '587'], amounts: ['80000', '2150', '77850', '587', '600', '13'] },
  // Spec: state/oh-sd-100-district-register.yaml#in-ohio-move-two-taxing-proration. Both page-3 column A schedules.
  { kind: 'move Hillsdale to Talawanda', build: hillsdaleToTalawanda, residence: '0909', withheldFor: '0302',
    page1: ['0302', '07-31', '212', '.5808', '0909', '08-01', '12-31', '153', '.4191'],
    page3: ['0909', '32627', '.0100', '326', '0302', '46464', '.0125', '581'], amounts: ['80000', '2150', '77850', '326', '581', '907', '1000', '93'] },
] as const;

it.each(cases)('OH SD register cohorts print the derived official review amounts: $kind', async ({ build, residence, withheldFor, page1, page3, amounts }) => {
  const input = withEmployerId(build()), federal = calculateFederalTax(input), context = prepareOhioResidencyReview(input);
  const directory = await mkdtemp(join(tmpdir(), 'oh-sd-register-'));
  try {
    const result = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, directory, {}, context);
    const names = result.filledForms.map(path => basename(path));
    expect(names).toContain('oh-sd-100-review.pdf');
    expect(names).toContain('oh-sd-withholding-review.pdf');
    const sd = pages(join(directory, 'oh-sd-100-review.pdf'));
    expect(sd).toHaveLength(3);
    for (const page of sd) expect(page).toContain('FOR REVIEW ONLY - NOT FOR FILING');
    const first = tokens(sd[0] ?? ''), second = tokens(sd[1] ?? ''), third = tokens(sd[2] ?? '');
    for (const value of page1)  // 01-01 is preprinted on row 1
      expect(first.has(value), `page 1 ${value}`).toBe(true);
    for (const value of amounts) expect(second.has(value), `page 2 ${value}`).toBe(true);
    for (const value of page3) expect(third.has(value), `page 3 ${value}`).toBe(true);
    if (!page3.length) for (const value of ['0909', '1704', '0302', '.0125']) expect(third.has(value), `page 3 blank ${value}`).toBe(false);
    expect((sd[0] ?? '') + (sd[1] ?? '')).not.toContain(input.taxpayer.primary.ssn);
    const wh = tokens(pages(join(directory, 'oh-sd-withholding-review.pdf'))[0] ?? '');
    for (const value of [withheldFor, '80000', '12345678']) expect(wh.has(value), `SD WH ${value}`).toBe(true);
    if (withheldFor !== residence) expect(wh.has(residence)).toBe(false);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);

// Spec: state/oh-sd-100-district-register.yaml#in-ohio-move-specific-payroll and #in-ohio-move-two-taxing-specific.
const reviewer = [
  { kind: 'B4a Wyoming to Cincinnati with pay records', build: () => withSpecificPayroll(b4a(), payroll('2812.20')),
    page1: ['3122', '07-31', '212', '.5808', '3101', '08-01', '12-31', '153', '.4191'], page3: ['3122', '38122', '.0125', '477'],
    amounts: ['67493', '2150', '65343', '477', '466', '11'], withholding: [['3122', '39371', '466']], total: '466' },
  { kind: 'B4b Athens to Yellow Springs with pay records', build: () => unpaidBalance(withSpecificPayroll(b4b(), payroll('3104.10'))),
    page1: ['0502', '08-31', '243', '.6657', '2907', '09-01', '12-31', '122', '.3342'], page3: ['2907', '24114', '.0200', '482', '0502', '49666', '.0100', '497'],
    amounts: ['74498', '2150', '72348', '482', '497', '979', '977', '2'], withholding: [['0502', '49666', '497'], ['2907', '24833', '480']], total: '977' },
] as const;

it.each(reviewer)('OH SD reviewer moves print the specifically identified review amounts: $kind', async ({ build, page1, page3, amounts, withholding, total }) => {
  const input = withEmployerId(build()), federal = calculateFederalTax(input), context = prepareOhioResidencyReview(input);
  const directory = await mkdtemp(join(tmpdir(), 'oh-sd-reviewer-'));
  try {
    await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, directory, {}, context);
    const sd = pages(join(directory, 'oh-sd-100-review.pdf'));
    const first = tokens(sd[0] ?? ''), second = tokens(sd[1] ?? ''), third = tokens(sd[2] ?? '');
    for (const value of page1) expect(first.has(value), `page 1 ${value}`).toBe(true);
    for (const value of amounts) expect(second.has(value), `page 2 ${value}`).toBe(true);
    for (const value of page3) expect(third.has(value), `page 3 ${value}`).toBe(true);
    const whText = pages(join(directory, 'oh-sd-withholding-review.pdf'))[0] ?? '', wh = tokens(whText);
    for (const row of withholding) for (const value of row) expect(wh.has(value), `SD WH ${value}`).toBe(true);
    expect(wh.has(total)).toBe(true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);

// Spec: state/oh-sd-100-district-register.yaml#non-wage-income-bases.
const nonWage = [
  { kind: 'Talawanda with bank interest', build: () => withEmployerId(talawandaWithInterest()), page3: ['0909', '79384', '.0100', '794'], amounts: ['81284', '1900', '79384', '794', '800', '6'], withholding: true },
  { kind: 'reviewer B2 Amanda-Clearcreek with bank interest', build: () => withEmployerId(reviewerB2()), page3: ['2301', '52310', '53594', '.0200', '1046'], amounts: ['53594', '2150', '51444', '1046'], withholding: true },
  { kind: 'retiree Talawanda', build: retireeTalawanda, page3: ['0909', '39980', '.0100', '400'], amounts: ['42130', '2150', '39980', '400'], withholding: false },
  { kind: 'retiree Crestline', build: retireeCrestline, page3: ['1704', '42130', '.0025'], amounts: ['42130', '2150', '39980'], withholding: false },
] as const;

it.each(nonWage)('OH SD non-wage income cohorts print the review pages: $kind', async ({ build, page3, amounts, withholding }) => {
  const input = build(), federal = calculateFederalTax(input), context = prepareOhioResidencyReview(input);
  const directory = await mkdtemp(join(tmpdir(), 'oh-sd-non-wage-'));
  try {
    const result = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, directory, {}, context);
    const names = result.filledForms.map(path => basename(path));
    expect(names).toContain('oh-sd-100-review.pdf');
    expect(names.includes('oh-sd-withholding-review.pdf')).toBe(withholding);
    const sd = pages(join(directory, 'oh-sd-100-review.pdf'));
    const second = tokens(sd[1] ?? ''), third = tokens(sd[2] ?? '');
    for (const value of amounts) expect(second.has(value), `page 2 ${value}`).toBe(true);
    for (const value of page3) expect(third.has(value), `page 3 ${value}`).toBe(true);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
