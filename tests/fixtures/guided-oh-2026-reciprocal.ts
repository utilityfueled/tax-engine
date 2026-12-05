import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import { buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { buildSectionRoute } from '@/lib/guided-interview-flow';
import { confirmGuidedOhioPaymentFacts, emptyOhioPaymentDraft } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioResidencyFacts } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { TaxYearInputSchema } from '@/models/inputs';
import { completeW2Entry, startCompleteInterview } from '../guided-interview/complete-facts';
import { ohio2026PaReciprocalFixture } from './oh-2026-pa-reciprocal-return';
import { stateOriginalsReviewWorkspace } from './guided-state-originals';
import { reciprocalRequired as required } from './guided-oh-reciprocal-wages-complete';

export function setupOhioReciprocalEstimate(withholding = '1000', withPa = false) {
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
  const originalW2 = required(w2.stateLocalSources);
  if (withPa) {
    originalW2.stateReporting = 'multiple';
    originalW2.stateRows.push({ ...required(originalW2.stateRows[0]), printedRow: 2 as const,
      sourceReference: 'FICTIONAL SEPARATE PA ROW', state: 'PA', employerStateID: '11223344', withheld: '74.51' });
  }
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
    stateTaxReporting: withPa ? 'multiple' : 'single',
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
  return { workspace, state, input, draft: { ...packet.sources.reciprocalWageSources,
    originalW2: required(input.w2s[0]), w2OriginalsCheckedConfirmed: true,
  } };
}

export function ohioReciprocalUpload(fixture: ReturnType<typeof setupOhioReciprocalEstimate>) {
  const { workspace, draft, input } = fixture;
  const stateRow = required(required(input.w2s[0].stateLocalSources).stateRows[0]);
  const original = required(workspace.documents[0]);
  return (id: string, taxYear: number | null, federalWithheld = '0'): WorkspaceDocumentRecord => ({ ...original, id, taxYear,
    matchedFixtureId: null, name: `${id}.pdf`, detectedFacts: [{ idSuffix: 'wages', factId: 'wages', label: 'Wages', value: '50000',
      confidence: 'high', machineValue: { entryKind: 'w2-summary', employerName: draft.employerEntityOriginal.employerName,
        employerEin: draft.employerEntityOriginal.employerTin, wages: '50000.00', federalWithheld,
        state: 'OH', stateWages: stateRow.wages, stateWithheld: stateRow.withheld } }],
  });
}
