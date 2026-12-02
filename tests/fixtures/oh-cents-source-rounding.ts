/** Independently supplied FICTIONAL cents originals for spec/state/oh-cents-source-rounding.yaml; never product defaults. */
import Decimal from 'decimal.js';
import { ohioMoverFixture, type OhioMoverShape } from './oh-mover-official-review.js';

export type Input = ReturnType<typeof ohioMoverFixture>;
const FULL_YEAR = [{ from: '2025-01-01', to: '2025-12-31', domicileState: 'OH' }];

/** Re-bind the snapshot originals after adding facts the shape builder cannot express (same rebind the builder uses). */
export function rebind(input: Input): Input {
  const { ohioResidency: _r, ohioPayments: _p, ...original } = input;
  input.ohioResidency.originalFederalSources = structuredClone(original);
  input.ohioPayments.originalFederalSources = structuredClone(original);
  return input;
}

export const centsResident: OhioMoverShape = {
  status: 'full_year_resident', periods: FULL_YEAR, wages: '42500.90', rows: [], residentWages: '42500.90', nonresidentOhioWages: '0', balanceDue: '79',
  mailing: { street: '825 FICTIONAL ACTUAL RESIDENCE LANE', city: 'Columbus', state: 'OH', zip: '43215' },
  interest: { amount: '215.45', residentAmount: '215.45' },
  statements: [
    { employer: 'FICTIONAL FIRST CENTS EMPLOYER', ein: '90-7000812', wages: '30100.60', federalWithheld: '2000.00', rows: [{ state: 'OH', wages: '30100.60', withheld: '450.50' }] },
    { employer: 'FICTIONAL SECOND CENTS EMPLOYER', ein: '90-7000813', wages: '12400.30', federalWithheld: '800.00', rows: [{ state: 'OH', wages: '12400.30', withheld: '210.50' }] },
  ],
};

export const centsMover: OhioMoverShape = {
  status: 'part_year_resident',
  periods: [{ from: '2025-01-01', to: '2025-06-30', domicileState: 'VA' }, { from: '2025-07-01', to: '2025-12-31', domicileState: 'OH' }],
  wages: '61000.75', rows: [], residentWages: '36600.35', nonresidentOhioWages: '0',
  mailing: { street: '825 FICTIONAL ACTUAL RESIDENCE LANE', city: 'Columbus', state: 'OH', zip: '43215' },
  interest: { amount: '400.30', residentAmount: '200.15' },
  statements: [
    { employer: 'FICTIONAL VIRGINIA EMPLOYER', ein: '90-7000614', wages: '24400.40', federalWithheld: '2000.00', rows: [{ state: 'VA', wages: '24400.40', withheld: '900.25' }] },
    { employer: 'FICTIONAL COLUMBUS EMPLOYER', ein: '90-7000615', wages: '36600.35', federalWithheld: '3000.00', rows: [{ state: 'OH', wages: '36600.35', withheld: '800.50' }] },
  ],
};

/** Reviewer TP5: CASEY and DREW WHITFIELD, MFJ, two dependents, full-year Columbus residents (fictional). */
export function reviewerTp5(primaryWages: string, spouseWages: string, primaryOhio: string, spouseOhio: string, primaryFederal: string, spouseFederal: string, balanceDue: string): Input {
  const total = new Decimal(primaryWages).plus(spouseWages).toFixed(2);
  const input = ohioMoverFixture({ status: 'full_year_resident', periods: FULL_YEAR, wages: total, rows: [], residentWages: total, nonresidentOhioWages: '0', balanceDue,
    mailing: { street: '600 EXAMPLE CT', city: 'Columbus', state: 'OH', zip: '43214' },
    statements: [
      { employer: 'FRANKLINTON ENGINEERING GROUP', ein: '31-8000008', wages: primaryWages, federalWithheld: primaryFederal, rows: [{ state: 'OH', wages: primaryWages, withheld: primaryOhio }] },
      { employer: 'CLINTONVILLE COMMUNITY CLINIC INC', ein: '31-9000009', wages: spouseWages, federalWithheld: spouseFederal, rows: [{ state: 'OH', wages: spouseWages, withheld: spouseOhio }] }] });
  input.taxpayer.filingStatus = 'married_filing_jointly';
  input.taxpayer.primary = { ...input.taxpayer.primary, dateOfBirth: '1985-04-12' };
  input.taxpayer.spouse = { firstName: 'DREW', lastName: 'WHITFIELD', ssn: '987-65-4325', dateOfBirth: '1986-10-03' };
  input.taxpayer.dependents = [
    { firstName: 'EMERY', lastName: 'WHITFIELD', ssn: '987-65-4326', relationship: 'daughter', dateOfBirth: '2015-09-03', monthsLivedWithYou: 12, qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false },
    { firstName: 'ROWAN', lastName: 'WHITFIELD', ssn: '987-65-4327', relationship: 'son', dateOfBirth: '2018-02-21', monthsLivedWithYou: 12, qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false }];
  const spouseW2 = input.w2s[1];
  const sources = spouseW2?.stateLocalSources;
  if (!spouseW2 || !sources) throw new Error('Fictional spouse W-2 original required');
  spouseW2.accountHolder = 'spouse';
  sources.owner = { accountHolder: 'spouse', originalTaxpayer: { firstName: 'DREW', lastName: 'WHITFIELD', ssn: '987-65-4325' } };
  const { stateLocalSources: _proof, ...printed } = spouseW2;
  sources.originalW2 = structuredClone(printed);
  const primary = input.ohioResidency.owners[0];
  if (!primary) throw new Error('Fictional primary owner required');
  Object.assign(primary.amounts.wages, { federalAmount: primaryWages, residentAmount: primaryWages });
  const spouse = structuredClone(primary);
  spouse.accountHolder = 'spouse';
  Object.assign(spouse.amounts.wages, { federalAmount: spouseWages, residentAmount: spouseWages });
  input.ohioResidency.owners.push(spouse);
  return rebind(input);
}
