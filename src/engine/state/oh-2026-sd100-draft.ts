/** Spec: state/oh-2026-sd100-draft.yaml. Provisional, non-filing drafts of the Department's DRAFT 2026 SD 100. */
import Decimal from 'decimal.js';
import { z } from 'zod';
import { calculateW2StateLocalSources } from '@/engine/forms/w2-state-local.js';
import { TaxpayerSchema, type TaxYearInput } from '@/models/inputs.js';
import type { CalculatedLine } from '@/models/outputs.js';
import { OhioResidencyFactsSchema } from '@/models/ohio-residency.js';
import { AuditTrail } from '@/utils/audit.js';
import { lookupOhio2026SchoolDistrict, OHIO_2026_SCHOOL_CATALOG_AUTHORITY } from './oh-2026-school-catalog.js';
import { calculateOhio2026TraditionalSchoolDraft } from './oh-2026-traditional-school-draft.js';
import { isOhio2025RegisteredDistrictName, lookupOhio2025RegisteredDistrict } from './oh-sd-100-district-register.js';

const Exact = Decimal.clone({ precision: 128, rounding: Decimal.ROUND_HALF_UP });
const whole = (value: Decimal) => value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
function fail(message: string): never { throw new Error(`Ohio 2026 SD 100 draft: ${message}`); }

export const OHIO_2026_SD100_DRAFT_FORM = Object.freeze({
  status: 'DRAFT' as const,
  url: 'https://dam.assets.ohio.gov/image/upload/tax.ohio.gov/forms/DRAFTS/2026/sd100bundle-draft.pdf',
  sha256: '52e08566b85c964497caf46f74b25176c4447c7a7dd25a48cdeb93d8938e2f98',
  lastModified: '2026-11-05', retrieved: '2026-12-02',
});

const ref = z.string().trim().min(1), date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u), code = z.string().regex(/^\d{4}$/u);
const address = z.object({ street: ref, apt: z.string().optional(), city: ref, state: z.literal('OH'), zip: z.string().regex(/^\d{5}(?:-\d{4})?$/u) }).strict();
const payments = z.strictObject({ sourceReference: ref, noEstimatedPaymentsPriorCreditOrCarryforwardConfirmed: z.literal(true), overpaymentDisposition: z.literal('refund') });
const NonTaxingSchema = z.strictObject({
  taxYear: z.literal(2026), sourceReference: ref, sourceFactsConfirmed: z.literal(true), originalTaxInput: z.record(z.string(), z.unknown()),
  owner: z.strictObject({ accountHolder: z.literal('primary'), originalTaxpayer: TaxpayerSchema.shape.primary.strict() }),
  residence: z.strictObject({ sourceReference: ref, originalAddress: address, from: date, through: date,
    finder: z.strictObject({ sourceReference: ref, taxYear: z.literal(2026), lookupDate: date, originalAddress: address, districtCode: code, districtName: ref,
      taxBase: z.literal('none'), officialResultMatchedConfirmed: z.literal(true) }) }),
  w2Sources: z.array(z.strictObject({ w2Index: z.number().int().nonnegative(), sourceReference: ref,
    localRows: z.array(z.strictObject({ printedRow: z.number().int().positive(), sourceReference: ref, classification: z.literal('school_district'), districtCode: code })) })).min(1).max(20),
});
export const Ohio2026SD100DraftSourcesSchema = z.discriminatedUnion('residence', [
  z.strictObject({ methodId: z.literal('oh-2026-sd100-provisional-draft-v1'), residence: z.literal('traditional_full_year'), traditional: z.unknown(), payments }),
  z.strictObject({ methodId: z.literal('oh-2026-sd100-provisional-draft-v1'), residence: z.literal('non_taxing_full_year'), nonTaxing: NonTaxingSchema, payments }),
]);

export interface Ohio2026SD100DraftResult {
  taxYear: 2026; ruleVersion: 'oh-2026-sd100-provisional-draft-v1'; calculationStatus: 'provisional'; filingQualified: false;
  title: 'DRAFT 2026 SD 100 (provisional, not for filing)';
  form: typeof OHIO_2026_SD100_DRAFT_FORM; rates: { revision: string; sha256: string; source: string };
  residenceDistrict: { code: string; name: string; taxBase: 'traditional' | 'none' };
  /** DRAFT 2026 SD 100 line numbers. */
  lines: Record<string, Decimal>;
  withholdingRows: Array<{ w2Index: number; printedRow: number; districtCode: string; withheld: string; reported: string }>;
  audit: CalculatedLine[]; limitations: string[];
}

function stable(value: unknown): unknown {
  if (Decimal.isDecimal(value)) return value.toString();
  if (Array.isArray(value)) return value.map(stable);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => [k, stable(v)]));
  return value;
}
const same = (a: unknown, b: unknown) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
const label = (value: string) => value.trim().replace(/\s+/gu, ' ').toUpperCase();

/** Every printed school row, rounded half-up per row ("Use whole dollars only"), then summed. */
function schoolRows(input: TaxYearInput, classify: (w2Index: number, printedRow: number) => string, allowed: (districtCode: string) => void) {
  const rows: Ohio2026SD100DraftResult['withholdingRows'] = [];
  input.w2s.forEach((w2, w2Index) => {
    if (w2.taxYear !== 2026 || w2.accountHolder !== 'primary') fail('every W-2 must be the primary taxpayer\'s 2026 original');
    const checked = calculateW2StateLocalSources(input, w2Index, w2.stateLocalSources);
    if (checked.stateRows.some(row => row.state !== 'OH')) fail('other-state reporting needs its separate method');
    for (const local of checked.localRows) {
      const printed = w2.stateLocalSources?.localRows.find(row => row.printedRow === local.printedRow);
      const districtCode = classify(w2Index, local.printedRow);
      allowed(districtCode);
      const district = lookupOhio2026SchoolDistrict(2026, districtCode);
      if (!district) fail(`withholding district ${districtCode} is not on the Rev. ${OHIO_2026_SCHOOL_CATALOG_AUTHORITY.revision} taxing list`);
      const names = [district.code, district.name, `${district.code} ${district.name}`, `${district.name} ${district.code}`].map(label);
      if (!printed || printed.localityNameStatus !== 'reported' || !names.includes(label(printed.localityName))) fail(`W-2 ${w2Index + 1} row ${local.printedRow} printed locality does not identify district ${districtCode}`);
      rows.push({ w2Index, printedRow: local.printedRow, districtCode, withheld: local.withheld.toFixed(2), reported: whole(new Exact(local.withheld.toString())).toFixed(0) });
    }
  });
  return rows;
}

export function calculateOhio2026SD100Draft(input: TaxYearInput, raw: unknown): Ohio2026SD100DraftResult {
  const parsed = Ohio2026SD100DraftSourcesSchema.safeParse(raw);
  if (!parsed.success) fail(`complete confirmed draft facts required (${parsed.error.issues.map(issue => issue.path.join('.')).join('; ')})`);
  const s = parsed.data, audit = new AuditTrail(), form = 'Ohio 2026 SD 100 DRAFT';
  const zero = new Exact(0);
  let residenceDistrict: Ohio2026SD100DraftResult['residenceDistrict'];
  let withholdingRows: Ohio2026SD100DraftResult['withholdingRows'];
  let lines: Record<string, Decimal>;

  if (s.residence === 'traditional_full_year') {
    // The existing traditional draft qualifies the full-year residence, W-2s and every local row as this district's.
    const levy = calculateOhio2026TraditionalSchoolDraft(input, s.traditional);
    const district = lookupOhio2026SchoolDistrict(2026, levy.districtCode);
    if (!district) fail('the residence district is not on the 2026 taxing list');
    residenceDistrict = { code: district.code, name: district.name, taxBase: 'traditional' };
    withholdingRows = schoolRows(input, () => district.code, () => undefined);
    const line12 = withholdingRows.reduce((sum, row) => sum.plus(row.reported), new Exact(0));
    const line26 = levy.reportedTaxBeforeCredits, line29 = line26;
    const line11 = line29;
    lines = { line4: levy.modifiedAdjustedGrossIncome, line5: levy.exemptions, line6: levy.taxableIncome, line7: line29, line8: zero, line9: line29, line11,
      line12, line14: line12, line16: line12, line17: Exact.max(0, line11.minus(line12)), line19: Exact.max(0, line11.minus(line12)),
      line20: Exact.max(0, line12.minus(line11)), line21: zero, line22: Exact.max(0, line12.minus(line11)),
      line23: levy.taxableIncome, line24: levy.taxableIncome, line25: levy.rate, line26, line27: zero, line28: line26, line29 };
  } else {
    const n = s.nonTaxing, person = input.taxpayer.primary;
    const { scheduleBPartThree: _stored, ...stored } = n.originalTaxInput;
    const { scheduleBPartThree: _current, ...current } = input;
    if (!same(stored, current) || !same(n.owner.originalTaxpayer, person)) fail('current original input or owner differs from the confirmed records');
    const t = input.taxpayer;
    if (t.taxYear !== 2026 || t.filingStatus !== 'single' || t.spouse) fail('a single 2026 primary taxpayer is required');
    const residency = OhioResidencyFactsSchema.safeParse(input.ohioResidency);
    if (!residency.success) fail('complete Ohio residency facts are required');
    const owner = residency.data.owners[0];
    if (residency.data.owners.length !== 1 || owner?.accountHolder !== 'primary' || owner.status !== 'full_year_resident') fail('a full-year 2026 residence is required');
    const r = n.residence, f = r.finder;
    if (r.from !== '2026-01-01' || r.through !== '2026-12-31' || f.lookupDate < '2026-01-01' || !same(r.originalAddress, t.address) || !same(f.originalAddress, t.address))
      fail('a full-year 2026 residence at the current Ohio address with its Finder result is required');
    if (lookupOhio2026SchoolDistrict(2026, f.districtCode)) fail(`district ${f.districtCode} is on the Rev. ${OHIO_2026_SCHOOL_CATALOG_AUTHORITY.revision} taxing list; use the taxing-district method`);
    const known = lookupOhio2025RegisteredDistrict(f.districtCode);
    if (!known) fail(`district ${f.districtCode} is not a verified district; an unknown district is never non-taxing`);
    if (!isOhio2025RegisteredDistrictName(known, f.districtName)) fail(`district ${f.districtCode} name differs from the table (${known.name})`);
    residenceDistrict = { code: known.code, name: known.name, taxBase: 'none' };
    const declared = new Map<string, string>();
    for (const w of n.w2Sources) {
      if (!input.w2s[w.w2Index]) fail('a school classification names a W-2 that is not entered');
      for (const row of w.localRows) {
        const key = `${w.w2Index}:${row.printedRow}`;
        if (declared.has(key)) fail('a printed W-2 local row is classified twice');
        declared.set(key, row.districtCode);
      }
    }
    let used = 0;
    withholdingRows = schoolRows(input, (w2Index, printedRow) => {
      const districtCode = declared.get(`${w2Index}:${printedRow}`);
      if (!districtCode) fail('every printed W-2 local row needs one school classification');
      used += 1;
      return districtCode;
    }, districtCode => { if (districtCode === known.code) fail('a non-taxing residence cannot have its own school withholding row'); });
    if (used !== declared.size) fail('a school classification names a local row that is not printed on the W-2');
    const line12 = withholdingRows.reduce((sum, row) => sum.plus(row.reported), new Exact(0));
    lines = { line7: zero, line8: zero, line9: zero, line11: zero, line12, line14: line12, line16: line12, line17: zero, line19: zero, line20: line12, line21: zero, line22: line12 };
  }

  for (const [line, value] of Object.entries(lines)) audit.record(form, line, `DRAFT 2026 SD 100 ${line}`, value,
    'DRAFT 2026 SD 100 (provisional): whole dollars, withholding rounded per Schedule of School District Withholding row; no estimates, prior credit, carryforward, senior credit, penalty or interest', {});
  return { taxYear: 2026, ruleVersion: s.methodId, calculationStatus: 'provisional', filingQualified: false, title: 'DRAFT 2026 SD 100 (provisional, not for filing)',
    form: OHIO_2026_SD100_DRAFT_FORM, rates: { revision: OHIO_2026_SCHOOL_CATALOG_AUTHORITY.revision, sha256: OHIO_2026_SCHOOL_CATALOG_AUTHORITY.sha256, source: OHIO_2026_SCHOOL_CATALOG_AUTHORITY.source },
    residenceDistrict, lines, withholdingRows, audit: audit.getLines(),
    limitations: [
      'Provisional draft of the Department\'s DRAFT 2026 SD 100; line numbers and rules may change before the final form. Not for filing.',
      s.residence === 'traditional_full_year'
        ? 'Single full-year under-65 W-2-only traditional district (existing levy draft); no part-year, earned-income, senior credit, estimates, prior credit or carryforward.'
        : 'Full-year non-taxing residence: line 11 is zero and every school withholding row is refunded; lines 1-6 are not computed.',
    ] };
}
