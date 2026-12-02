/** Spec: state/oh-sd-100-district-register.yaml#married-filing-jointly-review. Text and check marks read back from the saved PDFs. */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import type { SchoolDistrictFixtureInput } from '../fixtures/oh-school-district-sources.js';
import { crestlineCouple, talawandaCouple } from '../fixtures/oh-sd-100-married.js';

// Page text, plus the page-1 position of every flattened check box appearance that draws its check glyph (ZapfDingbats).
const read = String.raw`
import sys,json
from pypdf import PdfReader
from pypdf.generic import ContentStream
r=PdfReader(sys.argv[1],strict=True)
assert not r.get_fields()
page=r.pages[0]
xobjects=page['/Resources'].get('/XObject') or {}
def mul(a,b): return [a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]]
ctm=[1,0,0,1,0,0]; stack=[]; marks=[]
for operands,op in ContentStream(page.get_contents(),r).operations:
  if op==b'q': stack.append(ctm)
  elif op==b'Q': ctm=stack.pop()
  elif op==b'cm': ctm=mul([float(v) for v in operands],ctm)
  elif op==b'Do' and operands[0] in xobjects:
    x=xobjects[operands[0]].get_object(); full=mul([float(v) for v in x.get('/Matrix',[1,0,0,1,0,0])],ctm)
    if b'ZaDb' in x.get_data(): marks.append([round(full[4]),round(full[5])])
print(json.dumps({'pages':[p.extract_text() or '' for p in r.pages],'marks':marks}))
`;
type Read = { pages: string[]; marks: Array<[number, number]> };
const readPdf = (path: string): Read => JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', read, path], { encoding: 'utf8' })) as Read;
const tokens = (text: string) => text.split(/\s+/u).filter(Boolean);
const contains = (list: string[], run: readonly string[]) => list.some((_, start) => run.every((value, offset) => list[start + offset] === value));
// Official 2025 SD 100 page 1 widget rectangles (lower-left x, y): CHK_FILING_STATUS state 1 (single) 44,406; state 2, left of
// the printed "Married filing jointly" label, 185,406; state 3 (married filing separately) 293,406; PRIMARY_CHK0 473,324; SPOUSE_CHK0 523,324.
const checked = (marks: Array<[number, number]>, x: number, y: number) => marks.some(([mx, my]) => Math.abs(mx - x) <= 2 && Math.abs(my - y) <= 2);

async function render(input: SchoolDistrictFixtureInput) {
  const federal = calculateFederalTax(input), context = prepareOhioResidencyReview(input), directory = await mkdtemp(join(tmpdir(), 'oh-sd-married-'));
  try {
    const result = await fillOhioReferenceForms(redactReviewIdentifiers(input), federal, directory, {}, context);
    return { names: result.filledForms.map(path => basename(path)), sd: readPdf(join(directory, 'oh-sd-100-review.pdf')),
      wh: readPdf(join(directory, 'oh-sd-withholding-review.pdf')).pages[0] ?? '' };
  } finally { await rm(directory, { recursive: true, force: true }); }
}

const cases = [
  // Talawanda: line 1 80,000, line 4 4,300, line 5 75,700, line 6 757, line 11 800, refund 43; page 3 column A 75,700 x .0100 = 757.
  { kind: 'traditional Talawanda', build: talawandaCouple, district: '0909', amounts: ['80000', '4300', '75700', '757', '800', '43'], page3: ['0909', '75700', '.0100', '757'],
    primaryRow: ['P', '91-0000302', '50000', '5000'], spouseRow: ['S', '91-0000910', '30000', '3000', '87654321', '30000', '300'], total: '800' },
  // Crestline: line 7 200, line 11 250, refund 50; page 3 earned column 80,000 x .0025 = 200.
  { kind: 'earned Crestline', build: crestlineCouple, district: '1704', amounts: ['80000', '4300', '75700', '200', '250', '50'], page3: ['1704', '80000', '.0025', '200'],
    primaryRow: ['P', '91-0000302', '50000', '5000'], spouseRow: ['S', '91-0000910', '30000', '3000', '87654321', '30000', '100'], total: '250' },
] as const;

describe('OH SD 100 married filing jointly official review', () => {
  it.each(cases)('OH SD married couple prints the joint official review: $kind', async ({ build, district, amounts, page3, primaryRow, spouseRow, total }) => {
    const input = build(), { names, sd, wh } = await render(input);
    expect(names).toEqual(expect.arrayContaining(['oh-sd-100-review.pdf', 'oh-sd-withholding-review.pdf']));
    expect(sd.pages).toHaveLength(3);
    const first = tokens(sd.pages[0] ?? ''), second = new Set(tokens(sd.pages[1] ?? '')), third = new Set(tokens(sd.pages[2] ?? ''));
    expect(contains(first, ['AVERY', 'SCHOOL', 'JORDAN', 'SCHOOL']), 'taxpayer then spouse name').toBe(true);
    for (const value of [district, '12-31', '365', '1.0000']) expect(first.includes(value), `page 1 ${value}`).toBe(true);
    expect(checked(sd.marks, 185, 406), 'married filing jointly box').toBe(true);
    expect(checked(sd.marks, 44, 406), 'single box').toBe(false);
    expect(checked(sd.marks, 293, 406), 'married filing separately box').toBe(false);
    expect(checked(sd.marks, 473, 324) && checked(sd.marks, 523, 324), 'primary and spouse residency boxes').toBe(true);
    expect(sd.marks).toHaveLength(3);
    for (const value of amounts) expect(second.has(value), `page 2 ${value}`).toBe(true);
    for (const value of page3) expect(third.has(value), `page 3 ${value}`).toBe(true);
    for (const ssn of [input.taxpayer.primary.ssn, input.taxpayer.spouse?.ssn ?? 'missing']) expect(sd.pages.join(' ')).not.toContain(ssn);
    // Part B: the taxpayer's W-2 row is P with its own employer, the spouse's W-2 row is S with the spouse's employer.
    const rows = tokens(wh);
    expect(contains(rows, primaryRow), `SD WH ${primaryRow.join(' ')}`).toBe(true);
    expect(contains(rows, spouseRow), `SD WH ${spouseRow.join(' ')}`).toBe(true);
    expect(rows.filter(value => value === district)).toHaveLength(2);
    expect(rows.includes('12345678') && rows.includes(total)).toBe(true);
  }, 60_000);
});
