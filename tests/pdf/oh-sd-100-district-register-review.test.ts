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
import { crestlineEarned, hillsdaleToWooster, talawandaTraditional, woosterNonTaxingErroneous, woosterToTalawanda } from '../fixtures/oh-sd-100-district-register.js';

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
