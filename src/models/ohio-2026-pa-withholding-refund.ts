/** Full-year Ohio resident whose employer withheld PA tax on reciprocal compensation.
 * Spec: state/oh-pa-reciprocal-withholding-refund.yaml. */
import { z } from 'zod';
import { Ohio2026BankInterestEmployeeSourcesSchema, Ohio2026OrdinarySourcesSchema } from './ohio-2026-return-draft.js';

export const OHIO_2026_PA_WITHHOLDING_REFUND_METHOD = 'oh-2026-pa-withholding-refund-resident-draft-v1' as const;
const reference = z.string();
export const Ohio2026PaWithholdingRefundSourcesSchema = Ohio2026OrdinarySourcesSchema.omit({ seniorCreditHistory: true }).extend({
  methodId: z.literal(OHIO_2026_PA_WITHHOLDING_REFUND_METHOD),
  paRefundOriginals: z.array(z.object({
    w2Index: z.number().int().nonnegative(),
    sourceReference: reference,
    paWithheld: z.string(),
    employeeCompensationOnlyConfirmed: z.literal(true),
    paServicesWhileOhioResidentConfirmed: z.literal(true),
  }).strict()).max(20),
  paRefundClaim: z.object({
    sourceTaxYear: z.number().int(),
    sourceReference: reference,
    form: z.literal('PA-40'),
    residency: z.enum(['nonresident', 'part_year', 'resident']),
    status: z.enum(['', 'filed', 'will_file']),
    filedOn: z.string(),
    owner: z.object({ firstName: z.string(), lastName: z.string(), ssn: z.string() }).strict(),
    reciprocalResidenceStatementSourceReference: reference,
    w2CopySourceReference: reference,
    ohioResidentReturnCopySourceReference: reference,
    refundRequested: z.string(),
  }).strict(),
  /** Spec state/oh-pa-reciprocal-bank-interest.yaml: one ordinary bank account (resident income). */
  bankInterestOriginal: Ohio2026BankInterestEmployeeSourcesSchema.shape.bankInterestOriginal.optional(),
}).strict();
export type Ohio2026PaWithholdingRefundSources = z.infer<typeof Ohio2026PaWithholdingRefundSourcesSchema>;
