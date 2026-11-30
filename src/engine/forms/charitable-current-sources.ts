/** Current receipt eligibility; spec/federal/charitable-current-sources.yaml. */
import type { TaxYearInput } from "@/models/inputs.js";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date.js";
import { d } from "@/utils/decimal.js";
import { resolveCharitableRecipient } from "@/utils/charitable-recipient.js";

/** Check completed cash payments and property deliveries against an actual observation. */
export function assertObservedCharitableDates(dates: readonly string[], asOfDate: string): void {
  if (!dates.length) return;
  if (!isActualDate(asOfDate) || asOfDate.startsWith("0000-") || asOfDate > currentLocalCivilDate()) {
    throw new Error("Charitable contributions require a valid observation date on or before today.");
  }
  if (dates.some(date => isActualDate(date) && date > asOfDate)) {
    throw new Error("The actual charitable gift payment or transfer date must be on or before the observation date.");
  }
}

export function assertObservedCharitableSources(input: TaxYearInput, asOfDate?: string): void {
  if (input.taxpayer.taxYear !== 2026 || asOfDate === undefined) return;
  const payments = input.donations.filter(gift => d(gift.amount).gt(0)).map(gift => gift.dateOfDonation);
  const transfers = (input.cryptoIncome?.donations ?? [])
    .filter(gift => d(gift.quantity).gt(0) || d(gift.fairMarketValueAtDonation).gt(0))
    .map(gift => gift.dateDonated);
  assertObservedCharitableDates([...payments, ...transfers], asOfDate);
}

export function eligibleCurrentCharitableDonations(input: TaxYearInput): TaxYearInput["donations"] {
  return input.donations.filter(source => {
    const amount = d(source.amount);
    if (!amount.isFinite() || amount.lt(0)) throw new Error("Charitable contribution must be finite and nonnegative");
    if (amount.isZero()) return false;
    const raw = source.dateOfDonation;
    const date = new Date(`${raw}T00:00:00Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
      throw new Error("Charitable contribution requires an actual valid payment date");
    }
    if (!raw.startsWith(`${input.taxpayer.taxYear}-`)) throw new Error("Current donation date must belong to the return tax year; prior gifts require actual carry history");
    if (typeof source.qualifiedOrganization !== "boolean") throw new Error("Charitable recipient qualification is unknown");
    if (!source.qualifiedOrganization) return false;
    if (typeof source.organization !== "string" || !source.organization.trim()) throw new Error("Charitable contribution requires the actual recipient name");
    resolveCharitableRecipient(source, input.taxpayer.taxYear);
    return true;
  });
}
