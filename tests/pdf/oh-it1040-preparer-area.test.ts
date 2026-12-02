/** Spec: spec/state/oh-it1040-preparer-area.yaml. The "P" beside PTIN on IT 1040 page 2 is the official blank's printed prefix. */
import { expect, it, vi } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { calculateFederalTax } from '@/engine/federal.js';
import { prepareOhioResidencyReview } from '@/engine/state/oh-residency-source.js';
import { fillOhioReferenceForms } from '@/pdf/mappings/2025/fill-oh-reference-forms.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { ohioMoverWithHeader, residentTwoEmployers } from '../fixtures/oh-mover-official-review.js';

vi.setConfig({ testTimeout: 30_000 });
const python = process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3';
const blank = resolve('forms/blank/2025/oh-it1040-bundle.pdf');

/** Reads the blank's preparer widgets, then every flattened widget the review draws inside them, and the page-2 text tokens. */
const inspect = `from pypdf import PdfReader
from pypdf.generic import ContentStream
import json, re, sys
blank = PdfReader(sys.argv[1], strict=True)
names = ('PREPARER_PRINTED_NAME', 'PREPARER_PHONE_NUM', 'PREPARER_TIN', 'PHONE_NUM', 'SIGN_DATE', 'NonPaidPrep')
areas = {}
for annot in blank.pages[1]['/Annots']:
    widget = annot.get_object()
    parent = widget.get('/Parent')
    name = widget.get('/T') or (parent.get_object().get('/T') if parent is not None else None)
    if name in names or name == 'SpeakPrep':
        areas[str(name)] = [float(value) for value in widget['/Rect']]
review = PdfReader(sys.argv[2], strict=True)
page = review.pages[1]
xobjects = page['/Resources']['/XObject']
stack, matrix, drawn = [], [1, 0, 0, 1, 0, 0], {}
for operands, operator in ContentStream(page.get_contents(), review).operations:
    if operator == b'q': stack.append(matrix)
    elif operator == b'Q': matrix = stack.pop()
    elif operator == b'cm':
        a, b, c, d, e, f = [float(value) for value in operands]
        m = matrix
        matrix = [a * m[0] + b * m[2], a * m[1] + b * m[3], c * m[0] + d * m[2], c * m[1] + d * m[3], e * m[0] + f * m[2] + m[4], e * m[1] + f * m[3] + m[5]]
    elif operator == b'Do' and str(operands[0]).startswith('/FlatWidget'):
        x, y = matrix[4], matrix[5]
        for name, (x1, y1, x2, y2) in areas.items():
            if min(x1, x2) - 1 <= x <= max(x1, x2) + 1 and min(y1, y2) - 1 <= y <= max(y1, y2) + 1:
                data = xobjects[operands[0]].get_object().get_data().decode('latin1')
                shown = ''.join(re.findall(r'\\((.*?)\\)\\s*Tj', data)) + ''.join(re.findall(r'<([0-9A-Fa-f]*)>\\s*Tj', data))
                drawn.setdefault(name, []).append(shown)
tokens = lambda text: text.replace(',', '').split()
schedule = PdfReader(sys.argv[3], strict=True).pages[0].extract_text() or ''
print(json.dumps({'areas': sorted(areas), 'drawn': drawn,
    'reviewP': tokens(page.extract_text() or '').count('P'), 'blankP': tokens(blank.pages[1].extract_text() or '').count('P'),
    'scheduleP': tokens(schedule).count('P')}))
`;

it('OH IT 1040 review page 2 leaves the preparer and PTIN area empty while Schedule W keeps P', async () => {
  const input = ohioMoverWithHeader(residentTwoEmployers);
  const dir = await mkdtemp(join(tmpdir(), 'oh-preparer-area-'));
  try {
    await fillOhioReferenceForms(redactReviewIdentifiers(input), calculateFederalTax(input), dir, {}, prepareOhioResidencyReview(input));
    const found = JSON.parse(execFileSync(python, ['-c', inspect, blank, join(dir, 'oh-it-1040-review.pdf'), join(dir, 'oh-schedule-of-withholding-review.pdf')], { encoding: 'utf8' })) as {
      areas: string[]; drawn: Record<string, string[]>; reviewP: number; blankP: number; scheduleP: number };
    expect(found.areas).toEqual(['NonPaidPrep', 'PHONE_NUM', 'PREPARER_PHONE_NUM', 'PREPARER_PRINTED_NAME', 'PREPARER_TIN', 'SIGN_DATE', 'SpeakPrep']);
    // Every flattened widget inside the preparer, phone, date and PTIN boxes shows no text.
    for (const [name, shown] of Object.entries(found.drawn)) expect(shown.join(''), name).toBe('');
    expect(found.drawn.PREPARER_TIN).toBeDefined();
    // The only "P" on page 2 is the blank's own printed PTIN prefix (P plus eight digits).
    expect(found.blankP).toBe(1);
    expect(found.reviewP).toBe(found.blankP);
    // Schedule of Withholding Part B prints P in the P/S column of each of the two W-2 rows.
    expect(found.scheduleP).toBe(2);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
