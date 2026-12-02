import type {TaxYearInput} from '@/models/inputs';
import {PAOrdinaryReturnFactsSchema,type PAOrdinaryReturnFacts} from '@/models/pa-ordinary-return-facts';
import {calculatePAOrdinaryReturnFacts,snapshotPAOrdinaryReturnOriginals} from '@/engine/state/pa-ordinary-return-facts';
import {combineGivenNameWithMiddleInitial,hasTaxId} from './guided-taxpayer-identity';
import type {PersonalInfoData} from './guided-interview-flow';

export type GuidedPAPrimaryName = Pick<PersonalInfoData,'firstName'|'middleName'|'lastName'|'ssn'>;

function guidedPaperName(input:TaxYearInput,facts:PAOrdinaryReturnFacts,personal:GuidedPAPrimaryName):NonNullable<PAOrdinaryReturnFacts['paperName']>{
 const owner=input.taxpayer.primary;
 const firstName=personal.firstName.trim(),lastName=personal.lastName.trim();
 const combined=combineGivenNameWithMiddleInitial(firstName,personal.middleName);
 if(facts.owner.accountHolder!=='primary'||!firstName||!lastName||!hasTaxId(personal.ssn)
  ||combined!==owner.firstName||lastName!==owner.lastName.trim()||personal.ssn.replaceAll('-','')!==owner.ssn.replaceAll('-','')){
  throw new Error('Confirm the current primary legal name and SSN from About You with the Pennsylvania records.');
 }
 return {sourceTaxYear:input.taxpayer.taxYear,sourceReference:facts.sourceReference,sourceFactsConfirmed:true,firstName,
  middleInitial:combined.slice(firstName.length).trim(),lastName,ssn:owner.ssn};
}
/** Empty private draft: no source amount, year, date or answer is inferred. */
export function emptyGuidedPAOrdinaryReturnFacts():PAOrdinaryReturnFacts{
 const category=()=>({status:'' as const,sourceReference:'',entries:[]});
 const categories={'2':category(),'3':category(),'4':category(),'5':category(),'7':category(),'8':category(),'9':category(),'10':category()};
 return {sourceTaxYear:null,sourceReference:'',sourceFactsConfirmed:null,owner:{accountHolder:''},filing:{choice:'',maritalStatus:'',aliveEntireYear:null,finalReturnReason:'',noPATaxableIncomeNextYearConfirmed:null,claimedAsDependentOnAnotherReturn:null,dependentChildren:[],otherFederalDependents:[],sourceReference:'',factsConfirmed:null},payments:{allPaymentsIncludedConfirmed:null,rows:[],priorReturn:{status:'',sourceReference:''},priorCredit:{status:'',sourceReference:''}},timing:{kind:'',date:'',asOfDate:'',filingExtension:'',paymentExtension:'',returnKind:'',remainingTaxPayment:{status:'',sourceReference:''}},useTax:{status:'',sourceReference:''},sp:{categories,allWorldwideSourcesCompleteConfirmed:null},disposition:{kind:'',sourceReference:'',refundRequested:'',nextYearCreditRequested:'',donations:[]}};
}
export function updateGuidedPAOrdinaryReturnFacts(data:PAOrdinaryReturnFacts,patch:Partial<PAOrdinaryReturnFacts>):PAOrdinaryReturnFacts{return {...data,...patch,sourceFactsConfirmed:null};}
/** Only this explicit confirmation action replaces privately retained originals. */
export function confirmGuidedPAOrdinaryReturnFacts(input:TaxYearInput,draft:unknown,personal?:GuidedPAPrimaryName):PAOrdinaryReturnFacts{
 const data=PAOrdinaryReturnFactsSchema.parse(draft);const t=data.owner.accountHolder==='primary'?input.taxpayer.primary:data.owner.accountHolder==='spouse'?input.taxpayer.spouse:undefined;if(!t)throw new Error('Select actual return owner before confirming PA records');
 const candidate:PAOrdinaryReturnFacts={...data,sourceFactsConfirmed:true,owner:{accountHolder:data.owner.accountHolder,originalTaxpayer:{firstName:t.firstName,lastName:t.lastName,ssn:t.ssn}},originalFederalSources:snapshotPAOrdinaryReturnOriginals(input),filing:{...data.filing,dependentChildren:data.filing.dependentChildren.map(child=>({...child,originalFederalDependent:child.originalIndex===null?undefined:structuredClone(input.taxpayer.dependents[child.originalIndex])})),...(data.filing.otherFederalDependents===undefined?{}:{otherFederalDependents:data.filing.otherFederalDependents.map(other=>({...other,originalFederalDependent:other.originalIndex===null?undefined:structuredClone(input.taxpayer.dependents[other.originalIndex])}))})}};
 if(personal&&data.owner.accountHolder==='primary')candidate.paperName=guidedPaperName(input,data,personal);
 calculatePAOrdinaryReturnFacts(input,candidate);return candidate;
}
/** Fresh replay on reads validates source identity; it never refreshes stale originals. */
export function buildGuidedPAOrdinaryReturnFacts(input:TaxYearInput,draft:unknown):PAOrdinaryReturnFacts{const data=PAOrdinaryReturnFactsSchema.parse(draft);calculatePAOrdinaryReturnFacts(input,data);return data;}

export function assertGuidedPAPaperName(input:TaxYearInput,facts:PAOrdinaryReturnFacts,personal?:GuidedPAPrimaryName):void{
 const saved=facts.paperName;
 if(!saved)return;
 const current=personal?guidedPaperName(input,facts,personal):undefined;
 if(!current||saved.sourceTaxYear!==current.sourceTaxYear||saved.sourceReference!==current.sourceReference||saved.sourceFactsConfirmed!==true
  ||saved.firstName!==current.firstName||saved.middleInitial!==current.middleInitial||saved.lastName!==current.lastName||saved.ssn!==current.ssn){
  throw new Error('The confirmed Pennsylvania paper name differs from About You. Confirm the actual Pennsylvania records again.');
 }
}
