// @vitest-environment jsdom
// Spec: spec/state/oh-2026-retirement-draft.yaml#guided-post-year-retirement-estimate
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Ohio2026RetireeEstimate } from '@/components/guided-interview/ohio-2026-retiree-estimate';
import { GuidedInterviewShell } from '@/components/guided-interview/guided-interview-shell';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { buildSectionRoute, emptyDeductionData, loadGuidedFlowState, saveGuidedFlowState, updateSectionData } from '@/lib/guided-interview-flow';
import { confirmGuidedOhioResidencyFacts, emptyOhioResidencyOwner } from '@/lib/guided-ohio-residency-facts';
import * as ohioRetirement from '@/lib/guided-ohio-2026-retirement';
import { confirmGuidedOhio2026Retirement, reviewGuidedOhio2026Retirement } from '@/lib/guided-ohio-2026-retirement';
import { TaxYearInputSchema } from '@/models/inputs';
import { completeRetirementSource, completeSocialSecuritySource, completeSocialSecurityTreatment, startCompleteInterview } from '../../guided-interview/complete-facts';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import { required } from '../../fixtures/guided-pa-ordinary-panels';
import { mountGuidedPanel } from './guided-panel-dom';

const name = '2026 Ohio completed retirement estimate';
const area = `[aria-label="${name}"]`;
const action = 'Confirm records and estimate Ohio retirement tax';
const scrollTo = HTMLElement.prototype.scrollTo;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 2, 2, 12));
  HTMLElement.prototype.scrollTo = () => {};
});
afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.useRealTimers();
  HTMLElement.prototype.scrollTo = scrollTo;
});
function fixture() {
  const state = startCompleteInterview({ filingStatus: 'single', lifeEvents: ['additional-deductions'], stateCode: 'OH',
    incomeTypes: ['retirement', 'social-security'] }, 2026);
  required(state.sectionData['personal-info']).dateOfBirth = '1958-01-01';
  state.sectionData.deductions = { ...emptyDeductionData, nonW2IncomeTaxesDeductedElsewhere: '0' };
  state.sectionData['income-retirement'] = { entries: [{ ...completeRetirementSource, sourceTaxYear: '2026',
    grossDistribution: '31000', taxableAmount: '31000', federalWithheld: '1500', state: 'OH', stateTaxReporting: 'single',
    stateWithheld: '200', stateDistribution: '31000', trumpAccount: false, excessContributionEarnings: '0' }] };
  state.sectionData['income-social-security'] = { ...completeSocialSecurityTreatment, netBenefits: '', federalWithheld: '',
    entries: [{ ...completeSocialSecuritySource, sourceTaxYear: '2026', benefitsPaid: '18000', netBenefits: '18000', federalWithheld: '300' }] };
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(input, { taxYear: '2026', sourceReference: 'Fictional domicile', sourceFactsConfirmed: null,
      schoolDistrictStatus: 'no_ohio_taxing_district_residency', allFederalSourcesIncludedConfirmed: true, noBusinessIncomeConfirmed: true,
      owners: [{ ...emptyOhioResidencyOwner('primary'), status: 'full_year_resident', sourceReference: 'Fictional home',
        periods: [{ from: '2026-01-01', to: '2026-12-31', domicileState: 'OH' }] }] }),
  };
  const route = buildSectionRoute(state.segmentation);
  state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
  state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
  const workspace = { ...stateOriginalsReviewWorkspace(), id: 'oh-retiree-fictitious', documents: [] };
  workspace.returnSummary.targetTaxYear = 2026;
  workspace.seededReturn.taxYearHints = [2026];
  return { state, workspace };
}

it('saves and reopens the post-year Ohio pension and Social Security estimate', async () => {
  const { state, workspace } = fixture();
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const open = () => mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
  const initial = await open();
  try {
    expect(initial.container.querySelector(area)).not.toBeNull();
    await initial.change('Ohio retirement records reviewed as of', '2027-03-01');
    await initial.change('Ohio credit history source reference', 'Fictional Ohio account history');
    await initial.change('Retirement originals location', 'separate-paper');
    await initial.change('Medicare premiums printed on the SSA-1099', '2100');
    await initial.change('I checked both originals, including their 2026 payer, owner, amounts and Ohio withholding.', 'true');
    await initial.change('The pension was periodic employer retirement pay and my SSA-1099 contains only current-year Title II retirement benefits.', 'true');
    await initial.change('These are my only 2026 income, adjustment, Ohio credit and payment records. I had no senior or retirement lump-sum election.', 'true');
    await initial.click(action);
    const text = initial.container.querySelector(area)?.textContent ?? '';
    expect(text).toContain('Estimated Ohio income tax$132');
    expect(text).toContain('Ohio pension withholding$200');
    expect(text).toContain('Estimated overpayment$68');
    expect(text).toContain('2027-03-01');
  } finally { await initial.dispose(); }
  expect(loadGuidedFlowState(window.localStorage, workspace.id)?.sectionData['state-return']).toHaveProperty('ohio2026Retirement');
  const reopened = await open();
  try {
    expect(reopened.container.querySelector(area)?.textContent).toContain('Estimated overpayment$68');
    expect(reopened.container.querySelector(area)?.textContent).toContain('Final 2026 Ohio filing forms are pending.');
  } finally { await reopened.dispose(); }
});

it('holds early, future, incomplete, cross-scope and changed retirement sources', async () => {
  const { state } = fixture();
  const draft = { observedOn: '2027-03-01', creditHistoryReference: 'Fictional Ohio account history',
    originalsLocation: 'separate-paper' as const, medicarePremiums: '2100', originalsChecked: true, retirementFactsChecked: true, completeOhioRecords: true };
  for (const observedOn of ['2026-12-31', '2027-03-03', '2027-02-30']) {
    await expect(confirmGuidedOhio2026Retirement(state, { ...draft, observedOn }, [], null)).rejects.toThrow(/actual Ohio account review date/);
  }
  await expect(confirmGuidedOhio2026Retirement(state, { ...draft, completeOhioRecords: null }, [], null)).rejects.toThrow(/complete Ohio account/);
  const extra = { ...required(stateOriginalsReviewWorkspace().documents[0]), id: 'actual-extra', taxYear: null, matchedFixtureId: undefined };
  await expect(confirmGuidedOhio2026Retirement(state, draft, [extra], null)).rejects.toThrow(/unresolved uploaded sources/);
  await expect(confirmGuidedOhio2026Retirement(state, draft, [{ ...extra, taxYear: 2026 }], null)).rejects.toThrow(/uploaded sources/);
  const saved = await confirmGuidedOhio2026Retirement(state, draft, [{ ...extra, taxYear: 2025 }], null);
  const estimate = await reviewGuidedOhio2026Retirement(state, saved, [], null);
  expect(estimate.result).toMatchObject({ filingQualified: false, calculationStatus: 'incomplete' });
  const stateReturn = required(state.sectionData['state-return']);
  const withConfirmation = updateSectionData(state, 'state-return', { ...stateReturn, ohio2026Retirement: saved });
  const pension = required(state.sectionData['income-retirement']);
  const edited = updateSectionData(withConfirmation, 'income-retirement', { ...pension,
    entries: [{ ...required(pension.entries[0]), stateWithheld: '201' }] });
  expect(edited.sectionData['state-return']?.ohio2026Retirement?.confirmation).toBeUndefined();
  const noIdentityChange = structuredClone(state);
  required(required(noIdentityChange.sectionData['income-retirement']).entries[0]).stateWithheld = '100';
  await expect(confirmGuidedOhio2026Retirement(noIdentityChange, draft, [], null)).rejects.toThrow();
});

it('does not redisplay a previously reviewed estimate while rechecking returned source objects', async () => {
  const { state, workspace } = fixture();
  const recorded = await confirmGuidedOhio2026Retirement(state, { observedOn: '2027-03-01',
    creditHistoryReference: 'Fictional account', originalsLocation: 'separate-paper', medicarePremiums: '2100',
    originalsChecked: true, retirementFactsChecked: true, completeOhioRecords: true }, workspace.documents, null);
  const current = updateSectionData(state, 'state-return', { ...required(state.sectionData['state-return']), ohio2026Retirement: recorded });
  const simulateOriginalRead = Promise.withResolvers<Awaited<ReturnType<typeof reviewGuidedOhio2026Retirement>>>();
  const view = (cacheId: string) => <Ohio2026RetireeEstimate state={current} documents={workspace.documents} cacheId={cacheId} onChange={() => {}} />;
  const panel = await mountGuidedPanel(view('first'));
  try {
    expect(panel.container.textContent).toContain('Estimated overpayment$68');
    vi.spyOn(ohioRetirement, 'reviewGuidedOhio2026Retirement').mockReturnValue(simulateOriginalRead.promise);
    await panel.render(view('second'));
    expect(panel.container.textContent).not.toContain('Estimated overpayment');
    await panel.render(view('first'));
    expect(panel.container.textContent).not.toContain('Estimated overpayment');
    await act(async () => simulateOriginalRead.reject(new Error('Original PDF changed')));
    expect(panel.container.textContent).toContain('Original PDF changed');
    expect(panel.container.textContent).not.toContain('Estimated overpayment');
  } finally { await panel.dispose(); }
});

it('does not save a retirement confirmation after the taxpayer leaves State Return', async () => {
  const { state, workspace } = fixture();
  const confirmation = await confirmGuidedOhio2026Retirement(state, { observedOn: '2027-03-01',
    creditHistoryReference: 'Fictional account', originalsLocation: 'separate-paper', medicarePremiums: '2100',
    originalsChecked: true, retirementFactsChecked: true, completeOhioRecords: true }, workspace.documents, null);
  const originalRead = Promise.withResolvers<typeof confirmation>();
  const check = vi.spyOn(ohioRetirement, 'confirmGuidedOhio2026Retirement').mockReturnValue(originalRead.promise);
  const onChange = vi.fn();
  const panel = await mountGuidedPanel(<Ohio2026RetireeEstimate state={state} documents={workspace.documents} cacheId={null} onChange={onChange} />);
  try {
    await panel.click(action);
    expect(check).toHaveBeenCalledTimes(1);
    await panel.render(<p>Other interview section</p>);
    await act(async () => originalRead.resolve(confirmation));
    expect(onChange).not.toHaveBeenCalled();
  } finally { await panel.dispose(); }
});
