import { resolveDirectQualifiedDividend } from "@/engine/qualified-dividend-source.js";
import { DirectQualifiedDividendFacts2026Schema, type DirectQualifiedDividendFacts2026 } from "@/models/direct-qualified-dividend-facts.js";
import { currentLocalCivilDate } from "@/utils/civil-date.js";
import { parseGuidedCurrency, parseGuidedDisplayAmount } from "./guided-currency";
import type { DividendEntryData } from "./guided-interview-flow";
import { guidedAmountChanged } from "./guided-required-facts";
import { guidedSourceValuesChanged } from "./guided-source-confirmation";

type Confirmation = "sourceFactsConfirmed" | "positionEnded" | "singleDomesticCommonStockLotConfirmed"
  | "entireBox1bAllocatedConfirmed" | "noDiminishedRiskConfirmed" | "relatedPaymentObligation";
export type GuidedDirectQualifiedDividendFacts = Partial<Omit<DirectQualifiedDividendFacts2026, Confirmation | "sourceTaxYear">>
  & Partial<Record<Confirmation, boolean | null>> & { sourceTaxYear?: string };

export function showGuidedDirectQualifiedDividend(entry: DividendEntryData, taxYear?: number | null): boolean {
  return taxYear === 2026 && parseGuidedDisplayAmount(entry.qualifiedDividends).gt(0);
}

function sourceAmount(value: string | undefined): string | undefined {
  const amount = value?.trim();
  if (!amount) return undefined;
  parseGuidedCurrency(amount);
  return amount.replace(/,/g, "");
}

export function buildGuidedDirectQualifiedDividend(
  entry: DividendEntryData,
  taxYear: number | null | undefined,
  jointReturn: boolean,
  spousePresent: boolean,
  seen: Set<string>,
) {
  if (taxYear !== 2026) return undefined;
  const reportedBox1b = sourceAmount(entry.qualifiedDividends);
  if (parseGuidedCurrency(reportedBox1b).isZero()) return undefined;
  const facts = entry.directQualifiedDividendFacts2026;
  if (!facts?.sourceFactsConfirmed) throw new Error("Complete and confirm the original records for 2026 Form 1099-DIV Box 1b.");
  const originalStatementReference = entry.originalStatementReference?.trim();
  const parsed = DirectQualifiedDividendFacts2026Schema.safeParse({
    ...facts,
    sourceTaxYear: facts.sourceTaxYear?.trim() === "2026" ? 2026 : undefined,
    originalBox1bAmount: sourceAmount(facts.originalBox1bAmount),
    relatedPaymentAmount: sourceAmount(facts.relatedPaymentAmount),
  });
  if (!parsed.success) throw new Error("Complete the original Box 1b allocation, trade and payment records, and explicit related-payment answers.");
  resolveDirectQualifiedDividend({
    taxYear: entry.sourceTaxYear?.trim() === "2026" ? 2026 : undefined,
    originalStatementReference,
    accountHolder: entry.accountHolder === "primary" || entry.accountHolder === "spouse" ? entry.accountHolder : undefined,
    accountReference: entry.accountReference?.trim(),
    ordinaryDividends: parseGuidedCurrency(entry.ordinaryDividends).toFixed(),
    qualifiedDividends: reportedBox1b,
    directQualifiedDividendFacts2026: parsed.data,
  }, { taxYear, filingStatus: jointReturn ? "married_filing_jointly" : "single", spousePresent, asOfDate: currentLocalCivilDate() }, seen);
  return { originalStatementReference, directQualifiedDividendFacts2026: parsed.data };
}

export function invalidateGuidedDirectQualifiedDividend(entry: DividendEntryData): DividendEntryData {
  const facts = entry.directQualifiedDividendFacts2026;
  return facts?.sourceFactsConfirmed != null
    ? { ...entry, directQualifiedDividendFacts2026: { ...facts, sourceFactsConfirmed: null } }
    : entry;
}

export function invalidateEditedGuidedDirectQualifiedDividend(before: DividendEntryData | undefined, after: DividendEntryData): DividendEntryData {
  if (!before || before === after || !after.directQualifiedDividendFacts2026) return after;
  const identity = (entry: DividendEntryData) => [entry.payer, entry.payerTin, entry.sourceTaxYear, entry.originalStatementReference, entry.accountReference, entry.accountHolder];
  // The confirmation control snapshots the outer identity. Compare that identity separately.
  const evidence = (facts: GuidedDirectQualifiedDividendFacts = {}) => {
    const { sourceTaxYear: _year, statementReference: _statement, accountReference: _account,
      accountHolder: _holder, originalBox1bAmount: _box1b, relatedPaymentAmount: _relatedAmount, ...answers } = facts;
    return answers;
  };
  const previous = before.directQualifiedDividendFacts2026;
  const current = after.directQualifiedDividendFacts2026;
  return guidedSourceValuesChanged(identity(before), identity(after))
    || guidedAmountChanged(before.ordinaryDividends, after.ordinaryDividends)
    || guidedAmountChanged(before.qualifiedDividends, after.qualifiedDividends)
    || guidedAmountChanged(previous?.originalBox1bAmount, current.originalBox1bAmount)
    || guidedAmountChanged(previous?.relatedPaymentAmount, current.relatedPaymentAmount)
    || guidedSourceValuesChanged(evidence(previous), evidence(current))
    ? invalidateGuidedDirectQualifiedDividend(after) : after;
}
