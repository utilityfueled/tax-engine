/** Independently supplied FICTIONAL originals for Ohio movers and nonreciprocal nonresidents; never product defaults. */
import Decimal from 'decimal.js';
import type { OhioPaymentFacts } from '@/models/ohio-payments.js';
import { OhioReturnHeaderSourcesSchema } from '@/models/ohio-return-header-sources.js';
import { ohioOrdinaryOfficialReviewFixture } from './oh-ordinary-official-review.js';
import { ohioReturnHeaderFixture } from './oh-return-header-sources.js';

export interface OhioStatementShape {
  employer: string;
  ein: string;
  wages: string;
  federalWithheld: string;
  rows: Array<{ state: string; wages: string; withheld: string }>;
}

export interface OhioMoverShape {
  periods: Array<{ from: string; to: string; domicileState: string }>;
  status: 'full_year_resident' | 'part_year_resident' | 'nonresident';
  /** Separate W-2 originals; when absent, one W-2 uses wages and rows below. */
  statements?: OhioStatementShape[];
  wages: string;
  rows: Array<{ state: string; wages: string; withheld: string }>;
  residentWages: string;
  nonresidentOhioWages: string;
  mailing: { street: string; city: string; state: string; zip: string };
  balanceDue?: string;
  /** Box 1 bank interest and the part credited while domiciled in Ohio. */
  interest?: { amount: string; residentAmount: string; taxExempt?: string };
  /** One code 7 non-IRA pension paid on account of retirement. */
  pension?: { gross: string; federalWithheld: string; ohioWithheld: string; code?: string; residentAmount?: string };
  dateOfBirth?: string;
  /** Box 12 amounts printed on the first W-2 (box 1 already excludes any elective deferral). */
  box12?: Partial<Record<'box12CodeD' | 'box12CodeE' | 'box12CodeG' | 'box12CodeAA' | 'box12CodeBB' | 'box12CodeW', string>>;
}

export const moverIntoOhio: OhioMoverShape = {
  status: 'part_year_resident',
  periods: [{ from: '2025-01-01', to: '2025-06-30', domicileState: 'VA' }, { from: '2025-07-01', to: '2025-12-31', domicileState: 'OH' }],
  wages: '61000', rows: [{ state: 'VA', wages: '24400', withheld: '900' }, { state: 'OH', wages: '36600', withheld: '800' }],
  residentWages: '36600', nonresidentOhioWages: '0',
  mailing: { street: '825 FICTIONAL ACTUAL RESIDENCE LANE', city: 'Columbus', state: 'OH', zip: '43215' },
};

export const moverOutOfOhio: OhioMoverShape = {
  status: 'part_year_resident',
  periods: [{ from: '2025-01-01', to: '2025-07-31', domicileState: 'OH' }, { from: '2025-08-01', to: '2025-12-31', domicileState: 'NC' }],
  wages: '62150', rows: [{ state: 'OH', wages: '37290', withheld: '700' }, { state: 'NC', wages: '24860', withheld: '1000' }],
  residentWages: '37290', nonresidentOhioWages: '0',
  mailing: { street: '200 FICTIONAL PINE ROAD', city: 'Raleigh', state: 'NC', zip: '27601' }, balanceDue: '66',
};

export const newYorkNonresident: OhioMoverShape = {
  status: 'nonresident',
  periods: [{ from: '2025-01-01', to: '2025-12-31', domicileState: 'NY' }],
  wages: '70200', rows: [{ state: 'NY', wages: '70200', withheld: '2600' }, { state: 'OH', wages: '14040', withheld: '350' }],
  residentWages: '0', nonresidentOhioWages: '14040',
  mailing: { street: '300 FICTIONAL LAKE AVENUE', city: 'Buffalo', state: 'NY', zip: '14202' },
};

function rebind<T extends ReturnType<typeof ohioOrdinaryOfficialReviewFixture>>(input: T) {
  const { ohioResidency: _r, ohioPayments: _p, ...original } = input;
  input.ohioResidency.originalFederalSources = structuredClone(original);
  input.ohioPayments.originalFederalSources = structuredClone(original);
  return original;
}

/** W-2 originals with actual printed state rows, actual domicile periods and the Ohio wage allocation. */
export function ohioMoverFixture(shape: OhioMoverShape) {
  const input = ohioOrdinaryOfficialReviewFixture();
  input.taxpayer.address = structuredClone(shape.mailing);
  const template = input.w2s[0];
  if (!template?.stateLocalSources) throw new Error('Fictional actual W-2 original required');
  const statements = shape.statements ?? [{ employer: template.employer.name, ein: template.employer.ein, wages: shape.wages, federalWithheld: '5000', rows: shape.rows }];
  input.w2s = statements.map((statement, position) => {
    const first = statement.rows[0];
    if (!first) throw new Error('Fictional actual state row required');
    const wages = statement.wages;
    const { stateLocalSources: proof, ...base } = structuredClone(template);
    if (!proof) throw new Error('Fictional actual W-2 original required');
    const record = { ...base, employer: { name: statement.employer, ein: statement.ein },
      wages, socialSecurityWages: wages, medicareWages: wages, federalWithheld: statement.federalWithheld,
      socialSecurityWithheld: new Decimal(wages).times('0.062').toFixed(2), medicareWithheld: new Decimal(wages).times('0.0145').toFixed(2),
      state: first.state, stateWages: first.wages, stateTaxWithheld: first.withheld, ...(position === 0 ? shape.box12 : {}) };
    return { ...record, stateLocalSources: { ...proof, sourceReference: `PRIVATE-FICTIONAL-W2-ORIGINAL-${position + 1}`, originalW2: structuredClone(record),
      stateReporting: statement.rows.length === 1 ? 'single' as const : 'multiple' as const,
      stateRows: statement.rows.map((row, index) => ({ printedRow: index + 1, sourceReference: `PRIVATE-FICTIONAL-W2-${position + 1}-ROW-${index + 1}`, state: row.state as 'OH',
        employerStateIDStatus: 'reported' as const, employerStateID: `PRIVATE-${row.state}-ORIGINAL-ID-${position + 1}`, wages: row.wages, withheld: row.withheld })) } };
  });
  if (shape.dateOfBirth) input.taxpayer.primary.dateOfBirth = shape.dateOfBirth;
  input.form1099Int = shape.interest ? [{ taxYear: 2025, payer: 'FICTIONAL SAVINGS BANK', payerTin: '90-7000700', accountHolder: 'primary',
    accountReference: 'PRIVATE-FICTIONAL-SAVINGS-ACCOUNT', interestIncome: shape.interest.amount, earlyWithdrawalPenalty: '0', usSavingsBondInterest: '0',
    federalWithheld: '0', foreignTaxPaid: '0', taxExemptInterest: shape.interest.taxExempt ?? '0', privateActivityBondInterest: '0', stateWithheld: '0' }] : [];
  if (shape.pension) input.form1099R = [{ taxYear: 2025, payer: 'FICTIONAL PENSION TRUST', payerTin: '90-7000701', accountHolder: 'primary',
    grossDistribution: shape.pension.gross, taxableAmount: shape.pension.gross, distributionCode: shape.pension.code ?? '7', iraSepSimple: false,
    federalWithheld: shape.pension.federalWithheld, stateWithheld: shape.pension.ohioWithheld, state: 'OH', stateDistribution: shape.pension.gross, localTaxWithheld: '0',
  } as NonNullable<typeof input.form1099R>[number]];
  const owner = input.ohioResidency.owners[0];
  if (!owner) throw new Error('Fictional actual owner required');
  if (shape.interest) Object.assign(owner.amounts.interestDividends, { federalAmount: shape.interest.amount, residentAmount: shape.interest.residentAmount, nonresidentOhioAmount: '0' });
  if (shape.pension) Object.assign(owner.amounts.pensions, { federalAmount: shape.pension.gross, residentAmount: shape.pension.residentAmount ?? shape.pension.gross, nonresidentOhioAmount: '0' });
  owner.status = shape.status;
  owner.periods = structuredClone(shape.periods);
  Object.assign(owner.amounts.wages, { federalAmount: shape.wages, residentAmount: shape.residentWages, nonresidentOhioAmount: shape.nonresidentOhioWages });
  const payments: OhioPaymentFacts = { ...input.ohioPayments,
    remainingTaxPayment: shape.balanceDue
      ? { status: 'expected_payment', sourceReference: 'PRIVATE-FICTIONAL-ACTUAL-APRIL-PAYMENT-PLAN', sourceFactsConfirmed: true, date: '2026-04-15', amountAppliedToTax: shape.balanceDue }
      : { status: 'no_remaining_tax', sourceReference: 'PRIVATE-FICTIONAL-ACTUAL-ACCOUNT-NO-BALANCE', sourceFactsConfirmed: true } };
  const result = { ...input, ohioPayments: payments };
  rebind(result);
  return result;
}

/** Actual Ohio residence, Finder, county and booklet row records for the Ohio portion of a move. */
export function ohioMoverWithHeader(shape: OhioMoverShape) {
  return withOhioHeader(ohioMoverFixture(shape));
}

/** Attach the actual residence, Finder, county and booklet row records to a built input (Ohio period from the primary owner). */
export function withOhioHeader(input: ReturnType<typeof ohioMoverFixture>) {
  const ohio = input.ohioResidency.owners[0]?.periods.find(period => period.domicileState === 'OH');
  if (!ohio) throw new Error('Fictional Ohio domicile period required');
  const { ohioResidency, ohioPayments, ...original } = input;
  const { header } = ohioReturnHeaderFixture();
  const { firstName, lastName, ssn, dateOfBirth } = input.taxpayer.primary;
  const ohioReturnHeaderSources = OhioReturnHeaderSourcesSchema.parse({ ...header,
    owner: { accountHolder: 'primary', originalTaxpayer: { firstName, lastName, ssn, dateOfBirth } },
    originalFederalSources: structuredClone(original), originalOhioResidencySources: structuredClone(ohioResidency),
    originalOhioPaymentSources: structuredClone(ohioPayments),
    residence: { ...header.residence, periods: [{ from: ohio.from, through: ohio.to, sourceReference: 'PRIVATE-FICTIONAL-OHIO-RESIDENCE-PERIOD' }] },
  });
  return { ...input, ohioReturnHeaderSources };
}

/** Full-year Columbus resident with two employers. */
export const residentTwoEmployers: OhioMoverShape = {
  status: 'full_year_resident', periods: [{ from: '2025-01-01', to: '2025-12-31', domicileState: 'OH' }],
  wages: '50200', rows: [], residentWages: '50200', nonresidentOhioWages: '0',
  statements: [
    { employer: 'FICTIONAL FIRST OHIO EMPLOYER', ein: '90-7000612', wages: '35000', federalWithheld: '2000', rows: [{ state: 'OH', wages: '35000', withheld: '600' }] },
    { employer: 'FICTIONAL SECOND OHIO EMPLOYER', ein: '90-7000613', wages: '15200', federalWithheld: '900', rows: [{ state: 'OH', wages: '15200', withheld: '400' }] },
  ],
  mailing: { street: '825 FICTIONAL ACTUAL RESIDENCE LANE', city: 'Columbus', state: 'OH', zip: '43215' },
};

/** The July 1 mover with a Virginia employer before the move and an Ohio employer after it. */
export const moverIntoOhioTwoEmployers: OhioMoverShape = { ...moverIntoOhio,
  statements: [
    { employer: 'FICTIONAL VIRGINIA EMPLOYER', ein: '90-7000614', wages: '24400', federalWithheld: '2000', rows: [{ state: 'VA', wages: '24400', withheld: '900' }] },
    { employer: 'FICTIONAL COLUMBUS EMPLOYER', ein: '90-7000615', wages: '36600', federalWithheld: '3000', rows: [{ state: 'OH', wages: '36600', withheld: '800' }] },
  ] };

/** The New York resident with a New York employer and a second employer's Ohio project. */
export const newYorkNonresidentTwoEmployers: OhioMoverShape = { ...newYorkNonresident,
  statements: [
    { employer: 'FICTIONAL BUFFALO EMPLOYER', ein: '90-7000616', wages: '56160', federalWithheld: '4000', rows: [{ state: 'NY', wages: '56160', withheld: '2100' }] },
    { employer: 'FICTIONAL PROJECT EMPLOYER', ein: '90-7000617', wages: '14040', federalWithheld: '1000', rows: [{ state: 'NY', wages: '14040', withheld: '500' }, { state: 'OH', wages: '14040', withheld: '350' }] },
  ] };
