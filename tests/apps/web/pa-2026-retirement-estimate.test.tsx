// @vitest-environment jsdom
/** Spec: spec/state/pa-2026-retirement-estimate.yaml#guided-retirement-estimate. */
import assert from 'node:assert/strict';
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GuidedInterviewShell } from '@/components/guided-interview/guided-interview-shell';
import { buildSectionRoute, emptyDeductionData, jumpToSection, loadGuidedFlowState, saveGuidedFlowState } from '@/lib/guided-interview-flow';
import { completeRetirementSource, completeSocialSecuritySource, completeSocialSecurityTreatment, startCompleteInterview } from '../../guided-interview/complete-facts';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import { paPensionQuestions } from '@/lib/guided-pa-resident-pension';
import * as pensionOriginal from '@/lib/ordinary-pension-copy-b';
import * as socialSecurityOriginal from '@/lib/ordinary-ssa-original';
import * as originalCache from '@/lib/workspace-document-file-cache';
import { mountGuidedPanel } from './guided-panel-dom';

const name = '2026 Pennsylvania completed retirement estimate';
const originalScroll = HTMLElement.prototype.scrollTo;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.setSystemTime(new Date(2027, 2, 2, 12));
  HTMLElement.prototype.scrollTo = () => {};
});
afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  HTMLElement.prototype.scrollTo = originalScroll;
});
function fixture() {
  const current = startCompleteInterview({ filingStatus: 'single', lifeEvents: [], stateCode: 'PA',
    incomeTypes: ['retirement', 'social-security'] }, 2026);
  const person = current.sectionData['personal-info'];
  assert.ok(person);
  Object.assign(person, { dateOfBirth: '1958-02-05', addressLine1: '100 Fictional Street', city: 'Harrisburg', state: 'PA', zip: '17101' });
  current.sectionData.deductions = { ...emptyDeductionData, nonW2IncomeTaxesDeductedElsewhere: '0' };
  current.sectionData['income-retirement'] = { entries: [{ ...completeRetirementSource, sourceTaxYear: '2026',
    grossDistribution: '31000', taxableAmount: '31000', federalWithheld: '1500' }] };
  current.sectionData['income-social-security'] = { ...completeSocialSecurityTreatment, netBenefits: '', federalWithheld: '',
    entries: [{ ...completeSocialSecuritySource, sourceTaxYear: '2026', benefitsPaid: '18000', netBenefits: '18000', federalWithheld: '300' }] };
  const workspace = { ...stateOriginalsReviewWorkspace(), id: 'synthetic-2026-pa-retiree', documents: [] };
  workspace.returnSummary.targetTaxYear = 2026;
  workspace.seededReturn.taxYearHints = [2026];
  current.completedSections = buildSectionRoute(current.segmentation).map(section => section.id);
  return { state: jumpToSection(current, 'state-return'), workspace };
}

async function enterRetirementReview(panel: Awaited<ReturnType<typeof mountGuidedPanel>>, observedOn: string) {
  for (const [label, value] of [
    ['Pennsylvania retirement records reviewed as of', observedOn],
    ['Pennsylvania domicile record reference', '2026 actual PA domicile records'],
    ['Pennsylvania was my domicile from January 1 to December 31, 2026, and I maintained no permanent home elsewhere.', 'true'],
    ['I checked my complete 2026 Pennsylvania records. I had no other income or losses, taxes or payments, use tax, credits, or prior Pennsylvania return for 2026.', 'true'],
    ['Original 2026 pension Form 1099-R', 'pension'], ['Original 2026 SSA-1099', 'ssa'],
    ['Medicare premiums printed on the SSA-1099', '2100'],
    ['This is my only SSA-1099. It reports my own U.S. retirement benefits for 2026 only, with no earlier-year payment or other benefit.', 'true'],
  ] as const) await panel.change(label, value);
  for (const [label, value] of [
    ['1099-R statement reference', 'Actual pension'], ['Written plan document reference', 'Written plan'],
    ['Plan administrator contribution history reference', 'Actual contribution history'],
    ['Former sponsoring employer name', 'Fictional former employer'], ['Former sponsoring employer EIN', '00-0000012'],
    ['Retirement or separation record reference', 'Actual retirement record'],
    ['Date you retired from the plan sponsor', '2024-01-30'], ['Date of your first pension payment in 2026', '2026-01-30'],
    ['Total Pennsylvania employee contributions', '0'], ['Previously recovered contributions', '0'],
    ...paPensionQuestions.map(({ label }) => [label, 'true'] as const),
  ] as const) await panel.change(label, value);
  const fields = [...panel.container.querySelectorAll('label')];
  const select = fields.find(label => label.textContent?.startsWith('Employer plan type'))?.querySelector('select');
  const age = fields.find(label => label.textContent?.startsWith('Plan retirement age'))?.querySelector('input');
  assert.ok(select && age);
  await act(async () => {
    select.value = 'employer_401a_defined_benefit';
    select.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(age, '62');
    age.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

it('saves and reopens the 2026 Pennsylvania excluded-retirement estimate', async () => {
  const { state, workspace } = fixture();
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const pensionSha256 = 'a'.repeat(64), ssaSha256 = 'b'.repeat(64);
  const file = new File(['fake PDF supplied by the cache test double'], 'pension.pdf');
  vi.spyOn(originalCache, 'getCachedWorkspaceDocumentFile').mockResolvedValue(file);
  const pension = vi.spyOn(pensionOriginal, 'inspectEmployerPensionCopyB').mockResolvedValue(pensionSha256);
  const ssa = vi.spyOn(socialSecurityOriginal, 'readSsaOriginal').mockResolvedValue({
    attachment: { type: 'Form SSA-1099', filename: 'ssa.pdf', sha256: ssaSha256 },
    bytes: Uint8Array.of(1),
  } as Awaited<ReturnType<typeof socialSecurityOriginal.readSsaOriginal>>);
  const original = stateOriginalsReviewWorkspace().documents[0];
  assert.ok(original);
  const base = { ...original, matchedFixtureId: null, taxYear: 2026 };
  workspace.documents = [{ ...base, id: 'pension', kind: '1099-r', name: 'pension.pdf' },
    { ...base, id: 'ssa', kind: 'ssa-1099', name: 'ssa.pdf' }];
  const mount = (current = workspace) => mountGuidedPanel(<GuidedInterviewShell workspace={current} documentCacheWorkspaceId={workspace.id}
    onExitGuided={() => {}} resumeSectionId="state-return" />);
  const panel = await mount();
  const area = `[aria-label="${name}"]`;
  const action = 'Confirm records and estimate Pennsylvania income tax';
  try {
    expect(panel.container.querySelector(area)).not.toBeNull();
    await enterRetirementReview(panel, '2026-12-31');
    await panel.click(action);
    expect(panel.container.querySelector(area)?.textContent).toContain('January 1, 2027 through today');
    expect(pension).not.toHaveBeenCalled();
    await panel.change('Pennsylvania retirement records reviewed as of', '2027-03-01');
    await panel.click(action);
    expect(panel.container.querySelector(area)?.textContent).toContain('Estimated Pennsylvania income tax$0');
    expect(panel.container.querySelector(area)?.textContent).toContain('Excluded employer pension$31,000');
    expect(panel.container.querySelector(area)?.textContent).toContain('Excluded Social Security$18,000');
  } finally { await panel.dispose(); }
  expect(loadGuidedFlowState(window.localStorage, workspace.id)?.sectionData['state-return']?.pa2026RetirementEstimate)
    .toMatchObject({ pensionSha256, ssaSha256 });
  const beforeReopen = { pension: pension.mock.calls.length, ssa: ssa.mock.calls.length };
  const review = await mount();
  try {
    expect(review.container.querySelector(area)?.textContent).toContain('Estimated Pennsylvania income tax$0');
    expect(review.container.querySelector(area)?.textContent).toContain('Final 2026 Pennsylvania filing forms are pending.');
    expect(pension.mock.calls.length).toBeGreaterThan(beforeReopen.pension);
    expect(ssa.mock.calls.length).toBeGreaterThan(beforeReopen.ssa);
  } finally { await review.dispose(); }
  pension.mockResolvedValue('c'.repeat(64));
  const changed = await mount();
  try {
    expect(changed.container.querySelector(area)?.textContent).toContain('The pension original changed');
    expect(changed.container.querySelector(area)?.textContent).not.toContain('Estimated Pennsylvania income tax');
  } finally { await changed.dispose(); }
  const extra = await mount({ ...workspace, documents: [...workspace.documents, { ...base, id: 'unknown', taxYear: null }] });
  try {
    expect(extra.container.querySelector(area)?.textContent).toContain('resolve any additional or unknown-year originals');
    expect(extra.container.querySelector(area)?.textContent).not.toContain('Estimated Pennsylvania income tax');
  } finally { await extra.dispose(); }
});

it('preserves a later Guided edit when pending pension custody resolves after leaving State Return', async () => {
  const { state, workspace } = fixture();
  const original = stateOriginalsReviewWorkspace().documents[0];
  assert.ok(original);
  const metadata = { ...original, matchedFixtureId: null, taxYear: 2026 };
  workspace.documents = [{ ...metadata, id: 'pension', kind: '1099-r', name: 'pension.pdf' },
    { ...metadata, id: 'ssa', kind: 'ssa-1099', name: 'ssa.pdf' }];
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  vi.spyOn(originalCache, 'getCachedWorkspaceDocumentFile').mockResolvedValue(new File(['pension'], 'pension.pdf'));
  const custody = Promise.withResolvers<string>();
  const pension = vi.spyOn(pensionOriginal, 'inspectEmployerPensionCopyB').mockReturnValue(custody.promise);
  vi.spyOn(socialSecurityOriginal, 'readSsaOriginal').mockResolvedValue({
    attachment: { type: 'Form SSA-1099', filename: 'ssa.pdf', sha256: 'b'.repeat(64) },
    bytes: Uint8Array.of(1),
  } as Awaited<ReturnType<typeof socialSecurityOriginal.readSsaOriginal>>);
  const panel = await mountGuidedPanel(<GuidedInterviewShell workspace={workspace} documentCacheWorkspaceId={workspace.id}
    onExitGuided={() => {}} resumeSectionId="state-return" />);
  const stored = () => loadGuidedFlowState(window.localStorage, workspace.id);
  try {
    await enterRetirementReview(panel, '2027-03-01');
    await panel.click('Confirm records and estimate Pennsylvania income tax');
    expect(pension).toHaveBeenCalledOnce();
    const personal = [...panel.container.querySelectorAll<HTMLButtonElement>('button.guided-progress-step')]
      .find(button => button.textContent?.includes('About You'));
    assert.ok(personal, 'Expected the ordinary progress button for About You');
    await act(async () => personal.click());
    expect(panel.container.querySelector(`[aria-label="${name}"]`)).toBeNull();
    await panel.change('First name', 'Edited');
    expect(stored()?.sectionData['personal-info']?.firstName).toBe('Edited');
    await act(async () => custody.resolve('a'.repeat(64)));
    expect(stored()?.sectionData['personal-info']?.firstName).toBe('Edited');
    expect(stored()?.sectionData['state-return']?.pa2026RetirementEstimate?.confirmation).toBeUndefined();
  } finally { await panel.dispose(); }
});
