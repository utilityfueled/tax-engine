import { isActualDate } from "@/utils/civil-date.js";

export interface InheritedQcdIraEvidence {
  custodianRecordReference?: string;
  beneficiary?: "primary" | "spouse";
  accountReference?: string;
  decedentDeathDate?: string;
  beneficiaryStatusConfirmed?: boolean | null;
  decedentBasisConfirmedZero?: boolean | null;
}

export function isInheritedQcdIraCode(code: string): boolean {
  return code === "Y4" || code === "4";
}

export function requireInheritedQcdIraEvidence(source: InheritedQcdIraEvidence | undefined, original: {
  beneficiary?: "primary" | "spouse";
  accountReference?: string;
  transferDate: string;
}): void {
  if (!source?.custodianRecordReference?.trim() || source.beneficiaryStatusConfirmed !== true || source.decedentBasisConfirmedZero !== true) {
    throw new Error("2026 QCD from an inherited IRA requires the custodian record and confirmed beneficiary status and zero decedent basis.");
  }
  const normalized = (reference: string | undefined) => reference?.trim().replace(/\s+/gu, " ").toLowerCase();
  if (!source.beneficiary || source.beneficiary !== original.beneficiary || !normalized(source.accountReference)
    || normalized(source.accountReference) !== normalized(original.accountReference)) {
    throw new Error("The inherited IRA QCD custodian record must identify the same beneficiary and account as the original Form 1099-R.");
  }
  const deathDate = source.decedentDeathDate;
  if (!deathDate || !isActualDate(deathDate) || deathDate > original.transferDate) {
    throw new Error("The inherited IRA QCD requires the former owner's actual date of death on or before the transfer date.");
  }
}
