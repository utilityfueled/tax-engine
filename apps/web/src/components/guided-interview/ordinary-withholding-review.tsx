import type { OrdinaryWithholdingReviewDraft } from "@/engine/forms/ordinary-w2-withholding-safe-harbor";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryWithholdingReview({ year, value = {}, onChange }: {
  year: number; value?: OrdinaryWithholdingReviewDraft; onChange: (value: OrdinaryWithholdingReviewDraft) => void;
}) {
  return <details>
    <summary>W-2 withholding review for a balance of $1,000 or more</summary>
    <TextFact label={`Record used to check your ${year - 1} federal filing status`} value={value.priorReturnReference ?? ""}
      onChange={priorReturnReference => onChange({ ...value, priorReturnReference })} />
    <BooleanFact label={`Did you file jointly for ${year - 1}?`} value={value.priorReturnWasJoint}
      onChange={priorReturnWasJoint => onChange({ ...value, priorReturnWasJoint })} />
    <BooleanFact label={`Was at least two-thirds of your gross income from farming or fishing in ${year - 1} or ${year}?`}
      value={value.farmerOrFisher} onChange={farmerOrFisher => onChange({ ...value, farmerOrFisher })} />
    <BooleanFact label="I use the regular equal-installment treatment for payroll withholding. I am not requesting a waiver, annualizing income or electing actual withholding dates."
      value={value.regularMethodConfirmed} onChange={regularMethodConfirmed => onChange({ ...value, regularMethodConfirmed })} />
  </details>;
}
