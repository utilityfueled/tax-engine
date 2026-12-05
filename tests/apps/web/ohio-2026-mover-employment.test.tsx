// @vitest-environment jsdom
// Spec: spec/state/oh-2026-mover-nonresident-draft.yaml (guided-2026-intake). Hand-derived amounts live in the spec.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GuidedInterviewShell } from '@/components/guided-interview/guided-interview-shell';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine';
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { buildSectionRoute, loadGuidedFlowState, saveGuidedFlowState } from '@/lib/guided-interview-flow';
import { buildGuidedOhio2026OrdinaryEmployment } from '@/lib/guided-ohio-2026-ordinary-employment';
import { confirmGuidedOhioPaymentFacts, emptyOhioPaymentDraft } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioResidencyFacts } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { computeGuidedPreviewOutcome } from '@/lib/guided-preview-compute';
import { TaxYearInputSchema } from '@/models/inputs';
import { mover2026Into, mover2026IntoTwoEmployers, mover2026OutOf, newYork2026Nonresident, ohio2026MoverFixture, resident2026TwoEmployers, type Ohio2026MoverShape } from '../../fixtures/oh-2026-mover-draft';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import { completeW2Entry, startCompleteInterview } from '../../guided-interview/complete-facts';
import { required } from '../../fixtures/guided-pa-ordinary-panels';
import { mountGuidedPanel } from './guided-panel-dom';

const scrollTo = HTMLElement.prototype.scrollTo;
const region = '[aria-label="2026 Ohio employment originals"]';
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

/** The saved interview shape: personal facts, the two-row W-2, and confirmed residency and payments. */
function fixture(shape: Ohio2026MoverShape, id: string, includeAccount = true, payment?: string) {
  const packet = ohio2026MoverFixture(shape, payment);
  const state = startCompleteInterview({ filingStatus: 'single', stateCode: 'OH', incomeTypes: ['w2-wages'], lifeEvents: [] }, 2026);
  const person = packet.input.taxpayer.primary;
  Object.assign(required(state.sectionData['personal-info']), { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn,
    dateOfBirth: person.dateOfBirth, stateResidency: packet.input.taxpayer.stateResidency });
  const entries = packet.input.w2s.map(w2 => {
    const original = required(w2.stateLocalSources), first = required(original.stateRows[0]);
    return { ...completeW2Entry, sourceTaxYear: '2026', accountHolder: w2.accountHolder, employerName: w2.employer.name, employerEin: w2.employer.ein,
    wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages, socialSecurityWithheld: w2.socialSecurityWithheld,
    medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld, allocatedTips: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0',
    box12CodeG: '0', box12CodeH: '0', box12CodeS: '0', box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0',
    stateTaxReporting: original.stateReporting, state: first.state, stateWages: first.wages, stateWithheld: first.withheld, localWages: '0', localTaxWithheld: '0', localityName: '', stateLocalSources: original };
  });
  state.sectionData['income-w2'] = { entries };
  for (const [index, entry] of entries.entries()) {
    entry.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), index, entry.stateLocalSources);
  }
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const residency = required(packet.input.ohioResidency), payments = required(packet.input.ohioPayments);
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(input, { ...residency, taxYear: '2026' }),
    ...(includeAccount ? { ohioPayments: confirmGuidedOhioPaymentFacts(input, { ...emptyOhioPaymentDraft, taxYear: '2026', sourceReference: payments.sourceReference,
      calendarYearConfirmed: true, allPaymentsIncludedConfirmed: true, priorReturn: payments.priorReturn, priorCreditCarryforward: payments.priorCreditCarryforward,
      remainingTaxPayment: payments.remainingTaxPayment, currentTiming: payments.currentTiming, filingExtension: payments.filingExtension,
      paymentExtension: payments.paymentExtension, returnKind: payments.returnKind, balanceFacts: payments.balanceFacts,
      specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' } }) } : {}) };
  const route = buildSectionRoute(state.segmentation);
  state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
  state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
  const workspace = stateOriginalsReviewWorkspace();
  workspace.id = id;
  workspace.seededReturn.taxYearHints = [2026];
  workspace.returnSummary.targetTaxYear = 2026;
  return { state, workspace, employers: packet.sources.employmentOriginals };
}

async function enterEmployment(dom: Awaited<ReturnType<typeof mountGuidedPanel>>, employers: ReturnType<typeof fixture>['employers']) {
  await dom.click('Add ordinary Ohio employment originals');
  await dom.change('Ohio employment source reference', 'Fictional complete Ohio employment file');
  for (const label of ['All actual income and adjustment originals included', 'No other income or federal adjustments', 'No Ohio additions or deductions',
    'No qualifying children for the earned income credit', 'No other Ohio nonrefundable credit sources',
    'No other state tax on Ohio resident income', 'No other payments or refundable credits']) await dom.change(label, 'true');
  for (const [index, employment] of employers.entries()) {
    const employer = `Ohio employer ${index + 1}`;
    await dom.click('Add Ohio employer original');
    for (const [label, value] of [['current W-2', String(employment.w2Index)], ['reference', employment.sourceReference], ['source year', '2026'], ['owner', 'primary'],
      ['name', employment.employerName], ['EIN', employment.employerTin], ['entity type', 'c_corporation'],
      ['regular employee compensation', 'true'], ['all service and payment periods included', 'true']]) await dom.change(`${employer} ${label}`, value);
    for (const [rowIndex, row] of employment.serviceRows.entries()) {
      await dom.click(`Add ${employer} payroll original`);
      for (const [label, value] of Object.entries({ ID: row.sourceId, reference: row.sourceReference, 'work state code': row.serviceState,
        'service start': row.from, 'service end': row.to, 'paid date': row.paymentDate, wages: row.wages })) {
        await dom.change(`Ohio payroll ${index + 1}.${rowIndex + 1} ${label}`, value);
      }
    }
  }
  await dom.click('Confirm ordinary Ohio employment originals');
  expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
}

it.each([
  ['mover into Ohio', mover2026Into, { tax: '1234', credit: '494', incomeTax: '740', refund: '60' }],
  ['New York nonresident', newYork2026Nonresident, { tax: '1487', credit: '1190', incomeTax: '297', refund: '53' }],
  ['move to North Carolina with a paid balance', mover2026OutOf, { tax: '1266', credit: '506', incomeTax: '760', refund: '0' }],
] as const)('enters and reopens the 2026 %s payroll originals through the guided state section', async (_label, shape, expected) => {
  const paid = shape === mover2026OutOf ? '60' : undefined;
  if (paid) vi.setSystemTime(new Date(2027, 3, 16, 12));
  const { state, workspace, employers } = fixture(shape, `fictional-ohio-2026-${shape.status}`, true, paid);
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
  try {
    await enterEmployment(dom, employers);
    expect(dom.container.querySelector(region)?.textContent).not.toMatch(/tax liability|refund amount|filing ready/i);
  } finally { await dom.dispose(); }
  const reopened = required(loadGuidedFlowState(window.localStorage, workspace.id));
  expect(computeGuidedPreviewOutcome(reopened).metrics).toBeNull();
  const handoff = buildGuidedOhio2026OrdinaryEmployment(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(reopened)), required(reopened.sectionData['state-return']));
  const draft = calculateOhio2026ReturnDraftFromSources(handoff);
  expect({ tax: draft.taxBeforeCredits.toFixed(), credit: draft.nonresidentCredit.toFixed(), incomeTax: draft.incomeTax.toFixed(), refund: draft.refund.toFixed() }).toEqual(expected);
  expect(draft.filingQualified).toBe(false);
  const reopenedDom = await mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
  try {
    await reopenedDom.click('Review completed Ohio wage estimate');
    const result = reopenedDom.container.querySelector('[aria-label="2026 Ohio completed wage estimate"]')?.textContent;
    expect(result).toContain('Estimated Ohio income tax$' + expected.incomeTax);
    expect(result?.replaceAll(',', '')).toContain('Ohio nonresident credit$' + expected.credit);
    const accountDate = required(reopened.sectionData['state-return']?.ohioPayments?.currentTiming?.asOfDate);
    expect(result).toContain(`Ohio account records reviewed as of ${accountDate}.`);
    if (paid) {
      expect(result).toContain('Estimated return balance$60');
      expect(result).toContain('Recorded payment$60');
      expect(result).toContain('Outstanding balance$0');
    } else expect(result).toContain('Estimated overpayment$' + expected.refund);
  } finally { await reopenedDom.dispose(); }
}, 30_000);

it('reopens the completed Ohio estimate after a full-year resident changes jobs', async () => {
  const shape = structuredClone(resident2026TwoEmployers);
  const [first, second] = required(shape.employers);
  required(required(first).service[0]).to = '2026-06-30';
  required(required(second).service[0]).from = '2026-07-01';
  const { state, workspace, employers } = fixture(shape, 'fictional-ohio-2026-changed-jobs');
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const open = (resumeSectionId: 'state-return' | 'income-w2' = 'state-return') =>
    mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId={resumeSectionId} />);
  const estimate = '[aria-label="2026 Ohio completed wage estimate"]';
  async function checkEstimate(dom: Awaited<ReturnType<typeof open>>) {
    await dom.click('Review completed Ohio wage estimate');
    const output = dom.container.querySelector(estimate)?.textContent;
    expect(output).toContain('Estimated Ohio income tax$937');
    expect(output).toContain('Ohio withholding$950');
    expect(output).toContain('Estimated overpayment$13');
    expect(output).toContain('The 2026 Ohio return requires final state forms.');
  }

  const entered = await open();
  try {
    await enterEmployment(entered, employers);
    await checkEstimate(entered);
  } finally { await entered.dispose(); }

  const reopened = await open();
  try { await checkEstimate(reopened); }
  finally { await reopened.dispose(); }

  const income = await open('income-w2');
  try { await income.change('State 1 actual Box 17 withholding', '451', 1); }
  finally { await income.dispose(); }

  const edited = required(loadGuidedFlowState(window.localStorage, workspace.id));
  expect(edited.sectionData['income-w2']?.entries.map(w2 => w2.stateLocalSources?.sourceFactsConfirmed)).toEqual([true, null]);
  const held = await open();
  try {
    expect(held.container.querySelector(estimate)).toBeNull();
    await held.click('Confirm ordinary Ohio employment originals');
    expect(held.container.querySelector(estimate)).toBeNull();
  } finally { await held.dispose(); }
}, 30_000);

function planningFixture() {
  const shape = structuredClone(mover2026IntoTwoEmployers);
  required(required(shape.employers?.[1]).service[0]).to = '2026-11-30';
  const { state, workspace, employers } = fixture(shape, 'ohio-2026-december-mover', false);
  required(state.sectionData['state-return']).ohio2026OrdinaryEmployment = {
    sourceReference: 'Two final employer payroll statements', allIncomeAndAdjustmentOriginalsIncludedConfirmed: true,
    noOtherIncomeOrAdjustmentSourcesConfirmed: true, noOhioAdjustmentsConfirmed: true, noQualifyingEitcChildrenConfirmed: true,
    noOtherOhioCreditSourcesConfirmed: true, noOtherStateTaxOnOhioResidentIncomeConfirmed: true, noOtherPaymentOrRefundableCreditSourcesConfirmed: true,
    employmentOriginals: employers.map(employer => ({ ...employer, sourceTaxYear: '2026' }))
  };
  return { state, workspace };
}

it('shows the December mover tax estimate after confirming and reopening the saved return', async () => {
  vi.setSystemTime(new Date(2026, 11, 3, 12));
  const { state, workspace } = planningFixture();
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const open = () => mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
  for (const stage of ['first', 'reopened']) {
    const dom = await open();
    try {
      if (stage === 'first') {
        await dom.change('Date payroll records were reviewed', '2026-12-03');
        await dom.change('Through December 31, I expect to stay in Ohio with no further wages, other income, withholding, credits or payments.', 'true');
        await dom.click('Estimate Ohio income tax');
      }
      const output = dom.container.querySelector('[aria-label="2026 Ohio mover estimate"]')?.textContent ?? '';
      expect(output).toContain('Ohio income tax before credits$1,234');
      expect(output).toContain('Ohio nonresident credit$494');
      expect(output).toContain('Estimated Ohio income tax$740');
      expect(output).toContain('Ohio withholding$800');
      expect(output).toContain('Estimated excess withholding$60');
      expect(output).toContain('final 2026 Ohio filing forms are pending');
    } finally { await dom.dispose(); }
  }
  const reopened = required(loadGuidedFlowState(window.localStorage, workspace.id));
  expect(reopened.sectionData['state-return']?.ohioPayments).toBeUndefined();
  expect(computeGuidedPreviewOutcome(reopened).metrics).toBeNull();
});
