/**
 * Spec: state/oh-employee-entity.yaml. The employer's legal form on an Ohio employee method.
 * R.C. 5747.01(B) treats compensation from a pass-through entity to an investor owning at least 20% as business
 * income, and Schedule of Adjustments line 14 (2025 IT 1040 booklet p.20) excludes the same owner from reciprocity
 * compensation. The test is the employee's ownership, not the employer's legal form: an ordinary employee of an LLC,
 * S corporation, partnership, government or nonprofit is an employee like any other.
 */
import { z } from 'zod';

export const OhioEmployeeEntityTypeSchema = z.enum(['c_corporation', 'pass_through_entity', 'government', 'tax_exempt_organization']);
/** Fields added beside entityType on every 2026 employee method and the 2025 resident credit method. */
export const ohioEmployeeEntityFields = {
  entityType: OhioEmployeeEntityTypeSchema,
  /** Required for any employer other than a C corporation: the W-2 employer is the actual employer, not a PEO. */
  notPEOConfirmed: z.literal(true).optional(),
  /** Required for any employer other than a C corporation. */
  employeeOwnership: z.enum(['not_owner', 'owner_below_20_percent', 'owner_20_percent_or_more']).optional(),
};
export type OhioEmployeeEntity = {
  entityType: z.infer<typeof OhioEmployeeEntityTypeSchema> | string;
  notPEOConfirmed?: true;
  notPassThroughOrPEOConfirmed?: true;
  employeeOwnership?: 'not_owner' | 'owner_below_20_percent' | 'owner_20_percent_or_more';
};
