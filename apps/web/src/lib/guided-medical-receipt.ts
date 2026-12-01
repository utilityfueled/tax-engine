import { z } from 'zod';
import { calculateScheduleAMedicalReceipt2026 } from '@/engine/schedules/schedule-a-medical-receipt-2026';
import { currentLocalCivilDate } from '@/utils/civil-date';
import { parseGuidedCurrency } from './guided-currency';
import type { DeductionData, FilingStatus } from './guided-interview-flow';

const answer = z.boolean().nullable();
export const medicalReceiptDraftSchema = z.strictObject({
  receiptReference: z.string(), paidOn: z.string(), grossPaid: z.string(),
  ownCarePaidAfterTaxConfirmed: answer,
  completeNonoverlappingExpenseConfirmed: answer,
  reimbursementReceived: answer,
  reimbursementAmount: z.string(), reimbursementReceivedOn: z.string(), reimbursementReference: z.string(),
  insurerPaidTaxpayerForReceiptConfirmed: answer,
});
export type MedicalReceiptDraft = z.infer<typeof medicalReceiptDraftSchema>;

export function newMedicalReceiptDraft(): MedicalReceiptDraft {
  return {
    receiptReference: '', paidOn: '', grossPaid: '', ownCarePaidAfterTaxConfirmed: null,
    completeNonoverlappingExpenseConfirmed: null, reimbursementReceived: null, reimbursementAmount: '',
    reimbursementReceivedOn: '', reimbursementReference: '', insurerPaidTaxpayerForReceiptConfirmed: null,
  };
}

export function clearMedicalReceiptConfirmations(draft: MedicalReceiptDraft): MedicalReceiptDraft {
  return { ...draft, ownCarePaidAfterTaxConfirmed: null, completeNonoverlappingExpenseConfirmed: null, insurerPaidTaxpayerForReceiptConfirmed: null };
}

export function supportsMedicalReceipt(taxYear?: number | null, filingStatus?: FilingStatus | null, spouse?: unknown): boolean {
  return taxYear === 2026 && filingStatus === 'single' && !spouse;
}

function originalCurrency(text: string): string {
  return text.trim().replace(/^(\d{1,3}(?:,\d{3})+)(\.\d{1,2})?$/, value => value.replaceAll(',', ''));
}

export function buildGuidedMedicalReceipt(data: DeductionData | undefined, taxYear?: number | null, filingStatus?: FilingStatus | null, spouse?: unknown) {
  if (data?.method !== 'itemized') return undefined;
  const saved = data.medicalReceipt;
  // A retained 2026 receipt cannot authorize a different year’s aggregate.
  if (saved !== undefined && taxYear !== 2026) throw new Error('The saved medical receipt needs the matching 2026 return.');
  if (taxYear !== 2026) return undefined;

  let source: unknown;
  if (saved !== undefined) {
    const parsed = medicalReceiptDraftSchema.safeParse(saved);
    if (!parsed.success) throw new Error('Enter the original medical receipt and any insurance payment again.');
    const draft = parsed.data;
    const hasPaymentDetails = [draft.reimbursementAmount, draft.reimbursementReceivedOn, draft.reimbursementReference].some(value => value.trim());
    if (draft.reimbursementReceived === false && hasPaymentDetails) {
      throw new Error('Reconcile the saved insurance payment with your medical receipt reimbursement answer.');
    }
    source = {
      taxYear: 2026,
      receiptReference: draft.receiptReference,
      paidOn: draft.paidOn,
      grossPaid: originalCurrency(draft.grossPaid),
      ownCarePaidAfterTaxConfirmed: draft.ownCarePaidAfterTaxConfirmed,
      completeNonoverlappingExpenseConfirmed: draft.completeNonoverlappingExpenseConfirmed,
      reimbursement: draft.reimbursementReceived === true ? {
        received: true,
        amount: originalCurrency(draft.reimbursementAmount),
        receivedOn: draft.reimbursementReceivedOn,
        paymentReference: draft.reimbursementReference,
        insurerPaidTaxpayerForReceiptConfirmed: draft.insurerPaidTaxpayerForReceiptConfirmed,
      } : { received: draft.reimbursementReceived },
    };
  }
  return calculateScheduleAMedicalReceipt2026({
    source, taxYear, singleWithoutSpouse: supportsMedicalReceipt(taxYear, filingStatus, spouse),
    hasMileage: data.medicalMileage !== undefined,
    retainedAmounts: [data.medicalExpenses?.trim() ? parseGuidedCurrency(data.medicalExpenses) : undefined],
    today: currentLocalCivilDate(),
  })?.facts;
}

export function guidedMedicalReceiptErrors(...args: Parameters<typeof buildGuidedMedicalReceipt>): Record<string, string> {
  try { buildGuidedMedicalReceipt(...args); }
  catch (error) { return { medicalReceipt: error instanceof Error ? error.message : 'Check the medical receipt.' }; }
  return {};
}
