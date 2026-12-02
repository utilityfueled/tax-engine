/**
 * Fictional single-W-2 Pennsylvania movers and nonresident commuters.
 * Amounts are hand-derived from the final 2025 PA-40 instructions before any
 * product output was observed. Never production defaults.
 */
import { snapshotPA2026EicChildReview } from '@/engine/state/pa-2026-ordinary-dependencies.js';
import { snapshotPAOrdinaryReturnOriginals } from '@/engine/state/pa-ordinary-return-facts.js';
import type { PA2026EicChildInventory } from '@/models/pa-2026-eic-child-inventory.js';
import { W2StateLocalSourcesSchema } from '@/models/w2-state-local.js';
import { paOrdinaryReturnFixture } from './pa-ordinary-return.js';

export type PAMoverShape = 'inbound' | 'outbound' | 'nonresident-ny' | 'nonresident-de';

interface ShapeFacts {
  status: 'part_year' | 'nonresident';
  otherState: string;
  address: { street: string; city: string; state: string; zip: string };
  domicilePeriods: Array<{ from: string; through: string; state: string; daysInPA: number }>;
  paAbodes: Array<{ from: string; through: string }>;
  outsideAbodes: Array<{ from: string; through: string }>;
  dec31: string; schoolCode: string; schoolName: string;
  wages: string; socialSecurityWithheld: string; medicareWithheld: string; paWithheld: string;
  payroll: { paidOn: string; serviceFrom: string; serviceThrough: string };
}

function shapeFacts(shape: PAMoverShape, y: number): ShapeFacts {
  switch (shape) {
    // Moved from New York into Harrisburg on July 15 and started a PA job on July 21.
    case 'inbound': return {
      status: 'part_year', otherState: 'NY',
      address: { street: '41 Fictional Market Street', city: 'Harrisburg', state: 'PA', zip: '17101' },
      domicilePeriods: [{ from: `${y}-01-01`, through: `${y}-07-14`, state: 'NY', daysInPA: 0 }, { from: `${y}-07-15`, through: `${y}-12-31`, state: 'PA', daysInPA: 165 }],
      paAbodes: [{ from: `${y}-07-15`, through: `${y}-12-31` }], outsideAbodes: [{ from: `${y}-01-01`, through: `${y}-07-14` }],
      dec31: 'PA', schoolCode: '22275', schoolName: 'Harrisburg City',
      wages: '24000.00', socialSecurityWithheld: '1488.00', medicareWithheld: '348.00', paWithheld: '736.80',
      payroll: { paidOn: `${y}-12-31`, serviceFrom: `${y}-07-21`, serviceThrough: `${y}-12-31` },
    };
    // Worked in PA through June 13 and moved to North Carolina on June 15.
    case 'outbound': return {
      status: 'part_year', otherState: 'NC',
      address: { street: '22 Fictional Lane', city: 'Raleigh', state: 'NC', zip: '27601' },
      domicilePeriods: [{ from: `${y}-01-01`, through: `${y}-06-14`, state: 'PA', daysInPA: 160 }, { from: `${y}-06-15`, through: `${y}-12-31`, state: 'NC', daysInPA: 2 }],
      paAbodes: [{ from: `${y}-01-01`, through: `${y}-06-14` }], outsideAbodes: [{ from: `${y}-06-15`, through: `${y}-12-31` }],
      dec31: 'NC', schoolCode: '99999', schoolName: 'Non-Pennsylvania',
      wages: '31500.00', socialSecurityWithheld: '1953.00', medicareWithheld: '456.75', paWithheld: '967.05',
      payroll: { paidOn: `${y}-06-13`, serviceFrom: `${y}-01-01`, serviceThrough: `${y}-06-13` },
    };
    // New York resident commuting to a Pennsylvania worksite all year.
    case 'nonresident-ny': return {
      status: 'nonresident', otherState: 'NY',
      address: { street: '9 Fictional Court', city: 'Binghamton', state: 'NY', zip: '13901' },
      domicilePeriods: [{ from: `${y}-01-01`, through: `${y}-12-31`, state: 'NY', daysInPA: 230 }],
      paAbodes: [], outsideAbodes: [{ from: `${y}-01-01`, through: `${y}-12-31` }],
      dec31: 'NY', schoolCode: '99999', schoolName: 'Non-Pennsylvania',
      wages: '52000.00', socialSecurityWithheld: '3224.00', medicareWithheld: '754.00', paWithheld: '1596.40',
      payroll: { paidOn: `${y}-12-31`, serviceFrom: `${y}-01-01`, serviceThrough: `${y}-12-31` },
    };
    // Delaware resident commuting to a Pennsylvania worksite all year.
    case 'nonresident-de': return {
      status: 'nonresident', otherState: 'DE',
      address: { street: '5 Fictional Row', city: 'Wilmington', state: 'DE', zip: '19801' },
      domicilePeriods: [{ from: `${y}-01-01`, through: `${y}-12-31`, state: 'DE', daysInPA: 240 }],
      paAbodes: [], outsideAbodes: [{ from: `${y}-01-01`, through: `${y}-12-31` }],
      dec31: 'DE', schoolCode: '99999', schoolName: 'Non-Pennsylvania',
      wages: '45000.00', socialSecurityWithheld: '2790.00', medicareWithheld: '652.50', paWithheld: '1381.50',
      payroll: { paidOn: `${y}-12-31`, serviceFrom: `${y}-01-01`, serviceThrough: `${y}-12-31` },
    };
  }
}

/** One W-2 whose Boxes 1, 5 and 16 are all PA-taxable compensation. */
export function paMoverNonresidentFixture(shape: PAMoverShape, year: 2025 | 2026 = 2025) {
  const s = shapeFacts(shape, year);
  const f = paOrdinaryReturnFixture(s.status, year);
  const { input } = f;
  const residency = input.paResidencySources;
  const w2 = input.w2s[0];
  input.taxpayer.address = { ...s.address };
  input.form1099Int = [];
  residency.interest = [];
  Object.assign(residency.residency, {
    domicilePeriods: s.domicilePeriods, paPermanentAbodePeriods: s.paAbodes, outsidePAPermanentAbodePeriods: s.outsideAbodes,
    moveAbandonmentNewDomicileAndPresenceConfirmed: s.status === 'part_year', dec31PrincipalResidenceState: s.dec31,
    schoolDistrictCode: s.schoolCode, schoolDistrictName: s.schoolName,
  });
  Object.assign(w2, {
    wages: s.wages, socialSecurityWages: s.wages, socialSecurityWithheld: s.socialSecurityWithheld,
    medicareWages: s.wages, medicareWithheld: s.medicareWithheld, state: 'PA', stateWages: s.wages, stateTaxWithheld: s.paWithheld,
  });
  residency.wages[0].payroll = [{ sourceReference: `Fictional ${year} ${shape} payroll register`, ...s.payroll,
    grossCompensation: s.wages, paServicesCompensation: s.wages, outsidePAServicesCompensation: '0' }];
  f.sources.otherStateTaxes.jurisdictions[0].state = s.otherState;
  rebindPAMover(f);
  return f;
}

/** Re-snapshot the original documents after a deliberate change. */
export function rebindPAMover(f: ReturnType<typeof paOrdinaryReturnFixture>) {
  const { input } = f;
  input.paResidencySources.wages.forEach(row => { if (row.originalIndex !== null) row.original = structuredClone(input.w2s[row.originalIndex]); });
  f.facts.originalFederalSources = snapshotPAOrdinaryReturnOriginals(input);
  f.sources.originalFederalSources = snapshotPAOrdinaryReturnOriginals(input);
  if (input.taxpayer.taxYear === 2026) {
    const t = input.taxpayer.primary, owner = { firstName: t.firstName, lastName: t.lastName, ssn: t.ssn };
    const inventory: PA2026EicChildInventory = {
      sourceTaxYear: 2026, sourceReference: 'Fictional complete potential EIC child review', sourceFactsConfirmed: true,
      allPotentialQualifyingChildrenReviewedConfirmed: true, noQualifyingEitcChildrenConfirmed: true, candidateChildren: [],
      owner, originalFederalSources: f.sources.originalFederalSources, originalPAResidencySources: structuredClone(input.paResidencySources), capturedReview: {},
    };
    inventory.capturedReview = snapshotPA2026EicChildReview(inventory);
    f.sources.eitcChildInventory = inventory;
  }
  return f;
}

/** The commuter's actual home-state account: tax paid there, none withheld by the PA employer. */
export function withHomeStatePayments(f: ReturnType<typeof paOrdinaryReturnFixture>, taxPaid: string, withheld = '0') {
  f.sources.otherStateTaxes.status = 'actual_payments';
  Object.assign(f.sources.otherStateTaxes.jurisdictions[0], { taxPaid, incomeTaxWithheld: withheld });
  return f;
}

/** Adds the employer's second printed state row for the commuter's home state. */
export function withHomeStateW2Row(f: ReturnType<typeof paOrdinaryReturnFixture>, state: 'DE' | 'NY', withheld: string) {
  const w2 = f.input.w2s[0], t = f.input.taxpayer.primary, year = f.input.taxpayer.taxYear;
  w2.stateLocalSources = W2StateLocalSourcesSchema.parse({
    sourceTaxYear: year, sourceReference: `Fictional confirmed Boxes 15-17 of the ${year} W-2`, sourceFactsConfirmed: true,
    owner: { accountHolder: 'primary', originalTaxpayer: { firstName: t.firstName, lastName: t.lastName, ssn: t.ssn } },
    originalW2: structuredClone(w2), currentUncorrectedNonvoidOriginalConfirmed: true, allOriginalBoxesKnownConfirmed: true,
    singleOriginalWithoutContinuationConfirmed: true, allOriginalPagesAndCopiesCheckedConfirmed: true,
    stateReporting: 'multiple', localReporting: 'none', legacyScalarProjection: 'first_entered_rows', localRows: [],
    stateRows: [
      { printedRow: 1, sourceReference: 'Fictional PA row', state: 'PA', employerStateIDStatus: 'reported', employerStateID: '000000001', wages: w2.stateWages, withheld: w2.stateTaxWithheld },
      { printedRow: 2, sourceReference: `Fictional ${state} row`, state, employerStateIDStatus: 'reported', employerStateID: '000000002', wages: w2.wages, withheld },
    ],
  });
  return rebindPAMover(f);
}

/** A full-year Harrisburg resident: one $50,000.00 PA W-2 ($1,539.00 withheld) and $120.00 of bank interest. */
export function paResidentBaseFixture(year: 2025 | 2026 = 2025) {
  const f = paOrdinaryReturnFixture('resident', year);
  const [bank] = f.input.form1099Int, [interest] = f.input.paResidencySources.interest;
  if (bank && interest) {
    bank.taxYear = year;
    interest.original = structuredClone(bank);
  }
  return rebindPAMover(f);
}

/** Adds a second employer's original W-2 and its payroll register row. */
export function withSecondW2(f: ReturnType<typeof paOrdinaryReturnFixture>, w2: {
  wages: string; state: string; stateWages: string; withheld: string;
  payroll: { paidOn: string; serviceFrom: string; serviceThrough: string; pa: string; outside: string };
}) {
  const { input } = f;
  const second = structuredClone(input.w2s[0]);
  Object.assign(second, {
    employer: { ...second.employer, name: 'Second Fictional Employer', ein: '00-7654321' },
    wages: w2.wages, socialSecurityWages: w2.wages, medicareWages: w2.wages, federalWithheld: '0',
    socialSecurityWithheld: '0', medicareWithheld: '0', state: w2.state, stateWages: w2.stateWages, stateTaxWithheld: w2.withheld,
  });
  delete second.stateLocalSources;
  input.w2s.push(second);
  const row = structuredClone(input.paResidencySources.wages[0]);
  Object.assign(row, {
    originalIndex: input.w2s.length - 1, sourceReference: 'Fictional second employer W-2 original',
    payroll: [{ sourceReference: 'Fictional second employer payroll register', paidOn: w2.payroll.paidOn, serviceFrom: w2.payroll.serviceFrom,
      serviceThrough: w2.payroll.serviceThrough, grossCompensation: w2.wages, paServicesCompensation: w2.payroll.pa, outsidePAServicesCompensation: w2.payroll.outside }],
  });
  input.paResidencySources.wages.push(row);
  return rebindPAMover(f);
}
