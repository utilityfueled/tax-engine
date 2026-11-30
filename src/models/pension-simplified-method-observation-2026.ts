import { isActualDate } from "@/utils/civil-date.js";

/** Publication 575 Worksheet A uses the original reported number of months covered by payments. */
export function actual2026SimplifiedMethodObservationError(
  startingDate: string | undefined,
  monthsPaid: number,
  today: string,
  asOfDate = today,
): string | undefined {
  if (!isActualDate(asOfDate) || asOfDate > today) {
    return "2026 Form 1099-R Simplified Method requires a valid calculation as-of date on or before today.";
  }
  if (!startingDate || !isActualDate(startingDate) || startingDate > asOfDate || startingDate > "2026-12-31") {
    return "Enter the actual annuity starting date on or before the calculation as-of date and within or before the return year.";
  }
  const firstMonth = startingDate < "2026-01-01" ? 1 : Number(startingDate.slice(5, 7));
  const lastMonth = asOfDate < "2026-01-01" ? 0 : asOfDate > "2026-12-31" ? 12 : Number(asOfDate.slice(5, 7));
  if (!Number.isInteger(monthsPaid) || monthsPaid < 1 || monthsPaid > lastMonth - firstMonth + 1) {
    return "Reconcile the number of actual paid months through the calculation as-of date.";
  }
}
