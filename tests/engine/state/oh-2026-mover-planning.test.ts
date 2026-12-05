/** Spec state/oh-2026-mover-estimate.yaml#in-year-saved-wage-estimate. */
import { expect, it } from 'vitest';
import { calculateOhio2026MoverEstimate } from '@/engine/state/oh-2026-mover-estimate';
import { mover2026IntoTwoEmployers, ohio2026MoverFixture } from '../../fixtures/oh-2026-mover-draft';

function records(withholding = '800') {
  const shape = structuredClone(mover2026IntoTwoEmployers);
  const ohio = shape.employers?.[1];
  if (!ohio?.rows[0] || !ohio.service[0]) throw new Error('Missing fictional Ohio employer');
  ohio.rows[0].withheld = withholding;
  ohio.service[0].to = '2026-11-30';
  const { input, sources } = ohio2026MoverFixture(shape);
  delete input.ohioPayments;
  return { input, sources };
}

const assumptions = { observedOn: '2026-12-03', noMoreWagesOrChangesExpected: true as const };
it.each([['800', '60'], ['700', '-40']])('estimates the two-job mover from actual December records with Ohio withholding %s', (withholding, difference) => {
  const { input, sources } = records(withholding);
  const result = calculateOhio2026MoverEstimate(input, sources, assumptions, '2026-12-03');
  expect([result.wages, result.taxBeforeCredits, result.nonresidentCredit, result.incomeTax, result.withholding, result.withholdingDifference].map(amount => amount.toFixed()))
    .toEqual(['61000', '1234', '494', '740', withholding, difference]);
  expect(result.filingQualified).toBe(false);
});

it('requires both actual payrolls up to the observation and a confirmed unchanged rest of year', () => {
  const { input, sources } = records();
  expect(() => calculateOhio2026MoverEstimate(input, sources, assumptions, 'not-a-date')).toThrow();
  const beforeFinalPayroll = { ...assumptions, observedOn: '2026-11-01' };
  expect(() => calculateOhio2026MoverEstimate(input, sources, beforeFinalPayroll, '2026-12-03'))
    .toThrow(/actual payroll payment date.*observation/i);
  for (const assumption of [{ ...assumptions, observedOn: '2026-12-04' }, { ...assumptions, noMoreWagesOrChangesExpected: false }]) {
    expect(() => calculateOhio2026MoverEstimate(input, sources, assumption, '2026-12-03')).toThrow();
  }
  const current = input.w2s[1];
  if (!current) throw new Error('Missing W-2');
  current.wages = '37600';
  expect(() => calculateOhio2026MoverEstimate(input, sources, assumptions, '2026-12-03')).toThrow();
});
