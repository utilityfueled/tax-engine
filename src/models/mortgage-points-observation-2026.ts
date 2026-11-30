import { isActualDate } from "@/utils/civil-date.js";

/** Publication 936 ties the points method to the actual payment, payoff, or refinance. */
export function assertObserved2026MortgagePointsEventDate(
  date: string,
  event: "points payment" | "loan payment" | "ending" | "refinance",
  today: string,
  asOfDate = today,
): void {
  if (!isActualDate(asOfDate) || asOfDate > today) {
    throw new Error("Mortgage points require a valid observation date on or before today.");
  }
  if (!isActualDate(date) || !date.startsWith("2026-")) {
    throw new Error(`Enter the actual 2026 mortgage ${event} date from the original records.`);
  }
  if (date > asOfDate) {
    throw new Error(`The actual mortgage ${event} date must be on or before the observation date.`);
  }
}
