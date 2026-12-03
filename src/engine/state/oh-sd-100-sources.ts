/** Spec: state/oh-sd-100-sources.yaml. Finite actual sources, never payment/rate overrides. */
import Decimal from 'decimal.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { hasOrdinaryOhioSchoolWageSources } from '@/models/ohio-ordinary-bank-interest.js';
import { calculateFederalTax } from '@/engine/federal.js';
import { readW2StateLocalRows } from '@/engine/forms/w2-state-local.js';
import type { TaxYearInput } from '@/models/inputs.js';
import type { CalculatedLine, TaxReturnResult } from '@/models/outputs.js';
import { OhioResidencyFactsSchema, type OhioResidencyFacts } from '@/models/ohio-residency.js';
import { OhioSchoolDistrictFactsSchema } from '@/models/ohio-school-district.js';
import { redactReviewIdentifiers } from '@/pdf/redact-review-identifiers.js';
import { AuditTrail } from '@/utils/audit.js';
import { buildOhioPaymentSource } from './oh-payment-source.js';
import { calculateOhioResidentReturn, type OhioResidentReturnInput } from './oh-return.js';
import { calculateOhioSDResidentIncome, type OhioSDResidentIncomeResult, type OhioSDResidentIncomeInput } from './oh-sd-100-resident-income.js';
import { calculateOhioSD100, type SchoolDistrictEntry } from './oh-sd-100.js';
import { calculateOhioITSD2210, type EstimatedPaymentEntry } from './oh-it-sd-2210.js';
import { lookupOhioSchoolDistrictMetadata } from './oh-school-district-lookup.js';
import { isOhio2025RegisteredDistrictName, lookupOhio2025RegisteredDistrict, printedLocalityIdentifiesOhio2025District, type Ohio2025RegisteredDistrict } from './oh-sd-100-district-register.js';
import { ownsOhioPendingFederalResult, readOhioCurrentFederalCalculation, type OhioCurrentFederalCalculation } from './oh-source-adapter-invocation.js';

function fail(message: string): never { throw new Error(`Ohio actual school district sources: ${message}`); }
function stable(value: unknown): unknown {
  if (Decimal.isDecimal(value)) return value.toString();
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)]));
  return value;
}
function digest(value: unknown): string { return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(stable(value))))); }
/** Spec: state/oh-school-source-material-equality.yaml. Durable commitments keep SHA256. */
function sameSourceMaterial(left: unknown, right: unknown): boolean {
  return JSON.stringify(stable(left)) === JSON.stringify(stable(right));
}
export function ohioOriginalFederalSources(input: TaxYearInput) {
  const { ohioResidency: _r, ohioPayments: _p, ohioSchoolDistrict: _s, ohioReturnHeaderSources: _header, scheduleBPartThree: _scheduleB, ...original } = input;
  return original;
}
function actualDate(value: string): string {
  const stamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== value) fail('a real source calendar date is required');
  return value;
}
function normalized(value: string): string { return value.trim().replace(/\s+/g, ' ').toUpperCase(); }
function actualSsn(value: string): string {
  const result = value.replace(/[\s-]/g, '');
  if (!/^\d{9}$/.test(result)) fail('actual owner/account identity is required');
  return result;
}
/** Bound exact addition/multiplication by actual digits/scale/count, not a money cap. */
export function exactOhioSchoolArithmetic(input: unknown): typeof Decimal {
  let integerDigits = 1, scale = 0, count = 0;
  const visit = (value: unknown) => {
    if (typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value)) {
      const [whole = '', fraction = ''] = value.replace(/^-/, '').split('.');
      integerDigits = Math.max(integerDigits, whole.length); scale = Math.max(scale, fraction.length); count += 1;
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value !== null && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(input);
  return Decimal.clone({ precision: integerDigits + scale + String(count + 1).length + 32, rounding: Decimal.ROUND_HALF_UP });
}
/** Adapter-owned synchronous handoff; never part of the durable school projection. */
export interface OhioSchoolSourceHandoff {
  readonly w2: {
    readonly input: TaxYearInput;
    readonly rows: readonly (ReturnType<typeof readW2StateLocalRows> | undefined)[];
  };
  reviewedFederal?: TaxReturnResult;
  residency?: { original: TaxYearInput['ohioResidency']; facts: OhioResidencyFacts };
  payment?: {
    original: TaxYearInput['ohioPayments'];
    projection: ReturnType<typeof buildOhioPaymentSource>;
  };
}

export interface OhioSchoolDistrictSourceProjection {
  readonly methodVersion: 'oh-2025-sd100-ordinary-sources-v1' | 'oh-2025-sd100-part-year-payroll-sources-v1' | 'oh-2025-sd100-timely-balance-sources-v1' | 'oh-2025-sd100-in-ohio-move-proration-v1' | 'oh-2025-sd100-in-ohio-move-specific-payroll-v1';
  readonly sourceDigest: string;
  /** Same-original remittance is settlement evidence, never another line12 credit. */
  readonly remainingTaxPayment?: {
    readonly status: 'no_remaining_tax' | 'unpaid' | 'expected_payment' | 'actual_payment';
    readonly balanceOnReturn: Decimal;
    readonly actualPaymentApplied: Decimal;
    readonly outstandingTaxBalance: Decimal;
  };
  /** Spec: state/oh-sd-100-district-register.yaml. The one taxing district of
   * residence; absent for a verified non-taxing residence (no page-3 column). */
  readonly district?: SchoolDistrictEntry;
  /** Spec: state/oh-sd-100-district-register.yaml#in-ohio-move. Present only for a verified
   * in-Ohio move: the page-3 columns in calendar order (taxing districts only). */
  readonly districts?: readonly SchoolDistrictEntry[];
  /** In-Ohio move only: each district of the calendar with its official days and factor. */
  readonly residencySchedule?: ReadonlyArray<{ readonly district: Ohio2025RegisteredDistrict; readonly from: string; readonly through: string; readonly residentDays: number; readonly residencyFactor: Decimal }>;
  readonly residentIncome: OhioSDResidentIncomeResult;
  readonly sdWithholding: Decimal;
  readonly estimatedPayments: Decimal;
  readonly estimatedPaymentSchedule: EstimatedPaymentEntry[];
  readonly priorYearTaxLiability?: Decimal;
  readonly priorYearTimelyFiled: boolean;
  readonly creditCarryforward: Decimal;
  readonly lines: CalculatedLine[];
}

/** Independent replay of all three actual Ohio packets. Reading never updates a snapshot. */
export function buildOhioSchoolDistrictSource(
  input: TaxYearInput, federal: TaxReturnResult, ohio: OhioResidentReturnInput,
  currentFederal?: OhioCurrentFederalCalculation,
  sourceHandoff?: OhioSchoolSourceHandoff,
): OhioSchoolDistrictSourceProjection {
  const parsed = OhioSchoolDistrictFactsSchema.safeParse(input.ohioSchoolDistrict);
  if (!parsed.success) fail(`complete confirmed actual source facts required (${parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ')})`);
  const facts = parsed.data;
  if (facts.taxYear !== 2025 || input.taxpayer.taxYear !== 2025 || federal.taxYear !== 2025 || ohio.taxYear !== 2025) fail('only the actual2025 school district year method is available');
  // Spec: state/oh-sd-100-district-register.yaml#married-filing-jointly. Booklet: the filing status "must be the same as your
  // federal income tax filing status"; a joint federal return files a joint Ohio return, one SD 100 for the couple.
  const married = input.taxpayer.filingStatus === 'married_filing_jointly';
  if (married ? federal.filingStatus !== 'married_filing_jointly' || ohio.filingStatus !== 'married_filing_jointly' || !input.taxpayer.spouse
    : input.taxpayer.filingStatus !== 'single' || federal.filingStatus !== 'single' || ohio.filingStatus !== 'single' || input.taxpayer.spouse) fail('the first single primary ordinary cohort requires its separate actual owner method');
  const Exact = exactOhioSchoolArithmetic(input);
  const money = (value: string, role: string, whole = false): Decimal => {
    if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) fail(`actual ${role} amount is unknown or invalid`);
    const result = new Exact(value);
    if (!result.isFinite() || result.isNegative() || whole && !result.isInteger()) fail(`actual ${role} needs the separate cents/printed-rounding method; this first method uses whole dollars`);
    return result;
  };
  const person = input.taxpayer.primary;
  const sourceOwner = facts.owner.originalTaxpayer;
  if (normalized(sourceOwner.firstName) !== normalized(person.firstName) || normalized(sourceOwner.lastName) !== normalized(person.lastName)
      || actualSsn(sourceOwner.ssn) !== actualSsn(person.ssn) || sourceOwner.dateOfBirth !== person.dateOfBirth) fail('current owner identity or birth date differs from actual originals');
  const birth = actualDate(sourceOwner.dateOfBirth);
  if (birth > '2025-12-31' || birth <= '1960-12-31') fail('actual age65/senior or invalid birth date needs its separate cohort');
  const spouseSource = facts.spouse, spousePerson = input.taxpayer.spouse;
  if (married !== (spouseSource !== undefined)) fail('a joint return needs the spouse identity source, and only a joint return has one');
  if (married) {
    const actual = spouseSource?.originalTaxpayer;
    if (!actual || !spousePerson || normalized(actual.firstName) !== normalized(spousePerson.firstName) || normalized(actual.lastName) !== normalized(spousePerson.lastName)
        || actualSsn(actual.ssn) !== actualSsn(spousePerson.ssn) || actual.dateOfBirth !== spousePerson.dateOfBirth) fail('current spouse identity or birth date differs from actual originals');
    const spouseBirth = actualDate(actual.dateOfBirth);
    if (spouseBirth > '2025-12-31' || spouseBirth <= '1960-12-31') fail('a spouse aged 65 or older (senior credit) or with an invalid birth date needs the separate senior cohort');
    if (input.taxpayer.dependents.length) fail('a married couple\'s dependents need their separate method');
    if (facts.partYearWageSources || facts.inOhioMove) fail('a married couple\'s move or part-year calendar needs its separate method');
  }
  const original = ohioOriginalFederalSources(input);
  if (!sameSourceMaterial(facts.originalFederalSources, original)) fail('current private original snapshot is missing or changed');
  const ownsPending = ownsOhioPendingFederalResult(input, federal, currentFederal);
  const currentSource = ownsPending && sourceHandoff?.w2.input === input ? sourceHandoff : undefined;
  const knownResidency = currentSource?.residency;
  // The residency adapter already compared these facts to the same frozen originals.
  const verifiedResidency = knownResidency && knownResidency.original === input.ohioResidency
    ? knownResidency.facts : undefined;
  const resident = verifiedResidency ?? OhioResidencyFactsSchema.safeParse(input.ohioResidency).data;
  if (!resident || !input.ohioPayments) fail('independent actual Ohio residency and IT1040 payment sources are required');
  if (resident.taxYear !== 2025 || resident.schoolDistrictStatus !== 'actual_district_sources_required'
      || resident.allFederalSourcesIncludedConfirmed !== true || resident.noBusinessIncomeConfirmed !== true
      || (!verifiedResidency && !sameSourceMaterial(resident.originalFederalSources, original))) fail('current actual Ohio full-residency source confirmation/snapshot differs');
  const owner = married ? resident.owners.find(row => row.accountHolder === 'primary') : resident.owners[0], partYear = facts.partYearWageSources;
  if (resident.owners.length !== (married ? 2 : 1) || !owner || owner.accountHolder !== 'primary'
      || owner.status !== (partYear ? 'part_year_resident' : 'full_year_resident')) fail('actual source method must match the primary Ohio residency status');
  // Booklet p.59: the guidance "assumes that if you are filing jointly, you and your spouse have the same dates of residency".
  const spouseResident = married ? resident.owners.find(row => row.accountHolder === 'spouse') : undefined;
  const calendar = (row: typeof owner) => [...row.periods].sort((a, b) => a.from.localeCompare(b.from)).map(period => [period.from, period.to, period.domicileState]);
  if (married && (!spouseResident || spouseResident.status !== owner.status || !sameSourceMaterial(calendar(spouseResident), calendar(owner))))
    fail('spouses with different residence calendars need their separate method (joint filers with different dates of residency)');
  if (partYear) {
    const periods = [...owner.periods].sort((a,b) => a.from.localeCompare(b.from));
    if (periods.length !== 2 || periods[0]?.from !== '2025-01-01' || periods[0]?.to !== '2025-07-31' || periods[0]?.domicileState !== 'OH'
        || periods[1]?.from !== '2025-08-01' || periods[1]?.to !== '2025-12-31' || periods[1]?.domicileState !== 'VA') fail('the separately supported complete212-day OH/153-day VA calendar is required');
  } else {
  let ohioCursor = '2025-01-01';
  for (const period of [...owner.periods].sort((a, b) => a.from.localeCompare(b.from))) {
    const from = actualDate(period.from), through = actualDate(period.to);
    if (from !== ohioCursor || through < from || through > '2025-12-31' || period.domicileState !== 'OH') fail('actual full-year Ohio residence calendar is incomplete or contradictory');
    ohioCursor = new Date(Date.parse(`${through}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  }
  if (ohioCursor !== '2026-01-01') fail('actual complete full-year Ohio residency is required');

  }

  // Spec: state/oh-sd-100-district-register.yaml#stale-confirmations. Earned-income districts tax net
  // self-employment earnings (SD 100 line 30), so any current business original contradicts the confirmation.
  const crypto = input.cryptoIncome;
  const selfEmployment = [input.scheduleC !== undefined && 'Schedule C', input.scheduleF !== undefined && 'Schedule F', (input.form1099Nec?.length ?? 0) > 0 && '1099-NEC',
    (input.form1099K?.length ?? 0) > 0 && '1099-K', (input.scheduleK1?.length ?? 0) > 0 && 'Schedule K-1',
    crypto !== undefined && (crypto.isMiningBusiness || crypto.isStakingBusiness || crypto.nftTransactions.some(row => row.isBusiness)) && 'business crypto activity'].filter(Boolean);
  if (selfEmployment.length) fail(`the saved return has ${selfEmployment.join(', ')} originals that contradict the confirmed no self-employment income; net self-employment earnings (SD 100 line 30) need their separate source method`);
  // Presence of any other actual original requires its own method, even a zero.
  const otherArrays = ['form1099Div','form1099B','form1099DA','form1099Nec','form1099Misc','form1099G','form1099OID',
    'formW2G','form1099K','form1099C','form1099SA','form1099Q','formSSA1099','formRRB1099','scheduleK1','scheduleK1Form1041','rentalProperties',
    'homeSales','form6252','form8814','form8824','savingsBondRedemptions'] as const;
  for (const key of otherArrays) {
    const value = Reflect.get(input, key);
    if (value !== undefined && (!Array.isArray(value) || value.length > 0)) fail('the finite ordinaryW2-only source method does not support other income/local originals');
  }
  if (input.form4797 !== undefined || input.form6781 !== undefined) fail('the finite ordinaryW2-only source method does not support other income/local originals');
  if (input.scheduleC || input.scheduleF || input.form4137 || input.form8919 || input.form4137ByOwner || input.form2555 || input.foreignTaxElection) fail('business/SE or special wage originals need their separate source method');
  // Spec: state/oh-sd-100-district-register.yaml#non-wage-income-bases. Ordinary bank interest and code 7
  // pensions only; each original row is checked box by box and needs its own classification.
  const interestRows = input.form1099Int ?? [], pensionRows = input.form1099R ?? [];
  const zeroOrAbsent = (value: string | undefined) => value === undefined || (/^\d+(?:\.\d+)?$/.test(value.trim()) && new Exact(value).isZero());
  let actualInterest = new Exact(0), actualPensions = new Exact(0), pensionStateWithholding = new Exact(0);
  if (married && (interestRows.length || pensionRows.length)) fail('a married couple\'s non-W-2 income needs its separate method');
  if (interestRows.length !== 0 !== (facts.income.ordinaryInterest1099IntConfirmed === true)) fail('actual 1099-INT originals and their interest classification confirmation must agree');
  for (const row of interestRows) {
    if (row.taxYear !== 2025 || row.accountHolder !== 'primary' || ![row.earlyWithdrawalPenalty, row.usSavingsBondInterest, row.foreignTaxPaid, row.taxExemptInterest,
      row.privateActivityBondInterest, row.paDirectObligationInterest, row.stateWithheld].every(zeroOrAbsent) || row.privateActivityBondFacts !== undefined
      || (row.state !== undefined && row.state.trim() !== '' && !zeroOrAbsent(row.stateWithheld))) fail('a 1099-INT must be the primary owner\'s 2025 ordinary taxable interest only');
    actualInterest = actualInterest.plus(money(row.interestIncome, '1099-INT interest'));
  }
  if (pensionRows.length !== 0 !== (facts.income.retirement1099RCodeSevenConfirmed === true)) fail('actual 1099-R originals and their pension classification confirmation must agree');
  for (const row of pensionRows) {
    const gross = money(row.grossDistribution, '1099-R gross distribution');
    if (row.taxYear !== 2025 || row.accountHolder !== 'primary' || row.distributionCode !== '7' || row.taxableAmountNotDetermined !== false
      || row.taxableAmount === undefined || !money(row.taxableAmount, '1099-R taxable amount').eq(gross) || !zeroOrAbsent(row.localTaxWithheld)
      || !zeroOrAbsent(row.capitalGainIncluded) || !zeroOrAbsent(row.rothConversionAmount) || !zeroOrAbsent(row.qualifiedCharitableDistribution)
      || !zeroOrAbsent(row.employeeContributions) || (!zeroOrAbsent(row.stateWithheld) && normalized(row.state ?? '') !== 'OH')) fail('a 1099-R must be the primary owner\'s 2025 fully taxable code 7 normal distribution without school district withholding');
    actualPensions = actualPensions.plus(gross);
    if (row.stateWithheld !== undefined) pensionStateWithholding = pensionStateWithholding.plus(money(row.stateWithheld, '1099-R Ohio withholding'));
  }
  if ((interestRows.length || pensionRows.length) && (partYear || facts.inOhioMove)) fail('other income with a move or part-year calendar needs its separate method');
  if ((!input.w2s.length && !pensionRows.length) || facts.w2Sources.length !== input.w2s.length) fail('complete actual W2 coverage is required');
  // Spec: state/oh-school-header-same-invocation.yaml#owned-school-w2-row-replay.
  // The same immutable input fixes the original packet at each W-2 index.
  const currentW2Rows = currentSource?.w2.rows;
  let actualWages = new Exact(0), spouseWages = new Exact(0), stateWithholding = new Exact(0), schoolWithholding = new Exact(0);
  const coveredW2s = new Set<number>();
  for (const coverage of facts.w2Sources) {
    if (coveredW2s.has(coverage.w2Index)) fail('duplicate actual W2 source coverage');
    coveredW2s.add(coverage.w2Index);
    const w2 = input.w2s[coverage.w2Index];
    if (!w2 || w2.taxYear !== 2025) fail('actual W2 year or indexed original is missing');
    if (w2.accountHolder !== 'primary' && !(married && w2.accountHolder === 'spouse')) fail('actual W2 owner differs');
    if (!w2.stateLocalSources) fail('complete current actual W2 original packet is required');
    if (coverage.box14SchoolDistrictReporting.status !== 'none') fail('actual box14 school reporting is unknown or requires its separate method');
    if (w2.box12CodeQ !== undefined && money(w2.box12CodeQ, 'Box 12 Code Q').gt(0)) fail('reported combat pay requires its separate military compensation method');
    if (w2.militaryService?.activeDuty || money(w2.allocatedTips ?? '', 'allocated tips').gt(0)) fail('special ordinary wage/tip or military method is unsupported');
    const checked = currentW2Rows?.[coverage.w2Index]
      ?? readW2StateLocalRows(input, coverage.w2Index, w2.stateLocalSources);
    actualWages = actualWages.plus(money(w2.wages, 'W2 wages'));
    if (w2.accountHolder === 'spouse') spouseWages = spouseWages.plus(money(w2.wages, 'W2 wages'));
    for (const row of checked.stateRows) {
      if (row.state === 'OH') stateWithholding = stateWithholding.plus(row.withheld.toString());
      else if (row.withheld.gt(0)) fail('other-state wage withholding/credit requires its separate actual income method');
    }
    if (coverage.localRows.length !== checked.localRows.length) fail('every actual printed local row needs complete classification coverage');
    const seenPositions = new Set<number>();
    for (const declared of coverage.localRows) {
      if (seenPositions.has(declared.printedRow)) fail('duplicate actual local row coverage');
      seenPositions.add(declared.printedRow);
      const actual = w2.stateLocalSources.localRows.find(row => row.printedRow === declared.printedRow);
      if (!actual || actual.localityNameStatus !== 'reported' || !actual.localityName.trim()) fail('actual local row/name is unknown or unreported');
      const localName = normalized(actual.localityName);
      if (declared.classification === 'municipal') {
        if (partYear) fail('actual part-year municipal originals require their separately supported composition');
        const municipalCode = localName.match(/^(R\d{3,4})(?:\b|$)/)?.[1];
        // Spec: state/oh-sd-100-district-register.yaml#municipal-city-name (adversarial F5). The SD 100 ignores city income
        // tax rows (booklet p.57 lists only school district withholding). A row printing the city name, declared with that
        // name, is municipal when it names no school district (no four-digit code, no SD/LSD/CSD/EVSD/PSD/JVSD word).
        const cityName = !municipalCode && declared.municipalityCode !== undefined && normalized(declared.municipalityCode) === localName
          && !/\d{4}|\b(?:SD|LSD|CSD|EVSD|PSD|JVSD|SCHOOL)\b/u.test(localName);
        if ((!municipalCode && !cityName) || !declared.municipalityCode || (municipalCode !== undefined && normalized(declared.municipalityCode) !== municipalCode) || declared.districtCode !== undefined) fail('actual municipal local row classification contradicts its original');
      } else if (declared.classification === 'school_district') {
        // Spec: state/oh-sd-100-district-register.yaml#non-taxing-erroneous-withholding.
        // The W-2 row names the withholding district only; residence comes from the calendar.
        const withheldFor = declared.districtCode === undefined ? undefined : lookupOhio2025RegisteredDistrict(declared.districtCode);
        if (!withheldFor || !withheldFor.taxing || declared.municipalityCode !== undefined
            || (partYear && withheldFor.code !== '0302')
            || !printedLocalityIdentifiesOhio2025District(withheldFor, localName)) fail('actual local school district row does not identify the selected district');
        // Spec: state/oh-sd-100-district-register.yaml#withholding-cents. Booklet p.5/p.57: each Schedule of
        // School District Withholding amount is rounded to the nearest dollar before line 11 sums them.
        schoolWithholding = schoolWithholding.plus(money(actual.withheld, 'school local withholding', partYear !== undefined).toDecimalPlaces(0, Decimal.ROUND_HALF_UP));
      } else fail('unresolved actual local row classification needs its separate method');
    }
  }
  // The admitted joint cohort is both spouses' own W-2s; a one-earner couple is a separate, untested shape.
  if (married && !(['primary', 'spouse'] as const).every(holder => input.w2s.some(w2 => w2.accountHolder === holder))) fail('a joint return needs a W-2 for each spouse in this method');
  let residentWages = actualWages;
  if (partYear) {
    if (input.w2s.length !== 1) fail('the actual part-year payroll method requires one complete ordinary W2');
    const homes = [...partYear.residenceOriginals].sort((a,b) => a.from.localeCompare(b.from));
    for (let index = 0; index < homes.length; index += 1) {
      const home = homes[index], domicile = [...owner.periods].sort((a,b) => a.from.localeCompare(b.from))[index];
      const districtPeriod = [...facts.residence.periods].sort((a,b) => a.from.localeCompare(b.from))[index];
      if (!home || !domicile || !districtPeriod || actualDate(home.from) !== domicile.from || actualDate(home.through) !== domicile.to
          || home.domicileState !== domicile.domicileState || normalized(home.originalAddress.state) !== home.domicileState
          || districtPeriod.from !== home.from || districtPeriod.through !== home.through
          || districtPeriod.districtCode !== (home.domicileState === 'OH' ? '0302' : '9999')) fail('complete actual physical-home, Ohio domicile and school calendars differ');
    }
    if (facts.residence.periods.length !== 2 || !homes[0] || !sameSourceMaterial(homes[0].originalAddress, facts.residence.originalAddress)
        || !sameSourceMaterial(homes[0].originalAddress, facts.residence.lookup.originalAddress)) fail('actual Ohio home and independent lookup originals differ');
    const w2 = input.w2s[0];
    if (!w2?.stateLocalSources) fail('actual current part-year W2 originals required');
    const seenIds = new Set<string>(), seenReferences = new Set<string>();
    const stateTotals = new Map<string,{wages:Decimal;withheld:Decimal}>();
    let gross = new Exact(0), fitw = new Exact(0), districtWages = new Exact(0), districtCash = new Exact(0);
    residentWages = new Exact(0);
    for (const row of partYear.payrollOriginals) {
      const identity = row.originalTaxpayer;
      if (row.w2Index !== 0 || row.taxYear !== 2025 || row.accountHolder !== 'primary' || normalized(identity.firstName) !== normalized(person.firstName)
          || normalized(identity.lastName) !== normalized(person.lastName) || actualSsn(identity.ssn) !== actualSsn(person.ssn) || identity.dateOfBirth !== person.dateOfBirth
          || normalized(row.employer.name) !== normalized(w2.employer.name) || row.employer.ein.replace(/[-\s]/g,'') !== w2.employer.ein.replace(/[-\s]/g,'')) fail('actual payroll owner/year/index/employer differs from current originals');
      const id = normalized(row.payrollId), reference = normalized(row.sourceReference);
      if (seenIds.has(id) || seenReferences.has(reference)) fail('duplicate actual payroll identity');
      seenIds.add(id); seenReferences.add(reference);
      const paid = actualDate(row.paidOn), from = actualDate(row.serviceFrom), through = actualDate(row.serviceThrough);
      const home = homes.find(value => paid >= value.from && paid <= value.through);
      if (!home || from < home.from || through > home.through || from > through || through > paid || row.serviceState !== home.domicileState
          || row.noOhioServicesOutsideOhioConfirmed !== true) fail('actual paid and performed services must agree with their complete home interval; VA has no Ohio services');
      const wages = money(row.grossWages,'original payroll gross',true), withheld = money(row.federalWithheld,'original payroll federal withholding',true);
      gross = gross.plus(wages); fitw = fitw.plus(withheld);
      if (home.domicileState === 'OH') residentWages = residentWages.plus(wages);
      const states = new Set<string>(); let stateWages = new Exact(0);
      for (const state of row.stateRows) {
        if (states.has(state.state) || state.state !== home.domicileState) fail('actual payroll state reporting contradicts its performed services/home');
        states.add(state.state);
        const amount = money(state.wages,'payroll state wages',true), cash = money(state.withheld,'payroll state withholding',true);
        stateWages = stateWages.plus(amount);
        const prior = stateTotals.get(state.state) ?? {wages:new Exact(0),withheld:new Exact(0)};
        stateTotals.set(state.state,{wages:prior.wages.plus(amount),withheld:prior.withheld.plus(cash)});
      }
      if (!stateWages.eq(wages)) fail('actual payroll wages and printed state wages differ');
      const school = row.schoolReporting;
      if (home.domicileState === 'OH') {
        if (school.status !== 'reported' || school.districtCode !== '0302' || !money(school.wages,'payroll school wages',true).eq(wages)) fail('actual resident payroll school wages are incomplete or contradict the selected district');
        districtWages = districtWages.plus(wages); districtCash = districtCash.plus(money(school.withheld,'payroll school withholding',true));
      } else if (school.status !== 'none') fail('actual VA payroll has unsupported school reporting');
    }
    if (!gross.eq(money(w2.wages,'current original wages',true)) || !fitw.eq(money(w2.federalWithheld,'current original federal withholding',true))) fail('complete actual annual payroll originals do not reconcile to current W2');
    const rawStates = new Map<string,{wages:Decimal;withheld:Decimal}>();
    for (const row of w2.stateLocalSources.stateRows) {
      const prior = rawStates.get(row.state) ?? {wages:new Exact(0),withheld:new Exact(0)};
      rawStates.set(row.state,{wages:prior.wages.plus(money(row.wages,'original state wages',true)),withheld:prior.withheld.plus(money(row.withheld,'original state withholding',true))});
    }
    if (stateTotals.size !== rawStates.size || [...rawStates].some(([state,total]) => {
      const actual = stateTotals.get(state); return !actual || !actual.wages.eq(total.wages) || !actual.withheld.eq(total.withheld);
    })) fail('complete actual payroll state wages/withholding differ from current original rows');
    let localWages = new Exact(0);
    for (const coverage of facts.w2Sources) for (const local of coverage.localRows) if (local.classification === 'school_district') {
      const row = w2.stateLocalSources.localRows.find(value => value.printedRow === local.printedRow);
      if (!row) fail('actual printed school wage original missing'); localWages = localWages.plus(money(row.wages,'original school wages',true));
    }
    if (!districtWages.eq(localWages) || !districtCash.eq(schoolWithholding)) fail('actual payroll district wages/cash do not reconcile to separately classified current local originals');
  }
  // A joint return classifies each spouse's own W-2 wages on that spouse's owner row (full year, so resident = federal).
  const ownerRows = married && spouseResident ? [{ row: owner, wages: actualWages.minus(spouseWages), resident: actualWages.minus(spouseWages) }, { row: spouseResident, wages: spouseWages, resident: spouseWages }]
    : [{ row: owner, wages: actualWages, resident: residentWages }];
  for (const { row, wages: ownerWages, resident: ownerResident } of ownerRows) {
    if ((row.stateAdditions?.length ?? 0) || (row.stateDeductions?.length ?? 0)) fail('actual owner state adjustment source rows require their separate method');
    if (row.amounts) {
      for (const [category, amounts] of Object.entries(row.amounts)) {
        const expected = category === 'wages' ? ownerWages : category === 'interestDividends' ? actualInterest : category === 'pensions' ? actualPensions : new Exact(0);
        if (!new Exact(amounts.federalAmount).eq(expected) || !new Exact(amounts.residentAmount).eq(category === 'wages' ? ownerResident : expected)
            || !new Exact(amounts.nonresidentOhioAmount).isZero()) fail('actual Ohio owner income classification contradicts current W2 originals');
      }
    }
  }
  const fresh = readOhioCurrentFederalCalculation(input, currentFederal) ?? calculateFederalTax(input);
  if (ownsPending) {
    // The residency check already traversed this exact owned result if the handoff matches.
    if (currentSource?.reviewedFederal !== fresh) JSON.stringify(stable(redactReviewIdentifiers(fresh)));
  } else if (!sameSourceMaterial(redactReviewIdentifiers(fresh), redactReviewIdentifiers(federal))) {
    fail('saved federal result is stale, not the fresh current original calculation');
  }
  const wages = actualWages.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  // Ohio MAGI here: wages plus ordinary interest plus taxable pensions (no adjustments), in whole dollars.
  const magi = actualWages.plus(actualInterest).plus(actualPensions).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  // IT 1040 line 1 is federal AGI rounded to the dollar, so cents W-2 wages reconcile at the dollar (booklet p.5).
  if (!fresh.totalWages.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).eq(wages) || !fresh.agi.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).eq(magi) || !fresh.adjustmentsToIncome.isZero()) fail('actual ordinary compensation and fresh federal income do not reconcile; other income/adjustments need their source method');
  // Spec: state/oh-cents-source-rounding.yaml (Ohio lane). IT 1040 line 1 is the fresh federal AGI rounded once to the dollar;
  // the adapter now carries that rounded amount, so the school source accepts the one rounding rule (or the exact AGI).
  const ohioAgi = new Exact(ohio.federalAgi);
  if (!(ohioAgi.eq(fresh.agi) || ohioAgi.eq(fresh.agi.toDecimalPlaces(0, Decimal.ROUND_HALF_UP))) || ohio.exemptions !== (married ? 2 : 1) + input.taxpayer.dependents.length || ohio.isSenior === true) fail('actual Ohio input contradicts current original income/age/owner');

  const p = facts.payments, account = p.account, timing = p.currentTiming;
  if (married && (p.paymentRows.length || p.priorReturn.status !== 'no_return' || p.priorCreditCarryforward.status !== 'none' || p.remainingTaxPayment.status === 'actual_payment'))
    fail('joint SD 100 estimated, prior-year and balance payment accounts need their separate married method');
  const asOf = actualDate(timing.asOfDate), valued = actualDate(timing.kind === 'filed' ? timing.filedDate : timing.expectedDate);
  if (timing.kind === 'filed' ? valued > asOf : valued < asOf) fail('actual filed/expected timing contradicts the as-of date');
  const late = valued > '2026-04-15';
  // A withholding-only original with no balance or outgoing election accrues no late-payment interest.
  // Current state and school returns must each validate their own settlement.
  const itTiming = input.ohioPayments?.currentTiming;
  const lateRefund = late && hasOrdinaryOhioSchoolWageSources(input) && itTiming?.kind === 'expected'
    && itTiming.expectedDate === valued && itTiming.asOfDate === asOf && timing.kind === 'expected' && valued === asOf && valued <= '2026-12-31'
    && !married && !partYear && !facts.inOhioMove && input.w2s.length >= 1 && input.w2s.length <= 2
    && input.taxpayer.dependents.length === 0 && p.returnKind === 'original' && p.paymentRows.length === 0
    && p.priorCreditCarryforward.status === 'none' && p.remainingTaxPayment.status === 'no_remaining_tax'
    && p.filingExtension.kind === 'none' && p.paymentExtension.kind === 'none' && new Exact(p.refundDisposition.outgoingCarryforward).isZero();
  if (valued < '2026-01-01' || (late && !lateRefund)) fail('actual late/early endpoint timing needs its separate method');
  if (actualDate(account.asOfDate) !== asOf || account.taxYear !== 2025 || actualSsn(account.accountSsn) !== actualSsn(person.ssn)
      || normalized(account.accountName) !== normalized(`${person.firstName} ${person.lastName}`)) fail('actual SD account owner/year/as-of records contradict current sources');
  const lookup = facts.residence.lookup;
  if (!partYear && (!sameSourceMaterial(facts.residence.originalAddress, input.taxpayer.address) || !sameSourceMaterial(lookup.originalAddress, input.taxpayer.address)
      || normalized(input.taxpayer.address.state) !== 'OH')) fail('actual private residence/lookup address differs from current originals');
  // Spec: state/oh-sd-100-district-register.yaml#register. Unknown codes are not non-taxing.
  const residenceDistrict = lookupOhio2025RegisteredDistrict(lookup.districtCode);
  if (lookup.taxYear !== 2025 || actualDate(lookup.lookupDate) > asOf || !residenceDistrict
      || !isOhio2025RegisteredDistrictName(residenceDistrict, lookup.districtName)
      || (partYear && residenceDistrict.code !== '0302')) fail('actual year-specific official district lookup does not match the finite verified district');
  if (residenceDistrict.code === '0302') {
    const metadata = lookupOhioSchoolDistrictMetadata(2025, '0302');
    if (!metadata || metadata.taxType !== 'earned_income' || !new Exact(metadata.rate).eq('0.0125')) fail('verified official2025 district tax metadata unavailable');
  }
  // Spec: state/oh-sd-100-district-register.yaml#in-ohio-move.
  const move = facts.inOhioMove;
  let priorDistrict: Ohio2025RegisteredDistrict | undefined;
  if (move) {
    if (partYear) fail('an in-Ohio district move together with an Ohio part-year calendar needs its separate method');
    const prior = move.priorHome, priorLookup = prior.lookup;
    priorDistrict = lookupOhio2025RegisteredDistrict(priorLookup.districtCode);
    if (!priorDistrict || priorLookup.taxYear !== 2025 || actualDate(priorLookup.lookupDate) > asOf || !isOhio2025RegisteredDistrictName(priorDistrict, priorLookup.districtName)
        || !sameSourceMaterial(prior.originalAddress, priorLookup.originalAddress) || normalized(prior.originalAddress.state) !== 'OH'
        || sameSourceMaterial(prior.originalAddress, input.taxpayer.address)) fail('actual earlier Ohio home and its official district lookup do not match');
    const periods = [...facts.residence.periods].sort((a, b) => a.from.localeCompare(b.from));
    const through = actualDate(prior.through), next = new Date(Date.parse(`${through}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    if (actualDate(prior.from) !== '2025-01-01' || through >= '2025-12-31' || periods.length !== 2
        || periods[0]?.from !== prior.from || periods[0]?.through !== through || periods[0]?.districtCode !== priorDistrict.code
        || periods[1]?.from !== next || periods[1]?.through !== '2025-12-31' || periods[1]?.districtCode !== lookup.districtCode
        || priorDistrict.code === lookup.districtCode) fail('the school residence calendar must be the earlier home then the current home, one move between two different districts');
  } else if (!partYear && facts.residence.periods.some(period => period.districtCode !== lookup.districtCode)) fail('actual school residence calendar requires a different district method');
  // Spec: state/oh-sd-100-district-register.yaml#in-ohio-move-specific-payroll. Booklet p.57/59: wages
  // known by district are matched to it; each dated check belongs to the district of residence on its pay date.
  let movePay: Map<string, Decimal> | undefined;
  if (move?.method === 'specific_payroll') {
    const periods = [...facts.residence.periods].sort((a, b) => a.from.localeCompare(b.from));
    const perW2 = input.w2s.map(() => new Exact(0)), seenIds = new Set<string>(), seenReferences = new Set<string>();
    const pay = new Map<string, Decimal>(periods.map(period => [period.districtCode, new Exact(0)]));
    for (const check of move.payrollOriginals) {
      const w2 = input.w2s[check.w2Index], id = normalized(check.payrollId), reference = normalized(check.sourceReference);
      if (!w2 || seenIds.has(id) || seenReferences.has(reference)) fail('actual pay check W2 is missing or the check is duplicated');
      seenIds.add(id); seenReferences.add(reference);
      if (normalized(check.employer.name) !== normalized(w2.employer.name) || check.employer.ein.replace(/[-\s]/g, '') !== w2.employer.ein.replace(/[-\s]/g, '')) fail('actual pay check employer differs from its W2');
      const paid = actualDate(check.paidOn), period = periods.find(row => paid >= row.from && paid <= row.through);
      if (!period) fail('actual pay date falls outside the school residence calendar');
      const gross = money(check.grossWages, 'pay check gross wages');
      perW2[check.w2Index] = (perW2[check.w2Index] ?? new Exact(0)).plus(gross);
      pay.set(period.districtCode, (pay.get(period.districtCode) ?? new Exact(0)).plus(gross));
    }
    if (input.w2s.some((w2, index) => !(perW2[index] ?? new Exact(0)).eq(money(w2.wages, 'W2 wages')))) fail('actual pay checks do not add up to each W2 Box 1');
    movePay = pay;
  }
  // A joint couple shares the one confirmed school residence calendar; line 29 is both spouses' wages (booklet p.59).
  const schoolCalendar = facts.residence.periods.map(period => ({ from: period.from, through: period.through, districtCode: period.districtCode }));
  const incomeOwner = married ? 'joint' : 'primary';
  const residentIncomeSources: OhioSDResidentIncomeInput = {
    taxYear: 2025, districtCode: residenceDistrict.code, filingStatus: married ? 'married_filing_jointly' : 'single', annualMAGI: magi.toString(),
    residency: [{ owner: 'primary', periods: schoolCalendar }, ...(married ? [{ owner: 'spouse' as const, periods: schoolCalendar }] : [])],
    wages: { owner: incomeOwner, method: 'specific', residentAmount: residentWages.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString(), annual: { status: 'known', amount: wages.toString() } },
    selfEmployment: { owner: incomeOwner, method: 'specific', residentAmount: '0', annual: { status: 'known', amount: '0' } }, magiComponents: [],
  };
  // In-Ohio move: wages specifically identified from the dated checks, else booklet proration
  // of the annual wages by each district's residency factor.
  const moveIncome = (district: Ohio2025RegisteredDistrict, pay: Decimal | undefined): OhioSDResidentIncomeInput => ({ ...residentIncomeSources, districtCode: district.code,
    wages: pay === undefined ? { owner: 'primary', method: 'prorated', annualAmount: wages.toString(), specificIdentification: 'unavailable' }
      : { owner: 'primary', method: 'specific', residentAmount: pay.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString(), annual: { status: 'known', amount: wages.toString() } } });
  const moveDistricts = move && priorDistrict ? [priorDistrict, residenceDistrict].map(district => {
    const pay = movePay ? movePay.get(district.code) ?? fail('in-Ohio move district pay missing') : undefined;
    // The worksheet factor is days/365 truncated to four places, as the Department's calculator gives it.
    const sources = moveIncome(district, pay), income = calculateOhioSDResidentIncome(sources);
    return { district, sources, income, pay };
  }) : undefined;
  const residentIncome = moveDistricts
    ? (moveDistricts.find(row => row.district.taxing && row.district.taxType === 'earned_income') ?? moveDistricts.find(row => row.district.taxing) ?? moveDistricts[1])?.income ?? fail('in-Ohio move districts missing')
    : calculateOhioSDResidentIncome(residentIncomeSources);
  if (moveDistricts ? moveDistricts.reduce((sum, row) => sum + row.income.residentDays, 0) !== 365
    : partYear ? residentIncome.residentDays !== 212 || !residentIncome.residencyFactor.eq('0.5808') : residentIncome.residentDays !== 365 || !residentIncome.residencyFactor.eq(1)) fail('the actual365-day single district residency cohort is required');

  const paymentSources = buildOhioPaymentSource(input, input.ohioPayments);
  const itProjection: OhioResidentReturnInput = {
    ...ohio, schoolDistricts: [], residency: resident, ohioWithholding: new Decimal(stateWithholding.plus(pensionStateWithholding).toString()),
    estimatedPayments: paymentSources.estimatedPayments, estimatedPaymentSchedule: paymentSources.estimatedPaymentSchedule,
    priorYearTaxLiability: paymentSources.priorYearTaxLiability, priorYearTimelyFiled: paymentSources.priorYearTimelyFiled,
    useTax: paymentSources.useTax, creditCarryforward: paymentSources.creditCarryforward, donations: paymentSources.donations,
    latePaymentInterest: paymentSources.latePaymentInterest, computeUnderpaymentPenalty: true, underpaymentPenalty: undefined,
    paymentDatedSource: paymentSources.datedPayments ? paymentSources : undefined, paymentTaxCoverage: paymentSources.facts.remainingTaxPayment,
    paymentSourceDigest: paymentSources.sourceDigest,
  };
  const it = calculateOhioResidentReturn(itProjection);
  if (!it.itsd2210 || !it.itsd2210.line17_totalPenalty.isZero()) fail('separate IT1040 penalty/combined2210 allocation requires its successor method');
  if (!it.it1040.line3_ohioAgi.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).eq(magi) || !it.scheduleOfAdjustments.line14_totalAdditions.isZero() || !it.scheduleOfAdjustments.line47_totalDeductions.isZero()) fail('actual OhioMAGI adjustments require their separate ordinary source method');

  const confirmations = new Set<string>(), sourceIds = new Set<string>();
  const confirmationKey = (ssn: string, year: number, confirmation: string) => `${actualSsn(ssn)}:${year}:${confirmation.replace(/\s+/g, '').toUpperCase()}`;
  // One actual cash identity cannot be repurposed from IT1040 to SD100.
  for (const row of paymentSources.facts.paymentRows) confirmations.add(confirmationKey(row.original.accountSsn, row.original.taxYear, row.original.confirmationNumber));
  const remainingIT = paymentSources.facts.remainingTaxPayment;
  if (remainingIT.status === 'actual_payment') confirmations.add(confirmationKey(remainingIT.original.accountSsn, remainingIT.original.taxYear, remainingIT.original.confirmationNumber));
  const schedule: EstimatedPaymentEntry[] = [];
  const endpoints = ['2025-04-15', '2025-06-16', '2025-09-15', '2026-01-15'];
  let actualCash = new Exact(0);
  for (const row of p.paymentRows) {
    const receipt = row.original, date = actualDate(row.date), amount = money(row.amount, 'SD estimated payment', true);
    if (row.taxYear !== 2025 || receipt.taxYear !== 2025 || receipt.date !== row.date || receipt.returnType !== row.returnType
        || receipt.kind !== row.kind || !amount.eq(money(receipt.amount, 'original receipt', true))) fail('actual SD receipt year/type/date/amount contradicts its original');
    if (actualSsn(receipt.accountSsn) !== actualSsn(person.ssn) || normalized(receipt.accountName) !== normalized(`${person.firstName} ${person.lastName}`)) fail('actual payment account owner identity differs');
    if (date > asOf || date < '2025-01-01') fail('actual future payment date is outside the complete as-of account');
    if (!endpoints.includes(date)) fail('actual SD payment timing needs its separate dated method');
    const confirmation = confirmationKey(receipt.accountSsn, receipt.taxYear, receipt.confirmationNumber);
    if (sourceIds.has(normalized(row.sourceId)) || confirmations.has(confirmation)) fail('duplicate actual cash/receipt identity across the separate tax accounts');
    sourceIds.add(normalized(row.sourceId)); confirmations.add(confirmation);
    schedule.push({ date, amount: new Decimal(amount.toString()) }); actualCash = actualCash.plus(amount);
  }
  if (!actualCash.eq(money(account.estimatedPaymentsCredited, 'complete agency account estimated total', true))) fail('actual complete agency account payment totals do not reconcile');
  let priorLiability: Decimal | undefined, timely = false;
  const prior = p.priorReturn;
  if (prior.status === 'filed_return') {
    if (prior.taxYear !== 2024 || prior.districtCode !== (priorDistrict ?? residenceDistrict).code || prior.periodStart !== '2024-01-01' || prior.periodEnd !== '2024-12-31'
        || actualSsn(prior.accountSsn) !== actualSsn(person.ssn) || normalized(prior.accountName) !== normalized(`${person.firstName} ${person.lastName}`)) fail('actual prior twelve-month district return owner/year differs');
    const filed = actualDate(prior.filedDate);
    if (filed < '2025-01-01' || filed > asOf || filed > '2025-04-15') fail('actual prior timely filed original return needs separate treatment');
    if (money(prior.electedCreditCarryforward, 'prior carry election', true).gt(money(prior.line19, 'prior overpayment', true))) fail('actual prior election exceeds the filed overpayment');
    priorLiability = new Decimal(money(prior.line8, 'prior liability', true).toString()); timely = true;
  }
  let priorApplied = new Exact(0);
  const carry = p.priorCreditCarryforward;
  if (carry.status === 'actual_credit') {
    if (prior.status !== 'filed_return' || !timely || actualSsn(carry.accountSsn) !== actualSsn(person.ssn)
        || !money(carry.electedAmount, 'actual prior election', true).eq(prior.electedCreditCarryforward)) fail('actual prior filed election/current account credit does not reconcile');
    priorApplied = money(carry.availableForThisReturn, 'actual available prior credit', true);
    if (priorApplied.gt(carry.electedAmount)) fail('actual available prior credit exceeds the filed election');
    schedule.push({ date: '2025-04-15', amount: new Decimal(priorApplied.toString()) });
  } else if (prior.status === 'filed_return' && !money(prior.electedCreditCarryforward, 'prior carry election', true).isZero()) fail('actual prior elected credit availability is unknown');
  if (!priorApplied.eq(money(account.priorCreditApplied, 'actual agency prior credit applied', true))) fail('actual prior credit application does not reconcile with complete agency account');
  const estimates = actualCash.plus(priorApplied);
  // Spec: state/oh-sd-100-district-register.yaml. Full-year line 22 is line 5;
  // a non-taxing residence has no page-3 column and skips to line 11.
  const magiLessExemptions = Decimal.max(0, it.it1040.line3_ohioAgi.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).plus(it.scheduleOfAdjustments.line15_businessIncomeDeduction).minus(it.it1040.line4_exemptions));
  const district: SchoolDistrictEntry | undefined = !residenceDistrict.taxing ? undefined
    : residenceDistrict.taxType === 'earned_income'
      ? { districtNumber: residenceDistrict.code, taxType: 'earned_income', rate: residenceDistrict.rate.toFixed(4), residencyFactor: residentIncome.residencyFactor, ...(partYear ? {residentIncomeSources} : {}), wages: residentIncome.line29, netSelfEmployment: residentIncome.line30 }
      : { districtNumber: residenceDistrict.code, taxType: 'traditional', rate: residenceDistrict.rate.toFixed(4), residencyFactor: residentIncome.residencyFactor };
  // Specific identification, traditional base (booklet p.59): the net resident portion of line 5 is the
  // wages received while a resident less the exemption, which is not tied to a specific event and is
  // prorated by the district's residency factor.
  const specificLine22 = (pay: Decimal, income: OhioSDResidentIncomeResult) => new Decimal(Decimal.max(0,
    pay.minus(new Exact(it.it1040.line4_exemptions.toString()).times(income.residencyFactor.toString())).toDecimalPlaces(0, Decimal.ROUND_HALF_UP)).toString());
  // Prorated entries carry no specific-source worksheet; the calculator prorates line 32 by the same factor.
  const moveRows = moveDistricts?.map(row => ({ ...row, entry: !row.district.taxing ? undefined
    : row.district.taxType === 'earned_income'
      ? { districtNumber: row.district.code, taxType: 'earned_income' as const, rate: row.district.rate.toFixed(4), residencyFactor: row.income.residencyFactor,
          ...(row.pay ? { residentIncomeSources: row.sources } : {}), wages: row.income.line29, netSelfEmployment: row.income.line30 }
      : { districtNumber: row.district.code, taxType: 'traditional' as const, rate: row.district.rate.toFixed(4), residencyFactor: row.income.residencyFactor,
          ...(row.pay ? { specificResidentLine22: specificLine22(row.pay, row.income) } : {}) } }));
  const moveEntries: SchoolDistrictEntry[] | undefined = moveRows?.flatMap(row => row.entry ? [row.entry] : []);
  const districts: SchoolDistrictEntry[] = moveEntries ?? (district ? [district] : []);
  const districtTax = (row: Ohio2025RegisteredDistrict, income: OhioSDResidentIncomeResult, line22?: Decimal | string | number) => !row.taxing ? new Exact(0)
    : new Exact((row.taxType === 'earned_income' ? income.line33
      : Decimal.min(magiLessExemptions, line22 === undefined ? magiLessExemptions.times(income.residencyFactor).toDecimalPlaces(0, Decimal.ROUND_HALF_UP) : new Decimal(line22.toString()))).toString())
      .times(row.rate.toString()).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const expectedTax = moveRows ? moveRows.reduce((sum, row) => sum.plus(districtTax(row.district, row.income, row.entry?.taxType === 'traditional' ? row.entry.specificResidentLine22 : undefined)), new Exact(0)) : districtTax(residenceDistrict, residentIncome);
  const sd = calculateOhioSD100({ taxYear: 2025, ohioAgi: it.it1040.line3_ohioAgi, businessIncomeDeduction: it.scheduleOfAdjustments.line15_businessIncomeDeduction,
    exemptionAmount: it.it1040.line4_exemptions, isSenior: false, districts, sdWithholding: new Decimal(schoolWithholding.toString()),
    estimatedPayments: new Decimal(estimates.toString()), creditCarryforward: p.refundDisposition.outgoingCarryforward,
  });
  if (!sd.line8_totalTaxAfterCredits.eq(expectedTax)) fail('existing printed district calculation requires a separately exact arithmetic method');
  const safeCurrent = expectedTax.times('0.90').toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const safePrior = timely && priorLiability !== undefined ? new Exact(priorLiability.toString()) : undefined;
  const covered = (required: Decimal) => endpoints.every((endpoint, index) => {
    const fraction = new Exact(index + 1).div(4);
    const estimated = schedule.filter(row => row.date <= endpoint).reduce((sum, row) => sum.plus(row.amount.toString()), new Exact(0));
    return schoolWithholding.times(fraction).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).plus(estimated)
      .gte(new Exact(required.toString()).times(fraction).toDecimalPlaces(0, Decimal.ROUND_HALF_UP));
  });
  // Preserve the lawful withholding exemption, otherwise prove actual quarter
  // coverage before the old annual safe-harbor worksheet can return zero.
  if (expectedTax.minus(schoolWithholding).gt(500) && !covered(safeCurrent) && !(safePrior !== undefined && covered(safePrior))) fail('actual timely quarterly installment coverage/combined2210 requires its separate source method');
  const penalty = calculateOhioITSD2210({ taxYear: 2025, formType: 'sd100', currentYearTaxLiability: sd.line8_totalTaxAfterCredits,
    ohioWithholding: new Decimal(schoolWithholding.toString()), estimatedPayments: new Decimal(estimates.toString()), estimatedPaymentSchedule: schedule,
    priorYearTaxLiability: priorLiability, priorYearTimelyFiled: timely,
  });
  if (!penalty.line17_totalPenalty.isZero()) fail('separate SD100 penalty/combined2210 allocation requires its successor method');
  // Spec: state/oh-sd-100-remaining-balance.yaml. This original return's
  // remittance is not a payment with a PREVIOUS original/amended return (line12).
  const payoff = p.remainingTaxPayment;
  // Booklet p.58: a balance payment for several districts uses the first column-A district number;
  // page 3 prints the traditional schedule before the earned-income schedule.
  const paymentDistrictCode = move ? (moveEntries?.find(entry => entry.taxType === 'traditional') ?? moveEntries?.[0])?.districtNumber : lookup.districtCode;
  const balance = new Exact(sd.line16_taxDue.toString());
  const accountSettlement = account.currentOriginalReturnPaymentCredited === undefined ? undefined
    : money(account.currentOriginalReturnPaymentCredited, 'current original SD balance credited', true);
  let settled = new Exact(0);
  if (payoff.status === 'no_remaining_tax') {
    if (!balance.isZero()) fail('actual remaining SD tax requires its separate payment/timing source method');
    if (accountSettlement && !accountSettlement.isZero()) fail('current original SD payment contradicts no remaining tax');
  } else {
    if (!balance.gt(1) || !sd.line18_totalAmountDue.eq(balance)) fail('actual positive remaining SD amount due needs its separate source method');
    if (accountSettlement === undefined) fail('actual current original SD payment credited is unknown, not zero');
    if (payoff.status === 'actual_payment') {
      const paidOn = actualDate(payoff.date), receipt = payoff.original;
      if (timing.kind !== 'filed' || paidOn !== valued || paidOn > asOf || paidOn > '2026-04-15'
          || actualDate(receipt.date) !== paidOn || receipt.taxYear !== 2025 || receipt.districtCode !== paymentDistrictCode
          || normalized(receipt.accountName) !== normalized(`${person.firstName} ${person.lastName}`)
          || actualSsn(receipt.accountSsn) !== actualSsn(person.ssn)) fail('actual current-original SD payment owner/year/district/date contradicts sources');
      settled = money(payoff.amountAppliedToTax, 'actual remaining SD tax paid', true);
      if (!settled.eq(balance) || !money(receipt.amount, 'actual SD balance receipt', true).eq(settled)
          || !accountSettlement.eq(settled)) fail('actual current-original SD receipt/account must settle the exact full remaining tax');
      const key = confirmationKey(receipt.accountSsn, receipt.taxYear, receipt.confirmationNumber);
      if (confirmations.has(key)) fail('actual current-original SD payment confirmation was reused across accounts or estimates');
      confirmations.add(key);
    } else {
      if (asOf > '2026-04-15' || !accountSettlement.isZero()) fail('unpaid/expected SD balance needs known zero credited and a timely as-of date');
      if (payoff.status === 'expected_payment') {
        const expectedOn = actualDate(payoff.date);
        if (expectedOn < '2026-01-01' || expectedOn < asOf || expectedOn > '2026-04-15'
            || !money(payoff.amountAppliedToTax, 'expected remaining SD tax payment', true).eq(balance)) fail('expected SD balance payment must match the exact timely remaining tax');
      }
    }
  }
  const remainingTaxPayment = { status: payoff.status, balanceOnReturn: new Decimal(balance.toString()),
    actualPaymentApplied: new Decimal(settled.toString()), outstandingTaxBalance: new Decimal(balance.minus(settled).toString()) };
  const outgoing = money(p.refundDisposition.outgoingCarryforward, 'actual outgoing election', true);
  if (outgoing.gt(sd.line19_overpayment)) fail('actual outgoing election exceeds the actual overpayment');
  const exactPaid = schoolWithholding.plus(estimates);
  const exactOverpayment = exactPaid.gt(expectedTax) ? exactPaid.minus(expectedTax) : new Exact(0);
  if (lateRefund && (balance.gt(0) || !sd.line9_underpaymentPenalty.isZero())) fail('late SD balance or interest requires a separate settlement method');
  const refundBeforeThreshold = exactOverpayment.minus(outgoing);
  const exactRefund = refundBeforeThreshold.lte(1) ? new Exact(0) : refundBeforeThreshold;
  if (!sd.line13_totalPayments.eq(exactPaid) || !sd.line15_netPayments.eq(exactPaid)
      || !sd.line19_overpayment.eq(exactOverpayment) || !sd.line21_refund.eq(exactRefund)) fail('existing printed payment arithmetic requires its separately exact source method');
  const sourceDigest = digest({ original, residency: resident, payments: paymentSources.facts, schoolDistrict: facts });
  const methodVersion = payoff.status !== 'no_remaining_tax' ? 'oh-2025-sd100-timely-balance-sources-v1'
    : partYear ? 'oh-2025-sd100-part-year-payroll-sources-v1' : move?.method === 'specific_payroll' ? 'oh-2025-sd100-in-ohio-move-specific-payroll-v1'
    : move ? 'oh-2025-sd100-in-ohio-move-proration-v1' : 'oh-2025-sd100-ordinary-sources-v1';
  const audit = new AuditTrail();
  audit.record('OH-SD-100', 'actual-school-source-commitment', 'Actual independently reconciled school-district sources', new Decimal(0),
    'Current private originals; commitment only, never private source references', { 'Original source commitment': sourceDigest, 'State method version': methodVersion, 'Tax year': '2025' });
  // Spec: state/oh-school-header-same-invocation.yaml#owned-school-payment-replay.
  // Publish only after every school check succeeds, under immutable producer ownership.
  if (sourceHandoff && ownsPending) {
    sourceHandoff.payment = { original: input.ohioPayments, projection: paymentSources };
  }
  return { methodVersion, sourceDigest, ...(payoff.status !== 'no_remaining_tax' ? { remainingTaxPayment } : {}), ...(district && !moveDistricts ? { district } : {}),
    ...(moveDistricts && moveEntries ? { districts: moveEntries, residencySchedule: moveDistricts.map(({ district: row, income }, index) => {
      const period = [...facts.residence.periods].sort((a, b) => a.from.localeCompare(b.from))[index] ?? fail('in-Ohio move period missing');
      return { district: row, from: period.from, through: period.through, residentDays: income.residentDays, residencyFactor: income.residencyFactor };
    }) } : {}), residentIncome,
    sdWithholding: new Decimal(schoolWithholding.toString()), estimatedPayments: new Decimal(estimates.toString()),
    estimatedPaymentSchedule: schedule,
    priorYearTaxLiability: priorLiability, priorYearTimelyFiled: timely,
    creditCarryforward: new Decimal(outgoing.toString()), lines: audit.getLines(),
  };
}
