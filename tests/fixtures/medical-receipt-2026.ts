export const medicalReceipt2026 = {
  taxYear: 2026,
  receiptReference: "synthetic-medical-receipt",
  paidOn: "2026-09-14",
  grossPaid: "20000",
  ownCarePaidAfterTaxConfirmed: true,
  completeNonoverlappingExpenseConfirmed: true,
  reimbursement: {
    received: true,
    amount: "15000",
    receivedOn: "2026-11-29",
    paymentReference: "synthetic-insurance-payment",
    insurerPaidTaxpayerForReceiptConfirmed: true,
  },
} as const;
