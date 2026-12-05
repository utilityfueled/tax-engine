// @vitest-environment jsdom
/** Spec: state/oh-2026-return-draft.yaml#guided-completed-pa-reciprocal-estimate */
import { Blob as NodeBlob, File as NodeFile } from 'node:buffer';
import { createHash } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import { GuidedInterviewShell } from '@/components/guided-interview/guided-interview-shell';
import { loadGuidedFlowState, saveGuidedFlowState, setInterviewTaxYear, validateSection } from '@/lib/guided-interview-flow';
import { computeGuidedPreviewOutcome } from '@/lib/guided-preview-compute';
import { guidedFlowForReviewPdfRequest } from '@/lib/guided-federal-ordinary-paper-sources';
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from '@/lib/workspace-document-file-cache';
import {
  reciprocalConfirmLabel, reciprocalNativeFields, reciprocalPayrollNativeFields, reciprocalRequired as required,
} from '../../fixtures/guided-oh-reciprocal-wages-complete';
import { inspectOhio2026ReciprocalW2Original } from '@/lib/uploaded-document-detection';
import { ohioReciprocalUpload, setupOhioReciprocalEstimate } from '../../fixtures/guided-oh-2026-reciprocal';
import { mountGuidedPanel } from './guided-panel-dom';

vi.mock('@/lib/uploaded-document-detection', async original => ({
  ...await original<typeof import('@/lib/uploaded-document-detection')>(),
  inspectOhio2026ReciprocalW2Original: vi.fn(),
}));

const estimate = '[aria-label="2026 Ohio reciprocal wage estimate"]';
const scrollTo = HTMLElement.prototype.scrollTo;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 2, 2, 12));
  vi.stubGlobal('File', NodeFile);
  vi.stubGlobal('Blob', NodeBlob);
  vi.stubGlobal('scrollTo', () => {});
  HTMLElement.prototype.scrollTo = () => {};
});
afterEach(async () => {
  await deleteCachedWorkspaceDocumentFiles('fictional-2026-ohio-reciprocal');
  vi.mocked(inspectOhio2026ReciprocalW2Original).mockReset();
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  HTMLElement.prototype.scrollTo = scrollTo;
});

function setup(withholding?: string) {
  const fixture = setupOhioReciprocalEstimate(withholding);
  expect(saveGuidedFlowState(window.localStorage, fixture.workspace.id, fixture.state)).toBe(true);
  return fixture;
}

function open(workspace: ReturnType<typeof setup>['workspace']) {
  return mountGuidedPanel(<GuidedInterviewShell workspace={workspace} documentCacheWorkspaceId={workspace.id} onExitGuided={() => {}} resumeSectionId="state-return" />);
}

async function enter(dom: Awaited<ReturnType<typeof open>>, fixture: ReturnType<typeof setup>) {
  await dom.click('Add actual Pennsylvania employee reciprocity sources');
  for (const [label, value] of reciprocalNativeFields(fixture)) await dom.change(label, value);
  await dom.click('Copy explicitly checked current W2 original');
  await dom.click('Add actual reciprocal payroll original');
  for (const [label, value] of reciprocalPayrollNativeFields(fixture, 0)) await dom.change(label, value);
  for (const label of ['No qualifying children for the earned income credit', 'No other Ohio nonrefundable credit sources',
    'No other state tax on Ohio resident income', 'No other payments or refundable credits']) await dom.change(label, 'true');
}

function shown(container: HTMLElement) {
  return Object.fromEntries([...container.querySelectorAll(`${estimate} dt`)]
    .map(label => [label.textContent, label.nextElementSibling?.textContent]));
}

it('shows and reopens the completed Ohio reciprocal wage estimate', async () => {
  const fixture = setup();
  const { workspace } = fixture;
  const dom = await open(workspace);
  let before: Record<string, string | null | undefined>;
  try {
    await enter(dom, fixture);
    await dom.click(reciprocalConfirmLabel);
    before = shown(dom.container);
    expect(before).toEqual({
      'Ohio reciprocal wages excluded': '$50,000',
      'Estimated Ohio income tax': '$0',
      'Ohio withholding': '$1,000',
      'Estimated Ohio overpayment': '$1,000',
    });
    expect(dom.container.querySelector(estimate)?.textContent).toContain('2027-03-01');
    expect(dom.container.querySelector(estimate)?.textContent).toContain('requires final state forms');
    expect(dom.container.querySelectorAll(`${estimate} a[download]`)).toHaveLength(0);
    const saved = required(loadGuidedFlowState(window.localStorage, workspace.id));
    expect(validateSection(saved, 'state-return').status).toBe('complete');
    expect(computeGuidedPreviewOutcome(saved).metrics).toBeNull();
    await dom.click('Continue');
    expect(required(loadGuidedFlowState(window.localStorage, workspace.id)).currentSectionIndex).toBeGreaterThan(saved.currentSectionIndex);
  } finally { await dom.dispose(); }

  const reopened = await open(workspace);
  try {
    expect(shown(reopened.container)).toEqual(before);
    await reopened.change('Reciprocal employer original name', 'Changed original issuer');
    expect(reopened.container.querySelector(estimate)).toBeNull();
    await reopened.click(reciprocalConfirmLabel);
    expect(reopened.container.querySelector(estimate)).toBeNull();
  } finally { await reopened.dispose(); }
});

it('keeps missing withholding and conflicting or future evidence on hold', async () => {
  const fixture = setup('0');
  const dom = await open(fixture.workspace);
  try {
    await enter(dom, fixture);
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    await dom.click(reciprocalConfirmLabel);
    expect(dom.container.querySelector(estimate)).toBeNull();
    vi.setSystemTime(new Date(2027, 2, 2, 12));
    await dom.change('Reciprocal payroll 1 actual Ohio withheld', '');
    await dom.click(reciprocalConfirmLabel);
    expect(dom.container.querySelector(estimate)).toBeNull();
    await dom.change('Reciprocal payroll 1 actual Ohio withheld', '0');
    await dom.change('Reciprocal employer document date', '2027-03-03');
    await dom.click(reciprocalConfirmLabel);
    expect(dom.container.querySelector(estimate)).toBeNull();
    await dom.change('Reciprocal employer document date', '2026-12-31');
    await dom.click(reciprocalConfirmLabel);
    expect(shown(dom.container)['Estimated Ohio overpayment']).toBe('$0');
    const saved = required(loadGuidedFlowState(window.localStorage, fixture.workspace.id));
    const data = required(saved.sectionData['state-return']);
    required(data.ohioReciprocalWages).sourceReference = 'Changed documentary reference with unchanged amounts';
    expect(saveGuidedFlowState(window.localStorage, fixture.workspace.id, saved)).toBe(true);
  } finally { await dom.dispose(); }
  const reopened = await open(fixture.workspace);
  try {
    expect(reopened.container.querySelector(estimate)).toBeNull();
    await reopened.click(reciprocalConfirmLabel);
    expect(shown(reopened.container)['Estimated Ohio overpayment']).toBe('$0');
  } finally { await reopened.dispose(); }
  const saved = required(loadGuidedFlowState(window.localStorage, fixture.workspace.id));
  required(saved.sectionData['state-return']).additionalStateWithholding = '0.01';
  expect(saveGuidedFlowState(window.localStorage, fixture.workspace.id, saved)).toBe(true);
  const conflict = await open(fixture.workspace);
  try { expect(conflict.container.querySelector(estimate)).toBeNull(); }
  finally { await conflict.dispose(); }
});


function checkedSourceFile(fixture: ReturnType<typeof setup>, document: WorkspaceDocumentRecord) {
  const person = fixture.input.taxpayer.primary;
  const w2 = required(fixture.input.w2s[0]);
  const row = required(required(w2.stateLocalSources).stateRows[0]);
  const content = 'fictional W-2 original for the guided controls';
  vi.mocked(inspectOhio2026ReciprocalW2Original).mockImplementation(async file =>
    await file.text() === content ? {
      firstNameAndInitial: person.firstName.toUpperCase(), lastName: person.lastName.toUpperCase(),
      employeeSsn: person.ssn.replaceAll('-', ''), employerEin: w2.employer.ein.replaceAll('-', ''),
      wages: w2.wages, federalWithheld: w2.federalWithheld,
      rows: [{ printedRow: 1, state: 'OH', employerStateId: row.employerStateID, wages: row.wages, withheld: row.withheld }],
    } : null);
  return new File([content], document.name, { type: 'application/pdf' });
}

async function cacheOriginal(workspaceId: string, document: WorkspaceDocumentRecord, file: File) {
  await cacheWorkspaceDocumentFiles(workspaceId, [{ documentId: document.id, file }]);
}

it('holds a restored reciprocal estimate with an extra actual current W-2', async () => {
  const fixture = setup();
  const { workspace } = fixture;
  const uploaded = ohioReciprocalUpload(fixture);
  const first = uploaded('actual-2026-ohio-w2', 2026);
  const historical = uploaded('actual-2025-w2', 2025);
  await cacheOriginal(workspace.id, first, checkedSourceFile(fixture, first));
  const dom = await open({ ...workspace, documents: [first, historical] });
  try {
    await enter(dom, fixture);
    await dom.click(reciprocalConfirmLabel);
    expect(shown(dom.container)['Estimated Ohio overpayment'], dom.container.querySelector('[role=alert]')?.textContent ?? 'No state return alert').toBe('$1,000');
  } finally { await dom.dispose(); }

  const restored = await open({ ...workspace, documents: [first, historical, uploaded('additional-2026-w2', 2026)] });
  try {
    expect(restored.container.querySelector(estimate)).toBeNull();
    const saved = required(loadGuidedFlowState(window.localStorage, workspace.id));
    await restored.click('Continue');
    expect(required(loadGuidedFlowState(window.localStorage, workspace.id)).currentSectionIndex).toBe(saved.currentSectionIndex);
    await restored.click(reciprocalConfirmLabel);
    expect(restored.container.querySelector(estimate)).toBeNull();
    expect(restored.container.textContent).toContain('Review the uploaded originals and entered wages');
  } finally { await restored.dispose(); }

  for (const documents of [[historical], [uploaded('replacement-2026-w2', 2026)],
    [first, uploaded('unresolved-tax-year', null)], [uploaded(first.id, 2026, '0.01')]]) {
    const reopened = await open({ ...workspace, documents });
    try { expect(reopened.container.querySelector(estimate)).toBeNull(); }
    finally { await reopened.dispose(); }
  }

  const checkedAgain = await open({ ...workspace, documents: [historical] });
  try {
    await checkedAgain.click(reciprocalConfirmLabel);
    expect(shown(checkedAgain.container)['Estimated Ohio overpayment']).toBe('$1,000');
  } finally { await checkedAgain.dispose(); }
});

it('rechecks the exact device W-2 before showing or leaving the reciprocal estimate', async () => {
  const fixture = setup();
  const document = ohioReciprocalUpload(fixture)('actual-2026-ohio-w2', 2026);
  const workspace = { ...fixture.workspace, documents: [document] };
  const original = checkedSourceFile(fixture, document);
  const dom = await open(workspace);
  try {
    await enter(dom, fixture);
    await dom.click(reciprocalConfirmLabel);
    expect(dom.container.querySelector(estimate)).toBeNull();
    expect(dom.container.textContent).toMatch(/original W-2.*device/i);

    await cacheOriginal(workspace.id, document, original);
    await dom.click(reciprocalConfirmLabel);
    expect(shown(dom.container)['Estimated Ohio overpayment'], dom.container.querySelector('[role=alert]')?.textContent ?? 'No state return alert').toBe('$1,000');
    const saved = required(loadGuidedFlowState(window.localStorage, workspace.id));
    const savedData = required(saved.sectionData['state-return']);
    const savedDraft = required(savedData.ohioReciprocalWages);
    const proof = { documentId: document.id, sha256: createHash('sha256').update(new Uint8Array(await original.arrayBuffer())).digest('hex') };
    expect(savedDraft.completed2026Original).toEqual(proof);
    const projected = required(guidedFlowForReviewPdfRequest(saved)).sectionData['state-return']?.ohioReciprocalWages;
    expect(projected?.completed2026Original).toBeUndefined();
    expect(projected?.sourceReference).toBe(savedDraft.sourceReference);
    expect(setInterviewTaxYear(saved, 2026)).toBe(saved);
    const returned = setInterviewTaxYear(setInterviewTaxYear(saved, 2025), 2026);
    expect(returned.sectionData['state-return']?.ohioReciprocalWages).toMatchObject({ sourceReference: savedDraft.sourceReference });
    expect(returned.sectionData['state-return']?.ohioReciprocalWages?.completed2026Original).toBeUndefined();

    await deleteCachedWorkspaceDocumentFiles(workspace.id);
    await dom.click('Continue');
    expect(required(loadGuidedFlowState(window.localStorage, workspace.id)).currentSectionIndex).toBe(saved.currentSectionIndex);
    expect(dom.container.querySelector(estimate)).toBeNull();
  } finally { await dom.dispose(); }

  const missing = await open(workspace);
  try { expect(missing.container.querySelector(estimate)).toBeNull(); }
  finally { await missing.dispose(); }

  const replacement = new File([await original.arrayBuffer(), '\n% fictional copy with different bytes\n'],
    original.name, { type: original.type });
  await cacheOriginal(workspace.id, document, replacement);
  const replaced = await open(workspace);
  try {
    expect(replaced.container.querySelector(estimate)).toBeNull();
    await replaced.click(reciprocalConfirmLabel);
    expect(replaced.container.querySelector(estimate)).toBeNull();
  } finally { await replaced.dispose(); }

  await cacheOriginal(workspace.id, document, original);
  const recovered = await open(workspace);
  try {
    expect(shown(recovered.container)['Estimated Ohio overpayment']).toBe('$1,000');
    const atStateReturn = required(loadGuidedFlowState(window.localStorage, workspace.id)).currentSectionIndex;
    await recovered.click('Continue');
    expect(required(loadGuidedFlowState(window.localStorage, workspace.id)).currentSectionIndex).toBeGreaterThan(atStateReturn);
  }
  finally { await recovered.dispose(); }

  const old = required(loadGuidedFlowState(window.localStorage, workspace.id));
  delete required(old.sectionData['state-return']?.ohioReciprocalWages).completed2026Original;
  expect(saveGuidedFlowState(window.localStorage, workspace.id, old)).toBe(true);
  const migrated = await open(workspace);
  try {
    expect(migrated.container.querySelector(estimate)).toBeNull();
    await migrated.click(reciprocalConfirmLabel);
    expect(shown(migrated.container)['Estimated Ohio overpayment']).toBe('$1,000');
  } finally { await migrated.dispose(); }
});
