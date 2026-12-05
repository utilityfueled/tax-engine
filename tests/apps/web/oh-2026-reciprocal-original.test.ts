/** Spec: state/oh-2026-return-draft.yaml#guided-completed-pa-reciprocal-estimate */
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import { confirmGuidedOhio2026ReciprocalWages, ohioReciprocal2026Questions } from '@/lib/guided-oh-reciprocal-wages';
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from '@/lib/workspace-document-file-cache';
import { ohioReciprocalUpload, setupOhioReciprocalEstimate } from '../../fixtures/guided-oh-2026-reciprocal';
import { reciprocalRequired as required } from '../../fixtures/guided-oh-reciprocal-wages-complete';

let officialW2Template: Uint8Array;
beforeAll(async () => {
  officialW2Template = await readFile('sample-documents/downloads/irs-w2-2026.pdf');
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 2, 2, 12));
});
afterEach(async () => {
  await deleteCachedWorkspaceDocumentFiles('fictional-2026-ohio-reciprocal');
  vi.useRealTimers();
});

async function printedReciprocalW2(fixture: ReturnType<typeof setupOhioReciprocalEstimate>, document: WorkspaceDocumentRecord,
 changes: { omitState?: boolean; omitWithholding?: boolean; name?: string; ssn?: string; ein?: string;
   paWithholding?: string; bottomPanel?: boolean } = {}) {
  const person = fixture.input.taxpayer.primary;
  const w2 = required(fixture.input.w2s[0]);
  const pdf = await PDFDocument.load(Uint8Array.from(officialW2Template));
  for (let index = pdf.getPageCount() - 1; index >= 0; index--) if (index !== 3) pdf.removePage(index);
  const form = pdf.getForm();
  const prefix = `topmostSubform[0].CopyB[0].CopyB_${changes.bottomPanel ? 'Bottom' : 'Top'}[0].`;
  const field = (path: string) => form.getTextField(prefix + (changes.bottomPanel
    ? path.replace(/f2_(\d{2})\[0\]$/u, (_, slot: string) => `f2_${Number(slot) + 44}[0]`)
    : path));
  for (const [path, value] of [
    ['BoxA_ReadOrder[0].f2_01[0]', changes.ssn ?? person.ssn],
    ['Col_Left[0].f2_02[0]', changes.ein ?? w2.employer.ein],
    ['Col_Left[0].FirstName_ReadOrder[0].f2_05[0]', person.firstName],
    ['Col_Left[0].LastName_ReadOrder[0].f2_06[0]', changes.name ?? person.lastName],
    ['Col_Right[0].Box1_ReadOrder[0].f2_09[0]', w2.wages],
    ['Col_Right[0].f2_10[0]', w2.federalWithheld],
  ] as const) field(path).setText(value);
  if (!changes.omitState) {
    const stateRows = required(w2.stateLocalSources).stateRows;
    for (const [index, row] of stateRows.entries()) {
      const [statePath, idPath, wagesPath, withholdingPath] = index === 0
        ? ['Boxes15_ReadOrder[0].Box15_ReadOrder[0].f2_31[0]', 'Boxes15_ReadOrder[0].f2_32[0]',
          'Box16_ReadOrder[0].f2_35[0]', 'Box17_ReadOrder[0].f2_37[0]']
        : ['Boxes15_ReadOrder[0].f2_33[0]', 'Boxes15_ReadOrder[0].f2_34[0]',
          'Box16_ReadOrder[0].f2_36[0]', 'Box17_ReadOrder[0].f2_38[0]'];
      field(statePath).setText(row.state);
      field(idPath).setText(row.employerStateID);
      field(wagesPath).setText(row.wages);
      if (!(row.state === 'OH' && changes.omitWithholding)) {
        field(withholdingPath).setText(row.state === 'PA' ? changes.paWithholding ?? row.withheld : row.withheld);
      }
    }
  }
  return new File([Uint8Array.from(await pdf.save())], document.name, { type: 'application/pdf' });
}

async function tryOriginal(fixture: ReturnType<typeof setupOhioReciprocalEstimate>, changes?: Parameters<typeof printedReciprocalW2>[2]) {
  const document = ohioReciprocalUpload(fixture)('actual-2026-ohio-w2', 2026);
  const file = await printedReciprocalW2(fixture, document, changes);
  await cacheWorkspaceDocumentFiles(fixture.workspace.id, [{ documentId: document.id, file }]);
  // The existing metadata still agrees with the typed W-2, including Box 17.
  return confirmGuidedOhio2026ReciprocalWages(fixture.input, required(fixture.state.sectionData['state-return']), {
    ...fixture.draft, completed2026: Object.fromEntries(Object.keys(ohioReciprocal2026Questions).map(key => [key, true])),
  }, [document], fixture.workspace.id);
}

it('requires printed Ohio wages and distinguishes blank from explicit zero withholding', async () => {
  const zero = setupOhioReciprocalEstimate('0');
  await expect(tryOriginal(setupOhioReciprocalEstimate(), { omitState: true })).rejects.toThrow(/Boxes 15.*17|printed Ohio/i);
  await expect(tryOriginal(zero, { omitWithholding: true })).rejects.toThrow(/Boxes 15.*17|printed Ohio/i);
  await expect(tryOriginal(zero)).resolves.toHaveProperty('completed2026Original.sha256');
});

it('requires matching printed employee and employer identities', async () => {
  const zero = setupOhioReciprocalEstimate('0');
  await expect(tryOriginal(zero, { name: 'Different taxpayer' })).rejects.toThrow(/employee identity/i);
  await expect(tryOriginal(zero, { ssn: '900-70-0997' })).rejects.toThrow(/employee identity/i);
  await expect(tryOriginal(zero, { ein: '90-7000997' })).rejects.toThrow(/employer EIN/i);
});

it('reconciles the optional printed Pennsylvania wage row alongside Ohio', async () => {
  const twoRows = setupOhioReciprocalEstimate('1000', true);
  await expect(tryOriginal(twoRows, { bottomPanel: true })).resolves.toHaveProperty('completed2026Original.sha256');
  await expect(tryOriginal(twoRows, { paWithholding: '74.52' })).rejects.toThrow(/Boxes 15.*17|printed Ohio/i);
});
