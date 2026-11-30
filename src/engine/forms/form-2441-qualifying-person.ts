import { isActualDate } from "@/utils/civil-date.js";
import { duplicateHouseholdTaxIdentifierIndexes } from "@/utils/household-tax-identifiers.js";

type CarePerson = {
  identifierType: string;
  taxId?: string;
  over12Disabled?: boolean | null;
  qualifyingPersonConfirmed?: boolean | null;
};

export type DependentBirthDate = { ssn: string; dateOfBirth: string };

export function assertCareQualifyingPersonCount(qualifyingIndividuals: number, persons: readonly CarePerson[]): void {
  if (persons.length !== qualifyingIndividuals || persons.some(person => person.qualifyingPersonConfirmed !== true)) {
    throw new Error("Reconcile the Form 2441 qualifying-person count with the confirmed records.");
  }
  const taxIdentifiers = persons.map(person => person.identifierType === "tax_id" ? person.taxId : undefined);
  if (duplicateHouseholdTaxIdentifierIndexes(taxIdentifiers).length > 0) {
    throw new Error("Reconcile the duplicate Form 2441 qualifying person before calculating the credit.");
  }
}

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
