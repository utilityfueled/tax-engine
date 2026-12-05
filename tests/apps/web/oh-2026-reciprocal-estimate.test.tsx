// @vitest-environment jsdom
/** Spec: state/oh-2026-return-draft.yaml#guided-completed-pa-reciprocal-estimate */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import { GuidedInterviewShell } from '@/components/guided-interview/guided-interview-shell';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { buildSectionRoute, loadGuidedFlowState, saveGuidedFlowState, validateSection } from '@/lib/guided-interview-flow';
import { confirmGuidedOhioPaymentFacts, emptyOhioPaymentDraft } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioResidencyFacts } from '@/lib/guided-ohio-residency-facts';
import { computeGuidedPreviewOutcome } from '@/lib/guided-preview-compute';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { TaxYearInputSchema } from '@/models/inputs';
import { ohio2026PaReciprocalFixture } from '../../fixtures/oh-2026-pa-reciprocal-return';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import {
  reciprocalConfirmLabel, reciprocalNativeFields, reciprocalPayrollNativeFields, reciprocalRequired as required,
} from '../../fixtures/guided-oh-reciprocal-wages-complete';
import { completeW2Entry, startCompleteInterview } from '../../guided-interview/complete-facts';
import { mountGuidedPanel } from './guided-panel-dom';

const estimate = '[aria-label="2026 Ohio reciprocal wage estimate"]';
const scrollTo = HTMLElement.prototype.scrollTo;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 2, 2, 12));
  vi.stubGlobal('scrollTo', () => {});
  HTMLElement.prototype.scrollTo = () => {};
});
afterEach(() => {
  window.localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  HTMLElement.prototype.scrollTo = scrollTo;
});

function setup(withholding = '1000') {
  const packet = ohio2026PaReciprocalFixture(withholding);
  const state = startCompleteInterview({
    filingStatus: 'single', stateCode: 'OH', incomeTypes: ['w2-wages'], lifeEvents: [],
  }, 2026);
  const person = packet.input.taxpayer.primary;
  Object.assign(required(state.sectionData['personal-info']), {
    firstName: person.firstName, lastName: person.lastName, ssn: person.ssn, dateOfBirth: person.dateOfBirth,
    stateResidency: 'nonresident', state: 'PA',
  });
  const w2 = required(packet.input.w2s[0]);
  const row = {
    ...completeW2Entry, sourceTaxYear: '2026', accountHolder: w2.accountHolder,
    employerName: w2.employer.name, employerEin: w2.employer.ein,
    wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages,
    socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld,
    allocatedTips: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0', box12CodeG: '0', box12CodeH: '0',
    box12CodeS: '0', box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0',
    stateTaxReporting: 'single' as const, state: 'OH', stateWages: w2.stateWages, stateWithheld: w2.stateTaxWithheld,
    localWages: '0', localTaxWithheld: '0', localityName: '',
  };
  state.sectionData['income-w2'] = { entries: [row] };
  const before = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  state.sectionData['income-w2'] = { entries: [{ ...row,
    stateLocalSources: confirmGuidedW2StateLocalSources(before, 0, w2.stateLocalSources),
  }] };
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const { reciprocalWageSources: _reciprocal, ...residency } = required(packet.input.ohioResidency);
  const payments = required(packet.input.ohioPayments);
  state.sectionData['state-return'] = {
    stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(input, { ...residency, taxYear: '2026' }),
    ohioPayments: confirmGuidedOhioPaymentFacts(input, {
      ...emptyOhioPaymentDraft, taxYear: '2026', sourceReference: payments.sourceReference,
      calendarYearConfirmed: true, allPaymentsIncludedConfirmed: true, priorReturn: payments.priorReturn,
      priorCreditCarryforward: payments.priorCreditCarryforward, remainingTaxPayment: payments.remainingTaxPayment,
      currentTiming: payments.currentTiming, filingExtension: payments.filingExtension, paymentExtension: payments.paymentExtension,
      returnKind: payments.returnKind, balanceFacts: payments.balanceFacts,
      specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' },
    }),
  };
  const route = buildSectionRoute(state.segmentation);
  state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
  state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
  const workspace = stateOriginalsReviewWorkspace();
  workspace.id = 'fictional-2026-ohio-reciprocal';
  workspace.seededReturn.taxYearHints = [2026];
  workspace.returnSummary.targetTaxYear = 2026;
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  return { workspace, draft: { ...packet.sources.reciprocalWageSources, w2OriginalsCheckedConfirmed: true } };
}

function open(workspace: ReturnType<typeof setup>['workspace']) {
  return mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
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

it('holds a restored reciprocal estimate with an extra actual current W-2', async () => {
  const fixture = setup();
  const { workspace, draft } = fixture;
  const original = required(workspace.documents[0]);
  const uploaded = (id: string, taxYear: number | null, federalWithheld = '0'): WorkspaceDocumentRecord => ({ ...original, id, taxYear,
    matchedFixtureId: null, name: `${id}.pdf`, detectedFacts: [{ idSuffix: 'wages', factId: 'wages', label: 'Wages', value: '50000',
      confidence: 'high', machineValue: { entryKind: 'w2-summary', employerName: draft.employerEntityOriginal.employerName,
        employerEin: draft.employerEntityOriginal.employerTin, wages: '50000.00', federalWithheld,
        state: 'OH', stateWages: '50000', stateWithheld: '1000.00' } }],
  });
  const first = uploaded('actual-2026-ohio-w2', 2026);
  const historical = uploaded('actual-2025-w2', 2025);
  const dom = await open({ ...workspace, documents: [first, historical] });
  try {
    await enter(dom, fixture);
    await dom.click(reciprocalConfirmLabel);
    expect(shown(dom.container)['Estimated Ohio overpayment']).toBe('$1,000');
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
