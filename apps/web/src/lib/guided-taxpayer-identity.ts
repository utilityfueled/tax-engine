import { isActualDate } from "@/utils/civil-date";

/** Keep an initial as one letter when its uppercase spelling would expand (for example, ß). */
export function normalizeMiddleInitial(value: string): string {
  const initial = value.trim().normalize("NFC");
  const upper = initial.toUpperCase();
  return [...upper].length === 1 ? upper : initial;
}

export function combineGivenNameWithMiddleInitial(
  firstName: string | undefined,
  middleName: string | undefined,
) {
  const first = firstName?.trim() ?? "";
  const middle = middleName?.trim() ?? "";

  if (!first) {
    return "";
  }

  if (!middle) {
    return first;
  }

  const initial = middle.normalize("NFC").match(/\p{L}\p{M}*/u)?.[0];
  return initial ? `${first} ${normalizeMiddleInitial(initial)}` : first;
}

export function isActualBirthDate(value: string | undefined, taxYear?: number | null): value is string {
  return !!value && isActualDate(value) && value >= "1850-01-01" && (!taxYear || value <= `${taxYear}-12-31`);
}

export function hasTaxId(value: string | undefined): boolean {
  return !!value && /^\d{3}-?\d{2}-?\d{4}$/.test(value) && value.replace(/-/g, "") !== "000000000";
}
