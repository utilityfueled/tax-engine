/** Spec: state/pa-local-eit-final-return.yaml. DCED CLGS-32-1 lines 1-19 from actual W-2 rows.
 * Review only: no collector submission, filing or payment is enabled.
 */
import Decimal from 'decimal.js';
import { calculateW2StateLocalSources } from '@/engine/forms/w2-state-local.js';
import type { TaxYearInput } from '@/models/inputs.js';
import type { CalculatedLine } from '@/models/outputs.js';
import { PALocalEITSourcesSchema, type PALocalEITSources } from '@/models/pa-local-eit-sources.js';
import { calculatePAScheduleC } from './pa-schedule-c.js';
import { AuditTrail } from '@/utils/audit.js';
import { lookupPALocalEITRegister, PHILADELPHIA_PSD_CODE, type PALocalEITRegisterRow } from './pa-local-eit-register.js';

const Exact = Decimal.clone({ precision: 64, rounding: Decimal.ROUND_HALF_UP });
function fail(message: string): never { throw new Error(`PA local EIT final return: ${message}`); }
const whole = (value: Decimal) => new Exact(value).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
const normalized = (value: string) => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toUpperCase();
const digits = (value: string) => value.replace(/\D/gu, '');
/** Box 20 spellings of the register's abbreviations (spec #printed-locality-spellings). */
const municipalityName = (printed: string) => printed.replace(/\./gu, '').replace(/\bTOWNSHIP\b/gu, 'TWP').replace(/\bBOROUGH\b/gu, 'BORO').trim();

export interface PALocalEITFinalReturnW2Row {
  w2Index: number; printedRow: number; classification: 'act32_eit' | 'philadelphia_wage_tax' | 'local_services_tax';
  workPsdCode: string | null; localWages: Decimal; withheld: Decimal;
  /** Worksheet columns for this residence period (Act 32 rows only). */
  proratedWages: Decimal; proratedWithheld: Decimal; disallowed: Decimal; allowed: Decimal;
}
/** One CLGS-32-1 column: "The calculations reported in the first column MUST pertain to the name printed in the column". */
export interface PALocalEITFinalReturnColumn {
  line1: Decimal; line2: Decimal; line3: Decimal; line4: Decimal; line5: Decimal; line6: Decimal; line7: Decimal;
  line8: Decimal; line9: Decimal; line10: Decimal; line11: Decimal; line12: Decimal; line13: Decimal;
  line14: Decimal; line15: Decimal; line16: Decimal; line17: Decimal; line18: Decimal; line19: Decimal;
  w2Rows: PALocalEITFinalReturnW2Row[];
}
/** The taxpayer column's lines sit on the return; `spouse` is present only for a married household (spec #married-columns). */
export interface PALocalEITFinalReturn extends PALocalEITFinalReturnColumn {
  psdCode: string; municipality: string; schoolDistrict: string; county: string;
  collector: string | null; taxCollectionDistrict: string;
  from: string; through: string; months: number; residentRate: Decimal;
  spouse?: PALocalEITFinalReturnColumn;
}
type Owner = 'primary' | 'spouse';
export interface PALocalEITFinalReturnsResult {
  taxYear: 2025 | 2026;
  methodVersion: 'pa-act32-final-return-v1';
  status: 'actual_2025_review_only' | 'provisional_2026_review_only';
  filingEligible: false;
  returns: PALocalEITFinalReturn[];
  limitations: string[];
  lines: CalculatedLine[];
}

function day(value: string): string {
  const stamp = Date.parse(`${value}T00:00:00Z`);
  if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== value) fail('a real calendar date is required');
  return value;
}
function monthEnd(value: string): string {
  const [year, month] = value.split('-').map(Number);
  return new Date(Date.UTC(year ?? 0, month ?? 0, 0)).toISOString().slice(0, 10);
}
function amount(value: string | undefined, role: string): Decimal {
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/u.test(value.trim())) fail(`actual ${role} is unknown or invalid`);
  return new Exact(value.trim());
}

const heldExpenses = ['depreciation', 'section179Expense', 'amortization', 'depletion', 'idcsAmortization', 'idcsCurrentExpensing'] as const;
/** Spec: state/pa-local-eit-final-return.yaml#net-profits. PA Schedule C net of the one sole proprietorship. */
function netProfitLines(input: TaxYearInput, s: PALocalEITSources, residence: PALocalEITRegisterRow[]): { line5: Decimal; line6: Decimal } {
  const zero = new Exact(0);
  if (!s.netProfits) return { line5: zero, line6: zero };
  const [business] = s.netProfits.businesses, c = input.scheduleC;
  if (!business || !c) fail('the net-profit facts name a Schedule C that is not on the return');
  if (business.owner !== 'primary' || (c.accountHolder ?? 'primary') !== business.owner) fail('the Schedule C owner differs from the net-profit facts; a spouse business needs the spouse column');
  const [home] = residence;
  if (!home || residence.length !== 1) fail(`a part-year residence with net profits needs the collector's allocation; contact ${home?.collector ?? 'the resident collector'}`);
  if (business.operatedAtPsdCode !== home.psdCode) fail(`a business operated outside the resident municipality (PSD ${business.operatedAtPsdCode}) needs the nonresident net-profit and credit method; contact ${home.collector ?? 'the resident collector'} (${home.taxCollectionDistrict})`);
  if (c.homeOffice !== undefined) fail('a Schedule C home office needs the PA home office method');
  if (c.standardMileage !== undefined) fail('Schedule C standard mileage needs the PA vehicle method');
  if (c.professionalWagering !== undefined || c.form6198PartII2026 !== undefined || c.sourceFacts !== undefined) fail('this Schedule C needs its separate PA business source method');
  const expenses: Record<string, unknown> = c.expenses ?? {};
  for (const key of heldExpenses) if (expenses[key] !== undefined && !new Exact(String(expenses[key])).isZero()) fail(`Schedule C ${key === 'section179Expense' ? 'section 179' : key} needs the PA depreciation method; PA rules differ from federal`);
  const owned = (holder: 'primary' | 'spouse' | undefined) => (holder ?? 'primary') === business.owner;
  const reported = [...input.form1099Nec.map(f => ({ owner: f.accountHolder, amount: f.nonemployeeCompensation })), ...input.form1099K.map(f => ({ owner: f.accountHolder, amount: f.grossAmount }))];
  if (reported.some(row => !owned(row.owner))) fail('a 1099-NEC or 1099-K must belong to the same owner as the Schedule C');
  const receipts = new Exact(c.grossReceipts ?? 0);
  if (reported.reduce((sum, row) => sum.plus(row.amount ?? 0), new Exact(0)).gt(receipts)) fail('the 1099-NEC and 1099-K amounts exceed the Schedule C gross receipts; reconcile the business receipts');
  const toDecimal = (value: unknown) => value === undefined || value === null || value === '' ? undefined : new Decimal(String(value));
  const pa = calculatePAScheduleC({ taxYear: input.taxpayer.taxYear, grossReceipts: toDecimal(c.grossReceipts), returnsAndAllowances: toDecimal(c.returnsAndAllowances),
    costOfGoodsSold: toDecimal(c.costOfGoodsSold), otherIncome: toDecimal(c.otherIncome),
    expenses: Object.fromEntries(Object.entries(expenses).map(([key, value]) => [key, toDecimal(value)])) });
  const net = new Exact(pa.line39);
  return net.gte(0) ? { line5: whole(net), line6: zero } : { line5: zero, line6: whole(net.negated()) };
}

/** Computes one CLGS-32-1 return for each municipality of PA residence during the year. */
export function calculatePALocalEITFinalReturns(input: TaxYearInput, raw: unknown): PALocalEITFinalReturnsResult {
  const parsed = PALocalEITSourcesSchema.safeParse(raw);
  if (!parsed.success) fail(`complete confirmed actual local sources required (${parsed.error.issues.map(issue => issue.path.join('.')).join('; ')})`);
  const s = parsed.data, year = s.taxYear;
  // Spec: state/pa-local-eit-final-return.yaml#stale-confirmations. A current original that the confirmed
  // W-2-only scope says does not exist holds the return before any W-2-only projection is prepared.
  const crypto = input.cryptoIncome;
  const businessCrypto = crypto !== undefined && (crypto.isMiningBusiness || crypto.isStakingBusiness || crypto.nftTransactions.some(row => row.isBusiness));
  if (s.netProfits === undefined) {
    const business = [input.scheduleC !== undefined && 'Schedule C', input.scheduleF !== undefined && 'Schedule F', input.form1099Nec.length > 0 && '1099-NEC',
      input.form1099K.length > 0 && '1099-K', input.scheduleK1.length > 0 && 'Schedule K-1', businessCrypto && 'business crypto activity'].filter(Boolean);
    if (business.length) fail(`the saved return has ${business.join(', ')} originals that contradict the confirmed no net profit or loss; local net profits (CLGS-32-1 lines 5-7) need the net-profit facts`);
    if (s.income.noNetProfitsOrLossesConfirmed !== true) fail('confirm no net profits or losses, or enter the net-profit facts');
  } else {
    if (s.income.noNetProfitsOrLossesConfirmed !== undefined) fail('the net-profit facts contradict the confirmed no net profit or loss');
    // Spec #net-profits: finite sole-proprietor method; everything else keeps its hold.
    const held = [input.scheduleF !== undefined && 'Schedule F', input.scheduleK1.length > 0 && 'Schedule K-1 (partnership or S corporation; the partnership net-profit method is separate)',
      input.scheduleK1Form1041.length > 0 && 'estate or trust K-1', businessCrypto && 'business crypto activity'].filter(Boolean);
    if (held.length) fail(`the saved return has ${held.join(', ')} originals; only one sole proprietor's Schedule C is supported for local net profits`);
  }
  const otherEarned = [input.form4137 !== undefined || input.form4137ByOwner !== undefined ? 'Form 4137' : false, input.form8919 !== undefined && 'Form 8919',
    input.form1099Misc.length > 0 && '1099-MISC'].filter(Boolean);
  if (otherEarned.length) fail(`the saved return has ${otherEarned.join(', ')} originals that contradict the confirmed no other earned income; CLGS-32-1 line 2 needs the separate other earned income method`);
  if ((year !== 2025 && year !== 2026) || input.taxpayer.taxYear !== year) fail('only the 2025 control and provisional 2026 years are available');
  const person = input.taxpayer.primary, owner = s.owner.originalTaxpayer;
  if (normalized(owner.firstName) !== normalized(person.firstName) || normalized(owner.lastName) !== normalized(person.lastName)
      || digits(owner.ssn) !== digits(person.ssn)) fail('actual owner identity differs from the current taxpayer');
  // Spec #married-columns: each spouse has a column; "Combining income is NOT permitted" (CLGS-32-1 page 4).
  const owners: Owner[] = ['primary'];
  if (s.spouse) {
    const spouse = input.taxpayer.spouse, named = s.spouse.originalTaxpayer;
    if (!spouse || (input.taxpayer.filingStatus !== 'married_filing_jointly' && input.taxpayer.filingStatus !== 'married_filing_separately')) fail('spouse column facts need a married return with the spouse named');
    if (normalized(named.firstName) !== normalized(spouse.firstName) || normalized(named.lastName) !== normalized(spouse.lastName)
        || digits(named.ssn) !== digits(spouse.ssn)) fail('actual spouse identity differs from the current spouse');
    if (!input.w2s.some(w2 => w2.accountHolder === 'spouse')) fail('the spouse column needs the spouse\'s W-2s; a spouse without W-2 compensation needs the separate method');
    owners.push('spouse');
  }
  const timing = s.timing, due = `${year + 1}-04-15`;
  day(timing.date);
  if (timing.date < `${year + 1}-01-01` || timing.date > due) fail('a late or early return needs the separate penalty and interest method');

  // Complete calendar of full months (Keystone: "Base calculations on full months").
  const periods = [...s.residence.periods].sort((a, b) => a.from.localeCompare(b.from));
  let cursor = `${year}-01-01`;
  const residences: Array<{ from: string; through: string; months: number; row: PALocalEITRegisterRow }> = [];
  for (const period of periods) {
    const from = day(period.from), through = day(period.through);
    if (from !== cursor || through < from) fail('the residence calendar must cover the whole year without gaps or overlaps');
    if (period.psdCode === PHILADELPHIA_PSD_CODE) fail('Philadelphia residents are outside Act 32; the Philadelphia wage tax is a separate system');
    const row = lookupPALocalEITRegister(year, period.psdCode);
    if (!row) fail(`PSD ${period.psdCode} is not in the verified ${year} register`);
    if (normalized(period.municipalityName) !== row.municipality) fail('the residence municipality name differs from the register row for its PSD code');
    if (residences.at(-1)?.row.psdCode === row.psdCode) fail('consecutive periods in the same municipality must be one period');
    residences.push({ from, through, months: 0, row });
    cursor = new Date(Date.parse(`${through}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  }
  if (cursor !== `${year + 1}-01-01`) fail('the residence calendar must cover the whole year without gaps or overlaps');
  // Spec #partial-month-move (round three g). LTEA 502(b): a month counts where the taxpayer was domiciled "for more than half
  // the calendar month"; the day of the change counts in the new domicile (each period's \`from\` is that day); equal days go
  // to the new domicile. Full-month periods give the same months as before.
  for (let month = 1; month <= 12; month += 1) {
    const start = `${year}-${String(month).padStart(2, '0')}-01`, end = monthEnd(start);
    const present = residences.filter(r => r.from <= end && r.through >= start);
    if (present.length > 2) fail('more than one move in a calendar month needs the collector\'s separate allocation method');
    const daysIn = (r: (typeof residences)[number]) => (Date.parse(`${r.through < end ? r.through : end}T00:00:00Z`) - Date.parse(`${r.from > start ? r.from : start}T00:00:00Z`)) / 86_400_000 + 1;
    const [old, next] = present;
    const owner = next && old && daysIn(old) > daysIn(next) ? old : (next ?? old);
    if (owner) owner.months += 1;
  }
  if (residences.some(r => r.months === 0)) fail('a residence with no assigned calendar month needs the collector\'s separate allocation method');
  if (new Set(residences.map(r => r.row.psdCode)).size !== residences.length) fail('returning to an earlier municipality needs the separate multi-period method');

  // Actual W-2 originals: Box 16 PA wages for line 1, every local row classified once.
  const grossBy: Record<Owner, Decimal> = { primary: new Exact(0), spouse: new Exact(0) };
  const rowsBy: Record<Owner, Array<Omit<PALocalEITFinalReturnW2Row, 'proratedWages' | 'proratedWithheld' | 'disallowed' | 'allowed'>>> = { primary: [], spouse: [] };
  const declared = new Map(s.w2LocalRows.map(row => [`${row.w2Index}:${row.printedRow}`, row]));
  if (declared.size !== s.w2LocalRows.length) fail('duplicate local row classification');
  let classified = 0;
  input.w2s.forEach((w2, index) => {
    if (w2.taxYear !== undefined && w2.taxYear !== year) fail('a W-2 for another year is present');
    const holder: Owner = w2.accountHolder ?? 'primary';
    if (!owners.includes(holder)) fail('a spouse W-2 needs the spouse column facts (CLGS-32-1 taxpayer and spouse columns)');
    const rows = rowsBy[holder];
    const packet = w2.stateLocalSources;
    if (!packet) fail('every W-2 needs its complete original state and local rows');
    const checked = calculateW2StateLocalSources(input, index, packet);
    let paWages: Decimal = new Exact(0);
    for (const state of checked.stateRows) {
      if (state.state !== 'PA') fail('wages reported to another state need the separate out-of-state method');
      grossBy[holder] = grossBy[holder].plus(state.wages.toString());
      paWages = paWages.plus(state.wages.toString());
    }
    const start = rows.length;
    // Spec #w2-without-pa-row (adversarial F3): line 1 is PA compensation; CLGS-32-1 uses Box 16 only "if W-2 has PA in Box 15".
    if (!checked.stateRows.some(state => state.state === 'PA')) fail(`W-2 ${index + 1} has no PA Box 15-16 row; line 1 needs its PA compensation from the separate method`);
    checked.localRows.forEach(local => {
      const original = packet.localRows.find(row => row.printedRow === local.printedRow);
      const row = declared.get(`${index}:${local.printedRow}`);
      if (!original || !row) fail('every printed W-2 local row needs a classification');
      classified += 1;
      if (original.localityNameStatus !== 'reported') fail('a blank local row needs its actual jurisdiction source');
      const printed = normalized(original.localityName);
      if (row.classification === 'act32_eit') {
        const work = row.workPsdCode === undefined ? undefined : lookupPALocalEITRegister(year, row.workPsdCode);
        if (!work || row.workPsdCode === PHILADELPHIA_PSD_CODE) fail('an Act 32 row needs a verified work-location PSD code');
        // Box 20 content is not prescribed: employers print the work or the resident PSD (or name).
        // The disallowance uses the separately declared work location; the printed row must name one of them.
        const named = [work, ...residences.map(r => r.row)];
        if (!named.some(row => printed.includes(row.psdCode) || municipalityName(printed) === row.municipality)) fail('the printed locality does not identify the declared work location or a residence');
      } else if (row.classification === 'philadelphia_wage_tax') {
        if (row.workPsdCode !== undefined || !(/\bPHILA(?:DELPHIA)?\b/u.test(printed) || printed.includes(PHILADELPHIA_PSD_CODE))) fail('a Philadelphia wage tax row must print Philadelphia');
      } else if (row.workPsdCode !== undefined || !/\b(?:LST|EMST)\b|\bLOCAL (?:SERVICES?|SVCS?)\b/u.test(printed)) fail('a Local Services Tax row must print LST');
      rows.push({ w2Index: index, printedRow: local.printedRow, classification: row.classification, workPsdCode: row.workPsdCode ?? null,
        localWages: new Exact(local.wages.toString()), withheld: new Exact(local.withheld.toString()) });
    });
    // Spec #philadelphia-same-items. CLGS-32-1 line 12 rule (3): "the same items of income must be subject to both your local
    // earned income tax and the out-of state tax". The Philadelphia-taxed wages are the row's Box 18, within this W-2's PA Box 16.
    const mine = rows.slice(start), philadelphia = mine.filter(row => row.classification === 'philadelphia_wage_tax');
    const philadelphiaWages = philadelphia.reduce((sum, row) => sum.plus(row.localWages), new Exact(0));
    if (philadelphia.some(row => row.withheld.gt(0) && row.localWages.lte(0))) fail(`W-2 ${index + 1} Philadelphia tax withheld needs its Box 18 Philadelphia wages for the same-items credit`);
    if (philadelphiaWages.gt(paWages)) fail(`W-2 ${index + 1} Philadelphia wages exceed its PA compensation; the same-items credit needs the separate method`);
    if (philadelphia.length && mine.some(row => row.classification === 'act32_eit' && row.withheld.gt(0))) fail(`W-2 ${index + 1} has a Philadelphia row and Act 32 withholding on the same wages; the credit needs the separate ordering method`);
  });
  if (classified !== s.w2LocalRows.length) fail('a classification names a local row that is not on the W-2');

  const profit = netProfitLines(input, s, residences.map(r => r.row));

  const used = new Set<string>();
  for (const payment of [...s.payments.estimatedPayments, ...s.payments.priorYearCredits]) {
    if (!residences.some(r => r.row.psdCode === payment.psdCode)) fail('a payment names a municipality outside the residence calendar');
    if (!owners.includes(payment.owner ?? 'primary')) fail('a payment names a spouse column that is not on this return');
    if ('confirmationNumber' in payment) {
      const key = normalized(payment.confirmationNumber);
      if (used.has(key)) fail('duplicate payment confirmation');
      used.add(key);
      if (day(payment.date) < `${year}-01-01` || payment.date > timing.date) fail('an estimated payment date is outside the tax year account');
    }
  }

  const audit = new AuditTrail(), zero = new Exact(0);
  const noProfit = { line5: zero, line6: zero };
  const column = (who: Owner, months: number, row: PALocalEITRegisterRow): PALocalEITFinalReturnColumn => {
    const share = new Exact(months).div(12), gross = grossBy[who], rows = rowsBy[who];
    const line1 = whole(gross.times(share));
    // Spec #net-profits / #net-loss-no-offset: a loss is line 6 and never reduces line 4. The business is the taxpayer's.
    const { line5, line6 } = who === 'primary' ? profit : noProfit, line4 = line1, line7 = Exact.max(0, line5.minus(line6)), line8 = line4.plus(line7);
    // Spec #low-income-annual-test (adversarial F6): LTEA 301.1(b) "any person whose total income from all sources ... per annum".
    const annualEarned = gross.plus(Exact.max(0, line5.minus(line6)));
    if (row.municipalLowIncomeExemption.gt(0) && annualEarned.lte(row.municipalLowIncomeExemption)) fail('annual earned income at or below the register low-income exemption needs the separate exemption method');
    const line9 = whole(line8.times(row.residentRate));
    const detail = rows.map(local => {
      const proratedWages = local.localWages.times(share), proratedWithheld = local.withheld.times(share);
      const work = local.workPsdCode ? lookupPALocalEITRegister(year, local.workPsdCode) : undefined;
      const excess = work ? Exact.max(0, work.nonresidentRate.minus(row.residentRate)) : zero;
      const disallowed = local.classification === 'act32_eit' ? proratedWages.times(excess) : zero;
      const allowed = local.classification === 'act32_eit' ? Exact.max(0, proratedWithheld.minus(disallowed)) : zero;
      return { ...local, proratedWages, proratedWithheld, disallowed, allowed };
    });
    const line10 = whole(detail.reduce((sum, local) => sum.plus(local.allowed), new Exact(0)));
    const mine = (p: { psdCode: string; owner?: Owner }) => p.psdCode === row.psdCode && (p.owner ?? 'primary') === who;
    const paid = s.payments.estimatedPayments.filter(mine).reduce((sum, p) => sum.plus(amount(p.amount, 'estimated payment')), new Exact(0))
      .plus(s.payments.priorYearCredits.filter(mine).reduce((sum, p) => sum.plus(amount(p.amount, 'prior-year credit')), new Exact(0)));
    const line11 = whole(paid);
    // Spec #philadelphia-same-items: the credit is the Philadelphia tax paid, limited to the tax this municipality levies on the
    // same (Philadelphia-taxed) wages and to line 9; both are prorated by the residence months like line 1. Because the credit
    // never exceeds the tax on those wages, a refund can only come from lines 10 and 11 ("No refunds ... for any overpayment
    // made to Philadelphia").
    const philadelphiaRows = detail.filter(l => l.classification === 'philadelphia_wage_tax');
    const philadelphiaPaid = whole(philadelphiaRows.reduce((sum, l) => sum.plus(l.proratedWithheld), new Exact(0)));
    const philadelphiaLimit = whole(philadelphiaRows.reduce((sum, l) => sum.plus(l.proratedWages), new Exact(0)).times(row.residentRate));
    const line12 = Exact.min(philadelphiaPaid, philadelphiaLimit, line9);
    const line13 = line10.plus(line11).plus(line12);
    const overpayment = Exact.max(0, line13.minus(line9));
    const returned = overpayment.gte(2) ? overpayment : zero;
    const line14 = s.overpaymentDisposition === 'refund' ? returned : zero;
    const line15 = s.overpaymentDisposition === 'credit_next_year' ? returned : zero;
    const due16 = Exact.max(0, line9.minus(line13)), line16 = due16.gte(1) ? due16 : zero;
    const line17 = zero, line18 = zero, line19 = line16.plus(line17).plus(line18).gte(1) ? line16.plus(line17).plus(line18) : zero;
    const form = who === 'primary' ? `PA-Local-EIT ${row.psdCode}` : `PA-Local-EIT ${row.psdCode} spouse`;
    for (const [line, label, value, formula] of [
      ['1', 'Gross compensation (W-2 Box 16)', line1, `PA state wages x ${months}/12 full months, whole dollars`],
      ['5', 'Net profit', line5, 'PA Schedule C line 39 when positive (LTEA section 501 net profits, Tax Reform Code section 303)'],
      ['6', 'Net loss', line6, 'PA Schedule C loss; may not offset wages (CLGS-32-1 lines 5 & 6 rule)'],
      ['7', 'Total taxable net profit', line7, 'Line 5 minus line 6, not less than zero'],
      ['8', 'Total taxable earned income and net profit', line8, 'Line 4 plus line 7'],
      ['9', 'Tax liability', line9, `Line 8 x ${row.residentRate.times(100).toString()}% total resident rate`],
      ['10', 'Earned income tax withheld', line10, 'Box 19 less disallowed work-location nonresident excess'],
      ['11', 'Estimated payments and prior-year credit', line11, 'Actual payments to this municipality'],
      ['12', 'Philadelphia credit', line12, 'Least of Philadelphia wage tax paid, Philadelphia Box 18 wages x resident rate (same items), and line 9'],
      ['13', 'Total payments and credits', line13, 'Lines 10 + 11 + 12'],
      ['14', 'Refund', line14, 'Overpayment of $2 or more, refund elected'],
      ['15', 'Credit to next year', line15, 'Overpayment of $2 or more, credit elected'],
      ['16', 'Tax due', line16, 'Line 9 minus line 13; under $1 enter zero'],
    ] as const) audit.record(form, line, label, value, formula);
    return { line1, line2: zero, line3: zero, line4, line5, line6, line7, line8, line9, line10, line11, line12, line13,
      line14, line15, line16, line17, line18, line19, w2Rows: detail };
  };
  const returns = residences.map(({ from, through, months, row }): PALocalEITFinalReturn => {
    const taxpayer = column('primary', months, row);
    return { psdCode: row.psdCode, municipality: row.municipality, schoolDistrict: row.schoolDistrict, county: row.county,
      collector: row.collector, taxCollectionDistrict: row.taxCollectionDistrict, from, through, months, residentRate: row.residentRate,
      ...taxpayer, ...(owners.includes('spouse') ? { spouse: column('spouse', months, row) } : {}) };
  });

  return {
    taxYear: year, methodVersion: 'pa-act32-final-return-v1',
    status: year === 2025 ? 'actual_2025_review_only' : 'provisional_2026_review_only', filingEligible: false, returns,
    limitations: [
      'Review only. Each return is filed with the collector for its tax collection district; no submission or payment is made here.',
      'The taxpayer (and a spouse in a separate column) with ordinary W-2 compensation and one sole proprietorship; unreimbursed expenses, other earned income, partnerships, out-of-state, Act 172 and low-income exemption claims need separate methods.',
      'Part-year returns use the full-month proration schedule printed on the DCED and Keystone forms; a move month counts where the taxpayer lived more than half of it (LTEA 502(b)); some collectors also accept specific allocation from pay records.',
      ...(year === 2026 ? ['2026 uses the January 2026 DCED register; the 2026 return form revision and any mid-year rate change are not yet published.'] : []),
    ],
    lines: audit.getLines(),
  };
}
