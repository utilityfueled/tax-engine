/** Spec: state/oh-sd-100-guided.yaml. Native drafts are private source records, never scalar overrides. */
import {calculateFederalTax} from '@/engine/federal';
import {buildOhioResidentReturnInput} from '@/engine/state/oh-input-adapter';
import {withConfirmedOhioSchoolHeaderAdapter,withOhioSchoolAdapterInvocation,withPendingOhioSchoolAdapterInvocation,withOhioStandaloneSchoolPreviewAdapter,type OhioSourceAdapterInvocation} from '@/engine/state/oh-source-adapter-invocation';
import {OhioSchoolDistrictFactsSchema,type OhioSchoolDistrictFacts} from '@/models/ohio-school-district';
import type {TaxYearInput} from '@/models/inputs';
import {buildGuidedOhioResidencyFacts,snapshotGuidedOhioOriginals,assertGuidedOhioOriginals,type OhioResidencyDraft} from './guided-ohio-residency-facts';
import {buildGuidedOhioPaymentFacts,type OhioPaymentDraft} from './guided-ohio-payment-facts';
import Decimal from 'decimal.js';
type Confirmation=boolean|null;
interface SourceAddress{street:string;apt?:string;city:string;state:string;zip:string}
interface SourceIdentity{firstName:string;lastName:string;ssn:string;dateOfBirth:string}
export interface SchoolPeriodDraft{from:string;through:string;districtCode:string;sourceReference:string}
export interface SchoolLocalRowDraft{printedRow:number|null;sourceReference:string;classification:string;districtCode?:string;municipalityCode?:string}
export interface SchoolW2Draft{w2Index:number|null;sourceReference:string;box14SchoolDistrictReporting:{status:string;sourceReference:string};localRows:SchoolLocalRowDraft[]}
export interface SchoolReceiptOriginalDraft{accountName:string;accountSsn:string;taxYear:string;returnType:string;kind:string;date:string;amount:string;confirmationNumber:string}
export interface SchoolReceiptDraft{sourceId:string;sourceReference:string;accountHolder:string;taxYear:string;returnType:string;kind:string;date:string;amount:string;appliedToThisReturnConfirmed:Confirmation;original:SchoolReceiptOriginalDraft}
export interface SchoolBalanceDraft{
 status:string;sourceReference:string;sourceFactsConfirmed:Confirmation;date?:string;amountAppliedToTax?:string;
 currentOriginalReturnConfirmed?:Confirmation;original?:(SchoolReceiptOriginalDraft&{districtCode:string});
}
export interface SchoolPriorDraft{status:string;sourceReference:string;taxYear?:string;returnType?:string;districtCode?:string;accountName?:string;accountSsn?:string;filingStatus?:string;periodStart?:string;periodEnd?:string;returnKind?:string;filedDate?:string;filingExtension?:{kind:string};line8?:string;line19?:string;electedCreditCarryforward?:string}
export interface SchoolCarryDraft{status:string;sourceReference:string;accountHolder?:string;accountSsn?:string;electedAmount?:string;availableForThisReturn?:string;appliedToThisReturnConfirmed?:Confirmation}
export interface SchoolPartYearHomeDraft{sourceReference:string;from:string;through:string;domicileState:string;originalAddress:SourceAddress}
export interface SchoolPartYearStateDraft{state:string;wages:string;withheld:string}
export interface SchoolPartYearPayrollDraft{
 sourceReference:string;payrollId:string;w2Index:number|null;accountHolder:string;taxYear:string;originalTaxpayer:SourceIdentity;employer:{name:string;ein:string};
 paidOn:string;serviceFrom:string;serviceThrough:string;serviceState:string;noOhioServicesOutsideOhioConfirmed:Confirmation;grossWages:string;federalWithheld:string;
 stateRows:SchoolPartYearStateDraft[];schoolReporting:{status:string;districtCode?:string;wages?:string;withheld?:string};
}
export interface SchoolPartYearWageDraft{method:string;sourceReference:string;allOriginalPayrollIncludedConfirmed:Confirmation;residenceOriginals:SchoolPartYearHomeDraft[];payrollOriginals:SchoolPartYearPayrollDraft[]}
/** Spec #guided-new-controls. Method-specific fields are dropped from the packet for the other method. */
export interface SchoolPayCheckDraft{sourceReference:string;payrollId:string;w2Index:number|null;employer:{name:string;ein:string};paidOn:string;grossWages:string}
export interface SchoolInOhioMoveDraft{method:string;sourceReference:string;allOriginalPayrollIncludedConfirmed?:Confirmation;specificIdentificationUnavailableConfirmed?:Confirmation;
 priorHome:{sourceReference:string;from:string;through:string;originalAddress:SourceAddress;lookup:{sourceReference:string;taxYear:string|number;lookupDate:string;originalAddress:SourceAddress;districtCode:string;districtName:string;officialResultMatchedConfirmed:Confirmation}};
 payrollOriginals?:SchoolPayCheckDraft[]}
export interface OhioSchoolDistrictDraft{
 partYearWageSources?:SchoolPartYearWageDraft;
 inOhioMove?:SchoolInOhioMoveDraft;
 spouse?:{accountHolder:string;originalTaxpayer:SourceIdentity;sourceReference:string;sameResidenceCalendarConfirmed:Confirmation};
 taxYear:string;sourceReference:string;sourceFactsConfirmed:Confirmation;originalFederalSources?:Record<string,unknown>;
 owner:{accountHolder:string;originalTaxpayer:SourceIdentity};
 residence:{sourceReference:string;originalAddress:SourceAddress;periods:SchoolPeriodDraft[];county?:{sourceReference:string;countyName:string};lookup:{sourceReference:string;taxYear:string;lookupDate:string;originalAddress:SourceAddress;districtCode:string;districtName:string;officialResultMatchedConfirmed:Confirmation}};
 income:{sourceReference:string;ordinaryCompensationOnlyConfirmed:Confirmation;noSelfEmploymentIncomeConfirmed:Confirmation;allOtherIncomeSourcesCheckedConfirmed:Confirmation;noSpecialWageAdjustmentsConfirmed:Confirmation;ordinaryInterest1099IntConfirmed?:Confirmation;retirement1099RCodeSevenConfirmed?:Confirmation};
 w2Sources:SchoolW2Draft[];
 payments:{sourceReference:string;allCurrentAndPriorPaymentsIncludedConfirmed:Confirmation;withholdingTreatment:string;paymentRows:SchoolReceiptDraft[];
  account:{sourceReference:string;accountName:string;accountSsn:string;taxYear:string;returnType:string;asOfDate:string;completeAccountConfirmed:Confirmation;estimatedPaymentsCredited:string;priorCreditApplied:string;currentOriginalReturnPaymentCredited?:string};
  priorReturn:SchoolPriorDraft;priorCreditCarryforward:SchoolCarryDraft;remainingTaxPayment:SchoolBalanceDraft;
  currentTiming:{kind:string;expectedDate?:string;filedDate?:string;asOfDate:string};filingExtension:{kind:string};paymentExtension:{kind:string};returnKind:string;specialMethod:string;refundDisposition:{sourceReference:string;outgoingCarryforward:string}};
}

/** Announces a possible cash-year claim. Only full current source replay verifies it. */
export function guidedOhioSchoolScheduleAPaymentClaim(data: OhioSchoolDistrictDraft | undefined, returnYear: number): boolean {
 if (returnYear !== 2025 || typeof data?.taxYear !== 'string' || year(data.taxYear) !== returnYear) return false;
 const p = data.payments;
 const positive = (value: unknown) => {
  if (typeof value !== 'string') return false;
  const amount = normalizeSchoolCurrency(value);
  return /^\d+(?:\.\d{1,2})?$/.test(amount) && new Decimal(amount).gt(0);
 };
 const inCashYear = (date: unknown) => typeof date === 'string' && date.startsWith('2025-');
 const rows = p?.paymentRows;
 return (Array.isArray(rows) && rows.some(row => (inCashYear(row?.original?.date) && positive(row.original.amount))
    || (inCashYear(row?.date) && positive(row.amount))))
  || ((!Array.isArray(rows) || rows.length === 0) && positive(p?.account?.estimatedPaymentsCredited))
  || positive(p?.priorCreditCarryforward?.availableForThisReturn) || positive(p?.account?.priorCreditApplied);
}

const address=():SourceAddress=>({street:'',apt:'',city:'',state:'',zip:''});
export function emptySchoolPartYearHome():SchoolPartYearHomeDraft{return{sourceReference:'',from:'',through:'',domicileState:'',originalAddress:address()};}
export function emptySchoolPartYearState():SchoolPartYearStateDraft{return{state:'',wages:'',withheld:''};}
export function emptySchoolPartYearPayroll():SchoolPartYearPayrollDraft{return{sourceReference:'',payrollId:'',w2Index:null,accountHolder:'',taxYear:'',originalTaxpayer:{firstName:'',lastName:'',ssn:'',dateOfBirth:''},employer:{name:'',ein:''},paidOn:'',serviceFrom:'',serviceThrough:'',serviceState:'',noOhioServicesOutsideOhioConfirmed:null,grossWages:'',federalWithheld:'',stateRows:[],schoolReporting:{status:''}};}
export function emptySchoolPartYearWages():SchoolPartYearWageDraft{return{method:'',sourceReference:'',allOriginalPayrollIncludedConfirmed:null,residenceOriginals:[],payrollOriginals:[]};}
export function emptySchoolInOhioMove():SchoolInOhioMoveDraft{return{method:'',sourceReference:'',priorHome:{sourceReference:'',from:'',through:'',originalAddress:address(),lookup:{sourceReference:'',taxYear:'',lookupDate:'',originalAddress:address(),districtCode:'',districtName:'',officialResultMatchedConfirmed:null}},payrollOriginals:[]};}
export function emptySchoolPayCheck():SchoolPayCheckDraft{return{sourceReference:'',payrollId:'',w2Index:null,employer:{name:'',ein:''},paidOn:'',grossWages:''};}
export function emptySchoolSpouse():NonNullable<OhioSchoolDistrictDraft['spouse']>{return{accountHolder:'spouse',originalTaxpayer:{firstName:'',lastName:'',ssn:'',dateOfBirth:''},sourceReference:'',sameResidenceCalendarConfirmed:null};}
export function emptySchoolPeriod():SchoolPeriodDraft{return{from:'',through:'',districtCode:'',sourceReference:''};}
export function emptySchoolLocalRow():SchoolLocalRowDraft{return{printedRow:null,sourceReference:'',classification:'',districtCode:'',municipalityCode:''};}
export function emptySchoolW2():SchoolW2Draft{return{w2Index:null,sourceReference:'',box14SchoolDistrictReporting:{status:'',sourceReference:''},localRows:[]};}
export function emptySchoolReceipt():SchoolReceiptDraft{return{sourceId:'',sourceReference:'',accountHolder:'',taxYear:'',returnType:'',kind:'',date:'',amount:'',appliedToThisReturnConfirmed:null,original:{accountName:'',accountSsn:'',taxYear:'',returnType:'',kind:'',date:'',amount:'',confirmationNumber:''}};}
export function emptyOhioSchoolDistrictDraft():OhioSchoolDistrictDraft{return{
 taxYear:'',sourceReference:'',sourceFactsConfirmed:null,owner:{accountHolder:'',originalTaxpayer:{firstName:'',lastName:'',ssn:'',dateOfBirth:''}},
 residence:{sourceReference:'',originalAddress:address(),periods:[],lookup:{sourceReference:'',taxYear:'',lookupDate:'',originalAddress:address(),districtCode:'',districtName:'',officialResultMatchedConfirmed:null}},
 income:{sourceReference:'',ordinaryCompensationOnlyConfirmed:null,noSelfEmploymentIncomeConfirmed:null,allOtherIncomeSourcesCheckedConfirmed:null,noSpecialWageAdjustmentsConfirmed:null},w2Sources:[],
 payments:{sourceReference:'',allCurrentAndPriorPaymentsIncludedConfirmed:null,withholdingTreatment:'',paymentRows:[],account:{sourceReference:'',accountName:'',accountSsn:'',taxYear:'',returnType:'',asOfDate:'',completeAccountConfirmed:null,estimatedPaymentsCredited:'',priorCreditApplied:''},priorReturn:{status:'',sourceReference:''},priorCreditCarryforward:{status:'',sourceReference:''},remainingTaxPayment:{status:'',sourceReference:'',sourceFactsConfirmed:null},currentTiming:{kind:'',expectedDate:'',filedDate:'',asOfDate:''},filingExtension:{kind:''},paymentExtension:{kind:''},returnKind:'',specialMethod:'',refundDisposition:{sourceReference:'',outgoingCarryforward:''}}
};}
function fail(message:string):never{throw Error(`Ohio school district sources: ${message}`);}
export function normalizeSchoolCurrency(value:string):string{if(typeof value!=='string')fail('an actual monetary source is missing');const v=value.trim();return /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(v)?v.replaceAll(',',''):value;}
function year(value:string):number|string{if(typeof value!=='string')fail('an actual source year is missing');return /^\d{4}$/.test(value.trim())?Number(value.trim()):value;}
function actualAddress(value:SourceAddress){const{apt,...rest}=value;if(apt!==undefined&&typeof apt!=='string')fail('actual address details are incomplete');return{...rest,...(apt?.trim()?{apt}: {})};}
function hasReported(value:unknown):boolean{if(value==null||value==='')return false;if(Array.isArray(value))return value.some(hasReported);if(typeof value==='object')return Object.values(value).some(hasReported);return true;}
function checkDraftStructure(d:OhioSchoolDistrictDraft):void{
 const record=(value:unknown,path:string)=>{if(!value||typeof value!=='object'||Array.isArray(value))fail(`actual ${path} records are incomplete`);};
 const at=(path:string)=>{let value:unknown=d;for(const key of path.split('.')){record(value,path);value=Reflect.get(value as object,key);}record(value,path);};
 for(const path of ['owner','owner.originalTaxpayer','residence','residence.originalAddress','residence.lookup','residence.lookup.originalAddress','income','payments','payments.account','payments.priorReturn','payments.priorCreditCarryforward','payments.remainingTaxPayment','payments.currentTiming','payments.filingExtension','payments.paymentExtension','payments.refundDisposition'])at(path);
 if(!Array.isArray(d.residence.periods)||!Array.isArray(d.w2Sources)||!Array.isArray(d.payments.paymentRows))fail('actual source row lists are incomplete');
 for(const row of d.residence.periods)record(row,'residence period');
 for(const row of d.w2Sources){record(row,'W2 coverage');record(row.box14SchoolDistrictReporting,'W2 Box14');if(!Array.isArray(row.localRows))fail('actual printed local coverage is incomplete');for(const local of row.localRows)record(local,'local coverage');}
 for(const row of d.payments.paymentRows){record(row,'payment receipt');record(row.original,'original payment receipt');}
 if(d.partYearWageSources!==undefined){
  const py=d.partYearWageSources;record(py,'part-year payroll method');
  if(!Array.isArray(py.residenceOriginals)||!Array.isArray(py.payrollOriginals))fail('actual part-year original lists are incomplete');
  for(const home of py.residenceOriginals){record(home,'part-year original home');record(home.originalAddress,'part-year original home address');}
  for(const row of py.payrollOriginals){record(row,'part-year original payroll');record(row.originalTaxpayer,'part-year payroll owner');record(row.employer,'part-year payroll employer');record(row.schoolReporting,'part-year payroll school reporting');if(!Array.isArray(row.stateRows))fail('actual part-year payroll state rows are incomplete');for(const state of row.stateRows)record(state,'part-year payroll state row');}
 }

}
/** Spec #guided-new-controls. Unanswered optional confirmations are omitted, never sent as false. */
function optionalConfirmations(income:OhioSchoolDistrictDraft['income']){
 const copy:Record<string,unknown>={...income};
 for(const key of ['ordinaryInterest1099IntConfirmed','retirement1099RCodeSevenConfirmed'])if(copy[key]===null||copy[key]===undefined)delete copy[key];
 return copy;
}
/** A blank county question is omitted (the SD 100 box stays blank); a partly entered one is sent and validated. */
function countyPacket(residence:OhioSchoolDistrictDraft['residence']){
 const {county,...rest}=residence;
 return county&&(county.countyName?.trim()||county.sourceReference?.trim())?{...rest,county}:rest;
}
function movePacket(d:SchoolInOhioMoveDraft){
 const {payrollOriginals,allOriginalPayrollIncludedConfirmed,specificIdentificationUnavailableConfirmed,...common}=structuredClone(d);
 const lookup=common.priorHome.lookup;
 const priorHome={...common.priorHome,originalAddress:actualAddress(common.priorHome.originalAddress),lookup:{...lookup,taxYear:typeof lookup.taxYear==='number'?lookup.taxYear:year(lookup.taxYear),originalAddress:actualAddress(lookup.originalAddress)}};
 if(d.method==='residency_factor_proration'){
  if(hasReported(payrollOriginals)||allOriginalPayrollIncludedConfirmed!=null)fail('retained pay records contradict residency proration; remove them or choose dated pay records');
  return{...common,priorHome,specificIdentificationUnavailableConfirmed};
 }
 if(specificIdentificationUnavailableConfirmed!=null)fail('the pay-records-unavailable answer contradicts dated pay records; reconcile the move method');
 return{...common,priorHome,allOriginalPayrollIncludedConfirmed,payrollOriginals:(payrollOriginals??[]).map(row=>({...row,grossWages:normalizeSchoolCurrency(row.grossWages)}))};
}
function partYearPacket(d:SchoolPartYearWageDraft){
 return{...structuredClone(d),residenceOriginals:d.residenceOriginals.map(home=>({...home,originalAddress:actualAddress(home.originalAddress)})),
  payrollOriginals:d.payrollOriginals.map(row=>{
   const{status,...school}=row.schoolReporting;
   if(status==='none'&&hasReported(school))fail('retained school payroll reporting contradicts known none; reconcile or explicitly remove those details');
   return{...row,taxYear:year(row.taxYear),grossWages:normalizeSchoolCurrency(row.grossWages),federalWithheld:normalizeSchoolCurrency(row.federalWithheld),
    stateRows:row.stateRows.map(state=>({...state,wages:normalizeSchoolCurrency(state.wages),withheld:normalizeSchoolCurrency(state.withheld)})),
    schoolReporting:status==='none'?{status}:{...row.schoolReporting,wages:normalizeSchoolCurrency(row.schoolReporting.wages??''),withheld:normalizeSchoolCurrency(row.schoolReporting.withheld??'')}};
  })};
}
/** Native values are validated as supplied; inactive receipts are never silently lost. */
function remainingPacket(d:SchoolBalanceDraft){
 const {status,sourceReference,sourceFactsConfirmed,...details}=d;
 if(status==='no_remaining_tax'||status==='unpaid'){
  if(hasReported(details))fail('retained remaining-payment details contradict this status; reconcile or explicitly remove inactive details');
  return{status,sourceReference,sourceFactsConfirmed};
 }
 if(status==='expected_payment'){
  const {original,currentOriginalReturnConfirmed,...expected}=d;
  if(hasReported({original,currentOriginalReturnConfirmed}))fail('actual payment receipt details remain saved with an expected payment; reconcile or explicitly remove inactive details');
  return{...expected,amountAppliedToTax:normalizeSchoolCurrency(d.amountAppliedToTax??'')};
 }
 if(status==='actual_payment'){
  if(!d.original||typeof d.original!=='object')fail('actual current-original SD payment receipt is incomplete');
  return{...d,amountAppliedToTax:normalizeSchoolCurrency(d.amountAppliedToTax??''),original:{...d.original,taxYear:year(d.original.taxYear),amount:normalizeSchoolCurrency(d.original.amount)}};
 }
 return structuredClone(d);
}
function originalPacket(d:OhioSchoolDistrictDraft):unknown{
 checkDraftStructure(d);
 const p=d.payments,prior=p.priorReturn,carry=p.priorCreditCarryforward,timing=p.currentTiming;
 const{status:_priorStatus,sourceReference:_priorReference,...priorDetails}=prior;
 const{status:_carryStatus,sourceReference:_carryReference,...carryDetails}=carry;
 if(prior.status==='no_return'&&hasReported(priorDetails))fail('retained filed prior-return details contradict no-return; review or explicitly remove those details');
 if(carry.status==='none'&&hasReported(carryDetails))fail('retained prior credit details contradict no-credit; review or explicitly remove those details');
 if(timing.kind==='expected'&&timing.filedDate?.trim()||timing.kind==='filed'&&timing.expectedDate?.trim())fail('retained actual filed and expected timing records conflict; reconcile the separate endpoint records');
 const raw={...structuredClone(d),...(d.partYearWageSources?{partYearWageSources:partYearPacket(d.partYearWageSources)}:{}),...(d.inOhioMove?{inOhioMove:movePacket(d.inOhioMove)}:{}),
  income:optionalConfirmations(d.income),taxYear:year(d.taxYear),residence:{...countyPacket(d.residence),originalAddress:actualAddress(d.residence.originalAddress),lookup:{...d.residence.lookup,taxYear:year(d.residence.lookup.taxYear),originalAddress:actualAddress(d.residence.lookup.originalAddress)}},
  w2Sources:d.w2Sources.map(row=>({...row,localRows:row.localRows.map(local=>({...local,...(!local.districtCode?.trim()?{districtCode:undefined}:{}),...(!local.municipalityCode?.trim()?{municipalityCode:undefined}:{})}))})),
  payments:{...p,remainingTaxPayment:remainingPacket(p.remainingTaxPayment),paymentRows:p.paymentRows.map(row=>({...row,taxYear:year(row.taxYear),amount:normalizeSchoolCurrency(row.amount),original:{...row.original,taxYear:year(row.original.taxYear),amount:normalizeSchoolCurrency(row.original.amount)}})),account:{...p.account,taxYear:year(p.account.taxYear),estimatedPaymentsCredited:normalizeSchoolCurrency(p.account.estimatedPaymentsCredited),priorCreditApplied:normalizeSchoolCurrency(p.account.priorCreditApplied),...(p.account.currentOriginalReturnPaymentCredited!==undefined?{currentOriginalReturnPaymentCredited:normalizeSchoolCurrency(p.account.currentOriginalReturnPaymentCredited)}:{})},
   priorReturn:prior.status==='no_return'?{status:prior.status,sourceReference:prior.sourceReference}:{...prior,taxYear:year(prior.taxYear??''),line8:normalizeSchoolCurrency(prior.line8??''),line19:normalizeSchoolCurrency(prior.line19??''),electedCreditCarryforward:normalizeSchoolCurrency(prior.electedCreditCarryforward??'')},
   priorCreditCarryforward:carry.status==='none'?{status:carry.status,sourceReference:carry.sourceReference}:{...carry,electedAmount:normalizeSchoolCurrency(carry.electedAmount??''),availableForThisReturn:normalizeSchoolCurrency(carry.availableForThisReturn??'')},
   currentTiming:timing.kind==='filed'?{kind:timing.kind,filedDate:timing.filedDate,asOfDate:timing.asOfDate}:{kind:timing.kind,expectedDate:timing.expectedDate,asOfDate:timing.asOfDate},refundDisposition:{...p.refundDisposition,outgoingCarryforward:normalizeSchoolCurrency(p.refundDisposition.outgoingCarryforward)}}};
 return raw;
}
function readCurrentSchoolParents(input: TaxYearInput, residency: OhioResidencyDraft | undefined, payments: OhioPaymentDraft | undefined) {
 return { residency: buildGuidedOhioResidencyFacts(residency, input), payments: buildGuidedOhioPaymentFacts(payments, input) };
}
type CurrentSchoolParents = ReturnType<typeof readCurrentSchoolParents>;

function readCurrentSchoolOriginals(input: TaxYearInput, data: OhioSchoolDistrictDraft | undefined, readParents: () => CurrentSchoolParents) {
 if (!data || data.sourceFactsConfirmed !== true) fail('complete and explicitly confirm the actual school district records after the last edit');
 assertGuidedOhioOriginals(input, data.originalFederalSources);
 const { residency, payments } = readParents();
 if (residency.schoolDistrictStatus !== 'actual_district_sources_required') fail('retained school records conflict with the current no-district residency answer');
 const parsed = OhioSchoolDistrictFactsSchema.safeParse(originalPacket(data));
 if (!parsed.success) fail(`complete actual source facts; zero only when known (${parsed.error.issues.map(i => i.path.join('.')).join('; ')})`);
 return { ...input, ohioResidency: residency, ohioPayments: payments, ohioSchoolDistrict: parsed.data };
}

/** The federal calculation verifies a positive school claim. Recheck any replacement with no claim here. */
export function buildGuidedOhioSchoolScheduleAOriginals(input: TaxYearInput, data: OhioSchoolDistrictDraft, residency: OhioResidencyDraft | undefined, payments: OhioPaymentDraft | undefined) {
 const current = readCurrentSchoolOriginals(input, data, () => readCurrentSchoolParents(input, residency, payments));
 if (!guidedOhioSchoolScheduleAPaymentClaim(data, input.taxpayer.taxYear)) {
  buildOhioResidentReturnInput(current, calculateFederalTax(current));
 }
 return current;
}

/** Pure read: neither retained snapshots nor any confirmation is refreshed here. */
function replayGuidedOhioSchoolDistrictFacts<T>(
 input: TaxYearInput, data: OhioSchoolDistrictDraft | undefined, readParents: () => CurrentSchoolParents,
 use: (facts: OhioSchoolDistrictFacts, proof?: OhioSourceAdapterInvocation) => T,
 mode: 'standalone' | 'standalone-preview' | 'header' | 'pending-header' | 'confirmed-header',
): T {
 const current=readCurrentSchoolOriginals(input,data,readParents);
 if (mode === 'pending-header') return withPendingOhioSchoolAdapterInvocation(current, proof => use(current.ohioSchoolDistrict, proof));
 if (mode === 'confirmed-header') return withConfirmedOhioSchoolHeaderAdapter(current, proof => use(current.ohioSchoolDistrict, proof));
 if (mode === 'standalone-preview') return withOhioStandaloneSchoolPreviewAdapter(current, proof => use(current.ohioSchoolDistrict, proof));
 const federal=calculateFederalTax(current);
 if (mode === 'header') return withOhioSchoolAdapterInvocation(current, federal, proof => use(current.ohioSchoolDistrict, proof));
 buildOhioResidentReturnInput(current,federal);
 return use(current.ohioSchoolDistrict);
}
export function buildGuidedOhioSchoolDistrictFacts(input:TaxYearInput,data:OhioSchoolDistrictDraft|undefined,residencyDraft:OhioResidencyDraft|undefined,paymentDraft:OhioPaymentDraft|undefined):OhioSchoolDistrictFacts{
 return replayGuidedOhioSchoolDistrictFacts(input,data,()=>readCurrentSchoolParents(input,residencyDraft,paymentDraft),facts=>facts,'standalone');
}
/** Leave standalone school source validation and the first adapter in their original order. */
export function withGuidedOhioStandaloneSchoolPreview<T>(
 input: TaxYearInput, data: OhioSchoolDistrictDraft, residencyDraft: OhioResidencyDraft | undefined,
 paymentDraft: OhioPaymentDraft | undefined, use: (school: OhioSchoolDistrictFacts, proof?: OhioSourceAdapterInvocation) => T,
): T {
 return replayGuidedOhioSchoolDistrictFacts(input,data,()=>readCurrentSchoolParents(input,residencyDraft,paymentDraft),use,'standalone-preview');
}

/** Prepare the header with its own copy before replaying the school with the current base parents. */
export function withGuidedOhioSchoolDistrictAdapter<T>(
 input: TaxYearInput, data: OhioSchoolDistrictDraft | undefined,
 residencyDraft: OhioResidencyDraft | undefined, paymentDraft: OhioPaymentDraft | undefined,
 prepareHeader: (parents: CurrentSchoolParents) => (district: OhioSchoolDistrictFacts | undefined, proof?: OhioSourceAdapterInvocation) => T,
 mode: 'header' | 'pending-header' | 'confirmed-header' = 'header',
): T {
 const parents = readCurrentSchoolParents(input,residencyDraft,paymentDraft);
 const completeHeader = prepareHeader(structuredClone(parents));
 if (!data && parents.residency.schoolDistrictStatus !== 'actual_district_sources_required') return completeHeader(undefined);
 return replayGuidedOhioSchoolDistrictFacts(input, data, () => parents, completeHeader, mode);
}
/** Explicit user action is the only authority to capture current raw private originals. */
export function confirmGuidedOhioSchoolDistrictFacts(input:TaxYearInput,data:OhioSchoolDistrictDraft|undefined,residencyDraft:OhioResidencyDraft|undefined,paymentDraft:OhioPaymentDraft|undefined):OhioSchoolDistrictDraft{
 if(!data)fail('actual school district source draft is required');
 const candidate={...structuredClone(data),sourceFactsConfirmed:true,originalFederalSources:snapshotGuidedOhioOriginals(input)};
 buildGuidedOhioSchoolDistrictFacts(input,candidate,residencyDraft,paymentDraft);
 return candidate;
}
