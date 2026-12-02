import type { HeadHouseholdDraft } from "@/lib/guided-head-household-child";
import { CurrencyField } from "./currency-field";
import { BooleanFact, TextFact } from "./fact-fields";

type Receipt = NonNullable<HeadHouseholdDraft["daycare"]>;

export function DaycarePaperFields({ receipt, onChange, joint = false, employeeBenefits = false }: {
  receipt: Receipt; onChange: (next: Receipt) => void; joint?: boolean; employeeBenefits?: boolean;
}) {
  const edit = (patch: Partial<Receipt>) => onChange({ ...receipt, ...patch });
  return <fieldset className="guided-fieldset"><legend>Daycare receipt and payment</legend>
    <p>Enter the provider, child and amounts in Credits. Use the receipt and your payment records for these details.</p>
    {([["reference","Daycare receipt and payment record"],["careFrom","First date of care"],["careThrough","Last date of care"],
      ["paidOn","Date you paid the daycare center"],["street","Center street address"],["unit","Center suite or unit, if any"],
      ["city","Center city"],["state","Center state abbreviation"],["zip","Center ZIP code"]] as const).map(([key,label]) =>
      <TextFact key={key} label={label} type={["careFrom","careThrough","paidOn"].includes(key) ? "date" : "text"}
        value={receipt[key] ?? ""} onChange={value => edit({ [key]: value })} />)}
    {employeeBenefits ? <>
      <TextFact label="Employer dependent-care FSA statement and reimbursement reference" value={receipt.employeePlanReference ?? ""} onChange={employeePlanReference => edit({ employeePlanReference })} />
      <TextFact label="Date you received the FSA reimbursement" type="date" value={receipt.reimbursedOn ?? ""} onChange={reimbursedOn => edit({ reimbursedOn })} />
      <CurrencyField label="Amount reimbursed on the employer statement" value={receipt.reimbursedAmount ?? ""} onChange={reimbursedAmount => edit({ reimbursedAmount })} />
      <BooleanFact label="Did you pay the entire center charge and receive only this employee FSA reimbursement for that care, with no tuition, overnight care or payment to a relative?"
        value={receipt.onlyEmployeePlanReimbursementConfirmed} onChange={onlyEmployeePlanReimbursementConfirmed => edit({ taxpayerPaidEligibleExpensesConfirmed: undefined, onlyEmployeePlanReimbursementConfirmed })} />
    </> : <BooleanFact label={joint
      ? "Did you and your spouse pay the full care charge directly, with no reimbursement, tuition, overnight care or payment to a relative?"
      : "Did you personally pay the full care charge shown, with no reimbursement, tuition, overnight care or payment to a relative?"}
      value={receipt.taxpayerPaidEligibleExpensesConfirmed} onChange={taxpayerPaidEligibleExpensesConfirmed => edit({ employeePlanReference: undefined, reimbursedOn: undefined, reimbursedAmount: undefined, onlyEmployeePlanReimbursementConfirmed: undefined, taxpayerPaidEligibleExpensesConfirmed })} />}
    <BooleanFact label={joint
      ? "Did this licensed center provide daytime care so both spouses could work or look for work, and did you enter each spouse’s actual W-2 earnings in Credits without using deemed income for student status or disability?"
      : "Did the center meet applicable licensing requirements and provide daytime care for this child so you could work?"}
      value={receipt.eligibleCenterAndWorkConfirmed} onChange={eligibleCenterAndWorkConfirmed => edit({ eligibleCenterAndWorkConfirmed })} />
    <BooleanFact label="Are wages, withholding, the standard deduction, child tax credit and care credit the only federal items on your return?"
      value={receipt.onlyDaycareAndChildCreditConfirmed} onChange={onlyDaycareAndChildCreditConfirmed => edit({ onlyDaycareAndChildCreditConfirmed })} />
  </fieldset>;
}
