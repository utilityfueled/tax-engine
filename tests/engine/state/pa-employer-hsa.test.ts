/** Spec: state/pa-ordinary-return.yaml (employer-hsa-exclusion). Expected amounts were hand-derived before product output. */
import { afterEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { Form8889ByOwnerSchema } from '@/models/inputs.js';
import { paResidentBaseFixture, rebindPAMover } from '../../fixtures/pa-ordinary-movers-nonresidents.js';

afterEach(() => vi.useRealTimers());

type Fixture = ReturnType<typeof paResidentBaseFixture>;

function compose(f: Fixture) {
  const year = f.input.taxpayer.taxYear;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(year + 1, 0, 2, 12));
  const pa = year === 2025 ? calculatePAOrdinaryReturn(f.input, f.facts, f.sources) : calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources).pa;
  return [pa.pa40.compensation, pa.pa40.totalPATaxableIncome, pa.pa40.taxLiability, pa.pa40.stateWithholding, pa.pa40.taxDue, pa.pa40.netOverpayment].map(v => v.toFixed());
}

/** Full-year Harrisburg resident: Box 1 = Box 5 = Box 16 80,000.00 (code W is outside all three), $120 interest. */
function withHsa(year: 2025 | 2026, codeW: string | undefined, account: Record<string, unknown> | undefined) {
  const f = paResidentBaseFixture(year);
  Object.assign(f.input.w2s[0], { wages: '80000.00', medicareWages: '80000.00', socialSecurityWages: '80000.00', stateWages: '80000.00', stateTaxWithheld: '2460.00' });
  if (codeW !== undefined) f.input.w2s[0].box12CodeW = codeW;
  Object.assign(f.input.paResidencySources.wages[0].payroll[0], { grossCompensation: '80000.00', paServicesCompensation: '80000.00', outsidePAServicesCompensation: '0' });
  if (account) f.input.form8889ByOwner = Form8889ByOwnerSchema.parse({ primary: {
    accountOwner: 'primary', coverageByMonth: Array(12).fill('self_only'), useLastMonthRule: false, contributionsMade: '0', employerContributions: codeW, ...account } });
  rebindPAMover(f);
  if (f.input.form1099Int.length) delete f.sources.eitcChildInventory;
  return f;
}

// 80,000 + 120 = 80,120 x 3.07% = 2,459.684 -> 2,460; withheld 2,460; nothing due or refunded, exactly as without code W.
it.each([2025, 2026] as const)('PA ordinary excludes an employer HSA contribution in W-2 Box 12 code W from compensation for %s', year => {
  const lines = ['80000', '80120', '2460', '2460', '0', '0'];
  expect(compose(withHsa(year, undefined, undefined))).toEqual(lines);
  expect(compose(withHsa(year, '900.35', {}))).toEqual(lines);
});

it.each([
  ['no Form 8889', '900.35', undefined, /PA HSA contribution source method/],
  ['a personal contribution that belongs on PA Schedule O line 6', '900.35', { contributionsMade: '500.00' }, /PA Schedule O line 6 and PA-40 line 10/],
  // The 2025 self-only limit is $4,300 (Rev. Proc. 2024-25), so $4,500.00 of code W exceeds Form 8889 line 8.
  ['employer contributions above the federal limit', '4500.00', {}, /above the federal Form 8889 line 8 limit/],
  ['an HSA distribution', '900.35', { distributionsReceived: '100.00', qualifiedMedicalExpenses: '100.00' }, /HSA distributions/],
  ['Form 8889 line 9 that differs from code W', '900.35', { employerContributions: '900.00' }, /above the federal Form 8889 line 8 limit/],
] as const)('PA ordinary holds code W with %s', (_name, codeW, account, message) => {
  expect(() => compose(withHsa(2025, codeW, account))).toThrow(message);
});

// A Form 8889 with only a personal deposit and no code W is a Schedule O deduction the ordinary return does not carry.
it.each([2025, 2026] as const)('PA ordinary holds a personal HSA deposit with no code W for %s', year => {
  expect(() => compose(withHsa(year, undefined, { contributionsMade: '500.00', employerContributions: '0' }))).toThrow(/Form 8889 health savings account without W-2 Box 12 code W/);
});
