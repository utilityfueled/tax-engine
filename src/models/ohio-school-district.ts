/** Actual school-district sources; all source answers are supplied, without defaults. */
import { z } from 'zod';
const reference = z.string().trim().min(1);
const money = z.string().trim().regex(/^\d+(?:\.\d{1,2})?$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const district = z.string().regex(/^\d{4}$/);
const none = z.object({ kind: z.literal('none') }).strict();
const address = z.object({ street: reference, apt: z.string().optional(), city: reference, state: reference, zip: reference }).strict();
const identity = z.object({ firstName: reference, lastName: reference, ssn: reference, dateOfBirth: date }).strict();
const receipt = z.object({
  accountName: reference, accountSsn: reference, taxYear: z.number().int(), returnType: z.literal('sd100'),
  kind: z.literal('estimated'), date, amount: money, confirmationNumber: reference,
}).strict();
const prior = z.discriminatedUnion('status', [
  z.object({ status: z.literal('no_return'), sourceReference: reference }).strict(),
  z.object({ status: z.literal('filed_return'), sourceReference: reference, taxYear: z.number().int(),
    returnType: z.literal('sd100'), districtCode: district, accountName: reference, accountSsn: reference,
    filingStatus: z.literal('single'), periodStart: date, periodEnd: date, returnKind: z.literal('original'),
    filedDate: date, filingExtension: none, line8: money, line19: money, electedCreditCarryforward: money,
  }).strict(),
]);
/** Separate dated PY originals; no guessed resident percentage or cash projection. */
const partYearWageSources = z.object({
  method: z.literal('specific_payroll'), sourceReference: reference, allOriginalPayrollIncludedConfirmed: z.literal(true),
  residenceOriginals: z.array(z.object({sourceReference: reference, from: date, through: date, domicileState: z.enum(['OH','VA']), originalAddress: address}).strict()).length(2),
  payrollOriginals: z.array(z.object({sourceReference: reference, payrollId: reference, w2Index: z.number().int().nonnegative(), accountHolder: z.literal('primary'), taxYear: z.number().int(),
    originalTaxpayer: identity, employer: z.object({name: reference, ein: reference}).strict(), paidOn: date, serviceFrom: date, serviceThrough: date,
    serviceState: z.enum(['OH','VA']), noOhioServicesOutsideOhioConfirmed: z.literal(true), grossWages: money, federalWithheld: money,
    stateRows: z.array(z.object({state: z.enum(['OH','VA']), wages: money, withheld: money}).strict()).min(1),
    schoolReporting: z.discriminatedUnion('status', [z.object({status: z.literal('none')}).strict(),z.object({status: z.literal('reported'),districtCode: district,wages: money,withheld: money}).strict()]),
  }).strict()).min(1),
}).strict();
const districtLookup = z.object({ sourceReference: reference, taxYear: z.number().int(), lookupDate: date,
  originalAddress: address, districtCode: district, districtName: reference, officialResultMatchedConfirmed: z.literal(true),
}).strict();
/** Spec: state/oh-sd-100-district-register.yaml#in-ohio-move. A full-year Ohio resident who moved
 * between two Ohio school districts once. The earlier home is a separate original with its own
 * official lookup; the current home stays in residence/lookup. Booklet proration by residency
 * factor applies only when specific identification is confirmed unavailable; otherwise the
 * dated pay records identify the wages received in each district. */
const priorHome = z.object({ sourceReference: reference, from: date, through: date, originalAddress: address, lookup: districtLookup }).strict();
/** Spec: state/oh-sd-100-district-register.yaml#in-ohio-move-specific-payroll. Every dated pay check
 * of every W-2; a check belongs to the district of residence on its pay date. */
const payCheck = z.object({ sourceReference: reference, payrollId: reference, w2Index: z.number().int().nonnegative(),
  employer: z.object({ name: reference, ein: reference }).strict(), paidOn: date, grossWages: money }).strict();
const inOhioMove = z.discriminatedUnion('method', [
  z.object({ method: z.literal('residency_factor_proration'), sourceReference: reference,
    specificIdentificationUnavailableConfirmed: z.literal(true), priorHome }).strict(),
  z.object({ method: z.literal('specific_payroll'), sourceReference: reference,
    allOriginalPayrollIncludedConfirmed: z.literal(true), priorHome, payrollOriginals: z.array(payCheck).min(1) }).strict(),
]);
export const OhioSchoolDistrictFactsSchema = z.object({
  taxYear: z.number().int().min(2025).max(2026), sourceReference: reference, sourceFactsConfirmed: z.literal(true),
  originalFederalSources: z.record(z.string(), z.unknown()),
  partYearWageSources: partYearWageSources.optional(),
  inOhioMove: inOhioMove.optional(),
  owner: z.object({ accountHolder: z.literal('primary'), originalTaxpayer: identity }).strict(),
  /** Spec: state/oh-sd-100-district-register.yaml#married-filing-jointly. Present exactly on a joint return:
   * the spouse's identity and the confirmation that the spouse lived in the same home on the same residence
   * calendar (booklet p.59 guidance assumes joint filers have the same dates of residency). Omitted otherwise. */
  spouse: z.object({ accountHolder: z.literal('spouse'), originalTaxpayer: identity, sourceReference: reference,
    sameResidenceCalendarConfirmed: z.literal(true) }).strict().optional(),
  residence: z.object({
    sourceReference: reference, originalAddress: address,
    periods: z.array(z.object({ from: date, through: date, districtCode: district, sourceReference: reference }).strict()).min(1),
    lookup: z.object({ sourceReference: reference, taxYear: z.number().int(), lookupDate: date,
      originalAddress: address, districtCode: district, districtName: reference, officialResultMatchedConfirmed: z.literal(true),
    }).strict(),
    /** Spec: state/oh-sd-100-district-register.yaml#county. The county lived in for the majority of the year (SD 100 page 1). */
    county: z.object({ sourceReference: reference, countyName: reference }).strict().optional(),
  }).strict(),
  income: z.object({ sourceReference: reference, ordinaryCompensationOnlyConfirmed: z.literal(true),
    noSelfEmploymentIncomeConfirmed: z.literal(true), allOtherIncomeSourcesCheckedConfirmed: z.literal(true),
    noSpecialWageAdjustmentsConfirmed: z.literal(true),
    /** Spec: state/oh-sd-100-district-register.yaml#non-wage-income-bases. Present exactly when the
     * return has 1099-INT ordinary bank interest / 1099-R code 7 pension originals. */
    ordinaryInterest1099IntConfirmed: z.literal(true).optional(),
    retirement1099RCodeSevenConfirmed: z.literal(true).optional(),
  }).strict(),
  w2Sources: z.array(z.object({
    w2Index: z.number().int().nonnegative(), sourceReference: reference,
    box14SchoolDistrictReporting: z.object({ status: z.enum(['none', 'reported', 'unknown']), sourceReference: reference }).strict(),
    localRows: z.array(z.object({ printedRow: z.number().int().positive(), sourceReference: reference,
      classification: z.enum(['school_district', 'municipal', 'unresolved']),
      districtCode: district.optional(), municipalityCode: reference.optional(),
    }).strict()),
  }).strict()),
  payments: z.object({
    sourceReference: reference, allCurrentAndPriorPaymentsIncludedConfirmed: z.literal(true), withholdingTreatment: z.literal('equal_quarters'),
    paymentRows: z.array(z.object({ sourceId: reference, sourceReference: reference, accountHolder: z.literal('primary'), taxYear: z.number().int(),
      returnType: z.literal('sd100'), kind: z.literal('estimated'), date, amount: money, appliedToThisReturnConfirmed: z.literal(true), original: receipt,
    }).strict()),
    account: z.object({ sourceReference: reference, accountName: reference, accountSsn: reference, taxYear: z.number().int(), returnType: z.literal('sd100'),
      asOfDate: date, completeAccountConfirmed: z.literal(true), estimatedPaymentsCredited: money, priorCreditApplied: money,
      currentOriginalReturnPaymentCredited: money.optional(),
    }).strict(),
    priorReturn: prior,
    priorCreditCarryforward: z.discriminatedUnion('status', [
      z.object({ status: z.literal('none'), sourceReference: reference }).strict(),
      z.object({ status: z.literal('actual_credit'), sourceReference: reference, accountHolder: z.literal('primary'), accountSsn: reference,
        electedAmount: money, availableForThisReturn: money, appliedToThisReturnConfirmed: z.literal(true),
      }).strict(),
    ]),
    remainingTaxPayment: z.discriminatedUnion('status', [
      z.object({ status: z.literal('no_remaining_tax'), sourceReference: reference, sourceFactsConfirmed: z.literal(true) }).strict(),
      z.object({ status: z.literal('unpaid'), sourceReference: reference, sourceFactsConfirmed: z.literal(true) }).strict(),
      z.object({ status: z.literal('expected_payment'), sourceReference: reference, sourceFactsConfirmed: z.literal(true), date, amountAppliedToTax: money }).strict(),
      z.object({ status: z.literal('actual_payment'), sourceReference: reference, sourceFactsConfirmed: z.literal(true), date, amountAppliedToTax: money,
        currentOriginalReturnConfirmed: z.literal(true),
        original: z.object({accountName: reference, accountSsn: reference, taxYear: z.number().int(), returnType: z.literal('sd100'),
          districtCode: district, kind: z.literal('balance'), date, amount: money, confirmationNumber: reference}).strict(),
      }).strict(),
    ]),
    currentTiming: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('expected'), expectedDate: date, asOfDate: date }).strict(),
      z.object({ kind: z.literal('filed'), filedDate: date, asOfDate: date }).strict(),
    ]),
    filingExtension: none, paymentExtension: none, returnKind: z.literal('original'), specialMethod: z.literal('regular'),
    refundDisposition: z.object({ sourceReference: reference, outgoingCarryforward: money }).strict(),
  }).strict(),
}).strict();
export type OhioSchoolDistrictFacts = z.infer<typeof OhioSchoolDistrictFactsSchema>;
