import {PA2026EicChildInventorySchema,type PA2026EicChildInventory} from '@/models/pa-2026-eic-child-inventory';
import {validatePAOutboundNonresidentJurisdictions} from '@/engine/state/pa-residency-sources';
import {paOtherStateAccountsOutsideResidencyOnly} from '@/engine/state/pa-ordinary-return';
import {snapshotPA2026EicChildReview,validatePA2026EicChildInventory} from '@/engine/state/pa-2026-ordinary-dependencies';
import {buildGuidedPACareSources} from './guided-pa-care-sources';
import {buildGuidedPAOIDPendingOHAccount} from './guided-pa-oid-pending-oh-account';
import {PAOrdinaryReturnFactsSchema} from '@/models/pa-ordinary-return-facts';
import {assertGuidedPARoyaltyTaxRefundPair,type GuidedPARoyaltyTaxRefundDraft} from './guided-pa-royalty-tax-refund-collection';
import {GuidedPARoyaltyTaxRefundSourcesSchema,buildGuidedPARoyaltyTaxRefundSources,type GuidedPARoyaltyTaxRefundSources} from './guided-pa-royalty-tax-refund-sources';
import Decimal from 'decimal.js';
import type {TaxYearInput} from '@/models/inputs';
import {isActualDate} from '@/utils/civil-date';
import {buildGuidedPADigitalTaxRefundSources,assertGuidedPADigitalTaxRefundPair,type GuidedPADigitalTaxRefundSources} from './guided-pa-digital-tax-refund-sources';
import {isPAOtherStateJurisdiction,PAOrdinaryReturnCompletionSourcesSchema,PACompletionOriginalRecordSchema,type PAOrdinaryReturnCompletionSources,type PACompletionOriginalRecord} from '@/models/pa-ordinary-return-completion';
import {assertGuidedPAResidentCreditPair,buildGuidedPAResidentCreditSources,type GuidedPAResidentCreditSources} from './guided-pa-resident-credit-sources';
import {
 confirmGuidedPA2026EstimateReview, GuidedPA2026EstimateReviewSchema, type GuidedPA2026EstimateReview,
} from './guided-pa-2026-estimate-review';
/** Persist private unknown drafts in web state; canonical builders validate before stripping. */
export type GuidedPAOrdinaryReturnCompletionSources=PAOrdinaryReturnCompletionSources&{
 estimatedTaxReviewDraft2026?:GuidedPA2026EstimateReview;
 otherStateTaxes:PAOrdinaryReturnCompletionSources['otherStateTaxes']&{residentCreditDraft?:GuidedPAResidentCreditSources;refundedDigitalDraft?:GuidedPADigitalTaxRefundSources;refundedRoyaltySources?:GuidedPARoyaltyTaxRefundSources;refundedRoyaltyDraft?:GuidedPARoyaltyTaxRefundDraft};
};
type Sources=GuidedPAOrdinaryReturnCompletionSources;
const excludedRoots=['paResidencySources','paReciprocitySources','paOrdinaryReturnFacts','paOrdinaryReturnCompletionSources','scheduleBPartThree'];
const fail=(message:string):never=>{throw new Error('PA completion sources: '+message);};
const ref=(value:string)=>{if(!value.trim())fail('complete the actual source reference or document metadata');};
const identity=(value:string)=>value.trim().replace(/\s+/g,' ').toUpperCase();
const ssn=(value:string)=>value.replace(/\D/g,'');
function stable(value:unknown):string{if(Array.isArray(value))return '['+value.map(stable).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';return JSON.stringify(value)??'null';}
function date(value:string):void{const parsed=new Date(value+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(parsed.getTime())||parsed.toISOString().slice(0,10)!==value)fail('actual original date is unknown or invalid');}
function money(value:string):Decimal{if(!/^\d+(\.\d+)?$/.test(value))return fail('actual source amount is unknown or invalid');const n=new Decimal(value);if(!n.isFinite())return fail('actual source amount is not finite');return n;}
/** No normalization or year inference. Exclude PA replay roots and federal Schedule B disclosures. */
export function snapshotPAOrdinaryReturnCompletionOriginals(input:TaxYearInput):Record<string,unknown>{const snapshot:Record<string,unknown>=structuredClone(input);for(const key of excludedRoots)delete snapshot[key];return snapshot;}
export function emptyPACompletionOriginalRecord(recordKind:PACompletionOriginalRecord['recordKind']):PACompletionOriginalRecord{return {recordKind,sourceTaxYear:null,sourceReference:'',documentName:'',issuerName:'',recipientName:'',recipientTin:'',recordDate:'',originalAvailableConfirmed:null,methodStatus:'requires_source_method'};}
/** Empty private draft, with no factual default for source year, status, amount, owner or jurisdiction. */
export function emptyGuidedPAOrdinaryReturnCompletionSources():Sources{return {
 sourceTaxYear:null,sourceReference:'',sourceFactsConfirmed:null,originalFederalSources:{},owner:{firstName:'',lastName:'',ssn:''},
 otherStateTaxes:{status:'unknown',sourceReference:'',allJurisdictionsAndPaymentsReviewedConfirmed:null,jurisdictions:[]},
 restrictedCredits:{status:'unknown',sourceReference:'',allAwardsTransfersCarryforwardsReviewedConfirmed:null,originalAwards:[],originalTransfers:[],originalCarryforwards:[]},
 care:{status:'unknown',sourceReference:'',allCarePaymentSourcesReviewedConfirmed:null,allEmployerBenefitsIncludedConfirmed:null,originalCarePayments:[]},
 nrk1:{status:'unknown',sourceReference:'',allReceivedStatementsReviewedConfirmed:null,originalStatements:[]},
 local:{status:'unknown',sourceReference:'',allResidentAndWorkJurisdictionsReviewedConfirmed:null,jurisdictions:[]},
 lateFilingRelief:{status:'unknown',sourceReference:'',allActualReliefSourcesReviewedConfirmed:null,originalAgencyRelief:[]},
};}
export function updateGuidedPAOrdinaryReturnCompletionSources(data:Sources,patch:Partial<Sources>):Sources{return {...data,...patch,sourceFactsConfirmed:null};}
function records(rows:Array<Record<string,unknown>>,kind:PACompletionOriginalRecord['recordKind']):void{for(const raw of rows){const parsed=PACompletionOriginalRecordSchema.safeParse(raw);if(!parsed.success)return fail('retain reported original as typed document metadata requiring its source method');const r=parsed.data;if(r.recordKind!==kind)fail('original metadata record kind does not match its source group');ref(r.sourceReference);ref(r.documentName);ref(r.issuerName);if(r.originalAvailableConfirmed!==true)fail('confirm actual original document availability before source confirmation');if(r.sourceTaxYear!==null&&(r.sourceTaxYear<1900||r.sourceTaxYear>9999))fail('actual original metadata year is invalid');if(r.recordDate)date(r.recordDate);if(r.recipientTin&&!/^\d{9}$/.test(ssn(r.recipientTin)))fail('actual original recipient identifier is invalid');}}
function actualSources(input:TaxYearInput,data:Sources,ordinaryFacts?:unknown):Sources['care']['careSources']{
 if(data.eitcChildInventory!==undefined)buildGuidedPA2026EicChildInventory(input,data.eitcChildInventory);
 const t=input.taxpayer.primary,y=input.taxpayer.taxYear;
 if(![2025,2026].includes(y)||data.sourceTaxYear!==y)fail('actual source year is unknown or differs from the current return');
 if(!t.firstName.trim()||!t.lastName.trim()||!/^\d{9}$/.test(ssn(t.ssn)))fail('actual current taxpayer owner is unknown');ref(data.sourceReference);
 for(const key of ['otherStateTaxes','restrictedCredits','care','nrk1','local','lateFilingRelief'] as const){ref(data[key].sourceReference);if(data[key].status==='unknown')fail('complete the actual '+key+' sources; unknown is not none');}
 const other=data.otherStateTaxes;if(other.allJurisdictionsAndPaymentsReviewedConfirmed!==true)fail('confirm complete actual other-state jurisdiction and payment review');if(other.status==='actual_payments'&&!other.jurisdictions.length)fail('retain actual other-state payment history originals');
 const seen=new Set<string>();for(const r of other.jurisdictions){ref(r.sourceReference);if(!isPAOtherStateJurisdiction(r.state)||seen.has(r.state))fail('actual other-state jurisdiction is unknown, unsupported or duplicate');seen.add(r.state);if(r.sourceTaxYear!==y||identity(r.accountName)!==identity(t.firstName+' '+t.lastName)||ssn(r.accountSsn)!==ssn(t.ssn))fail('actual other-state original owner/year is incomplete');date(r.completeThroughDate);const paid=money(r.taxPaid),withheld=money(r.incomeTaxWithheld);if(other.status==='none_paid'&&(!paid.isZero()||!withheld.isZero()))fail('reconcile none-paid status with retained actual positive source amounts');}
 validatePAOutboundNonresidentJurisdictions(input,other.jurisdictions);
 const restricted=data.restrictedCredits;if(restricted.allAwardsTransfersCarryforwardsReviewedConfirmed!==true)fail('confirm complete actual award/transfer/carryforward review');const n=restricted.originalAwards.length+restricted.originalTransfers.length+restricted.originalCarryforwards.length;if(restricted.status==='none_available'&&n)fail('reconcile none-available status with retained original records');if(restricted.status==='actual_awards'&&!n)fail('retain actual restricted-credit original document metadata');records(restricted.originalAwards,'restricted_award');records(restricted.originalTransfers,'restricted_transfer');records(restricted.originalCarryforwards,'restricted_carryforward');
 const care=data.care;if(care.allCarePaymentSourcesReviewedConfirmed!==true||care.allEmployerBenefitsIncludedConfirmed!==true)fail('confirm complete actual care payment and employer-benefit source review');if(care.status==='no_qualifying_expenses'&&care.originalCarePayments.length)fail('reconcile no-expense status with retained care original records');if(care.status==='actual_expenses'&&!care.originalCarePayments.length)fail('retain actual care original document metadata');records(care.originalCarePayments,'care_payment');if(care.careSources!==undefined&&care.status!=='actual_expenses')fail('reconcile retained actual care source method with actual expense status');
 const ordinary=care.careSources!==undefined&&y===2026
  ?PAOrdinaryReturnFactsSchema.safeParse(ordinaryFacts===undefined?input.paOrdinaryReturnFacts:ordinaryFacts).data
  :undefined;
 const asOfDate=ordinary?.sourceFactsConfirmed===true&&ordinary.sourceTaxYear===y&&isActualDate(ordinary.timing.asOfDate)
  ?ordinary.timing.asOfDate
  :undefined;
 const careSources=care.careSources===undefined?undefined:buildGuidedPACareSources(input,care.careSources,asOfDate);
 const nrk = data.nrk1;
 if (nrk.allReceivedStatementsReviewedConfirmed !== true) fail('confirm complete actual NRK-1 statement review');
 if (input.paResidencySources?.nrk1Source) {
  if (nrk.status !== 'actual_statements' || nrk.originalStatements.length) {
   fail('reconcile the NRK-1 inventory with the one supported original in Pennsylvania residency sources');
  }
 } else {
  if (nrk.status === 'none_received' && nrk.originalStatements.length) fail('reconcile none-received status with retained NRK-1 original records');
  if (nrk.status === 'actual_statements' && !nrk.originalStatements.length) fail('retain actual NRK-1 original document metadata');
  records(nrk.originalStatements, 'nrk1_statement');
 }
 const local=data.local;if(local.allResidentAndWorkJurisdictionsReviewedConfirmed!==true||!local.jurisdictions.length)fail('complete actual local obligation sources');const localSeen=new Set<string>();for(const r of local.jurisdictions){ref(r.name);ref(r.sourceReference);const key=identity(r.name);if(localSeen.has(key)||r.returnRequired===null)fail('actual local obligation is unknown or duplicate');localSeen.add(key);}if(!local.jurisdictions.some(r=>r.returnRequired===true))fail('reconcile separate local return status with actual local obligation records');
 const relief=data.lateFilingRelief;if(relief.allActualReliefSourcesReviewedConfirmed!==true)fail('confirm complete actual agency-relief record review');if(relief.status==='no_actual_relief_records'&&relief.originalAgencyRelief.length)fail('reconcile no-relief status with retained agency original records');if(relief.status==='actual_relief'&&!relief.originalAgencyRelief.length)fail('retain actual agency-relief original document metadata');records(relief.originalAgencyRelief,'agency_relief');
 return careSources;
}
export function buildGuidedPA2026EstimateReview(input: TaxYearInput, raw: unknown, savedPacket: unknown): GuidedPA2026EstimateReview {
 const draft = GuidedPA2026EstimateReviewSchema.safeParse(raw);
 if (!draft.success || !draft.data.confirmedOriginalDates || savedPacket === undefined) {
  return fail('confirm the four estimate records after the last edit');
 }
 const current = confirmGuidedPA2026EstimateReview(input, draft.data);
 if (stable(current.draft.confirmedOriginalDates) !== stable(draft.data.confirmedOriginalDates)
   || stable(current.packet) !== stable(savedPacket)) {
  return fail('current estimate review sources changed; reconfirm the four estimate records');
 }
 return draft.data;
}

/** Strip exactly the typed web draft only after proving its current confirmed source pair. */
function canonicalSources(input:TaxYearInput,raw:unknown,ordinaryFacts?:unknown):{data:PAOrdinaryReturnCompletionSources;creditDraft?:GuidedPAResidentCreditSources;refundDraft?:GuidedPADigitalTaxRefundSources;royaltyDraft?:GuidedPARoyaltyTaxRefundSources;royaltyCollectionDraft?:GuidedPARoyaltyTaxRefundDraft;estimateDraft?:GuidedPA2026EstimateReview}{
 const object=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:undefined;
 const {estimatedTaxReviewDraft2026,...originalCompletion}=object??{};
 const estimateDraft=estimatedTaxReviewDraft2026===undefined?undefined
  :buildGuidedPA2026EstimateReview(input,estimatedTaxReviewDraft2026,object?.estimatedTaxReview2026);
 const other=object?.otherStateTaxes&&typeof object.otherStateTaxes==='object'&&!Array.isArray(object.otherStateTaxes)?object.otherStateTaxes as Record<string,unknown>:undefined;
 const {residentCreditDraft,refundedDigitalDraft,refundedRoyaltyDraft,...originalOther}=other??{};
 const facts=ordinaryFacts===undefined?input.paOrdinaryReturnFacts:ordinaryFacts,royaltyRaw=other?.refundedRoyaltySources;
 const royaltyCollectionDraft=refundedRoyaltyDraft===undefined?undefined:assertGuidedPARoyaltyTaxRefundPair(input,facts,refundedRoyaltyDraft,royaltyRaw);
 const royaltyDraft=royaltyRaw===undefined?undefined:GuidedPARoyaltyTaxRefundSourcesSchema.parse(royaltyRaw);
 const royaltyPacket=royaltyDraft===undefined?undefined:buildGuidedPARoyaltyTaxRefundSources(input,facts,royaltyDraft);
 const data=PAOrdinaryReturnCompletionSourcesSchema.parse(other?{...originalCompletion,otherStateTaxes:{...originalOther,...(royaltyPacket===undefined?{}:{refundedRoyaltySources:royaltyPacket})}}:raw),packet=data.otherStateTaxes.residentCreditSources,refundPacket=data.otherStateTaxes.refundedDigitalSources;
 const pendingOH=data.otherStateTaxes.pendingOIDOHSources;
 if(pendingOH!==undefined){
  if(data.otherStateTaxes.status!=='actual_payments'||packet!==undefined||residentCreditDraft!==undefined||refundPacket!==undefined||refundedDigitalDraft!==undefined||royaltyPacket!==undefined)fail('reconcile pending Ohio OID originals with their complete unmixed actual payment history');
  buildGuidedPAOIDPendingOHAccount(input,pendingOH,PAOrdinaryReturnFactsSchema.parse(facts).timing.asOfDate);
 }
 if(royaltyPacket!==undefined&&(packet!==undefined||residentCreditDraft!==undefined||refundPacket!==undefined||refundedDigitalDraft!==undefined))fail('mixed MI royalty and other actual tax source methods require their actual successor');
 if(royaltyPacket!==undefined&&data.otherStateTaxes.status!=='actual_payments')fail('reconcile retained actual MI royalty originals with complete actual payment history');
 if((refundPacket!==undefined||refundedDigitalDraft!==undefined)&&(packet!==undefined||residentCreditDraft!==undefined))fail('mixed resident-credit and refunded digital originals require their actual source successor');
 if((refundPacket!==undefined||refundedDigitalDraft!==undefined)&&data.otherStateTaxes.status!=='actual_payments')fail('reconcile actual refunded digital originals with complete actual payment history');
 if((residentCreditDraft!==undefined||packet!==undefined)&&data.otherStateTaxes.status!=='actual_payments')fail('reconcile retained resident-credit originals and draft with the actual other-state payment history');
 const refundDraft=refundedDigitalDraft===undefined?undefined:assertGuidedPADigitalTaxRefundPair(input,facts,refundedDigitalDraft,refundPacket);
 if(refundPacket!==undefined&&refundDraft===undefined)buildGuidedPADigitalTaxRefundSources(input,facts,refundPacket);
 const creditDraft=residentCreditDraft===undefined?undefined:assertGuidedPAResidentCreditPair(input,facts,residentCreditDraft,packet);
 if(packet!==undefined&&creditDraft===undefined)buildGuidedPAResidentCreditSources(input,facts,packet);
 return {data,...(creditDraft===undefined?{}:{creditDraft}),...(refundDraft===undefined?{}:{refundDraft}),...(royaltyDraft===undefined?{}:{royaltyDraft}),...(royaltyCollectionDraft===undefined?{}:{royaltyCollectionDraft}),...(estimateDraft===undefined?{}:{estimateDraft})};
}
/** This explicit source action alone replaces the completion identity and federal snapshot.
 * It never confirms or refreshes ordinary facts or the nested resident-credit originals. */
export function confirmGuidedPAOrdinaryReturnCompletionSources(input:TaxYearInput,draft:unknown,ordinaryFacts?:unknown):Sources{const {data,creditDraft,refundDraft,royaltyDraft,royaltyCollectionDraft,estimateDraft}=canonicalSources(input,draft,ordinaryFacts);actualSources(input,data,ordinaryFacts);const t=input.taxpayer.primary;return {...data,sourceFactsConfirmed:true,owner:{firstName:t.firstName,lastName:t.lastName,ssn:t.ssn},originalFederalSources:snapshotPAOrdinaryReturnCompletionOriginals(input),...(estimateDraft===undefined?{}:{estimatedTaxReviewDraft2026:estimateDraft}),...(creditDraft===undefined&&refundDraft===undefined&&royaltyDraft===undefined&&royaltyCollectionDraft===undefined?{}:{otherStateTaxes:{...data.otherStateTaxes,...(creditDraft===undefined?{}:{residentCreditDraft:creditDraft}),...(refundDraft===undefined?{}:{refundedDigitalDraft:refundDraft}),...(royaltyDraft===undefined?{}:{refundedRoyaltySources:royaltyDraft}),...(royaltyCollectionDraft===undefined?{}:{refundedRoyaltyDraft:royaltyCollectionDraft})}})};}
/** Fresh source replay on read; emit strict canonical facts without changing saved web state. */
export function buildGuidedPAOrdinaryReturnCompletionSources(input:TaxYearInput,draft:unknown,ordinaryFacts?:unknown):PAOrdinaryReturnCompletionSources{const {data}=canonicalSources(input,draft,ordinaryFacts);const careSources=actualSources(input,data,ordinaryFacts);if(data.sourceFactsConfirmed!==true)fail('confirm actual sources after the last edit');const t=input.taxpayer.primary;if(stable(data.owner)!==stable({firstName:t.firstName,lastName:t.lastName,ssn:t.ssn}))fail('current actual owner changed; reconfirm original sources');if(stable(data.originalFederalSources)!==stable(snapshotPAOrdinaryReturnCompletionOriginals(input)))fail('current original sources changed; retained original snapshot is stale');return careSources?.headOfHousehold2026?{...data,care:{...data.care,careSources}}:data;}
/** Explicit method boundaries only; this is never a calculation-readiness result. */
/** A full-year nonresident's own home-state tax: PA allows no credit for it (PA-40 IN 2025, Line 22 is for residents), so no credit method is outstanding. */
function nonresidentHomeStatePaymentsOnly(data:Sources,residency?:{status:string;domicilePeriods:Array<{state:string}>}):boolean{
 if(residency?.status!=='nonresident')return false;
 const home=new Set(residency.domicilePeriods.map(period=>period.state));
 if(!home.size||home.has('PA'))return false;
 return data.otherStateTaxes.jurisdictions.every(row=>home.has(row.state)||[row.taxPaid,row.incomeTaxWithheld].every(value=>/^0+(\.0+)?$/.test(value)));
}
export function paOrdinaryReturnCompletionMethodWarnings(data:Sources, hasSupportedNrk1 = false, residency?:{status:string;domicilePeriods:Array<{state:string}>}, input?:TaxYearInput):string[]{const warnings:string[]=[];if(data.otherStateTaxes.status==='actual_payments')warnings.push(nonresidentHomeStatePaymentsOnly(data,residency)?'nonresident-home-state-tax-recorded':input&&paOtherStateAccountsOutsideResidencyOnly(input,data.otherStateTaxes.jurisdictions)?'part-year-outside-residency-tax-recorded':'other-state-tax-credit-source-method-required');if(data.restrictedCredits.status==='actual_awards')warnings.push('restricted-credit-source-method-required');if(data.care.status==='actual_expenses'&&data.care.careSources?.sourceFactsConfirmed!==true)warnings.push('care-credit-source-method-required');if(data.nrk1.status==='actual_statements'&&(!hasSupportedNrk1||data.nrk1.originalStatements.length))warnings.push('nrk1-credit-source-method-required');if(data.lateFilingRelief.status==='actual_relief')warnings.push('late-filing-relief-source-method-required');warnings.push(data.local.status==='unknown'?'local-obligation-sources-unknown':'separate-local-return-required');return warnings;}

/** Separate documentary child inventory: no factual defaults or parent confirmation. */
export function emptyGuidedPA2026EicChildInventory():PA2026EicChildInventory{return {sourceTaxYear:null,sourceReference:'',sourceFactsConfirmed:null,allPotentialQualifyingChildrenReviewedConfirmed:null,noQualifyingEitcChildrenConfirmed:null,candidateChildren:[],owner:{firstName:'',lastName:'',ssn:''},originalFederalSources:{},originalPAResidencySources:{},capturedReview:{}};}
export function updateGuidedPA2026EicChildInventory(data:PA2026EicChildInventory,patch:Partial<PA2026EicChildInventory>):PA2026EicChildInventory{return {...data,...patch,sourceFactsConfirmed:null};}
/** Explicit capture copies current originals and entered review facts only; unknown answers remain unknown. */
export function captureGuidedPA2026EicChildInventory(input:TaxYearInput,raw:unknown):PA2026EicChildInventory{
 const data=PA2026EicChildInventorySchema.parse(raw),t=input.taxpayer.primary;
 if(input.taxpayer.taxYear!==2026||input.taxpayer.filingStatus!=='single'||input.taxpayer.spouse)fail('no-child source capture requires actual2026 single originals');
 return {...data,sourceFactsConfirmed:null,owner:{firstName:t.firstName,lastName:t.lastName,ssn:t.ssn},originalFederalSources:snapshotPAOrdinaryReturnCompletionOriginals(input),originalPAResidencySources:structuredClone(input.paResidencySources??{}),capturedReview:snapshotPA2026EicChildReview(data)};
}
/** Confirmation never recaptures edited originals, guesses an answer or confirms the parent. */
export function confirmGuidedPA2026EicChildInventory(input:TaxYearInput,raw:unknown):PA2026EicChildInventory{return {...validatePA2026EicChildInventory(input,raw,false),sourceFactsConfirmed:true};}
export function buildGuidedPA2026EicChildInventory(input:TaxYearInput,raw:unknown):PA2026EicChildInventory{return validatePA2026EicChildInventory(input,raw);}
