"use client";
import type { GuidedOvertimePayrollDraft } from "@/lib/guided-overtime-paper";
import { BooleanFact, TextFact } from "./fact-fields";
export function OrdinaryOvertimePaperFields({year,value={},onChange}:{year:number;value?:GuidedOvertimePayrollDraft;onChange:(v:GuidedOvertimePayrollDraft)=>void}) {
  const edit=(next:Partial<GuidedOvertimePayrollDraft>)=>onChange({...value,...next});
  return <fieldset className="guided-card"><legend>Employer’s qualified overtime statement</legend>
    <p>{year===2025?"Use the employer’s separate accounting of the FLSA premium included in W-2 Box 1.":"Match the employer’s qualified FLSA premium to W-2 Box 12 Code TT."}</p>
    <TextFact label="Payroll statement tax year" value={value.sourceTaxYear??""} onChange={sourceTaxYear=>edit({sourceTaxYear})}/>
    <TextFact type="date" label="Date of the employer’s premium statement" value={value.statementDate??""} onChange={statementDate=>edit({statementDate})}/>
    <TextFact label="Employer EIN for the premium" value={value.employerEin??""} onChange={employerEin=>edit({employerEin})}/>
    <TextFact label="Employee SSN for the premium" value={value.employeeSsn??""} onChange={employeeSsn=>edit({employeeSsn})}/>
    <TextFact label="FLSA premium shown by the employer" value={value.qualifiedPremium??""} onChange={qualifiedPremium=>edit({qualifiedPremium})}/>
    <BooleanFact label="Did the employer separately identify the FLSA-required premium above your regular rate?" value={value.employerItemizedPremiumConfirmed} onChange={employerItemizedPremiumConfirmed=>edit({employerItemizedPremiumConfirmed})}/>
    <BooleanFact label="Are this W-2 and qualified overtime your only federal income and deduction sources, with the standard deduction, no credits and only W-2 withholding?" value={value.noOtherItemsExceptOvertimeConfirmed} onChange={noOtherItemsExceptOvertimeConfirmed=>edit({noOtherItemsExceptOvertimeConfirmed})}/>
  </fieldset>;
}
