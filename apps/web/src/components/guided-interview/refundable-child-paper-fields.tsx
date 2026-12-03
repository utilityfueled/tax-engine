import type { RefundableChildDraft } from "@/lib/guided-head-household-child";
import { BooleanFact, TextFact } from "./fact-fields";

const confirmations = {
  continuousOnlyUsStayConfirmed: "Was this one continuous stay the entire time your child lived with you in the United States, with no temporary absences or military days counted?",
  unmarriedLivingChildConfirmed: "Was the child alive throughout the year, unmarried, and born before this tax year?",
  childTimelySsnConfirmed: "Did this child have a valid employment-authorized SSN issued by the return due date, including extensions?",
  onlyChildAndSoleClaimantConfirmed: "Is this your only qualifying child, with no other eligible claimant or release to another parent?",
  noInvestmentIncomeConfirmed: "Did your records show zero investment income?",
  noForeignIncomeOrForm2555Confirmed: "Did you have no foreign income, exclusions or Form 2555?",
  ordinaryEligibleWagesOnlyConfirmed: "Were the wages on your W-2 your only earned income, with no combat pay, inmate pay, pensions or other special wage amounts?",
  onlyWagesAndRefundableFamilyCreditsConfirmed: "Are wages, the standard deduction, withholding and the earned income and child credits the only federal items on this return?",
} as const;
const election = {
  originalReturnConfirmed: "Is this your original 2026 federal return?",
  receiveBenefitConfirmed: "Do you elect to receive the 2026 federal public benefit on draft Schedule 3-A?",
  usCitizenConfirmed: "Are you a U.S. citizen eligible for that benefit?",
} as const;

export function RefundableFields({ year, facts, update, joint = false }: {joint?:boolean; year: number | null; facts: RefundableChildDraft; update: (patch: Partial<RefundableChildDraft>) => void}) {
  return <fieldset className="guided-fieldset"><legend>Earned income and refundable child credit</legend>
    <p>Complete the EIC claimant and IRS disallowance history in About You. Use your custody or school records for the months your child lived with you.</p>
    {([["incomeSourceReference","Records checked for wages and other income"],["residenceReference","Records confirming your child's U.S. residence"],
      ["continuousUsStayFrom","First day your child lived with you in the United States"],["continuousUsStayThrough","Last day your child lived with you in the United States"],
      ["residenceMonths","Full months shown in your child's U.S. residence records"]] as const).map(([key,label]) =>
      <TextFact key={key} label={label} type={key.startsWith("continuous") ? "date" : "text"} value={facts[key] ?? ""} onChange={value => update({ [key]: value })} />)}
    {Object.entries({ ...confirmations, ...(joint ? {
      onlyChildAndSoleClaimantConfirmed: "Is this the only child qualifying for your joint claim, with no other eligible claimant outside your joint return?",
      ordinaryEligibleWagesOnlyConfirmed: "Are wages on this one W-2 the couple’s only income, with no combat pay, inmate pay, pensions or special wage amounts?",
    } : {}), ...(year === 2026 ? { ...election, ...(joint ? { spouseUsCitizenConfirmed:"Is your spouse also a U.S. citizen eligible for the federal public benefit?" } : {}) } : {}) }).map(([key,label]) =>
      <BooleanFact key={key} label={label} value={facts[key as keyof typeof confirmations | keyof typeof election | "spouseUsCitizenConfirmed"]} onChange={value => update({ [key]: value })} />)}
  </fieldset>;
}
