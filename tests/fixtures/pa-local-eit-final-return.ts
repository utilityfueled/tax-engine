/** Fictional Act 32 taxpayers. Spec: state/pa-local-eit-final-return.yaml.
 * Every amount is a supplied original; nothing is read back from engine output.
 */
import { TaxYearInputSchema, type TaxYearInput } from '@/models/inputs.js';
import type { PALocalEITSources } from '@/models/pa-local-eit-sources.js';
import type { W2StateLocalSources } from '@/models/w2-state-local.js';
import { simpleW2Fixture } from './simple-w2.js';

type LocalRow = { locality: string; wages: string; withheld: string; classification: PALocalEITSources['w2LocalRows'][number]['classification']; workPsdCode?: string };
type W2Spec = { employer: string; ein: string; box1: string; box16: string; box17: string; local: LocalRow[] };
type Period = { from: string; through: string; psdCode: string; municipalityName: string };

export type PALocalFixture = { input: TaxYearInput; sources: PALocalEITSources };

export function bindPALocalW2s(input: TaxYearInput) {
  for (const w2 of input.w2s) {
    const packet = w2.stateLocalSources;
    if (!packet) continue;
    const { stateLocalSources: _source, ...original } = w2;
    packet.originalW2 = structuredClone(original);
  }
}

export function paLocalFixture(year: 2025 | 2026, periods: Period[], w2s: W2Spec[]): PALocalFixture {
  const input = TaxYearInputSchema.parse(structuredClone(simpleW2Fixture));
  input.taxpayer.taxYear = year;
  const person = input.taxpayer.primary;
  Object.assign(person, { firstName: 'Riley', lastName: 'Township', ssn: '900-71-0032' });
  input.taxpayer.address = { street: '32 Fictional Act Way', city: 'Elkins Park', state: 'PA', zip: '19027' };
  const base = input.w2s[0];
  if (!base) throw new Error('Base fixture has no W-2');
  input.w2s = w2s.map(spec => {
    const local = spec.local[0];
    const w2 = { ...structuredClone(base), accountHolder: 'primary' as const, taxYear: year,
      employer: { name: spec.employer, ein: spec.ein }, wages: spec.box1, federalWithheld: '6000',
      socialSecurityWages: spec.box16, socialSecurityWithheld: '0', medicareWages: spec.box16, medicareWithheld: '0',
      state: 'PA', stateWages: spec.box16, stateTaxWithheld: spec.box17,
      localWages: local?.wages ?? '0', localTaxWithheld: local?.withheld ?? '0', localityName: local?.locality ?? '' };
    delete (w2 as { locality?: unknown }).locality;
    const packet: W2StateLocalSources = {
      sourceTaxYear: year, sourceReference: `PRIVATE-${spec.ein}-ALL-PAGES`, sourceFactsConfirmed: true,
      owner: { accountHolder: 'primary', originalTaxpayer: { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn } },
      originalW2: {}, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
      singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
      stateReporting: 'single', localReporting: spec.local.length === 0 ? 'none' : spec.local.length === 1 ? 'single' : 'multiple',
      legacyScalarProjection: 'first_entered_rows',
      stateRows: [{ printedRow: 1, sourceReference: `PRIVATE-${spec.ein}-PA-ROW`, state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'PRIVATE-PA-ACCOUNT', wages: spec.box16, withheld: spec.box17 }],
      localRows: spec.local.map((row, index) => ({ printedRow: index + 1, sourceReference: `PRIVATE-${spec.ein}-LOCAL-${index + 1}`, localityNameStatus: 'reported' as const, localityName: row.locality, wages: row.wages, withheld: row.withheld })),
    };
    return { ...w2, stateLocalSources: packet };
  });
  bindPALocalW2s(input);
  const sources: PALocalEITSources = {
    taxYear: year, sourceReference: 'PRIVATE-COMPLETE-LOCAL-RECORDS', sourceFactsConfirmed: true,
    owner: { accountHolder: 'primary', originalTaxpayer: { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn } },
    residence: { sourceReference: 'PRIVATE-RESIDENCE-CALENDAR', periods: periods.map(p => ({ ...p, addressSourceReference: `PRIVATE-ADDRESS-${p.psdCode}`, registerLookupConfirmed: true as const })) },
    income: { sourceReference: 'PRIVATE-INCOME-SCOPE', ordinaryW2CompensationOnlyConfirmed: true, noUnreimbursedEmployeeExpensesConfirmed: true,
      noOtherEarnedIncomeConfirmed: true, noNetProfitsOrLossesConfirmed: true, noOutOfStateOrAct172CreditConfirmed: true },
    w2LocalRows: w2s.flatMap((spec, w2Index) => spec.local.map((row, index) => ({ w2Index, printedRow: index + 1, sourceReference: `PRIVATE-CLASSIFY-${w2Index}-${index + 1}`,
      classification: row.classification, ...(row.workPsdCode ? { workPsdCode: row.workPsdCode } : {}) }))),
    payments: { sourceReference: 'PRIVATE-COLLECTOR-ACCOUNT', allPaymentsIncludedConfirmed: true, estimatedPayments: [], priorYearCredits: [] },
    overpaymentDisposition: 'refund',
    timing: { kind: 'expected', date: `${year + 1}-04-15`, returnKind: 'original' },
  };
  return { input, sources };
}

const fullYear = (year: number, psdCode: string, municipalityName: string): Period[] => [{ from: `${year}-01-01`, through: `${year}-12-31`, psdCode, municipalityName }];
const employer = (local: LocalRow[], box16 = '60000', box1 = box16): W2Spec => ({ employer: 'FICTIONAL ACT 32 EMPLOYER', ein: '91-0000032', box1, box16, box17: '1842', local });

/** Scenario 1: Cheltenham resident, Abington work location, Box 19 950. */
export const cheltenhamFullYear = (year: 2025 | 2026 = 2025) => paLocalFixture(year, fullYear(year, '460301', 'CHELTENHAM TWP'),
  [employer([{ locality: '460101', wages: '60000', withheld: '950.00', classification: 'act32_eit', workPsdCode: '460101' }])]);
/** Scenario 3a: Lower Merion (no EIT) resident working in Harrisburg. */
export const lowerMerionHarrisburg = () => paLocalFixture(2025, fullYear(2025, '460701', 'LOWER MERION TWP'),
  [employer([{ locality: 'HARRISBURG CITY 220401', wages: '60000', withheld: '600.00', classification: 'act32_eit', workPsdCode: '220401' }])]);
/** Scenario 2: Abington Jan-Jun, Cheltenham Jul-Dec. */
export const abingtonToCheltenham = () => paLocalFixture(2025, [
  { from: '2025-01-01', through: '2025-06-30', psdCode: '460101', municipalityName: 'ABINGTON TWP' },
  { from: '2025-07-01', through: '2025-12-31', psdCode: '460301', municipalityName: 'CHELTENHAM TWP' },
], [employer([{ locality: '460101', wages: '60000', withheld: '750.00', classification: 'act32_eit', workPsdCode: '460101' }])]);
/** Scenario 3b: Cheltenham resident working in Philadelphia. */
export const cheltenhamPhiladelphia = () => paLocalFixture(2025, fullYear(2025, '460301', 'CHELTENHAM TWP'),
  [employer([{ locality: 'PHILADELPHIA', wages: '60000', withheld: '2061.00', classification: 'philadelphia_wage_tax' }])]);
/** Scenario 4: Harrisburg resident, two employers, Box 16 differs from Box 18, LST row. */
export const harrisburgTwoEmployers = () => paLocalFixture(2025, fullYear(2025, '220401', 'HARRISBURG CITY'), [
  { employer: 'FICTIONAL CAPITAL EMPLOYER', ein: '91-0000401', box1: '38000', box16: '40000', box17: '1228', local: [
    { locality: '220401', wages: '40000', withheld: '800.00', classification: 'act32_eit', workPsdCode: '220401' }] },
  { employer: 'FICTIONAL PAXTON EMPLOYER', ein: '91-0000102', box1: '20000', box16: '20000', box17: '614', local: [
    { locality: '220102', wages: '19500', withheld: '390.00', classification: 'act32_eit', workPsdCode: '220102' },
    { locality: 'LOWER PAXTON LST', wages: '20000', withheld: '52.00', classification: 'local_services_tax' }] },
]);
/** 2026: Upper Darby adopted a 1% EIT effective January 1, 2026. */
export const upperDarby2026 = () => paLocalFixture(2026, fullYear(2026, '231303', 'UPPER DARBY TWP'),
  [employer([{ locality: '231303', wages: '60000', withheld: '600.00', classification: 'act32_eit', workPsdCode: '231303' }])]);

/** Spec #married-columns: Cheltenham couple; taxpayer Box 16 60,000 / Box 19 950, spouse Box 16 40,000 / Box 19 spouseWithheld. */
export function cheltenhamCouple(spouseWithheld = '500.00') {
  const f = cheltenhamFullYear(), base = f.input.w2s[0], packet = base?.stateLocalSources;
  if (!base || !packet) throw new Error('Fictional primary W-2 required');
  f.input.taxpayer.filingStatus = 'married_filing_jointly';
  f.input.taxpayer.spouse = { firstName: 'Jordan', lastName: 'Township', ssn: '900-71-0033', dateOfBirth: '1988-05-05' };
  const spouseW2 = { ...structuredClone(base), accountHolder: 'spouse' as const, employer: { name: 'FICTIONAL SPOUSE EMPLOYER', ein: '91-0000033' },
    wages: '40000', socialSecurityWages: '40000', medicareWages: '40000', stateWages: '40000', stateTaxWithheld: '1228', localWages: '40000', localTaxWithheld: spouseWithheld, localityName: '460301' };
  spouseW2.stateLocalSources = { ...structuredClone(packet), sourceReference: 'PRIVATE-SPOUSE-W2-ALL-PAGES',
    owner: { accountHolder: 'spouse', originalTaxpayer: { firstName: 'Jordan', lastName: 'Township', ssn: '900-71-0033' } },
    stateRows: [{ printedRow: 1, sourceReference: 'PRIVATE-SPOUSE-PA-ROW', state: 'PA', employerStateIDStatus: 'reported', employerStateID: 'PRIVATE-PA-ACCOUNT-2', wages: '40000', withheld: '1228' }],
    localRows: [{ printedRow: 1, sourceReference: 'PRIVATE-SPOUSE-LOCAL-ROW', localityNameStatus: 'reported', localityName: '460301', wages: '40000', withheld: spouseWithheld }] };
  f.input.w2s.push(spouseW2);
  bindPALocalW2s(f.input);
  f.sources.spouse = { originalTaxpayer: { firstName: 'Jordan', lastName: 'Township', ssn: '900-71-0033' }, sameResidenceCalendarConfirmed: true };
  f.sources.w2LocalRows.push({ w2Index: 1, printedRow: 1, sourceReference: 'PRIVATE-SPOUSE-CLASSIFY', classification: 'act32_eit', workPsdCode: '460301' });
  return f;
}
