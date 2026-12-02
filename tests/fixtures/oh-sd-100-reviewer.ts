/** Independent reviewer Part B taxpayers (scratch expected.md, prepared 2026-12-02 without reading this code).
 * Spec: state/oh-sd-100-district-register.yaml#reviewer-crosscheck. Fictional originals only.
 */
import { bindSchoolDistrictFixture, schoolW2, schoolW2Packet, type SchoolDistrictFixtureInput } from './oh-school-district-sources.js';
import { ohioDistrictCohortFixture, ohioInStateMoveFixture, semiMonthlyPayDates } from './oh-sd-100-district-register.js';

/** Re-points the W-2 originals at the reviewer's boxes. */
export function withW2(input: SchoolDistrictFixtureInput, box: { wages: string; fitw: string; stateWithheld: string; localWages: string; localWithheld: string }) {
  const w2 = schoolW2(input), packet = schoolW2Packet(input), state = packet.stateRows[0], local = packet.localRows[0];
  if (!state || !local) throw new Error('Fictional rows missing');
  Object.assign(w2, { wages: box.wages, federalWithheld: box.fitw, socialSecurityWages: box.wages, medicareWages: box.wages,
    stateWages: box.wages, stateTaxWithheld: box.stateWithheld, localWages: box.localWages, localTaxWithheld: box.localWithheld });
  Object.assign(state, { wages: box.wages, withheld: box.stateWithheld });
  Object.assign(local, { wages: box.localWages, withheld: box.localWithheld });
  const amounts = (input.ohioResidency as { owners: Array<{ amounts?: { wages?: Record<string, string> } }> }).owners[0]?.amounts?.wages;
  if (amounts) Object.assign(amounts, { federalAmount: box.wages, residentAmount: box.wages });
  bindSchoolDistrictFixture(input);
  return input;
}
/** SD balance not yet paid: the account shows nothing credited for this original. */
export function unpaidBalance(input: SchoolDistrictFixtureInput) {
  Object.assign(input.ohioSchoolDistrict.payments, { remainingTaxPayment: { status: 'unpaid', sourceReference: 'PRIVATE-EXPLICIT-SD-BALANCE-UNPAID', sourceFactsConfirmed: true } });
  Object.assign(input.ohioSchoolDistrict.payments.account, { currentOriginalReturnPaymentCredited: '0' });
  bindSchoolDistrictFixture(input);
  return input;
}
const wyoming = { code: '3122', name: 'Wyoming CSD', city: 'Wyoming', zip: '45215' };
// Box 1/16 wages and Box 18/19 keep the reviewer's cents (spec #cents-wages). One deviation, which changes no SD 100 line:
// Box 17 is 3000 so the separate IT 1040 stays a refund (the reviewer left the IT 1040 out of scope).
export const b1 = () => unpaidBalance(withW2(ohioDistrictCohortFixture({ residence: wyoming, withheldFor: { code: '3122', locality: '3122' }, withheld: '822.18' }),
  { wages: '68450.37', fitw: '6120.00', stateWithheld: '3000.00', localWages: '68450.37', localWithheld: '822.18' }));
export const b3 = () => withW2(ohioDistrictCohortFixture({ residence: { code: '2516', name: 'Worthington CSD', city: 'Worthington', zip: '43085' },
  withheldFor: { code: '2101', locality: '2101' }, withheld: '445.67' }), { wages: '61830.44', fitw: '5220.00', stateWithheld: '3000.00', localWages: '61830.44', localWithheld: '445.67' });
export const b4a = () => unpaidBalance(withW2(ohioInStateMoveFixture({ prior: wyoming, current: { code: '3101', name: 'Cincinnati PSD', city: 'Cincinnati', zip: '45202' },
  through: '2025-07-31', withheldFor: { code: '3122', locality: '3122' }, withheld: '466.10' }), { wages: '67492.80', fitw: '6030.00', stateWithheld: '3000.00', localWages: '39370.80', localWithheld: '466.10' }));
export const b4b = () => withYellowSpringsRow(withW2(ohioInStateMoveFixture({ prior: { code: '0502', name: 'Athens CSD', city: 'Athens', zip: '45701' }, current: { code: '2907', name: 'Yellow Springs EVSD', city: 'Yellow Springs', zip: '45387' },
  through: '2025-08-31', withheldFor: { code: '0502', locality: '0502' }, withheld: '496.66' }), { wages: '74498.40', fitw: '6700.00', stateWithheld: '3000.00', localWages: '49665.60', localWithheld: '496.66' }));
/** B4b's second printed local line: Box 18 24,832.80, Box 19 480.12, Box 20 2907. */
function withYellowSpringsRow(input: SchoolDistrictFixtureInput) {
  const packet = schoolW2Packet(input), coverage = input.ohioSchoolDistrict.w2Sources[0];
  if (!coverage) throw new Error('Fictional coverage missing');
  packet.localReporting = 'multiple';
  packet.localRows.push({ printedRow: 2, sourceReference: 'PRIVATE-ACTUAL-SD-LOCAL-ROW-2', localityNameStatus: 'reported', localityName: '2907', wages: '24832.80', withheld: '480.12' });
  coverage.localRows.push({ printedRow: 2, sourceReference: 'PRIVATE-CLASSIFIED-ACTUAL-ROW-2', classification: 'school_district', districtCode: '2907' });
  bindSchoolDistrictFixture(input);
  return input;
}
/** Every semi-monthly check of the year at one gross amount (the reviewer's pay records). */
export const payroll = (gross: string) => semiMonthlyPayDates().map(paidOn => ({ paidOn, grossWages: gross }));

