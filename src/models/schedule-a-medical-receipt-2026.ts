import { z } from "zod";
import { isActualDate } from "@/utils/civil-date.js";

const reference = z.string().trim().min(1).max(250);
const dateIn2026 = z.string().refine(date => date.startsWith("2026-") && isActualDate(date), "Enter an actual 2026 date");
const positiveAmount = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/).refine(amount => /[1-9]/.test(amount), "Enter a positive amount");

export const ScheduleAMedicalReceipt2026Schema = z.strictObject({
  taxYear: z.literal(2026),
  receiptReference: reference,
  paidOn: dateIn2026,
  grossPaid: positiveAmount,
  ownCarePaidAfterTaxConfirmed: z.literal(true),
  completeNonoverlappingExpenseConfirmed: z.literal(true),
  reimbursement: z.discriminatedUnion("received", [
    z.strictObject({ received: z.literal(false) }),
    z.strictObject({
      received: z.literal(true),
      amount: positiveAmount,
      receivedOn: dateIn2026,
      paymentReference: reference,
      insurerPaidTaxpayerForReceiptConfirmed: z.literal(true),
    }),
  ]),
});

export type ScheduleAMedicalReceipt2026 = z.infer<typeof ScheduleAMedicalReceipt2026Schema>;
