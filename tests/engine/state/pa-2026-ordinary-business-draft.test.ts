/** Spec: state/pa-2026-ordinary-business-draft.yaml. Expected amounts were hand-derived before product output. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft } from '@/engine/state/pa-ordinary-return.js';
import { rebindPA2026Draft } from '../../fixtures/pa-2026-ordinary-draft.js';
import { pa2026OrdinaryBusinessDraftFixture } from '../../fixtures/pa-2026-ordinary-business-draft.js';

// 2026 cash dates may not be later than the observation date; observe after the year closes.
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2027, 0, 2, 12)); });
afterEach(() => vi.useRealTimers());

type Fixture = ReturnType<typeof pa2026OrdinaryBusinessDraftFixture>;
const draft = (f: Pick<Fixture, 'input' | 'facts' | 'sources'>) => calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources);

// Hand derivation (PA Schedule C, provisional 2025 PA-40 layout, whole-dollar half-up per line).
// Line 1a  round(28,750.00 + 19,400.00 + 6,215.50 = 54,365.50) = 54,366
// Line 6   advertising 1,180.00 = 1,180; line 22 office expense round(438.27) = 438
// Line 31  travel 0 + meals 640.00 at 100 percent = 640; line 37 software 1,476.00 = 1,476
// Line 38  1,180 + 438 + 640 + 1,476 = 3,734; line 39 = 54,366 - 3,734 = 50,632
//          (unrounded books 54,365.50 - 3,734.27 = 50,631.23 would round to 50,631; the form computes from rounded lines)
// PA-40    line 1a 75,000 + line 4 50,632 = line 9 125,632; line 12 125,632 x 0.0307 = 3,856.9024 -> 3,857
//          line 13 3,857.00 -> 3,857; line 26 = 0; line 29 = 0
// SP       single, 0 dependents: 125,632 > 6,500 + 2,250 = 8,750 -> 0 percent, credit 0
// WPTC     W-2 Box 1 75,000 > 70,244 and business net >= 0, so EIC earned income exceeds every completed phaseout -> 0
it('PA2026 resident Schedule C draft composes the hand-derived Schedule C and PA-40 lines', () => {
  const f = pa2026OrdinaryBusinessDraftFixture();
  const before = JSON.stringify(f);
  const r = draft(f);
  const c = r.pa.scheduleC;
  expect(c).toBeDefined();
  expect([c?.line1a, c?.line6, c?.line22, c?.line31, c?.line37, c?.line38, c?.line39].map(v => v?.toFixed()))
    .toEqual(['54366', '1180', '438', '640', '1476', '3734', '50632']);
  const p = r.pa.pa40;
  expect([p.compensation, p.netBusinessIncome, p.totalPATaxableIncome, p.taxLiability, p.stateWithholding, p.taxDue, p.netOverpayment].map(v => v.toFixed()))
    .toEqual(['75000', '50632', '125632', '3857', '3857', '0', '0']);
  expect([r.pa.scheduleSP.eligibilityIncome, r.pa.scheduleSP.forgivenessPercentage, r.pa.scheduleSP.taxForgivenessCredit].map(v => v.toFixed()))
    .toEqual(['125632', '0', '0']);
  expect(r.pa.workingCredit.credit.toFixed()).toBe('0');
  expect(r.dependencyProof.federalEarnedIncomeCredit.toFixed()).toBe('0');
  expect(r.readiness).toMatchObject({ filingEligible: false, fullFederalCalculated: false });
  expect(r.readiness.blockers).toContain('final-2026-forms-unqualified');
  expect(r.pa.readiness.filingEligible).toBe(false);
  expect(JSON.stringify(f)).toBe(before);
});

// The reviewer's taxpayer 8 pays business liability insurance, legal fees, dues and a business telephone share.
// The 2025 business method admits only advertising, office expense, supplies, travel, meals, utilities and other expenses.
it.each([
  ['insurance', { insurance: '612.00' }],
  ['legal and professional fees', { legalAndProfessional: '850.00' }],
  ['dues and publications', { duesAndPublications: '295.00' }],
  ['telephone', { telephone: '504.00' }],
  ['depreciation', { depreciation: '900.00' }],
] as const)('PA2026 Schedule C draft rejects the %s cost class the 2025 method rejects', (_name, extra) => {
  const f = pa2026OrdinaryBusinessDraftFixture({ expenses: extra });
  expect(() => draft(f)).toThrow(/separately sourced deduction method/);
});

it.each([
  ['inventory', (f: Fixture) => { if (f.input.scheduleC) f.input.scheduleC.costOfGoodsSold = '100'; f.business.originalScheduleC = structuredClone(f.input.scheduleC); }, /inventory, other income, home office or accounting method/],
  ['accrual method', (f: Fixture) => { if (f.input.scheduleC) f.input.scheduleC.accountingMethod = 'accrual'; f.business.originalScheduleC = structuredClone(f.input.scheduleC); }, /inventory, other income, home office or accounting method/],
  ['unconfirmed cash method', (f: Fixture) => { Reflect.set(f.business, 'cashMethodConsistentConfirmed', null); }, /complete actual ordinary business method/],
  ['out-of-state business location', (f: Fixture) => {
    f.business.allocation.locations.push({ locationId: 'NJ-center', sourceReference: 'Fictional NJ studio lease', address: '1 Fictional Studio Road, Camden NJ 08101', state: 'NJ', from: '2026-01-01', through: '2026-12-31', systematicRegularOperationsConfirmed: true });
    // A complete zero NJ history gets past the composer, so the 2026 business gate itself decides.
    const [ny] = f.sources.otherStateTaxes.jurisdictions;
    f.sources.otherStateTaxes.jurisdictions.push({ ...ny, state: 'NJ', sourceReference: 'Fictional complete NJ payment history' });
  }, /Schedule C requires every operating location in Pennsylvania/],
  ['business loss', (f: Fixture) => {
    if (f.input.scheduleC) f.input.scheduleC.grossReceipts = '1500.00';
    f.input.form1099Nec = [];
    f.business.necOriginals = [];
    f.business.incomeReceipts = [{ ...f.business.incomeReceipts[2], amount: '1500.00' }];
    f.business.originalScheduleC = structuredClone(f.input.scheduleC);
    f.business.lossHistory = { status: 'two_profitable_years', sourceReference: 'Fictional prior profitable returns', priorProfits: [2024, 2025].map(taxYear => ({ taxYear, netProfit: '9000', accountName: f.input.taxpayer.primary.firstName + ' ' + f.input.taxpayer.primary.lastName, accountSsn: f.input.taxpayer.primary.ssn, businessActivity: 'Independent design services', sourceReference: 'Fictional prior return ' + taxYear })) };
  }, /business loss requires the federal self-employment earned-income method/],
] as const)('PA2026 Schedule C draft rejects %s', (_name, change, message) => {
  const f = pa2026OrdinaryBusinessDraftFixture();
  change(f);
  rebindPA2026Draft(f);
  expect(() => draft(f)).toThrow(message);
});

it('PA2026 Schedule C draft still requires the high-wage EIC proof', () => {
  // W-2 Box 1 70,244 is not strictly above the largest completed 2026 phaseout, so EIC and WPTC stay unproven.
  const f = pa2026OrdinaryBusinessDraftFixture();
  Object.assign(f.input.w2s[0], { wages: '70244', socialSecurityWages: '70244', medicareWages: '70244', stateWages: '70244' });
  f.input.paResidencySources.wages[0].payroll[0].grossCompensation = '70244';
  f.input.paResidencySources.wages[0].payroll[0].outsidePAServicesCompensation = '70244';
  rebindPA2026Draft(f);
  expect(() => draft(f)).toThrow(/does not prove completed EIC phaseout/);
});
