/** Explicit fictional 2026 mover and nonresident payroll originals; expected tax lives in the spec and tests. */
import { ohio2026OrdinaryFixture, rebindOhio2026Ordinary } from './oh-2026-ordinary-return.js';

export interface Ohio2026MoverShape {
  status: 'part_year_resident' | 'nonresident';
  wages: string;
  ohioWages: string;
  periods: Array<{ from: string; to: string; domicileState: string }>;
  rows: Array<{ state: string; wages: string; withheld: string }>;
  service: Array<{ from: string; to: string; serviceState: string; wages: string }>;
}

export const mover2026Into: Ohio2026MoverShape = {
  status: 'part_year_resident', wages: '61000', ohioWages: '36600',
  periods: [{ from: '2026-01-01', to: '2026-06-30', domicileState: 'VA' }, { from: '2026-07-01', to: '2026-12-31', domicileState: 'OH' }],
  rows: [{ state: 'VA', wages: '24400', withheld: '900' }, { state: 'OH', wages: '36600', withheld: '800' }],
  service: [{ from: '2026-01-01', to: '2026-06-30', serviceState: 'VA', wages: '24400' }, { from: '2026-07-01', to: '2026-12-31', serviceState: 'OH', wages: '36600' }],
};
export const mover2026OutOf: Ohio2026MoverShape = {
  status: 'part_year_resident', wages: '62150', ohioWages: '37290',
  periods: [{ from: '2026-01-01', to: '2026-07-31', domicileState: 'OH' }, { from: '2026-08-01', to: '2026-12-31', domicileState: 'NC' }],
  rows: [{ state: 'OH', wages: '37290', withheld: '700' }, { state: 'NC', wages: '24860', withheld: '1000' }],
  service: [{ from: '2026-01-01', to: '2026-07-31', serviceState: 'OH', wages: '37290' }, { from: '2026-08-01', to: '2026-12-31', serviceState: 'NC', wages: '24860' }],
};
export const newYork2026Nonresident: Ohio2026MoverShape = {
  status: 'nonresident', wages: '70200', ohioWages: '14040',
  periods: [{ from: '2026-01-01', to: '2026-12-31', domicileState: 'NY' }],
  rows: [{ state: 'NY', wages: '70200', withheld: '2600' }, { state: 'OH', wages: '14040', withheld: '350' }],
  service: [{ from: '2026-01-01', to: '2026-03-31', serviceState: 'OH', wages: '14040' }, { from: '2026-04-01', to: '2026-12-31', serviceState: 'NY', wages: '56160' }],
};

export function ohio2026MoverFixture(shape: Ohio2026MoverShape, balancePaid?: string) {
  const packet = ohio2026OrdinaryFixture(shape.status, shape.wages, shape.ohioWages);
  packet.input.taxpayer.stateResidency = shape.status === 'part_year_resident' ? 'part-year' : 'nonresident';
  const owner = packet.input.ohioResidency?.owners[0], w2 = packet.input.w2s[0], employment = packet.sources.employmentOriginals[0];
  if (!owner || !w2?.stateLocalSources || !employment || !packet.input.ohioPayments) throw new Error('Explicit fictional 2026 originals required');
  owner.periods = structuredClone(shape.periods);
  const first = shape.rows[0];
  if (!first) throw new Error('Explicit fictional W-2 state row required');
  Object.assign(w2, { state: first.state, stateWages: first.wages, stateTaxWithheld: first.withheld });
  const { stateLocalSources: reporting, ...printed } = w2;
  w2.stateLocalSources = { ...reporting, originalW2: structuredClone(printed), stateReporting: shape.rows.length > 1 ? 'multiple' : 'single',
    stateRows: shape.rows.map((row, index) => ({ printedRow: index + 1, sourceReference: `PRIVATE-2026-ROW-${index + 1}`, state: row.state as 'OH',
      employerStateIDStatus: 'reported' as const, employerStateID: `PRIVATE-${row.state}-2026-ID`, wages: row.wages, withheld: row.withheld })) };
  employment.serviceRows = shape.service.map((row, index) => ({ sourceId: `PRIVATE-2026-PAYROLL-${index}`, sourceReference: `PRIVATE-2026-PAYROLL-ORIGINAL-${index}`,
    from: row.from, to: row.to, paymentDate: row.to, serviceState: row.serviceState, wages: row.wages }));
  if (balancePaid) {
    const person = packet.input.taxpayer.primary;
    packet.input.ohioPayments.currentTiming = { kind: 'filed', filedDate: '2027-04-15', asOfDate: '2027-04-15' };
    packet.input.ohioPayments.remainingTaxPayment = { status: 'actual_payment', sourceReference: 'PRIVATE-ACTUAL-2026-MOVER-BALANCE-RECEIPT', sourceFactsConfirmed: true,
      date: '2027-04-15', amountAppliedToTax: balancePaid, accountHolder: 'primary', original: { accountName: `${person.firstName} ${person.lastName}`, accountSsn: person.ssn,
        taxYear: 2026, returnType: 'it1040', kind: 'balance', date: '2027-04-15', amount: balancePaid, confirmationNumber: 'PRIVATE-OH-2026-MOVER-PAID' } };
  }
  rebindOhio2026Ordinary(packet);
  return packet;
}
