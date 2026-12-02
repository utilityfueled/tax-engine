export function ordinaryGovernmentUnemployment(taxYear: 2025 | 2026) {
  return {
    payer: "Fictional state agency", payerTin: "40-1234567", accountHolder: "primary", sourceId: "government-source-1",
    accountReference: "fictional-state-benefits", taxYear, sourceFormRevision: taxYear === 2025 ? "2024-03" : "2026-12",
    sourceFactsConfirmed: true, actualReceiptConfirmed: true, additionalWorksheetRequired: false, programType: "government-unemployment",
    unemploymentCompensation: "2500.49", federalWithheld: "249.50", stateOrLocalTaxRefund: "0",
    rtaaPayments: "0", taxableGrants: "0", agriculturePayments: "0", marketGain: "0", tradeOrBusinessRefund: false,
    currentYearRepaid: "0", priorYearRepaid: "0", unrecoveredAfterTaxContributions: "0", stateTaxReporting: "none", stateWithheld: "0",
    ...(taxYear === 2026 ? { familyLeaveBenefits: "0" } : {}),
  };
}
