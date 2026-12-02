/**
 * Adversarial review triage (scratchpad adv/pa/findings.md), engine items. Expected amounts were hand-derived first.
 * Spec: state/pa-ordinary-return.yaml (single-w2-mover-boundaries) and state/pa-2026-ordinary-draft.yaml.
 */
import Decimal from 'decimal.js';
import { afterEach, expect, it, vi } from 'vitest';
import { calculatePA2026OrdinaryDraft, calculatePAOrdinaryReturn } from '@/engine/state/pa-ordinary-return.js';
import { paMoverNonresidentFixture, rebindPAMover } from '../../fixtures/pa-ordinary-movers-nonresidents.js';
import { pa2026OrdinaryBankInterestFixture, pa2026OrdinaryDraftFixture, rebindPA2026Draft } from '../../fixtures/pa-2026-ordinary-draft.js';

afterEach(() => vi.useRealTimers());

const lines = (pa40: ReturnType<typeof calculatePAOrdinaryReturn>['pa40']) =>
  [pa40.compensation, pa40.taxLiability, pa40.stateWithholding, pa40.taxDue, pa40.netOverpayment].map(v => v.toFixed());

/** Outbound PA-to-NC mover (move Jun 15, 160 PA days): the PA job's last check is paid after the move. */
function outboundFinalCheck(finalOutside = '0') {
  const f = paMoverNonresidentFixture('outbound');
  const [row] = f.input.paResidencySources.wages;
  const finalPA = new Decimal('1500').minus(finalOutside).toFixed(2);
  row.payroll = [
    { sourceReference: 'Fictional payroll through Jun 6', paidOn: '2025-06-06', serviceFrom: '2025-01-01', serviceThrough: '2025-06-06',
      grossCompensation: '30000.00', paServicesCompensation: '30000.00', outsidePAServicesCompensation: '0' },
    { sourceReference: 'Fictional final check', paidOn: '2025-06-20', serviceFrom: '2025-06-07', serviceThrough: '2025-06-13',
      grossCompensation: '1500.00', paServicesCompensation: finalPA, outsidePAServicesCompensation: finalOutside },
  ];
  return rebindPAMover(f);
}

// Item 6. PA-40 IN 2025 page 42: compensation for services performed in PA is PA-source income whether it is received
// while a resident or a nonresident, so a final check for PA work paid after the move is included either way.
// 30,000.00 + 1,500.00 = 31,500 (Box 16); 31,500 x 3.07% = 967.05 -> 967; withholding 967.05 -> 967.
it('PA ordinary includes an outbound mover\'s final check for PA work paid after the move', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 2, 12));
  const f = outboundFinalCheck();
  expect(lines(calculatePAOrdinaryReturn(f.input, f.facts, f.sources).pa40)).toEqual(['31500', '967', '967', '0', '0']);
});

// A cross-period check that includes work outside PA still needs its own source method (resident cash-basis receipt
// versus nonresident sourcing differ for the outside part).
it('PA ordinary still holds a cross-period final check that includes work outside PA', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 0, 2, 12));
  const f = outboundFinalCheck('500.00');
  expect(() => calculatePAOrdinaryReturn(f.input, f.facts, f.sources)).toThrow(/cross-period or deferred compensation requires its actual source method/);
});

// Item 5. A full-year resident's only income is one W-2, all subject to withholding; the employer under-withheld.
// 75,000 x 3.07% = 2,302.50 -> 2,303; withholding 2,284.00; line 26 = 19. REV-413(I) 2026 requires estimates only for
// income not subject to withholding, so no estimate or underpayment interest dependency arises.
it('PA 2026 draft shows a balance due when all income is wages and the employer under-withheld', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 2, 12));
  const f = pa2026OrdinaryDraftFixture('resident');
  f.input.w2s[0].stateTaxWithheld = '2284.00';
  f.facts.timing.remainingTaxPayment = { status: 'expected_payment', date: '2027-04-15', amountAppliedToTax: '19', sourceReference: 'Fictional planned myPATH payment' };
  rebindPA2026Draft(f);
  const draft = calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources);
  expect(draft.readiness.filingEligible).toBe(false);
  expect(lines(draft.pa.pa40)).toEqual(['75000', '2303', '2284', '19', '0']);
});

// Interest is not subject to withholding, so a 2026 part-year draft with bank interest and a balance still holds; and a
// wage-only balance still needs the remaining-payment record to match it.
it.each([
  ['bank interest beside the wages', () => {
    const f = pa2026OrdinaryBankInterestFixture('part_year');
    f.input.w2s[0].stateTaxWithheld = '1100.00';
    f.facts.timing.remainingTaxPayment = { status: 'expected_payment', date: '2027-04-15', amountAppliedToTax: '100', sourceReference: 'Fictional planned payment' };
    rebindPA2026Draft(f);
    return f;
  }, /reported PA withholding must cover fresh PA tax without an unsourced interest dependency/],
  ['a wage-only balance with no remaining-payment record', () => {
    const f = pa2026OrdinaryDraftFixture('resident');
    f.input.w2s[0].stateTaxWithheld = '2284.00';
    rebindPA2026Draft(f);
    return f;
  }, /actual or expected remaining payment principal must equal fresh printed tax due/],
] as const)('PA 2026 draft still holds a balance due with %s', (_name, make, message) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2027, 0, 2, 12));
  const f = make();
  let thrown = '';
  try { calculatePA2026OrdinaryDraft(f.input, f.facts, f.sources); } catch (e) { thrown = (e as Error).message; }
  expect(thrown).toMatch(message);
});
