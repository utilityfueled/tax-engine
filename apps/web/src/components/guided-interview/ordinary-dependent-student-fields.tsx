import type { GuidedDependentStudentDraft } from "@/lib/guided-dependent-student";
import { BooleanFact, TextFact } from "./fact-fields";

export function OrdinaryDependentStudentFields({ value = {}, onChange }: { value?: GuidedDependentStudentDraft; onChange: (value: GuidedDependentStudentDraft) => void }) {
  const edit = (next: Partial<GuidedDependentStudentDraft>) => onChange({ ...value, ...next });
  return <fieldset className="guided-fieldset"><legend>Dependent student</legend>
    <TextFact label="Tax year for the student and household answers" value={value.sourceTaxYear ?? ""} onChange={sourceTaxYear => edit({ sourceTaxYear })} />
    {([["qualifyingChildConfirmed","Were you unmarried, a U.S. citizen and younger than your parent, living with them for more than half the year including temporary school absences, and paying no more than half of your own support?"],
      ["fullTimeFiveMonthsConfirmed","Did you attend a qualifying school full time for part of at least five calendar months this year?"],
      ["noOtherIncomeOrEducationCreditConfirmed","Are these wages your only income, with no investment income, taxable scholarships, retirement contributions or other federal items besides the standard deduction and withholding?"]] as const).map(([key,label]) =>
      <BooleanFact key={key} label={label} value={value[key]} onChange={answer => edit({[key]:answer})} />)}
    <p>The dependent deduction applies when a parent can claim you. For education credits, use the actual claim or expense information below.</p>
    <BooleanFact label="Has your parent already claimed you as a dependent on a return for this year?" value={value.parentClaimedStudentConfirmed}
      onChange={parentClaimedStudentConfirmed => edit({ parentClaimedStudentConfirmed, parentClaimReference: undefined, studentSsn: undefined,
        studentDateOfBirth: undefined, noQualifiedEducationExpensesConfirmed: undefined })} />
    {value.parentClaimedStudentConfirmed ? <>
      <TextFact label="Reference for the parental return that claims you" value={value.parentClaimReference ?? ""} onChange={parentClaimReference => edit({parentClaimReference})} />
      <TextFact label="Student SSN on that parental return" value={value.studentSsn ?? ""} onChange={studentSsn => edit({studentSsn})} />
      <TextFact type="date" label="Student birth date on the identity record" value={value.studentDateOfBirth ?? ""} onChange={studentDateOfBirth => edit({studentDateOfBirth})} />
    </> : <BooleanFact label="After tax-free assistance, were there no qualified education expenses paid by anyone for you this year, including tuition, fees and course materials?"
      value={value.noQualifiedEducationExpensesConfirmed} onChange={noQualifiedEducationExpensesConfirmed => edit({noQualifiedEducationExpensesConfirmed})} />}
  </fieldset>;
}
