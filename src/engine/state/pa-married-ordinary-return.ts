/** Pure two-owner ordinary PA household composition. Spec: state/pa-married-ordinary-return.yaml. */
import Decimal from 'decimal.js';
import {calculatePAMarriedPriorHistory} from './pa-married-prior-history.js';
import {calculatePAMarriedResidencySources} from './pa-married-residency-sources.js';
import {matchesPublishedPASchoolDistrict} from './pa-school-district-catalog.js';
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import {PAMarriedOrdinarySourcesSchema,type PAMarriedOrdinarySources} from '@/models/pa-married-ordinary-sources.js';
import {AdjustmentsSchema,W2Schema,type TaxYearInput,type W2} from '@/models/inputs.js';
import {FEDERAL_2026_INDEXED} from '@/models/federal-2026-indexed.js';
import type {CalculatedLine,TaxReturnResult} from '@/models/outputs.js';
import {calculateFederalTax} from '@/engine/federal.js';
import {calculateW2StateLocalSources} from '@/engine/forms/w2-state-local.js';
import {AuditTrail} from '@/utils/audit.js';
import {roundDollar} from '@/utils/decimal.js';
import {ordinarySourcePrecision,publicOrdinaryMoney,publicOrdinaryLines} from './pa-ordinary-source-precision.js';
import {calculatePA40,type PA40Input,type PA40Result} from './pa-40.js';
import {calculateScheduleSP,type ScheduleSPResult} from './pa-schedule-sp.js';
import {calculateREV1630,type REV1630Result} from './pa-rev-1630.js';
import {calculatePAWorkingPennsylvaniansTaxCredit,type PAWorkingPennsylvaniansTaxCreditResult} from './pa-working-pennsylvanians-tax-credit.js';
import {calculatePAMarriedDependentSources,calculatePAMarriedCareSources} from './pa-married-dependent-care-sources.js';
import {mapPAMarriedLocalW2Boundary,type PAMarriedReportedLocalW2Row} from './pa-married-local-w2-boundary.js';
import {calculatePAMarriedPaymentSources} from './pa-married-payment-sources.js';
import type {ScheduleDCResult} from './pa-schedule-dc.js';
type Owner='primary'|'spouse';
type ReturnOwner=Owner|'joint';
const fail=(detail:string):never=>{throw new Error('PA married ordinary sources: '+detail);};
const ref=(value:string):void=>{if(!value.trim())fail('actual source reference is missing');};
const ssn=(value:string)=>value.replace(/[-\s]/gu,'');
const normalized=(value:string)=>value.trim().replace(/\s+/gu,' ').toUpperCase();
function stable(value:unknown):string{if(Array.isArray(value))return '['+value.map(stable).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';return JSON.stringify(value)??'null';}
function day(value:unknown):string{if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/u.test(value))return fail('actual calendar date is missing');const time=Date.parse(value+'T00:00:00Z');if(!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==value)return fail('actual calendar date is impossible');return value;}
/** Bind actual PA household originals without the self-referential packet or federal Schedule B disclosures. */
export function snapshotPAMarriedOrdinaryOriginals(input:TaxYearInput):Record<string,unknown>{return structuredClone(Object.fromEntries(Object.entries(input).filter(([key])=>key!=='paMarriedOrdinarySources'&&key!=='scheduleBPartThree')));}
export function fingerprintPAMarriedWageOriginal(wage: W2): string {
 return bytesToHex(sha256(new TextEncoder().encode(stable(wage))));
}
export function hasPAMarriedWageEstimateOwners(wages: readonly W2[]): boolean {
 const owners = new Set(wages.map(wage => wage.accountHolder));
 return wages.length >= 1 && wages.length <= 2 && owners.size === wages.length && !owners.has(undefined);
}
export interface PAMarriedOrdinaryReturnProjection{
 accountHolder:ReturnOwner;filingChoice:'J'|'M';schoolDistrictCode:string;schoolDistrictName:string;
 residency?:{status:'resident'|'nonresident'|'part_year';residentPeriods:Array<{from:string;through:string}>};
 pa40:PA40Result;scheduleSP:ScheduleSPResult;scheduleDC?:ScheduleDCResult;rev1630:REV1630Result;workingCredit:PAWorkingPennsylvaniansTaxCreditResult;
 refundDisposition:{refund:Decimal;nextYearCredit:Decimal;donations:Array<{code:string;amount:Decimal}>};
 wptcProcessing:{stage:'department-processing-reference';credit:Decimal;creditAppliedToTaxDue:Decimal;additionalOverpaymentBeforePenalties:Decimal;remainingTaxDueBeforePenalties:Decimal};
 penaltyCode:'E'|'L'|null;
}
export interface PAMarriedOrdinaryReturnResult{
 methodVersion:'pa-married-ordinary-return-v1';taxYear:number;filingMode:'J'|'M';sourceCommitment:string;
 federal:{filingStatus:TaxYearInput['taxpayer']['filingStatus'];adjustedGrossIncome:Decimal;earnedIncomeCredit:Decimal};
 perOwner:Array<{accountHolder:Owner;rawCompensation:Decimal;rawPAWithholding:Decimal;reportedCompensation:Decimal;reportedPAWithholding:Decimal;spOtherIncome:Decimal;actualPAServiceCompensation:Decimal}>;
 returns:PAMarriedOrdinaryReturnProjection[];localBoundary:{status:'separate_return_required';jurisdictions:string[];reportedW2LocalRows?:PAMarriedReportedLocalW2Row[]};
 readiness:{filingEligible:false;formStatus:'actual_2025_review_only'|'draft_2026_review_only';blockers:string[]};lines:CalculatedLine[];
}
/** Actual original statement identity after schema defaults, never free index/reference identity. */
function semantic(value:unknown,key=''):unknown{
 if(Array.isArray(value))return value.map(child=>semantic(child));
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined&&v!==''&&!(Array.isArray(v)&&v.length===0)).map(([k,v])=>[k,semantic(v,k)]));
 if(typeof value==='string'){
  if(/ein|ssn/iu.test(key))return value.replace(/[-\s]/gu,'');
  if(/^-?\d+(\.\d+)?$/u.test(value))return new Decimal(value).toString();
  return normalized(value);
 }
 return value;
}
export function calculatePAMarriedOrdinaryReturn(input:TaxYearInput,raw:unknown):PAMarriedOrdinaryReturnResult{
 return calculatePAMarriedOrdinaryReturnWithFederal(input,raw).pennsylvania;
}
/** A projection without the federal-EIC-dependent WPTC rows, as the 2026 state-only draft composes it. */
export type PAMarriedOrdinaryCoreProjection=Omit<PAMarriedOrdinaryReturnProjection,'workingCredit'|'wptcProcessing'>&Partial<Pick<PAMarriedOrdinaryReturnProjection,'workingCredit'|'wptcProcessing'>>;
export type PAMarriedOrdinaryCoreResult=Omit<PAMarriedOrdinaryReturnResult,'federal'|'returns'>&{federal?:PAMarriedOrdinaryReturnResult['federal'];returns:PAMarriedOrdinaryCoreProjection[]};
function hasFullFederal(result:PAMarriedOrdinaryCoreResult):result is PAMarriedOrdinaryReturnResult{
 return result.federal!==undefined&&result.returns.every(row=>row.workingCredit!==undefined&&row.wptcProcessing!==undefined);
}
export function calculatePAMarriedOrdinaryReturnWithFederal(input:TaxYearInput,raw:unknown):{pennsylvania:PAMarriedOrdinaryReturnResult;federal:TaxReturnResult}{
 const {pennsylvania,federal}=composePAMarriedOrdinary(input,raw,'federal');
 if(!federal||!hasFullFederal(pennsylvania))return fail('full federal household composition is incomplete');
 return {pennsylvania,federal};
}
const pa2026HeldWorkingCredit = {
 status: 'held',
 reason: 'federal-2026-earned-income-credit-not-calculated',
} as const;

export interface PA2026MarriedOrdinaryDraftResult{
 kind:'pa-2026-married-ordinary-source-draft';taxYear:2026;pa:PAMarriedOrdinaryCoreResult;
 workingCredit: typeof pa2026HeldWorkingCredit;
 readiness:{filingEligible:false;fullFederalCalculated:false;blockers:string[]};
}
export interface PA2026MarriedWageEstimateResult extends Pick<PA2026MarriedOrdinaryDraftResult, 'taxYear' | 'readiness'> {
 kind: 'pa-2026-married-wage-estimate';
 workingCredit: typeof pa2026HeldWorkingCredit | {
  status: 'not-eligible';
  reason: 'joint-wages-at-or-above-federal-eic-phaseout';
  credit: Decimal;
 };
 pa40: Pick<PA40Result, 'totalPATaxableIncome' | 'taxForgivenessCredit' | 'netTaxLiability' | 'stateWithholding' | 'netOverpayment' | 'totalAmountDue'>;
}

function pa2026MarriedReviewReadiness(workingCreditHeld: boolean): PA2026MarriedOrdinaryDraftResult['readiness'] {
 return {
  filingEligible: false,
  fullFederalCalculated: false,
  blockers: [
   'state-only-source-draft',
   'full-federal-calculation-unavailable',
   ...(workingCreditHeld ? ['working-pennsylvanians-tax-credit-held-pending-federal-2026-eic'] : []),
   'final-2026-forms-unqualified',
   'review-only-not-qualified-for-filing',
  ],
 };
}
/** Spec: state/pa-2026-married-ordinary-draft.yaml. Raw-packet scope checks run before any composition. */
function requirePA2026MarriedStateOnlyScope(input:TaxYearInput,raw:unknown):void{
 if(input.taxpayer.taxYear!==2026)fail('the state-only married draft requires actual 2026 household originals');
 const packet:Record<string,unknown>=raw&&typeof raw==='object'?{...raw}:{};
 if(packet.filingMode==='M')fail('separate PA returns are not supported by the 2026 state-only married draft; a positive joint federal EIC allocation needs the full federal calculation');
 if(packet.residencySources!==undefined)fail('the 2026 state-only married draft requires both spouses to be full-year Pennsylvania residents; mixed or part-year residency needs its successor');
 if(packet.paymentSources!==undefined||packet.priorYearHistory!==undefined)fail('estimated, extension or prior-year payment accounts require their 2026 successor; the state-only married draft holds them');
 const care=packet.care&&typeof packet.care==='object'?{...packet.care}:undefined;
 if(input.dependentCare!==undefined||(care!==undefined&&'status' in care&&care.status==='actual_expenses'))fail('actual married care requires the full federal Form 2441 calculation; the 2026 state-only draft holds it');
}
/** State-only 2026 J draft; never computes a federal return, EIC or WPTC and never qualifies a filing. */
export function calculatePA2026MarriedOrdinaryDraft(input:TaxYearInput,raw:unknown):PA2026MarriedOrdinaryDraftResult{
 requirePA2026MarriedStateOnlyScope(input,raw);
 const {pennsylvania}=composePAMarriedOrdinary(input,raw,'state-draft');
 return {kind:'pa-2026-married-ordinary-source-draft',taxYear:2026,pa:pennsylvania,workingCredit:{...pa2026HeldWorkingCredit},readiness:pa2026MarriedReviewReadiness(true)};
}

/** Confirm the existing 2026 state-only sources and project amounts before settlement elections. */
export function calculatePA2026MarriedWageEstimate(input: TaxYearInput, raw: unknown): PA2026MarriedWageEstimateResult {
 requirePA2026MarriedStateOnlyScope(input, raw);
 return composePAMarriedOrdinary(input, raw, 'estimate');
}

type PAMarriedOrdinaryComposition = { pennsylvania: PAMarriedOrdinaryCoreResult; federal?: TaxReturnResult };
function composePAMarriedOrdinary(input: TaxYearInput, raw: unknown, composition: 'estimate'): PA2026MarriedWageEstimateResult;
function composePAMarriedOrdinary(input: TaxYearInput, raw: unknown, composition: 'federal' | 'state-draft'): PAMarriedOrdinaryComposition;
function composePAMarriedOrdinary(
 input: TaxYearInput, raw: unknown, composition: 'federal' | 'state-draft' | 'estimate',
): PAMarriedOrdinaryComposition | PA2026MarriedWageEstimateResult {
 const stateOnly = composition !== 'federal';
 const parsed=PAMarriedOrdinarySourcesSchema.safeParse(raw);if(!parsed.success)return fail('complete actual source packet shape is missing or unsupported');
 if(input.paMarriedOrdinarySources!==undefined&&stable(input.paMarriedOrdinarySources)!==stable(raw))return fail('attached canonical source packet conflicts with supplied actual source facts');
 const sources=parsed.data,y=input.taxpayer.taxYear,mode=sources.filingMode;
 const Money=Decimal.clone({precision:ordinarySourcePrecision(input,raw),rounding:Decimal.ROUND_HALF_UP});
 function amount(value:unknown):Decimal{if(typeof value!=='string'||!/^\d+(\.\d+)?$/u.test(value))return fail('actual nonnegative source amount is unknown, negative or invalid; known zero must be explicit');const n=new Money(value);if(!n.isFinite())return fail('nonfinite source amount');return n;}
 function whole(value:string):Decimal{const n=amount(value);if(!n.isInteger())return fail('actual printed request amount must be a whole dollar');return n;}
 const zero=()=>new Money(0),sum=(values:Decimal[])=>values.reduce((a,b)=>a.plus(b),zero());
 if(![2025,2026].includes(y)||sources.sourceTaxYear!==y||sources.sourceFactsConfirmed!==true||!['J','M'].includes(mode))return fail('confirm actual selected-year J or M household sources');ref(sources.sourceReference);
 if(stable(sources.originalFederalSources)!==stable(snapshotPAMarriedOrdinaryOriginals(input)))return fail('original household snapshot changed; reconfirm actual sources');
 if(input.taxpayer.filingStatus!=='married_filing_jointly'||!input.taxpayer.spouse)return fail('first household method requires actual joint federal originals and both original spouses');
 const people={primary:input.taxpayer.primary,spouse:input.taxpayer.spouse};
 const residency=sources.residencySources===undefined?undefined:calculatePAMarriedResidencySources(input,sources);
 if(!/^\d{9}$/u.test(ssn(people.primary.ssn))||!/^\d{9}$/u.test(ssn(people.spouse.ssn))||ssn(people.primary.ssn)===ssn(people.spouse.ssn))return fail('actual household owners must have distinct complete identities');
 if(input.taxpayer.livedWithSpouseAtAnyTimeDuringYear===false||(!residency&&input.taxpayer.stateResidency!==undefined&&input.taxpayer.stateResidency!=='full-year'))return fail('actual canonical marital/residency facts contradict the living fullresident household');
 const priorHistory=sources.priorYearHistory===undefined?undefined:calculatePAMarriedPriorHistory(input,sources);
 const dependentCount=calculatePAMarriedDependentSources(input,sources);
 const start=`${y}-01-01`,end=`${y}-12-31`;
 const daysInYear=(Date.parse(`${y+1}-01-01T00:00:00Z`)-Date.parse(start+'T00:00:00Z'))/86400000;
 if(sources.owners.length!==2)return fail('exactly two current owner sources required');
 const owners=new Map<Owner,PAMarriedOrdinarySources['owners'][number]>();
 for(const row of sources.owners){
  const tag=row.accountHolder;if(tag!=='primary'&&tag!=='spouse')return fail('actual owner selection is unknown');if(owners.has(tag))return fail('duplicate actual owner source');
  const person=people[tag];if(stable(row.originalTaxpayer)!==stable({firstName:person.firstName,lastName:person.lastName,ssn:person.ssn}))return fail('actual original owner identity is stale');ref(row.sourceReference);
  if(row.factsConfirmed!==true||row.aliveEntireYear!==true||row.marriedAndLivedTogetherEntireYearConfirmed!==true||row.claimedAsDependentOnAnotherReturn!==false||day(row.taxYearFrom)!==start||day(row.taxYearThrough)!==end||day(row.cohabitationFrom)!==start||day(row.cohabitationThrough)!==end)return fail('actual living cohabiting calendar household and dependency facts are incomplete; separated/deceased method unavailable');
  if(row.individualSupportDhsLiability===null||row.individualCourtObligation===null)return fail('actual individual support/DHS/court liability is unknown');
  if(mode==='J'&&(row.individualSupportDhsLiability!==false||row.individualCourtObligation!==false))return fail('actual support/DHS/court liability requires separate PA returns');
  const r=row.residency;ref(r.sourceReference);
  if(!residency&&(r.factsConfirmed!==true||r.domicileState!=='PA'||day(r.domicileFrom)!==start||day(r.domicileThrough)!==end||day(r.paAbodeFrom)!==start||day(r.paAbodeThrough)!==end||r.actualDaysInPA===null||r.actualDaysInPA<=30||r.actualDaysInPA>daysInYear||!/^\d{5}$/u.test(r.dec31SchoolDistrictCode)||r.dec31SchoolDistrictCode==='99999'||!r.dec31SchoolDistrictName.trim()))return fail('actual full-year PA domicile/abode/day/school sources are incomplete; mixed residency needs its successor');
  if (y === 2025 && !residency && !matchesPublishedPASchoolDistrict(r.dec31SchoolDistrictCode, r.dec31SchoolDistrictName)) {
   fail(`reconcile the December 31 school district code and name for the ${tag} owner with the published Pennsylvania directory`);
  }
  const pay=row.payments;ref(pay.sourceReference);ref(pay.priorReturnSourceReference);
  if(sources.paymentSources===undefined&&(pay.allCurrentPaymentsReviewedConfirmed!==true||pay.estimatedPaymentsStatus!=='known_none'||pay.extensionPaymentsStatus!=='known_none'||pay.priorCreditStatus!=='known_none'||pay.originalReceipts.length||!['no_return','not_used','actual_return'].includes(pay.priorReturnStatus)))return fail('actual complete payment history unknown or requires original account/transfer successor');
  owners.set(tag,row);
 }
 const primary=owners.get('primary'),spouse=owners.get('spouse');if(!primary||!spouse)return fail('both actual owner source packets required');
 if (mode === 'J') {
  const sameCode = primary.residency.dec31SchoolDistrictCode === spouse.residency.dec31SchoolDistrictCode;
  const sameName = y === 2025 || normalized(primary.residency.dec31SchoolDistrictName) === normalized(spouse.residency.dec31SchoolDistrictName);
  if (!sameCode || !sameName) return fail('cohabiting original joint household school sources disagree');
 }
 const coverage=sources.coverage;ref(coverage.sourceReference);
 for(const [key,value] of Object.entries(coverage))if(key.endsWith('Confirmed')&&!['allDependentSourcesKnownNoneConfirmed','allCareExpensesAndEmployerBenefitsKnownNoneConfirmed'].includes(key)&&value!==true)return fail('actual complete income/expense/credit/worldwide source review is unknown');
 const localNames=new Set<string>();if(!coverage.localJurisdictions.length)return fail('actual local residence/work obligations are missing');for(const local of coverage.localJurisdictions){ref(local.name);ref(local.sourceReference);const id=normalized(local.name);if(local.separateReturnRequired!==true||localNames.has(id))return fail('actual separate local obligation is unknown or duplicate');localNames.add(id);}
 for(const key of ['form1099Int','form1099Div','form1099B','form1099Nec','form1099Misc','form1099OID','form1099R','form1099DA','scheduleK1','formW2G','form1099G','form1099K','form1099Q','form1099SA','formSSA1099','formRRB1099','rentalProperties','homeSales','savingsBondRedemptions','scheduleK1Form1041','paPassThroughStatements','paScheduleJStatements','paScheduleGLStatements','form6252','form8824','form1095A','donations','form1098'] as const){
  const value=input[key];if(value!==undefined&&(!Array.isArray(value)||value.length))return fail('retained additional income/expense/credit originals require their actual source successor');
 }
 if(input.scheduleF!==undefined||input.cryptoIncome!==undefined||input.form4797!==undefined||input.form6781!==undefined||input.dependentCareBenefits!==undefined)return fail('retained business/benefit sources require their actual successor');
 if(input.dependentCare!==undefined&&sources.care?.status!=='actual_expenses')return fail('retained care originals require their complete actual married source packet');
 const permittedBlocks=new Set(['taxpayer','w2s','eic','standardDeductionFacts','deductionElection','paMarriedOrdinarySources','dependentCare','scheduleBPartThree']);
 const ctc=input.childTaxCredit;
 if (y===2025 && mode==='J' && dependentCount===1 && ctc?.bonaFidePuertoRicoResident===false
     && [ctc.puertoRicoExcludedIncome,ctc.form4563ExcludedIncome].every(v=>amount(v).isZero())
     && (ctc.possessionIncomeExclusion===undefined || amount(ctc.possessionIncomeExclusion).isZero())
     && Object.keys(ctc).every(key=>['bonaFidePuertoRicoResident','puertoRicoExcludedIncome','form4563ExcludedIncome','possessionIncomeExclusion'].includes(key))) {
   permittedBlocks.add('childTaxCredit');
 }
 for(const [key,value] of Object.entries(input))if(value!==undefined&&!permittedBlocks.has(key)&&!(Array.isArray(value)&&value.length===0))return fail('retained '+key+' sources require their actual married-source successor');
 // Legacy scalar state overrides are not actual married return source proof.
 if(input.paResidentReturn!==undefined||input.paNonresidentReturn!==undefined)return fail('retained legacy PA scalar requires its actual married-source reconciliation');
 const timing=sources.timing;ref(timing.sourceReference);const asOf=day(timing.asOfDate),filing=day(timing.filingDate);
 const late = filing > `${y+1}-04-15`;
 const ordinaryLateFamily = y === 2025 && mode === 'J' && !residency && dependentCount === 1
   && input.w2s.length === 1 && !sources.care && !sources.paymentSources && !priorHistory
   && timing.kind === 'expected' && timing.filingExtension === 'none';
 if(asOf<end||filing<`${y+1}-01-01`||(late&&!ordinaryLateFamily)||timing.returnKind!=='original'||(timing.filingExtension!=='none'&&!(sources.paymentSources!==undefined&&timing.filingExtension==='actual_extension'))||timing.paymentExtension!=='none'||(timing.kind!=='filed'&&timing.kind!=='expected')||(timing.kind==='filed'?filing>asOf:filing<asOf))return fail('actual or expected timely original filing sources are incomplete; other dated method unavailable');
 const paymentAccounts=sources.paymentSources===undefined?undefined:calculatePAMarriedPaymentSources(input,sources);
 const aggregates=new Map<Owner,{raw:Decimal;worldwide:Decimal;wh:Decimal;paServices:Decimal;sp:Decimal}>([['primary',{raw:zero(),worldwide:zero(),wh:zero(),paServices:zero(),sp:zero()}],['spouse',{raw:zero(),worldwide:zero(),wh:zero(),paServices:zero(),sp:zero()}]]);
 const aggregate=(tag:Owner)=>{const a=aggregates.get(tag);if(!a)return fail('actual owner aggregate missing');return a;};
 if(!Array.isArray(input.w2s)||!input.w2s.length||sources.wages.length!==input.w2s.length)return fail('complete W2 source coverage, including known zero, is required');
 if (composition === 'estimate') {
  if (!hasPAMarriedWageEstimateOwners(input.w2s)) return fail('the 2026 joint wage estimate requires one current W-2 per earner');
  const noWages = sources.ownerWithNoWages;
  if (input.w2s.length === 1 && (!noWages || input.w2s[0].accountHolder === noWages)) {
   return fail('confirm which spouse had no wages or payroll in 2026');
  }
  if (input.w2s.length === 2 && noWages) return fail('the no-wages selection conflicts with the current W-2s; clear it and confirm both statements');
 }
 const indices=new Set<number>(),identities=new Set<string>(),references=new Set<string>(),reportedW2LocalRows:PAMarriedReportedLocalW2Row[]=[];
 for(const row of sources.wages){
  const index=row.originalIndex,tag=row.accountHolder;if(index===null||index<0||index>=input.w2s.length||indices.has(index)||(tag!=='primary'&&tag!=='spouse'))return fail('unique complete actual wage index/owner coverage required');indices.add(index);ref(row.sourceReference);if(references.has(normalized(row.sourceReference)))return fail('duplicate actual source reference');references.add(normalized(row.sourceReference));
  const w=input.w2s[index],originalWithoutRows=Object.fromEntries(Object.entries(w).filter(([key])=>key!=='stateLocalSources'));
  const checked=W2Schema.strict().safeParse(originalWithoutRows);if(!checked.success||stable(row.original)!==stable(w)||row.sourceTaxYear!==y||w.taxYear!==y||w.accountHolder!==tag||ssn(row.originalRecipientSsn)!==ssn(people[tag].ssn))return fail('actual current original wage owner/year/identity or snapshot is stale');
  if(row.sourceFactsConfirmed!==true||row.currentUncorrectedNonvoidOriginalConfirmed!==true||row.allOriginalBoxesKnownConfirmed!==true||row.ordinaryCashCompensationOnlyConfirmed!==true||row.noPAFederalCompensationDifferencesConfirmed!==true)return fail('actual current original wage status and ordinary classification are unknown');
  const id=stable(semantic(checked.data));if(identities.has(id))return fail('indistinguishable duplicate same-owner original W2s cannot be proved by index/reference');identities.add(id);
  const required=['wages','federalWithheld','socialSecurityWages','socialSecurityTips','allocatedTips','socialSecurityWithheld','medicareWages','medicareWithheld','box10DependentCareBenefits','stateTaxWithheld','stateWages','localWages','localTaxWithheld'] as const;
  for(const key of required)amount(w[key]);
  for(const key of ['box12CodeW','box12CodeD','box12CodeE','box12CodeF','box12CodeG','box12CodeH','box12CodeS','box12CodeT','box12CodeP','box12CodeTP','box12CodeTT','box10DependentCareBenefits','allocatedTips','socialSecurityTips'] as const)if(w[key]!==undefined&&!amount(w[key]).isZero())return fail('nonordinary actual wage difference/benefit source requires its successor');
  if(w.box12CodeQ!==undefined&&amount(w.box12CodeQ).gt(0))return fail('reported combat pay requires its military compensation successor');
  if(w.militaryService?.activeDuty===true)return fail('actual military wage source requires its successor');
  let wh=amount(w.stateTaxWithheld);if(w.stateLocalSources!==undefined){const state=calculateW2StateLocalSources(input,index,w.stateLocalSources);if(state.stateRows.some(s=>s.state!=='PA'))return fail('actual other-state withholding needs its source successor');reportedW2LocalRows.push(...mapPAMarriedLocalW2Boundary(index,tag,w.stateLocalSources,state,coverage.localJurisdictions));wh=sum(state.stateRows.map(s=>new Money(s.withheld)));if(!residency&&!sum(state.stateRows.map(s=>new Money(s.wages))).eq(amount(w.wages)))return fail('actual PA printed state wages differ from complete ordinary wage originals');}
  else if(w.state!=='PA'||!residency&&!amount(w.stateWages).eq(amount(w.wages))||!amount(w.localWages).isZero()||!amount(w.localTaxWithheld).isZero())return fail('actual PA wage/withholding rows need complete source reconciliation');
  if(!row.payroll.length)return fail('actual dated ordinary payroll originals missing');let gross=zero(),pa=zero(),taxable=zero();const payrollRefs=new Set<string>();
  for(const p of row.payroll){ref(p.sourceReference);const key=normalized(p.sourceReference);if(payrollRefs.has(key))return fail('duplicate payroll source reference');payrollRefs.add(key);const date=day(p.paidOn),from=day(p.serviceFrom),through=day(p.serviceThrough);if(date<start||date>end||from<start||through>end||from>through||date<through)return fail('actual dated cash payroll requires its cross-year/deferred source successor');const g=amount(p.grossCompensation),a=amount(p.paServicesCompensation),outside=amount(p.outsidePAServicesCompensation);if(!a.plus(outside).eq(g)||!residency&&!outside.isZero())return fail('first ordinary fullresident source needs actual PA-only service payroll; other-state sources require their successor');if(residency){const calendar=residency.get(tag);if(!calendar)return fail('actual owner calendar missing');const period=calendar.domicilePeriods.find(p=>p.from<=from&&through<=p.through&&p.from<=date&&date<=p.through);if(!period)return fail('actual payroll paid/service window crosses domicile period; no guessed allocation');if(a.gt(0)&&period.daysInPA===0)return fail('positive actual PA service compensation contradicts zero physical presence in its domicile period');const resident=calendar.residentPeriods.some(p=>p.from<=date&&date<=p.through);if(!resident&&['IN','MD','NJ','OH','VA','WV'].includes(period.state)&&a.gt(0))return fail('actual reciprocal-state nonresident wages require their original reciprocity successor');taxable=taxable.plus(resident?g:a);}gross=gross.plus(g);pa=pa.plus(a);}
  if(!gross.eq(amount(w.wages)))return fail('actual source payroll gross does not reconcile original Box1');if(residency){const printed=w.stateLocalSources===undefined?amount(w.stateWages):sum(calculateW2StateLocalSources(input,index,w.stateLocalSources).stateRows.map(s=>new Money(s.wages)));if(!printed.eq(taxable))return fail('actual printed PA Box16 does not reconcile current owner taxable payroll; NRH allocation successor required');}const a=aggregate(tag);a.raw=a.raw.plus(residency?taxable:gross);a.worldwide=a.worldwide.plus(gross);a.wh=a.wh.plus(wh);a.paServices=a.paServices.plus(pa);
 }
 const gifts=new Set<string>(),giftOriginals=new Set<string>();
 for(const tag of ['primary','spouse'] as const){const person=owners.get(tag);if(!person)return fail('actual owner source missing');ref(person.sp.sourceReference);if(person.sp.allWorldwideSourcesCompleteConfirmed!==true)return fail('complete actual worldwide owner SP sources required');
  for(const [line,category] of Object.entries(person.sp.categories)){ref(category.sourceReference);if(category.status==='known_none'){if(category.entries.length)return fail('known-none actual SP category contradicts retained originals');continue;}
   if(category.status!=='entries'||!category.entries.length||line!=='5')return fail('unknown or unsupported actual worldwide SP category requires its source successor');let exact=zero();
   for(const entry of category.entries){ref(entry.sourceReference);const original=entry.original,key=normalized(entry.sourceReference);const originalKey=stable(semantic(original));if(gifts.has(key)||giftOriginals.has(originalKey))return fail('duplicate actual gift source');gifts.add(key);giftOriginals.add(originalKey);if(day(entry.date)<start||day(entry.date)>end||entry.date!==original.date||!amount(entry.amount).eq(amount(original.amount))||original.kind!=='outside_household_gift'||original.donorInHousehold!==false||!original.donorName.trim()||ssn(original.recipientSsn)!==ssn(people[tag].ssn)||entry.notElsewhereConfirmed!==true)return fail('actual outside-household SP gift original identity/date/classification/amount is inconsistent');exact=exact.plus(amount(entry.amount));}
   aggregate(tag).sp=aggregate(tag).sp.plus(exact);
  }
 }
 // The federal household stays joint. Use only the verified account payments in this
 // calculation copy. The original packet remains bound to the untouched federal input.
 let federalInput=input;
 if(paymentAccounts){
  const {paMarriedOrdinarySources:_packet,...household}=input;
  const accounts=[...paymentAccounts.values()];
  federalInput={...household,adjustments:AdjustmentsSchema.parse({
   estimatedTaxPayments:accounts.flatMap(account=>account.estimatedReceipts.map(receipt=>({
    ...receipt,type:'state',state:'PA',application:{taxYear:y,confirmed:true},
   }))),
   priorYearAppliedCredits:accounts.filter(account=>account.creditFromPriorYear.gt(0)).map(account=>({
    sourceTaxYear:y-1,amount:account.creditFromPriorYear.toFixed(),type:'state',state:'PA',
   })),
  })};
 }
 // The 2026 state-only draft never runs the incomplete federal rule pack; the retained-root and
 // coverage gates above establish the complete ordinary federal wage amounts for the estimate.
 const federal=stateOnly?undefined:calculateFederalTax(federalInput),rawTotal=sum([...aggregates.values()].map(a=>a.raw));
 const worldwideTotal=sum([...aggregates.values()].map(a=>a.worldwide));
 if(federal&&!federal.agi.eq(worldwideTotal))return fail('actual federal income/adjustments contradict the complete wages-only household source method');
 if(mode==='M'&&federal?.earnedIncomeCredit.gt(0))return fail('positive actual joint federal EIC needs the separate-PA greater-tax and both-eligible source successor');
 const scheduleDC=calculatePAMarriedCareSources(input,sources,federal,asOf);
 const tags:ReturnOwner[]=mode==='J'?['joint']:['primary','spouse'];
 const dispositionMap = new Map<ReturnOwner, PAMarriedOrdinarySources['dispositions'][number]>();
 if (composition === 'estimate') {
  if (sources.dispositions.some(({remainingPayment}) => remainingPayment.status === 'actual_payment' || remainingPayment.original !== undefined)) {
   return fail('actual remaining payment requires its separate account source method');
  }
 } else {
  if (sources.dispositions.length !== tags.length) return fail('exact actual return disposition coverage is required');
  for (const d of sources.dispositions) {
   const tag = d.accountHolder;
   if (!tags.includes(tag as ReturnOwner) || tag === '' || dispositionMap.has(tag)) return fail('unknown/duplicate actual return disposition');
   ref(d.sourceReference);
   dispositionMap.set(tag, d);
  }
 }
 const ownerTotals=(tag:Owner)=>aggregate(tag),reportedComp=(tag:Owner)=>roundDollar(ownerTotals(tag).raw);
 const jointSp=residency?sum((['primary','spouse'] as const).map(tag=>roundDollar(ownerTotals(tag).worldwide).plus(roundDollar(ownerTotals(tag).sp)))):mode==='J'?roundDollar(rawTotal).plus(roundDollar(sum([...aggregates.values()].map(a=>a.sp)))):sum((['primary','spouse'] as const).map(tag=>reportedComp(tag).plus(roundDollar(ownerTotals(tag).sp))));
 const returns:PAMarriedOrdinaryCoreProjection[]=[];
 for(const tag of tags){const own=tag==='joint'?{raw:rawTotal,wh:sum([...aggregates.values()].map(a=>a.wh)),sp:sum([...aggregates.values()].map(a=>a.sp)),paServices:sum([...aggregates.values()].map(a=>a.paServices))}:ownerTotals(tag);const compensation=roundDollar(own.raw),withheld=roundDollar(own.wh);
  const payments=tag==='joint'?undefined:paymentAccounts?.get(tag);
  const base:PA40Input={taxYear:y,compensation,unreimbursedExpenses:zero(),interest:zero(),dividends:zero(),netBusinessIncome:zero(),netGainOrLoss:zero(),netRentalIncome:zero(),estateTrustIncome:zero(),gamblingIncome:zero(),otherDeductions:zero(),taxForgivenessEligibilityIncome:jointSp,useTax:zero(),stateWithholding:withheld,creditFromPriorYear:payments?.creditFromPriorYear??zero(),estimatedPayments:payments?.estimatedPayments??zero(),extensionPayment:payments?.extensionPayment??zero(),nonresidentTaxWithheld:zero(),refundableCredits:zero(),taxForgivenessCredit:zero(),residentCredit:zero(),otherCredits:zero(),underpaymentPenalty:zero(),lateFilingOrPaymentPenalty:zero(),latePaymentInterest:zero()};
  const before=calculatePA40(base),ownExtra=tag==='joint'?jointSp.minus(compensation):roundDollar(ownerTotals(tag).sp);
  const sp=calculateScheduleSP({taxYear:y,filingCategory:'married',dependents:dependentCount,paTaxableIncome:before.totalPATaxableIncome,nontaxableIncome:ownExtra,additionalEligibilityIncome:tag==='joint'?zero():jointSp.minus(before.totalPATaxableIncome).minus(ownExtra),taxLiability:before.taxLiability,taxPaidToOtherStates:zero()});
  if (composition === 'estimate' && sp.taxForgivenessCredit.gt(0) && sources.neitherSpouseInstitutionalHalfYearConfirmed !== true) {
   return fail(sources.neitherSpouseInstitutionalHalfYearConfirmed === false
    ? 'this estimate does not cover a household outside the Tax Forgiveness residence condition'
    : 'confirm both spouses meet the Tax Forgiveness residence condition');
  }
  const rev=calculateREV1630({taxYear:y,taxLiability:before.taxLiability,withholdingAndCredits:new Money(before.stateWithholding).plus(sp.taxForgivenessCredit).plus(scheduleDC?.credit??zero()),quarterlyEstimatedPayments:payments?.quarterlyEstimatedPayments??[zero(),zero(),zero(),zero()],...(tag==='joint'?{}:priorHistory?.get(tag))});
  // The prior100percentSP exemption is independent of filing history.
  // Without actual prior history, no_return cannot establish prior eligibility.
  const priorQuarterRelief=priorHistory!==undefined&&rev.priorYearTaxAtCurrentRate!==undefined&&rev.totalInterest.isZero()&&rev.quarters.every(q=>q.underpayment.isZero()||q.exception1Met);
  if(payments?.hasEarlyExtensionPayment&&rev.penaltyRequired&&!priorQuarterRelief)return fail('actual early extension payment with underpayment requires its dated-payment successor method');
  if(rev.penaltyRequired&&!priorQuarterRelief)return fail('actual prior exemption/forgiveness eligibility source history is required before a positive penalty; prior-SP worksheet successor unavailable');
  if (late && (before.compensation.lte(33) || before.stateWithholding.lt(before.taxLiability) || rev.penaltyRequired)) {
    return fail('late married return requires all tax to have been paid through wage withholding before the due date');
  }
  // PA-40 IN, p. 42. Even with all tax withheld, the late original owes the $5 filing minimum.
  const pa40=calculatePA40({...base,lateFilingOrPaymentPenalty:late?new Money(5):zero(),taxForgivenessCredit:sp.taxForgivenessCredit,otherCredits:scheduleDC?.credit??zero(),underpaymentPenalty:rev.totalInterest});
  if (composition === 'estimate') {
   // Rev. Proc. 2025-32 §4.06(1): the 3+ child column has the highest MFJ phaseout.
   const completedPhaseout = FEDERAL_2026_INDEXED.eitc.completedPhaseOutMFJ[3];
   const allFederalWagesTaxable = sources.wages.every(row => row.federalBox1Taxability?.status === 'all-taxable'
    && row.originalIndex !== null && row.federalBox1Taxability.originalSha256 === fingerprintPAMarriedWageOriginal(input.w2s[row.originalIndex]));
   const workingCredit: PA2026MarriedWageEstimateResult['workingCredit'] = allFederalWagesTaxable && worldwideTotal.gte(completedPhaseout)
    ? { status: 'not-eligible', reason: 'joint-wages-at-or-above-federal-eic-phaseout', credit: publicOrdinaryMoney(zero()) }
    : { ...pa2026HeldWorkingCredit };
   return { kind: 'pa-2026-married-wage-estimate', taxYear: 2026, workingCredit,
    readiness: pa2026MarriedReviewReadiness(workingCredit.status === 'held'), pa40: {
    totalPATaxableIncome: publicOrdinaryMoney(pa40.totalPATaxableIncome), taxForgivenessCredit: publicOrdinaryMoney(pa40.taxForgivenessCredit),
    netTaxLiability: publicOrdinaryMoney(pa40.netTaxLiability),
    stateWithholding: publicOrdinaryMoney(pa40.stateWithholding), netOverpayment: publicOrdinaryMoney(pa40.netOverpayment),
    totalAmountDue: publicOrdinaryMoney(pa40.totalAmountDue),
   } };
  }
  const d=dispositionMap.get(tag);if(!d)return fail('actual output return source election is missing');
  const refund=whole(d.refundRequested),credit=whole(d.nextYearCreditRequested),codes=new Set<string>();if(d.donations.length>5)return fail('actual donation election exceeds five printed rows');const donations=d.donations.map(row=>{if(!['A','B','C','D','E','F','G','I','J'].includes(row.code)||codes.has(row.code))return fail('unsupported or duplicate actual donation election');codes.add(row.code);const amount=whole(row.amount);if(!amount.gt(0))return fail('actual donation must be positive');return {code:row.code,amount:publicOrdinaryMoney(amount)};});
  if(!refund.plus(credit).plus(sum(donations.map(v=>v.amount))).eq(pa40.netOverpayment))return fail('actual per-return refund/credit/donation election does not reconcile fresh printed overpayment');
  const remaining=d.remainingPayment;ref(remaining.sourceReference);if(pa40.taxDue.isZero()){if(remaining.status!=='no_remaining_tax'||remaining.date!==undefined||remaining.amountAppliedToTax!==undefined||remaining.original!==undefined)return fail('actual zero principal requires explicit no-remaining-tax source');}
  else if(remaining.status!=='expected_payment'||remaining.original!==undefined||day(remaining.date)!==`${y+1}-04-15`||day(remaining.date)<asOf||!amount(remaining.amountAppliedToTax).eq(pa40.taxDue))return fail('actual remaining principal needs explicit source-supported expected April15 amount/date; other payments need actual-account successor');
  const wptc=federal?calculatePAWorkingPennsylvaniansTaxCredit({taxYear:y,paEarnedIncome:own.paServices,federalEarnedIncomeCredit:federal.earnedIncomeCredit,isClaimedAsDependentOnAnotherFederalReturn:false}):undefined,applied=wptc?Decimal.min(wptc.credit,pa40.taxDue):undefined;
  const actualResidency=tag==='joint'?undefined:residency?.get(tag);const school=actualResidency?{dec31SchoolDistrictCode:actualResidency.schoolDistrictCode,dec31SchoolDistrictName:actualResidency.schoolDistrictName}:tag==='spouse'?spouse.residency:primary.residency;
  returns.push({accountHolder:tag,filingChoice:mode as 'J'|'M',schoolDistrictCode:school.dec31SchoolDistrictCode,schoolDistrictName:school.dec31SchoolDistrictName,...(actualResidency?{residency:{status:actualResidency.status,residentPeriods:actualResidency.residentPeriods.map(p=>({...p}))}}:{}),pa40,scheduleSP:sp,...(scheduleDC?{scheduleDC}:{}),rev1630:rev,...(wptc?{workingCredit:wptc}:{}),refundDisposition:{refund:publicOrdinaryMoney(refund),nextYearCredit:publicOrdinaryMoney(credit),donations},...(wptc&&applied?{wptcProcessing:{stage:'department-processing-reference' as const,credit:publicOrdinaryMoney(wptc.credit),creditAppliedToTaxDue:publicOrdinaryMoney(applied),additionalOverpaymentBeforePenalties:publicOrdinaryMoney(Money.max(0,new Money(wptc.credit).minus(pa40.taxDue))),remainingTaxDueBeforePenalties:publicOrdinaryMoney(Money.max(0,new Money(pa40.taxDue).minus(wptc.credit)))}}:{}),penaltyCode:late?'L':rev.totalInterest.gt(0)?'E':null});
 }
 if(mode==='M'&&returns.some(r=>r.pa40.netOverpayment.gt(0))&&returns.some(r=>r.pa40.taxDue.gt(0)))return fail('opposing separate-owner excess/deficit requires actual117.2 account/request source successor; no invented settled cross-offset');
 const commitment=bytesToHex(sha256(new TextEncoder().encode(stable({version:'pa-married-ordinary-return-v1',originals:snapshotPAMarriedOrdinaryOriginals(input),sources:raw}))));
 const audit=new AuditTrail();if(residency)for(const tag of ['primary','spouse'] as const){const own=ownerTotals(tag),calendar=residency.get(tag);if(!calendar)return fail('actual owner calendar missing');audit.record('PA-Married-Residency',tag+'-worldwide','Actual owner worldwide ordinary cash compensation',own.worldwide,'Complete current original Box1 and dated payroll; not limited to PA taxable cash');audit.record('PA-Married-Residency',tag+'-taxable','Actual owner PA taxable ordinary cash compensation',own.raw,'Actual resident-period gross plus nonresident PA services; no day ratio',{status:calendar.status});}for(const row of reportedW2LocalRows)audit.record('PA-Married-Ordinary',`reported-local-${row.originalIndex}-${row.printedRow}`,'Actual reported local withholding; separate local return required',row.withheld,'Actual original W2 local row only; excluded from PA withholding credit',{originalIndex:String(row.originalIndex),printedRow:String(row.printedRow),accountHolder:row.accountHolder});audit.record('PA-Married-Ordinary','source','Complete two-owner original commitment',zero(),'Stable SHA256 binds raw household originals and actual source packet',{sourceCommitment:commitment});
 for(const r of returns){for(const line of [...r.pa40.lines,...r.scheduleSP.lines,...(r.scheduleDC?.lines??[]),...r.rev1630.lines,...(r.workingCredit?.lines??[])])audit.record(line.form,`${r.accountHolder}:${line.line}`,line.description,line.value,line.formula,line.inputs);}
 const pennsylvania:PAMarriedOrdinaryCoreResult={methodVersion:'pa-married-ordinary-return-v1',taxYear:y,filingMode:mode as 'J'|'M',sourceCommitment:commitment,...(federal?{federal:{filingStatus:input.taxpayer.filingStatus,adjustedGrossIncome:publicOrdinaryMoney(federal.agi),earnedIncomeCredit:publicOrdinaryMoney(federal.earnedIncomeCredit)}}:{}),perOwner:(['primary','spouse'] as const).map(tag=>{const a=ownerTotals(tag);return {accountHolder:tag,rawCompensation:publicOrdinaryMoney(a.raw),rawPAWithholding:publicOrdinaryMoney(a.wh),reportedCompensation:publicOrdinaryMoney(reportedComp(tag)),reportedPAWithholding:publicOrdinaryMoney(roundDollar(a.wh)),spOtherIncome:publicOrdinaryMoney(roundDollar(a.sp)),actualPAServiceCompensation:publicOrdinaryMoney(a.paServices)};}),returns,localBoundary:{status:'separate_return_required',jurisdictions:coverage.localJurisdictions.map(l=>l.name),...(reportedW2LocalRows.length?{reportedW2LocalRows}:{})},readiness:{filingEligible:false,formStatus:y===2025?'actual_2025_review_only':'draft_2026_review_only',blockers:[...(residency?['mixed-residency-native-and-paper-unqualified']:[]),'review-only-not-qualified-for-filing','married-native-and-public-export-integration-pending','separate-local-return-required',...(stateOnly?['state-only-source-draft','working-pennsylvanians-tax-credit-held-pending-federal-2026-eic']:[]),...(y===2026?['final-2026-forms-unqualified']:[]),...(federal?.earnedIncomeCredit.gt(0)?['filed-federal1040-copy-required-for-department-processing']:[])]},lines:publicOrdinaryLines(audit.getLines())};
 return {pennsylvania,federal};
}
