/** Full-year PA resident whose employer withheld Ohio tax on reciprocal employee compensation.
 * Spec: state/pa-reciprocal-ohio-refund.yaml. The Ohio withholding is refunded by Ohio:
 * it is never PA withholding and never Schedule G-L tax paid. Source classification only. */
import Decimal from 'decimal.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { TaxYearInput } from '@/models/inputs.js';
import type { CalculatedLine } from '@/models/outputs.js';
import { PAResidencySourcesSchema } from '@/models/pa-residency.js';
import { PAReciprocalOhioRefundSourcesSchema } from '@/models/pa-reciprocal-ohio-refund.js';
import { calculateW2StateLocalSources } from '@/engine/forms/w2-state-local.js';
import { AuditTrail } from '@/utils/audit.js';
import { calculatePAResidencySources } from './pa-residency-sources.js';

const Money = Decimal.clone({ precision: 100, rounding: Decimal.ROUND_HALF_UP });
const fail = (detail: string): never => { throw new Error(`PA reciprocal Ohio refund sources: ${detail}`); };
const reference = (value: string) => { if (!value.trim()) fail('complete actual source reference is required'); };
const tin = (value: string) => value.replace(/\D/g, '');
const whole = (value: Decimal) => value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
function money(value: string): Decimal {
  if (!/^\d{1,15}(?:\.\d{1,2})?$/.test(value)) return fail('actual nonnegative cent amount is unknown or invalid');
  return new Money(value);
}
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}
function day(value: string): number {
  const stamp = Date.parse(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== value) return fail('actual calendar date is unknown or invalid');
  return stamp;
}

export interface PAReciprocalOhioRefundResult {
  state: 'OH';
  methodVersion: 'pa-reciprocal-ohio-refund-v1';
  /** Exact cents from every covered actual Ohio Box 17 row; a covered original with zero Ohio withholding adds nothing. */
  ohioWithholding: Decimal;
  /** Ohio Schedule of Adjustments line 14 (every covered original's Ohio compensation) and IT 1040 refund, whole dollars. */
  ohioReciprocityWages: Decimal;
  expectedOhioRefund: Decimal;
  ohioTax: Decimal;
  paResidentCredit: Decimal;
  claimStatus: 'filed' | 'will_file';
  coveredOriginalIndices: number[];
  sourceCommitment: string;
  lines: CalculatedLine[];
}

export function calculatePAReciprocalOhioRefundSources(input: TaxYearInput, raw: unknown, asOfDate: string): PAReciprocalOhioRefundResult {
  const parsed = PAReciprocalOhioRefundSourcesSchema.safeParse(raw);
  if (!parsed.success) return fail('complete actual reciprocal refund packet shape is required');
  const source = parsed.data, year = input.taxpayer.taxYear, person = input.taxpayer.primary;
  if (![2025, 2026].includes(year) || source.sourceTaxYear !== year || source.sourceFactsConfirmed !== true) fail('confirm the actual source year and facts');
  reference(source.sourceReference);
  if (input.taxpayer.spouse || input.taxpayer.filingStatus !== 'single') fail('married or joint reciprocal refunds need their separate owner method');
  if (stable(source.owner) !== stable({ firstName: person.firstName, lastName: person.lastName, ssn: person.ssn }) || !/^\d{9}$/.test(tin(person.ssn))) fail('actual owner identity must match the current taxpayer');

  const residencyRaw = (input as TaxYearInput & { paResidencySources?: unknown }).paResidencySources;
  const residency = PAResidencySourcesSchema.parse(residencyRaw);
  const income = calculatePAResidencySources(input, residencyRaw);
  const domiciles = residency.residency.domicilePeriods;
  const fullYear = income.residencyStatus === 'resident' && domiciles.every(period => period.state === 'PA');
  // Spec: state/pa-oh-reciprocal-pairs.yaml#pair-mover-2026. One move between Ohio and PA: Ohio refunds only the
  // withholding left after its part-year tax on the Ohio-resident period, which PA never credits.
  const mover = income.residencyStatus === 'part_year' && domiciles.length === 2 && domiciles.some(period => period.state === 'PA') && domiciles.some(period => period.state === 'OH');
  if (!fullYear && !mover)
    fail('only a full-year PA-domiciled resident or a single move between Ohio and Pennsylvania is admitted; other part-year or statutory residents need their mover or dual-residence method');
  const paPeriod = domiciles.find(period => period.state === 'PA');
  const inPAPeriod = (date: string) => !paPeriod || (day(date) >= day(paPeriod.from) && day(date) <= day(paPeriod.through));

  const ohioRows = input.w2s.map((w2, index) => {
    if (w2.stateLocalSources === undefined) {
      if (w2.state?.trim().toUpperCase() === 'OH') fail('Ohio withholding needs the complete actual W-2 state-row packet');
      return { withheld: new Money(0), wages: new Money(0) };
    }
    const rows = calculateW2StateLocalSources(input, index, w2.stateLocalSources).stateRows.filter(row => row.state === 'OH');
    return { withheld: rows.reduce((sum, row) => sum.plus(row.withheld), new Money(0)), wages: rows.reduce((sum, row) => sum.plus(row.wages), new Money(0)) };
  });
  // Spec: state/pa-oh-reciprocal-pairs.yaml#pair-two-ohio-employers-2025. Ohio Schedule of Adjustments line 14 deducts all
  // reciprocal compensation earned in Ohio (2025 IT 1040 booklet p. 20), so every original with an Ohio row needs its
  // employee and employer-ownership proof, including one whose employer withheld no Ohio tax. Only withholding is refunded.
  const required = new Set(ohioRows.flatMap((row, index) => row.withheld.gt(0) || row.wages.gt(0) ? [index] : []));
  if (!ohioRows.some(row => row.withheld.gt(0))) fail('no actual Ohio withholding is present; use the no-payment other-state history');

  const seen = new Set<number>(), references = new Set<string>();
  let withholding = new Money(0), reciprocityWages = new Money(0);
  for (const proof of source.originals) {
    const index = proof.originalIndex;
    if (index === null || !required.has(index) || seen.has(index)) return fail('each original with actual Ohio wages or withholding needs exactly one proof, and no other original may have one');
    seen.add(index);
    reference(proof.sourceReference);
    const key = proof.sourceReference.trim().toUpperCase();
    if (references.has(key)) fail('distinct actual proof references are required');
    references.add(key);
    const w2 = input.w2s[index];
    if (!w2 || proof.sourceFactsConfirmed !== true || stable(proof.originalW2) !== stable(w2) || w2.accountHolder !== 'primary' || (w2.taxYear !== undefined && w2.taxYear !== year))
      fail('the actual W-2 original, owner or year changed since the proof was confirmed');
    const actual = ohioRows[index];
    if (!actual || !money(proof.ohioWithheld).eq(actual.withheld)) fail('proof Ohio withholding must equal the actual Ohio Box 17 rows in cents');
    if (proof.employeeCompensationOnlyConfirmed !== true || proof.ohioServicesWhilePAResidentConfirmed !== true)
      fail('confirm employee compensation for Ohio services earned while a PA resident');
    if (proof.employerOwnership === '') fail('the employer ownership fact is unknown');
    if (proof.employerOwnership === 'pass_through_owner_20_percent_or_more')
      fail('compensation from a pass-through entity owned 20% or more is not covered by the PA/Ohio agreement; Ohio taxes it as business income and PA Schedule G-L applies, which needs its separate method');
    const wage = residency.wages.find(row => row.originalIndex === index);
    if (!wage) return fail('actual PA payroll source for the original is missing');
    const outside = wage.payroll.reduce((sum, row) => sum.plus(money(row.outsidePAServicesCompensation)), new Money(0));
    if (actual.wages.gt(outside)) fail('Ohio Box 16 wages exceed the actual outside-PA service compensation');
    withholding = withholding.plus(actual.withheld);
    if (!mover) {
      if (proof.paPeriodFederalWages !== undefined && proof.paPeriodFederalWages !== '') fail('only a mover states the Box 1 wages paid while a PA resident');
      reciprocityWages = reciprocityWages.plus(actual.wages);
      continue;
    }
    // Spec: state/pa-oh-reciprocal-pairs.yaml#reviewer-401k. PA payroll is PA compensation, which includes Box 12 elective
    // deferrals (PA-40 IN 2025 p. 12); Ohio line 14 deducts Box 1 wages (2025 IT 1040 booklet p. 20), which exclude them.
    const paPeriodPay = wage.payroll.filter(row => inPAPeriod(row.paidOn)).reduce((sum, row) => sum.plus(money(row.outsidePAServicesCompensation)), new Money(0));
    const deferrals = (['box12CodeD', 'box12CodeE', 'box12CodeF', 'box12CodeG', 'box12CodeS'] as const)
      .reduce((sum, key) => w2[key] === undefined ? sum : sum.plus(money(w2[key] as string)), new Money(0));
    if (proof.paPeriodFederalWages === undefined || proof.paPeriodFederalWages === '') {
      if (deferrals.gt(0)) fail('a mover whose W-2 has Box 12 elective deferrals needs the Box 1 wages paid while a PA resident from the payroll register; PA payroll includes the deferrals and Ohio line 14 does not');
      reciprocityWages = reciprocityWages.plus(paPeriodPay);
      continue;
    }
    const stated = money(proof.paPeriodFederalWages);
    if (stated.gt(paPeriodPay) || stated.lt(paPeriodPay.minus(deferrals)) || (deferrals.isZero() && !stated.eq(paPeriodPay)))
      fail('the Box 1 wages paid while a PA resident must equal the PA-period Ohio-service payroll less no more than the W-2 Box 12 elective deferrals');
    reciprocityWages = reciprocityWages.plus(stated);
  }
  if (seen.size !== required.size) fail('every original with actual Ohio wages or withholding needs its proof, including one whose employer withheld no Ohio tax');

  const claim = source.ohioRefundClaim;
  reference(claim.sourceReference);
  if (claim.sourceTaxYear !== year || claim.form !== 'IT 1040') fail('the actual same-year Ohio IT 1040 refund return is required');
  if (fullYear && claim.ohioResidency !== 'nonresident') fail('a PA resident files the Ohio refund claim as a nonresident; Ohio residency contradicts the PA domicile');
  if (mover && claim.ohioResidency !== 'part_year_resident') fail('a mover between Ohio and Pennsylvania files the Ohio refund claim as a part-year Ohio resident');
  const claimStatus = claim.status;
  if (claimStatus === '') return fail('the Ohio refund claim status is unknown');
  if (claimStatus === 'filed') {
    const filed = day(claim.filedOn);
    if (filed < day(`${year + 1}-01-01`) || filed > day(asOfDate)) fail('the actual Ohio filing date is outside the current source history');
  } else if (claim.filedOn !== '') fail('an unfiled Ohio claim cannot carry a filing date');
  if (claim.noOtherOhioIncomeConfirmed !== true)
    fail('other Ohio-source income makes Ohio tax payable; it needs the Ohio nonresident return and PA Schedule G-L method');
  const ohioReciprocityWages = whole(reciprocityWages);
  if (!money(claim.reciprocityWagesDeducted).eq(ohioReciprocityWages))
    fail(mover ? 'Ohio Schedule of Adjustments line 14 must deduct the actual Ohio-service compensation paid while a PA resident in whole dollars' : 'Ohio Schedule of Adjustments line 14 must deduct the actual Ohio Box 16 wages in whole dollars');
  const requested = money(claim.refundRequested);
  if (!requested.isInteger()) fail('the Ohio refund is whole dollars');
  if (fullYear && !requested.eq(whole(withholding))) fail('the Ohio refund must equal the actual Ohio withholding in whole dollars');
  if (mover && requested.gt(whole(withholding))) fail('the part-year Ohio refund cannot exceed the actual Ohio withholding in whole dollars');
  const expectedOhioRefund = requested;

  const zero = new Money(0);
  // Ohio tax kept on the Ohio-resident period income: never PA tax and never a Schedule G-L credit.
  const ohioTax = whole(withholding).minus(expectedOhioRefund);
  const audit = new AuditTrail();
  audit.record('PA-Reciprocal-Ohio-Refund', 'ohio-withholding', 'Actual Ohio withholding on reciprocal compensation', withholding, 'Refunded by Ohio under the PA/Ohio reciprocal agreement; not PA withholding and not tax paid to another state');
  audit.record('PA-Reciprocal-Ohio-Refund', 'ohio-refund', 'Expected Ohio IT 1040 refund', expectedOhioRefund, 'Ohio IT 1040 line 14 whole dollars; Schedule of Adjustments line 14 deducts the reciprocal wages');
  if (mover) audit.record('PA-Reciprocal-Ohio-Refund', 'ohio-part-year-tax', 'Ohio tax kept on the Ohio-resident period', ohioTax, 'Whole-dollar Ohio withholding minus the part-year refund; Ohio-period income is not PA income, so no Schedule G-L credit');
  audit.record('PA-Reciprocal-Ohio-Refund', 'pa-resident-credit', 'PA Schedule G-L credit for the Ohio withholding', zero, 'PA DOR: a PA resident must obtain the refund from the reciprocal state');
  const sourceCommitment = bytesToHex(sha256(new TextEncoder().encode(stable({ method: 'pa-reciprocal-ohio-refund-v1', year, source, w2s: input.w2s }))));
  return {
    state: 'OH', methodVersion: 'pa-reciprocal-ohio-refund-v1', ohioWithholding: withholding, ohioReciprocityWages, expectedOhioRefund,
    ohioTax, paResidentCredit: zero, claimStatus, coveredOriginalIndices: [...seen].sort((a, b) => a - b),
    sourceCommitment, lines: audit.getLines(),
  };
}
