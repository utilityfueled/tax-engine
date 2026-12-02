// @vitest-environment jsdom
// Spec: state/oh-2026-household-draft.yaml#guided-household. A single full-year Ohio employee with one federal dependent
// enters the 2026 ordinary employment originals in the guided interview, saves, reopens and replays the household draft.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GuidedInterviewShell } from '@/components/guided-interview/guided-interview-shell';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { buildSectionRoute, loadGuidedFlowState, saveGuidedFlowState } from '@/lib/guided-interview-flow';
import { buildGuidedOhio2026OrdinaryEmployment } from '@/lib/guided-ohio-2026-ordinary-employment';
import { confirmGuidedOhioPaymentFacts, emptyOhioPaymentDraft } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioResidencyFacts, emptyOhioResidencyOwner } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { TaxYearInputSchema } from '@/models/inputs';
import { ohio2026OrdinaryFixture } from '../../fixtures/oh-2026-ordinary-return';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import { completeDependent, completeW2Entry, startCompleteInterview } from '../../guided-interview/complete-facts';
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

/** Single full-year Ohio employee, W-2 90,000.00 with 2,500.00 Ohio withheld, one federal dependent. */
function fixture() {
  const packet = ohio2026OrdinaryFixture('full_year_resident', '90000.00');
  const w2 = required(packet.input.w2s[0]), proof = required(w2.stateLocalSources);
  w2.stateTaxWithheld = required(proof.originalW2).stateTaxWithheld = required(proof.stateRows[0]).withheld = '2500.00';
  const state = startCompleteInterview({ filingStatus: 'single', stateCode: 'OH', incomeTypes: ['w2-wages'], lifeEvents: [] }, 2026);
  const person = packet.input.taxpayer.primary;
  Object.assign(required(state.sectionData['personal-info']), { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn,
    dateOfBirth: person.dateOfBirth, stateResidency: 'full-year', dependentCount: '1',
    dependents: [{ ...completeDependent, firstName: 'Rowan', lastName: person.lastName, ssn: '900-70-0911', dateOfBirth: '2016-04-09' }] });
  const entry = { ...completeW2Entry, sourceTaxYear: '2026', accountHolder: w2.accountHolder, employerName: w2.employer.name, employerEin: w2.employer.ein,
    wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages, socialSecurityWithheld: w2.socialSecurityWithheld,
    medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld, allocatedTips: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0',
    box12CodeG: '0', box12CodeH: '0', box12CodeS: '0', box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0',
    stateTaxReporting: 'single' as const, state: 'OH', stateWages: w2.stateWages, stateWithheld: w2.stateTaxWithheld, localWages: '0', localTaxWithheld: '0', localityName: '' };
  state.sectionData['income-w2'] = { entries: [entry] };
  const before = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  state.sectionData['income-w2'] = { entries: [{ ...entry, stateLocalSources: confirmGuidedW2StateLocalSources(before, 0, proof) }] };
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const residency = required(packet.input.ohioResidency), payments = required(packet.input.ohioPayments);
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(input, { ...residency, taxYear: '2026',
      owners: residency.owners.map(owner => ({ ...owner, amounts: emptyOhioResidencyOwner(owner.accountHolder).amounts })) }),
    ohioPayments: confirmGuidedOhioPaymentFacts(input, { ...emptyOhioPaymentDraft, taxYear: '2026', sourceReference: payments.sourceReference,
      calendarYearConfirmed: true, allPaymentsIncludedConfirmed: true, priorReturn: payments.priorReturn, priorCreditCarryforward: payments.priorCreditCarryforward,
      remainingTaxPayment: payments.remainingTaxPayment, currentTiming: payments.currentTiming, filingExtension: payments.filingExtension,
      paymentExtension: payments.paymentExtension, returnKind: payments.returnKind, balanceFacts: payments.balanceFacts,
      specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' } }) };
  const route = buildSectionRoute(state.segmentation);
  state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
  state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
  const workspace = stateOriginalsReviewWorkspace();
  workspace.id = 'fictional-ohio-2026-household';
  workspace.seededReturn.taxYearHints = [2026];
  workspace.returnSummary.targetTaxYear = 2026;
  return { workspace, state, employment: required(packet.sources.employmentOriginals[0]) };
}
const open = (workspace: ReturnType<typeof fixture>['workspace']) => mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
const saved = (workspace: ReturnType<typeof fixture>['workspace']) => required(loadGuidedFlowState(window.localStorage, workspace.id));
const replay = (state: ReturnType<typeof saved>) =>
  buildGuidedOhio2026OrdinaryEmployment(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state)), required(state.sectionData['state-return']));

it('enters, saves and reopens the 2026 Ohio household draft for a single employee with one federal dependent', async () => {
  // Hand derivation: MAGI 90,000 -> exemption 1,900 each (R.C. 5747.025), two exemptions 3,800; taxable 86,200;
  // tax 332 + 0.0275 x (86,200 - 26,050) = 1,986.125 -> 1,986; MAGI less exemptions 86,200: no exemption credit;
  // AGI above the three-child EITC range, so no Ohio EIC; withholding 2,500; refund 514.
  const { state, workspace, employment } = fixture();
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await dom.click('Add ordinary Ohio employment originals');
    await dom.change('Ohio employment source reference', 'Fictional complete Ohio employment file');
    for (const label of ['All actual income and adjustment originals included', 'No other income or federal adjustments', 'No Ohio additions or deductions',
      'No other Ohio nonrefundable credit sources', 'No other state tax on Ohio resident income', 'No other payments or refundable credits',
    ]) await dom.change(label, 'true');
    // The household method asks for the federal dependent review instead of the no-EITC-child answer.
    expect(() => dom.control('No qualifying children for the earned income credit')).toThrow('Missing control');
    await dom.change('Ohio federal dependents source reference', 'Fictional 2026 Form 1040 dependents section');
    await dom.change('All 1 dependents are claimed on the federal return', 'true');
    await dom.change('No other federal dependents', 'true');
    await dom.click('Add Ohio employer original');
    for (const [label, value] of [['current W-2', '0'], ['reference', employment.sourceReference], ['source year', '2026'], ['owner', 'primary'],
      ['name', employment.employerName], ['EIN', employment.employerTin], ['entity type', 'c_corporation'],
      ['regular employee compensation', 'true'], ['all service and payment periods included', 'true']]) await dom.change(`Ohio employer 1 ${label}`, value);
    const row = required(employment.serviceRows[0]);
    await dom.click('Add Ohio employer 1 payroll original');
    for (const [label, value] of Object.entries({ ID: row.sourceId, reference: row.sourceReference, 'work state code': row.serviceState,
      'service start': row.from, 'service end': row.to, 'paid date': row.paymentDate, wages: row.wages })) await dom.change(`Ohio payroll 1.1 ${label}`, value);
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
  } finally {
    await dom.dispose();
  }
  // Reopen from storage: the review and its confirmation survive, and the replayed draft is the household draft.
  const handoff = replay(saved(workspace));
  expect(handoff.sources.federalDependentReview).toEqual({ sourceReference: 'Fictional 2026 Form 1040 dependents section',
    dependentsClaimedOnFederalReturnConfirmed: true, allFederalDependentsIncludedConfirmed: true });
  expect(handoff.sources.noQualifyingEitcChildrenConfirmed).toBeUndefined();
  const result = calculateOhio2026ReturnDraftFromSources(handoff);
  expect([result.federalAgi, result.exemptions, result.incomeTax, result.personalExemptionCredit, result.withholding, result.refund].map(value => value?.toFixed()))
    .toEqual(['90000', '3800', '1986', '0', '2500', '514']);
  expect(result).toMatchObject({ ruleVersion: 'oh-2026-ordinary-employee-draft-v1', calculationStatus: 'incomplete', filingQualified: false });
  const reopened = await open(workspace);
  try {
    expect(reopened.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    expect(reopened.control('Ohio federal dependents source reference').value).toBe('Fictional 2026 Form 1040 dependents section');
    // Withdrawing the review answer clears the confirmation; the replay then holds.
    await reopened.change('No other federal dependents', 'false');
    expect(() => replay(saved(workspace))).toThrow('Explicitly confirm');
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toMatch(/Complete the actual Ohio employment records \(federalDependentReview/);
  } finally {
    await reopened.dispose();
  }
});
