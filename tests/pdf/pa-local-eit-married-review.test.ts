/** Spec: state/pa-local-eit-final-return.yaml#married-columns. The review page prints the taxpayer and spouse columns side by side. */
import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fillPALocalEITFinalReturnReview } from '@/pdf/fill-pa-local-eit-final-return.js';
import { cheltenhamCouple } from '../fixtures/pa-local-eit-final-return.js';

const readText = String.raw`
import sys,json
from pypdf import PdfReader
print(json.dumps([p.extract_text() or '' for p in PdfReader(sys.argv[1],strict=True).pages]))
`;
it('PA local married review page prints both columns without combining', async () => {
  const f = cheltenhamCouple(), directory = await mkdtemp(join(tmpdir(), 'pa-local-married-'));
  try {
    const path = await fillPALocalEITFinalReturnReview(Object.assign(f.input, { paLocalEITSources: f.sources }), directory);
    const [page] = JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', readText, path], { encoding: 'utf8' })) as string[];
    expect(page).toContain('SPOUSE: JORDAN TOWNSHIP');
    const text = (page ?? '').replace(/\s+/gu, ' ');
    // Taxpayer then spouse value after each label.
    expect(text).toContain('1. Gross compensation as reported on W-2(s) (PA Box 16) 60000 40000');
    expect(text).toContain('9. Tax liability (line 8 x resident rate) 900 600');
    expect(text).toContain('10. Earned income tax withheld (worksheet) 950 500');
    expect(text).not.toContain('100000');
    expect(page).not.toContain('900-71-0033');
  } finally { await rm(directory, { recursive: true, force: true }); }
}, 60_000);
