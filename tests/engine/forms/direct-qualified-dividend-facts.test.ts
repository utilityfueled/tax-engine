// Spec: spec/federal/direct-qualified-dividend-facts-2026.yaml
import { describe, expect, it } from "vitest";
import { calculateDirectQualifiedDividendFacts2026 } from "@/engine/forms/direct-qualified-dividend-facts-2026.js";
import {
  DirectQualifiedDividendFacts2026Schema,
  type DirectQualifiedDividendFacts2026,
} from "@/models/direct-qualified-dividend-facts.js";

const original: DirectQualifiedDividendFacts2026 = {
  sourceTaxYear: 2026,
  sourceAsOfDate: "2026-09-30",
  statementReference: "Synthetic 2026 original dividend statement",
  accountReference: "Synthetic brokerage account",
  accountHolder: "primary",
  issuerName: "Synthetic XYZ Corp.",
  securityIdentifier: "SYNTHETIC-XYZ",
  lotReference: "Synthetic original purchase confirmation",
  paymentReference: "Synthetic original July dividend ledger",
  positionReference: "Synthetic original sale confirmation",
  relatedPaymentReference: "Synthetic reviewed account obligations",
  originalBox1bAmount: "500.00",
  acquiredOn: "2026-07-08",
  exDividendOn: "2026-07-16",
  paidOn: "2026-07-24",
  heldThrough: "2026-08-11",
  positionEnded: true,
  sourceFactsConfirmed: true,
  singleDomesticCommonStockLotConfirmed: true,
  entireBox1bAllocatedConfirmed: true,
  noDiminishedRiskConfirmed: true,
  relatedPaymentObligation: false,
  relatedPaymentAmount: "0.00",
};

function calculate(
  changes: Partial<DirectQualifiedDividendFacts2026> = {},
  reportedBox1b = "500.00",
  asOfDate = "2026-11-30",
) {
  const facts = DirectQualifiedDividendFacts2026Schema.parse({ ...original, ...changes });
  return calculateDirectQualifiedDividendFacts2026({ facts, reportedBox1b, asOfDate });
}

describe("direct qualified Form 1099-DIV Box 1b facts for 2026", () => {
  it("requires confirmed source records and reconciles the original Box 1b to the cent", () => {
    expect(() => calculate({ originalBox1bAmount: "499.99" })).toThrow(/Box 1b/);
    expect(() => calculate({ originalBox1bAmount: "500.001" }, "500.001")).toThrow(/cent/i);
    expect(() => DirectQualifiedDividendFacts2026Schema.parse({ ...original, sourceTaxYear: 2025 })).toThrow(/2026/);
    expect(() => calculate({ statementReference: " " })).toThrow();
    expect(() => calculate({ entireBox1bAllocatedConfirmed: false })).toThrow(/confirm/i);
    expect(() => calculate({ singleDomesticCommonStockLotConfirmed: false })).toThrow(/confirm/i);
    expect(() => calculate({ noDiminishedRiskConfirmed: false })).toThrow(/diminished risk/i);
    expect(() => calculate({ sourceFactsConfirmed: false })).toThrow(/confirm/i);
    expect(() => calculate({ originalBox1bAmount: "0" }, "0")).toThrow(/positive/i);
  });

  it("applies the 60- and 61-day boundary and the draft IRS common-stock examples", () => {
    const firstExample = calculate();
    expect(firstExample.holdingDays).toBe(34);
    expect(firstExample.qualifiedAmount.toFixed()).toBe("0");
    expect(firstExample.status).toBe("holding-period-not-met");

    const secondExample = calculate({ acquiredOn: "2026-07-15", heldThrough: "2026-09-16" });
    expect(secondExample.holdingDays).toBe(61);
    expect(secondExample.qualifiedAmount.toFixed()).toBe("500");
    expect(secondExample.status).toBe("qualified");
    expect(secondExample.lines).toHaveLength(1);

    const soldOnDay60 = calculate({ acquiredOn: "2026-07-15", heldThrough: "2026-09-13" });
    expect(soldOnDay60.holdingDays).toBe(60);
    expect(soldOnDay60.qualifiedAmount.toFixed()).toBe("0");

    const saleBeforePayment = calculate({ heldThrough: "2026-07-16" });
    expect(saleBeforePayment.holdingDays).toBe(8);
    expect(saleBeforePayment.qualifiedAmount.toFixed()).toBe("0");
    expect(calculate({ acquiredOn: "2026-02-03", heldThrough: "2026-11-01", sourceAsOfDate: "2026-11-01" }).holdingDays).toBe(121);
  });

  it("requires observed facts and can establish a December payment with January holding evidence", () => {
    const december = {
      acquiredOn: "2026-11-30",
      exDividendOn: "2026-12-29",
      paidOn: "2026-12-30",
      sourceAsOfDate: "2027-01-30",
      heldThrough: "2027-01-30",
      positionEnded: false,
    };
    expect(() => calculate(december, "500", "2027-01-29")).toThrow(/as-of/i);
    expect(() => calculate({ ...december, sourceAsOfDate: "2027-01-29" }, "500", "2027-01-30")).toThrow(/observ/i);
    expect(() => calculate({ ...december, heldThrough: "2027-01-29" }, "500", "2027-01-30")).toThrow(/not yet established/i);
    expect(calculate(december, "500", "2027-01-30").holdingDays).toBe(61);
    expect(calculate(december, "500", "2027-01-30").qualifiedAmount.toFixed()).toBe("500");
    expect(() => calculate({ paidOn: "2026-07-15" })).toThrow(/ex-dividend/i);
    expect(() => calculate({ acquiredOn: "2026-07-16" })).toThrow(/ex-dividend/i);
    expect(() => calculate({ paidOn: "2026-02-29" })).toThrow(/actual civil date/i);
    expect(() => calculate({ sourceAsOfDate: "2027-01-30", paidOn: "2027-01-02" }, "500", "2027-01-30")).toThrow(/payment.*2026/i);
  });

  it("excludes the exact portion subject to a confirmed related-payment obligation", () => {
    const longHolding = { acquiredOn: "2026-07-15", heldThrough: "2026-09-14" };
    const partial = calculate({ ...longHolding, relatedPaymentObligation: true, relatedPaymentAmount: "123.45" });
    expect(partial.qualifiedAmount.toFixed()).toBe("376.55");
    const large = "900719925474099300000000000000000000.99";
    const exact = calculate({ ...longHolding, originalBox1bAmount: large, relatedPaymentObligation: true, relatedPaymentAmount: "0.01" }, large);
    expect(exact.qualifiedAmount.toFixed()).toBe("900719925474099300000000000000000000.98");
    const full = calculate({ positionEnded: false, relatedPaymentObligation: true, relatedPaymentAmount: "500" });
    expect(full.qualifiedAmount.toFixed()).toBe("0");
    expect(full.status).toBe("fully-offset-by-related-payment");
    expect(() => calculate({ relatedPaymentAmount: "0.01" })).toThrow(/obligation/i);
    expect(() => calculate({ relatedPaymentObligation: true })).toThrow(/obligation/i);
    expect(() => calculate({ relatedPaymentObligation: true, relatedPaymentAmount: "500.01" })).toThrow(/obligation/i);
  });
});
