/** Fictional PA/Ohio reciprocal commuters. One set of federal originals feeds both state returns.
 * Expected amounts live in the tests and spec, derived before any engine output. */
import Decimal from 'decimal.js';
import { TaxYearInputSchema, type TaxYearInput } from '@/models/inputs.js';
import { PAOrdinaryReturnFactsSchema } from '@/models/pa-ordinary-return-facts.js';
import { snapshotPAOrdinaryReturnOriginals } from '@/engine/state/pa-ordinary-return-facts.js';
import { rebindReciprocalOuter, reciprocalOhioWageFixture } from './oh-reciprocal-wage-sources.js';
import { ohio2026PaReciprocalFixture } from './oh-2026-pa-reciprocal-return.js';
import { ohioOrdinaryResidentOneW2Fixture } from './oh-ordinary-official-review.js';
import { ohioMoverFixture, type OhioMoverShape } from './oh-mover-official-review.js';
import { ohio2026OrdinaryFixture, rebindOhio2026Ordinary } from './oh-2026-ordinary-return.js';
import type { OhioReciprocalWageSources } from '@/models/ohio-reciprocal-wage-sources.js';

type W2 = TaxYearInput['w2s'][number];
const sp = Object.fromEntries(['2', '3', '4', '5', '7', '8', '9', '10'].map(line => [line, { status: 'known_none', sourceReference: `Fictional SP category ${line}`, entries: [] }]));

/** Federal originals only: the Ohio packets are removed so each state sees the same W-2. */
export function federalOriginals(input: TaxYearInput): TaxYearInput {
  const { ohioResidency: _r, ohioPayments: _p, ...original } = structuredClone(input);
  return TaxYearInputSchema.parse(original);
}

export interface PAResidentOptions {
  /** Tax still due after PA withholding, paid with the return. */
  remainingTax: string;
  outsidePA?: 'all' | 'none';
  otherState: 'none_paid' | 'ohio_reciprocal_refund';
  claimStatus?: 'filed' | 'will_file';
}

/** Full-year PA resident built around existing federal originals; payroll services are all in Ohio. */
export function paResidentFromOriginals(originals: TaxYearInput, options: PAResidentOptions) {
  const input = structuredClone(originals) as TaxYearInput & Record<string, unknown>;
  const year = input.taxpayer.taxYear, t = input.taxpayer.primary;
  const owner = { firstName: t.firstName, lastName: t.lastName, ssn: t.ssn };
  const w2 = input.w2s[0] as W2;
  const outside = options.outsidePA ?? 'all';
  const residency = {
    sourceTaxYear: year, sourceReference: 'Fictional PA domicile, abode, presence and payroll originals', sourceFactsConfirmed: true,
    owner: { accountHolder: 'primary', originalTaxpayer: owner },
    residency: { status: 'resident', sourceReference: 'Fictional full-year PA domicile records', factsConfirmed: true,
      domicilePeriods: [{ from: `${year}-01-01`, through: `${year}-12-31`, state: 'PA', daysInPA: 250 }],
      paPermanentAbodePeriods: [{ from: `${year}-01-01`, through: `${year}-12-31` }], outsidePAPermanentAbodePeriods: [],
      moveAbandonmentNewDomicileAndPresenceConfirmed: false, dec31PrincipalResidenceState: 'PA', schoolDistrictCode: '02745', schoolDistrictName: 'Pittsburgh' },
    wages: [{ originalIndex: 0, sourceTaxYear: year, sourceReference: 'Fictional W-2 original', sourceFactsConfirmed: true, original: structuredClone(w2),
      ordinaryCashCompensationOnlyConfirmed: true, noPAFederalCompensationDifferencesConfirmed: true, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
      payroll: [{ sourceReference: 'Fictional annual payroll register', paidOn: `${year}-12-31`, serviceFrom: `${year}-01-01`, serviceThrough: `${year}-12-31`,
        grossCompensation: w2.wages, paServicesCompensation: outside === 'all' ? '0' : w2.wages, outsidePAServicesCompensation: outside === 'all' ? w2.wages : '0' }] }],
    interest: [], otherPAIncomeClassesConfirmedNone: true, otherPAAdjustmentsConfirmedNone: true,
  };
  input.paResidencySources = residency;
  const asOfDate = `${year + 1}-03-01`;
  const due = options.remainingTax;
  const facts = PAOrdinaryReturnFactsSchema.parse({ sourceTaxYear: year, sourceReference: 'Fictional complete PA return facts', sourceFactsConfirmed: true,
    originalFederalSources: snapshotPAOrdinaryReturnOriginals(input), owner: { accountHolder: 'primary', originalTaxpayer: owner },
    filing: { choice: 'S', maritalStatus: 'unmarried', aliveEntireYear: true, finalReturnReason: '', noPATaxableIncomeNextYearConfirmed: false, claimedAsDependentOnAnotherReturn: false, dependentChildren: [], sourceReference: 'Fictional marital and dependency records', factsConfirmed: true },
    payments: { allPaymentsIncludedConfirmed: true, rows: [], priorReturn: { status: 'no_return', sourceReference: 'Fictional prior return search' }, priorCredit: { status: 'none', sourceReference: 'Fictional no prior credit' } },
    timing: { kind: 'expected', date: `${year + 1}-04-15`, asOfDate, filingExtension: 'none', paymentExtension: 'none', returnKind: 'original',
      remainingTaxPayment: due === '0' ? { status: 'no_remaining_tax', sourceReference: 'Fictional withholding covers the tax' }
        : { status: 'expected_payment', date: `${year + 1}-04-15`, amountAppliedToTax: due, sourceReference: 'Fictional planned PA balance payment' } },
    useTax: { status: 'none', sourceReference: 'Fictional no taxable purchases' }, sp: { categories: sp, allWorldwideSourcesCompleteConfirmed: true },
    disposition: { kind: 'no_overpayment', sourceReference: 'Fictional no overpayment', refundRequested: '0', nextYearCreditRequested: '0', donations: [] } });
  const ohioRows = w2.stateLocalSources?.stateRows.filter(row => row.state === 'OH') ?? [];
  const ohioWithheld = ohioRows.reduce((sum, row) => sum.plus(row.withheld), new Decimal(0));
  const ohioWages = ohioRows.reduce((sum, row) => sum.plus(row.wages), new Decimal(0));
  const reciprocal = options.otherState === 'ohio_reciprocal_refund';
  const sources = {
    sourceTaxYear: year, sourceReference: 'Fictional complete current eligibility records', sourceFactsConfirmed: true,
    originalFederalSources: snapshotPAOrdinaryReturnOriginals(input), owner,
    otherStateTaxes: { status: reciprocal ? 'actual_payments' : 'none_paid', sourceReference: 'Fictional complete other-state account records', allJurisdictionsAndPaymentsReviewedConfirmed: true,
      jurisdictions: [{ state: 'OH', sourceReference: 'Fictional complete Ohio account history', sourceTaxYear: year, accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn,
        completeThroughDate: asOfDate, taxPaid: '0', incomeTaxWithheld: reciprocal ? ohioWithheld.toFixed() : '0' }],
      ...(reciprocal ? { reciprocalOhioRefundSources: {
        sourceTaxYear: year, sourceReference: 'Fictional Ohio reciprocal refund records', sourceFactsConfirmed: true, owner,
        originals: [{ originalIndex: 0, sourceReference: 'Fictional W-2 Ohio row and employer statement', sourceFactsConfirmed: true, originalW2: structuredClone(w2),
          ohioWithheld: ohioWithheld.toFixed(), employeeCompensationOnlyConfirmed: true, ohioServicesWhilePAResidentConfirmed: true, employerOwnership: 'not_pass_through_owner' }],
        ohioRefundClaim: { sourceTaxYear: year, sourceReference: 'Fictional Ohio IT 1040 nonresident refund return', form: 'IT 1040', ohioResidency: 'nonresident',
          status: options.claimStatus ?? 'will_file', filedOn: options.claimStatus === 'filed' ? `${year + 1}-02-15` : '', noOtherOhioIncomeConfirmed: true,
          reciprocityWagesDeducted: ohioWages.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(), refundRequested: ohioWithheld.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed() } } } : {}) },
    restrictedCredits: { status: 'none_available', sourceReference: 'Fictional award records', allAwardsTransfersCarryforwardsReviewedConfirmed: true, originalAwards: [], originalTransfers: [], originalCarryforwards: [] },
    care: { status: 'no_qualifying_expenses', sourceReference: 'Fictional care records', allCarePaymentSourcesReviewedConfirmed: true, allEmployerBenefitsIncludedConfirmed: true, originalCarePayments: [] },
    nrk1: { status: 'none_received', sourceReference: 'Fictional statement records', allReceivedStatementsReviewedConfirmed: true, originalStatements: [] },
    local: { status: 'separate_return_required', sourceReference: 'Fictional local records', allResidentAndWorkJurisdictionsReviewedConfirmed: true, jurisdictions: [{ name: 'Fictional Pittsburgh earned income tax', sourceReference: 'Fictional local obligation record', returnRequired: true }] },
    lateFilingRelief: { status: 'no_actual_relief_records', sourceReference: 'Fictional correspondence records', allActualReliefSourcesReviewedConfirmed: true, originalAgencyRelief: [] },
  };
  return { input, facts, sources };
}
export type PAResidentPacket = ReturnType<typeof paResidentFromOriginals>;

/** Rebind every PA snapshot after an explicit edit to the federal originals. */
export function rebindPAResident(packet: PAResidentPacket) {
  const w2 = packet.input.w2s[0] as W2;
  const residency = packet.input.paResidencySources as { wages: Array<{ original: unknown }> };
  residency.wages[0].original = structuredClone(w2);
  packet.facts.originalFederalSources = snapshotPAOrdinaryReturnOriginals(packet.input);
  packet.sources.originalFederalSources = snapshotPAOrdinaryReturnOriginals(packet.input);
  const proof = packet.sources.otherStateTaxes.reciprocalOhioRefundSources;
  if (proof) proof.originals[0].originalW2 = structuredClone(w2);
}

/** Scenario 1, 2025 control. Case B: Ohio withheld in error (W-2 rows PA 60000.25/0 and OH 60000.25/2000.60). */
export function paResidentOhioCommuter2025() {
  const ohio = reciprocalOhioWageFixture('60000.25', '2000.60');
  const pa = paResidentFromOriginals(federalOriginals(ohio.input), { remainingTax: '1842', otherState: 'ohio_reciprocal_refund' });
  return { ohio, pa };
}

/** Scenario 1, provisional 2026. Case B: the employer withheld PA tax (2303) and, in error, Ohio tax (1000) on 75000.
 * 75000 clears every 2026 EIC phase-out, which the PA 2026 draft requires of wage-only returns. */
export function paResidentOhioCommuter2026() {
  const ohio = ohio2026PaReciprocalCommuter('75000', '1000');
  addPennsylvaniaRowToOhio2026Reciprocal(ohio, '75000', '2303');
  const pa = paResidentFromOriginals(federalOriginals(ohio.input), { remainingTax: '0', otherState: 'ohio_reciprocal_refund' });
  return { ohio, pa };
}

/** Codex review of PR #14, 2025: a full-year PA resident with two ordinary Ohio jobs held all year. Employer A pays
 * 60000.25 and withholds 2000.60 of Ohio tax; employer B pays 10000.00 and withholds none. Both W-2s print a PA row
 * (no PA tax) and an OH row equal to Box 1. Expected amounts are derived in spec pair-two-ohio-employers-2025. */
export function paResidentTwoOhioEmployers2025() {
  const ohio = reciprocalOhioWageFixture('60000.25', '2000.60');
  const first = ohio.input.w2s[0] as W2;
  const { stateLocalSources: firstRows, ...firstOriginal } = structuredClone(first);
  if (!firstRows) throw new Error('Fictional W-2 state rows required');
  const wages = '10000.00';
  const second: W2 = { ...firstOriginal, employer: { name: 'Fictional Second Ohio Employer Corporation', ein: '90-7000612' },
    wages, socialSecurityWages: wages, socialSecurityWithheld: '620.00', medicareWages: wages, medicareWithheld: '145.00',
    state: 'PA', stateWages: wages, stateTaxWithheld: '0' };
  const row = (state: 'PA' | 'OH', printedRow: number) => ({ printedRow, sourceReference: `PRIVATE-FICTIONAL-SECOND-${state}-STATE-ROW`, state,
    employerStateIDStatus: 'reported' as const, employerStateID: `PRIVATE-${state}-0612`, wages, withheld: '0' });
  second.stateLocalSources = { ...firstRows, sourceReference: 'PRIVATE-FICTIONAL-CURRENT-2025-SECOND-W2', originalW2: structuredClone(second),
    stateRows: [row('PA', 1), row('OH', 2)] };
  ohio.input.w2s.push(second);
  const months = Array.from({ length: 12 }, (_, index) => {
    const from = `2025-${String(index + 1).padStart(2, '0')}-01`;
    const to = new Date(Date.UTC(2025, index + 1, 0)).toISOString().slice(0, 10);
    return { sourceId: `PRIVATE-SECOND-PAYROLL-${index + 1}`, sourceReference: `Fictional second employer payroll original ${index + 1}`,
      accountHolder: 'primary' as const, sourceTaxYear: 2025, employerTin: second.employer.ein, servicePeriodFrom: from, servicePeriodTo: to, paymentDate: to,
      serviceState: 'OH', wages: index === 11 ? '833.37' : '833.33', ohioWithheld: '0.00' };
  });
  const sources = ohio.facts.reciprocalWageSources as typeof ohio.facts.reciprocalWageSources & { additionalEmployers?: unknown[] };
  sources.additionalEmployers = [{ w2Index: 1, originalW2: structuredClone(second),
    employerEntityOriginal: { sourceId: 'PRIVATE-SECOND-CORPORATE-EMPLOYER-2025', sourceTaxYear: 2025, employerTin: second.employer.ein, employerName: second.employer.name,
      entityType: 'c_corporation', from: '2025-01-01', to: '2025-12-31', documentDate: '2026-01-15', notPassThroughOrPEOConfirmed: true },
    serviceOriginal: { sourceId: 'PRIVATE-SECOND-EMPLOYER-SERVICES-2025', sourceTaxYear: 2025, accountHolder: 'primary', employerTin: second.employer.ein,
      from: '2025-01-01', to: '2025-12-31', documentDate: '2026-01-15', allCompensationOrdinaryOhioEmployeeServicesConfirmed: true, totalCompensation: wages },
    payrollRows: months }];
  const owner = ohio.facts.owners[0];
  if (!owner?.amounts) throw new Error('Fictional Ohio owner allocation required');
  Object.assign(owner.amounts.wages, { federalAmount: '70000.25', nonresidentOhioAmount: '70000.25' });
  rebindReciprocalOuter(ohio);

  const pa = paResidentFromOriginals(federalOriginals(ohio.input), { remainingTax: '2149', otherState: 'ohio_reciprocal_refund' });
  const residency = pa.input.paResidencySources as { wages: Array<Record<string, unknown> & { payroll: Array<Record<string, string>> }> };
  const [firstWage] = residency.wages;
  if (!firstWage) throw new Error('Fictional PA payroll source required');
  residency.wages.push({ ...structuredClone(firstWage), originalIndex: 1, sourceReference: 'Fictional second W-2 original', original: structuredClone(second),
    payroll: [{ sourceReference: 'Fictional second annual payroll register', paidOn: '2025-12-31', serviceFrom: '2025-01-01', serviceThrough: '2025-12-31',
      grossCompensation: wages, paServicesCompensation: '0', outsidePAServicesCompensation: wages }] });
  const proof = pa.sources.otherStateTaxes.reciprocalOhioRefundSources;
  const [firstProof] = proof?.originals ?? [];
  if (!proof || !firstProof) throw new Error('Fictional reciprocal proof required');
  proof.originals.push({ ...firstProof, originalIndex: 1, sourceReference: 'Fictional second W-2 Ohio row and employer statement', originalW2: structuredClone(second), ohioWithheld: '0' });
  Object.assign(proof.ohioRefundClaim, { reciprocityWagesDeducted: '70000', refundRequested: '2001' });
  pa.facts.originalFederalSources = snapshotPAOrdinaryReturnOriginals(pa.input);
  pa.sources.originalFederalSources = snapshotPAOrdinaryReturnOriginals(pa.input);
  return { ohio, pa };
}

type Ohio2026Packet = ReturnType<typeof ohio2026PaReciprocalFixture>;
/** Add the employer's separate PA row to the one 2026 original and rebind every Ohio snapshot of it. */
export function addPennsylvaniaRowToOhio2026Reciprocal(packet: Ohio2026Packet, wages: string, withheld: string) {
  const w2 = packet.input.w2s[0];
  const reporting = w2?.stateLocalSources;
  if (!w2 || !reporting) throw new Error('Fictional 2026 W-2 state rows required');
  reporting.stateReporting = 'multiple';
  reporting.stateRows.push({ printedRow: 2, sourceReference: 'FICTIONAL-2026-PA-ROW', state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'FICTIONAL-PA-ID', wages, withheld });
  const { stateLocalSources: _sources, ...original } = w2;
  reporting.originalW2 = structuredClone(original);
  packet.sources.reciprocalWageSources.originalW2 = structuredClone(w2);
  const residency = packet.input.ohioResidency;
  if (!residency?.reciprocalWageSources) throw new Error('Fictional Ohio reciprocal residency required');
  residency.reciprocalWageSources.originalW2 = structuredClone(w2);
  rebindOhio2026Ordinary(packet);
}

/** The existing 2026 PA-employee original builder, with explicit wages. */
export function ohio2026PaReciprocalCommuter(wages: string, withholding: string): Ohio2026Packet {
  const ordinary = ohio2026OrdinaryFixture('nonresident', wages, wages);
  const w2 = ordinary.input.w2s[0];
  const owner = ordinary.input.ohioResidency?.owners[0];
  const employment = ordinary.sources.employmentOriginals[0];
  if (!w2 || !owner || !employment || !w2.stateLocalSources) throw new Error('Complete fictional source fixture required');
  const state = w2.stateLocalSources.stateRows[0];
  if (!state) throw new Error('Actual fictional OH original row required');
  w2.stateTaxWithheld = withholding;
  state.withheld = withholding;
  const { stateLocalSources: _sources, ...originalW2 } = w2;
  w2.stateLocalSources.originalW2 = structuredClone(originalW2);
  owner.periods = [{ from: '2026-01-01', to: '2026-12-31', domicileState: 'PA' }];
  employment.serviceRows = [{ sourceId: 'FICTIONAL-2026-OH-PAYROLL', sourceReference: 'FICTIONAL-2026-OH-PAYROLL-ORIGINAL',
    from: '2026-01-01', to: '2026-12-31', paymentDate: '2026-12-31', serviceState: 'OH', wages }];
  const period = { from: '2026-01-01', to: '2026-12-31', documentDate: '2026-12-31' };
  const person = ordinary.input.taxpayer.primary;
  const reciprocal: OhioReciprocalWageSources = {
    sourceTaxYear: 2026, sourceReference: 'FICTIONAL-COMPLETE-2026-PA-EMPLOYEE', sourceFactsConfirmed: true,
    allIncomeOriginalsIncludedConfirmed: true, noOtherIncomeOrAdjustmentsConfirmed: true, noSpecialCompensationConfirmed: true,
    accountHolder: 'primary', originalTaxpayer: { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn },
    w2Index: 0, originalW2: structuredClone(w2),
    domicileOriginal: { sourceId: 'FICTIONAL-PA-DOMICILE', sourceTaxYear: 2026, accountHolder: 'primary',
      name: `${person.firstName} ${person.lastName}`, ssn: person.ssn, ...period, domicileState: 'PA', completeYearDomicileConfirmed: true },
    employerEntityOriginal: { sourceId: 'FICTIONAL-EMPLOYER-ENTITY', sourceTaxYear: 2026, employerTin: w2.employer.ein,
      employerName: w2.employer.name, entityType: 'c_corporation', ...period, notPassThroughOrPEOConfirmed: true },
    serviceOriginal: { sourceId: 'FICTIONAL-EMPLOYEE-SERVICES', sourceTaxYear: 2026, accountHolder: 'primary',
      employerTin: w2.employer.ein, ...period, allCompensationOrdinaryOhioEmployeeServicesConfirmed: true, totalCompensation: wages },
    payrollRows: [{ sourceId: 'FICTIONAL-RECIPROCAL-PAYROLL', sourceReference: 'FICTIONAL-RECIPROCAL-PAYROLL-ORIGINAL',
      accountHolder: 'primary', sourceTaxYear: 2026, employerTin: w2.employer.ein,
      servicePeriodFrom: '2026-01-01', servicePeriodTo: '2026-12-31', paymentDate: '2026-12-31', serviceState: 'OH', wages, ohioWithheld: withholding }],
  };
  if (!ordinary.input.ohioResidency) throw new Error('Actual fictional residency required');
  ordinary.input.ohioResidency.reciprocalWageSources = structuredClone(reciprocal);
  rebindOhio2026Ordinary(ordinary);
  return { input: ordinary.input, sources: { ...ordinary.sources,
    methodId: 'oh-2026-pa-reciprocal-employee-draft-v1' as const, reciprocalWageSources: reciprocal } };
}

/** Scenario 2, provisional 2026: full-year Ohio resident, 75000 for PA services, OH row 75000/1700 and, in error, PA row 75000/2303. */
export function ohioResidentPennsylvaniaCommuter2026(paWithheld = '2303', wages = '75000', ohioWithheld = '1700') {
  const packet = ohio2026OrdinaryFixture('full_year_resident', wages);
  const w2 = packet.input.w2s[0];
  const reporting = w2?.stateLocalSources;
  const employment = packet.sources.employmentOriginals[0];
  if (!w2 || !reporting || !employment) throw new Error('Fictional 2026 Ohio originals required');
  w2.stateTaxWithheld = ohioWithheld;
  reporting.stateRows[0].withheld = ohioWithheld;
  if (paWithheld !== '0') {
    reporting.stateReporting = 'multiple';
    reporting.stateRows.push({ printedRow: 2, sourceReference: 'FICTIONAL-2026-PA-ROW', state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'FICTIONAL-PA-ID', wages, withheld: paWithheld });
  }
  const { stateLocalSources: _rows, ...original } = w2;
  reporting.originalW2 = structuredClone(original);
  employment.serviceRows = [{ sourceId: 'FICTIONAL-2026-PA-SERVICE-PAYROLL', sourceReference: 'FICTIONAL-2026-PA-SERVICE-PAYROLL-ORIGINAL',
    from: '2026-01-01', to: '2026-12-31', paymentDate: '2026-12-31', serviceState: 'PA', wages }];
  const person = packet.input.taxpayer.primary;
  const sources = paWithheld === '0' ? packet.sources : { ...packet.sources, methodId: 'oh-2026-pa-withholding-refund-resident-draft-v1' as const,
    paRefundOriginals: [{ w2Index: 0, sourceReference: 'FICTIONAL-PA-ROW-AND-EMPLOYER-STATEMENT', paWithheld, employeeCompensationOnlyConfirmed: true as const,
      paServicesWhileOhioResidentConfirmed: true as const }],
    paRefundClaim: { sourceTaxYear: 2026, sourceReference: 'FICTIONAL-PA-40-NONRESIDENT-REFUND', form: 'PA-40' as const, residency: 'nonresident' as const,
      status: 'will_file' as const, filedOn: '', owner: { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn },
      reciprocalResidenceStatementSourceReference: 'FICTIONAL-OHIO-RESIDENCE-STATEMENT', w2CopySourceReference: 'FICTIONAL-W2-COPY',
      ohioResidentReturnCopySourceReference: 'FICTIONAL-OHIO-IT1040-COPY', refundRequested: new Decimal(paWithheld).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed() } };
  const result = { input: packet.input, sources };
  rebindOhio2026Ordinary(result as typeof packet);
  return result;
}

/** Full-year Ohio resident whose W-2 services were all in PA: PA-40 nonresident built around existing federal originals.
 * With a positive PA row this is the reciprocal refund claim (line 1a zero, line 13 PA withholding). */
export function paOhioResidentFromOriginals(originals: TaxYearInput, ohioTaxPaid = '0') {
  const input = structuredClone(originals) as TaxYearInput & Record<string, unknown>;
  const year = input.taxpayer.taxYear, t = input.taxpayer.primary;
  const owner = { firstName: t.firstName, lastName: t.lastName, ssn: t.ssn };
  const w2 = input.w2s[0] as W2;
  const paRows = w2.stateLocalSources?.stateRows.filter(row => row.state === 'PA') ?? [];
  const paWithheld = paRows.reduce((sum, row) => sum.plus(row.withheld), new Decimal(0));
  const ohioWithheld = (w2.stateLocalSources?.stateRows ?? []).filter(row => row.state === 'OH').reduce((sum, row) => sum.plus(row.withheld), new Decimal(0));
  const payroll = { sourceReference: 'Fictional annual payroll register', paidOn: `${year}-12-31`, serviceFrom: `${year}-01-01`, serviceThrough: `${year}-12-31`,
    grossCompensation: w2.wages, paServicesCompensation: w2.wages, outsidePAServicesCompensation: '0' };
  input.paResidencySources = {
    sourceTaxYear: year, sourceReference: 'Fictional Ohio domicile and PA work originals', sourceFactsConfirmed: true,
    owner: { accountHolder: 'primary', originalTaxpayer: owner },
    residency: { status: 'nonresident', sourceReference: 'Fictional full-year Ohio domicile records', factsConfirmed: true,
      domicilePeriods: [{ from: `${year}-01-01`, through: `${year}-12-31`, state: 'OH', daysInPA: 240 }],
      paPermanentAbodePeriods: [], outsidePAPermanentAbodePeriods: [{ from: `${year}-01-01`, through: `${year}-12-31` }],
      moveAbandonmentNewDomicileAndPresenceConfirmed: false, dec31PrincipalResidenceState: 'OH', schoolDistrictCode: '99999', schoolDistrictName: 'Non-Pennsylvania' },
    wages: [{ originalIndex: 0, sourceTaxYear: year, sourceReference: 'Fictional W-2 original', sourceFactsConfirmed: true, original: structuredClone(w2),
      ordinaryCashCompensationOnlyConfirmed: true, noPAFederalCompensationDifferencesConfirmed: true, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
      payroll: [payroll] }],
    interest: [], otherPAIncomeClassesConfirmedNone: true, otherPAAdjustmentsConfirmedNone: true,
  };
  const stateRows = w2.stateLocalSources?.stateRows.length ?? 1;
  input.paReciprocitySources = {
    sourceTaxYear: year, sourceReference: 'Fictional reciprocal legal originals', sourceFactsConfirmed: true,
    owner: { accountHolder: 'primary', originalTaxpayer: owner },
    originals: [{ originalIndex: 0, sourceTaxYear: year, sourceReference: 'Fictional W-2 reciprocal copy', sourceFactsConfirmed: true,
      originalW2: structuredClone(w2), zeroOrOneStateRowOnActualOriginalConfirmed: stateRows <= 1,
      paWithholdingStatus: paRows.length ? 'reported_PA_box17' : 'no_PA_row_on_original', actualPAWithheld: paWithheld.toFixed(), noAdditionalPAStateRowOnOriginalConfirmed: true,
      refundRequested: paWithheld.gt(0), refundSupportFactsConfirmed: true, w2CopySourceReference: 'Fictional retained W-2 copy',
      residentStateReturn: { sourceTaxYear: year, state: 'OH', ownerOriginal: structuredClone(owner), sourceReference: 'Fictional Ohio IT 1040 copy', filedConfirmed: true },
      residencyStatementSourceReference: 'Fictional statement of Ohio residence' }],
    segments: [{ originalIndex: 0, payrollIndex: 0, sourceReference: 'Fictional employee classification and period', sourceFactsConfirmed: true,
      actualPayroll: structuredClone(payroll), reciprocalState: 'OH', employeeCompensationOnlyConfirmed: true, compensationLegallySubjectToEmployerWithholdingConfirmed: true,
      earnedWhileReciprocalResidentConfirmed: true, noPAResidentEarnedDeferredCompensationConfirmed: true,
      employerIsPASCorporation: false, shareholderEmployee: false, actualOwnershipPercent: '' }],
  };
  const asOfDate = `${year + 1}-03-01`;
  const refund = paWithheld.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed();
  const facts = PAOrdinaryReturnFactsSchema.parse({ sourceTaxYear: year, sourceReference: 'Fictional complete PA return facts', sourceFactsConfirmed: true,
    originalFederalSources: snapshotPAOrdinaryReturnOriginals(input), owner: { accountHolder: 'primary', originalTaxpayer: owner },
    filing: { choice: 'S', maritalStatus: 'unmarried', aliveEntireYear: true, finalReturnReason: '', noPATaxableIncomeNextYearConfirmed: false, claimedAsDependentOnAnotherReturn: false, dependentChildren: [], sourceReference: 'Fictional marital and dependency records', factsConfirmed: true },
    payments: { allPaymentsIncludedConfirmed: true, rows: [], priorReturn: { status: 'no_return', sourceReference: 'Fictional prior return search' }, priorCredit: { status: 'none', sourceReference: 'Fictional no prior credit' } },
    timing: { kind: 'expected', date: `${year + 1}-04-15`, asOfDate, filingExtension: 'none', paymentExtension: 'none', returnKind: 'original',
      remainingTaxPayment: { status: 'no_remaining_tax', sourceReference: 'Fictional reciprocal exclusion leaves no PA tax' } },
    useTax: { status: 'none', sourceReference: 'Fictional no taxable purchases' }, sp: { categories: sp, allWorldwideSourcesCompleteConfirmed: true },
    disposition: paWithheld.gt(0) ? { kind: 'allocation', sourceReference: 'Fictional full refund request', refundRequested: refund, nextYearCreditRequested: '0', donations: [] }
      : { kind: 'no_overpayment', sourceReference: 'Fictional no overpayment', refundRequested: '0', nextYearCreditRequested: '0', donations: [] } });
  const sources = {
    sourceTaxYear: year, sourceReference: 'Fictional complete current eligibility records', sourceFactsConfirmed: true,
    originalFederalSources: snapshotPAOrdinaryReturnOriginals(input), owner,
    // A full-year nonresident's own Ohio account is complete history, never a PA credit (PA lane nonresident home-state method).
    otherStateTaxes: { status: ohioWithheld.gt(0) || ohioTaxPaid !== '0' ? 'actual_payments' : 'none_paid', sourceReference: 'Fictional complete other-state account records', allJurisdictionsAndPaymentsReviewedConfirmed: true,
      jurisdictions: [{ state: 'OH', sourceReference: 'Fictional Ohio resident account', sourceTaxYear: year, accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn,
        completeThroughDate: asOfDate, taxPaid: ohioTaxPaid, incomeTaxWithheld: ohioWithheld.toFixed() }] },
    restrictedCredits: { status: 'none_available', sourceReference: 'Fictional award records', allAwardsTransfersCarryforwardsReviewedConfirmed: true, originalAwards: [], originalTransfers: [], originalCarryforwards: [] },
    care: { status: 'no_qualifying_expenses', sourceReference: 'Fictional care records', allCarePaymentSourcesReviewedConfirmed: true, allEmployerBenefitsIncludedConfirmed: true, originalCarePayments: [] },
    nrk1: { status: 'none_received', sourceReference: 'Fictional statement records', allReceivedStatementsReviewedConfirmed: true, originalStatements: [] },
    local: { status: 'separate_return_required', sourceReference: 'Fictional local records', allResidentAndWorkJurisdictionsReviewedConfirmed: true, jurisdictions: [{ name: 'Fictional PA work municipality', sourceReference: 'Fictional local obligation record', returnRequired: true }] },
    lateFilingRelief: { status: 'no_actual_relief_records', sourceReference: 'Fictional correspondence records', allActualReliefSourcesReviewedConfirmed: true, originalAgencyRelief: [] },
  };
  return { input, facts, sources };
}

/** Scenario 2, 2025 control: full-year Ohio resident, 35000 for PA services, OH row 35000/600 and, in error, PA row 35000/1074.50. */
export function ohioResidentPennsylvaniaCommuter2025(paWithheld = '1074.50') {
  const ohio = ohioOrdinaryResidentOneW2Fixture();
  const w2 = ohio.w2s[0];
  const reporting = w2?.stateLocalSources;
  if (!w2 || !reporting) throw new Error('Fictional 2025 Ohio originals required');
  if (paWithheld !== '0') {
    reporting.stateReporting = 'multiple';
    reporting.stateRows.push({ printedRow: 2, sourceReference: 'FICTIONAL-PA-ROW', state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'FICTIONAL-PA-ID', wages: '35000', withheld: paWithheld });
  }
  const { ohioResidency, ohioPayments, ohioReturnHeaderSources, ...original } = ohio;
  ohioResidency.originalFederalSources = structuredClone(original);
  ohioPayments.originalFederalSources = structuredClone(original);
  Object.assign(ohioReturnHeaderSources, { originalFederalSources: structuredClone(original), originalOhioResidencySources: structuredClone(ohioResidency), originalOhioPaymentSources: structuredClone(ohioPayments) });
  const { ohioReturnHeaderSources: _header, ...withoutHeader } = ohio;
  // Ohio IT 1040 tax 522 (hand-derived in pa-oh-reciprocal-pairs.yaml#pair-2b-2025).
  const pa = paOhioResidentFromOriginals(federalOriginals(withoutHeader as TaxYearInput), '522');
  return { ohio, pa };
}

/** Mirror of the PR #14 review case, 2025 PA-40 only: a full-year Ohio resident with two PA jobs held all year. Employer A
 * is scenario 2 (35000, OH 600, PA 1074.50 in error); employer B pays 10000.00 for PA services with OH and PA rows that
 * withheld nothing. Ohio tax on 45000 is history only: exemption 2150, 342 + 2.75% x (42850 - 26050) = 804. */
export function paOhioResidentTwoPennsylvaniaEmployers2025() {
  const { ohio } = ohioResidentPennsylvaniaCommuter2025();
  const { ohioReturnHeaderSources: _header, ...withoutHeader } = structuredClone(ohio);
  const originals = federalOriginals(withoutHeader as TaxYearInput);
  const first = originals.w2s[0] as W2;
  const { stateLocalSources: firstRows, ...firstOriginal } = structuredClone(first);
  if (!firstRows) throw new Error('Fictional W-2 state rows required');
  const wages = '10000.00';
  const second: W2 = { ...firstOriginal, employer: { name: 'Fictional Second PA Worksite Corporation', ein: '90-7000613' },
    wages, socialSecurityWages: wages, socialSecurityWithheld: '620.00', medicareWages: wages, medicareWithheld: '145.00', stateWages: wages, stateTaxWithheld: '0' };
  second.stateLocalSources = { ...firstRows, sourceReference: 'FICTIONAL-SECOND-PA-WORKSITE-W2', originalW2: structuredClone(second), stateReporting: 'multiple',
    stateRows: (['OH', 'PA'] as const).map((state, index) => ({ printedRow: index + 1, sourceReference: `FICTIONAL-SECOND-${state}-ROW`, state,
      employerStateIDStatus: 'reported' as const, employerStateID: `FICTIONAL-${state}-0613`, wages, withheld: '0' })) };
  originals.w2s.push(second);
  const pa = paOhioResidentFromOriginals(originals, '804');
  const residency = pa.input.paResidencySources as { wages: Array<Record<string, unknown>> };
  const reciprocity = pa.input.paReciprocitySources as { originals: Array<Record<string, unknown>>; segments: Array<Record<string, unknown>> };
  const [firstWage] = residency.wages, [firstProof] = reciprocity.originals, [firstSegment] = reciprocity.segments;
  if (!firstWage || !firstProof || !firstSegment) throw new Error('Fictional PA reciprocal sources required');
  const payroll = { sourceReference: 'Fictional second annual payroll register', paidOn: '2025-12-31', serviceFrom: '2025-01-01', serviceThrough: '2025-12-31',
    grossCompensation: wages, paServicesCompensation: wages, outsidePAServicesCompensation: '0' };
  residency.wages.push({ ...structuredClone(firstWage), originalIndex: 1, sourceReference: 'Fictional second W-2 original', original: structuredClone(second), payroll: [payroll] });
  reciprocity.originals.push({ ...structuredClone(firstProof), originalIndex: 1, sourceReference: 'Fictional second W-2 reciprocal copy', originalW2: structuredClone(second),
    zeroOrOneStateRowOnActualOriginalConfirmed: false, paWithholdingStatus: 'reported_PA_box17', actualPAWithheld: '0', refundRequested: false,
    w2CopySourceReference: 'Fictional retained second W-2 copy' });
  reciprocity.segments.push({ ...structuredClone(firstSegment), originalIndex: 1, payrollIndex: 0, sourceReference: 'Fictional second employee classification and period',
    actualPayroll: structuredClone(payroll) });
  pa.facts.originalFederalSources = snapshotPAOrdinaryReturnOriginals(pa.input);
  pa.sources.originalFederalSources = snapshotPAOrdinaryReturnOriginals(pa.input);
  return pa;
}

/** Scenario 2, provisional 2026 pair built on ohioResidentPennsylvaniaCommuter2026. */
export function ohioResidentPennsylvaniaCommuterPair2026(paWithheld = '2303') {
  const ohio = ohioResidentPennsylvaniaCommuter2026(paWithheld);
  // Ohio draft tax 1619 (hand-derived in oh-pa-reciprocal-withholding-refund.yaml).
  const pa = paOhioResidentFromOriginals(federalOriginals(ohio.input), '1619');
  return { ohio, pa };
}

/** Scenario 5, provisional 2026: Ohio-to-PA mover on July 1 with the same employer, all services in Ohio.
 * Ohio period 40000 (Ohio withheld 800); PA period 25000 (Ohio withheld 200 in error, PA withheld 767.50).
 * Mirrors the Ohio lane's part-year reciprocal test fixture so the pair uses the same originals. */
export function ohioToPennsylvaniaMover2026(ohWages = '40000', paWages = '25000', paWithheld = '767.50') {
  const annualWages = new Decimal(ohWages).plus(paWages).toFixed();
  const p = ohio2026OrdinaryFixture('part_year_resident', annualWages, ohWages);
  p.input.taxpayer.stateResidency = 'part-year';
  const owner = p.input.ohioResidency?.owners[0];
  const w2 = p.input.w2s[0], stateLocal = w2?.stateLocalSources, ohioRow = stateLocal?.stateRows[0];
  const [reciprocalPayroll] = ohio2026PaReciprocalFixture().sources.reciprocalWageSources.payrollRows;
  if (!owner || !w2 || !stateLocal || !ohioRow || !reciprocalPayroll) throw new Error('Fictional 2026 mover originals required');
  (['OH', 'PA'] as const).forEach((state, index) => { const period = owner.periods[index]; if (period) period.domicileState = state; });
  w2.stateWages = ohWages; stateLocal.originalW2.stateWages = ohWages; ohioRow.wages = ohWages;
  stateLocal.stateReporting = 'multiple';
  stateLocal.stateRows.push({ printedRow: 2, sourceReference: 'FICTIONAL-PA-PRINTED-ROW', state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'FICTIONAL-PA-EMPLOYER-ID', wages: paWages, withheld: paWithheld });
  const { domicileOriginal, ...reciprocal } = ohio2026PaReciprocalFixture().sources.reciprocalWageSources;
  const { completeYearDomicileConfirmed: _yearOnly, ...periodOriginal } = domicileOriginal;
  const payroll = p.sources.employmentOriginals[0]?.serviceRows ?? [];
  const partYearReciprocalWageSources = {
    ...reciprocal, originalW2: structuredClone(w2),
    serviceOriginal: { ...reciprocal.serviceOriginal, totalCompensation: annualWages },
    domicileOriginals: owner.periods.map((period, index) => ({ ...periodOriginal, ...period, sourceId: `FICTIONAL-DOMICILE-${index}`, completeDomicilePeriodConfirmed: true as const })),
    payrollRows: payroll.map((row, index) => {
      const isOhio = index === 0;
      row.serviceState = 'OH'; row.wages = isOhio ? ohWages : paWages;
      return { ...reciprocalPayroll, sourceId: row.sourceId, sourceReference: row.sourceReference, servicePeriodFrom: row.from, servicePeriodTo: row.to, paymentDate: row.paymentDate,
        serviceState: 'OH' as const, wages: row.wages, ohioWithheld: isOhio ? '800' : '200', pennsylvaniaWithheld: isOhio ? '0' : paWithheld };
    }),
  };
  const packet = { input: p.input, sources: { ...p.sources, methodId: 'oh-2026-pa-part-year-reciprocal-employee-draft-v1' as const, partYearReciprocalWageSources } };
  rebindOhio2026Ordinary(packet as unknown as Parameters<typeof rebindOhio2026Ordinary>[0]);
  return packet;
}

/** Scenario 5 PA side: the mover's PA-40 part-year return from the same originals as the Ohio mover draft.
 * Ohio period 1/1-6/30 (40000, nonresident of PA); PA period 7/1-12/31 (25000 for Ohio services, PA resident). */
export function paMoverFromOriginals(originals: TaxYearInput, ohioRefund: string, ohWages = '40000', paWages = '25000',
  options: { ohThrough?: string; paPeriodServices?: 'OH' | 'PA' } = {}) {
  const year = originals.taxpayer.taxYear;
  const ohThrough = options.ohThrough ?? `${year}-06-30`;
  const paFrom = new Date(Date.parse(`${ohThrough}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const paServices = options.paPeriodServices === 'PA';
  const packet = paResidentFromOriginals(originals, { remainingTax: '0', otherState: 'ohio_reciprocal_refund' });
  const residency = packet.input.paResidencySources as { residency: Record<string, unknown>; wages: Array<{ payroll: unknown[] }> };
  Object.assign(residency.residency, { status: 'part_year', domicilePeriods: [
    { from: `${year}-01-01`, through: ohThrough, state: 'OH', daysInPA: 0 }, { from: paFrom, through: `${year}-12-31`, state: 'PA', daysInPA: 150 }],
  paPermanentAbodePeriods: [{ from: paFrom, through: `${year}-12-31` }], outsidePAPermanentAbodePeriods: [{ from: `${year}-01-01`, through: ohThrough }],
  moveAbandonmentNewDomicileAndPresenceConfirmed: true });
  const [wage] = residency.wages;
  if (!wage) throw new Error('Fictional PA wage source required');
  wage.payroll = [
    { sourceReference: 'Fictional Ohio-period payroll', paidOn: ohThrough, serviceFrom: `${year}-01-01`, serviceThrough: ohThrough, grossCompensation: ohWages, paServicesCompensation: '0', outsidePAServicesCompensation: ohWages },
    { sourceReference: 'Fictional PA-period payroll', paidOn: `${year}-12-31`, serviceFrom: paFrom, serviceThrough: `${year}-12-31`, grossCompensation: paWages,
      paServicesCompensation: paServices ? paWages : '0', outsidePAServicesCompensation: paServices ? '0' : paWages }];
  const proof = packet.sources.otherStateTaxes.reciprocalOhioRefundSources;
  const [history] = packet.sources.otherStateTaxes.jurisdictions;
  if (!proof || !history) throw new Error('Fictional Ohio refund proof required');
  Object.assign(proof.ohioRefundClaim, { ohioResidency: 'part_year_resident', reciprocityWagesDeducted: new Decimal(paWages).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(), refundRequested: ohioRefund });
  history.taxPaid = new Decimal(history.incomeTaxWithheld).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).minus(ohioRefund).toFixed();
  rebindPAResident(packet);
  return packet;
}

/** Full-year Ohio resident (2025) with one Ohio-only W-2 of the given Box 1 and Ohio Box 17; services anywhere. */
export function ohioResidentWageEarner2025(wages: string, ohioWithheld: string) {
  const ohio = ohioOrdinaryResidentOneW2Fixture();
  const w2 = ohio.w2s[0], reporting = w2?.stateLocalSources, row = reporting?.stateRows[0];
  const amounts = ohio.ohioResidency.owners[0]?.amounts.wages;
  if (!w2 || !reporting || !row || !amounts) throw new Error('Fictional 2025 Ohio originals required');
  const pay = new Decimal(wages);
  Object.assign(w2, { wages, socialSecurityWages: wages, medicareWages: wages, stateWages: wages, stateTaxWithheld: ohioWithheld,
    socialSecurityWithheld: pay.times('0.062').toFixed(2), medicareWithheld: pay.times('0.0145').toFixed(2) });
  Object.assign(row, { wages, withheld: ohioWithheld });
  const { stateLocalSources: _rows, ...record } = w2;
  reporting.originalW2 = structuredClone(record);
  Object.assign(amounts, { federalAmount: wages, residentAmount: wages });
  const { ohioResidency, ohioPayments, ohioReturnHeaderSources, ...original } = ohio;
  ohioResidency.originalFederalSources = structuredClone(original);
  ohioPayments.originalFederalSources = structuredClone(original);
  Object.assign(ohioReturnHeaderSources, { originalFederalSources: structuredClone(original), originalOhioResidencySources: structuredClone(ohioResidency), originalOhioPaymentSources: structuredClone(ohioPayments) });
  return ohio;
}

/** 2025 Ohio-to-PA movers on the Ohio lane's mover-out dates: Ohio domicile 1/1-7/31 (212 days), PA 8/1-12/31.
 * One employer, Box 1 62150; Ohio-period wages 37290; PA-period wages 24860 with 763.20 PA withheld (3.07%).
 * The work location is a stated fact: either the job moves to a PA worksite with the home, or it stays in Ohio. */
const ohioToPennsylvania2025 = { status: 'part_year_resident' as const,
  periods: [{ from: '2025-01-01', to: '2025-07-31', domicileState: 'OH' }, { from: '2025-08-01', to: '2025-12-31', domicileState: 'PA' }],
  wages: '62150', residentWages: '37290', mailing: { street: '7 FICTIONAL RIVER STREET', city: 'Pittsburgh', state: 'PA', zip: '15222' } };
export const ohioToPennsylvaniaMover2025Shapes: Record<'workMovesToPA' | 'workStaysInOhio', OhioMoverShape> = {
  // Ohio row is the Ohio-period pay only; the PA-period pay is for PA services. Ohio balance due 66.
  workMovesToPA: { ...ohioToPennsylvania2025, rows: [{ state: 'OH', wages: '37290', withheld: '700' }, { state: 'PA', wages: '24860', withheld: '763.20' }],
    nonresidentOhioWages: '0', balanceDue: '66' },
  // Ohio services all year; the employer kept withholding Ohio tax after the move (1200 for the year).
  workStaysInOhio: { ...ohioToPennsylvania2025, rows: [{ state: 'OH', wages: '62150', withheld: '1200' }, { state: 'PA', wages: '24860', withheld: '763.20' }],
    nonresidentOhioWages: '24860' },
};
export function ohioToPennsylvaniaMover2025(variant: keyof typeof ohioToPennsylvaniaMover2025Shapes) {
  return ohioMoverFixture(ohioToPennsylvaniaMover2025Shapes[variant]);
}
/** The PA-40 side of the 2025 mover from the same originals. With the job in PA, the Ohio account holds the Ohio tax on
 * the Ohio period only (no reciprocal refund); with the job in Ohio, the Ohio part-year claim refunds the PA-period withholding. */
export function paOhioToPennsylvaniaMover2025(originals: TaxYearInput, variant: keyof typeof ohioToPennsylvaniaMover2025Shapes, ohio: { refund: string; taxPaid: string; withheld: string }) {
  const packet = paMoverFromOriginals(originals, ohio.refund, '37290', '24860', { ohThrough: '2025-07-31', paPeriodServices: variant === 'workMovesToPA' ? 'PA' : 'OH' });
  const other = packet.sources.otherStateTaxes as { reciprocalOhioRefundSources?: unknown; jurisdictions: Array<{ taxPaid: string; incomeTaxWithheld: string }> };
  const [history] = other.jurisdictions;
  if (!history) throw new Error('Fictional Ohio account history required');
  if (variant === 'workMovesToPA') delete other.reciprocalOhioRefundSources;
  Object.assign(history, { taxPaid: ohio.taxPaid, incomeTaxWithheld: ohio.withheld });
  rebindPAResident(packet);
  return packet;
}
