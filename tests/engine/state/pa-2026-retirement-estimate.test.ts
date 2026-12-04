/** Spec: spec/state/pa-2026-retirement-estimate.yaml#legacy-hold. */
import assert from 'node:assert/strict';
import { expect, it } from 'vitest';
import * as retirement from '@/engine/state/pa-retirement-sources';
import { guidedPARetirementSourceFixture } from '../../fixtures/guided-pa-bridge-complete';

export function pensionFixture() {
  const { input, source } = guidedPARetirementSourceFixture();
  const original = input.form1099R?.[0];
  assert.ok(original);
  input.taxpayer.taxYear = 2026;
  input.taxpayer.stateResidency = 'full-year';
  input.w2s = [];
  Object.assign(original, { taxYear: 2026, stateWithheld: '0', stateTaxWithheld: '0', stateDistribution: '0' });
  delete original.state;
  source.sourceTaxYear = 2026;
  const row = source.statements[0];
  Object.assign(row, { sourceTaxYear: 2026, original: structuredClone(original) });
  row.qualification.distributionDate = '2026-01-30';
  Object.assign(row.withholding, { state: '', amount: '0' });
  return { input, source, original, row };
}

it('keeps the 2025 method closed to 2026 and holds uncertain pension or payment records', () => {
  const { input, source } = pensionFixture();
  expect(() => retirement.calculatePARetirementSources(input, source, { status: 'resident' })).toThrow(/actual2025/);
  const calculate = retirement.calculatePA2026ExcludedPensionForEstimate;
  expect(calculate(input, source).excludedEligibleRetirement.toFixed()).toBe('5000');
  for (const mutate of [
    ({ input }: ReturnType<typeof pensionFixture>) => { input.taxpayer.stateResidency = 'part-year'; },
    ({ row }: ReturnType<typeof pensionFixture>) => { row.qualification.recurringLifetimePaymentsAvailableConfirmed = null; },
    ({ row }: ReturnType<typeof pensionFixture>) => { row.qualification.distributionDate = '2027-01-30'; },
    ({ row, original }: ReturnType<typeof pensionFixture>) => {
      Object.assign(original, { state: 'PA', stateWithheld: '0.01', stateDistribution: '5000' });
      row.original = structuredClone(original);
      Object.assign(row.withholding, { state: 'PA', amount: '0.01' });
    },
  ]) {
    const fixture = pensionFixture();
    mutate(fixture);
    expect(() => calculate(fixture.input, fixture.source)).toThrow();
  }
});
