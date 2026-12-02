/**
 * Fictional taxpayers from the independent PA-40 reviewer derivation (2025 final, 2026 provisional).
 * Every amount is the reviewer's stated source-document amount; names, SSNs and EINs are fictional
 * placeholders. Never production defaults.
 */
import Decimal from 'decimal.js';
import {Form1099NecSchema,Form1099RSchema,FormSSA1099Schema,ScheduleCInputSchema,type TaxYearInput} from '@/models/inputs.js';
import {PARetirementSourcesSchema} from '@/models/pa-retirement-sources.js';
import {PAMarriedOrdinarySourcesSchema} from '@/models/pa-married-ordinary-sources.js';
import {fictionalEmptyEicHistory} from './eic-disallowance.js';
import {businessExpenseCategories,fictionalBusinessSources} from './pa-ordinary-business-sources.js';
import {paMarriedOrdinaryFixture,marriedOriginals} from './pa-married-ordinary-return.js';
import {rebindPAMover} from './pa-ordinary-movers-nonresidents.js';
import {paOrdinaryReturnFixture} from './pa-ordinary-return.js';

export type ReviewerYear = 2025 | 2026;
type Fixture = ReturnType<typeof paOrdinaryReturnFixture>;
interface Person {firstName: string; lastName: string; ssn: string; dateOfBirth: string; occupation: string}
interface Address {street: string; city: string; state: string; zip: string}
interface Payroll {paidOn: string; serviceFrom: string; serviceThrough: string; pa: string; outside: string}
export interface ReviewerW2 {
  employer: string; ein: string; box1: string; codeD: string; box16State: string; box16: string; box17: string;
  /** Gross pay for the period before elective deferrals, so Box 1 plus Box 12 code D. */
  payroll: Payroll[];
  /** Optional second printed state row, Boxes 15-17. */
  secondStateRow?: {state: string; wages: string; withheld: string};
}
export interface ReviewerSingle {
  person: Person; address: Address; status: 'resident' | 'part_year' | 'nonresident';
  domicilePeriods: Array<{from: string; through: string; state: string; daysInPA: number}>;
  paAbodes: Array<{from: string; through: string}>; outsideAbodes: Array<{from: string; through: string}>;
  dec31: string; schoolCode: string; schoolName: string; otherState: string;
  w2s: ReviewerW2[];
  bankInterest?: {payer: string; box1: string; box3?: string};
}

const md = (y: number, monthDay: string) => `${y}-${monthDay}`;
const cents = (value: string, rate: string) => new Decimal(value).times(rate).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);

/** Replace the base fixture's single owner identity everywhere the strict packets bind it. */
function bindOwner(f: Fixture, person: Person, address: Address) {
  const {input} = f;
  Object.assign(input.taxpayer.primary, {firstName: person.firstName, lastName: person.lastName, ssn: person.ssn, dateOfBirth: person.dateOfBirth, occupation: person.occupation});
  input.taxpayer.address = {...address};
  const owner = {firstName: person.firstName, lastName: person.lastName, ssn: person.ssn};
  input.paResidencySources.owner.originalTaxpayer = {...owner};
  f.facts.owner.originalTaxpayer = {...owner};
  f.sources.owner = {...owner};
  for (const row of f.sources.otherStateTaxes.jurisdictions) Object.assign(row, {accountName: `${person.firstName} ${person.lastName}`, accountSsn: person.ssn});
  if (input.eic?.disallowanceSources) input.eic.disallowanceSources = fictionalEmptyEicHistory(input.taxpayer);
}

/** Set the preparation date and every completeness date that must equal it. */
export function setAsOf(f: Fixture, asOf: string) {
  f.facts.timing.asOfDate = asOf;
  for (const row of f.sources.otherStateTaxes.jurisdictions) row.completeThroughDate = asOf;
}

/** The reviewer's line 28 balance, paid with the timely original return. */
export function withExpectedBalancePayment(f: Fixture, amount: string) {
  const y = f.input.taxpayer.taxYear;
  f.facts.timing.remainingTaxPayment = {status: 'expected_payment', date: `${y + 1}-04-15`, amountAppliedToTax: amount, sourceReference: 'Fictional planned April 15 balance payment'};
  return f;
}

/** The reviewer's line 30 refund election. */
export function withRefundElection(f: Fixture, refund: string) {
  f.facts.disposition = {kind: 'allocation', sourceReference: 'Fictional full refund election', refundRequested: refund, nextYearCreditRequested: '0', donations: []};
  return f;
}

/** A nonresident commuter's complete home-state account whose only payment is the W-2 withholding. */
export function withHomeStateAccount(f: Fixture, taxPaid: string, withheld: string) {
  f.sources.otherStateTaxes.status = 'actual_payments';
  Object.assign(f.sources.otherStateTaxes.jurisdictions[0], {taxPaid, incomeTaxWithheld: withheld});
  return f;
}

export function reviewerSingleFixture(spec: ReviewerSingle, year: ReviewerYear) {
  const f = paOrdinaryReturnFixture(spec.status, year);
  const {input} = f;
  const residency = input.paResidencySources;
  bindOwner(f, spec.person, spec.address);
  Object.assign(residency.residency, {
    domicilePeriods: spec.domicilePeriods, paPermanentAbodePeriods: spec.paAbodes, outsidePAPermanentAbodePeriods: spec.outsideAbodes,
    moveAbandonmentNewDomicileAndPresenceConfirmed: spec.status === 'part_year', dec31PrincipalResidenceState: spec.dec31,
    schoolDistrictCode: spec.schoolCode, schoolDistrictName: spec.schoolName,
  });
  const template = structuredClone(input.w2s[0]);
  const rowTemplate = structuredClone(residency.wages[0]);
  input.w2s = spec.w2s.map(w => {
    const box35 = new Decimal(w.box1).plus(w.codeD).toFixed(2);
    const original = {
      ...structuredClone(template), taxYear: year, employer: {name: w.employer, ein: w.ein},
      wages: w.box1, federalWithheld: '0', socialSecurityWages: box35, socialSecurityWithheld: cents(box35, '0.062'),
      medicareWages: box35, medicareWithheld: cents(box35, '0.0145'), state: w.box16State, stateWages: w.box16, stateTaxWithheld: w.box17,
      ...(new Decimal(w.codeD).isZero() ? {} : {box12CodeD: w.codeD}),
    };
    delete original.stateLocalSources;
    return original;
  });
  residency.wages = spec.w2s.map((w, originalIndex) => ({
    ...structuredClone(rowTemplate), originalIndex, sourceReference: `Fictional ${w.employer} original W-2`,
    original: structuredClone(input.w2s[originalIndex]),
    payroll: w.payroll.map((p, i) => ({sourceReference: `Fictional ${w.employer} payroll register ${i + 1}`, paidOn: p.paidOn, serviceFrom: p.serviceFrom, serviceThrough: p.serviceThrough,
      grossCompensation: new Decimal(p.pa).plus(p.outside).toFixed(2), paServicesCompensation: p.pa, outsidePAServicesCompensation: p.outside})),
  }));
  if (spec.bankInterest) {
    const bank = {...structuredClone(input.form1099Int[0] ?? {}), taxYear: year, payer: spec.bankInterest.payer, payerTin: '25-0000112', accountReference: 'fictional-reviewer-savings',
      accountHolder: 'primary' as const, interestIncome: spec.bankInterest.box1, earlyWithdrawalPenalty: '0', usSavingsBondInterest: spec.bankInterest.box3 ?? '0',
      federalWithheld: '0', foreignTaxPaid: '0', taxExemptInterest: '0', privateActivityBondInterest: '0', paDirectObligationInterest: '0', state: 'PA', stateWithheld: '0'};
    input.form1099Int = [bank];
    residency.interest = [{...structuredClone(residency.interest[0]), originalIndex: 0, sourceTaxYear: year, original: structuredClone(bank),
      credits: [{creditedOn: md(year, '12-31'), amount: new Decimal(spec.bankInterest.box1).toFixed(2), sourceReference: 'Fictional year-end savings credit'}]}];
  } else {
    input.form1099Int = [];
    residency.interest = [];
  }
  f.sources.otherStateTaxes.jurisdictions[0].state = spec.otherState;
  for (const [index, w] of spec.w2s.entries()) {
    if (!w.secondStateRow) continue;
    const original = input.w2s[index], t = input.taxpayer.primary;
    original.stateLocalSources = {
      sourceTaxYear: year, sourceReference: `Fictional confirmed Boxes 15-17 of the ${w.employer} W-2`, sourceFactsConfirmed: true,
      owner: {accountHolder: 'primary', originalTaxpayer: {firstName: t.firstName, lastName: t.lastName, ssn: t.ssn}},
      originalW2: structuredClone(original), currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
      singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
      stateReporting: 'multiple', localReporting: 'none', legacyScalarProjection: 'first_entered_rows', localRows: [],
      stateRows: [
        {printedRow: 1, sourceReference: 'Fictional PA row', state: w.box16State, employerStateIDStatus: 'reported', employerStateID: '000000001', wages: w.box16, withheld: w.box17},
        {printedRow: 2, sourceReference: `Fictional ${w.secondStateRow.state} row`, state: w.secondStateRow.state, employerStateIDStatus: 'reported', employerStateID: '000000002', wages: w.secondStateRow.wages, withheld: w.secondStateRow.withheld},
      ],
    } as NonNullable<TaxYearInput['w2s'][number]['stateLocalSources']>;
  }
  return rebindPAMover(f);
}

const fy = (y: number) => ({from: md(y, '01-01'), through: md(y, '12-31')});
const fullYearPayroll = (y: number, pa: string, outside = '0'): Payroll[] => [{paidOn: md(y, '12-31'), serviceFrom: md(y, '01-01'), serviceThrough: md(y, '12-31'), pa, outside}];
const residentSpec = (y: number, person: Person, address: Address, schoolCode: string, schoolName: string, w2s: ReviewerW2[]): ReviewerSingle => ({
  person, address, status: 'resident', domicilePeriods: [{...fy(y), state: 'PA', daysInPA: 350}], paAbodes: [fy(y)], outsideAbodes: [],
  dec31: 'PA', schoolCode, schoolName, otherState: 'NY', w2s,
});

/** Taxpayer 1: single, moved from New York into Erie on June 14. */
export function taxpayer1Spec(y: number): ReviewerSingle {
  return {
    person: {firstName: 'Jordan', lastName: 'Whitfield', ssn: '400-11-1001', dateOfBirth: '1990-05-01', occupation: 'Inventory Analyst'},
    address: {street: '1407 Sassafras St', city: 'Erie', state: 'PA', zip: '16501'}, status: 'part_year',
    domicilePeriods: [{from: md(y, '01-01'), through: md(y, '06-13'), state: 'NY', daysInPA: 0}, {from: md(y, '06-14'), through: md(y, '12-31'), state: 'PA', daysInPA: 201}],
    paAbodes: [{from: md(y, '06-14'), through: md(y, '12-31')}], outsideAbodes: [{from: md(y, '01-01'), through: md(y, '06-13')}],
    dec31: 'PA', schoolCode: '25260', schoolName: 'Erie City', otherState: 'NY',
    w2s: [
      {employer: 'Hudson Ledger Analytics LLC', ein: '13-0000101', box1: '41250.00', codeD: '0', box16State: 'NY', box16: '41250.00', box17: '2104.37',
        payroll: [{paidOn: md(y, '06-13'), serviceFrom: md(y, '01-02'), serviceThrough: md(y, '06-13'), pa: '0', outside: '41250.00'}]},
      {employer: 'Presque Isle Marine Supply Inc.', ein: '25-0000102', box1: '36180.25', codeD: '1800.00', box16State: 'PA', box16: '37980.25', box17: '1165.99',
        payroll: [{paidOn: md(y, '12-31'), serviceFrom: md(y, '07-07'), serviceThrough: md(y, '12-31'), pa: '37980.25', outside: '0'}]},
    ],
  };
}

/** Taxpayer 2: single, moved out of Reading to Delaware on August 16. */
export function taxpayer2Spec(y: number, codeD = '2900.00'): ReviewerSingle {
  const box1 = new Decimal('41600.10').minus(codeD).toFixed(2);
  return {
    person: {firstName: 'Priya', lastName: 'Raman', ssn: '400-11-1002', dateOfBirth: '1991-06-01', occupation: 'Medical Billing Specialist'},
    address: {street: '2207 Baynard Blvd', city: 'Wilmington', state: 'DE', zip: '19802'}, status: 'part_year',
    domicilePeriods: [{from: md(y, '01-01'), through: md(y, '08-15'), state: 'PA', daysInPA: 227}, {from: md(y, '08-16'), through: md(y, '12-31'), state: 'DE', daysInPA: 0}],
    paAbodes: [{from: md(y, '01-01'), through: md(y, '08-15')}], outsideAbodes: [{from: md(y, '08-16'), through: md(y, '12-31')}],
    dec31: 'DE', schoolCode: '99999', schoolName: 'Non-Pennsylvania', otherState: 'DE',
    w2s: [{employer: 'Schuylkill Valley Health Partners LLC', ein: '23-0000103', box1, codeD, box16State: 'PA', box16: '41600.10', box17: '1277.15',
      // The final check was paid on August 29, after the move, for PA work through August 15.
      payroll: [{paidOn: md(y, '08-29'), serviceFrom: md(y, '01-01'), serviceThrough: md(y, '08-15'), pa: '41600.10', outside: '0'}]}],
  };
}

/** Taxpayer 3: full-year New York resident working in Sayre PA all year. */
export function taxpayer3Spec(y: number, codeD = '3170.40'): ReviewerSingle {
  const box1 = new Decimal('56010.40').minus(codeD).toFixed(2);
  return {
    person: {firstName: 'Marcus', lastName: 'Oyelaran', ssn: '400-11-1003', dateOfBirth: '1985-03-01', occupation: 'Welding Supervisor'},
    address: {street: '455 Chemung St', city: 'Waverly', state: 'NY', zip: '14892'}, status: 'nonresident',
    domicilePeriods: [{...fy(y), state: 'NY', daysInPA: 240}], paAbodes: [], outsideAbodes: [fy(y)],
    dec31: 'NY', schoolCode: '99999', schoolName: 'Non-Pennsylvania', otherState: 'NY',
    w2s: [{employer: 'Valley Rail Fabrication Co.', ein: '25-0000104', box1, codeD, box16State: 'PA', box16: '56010.40', box17: '1690.00',
      payroll: [{paidOn: md(y, '12-31'), serviceFrom: md(y, '01-01'), serviceThrough: md(y, '12-31'), pa: '56010.40', outside: '0'}],
      secondStateRow: {state: 'NY', wages: '52840.00', withheld: '1980.40'}}],
  };
}

/** Taxpayer 4: full-year Scranton resident with two PA W-2s. */
export function taxpayer4Spec(y: number, codeD = '2772.92'): ReviewerSingle {
  const box1 = new Decimal('48988.50').minus(codeD).toFixed(2);
  return residentSpec(y, {firstName: 'Danielle', lastName: 'Fenstermacher', ssn: '400-11-1004', dateOfBirth: '1992-07-01', occupation: 'Logistics Coordinator'},
    {street: '1820 N Washington Ave', city: 'Scranton', state: 'PA', zip: '18509'}, '35740', 'Scranton City', [
      {employer: 'Lackawanna Regional Logistics Inc.', ein: '24-0000105', box1, codeD, box16State: 'PA', box16: '48988.50', box17: '1503.95', payroll: fullYearPayroll(y, '48988.50')},
      {employer: 'Steamtown Coffee Roasters LLC', ein: '24-0000106', box1: '8431.70', codeD: '0', box16State: 'PA', box16: '8431.70', box17: '240.00', payroll: fullYearPayroll(y, '8431.70')},
    ]);
}

/** Taxpayer 6: full-year State College resident with wages and bank interest. */
export function taxpayer6Spec(y: number, variant: '6A' | '6B' | '6C', codeD = '3336.00'): ReviewerSingle {
  const box1 = new Decimal('58936.00').minus(codeD).toFixed(2);
  const spec = residentSpec(y, {firstName: 'Ethan', lastName: 'Brubaker', ssn: '400-11-1010', dateOfBirth: '1993-08-01', occupation: 'Calibration Technician'},
    {street: '418 W Beaver Ave, Apt 5', city: 'State College', state: 'PA', zip: '16801'}, '14800', 'State College Area', [
      {employer: 'Nittany Instruments Corp.', ein: '25-0000111', box1, codeD, box16State: 'PA', box16: '58936.00', box17: '1809.34', payroll: fullYearPayroll(y, '58936.00')},
    ]);
  spec.bankInterest = variant === '6A' ? {payer: 'Keystone Community Bank', box1: '1234.56'} : {payer: 'Keystone Community Bank', box1: '3456.78'};
  return spec;
}

/** Taxpayer 6C's TreasuryDirect statement entered as its own 1099-INT with Box 3 only. */
export function withTreasuryDirectBox3(f: Fixture, box3: string) {
  const {input} = f, residency = input.paResidencySources;
  const original = {...structuredClone(input.form1099Int[0]), payer: 'TreasuryDirect', payerTin: '53-0000113', accountReference: 'fictional-treasury-bills',
    interestIncome: '0', usSavingsBondInterest: box3};
  input.form1099Int.push(original);
  // Box 3 is not Box 1 bank interest, so it has no dated Box 1 credits (PA Schedule A Line 7 takes the whole Box 3 for a resident).
  residency.interest.push({...structuredClone(residency.interest[0]), originalIndex: 1, sourceReference: 'Fictional TreasuryDirect original', original: structuredClone(original),
    credits: []});
  return rebindPAMover(f);
}

/** Taxpayer 7: Philadelphia retiree. 7A has a Code 7 pension; 7B has a Code 1 lump sum. */
export function taxpayer7Fixture(variant: '7A-i' | '7A-ii' | '7B', year: ReviewerYear, options: {socialSecurity: boolean; retirementPacket: boolean; qualification?: {planType: string; normalRetirementAge: number}} = {socialSecurity: true, retirementPacket: true}) {
  const qualification = options.qualification ?? {planType: 'employer_401a_defined_contribution', normalRetirementAge: 62};
  const f = paOrdinaryReturnFixture('resident', year);
  const {input} = f, residency = input.paResidencySources;
  const sevenB = variant === '7B';
  const person: Person = sevenB
    ? {firstName: 'Karen', lastName: 'Mostoller', ssn: '400-11-1013', dateOfBirth: '1972-02-10', occupation: 'Retired'}
    : {firstName: 'Harold', lastName: 'Lindqvist', ssn: '400-11-1012', dateOfBirth: '1958-04-22', occupation: 'Retired'};
  bindOwner(f, person, sevenB ? {street: '3315 Peach St', city: 'Erie', state: 'PA', zip: '16508'} : {street: '2417 S Bancroft St', city: 'Philadelphia', state: 'PA', zip: '19145'});
  Object.assign(residency.residency, sevenB ? {schoolDistrictCode: '25260', schoolDistrictName: 'Erie City'} : {schoolDistrictCode: '51500', schoolDistrictName: 'Philadelphia City'});
  input.w2s = [];
  residency.wages = [];
  input.form1099Int = [];
  residency.interest = [];
  const withheld = variant === '7A-ii' ? '300.00' : '0';
  const original = Form1099RSchema.parse({taxYear: year, payer: sevenB ? 'Lehigh Gear Works 401(k) Plan' : 'Allegheny Valve Works Pension Plan', payerTin: sevenB ? '23-0000115' : '25-0000114',
    accountReference: sevenB ? 'fictional-401k-lump-sum' : 'fictional-db-pension', accountHolder: 'primary' as const,
    grossDistribution: '24000.00', taxableAmount: '24000.00', federalWithheld: sevenB ? '4800.00' : '2400.00', distributionCode: sevenB ? '1' : '7', iraSepSimple: false,
    employeeContributions: '0', ...(variant === '7A-ii' ? {state: 'PA', stateWithheld: withheld, stateDistribution: '24000.00'} : {}),
  });
  input.form1099R = [structuredClone(original)];
  if (!sevenB && options.socialSecurity) input.formSSA1099 = [FormSSA1099Schema.parse({sourceTaxYear: year, accountHolder: 'primary', netBenefits: '22416.00', federalWithheld: '0'})];
  const t = input.taxpayer.primary;
  const identity = {firstName: t.firstName, lastName: t.lastName, ssn: t.ssn, dateOfBirth: t.dateOfBirth};
  if (options.retirementPacket) residency.retirementSources = PARetirementSourcesSchema.parse({
    sourceTaxYear: year, sourceReference: 'Fictional complete current employer retirement source packet', sourceFactsConfirmed: true, allOriginalRetirementStatementsIncludedConfirmed: true,
    owner: {accountHolder: 'primary', originalTaxpayer: identity},
    statements: [{sourceTaxYear: year, sourceReference: 'Fictional current original 1099-R and written plan records', sourceFactsConfirmed: true, owner: identity, originalIndex: 0, original: structuredClone(original),
      qualification: {planType: qualification.planType, planSource: {sourceReference: 'Fictional written employer plan document'},
        formerEmployer: {name: sevenB ? 'Lehigh Gear Works' : 'Allegheny Valve Works', ein: sevenB ? '23-0000116' : '25-0000117', sourceReference: 'Fictional former employment records'},
        administrator: {sourceReference: 'Fictional plan administrator records'}, normalRetirementAge: qualification.normalRetirementAge,
        actualRetirementDate: sevenB ? '2024-11-30' : '2022-06-30', distributionDate: sevenB ? md(year, '03-18') : md(year, '12-31'),
        eligiblePlanConfirmed: true, writtenPlanConfirmed: true, separationOldAgeLongServiceBenefitsConfirmed: true, recurringOrLumpSumRetirementBenefitConfirmed: true,
        recurringLifetimePaymentsAvailableConfirmed: true, noPreretirementDistributionsExceptPermittedContributionsOrDisabilityConfirmed: true,
        retirementAgeAndServiceConditionsMetConfirmed: !sevenB, allEmployeeContributionsKnownConfirmed: true,
        paEmployeeContributions: sevenB ? '14250.00' : '0', priorRecoveredContributions: '0', noRolloverOrConversionConfirmed: true,
        noAnnuityInsuranceOrInvestmentContractConfirmed: true, noDeathDisabilityOrSurvivorBenefitConfirmed: true, noESOPKSOPOrExcessContributionConfirmed: true,
        allOriginalBoxesKnownConfirmed: true, currentUncorrectedNonvoidOriginalConfirmed: true, formerEmployerDistinctFromCurrentEmploymentConfirmed: true,
        noReturnToServiceWithSponsoringEmployerConfirmed: true, noEarlyRetirementIncentiveConfirmed: true, noSelfEmploymentOrPartnerPlanConfirmed: true},
      withholding: {state: variant === '7A-ii' ? 'PA' : '', amount: withheld, actuallyWithheldConfirmed: true, notRefundedTransferredOrCreditedElsewhereConfirmed: true, sourceReference: 'Fictional payer withholding account'}}],
  });
  return rebindPAMover(f);
}

/** Taxpayer 8 expense receipts, by federal Schedule C category, as the reviewer lists them. */
export const taxpayer8Expenses: Record<string, string> = {
  advertising: '1180.00', duesAndPublications: '295.00', insurance: '612.00', legalAndProfessional: '850.00',
  officeExpense: '438.27', telephone: '504.00', meals: '640.00', otherExpenses: '1476.00',
};

/** Taxpayer 8: Philadelphia sole proprietor, all work in PA, four timely $375 estimates. */
export function taxpayer8Fixture(year: ReviewerYear, expenses: Record<string, string> = taxpayer8Expenses) {
  const f = paOrdinaryReturnFixture('resident', year);
  const {input} = f;
  bindOwner(f, {firstName: 'Naomi', lastName: 'Achterberg', ssn: '400-11-1014', dateOfBirth: '1988-09-01', occupation: 'Graphic Designer'},
    {street: '4521 Baltimore Ave, Apt 3R', city: 'Philadelphia', state: 'PA', zip: '19143'});
  Object.assign(input.paResidencySources.residency, {schoolDistrictCode: '51500', schoolDistrictName: 'Philadelphia City'});
  input.w2s = [];
  input.paResidencySources.wages = [];
  input.form1099Int = [];
  input.paResidencySources.interest = [];
  input.form1099Nec = [
    Form1099NecSchema.parse({taxYear: year, payer: 'Schuylkill Brewing Co.', payerTin: '23-0000118', accountHolder: 'primary', nonemployeeCompensation: '28750.00', federalWithheld: '0', stateWithheld: '0'}),
    Form1099NecSchema.parse({taxYear: year, payer: 'Liberty Bell Museum Store LLC', payerTin: '23-0000119', accountHolder: 'primary', nonemployeeCompensation: '19400.00', federalWithheld: '0', stateWithheld: '0'}),
  ];
  input.scheduleC = ScheduleCInputSchema.parse({accountHolder: 'primary', principalBusinessActivity: 'Graphic design services', businessCode: '541430', accountingMethod: 'cash',
    grossReceipts: '54365.50', returnsAndAllowances: '0', costOfGoodsSold: '0', otherIncome: '0',
    expenses: Object.fromEntries(businessExpenseCategories.map(key => [key, expenses[key] ?? '0'])), otherExpenseDescription: 'Software subscriptions',
    allInvestmentAtRisk: true, w2WagesPaid: '0', ubiaQualifiedProperty: '0', isSST: false, qbiMateriallyParticipated: true});
  const business = fictionalBusinessSources(input);
  business.businessIdentity = {...business.businessIdentity, name: 'Achterberg Design Studio', activity: 'Graphic design services'};
  business.allocation.locations = [{locationId: 'PA-home', sourceReference: 'Fictional apartment studio records', address: '4521 Baltimore Ave, Philadelphia PA 19143', state: 'PA', from: md(year, '01-01'), through: md(year, '12-31'), systematicRegularOperationsConfirmed: true}];
  const receipt = (receiptId: string, amount: string, originalNECIndex: number | null, monthDay: string) => ({receiptId, sourceReference: `Fictional ${receiptId} deposit`, transactionReference: `Fictional-${receiptId}`,
    receivedOn: md(year, monthDay), serviceFrom: md(year, monthDay.slice(0, 3) + '01'), serviceThrough: md(year, monthDay), locationId: 'PA-home', originalNECIndex, amount,
    invoiceNumber: `INV-${receiptId}`, invoiceDate: md(year, monthDay), customerName: `Fictional ${receiptId} client`, cashbookRecordReference: originalNECIndex === null ? 'Fictional cashbook page 1' : ''});
  // The third receipt is a direct client payment recorded only in the cashbook, so it has no 1099-NEC index.
  Object.assign(business, {
    incomeReceipts: [receipt('brewery', '28750.00', 0, '06-30'), receipt('museum', '19400.00', 1, '09-30'), receipt('direct', '6215.50', null, '10-31')],
    manualCashbook: {status: 'actual_receipts', sourceReference: 'Fictional complete cashbook of payments without a 1099'},
  });
  business.expenseCategories = Object.fromEntries(businessExpenseCategories.map(category => [category, {status: category in expenses ? 'receipts' : 'known_none', sourceReference: `Fictional complete ${category} review`}]));
  business.expenseReceipts = Object.entries(expenses).map(([category, amount], i) => ({...structuredClone(business.expenseReceipts[0]), receiptId: `expense-${i}`, sourceReference: `Fictional ${category} receipt`,
    transactionReference: `Fictional-cost-${i}`, vendorName: `Fictional ${category} vendor`, invoiceNumber: `COST-${i}`, locationId: 'PA-home', category,
    description: `Actual current business ${category}`, amountPaid: amount, businessAmount: amount, personalAmount: '0'}));
  Object.assign(input.paResidencySources, {businesses: [business]});
  const t = input.taxpayer.primary, dates = year === 2025 ? ['2025-04-14', '2025-06-13', '2025-09-12', '2026-01-14'] : ['2026-04-14', '2026-06-12', '2026-09-14', '2027-01-14'];
  f.facts.payments.rows = dates.map((date, i) => ({sourceReference: `Fictional PA estimate receipt ${i + 1}`, intendedInstallment: i + 1,
    original: {accountName: `${t.firstName} ${t.lastName}`, accountSsn: t.ssn, taxYear: year, returnType: 'pa40', kind: 'estimated', date, amount: '375.00', confirmationNumber: `Fictional-estimate-${i + 1}`}}));
  setAsOf(f, `${year + 1}-03-01`);
  return rebindPAMover(f);
}

/** Taxpayer 5: Reading MFJ, two EITC children, Luis's W-2 only. Box 1 = Box 16. */
export function taxpayer5Fixture(year: ReviewerYear, wages: string, withheld: string) {
  const base = paMarriedOrdinaryFixture('J', [wages], [withheld], '0', year);
  const {input} = base;
  Object.assign(input.taxpayer.primary, {firstName: 'Luis', lastName: 'Castellano', ssn: '400-11-1005', dateOfBirth: '1989-02-01', occupation: 'Forklift Operator'});
  if (!input.taxpayer.spouse) throw new Error('Fictional spouse required');
  Object.assign(input.taxpayer.spouse, {firstName: 'Marisol', lastName: 'Castellano', ssn: '400-11-1006', dateOfBirth: '1990-03-01', occupation: 'Homemaker'});
  input.taxpayer.address = {street: '742 N 5th St', city: 'Reading', state: 'PA', zip: '19601'};
  input.w2s[0].employer = {name: 'Berks Pallet & Crate Co.', ein: '23-0000109'};
  const children = [
    {firstName: 'Mateo', lastName: 'Castellano', ssn: '400-11-1007', dateOfBirth: '2018-03-11'},
    {firstName: 'Sofia', lastName: 'Castellano', ssn: '400-11-1008', dateOfBirth: '2021-09-02'},
  ].map(child => ({...child, relationship: 'child', monthsLivedWithYou: 12, qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: true}));
  input.taxpayer.dependents = children;
  if (input.eic) input.eic.disallowanceSources = fictionalEmptyEicHistory(input.taxpayer);
  const sources = PAMarriedOrdinarySourcesSchema.parse(base.sources);
  const people = {primary: input.taxpayer.primary, spouse: input.taxpayer.spouse};
  for (const owner of sources.owners) {
    const person = people[owner.accountHolder as 'primary' | 'spouse'];
    owner.originalTaxpayer = {firstName: person.firstName, lastName: person.lastName, ssn: person.ssn};
    Object.assign(owner.residency, {dec31SchoolDistrictCode: '06700', dec31SchoolDistrictName: 'Reading'});
  }
  sources.wages.forEach(row => {
    if (row.originalIndex !== null) {
      row.original = structuredClone(input.w2s[row.originalIndex]);
      row.originalRecipientSsn = input.taxpayer.primary.ssn;
    }
  });
  sources.coverage.localJurisdictions = [{name: 'Fictional Reading City local jurisdiction', sourceReference: 'Fictional local obligation', separateReturnRequired: true}];
  sources.dependentChildren = children.map((child, originalIndex) => ({sourceReference: `Fictional child ${originalIndex + 1} birth and federal claim records`, factsConfirmed: true, originalIndex,
    originalFederalDependent: structuredClone(child), relationship: 'natural_child', federalReturnClaimConfirmed: true, noOtherClaimByAgreementOrDecreeConfirmed: true}));
  sources.allDependentSourcesReviewedConfirmed = true;
  sources.coverage.allDependentSourcesKnownNoneConfirmed = false;
  sources.originalFederalSources = marriedOriginals(input);
  return {input, sources};
}

/** Reviewer's line 30 refund or line 28 balance for the joint return. */
export function withJointDisposition(f: ReturnType<typeof taxpayer5Fixture>, refund: string, balance: string) {
  const y = f.input.taxpayer.taxYear, d = f.sources.dispositions[0];
  d.refundRequested = refund;
  d.remainingPayment = balance === '0' ? {status: 'no_remaining_tax', sourceReference: 'Fictional no remaining principal'}
    : {status: 'expected_payment', date: `${y + 1}-04-15`, amountAppliedToTax: balance, sourceReference: 'Fictional planned April 15 balance payment'};
  return f;
}
