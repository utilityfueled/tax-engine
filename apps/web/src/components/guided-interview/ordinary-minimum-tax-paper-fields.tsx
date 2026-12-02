"use client";

import type { GuidedMinimumTaxDraft } from "@/lib/guided-w2-minimum-tax";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryMinimumTaxPaperFields({ value = {}, onChange }: {
  value?: GuidedMinimumTaxDraft;
  onChange: (value: GuidedMinimumTaxDraft) => void;
}) {
  const edit = (patch: Partial<GuidedMinimumTaxDraft>) => onChange({ ...value, ...patch });
  return <fieldset className="guided-card">
    <legend>Alternative minimum tax</legend>
    <TextFact label="Payroll, investment and prior-return records you checked" value={value.sourceReference ?? ""}
      onChange={sourceReference => edit({ sourceReference })} />
    <BooleanFact label="Do your records confirm you did not exercise incentive stock options during the year?"
      value={value.noOptionExerciseConfirmed} onChange={noOptionExerciseConfirmed => edit({ noOptionExerciseConfirmed })} />
    <BooleanFact label="Do your records confirm no other alternative minimum tax preferences or adjustments, apart from the standard deduction?"
      value={value.noOtherAmtAdjustmentsOrPreferencesConfirmed}
      onChange={noOtherAmtAdjustmentsOrPreferencesConfirmed => edit({ noOtherAmtAdjustmentsOrPreferencesConfirmed })} />
    <BooleanFact label="Do your credit and carryover records confirm no separate requirement to file Form 6251 for a credit?"
      value={value.noSeparateForm6251CreditRequirementsConfirmed}
      onChange={noSeparateForm6251CreditRequirementsConfirmed => edit({ noSeparateForm6251CreditRequirementsConfirmed })} />
  </fieldset>;
}
