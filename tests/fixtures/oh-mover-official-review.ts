/** Independently supplied FICTIONAL originals for Ohio movers and nonreciprocal nonresidents; never product defaults. */
import type { OhioPaymentFacts } from '@/models/ohio-payments.js';
import { OhioReturnHeaderSourcesSchema } from '@/models/ohio-return-header-sources.js';
import { ohioOrdinaryOfficialReviewFixture } from './oh-ordinary-official-review.js';
import { ohioReturnHeaderFixture } from './oh-return-header-sources.js';

export interface OhioMoverShape {
  periods: Array<{ from: string; to: string; domicileState: string }>;
  status: 'part_year_resident' | 'nonresident';
  wages: string;
  rows: Array<{ state: string; wages: string; withheld: string }>;
  residentWages: string;
  nonresidentOhioWages: string;
  mailing: { street: string; city: string; state: string; zip: string };
  balanceDue?: string;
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

/** One W-2 with actual printed state rows, actual domicile periods and the Ohio wage allocation. */
export function ohioMoverFixture(shape: OhioMoverShape) {
  const input = ohioOrdinaryOfficialReviewFixture();
  input.taxpayer.address = structuredClone(shape.mailing);
  const w2 = input.w2s[0];
  if (!w2?.stateLocalSources) throw new Error('Fictional actual W-2 original required');
  const first = shape.rows[0];
  if (!first) throw new Error('Fictional actual state row required');
  const wages = shape.wages;
  Object.assign(w2, {
    wages, socialSecurityWages: wages, medicareWages: wages, federalWithheld: '5000',
    socialSecurityWithheld: (Number(wages) * 0.062).toFixed(2), medicareWithheld: (Number(wages) * 0.0145).toFixed(2),
    state: first.state, stateWages: first.wages, stateTaxWithheld: first.withheld,
  });
  const { stateLocalSources: proof, ...record } = w2;
  w2.stateLocalSources = { ...proof, originalW2: structuredClone(record), stateReporting: shape.rows.length === 1 ? 'single' : 'multiple',
    stateRows: shape.rows.map((row, index) => ({ printedRow: index + 1, sourceReference: `PRIVATE-FICTIONAL-MOVER-ROW-${index + 1}`, state: row.state as 'OH',
      employerStateIDStatus: 'reported' as const, employerStateID: `PRIVATE-${row.state}-ORIGINAL-ID`, wages: row.wages, withheld: row.withheld })) };
  const owner = input.ohioResidency.owners[0];
  if (!owner) throw new Error('Fictional actual owner required');
  owner.status = shape.status;
  owner.periods = structuredClone(shape.periods);
  Object.assign(owner.amounts.wages, { federalAmount: wages, residentAmount: shape.residentWages, nonresidentOhioAmount: shape.nonresidentOhioWages });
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
  const input = ohioMoverFixture(shape);
  const ohio = shape.periods.find(period => period.domicileState === 'OH');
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
