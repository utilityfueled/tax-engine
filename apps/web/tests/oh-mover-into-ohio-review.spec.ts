// Spec: spec/state/pa-oh-reciprocal-pairs.yaml browser-oh-mover-review-2025. The 2025 Ohio mover into Columbus (VA to OH on
// July 1) is saved, reopened, and the review PDF is downloaded from the Return Bundle; its printed text is read back.
// Hand-derived in spec/state/oh-mover-nonresident-official-review.yaml mover-in-values: Ohio taxable nonbusiness income
// $58,850, tax $342 + 0.0275 x $32,800 = $1,244; IT NRC 18b $24,400, 19 .4000, 20 = round($1,244 x .4000) = $498; tax after
// credits $746; Ohio withholding $800; refund $54; part-year status, VA, district 2503, FRAN, residency 07 01 25 to 12 31 25.
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { ohioMoverIntoOhioBrowserState } from '../../../tests/fixtures/oh-mover-into-ohio-browser';
import { distribution, savedGuidedState, seedGuidedState, startGuidedReturn } from './helpers/journey-distribution';

const required = <T,>(value: T | null | undefined): T => { if (value == null) throw new Error('Fictional source required'); return value; };
const printed = ['2503', 'FRAN', 'VA', '36600', '24400', '.4000', '1244', '498', '746', '800', '54'];

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
  test.describe(`Ohio mover into Columbus at ${viewport.width}px (${distribution})`, () => {
    test('saves, reopens and downloads the Ohio part-year review PDF', async ({ page }, testInfo) => {
      testInfo.annotations.push({ type: 'distribution', description: distribution });
      await page.setViewportSize(viewport);
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      const state = ohioMoverIntoOhioBrowserState();
      const person = required(state.sectionData['personal-info']);
      const id = await startGuidedReturn(page);
      await seedGuidedState(page, id, state);

      // Save and reopen: the confirmed Ohio residency, payments and header survive a reload unchanged.
      await page.reload();
      const reopened = required((await savedGuidedState(page, id)).sectionData['state-return']);
      expect(reopened.ohioResidency).toEqual(state.sectionData['state-return']?.ohioResidency);
      expect(reopened.ohioReturnHeaderSources).toEqual(state.sectionData['state-return']?.ohioReturnHeaderSources);

      await page.locator('.guided-progress-steps').getByRole('button', { name: 'Final Review', exact: true }).click();
      await page.getByRole('button', { name: 'Open Full Return', exact: true }).click();
      const bundle = page.getByRole('region', { name: 'Return Bundle', exact: true });
      await expect(bundle).toBeVisible();
      const downloading = page.waitForEvent('download');
      const response = page.waitForResponse(value => value.url().endsWith('/api/workspace/filled-return'));
      await bundle.getByRole('button', { name: 'Download Review PDF', exact: true }).click();
      const answer = await response;
      expect(answer.status()).toBe(200);
      const included = required(answer.headers()['x-tax-engine-included-forms']).split(',');
      for (const form of ['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf', 'oh-schedule-credits-review.pdf', 'oh-schedule-of-withholding-review.pdf'])
        expect(included).toContain(form);
      expect(included).not.toContain('oh-sd-100-review.pdf');
      const output = testInfo.outputPath(`oh-mover-review-${viewport.width}.pdf`);
      await (await downloading).saveAs(output);
      const text = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c',
        'from pypdf import PdfReader\nimport sys\nprint("\\n".join(p.extract_text() or "" for p in PdfReader(sys.argv[1],strict=True).pages))', output],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 30_000 });
      const words = text.replaceAll(',', '').split(/\s+/u);
      // Identity (the review copy prints the name, never the SSN), residency and key money lines.
      expect(words.join(' ').toUpperCase()).toContain(person.lastName.toUpperCase());
      expect(words).not.toContain(person.ssn);
      for (const value of printed) expect(words, value).toContain(value);
      expect(text.replace(/\s+/g, ' ')).toMatch(/07 01 25/);
      expect(errors).toEqual([]);
    });
  });
}
