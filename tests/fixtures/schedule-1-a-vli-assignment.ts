export function assignedVehicleLoanEvidence() {
  return {
    originalNote: { sourceReference: "Synthetic original note", borrower: "primary" as const, lenderName: "Prior Lender",
      accountReference: "prior-123", vin: "1HGCM82633A004352", originatedOn: "2025-01-01" },
    assignment: { sourceReference: "Synthetic executed assignment", assignedOn: "2026-02-01",
      originalLenderName: " prior  lender ", originalAccountReference: "prior- 123",
      successorLenderName: "fictional LENDER", successorAccountReference: "LOAN- 1",
      unchangedBorrowerVehicleDebtAndFirstLienConfirmed: true },
    paymentLedger: { sourceReference: "Synthetic direct borrower ledger", taxYear: 2026 as const, borrower: "primary" as const,
      lenderName: "Fictional lender", accountReference: "loan-1", completeAndDirectPaymentsConfirmed: true,
      noPriorHolderPaymentsOrDuplicateStatementsConfirmed: true,
      payments: [{ reference: "Synthetic payment A", paidOn: "2026-02-01", interestPaid: "400.23" },
        { reference: "Synthetic payment B", paidOn: "2026-11-29", interestPaid: "500.28" }] },
    factsConfirmed: true,
  };
}

export function guidedAssignedVehicleLoanEvidence() {
  const { factsConfirmed, ...proof } = assignedVehicleLoanEvidence();
  return { ...proof, paymentLedger: { ...proof.paymentLedger, taxYear: "2026" }, sourceFactsConfirmed: factsConfirmed };
}
