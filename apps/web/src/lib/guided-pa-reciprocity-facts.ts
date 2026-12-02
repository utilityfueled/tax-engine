import type { TaxYearInput } from "@/models/inputs";
import { PAReciprocitySourcesSchema, type PAReciprocitySources } from "@/models/pa-reciprocity";
import { PAResidencySourcesSchema, type PAResidencySources } from "@/models/pa-residency";
import { confirmGuidedPAResidencySources, buildGuidedPAResidencySources } from "./guided-pa-residency-facts";
import { ungroupGuidedSourceAmount } from "./guided-currency";
export function emptyGuidedPAReciprocitySources():PAReciprocitySources {
 return {sourceTaxYear:null,sourceReference:"",sourceFactsConfirmed:null,owner:{accountHolder:""},originals:[],segments:[]};
}
export function updateGuidedPAReciprocitySources(ordinary:PAResidencySources,proof:PAReciprocitySources,patch:Partial<PAReciprocitySources>){
 return {residencySources:{...ordinary,sourceFactsConfirmed:null},reciprocitySources:{...proof,...patch,sourceFactsConfirmed:null}};
}
type PayrollRow=PAResidencySources["wages"][number]["payroll"][number];
function ungroupedPayroll(row:PayrollRow|undefined):PayrollRow|undefined{
 return row&&{...structuredClone(row),grossCompensation:ungroupGuidedSourceAmount(row.grossCompensation),
  paServicesCompensation:ungroupGuidedSourceAmount(row.paServicesCompensation),outsidePAServicesCompensation:ungroupGuidedSourceAmount(row.outsidePAServicesCompensation)};
}
export function confirmGuidedPAReciprocitySources(input:TaxYearInput,rawOrdinary:unknown,rawProof:unknown){
 const ordinary=PAResidencySourcesSchema.parse(rawOrdinary),proof=PAReciprocitySourcesSchema.parse(rawProof);
 if(proof.owner.accountHolder!==ordinary.owner.accountHolder || proof.owner.accountHolder!=="primary") throw new Error("Actual matching reciprocal and residency owner required");
 const owner=input.taxpayer.primary,originalTaxpayer={firstName:owner.firstName,lastName:owner.lastName,ssn:owner.ssn};
 const reciprocitySources:PAReciprocitySources={...proof,sourceFactsConfirmed:true,owner:{...proof.owner,originalTaxpayer},
 // The currency field displays 1074.50 as 1,074.50 after blur; ungroup it as the residency panel does for payroll.
 originals:proof.originals.map(o=>({...o,actualPAWithheld:ungroupGuidedSourceAmount(o.actualPAWithheld),originalW2:o.originalIndex===null?undefined:structuredClone(input.w2s[o.originalIndex]),residentStateReturn:{...o.residentStateReturn,ownerOriginal:o.refundSupportFactsConfirmed===true?structuredClone(originalTaxpayer):o.residentStateReturn.ownerOriginal}})),
 // Each segment carries its payroll row with the ungrouped amounts the residency confirmation stores (35,000 -> 35000).
 segments:proof.segments.map(s=>({...s,actualPayroll:ungroupedPayroll(ordinary.wages.find(w=>w.originalIndex===s.originalIndex)?.payroll[s.payrollIndex??-1])}))};
 const current={...input,paReciprocitySources:reciprocitySources};
 const residencySources=confirmGuidedPAResidencySources(current,ordinary);
 return {residencySources,reciprocitySources};
}
export function buildGuidedPAReciprocitySources(input:TaxYearInput,ordinary:unknown,proof:unknown){
 const reciprocitySources=PAReciprocitySourcesSchema.parse(proof);
 const current={...input,paReciprocitySources:reciprocitySources};
 const residencySources=buildGuidedPAResidencySources(current,ordinary);
 return {residencySources,reciprocitySources};
}
