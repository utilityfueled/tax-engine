/** Spec: state/pa-local-eit-final-return.yaml. Actual Act 32 local facts; nothing defaults to zero. */
import { z } from 'zod';

const reference = z.string().trim().min(1);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);
const money = z.string().trim().regex(/^\d+(?:\.\d{1,2})?$/u);
const psd = z.string().regex(/^\d{6}$/u);

export const PALocalEITSourcesSchema = z.strictObject({
  taxYear: z.number().int(),
  sourceReference: reference,
  sourceFactsConfirmed: z.literal(true),
  owner: z.strictObject({
    accountHolder: z.literal('primary'),
    // SSN equality is checked against the taxpayer; review rendering redacts both to empty.
    originalTaxpayer: z.strictObject({ firstName: reference, lastName: reference, ssn: z.string() }),
  }),
  /** Spec: state/pa-local-eit-final-return.yaml#married-columns. The spouse column of the same CLGS-32-1 (same residence calendar). */
  spouse: z.strictObject({
    originalTaxpayer: z.strictObject({ firstName: reference, lastName: reference, ssn: z.string() }),
    sameResidenceCalendarConfirmed: z.literal(true),
  }).optional(),
  /** Complete calendar of PA residence. Several periods use the full-month part-year schedule. */
  residence: z.strictObject({
    sourceReference: reference,
    periods: z.array(z.strictObject({
      from: date, through: date, psdCode: psd, municipalityName: reference,
      addressSourceReference: reference, registerLookupConfirmed: z.literal(true),
    })).min(1),
  }),
  /** The finite method excludes every other earned-income line. Each must be confirmed. */
  income: z.strictObject({
    sourceReference: reference,
    ordinaryW2CompensationOnlyConfirmed: z.literal(true),
    noUnreimbursedEmployeeExpensesConfirmed: z.literal(true),
    noOtherEarnedIncomeConfirmed: z.literal(true),
    /** Exactly one of this confirmation and `netProfits` (spec #net-profits). */
    noNetProfitsOrLossesConfirmed: z.literal(true).optional(),
    noOutOfStateOrAct172CreditConfirmed: z.literal(true),
  }),
  /** Every printed W-2 local row (Boxes 18-20) is classified once. */
  w2LocalRows: z.array(z.strictObject({
    w2Index: z.number().int().nonnegative(),
    printedRow: z.number().int().positive(),
    sourceReference: reference,
    classification: z.enum(['act32_eit', 'philadelphia_wage_tax', 'local_services_tax']),
    workPsdCode: psd.optional(),
  })),
  /** Spec: state/pa-local-eit-final-return.yaml#net-profits. A sole proprietor's Schedule C operated only in the resident municipality. */
  netProfits: z.strictObject({
    sourceReference: reference,
    businesses: z.array(z.strictObject({
      owner: z.enum(['primary', 'spouse']), kind: z.literal('schedule_c'), sourceReference: reference,
      operatedAtPsdCode: psd, operatedOnlyAtThatMunicipalityConfirmed: z.literal(true), noPartnershipOrCorporationConfirmed: z.literal(true),
    })).length(1),
  }).optional(),
  payments: z.strictObject({
    sourceReference: reference,
    allPaymentsIncludedConfirmed: z.literal(true),
    /** `owner` names the CLGS-32-1 column; absent means the taxpayer (primary) column. */
    estimatedPayments: z.array(z.strictObject({ psdCode: psd, date, amount: money, confirmationNumber: reference, owner: z.enum(['primary', 'spouse']).optional() })),
    priorYearCredits: z.array(z.strictObject({ psdCode: psd, amount: money, sourceReference: reference, owner: z.enum(['primary', 'spouse']).optional() })),
  }),
  overpaymentDisposition: z.enum(['refund', 'credit_next_year']),
  /** Timely original only; late returns need the separate penalty and interest method. */
  timing: z.strictObject({ kind: z.enum(['expected', 'filed']), date, returnKind: z.literal('original') }),
});
export type PALocalEITSources = z.infer<typeof PALocalEITSourcesSchema>;
