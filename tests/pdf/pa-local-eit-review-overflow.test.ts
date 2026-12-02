/** Spec: state/pa-local-eit-final-return.yaml#review-pdf-continuation. Inspector finding: worksheet rows past the first page
 * were drawn below the footer and off the page with no message. Every row must print above the footer on some page, each
 * continuation page repeats a "continued" heading, the footer is on every page, and the printed allowed amounts sum to line 10.
 * Cheltenham (1.5%) resident, Abington (NR 1%) work site: nothing is disallowed, so each row's allowed amount is its Box 19.
 */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Decimal from 'decimal.js';
import { calculatePALocalEITFinalReturns } from '@/engine/state/pa-local-eit-final-return.js';
import { fillPALocalEITFinalReturnReview } from '@/pdf/fill-pa-local-eit-final-return.js';
import { REVIEW_PDF_NOTICE } from '@/pdf/export-policy.js';
import { listPALocalEITRegister } from '@/engine/state/pa-local-eit-register.js';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { bindPALocalW2s, cheltenhamCouple, paLocalFixture, type PALocalFixture } from '../fixtures/pa-local-eit-final-return.js';

// Each text run with its baseline y; pdf-lib writes a fresh text matrix per drawText, so tm[5] is the page y.
const readRuns = String.raw`
import sys,json
from pypdf import PdfReader
out=[]
for page in PdfReader(sys.argv[1],strict=True).pages:
    runs=[]
    def visit(text,cm,tm,font,size):
        if text.strip(): runs.append([text.strip(), round(tm[5]*cm[3]+cm[5],2)])
    page.extract_text(visitor_text=visit)
    out.append(runs)
print(json.dumps(out))
`;
type Run = [string, number];
const pages = (path: string) => JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', readRuns, path], { encoding: 'utf8' })) as Run[][];

function employers(count: number, wages: string, withheld: string): PALocalFixture {
  return paLocalFixture(2025, [{ from: '2025-01-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP' }],
    Array.from({ length: count }, (_, i) => ({ employer: `FICTIONAL EMPLOYER ${i + 1}`, ein: `91-00${String(1000 + i)}`, box1: wages, box16: wages, box17: '0',
      local: [{ locality: '460101', wages, withheld, classification: 'act32_eit' as const, workPsdCode: '460101' }] })));
}
/** The last `spouseCount` W-2s belong to the spouse (CLGS-32-1 spouse column). */
function couple(count: number, spouseCount: number): PALocalFixture {
  const f = employers(count, '2000', '30.00'), spouse = { firstName: 'Jordan', lastName: 'Township', ssn: '900-71-0033' };
  f.input.taxpayer.filingStatus = 'married_filing_jointly';
  f.input.taxpayer.spouse = { ...spouse, dateOfBirth: '1988-05-05' };
  f.input.w2s.slice(count - spouseCount).forEach(w2 => {
    w2.accountHolder = 'spouse';
    if (w2.stateLocalSources) w2.stateLocalSources.owner = { accountHolder: 'spouse', originalTaxpayer: spouse };
  });
  bindPALocalW2s(f.input);
  f.sources.spouse = { originalTaxpayer: spouse, sameResidenceCalendarConfirmed: true };
  return f;
}

async function printed(f: PALocalFixture) {
  const directory = await mkdtemp(join(tmpdir(), 'pa-local-overflow-'));
  try {
    return pages(await fillPALocalEITFinalReturnReview(Object.assign(f.input, { paLocalEITSources: f.sources }), directory));
  } finally { await rm(directory, { recursive: true, force: true }); }
}
function check(result: Run[][], w2Count: number) {
  const footerTop = 18;
  for (const [index, page] of result.entries()) {
    expect(page.filter(([text]) => text === REVIEW_PDF_NOTICE)).toHaveLength(1);
    // Nothing but the footer sits in or below the footer band (plus a margin).
    expect(page.filter(([text, y]) => text !== REVIEW_PDF_NOTICE && y < footerTop + 12)).toEqual([]);
    if (index > 0) expect(page.some(([text]) => /continued/u.test(text))).toBe(true);
  }
  const text = result.flat().map(([value]) => value);
  for (let n = 1; n <= w2Count; n += 1) expect(text.filter(value => new RegExp(`^(?:Spouse )?W-2 ${n} row 1:`, 'u').test(value))).toHaveLength(1);
  const allowed = (prefix: RegExp) => text.reduce((sum, value, i) => {
    const owner = text.slice(0, i).reverse().find(row => /W-2 \d+ row \d+:/u.test(row)) ?? '';
    const match = /\ballowed (\d+\.\d{2})/u.exec(value);
    return match?.[1] && prefix.test(owner) ? sum.plus(match[1]) : sum;
  }, new Decimal(0));
  return { taxpayer: allowed(/^W-2/u), spouse: allowed(/^Spouse W-2/u) };
}

describe('PA local review page continuation', () => {
  it('PA local review prints all 30 worksheet rows above the footer on continuation pages', async () => {
    const f = employers(30, '2000', '30.00'), [r] = calculatePALocalEITFinalReturns(f.input, f.sources).returns;
    expect([r?.line1.toFixed(0), r?.line10.toFixed(0)]).toEqual(['60000', '900']);
    const result = await printed(f);
    expect(result.length).toBeGreaterThan(1);
    expect(check(result, 30).taxpayer.toFixed(0)).toBe('900');
  }, 60_000);
  it('PA local review prints all 12 worksheet rows of 5,000 / 75.00 above the footer', async () => {
    const f = employers(12, '5000', '75.00'), [r] = calculatePALocalEITFinalReturns(f.input, f.sources).returns;
    expect([r?.line1.toFixed(0), r?.line10.toFixed(0)]).toEqual(['60000', '900']);
    expect(check(await printed(f), 12).taxpayer.toFixed(0)).toBe('900');
  }, 60_000);
  it('PA local review prints taxpayer and spouse worksheet rows in their own columns across pages', async () => {
    const f = couple(24, 10), [r] = calculatePALocalEITFinalReturns(f.input, f.sources).returns;
    expect([r?.line10.toFixed(0), r?.spouse?.line10.toFixed(0)]).toEqual(['420', '300']);
    const totals = check(await printed(f), 24);
    expect([totals.taxpayer.toFixed(0), totals.spouse.toFixed(0)]).toEqual(['420', '300']);
  }, 60_000);
});

// Spec #review-pdf-wrap (finding P-1): every text run ends inside the 36-point right margin.
const readPlaced = String.raw`
import sys,json
from pypdf import PdfReader
out=[]
for page in PdfReader(sys.argv[1],strict=True).pages:
    def visit(text,cm,tm,font,size):
        if text.strip(): out.append([text.rstrip('\n'), round(tm[4],2), size, str((font or {}).get('/BaseFont',''))])
    page.extract_text(visitor_text=visit)
print(json.dumps(out))
`;
async function rightEdges(f: PALocalFixture) {
  const directory = await mkdtemp(join(tmpdir(), 'pa-local-wrap-'));
  try {
    const path = await fillPALocalEITFinalReturnReview(Object.assign(f.input, { paLocalEITSources: f.sources }), directory);
    const runs = JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', readPlaced, path], { encoding: 'utf8' })) as Array<[string, number, number, string]>;
    const doc = await PDFDocument.create(), regular = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
    return runs.map(([text, x, size, font]) => ({ text, end: x + (font.includes('Bold') ? bold : regular).widthOfTextAtSize(text, size) }));
  } finally { await rm(directory, { recursive: true, force: true }); }
}
const tooWide = (runs: Array<{ text: string; end: number }>) => runs.filter(run => run.text !== REVIEW_PDF_NOTICE && run.end > 612 - 36 + 0.01);

describe('PA local review page width', () => {
  it('PA local review wraps long taxpayer and spouse names inside the page', async () => {
    const f = cheltenhamCouple();
    Object.assign(f.input.taxpayer.primary, { firstName: 'Maximiliana-Evangelina', lastName: 'Featherstonehaugh-Cholmondeley' });
    Object.assign(f.input.taxpayer.spouse ?? {}, { firstName: 'Alexandria', lastName: 'Montgomery-Whitfield' });
    for (const w2 of f.input.w2s) {
      const owner = w2.stateLocalSources?.owner.originalTaxpayer, person = w2.accountHolder === 'spouse' ? f.input.taxpayer.spouse : f.input.taxpayer.primary;
      if (owner && person) Object.assign(owner, { firstName: person.firstName, lastName: person.lastName });
    }
    Object.assign(f.sources.owner.originalTaxpayer, { firstName: 'Maximiliana-Evangelina', lastName: 'Featherstonehaugh-Cholmondeley' });
    if (f.sources.spouse) Object.assign(f.sources.spouse.originalTaxpayer, { firstName: 'Alexandria', lastName: 'Montgomery-Whitfield' });
    bindPALocalW2s(f.input);
    const runs = await rightEdges(f);
    expect(tooWide(runs)).toEqual([]);
    const text = runs.map(run => run.text).join(' ');
    for (const word of ['MONTGOMERY-WHITFIELD', 'COMBINING INCOME IS NOT PERMITTED']) expect(text).toContain(word);
  }, 60_000);
  // The register rows with the widest municipality, school district, tax collection district and collector names.
  const register = listPALocalEITRegister(2025).filter(row => row.residentRate.gt(0) && row.municipalLowIncomeExemption.lt(60000));
  const widest = [...new Set((['municipality', 'schoolDistrict', 'taxCollectionDistrict', 'collector'] as const)
    .map(key => [...register].sort((a, b) => String(b[key] ?? '').length - String(a[key] ?? '').length)[0]?.psdCode))];
  it.each(widest)('PA local review fits the long register names of PSD %s inside the page', async psdCode => {
    const row = register.find(entry => entry.psdCode === psdCode);
    if (!row) throw new Error('register row missing');
    const f = paLocalFixture(2025, [{ from: '2025-01-01', through: '2025-12-31', psdCode: row.psdCode, municipalityName: row.municipality }],
      [{ employer: 'FICTIONAL EMPLOYER', ein: '91-0000110', box1: '60000', box16: '60000', box17: '0', local: [] }]);
    expect(tooWide(await rightEdges(f))).toEqual([]);
  }, 60_000);
});
