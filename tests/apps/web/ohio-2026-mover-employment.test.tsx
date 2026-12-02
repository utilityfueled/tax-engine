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
import { mover2026Into, newYork2026Nonresident, ohio2026MoverFixture, type Ohio2026MoverShape } from '../../fixtures/oh-2026-mover-draft';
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
function fixture(shape: Ohio2026MoverShape, id: string) {
  const packet = ohio2026MoverFixture(shape);
  const state = startCompleteInterview({ filingStatus: 'single', stateCode: 'OH', incomeTypes: ['w2-wages'], lifeEvents: [] }, 2026);
  const person = packet.input.taxpayer.primary, w2 = required(packet.input.w2s[0]), first = required(shape.rows[0]);
  Object.assign(required(state.sectionData['personal-info']), { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn,
    dateOfBirth: person.dateOfBirth, stateResidency: shape.status === 'part_year_resident' ? 'part-year' : 'nonresident' });
  const entry = { ...completeW2Entry, sourceTaxYear: '2026', accountHolder: w2.accountHolder, employerName: w2.employer.name, employerEin: w2.employer.ein,
    wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages, socialSecurityWithheld: w2.socialSecurityWithheld,
    medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld, allocatedTips: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0',
    box12CodeG: '0', box12CodeH: '0', box12CodeS: '0', box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0',
    stateTaxReporting: 'multiple' as const, state: first.state, stateWages: first.wages, stateWithheld: first.withheld, localWages: '0', localTaxWithheld: '0', localityName: '' };
  const saved = { ...entry, stateLocalSources: required(w2.stateLocalSources) };
  state.sectionData['income-w2'] = { entries: [saved] };
  saved.stateLocalSources = confirmGuidedW2StateLocalSources(required(buildGuidedW2SourceContext(state)), 0, saved.stateLocalSources);
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const residency = required(packet.input.ohioResidency), payments = required(packet.input.ohioPayments);
  state.sectionData['state-return'] = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(input, { ...residency, taxYear: '2026' }),
    ohioPayments: confirmGuidedOhioPaymentFacts(input, { ...emptyOhioPaymentDraft, taxYear: '2026', sourceReference: payments.sourceReference,
      calendarYearConfirmed: true, allPaymentsIncludedConfirmed: true, priorReturn: payments.priorReturn, priorCreditCarryforward: payments.priorCreditCarryforward,
      remainingTaxPayment: payments.remainingTaxPayment, currentTiming: payments.currentTiming, filingExtension: payments.filingExtension,
      paymentExtension: payments.paymentExtension, returnKind: payments.returnKind, balanceFacts: payments.balanceFacts,
      specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' } }) };
  const route = buildSectionRoute(state.segmentation);
  state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
  state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
  const workspace = stateOriginalsReviewWorkspace();
  workspace.id = id;
  workspace.seededReturn.taxYearHints = [2026];
  workspace.returnSummary.targetTaxYear = 2026;
  return { state, workspace, employment: required(packet.sources.employmentOriginals[0]) };
}

it.each([
  ['mover into Ohio', mover2026Into, { tax: '1234', credit: '494', incomeTax: '740', refund: '60' }],
  ['New York nonresident', newYork2026Nonresident, { tax: '1487', credit: '1190', incomeTax: '297', refund: '53' }],
] as const)('enters and reopens the 2026 %s payroll originals through the guided state section', async (_label, shape, expected) => {
  const { state, workspace, employment } = fixture(shape, `fictional-ohio-2026-${shape.status}`);
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId="state-return" />);
  try {
    await dom.click('Add ordinary Ohio employment originals');
    await dom.change('Ohio employment source reference', 'Fictional complete Ohio employment file');
    for (const label of ['All actual income and adjustment originals included', 'No other income or federal adjustments', 'No Ohio additions or deductions',
      'No qualifying children for the earned income credit', 'No other Ohio nonrefundable credit sources',
      'No other state tax on Ohio resident income', 'No other payments or refundable credits']) await dom.change(label, 'true');
    await dom.click('Add Ohio employer original');
    for (const [label, value] of [['current W-2', '0'], ['reference', employment.sourceReference], ['source year', '2026'], ['owner', 'primary'],
      ['name', employment.employerName], ['EIN', employment.employerTin], ['entity type', 'c_corporation'],
      ['regular employee compensation', 'true'], ['all service and payment periods included', 'true']]) await dom.change(`Ohio employer 1 ${label}`, value);
    for (const [index, row] of employment.serviceRows.entries()) {
      await dom.click('Add Ohio employer 1 payroll original');
      for (const [label, value] of Object.entries({ ID: row.sourceId, reference: row.sourceReference, 'work state code': row.serviceState,
        'service start': row.from, 'service end': row.to, 'paid date': row.paymentDate, wages: row.wages })) await dom.change(`Ohio payroll 1.${index + 1} ${label}`, value);
    }
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    expect(dom.container.querySelector(region)?.textContent).not.toMatch(/tax liability|refund amount|filing ready/i);
  } finally { await dom.dispose(); }
  const reopened = required(loadGuidedFlowState(window.localStorage, workspace.id));
  expect(computeGuidedPreviewOutcome(reopened).metrics).toBeNull();
  const handoff = buildGuidedOhio2026OrdinaryEmployment(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(reopened)), required(reopened.sectionData['state-return']));
  const draft = calculateOhio2026ReturnDraftFromSources(handoff);
  expect({ tax: draft.taxBeforeCredits.toFixed(), credit: draft.nonresidentCredit.toFixed(), incomeTax: draft.incomeTax.toFixed(), refund: draft.refund.toFixed() }).toEqual(expected);
  expect(draft.filingQualified).toBe(false);
}, 30_000);
