/** Private original-bound proof that Ohio withholding on a PA resident's reciprocal wages is refunded by Ohio.
 * Spec: state/pa-reciprocal-ohio-refund.yaml. Blank answers stay unknown. */
import { z } from 'zod';

const answer = z.boolean().nullable();
const year = z.number().int().nullable();
const owner = z.object({ firstName: z.string(), lastName: z.string(), ssn: z.string() }).strict();

export const PAReciprocalOhioRefundSourcesSchema = z.object({
  sourceTaxYear: year,
  sourceReference: z.string(),
  sourceFactsConfirmed: answer,
  owner,
  originals: z.array(z.object({
    originalIndex: z.number().int().nullable(),
    sourceReference: z.string(),
    sourceFactsConfirmed: answer,
    originalW2: z.record(z.string(), z.unknown()).optional(),
    ohioWithheld: z.string(),
    employeeCompensationOnlyConfirmed: answer,
    ohioServicesWhilePAResidentConfirmed: answer,
    employerOwnership: z.enum(['', 'not_pass_through_owner', 'pass_through_owner_below_20_percent', 'pass_through_owner_20_percent_or_more']),
    /** Mover only: Box 1 wages paid while a PA resident, from the payroll register. Required when the W-2 has Box 12
     * elective deferrals, because PA payroll includes them and Ohio line 14 does not. */
    paPeriodFederalWages: z.string().optional(),
  }).strict()),
  ohioRefundClaim: z.object({
    sourceTaxYear: year,
    sourceReference: z.string(),
    form: z.enum(['', 'IT 1040']),
    ohioResidency: z.enum(['', 'nonresident', 'part_year_resident', 'full_year_resident']),
    status: z.enum(['', 'filed', 'will_file']),
    filedOn: z.string(),
    noOtherOhioIncomeConfirmed: answer,
    reciprocityWagesDeducted: z.string(),
    refundRequested: z.string(),
  }).strict(),
}).strict();
export type PAReciprocalOhioRefundSources = z.infer<typeof PAReciprocalOhioRefundSourcesSchema>;
