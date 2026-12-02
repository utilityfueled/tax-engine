import type { HeadHouseholdDraft, RefundableChildDraft } from "@/lib/guided-head-household-child";
import { CurrencyField } from "./currency-field";
import { BooleanFact, TextFact } from "./fact-fields";
import { ChildPaperFields } from "./joint-wage-paper-fields";

export function HeadHouseholdPaperFields({ year, value, onChange, employeeBenefits }: { employeeBenefits?: boolean; year: number | null; value?: HeadHouseholdDraft; onChange: (next: HeadHouseholdDraft) => void }) {
  const facts = value ?? {};
  const edit = (patch: Partial<HeadHouseholdDraft>) => onChange({ ...facts, ...patch });
  return <fieldset className="guided-fieldset"><legend>Head of household and child tax credit</legend>
    <BooleanFact label="Were you unmarried at the end of the tax year?" value={facts.unmarriedAtYearEnd} onChange={unmarriedAtYearEnd => edit({ unmarriedAtYearEnd })} />
    <TextFact label="Record used to total your household costs" value={facts.sourceReference ?? ""} onChange={sourceReference => edit({ sourceReference })} />
    <p>Count rent, property tax, mortgage interest, home insurance, repairs, utilities and food eaten at home. Exclude clothing, education, health care, vacations, life insurance, transportation and the value of services.</p>
    <TextFact label="Total cost of keeping up this home for the year" value={facts.totalCost ?? ""} onChange={totalCost => edit({ totalCost })} />
    <TextFact label="Amount you paid toward those household costs" value={facts.paidByTaxpayer ?? ""} onChange={paidByTaxpayer => edit({ paidByTaxpayer })} />
    {!facts.daycare && (facts.refundableChild === undefined
      ? <button type="button" onClick={() => edit({ refundableChild: {}, child: { ...facts.child, ordinaryWagesAndChildCreditOnly: undefined } })}>Add earned income and additional child tax credit records</button>
      : <button type="button" onClick={() => edit({ refundableChild: undefined })}>Remove refundable child credit records</button>)}
    {!facts.refundableChild && (facts.daycare
      ? <button type="button" onClick={() => edit({daycare:undefined})}>Remove daycare payment records</button>
      : <button type="button" onClick={() => edit({daycare:{},child:{...facts.child,ordinaryWagesAndChildCreditOnly:undefined}})}>Add daycare payment records</button>)}
    {facts.daycare && <fieldset className="guided-fieldset"><legend>Daycare receipt and payment</legend>
      <p>Enter the provider, child and amounts in Credits. Use the receipt and your payment records for these details.</p>
      {([["reference","Daycare receipt and payment record"],["careFrom","First date of care"],["careThrough","Last date of care"],["paidOn","Date you paid the daycare center"],
        ["street","Center street address"],["unit","Center suite or unit, if any"],["city","Center city"],["state","Center state abbreviation"],["zip","Center ZIP code"]] as const).map(([key,label]) =>
        <TextFact key={key} label={label} type={["careFrom","careThrough","paidOn"].includes(key) ? "date" : "text"} value={facts.daycare?.[key] ?? ""} onChange={value => edit({daycare:{...facts.daycare,[key]:value}})} />)}
      {employeeBenefits ? <>
        <TextFact label="Employer dependent-care FSA statement and reimbursement reference" value={facts.daycare.employeePlanReference ?? ""} onChange={employeePlanReference=>edit({daycare:{...facts.daycare,employeePlanReference}})} />
        <TextFact label="Date you received the FSA reimbursement" type="date" value={facts.daycare.reimbursedOn ?? ""} onChange={reimbursedOn=>edit({daycare:{...facts.daycare,reimbursedOn}})} />
        <CurrencyField label="Amount reimbursed on the employer statement" value={facts.daycare.reimbursedAmount ?? ""} onChange={reimbursedAmount=>edit({daycare:{...facts.daycare,reimbursedAmount}})} />
        <BooleanFact label="Did you pay the entire center charge and receive only this employee FSA reimbursement for that care, with no tuition, overnight care or payment to a relative?" value={facts.daycare.onlyEmployeePlanReimbursementConfirmed} onChange={onlyEmployeePlanReimbursementConfirmed=>edit({daycare:{...facts.daycare,taxpayerPaidEligibleExpensesConfirmed:undefined,onlyEmployeePlanReimbursementConfirmed}})} />
      </> : <BooleanFact label="Did you personally pay the full care charge shown, with no reimbursement, tuition, overnight care or payment to a relative?"
        value={facts.daycare.taxpayerPaidEligibleExpensesConfirmed} onChange={taxpayerPaidEligibleExpensesConfirmed=>edit({daycare:{...facts.daycare,employeePlanReference:undefined,reimbursedOn:undefined,reimbursedAmount:undefined,onlyEmployeePlanReimbursementConfirmed:undefined,taxpayerPaidEligibleExpensesConfirmed}})} />}
      {([["eligibleCenterAndWorkConfirmed","Did the center meet applicable licensing requirements and provide daytime care for this child so you could work?"],
        ["onlyDaycareAndChildCreditConfirmed","Are wages, withholding, the standard deduction, child tax credit and care credit the only federal items on your return?"]] as const).map(([key,label]) =>
        <BooleanFact key={key} label={label} value={facts.daycare?.[key]} onChange={value => edit({daycare:{...facts.daycare,[key]:value}})} />)}
    </fieldset>}
    <ChildPaperFields refundable={Boolean(facts.refundableChild || facts.daycare)} child={facts.child ?? {}} joint={false} updateChild={patch => edit({ child: { ...facts.child, ...patch } })} />
    {facts.refundableChild && <RefundableFields year={year} facts={facts.refundableChild} update={patch => edit({ refundableChild: { ...facts.refundableChild, ...patch } })} />}
  </fieldset>;
}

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

function RefundableFields({ year, facts, update }: {year: number | null; facts: RefundableChildDraft; update: (patch: Partial<RefundableChildDraft>) => void}) {
  return <fieldset className="guided-fieldset"><legend>Earned income and refundable child credit</legend>
    <p>Complete the EIC claimant and IRS disallowance history in About You. Use your custody or school records for the months your child lived with you.</p>
    {([["incomeSourceReference","Records checked for wages and other income"],["residenceReference","Records confirming your child's U.S. residence"],
      ["continuousUsStayFrom","First day your child lived with you in the United States"],["continuousUsStayThrough","Last day your child lived with you in the United States"],
      ["residenceMonths","Full months shown in your child's U.S. residence records"]] as const).map(([key,label]) =>
      <TextFact key={key} label={label} type={key.startsWith("continuous") ? "date" : "text"} value={facts[key] ?? ""} onChange={value => update({ [key]: value })} />)}
    {Object.entries(year === 2026 ? { ...confirmations, ...election } : confirmations).map(([key,label]) =>
      <BooleanFact key={key} label={label} value={facts[key as keyof typeof confirmations | keyof typeof election]} onChange={value => update({ [key]: value })} />)}
  </fieldset>;
}
