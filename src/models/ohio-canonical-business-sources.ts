/** Raw actual ordinary C records; no caller computation is source authority. */
import { z } from 'zod';
import { OhioBusinessApportionmentInputSchema } from './ohio-business-apportionment.js';
const year = z.union([z.literal(2025), z.literal(2026)]);
const ref = z.string().trim().min(1);
const money = z.string().regex(/^\d{1,15}(?:\.\d{1,2})?$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const OhioCanonicalBusinessSourcesSchema = z.object({
  taxYear: year, sourceReference: ref, sourceFactsConfirmed: z.literal(true),
  facts: OhioBusinessApportionmentInputSchema.shape.facts,
  receiptOriginals: z.array(z.object({
    receiptId: ref, sourceReference: ref, grossReceipt: money, ohioBenefitReceipt: money,
    purchaserBenefitSitusingConfirmed: z.literal(true), accountHolder: z.literal('primary'), sourceTaxYear: year,
    date, originalDocumentId: ref, currentUncorrectedNonvoidConfirmed: z.literal(true),
  }).strict()).min(1),
  partYearCashReceiptProof: z.object({
    allPositiveReceiptsIncludedConfirmed: z.literal(true),
    receipts: z.array(z.object({
      businessSourceId: ref, receiptId: ref, invoiceDocumentId: ref,
      serviceFrom: date, serviceThrough: date, serviceDatesFromWorkOriginalConfirmed: z.literal(true),
      bankCredit: z.object({
        documentType: z.literal('direct_bank_credit_record'), documentId: ref, transactionId: ref, sourceReference: ref, remittanceReceiptId: ref,
        accountHolder: z.literal('primary'), sourceTaxYear: z.literal(2026), amount: money, firstUnrestrictedOn: date,
        finalUnreversedCreditConfirmed: z.literal(true), noEarlierReceiptOrCollectionAgentConfirmed: z.literal(true),
      }).strict(),
    }).strict()).min(1),
  }).strict().optional(),
  allFederalDeductionSourcesIncludedConfirmed: z.literal(true),
  federalDeductionSources: z.array(z.object({
    deductionId: ref, accountHolder: z.literal('primary'), sourceTaxYear: year,
    deductionKind: z.literal('deductible_half_se_tax'), sourceReference: ref,
    original: z.object({ documentId: ref, documentType: z.literal('personal_federal_deduction_workpaper'),
      accountHolder: z.literal('primary'), sourceTaxYear: year, amount: money, date,
      paidOrAccrued: z.enum(['paid', 'accrued']), sourceReference: ref,
      allUnderlyingDeductionAccrualsIncludedConfirmed: z.literal(true), description: ref,
    }).strict(),
  }).strict()).min(1),
}).strict().refine(source => source.taxYear === 2026 || source.partYearCashReceiptProof === undefined, {
  path: ['partYearCashReceiptProof'], message: 'Documented part-year receipt proof requires tax year 2026',
});
export type OhioCanonicalBusinessSources = z.infer<typeof OhioCanonicalBusinessSourcesSchema>;
