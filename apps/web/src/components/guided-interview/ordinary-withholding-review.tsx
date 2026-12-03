import type { OrdinaryWithholdingReviewDraft } from "@/engine/forms/ordinary-w2-withholding-safe-harbor";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryWithholdingReview({ year, value = {}, onChange }: {
  year: number; value?: OrdinaryWithholdingReviewDraft; onChange: (value: OrdinaryWithholdingReviewDraft) => void;
}) {
  const previous = value.priorZeroTax;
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
    <label className="guided-field"><span className="guided-field-label">Estimated tax penalty treatment</span>
      <select className="guided-input" value={previous ? "prior" : value.requestIrsPenaltyBill ? "irs-bill" : "withholding"} onChange={event =>
        onChange({ ...value, requestIrsPenaltyBill: event.target.value === "irs-bill" ? true : undefined,
          priorZeroTax: event.target.value === "prior" ? { year: year - 1 } : undefined })}>
        <option value="withholding">This year's W-2 withholding covers the required installments</option>
        <option value="prior">I had no federal tax liability last year</option>
        {year === 2025 && <option value="irs-bill">Have the IRS figure any penalty and bill me</option>}
      </select>
    </label>
    {year === 2025 && value.requestIrsPenaltyBill && <p>Line 37 shows the tax you owe. The IRS may bill you separately for an estimated tax penalty.</p>}
    {previous && <>
      <BooleanFact label={`Did your filed ${year - 1} federal return cover all 12 months?`} value={previous.filedForFullYear}
        onChange={filedForFullYear => onChange({ ...value, priorZeroTax: { ...previous, filedForFullYear } })} />
      <BooleanFact label={`Were you a US citizen or resident alien throughout ${year - 1}?`} value={previous.citizenOrResidentAllYear}
        onChange={citizenOrResidentAllYear => onChange({ ...value, priorZeroTax: { ...previous, citizenOrResidentAllYear } })} />
      <TextFact label={`Total tax on your filed ${year - 1} Form 1040, line 24, before withholding and estimated payments`}
        value={previous.totalTaxBeforePayments ?? ""}
        onChange={totalTaxBeforePayments => onChange({ ...value, priorZeroTax: { ...previous, totalTaxBeforePayments } })} />
    </>}
  </details>;
}
