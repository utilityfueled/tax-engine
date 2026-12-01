import { isQualifyingRelativeCategory } from "@/utils/child-credit-relationship";
import Decimal from "decimal.js";
import { duplicateHouseholdTaxIdentifierIndexes, HOUSEHOLD_TAX_IDENTIFIER_CONFLICT } from "@/utils/household-tax-identifiers";
import { currentLocalCivilDate, isActualDate } from "@/utils/civil-date";
import { FEDERAL_2026_QUALIFYING_RELATIVE_GROSS_INCOME_LIMIT } from "@/models/federal-2026-indexed";
import { CHILD_CREDIT_DEPENDENT_TAXPAYER_CONFLICT, hasChildCreditDependentTaxpayerConflict } from "@/engine/forms/child-credit-eligibility";
import { standardDeductionFactErrors } from "./guided-standard-deduction-facts";
import { eicClaimantFactErrors } from "./guided-eic-eligibility";
import { allowsBlankEicChildIdentifier } from "./guided-eic-separated-spouse";
import { allowsBlankForm8862ChildIdentifier } from "./guided-form-8862";
import type { DependentEntryData, FilingStatus, PersonalInfoData, UnlistedSurvivingSpouseChildIdentity, UnlistedSurvivingSpouseGrossIncomeChild } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { hasTaxId, isActualBirthDate } from "./guided-taxpayer-identity";

export { isActualBirthDate } from "./guided-taxpayer-identity";

export function isResidencyMonths(value: string | undefined): boolean {
  return typeof value === "string" && /^(?:[0-9]|1[0-2])$/.test(value);
}

function clearSurvivingSpouseEligibility(entry: DependentEntryData): DependentEntryData {
  return {
    ...entry,
    ...(entry.confirmedSurvivingSpouseChild !== undefined ? { confirmedSurvivingSpouseChild: null } : {}),
    ...(entry.survivingSpouseAdoption ? { survivingSpouseAdoption: { ...entry.survivingSpouseAdoption, confirmed: null } } : {}),
    ...(entry.survivingSpouseLifetime ? { survivingSpouseLifetime: {
      ...entry.survivingSpouseLifetime, confirmed: null, liveBirthRecord: undefined,
    } } : {}),
    ...(entry.survivingSpouseKidnapping ? { survivingSpouseKidnapping: {
      ...entry.survivingSpouseKidnapping,
      nonfamilyPresumptionConfirmed: null, priorMajorityResidenceConfirmed: null,
      missingAtYearEndConfirmed: null, postReturnMajorityResidenceConfirmed: null, otherwiseEligibleConfirmed: null,
    } } : {}),
  };
}

function clearDependentCreditEligibility(entry: DependentEntryData): DependentEntryData {
  return { ...clearSurvivingSpouseEligibility(entry), qualifiesForCTC: null, qualifiesForODC: null, qualifiesForEIC: null };
}

export function clearGuidedDependentAnnualFacts(entry: DependentEntryData): DependentEntryData {
  return { ...clearDependentCreditEligibility(entry), monthsLivedWithYou: "", ctcSsnEligible: null, odcTinEligible: null };
}

function hasOriginalBlankDependentIdentifier(personal: PersonalInfoData, entry: DependentEntryData, index: number): boolean {
  return allowsBlankEicChildIdentifier(personal.eicSeparatedSpouseSources, entry, index)
    || allowsBlankForm8862ChildIdentifier(personal.eicRecertificationSources, entry, index);
}

function normalizedDependentName(name: string | undefined): string | undefined {
  return typeof name === "string" ? name.trim().replace(/\s+/g, " ").toLowerCase() : undefined;
}

function dependentIdentity(entry: DependentEntryData) {
  const firstName = normalizedDependentName(entry.firstName);
  const lastName = normalizedDependentName(entry.lastName);
  const tin = hasTaxId(entry.ssn) ? entry.ssn.replaceAll("-", "") : undefined;
  return {
    tin, key: JSON.stringify([tin ?? entry.ssn, firstName, lastName, entry.dateOfBirth]),
    complete: !!firstName && !!lastName && isActualBirthDate(entry.dateOfBirth, 2026) && (tin !== undefined || entry.ssn === ""),
    entered: !!(firstName || lastName || entry.ssn || entry.dateOfBirth),
  };
}

function hasBlankLifetimeEvidence(entry: DependentEntryData): boolean {
  const lifetime = entry.survivingSpouseLifetime;
  return entry.ssn === "" && (lifetime?.confirmed === true || lifetime?.liveBirthRecord !== undefined);
}

function sameLifetimeEvidence(previous: DependentEntryData, candidate: DependentEntryData): boolean {
  const left = previous.survivingSpouseLifetime;
  const right = candidate.survivingSpouseLifetime;
  return left?.deathDate === right?.deathDate && left?.confirmed === right?.confirmed
    && left?.liveBirthRecord?.recordType === right?.liveBirthRecord?.recordType
    && left?.liveBirthRecord?.showsLiveBirth === right?.liveBirthRecord?.showsLiveBirth
    && left?.liveBirthRecord?.copyAvailableForReturnAttachment === right?.liveBirthRecord?.copyAvailableForReturnAttachment
    && left?.liveBirthRecord?.noSsnAssignedConfirmed === right?.liveBirthRecord?.noSsnAssignedConfirmed;
}

export function invalidateEditedDependentOriginals(previous: PersonalInfoData | undefined, next: PersonalInfoData): PersonalInfoData {
  const entries = next.dependents;
  if (!previous?.dependents?.length || !entries?.length) return next;
  const before = previous.dependents.map((entry, index) => {
    const identity = dependentIdentity(entry);
    const established = hasBlankLifetimeEvidence(entry)
      || (identity.complete && (identity.tin !== undefined || hasOriginalBlankDependentIdentifier(previous, entry, index)));
    return { ...identity, entry, established };
  });
  const originals = before.filter(identity => identity.established);
  const initialKeys = new Set(before.filter(identity => !identity.established).map(identity => identity.key));
  const updated = entries.map(dependentIdentity);
  const retainedKeys = new Set(updated.filter((identity, index) => identity.complete || hasBlankLifetimeEvidence(entries[index]))
    .map(identity => identity.key));
  const displaced = originals.filter(original => !retainedKeys.has(original.key));
  const matchedLifetimeRows = new Set<number>();
  const displacedLifetimeEvidence = before.filter((original, index) => {
    if (!hasBlankLifetimeEvidence(original.entry)) return false;
    const retainsEvidence = (entry: DependentEntryData, candidateIndex: number) => !matchedLifetimeRows.has(candidateIndex)
      && updated[candidateIndex].key === original.key && sameLifetimeEvidence(original.entry, entry);
    const matchedIndex = entries[index] && retainsEvidence(entries[index], index)
      ? index : entries.findIndex(retainsEvidence);
    if (matchedIndex === -1) return true;
    matchedLifetimeRows.add(matchedIndex);
    return false;
  });

  const reviewed = entries.map((candidate, index): DependentEntryData => {
    const identity = updated[index];
    const lifetime = candidate.survivingSpouseLifetime;
    const record = lifetime?.liveBirthRecord;
    if (hasBlankLifetimeEvidence(candidate) && !matchedLifetimeRows.has(index)
        && displacedLifetimeEvidence.some(original => original.key !== identity.key)) {
      // An unchanged name on a different row does not retain the edited dependent's evidence.
      return { ...clearGuidedDependentAnnualFacts(candidate), relationship: "" };
    }
    const previousIdentity = record && before.find(original => original.key === identity.key);
    const oldRecord = record && previousIdentity?.entry.survivingSpouseLifetime?.liveBirthRecord;
    const entry = oldRecord && lifetime && record && oldRecord.recordType !== record.recordType
      ? { ...candidate, survivingSpouseLifetime: {
        ...lifetime, liveBirthRecord: { ...record, showsLiveBirth: null, copyAvailableForReturnAttachment: null },
      } }
      : candidate;
    const match = originals.find(original => original.key === identity.key);
    if (match) {
      const original = match.entry;
      const relationshipChanged = !!original.relationship && original.relationship !== entry.relationship;
      const residenceChanged = isResidencyMonths(original.monthsLivedWithYou) && original.monthsLivedWithYou !== entry.monthsLivedWithYou;
      if (relationshipChanged || residenceChanged) return clearDependentCreditEligibility(entry);
      if ((original.survivingSpouseLifetime?.deathDate ?? "") !== (entry.survivingSpouseLifetime?.deathDate ?? "")
          || (original.survivingSpouseKidnapping?.kidnappedOn ?? "") !== (entry.survivingSpouseKidnapping?.kidnappedOn ?? "")
          || (original.survivingSpouseKidnapping?.returnedOn ?? "") !== (entry.survivingSpouseKidnapping?.returnedOn ?? "")) {
        return clearSurvivingSpouseEligibility(entry);
      }
      const adoption = entry.survivingSpouseAdoption;
      if (adoption?.confirmed === true && original.survivingSpouseAdoption?.confirmed === true && adoption.eventDate !== original.survivingSpouseAdoption.eventDate) {
        return { ...entry, survivingSpouseAdoption: { ...adoption, confirmed: null } };
      }
      return entry;
    }
    const sameTin = identity.tin ? originals.find(original => original.tin === identity.tin) : undefined;
    if (!sameTin && (!displaced.length || !identity.entered || initialKeys.has(identity.key))) return entry;

    // Clear a copied relationship before a partial edit can lose its original identity anchor.
    const copiedRelationship = sameTin
      ? !identity.complete && sameTin.entry.relationship === entry.relationship
      : displaced.some(original => original.entry.relationship === entry.relationship);
    const reviewed = clearGuidedDependentAnnualFacts(entry);
    return copiedRelationship ? { ...reviewed, relationship: "" } : reviewed;
  });
  return reviewed.some((entry, index) => entry !== entries[index]) ? { ...next, dependents: reviewed } : next;
}

const stateCodes = new Set("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU AS MP AA AE AP".split(" "));

export function childCreditExclusionValues(data: PersonalInfoData["childTaxCredit"]) {
  const puertoRico = data?.puertoRicoExcludedIncome?.trim();
  const form4563 = data?.form4563ExcludedIncome?.trim();
  const combined = data?.possessionIncomeExclusion?.trim();
  if (puertoRico && form4563) {
    const total = parseGuidedCurrency(puertoRico).plus(parseGuidedCurrency(form4563));
    if (combined && !parseGuidedCurrency(combined).eq(total)) throw new Error("The separate possession exclusions must reconcile to the saved total");
    return { puertoRicoExcludedIncome: parseGuidedCurrency(puertoRico).toFixed(), form4563ExcludedIncome: parseGuidedCurrency(form4563).toFixed(), possessionIncomeExclusion: total.toFixed() };
  }
  if (!puertoRico && !form4563 && combined && parseGuidedCurrency(combined).isZero()) return { puertoRicoExcludedIncome: "0", form4563ExcludedIncome: "0", possessionIncomeExclusion: "0" };
  throw new Error("Enter the separate Puerto Rico and Form 4563 income exclusions, including zero");
}

export function dependentFactErrors(entry: DependentEntryData, index: number, taxYear?: number | null,
  identifierSources: { blankEicIdentifier?: boolean; survivingSpouseLiveBirthRecord?: boolean } = {},
): Record<string, string> {
  const errors: Record<string, string> = {};
  const key = `dependent-${index}`;
  if (!entry.firstName?.trim() || !entry.lastName?.trim()) errors[`${key}-name`] = `Dependent ${index + 1} needs a first and last name`;
  const allowedBlankIdentifier = entry.ssn === "" && entry.qualifiesForODC === false && (
    (identifierSources.blankEicIdentifier && entry.qualifiesForCTC === false)
    || (identifierSources.survivingSpouseLiveBirthRecord && (entry.qualifiesForEIC === false || identifierSources.blankEicIdentifier))
  );
  if (!hasTaxId(entry.ssn) && !allowedBlankIdentifier) errors[`${key}-ssn`] = `Dependent ${index + 1} needs their actual taxpayer ID or a documented exception`;
  if (!isActualBirthDate(entry.dateOfBirth, taxYear)) errors[`${key}-dateOfBirth`] = `Dependent ${index + 1} needs a valid birth date`;
  if (!entry.relationship) errors[`${key}-relationship`] = `Choose the relationship for dependent ${index + 1}`;
  if (entry.qualifiesForCTC && isQualifyingRelativeCategory(entry.relationship)) {
    errors[`${key}-relationship`] = "Confirm a qualifying relationship for the Child Tax Credit or correct the credit answer.";
  }
  if (!isResidencyMonths(entry.monthsLivedWithYou)) errors[`${key}-monthsLivedWithYou`] = `Enter 0–12 residency months for dependent ${index + 1}`;
  for (const field of ["qualifiesForCTC", "qualifiesForODC", "qualifiesForEIC"] as const) {
    if (typeof entry[field] !== "boolean") errors[`${key}-${field}`] = `Confirm ${field.slice(12)} eligibility for dependent ${index + 1}`;
  }
  if (entry.qualifiesForCTC && entry.qualifiesForODC) errors[`${key}-credits`] = "A dependent cannot receive both CTC and ODC";
  if (entry.qualifiesForCTC && typeof entry.ctcSsnEligible !== "boolean") errors[`${key}-ctcSsn`] = `Confirm the timely employment-valid SSN requirement for dependent ${index + 1}`;
  if (entry.qualifiesForODC && typeof entry.odcTinEligible !== "boolean") errors[`${key}-odcTin`] = `Confirm the timely taxpayer ID requirement for dependent ${index + 1}`;
  if (entry.qualifiesForCTC && taxYear && isActualBirthDate(entry.dateOfBirth, taxYear) && entry.dateOfBirth <= `${taxYear - 17}-12-31`) {
    errors[`${key}-credits`] = "CTC requires a child under age 17 at year end";
  }
  return errors;
}

export function hasSurvivingSpouseLiveBirthRecord(child: DependentEntryData, taxYear: number | null | undefined,
  today = currentLocalCivilDate(),
): boolean {
  const source = child.survivingSpouseLifetime;
  const record = source?.liveBirthRecord;
  const deathDate = source?.deathDate;
  return taxYear === 2026 && child.ssn === "" && (child.relationship === "child" || child.relationship === "stepchild")
    && isActualBirthDate(child.dateOfBirth, taxYear) && child.dateOfBirth.startsWith("2026-")
    && !!deathDate && isActualDate(deathDate) && deathDate.startsWith("2026-")
    && deathDate >= child.dateOfBirth && deathDate <= today
    && (record?.recordType === "birth_certificate" || record?.recordType === "death_certificate" || record?.recordType === "hospital_record")
    && record.noSsnAssignedConfirmed === true && record.showsLiveBirth === true && record.copyAvailableForReturnAttachment === true;
}

function hasSurvivingSpouseLifetimeResidence(child: DependentEntryData, taxYear: number, today: string): boolean {
  const source = child.survivingSpouseLifetime;
  if (source?.confirmed !== true || (!hasTaxId(child.ssn) && !hasSurvivingSpouseLiveBirthRecord(child, taxYear, today))
      || !isActualBirthDate(child.dateOfBirth, taxYear)
      || child.dateOfBirth > today || !isResidencyMonths(child.monthsLivedWithYou)) return false;
  const death = source.deathDate;
  if (death && (!isActualDate(death) || !death.startsWith(`${taxYear}-`) || death < child.dateOfBirth || death > today)) return false;

  const yearStart = `${taxYear}-01-01`;
  const start = child.dateOfBirth > yearStart ? child.dateOfBirth : yearStart;
  const end = death || `${taxYear}-12-31`;
  const startMonth = Number(start.slice(5, 7));
  const endMonth = Number(end.slice(5, 7));
  const overlappingMonths = endMonth - startMonth + 1;
  const daysInEndMonth = new Date(Date.UTC(taxYear, endMonth, 0)).getUTCDate();
  const startsMidMonth = !start.endsWith("-01");
  const endsMidMonth = Number(end.slice(8)) < daysInEndMonth;
  const fullMonths = Math.max(0, overlappingMonths - Number(startsMidMonth) - Number(endsMidMonth));
  const reportedMonths = Number(child.monthsLivedWithYou);
  return reportedMonths >= fullMonths && reportedMonths <= overlappingMonths;
}

function hasSurvivingSpouseKidnappingResidence(child: DependentEntryData, taxYear: number, today: string): boolean {
  const source = child.survivingSpouseKidnapping;
  const yearEnd = `${taxYear}-12-31`;
  if (!source || today <= yearEnd
      || source.nonfamilyPresumptionConfirmed !== true || source.priorMajorityResidenceConfirmed !== true
      || source.otherwiseEligibleConfirmed !== true
      || !hasTaxId(child.ssn) || !isActualBirthDate(child.dateOfBirth, taxYear) || !isResidencyMonths(child.monthsLivedWithYou)
      || child.dateOfBirth < `${taxYear - 18}-01-01`
      || !isActualDate(source.kidnappedOn) || source.kidnappedOn > yearEnd
      || source.kidnappedOn <= child.dateOfBirth || source.kidnappedOn.endsWith("-01-01")) return false;

  const yearPrefix = `${taxYear}-`;
  const firstMonthAlive = child.dateOfBirth.startsWith(yearPrefix) ? Number(child.dateOfBirth.slice(5, 7)) : 1;
  const lastMonthBeforeKidnapping = source.kidnappedOn.startsWith(yearPrefix)
    ? Number(source.kidnappedOn.slice(5, 7)) - Number(source.kidnappedOn.endsWith("-01"))
    : 0;
  const possibleMonthsBeforeKidnapping = Math.max(0, lastMonthBeforeKidnapping - firstMonthAlive + 1);
  const reportedMonths = Number(child.monthsLivedWithYou);
  const returnedOn = source.returnedOn;
  if (!returnedOn) return source.missingAtYearEndConfirmed === true && reportedMonths <= possibleMonthsBeforeKidnapping;
  if (source.missingAtYearEndConfirmed === true || source.postReturnMajorityResidenceConfirmed !== true
      || !isActualDate(returnedOn) || !returnedOn.startsWith(yearPrefix)
      || returnedOn <= source.kidnappedOn || returnedOn >= yearEnd) return false;

  const returnMonth = Number(returnedOn.slice(5, 7));
  const returnDay = Number(returnedOn.slice(8));
  const daysInReturnMonth = new Date(Date.UTC(taxYear, returnMonth, 0)).getUTCDate();
  const firstMonthAfterReturn = returnMonth + Number(returnDay === daysInReturnMonth);
  const firstAdditionalMonth = Math.max(firstMonthAfterReturn, lastMonthBeforeKidnapping + 1);
  const additionalMonthsAfterReturn = 13 - firstAdditionalMonth;
  return reportedMonths <= possibleMonthsBeforeKidnapping + additionalMonthsAfterReturn;
}

function hasSurvivingSpouseChild(child: DependentEntryData, taxYear: number, today: string): boolean {
  if (child.relationship !== "child" && child.relationship !== "stepchild") return false;
  const bornThisYear = child.dateOfBirth?.startsWith(`${taxYear}-`) === true;
  const deathReported = Boolean(child.survivingSpouseLifetime?.deathDate);
  if (!deathReported && child.survivingSpouseKidnapping?.kidnappedOn) return hasSurvivingSpouseKidnappingResidence(child, taxYear, today);
  if (bornThisYear || deathReported) {
    if (hasSurvivingSpouseLifetimeResidence(child, taxYear, today)) return true;
  } else if (child.monthsLivedWithYou === "12" && child.confirmedSurvivingSpouseChild === true) {
    return true;
  }

  const adoption = child.survivingSpouseAdoption;
  if (deathReported || child.relationship !== "child" || adoption?.confirmed !== true
      || !hasTaxId(child.ssn) || !isActualBirthDate(child.dateOfBirth, taxYear) || !isResidencyMonths(child.monthsLivedWithYou)
      || !isActualDate(adoption.eventDate) || !adoption.eventDate.startsWith(`${taxYear}-`)
      || adoption.eventDate < child.dateOfBirth || adoption.eventDate > today) return false;

  const fullMonthsAfterPlacement = 12 - Number(adoption.eventDate.slice(5, 7)) + Number(adoption.eventDate.endsWith("-01"));
  const monthsAlive = bornThisYear ? 13 - Number(child.dateOfBirth.slice(5, 7)) : 12;
  const reportedMonths = Number(child.monthsLivedWithYou);
  return reportedMonths >= fullMonthsAfterPlacement && reportedMonths <= monthsAlive;
}

function hasUnlistedSurvivingSpouseIdentity(child: UnlistedSurvivingSpouseChildIdentity): boolean {
  return (child.relationship === "child" || child.relationship === "stepchild")
    && child.principalHomeAllYear === true
    && !!normalizedDependentName(child.firstName) && !!normalizedDependentName(child.lastName);
}

function meetsUnlistedGrossIncomeException(child: UnlistedSurvivingSpouseGrossIncomeChild): boolean {
  if (child.meetsOtherQualifyingRelativeTests !== true) return false;
  try {
    return parseGuidedCurrency(child.grossIncome).gte(FEDERAL_2026_QUALIFYING_RELATIVE_GROSS_INCOME_LIMIT);
  } catch {
    return false;
  }
}

function qualifyingSurvivingSpouseErrors(data: PersonalInfoData | undefined, taxYear: number): Record<string, string> {
  const facts = data?.qualifyingSurvivingSpouse;
  if (!facts || facts.taxYear !== taxYear) return { survivingSpouseYear: "Enter qualifying surviving spouse facts for this tax year" };

  const errors: Record<string, string> = {};
  const death = facts.spouseDeathDate ?? "";
  if (!isActualDate(death) || death < `${taxYear - 2}-01-01` || death > `${taxYear - 1}-12-31`) {
    errors.survivingSpouseDeath = `Enter the actual date your spouse died in ${taxYear - 2} or ${taxYear - 1}`;
  }
  if (facts.jointReturnEligibleInDeathYear !== true) {
    errors.survivingSpousePriorJoint = "Confirm you were eligible to file a joint return for the year your spouse died";
  }
  if (facts.remarriedByYearEnd !== false) {
    errors.survivingSpouseRemarriage = "Qualifying surviving spouse requires that you did not remarry by year end";
  }
  const today = currentLocalCivilDate();
  const dependents = data?.dependents ?? [];
  const joint = facts.unlistedJointReturnChild;
  const grossIncome = facts.unlistedGrossIncomeChild;
  const combined = facts.unlistedCombinedExceptionChild;
  const confirmedCombinedChild = combined && combined.filedJointly === true && combined.refundOnly === false
    && hasUnlistedSurvivingSpouseIdentity(combined) && meetsUnlistedGrossIncomeException(combined);
  const confirmedJointChild = joint && hasUnlistedSurvivingSpouseIdentity(joint)
    && joint.otherwiseClaimable === true && joint.filedJointly === true && joint.refundOnly === false;
  const confirmedGrossIncomeChild = grossIncome && hasUnlistedSurvivingSpouseIdentity(grossIncome)
    && meetsUnlistedGrossIncomeException(grossIncome);
  const confirmedUnlisted: UnlistedSurvivingSpouseChildIdentity[] = [];
  if (confirmedJointChild) confirmedUnlisted.push(joint);
  if (confirmedGrossIncomeChild) confirmedUnlisted.push(grossIncome);
  if (confirmedCombinedChild) confirmedUnlisted.push(combined);
  const childConfirmed = confirmedUnlisted.length > 0 || dependents.some(child => hasSurvivingSpouseChild(child, taxYear, today));
  const unlistedChildAlsoListed = confirmedUnlisted.some(unlisted => dependents.some(child =>
    normalizedDependentName(child.firstName) === normalizedDependentName(unlisted.firstName)
    && normalizedDependentName(child.lastName) === normalizedDependentName(unlisted.lastName),
  ));
  if (data?.standardDeductionFacts?.primaryCanBeClaimedAsDependent === true) {
    const child = facts.unlistedTaxpayerDependentChild;
    const confirmedChildWithAnotherException = confirmedCombinedChild
      || (confirmedJointChild && joint.confirmedForDependentTaxpayer === true)
      || (confirmedGrossIncomeChild && grossIncome.confirmedForDependentTaxpayer === true);
    if (dependents.length > 0) {
      errors.survivingSpouseChild = "Remove claimed dependents if another taxpayer can claim you. Enter the qualifying child in the unlisted child section.";
    } else if (!confirmedChildWithAnotherException && (!child || child.otherwiseClaimable !== true || !hasUnlistedSurvivingSpouseIdentity(child))) {
      errors.survivingSpouseChild = "Confirm an unlisted qualifying child or stepchild and the dependency exceptions that apply.";
    }
  } else if (unlistedChildAlsoListed) {
    errors.survivingSpouseChild = "The unlisted child also appears in Dependents. Reconcile the two entries before continuing.";
  } else if (!childConfirmed) {
    errors.survivingSpouseChild = "Confirm a qualifying listed child or stepchild, or enter the eligibility facts for an unlisted child.";
  }
  try {
    const total = parseGuidedCurrency(facts.totalHomeCosts);
    const paid = parseGuidedCurrency(facts.homeCostsPaidByTaxpayer);
    const ExactDecimal = Decimal.clone({ precision: total.precision() + 1 });
    const half = new ExactDecimal(total).div(2);
    if (!total.gt(0) || paid.gt(total) || !paid.gt(half)) {
      errors.survivingSpouseCosts = "Enter actual home costs showing you paid more than half of the total";
    }
  } catch {
    errors.survivingSpouseCosts = "Enter valid amounts for total home costs and the amount you paid";
  }
  return errors;
}

export function parseGuidedDependentCount(value: string | undefined): number | undefined {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return undefined;
  const count = Number(value);
  return count <= 20 ? count : undefined;
}

export function guidedDependentCountError(data: PersonalInfoData | undefined, taxYear?: number | null): string | undefined {
  const count = parseGuidedDependentCount(data?.dependentCount);
  if (taxYear === 2026 && count === undefined) return "Enter the number of dependents you will claim, including zero";
  if (count === undefined || count !== (data?.dependents?.length ?? 0)) return "Enter complete details for every dependent";
  if (taxYear === 2026 && count === 0 && (data?.dependentCountConfirmedForYear !== taxYear || !Array.isArray(data.dependents))) {
    return "Confirm that you will claim no dependents for 2026";
  }
  return undefined;
}

export function personalFactErrors(data: PersonalInfoData | undefined, status: FilingStatus | null, taxYear?: number | null): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [field, label] of [["firstName", "First name"], ["lastName", "Last name"], ["addressLine1", "Address"], ["city", "City"], ["state", "State"], ["zip", "ZIP code"]] as const) {
    if (!data?.[field]?.trim()) errors[field] = `${label} is required`;
  }
  if (!isActualBirthDate(data?.dateOfBirth, taxYear)) errors.dateOfBirth = "Enter your actual birth date";
  if (!hasTaxId(data?.ssn)) errors.ssn = "Enter your actual taxpayer ID";
  if (!isResidencyMonths(data?.usResidencyMonths)) errors.usResidencyMonths = "Enter 0–12 months of U.S. residency";
  if (!data?.stateResidency) errors.stateResidency = "Confirm your state residency status";
  if (!stateCodes.has(data?.state?.trim().toUpperCase() ?? "")) errors.state = "Enter a valid state or territory abbreviation";
  if (!/^\d{5}(?:-\d{4})?$/.test(data?.zip ?? "")) errors.zip = "Enter a valid ZIP code";
  if (status === "mfj" || status === "mfs") {
    if (!data?.spouse?.firstName?.trim() || !data.spouse.lastName?.trim()) errors.spouseName = "Enter your spouse's first and last name";
    if (!hasTaxId(data?.spouse?.ssn)) errors.spouseSsn = "Enter your spouse's actual taxpayer ID";
    if (!isActualBirthDate(data?.spouse?.dateOfBirth, taxYear)) errors.spouseDateOfBirth = "Enter your spouse's actual birth date";
    if (!isResidencyMonths(data?.spouse?.usResidencyMonths)) errors.spouseResidency = "Enter 0–12 months of U.S. residency for your spouse";
    if (typeof data?.livedWithSpouseAtAnyTimeDuringYear !== "boolean") errors.livedWithSpouse = "Confirm whether you lived with your spouse during the year";
  }
  const countError = guidedDependentCountError(data, taxYear);
  if (countError) errors.dependentCount = countError;
  data?.dependents?.forEach((entry, index) => Object.assign(errors,
    dependentFactErrors(entry, index, taxYear, {
      blankEicIdentifier: hasOriginalBlankDependentIdentifier(data, entry, index),
      survivingSpouseLiveBirthRecord: status === "qss" && hasSurvivingSpouseLiveBirthRecord(entry, taxYear),
    })));
  if (data && taxYear === 2026) {
    const spouseId = status === "mfj" || status === "mfs" ? data.spouse?.ssn : undefined;
    const identifiers = [data.ssn, spouseId, ...(data.dependents ?? []).map(entry => entry.ssn)];
    for (const index of duplicateHouseholdTaxIdentifierIndexes(identifiers)) {
      const field = index === 1 ? "spouseSsn" : `dependent-${index - 2}-ssn`;
      errors[field] = HOUSEHOLD_TAX_IDENTIFIER_CONFLICT;
    }
  }
  const claimsCtc = data?.dependents?.some((entry) => entry.qualifiesForCTC);
  const claimsOdc = data?.dependents?.some((entry) => entry.qualifiesForODC);
  if (claimsCtc || claimsOdc) {
    const filers = status === "mfj" ? [["primary", data], ["spouse", data?.spouse]] as const : [["primary", data]] as const;
    for (const [label, filer] of filers) {
      if (filer?.employmentValidSsnIssuedByDueDate === true && filer.tinIssuedByDueDate === false) errors[`${label}Identity`] = "A timely employment-valid SSN and an untimely taxpayer ID are conflicting answers";
      if (filer?.employmentValidSsnIssuedByDueDate !== true && typeof filer?.tinIssuedByDueDate !== "boolean") errors[`${label}Tin`] = `Confirm ${label === "primary" ? "your" : "your spouse's"} timely taxpayer ID requirement`;
    }
    if (claimsCtc && !filers.some(([, filer]) => filer?.employmentValidSsnIssuedByDueDate === true)
      && filers.some(([, filer]) => typeof filer?.employmentValidSsnIssuedByDueDate !== "boolean")) errors.ctcFilerSsn = "Confirm the filer employment-valid SSN requirement for the child credit";
    if (claimsCtc && typeof data?.childTaxCredit?.bonaFidePuertoRicoResident !== "boolean") errors.ctcPuertoRico = "Confirm bona fide Puerto Rico residency for the child credit";
    if (hasChildCreditDependentTaxpayerConflict(taxYear, status === "mfj", data?.standardDeductionFacts)
        && filers.every(([, filer]) => filer?.tinIssuedByDueDate !== false)) {
      const canMeetFilerSsnRule = filers.some(([, filer]) => filer?.employmentValidSsnIssuedByDueDate !== false);
      const potentialCredit = data?.dependents?.some(dependent =>
        (canMeetFilerSsnRule && dependent.qualifiesForCTC === true && dependent.ctcSsnEligible !== false)
        || (dependent.qualifiesForODC === true && dependent.odcTinEligible !== false));
      if (potentialCredit) errors.ctcDependentTaxpayer = CHILD_CREDIT_DEPENDENT_TAXPAYER_CONFLICT;
    }
  }
  if (claimsCtc || claimsOdc || [data?.childTaxCredit?.possessionIncomeExclusion, data?.childTaxCredit?.puertoRicoExcludedIncome, data?.childTaxCredit?.form4563ExcludedIncome].some((value) => value?.trim())) {
    try { childCreditExclusionValues(data?.childTaxCredit); } catch (error) { errors.ctcPossessionIncome = error instanceof Error ? error.message : "Enter actual possession exclusions"; }
  }
  for (const [field, value] of Object.entries(data?.childTaxCredit ?? {})) {
    if (field === "bonaFidePuertoRicoResident" || typeof value !== "string" || !value.trim()) continue;
    try { if (parseGuidedCurrency(value).lt(0)) errors[field] = "Enter a nonnegative actual amount"; }
    catch { errors[field] = "Enter a valid decimal amount"; }
  }
  const taxIds = [data?.ssn, ...(status === "mfj" || status === "mfs" ? [data?.spouse?.ssn] : []), ...(data?.dependents ?? []).map((entry) => entry.ssn)]
    .filter((value): value is string => !!value).map((value) => value.replace(/-/g, ""));
  if (new Set(taxIds).size !== taxIds.length) errors.taxIds = "Each taxpayer, spouse and dependent must have a different taxpayer ID";
  Object.assign(errors, standardDeductionFactErrors(data?.standardDeductionFacts, status, taxYear, data));
  if (status === "qss" && taxYear === 2026) Object.assign(errors, qualifyingSurvivingSpouseErrors(data, taxYear));
  Object.assign(errors, eicClaimantFactErrors(data, status, taxYear));
  return errors;
}
