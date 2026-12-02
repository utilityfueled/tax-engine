// Spec: spec/state/pa-ordinary-return.yaml.
import { expect, it } from 'vitest';
import { paOrdinaryReturnCompletionMethodWarnings } from '@/lib/guided-pa-ordinary-return-completion';
import { paMoverNonresidentFixture, withHomeStatePayments } from '../../fixtures/pa-ordinary-movers-nonresidents';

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
