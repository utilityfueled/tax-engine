import type { TuitionDraft } from "@/models/ordinary-lifetime-learning";
import { BooleanFact, TextFact } from "./fact-fields";

const entries = [
  ["schoolStatementReference","Reference for the school Form 1098-T you will retain"],
  ["paymentLedgerReference","Reference for your school ledger or tuition receipt"],
  ["statementYear","Calendar year printed on Form 1098-T"],
  ["studentLastFour","Last four digits of the student ID on Form 1098-T"],
  ["statementSchoolEin","School EIN printed on Form 1098-T"],
  ["annualPayments","Form 1098-T Box 1 payments"],
  ["ledgerPayments","Tuition paid for this course on your payment ledger, before aid"],
  ["scholarships","Tax-free grants or scholarships from Box 5 allocated to this tuition"],
  ["otherAssistance","Other tax-free assistance allocated to this tuition"],
  ["refunds","Refunds of this tuition before you file, excluding amounts already deducted"],
  ["otherBenefitExpenses","Tuition used for another deduction, credit or tax-free distribution"],
  ["paymentDate","Date you paid the tuition"],["termStart","First day of the academic period"],
] as const;
export function OrdinaryLlcPaperFields({value={},onChange,degree,year,joint}:{joint?:boolean;degree?:boolean;year?:number|null;value?:TuitionDraft;onChange:(next:TuitionDraft)=>void}) {
  return <fieldset><legend>{degree ? "American Opportunity Credit records" : "Lifetime Learning Credit records"}</legend>
    {entries.map(([key,label]) => <TextFact key={key} label={label} value={value[key] ?? ""} type={key === "paymentDate" || key === "termStart" ? "date" : "text"}
      onChange={answer=>onChange({...value,[key]:answer,recordsConfirmed:undefined})}/>)}
    <BooleanFact label={joint ? "Was the American Opportunity Credit already claimed for this student in four prior tax years?" : "Was the American Opportunity Credit already claimed for you in four prior tax years?"} value={value.priorAotcFourYears}
      onChange={answer=>onChange({...value,priorAotcFourYears:answer ?? undefined,halfTimeCredentialProgram:undefined,recordsConfirmed:undefined})}/>
    {value.priorAotcFourYears === false && <BooleanFact label={joint ? "Was this student enrolled at least half-time in a degree or credential program for an eligible academic period?" : "Were you enrolled at least half-time in a degree or credential program for an eligible academic period?"}
      value={value.halfTimeCredentialProgram} onChange={answer=>onChange({...value,halfTimeCredentialProgram:answer ?? undefined,recordsConfirmed:undefined})}/>}
    {degree && !joint && <BooleanFact label="Have you confirmed you had no qualifying child for the earned income credit this year, including a child you did not claim as a dependent?"
      value={value.noEicQualifyingChild} onChange={answer=>onChange({...value,noEicQualifyingChild:answer??undefined,recordsConfirmed:undefined})}/>}
    {degree && year === 2026 && <fieldset><legend>Draft Schedule 3-A benefit questions</legend>
      <p>Complete these for an original return if your refundable credit exceeds the tax after other credits and you choose to receive the benefit.</p>
      {([["originalReturn","Are you preparing an original return?"],["receiveBenefit","Do you choose to receive the federal public benefit?"],["usCitizen","Are you a U.S. citizen?"]] as const)
        .map(([key,label])=><BooleanFact key={key} label={label} value={value[key]} onChange={answer=>onChange({...value,[key]:answer??undefined,recordsConfirmed:undefined})}/>)}
      {joint && <BooleanFact label="Is your spouse a U.S. citizen?" value={value.spouseUsCitizen} onChange={answer=>onChange({...value,spouseUsCitizen:answer??undefined,recordsConfirmed:undefined})}/>}
    </fieldset>}
    <BooleanFact label={joint ? "We matched the student spouse, current Form 1098-T, tuition, assistance, enrollment and credit history. There are no prior-year tuition adjustments or insurance reimbursements." : degree ? "I matched the original 1098-T, school enrollment, tuition, assistance and prior credit records for my first degree. My W-2 covers all earned income. I have no prior-year school adjustments, insurance reimbursement, other income or federal tax items besides this credit and withholding." : "I matched the student, domestic school, payment and assistance records for one eligible course. My statement has no prior-year adjustments or insurance reimbursement. This W-2 is my only income and withholding. The Lifetime Learning Credit is my only other federal tax item."}
      value={value.recordsConfirmed} onChange={answer=>onChange({...value,recordsConfirmed:answer ?? undefined})}/>
  </fieldset>;
}
