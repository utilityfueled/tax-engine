import type { GuidedDependentStudentDraft } from "@/lib/guided-dependent-student";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryDependentStudentFields({ value = {}, onChange }: { value?: GuidedDependentStudentDraft; onChange: (value: GuidedDependentStudentDraft) => void }) {
  const edit = (next: Partial<GuidedDependentStudentDraft>) => onChange({ ...value, ...next });
  return <fieldset className="guided-fieldset"><legend>Dependent student records</legend>
    {([["sourceTaxYear", "Tax year shown on your parent's return"], ["parentClaimReference", "Reference for your parent's filed return"],
      ["parentReturnFiledOn", "Date your parent filed that return"], ["schoolRecordReference", "School, residence and support record reference"],
      ["studentDateOfBirth", "Student birth date shown on the identity record"], ["studentSsn", "Student SSN shown on the parental return"]] as const).map(([key,label]) =>
      <TextFact key={key} type={key === "parentReturnFiledOn" || key === "studentDateOfBirth" ? "date" : "text"} label={label} value={value[key] ?? ""} onChange={answer => edit({[key]:answer})} />)}
    {([["parentClaimedStudentConfirmed","Did your parent actually list you as a dependent on their return for this year?"],
      ["qualifyingChildConfirmed","Were you unmarried, a U.S. citizen and younger than your parent, living with them for more than half the year including temporary school absences, and paying no more than half of your own support?"],
      ["fullTimeFiveMonthsConfirmed","Do your school records show you attended full time for part of at least five calendar months this year?"],
      ["noOtherIncomeOrEducationCreditConfirmed","Are these wages your only income, with no investment income, taxable scholarships, education credits, retirement contributions or other federal items besides the standard deduction and withholding?"]] as const).map(([key,label]) =>
      <BooleanFact key={key} label={label} value={value[key]} onChange={answer => edit({[key]:answer})} />)}
  </fieldset>;
}
