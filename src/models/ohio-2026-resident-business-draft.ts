/** Spec: spec/state/oh-2026-resident-business-draft.yaml. Documentary scope, no scalar tax overrides. */
import { z } from 'zod';
import { Ohio2026OrdinarySourcesSchema } from './ohio-2026-return-draft.js';

export const OHIO_2026_RESIDENT_BUSINESS_METHOD = 'oh-2026-full-year-resident-business-employee-draft-v1';
const reference = z.string().trim().min(1);

/** The ordinary employee packet for the W-2s plus the bound Schedule C review. */
export const Ohio2026ResidentBusinessSourcesSchema = Ohio2026OrdinarySourcesSchema.omit({
  seniorCreditHistory: true, federalDependentReview: true, noQualifyingEitcChildrenConfirmed: true,
}).extend({
  methodId: z.literal(OHIO_2026_RESIDENT_BUSINESS_METHOD),
  noQualifyingEitcChildrenConfirmed: z.literal(true),
  /** R.C. 5747.01(A)(34): no qualifying capital gains or payroll deduction this year. */
  noQualifyingCapitalGainsOrPayrollDeductionConfirmed: z.literal(true),
  businessOriginal: z.strictObject({
    sourceReference: reference,
    sourceTaxYear: z.literal(2026),
    accountHolder: z.literal('primary'),
    businessName: reference,
    soleProprietorshipOwnedByPrimaryConfirmed: z.literal(true),
    cashMethodBooksConfirmed: z.literal(true),
    allReceiptsAndExpensesIncludedConfirmed: z.literal(true),
    noHomeOfficeVehicleDepreciationOrInventoryConfirmed: z.literal(true),
  }),
}).strict();
export type Ohio2026ResidentBusinessSources = z.infer<typeof Ohio2026ResidentBusinessSourcesSchema>;
