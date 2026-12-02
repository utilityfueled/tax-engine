/** The 2025 Ohio mover into Columbus (VA to OH on July 1) in the shape the guided interview saves, at Final Review, for the
 * browser review-download journey (apps/web/tests/oh-mover-into-ohio-review.spec.ts). Reproduced from the Ohio lane's
 * test-local guidedMover in tests/apps/web/oh-mover-nonresident-packet.test.ts (W-2 only). Hand-derived in
 * spec/state/oh-mover-nonresident-official-review.yaml mover-in-values: tax $1,244; IT NRC 19 .4000, 20 $498; tax after
 * credits $746; Ohio withholding $800; refund $54; district 2503, FRAN, VA. Fictional data only. */
import { buildGuidedW2SourceContext, buildTaxInputFromGuidedData } from '@/lib/guided-interview-bridge';
import { getGuidedSectionRoute, jumpToSection, type GuidedFlowState } from '@/lib/guided-interview-flow';
import { confirmGuidedOhioPaymentFacts } from '@/lib/guided-ohio-payment-facts';
import { confirmGuidedOhioResidencyFacts } from '@/lib/guided-ohio-residency-facts';
import { confirmGuidedOhioReturnHeaderSources } from '@/lib/guided-ohio-return-header-sources';
import { W2_SOURCE_BOX12_FIELDS } from '@/lib/guided-w2-facts';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import { TaxYearInputSchema } from '@/models/inputs';
import { completeW2Entry, startCompleteInterview } from '../guided-interview/complete-facts';
import { moverIntoOhio, ohioMoverFixture } from './oh-mover-official-review';
import { enteredOhioHeaderDraft } from './oh-return-header-sources';

const needed = <T,>(value: T | null | undefined): T => { if (value == null) throw new Error('Fictional Ohio mover source required'); return value; };

export function ohioMoverIntoOhioBrowserState(): GuidedFlowState {
  const shape = moverIntoOhio, actual = ohioMoverFixture(shape), taxpayer = actual.taxpayer;
  const state = startCompleteInterview({ filingStatus: 'single', lifeEvents: [], stateCode: 'OH', incomeTypes: ['w2-wages'] });
  const personal = needed(state.sectionData['personal-info']);
  Object.assign(personal, { ...taxpayer.primary, stateResidency: 'part-year',
    addressLine1: taxpayer.address.street, addressLine2: '', city: taxpayer.address.city, state: taxpayer.address.state, zip: taxpayer.address.zip });
  const entries = actual.w2s.map(w2 => {
    const rows = needed(w2.stateLocalSources).stateRows, first = needed(rows[0]);
    const entry = { ...structuredClone(completeW2Entry), employerName: w2.employer.name, employerEin: w2.employer.ein, accountHolder: 'primary' as const,
      sourceTaxYear: '2025', wages: w2.wages, federalWithheld: w2.federalWithheld, socialSecurityWages: w2.socialSecurityWages,
      socialSecurityWithheld: w2.socialSecurityWithheld, medicareWages: w2.medicareWages, medicareWithheld: w2.medicareWithheld,
      stateTaxReporting: rows.length === 1 ? 'single' as const : 'multiple' as const, state: first.state, stateWages: first.wages, stateWithheld: first.withheld,
      localWages: '0', localTaxWithheld: '0', localityName: '', stateLocalSources: needed(w2.stateLocalSources) };
    for (const key of [...W2_SOURCE_BOX12_FIELDS, 'allocatedTips', 'socialSecurityTips', 'box10DependentCareBenefits'] as const) entry[key] = needed(w2[key]);
    return entry;
  });
  state.sectionData['income-w2'] = { entries };
  for (const [index, entry] of entries.entries()) entry.stateLocalSources = confirmGuidedW2StateLocalSources(needed(buildGuidedW2SourceContext(state)), index, entry.stateLocalSources);
  const original = TaxYearInputSchema.parse(needed(buildTaxInputFromGuidedData(state)));
  const data = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: confirmGuidedOhioResidencyFacts(original, { ...structuredClone(actual.ohioResidency), taxYear: '2025' }),
    ohioPayments: confirmGuidedOhioPaymentFacts(original, { ...structuredClone(actual.ohioPayments), taxYear: '2025',
      specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' } }) };
  const ohio = needed(shape.periods.find(period => period.domicileState === 'OH'));
  const header = enteredOhioHeaderDraft();
  const { firstName, lastName, ssn, dateOfBirth } = taxpayer.primary;
  Object.assign(header, { owner: { accountHolder: 'primary', originalTaxpayer: { firstName, lastName, ssn, dateOfBirth } },
    residence: { ...header.residence, periods: [{ from: ohio.from, through: ohio.to, sourceReference: 'PRIVATE-FICTIONAL-OHIO-RESIDENCE-PERIOD' }] } });
  state.sectionData['state-return'] = { ...data, ohioReturnHeaderSources: confirmGuidedOhioReturnHeaderSources(original, header, data.ohioResidency, data.ohioPayments) };
  state.completedSections = getGuidedSectionRoute(state).map(section => section.id);
  return jumpToSection(state, 'final-review');
}
