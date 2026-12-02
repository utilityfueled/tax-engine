import {confirmJointWagePaperDraft, prepareGuidedJointWageReturn} from "@/lib/guided-joint-wage-paper";
import {completeInterestSource} from "../guided-interview/complete-facts";
import {jointWageInterview} from "./ordinary-joint-wages";

type Options = {interest?:string; owner?:"primary"|"spouse"};
export function jointBankInterestInterview(year:2025|2026, {interest="1700.50", owner="spouse"}:Options = {}) {
  const {state, draft:wages} = jointWageInterview(year);
  state.segmentation.incomeTypes.push("investments");
  state.sectionData.review = {qof2026Disclosure:false,scheduleBPartThreeByYear:{[year]:{hasForeignAccounts:false,hasForeignTrust:false}}};
  state.sectionData["income-investments"] = {interestEntries:[{...completeInterestSource,sourceTaxYear:String(year),
    accountHolder:owner,payer:"Domestic Savings Bank",payerTin:"34-5678901",accountReference:"Savings 9876",interestIncome:interest}],
    dividendEntries:[],brokerageEntries:[]};
  const draft = {...wages, jointWages:{...wages.jointWages,onlyWagesConfirmed:null,bankStatementReference:"Original household savings Form 1099-INT",
    bankRecipientName:owner==="spouse"?"Casey River":"Jordan Example",bankRecipientLastFour:owner==="spouse"?"7888":"3333",jointWagesAndInterestOnlyConfirmed:true,noOtherScheduleBTriggersConfirmed:true}};
  return {state,draft};
}

export function ordinaryJointBankInterest(year:2025|2026, options:Options={}) {
  const {state,draft}=jointBankInterestInterview(year,options);
  state.federalOrdinaryPaperDraft=confirmJointWagePaperDraft(state,draft);
  const candidate=prepareGuidedJointWageReturn(state);
  if (!candidate) throw new Error("Missing verified household bank and wage sources");
  return candidate;
}
