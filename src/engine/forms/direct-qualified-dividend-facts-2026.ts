import type Decimal from "decimal.js";
import type { DirectQualifiedDividendFacts2026 } from "@/models/direct-qualified-dividend-facts.js";
import type { CalculatedLine } from "@/models/outputs.js";
import { AuditTrail } from "@/utils/audit.js";
import { isActualDate } from "@/utils/civil-date.js";
import { d } from "@/utils/decimal.js";
import { sumSourceMoney } from "@/utils/sum-source-money.js";

const MILLISECONDS_PER_DAY = 86_400_000;
const DAYS_EITHER_SIDE_OF_EX_DIVIDEND = 60;
const MINIMUM_HOLDING_DAYS = 61;

function civilDay(date: string): number {
  return Date.parse(`${date}T00:00:00Z`) / MILLISECONDS_PER_DAY;
}

type DividendQualificationStatus = "qualified" | "holding-period-not-met" | "fully-offset-by-related-payment";

export interface DirectQualifiedDividendResult2026 {
  qualifiedAmount: Decimal;
  holdingDays: number;
  relatedPaymentAmount: Decimal;
  status: DividendQualificationStatus;
  lines: CalculatedLine[];
}

/** IRC §§ 1(h)(11)(B)(iii) and 246(c). The caller binds the source to its original statement and supplies the as-of date. */
export function calculateDirectQualifiedDividendFacts2026(input: {
  facts: DirectQualifiedDividendFacts2026;
  reportedBox1b: string;
  asOfDate: string;
}): DirectQualifiedDividendResult2026 {
  const { facts, reportedBox1b, asOfDate } = input;
  if (!facts.sourceFactsConfirmed || !facts.singleDomesticCommonStockLotConfirmed || !facts.entireBox1bAllocatedConfirmed) {
    throw new Error("Confirm the actual 2026 Form 1099-DIV and its full Box 1b allocation to one purchased domestic common-stock lot.");
  }
  if (!facts.noDiminishedRiskConfirmed) {
    throw new Error("This Box 1b method requires confirmation that no holding days were affected by diminished risk of loss.");
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(reportedBox1b)) {
    throw new Error("Enter the actual Form 1099-DIV Box 1b amount in dollars and cents.");
  }
  const reportedAmount = d(reportedBox1b);
  if (!reportedAmount.gt(0) || !reportedAmount.eq(facts.originalBox1bAmount)) {
    throw new Error("Reconcile the allocation to the actual positive Form 1099-DIV Box 1b amount.");
  }
  const relatedPaymentAmount = d(facts.relatedPaymentAmount);
  if (facts.relatedPaymentObligation !== relatedPaymentAmount.gt(0) || relatedPaymentAmount.gt(reportedAmount)) {
    throw new Error("Reconcile the confirmed related-payment obligation to the actual amount affecting this Form 1099-DIV Box 1b.");
  }

  const { acquiredOn, exDividendOn, paidOn, heldThrough, positionEnded, sourceAsOfDate } = facts;
  if (!isActualDate(asOfDate) || sourceAsOfDate > asOfDate) {
    throw new Error("The Box 1b source observation must be on or before the actual calculation as-of date.");
  }
  if (!paidOn.startsWith("2026-")) {
    throw new Error("Enter the actual dividend payment date in tax year 2026.");
  }
  if (acquiredOn >= exDividendOn || heldThrough < exDividendOn || paidOn < exDividendOn) {
    throw new Error("Reconcile the purchase, holding and payment dates to the actual ex-dividend date.");
  }
  if (paidOn > sourceAsOfDate || heldThrough > sourceAsOfDate) {
    throw new Error("The Box 1b source observation must cover the actual dividend payment and holding dates.");
  }

  const exDividendDay = civilDay(exDividendOn);
  const firstDay = Math.max(civilDay(acquiredOn) + 1, exDividendDay - DAYS_EITHER_SIDE_OF_EX_DIVIDEND);
  const lastDay = Math.min(civilDay(heldThrough), exDividendDay + DAYS_EITHER_SIDE_OF_EX_DIVIDEND);
  const holdingDays = lastDay - firstDay + 1;
  let status: DividendQualificationStatus;
  if (relatedPaymentAmount.eq(reportedAmount)) {
    status = "fully-offset-by-related-payment";
  } else if (holdingDays >= MINIMUM_HOLDING_DAYS) {
    status = "qualified";
  } else if (positionEnded) {
    status = "holding-period-not-met";
  } else {
    throw new Error("The open common-stock lot has not yet established 61 holding days for Form 1099-DIV Box 1b.");
  }

  const qualifiedAmount = status === "qualified" ? sumSourceMoney(reportedAmount, relatedPaymentAmount.negated()) : d(0);
  const audit = new AuditTrail();
  audit.record("1099-DIV", "1b", "Qualified part of reported Box 1b", qualifiedAmount,
    "Require 61 observed holding days in the 121-day window and exclude any amount subject to a related-payment obligation",
    { "Reported Box 1b": reportedAmount, "Observed holding days": String(holdingDays), "Related-payment amount": relatedPaymentAmount, Status: status });
  return { qualifiedAmount, holdingDays, relatedPaymentAmount, status, lines: audit.getLines() };
}
