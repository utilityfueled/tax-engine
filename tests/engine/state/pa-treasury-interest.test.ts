/** Spec: state/pa-ordinary-w2-private-paper.yaml (treasury-interest-schedule-a-line-7). Expected amounts were hand-derived first. */
import { afterEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { paResidentBaseFixture, rebindPAMover } from '../../fixtures/pa-ordinary-movers-nonresidents.js';

afterEach(() => vi.useRealTimers());

/** Full-year Harrisburg resident: W-2 50,000.00 ($1,539.00 PA withheld) and one bank statement of $120.00 Box 1. */
function withTreasury(year: 2025 | 2026, box3: string) {
  const f = paResidentBaseFixture(year);
  const [bank] = f.input.form1099Int, [interest] = f.input.paResidencySources.interest;
  if (!bank || !interest) throw new Error('fictional bank statement required');
  bank.usSavingsBondInterest = box3;
  interest.original = structuredClone(bank);
  rebindPAMover(f);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(year + 1, 0, 2, 12));
  return f;
}

// PA-40 A IN 04-25 p.4: Line 1 120.00 + 512.34 = 632.34 -> 632; Line 7 512.34 -> 512; Line 10 = 632 - 512 = 120 = Line 16.
// PA-40 Line 2 120; Line 9 50,120; 50,120 x 3.07% = 1,538.684 -> 1,539; withheld 1,539; nothing due, exactly as without Box 3.
it('PA ordinary puts a resident\'s Box 3 Treasury interest on Schedule A Line 7', () => {
  const f = withTreasury(2025, '512.34');
  const pa = calculatePAOrdinaryReturn(f.input, f.facts, f.sources);
  const a = pa.scheduleA;
  expect([a.line1, a.line4, a.line7, a.line9, a.line10, a.line16].map(v => v.toFixed(0))).toEqual(['632', '632', '512', '512', '120', '120']);
  expect([pa.pa40.interest, pa.pa40.totalPATaxableIncome, pa.pa40.taxLiability, pa.pa40.stateWithholding, pa.pa40.taxDue].map(v => v.toFixed(0)))
    .toEqual(['120', '50120', '1539', '1539', '0']);
});

it('PA 2026 draft holds Box 3 Treasury interest with the Schedule A Line 7 message', () => {
  const f = withTreasury(2026, '512.34');
  expect(() => calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources))
    .toThrow(/U\.S\. Treasury interest \(Form 1099-INT Box 3\) is printed on PA Schedule A Line 7 only for a full-year 2025 resident/);
});
