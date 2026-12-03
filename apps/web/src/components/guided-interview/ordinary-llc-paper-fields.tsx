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
export function OrdinaryLlcPaperFields({value={},onChange}:{value?:TuitionDraft;onChange:(next:TuitionDraft)=>void}) {
  return <fieldset><legend>Lifetime Learning Credit records</legend>
    {entries.map(([key,label]) => <TextFact key={key} label={label} value={value[key] ?? ""} type={key === "paymentDate" || key === "termStart" ? "date" : "text"}
      onChange={answer=>onChange({...value,[key]:answer,recordsConfirmed:undefined})}/>)}
    <BooleanFact label="Was the American Opportunity Credit already claimed for you in four prior tax years?" value={value.priorAotcFourYears}
      onChange={answer=>onChange({...value,priorAotcFourYears:answer ?? undefined,halfTimeCredentialProgram:undefined,recordsConfirmed:undefined})}/>
    {value.priorAotcFourYears === false && <BooleanFact label="Were you enrolled at least half-time in a degree or credential program for an eligible academic period?"
      value={value.halfTimeCredentialProgram} onChange={answer=>onChange({...value,halfTimeCredentialProgram:answer ?? undefined,recordsConfirmed:undefined})}/>}
    <BooleanFact label="I matched the student, domestic school, payment and assistance records for one eligible course. My statement has no prior-year adjustments or insurance reimbursement. This W-2 is my only income and withholding. The Lifetime Learning Credit is my only other federal tax item."
      value={value.recordsConfirmed} onChange={answer=>onChange({...value,recordsConfirmed:answer ?? undefined})}/>
  </fieldset>;
}
