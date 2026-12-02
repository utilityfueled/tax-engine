// Spec: spec/state/pa-oh-reciprocal-pairs.yaml browser-pa-mover-paper-2025. The PA inbound mover with two W-2s (2025), with
// the W-2s entered in either order: upload both original Copy B PDFs, choose them in the federal paper details, confirm, save
// and reopen, then prepare and download the private PA-40 and read its printed text. Hand-derived in
// tests/fixtures/pa-mover-two-w2.ts: PA-40 1a 24000; 24,000 x 3.07% = 736.80 -> 737 on line 12; line 13 737 (736.80 withheld);
// part-year resident from 07/15 through 12/31. Needs a self-host server with TAX_ENGINE_PRIVATE_PAPER_REHEARSAL=1 on
// localhost (apps/web/src/lib/private-paper-rehearsal.ts). Hosted is not run: the hosted rehearsal needs a Vercel preview
// with its own actor, and the hosted shell renames uploads so no Copy B can be chosen (state-cohort-encrypted-recovery.test.ts).
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test, type Download, type Locator, type Page } from '@playwright/test';
import { getGuidedSectionRoute, jumpToSection, type GuidedFlowState } from '../src/lib/guided-interview-flow';
import { printedRows } from '../../../tests/pdf/printed-page-text';
import { page1Line, page2Line, printedAt } from '../../../tests/apps/web/pa-private-paper-sources';
import { ordinaryW2PaperFacts } from '../../../tests/guided-interview/ordinary-w2-paper';
import { moverAsOfDate, paInboundMoverTwoW2Interview } from '../../../tests/fixtures/pa-mover-two-w2';
import { distribution, savedGuidedState, seedGuidedState, startGuidedReturn } from './helpers/journey-distribution';

const required = <T,>(value: T | null | undefined): T => { if (value == null) throw new Error('Fictional source required'); return value; };
const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
function control(scope: Page | Locator, label: string): Locator {
  const page = 'page' in scope && typeof scope.page === 'function' ? scope.page() : scope as Page;
  return scope.locator('label').filter({ has: page.getByText(label, { exact: true }) }).locator('input,select');
}
async function downloaded(download: Download) { return new Uint8Array(await readFile(await download.path())); }

/** The confirmed interview at W-2 Income, with the federal paper answers saved but no Copy B chosen for either W-2. */
function seeded(state: GuidedFlowState): GuidedFlowState {
  const facts = ordinaryW2PaperFacts(2025);
  state.federalOrdinaryPaperDraft = { ...facts, copyBDelivery: '', sourceReference: '', copyBConfirmed: null, occupation: 'Office clerk',
    secondW2: { copyBDelivery: '', copyBDocumentId: '', sourceReference: '', employeeFirstName: '', employeeMiddleInitial: '', employeeLastName: '',
      employeeSsn: '', copyBConfirmed: null }, twoEmployersConfirmed: null };
  state.completedSections = getGuidedSectionRoute(state).map(section => section.id);
  return jumpToSection(state, 'income-w2');
}

for (const reversed of [false, true]) for (const width of [1280, 390]) {
  test.describe(`PA mover with two W-2s, ${reversed ? 'NY W-2 entered first' : 'PA W-2 entered first'}, at ${width}px (${distribution})`, () => {
    test.skip(distribution === 'hosted', 'The private PA paper rehearsal is self-host on localhost only; hosted cannot choose an uploaded Copy B.');

    test('uploads both originals, confirms the federal paper sources, reopens and downloads the private PA-40', async ({ page }) => {
      test.info().annotations.push({ type: 'distribution', description: distribution }, { type: 'entry order', description: reversed ? 'NY, PA' : 'PA, NY' });
      // The PA-40 panel renders only when the server runs the private rehearsal (TAX_ENGINE_PRIVATE_PAPER_REHEARSAL=1 on
      // localhost); its blank-form route answers 404 otherwise. The managed suite server in playwright.config.ts does not
      // set it, so say so instead of failing at the missing panel.
      const rehearsal = await page.request.get('/api/workspace/paper-rehearsal-blank?year=2025&form=pa-40');
      test.skip(rehearsal.status() === 404, 'Server started without TAX_ENGINE_PRIVATE_PAPER_REHEARSAL=1: no private PA-40 rehearsal to download.');
      expect(rehearsal.ok()).toBe(true);
      await page.clock.setFixedTime(new Date(`${moverAsOfDate}T12:00:00`));
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      const errors: string[] = [];
      page.on('pageerror', error => errors.push(error.message));
      const { state, w2s, originals } = await paInboundMoverTwoW2Interview(reversed);
      const id = await startGuidedReturn(page);
      await seedGuidedState(page, id, seeded(state));

      // W-2 Income: upload both fictional Copy B PDFs in entry order through the visible upload control.
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: 'Upload W-2 PDF', exact: true }).first().click()]);
      await chooser.setFiles(originals.map(o => ({ name: o.file.name, mimeType: 'application/pdf', buffer: Buffer.from(o.contents) })));
      await expect.poll(() => page.evaluate(id => (JSON.parse(localStorage.getItem('tax-engine.return-workspaces.v1') ?? '{}').workspaces?.[id]?.documents ?? []).length, id)).toBe(2);

      // Review: choose each uploaded original, check it, confirm the two employers and the federal paper sources.
      await page.locator('.guided-progress-step').filter({ hasText: /^Review & Summary$/ }).first().evaluate(node => (node.tagName === 'BUTTON' ? node : node.querySelector('button'))?.click());
      const federal = page.getByRole('region', { name: 'Federal paper return details' });
      await expect(federal).toBeVisible();
      for (const [index, original] of originals.entries()) {
        const fieldset = federal.getByRole('group', { name: `W-2 original ${index + 1} · ${required(w2s[index]).employer}`, exact: true });
        await control(fieldset, 'W-2 Copy B delivery').selectOption('uploaded-original');
        const pdf = control(fieldset, 'Original W-2 Copy B PDF');
        await pdf.selectOption({ label: original.file.name });
        if (index === 1) {
          await control(fieldset, 'Employee first name on W-2 (Box e)').fill('Jordan');
          await control(fieldset, 'Employee middle initial on W-2 (Box e)').fill('A');
          await control(fieldset, 'Employee last name on W-2 (Box e)').fill('Example');
          await control(fieldset, 'Employee SSN on W-2 (Box a)').fill('111-22-3333');
        }
        await control(fieldset, 'I checked the original Copy B against the W-2 information entered above.').selectOption('true');
      }
      await control(federal, 'I checked both original W-2s from different employers. They are my only income. I have no dependents, adjustments, credits, additional taxes or other federal payments.').selectOption('true');
      await federal.getByRole('button', { name: 'Confirm federal paper sources', exact: true }).click();
      await expect(federal.getByRole('alert')).toHaveCount(0);
      await expect(federal.getByText(/^Federal paper sources confirmed\./)).toBeVisible();

      // Save and reopen: the confirmation and both attachments survive a reload.
      await page.reload();
      await expect(page.getByRole('region', { name: 'Federal paper return details' }).getByText(/^Federal paper sources confirmed\./)).toBeVisible();
      const reopened = required((await savedGuidedState(page, id)).federalOrdinaryPaperDraft);
      expect([reopened.attachment?.sha256, reopened.secondW2?.attachment?.sha256]).toEqual(originals.map(o => sha(o.contents)));

      // Private PA-40 (advanced mode's Draft Return Bundle): print details, prepare, download and read the printed pages.
      await page.getByRole('button', { name: 'Switch to advanced mode', exact: true }).click();
      const paper = page.getByRole('region', { name: 'Private Pennsylvania paper return' });
      await expect(paper).toBeVisible();
      await paper.getByLabel('Daytime telephone').fill('7175550138');
      await paper.getByLabel('I checked my telephone and suffix against my paper return details.').check();
      await paper.getByRole('button', { name: 'Prepare PA-40 and W-2', exact: true }).click();
      await expect(paper.getByRole('alert')).toHaveCount(0);
      const [pa40Download] = await Promise.all([page.waitForEvent('download'), paper.getByRole('link', { name: 'Download PA-40', exact: true }).click()]);
      expect(pa40Download.suggestedFilename()).toBe('2025-PA-40.pdf');
      const copies: string[] = [];
      for (const n of [1, 2]) {
        const [w2] = await Promise.all([page.waitForEvent('download'), paper.getByRole('link', { name: `Download original W-2 ${n}`, exact: true }).click()]);
        expect(w2.suggestedFilename()).toBe(`2025-PA-W-2-${n}.pdf`);
        copies.push(sha(await downloaded(w2)));
      }
      // The PA-40 attaches both originals unchanged, PA first whichever was entered first.
      expect(new Set(copies)).toEqual(new Set(originals.map(o => sha(o.contents))));

      const [first, second, statement] = await printedRows(await downloaded(pa40Download), [1, 2, 3]);
      const text = (rows: typeof first) => required(rows).map(item => item.str).join(' ');
      // Identity and residency (P oval with the PA domicile period).
      expect(text(first)).toContain('EXAMPLE');
      expect(text(first)).toContain('111223333');
      for (const date of ['07/15', '12/31']) expect(text(first)).toContain(date);
      // Key money lines, each printed once in the amount column.
      for (const bottom of Object.values(page1Line)) expect(printedAt(required(first), '24000', 420, 555, bottom, bottom + 20)).toBe(1);
      for (const [line, value] of [['12', '737'], ['13', '737'], ['24', '737'], ['25', '0'], ['28', '0'], ['29', '0']] as const) {
        const bottom = page2Line[line];
        expect(printedAt(required(second), value, 420, 557, bottom, bottom + 20), `PA-40 line ${line}`).toBe(1);
      }
      for (const value of ['SYNTHETIC KEYSTONE EMPLOYER', '24,000.00', 'SYNTHETIC HUDSON ANALYTICS', '13-0000101', '15,000.00', 'NOT PA COMPENSATION', 'EXAMPLE, JORDAN A', '111-22-3333'])
        expect(text(statement)).toContain(value);
      expect(errors).toEqual([]);
    });
  });
}
