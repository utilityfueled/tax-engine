import { calculateDirectQualifiedDividendFacts2026, type DirectQualifiedDividendResult2026 } from "./forms/direct-qualified-dividend-facts-2026.js";
import { DirectQualifiedDividendFacts2026Schema } from "@/models/direct-qualified-dividend-facts.js";
import type { Form1099Div, TaxYearInput } from "@/models/inputs.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date.js";
import { d, sum } from "@/utils/decimal.js";

type DividendOriginal = Pick<Form1099Div, "taxYear" | "originalStatementReference" | "accountReference"
  | "accountHolder" | "ordinaryDividends" | "qualifiedDividends" | "directQualifiedDividendFacts2026">;

interface DividendContext {
  taxYear: number;
  filingStatus: TaxYearInput["taxpayer"]["filingStatus"];
  spousePresent: boolean;
  asOfDate: string;
}

function normalizeReference(reference = ""): string {
  return reference.normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase();
}

export function resolveDirectQualifiedDividend(row: DividendOriginal, context: DividendContext, seen?: Set<string>): {
  amount: ReturnType<typeof d>;
  determination?: DirectQualifiedDividendResult2026;
} {
  const reported = d(row.qualifiedDividends);
  if (!reported.isFinite() || reported.lt(0)) {
    throw new Error("Form 1099-DIV Box 1b cannot be negative or nonfinite.");
  }
  if (reported.gt(0) && reported.gt(d(row.ordinaryDividends))) {
    throw new Error("Form 1099-DIV Box 1b cannot exceed Box 1a.");
  }
  if (context.taxYear !== 2026 || reported.isZero()) return { amount: reported };

  const source = DirectQualifiedDividendFacts2026Schema.safeParse(row.directQualifiedDividendFacts2026);
  if (!source.success) throw new Error("Form 1099-DIV Box 1b requires confirmed 2026 statement and common-stock lot facts.");
  const facts = source.data;
  const account = normalizeReference(row.accountReference);
  const statement = normalizeReference(row.originalStatementReference);
  if (row.taxYear !== context.taxYear || account !== normalizeReference(facts.accountReference)
    || statement !== normalizeReference(facts.statementReference) || row.accountHolder !== facts.accountHolder) {
    throw new Error("Form 1099-DIV Box 1b facts must match the original statement year, account, reference and owner.");
  }
  if (facts.accountHolder === "spouse" && (!context.spousePresent || context.filingStatus !== "married_filing_jointly")) {
    throw new Error("Form 1099-DIV Box 1b spouse evidence requires a joint return with a spouse.");
  }
  if (!isActualDate(context.asOfDate) || context.asOfDate > currentLocalCivilDate()) {
    throw new Error("Form 1099-DIV Box 1b needs an actual calculation date on or before today.");
  }

  const sourceIdentity = `${facts.accountHolder}:${account}`;
  const identities = [
    JSON.stringify(["statement", sourceIdentity, statement]),
    JSON.stringify(["payment", sourceIdentity, normalizeReference(facts.paymentReference)]),
    JSON.stringify(["lot-payment", sourceIdentity, normalizeReference(facts.securityIdentifier), normalizeReference(facts.lotReference), facts.paidOn]),
  ];
  if (seen && identities.some(identity => seen.has(identity))) {
    throw new Error("Form 1099-DIV Box 1b original statement or lot payment evidence is duplicated.");
  }
  const determination = calculateDirectQualifiedDividendFacts2026({
    facts, reportedBox1b: row.qualifiedDividends ?? "", asOfDate: context.asOfDate,
  });
  identities.forEach(identity => seen?.add(identity));
  return { amount: determination.qualifiedAmount, determination };
}

export function sumDirectQualifiedDividends(input: Pick<TaxYearInput, "form1099Div"> & {
  taxpayer: Pick<TaxYearInput["taxpayer"], "filingStatus" | "taxYear"> & { spouse?: unknown };
}) {
  const seen = new Set<string>();
  const { taxpayer } = input;
  const context = {
    taxYear: taxpayer.taxYear,
    filingStatus: taxpayer.filingStatus,
    spousePresent: taxpayer.spouse !== undefined,
    asOfDate: currentLocalCivilDate(),
  };
  return sum(...input.form1099Div.map(row => resolveDirectQualifiedDividend(row, context, seen).amount));
}
