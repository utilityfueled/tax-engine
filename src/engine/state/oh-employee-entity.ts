/** Spec: state/oh-employee-entity.yaml. Shared employer-form admission for the Ohio employee methods. */
import type { OhioEmployeeEntity } from '@/models/ohio-employee-entity.js';

/**
 * Returns the specific hold reason, or undefined when the employee's compensation is ordinary employee compensation.
 * A C corporation keeps each method's existing confirmations. Any other employer states the employee's ownership and
 * that the W-2 employer is not a PEO; a 20%-or-more owner of a pass-through employer holds (R.C. 5747.01(B); for the
 * reciprocal methods, Schedule of Adjustments line 14).
 */
export function ohioEmployeeEntityHold(entity: OhioEmployeeEntity, method: 'reciprocal' | 'ordinary'): string | undefined {
  if (entity.entityType === 'c_corporation') return undefined;
  if (!['pass_through_entity', 'government', 'tax_exempt_organization'].includes(entity.entityType)) return 'the employer entity type is not recognized';
  if (entity.notPEOConfirmed !== true || entity.employeeOwnership === undefined) return 'confirm the employee ownership of the employer and that the W-2 employer is not a PEO';
  if (entity.entityType === 'pass_through_entity' && entity.employeeOwnership === 'owner_20_percent_or_more') {
    return method === 'reciprocal'
      ? 'compensation of a 20 percent or more owner of a pass-through employer is not reciprocity compensation on Schedule of Adjustments line 14 and needs the pass-through owner method'
      : 'compensation of a 20 percent or more owner of a pass-through employer is business income under R.C. 5747.01(B) and needs the pass-through owner method';
  }
  if (entity.entityType !== 'pass_through_entity' && entity.employeeOwnership !== 'not_owner') return 'a government or tax-exempt employer has no owners; the employee ownership must be not_owner';
  return undefined;
}
