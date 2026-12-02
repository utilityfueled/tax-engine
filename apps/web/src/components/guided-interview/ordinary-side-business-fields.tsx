import type {GuidedFederalOrdinaryPaperDraft} from "@/lib/guided-federal-ordinary-paper-sources";
import {BooleanFact,TextFact} from "./fact-fields";
type Proof=NonNullable<GuidedFederalOrdinaryPaperDraft["sideBusiness"]>;
export function OrdinarySideBusinessFields({value,onChange}:{value:Proof;onChange:(p:Proof)=>void}) {
  return <fieldset className="guided-fieldset"><legend>Business records for your federal return</legend>
    {([
      ["necReference","Reference for the original Form 1099-NEC"],["recipientSsn","Recipient SSN on Form 1099-NEC"],
      ["ledgerReference","Reference for your business cash ledger"],["suppliesReference","Reference for the business supplies receipt"],
      ["supplyDate","Date you paid for supplies"],["suppliesPaid","Amount paid for business supplies used this year"],
    ] as const).map(([key,label])=><TextFact key={key} label={label} type={key==="supplyDate"?"date":"text"} value={typeof value[key]==="string"?String(value[key]):""}
      onChange={v=>onChange({...value,[key]:v})}/>)}
    {([
      ["receiptsReconciled","Does all business income come from this one current, uncorrected 1099-NEC, with no direct sales indicator, parachute payments, tips, overtime or withholding?"],
      ["qualifiedDomesticBusiness","Did you materially participate in your own qualified U.S. graphic design business, separate from your employment, with no prior business losses?"],
      ["noTradeNameOrEin","Did you operate under your own name without a business EIN?"],
      ["businessAtHomeAddress","Was the business address the same as your home address?"],
      ["existingBusiness","Was the business already operating before this tax year?"],
      ["no1099Payments","Did you make no payments that required you to file any Forms 1099?"],
      ["otherItemsExcluded","Were the supplies on this receipt your only business costs, fully business use and paid and used this year? I have no inventory, home-office deduction, other income, adjustments, credits, taxes or payments beyond my W-2 and this business."],
    ] as const).map(([key,label])=><BooleanFact key={key} label={label} value={typeof value[key]==="boolean"?Boolean(value[key]):null}
      onChange={v=>onChange({...value,[key]:v})}/>)}
  </fieldset>;
}
