/** Spec: state/oh-mover-reciprocity.yaml#pass-through-owner. Booklet p.20 (Schedule of Adjustments line 14): "Exception:
 * This deduction does not apply to compensation from a pass-through entity in which you directly or indirectly own at least
 * 20%. R.C. 5733.40(A)(7) reclassifies such compensation as a distributive share of income from the pass-through entity."
 * Booklet p.10 lists that compensation as business income. The Ohio-to-PA mover path only deducts reciprocal-period pay
 * when the owner confirmed there is no business income, so a 20%-or-more pass-through owner never reaches line 14. */
import { expect, it } from 'vitest';
import { calculateFederalTax } from '@/engine/federal.js';
import { calculateOhioResidentReturnFromFederal } from '@/engine/state/oh-engine.js';
import { ohioMoverWithHeader } from '../../fixtures/oh-mover-official-review.js';
import { ohioToPennsylvaniaMover2025Shapes } from '../../fixtures/pa-oh-reciprocal-pairs.js';

const ohio = (input: ReturnType<typeof ohioMoverWithHeader>) => calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });

it('OH 2025 Ohio-to-PA mover keeps a 20 percent pass-through owner out of Schedule of Adjustments line 14', () => {
  // The confirmed no-business mover deducts 24,860 on line 14 (spec oh-mover-reciprocity.yaml#stays-in-ohio).
  const ordinary = ohioMoverWithHeader(ohioToPennsylvaniaMover2025Shapes.workStaysInOhio);
  expect(ohio(ordinary).scheduleOfAdjustments.line14_reciprocityWages.toFixed()).toBe('24860');
  // An owner of 20 percent or more of the paying pass-through entity cannot confirm "no business income": the same pay is
  // business income, so the mover path holds by name instead of deducting it.
  const owner = ohioMoverWithHeader(ohioToPennsylvaniaMover2025Shapes.workStaysInOhio);
  if (!owner.ohioResidency) throw new Error('Fictional residency facts required');
  owner.ohioResidency.noBusinessIncomeConfirmed = false;
  expect(() => ohio(owner)).toThrow('reciprocal-period Ohio compensation needs the confirmed no-business inventory (a 20 percent pass-through owner is business income)');
});
