import { isActualDate } from "@/utils/civil-date.js";

export function isQcdAgeEligible(dateOfBirth: string | undefined, transferDate: string): boolean {
  if (!isActualDate(dateOfBirth) || !isActualDate(transferDate)) return false;
  const birth = new Date(`${dateOfBirth}T00:00:00Z`);
  const year = birth.getUTCFullYear() + 70;
  const month = birth.getUTCMonth() + 6;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const attainment = new Date(Date.UTC(year, month, Math.min(birth.getUTCDate(), lastDay)));
  return new Date(`${transferDate}T00:00:00Z`) >= attainment;
}

export function requireObserved2026QcdTransferDate(distributionDate: string | undefined, today: string, asOfDate = today): string {
  if (!isActualDate(asOfDate) || asOfDate > today) {
    throw new Error("2026 Form 1099-R QCD requires a valid calculation as-of date on or before today.");
  }
  if (!distributionDate?.startsWith("2026-") || !isActualDate(distributionDate)) {
    throw new Error("2026 Form 1099-R QCD requires the actual transfer date in this return year.");
  }
  if (distributionDate > asOfDate) {
    throw new Error("2026 Form 1099-R QCD requires the actual transfer date on or before the calculation as-of date.");
  }
  return distributionDate;
}
