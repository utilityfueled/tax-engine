import type { DirectQualifiedDividendFacts2026 } from "@/models/direct-qualified-dividend-facts.js";

/** One synthetic common-stock lot with 61 qualifying days and no related payment. */
export function confirmedQualifiedDividend2026(amount: string) {
  const facts = {
    sourceTaxYear: 2026,
    sourceAsOfDate: "2026-04-01",
    statementReference: "Synthetic dividend statement",
    accountReference: "Synthetic brokerage account",
    accountHolder: "primary",
    issuerName: "Synthetic Domestic Corporation",
    securityIdentifier: "SYNTH-COMMON",
    lotReference: "Synthetic purchase confirmation",
    paymentReference: "Synthetic dividend payment",
    positionReference: "Synthetic holding statement",
    relatedPaymentReference: "Synthetic account activity without a related payment",
    originalBox1bAmount: amount,
    acquiredOn: "2026-01-02",
    exDividendOn: "2026-02-10",
    paidOn: "2026-03-01",
    heldThrough: "2026-03-04",
    positionEnded: true,
    sourceFactsConfirmed: true,
    singleDomesticCommonStockLotConfirmed: true,
    entireBox1bAllocatedConfirmed: true,
    noDiminishedRiskConfirmed: true,
    relatedPaymentObligation: false,
    relatedPaymentAmount: "0",
  } satisfies DirectQualifiedDividendFacts2026;
  return {
    taxYear: facts.sourceTaxYear,
    payer: "Synthetic broker",
    accountHolder: facts.accountHolder,
    accountReference: facts.accountReference,
    originalStatementReference: facts.statementReference,
    ordinaryDividends: amount,
    qualifiedDividends: amount,
    directQualifiedDividendFacts2026: facts,
  };
}
