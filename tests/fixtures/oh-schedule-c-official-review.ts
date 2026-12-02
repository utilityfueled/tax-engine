/** Independently supplied FICTIONAL sole-proprietor originals for spec/state/oh-schedule-c-resident-official-review.yaml; never product defaults. */
import { ohioMoverFixture, withOhioHeader, type OhioMoverShape } from './oh-mover-official-review.js';
import { rebind, type Input } from './oh-cents-source-rounding.js';

const FULL_YEAR = [{ from: '2025-01-01', to: '2025-12-31', domicileState: 'OH' }];
const MAILING = { street: '1200 EXAMPLE AVE', city: 'Columbus', state: 'OH', zip: '43201' };

/** Reviewer TP8: JAMIE NOVAK, single full-year Columbus resident, one W-2 and the NOVAK ILLUSTRATION Schedule C (fictional). */
export const tp8Shape: OhioMoverShape = { status: 'full_year_resident', periods: FULL_YEAR, wages: '52418.36', rows: [], residentWages: '52418.36', nonresidentOhioWages: '0',
  mailing: MAILING, dateOfBirth: '1982-12-01',
  statements: [{ employer: 'SHORT NORTH PRINT SHOP LLC', ein: '31-1300012', wages: '52418.36', federalWithheld: '4400.00', rows: [{ state: 'OH', wages: '52418.36', withheld: '905.00' }] }] };

/** Reviewer TP8-HIGH: no W-2, Schedule C above the $250,000 deduction cap, bank interest and four estimated payments. */
export const tp8HighShape: OhioMoverShape = { status: 'full_year_resident', periods: FULL_YEAR, wages: '0', rows: [], residentWages: '0', nonresidentOhioWages: '0',
  mailing: MAILING, dateOfBirth: '1982-12-01', interest: { amount: '1050.25', residentAmount: '1050.25' }, statements: [] };

/** Add the Schedule C, the owner allocation of business income and half SE tax, and optional estimated payments; bind the header. */
export function withScheduleC(shape: OhioMoverShape, grossReceipts: string, expenses: string, estimated: readonly string[] = []): Input {
  const input = ohioMoverFixture(shape);
  input.scheduleC = { accountHolder: 'primary', businessName: 'NOVAK ILLUSTRATION', businessCode: '711510', principalBusinessActivity: 'ILLUSTRATION',
    accountingMethod: 'cash', grossReceipts, returnsAndAllowances: '0', costOfGoodsSold: '0', otherIncome: '0',
    expenses: { otherExpenses: expenses, wages: '0', rentOnBusinessProperty: '0', depreciation: '0' }, isSST: false } as Input['scheduleC'];
  input.ohioResidency.noBusinessIncomeConfirmed = false;
  const dates = ['2025-04-15', '2025-06-16', '2025-09-15', '2026-01-15'];
  const { firstName, lastName, ssn } = input.taxpayer.primary;
  input.ohioPayments.paymentRows = estimated.map((amount, index) => ({ sourceId: `PRIVATE-FICTIONAL-ESTIMATE-${index + 1}`, sourceReference: `PRIVATE-FICTIONAL-ESTIMATE-RECEIPT-${index + 1}`,
    accountHolder: 'primary' as const, taxYear: 2025, returnType: 'it1040' as const, kind: 'estimated' as const, date: required(dates[index]), amount, appliedToThisReturnConfirmed: true as const,
    original: { accountName: `${firstName} ${lastName}`, accountSsn: ssn, taxYear: 2025, returnType: 'it1040' as const, kind: 'estimated' as const, date: required(dates[index]), amount,
      confirmationNumber: `PRIVATE-FICTIONAL-CONFIRMATION-${index + 1}` } }));
  return rebind(input);
}
function required<T>(value: T | undefined): T { if (value === undefined) throw new Error('Fictional original required'); return value; }

/** Set the owner business and adjustment allocations to the federal amounts, then rebind and attach the header. */
export function allocate(input: Input, otherIncome: string, federalAdjustments: string): Input {
  const owner = input.ohioResidency.owners[0];
  if (!owner) throw new Error('Fictional owner required');
  Object.assign(owner.amounts.otherIncome, { federalAmount: otherIncome, residentAmount: otherIncome, nonresidentOhioAmount: '0' });
  Object.assign(owner.amounts.federalAdjustments, { federalAmount: federalAdjustments, residentAmount: federalAdjustments, nonresidentOhioAmount: '0' });
  return withOhioHeader(rebind(input));
}
