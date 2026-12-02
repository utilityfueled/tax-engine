/** FICTIONAL married filing jointly couple, full-year residents of one Ohio school district, two W-2s.
 * Spec: state/oh-sd-100-district-register.yaml#married-filing-jointly. Every amount is a supplied original.
 */
import Decimal from 'decimal.js';
import { ohioResidencyOwner } from './oh-residency.js';
import { bindSchoolDistrictFixture, schoolW2, schoolW2Packet, type SchoolDistrictFixtureInput } from './oh-school-district-sources.js';
import { crestlineEarned, talawandaTraditional } from './oh-sd-100-district-register.js';

export const fictionalSpouse = { firstName: 'Jordan', lastName: 'School', ssn: '900-70-0910', dateOfBirth: '1991-06-20' };
type Box = { wages: string; fitw: string; stateWithheld: string; localWithheld: string };
type ResidencyOwner = ReturnType<typeof ohioResidencyOwner>;

/** Re-points a single cohort at a joint couple: the taxpayer's W-2 keeps index 0, the spouse's W-2 is index 1,
 * both print the residence district's school row; one joint SD 100 for the one shared residence calendar. */
export function marryCohort(input: SchoolDistrictFixtureInput, primary: Box, spouse: Box): SchoolDistrictFixtureInput {
  const first = schoolW2(input), packet = schoolW2Packet(input), local = packet.localRows[0], state = packet.stateRows[0];
  if (!local || !state) throw new Error('Fictional rows missing');
  const box = (value: Box) => ({ wages: value.wages, federalWithheld: value.fitw, socialSecurityWages: value.wages, medicareWages: value.wages,
    socialSecurityWithheld: new Decimal(value.wages).times('0.062').toFixed(2), medicareWithheld: new Decimal(value.wages).times('0.0145').toFixed(2),
    stateWages: value.wages, stateTaxWithheld: value.stateWithheld, localWages: value.wages, localTaxWithheld: value.localWithheld });
  Object.assign(first, box(primary));
  Object.assign(state, { wages: primary.wages, withheld: primary.stateWithheld, employerStateID: '12345678' });
  Object.assign(local, { wages: primary.wages, withheld: primary.localWithheld });
  const second = { ...structuredClone(first), ...box(spouse), accountHolder: 'spouse' as const, employer: { name: 'FICTIONAL-SPOUSE-SD-EMPLOYER', ein: '91-0000910' } };
  const secondPacket = structuredClone(packet);
  Object.assign(secondPacket, { sourceReference: 'PRIVATE-SPOUSE-SD-W2-ALL-ORIGINAL-PAGES',
    owner: { accountHolder: 'spouse', originalTaxpayer: { firstName: fictionalSpouse.firstName, lastName: fictionalSpouse.lastName, ssn: fictionalSpouse.ssn } } });
  const [secondState] = secondPacket.stateRows, [secondLocal] = secondPacket.localRows;
  if (!secondState || !secondLocal) throw new Error('Fictional spouse rows missing');
  Object.assign(secondState, { sourceReference: 'PRIVATE-SPOUSE-OH-STATE-ROW', wages: spouse.wages, withheld: spouse.stateWithheld, employerStateID: '87654321' });
  Object.assign(secondLocal, { sourceReference: 'PRIVATE-SPOUSE-SD-LOCAL-ROW', wages: spouse.wages, withheld: spouse.localWithheld });
  second.stateLocalSources = secondPacket;
  input.w2s.push(second);
  input.taxpayer.filingStatus = 'married_filing_jointly';
  input.taxpayer.spouse = { ...fictionalSpouse };
  const coverage = input.ohioSchoolDistrict.w2Sources[0];
  if (!coverage) throw new Error('Fictional coverage missing');
  input.ohioSchoolDistrict.w2Sources.push({ ...structuredClone(coverage), w2Index: 1, sourceReference: 'PRIVATE-SPOUSE-CHECKED-ALL-BOXES-COPIES' });
  Object.assign(input.ohioSchoolDistrict, { spouse: { accountHolder: 'spouse', originalTaxpayer: { ...fictionalSpouse },
    sourceReference: 'PRIVATE-ACTUAL-SPOUSE-SAME-HOME-ALL-YEAR', sameResidenceCalendarConfirmed: true } });
  const owners = input.ohioResidency.owners as ResidencyOwner[];
  const [owner] = owners;
  if (!owner?.amounts.wages) throw new Error('Fictional primary owner missing');
  Object.assign(owner.amounts.wages, { federalAmount: primary.wages, residentAmount: primary.wages });
  const spouseOwner = ohioResidencyOwner('spouse', 'full_year_resident');
  if (!spouseOwner.amounts.wages) throw new Error('Fictional spouse owner missing');
  Object.assign(spouseOwner.amounts.wages, { federalAmount: spouse.wages, residentAmount: spouse.wages });
  owners.push(spouseOwner);
  bindSchoolDistrictFixture(input);
  return input;
}

/** Talawanda 0909 (traditional 1.00%): Box 1 50,000 / Box 19 500 and Box 1 30,000 / Box 19 300. */
export const talawandaCouple = () => marryCohort(talawandaTraditional(),
  { wages: '50000', fitw: '5000', stateWithheld: '1800', localWithheld: '500' }, { wages: '30000', fitw: '3000', stateWithheld: '1200', localWithheld: '300' });
/** Crestline 1704 (earned 0.25%): same wages; Box 19 150 and 100. */
export const crestlineCouple = () => marryCohort(crestlineEarned(),
  { wages: '50000', fitw: '5000', stateWithheld: '1800', localWithheld: '150' }, { wages: '30000', fitw: '3000', stateWithheld: '1200', localWithheld: '100' });

/** Re-binds the snapshots after a test edits the originals. */
export function rebindMarried(input: SchoolDistrictFixtureInput, edit: (input: SchoolDistrictFixtureInput) => void): SchoolDistrictFixtureInput {
  edit(input);
  bindSchoolDistrictFixture(input);
  return input;
}
