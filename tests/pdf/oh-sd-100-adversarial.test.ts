/** Spec: state/oh-sd-100-district-register.yaml#official-review-hold, #county, #municipal-city-name, #printed-sd-prefix.
 * Adversarial leads F2, F4, F5 and the Ohio part of F8 with the reviewer's inputs. Expected amounts hand-derived before running.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { calculateFederalTax } from '@/engine/federal.js';
import { buildOhioResidentReturnInput } from '@/engine/state/oh-input-adapter.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { calculateOhioResidentReturn } from '@/engine/state/oh-return.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { bindSchoolDistrictFixture, schoolW2, schoolW2Packet, type SchoolDistrictFixtureInput } from '../fixtures/oh-school-district-sources.js';
import { crestlineEarned, hillsdaleToTalawanda, hillsdaleToWooster, ohioDistrictCohortFixture, talawandaTraditional, withSpecificPayroll, woosterNonTaxingErroneous, woosterToTalawanda } from '../fixtures/oh-sd-100-district-register.js';
import { b1, b3, b4a, b4b, payroll, unpaidBalance } from '../fixtures/oh-sd-100-reviewer.js';
import { retireeCrestline, retireeTalawanda, reviewerB2, talawandaWithInterest } from '../fixtures/oh-sd-100-non-wage-income.js';

const readText = String.raw`
import sys,json
from pypdf import PdfReader
print(json.dumps([p.extract_text() or '' for p in PdfReader(sys.argv[1],strict=True).pages]))
`;
const pages = (path: string): string[] => JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', readText, path], { encoding: 'utf8' })) as string[];
const tokens = (text: string) => new Set(text.split(/\s+/u).filter(Boolean));

function withEmployerId(input: SchoolDistrictFixtureInput) {
  for (const w2 of input.w2s) { const state = w2.stateLocalSources?.stateRows[0]; if (state) state.employerStateID = '12345678'; }
  bindSchoolDistrictFixture(input);
  return input;
}
/** Variant A: Talawanda plus a second employer with Box 1 3,000, an OH row 3,000 / 60 and no local row. */
function talawandaSecondEmployer() {
  const input = talawandaTraditional(), first = schoolW2(input), packet = schoolW2Packet(input);
  const second = { ...structuredClone(first), employer: { name: 'FICTIONAL SECOND EMPLOYER', ein: '91-0000909' }, wages: '3000', federalWithheld: '300',
    socialSecurityWages: '3000', socialSecurityWithheld: '186', medicareWages: '3000', medicareWithheld: '43.50', stateWages: '3000', stateTaxWithheld: '60',
    localWages: '0', localTaxWithheld: '0', localityName: '' };
  second.stateLocalSources = { ...structuredClone(packet), sourceReference: 'PRIVATE-SECOND-W2-ALL-PAGES', localReporting: 'none', localRows: [],
    stateRows: [{ printedRow: 1, sourceReference: 'PRIVATE-SECOND-OH-ROW', state: 'OH', employerStateIDStatus: 'reported', employerStateID: '87654321', wages: '3000', withheld: '60' }] };
  input.w2s.push(second);
  input.ohioSchoolDistrict.w2Sources.push({ w2Index: 1, sourceReference: 'PRIVATE-SECOND-W2-CHECKED', box14SchoolDistrictReporting: { status: 'none', sourceReference: 'PRIVATE-SECOND-BOX14' }, localRows: [] });
  const wages = (input.ohioResidency as { owners: Array<{ amounts?: { wages?: Record<string, string> } }> }).owners[0]?.amounts?.wages;
  if (wages) Object.assign(wages, { federalAmount: '83000', residentAmount: '83000' });
  return withEmployerId(unpaidBalance(input));
}
/** Variant B: Crestline (earned 0.25%) with no Box 18-20 row; the balance is unpaid. */
function crestlineNoSchoolRow() {
  const input = crestlineEarned(), packet = schoolW2Packet(input);
  packet.localRows = []; packet.localReporting = 'none';
  Object.assign(schoolW2(input), { localWages: '0', localTaxWithheld: '0', localityName: '' });
  const coverage = input.ohioSchoolDistrict.w2Sources[0];
  if (coverage) coverage.localRows = [];
  return withEmployerId(unpaidBalance(input));
}
async function render(input: SchoolDistrictFixtureInput) {
  const federal = calculateFederalTax(input), context = prepareOhioResidencyReview(input), directory = await mkdtemp(join(tmpdir(), 'oh-sd-adversarial-'));
  try {
    const result = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, directory, {}, context);
    const names = result.filledForms.map(path => basename(path));
    const sd = names.includes('oh-sd-100-review.pdf') ? pages(join(directory, 'oh-sd-100-review.pdf')) : [];
    const wh = names.includes('oh-sd-withholding-review.pdf') ? pages(join(directory, 'oh-sd-withholding-review.pdf'))[0] ?? '' : undefined;
    return { names, sd, wh };
  } finally { await rm(directory, { recursive: true, force: true }); }
}

describe('OH SD 100 adversarial leads', () => {
  // F2 variant A. MAGI 83,000 > 80,000 so the exemption is 1,900 (booklet exemption table); line 5 81,100;
  // Talawanda 1% = 811; withholding 800 (the only school row); tax due 11. Part B lists only the first employer.
  it('OH SD prints the official pages for two W-2s when only one carries school withholding', async () => {
    const { names, sd, wh } = await render(talawandaSecondEmployer());
    expect(names).toContain('oh-sd-100-review.pdf');
    for (const value of ['83000', '1900', '81100', '811', '800', '11']) expect(tokens(sd[1] ?? '').has(value), `page 2 ${value}`).toBe(true);
    const rows = tokens(wh ?? '');
    for (const value of ['0909', '80000', '800', '12345678']) expect(rows.has(value), `SD WH ${value}`).toBe(true);
    expect(rows.has('87654321')).toBe(false);
  }, 60_000);
  // F2 variant B. Crestline earned base: wages 80,000 x .0025 = 200; no school withholding; 200 due; no withholding schedule.
  it('OH SD prints the official pages without a withholding schedule when no school tax was withheld', async () => {
    const { names, sd, wh } = await render(crestlineNoSchoolRow());
    expect(names).toContain('oh-sd-100-review.pdf');
    expect(wh).toBeUndefined();
    for (const value of ['80000', '200']) expect(tokens(sd[1] ?? '').has(value), `page 2 ${value}`).toBe(true);
    for (const value of ['1704', '.0025', '200']) expect(tokens(sd[2] ?? '').has(value), `page 3 ${value}`).toBe(true);
  }, 60_000);

  // Every admitted cohort prints its SD 100 pages or holds with a reason; none is dropped silently.
  const cohorts: Array<[string, () => SchoolDistrictFixtureInput]> = [
    ['Talawanda', talawandaTraditional], ['Crestline', crestlineEarned], ['Wooster non-taxing', woosterNonTaxingErroneous],
    ['Hillsdale to Wooster', hillsdaleToWooster], ['Wooster to Talawanda', woosterToTalawanda], ['Hillsdale to Talawanda', hillsdaleToTalawanda],
    ['B1', b1], ['B3', b3], ['B4a pay records', () => withSpecificPayroll(b4a(), payroll('2812.20'))], ['B4b pay records', () => unpaidBalance(withSpecificPayroll(b4b(), payroll('3104.10')))],
    ['B2 interest', reviewerB2], ['Talawanda interest', talawandaWithInterest], ['retiree Talawanda', retireeTalawanda], ['retiree Crestline', retireeCrestline],
    ['second employer', talawandaSecondEmployer], ['no school row', crestlineNoSchoolRow],
  ];
  it.each(cohorts)('OH SD admitted cohort %s prints its official pages or holds with a reason', async (_name, build) => {
    const input = withEmployerId(build()), federal = calculateFederalTax(input);
    const sd = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, federal)).sd100;
    expect(sd).toBeDefined();
    try {
      const { names } = await render(input);
      expect(names).toContain('oh-sd-100-review.pdf');
      if (sd?.line11_sdWithholding.gt(0)) expect(names).toContain('oh-sd-withholding-review.pdf');
    } catch (error) {
      expect(String(error)).toMatch(/Ohio school official review held: .+; the SD 100 pages and withholding schedule are not printed/);
    }
  }, 60_000);

  // F4. Booklet: "enter the first four letters of the county in which you lived during the majority of the tax year".
  it('OH SD prints the confirmed county, and derives it for a one-county district', async () => {
    const talawanda = talawandaTraditional();
    talawanda.ohioSchoolDistrict.residence.county = { sourceReference: 'PRIVATE-COUNTY-AUDITOR-RECORD', countyName: 'Butler' };
    expect(tokens((await render(withEmployerId(talawanda))).sd[0] ?? '').has('BUTL')).toBe(true);
    expect(tokens((await render(withEmployerId(b1()))).sd[0] ?? '').has('HAMI')).toBe(true);
    const wrong = talawandaTraditional();
    wrong.ohioSchoolDistrict.residence.county = { sourceReference: 'PRIVATE-COUNTY-AUDITOR-RECORD', countyName: 'Wayne' };
    await expect(render(withEmployerId(wrong))).rejects.toThrow(/held: the confirmed county WAYNE is not an Ohio county of district 0909/);
  }, 60_000);

  // F5. A city income tax row printed "OXFORD" (declared municipal with that name) no longer rejects the SD 100; it adds nothing.
  it('OH SD ignores a municipal row that prints the city name', async () => {
    const input = talawandaTraditional(), packet = schoolW2Packet(input), coverage = input.ohioSchoolDistrict.w2Sources[0];
    packet.localReporting = 'multiple';
    packet.localRows.push({ printedRow: 2, sourceReference: 'PRIVATE-OXFORD-CITY-ROW', localityNameStatus: 'reported', localityName: 'OXFORD', wages: '80000', withheld: '1600' });
    coverage?.localRows.push({ printedRow: 2, sourceReference: 'PRIVATE-OXFORD-CLASSIFICATION', classification: 'municipal', municipalityCode: 'OXFORD' });
    bindSchoolDistrictFixture(input);
    const state = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, calculateFederalTax(input)));
    expect([state.sd100?.line6_traditionalTax, state.sd100?.line11_sdWithholding].map(v => v?.toFixed(0))).toEqual(['779', '800']);
    const school = talawandaTraditional(), schoolPacket = schoolW2Packet(school), schoolCoverage = school.ohioSchoolDistrict.w2Sources[0];
    schoolPacket.localReporting = 'multiple';
    schoolPacket.localRows.push({ printedRow: 2, sourceReference: 'PRIVATE-MISCLASSIFIED', localityNameStatus: 'reported', localityName: 'HILLSDALE LSD', wages: '80000', withheld: '10' });
    schoolCoverage?.localRows.push({ printedRow: 2, sourceReference: 'PRIVATE-MISCLASSIFIED', classification: 'municipal', municipalityCode: 'HILLSDALE LSD' });
    bindSchoolDistrictFixture(school);
    expect(() => buildOhioResidentReturnInput(school, calculateFederalTax(school))).toThrow(/municipal local row classification contradicts its original/);
  });

  // F8. Box 20 "SD0909" names the Talawanda code without a space.
  it('OH SD reads a school code printed directly after SD', () => {
    const input = ohioDistrictCohortFixture({ residence: { code: '0909', name: 'Talawanda CSD', city: 'Oxford', zip: '45056' }, withheldFor: { code: '0909', locality: 'SD0909' }, withheld: '800' });
    const state = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, calculateFederalTax(input)));
    expect(state.sd100?.line11_sdWithholding.toFixed(0)).toBe('800');
  });
});
