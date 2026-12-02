/**
 * Spec: state/oh-mover-reciprocity.yaml. A 2025 part-year Ohio resident whose other domicile period is in a reciprocity
 * state (IN, KY, MI, PA, WV) and who kept working in Ohio during that period.
 *
 * 2025 booklet printed page 20, Schedule of Adjustments "Line 14 - Reciprocity Wages. Enter compensation amounts earned
 * in Ohio during the portion of the year that you were a resident of Indiana, Kentucky, Michigan, Pennsylvania, and/or
 * West Virginia." Printed page 35, IT NRC line 1: "Do not enter in Column B any compensation deducted on lines 14, 21,
 * 32, 33, or 38 of the Ohio Schedule of Adjustments." So the reciprocal-period Ohio compensation (the owner's
 * nonresidentOhioAmount for wages) is deducted on line 14 and left out of IT NRC Column B.
 */
import type { OhioResidencyFacts } from '@/models/ohio-residency.js';
import { d, roundDollar } from '@/utils/decimal.js';
import type Decimal from 'decimal.js';

const reciprocityStates = ['IN', 'KY', 'MI', 'PA', 'WV'];

/** Undefined when no owner has reciprocal-period Ohio compensation; otherwise the line 14 amount and the IT NRC facts. */
export function ohioMoverReciprocity(facts: OhioResidencyFacts): { deduction: Decimal; nrcFacts: OhioResidencyFacts } | undefined {
  let deduction = d(0);
  // A shallow copy: the facts may carry Decimal values, which structuredClone cannot copy.
  const owners = facts.owners.map(owner => {
    const amounts = owner.amounts, wages = amounts?.wages;
    if (!amounts || !wages || !d(wages.nonresidentOhioAmount).gt(0) || !owner.periods.some(period => reciprocityStates.includes(period.domicileState))) return owner;
    if (owner.status !== 'part_year_resident' || owner.periods.length !== 2 || !owner.periods.some(period => period.domicileState === 'OH')
      || owner.periods.some(period => period.domicileState !== 'OH' && !reciprocityStates.includes(period.domicileState))) {
      throw new Error('Ohio reciprocal-period compensation: only a part-year resident with one Ohio period and one reciprocity-state period is admitted');
    }
    deduction = deduction.plus(d(wages.nonresidentOhioAmount));
    return { ...owner, amounts: { ...amounts, wages: { ...wages, nonresidentOhioAmount: '0' } } };
  });
  // Ohio lines are whole dollars (booklet p.5); the cents W-2 original rounds once on line 14.
  return deduction.isZero() ? undefined : { deduction: roundDollar(deduction), nrcFacts: { ...facts, owners } };
}
