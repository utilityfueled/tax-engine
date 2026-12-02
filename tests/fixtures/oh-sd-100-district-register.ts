/** Fictional full-year Ohio district cohorts. Spec: state/oh-sd-100-district-register.yaml.
 * Every amount is supplied as an original; nothing is derived from engine output.
 */
import { bindSchoolDistrictFixture, schoolDistrictSourcesFixture, schoolW2, schoolW2Packet, type SchoolDistrictFixtureInput } from './oh-school-district-sources.js';

type Cohort = { residence: { code: string; name: string; city: string; zip: string }; withheldFor: { code: string; locality: string }; withheld: string };

/** Re-points the existing Hillsdale originals at another verified residence and withholding row. */
export function ohioDistrictCohortFixture({ residence, withheldFor, withheld }: Cohort): SchoolDistrictFixtureInput {
  const input = schoolDistrictSourcesFixture(withheld);
  const w2 = schoolW2(input), packet = schoolW2Packet(input), local = packet.localRows[0], coverage = input.ohioSchoolDistrict.w2Sources[0];
  if (!local || !coverage?.localRows[0]) throw new Error('Fictional district original rows missing');
  local.localityName = withheldFor.locality; local.withheld = withheld;
  Object.assign(w2, { localityName: withheldFor.locality, localTaxWithheld: withheld });
  coverage.localRows[0].districtCode = withheldFor.code;
  const sd = input.ohioSchoolDistrict;
  input.taxpayer.address = { street: `${residence.code} Fictional Residence Road`, city: residence.city, state: 'OH', zip: residence.zip };
  sd.residence.originalAddress = structuredClone(input.taxpayer.address);
  sd.residence.lookup.originalAddress = structuredClone(input.taxpayer.address);
  for (const period of sd.residence.periods) period.districtCode = residence.code;
  Object.assign(sd.residence.lookup, { districtCode: residence.code, districtName: residence.name });
  bindSchoolDistrictFixture(input);
  return input;
}

export const talawandaTraditional = () => ohioDistrictCohortFixture({
  residence: { code: '0909', name: 'Talawanda CSD', city: 'Oxford', zip: '45056' }, withheldFor: { code: '0909', locality: 'TALAWANDA CSD 0909' }, withheld: '800' });
export const crestlineEarned = () => ohioDistrictCohortFixture({
  residence: { code: '1704', name: 'Crestline EVSD', city: 'Crestline', zip: '44827' }, withheldFor: { code: '1704', locality: '1704' }, withheld: '250' });
export const woosterNonTaxingErroneous = () => ohioDistrictCohortFixture({
  residence: { code: '8510', name: 'Wooster CSD', city: 'Wooster', zip: '44691' }, withheldFor: { code: '0302', locality: 'HILLSDALE LSD 0302' }, withheld: '1100' });

type District = { code: string; name: string; city: string; zip: string };
/** Spec: state/oh-sd-100-district-register.yaml#in-ohio-move. One move on `through`+1 between two Ohio homes. */
export function ohioInStateMoveFixture({ prior, current, through, withheldFor, withheld }: { prior: District; current: District; through: string; withheldFor: Cohort['withheldFor']; withheld: string }): SchoolDistrictFixtureInput {
  const input = ohioDistrictCohortFixture({ residence: current, withheldFor, withheld });
  const sd = input.ohioSchoolDistrict, currentPeriod = sd.residence.periods[0];
  if (!currentPeriod) throw new Error('Fictional current home period missing');
  const next = new Date(Date.parse(`${through}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const priorAddress = { street: `${prior.code} Fictional Earlier Home Lane`, city: prior.city, state: 'OH', zip: prior.zip };
  sd.residence.periods = [
    { from: '2025-01-01', through, districtCode: prior.code, sourceReference: 'PRIVATE-ACTUAL-EARLIER-HOME-RECORD' },
    { ...currentPeriod, from: next, through: '2025-12-31', districtCode: current.code },
  ];
  Object.assign(sd, { inOhioMove: {
    method: 'residency_factor_proration', sourceReference: 'PRIVATE-ACTUAL-MOVE-RECORDS', specificIdentificationUnavailableConfirmed: true,
    priorHome: { sourceReference: 'PRIVATE-ACTUAL-EARLIER-LEASE', from: '2025-01-01', through, originalAddress: priorAddress,
      lookup: { ...structuredClone(sd.residence.lookup), sourceReference: 'PRIVATE-ACTUAL-EARLIER-LOOKUP', originalAddress: structuredClone(priorAddress), districtCode: prior.code, districtName: prior.name } },
  } });
  bindSchoolDistrictFixture(input);
  return input;
}
const hillsdale: District = { code: '0302', name: 'Hillsdale LSD', city: 'Jeromesville', zip: '44840' };
const wooster: District = { code: '8510', name: 'Wooster CSD', city: 'Wooster', zip: '44691' };
const talawanda: District = { code: '0909', name: 'Talawanda CSD', city: 'Oxford', zip: '45056' };
export const hillsdaleToWooster = () => ohioInStateMoveFixture({ prior: hillsdale, current: wooster, through: '2025-07-31',
  withheldFor: { code: '0302', locality: 'HILLSDALE LSD 0302' }, withheld: '1000' });
export const woosterToTalawanda = () => ohioInStateMoveFixture({ prior: wooster, current: talawanda, through: '2025-03-31',
  withheldFor: { code: '0909', locality: 'TALAWANDA CSD 0909' }, withheld: '600' });
export const hillsdaleToTalawanda = () => ohioInStateMoveFixture({ prior: hillsdale, current: talawanda, through: '2025-07-31',
  withheldFor: { code: '0302', locality: 'HILLSDALE LSD 0302' }, withheld: '1000' });

/** Semi-monthly pay dates (the 15th and the last day of each month) of a 365-day year. */
export function semiMonthlyPayDates(year = 2025): string[] {
  const dates: string[] = [];
  for (let month = 0; month < 12; month += 1) {
    const last = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
    dates.push(`${year}-${String(month + 1).padStart(2, '0')}-15`, last);
  }
  return dates;
}
/** Spec: state/oh-sd-100-district-register.yaml#in-ohio-move-specific-payroll. Replaces the move's
 * proration confirmation with every dated pay check of the W-2s (fictional originals). */
export function withSpecificPayroll(input: SchoolDistrictFixtureInput, checks: ReadonlyArray<{ paidOn: string; grossWages: string; w2Index?: number }>): SchoolDistrictFixtureInput {
  const move: unknown = Reflect.get(input.ohioSchoolDistrict, 'inOhioMove');
  const priorHome = move !== null && typeof move === 'object' ? Reflect.get(move, 'priorHome') : undefined;
  if (priorHome === undefined) throw new Error('Fictional move originals missing');
  Object.assign(input.ohioSchoolDistrict, { inOhioMove: {
    method: 'specific_payroll', sourceReference: 'PRIVATE-ACTUAL-MOVE-AND-PAY-RECORDS', allOriginalPayrollIncludedConfirmed: true, priorHome,
    payrollOriginals: checks.map((check, index) => {
      const w2 = input.w2s[check.w2Index ?? 0];
      if (!w2) throw new Error('Fictional pay check W-2 missing');
      return { sourceReference: `PRIVATE-PAY-STUB-${index + 1}`, payrollId: `PRIVATE-PAYROLL-${index + 1}`, w2Index: check.w2Index ?? 0,
        employer: { name: w2.employer.name, ein: w2.employer.ein }, paidOn: check.paidOn, grossWages: check.grossWages };
    }),
  } });
  bindSchoolDistrictFixture(input);
  return input;
}
