import {calculatePA2026OrdinaryDependencies,type PA2026OrdinaryDependencyProof} from './pa-2026-ordinary-dependencies.js';
import {paNonresidentThirdStateWagesOnly,paOtherStateAccountsOutsideResidencyOnly,type PAOtherStateAccountOutsideResidency} from './pa-outside-residency-accounts.js';
export {paOtherStateAccountsOutsideResidencyOnly,type PAOtherStateAccountOutsideResidency};
import {qualifyPA2026GovernmentUnemployment,readPA2026GovernmentUnemployment,type PA2026GovernmentUnemploymentContext} from './pa-2026-unemployment-source.js';
import {calculatePAOrdinaryCareSources} from './pa-ordinary-care-sources.js';
import type {ScheduleDCResult} from './pa-schedule-dc.js';
import {calculatePAOIDPendingOHAccount,type PAOIDPendingOHAccountResult} from './pa-oid-pending-oh-account.js';
import {calculatePARoyaltyTaxRefundSources} from './pa-royalty-tax-refund-sources.js';
import type {PAScheduleEResult} from './pa-schedule-e.js';
/** Pure review-only source composition. Spec: state/pa-ordinary-return.yaml. */
import Decimal from 'decimal.js';
import { isPAVoluntaryReciprocalRefund } from './pa-reciprocity.js';
import {calculatePABusinessPendingAccountSources,type PABusinessPendingAccountResult} from './pa-business-pending-account.js';
import {calculatePAInvestmentWithholdingAccount} from './pa-investment-withholding-account.js';
import type { PAOrdinaryEmployeeSourcesResult } from "./pa-ordinary-employee-sources.js";
import {calculatePAResidentCreditSources,type PAResidentCreditSourcesResult} from './pa-resident-credit-sources.js';
import {calculatePADigitalTaxRefundSources} from './pa-digital-tax-refund-sources.js';
import {calculatePAReciprocalOhioRefundSources,type PAReciprocalOhioRefundResult} from './pa-reciprocal-ohio-refund-sources.js';
import {isPAOtherStateJurisdiction,PAOrdinaryReturnCompletionSourcesSchema,type PAOrdinaryReturnCompletionSources} from '@/models/pa-ordinary-return-completion.js';
export type {PAOrdinaryReturnCompletionSources} from '@/models/pa-ordinary-return-completion.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {calculateW2StateLocalSources} from '@/engine/forms/w2-state-local.js';
import {mapPAOrdinaryLocalW2Boundary,type PAOrdinaryReportedLocalW2Row} from './pa-ordinary-local-w2-boundary.js';
import type {TaxYearInput} from '@/models/inputs.js';
import {PAResidencySourcesSchema} from '@/models/pa-residency.js';
import type {CalculatedLine} from '@/models/outputs.js';
import {calculateFederalTax} from '@/engine/federal.js';
import {AuditTrail} from '@/utils/audit.js';
import {currentLocalCivilDate} from '@/utils/civil-date.js';
import {roundDollar} from '@/utils/decimal.js';
import {ordinarySourcePrecision,publicOrdinaryMoney} from './pa-ordinary-source-precision.js';
import {calculatePAOrdinaryReturnFacts,reconcilePAOrdinaryReturnDisposition,snapshotPAOrdinaryReturnOriginals,type PAOrdinaryReturnProjection} from './pa-ordinary-return-facts.js';
import {calculatePAResidencySources,validatePAOutboundNonresidentJurisdictions,type PAResidencySourcesResult} from './pa-residency-sources.js';
import type {PAScheduleAResult} from './pa-schedule-a.js';
import type {PAScheduleBResult} from './pa-schedule-b.js';
import type {PAScheduleCResult} from './pa-schedule-c.js';
import type {PAScheduleDResult} from './pa-schedule-d.js';
import {calculatePA40,type PA40Input,type PA40Result} from './pa-40.js';
import {calculateScheduleSP,type ScheduleSPResult} from './pa-schedule-sp.js';
import {calculateREV1630,type REV1630Result} from './pa-rev-1630.js';
import {calculatePAWorkingPennsylvaniansTaxCredit,type PAWorkingPennsylvaniansTaxCreditResult} from './pa-working-pennsylvanians-tax-credit.js';

export interface PAOrdinaryReturnResult {
 taxYear:number;sourceCommitment:string;methodVersion:'pa-ordinary-return-v1';residencyStatus:PAResidencySourcesResult['residencyStatus'];filingChoice:'S'|'F';
 schoolDistrictCode:string;dependentChildren:number;timingStatus:'filed'|'expected';
 employeeSources?:PAOrdinaryEmployeeSourcesResult;
 residentCreditSources?:PAResidentCreditSourcesResult;
 reciprocalOhioRefund?:PAReciprocalOhioRefundResult;
 /** Part-year other-state accounts for wages wholly outside the PA residency period; never PA withholding or credit. */
 otherStateAccountsOutsideResidency?:PAOtherStateAccountOutsideResidency[];
 pendingBusinessAccounts?:PABusinessPendingAccountResult[];
 pendingOIDOHAccount?:PAOIDPendingOHAccountResult;
 scheduleDC?:ScheduleDCResult;pa40:PA40Result;scheduleA:PAScheduleAResult;scheduleB:PAScheduleBResult;scheduleC?:PAScheduleCResult;scheduleD?:PAScheduleDResult;scheduleE?:PAScheduleEResult;scheduleSP:ScheduleSPResult;rev1630:REV1630Result;workingCredit:PAWorkingPennsylvaniansTaxCreditResult;
 wptcProcessing:{stage:'department-processing-reference';credit:Decimal;creditAppliedToTaxDue:Decimal;remainingTaxDueBeforePenalties:Decimal;additionalOverpaymentBeforePenalties:Decimal};
 refundDisposition:{refund:Decimal;nextYearCredit:Decimal;donations:Array<{code:string;amount:Decimal}>};
 voluntaryReciprocalRefund?:true;
 penaltyCode:'E'|'L'|'B'|null;localBoundary:{status:'separate_return_required';jurisdictions:Array<{name:string;sourceReference:string;returnRequired:boolean}>;reportedW2LocalRows?:PAOrdinaryReportedLocalW2Row[]};
 readiness:{formStatus:'actual_2025_review_only'|'draft_2026_review_only';filingEligible:false;blockers:string[]};lines:CalculatedLine[];
}
const CreditMoney=Decimal.clone({precision:100,rounding:Decimal.ROUND_HALF_UP});
const fail=(detail:string):never=>{throw new Error('PA ordinary return composition sources: '+detail);};
function ref(value:string):void{if(!value.trim())fail('complete actual source reference is missing');}
function money(value:unknown):Decimal{if(typeof value!=='string'||!/^\d+(\.\d+)?$/.test(value))return fail('actual nonnegative source amount is unknown');const n=new Decimal(value);if(!n.isFinite())return fail('actual source amount is nonfinite');return n;}
function stable(value:unknown):string{if(Array.isArray(value))return '['+value.map(stable).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';return JSON.stringify(value)??'null';}
const ssn=(value:string)=>value.replace(/\D/g,'');
const name=(value:string)=>value.trim().replace(/\s+/g,' ').toUpperCase();
function completeCreditSources(input:TaxYearInput,sources:PAOrdinaryReturnCompletionSources,asOf:string,ordinaryRaw:unknown,unemployment?:PA2026GovernmentUnemploymentContext):{residentCredit:PAResidentCreditSourcesResult|undefined;reciprocalOhio:PAReciprocalOhioRefundResult|undefined;localBoundary:PAOrdinaryReturnResult['localBoundary'];nonresidentHomePayments?:Decimal;partYearHomePayments?:Decimal;outsideResidencyAccounts:PAOtherStateAccountOutsideResidency[]}{
 const t=input.taxpayer.primary,y=input.taxpayer.taxYear;
 if(sources.sourceTaxYear!==y||sources.sourceFactsConfirmed!==true||stable(sources.owner)!==stable({firstName:t.firstName,lastName:t.lastName,ssn:t.ssn}))fail('confirm complete actual owner/year sources');ref(sources.sourceReference);
 if(stable(sources.originalFederalSources)!==stable(snapshotPAOrdinaryReturnOriginals(input)))fail('completion original snapshot is stale; reconfirm actual original sources');
 const residency=PAResidencySourcesSchema.parse((input as TaxYearInput&{paResidencySources?:unknown}).paResidencySources);
 const settledInvestmentAccounts=calculatePAInvestmentWithholdingAccount(input,residency.brokerageSources?.settledNYAccounts??[],asOf);
 const pendingBusinessAccounts=(residency.businesses??[]).flatMap(b=>b.pendingNYAccountSources===undefined?[]:[calculatePABusinessPendingAccountSources(input,b.pendingNYAccountSources,asOf)]);
 const pendingNY=pendingBusinessAccounts[0];
 const other=sources.otherStateTaxes;ref(other.sourceReference);
 // Schedule G-L allows the line 22 credit only to PA residents and part-year residents.
 // A full-year nonresident's actual home-state account is complete history, never a PA credit.
 const domicileStates=new Set(residency.residency.domicilePeriods.map(period=>period.state));
 // Existing credit, refund and pending-account packets keep their own source methods.
 const nonresidentHome=other.status==='actual_payments'&&residency.residency.status==='nonresident'&&domicileStates.size>0&&!domicileStates.has('PA')
  &&other.residentCreditSources===undefined&&other.refundedDigitalSources===undefined&&other.refundedRoyaltySources===undefined&&other.pendingOIDOHSources===undefined&&!pendingNY&&settledInvestmentAccounts.length===0;
 // Spec: state/pa-oh-reciprocal-pairs.yaml mover-2025-work-moves-to-pa. A part-year resident whose other domicile is Ohio, when every
 // PA-period payroll row is PA-service pay: Ohio sources a nonresident's pay by work location (IT NRC line 1), so Ohio taxed no
 // PA-taxed income and line 22 stays zero. Other states (for example New York's convenience rule) stay held.
 const paPeriods=residency.residency.domicilePeriods.filter(period=>period.state==='PA');
 const inPAPeriod=(from:string,through:string)=>paPeriods.some(period=>from<=period.through&&through>=period.from);
 const partYearHome=other.status==='actual_payments'&&residency.residency.status==='part_year'&&paPeriods.length>0&&!(residency.businesses?.length)
  &&residency.residency.domicilePeriods.every(period=>period.state==='PA'||period.state==='OH')
  &&other.residentCreditSources===undefined&&other.reciprocalOhioRefundSources===undefined&&other.refundedDigitalSources===undefined&&other.refundedRoyaltySources===undefined&&other.pendingOIDOHSources===undefined&&!pendingNY&&settledInvestmentAccounts.length===0
  &&residency.wages.every(w=>w.payroll.every(p=>!inPAPeriod(p.serviceFrom,p.serviceThrough)||money(p.outsidePAServicesCompensation).isZero()));
 const homeStates=new Set([...domicileStates].filter(state=>state!=='PA'));
 const homeWithholding=new Map<string,Decimal>();let nonresidentHomePayments:Decimal|undefined;
 // Spec: state/pa-ordinary-return.yaml (part-year-outside-period-account). G-L (03-24) p.3 credits only tax on income
 // "also subject to PA personal income tax"; a part-year account for wages earned and paid wholly while domiciled in that
 // state is carried separately, never as PA withholding or credit.
 const partYearOutside=other.status==='actual_payments'&&residency.residency.status==='part_year'
  &&other.residentCreditSources===undefined&&other.refundedDigitalSources===undefined&&other.refundedRoyaltySources===undefined&&other.pendingOIDOHSources===undefined&&!pendingNY&&settledInvestmentAccounts.length===0&&other.reciprocalOhioRefundSources===undefined
  &&paOtherStateAccountsOutsideResidencyOnly(input,other.jurisdictions);
 const outsideResidencyAccounts:PAOtherStateAccountOutsideResidency[]=[];
 // Spec: state/pa-oh-reciprocal-pairs.yaml#part-year-precedence. When both apply, the PA lane's outside-period account
 // (W-2s with only that state's row, earned and paid in its period) is used; the prior-home method covers the rest.
 const priorHome=partYearHome&&!partYearOutside;
 validatePAOutboundNonresidentJurisdictions(input,other.jurisdictions);
 // Spec: state/pa-reciprocal-ohio-refund.yaml. Ohio refunds this withholding; never PA cash or credit.
 const reciprocalOhio=other.reciprocalOhioRefundSources===undefined?undefined:calculatePAReciprocalOhioRefundSources(input,other.reciprocalOhioRefundSources,asOf);
 const pendingOH=other.pendingOIDOHSources===undefined?undefined:calculatePAOIDPendingOHAccount(input,other.pendingOIDOHSources,asOf);
 if(pendingOH&&(pendingNY||reciprocalOhio!==undefined||other.residentCreditSources!==undefined||other.refundedDigitalSources!==undefined||other.refundedRoyaltySources!==undefined||settledInvestmentAccounts.length>0))fail('mixed pending Ohio OID and other payment methods require their actual successor');
 if(pendingOH&&other.status!=='actual_payments')fail('actual pending Ohio OID remittance requires complete actual-payments history');
 if(pendingNY&&(reciprocalOhio!==undefined||other.residentCreditSources!==undefined||other.refundedDigitalSources!==undefined||other.refundedRoyaltySources!==undefined||settledInvestmentAccounts.length>0))fail('mixed pending business and other payment methods require their actual successor');
 if(pendingNY&&other.status!=='actual_payments')fail('actual pending business remittance requires complete actual-payments history');
 if(other.allJurisdictionsAndPaymentsReviewedConfirmed!==true||other.status==='unknown')fail('actual complete other-state credit eligibility/payment history is unknown');
 if(other.status==='none_paid'&&(reciprocalOhio!==undefined||other.residentCreditSources!==undefined||other.refundedDigitalSources!==undefined||other.refundedRoyaltySources!==undefined||settledInvestmentAccounts.length>0))fail('a no-paid history cannot suppress supplied actual payment or settled investment originals');
 if([reciprocalOhio,other.residentCreditSources,other.refundedDigitalSources,other.refundedRoyaltySources,...(settledInvestmentAccounts.length?[settledInvestmentAccounts]:[])].filter(value=>value!==undefined).length>1)fail('mixed resident-credit and actual refund packets or settled investment payment methods require their actual source successor');
 const refundedRoyalty=other.refundedRoyaltySources===undefined?undefined:calculatePARoyaltyTaxRefundSources(input,ordinaryRaw,other.refundedRoyaltySources);
 const refundedDigital=other.refundedDigitalSources===undefined?undefined:calculatePADigitalTaxRefundSources(input,ordinaryRaw,other.refundedDigitalSources);
 if(other.status==='actual_payments'&&!reciprocalOhio&&!nonresidentHome&&!partYearHome&&!partYearOutside&&!other.residentCreditSources&&!refundedDigital&&!refundedRoyalty&&!settledInvestmentAccounts.length&&!pendingNY&&!pendingOH)fail('actual paid history requires complete original resident-credit or actual full-refund sources');
 const residentCredit=other.status==='actual_payments'&&other.residentCreditSources!==undefined?calculatePAResidentCreditSources(input,ordinaryRaw,other.residentCreditSources):undefined;
 if(residentCredit&&!residentCredit.perState.length)fail('empty actual credit claims cannot establish positive complete other-state payment history');
 const states=new Set<string>();
 for(const row of other.jurisdictions){
  ref(row.sourceReference);
  if(y===2026&&!isPAOtherStateJurisdiction(row.state))fail('actual other-state jurisdiction is unknown or unsupported');
  if(!/^[A-Z]{2}$/.test(row.state)||row.state==='PA'||states.has(row.state)||row.sourceTaxYear!==y||ssn(row.accountSsn)!==ssn(t.ssn)||name(row.accountName)!==name(t.firstName+' '+t.lastName)||row.completeThroughDate!==asOf)fail('other-state credit original owner/year/history is incomplete');states.add(row.state);const actual=residentCredit?.perState.find(claim=>claim.state===row.state);
  if(actual){
   const original=other.residentCreditSources?.claims.find(claim=>claim.state===row.state);if(!original)return fail('actual claimed state originals are missing');
   const withheld=original.payments.filter(payment=>payment.kind==='withholding').reduce((total,payment)=>total.plus(payment.amountAppliedToTax),new CreditMoney(0));
   if(!money(row.taxPaid).eq(actual.actualNetPayments)||!money(row.incomeTaxWithheld).eq(withheld))fail('complete other-state history does not reconcile actual net payments and withholding originals');
  }else if(reciprocalOhio&&row.state==='OH'){
   if(!money(row.taxPaid).eq(reciprocalOhio.ohioTax)||!money(row.incomeTaxWithheld).eq(reciprocalOhio.ohioWithholding))fail('Ohio history must record the exact reciprocal withholding and zero Ohio tax (for a mover, the Ohio tax kept after the part-year refund)');
  }else if(pendingOH&&row.state==='OH'){
   if(!money(row.taxPaid).eq(pendingOH.actualNetRemittances)||!money(row.incomeTaxWithheld).eq(pendingOH.actualWithholding)||!pendingOH.paCredit.isZero())fail('actual pending Ohio OID cash history must reconcile exact net remittances and gross withholding');
  }else if(pendingNY&&row.state==='NY'){
   if(!money(row.taxPaid).eq(pendingNY.actualNetRemittances)||!money(row.incomeTaxWithheld).eq(pendingNY.actualWithholding)||!pendingNY.paCredit.isZero())fail('actual pending NY business cash history must reconcile net remittances and gross withholding separately');
  }else if(refundedDigital&&row.state==='VA'){
   if(!money(row.taxPaid).eq(refundedDigital.actualNetTaxPaid)||!money(row.incomeTaxWithheld).eq(refundedDigital.actualVAWithholding))fail('complete VA history must reconcile exact original withholding and actually received full refund separately');
  }else if(refundedRoyalty&&row.state==='MI'){
   if(!money(row.taxPaid).eq(refundedRoyalty.actualNetTaxPaid)||!money(row.incomeTaxWithheld).eq(refundedRoyalty.actualMIWithholding))fail('complete MI history must reconcile exact original withholding and actually received full refund separately');
  }else{const settled=settledInvestmentAccounts.find(account=>account.state===row.state);if(settled){if(!money(row.taxPaid).eq(settled.netTaxPayments)||!money(row.incomeTaxWithheld).eq(settled.grossWithholding))fail('actual settled investment account does not reconcile complete jurisdiction history');}else if((nonresidentHome||priorHome)&&homeStates.has(row.state)){nonresidentHomePayments=(nonresidentHomePayments??new CreditMoney(0)).plus(money(row.taxPaid));homeWithholding.set(row.state,money(row.incomeTaxWithheld));}else if(nonresidentHome&&(money(row.taxPaid).gt(0)||money(row.incomeTaxWithheld).gt(0))&&paNonresidentThirdStateWagesOnly(input,row.state)){outsideResidencyAccounts.push({state:row.state,taxPaid:money(row.taxPaid),withheld:money(row.incomeTaxWithheld)});homeWithholding.set(row.state,money(row.incomeTaxWithheld));}else if(partYearOutside&&(money(row.taxPaid).gt(0)||money(row.incomeTaxWithheld).gt(0))){outsideResidencyAccounts.push({state:row.state,taxPaid:money(row.taxPaid),withheld:money(row.incomeTaxWithheld)});homeWithholding.set(row.state,money(row.incomeTaxWithheld));}else if(!money(row.taxPaid).isZero()||!money(row.incomeTaxWithheld).isZero())fail(nonresidentHome?'a full-year nonresident payment history outside the domicile state requires its separate source method':'positive other-state history requires a matching source-qualified original return');}
 }
 if((nonresidentHome||priorHome)&&!(nonresidentHomePayments?.gt(0)||[...homeWithholding.values()].some(value=>value.gt(0))))fail('an actual paid home-state history requires a positive actual payment; use the no-paid history otherwise');
 if(residentCredit?.perState.some(claim=>!states.has(claim.state)))fail('each actual claimed jurisdiction requires matching complete payment history');
 if(refundedRoyalty&&!states.has('MI'))fail('actual MI refunded royalty originals require complete matching jurisdiction history');
 if(refundedDigital&&!states.has('VA'))fail('actual VA refunded digital originals require complete matching jurisdiction history');
 if(reciprocalOhio&&!states.has('OH'))fail('actual reciprocal Ohio refund requires complete matching Ohio history');
 if(pendingOH&&!states.has('OH'))fail('actual pending Ohio OID requires complete matching jurisdiction history');
 if(pendingNY&&!states.has('NY'))fail('actual pending NY business requires complete matching jurisdiction history');
 if(settledInvestmentAccounts.some(account=>!states.has(account.state)))fail('actual settled investment account requires matching complete jurisdiction history');
 const actualW2Rows=input.w2s.map((w,index)=>w.stateLocalSources===undefined?undefined:calculateW2StateLocalSources(input,index,w.stateLocalSources));
 const actualW2States=input.w2s.flatMap((w,index)=>actualW2Rows[index]?.stateRows.map(row=>row.state)??[w.state]);
 const actualOutsideStates=new Set([...residency.residency.domicilePeriods.map(p=>p.state),...actualW2States,...input.form1099Int.map(b=>b.state),...input.form1099Div.map(b=>b.state),...input.form1099B.map(b=>b.state),...input.form1099Nec.map(b=>b.state),...(residency.businesses??[]).flatMap(b=>b.allocation.locations.map(location=>location.state)),...input.form1099OID.flatMap(b=>(b.stateWithholding??[]).map(row=>row.state)),...input.form1099Misc.map(b=>b.state)].filter((state):state is string=>typeof state==='string'&&state!==''&&state!=='PA'));
 const outsideWork=residency.wages.some(w=>w.payroll.some(p=>money(p.outsidePAServicesCompensation).gt(0)));
 if((outsideWork&&!states.size)||[...actualOutsideStates].some(state=>!states.has(state)))fail('actual outside-state jurisdiction payment history is missing or incomplete');
 // A supplied no-paid history cannot suppress actual retained withholding.
 for(const [index,w] of input.w2s.entries()){
  const actualRows=actualW2Rows[index];
  if(actualRows!==undefined){
   if(actualRows.stateRows.some(row=>row.state!=='PA'&&row.withheld.gt(0)&&!residentCredit?.perState.some(claim=>claim.state===row.state)&&!(row.state==='OH'&&reciprocalOhio?.coveredOriginalIndices.includes(index))&&!homeWithholding.has(row.state)))fail('actual positive other-state withholding requires its source-qualified credit/refund successor');
  }else if(w.state&&w.state!=='PA'&&money(w.stateTaxWithheld).gt(0)&&!residentCredit?.perState.some(claim=>claim.state===w.state)&&!homeWithholding.has(w.state))fail('actual other-state withholding requires its source-qualified credit successor');
 }
 for(const [state,reported] of homeWithholding){
  if(partYearHome){
   const homePay=residency.wages.flatMap(w=>w.payroll).filter(p=>!inPAPeriod(p.serviceFrom,p.serviceThrough)).reduce((total,p)=>total.plus(money(p.grossCompensation)),new CreditMoney(0));
   const rowWages=input.w2s.reduce((total,w,index)=>{const rows=actualW2Rows[index];return rows!==undefined?rows.stateRows.filter(row=>row.state===state).reduce((sum,row)=>sum.plus(row.wages),total):w.state===state?total.plus(money(w.stateWages)):total;},new CreditMoney(0));
   if(rowWages.gt(homePay))fail(`a part-year prior-home W-2 row may cover only pay for the non-PA domicile period; ${state==='OH'?'Ohio':state} withholding on PA-period pay needs the reciprocal refund method`);
  }
  const w2Withheld=input.w2s.reduce((total,w,index)=>{const rows=actualW2Rows[index];return rows!==undefined?rows.stateRows.filter(row=>row.state===state).reduce((sum,row)=>sum.plus(row.withheld),total):w.state===state?total.plus(money(w.stateTaxWithheld)):total;},new CreditMoney(0));
  if(!w2Withheld.eq(reported))fail('home-state W-2 withholding must equal the actual home-state account withholding exactly');
 }
 for(const b of input.form1099Int)if(b.state&&b.state!=='PA'&&money(b.stateWithheld).gt(0))fail('actual other-state bank withholding requires its credit successor');
 for(const b of input.form1099Div)if(b.state&&b.state!=='PA'&&money(b.stateWithheld).gt(0))fail('actual other-state dividend withholding requires its credit/refund successor');
 for(const b of input.form1099B)if(b.state&&b.state!=='PA'&&money(b.stateWithheld).gt(0)&&!settledInvestmentAccounts.some(account=>account.state===b.state))fail('actual other-state brokerage withholding requires its source-qualified settled-account successor');
 for(const b of input.form1099OID)for(const row of b.stateWithholding??[])if(row.state!=='PA'&&money(row.stateWithheld).gt(0)&&!(row.state==='OH'&&pendingOH))fail('actual other-state OID withholding requires its credit/refund successor');
 for(const[index,b]of input.form1099Misc.entries())if(b.state&&b.state!=='PA'&&money(b.stateWithheld).gt(0)&&!(b.state==='MI'&&refundedRoyalty?.coveredOriginalIndices.includes(index)))fail('actual other-state MISC withholding requires its credit/refund successor');
 for(const row of calculatePAResidencySources(input,(input as TaxYearInput&{paResidencySources?:unknown}).paResidencySources,unemployment).digitalSources?.stateWithholding??[])if(row.state!=='PA'&&row.amount.gt(0)&&!(row.state==='VA'&&refundedDigital))fail('actual other-state digital withholding requires its credit/refund successor');
 const oc=sources.restrictedCredits;ref(oc.sourceReference);if(oc.status!=='none_available'||oc.allAwardsTransfersCarryforwardsReviewedConfirmed!==true||oc.originalAwards.length||oc.originalTransfers.length||oc.originalCarryforwards.length)fail('restricted credit awards/transfers/carryforwards are unknown or need their actual successor');
 // Actual care/benefit originals are replayed against the fresh federal result below.
 const nrk = sources.nrk1;
 ref(nrk.sourceReference);
 const expectedNrkStatus = residency.nrk1Source ? 'actual_statements' : 'none_received';
 if (nrk.status !== expectedNrkStatus || nrk.allReceivedStatementsReviewedConfirmed !== true || nrk.originalStatements.length) {
  fail('actual NRK-1 statement inventory must match the supported original and contain no additional statements');
 }
 const local = sources.local;
 ref(local.sourceReference);
 if (local.status !== 'separate_return_required' || local.allResidentAndWorkJurisdictionsReviewedConfirmed !== true
   || !local.jurisdictions.some(row => row.returnRequired === true)) fail('actual complete local sources must identify a separate return');
 const localNames = new Set<string>();
 const jurisdictions = local.jurisdictions.map(row => {
  ref(row.name);
  ref(row.sourceReference);
  const key = name(row.name);
  const {returnRequired} = row;
  if (returnRequired === null || localNames.has(key)) return fail('actual local jurisdiction obligation is unknown or duplicate');
  localNames.add(key);
  return {...row, returnRequired};
 });
 const reportedW2LocalRows = mapPAOrdinaryLocalW2Boundary(input, actualW2Rows, jurisdictions);
 const localBoundary: PAOrdinaryReturnResult['localBoundary'] = {
  status: 'separate_return_required', jurisdictions,
  ...(reportedW2LocalRows.length ? {reportedW2LocalRows} : {}),
 };
 const relief=sources.lateFilingRelief;ref(relief.sourceReference);if(relief.status!=='no_actual_relief_records'||relief.allActualReliefSourcesReviewedConfirmed!==true||relief.originalAgencyRelief.length)fail('actual late-filing relief records require their separate source method'); return {residentCredit,reciprocalOhio,localBoundary,outsideResidencyAccounts,...(nonresidentHomePayments?(priorHome?{partYearHomePayments:nonresidentHomePayments}:{nonresidentHomePayments}):{})};
}
export interface PA2026OrdinaryDraftResult {
 kind:'pa-2026-ordinary-source-draft';taxYear:2026;pa:PAOrdinaryReturnResult;
 dependencyProof:PA2026OrdinaryDependencyProof;
 actualBalancePayment?:{actualBalancePaymentApplied:Decimal;outstandingTaxBalance:Decimal};
 readiness:{filingEligible:false;fullFederalCalculated:false;blockers:string[]};
}
/** Existing ordinary entrypoint retains its complete federal dependency and gates. */
export function calculatePAOrdinaryReturn(input:TaxYearInput,ordinaryRaw:unknown,completionRaw:unknown):PAOrdinaryReturnResult{
 return composePAOrdinaryReturn(input,ordinaryRaw,completionRaw,false).result;
}
/** State-only source draft; does not admit a full federal result, prepared PDF or filing. */
export function calculatePA2026OrdinaryDraft(input:TaxYearInput,ordinaryRaw:unknown,completionRaw:unknown):PA2026OrdinaryDraftResult{
 return composePA2026Draft(input,ordinaryRaw,completionRaw);
}
/** Private state-only draft for a separately proven ordinary government unemployment original. */
export function calculatePA2026OrdinaryUnemploymentDraft(input:TaxYearInput,ordinaryRaw:unknown,completionRaw:unknown,originalProof:unknown):PA2026OrdinaryDraftResult{
 return composePA2026Draft(input,ordinaryRaw,completionRaw,qualifyPA2026GovernmentUnemployment(input,originalProof));
}
function composePA2026Draft(input:TaxYearInput,ordinaryRaw:unknown,completionRaw:unknown,unemployment?:PA2026GovernmentUnemploymentContext):PA2026OrdinaryDraftResult{
 if(input.taxpayer.taxYear!==2026)return fail('the state-only draft requires actual2026 originals');
 const composed=composePAOrdinaryReturn(input,ordinaryRaw,completionRaw,true,unemployment);
 if(!composed.dependencyProof)return fail('state-only dependency proof is unavailable');
 return {kind:'pa-2026-ordinary-source-draft',taxYear:2026,pa:composed.result,dependencyProof:composed.dependencyProof,
  ...(composed.actualBalancePayment ? {actualBalancePayment:composed.actualBalancePayment} : {}),
  readiness:{filingEligible:false,fullFederalCalculated:false,blockers:['state-only-source-draft','full-federal-calculation-unavailable','final-2026-forms-unqualified','review-only-not-qualified-for-filing']}};
}
/** Spec: state/pa-retirement-sources.yaml#late-voluntary-retiree-claim. */
function isPAVoluntaryRetireeRefund(input: TaxYearInput, income: PAResidencySourcesResult, facts: PAOrdinaryReturnProjection) {
 const claim = facts.facts.voluntaryRetireeRefund;
 const retirement = income.retirementSources;
 const pension = input.form1099R?.[0];
 if (!claim || facts.taxYear !== 2025 || income.residencyStatus !== 'resident' ||
     input.taxpayer.filingStatus !== 'single' || facts.paFilingChoice !== 'S' || input.w2s.length ||
     input.form1099R?.length !== 1 || !pension || !retirement || input.formSSA1099?.length !== 1 ||
     input.paResidencySources?.socialSecurityRetirement?.ownCurrentYearRetirementBenefitConfirmed !== true ||
     !retirement.excludedEligibleRetirement.gt(0) || !retirement.excludedEligibleRetirement.eq(pension.grossDistribution) ||
     !income.totalOrdinaryPATaxableIncome.isZero() || !income.reportedCapitalGainOrLoss.isZero() ||
     !retirement.paWithholding.gt(0) || !facts.paWithholding.eq(retirement.paWithholding) ||
     facts.facts.payments.rows.length || !facts.priorCreditCarryforward.isZero() || facts.facts.useTax.status !== 'none' ||
     facts.donations.length || !facts.nextYearCreditRequested.isZero() ||
     !facts.refundRequested.gt(1) || !facts.refundRequested.eq(roundDollar(retirement.paWithholding))) return false;
 if (facts.timing.kind !== 'expected') return fail('confirm an expected first filing for the Pennsylvania voluntary retiree return');
 if (!claim.recordsReference.trim() || claim.reviewedThrough !== facts.timing.asOfDate ||
     claim.noOtherFilingRequirement !== true || claim.noPriorClaimOrReturn !== true || claim.noWithholdingCorrection !== true) {
  return fail('confirm current withholding, prior claim history and that the Pennsylvania retiree return is voluntary');
 }
 if (facts.timing.date >= '2028-01-01' || facts.timing.asOfDate >= '2028-01-01') {
  return fail('check actual Pennsylvania withholding payment dates and the refund claim period');
 }
 return true;
}

function composePAOrdinaryReturn(input:TaxYearInput,ordinaryRaw:unknown,completionRaw:unknown,stateOnly:boolean,unemployment?:PA2026GovernmentUnemploymentContext):{
 result:PAOrdinaryReturnResult;dependencyProof?:PA2026OrdinaryDependencyProof;
 actualBalancePayment?:PA2026OrdinaryDraftResult['actualBalancePayment'];
}{
 const Money=Decimal.clone({precision:ordinarySourcePrecision(input,ordinaryRaw,completionRaw),rounding:Decimal.ROUND_HALF_UP});
 const localMoney=(value:Decimal):Decimal=>new Money(value);
 const zeroFloor=(value:Decimal):Decimal=>publicOrdinaryMoney(Money.max(value,0));
 const parsed=PAOrdinaryReturnCompletionSourcesSchema.safeParse(completionRaw);if(!parsed.success)return fail('complete actual completion source shape is unknown or unsupported');const sources=parsed.data;
 const p=calculatePAOrdinaryReturnFacts(input,ordinaryRaw,unemployment),year=p.taxYear;
 const {residentCredit,reciprocalOhio,localBoundary,nonresidentHomePayments,partYearHomePayments,outsideResidencyAccounts}=completeCreditSources(input,sources,p.timing.asOfDate,ordinaryRaw,unemployment);
 if(p.timing.date<`${year+1}-01-01`)return fail('an original annual filing cannot predate the end of its actual tax year');
 const income=calculatePAResidencySources(input,(input as TaxYearInput&{paResidencySources?:unknown}).paResidencySources,unemployment);
 const today=year===2026&&sources.care.status==='actual_expenses'?currentLocalCivilDate():p.timing.asOfDate;
 const careAsOfDate=today<p.timing.asOfDate?today:p.timing.asOfDate;
 let dependencyProof:PA2026OrdinaryDependencyProof|undefined;
 let scheduleDC:ScheduleDCResult|undefined;
 let federalEarnedIncomeCredit:Decimal;
 if(stateOnly){
  dependencyProof=calculatePA2026OrdinaryDependencies(input,p,sources,income,unemployment);
  federalEarnedIncomeCredit=dependencyProof.federalEarnedIncomeCredit;
  if(sources.care.status==='actual_expenses'){
   scheduleDC=calculatePAOrdinaryCareSources(input,sources.care,income,{draftWageAgi:dependencyProof.ordinaryWages},careAsOfDate);
   if(!scheduleDC)return fail('actual care draft did not reconcile a Schedule DC result');
   dependencyProof.careCredit=scheduleDC.credit;
  }
 }
 else {
  const federal = calculateFederalTax(input);
  if (income.nrk1Withholding !== undefined && federal.deductionUsed !== 'standard') {
   return fail('NRK-1 requires the standard federal deduction here; itemized state withholding needs its own method');
  }
  scheduleDC=calculatePAOrdinaryCareSources(input,sources.care,income,federal,careAsOfDate);
  federalEarnedIncomeCredit=federal.earnedIncomeCredit;
 }
 const zero=new Decimal(0);
 // All other classes/adjustments have actual confirmed-none residency proof;
 // all additional credit zeros have complete eligibility sources checked above.
 const base:PA40Input={taxYear:year,compensation:income.compensation,interest:income.reportedInterest,unreimbursedExpenses:income.unreimbursedEmployeeExpenses,dividends:income.reportedDividends,netBusinessIncome:income.reportedBusinessIncome,netGainOrLoss:income.reportedCapitalGainOrLoss,netRentalIncome:income.royaltySources?.reportedIncome??zero,estateTrustIncome:zero,gamblingIncome:zero,otherDeductions:zero,taxForgivenessEligibilityIncome:publicOrdinaryMoney(localMoney(p.paTaxableIncome).plus(p.spNontaxableIncome)),useTax:p.useTax,stateWithholding:p.paWithholding,creditFromPriorYear:p.priorCreditCarryforward,estimatedPayments:p.estimatedPayments,extensionPayment:p.extensionPayment,nonresidentTaxWithheld:income.nrk1Withholding??zero,refundableCredits:zero,taxForgivenessCredit:zero,residentCredit:residentCredit?.totalCredit??zero,otherCredits:scheduleDC?.credit??zero,underpaymentPenalty:zero,lateFilingOrPaymentPenalty:zero,latePaymentInterest:zero};
 const beforeSP=calculatePA40(base);
 const scheduleSP=calculateScheduleSP({taxYear:year,filingCategory:'unmarried',dependents:p.spDependentChildren,paTaxableIncome:beforeSP.totalPATaxableIncome,nontaxableIncome:p.spNontaxableIncome,taxLiability:beforeSP.taxLiability,taxPaidToOtherStates:base.residentCredit,isClaimedAsDependentOnAnotherFederalReturn:p.claimedAsDependent,claimingHouseholdQualifiesForTaxForgiveness:p.claimingHouseholdQualifies});
 const beforePenalties=calculatePA40({...base,taxForgivenessEligibilityIncome:scheduleSP.eligibilityIncome,taxForgivenessCredit:scheduleSP.taxForgivenessCredit});
 const quarters:[Decimal,Decimal,Decimal,Decimal]=[publicOrdinaryMoney(localMoney(p.quarterlyEstimatedPayments[0]).plus(p.priorCreditCarryforward)),p.quarterlyEstimatedPayments[1],p.quarterlyEstimatedPayments[2],p.quarterlyEstimatedPayments[3]];
 // Extension receipts are reported on PA-40 line 16 and excluded from REV-1630 installments.
 const rev1630=calculateREV1630({taxYear:year,taxLiability:beforePenalties.taxLiability,withholdingAndCredits:publicOrdinaryMoney(localMoney(beforePenalties.stateWithholding).plus(beforePenalties.nonresidentTaxWithheld).plus(beforePenalties.taxForgivenessCredit).plus(beforePenalties.residentCredit).plus(beforePenalties.otherCredits)),quarterlyEstimatedPayments:quarters,priorYearPATaxableIncome:p.priorYearPATaxableIncome,priorYearTaxForgivenessCredit:p.priorYearTaxForgivenessCredit,priorYear100PercentForgiveness:p.priorYear100PercentForgiveness});
 if(p.hasEarlyExtensionPayment&&rev1630.quarters.some(q=>q.underpayment.gt(0)&&!q.exception1Met))return fail('actual early extension payment with underpayment requires its dated-payment successor method');
 if(p.hasNonendpointEstimatedPayment&&rev1630.penaltyRequired)return fail('actual nonendpoint estimate with underpayment requires its dated-payment successor method');
 if(rev1630.penaltyRequired&&rev1630.quarters.some((q,i)=>q.underpayment.gt(0)&&!q.exception1Met&&quarters.slice(i+1).some(n=>n.gt(0))))return fail('later actual payment can clear earlier underpayment; actual dated-payment successor required');
 const remaining=p.timing.remainingTaxPayment;
 if(beforePenalties.taxDue.gt(0)){
  if(!['actual_payment','expected_payment'].includes(remaining.status)||!money(remaining.amountAppliedToTax).eq(beforePenalties.taxDue))return fail('actual or expected remaining payment principal must equal fresh printed tax due');
 }else if(remaining.status!=='no_remaining_tax')return fail('zero fresh tax principal requires explicit no-remaining-tax source');
 // Every admitted positive principal is paid (or explicitly expected) April15.
 // Section352(a)'s $5 late-filing minimum survives timely payment of all tax.
 const pastDeadline = p.timing.date > `${year + 1}-04-15`;
 const voluntaryReciprocalRefund = pastDeadline && isPAVoluntaryReciprocalRefund(input, income, p);
 const voluntaryRetireeRefund = pastDeadline && isPAVoluntaryRetireeRefund(input, income, p);
 const requiresLatePenalty = pastDeadline && !voluntaryReciprocalRefund && !voluntaryRetireeRefund;
 if (requiresLatePenalty && localMoney(income.compensation).plus(income.interest).lte('33')) {
  return fail('late voluntary or low-income return requires its actual filing-requirement records. For an Ohio resident claiming only reciprocal wage withholding, add and confirm the original PA refund facts in the reciprocal employee sources.');
 }
 const latePenalty = requiresLatePenalty ? new Decimal(5) : zero;
 const pa40=calculatePA40({...base,taxForgivenessEligibilityIncome:scheduleSP.eligibilityIncome,taxForgivenessCredit:scheduleSP.taxForgivenessCredit,underpaymentPenalty:rev1630.totalInterest,lateFilingOrPaymentPenalty:latePenalty});
 reconcilePAOrdinaryReturnDisposition(p,pa40.netOverpayment);
 const workingCredit=calculatePAWorkingPennsylvaniansTaxCredit({taxYear:year,paEarnedIncome:publicOrdinaryMoney(localMoney(p.actualPAServiceCompensation).plus(income.actualPABusinessEarnedIncome)),federalEarnedIncomeCredit,isClaimedAsDependentOnAnotherFederalReturn:p.claimedAsDependent});
 let actualBalancePayment:PA2026OrdinaryDraftResult['actualBalancePayment'];
 if (stateOnly && sources.estimatedTaxReview2026) {
  if (remaining.status !== 'actual_payment' || !pa40.taxDue.eq(income.taxBeforeCredits)
    || rev1630.penaltyRequired || !rev1630.totalInterest.isZero()
    || !pa40.totalAmountDue.eq(pa40.taxDue) || !workingCredit.credit.isZero()) {
   return fail('actual small balance requires fresh tax without credits, penalty or interest');
  }
  const actualBalancePaymentApplied=money(remaining.amountAppliedToTax);
  actualBalancePayment={
   actualBalancePaymentApplied,
   outstandingTaxBalance:pa40.totalAmountDue.minus(actualBalancePaymentApplied),
  };
 }
 const applied=Decimal.min(workingCredit.credit,pa40.taxDue);
 const exclusion=unemployment && readPA2026GovernmentUnemployment(input,unemployment);
 const commitment=bytesToHex(sha256(new TextEncoder().encode(stable({version:'pa-ordinary-return-v1',ordinarySourceCommitment:p.sourceCommitment,completion:sources,governmentUnemploymentOriginal:exclusion?.proof}))));
 const audit=new AuditTrail();audit.record('PA-Ordinary-Return','source','Complete ordinary source commitment',zero,'SHA256 binds unchanged canonical/PA originals and actual complete eligibility sources',{sourceCommitment:commitment});
 if(voluntaryRetireeRefund) audit.record('PA-Ordinary-Return','voluntary-retiree-refund','Voluntary retiree refund without late-filing penalty',zero,
  'Tax Reform Code §352(a) applies to a required return. Current sources show no taxable income, loss or other filing obligation.');
 if(exclusion) audit.record('PA-Ordinary-Return','government-unemployment-exclusion','Actual government unemployment excluded from PA income and Schedule SP',new Decimal(exclusion.box1),'Gross Form 1099-G Box 1 excluded under 61 Pa. Code §101.6(c)(4) and PA DOR Tax Forgiveness guidance');
 if(actualBalancePayment){
  audit.record('PA-Ordinary-Return','actual-balance-payment','Actual timely PA-40 balance payment applied',actualBalancePayment.actualBalancePaymentApplied,'Matching original 2026 PA-40 balance receipt reconciles the fresh return tax');
  audit.record('PA-Ordinary-Return','outstanding-tax-balance','Outstanding balance after original receipt',actualBalancePayment.outstandingTaxBalance,'Fresh return balance less the actual applied receipt');
 }
 for(const row of localBoundary.reportedW2LocalRows ?? [])audit.record('PA-Ordinary-Return',`reported-local-${row.originalIndex}-${row.printedRow}`,'Actual reported local withholding',row.withheld,'Actual original W2 local row only; excluded from PA withholding credit',{originalIndex:String(row.originalIndex),printedRow:String(row.printedRow),accountHolder:row.accountHolder});
 if(residentCredit)audit.merge(residentCredit.lines);
 if(reciprocalOhio)audit.merge(reciprocalOhio.lines);
 for(const account of outsideResidencyAccounts){audit.record('PA-Ordinary-Return',`outside-residency-${account.state}-withholding`,'Other-state withholding on wages earned and paid outside the PA residency period',account.withheld,'Carried separately: not PA withholding and no Schedule G-L credit (G-L 03-24 page 3)',{state:account.state});audit.record('PA-Ordinary-Return',`outside-residency-${account.state}-tax-paid`,'Other-state tax paid for the non-PA domicile period',account.taxPaid,'Carried separately: not a PA credit',{state:account.state});}
 if(nonresidentHomePayments)audit.record('PA-Ordinary-Return','nonresident-home-state-payments','Actual home-state tax paid by a full-year nonresident',nonresidentHomePayments,'Complete actual home-state account; PA Schedule G-L allows the line 22 credit only to residents and part-year residents, so line 22 stays zero');
 if(partYearHomePayments)audit.record('PA-Ordinary-Return','part-year-home-state-payments','Actual other-state tax for the non-PA domicile period of a part-year resident',partYearHomePayments,'Complete actual account for the other domicile period only; every PA-period payroll row is PA-service pay, so no income is taxed by both states and line 22 stays zero');
 const pendingBusinessAccounts=(input.paResidencySources?.businesses??[]).flatMap(b=>b.pendingNYAccountSources===undefined?[]:[calculatePABusinessPendingAccountSources(input,b.pendingNYAccountSources,p.timing.asOfDate)]);
 const pendingOIDOHAccount=sources.otherStateTaxes.pendingOIDOHSources===undefined?undefined:calculatePAOIDPendingOHAccount(input,sources.otherStateTaxes.pendingOIDOHSources,p.timing.asOfDate);
 if(pendingOIDOHAccount)audit.merge(pendingOIDOHAccount.lines);
 if(scheduleDC)audit.merge(scheduleDC.lines);
 audit.merge(income.lines);audit.merge(p.lines);audit.merge(scheduleSP.lines);audit.merge(rev1630.lines);audit.merge(workingCredit.lines);audit.merge(pa40.lines);
 const blockers=['review-only-not-qualified-for-filing','separate-local-return-required',...(income.nrk1Withholding===undefined?[]:['original-pa-nrk1-attachment-required']),...(year===2026?['final-2026-forms-unqualified']:[]),...(reciprocalOhio?['separate-ohio-it1040-reciprocal-refund-claim-required']:[]),...(workingCredit.credit.gt(0)?['filed-federal1040-copy-required-for-department-processing']:[])];
 return {dependencyProof,actualBalancePayment,result:{taxYear:year,sourceCommitment:commitment,methodVersion:'pa-ordinary-return-v1',residencyStatus:income.residencyStatus,filingChoice:p.paFilingChoice,schoolDistrictCode:income.schoolDistrictCode,dependentChildren:p.spDependentChildren,timingStatus:p.timing.kind as 'filed'|'expected',...(income.employeeSources?{employeeSources:income.employeeSources}:{}),...(residentCredit?{residentCreditSources:residentCredit}:{}),...(reciprocalOhio?{reciprocalOhioRefund:reciprocalOhio}:{}),...(outsideResidencyAccounts.length?{otherStateAccountsOutsideResidency:outsideResidencyAccounts}:{}),...(pendingBusinessAccounts.length?{pendingBusinessAccounts}:{}),...(pendingOIDOHAccount?{pendingOIDOHAccount}:{}),...(scheduleDC?{scheduleDC}:{}),pa40,scheduleA:income.scheduleA,scheduleB:income.scheduleB,...(income.scheduleC?{scheduleC:income.scheduleC}:{}),...(income.scheduleD?{scheduleD:income.scheduleD}:{}),...(income.royaltySources?.scheduleE?{scheduleE:income.royaltySources.scheduleE}:{}),scheduleSP,rev1630,workingCredit,wptcProcessing:{stage:'department-processing-reference',credit:workingCredit.credit,creditAppliedToTaxDue:applied,remainingTaxDueBeforePenalties:zeroFloor(localMoney(pa40.taxDue).minus(applied)),additionalOverpaymentBeforePenalties:zeroFloor(localMoney(workingCredit.credit).minus(pa40.taxDue))},refundDisposition:{refund:p.refundRequested,nextYearCredit:p.nextYearCreditRequested,donations:p.donations},...(voluntaryReciprocalRefund ? {voluntaryReciprocalRefund:true} : {}),penaltyCode:rev1630.totalInterest.gt(0)?latePenalty.gt(0)?'B':'E':latePenalty.gt(0)?'L':null,localBoundary,readiness:{formStatus:year===2026?'draft_2026_review_only':'actual_2025_review_only',filingEligible:false,blockers},lines:audit.getLines()}};
}
