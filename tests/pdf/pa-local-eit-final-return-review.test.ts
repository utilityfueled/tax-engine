/** Spec: state/pa-local-eit-final-return.yaml#review-pdf. Text read back from the saved PDF. */
import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fillPALocalEITFinalReturnReview } from '@/pdf/fill-pa-local-eit-final-return.js';
import { abingtonToCheltenham, cheltenhamFullYear, cheltenhamPhiladelphia, type PALocalFixture } from '../fixtures/pa-local-eit-final-return.js';

const readText = String.raw`
import sys,json
from pypdf import PdfReader
r=PdfReader(sys.argv[1],strict=True)
print(json.dumps([p.extract_text() or '' for p in r.pages]))
`;
const pages = (path: string) => JSON.parse(execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c', readText, path], { encoding: 'utf8' })) as string[];
const attach = (f: PALocalFixture) => Object.assign(f.input, { paLocalEITSources: f.sources });
// pypdf returns the right-aligned amount on the line after its label.
const lineValue = (page: string, label: string) => { const rows = page.split('\n'), at = rows.indexOf(label); return at < 0 ? undefined : rows[at + 1]?.trim(); };

it('PA local final return review prints each municipality return', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'pa-local-eit-'));
  try {
    const moved = pages(await fillPALocalEITFinalReturnReview(attach(abingtonToCheltenham()), join(directory, 'moved')));
    expect(moved).toHaveLength(2);
    for (const page of moved) {
      expect(page).toContain('FOR REVIEW ONLY - NOT FOR FILING');
      expect(page).toContain('RILEY TOWNSHIP');
      expect(page).not.toContain('900-71-0032');
      expect(page).not.toContain('900710032');
      expect(page).toContain('MONTGOMERY TAX COLLECTION DISTRICT');
      expect(page).toContain('Berkheimer Tax Administrator');
    }
    expect(moved[0]).toContain('Resident PSD code: 460101');
    expect(moved[0]).toContain('2025-01-01 to 2025-06-30');
    expect(lineValue(moved[0] ?? '', '9. Tax liability (line 8 x resident rate)')).toBe('300');
    expect(lineValue(moved[0] ?? '', '14. Refund')).toBe('75');
    expect(moved[1]).toContain('Resident PSD code: 460301');
    expect(moved[1]).toContain('2025-07-01 to 2025-12-31');
    expect(lineValue(moved[1] ?? '', '1. Gross compensation as reported on W-2(s) (PA Box 16)')).toBe('30000');
    expect(lineValue(moved[1] ?? '', '19. Total amount due')).toBe('75');

    const [full] = pages(await fillPALocalEITFinalReturnReview(attach(cheltenhamFullYear()), join(directory, 'full')));
    expect(lineValue(full ?? '', '10. Earned income tax withheld (worksheet)')).toBe('950');
    expect(lineValue(full ?? '', '14. Refund')).toBe('50');
    const [philadelphia] = pages(await fillPALocalEITFinalReturnReview(attach(cheltenhamPhiladelphia()), join(directory, 'phl')));
    expect(lineValue(philadelphia ?? '', '12. Out-of-state or Philadelphia credits')).toBe('900');
    expect(philadelphia).toContain('philadelphia_wage_tax');
    await expect(fillPALocalEITFinalReturnReview(attach(cheltenhamFullYear(2026)), join(directory, 'y2026'))).rejects.toThrow(/2026/);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
