// Spec: spec/state/pa-ordinary-return.yaml.
import { expect, it } from 'vitest';
import { paOrdinaryReturnCompletionMethodWarnings } from '@/lib/guided-pa-ordinary-return-completion';
import { paMoverNonresidentFixture, withHomeStatePayments, withSecondW2 } from '../../fixtures/pa-ordinary-movers-nonresidents';

type Completion = Parameters<typeof paOrdinaryReturnCompletionMethodWarnings>[0];
const warnings = (f: ReturnType<typeof paMoverNonresidentFixture>) =>
  paOrdinaryReturnCompletionMethodWarnings(f.sources as unknown as Completion, false, f.input.paResidencySources.residency);

it('PA completion does not ask a nonresident commuter for a credit method for home-state tax', () => {
  const f = withHomeStatePayments(paMoverNonresidentFixture('nonresident-ny'), '2510');
  expect(warnings(f)).toContain('nonresident-home-state-tax-recorded');
  expect(warnings(f)).not.toContain('other-state-tax-credit-source-method-required');
});

it.each([
  ['a third-state account', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    f.sources.otherStateTaxes.jurisdictions.push({ ...f.sources.otherStateTaxes.jurisdictions[0], state: 'NJ', taxPaid: '100' });
  }],
  ['a part-year mover', (f: ReturnType<typeof paMoverNonresidentFixture>) => {
    const mover = paMoverNonresidentFixture('inbound');
    f.input.paResidencySources = mover.input.paResidencySources;
  }],
] as const)('PA completion keeps the credit method warning for %s', (_name, change) => {
  const f = withHomeStatePayments(paMoverNonresidentFixture('nonresident-ny'), '2510');
  change(f);
  expect(warnings(f)).toContain('other-state-tax-credit-source-method-required');
});

// Spec: part-year-outside-period-account. Codex's PR #14 mover: NY job January 1 to July 11 with $650 NY withheld,
// settled NY account 650/650. PA taxes neither the wages nor the withholding, so no credit method is outstanding.
const moverWithNYJob = () => {
  const f = withSecondW2(paMoverNonresidentFixture('inbound'), { wages: '15000.00', state: 'NY', stateWages: '15000.00', withheld: '650.00',
    payroll: { paidOn: '2025-07-11', serviceFrom: '2025-01-01', serviceThrough: '2025-07-11', pa: '0', outside: '15000.00' } });
  return withHomeStatePayments(f, '650.00', '650.00');
};
const partYearWarnings = (f: ReturnType<typeof paMoverNonresidentFixture>) =>
  paOrdinaryReturnCompletionMethodWarnings(f.sources as unknown as Completion, false, f.input.paResidencySources.residency, f.input);

it('PA completion records a part-year mover\'s other-state tax on wages outside the PA residency period without a credit method', () => {
  const f = moverWithNYJob();
  expect(partYearWarnings(f)).toContain('part-year-outside-residency-tax-recorded');
  expect(partYearWarnings(f)).not.toContain('other-state-tax-credit-source-method-required');
});

it('PA completion keeps the credit method warning when the NY job ran past the move', () => {
  const f = moverWithNYJob();
  Object.assign(f.input.paResidencySources.wages[1].payroll[0], { serviceThrough: '2025-08-30', paidOn: '2025-08-30' });
  expect(partYearWarnings(f)).toContain('other-state-tax-credit-source-method-required');
});
