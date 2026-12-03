import type Decimal from "decimal.js";
import { d, roundDollar } from "@/utils/decimal.js";

/** The 2025 Ohio booklet, p. 5, requires whole dollars on reported lines. */
export function ohioReportedAmount(taxYear: number, amount: Decimal | string | number | undefined): Decimal {
  const value = d(amount);
  return taxYear === 2025 ? roundDollar(value) : value;
}
