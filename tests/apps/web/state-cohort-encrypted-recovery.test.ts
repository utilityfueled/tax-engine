/** Encrypted backup, wipe, restore and reopen of one saved return per state lane, through the self-host (browser-local) and
 * hosted (account-scoped draft and document cache) adapters of apps/web/src/lib/workspace-recovery.ts. After restore the
 * return recalculates to the same amounts, the uploaded W-2 bytes are identical, and a wrong passphrase writes nothing.
 * Spec: state/pa-oh-reciprocal-pairs.yaml recovery-2025. Fictional data only. */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ReturnWorkspaceRecord } from '@tax-engine/contracts';
import { loadGuidedFlowState, saveGuidedFlowState, type GuidedFlowState } from '@/lib/guided-interview-flow';
import { computeGuidedPreview } from '@/lib/guided-preview-compute';
import { clearHostedWorkspaceBrowserState, hostedGuidedDraftId } from '@/lib/hosted-workspace-browser-state';
import { deleteCachedWorkspaceDocumentFiles, getCachedWorkspaceDocumentFile } from '@/lib/workspace-document-file-cache';
import { exportWorkspaceRecovery, importWorkspaceRecovery } from '@/lib/workspace-recovery';
import { deleteWorkspace, getWorkspace, saveWorkspaceSnapshot } from '@/lib/workspace-storage';
import { memoryIndexedDb } from '../../fixtures/memory-indexeddb';
import { preparedWorkspace } from '../../fixtures/pa-oh-reciprocal-paper';
import {
  ingestOriginals, needed, ohioNewYorkNonresident, ohioSchoolDistrictSD100, paInboundMoverTwoW2, pair1bOhio, pair1bPennsylvania, paLocalCheltenham, paPaperArgs, sha,
  recoveryOwner, type Adapter, type SavedCohort,
} from '../../fixtures/state-cohort-recovery';

vi.mock('server-only', () => ({}));

// Recovery and hosted uploads refuse to report success without durable browser storage, so the test supplies one.
const durable = memoryIndexedDb();
beforeAll(() => { vi.stubGlobal('indexedDB', durable.indexedDB); vi.stubGlobal('IDBKeyRange', durable.IDBKeyRange); });
afterAll(() => vi.unstubAllGlobals());

const passphrase = 'fictional recovery passphrase 2025';
const revision = '"00000000-0000-4000-8000-0000000000aa"';

function device(): Storage {
  const values = new Map<string, string>();
  return { get length() { return values.size; }, getItem: key => values.get(key) ?? null, setItem: (key, value) => { values.set(key, value); },
    removeItem: key => { values.delete(key); }, clear: () => values.clear(), key: index => [...values.keys()][index] ?? null };
}

async function cachedBytes(cacheId: string, workspace: ReturnWorkspaceRecord) {
  return Promise.all(workspace.documents.filter(document => !document.id.startsWith('guided:')).map(async document =>
    new Uint8Array(await needed(await getCachedWorkspaceDocumentFile(cacheId, document.id), `cached ${document.name}`).arrayBuffer())));
}

/** Saves the cohort on one device through its adapter, backs it up, wipes that device, and restores onto a new device. */
async function backupWipeRestore(cohort: SavedCohort, adapter: Adapter) {
  const original = device(), id = cohort.workspace.id, cacheId = cohort.cacheWorkspaceId;
  let archive: Blob;
  if (adapter === 'self-host') {
    saveWorkspaceSnapshot(original, { ...cohort.workspace, storageMode: 'local-browser' });
    expect(saveGuidedFlowState(original, id, cohort.state)).toBe(true);
    archive = await exportWorkspaceRecovery(original, id, passphrase);
    deleteWorkspace(original, id);
    expect(getWorkspace(original, id)).toBeNull();
    expect(loadGuidedFlowState(original, id)).toBeNull();
  } else {
    // The shell is the server record; the guided facts live in this account and revision's browser draft.
    expect(cohort.workspace.storageMode).toBe('hosted-postgres');
    const draftId = hostedGuidedDraftId(recoveryOwner, id, revision);
    expect(saveGuidedFlowState(original, draftId, cohort.state)).toBe(true);
    archive = await exportWorkspaceRecovery(original, id, passphrase, { hostedSnapshot: { workspace: cohort.workspace, draftId, guidedMode: null, documentCacheWorkspaceId: cacheId } });
    clearHostedWorkspaceBrowserState(original, recoveryOwner, id, revision);
    expect(loadGuidedFlowState(original, draftId)).toBeNull();
  }
  await deleteCachedWorkspaceDocumentFiles(cacheId);
  for (const document of cohort.workspace.documents) expect(await getCachedWorkspaceDocumentFile(cacheId, document.id)).toBeNull();
  const text = await archive.text();
  for (const secret of [needed(cohort.state.sectionData['personal-info']).ssn, ...cohort.workspace.documents.map(document => document.name)]) expect(text).not.toContain(secret);

  const restoredDevice = device(), storedFiles = durable.rows.size;
  await expect(importWorkspaceRecovery(restoredDevice, archive, 'not the fictional passphrase')).rejects.toThrow('The backup password is incorrect or the recovery file has been damaged.');
  expect(restoredDevice.length).toBe(0);
  expect(durable.rows.size).toBe(storedFiles);
  const { workspaceId, documentCount } = await importWorkspaceRecovery(restoredDevice, archive, passphrase);
  expect(documentCount).toBe(cohort.originals.length);
  const workspace = needed(getWorkspace(restoredDevice, workspaceId), 'restored workspace');
  const state = needed(loadGuidedFlowState(restoredDevice, workspaceId), 'restored guided state');
  expect(workspace.storageMode).toBe('local-browser');
  expect(state).toEqual(JSON.parse(JSON.stringify(cohort.state)));
  const originals = await cachedBytes(workspaceId, workspace);
  expect(originals.map(sha)).toEqual(cohort.originals.map(sha));
  return { workspace, state, originals, cacheWorkspaceId: workspaceId };
}

const cleanup = async (...ids: string[]) => { for (const id of ids) await deleteCachedWorkspaceDocumentFiles(id); };
const adapters: Adapter[] = ['self-host', 'hosted'];

function pdfWords(bytes: Uint8Array): string[] {
  const dir = mkdtempSync(join(tmpdir(), 'cross-recovery-'));
  try {
    const path = join(dir, 'packet.pdf');
    writeFileSync(path, bytes, { mode: 0o600 });
    const text = execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? 'python3', ['-c',
      'from pypdf import PdfReader\nimport sys\nprint("\\n".join(p.extract_text() or "" for p in PdfReader(sys.argv[1],strict=True).pages))', path], { encoding: 'utf8' });
    return text.replaceAll(',', '').split(/\s+/u);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

/** Hand-derived PA and Ohio preview amounts after restore (the guided ticker path, computeGuidedPreview). */
const stateAmounts = (state: GuidedFlowState) => {
  const s = computeGuidedPreview(state)?.state;
  return s && 'stateTax' in s ? [s.stateCode, s.stateTax, s.stateWithholding, s.stateRefund, s.stateAmountOwed] : null;
};

describe.each(adapters)('encrypted recovery through the %s adapter', adapter => {
  it.each([false, true])('(a) PA inbound mover with two W-2s restores the same return (NY W-2 entered first: %s)', async reversed => {
    const cohort = await paInboundMoverTwoW2(`recovery-pa-mover-${adapter}-${reversed}`, reversed, adapter);
    const { prepareSavedPennsylvaniaW2PaperPacket } = await import('@/lib/saved-pennsylvania-w2-paper-packet');
    const before = adapter === 'self-host' ? await prepareSavedPennsylvaniaW2PaperPacket(await paPaperArgs(cohort)) : null;
    const restored = await backupWipeRestore(cohort, adapter);
    try {
      // Hand-derived (pa-private-two-w2-paper mover): only the PA job is PA compensation; 24,000 x 3.07% = 736.80 -> 737, withheld 737.
      expect(stateAmounts(restored.state)).toEqual(['PA', '737', '737', '0', '0']);
      expect(computeGuidedPreview(restored.state)).toEqual(computeGuidedPreview(cohort.state));
      if (!before) return;
      const after = await prepareSavedPennsylvaniaW2PaperPacket(await paPaperArgs(restored));
      expect(after.lines).toMatchObject({ '1a': '24000', '12': '737', '13': '737', '28': '0' });
      expect(after.lines).toEqual(before.lines);
      expect(after.wageStatements).toEqual(before.wageStatements);
      expect(after.wageStatements.map(sha).sort()).toEqual(cohort.originals.map(sha).sort());
    } finally { await cleanup(restored.cacheWorkspaceId); }
  }, 90_000);

  it('(b) Ohio New York nonresident restores the same IT 1040 and IT NRC review packet', async () => {
    const { buildWorkspaceFilledReturnDownload } = await import('@/lib/workspace-filled-return');
    const cohort = await ohioNewYorkNonresident(`recovery-oh-ny-${adapter}`, adapter);
    const before = await buildWorkspaceFilledReturnDownload(cohort.workspace, cohort.state);
    const restored = await backupWipeRestore(cohort, adapter);
    try {
      const after = await buildWorkspaceFilledReturnDownload(restored.workspace, restored.state);
      expect(after.includedForms).toEqual(before.includedForms);
      expect(after.includedForms).toEqual(expect.arrayContaining(['oh-it-1040-review.pdf', 'oh-it-nrc-review.pdf']));
      // Printed in oh-mover-nonresident-packet (New York nonresident): NY, Ohio wages 14040, ratio .8000, 1497, 1198, 299, withheld 350, refund 51.
      const printed = ['NY', '14040', '.8000', '1497', '1198', '299', '350', '51'];
      const words = pdfWords(after.contents);
      for (const value of printed) expect(words, value).toContain(value);
      expect(words.filter(word => printed.includes(word)).sort()).toEqual(pdfWords(before.contents).filter(word => printed.includes(word)).sort());
      expect(computeGuidedPreview(restored.state)).toEqual(computeGuidedPreview(cohort.state));
    } finally { await cleanup(restored.cacheWorkspaceId); }
  }, 90_000);

  it('(c) Ohio school-district SD 100 cohort restores the same Ohio and school-district amounts', async () => {
    const cohort = await ohioSchoolDistrictSD100(`recovery-oh-sd100-${adapter}`, adapter);
    const restored = await backupWipeRestore(cohort, adapter);
    try {
      const preview = computeGuidedPreview(restored.state);
      const district = preview?.state && 'schoolDistrict' in preview.state ? preview.state.schoolDistrict : undefined;
      // Hand-derived: Hillsdale LSD 0302 taxes earned income at .0125 (spec state/oh-sd-100-district-register.yaml);
      // 80,000 x 1.25% = 1,000; withheld 1,100; refund 100.
      expect(district).toMatchObject({ districtCode: '0302', taxType: 'earned_income', earnedIncome: '80000', tax: '1000', withholding: '1100', refund: '100', amountOwed: '0' });
      expect(preview).toEqual(computeGuidedPreview(cohort.state));
    } finally { await cleanup(restored.cacheWorkspaceId); }
  }, 90_000);

  it('(d) PA local Cheltenham return from the guided section restores the same Act 32 final return', async () => {
    const cohort = await paLocalCheltenham(`recovery-pa-local-${adapter}`, adapter);
    const restored = await backupWipeRestore(cohort, adapter);
    try {
      const preview = computeGuidedPreview(restored.state);
      const local = preview?.state && 'paLocalEIT' in preview.state ? preview.state.paLocalEIT : undefined;
      // Hand-derived (guided-pa-local-eit): 30,000 x 1.5% = 450; Box 19 475; refund 25.
      expect(local).toMatchObject({ status: 'calculated', returns: [{ psdCode: '460301', municipality: 'CHELTENHAM TWP', earnedIncome: '30000', tax: '450',
        withholding: '475', refund: '25', taxDue: '0' }] });
      expect(preview).toEqual(computeGuidedPreview(cohort.state));
    } finally { await cleanup(restored.cacheWorkspaceId); }
  }, 90_000);

  it('(e) 1B pair: the PA-40 and the Ohio nonresident refund return restore to the same amounts', async () => {
    const paCohort = await pair1bPennsylvania(`recovery-1b-pa-${adapter}`, adapter), ohCohort = await pair1bOhio(`recovery-1b-oh-${adapter}`, adapter);
    const pa = await backupWipeRestore(paCohort, adapter), oh = await backupWipeRestore(ohCohort, adapter);
    try {
      // Spec pair-1b-2025: PA tax 1842, no PA withholding, due 1919 with REV-1630 77; Ohio line 14 60000, tax 0, refund 2001.
      expect(stateAmounts(pa.state)).toEqual(['PA', '1842', '0', '0', '1919']);
      expect(stateAmounts(oh.state)).toEqual(['OH', '0', '2001', '2001', '0']);
      expect(computeGuidedPreview(pa.state)).toEqual(computeGuidedPreview(paCohort.state));
      expect(computeGuidedPreview(oh.state)).toEqual(computeGuidedPreview(ohCohort.state));
    } finally { await cleanup(pa.cacheWorkspaceId, oh.cacheWorkspaceId); }
  }, 90_000);

  it('(e) 2B: the Ohio resident PA-40 refund claim restores the same return and the uploaded W-2', async () => {
    const { prepareSavedPennsylvaniaW2PaperPacket } = await import('@/lib/saved-pennsylvania-w2-paper-packet');
    const id = `recovery-2b-pa-${adapter}`;
    const prepared = await preparedWorkspace(id, { ingest: files => ingestOriginals(id, 2025, files, adapter), federalPaper: adapter === 'self-host' });
    const cohort: SavedCohort = { workspace: prepared.workspace, state: prepared.state, originals: [prepared.contents], cacheWorkspaceId: prepared.cacheWorkspaceId };
    const before = adapter === 'self-host' ? await prepareSavedPennsylvaniaW2PaperPacket(prepared) : null;
    const restored = await backupWipeRestore(cohort, adapter);
    try {
      // Hand-derived (paper-2b-2025): PA tax 0; withholding 1,074.50 -> 1,075 refunded.
      expect(stateAmounts(restored.state)).toEqual(['PA', '0', '1075', '1075', '0']);
      expect(computeGuidedPreview(restored.state)).toEqual(computeGuidedPreview(cohort.state));
      if (!before) return;
      const after = await prepareSavedPennsylvaniaW2PaperPacket(await paPaperArgs(restored, prepared.paper.daytimeTelephone));
      expect(after.lines).toMatchObject({ '1a': '0', '13': '1075', '29': '1075', '30': '1075' });
      expect(after.lines).toEqual(before.lines);
      expect(after.reciprocalRefund).toEqual(before.reciprocalRefund);
      expect(after.wageStatements).toEqual([prepared.contents]);
    } finally { await cleanup(restored.cacheWorkspaceId); }
  }, 90_000);
});

// Characterization, reported to the coordinator: the hosted screen hands the paper components the sanitized shell
// (return-workspace-screen.tsx:474-475, 1391), whose documents are renamed "Document N" (hosted-privacy.ts:141), and
// the Copy B picker requires a .pdf name (guided-federal-ordinary-paper-sources.ts:172). So a hosted return cannot select
// its uploaded Copy B for the private PA-40 papers; the self-host return above can. Whether hosted should is a product call.
it('hosted: the private paper path cannot select an uploaded Copy B from the hosted shell', async () => {
  const { inspectTwoEmployerOriginal } = await import('@/lib/guided-two-employer-paper');
  const cohort = await paInboundMoverTwoW2('recovery-hosted-copy-b', false, 'hosted');
  try {
    expect(cohort.workspace.documents.map(document => document.name)).toEqual(['Document 1', 'Document 2']);
    await expect(inspectTwoEmployerOriginal(cohort.state, cohort.workspace, cohort.cacheWorkspaceId, { copyBDelivery: 'uploaded-original',
      copyBDocumentId: needed(cohort.workspace.documents[0]).id, sourceReference: 'Fictional Copy B 1', copyBConfirmed: true } as never, 0))
      .rejects.toThrow('Select a completed same-year W-2 for each uploaded Copy B.');
  } finally { await cleanup(cohort.cacheWorkspaceId); }
}, 90_000);
