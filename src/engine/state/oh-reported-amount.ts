import type Decimal from "decimal.js";
import { d, roundDollar } from "@/utils/decimal.js";

/** The 2025 Ohio booklet, p. 5, requires whole dollars on reported lines. */
export function ohioReportedAmount(taxYear: number, amount: Decimal | string | number | undefined): Decimal {
  const value = d(amount);
  return taxYear === 2025 ? roundDollar(value) : value;
}

export type OhioAmountBasis = "exact" | "reported";

/** Independent callers may supply exact source amounts or the amounts used to prepare an Ohio form. */
export function ohioInputAmount(taxYear: number, amount: Decimal | string | number | undefined, basis: OhioAmountBasis): Decimal {
  return basis === "reported" ? ohioReportedAmount(taxYear, amount) : d(amount);
}
