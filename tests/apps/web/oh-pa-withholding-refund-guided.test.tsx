// @vitest-environment jsdom
// Spec: state/oh-pa-reciprocal-withholding-refund.yaml guided-intake. An Ohio resident whose employer withheld PA tax in
// error enters the PA refund records in the 2026 Ohio employment panel, confirms, saves, reopens and calculates.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GuidedInterviewShell } from '@/components/guided-interview/guided-interview-shell';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine';
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { buildSectionRoute, loadGuidedFlowState, saveGuidedFlowState } from '@/lib/guided-interview-flow';
import { buildGuidedOhio2026OrdinaryEmployment } from '@/lib/guided-ohio-2026-ordinary-employment';
import { confirmGuidedOhioPaymentFacts, emptyOhioPaymentDraft } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioResidencyFacts, emptyOhioResidencyOwner } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { TaxYearInputSchema } from '@/models/inputs';
import { ohioResidentPennsylvaniaCommuter2026 } from '../../fixtures/pa-oh-reciprocal-pairs';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import { completeW2Entry, startCompleteInterview } from '../../guided-interview/complete-facts';
import { required } from '../../fixtures/guided-pa-ordinary-panels';
import { mountGuidedPanel } from './guided-panel-dom';

const scrollTo = HTMLElement.prototype.scrollTo;
const region = '[aria-label="2026 Ohio employment originals"]';
const estimateRegion = '[aria-label="2026 Ohio completed wage estimate"]';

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

/** Saved interview with confirmed W-2 rows (OH 75,000 / 1,700 and PA 75,000 / 2,303), Ohio domicile and payments. */
function fixture() {
  const packet = ohioResidentPennsylvaniaCommuter2026();
  const state = startCompleteInterview({ filingStatus: 'single', stateCode: 'OH', incomeTypes: ['w2-wages'], lifeEvents: [] }, 2026);
  const person = packet.input.taxpayer.primary;
  Object.assign(required(state.sectionData['personal-info']), {
    firstName: person.firstName, lastName: person.lastName, ssn: person.ssn, dateOfBirth: person.dateOfBirth, stateResidency: 'full-year',
  });
  const w2 = required(packet.input.w2s[0]);
  const entry = {
    ...completeW2Entry, sourceTaxYear: '2026', accountHolder: w2.accountHolder, employerName: w2.employer.name, employerEin: w2.employer.ein,
    wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages,
    socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld,
    allocatedTips: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0', box12CodeG: '0', box12CodeH: '0',
    box12CodeS: '0', box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0',
    stateTaxReporting: 'multiple' as const, state: 'OH', stateWages: w2.stateWages, stateWithheld: w2.stateTaxWithheld,
    localWages: '0', localTaxWithheld: '0', localityName: '',
  };
  const saved = { ...entry, stateLocalSources: required(w2.stateLocalSources) };
  state.sectionData['income-w2'] = { entries: [saved] };
  saved.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), 0, saved.stateLocalSources);
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const residency = required(packet.input.ohioResidency);
  const payments = required(packet.input.ohioPayments);
  state.sectionData['state-return'] = {
    stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(input, { ...residency, taxYear: '2026',
      owners: residency.owners.map(owner => ({ ...owner, amounts: emptyOhioResidencyOwner(owner.accountHolder).amounts })) }),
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
  workspace.id = 'fictional-ohio-pa-withholding-refund';
  workspace.seededReturn.taxYearHints = [2026];
  workspace.returnSummary.targetTaxYear = 2026;
  const employment = required(packet.sources.employmentOriginals[0]);
  return { workspace, state, employment, sources: packet.sources };
}

const open = (workspace: ReturnType<typeof fixture>['workspace']) =>
  mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
const saved = (workspace: ReturnType<typeof fixture>['workspace']) => required(loadGuidedFlowState(window.localStorage, workspace.id));
const replay = (state: ReturnType<typeof saved>) =>
  buildGuidedOhio2026OrdinaryEmployment(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state)), required(state.sectionData['state-return']));

async function expectOhioEstimate(dom: Awaited<ReturnType<typeof open>>) {
  await dom.click('Review completed Ohio wage estimate');
  const estimate = required(dom.container.querySelector(estimateRegion));
  expect(Array.from(estimate.querySelectorAll('dt'), label => [label.textContent, label.nextElementSibling?.textContent]))
    .toEqual([
      ['Ohio income tax before credits', '$1,619'],
      ['Estimated Ohio income tax', '$1,619'],
      ['Ohio withholding', '$1,700'],
      ['Estimated overpayment', '$81'],
    ]);
  expect(estimate.textContent).toContain('The 2026 Ohio return requires final state forms.');
}

it('enters, confirms, saves, reopens and calculates the Ohio resident PA withholding refund cohort', async () => {
  const { state, workspace, employment } = fixture();
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await dom.click('Add ordinary Ohio employment originals');
    await dom.change('Ohio employment source reference', 'Fictional complete Ohio employment file');
    for (const label of [
      'All actual income and adjustment originals included', 'No other income or federal adjustments', 'No Ohio additions or deductions',
      'No qualifying children for the earned income credit', 'No other Ohio nonrefundable credit sources',
      'No other state tax on Ohio resident income', 'No other payments or refundable credits',
    ]) await dom.change(label, 'true');
    await dom.click('Add Ohio employer original');
    for (const [label, value] of [
      ['current W-2', '0'], ['reference', employment.sourceReference], ['source year', '2026'], ['owner', employment.accountHolder],
      ['name', employment.employerName], ['EIN', employment.employerTin], ['entity type', 'c_corporation'],
      ['regular employee compensation', 'true'], ['all service and payment periods included', 'true'],
    ]) await dom.change(`Ohio employer 1 ${label}`, value);
    const row = required(employment.serviceRows[0]);
    await dom.click('Add Ohio employer 1 payroll original');
    for (const [label, value] of Object.entries({ ID: row.sourceId, reference: row.sourceReference, 'work state code': 'PA',
      'service start': row.from, 'service end': row.to, 'paid date': row.paymentDate, wages: row.wages })) await dom.change(`Ohio payroll 1.1 ${label}`, value);
    // Without the PA refund records the PA row is unexplained and confirmation holds.
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals need current confirmation.');
    await dom.click('Add Pennsylvania withholding refund records');
    await dom.click('Add PA refund W-2');
    for (const [label, value] of [
      ['PA refund W-2 1 current W-2', '0'], ['PA refund W-2 1 reference', 'Fictional PA row and employer statement'],
      ['PA refund W-2 1 Pennsylvania tax withheld', '2,303.00'], ['PA refund W-2 1 employee pay only (no business or 20 percent owner pay)', 'true'],
      ['PA refund W-2 1 Pennsylvania work while an Ohio resident', 'true'], ['PA-40 refund claim tax year', '2026'],
      ['PA-40 refund claim reference', 'Fictional nonresident PA-40 refund claim'], ['PA-40 refund claim residency', 'nonresident'],
      ['PA-40 refund claim status', 'will_file'], ['PA-40 reciprocal residence statement reference', 'Fictional Ohio residence statement'],
      ['PA-40 W-2 copy reference', 'Fictional W-2 copy'], ['PA-40 Ohio resident return copy reference', 'Fictional Ohio IT 1040 copy'],
      ['PA-40 refund requested', '2303'],
    ] as const) await dom.change(label, value);
    vi.setSystemTime(new Date(2026, 11, 5, 12));
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(estimateRegion)).toBeNull();
    vi.setSystemTime(new Date(2027, 2, 2, 12));
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    expect(dom.container.querySelector(region)?.textContent).not.toMatch(/tax liability|refund amount|filing ready/i);
    await expectOhioEstimate(dom);
  } finally {
    await dom.dispose();
  }
  // Saved web shape, reopened from storage: the same handoff calculates the reviewed draft (spec oh-2026-pa-withholding-refund).
  const reopened = saved(workspace);
  const handoff = replay(reopened);
  expect(handoff.sources).toMatchObject({ methodId: 'oh-2026-pa-withholding-refund-resident-draft-v1',
    paRefundOriginals: [{ w2Index: 0, paWithheld: '2303.00' }], paRefundClaim: { form: 'PA-40', residency: 'nonresident', refundRequested: '2303' } });
  const draft = calculateOhio2026ReturnDraftFromSources(handoff);
  expect([draft.ohioAgi.toFixed(), draft.exemptions.toFixed(), draft.incomeTax.toFixed(), draft.withholding.toFixed(), draft.refund.toFixed()])
    .toEqual(['75000', '2150', '1619', '1700', '81']);
  expect(draft.filingQualified).toBe(false);
  const again = await open(workspace);
  try {
    expect(again.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    expect(again.control('PA-40 refund requested').value).toBe('2303');
    await expectOhioEstimate(again);
    await again.change('PA-40 refund requested', '2302');
    expect(again.container.querySelector(estimateRegion)).toBeNull();
    expect(() => replay(saved(workspace))).toThrow('Explicitly confirm');
    await again.click('Confirm ordinary Ohio employment originals');
    expect(again.container.querySelector(region)?.textContent).toMatch(/PA withholding in whole dollars/);
    expect(again.container.querySelector(estimateRegion)).toBeNull();
    await again.change('PA-40 refund requested', '2303');
    await again.click('Confirm ordinary Ohio employment originals');
    await expectOhioEstimate(again);
  } finally {
    await again.dispose();
  }
});
