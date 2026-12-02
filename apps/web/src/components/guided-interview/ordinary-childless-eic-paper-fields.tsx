"use client";
import type { GuidedChildlessEicPaperDraft } from "@/lib/guided-childless-eic-paper";
import { BooleanFact, TextFact } from "./fact-fields";

const questions = [
  ["noInvestmentIncomeConfirmed","Were your taxable and tax-exempt interest, dividends, capital gains, rental and other investment income all zero?"],
  ["noForeignIncomeOrForm2555Confirmed","Do your records show no foreign earned income and no Form 2555 filing?"],
  ["ordinaryEligibleWagesOnlyConfirmed","Are all of your Box 1 wages eligible for EIC, with no prison wages, excluded Medicaid waiver payments, pension, deferred compensation or other special wages?"],
  ["noOtherItemsExceptEicConfirmed","Did you confirm you have no qualifying child, and that your only income, credit and payment are this W-2, the earned income credit and the W-2 withholding?"],
] as const;
const benefitQuestions = [
  ["originalReturnConfirmed","Are you preparing an original 2026 return?"],
  ["receiveBenefitConfirmed","Do you elect to receive the 2026 federal public benefit?"],
  ["usCitizenConfirmed","Do your records confirm that you are a U.S. citizen for Schedule 3-A?"],
] as const;

export function OrdinaryChildlessEicPaperFields({year,value={},onChange}:{year:number;value?:GuidedChildlessEicPaperDraft;onChange:(v:GuidedChildlessEicPaperDraft)=>void}) {
  return <fieldset className="guided-card"><legend>Earned income credit without qualifying children</legend>
    <p>In About You, complete the EIC claimant records and prior IRS disallowance history for your current preparation date. Then check the remaining income records here.</p>
    <TextFact label="Wage and investment records checked for EIC" value={value.incomeSourceReference ?? ""} onChange={incomeSourceReference=>onChange({...value,incomeSourceReference})} />
    {[...questions,...(year===2026?benefitQuestions:[])].map(([key,label])=><BooleanFact key={key} label={label} value={value[key]} onChange={answer=>onChange({...value,[key]:answer})} />)}
  </fieldset>;
}
