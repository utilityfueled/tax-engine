// @vitest-environment jsdom
// Spec: state/guided-ohio-2026-ordinary-employment.yaml
// Spec: state/oh-2026-household-draft.yaml#guided-joint-two-children
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { GuidedInterviewShell } from '@/components/guided-interview/guided-interview-shell';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { buildSectionRoute, loadGuidedFlowState, saveGuidedFlowState, setInterviewTaxYear, validateSection } from '@/lib/guided-interview-flow';
import { buildGuidedOhio2026OrdinaryEmployment, confirmGuidedOhio2026OrdinaryEmployment, supportsCompletedOhio2026WageEstimate } from '@/lib/guided-ohio-2026-ordinary-employment';
import { confirmGuidedOhioPaymentFacts, emptyOhioPaymentDraft } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioResidencyFacts, emptyOhioResidencyOwner } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { computeGuidedPreviewOutcome } from '@/lib/guided-preview-compute';
import { TaxYearInputSchema } from '@/models/inputs';
import { ohio2026OrdinaryFixture } from '../../fixtures/oh-2026-ordinary-return';
import { stateOriginalsReviewWorkspace } from '../../fixtures/guided-state-originals';
import { completeDependent, completeW2Entry, startCompleteInterview } from '../../guided-interview/complete-facts';
import { required } from '../../fixtures/guided-pa-ordinary-panels';
import { mountGuidedPanel } from './guided-panel-dom';

const scrollTo = HTMLElement.prototype.scrollTo;
const statuses = ['full_year_resident', 'part_year_resident', 'nonresident'] as const;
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

function fixture(status: typeof statuses[number], joint = false, wages = '50000.25', twoChildren = false) {
  const packet = ohio2026OrdinaryFixture(status, wages, status === 'full_year_resident' ? wages : '20000.10', joint);
  const state = startCompleteInterview({ filingStatus: joint ? 'mfj' : 'single', stateCode: 'OH', incomeTypes: ['w2-wages'], lifeEvents: [] }, 2026);
  const person = packet.input.taxpayer.primary;
  const personal = required(state.sectionData['personal-info']);
  Object.assign(personal, {
    firstName: person.firstName, lastName: person.lastName, ssn: person.ssn, dateOfBirth: person.dateOfBirth,
    stateResidency: status === 'full_year_resident' ? 'full-year' : status === 'part_year_resident' ? 'part-year' : 'nonresident',
  });
  if (joint) Object.assign(required(personal.spouse), required(packet.input.taxpayer.spouse));
  if (twoChildren) {
    personal.dependentCount = '2';
    personal.dependents = [
      { ...completeDependent, firstName: 'Rowan', lastName: person.lastName, ssn: '900-70-0911' },
      { ...completeDependent, firstName: 'Cameron', lastName: person.lastName, ssn: '900-70-0912', dateOfBirth: '2018-04-09' },
    ];
  }
  const entries = packet.input.w2s.map(w2 => ({
    ...completeW2Entry, sourceTaxYear: '2026', accountHolder: w2.accountHolder, employerName: w2.employer.name, employerEin: w2.employer.ein,
    wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages,
    socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld,
    allocatedTips: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0', box12CodeG: '0', box12CodeH: '0',
    box12CodeS: '0', box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0',
    stateTaxReporting: 'single' as const, state: 'OH', stateWages: w2.stateWages, stateWithheld: w2.stateTaxWithheld,
    localWages: '0', localTaxWithheld: '0', localityName: '',
  }));
  state.sectionData['income-w2'] = { entries };
  const before = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  state.sectionData['income-w2'] = { entries: entries.map((entry, index) => ({ ...entry,
    stateLocalSources: confirmGuidedW2StateLocalSources(before, index, packet.input.w2s[index]?.stateLocalSources),
  })) };
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state));
  const residency = required(packet.input.ohioResidency);
  const payments = required(packet.input.ohioPayments);
  state.sectionData['state-return'] = {
    stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(input, { ...residency, taxYear: '2026',
      owners: residency.owners.map(owner => status === 'full_year_resident' ? { ...owner, amounts: emptyOhioResidencyOwner(owner.accountHolder).amounts } : owner),
    }),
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
  expect(state.currentSectionIndex).toBeGreaterThan(0);
  state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
  const workspace = stateOriginalsReviewWorkspace();
  workspace.id = 'fictional-ordinary-ohio-' + status;
  workspace.seededReturn.taxYearHints = [2026];
  workspace.returnSummary.targetTaxYear = 2026;
  const employment = required(packet.sources.employmentOriginals[0]);
  if (status === 'full_year_resident' && !joint) {
    const annual = required(employment.serviceRows[0]);
    employment.serviceRows = [
      { ...annual, sourceId: 'Fictional zero payroll', sourceReference: 'Fictional January payroll', to: '2026-01-31', paymentDate: '2026-01-31', wages: '0.00' },
      { ...annual, from: '2026-02-01', wages: wages === '50000.25' ? '50,000.25' : wages },
    ];
  }
  return { workspace, state, employment, employments: packet.sources.employmentOriginals };
}

function open(workspace: ReturnType<typeof fixture>['workspace'], resumeSectionId: 'state-return' | 'personal-info' | 'income-w2' = 'state-return') {
  return mountGuidedPanel(<GuidedInterviewShell workspace={workspace} onExitGuided={() => {}} resumeSectionId={resumeSectionId} />);
}

async function enter(dom: Awaited<ReturnType<typeof open>>, employment: ReturnType<typeof fixture>['employment'], hasDependents = false) {
  await dom.click('Add ordinary Ohio employment originals');
  expect(dom.control('Ohio employment source reference').value).toBe('');
  await dom.change('Ohio employment source reference', 'Fictional complete Ohio employment file');
  for (const label of [
    'All actual income and adjustment originals included', 'No other income or federal adjustments', 'No Ohio additions or deductions',
    'No other Ohio nonrefundable credit sources',
    'No other state tax on Ohio resident income', 'No other payments or refundable credits',
  ]) await dom.change(label, 'true');
  if (!hasDependents) await dom.change('No qualifying children for the earned income credit', 'true');
  await addEmployer(dom, employment);
}

async function addEmployer(dom: Awaited<ReturnType<typeof open>>, employment: ReturnType<typeof fixture>['employment']) {
  const position = employment.w2Index + 1;
  await dom.click('Add Ohio employer original');
  for (const [label, value] of [
    ['current W-2', String(employment.w2Index)], ['reference', employment.sourceReference], ['source year', '2026'], ['owner', employment.accountHolder],
    ['name', employment.employerName], ['EIN', employment.employerTin], ['entity type', 'c_corporation'],
    ['regular employee compensation', 'true'], ['all service and payment periods included', 'true'],
  ]) await dom.change(`Ohio employer ${position} ${label}`, value);
  for (const [index, row] of employment.serviceRows.entries()) {
    await dom.click(`Add Ohio employer ${position} payroll original`);
    expect(dom.control(`Ohio payroll ${position}.${index + 1} wages`).value).toBe('');
    for (const [label, value] of Object.entries({
      ID: row.sourceId, reference: row.sourceReference, 'work state code': row.serviceState,
      'service start': row.from, 'service end': row.to, 'paid date': row.paymentDate, wages: row.wages,
    })) await dom.change(`Ohio payroll ${position}.${index + 1} ${label}`, value);
  }
}

function saved(workspace: ReturnType<typeof fixture>['workspace']) {
  return required(loadGuidedFlowState(window.localStorage, workspace.id));
}

function replay(state: ReturnType<typeof saved>) {
  return buildGuidedOhio2026OrdinaryEmployment(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state)), required(state.sectionData['state-return']));
}

it.each(statuses)('enters and reopens ordinary 2026 Ohio employment originals for %s', async status => {
  const { state, workspace, employment } = fixture(status);
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    expect(dom.container.querySelector(region)).not.toBeNull();
    await enter(dom, employment);
    if (status === 'full_year_resident') expect(() => dom.control('primary Wages and compensation original source reference')).toThrow('Missing control');
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    expect(dom.container.querySelector(region)?.textContent).not.toMatch(/tax liability|refund amount|filing ready/i);
    expect(validateSection(saved(workspace), 'state-return').fieldErrors?.ohio2026OrdinaryEmployment).toBeUndefined();
    await dom.click('Continue');
    const submitted = saved(workspace);
    expect(submitted.currentSectionIndex).toBeGreaterThan(state.currentSectionIndex);
    expect(computeGuidedPreviewOutcome(submitted).metrics).toBeNull();
    const handoff = replay(submitted);
    expect(handoff.taxInput.ohioResidency.owners[0]?.status).toBe(status);
    expect(handoff.sources.employmentOriginals[0]?.serviceRows).toEqual(employment.serviceRows.map(row => ({ ...row, wages: row.wages.replaceAll(',', '') })));
    const internal = calculateOhio2026ReturnDraftFromSources(handoff);
    expect(internal).toMatchObject({ taxYear: 2026, ruleVersion: 'oh-2026-ordinary-employee-draft-v1', calculationStatus: 'incomplete', filingQualified: false });
  } finally {
    await dom.dispose();
  }
  const reopened = await open(workspace);
  try {
    expect(reopened.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    expect(reopened.control('Ohio payroll 1.1 wages').value).toBe(employment.serviceRows[0]?.wages);
    expect(reopened.control('Ohio payroll 1.2 paid date').value).toBe(employment.serviceRows[1]?.paymentDate);
    await reopened.change('Ohio payroll 1.2 wages', '');
    const edited = saved(workspace);
    expect(required(edited.sectionData['state-return']?.ohio2026OrdinaryEmployment).employmentOriginals[0]?.serviceRows[1]?.wages).toBe('');
    expect(() => replay(edited)).toThrow('Explicitly confirm');
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toMatch(/Complete the actual Ohio employment records.*wages/);
  } finally {
    await reopened.dispose();
  }
});

const completedEstimateRegion = '[aria-label="2026 Ohio completed wage estimate"]';
const completedEstimateButton = 'Review completed Ohio wage estimate';

it('shows and reopens a single full-year Ohio wage overpayment after the year ends', async () => {
  const { state, workspace, employment } = fixture('full_year_resident');
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await enter(dom, employment);
    vi.setSystemTime(new Date(2026, 11, 3, 12));
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Use an actual Ohio payment observation dated no later than today.');
    expect(dom.container.querySelector(completedEstimateRegion)).toBeNull();
    vi.setSystemTime(new Date(2027, 2, 2, 12));
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    await dom.click(completedEstimateButton);
    const output = dom.container.querySelector(completedEstimateRegion)?.textContent;
    // RC 5747.02(A)(3)(c), RC 5747.025 and HB 96: round(332 + .0275 * (50000 - 2150 - 26050)) = 932.
    expect(output).toContain('Estimated Ohio income tax$932');
    expect(output).toContain('Ohio withholding$1,000');
    expect(output).toContain('Estimated overpayment$68');
    expect(output).toContain('2027-03-01');
    expect(output).toContain('The 2026 Ohio return requires final state forms.');
    expect(output).not.toContain('Ohio nonresident credit');
  } finally { await dom.dispose(); }

  const current = saved(workspace);
  const result = calculateOhio2026ReturnDraftFromSources(replay(current));
  expect(result.filingQualified).toBe(false);
  expect(computeGuidedPreviewOutcome(current).metrics).toBeNull();
  const reopened = await open(workspace);
  try {
    await reopened.click(completedEstimateButton);
    expect(reopened.container.querySelector(completedEstimateRegion)?.textContent).toContain('Estimated overpayment$68');
    await reopened.change('Ohio employer 1 reference', 'Edited employer original');
    expect(reopened.container.querySelector(completedEstimateRegion)).toBeNull();
    expect(() => replay(saved(workspace))).toThrow('Explicitly confirm');
  } finally { await reopened.dispose(); }
});

it('shows the full-year Ohio return balance separately from its recorded payment', async () => {
  const { state, workspace, employment } = fixture('full_year_resident', false, '65000.25');
  // Withholding alone cannot cover this return. Start without a balance receipt then enter and confirm the actual timely payment.
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await enter(dom, employment);
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(() => calculateOhio2026ReturnDraftFromSources(replay(saved(workspace)))).toThrow(
      'actual withholding coverage requires its separate payment method',
    );
  } finally { await dom.dispose(); }

  const updated = saved(workspace);
  const data = required(updated.sectionData['state-return']);
  const payment = required(data.ohioPayments);
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(updated));
  const taxpayer = input.taxpayer.primary;
  data.ohioPayments = confirmGuidedOhioPaymentFacts(input, {
    ...payment, currentTiming: { kind: 'filed', filedDate: '2027-03-01', asOfDate: '2027-03-01' },
    remainingTaxPayment: { status: 'actual_payment', date: '2027-03-01', amountAppliedToTax: '344',
      accountHolder: 'primary', sourceReference: 'Fictional paid Ohio balance', sourceFactsConfirmed: true,
      original: { taxYear: 2026, returnType: 'it1040', kind: 'balance', date: '2027-03-01', amount: '344',
        accountName: `${taxpayer.firstName} ${taxpayer.lastName}`, accountSsn: taxpayer.ssn, confirmationNumber: 'FICTIONAL-PAID-344' },
    },
  });
  expect(saveGuidedFlowState(window.localStorage, workspace.id, updated)).toBe(true);
  const reopened = await open(workspace);
  try {
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    await reopened.click(completedEstimateButton);
    const output = reopened.container.querySelector(completedEstimateRegion)?.textContent;
    expect(output).toContain('Estimated Ohio income tax$1,344');
    expect(output).toContain('Ohio withholding$1,000');
    expect(output).toContain('Estimated return balance$344');
    expect(output).toContain('Recorded payment$344');
    expect(output).toContain('Outstanding balance$0');
    expect(output).not.toContain('Estimated overpayment');
  } finally { await reopened.dispose(); }
});

it('holds unconfirmed, conflicting or stale ordinary employment originals', async () => {
  const { state, workspace, employment } = fixture('nonresident');
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await enter(dom, employment);
    const section = required(dom.container.querySelector(region));
    await dom.click('Continue');
    expect(saved(workspace).currentSectionIndex).toBe(state.currentSectionIndex);
    expect(validateSection(saved(workspace), 'state-return').fieldErrors?.ohio2026OrdinaryEmployment).toContain('Explicitly confirm');
    await dom.change('Ohio employer 1 EIN', `x${employment.employerTin}`);
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(section.textContent).toContain('EIN as nine digits');
    await dom.change('Ohio employer 1 EIN', '99-9999999');
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(section.textContent).toContain('actual current employer identity differs');
    await dom.change('Ohio employer 1 EIN', employment.employerTin);
    await dom.change('Ohio payroll 1.2 ID', required(employment.serviceRows[0]).sourceId);
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(section.textContent).toContain('duplicate actual payroll originals');
    await dom.change('Ohio payroll 1.2 ID', required(employment.serviceRows[1]).sourceId);
    await dom.change('Ohio payroll 1.2 paid date', '2027-01-01');
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(section.textContent).toContain('unique current-year service and payment periods');
    await dom.change('Ohio payroll 1.2 paid date', required(employment.serviceRows[1]).paymentDate);
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(section.textContent).toContain('Ohio employment originals confirmed.');

    const confirmed = saved(workspace);
    const priorYear = setInterviewTaxYear(confirmed, 2025);
    expect(validateSection(priorYear, 'state-return').fieldErrors?.ohio2026OrdinaryEmployment).toBeUndefined();
    const yearChanged = setInterviewTaxYear(priorYear, 2026);
    expect(required(yearChanged.sectionData['state-return']?.ohio2026OrdinaryEmployment).confirmation).toBeUndefined();
    expect(required(yearChanged.sectionData['state-return']?.ohio2026OrdinaryEmployment).employmentOriginals).toHaveLength(1);
    const changed = structuredClone(confirmed);
    required(required(changed.sectionData['state-return']?.ohio2026OrdinaryEmployment).employmentOriginals[0]).sourceReference = 'Different documentary original';
    expect(() => replay(changed)).toThrow('originals changed');
    required(changed.sectionData['state-return']).stateEstimatedPayments = [{ state: 'OH', amount: '10.05', date: '2026-06-15' }];
    expect(() => replay(changed)).toThrow('separate source method');

    const changedObservation = structuredClone(confirmed);
    required(changedObservation.sectionData['state-return']?.ohioPayments).currentTiming.asOfDate = '2027-03-02';
    expect(() => replay(changedObservation)).toThrow('originals changed');
    const replacedW2 = structuredClone(confirmed);
    required(replacedW2.sectionData['income-w2']?.entries[0]?.stateLocalSources).sourceReference = 'Replacement W-2 original with equal cash';
    expect(() => replay(replacedW2)).toThrow('original sources are missing or stale');
    vi.setSystemTime(new Date(2027, 1, 28, 12));
    expect(() => replay(confirmed)).toThrow('observation dated no later than today');
  } finally {
    await dom.dispose();
  }
});

it('reconciles both actual owners on an ordinary joint return', async () => {
  const { state, workspace, employments } = fixture('full_year_resident', true);
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await enter(dom, required(employments[0]));
    await addEmployer(dom, required(employments[1]));
    await dom.change('Ohio employer 2 owner', 'primary');
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('each current original W2 owner year and index required once');
    await dom.change('Ohio employer 2 owner', 'spouse');
    await dom.click('Confirm ordinary Ohio employment originals');
    const handoff = replay(saved(workspace));
    expect(handoff.sources.employmentOriginals.map(original => original.accountHolder)).toEqual(['primary', 'spouse']);
    expect(handoff.taxInput.ohioResidency.owners.map(owner => owner.amounts?.wages.federalAmount)).toEqual(['50000.25', '50000.25']);
    expect(calculateOhio2026ReturnDraftFromSources(handoff).filingQualified).toBe(false);
  } finally {
    await dom.dispose();
  }
});

it('shows and reopens a full-year Ohio joint wage estimate with both source owners', async () => {
  const { state, workspace, employments } = fixture('full_year_resident', true, '50000');
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await enter(dom, required(employments[0]));
    await addEmployer(dom, required(employments[1]));
    await dom.change('Ohio employer 2 owner', 'primary');
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(completedEstimateRegion)).toBeNull();

    await dom.change('Ohio employer 2 owner', 'spouse');
    await dom.click('Confirm ordinary Ohio employment originals');
    await dom.click(completedEstimateButton);
    const output = dom.container.querySelector(completedEstimateRegion)?.textContent;
    // RC 5747.02 and 5747.05(E): tax $2,261, 5% joint credit $113, withholding $2,500.
    expect(output).toContain('Ohio income tax before credits$2,261');
    expect(output).toContain('Ohio joint filing credit$113');
    expect(output).toContain('Estimated Ohio income tax$2,148');
    expect(output).toContain('Ohio withholding$2,500');
    expect(output).toContain('Estimated overpayment$352');
    expect(output).toContain('The 2026 Ohio return requires final state forms.');
  } finally {
    await dom.dispose();
  }

  const current = saved(workspace);
  expect(calculateOhio2026ReturnDraftFromSources(replay(current)).filingQualified).toBe(false);
  expect(computeGuidedPreviewOutcome(current).metrics).toBeNull();
  const reopened = await open(workspace);
  try {
    await reopened.click(completedEstimateButton);
    expect(reopened.container.querySelector(completedEstimateRegion)?.textContent).toContain('Estimated overpayment$352');
    await reopened.change('Ohio employer 2 reference', 'Edited spouse employer original');
    expect(reopened.container.querySelector(completedEstimateRegion)).toBeNull();
    expect(() => replay(saved(workspace))).toThrow('Explicitly confirm');
  } finally {
    await reopened.dispose();
  }
});

it('shows and reopens a full-year Ohio joint wage estimate with two claimed children', async () => {
  const { state, workspace, employments } = fixture('full_year_resident', true, '50000', true);
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await enter(dom, required(employments[0]), true);
    await addEmployer(dom, required(employments[1]));
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(completedEstimateRegion)).toBeNull();
    expect(dom.container.querySelector(region)?.textContent).toContain('Confirm the dependents claimed on the federal return');

    await dom.change('Ohio federal dependents source reference', 'Fictional 2026 federal return, both children');
    await dom.change('All 2 dependents are claimed on the federal return', 'true');
    await dom.change('No other federal dependents', 'true');
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');

    const result = calculateOhio2026ReturnDraftFromSources(replay(saved(workspace)));
    expect(result).toMatchObject({ calculationStatus: 'incomplete', filingQualified: false });
    expect(result.exemptions.toFixed()).toBe('7600');
    expect(result.refund.toFixed()).toBe('451');

    await dom.click(completedEstimateButton);
    const output = dom.container.querySelector(completedEstimateRegion)?.textContent;
    expect(output).toContain('Ohio income tax before credits$2,157');
    expect(output).toContain('Ohio joint filing credit$108');
    expect(output).toContain('Estimated Ohio income tax$2,049');
    expect(output).toContain('Ohio withholding$2,500');
    expect(output).toContain('Estimated overpayment$451');
    expect(output).toContain('The 2026 Ohio return requires final state forms.');
  } finally {
    await dom.dispose();
  }

  const reopened = await open(workspace);
  try {
    await reopened.click(completedEstimateButton);
    expect(reopened.container.querySelector(completedEstimateRegion)?.textContent).toContain('Estimated overpayment$451');
    await reopened.change('No other federal dependents', 'false');
    expect(reopened.container.querySelector(completedEstimateRegion)).toBeNull();
    expect(() => replay(saved(workspace))).toThrow('Explicitly confirm');
    await reopened.change('No other federal dependents', 'true');
    await reopened.click('Confirm ordinary Ohio employment originals');
    await reopened.click(completedEstimateButton);
    expect(reopened.container.querySelector(completedEstimateRegion)?.textContent).toContain('Estimated overpayment$451');
  } finally {
    await reopened.dispose();
  }

  const current = saved(workspace);
  const originalInput = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(current));
  const currentOhio = required(current.sectionData['state-return']);
  const { dependents } = originalInput.taxpayer;
  const owners = currentOhio.ohioResidency?.owners;
  expect(supportsCompletedOhio2026WageEstimate({ ...originalInput,
    taxpayer: { ...originalInput.taxpayer, dependents: dependents.slice(0, 1) },
  }, owners)).toBe(false);
  expect(supportsCompletedOhio2026WageEstimate({ ...originalInput,
    taxpayer: { ...originalInput.taxpayer, dependents: dependents.map(child => ({ ...child, ctcSsnEligible: undefined })) },
  }, owners)).toBe(false);
  const withForeignInterest = { ...originalInput,
    form1099Int: [{ taxYear: 2026, payer: 'Fictional Foreign Bank', interestIncome: '250', foreignTaxPaid: '10', foreignCountry: 'Canada' }],
  };
  const recheckedOhio = { ...currentOhio,
    ohioResidency: confirmGuidedOhioResidencyFacts(withForeignInterest, currentOhio.ohioResidency),
    ohioPayments: confirmGuidedOhioPaymentFacts(withForeignInterest, currentOhio.ohioPayments),
  };
  expect(() => confirmGuidedOhio2026OrdinaryEmployment(withForeignInterest, recheckedOhio, required(currentOhio.ohio2026OrdinaryEmployment)))
    .toThrow('retained other originals require their separate actual method');

  const personal = await open(workspace, 'personal-info');
  try {
    await personal.click('Remove dependent 2');
    expect(required(saved(workspace).sectionData['personal-info']).dependentCount).toBe('1');
  } finally {
    await personal.dispose();
  }
  const edited = await open(workspace);
  try {
    expect(edited.container.querySelector(completedEstimateRegion)).toBeNull();
    expect(buildTaxInputFromGuidedData(saved(workspace))).toBeNull();
  } finally {
    await edited.dispose();
  }
});

it('requires two full-year Ohio owners with separate W-2s for the joint estimate', () => {
  const { input: fixtureInput } = ohio2026OrdinaryFixture('full_year_resident', '50000', '50000', true);
  const input = TaxYearInputSchema.parse(fixtureInput);
  const owners = required(input.ohioResidency).owners;
  const [primary, spouse] = owners;
  expect(supportsCompletedOhio2026WageEstimate(input, owners)).toBe(true);
  expect(supportsCompletedOhio2026WageEstimate(input, [required(primary)])).toBe(false);
  expect(supportsCompletedOhio2026WageEstimate(input, [required(primary), {
    ...required(spouse), status: 'part_year_resident',
  }])).toBe(false);
  expect(supportsCompletedOhio2026WageEstimate({
    ...input, w2s: input.w2s.map(w2 => ({ ...w2, accountHolder: 'primary' })),
  }, owners)).toBe(false);
});

it('holds retained balance-payment evidence through reconfirmation and reopening', async () => {
  const { state, workspace, employment } = fixture('part_year_resident');
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  const held = 'Reconcile the retained IT 1040 balance payment amount or receipt with the no-payment status.';
  try {
    await enter(dom, employment);
    await dom.click('Confirm ordinary Ohio employment originals');
    const originallyConfirmed = saved(workspace);

    const imported = structuredClone(originallyConfirmed);
    Object.assign(required(imported.sectionData['state-return']?.ohioPayments).remainingTaxPayment, {
      date: '2027-02-22', amountAppliedToTax: '57.25',
    });
    expect(() => replay(imported)).toThrow(held);

    await dom.change('Remaining-tax payment records', 'actual_payment');
    await dom.change('Remaining-tax payment date', '2027-02-22');
    await dom.change('Amount applied to remaining tax', '57.25');
    await dom.change('Actual remaining-tax account owner', 'primary');
    await dom.change('Original payment amount', '57.25');
    await dom.change('Original payment confirmation number', 'Fictional IT 1040 receipt');
    await dom.change('Remaining-tax payment records', 'no_remaining_tax');
    await dom.click('Confirm actual Ohio payment sources');
    const retainedPayments = required(saved(workspace).sectionData['state-return']?.ohioPayments);
    expect(retainedPayments.sourceFactsConfirmed).toBe(true);
    expect(retainedPayments.remainingTaxPayment).toMatchObject({
      status: 'no_remaining_tax', date: '2027-02-22', amountAppliedToTax: '57.25', accountHolder: 'primary',
      original: { amount: '57.25', confirmationNumber: 'Fictional IT 1040 receipt' },
    });
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain(held);
    expect(saved(workspace).sectionData['state-return']?.ohio2026OrdinaryEmployment?.confirmation).toBeUndefined();
  } finally {
    await dom.dispose();
  }

  const reopened = await open(workspace);
  try {
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toContain(held);
    await reopened.change('Remaining-tax payment records', 'actual_payment');
    await reopened.change('Remaining-tax payment date', '');
    await reopened.change('Amount applied to remaining tax', '0.00');
    await reopened.change('Actual remaining-tax account owner', '');
    await reopened.change('Original payment amount', '0.00');
    await reopened.change('Original payment confirmation number', '');
    await reopened.change('Remaining-tax payment records', 'no_remaining_tax');
    await reopened.click('Confirm actual Ohio payment sources');
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');

    const confirmedZero = saved(workspace);
    expect(required(confirmedZero.sectionData['state-return']?.ohioPayments).remainingTaxPayment).toMatchObject({
      amountAppliedToTax: '0.00', original: { amount: '0.00' },
    });
    expect(replay(confirmedZero).taxInput.ohioPayments.remainingTaxPayment.status).toBe('no_remaining_tax');
    expect(computeGuidedPreviewOutcome(confirmedZero).metrics).toBeNull();
    const changedZero = structuredClone(confirmedZero);
    required(changedZero.sectionData['state-return']?.ohioPayments).remainingTaxPayment.amountAppliedToTax = '';
    expect(() => replay(changedZero)).toThrow('payment originals changed');
  } finally {
    await reopened.dispose();
  }
});

it.each([
  ['prior return', 'Prior-year Ohio return history', 'filed_return', 'no_return', 'Actual prior return filed date', '2026-03-01', '', 'An Ohio return was filed'],
  ['carryforward', 'Prior credit carryforward account records', 'actual_credit', 'none', 'Actual credit available for this return', '57.25', '0.00', 'Actual prior credit carryforward'],
  ['current filing', 'Current return filing timing', 'filed', 'expected', 'Actual current return filed date', '2027-02-21', '', 'Already filed'],
])('reconciles retained %s payment originals after changing branch', async (_branch, status, present, absent, fact, amountOrDate, cleared, reviewChoice) => {
  const { state, workspace, employment } = fixture('part_year_resident');
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await enter(dom, employment);
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(replay(saved(workspace)).taxInput.ohioPayments.sourceFactsConfirmed).toBe(true);
    await dom.change(status, present);
    await dom.change(fact, amountOrDate);
    await dom.change(status, absent);
    await dom.click('Confirm actual Ohio payment sources');
    expect(saved(workspace).sectionData['state-return']?.ohioPayments?.sourceFactsConfirmed).toBe(true);
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain(`Choose “${reviewChoice}”`);
    expect(saved(workspace).sectionData['state-return']?.ohio2026OrdinaryEmployment?.confirmation).toBeUndefined();
  } finally {
    await dom.dispose();
  }

  const reopened = await open(workspace);
  try {
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toContain(`Choose “${reviewChoice}”`);
    await reopened.change(status, present);
    expect(reopened.control(fact).value).toBe(amountOrDate);
    await reopened.change(fact, cleared);
    await reopened.change(status, absent);
    await reopened.click('Confirm actual Ohio payment sources');
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    expect(replay(saved(workspace)).taxInput.ohioPayments.sourceFactsConfirmed).toBe(true);
  } finally {
    await reopened.dispose();
  }
});

it('retains a former plan after confirming the actual Ohio filing day', async () => {
  const { state, workspace, employment } = fixture('part_year_resident');
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const dom = await open(workspace);
  try {
    await enter(dom, employment);
    const formerPlan = dom.control('Expected current return filing date').value;
    expect(formerPlan).toBe('2027-04-15');
    await dom.change('Current return filing timing', 'filed');
    await dom.change('Actual current return filed date', '2027-02-21');
    await dom.click('Confirm actual Ohio payment sources');
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    const confirmed = saved(workspace);
    expect(confirmed.sectionData['state-return']?.ohioPayments?.currentTiming.expectedDate).toBe(formerPlan);
    expect(replay(confirmed).taxInput.ohioPayments.currentTiming).toMatchObject({ kind: 'filed', filedDate: '2027-02-21' });
  } finally {
    await dom.dispose();
  }
});

it('reconciles retained allocations after correcting a part-year declaration', async () => {
  const { state, workspace, employment } = fixture('part_year_resident');
  expect(saveGuidedFlowState(window.localStorage, workspace.id, state)).toBe(true);
  const partYear = await open(workspace);
  try {
    await enter(partYear, employment);
    await partYear.change('primary Wages and compensation: Ohio-source amount while a nonresident', '12000.10');
    await partYear.change('primary Interest and dividends: Full federal source amount', '57.25');
  } finally {
    await partYear.dispose();
  }
  const personal = await open(workspace, 'personal-info');
  try {
    await personal.change('State residency', 'full-year');
  } finally {
    await personal.dispose();
  }
  const income = await open(workspace, 'income-w2');
  try {
    await income.click('Confirm actual W-2 rows after the last edit');
    expect(saved(workspace).sectionData['income-w2']?.entries[0]?.stateLocalSources?.sourceFactsConfirmed).toBe(true);
  } finally {
    await income.dispose();
  }

  const dom = await open(workspace);
  const held = 'Reconcile the retained Ohio income allocations with the full-year domicile and wage originals.';
  try {
    await dom.change('primary actual Ohio residency status', 'full_year_resident');
    await dom.click('Remove primary domicile period 2');
    await dom.change('primary domicile period 1 ends', '2026-12-31');
    await dom.change('primary domicile period 1 state', 'OH');
    await dom.click('Confirm actual Ohio residency sources');
    await dom.click('Confirm actual Ohio payment sources');
    const parents = required(saved(workspace).sectionData['state-return']);
    expect(parents.ohioResidency?.sourceFactsConfirmed).toBe(true);
    expect(parents.ohioPayments?.sourceFactsConfirmed).toBe(true);
    await dom.click('Confirm ordinary Ohio employment originals');
    expect(dom.container.querySelector(region)?.textContent).toContain(held);
    expect(saved(workspace).sectionData['state-return']?.ohioResidency?.owners[0]?.amounts?.wages.nonresidentOhioAmount.replaceAll(',', '')).toBe('12000.10');
  } finally {
    await dom.dispose();
  }

  const reopened = await open(workspace);
  try {
    expect(reopened.control('primary Wages and compensation: Ohio-source amount while a nonresident').value.replaceAll(',', '')).toBe('12000.10');
    expect(reopened.control('primary Interest and dividends: Full federal source amount').value).toBe('57.25');
    const retainedReference = reopened.control('primary Federal adjustments to income original source reference').value;
    await reopened.click('Remove retained primary Wages and compensation allocation');
    await reopened.click('Confirm actual Ohio residency sources');
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toContain(held);
    await reopened.click('Remove retained primary Interest and dividends allocation');
    await reopened.click('Confirm actual Ohio residency sources');
    await reopened.click('Confirm ordinary Ohio employment originals');
    expect(reopened.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
    expect(reopened.control('primary Federal adjustments to income original source reference').value).toBe(retainedReference);
    const confirmed = saved(workspace);
    const handoff = replay(confirmed);
    expect(handoff.taxInput.ohioResidency.owners[0]?.periods).toEqual([{ from: '2026-01-01', to: '2026-12-31', domicileState: 'OH' }]);
    expect(handoff.taxInput.ohioResidency.owners[0]?.amounts?.wages.residentAmount).toBe('50000.25');
    expect(handoff.taxInput.ohioResidency.owners[0]?.amounts?.federalAdjustments.sourceReference).toBe(retainedReference);
    expect(calculateOhio2026ReturnDraftFromSources(handoff).filingQualified).toBe(false);

    const changed = structuredClone(confirmed);
    const retained = required(changed.sectionData['state-return']?.ohioResidency?.owners[0]?.amounts);
    retained.federalAdjustments.sourceReference = 'Changed retained allocation original';
    expect(() => replay(changed)).toThrow('domicile, or payment originals changed');
    retained.wages.nonresidentOhioAmount = '12000.10';
    expect(() => replay(changed)).toThrow(held);
  } finally {
    await reopened.dispose();
  }

  const malformed = saved(workspace);
  const allocations = required(malformed.sectionData['state-return']?.ohioResidency?.owners[0]?.amounts);
  Object.assign(allocations.wages, { residentAmount: 50000.25 });
  expect(saveGuidedFlowState(window.localStorage, workspace.id, malformed)).toBe(true);
  const restored = await open(workspace);
  try {
    await restored.click('Confirm ordinary Ohio employment originals');
    expect(restored.container.querySelector(region)?.textContent).toContain(held);
    await restored.click('Remove retained primary Wages and compensation allocation');
    await restored.click('Confirm actual Ohio residency sources');
    await restored.click('Confirm ordinary Ohio employment originals');
    expect(restored.container.querySelector(region)?.textContent).toContain('Ohio employment originals confirmed.');
  } finally {
    await restored.dispose();
  }
});
