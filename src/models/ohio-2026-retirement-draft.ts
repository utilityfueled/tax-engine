/** Spec: spec/state/oh-2026-retirement-draft.yaml. Documentary scope only; no scalar tax or credit overrides. */
import { z } from 'zod';

export const OHIO_2026_RETIREMENT_METHOD = 'oh-2026-resident-retirement-draft-v1';
const reference = z.string().trim().min(1).max(200);
const yes = z.literal(true);

export const Ohio2026RetirementSourcesSchema = z.strictObject({
  methodId: z.literal(OHIO_2026_RETIREMENT_METHOD),
  taxYear: z.literal(2026), sourceReference: reference, sourceFactsConfirmed: yes,
  /** The federal originals (everything but the Ohio residency packet) as entered; any later change holds. */
  originalTaxInput: z.record(z.string(), z.unknown()),
  allIncomeAndAdjustmentOriginalsIncludedConfirmed: yes, noOtherIncomeOrAdjustmentSourcesConfirmed: yes,
  noOtherOhioAdditionsOrDeductionsConfirmed: yes, noOtherOhioCreditSourcesConfirmed: yes,
  noOtherStateTaxOnOhioResidentIncomeConfirmed: yes, noTaxingSchoolDistrictResidencyConfirmed: yes,
  noOtherPaymentOrRefundableCreditSourcesConfirmed: yes,
  /** R.C. 5747.055(B): "retirement benefits, annuities, or distributions that are made from or pursuant to a pension ...". */
  pensionOriginal: z.strictObject({
    sourceReference: reference, sourceTaxYear: z.literal(2026), payer: reference,
    employerPensionNotIraConfirmed: yes, receivedOnAccountOfRetirementConfirmed: yes,
    periodicPaymentsNoLumpSumDistributionElectionConfirmed: yes,
  }),
  socialSecurityOriginal: z.strictObject({
    sourceReference: reference, sourceTaxYear: z.literal(2026), titleIIBenefitsConfirmed: yes,
    noBenefitsForEarlierYearsConfirmed: yes,
  }),
  /** R.C. 5747.055: the senior credit is once per return and the retirement credit "only one such credit ... for each return". */
  seniorCreditHistory: z.strictObject({
    sourceReference: reference, completeOhioCreditHistoryConfirmed: yes, noPriorSeniorLumpSumElectionConfirmed: yes,
    noRetirementLumpSumElectionConfirmed: yes,
  }),
});
export type Ohio2026RetirementSources = z.infer<typeof Ohio2026RetirementSourcesSchema>;
