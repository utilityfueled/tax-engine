// Spec: spec/state/oh-2026-resident-business-draft.yaml. Expected amounts were derived by hand (spec formulas) before the engine ran.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculateOhio2026ReturnDraftFromSources } from '@/engine/state/oh-engine.js';
import {
  ohio2026ResidentBusinessFixture, rebindOhio2026ResidentBusiness, residentBusinessShapes, type ResidentBusinessPacket,
} from '../../fixtures/oh-2026-resident-business-draft.js';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 2, 2, 12));
});
afterEach(() => vi.useRealTimers());

const run = (packet: ResidentBusinessPacket) => calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: packet.sources });
function known<T>(value: T | undefined | null): T { if (value === undefined || value === null) throw new Error('Fictional original missing'); return value; }

/*
 * Hand derivations (spec lines resident-business-*):
 * under the cap: AGI 52,418.36 + 68,412 - 4,833 -> 115,997; deduction 68,412; Ohio AGI 47,585; exemption 1,900;
 *   332 + .0275 x 19,635 = 871.9625 -> 872; withholding 905; refund 33.
 * over the cap: AGI 42,010 + 287,640 - 12,686 = 316,964; deduction 250,000; Ohio AGI 66,964; business 37,640;
 *   nonbusiness 27,424 -> 332 + .0275 x 1,374 = 369.785 -> 370; business .03 x 37,640 -> 1,129; tax 1,499; refund 1,501.
 * at the MAGI ceiling: AGI 120,000 + 400,000 - 9,356 = 510,644 (no exemption); Ohio AGI 260,644; business 150,000;
 *   nonbusiness 110,644 -> 332 + .0275 x 84,594 = 2,658.335 -> 2,658; business 4,500; tax 7,158; refund 7,842.
 */
const examples = [
  { label: 'under the cap', halfSe: '4833', federalAgi: '115997', deduction: '68412', ohioAgi: '47585', exemptions: '1900', business: '0', nonbusiness: '45685',
    nonbusinessTax: '872', businessTax: '0', tax: '872', withholding: '905', refund: '33' },
  { label: 'over the cap', halfSe: '12686', federalAgi: '316964', deduction: '250000', ohioAgi: '66964', exemptions: '1900', business: '37640', nonbusiness: '27424',
    nonbusinessTax: '370', businessTax: '1129', tax: '1499', withholding: '3000', refund: '1501' },
  { label: 'at the MAGI ceiling', halfSe: '9356', federalAgi: '510644', deduction: '250000', ohioAgi: '260644', exemptions: '0', business: '150000', nonbusiness: '110644',
    nonbusinessTax: '2658', businessTax: '4500', tax: '7158', withholding: '15000', refund: '7842' },
] as const;

it.each([
  // Tax 872 (the under-the-cap example). Ohio withholding 871.60 prints 872 on line 14, so there is no balance due and the refund
  // is 0; 871.40 prints 871, one dollar short, which needs the unpublished 2026 balance-due method and holds.
  ['871.60', '872'],
  ['871.40', undefined],
] as const)('compares Ohio withholding %s to the tax the way line 14 prints it', (withheld, printed) => {
  const packet = ohio2026ResidentBusinessFixture({ ...residentBusinessShapes['under the cap'], withheld });
  if (!printed) { expect(() => run(packet)).toThrow('a 2026 balance due needs the IT/SD 2210 estimated-payment method'); return; }
  const r = run(packet);
  expect([r.incomeTax.toFixed(), r.withholding.toFixed(), r.refund.toFixed(), r.amountDue.toFixed()]).toEqual(['872', printed, '0', '0']);
});

it.each(examples)('drafts the full-year resident W-2 and Schedule C example $label', expected => {
  const packet = ohio2026ResidentBusinessFixture(residentBusinessShapes[expected.label]);
  const r = run(packet);
  expect(r.ruleVersion).toBe('oh-2026-full-year-resident-business-employee-draft-v1');
  expect({
    halfSe: r.deductibleHalfSelfEmploymentTax.toFixed(), federalAgi: r.federalAgi.toFixed(), deduction: r.businessIncomeDeduction.toFixed(),
    ohioAgi: r.ohioAgi.toFixed(), exemptions: r.exemptions.toFixed(), business: r.taxableBusinessIncome.toFixed(),
    nonbusiness: r.taxableNonbusinessIncome.toFixed(), nonbusinessTax: r.nonbusinessTax.toFixed(), businessTax: r.businessTax.toFixed(),
    tax: r.incomeTax.toFixed(), withholding: r.withholding.toFixed(), refund: r.refund.toFixed(),
  }).toEqual({ halfSe: expected.halfSe, federalAgi: expected.federalAgi, deduction: expected.deduction, ohioAgi: expected.ohioAgi, exemptions: expected.exemptions,
    business: expected.business, nonbusiness: expected.nonbusiness, nonbusinessTax: expected.nonbusinessTax, businessTax: expected.businessTax,
    tax: expected.tax, withholding: expected.withholding, refund: expected.refund });
  expect(r.modifiedAdjustedGrossIncome.toFixed()).toBe(expected.federalAgi);
  expect(r.personalExemptionCredit.toFixed()).toBe('0');
  expect(r.amountDue.toFixed()).toBe('0');
  expect(r.nonresidentCredit.toFixed()).toBe('0');
  const line = (id: string) => r.lines.find(entry => entry.form === 'OH2026 Schedule of Business Income draft' && entry.line === id)?.value.toFixed();
  expect([line('2'), line('11'), line('13'), line('14'), line('16')]).toEqual([residentBusinessShapes[expected.label].netProfit,
    residentBusinessShapes[expected.label].netProfit, expected.deduction, expected.business, expected.businessTax]);
  expect(r).toMatchObject({ calculationStatus: 'incomplete', reviewStatus: 'independent-review-pending', filingQualified: false });
});

it('keeps the resident business draft non-filing and private', () => {
  const packet = ohio2026ResidentBusinessFixture();
  const before = JSON.stringify(packet);
  const result = run(packet);
  expect(JSON.stringify(packet)).toBe(before);
  const safe = JSON.stringify(result);
  for (const secret of [packet.input.taxpayer.primary.ssn, packet.input.taxpayer.primary.lastName, packet.sources.sourceReference, packet.sources.businessOriginal.sourceReference]) {
    expect(safe).not.toContain(secret);
  }
  expect(result.filingQualified).toBe(false);
  expect(result.limitations.join(' ')).toMatch(/not a complete 2026 return/);
});

const c = (p: ResidentBusinessPacket) => known(p.input.scheduleC);
const owner = (p: ResidentBusinessPacket) => known(p.input.ohioResidency?.owners[0]);
const neighbors: Array<{ label: string; edit: (p: ResidentBusinessPacket) => void; message: RegExp }> = [
  { label: 'part-year owner', edit: p => {
    Object.assign(owner(p), { status: 'part_year_resident', periods: [{ from: '2026-01-01', to: '2026-06-30', domicileState: 'VA' }, { from: '2026-07-01', to: '2026-12-31', domicileState: 'OH' }] });
    p.input.taxpayer.stateResidency = 'part-year'; rebindOhio2026ResidentBusiness(p);
  }, message: /full-year Ohio resident for all of 2026; part-year and nonresident owners use the apportioned business draft/ },
  { label: 'spouse-owned Schedule C', edit: p => { c(p).accountHolder = 'spouse'; rebindOhio2026ResidentBusiness(p); }, message: /one primary cash Schedule C/ },
  { label: 'accrual method', edit: p => { c(p).accountingMethod = 'accrual'; rebindOhio2026ResidentBusiness(p); }, message: /one primary cash Schedule C/ },
  { label: 'business loss', edit: p => { known(c(p).expenses).otherExpenses = '120000.00'; rebindOhio2026ResidentBusiness(p); }, message: /Schedule C loss needs its separate method/ },
  { label: 'depreciation', edit: p => { known(c(p).expenses).depreciation = '1200.00'; rebindOhio2026ResidentBusiness(p); }, message: /depreciation, amortization, payroll, rent, benefit-plan and meal expenses need their separate methods/ },
  { label: 'home office', edit: p => { Object.assign(c(p), { homeOffice: { method: 'simplified', squareFeet: 200 } }); rebindOhio2026ResidentBusiness(p); }, message: /home office, vehicle or other Schedule C elections need their separate methods/ },
  { label: 'owner 65 or older', edit: p => { p.input.taxpayer.primary.dateOfBirth = '1960-03-01'; rebindOhio2026ResidentBusiness(p); }, message: /owner under 65/ },
  { label: 'balance due', edit: p => {
    const w2 = known(p.input.w2s[0]), proof = known(w2.stateLocalSources);
    w2.stateTaxWithheld = known(proof.originalW2).stateTaxWithheld = known(proof.stateRows[0]).withheld = '500.00';
    rebindOhio2026ResidentBusiness(p);
  }, message: /balance due needs the IT\/SD 2210 estimated-payment method/ },
  { label: 'no-business confirmation', edit: p => { known(p.input.ohioResidency).noBusinessIncomeConfirmed = true; rebindOhio2026ResidentBusiness(p); }, message: /confirmed business income/ },
  { label: 'dependents', edit: p => {
    p.input.taxpayer.dependents = [{ firstName: 'EMERY', lastName: 'PROPRIETOR', ssn: '987-65-4331', relationship: 'daughter', dateOfBirth: '2016-09-03', monthsLivedWithYou: 12,
      qualifiesForCTC: true, ctcSsnEligible: true, qualifiesForODC: false, qualifiesForEIC: false }];
    rebindOhio2026ResidentBusiness(p);
  }, message: /single filer with no dependents/ },
  { label: 'changed original after the snapshot', edit: p => { c(p).grossReceipts = '97861.00'; }, message: /original source snapshot is missing or changed/ },
  { label: 'unmatched owner allocation', edit: p => { known(owner(p).amounts).otherIncome.residentAmount = '68000'; }, message: /Ohio income allocation differs from the W-2 and Schedule C originals/ },
];
it.each(neighbors)('holds the resident business neighbor $label', ({ edit, message }) => {
  const packet = ohio2026ResidentBusinessFixture();
  edit(packet);
  const before = JSON.stringify(packet);
  expect(() => run(packet)).toThrow(message);
  expect(JSON.stringify(packet)).toBe(before);
});

it('holds a retained Schedule C on the ordinary employee method', () => {
  const packet = ohio2026ResidentBusinessFixture();
  const { methodId: _method, businessOriginal: _business, noQualifyingCapitalGainsOrPayrollDeductionConfirmed: _a34, ...ordinary } = packet.sources;
  expect(() => calculateOhio2026ReturnDraftFromSources({ taxInput: packet.input, sources: ordinary })).toThrow(/business|separate/);
});
