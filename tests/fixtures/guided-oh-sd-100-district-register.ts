/** Spec: state/oh-sd-100-district-register.yaml#saved-interview-round-trip and #guided-new-cohorts.
 * The guided-interview data shape the web app saves, built for each fictional register cohort the same way
 * the existing Hillsdale guided fixture builds its own (tests/fixtures/guided-oh-school-district-complete.ts).
 * W-2s, 1099-INT and 1099-R originals are entered through their guided income sections; nothing is derived from engine output.
 */
import { TaxYearInputSchema } from '@/models/inputs';
import { buildTaxInputFromGuidedData, buildGuidedW2SourceContext } from '@/lib/guided-interview-bridge';
import { confirmGuidedW2StateLocalSources } from '@/lib/guided-w2-state-local-facts';
import type { StateReturnData } from '@/lib/guided-interview-flow';
import type { OhioSchoolDistrictFacts } from '@/models/ohio-school-district';
import type { SchoolDistrictFixtureInput } from './oh-school-district-sources';
import { attachSchoolDraft, enteredSchoolDraft, rawOhioOriginals, required } from './guided-oh-school-district-complete';
import { startCompleteInterview, completeW2Entry, completeInterestSource, completeRetirementSource } from '../guided-interview/complete-facts';

type W2 = SchoolDistrictFixtureInput['w2s'][number];
function w2Entry(w: W2) {
  return { ...completeW2Entry, employerName: w.employer.name, employerEin: w.employer.ein, accountHolder: w.accountHolder ?? 'primary', sourceTaxYear: '2025',
    wages: w.wages, federalWithheld: w.federalWithheld, socialSecurityWages: w.socialSecurityWages, socialSecurityTips: '0', allocatedTips: '0',
    socialSecurityWithheld: w.socialSecurityWithheld, medicareWages: w.medicareWages, medicareWithheld: w.medicareWithheld, box10DependentCareBenefits: '0',
    box12CodeW: '0', box12CodeD: '0', box12CodeE: '0', box12CodeF: '0', box12CodeG: '0', box12CodeH: '0', box12CodeS: '0', box12CodeAA: '0', box12CodeBB: '0', box12CodeEE: '0', box12CodeT: '0',
    stateTaxReporting: 'single' as const, state: 'OH', stateWages: required(w.stateWages), stateWithheld: required(w.stateTaxWithheld),
    localWages: required(w.localWages), localTaxWithheld: required(w.localTaxWithheld), localityName: required(w.localityName),
    stateLocalSources: structuredClone(required(w.stateLocalSources)) };
}

/** The fixture's W-2s (none for the retiree; the spouse's for a joint couple), plus any ordinary 1099-INT and code 7 1099-R. */
export function guidedOhioCohort(actual: SchoolDistrictFixtureInput) {
  const address = actual.taxpayer.address, interest = actual.form1099Int ?? [], pensions = actual.form1099R ?? [];
  const incomeTypes = [...(actual.w2s.length ? ['w2-wages' as const] : []), ...(interest.length ? ['investments' as const] : []), ...(pensions.length ? ['retirement' as const] : [])];
  const joint = actual.taxpayer.filingStatus === 'married_filing_jointly', spouse = actual.taxpayer.spouse;
  const state = startCompleteInterview({ filingStatus: joint ? 'mfj' : 'single', incomeTypes, lifeEvents: [], stateCode: 'OH' });
  Object.assign(required(state.sectionData['personal-info']), { firstName: 'Avery', middleName: '', lastName: 'School', ssn: '900-70-0302', dateOfBirth: actual.taxpayer.primary.dateOfBirth,
    stateResidency: 'full-year', addressLine1: address.street, addressLine2: '', city: address.city, state: 'OH', zip: address.zip });
  if (joint && spouse) Object.assign(required(state.sectionData['personal-info']), { spouse: { ...required(required(state.sectionData['personal-info']).spouse),
    firstName: spouse.firstName, lastName: spouse.lastName, ssn: spouse.ssn, dateOfBirth: spouse.dateOfBirth } });
  const entries = actual.w2s.map(w2Entry);
  state.sectionData['income-w2'] = { entries };
  if (entries.length) {
    const context = required(buildGuidedW2SourceContext(state));
    entries.forEach((entry, index) => { entry.stateLocalSources = confirmGuidedW2StateLocalSources(context, index, entry.stateLocalSources); });
  }
  if (interest.length) state.sectionData['income-investments'] = { dividendEntries: [], brokerageEntries: [],
    interestEntries: interest.map((row, index) => ({ ...completeInterestSource, payer: row.payer, accountReference: `PRIVATE-FICTIONAL-BANK-ACCOUNT-${index + 1}`, interestIncome: row.interestIncome })) };
  if (pensions.length) {
    state.sectionData['income-retirement'] = { entries: pensions.map((row, index) => ({ ...completeRetirementSource, payer: row.payer, accountReference: `PRIVATE-FICTIONAL-PENSION-ACCOUNT-${index + 1}`,
      grossDistribution: row.grossDistribution, taxableAmount: required(row.taxableAmount), federalWithheld: required(row.federalWithheld), distributionCode: row.distributionCode,
      ...(row.state ? { stateTaxReporting: 'single' as const, state: row.state, stateWithheld: required(row.stateWithheld), stateDistribution: row.grossDistribution } : {}) })) };
    // The actual Ohio 1099-R withholding is not deducted on any federal schedule.
    Object.assign(required(state.sectionData.deductions), { nonW2IncomeTaxesDeductedElsewhere: '0' });
  }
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
