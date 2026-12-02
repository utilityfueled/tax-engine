"use client";
import type { GuidedSeniorEvidenceDraft } from "@/lib/guided-senior-paper";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinarySeniorPaperFields({ value = {}, onChange, retirement = false }: {
  retirement?: boolean;
  value?: GuidedSeniorEvidenceDraft;
  onChange: (value: GuidedSeniorEvidenceDraft) => void;
}) {
  const edit = (next: Partial<GuidedSeniorEvidenceDraft>) => onChange({ ...value, ...next });
  return <fieldset className="guided-card"><legend>Age and senior deduction records</legend>
    <TextFact label="Senior deduction tax year" value={value.sourceTaxYear ?? ""} onChange={sourceTaxYear => edit({ sourceTaxYear })} />
    <TextFact label="Birth and Social Security records reference" value={value.identityReference ?? ""} onChange={identityReference => edit({ identityReference })} />
    <TextFact type="date" label="Date of birth on the original record" value={value.dateOfBirth ?? ""} onChange={dateOfBirth => edit({ dateOfBirth })} />
    <TextFact label="SSN on the Social Security card" value={value.ssn ?? ""} onChange={ssn => edit({ ssn })} />
    <BooleanFact label="Do your income records show zero foreign earned income, foreign housing, Puerto Rico and Form 4563 exclusions?" value={value.noForeignExclusionsConfirmed} onChange={noForeignExclusionsConfirmed => edit({ noForeignExclusionsConfirmed })} />
    <BooleanFact label={retirement ? "I checked the senior worksheet using wages and the taxable part of my retirement benefits as my only income." : "Are one W-2, its withholding, the standard deduction for age and the enhanced senior deduction your only federal return items?"} value={value.noOtherItemsExceptSeniorConfirmed} onChange={noOtherItemsExceptSeniorConfirmed => edit({ noOtherItemsExceptSeniorConfirmed })} />
  </fieldset>;
}
