import { isActualDate } from "@/utils/civil-date.js";

type CarePerson = {
  identifierType: string;
  taxId?: string;
  over12Disabled?: boolean | null;
  qualifyingPersonConfirmed?: boolean | null;
};

export type DependentBirthDate = { ssn: string; dateOfBirth: string };

export function hasCarePersonBirthDateConflict(
  person: CarePerson,
  dependents: readonly DependentBirthDate[],
  taxYear: number,
): boolean {
  const tin = typeof person.taxId === "string" ? person.taxId.replace(/-/g, "") : undefined;
  if (person.identifierType !== "tax_id" || !tin || !/^\d{9}$/.test(tin)
    || person.over12Disabled !== false || person.qualifyingPersonConfirmed !== true) return false;
  const birthDateTurning13OnJanuary1 = `${taxYear - 13}-01-01`;
  return dependents.some(({ ssn, dateOfBirth }) => typeof ssn === "string" && ssn.replace(/-/g, "") === tin
    && isActualDate(dateOfBirth) && dateOfBirth <= birthDateTurning13OnJanuary1);
}
