/** Spec: state/oh-sd-100-district-register.yaml#saved-interview-round-trip.
 * The guided-interview data shape the web app saves, built for each fictional register cohort the same way
 * the existing Hillsdale guided fixture builds its own (tests/fixtures/guided-oh-school-district-complete.ts).
 */
import { TaxYearInputSchema } from '@/models/inputs';
import { buildTaxInputFromGuidedData, buildGuidedW2SourceContext } from '@/lib/guided-interview-bridge';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import type { StateReturnData } from '@/lib/guided-interview-flow';
import type { OhioSchoolDistrictFacts } from '@/models/ohio-school-district';
import type { SchoolDistrictFixtureInput } from './oh-school-district-sources';
import { attachSchoolDraft, enteredSchoolDraft, rawOhioOriginals, required } from './guided-oh-school-district-complete';
import { startCompleteInterview, completeW2Entry } from '../guided-interview/complete-facts';

export function guidedOhioCohort(actual: SchoolDistrictFixtureInput) {
  const w = required(actual.w2s[0]), address = actual.taxpayer.address;
  const state = startCompleteInterview({ filingStatus: 'single', incomeTypes: ['w2-wages'], lifeEvents: [], stateCode: 'OH' });
  Object.assign(required(state.sectionData['personal-info']), { firstName: 'Avery', middleName: '', lastName: 'School', ssn: '900-70-0302', dateOfBirth: '1990-01-15',
    stateResidency: 'full-year', addressLine1: address.street, addressLine2: '', city: address.city, state: 'OH', zip: address.zip });
  const entry = { ...completeW2Entry, employerName: w.employer.name, employerEin: w.employer.ein, accountHolder: 'primary' as const, sourceTaxYear: '2025',
    wages: w.wages, federalWithheld: w.federalWithheld, socialSecurityWages: w.socialSecurityWages, socialSecurityTips: '0', allocatedTips: '0',
    socialSecurityWithheld: w.socialSecurityWithheld, medicareWages: w.medicareWages, medicareWithheld: w.medicareWithheld, box10DependentCareBenefits: '0',
    box12CodeW: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0', box12CodeG: '0', box12CodeH: '0', box12CodeS: '0', box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0',
    stateTaxReporting: 'single' as const, state: 'OH', stateWages: required(w.stateWages), stateWithheld: required(w.stateTaxWithheld),
    localWages: required(w.localWages), localTaxWithheld: required(w.localTaxWithheld), localityName: required(w.localityName),
    stateLocalSources: structuredClone(required(w.stateLocalSources)) };
  state.sectionData['income-w2'] = { entries: [entry] };
  const context = required(buildGuidedW2SourceContext(state));
  entry.stateLocalSources = confirmGuidedW2StateLocalSources(context, 0, entry.stateLocalSources);
  const original = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const data: StateReturnData = { stateEstimatedPayments: [], additionalStateWithholding: '',
    ohioResidency: { ...structuredClone(actual.ohioResidency), taxYear: '2025', allFederalSourcesIncludedConfirmed: true, noBusinessIncomeConfirmed: true,
      owners: actual.ohioResidency.owners.map(owner => ({ ...structuredClone(owner), stateAdditions: [], stateDeductions: [] })), originalFederalSources: rawOhioOriginals(original) },
    ohioPayments: { ...structuredClone(actual.ohioPayments), taxYear: '2025', originalFederalSources: rawOhioOriginals(original), specialFacts: { farmingFishingIncome: 'known_none', militaryDisasterRelief: 'known_none' } } };
  const facts: OhioSchoolDistrictFacts = { ...structuredClone(actual.ohioSchoolDistrict), originalFederalSources: rawOhioOriginals(original) };
  facts.residence.originalAddress = structuredClone(original.taxpayer.address);
  facts.residence.lookup.originalAddress = structuredClone(original.taxpayer.address);
  const draft = enteredSchoolDraft(facts); draft.sourceFactsConfirmed = true; draft.originalFederalSources = rawOhioOriginals(original);
  attachSchoolDraft(data, draft); state.sectionData['state-return'] = data;
  return { state, original, facts };
}
