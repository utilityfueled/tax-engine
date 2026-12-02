/** Explicit fictional 2026 mover and nonresident payroll originals; expected tax lives in the spec and tests. */
import Decimal from 'decimal.js';
import { ohio2026OrdinaryFixture, rebindOhio2026Ordinary } from './oh-2026-ordinary-return.js';

export interface Ohio2026MoverShape {
  status: 'full_year_resident' | 'part_year_resident' | 'nonresident';
  wages: string;
  ohioWages: string;
  periods: Array<{ from: string; to: string; domicileState: string }>;
  rows: Array<{ state: string; wages: string; withheld: string }>;
  service: Array<{ from: string; to: string; serviceState: string; wages: string }>;
  /** Separate employers; when absent, one W-2 uses wages, rows and service above. */
  employers?: Array<{ wages: string; rows: Ohio2026MoverShape['rows']; service: Ohio2026MoverShape['service'] }>;
  /** Box 12 amounts printed on the first W-2 (box 1 already excludes any elective deferral). */
  box12?: Partial<Record<'box12CodeD' | 'box12CodeE' | 'box12CodeG' | 'box12CodeS' | 'box12CodeAA' | 'box12CodeBB' | 'box12CodeW', string>>;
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
  packet.input.taxpayer.stateResidency = { full_year_resident: 'full-year', part_year_resident: 'part-year', nonresident: 'nonresident' }[shape.status];
  const owner = packet.input.ohioResidency?.owners[0], template = packet.input.w2s[0], templateEmployment = packet.sources.employmentOriginals[0];
  if (!owner || !template?.stateLocalSources || !templateEmployment || !packet.input.ohioPayments) throw new Error('Explicit fictional 2026 originals required');
  owner.periods = structuredClone(shape.periods);
  const employers = shape.employers ?? [{ wages: shape.wages, rows: shape.rows, service: shape.service }];
  packet.input.w2s = [];
  packet.sources.employmentOriginals = [];
  for (const [position, employer] of employers.entries()) {
    const first = employer.rows[0];
    if (!first) throw new Error('Explicit fictional W-2 state row required');
    const { stateLocalSources: reporting, ...base } = structuredClone(template);
    if (!reporting) throw new Error('Explicit fictional 2026 originals required');
    const wages = employer.wages, name = position ? `Fictional Corporation ${position + 1}` : base.employer.name, ein = position ? `90-70009${position + 10}` : base.employer.ein;
    const printed = { ...base, employer: { name, ein }, wages, socialSecurityWages: wages, medicareWages: wages,
      socialSecurityWithheld: new Decimal(wages).times('0.062').toFixed(2), medicareWithheld: new Decimal(wages).times('0.0145').toFixed(2),
      state: first.state, stateWages: first.wages, stateTaxWithheld: first.withheld, ...(position === 0 ? shape.box12 : {}) };
    packet.input.w2s.push({ ...printed, stateLocalSources: { ...reporting, sourceReference: `PRIVATE-CURRENT-W2-${position}`, originalW2: structuredClone(printed),
      stateReporting: employer.rows.length > 1 ? 'multiple' : 'single',
      stateRows: employer.rows.map((row, index) => ({ printedRow: index + 1, sourceReference: `PRIVATE-2026-ROW-${position}-${index + 1}`, state: row.state as 'OH',
        employerStateIDStatus: 'reported' as const, employerStateID: `PRIVATE-${row.state}-2026-ID-${position}`, wages: row.wages, withheld: row.withheld })) } });
    packet.sources.employmentOriginals.push({ ...structuredClone(templateEmployment), w2Index: position, sourceReference: `PRIVATE-EMPLOYER-${position}`,
      employerTin: ein, employerName: name,
      serviceRows: employer.service.map((row, index) => ({ sourceId: `PRIVATE-2026-PAYROLL-${position}-${index}`, sourceReference: `PRIVATE-2026-PAYROLL-ORIGINAL-${position}-${index}`,
        from: row.from, to: row.to, paymentDate: row.to, serviceState: row.serviceState, wages: row.wages })) });
  }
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

/** Full-year Ohio resident with two Ohio employers. */
export const resident2026TwoEmployers: Ohio2026MoverShape = {
  status: 'full_year_resident', wages: '50200', ohioWages: '50200', periods: [{ from: '2026-01-01', to: '2026-12-31', domicileState: 'OH' }],
  rows: [], service: [],
  employers: [
    { wages: '30000', rows: [{ state: 'OH', wages: '30000', withheld: '500' }], service: [{ from: '2026-01-01', to: '2026-12-31', serviceState: 'OH', wages: '30000' }] },
    { wages: '20200', rows: [{ state: 'OH', wages: '20200', withheld: '450' }], service: [{ from: '2026-01-01', to: '2026-12-31', serviceState: 'OH', wages: '20200' }] },
  ],
};

/** The July 1 mover with a Virginia employer before the move and an Ohio employer after it. */
export const mover2026IntoTwoEmployers: Ohio2026MoverShape = { ...mover2026Into, rows: [], service: [],
  employers: [
    { wages: '24400', rows: [{ state: 'VA', wages: '24400', withheld: '900' }], service: [{ from: '2026-01-01', to: '2026-06-30', serviceState: 'VA', wages: '24400' }] },
    { wages: '36600', rows: [{ state: 'OH', wages: '36600', withheld: '800' }], service: [{ from: '2026-07-01', to: '2026-12-31', serviceState: 'OH', wages: '36600' }] },
  ] };
