/** Spec: state/oh-pa-reciprocal-withholding-refund.yaml. PA withholding on an Ohio resident's
 * reciprocal wages is refunded by PA: never Ohio withholding and never an Ohio resident credit. */
import Decimal from 'decimal.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { TaxYearInput } from '@/models/inputs.js';
import { OhioResidencyFactsSchema } from '@/models/ohio-residency.js';
import { Ohio2026PaWithholdingRefundSourcesSchema } from '@/models/ohio-2026-pa-withholding-refund.js';
import { calculateW2StateLocalSources } from '@/engine/forms/w2-state-local.js';
import { currentLocalCivilDate } from '@/utils/civil-date.js';

function stable(value: unknown): unknown {
  if (Decimal.isDecimal(value)) return value.toString();
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value)
    .filter(([, child]) => child !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, child]) => [key, stable(child)]));
  return value;
}
const digest = (value: unknown) => bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(stable(value)))));
const tin = (value: string) => value.replace(/\D/g, '');
function fail(message: string): never { throw new Error(`Ohio2026 PA withholding refund sources: ${message}`); }
function cash(value: string): Decimal {
  if (!/^\d{1,15}(?:\.\d{1,2})?$/.test(value)) fail('actual bounded nonnegative cent amount required');
  return new Decimal(value);
}
function day(value: string): number {
  const n = Date.parse(`${value}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== value) fail('actual valid date required');
  return n;
}
function reference(value: string): void { if (!value.trim()) fail('complete actual source reference required'); }

export interface Ohio2026PaWithholdingRefundContext {
  readonly methodId: 'oh-2026-pa-withholding-refund-resident-draft-v1';
  readonly sourceCommitment: string;
}
const contexts = new WeakMap<Ohio2026PaWithholdingRefundContext, { sourceCommitment: string; paWithholding: string }>();

/** Validate the current packet before the shared ordinary employee admission. */
export function calculateOhio2026PaWithholdingRefundSource(taxInput: TaxYearInput, raw: unknown): Ohio2026PaWithholdingRefundContext {
  const { scheduleBPartThree: _disclosure, ...input } = taxInput;
  const parsed = Ohio2026PaWithholdingRefundSourcesSchema.safeParse(raw);
  const residency = OhioResidencyFactsSchema.safeParse(input.ohioResidency);
  if (!parsed.success || !residency.success) fail('complete confirmed current PA refund and residency originals required');
  const source = parsed.data, facts = residency.data, person = input.taxpayer.primary, claim = source.paRefundClaim;
  if (input.taxpayer.taxYear !== 2026 || input.taxpayer.filingStatus !== 'single' || input.taxpayer.spouse) fail('single 2026 owner required; joint returns need their owner method');
  const [owner] = facts.owners;
  if (facts.owners.length !== 1 || !owner || owner.accountHolder !== 'primary' || owner.status !== 'full_year_resident'
    || owner.periods.length !== 1 || owner.periods[0]?.domicileState !== 'OH' || owner.periods[0]?.from !== '2026-01-01' || owner.periods[0]?.to !== '2026-12-31')
    fail('only a full-year Ohio resident is admitted; part-year moves need the mover method');
  const paRows = input.w2s.map((w2, index) => {
    if (!w2.stateLocalSources) fail('complete actual W-2 state rows required');
    if (w2.stateLocalSources.localRows.length) fail('W-2 local rows (for example Philadelphia wage tax) are neither Ohio withholding nor an IT RC credit; local tax needs its separate local method');
    const rows = calculateW2StateLocalSources(input, index, w2.stateLocalSources).stateRows.filter(row => row.state === 'PA');
    return { withheld: rows.reduce((sum, row) => sum.plus(row.withheld), new Decimal(0)), wages: rows.reduce((sum, row) => sum.plus(row.wages), new Decimal(0)) };
  });
  const required = new Set(paRows.flatMap((row, index) => row.withheld.gt(0) ? [index] : []));
  if (!required.size) fail('no actual PA withholding is present; use the ordinary employee method');
  const seen = new Set<number>(), references = new Set<string>();
  let withholding = new Decimal(0);
  for (const proof of source.paRefundOriginals) {
    const index = proof.w2Index, w2 = input.w2s[index], actual = paRows[index];
    if (!required.has(index) || seen.has(index) || !w2 || !actual) fail('each original with actual PA withholding needs exactly one proof, and no other original may have one');
    seen.add(index);
    reference(proof.sourceReference);
    const key = proof.sourceReference.trim().toUpperCase();
    if (references.has(key)) fail('distinct actual proof references required');
    references.add(key);
    if (!cash(proof.paWithheld).eq(actual.withheld)) fail('proof PA withholding must equal the actual PA Box 17 rows in cents');
    const employment = source.employmentOriginals.find(row => row.w2Index === index);
    const paServices = (employment?.serviceRows ?? []).filter(row => row.serviceState === 'PA').reduce((sum, row) => sum.plus(cash(row.wages)), new Decimal(0));
    if (actual.wages.gt(paServices)) fail('PA Box 16 wages exceed the actual payroll for PA services');
    withholding = withholding.plus(actual.withheld);
  }
  if (seen.size !== required.size) fail('every original with actual PA withholding needs its proof');
  reference(claim.sourceReference);
  for (const value of [claim.reciprocalResidenceStatementSourceReference, claim.w2CopySourceReference, claim.ohioResidentReturnCopySourceReference]) reference(value);
  if (claim.sourceTaxYear !== 2026) fail('the actual same-year PA-40 refund return is required');
  if (digest(claim.owner) !== digest({ firstName: person.firstName, lastName: person.lastName, ssn: person.ssn }) || !/^\d{9}$/.test(tin(person.ssn))) fail('PA claim owner identity must match the current taxpayer');
  if (claim.residency !== 'nonresident') fail('an Ohio resident files the PA refund claim as a nonresident');
  if (claim.status === '') fail('the PA refund claim status is unknown');
  if (claim.status === 'filed') {
    const asOf = input.ohioPayments?.currentTiming.asOfDate;
    if (!asOf) fail('actual current as-of required');
    const filed = day(claim.filedOn);
    if (filed < day('2027-01-01') || filed > Math.min(day(asOf), day(currentLocalCivilDate()))) fail('the actual PA filing date is outside the current source history');
  } else if (claim.filedOn !== '') fail('an unfiled PA claim cannot carry a filing date');
  if (!cash(claim.refundRequested).eq(withholding.toDecimalPlaces(0, Decimal.ROUND_HALF_UP))) fail('the PA refund must equal the actual PA withholding in whole dollars');
  const sourceCommitment = digest({ input, sources: raw });
  const context: Ohio2026PaWithholdingRefundContext = Object.freeze({ methodId: 'oh-2026-pa-withholding-refund-resident-draft-v1', sourceCommitment });
  contexts.set(context, { sourceCommitment, paWithholding: withholding.toFixed() });
  return context;
}

/** Re-read the opaque context for the same current originals; returns the exact PA withholding refunded by PA. */
export function readOhio2026PaWithholdingRefundSource(context: Ohio2026PaWithholdingRefundContext, taxInput: TaxYearInput, raw: unknown): string {
  const { scheduleBPartThree: _disclosure, ...input } = taxInput;
  const stored = contexts.get(context);
  if (!stored || stored.sourceCommitment !== digest({ input, sources: raw })) fail('current original context is missing stale or forged');
  return stored.paWithholding;
}
