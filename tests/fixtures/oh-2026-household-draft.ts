/** Fictional 2026 Ohio household and balance packets (reviewer TP2, TP5, TP6 facts). Expected tax lives in the spec. */
import Decimal from 'decimal.js';
import { Form1099IntSchema, type TaxYearInput } from '@/models/inputs.js';
import { ohio2026OrdinaryFixture, rebindOhio2026Ordinary } from './oh-2026-ordinary-return.js';

type Status = 'full_year_resident' | 'part_year_resident' | 'nonresident';
type Packet = ReturnType<typeof ohio2026OrdinaryFixture> & { sources: Record<string, unknown> };
type Dependent = TaxYearInput['taxpayer']['dependents'][number];
export interface HouseholdW2 {
  employer: string; ein: string; wages: string; holder: 'primary' | 'spouse';
  rows: Array<{ state: string; wages: string; withheld: string }>;
  service: Array<[from: string, to: string, state: string, wages: string]>;
}
export interface HouseholdShape {
  status: Status; joint?: boolean; periods: Array<{ from: string; to: string; domicileState: string }>; w2s: HouseholdW2[];
  balancePaid?: string; dependents?: Dependent[]; interest?: { amount: string; resident: string; credits: Array<[string, string]> };
}
const sum = (values: string[]) => values.reduce((total, value) => total.plus(value), new Decimal(0)).toFixed();
const fullYear = [{ from: '2026-01-01', to: '2026-12-31', domicileState: 'OH' }];

export const tp5Dependents: Dependent[] = [
  { firstName: 'EMERY', lastName: 'WHITFIELD', ssn: '987-65-4326', relationship: 'daughter', dateOfBirth: '2016-09-03', monthsLivedWithYou: 12,
    qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false },
  { firstName: 'ROWAN', lastName: 'WHITFIELD', ssn: '987-65-4327', relationship: 'son', dateOfBirth: '2019-02-21', monthsLivedWithYou: 12,
    qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false },
];

/** Reviewer TP5 variants: P and S W-2 box 1 and box 17, balance paid or none. */
export const tp5Variants = {
  TP5: ['58214.90', '1050.00', '41377.25', '690.40', '298'],
  'TP5-B80000': ['46812.40', '820.00', '33187.60', '505.20', '96'],
  'TP5-B80001': ['46812.40', '820.00', '33188.35', '505.20', '121'],
  'TP5-HIGH': ['331250.40', '9800.00', '268760.35', '7600.00', undefined],
} as const satisfies Record<string, readonly [string, string, string, string, string | undefined]>;

export function tp5Shape(variant: keyof typeof tp5Variants): HouseholdShape {
  const [p, pw, s, sw, due] = tp5Variants[variant];
  return { status: 'full_year_resident', joint: true, periods: fullYear, dependents: tp5Dependents, ...(due ? { balancePaid: due } : {}), w2s: [
    { employer: 'FRANKLINTON ENGINEERING GROUP', ein: '31-8000008', wages: p, holder: 'primary', rows: [{ state: 'OH', wages: p, withheld: pw }], service: [['2026-01-01', '2026-12-31', 'OH', p]] },
    { employer: 'CLINTONVILLE COMMUNITY CLINIC INC', ein: '31-9000009', wages: s, holder: 'spouse', rows: [{ state: 'OH', wages: s, withheld: sw }], service: [['2026-01-01', '2026-12-31', 'OH', s]] },
  ] };
}

export const tp6Shape: HouseholdShape = { status: 'full_year_resident', periods: fullYear, balancePaid: '15',
  interest: { amount: '1284.67', resident: '1284.67', credits: [['2026-12-31', '1284.67']] },
  w2s: [{ employer: 'BREWERY DISTRICT DESIGN CO', ein: '31-1100010', wages: '46830.12', holder: 'primary', rows: [{ state: 'OH', wages: '46830.12', withheld: '865.00' }], service: [['2026-01-01', '2026-12-31', 'OH', '46830.12']] }] };

export const tp2Shape: HouseholdShape = { status: 'part_year_resident', balancePaid: '180',
  periods: [{ from: '2026-01-01', to: '2026-06-27', domicileState: 'OH' }, { from: '2026-06-28', to: '2026-12-31', domicileState: 'VA' }],
  interest: { amount: '360.00', resident: '180.00', credits: Array.from({ length: 12 }, (_, month) => [`2026-${String(month + 1).padStart(2, '0')}-15`, '30.00'] as [string, string]) },
  w2s: [
    { employer: 'MAUMEE VALLEY LOGISTICS CO', ein: '34-3000003', wages: '41205.33', holder: 'primary', rows: [{ state: 'OH', wages: '41205.33', withheld: '735.60' }], service: [['2026-01-01', '2026-06-20', 'OH', '41205.33']] },
    { employer: 'OLD DOMINION FREIGHT ANALYTICS INC', ein: '54-4000004', wages: '39880.00', holder: 'primary', rows: [{ state: 'VA', wages: '39880.00', withheld: '1650.00' }], service: [['2026-07-07', '2026-12-31', 'VA', '39880.00']] },
  ] };

export const tp1Shape: HouseholdShape = { status: 'part_year_resident', balancePaid: '119',
  periods: [{ from: '2026-01-01', to: '2026-07-14', domicileState: 'NY' }, { from: '2026-07-15', to: '2026-12-31', domicileState: 'OH' }],
  w2s: [
    { employer: 'HUDSON LEDGER ANALYTICS LLC', ein: '13-1000001', wages: '38412.60', holder: 'primary', rows: [{ state: 'NY', wages: '38412.60', withheld: '1902.55' }], service: [['2026-01-02', '2026-07-11', 'NY', '38412.60']] },
    { employer: 'SCIOTO DATA WORKS INC', ein: '31-2000002', wages: '34180.45', holder: 'primary', rows: [{ state: 'OH', wages: '34180.45', withheld: '612.30' }], service: [['2026-07-21', '2026-12-31', 'OH', '34180.45']] },
  ] };

export function ohio2026HouseholdFixture(shape: HouseholdShape): Packet {
  const total = sum(shape.w2s.map(w2 => w2.wages));
  const packet = ohio2026OrdinaryFixture(shape.status, total, total, shape.joint ?? false) as Packet;
  const { input, sources } = packet;
  input.taxpayer.stateResidency = shape.status === 'full_year_resident' ? 'full-year' : shape.status === 'part_year_resident' ? 'part-year' : 'nonresident';
  const template = input.w2s[0]!, employmentTemplate = (sources.employmentOriginals as Array<Record<string, unknown>>)[0]!;
  const people = { primary: input.taxpayer.primary, spouse: input.taxpayer.spouse };
  input.w2s = shape.w2s.map((w2, index) => {
    const person = people[w2.holder]!;
    const { stateLocalSources: proof, ...base } = structuredClone(template);
    const first = w2.rows[0]!;
    const record = { ...base, accountHolder: w2.holder, employer: { name: w2.employer, ein: w2.ein }, wages: w2.wages, socialSecurityWages: w2.wages, medicareWages: w2.wages,
      socialSecurityWithheld: new Decimal(w2.wages).times('.062').toFixed(2), medicareWithheld: new Decimal(w2.wages).times('.0145').toFixed(2),
      state: first.state, stateWages: first.wages, stateTaxWithheld: first.withheld };
    return { ...record, stateLocalSources: { ...proof!, sourceReference: `PRIVATE-CURRENT-W2-${index}`,
      owner: { accountHolder: w2.holder, originalTaxpayer: { firstName: person.firstName, lastName: person.lastName, ssn: person.ssn } },
      originalW2: structuredClone(record), stateReporting: 'single' as const,
      stateRows: w2.rows.map((row, rowIndex) => ({ printedRow: rowIndex + 1, sourceReference: `PRIVATE-ROW-${index}-${rowIndex}`, state: row.state as 'OH',
        employerStateIDStatus: 'reported' as const, employerStateID: `PRIVATE-ID-${index}-${row.state}`, wages: row.wages, withheld: row.withheld })) } };
  });
  sources.employmentOriginals = shape.w2s.map((w2, index) => ({ ...structuredClone(employmentTemplate), w2Index: index, sourceReference: `PRIVATE-EMPLOYER-${index}`,
    accountHolder: w2.holder, employerTin: w2.ein, employerName: w2.employer,
    serviceRows: w2.service.map(([from, to, serviceState, wages], row) => ({ sourceId: `PRIVATE-PAYROLL-${index}-${row}`,
      sourceReference: `PRIVATE-PAYROLL-ORIGINAL-${index}-${row}`, from, to, paymentDate: to, serviceState, wages })) }));
  for (const owner of input.ohioResidency!.owners) {
    owner.periods = structuredClone(shape.periods);
    const mine = shape.w2s.filter(w2 => w2.holder === owner.accountHolder);
    const federal = sum(mine.map(w2 => w2.wages));
    const resident = sum(mine.flatMap(w2 => w2.service.filter(([from]) => shape.periods.some(p => p.domicileState === 'OH' && p.from <= from && from <= p.to)).map(row => row[3])));
    Object.assign(owner.amounts!.wages, { federalAmount: federal, residentAmount: resident, nonresidentOhioAmount: '0' });
  }
  if (shape.interest) {
    const boxes = { earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0', federalWithheld: '0', foreignTaxPaid: '0', taxExemptInterest: '0', privateActivityBondInterest: '0', stateWithheld: '0' };
    const form = Form1099IntSchema.parse({ taxYear: 2026, payer: 'FICTIONAL COMMUNITY SAVINGS BANK', payerTin: '55-5555512', accountReference: 'PRIVATE-DEPOSIT-001', accountHolder: 'primary',
      interestIncome: shape.interest.amount, ...boxes });
    input.form1099Int = [form];
    Object.assign(input.ohioResidency!.owners[0]!.amounts!.interestDividends, { federalAmount: shape.interest.amount, residentAmount: shape.interest.resident });
    const { firstName, lastName, ssn } = input.taxpayer.primary;
    sources.methodId = { full_year_resident: 'oh-2026-full-year-bank-interest-employee-draft-v1', part_year_resident: 'oh-2026-part-year-bank-interest-employee-draft-v1',
      nonresident: 'oh-2026-nonresident-bank-interest-employee-draft-v1' }[shape.status];
    sources.bankInterestOriginal = { sourceTaxYear: 2026, sourceReference: 'PRIVATE-BANK-2026-FORM', payerName: form.payer, payerTin: form.payerTin, accountReference: 'PRIVATE-DEPOSIT-001',
      recipient: { accountHolder: 'primary', firstName, lastName, ssn }, currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
      otherBoxAmounts: boxes, noOtherOriginalReportingConfirmed: true, cashMethodOrdinaryDomesticDepositConfirmed: true, completeActualBankCreditsConfirmed: true,
      credits: shape.interest.credits.map(([creditedOn, amount], index) => ({ sourceReference: `PRIVATE-2026-CREDIT-${index}`, accountReference: 'PRIVATE-DEPOSIT-001',
        creditedOn, amount, availableOnCreditDateConfirmed: true })) };
  }
  if (shape.dependents) {
    input.taxpayer.dependents = structuredClone(shape.dependents);
    Reflect.deleteProperty(sources, 'noQualifyingEitcChildrenConfirmed');
    sources.federalDependentReview = { sourceReference: 'PRIVATE-FEDERAL-DEPENDENT-REVIEW', dependentsClaimedOnFederalReturnConfirmed: true, allFederalDependentsIncludedConfirmed: true };
  }
  if (shape.balancePaid) {
    const person = input.taxpayer.primary;
    input.ohioPayments!.currentTiming = { kind: 'filed', filedDate: '2027-04-15', asOfDate: '2027-04-15' };
    input.ohioPayments!.remainingTaxPayment = { status: 'actual_payment', sourceReference: 'PRIVATE-ACTUAL-2026-BALANCE-RECEIPT', sourceFactsConfirmed: true, date: '2027-04-15',
      amountAppliedToTax: shape.balancePaid, accountHolder: 'primary', original: { accountName: `${person.firstName} ${person.lastName}`, accountSsn: person.ssn, taxYear: 2026,
        returnType: 'it1040', kind: 'balance', date: '2027-04-15', amount: shape.balancePaid, confirmationNumber: 'PRIVATE-OH-2026-PAID' } };
  }
  rebindOhio2026Ordinary(packet);
  return packet;
}
