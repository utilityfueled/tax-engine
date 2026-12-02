/** Spec: state/oh-sd-100-district-register.yaml#official-review-row-count. Overflow check for the SD 100 review: the Schedule of
 * School District Withholding has five Part B rows on the official form (no drawn rows, no continuation page), so five rows
 * all print and a sixth holds the review with a reason instead of being dropped. Talawanda (0909) traditional, 80,000 wages.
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
import Decimal from 'decimal.js';
import { bindSchoolDistrictFixture, schoolW2, schoolW2Packet } from '../fixtures/oh-school-district-sources.js';
import { talawandaTraditional } from '../fixtures/oh-sd-100-district-register.js';

const readText = String.raw`
import sys,json
from pypdf import PdfReader
print(json.dumps([p.extract_text() or '' for p in PdfReader(sys.argv[1],strict=True).pages]))
`;
const pages = (path: string): string[] => JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', readText, path], { encoding: 'utf8' })) as string[];

/** `count` W-2s for Talawanda, each with one Box 18-20 school row (a second identical row on one W-2 is rejected as a duplicate).
 * The 80,000 wages split across the W-2s so the residency amounts stay as supplied; Ohio and federal withholding stay on W-2 1. */
function talawandaRows(count: number, withheld: string) {
  const input = talawandaTraditional(), first = schoolW2(input), packet = schoolW2Packet(input), coverage = input.ohioSchoolDistrict.w2Sources[0];
  if (!coverage) throw new Error('Fictional coverage missing');
  const forms = count, total = new Decimal('80000'), each = total.dividedToIntegerBy(forms);
  input.w2s = []; input.ohioSchoolDistrict.w2Sources = [];
  for (let index = 0; index < forms; index += 1) {
    const wages = (index === forms - 1 ? total.minus(each.times(forms - 1)) : each).toFixed();
    const w2 = { ...structuredClone(first), employer: { name: `FICTIONAL SD EMPLOYER ${index + 1}`, ein: `91-00${1000 + index}` }, wages,
      federalWithheld: index === 0 ? first.federalWithheld : '0', socialSecurityWages: wages, socialSecurityWithheld: new Decimal(wages).times('0.062').toFixed(2),
      medicareWages: wages, medicareWithheld: new Decimal(wages).times('0.0145').toFixed(2), stateWages: wages, stateTaxWithheld: index === 0 ? first.stateTaxWithheld : '0',
      localWages: wages, localTaxWithheld: withheld, localityName: 'TALAWANDA CSD 0909' };
    const localRows = Array.from({ length: 1 }, (_, i) => ({ printedRow: i + 1, sourceReference: `PRIVATE-SD-ROW-${index + 1}-${i + 1}`, localityNameStatus: 'reported' as const, localityName: 'TALAWANDA CSD 0909', wages, withheld }));
    w2.stateLocalSources = { ...structuredClone(packet), sourceReference: `PRIVATE-SD-W2-${index + 1}`, localReporting: 'single', localRows,
      stateRows: [{ printedRow: 1, sourceReference: `PRIVATE-OH-ROW-${index + 1}`, state: 'OH', employerStateIDStatus: 'reported', employerStateID: String(12345678 + index), wages, withheld: w2.stateTaxWithheld }] };
    input.w2s.push(w2);
    input.ohioSchoolDistrict.w2Sources.push({ ...structuredClone(coverage), w2Index: index, sourceReference: `PRIVATE-CHECKED-W2-${index + 1}`,
      localRows: localRows.map(row => ({ printedRow: row.printedRow, sourceReference: `PRIVATE-CLASSIFIED-${index + 1}-${row.printedRow}`, classification: 'school_district' as const, districtCode: '0909' })) });
  }
  bindSchoolDistrictFixture(input);
  return input;
}
async function render(count: number, withheld = '100') {
  const input = talawandaRows(count, withheld), federal = calculateFederalTax(input), context = prepareOhioResidencyReview(input);
  const sd = calculateOhioResidentReturn(buildOhioResidentReturnInput(input, federal)).sd100;
  const directory = await mkdtemp(join(tmpdir(), 'oh-sd-rows-'));
  try {
    const result = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, directory, {}, context);
    const names = result.filledForms.map(path => basename(path));
    return { sd, names, wh: names.includes('oh-sd-withholding-review.pdf') ? pages(join(directory, 'oh-sd-withholding-review.pdf')) : [] };
  } finally { await rm(directory, { recursive: true, force: true }); }
}

describe('OH SD withholding schedule row count', () => {
  it('OH SD prints all five school withholding rows on the schedule', async () => {
    const { sd, names, wh } = await render(5, '160');
    expect(sd?.line11_sdWithholding.toFixed(0)).toBe('800');
    expect(names).toContain('oh-sd-withholding-review.pdf');
    expect(wh).toHaveLength(1);
    const text = wh[0] ?? '';
    // Each Part B row prints its 160 withheld and its employer's EIN; the schedule total is 800.
    expect(text.split(/\s+/u).filter(token => token === '160')).toHaveLength(5);
    for (const ein of ['91-001000', '91-001001', '91-001002', '91-001003', '91-001004']) expect(text).toContain(ein);
    expect(text.split(/\s+/u)).toContain('800');
  }, 60_000);
  it('OH SD holds the review for a sixth school withholding row instead of dropping it', async () => {
    await expect(render(6, '160')).rejects.toThrow(/Ohio school official review held: more than five school district withholding rows need a continuation schedule/);
  }, 60_000);
  it('OH SD holds for thirty school withholding rows', async () => {
    await expect(render(30)).rejects.toThrow(/more than five school district withholding rows need a continuation schedule/);
  }, 60_000);
});
