/** Source normalization only. Spec: state/pa-ordinary-return-facts.yaml. */
import Decimal from 'decimal.js';
import {ordinarySourcePrecision,publicOrdinaryMoney,publicOrdinaryLines} from "./pa-ordinary-source-precision.js";
import {sha256} from '@noble/hashes/sha2.js';import {bytesToHex} from '@noble/hashes/utils.js';
import {calculateW2StateLocalSources} from '@/engine/forms/w2-state-local.js';
import type {TaxYearInput} from '@/models/inputs.js';import type {CalculatedLine} from '@/models/outputs.js';
import {PAOrdinaryReturnFactsSchema,PA_SP_OTHER_LINES,type PAOrdinaryReturnFacts} from '@/models/pa-ordinary-return-facts.js';
import {PAResidencySourcesSchema} from '@/models/pa-residency.js';import {roundDollar} from '@/utils/decimal.js';import {AuditTrail} from '@/utils/audit.js';
import {currentLocalCivilDate} from '@/utils/civil-date.js';
import {calculatePAResidencySources} from './pa-residency-sources.js';import {calculateScheduleSP} from './pa-schedule-sp.js';import {calculatePAUseTax,getPAUseTaxRate} from './pa-use-tax.js';
import type {PA2026GovernmentUnemploymentContext} from './pa-2026-unemployment-source.js';
const fail=(s:string):never=>{throw new Error('PA ordinary return sources: '+s);};
const ref=(s:string)=>{if(!s.trim())fail('actual source reference is required');};
function money(s:unknown):Decimal{if(typeof s!=='string'||!/^\d+(\.\d+)?$/.test(s))return fail('actual nonnegative amount is missing; known zero must be explicit');const n=new Decimal(s);if(!n.isFinite())return fail('nonfinite source amount');return n;}
function whole(s:string):Decimal{const n=money(s);if(!n.eq(roundDollar(n)))return fail('reported election must be a whole-dollar amount');return n;}
function stable(x:unknown):string{if(Array.isArray(x))return '['+x.map(stable).join(',')+']';if(x&&typeof x==='object')return '{'+Object.entries(x).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';return JSON.stringify(x)??'null';}
function day(s:unknown):string{if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s))return fail('actual calendar date is required');const n=Date.parse(s+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)return fail('actual calendar date is impossible');return s;}
function currentDay(s:string,y:number):void{if(!day(s).startsWith(y+'-'))fail('original source date must be in its actual tax year');}
const normalizedName=(s:string)=>s.trim().replace(/\s+/g,' ').toUpperCase();const ssn=(s:string)=>s.replace(/\D/g,'');
// PA DOR REV-227 (08-26), ordinary property other than vehicles.
const reciprocalUseTaxStates = new Set([
 'AL', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS',
 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'NE', 'NV', 'NJ', 'NM', 'NY', 'NC',
 'ND', 'OH', 'OK', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY',
]);
function owner(o:{accountName:string;accountSsn:string},input:TaxYearInput):void{const t=input.taxpayer.primary;if(normalizedName(o.accountName)!==normalizedName(t.firstName+' '+t.lastName)||!/^\d{9}$/.test(ssn(o.accountSsn))||ssn(o.accountSsn)!==ssn(t.ssn))fail('original account owner identity differs from current taxpayer');}
/** Exclude the PA collector roots and federal Schedule B disclosures, which do not affect PA. */
export function snapshotPAOrdinaryReturnOriginals(input:TaxYearInput):Record<string,unknown>{return structuredClone(Object.fromEntries(Object.entries(input).filter(([key])=>!['paResidencySources','paReciprocitySources','paOrdinaryReturnFacts','paOrdinaryReturnCompletionSources','paLocalEITSources','scheduleBPartThree'].includes(key))));}
type CompletedSP=NonNullable<PAOrdinaryReturnFacts['filing']['claimingHouseholdSP']>;
function replaySP(record:CompletedSP,y:number){ref(record.sourceReference);const o=record.original;if(record.factsConfirmed!==true||o.taxYear!==y||o.allWorldwideSourcesCompleteConfirmed!==true||!o.accountName.trim()||!/^\d{9}$/.test(ssn(o.accountSsn))||o.filingCategory===''||o.dependents===null||o.dependents<0||o.claimedDependentSsns.length!==o.dependents||new Set(o.claimedDependentSsns.map(ssn)).size!==o.dependents||o.claimedDependentSsns.some(s=>!/^\d{9}$/.test(ssn(s))))return fail('completed actual SP source facts are required');const result=calculateScheduleSP({taxYear:y,filingCategory:o.filingCategory,dependents:o.dependents,paTaxableIncome:money(o.paTaxableIncome),nontaxableIncome:money(o.nontaxableIncome),taxLiability:money(o.taxLiability),taxPaidToOtherStates:money(o.residentCredit)});if(!result.forgivenessPercentage.eq(money(o.reportedForgivenessPercentage))||!result.taxForgivenessCredit.eq(money(o.reportedCredit)))fail('completed SP reported forgiveness differs from actual replay');return result;}
export interface PAOrdinaryReturnProjection{
 facts:PAOrdinaryReturnFacts;sourceCommitment:string;methodVersion:'pa-ordinary-return-facts-v1';taxYear:number;paFilingChoice:'S'|'F';paTaxableIncome:Decimal;
 paWithholding:Decimal;estimatedPayments:Decimal;extensionPayment:Decimal;priorCreditCarryforward:Decimal;quarterlyEstimatedPayments:[Decimal,Decimal,Decimal,Decimal];
 hasNonendpointEstimatedPayment:boolean;hasEarlyExtensionPayment:boolean;priorYearPATaxableIncome?:Decimal;priorYearTaxForgivenessCredit?:Decimal;priorYear100PercentForgiveness:boolean;
 spOutsidePAIncome:Decimal;spOtherIncomeByLine:Record<string,Decimal>;spNontaxableIncome:Decimal;spDependentChildren:number;claimedAsDependent:boolean;claimingHouseholdQualifies?:boolean;
 actualPAServiceCompensation:Decimal;useTax:Decimal;timing:PAOrdinaryReturnFacts['timing'];refundRequested:Decimal;nextYearCreditRequested:Decimal;donations:Array<{code:string;amount:Decimal}>;lines:CalculatedLine[];
}
export function calculatePAOrdinaryReturnFacts(input:TaxYearInput,raw:unknown,unemployment?:PA2026GovernmentUnemploymentContext):PAOrdinaryReturnProjection{
 const Money=Decimal.clone({precision:ordinarySourcePrecision(input,raw),rounding:Decimal.ROUND_HALF_UP});
 const localMoney=(value:unknown):Decimal=>new Money(money(value));
 const localWhole=(value:string):Decimal=>new Money(whole(value));
 const parsed=PAOrdinaryReturnFactsSchema.safeParse(raw);if(!parsed.success)return fail('actual source packet shape is incomplete or contains unsupported facts');const facts=parsed.data,y=input.taxpayer.taxYear;
 if(![2025,2026].includes(y)||facts.sourceTaxYear!==y||facts.sourceFactsConfirmed!==true)return fail('confirm complete actual sources for the selected year');ref(facts.sourceReference);
 const actual=input.taxpayer.primary,identity=facts.owner.originalTaxpayer;if(facts.owner.accountHolder!=='primary'||!identity||stable(identity)!==stable({firstName:actual.firstName,lastName:actual.lastName,ssn:actual.ssn}))return fail('original owner identity changed or is missing');
 if(!facts.originalFederalSources||stable(facts.originalFederalSources)!==stable(snapshotPAOrdinaryReturnOriginals(input)))return fail('current originals differ from confirmed snapshot; reconfirm after edits');
 const f=facts.filing;ref(f.sourceReference);if(f.factsConfirmed!==true||f.claimedAsDependentOnAnotherReturn===null)return fail('actual marital and dependency sources are required');
 if(f.maritalStatus!=='unmarried'||f.aliveEntireYear!==true||input.taxpayer.spouse||['married_filing_jointly','married_filing_separately'].includes(input.taxpayer.filingStatus)||!['S','F'].includes(f.choice))return fail('spouse/household/deceased/annualization facts require their actual successor method');
 if(f.choice==='F'&&(!f.finalReturnReason.trim()||f.noPATaxableIncomeNextYearConfirmed!==true))return fail('Final Return requires the actual reason and confirmed no next-year PA taxable income');
 const actualW2Rows=new Map<number,ReturnType<typeof calculateW2StateLocalSources>>();
 for(const [index,w] of input.w2s.entries())if(w.stateLocalSources!==undefined){
  // A present proof is authoritative: unknown or stale rows cannot fall back
  // to a first-row scalar. Complete credit/local eligibility remains separate.
  try{actualW2Rows.set(index,calculateW2StateLocalSources(input,index,w.stateLocalSources));}
  catch{return fail('retained W2 state/local sources need complete actual row-normalized successor evidence');}
 }
 const sourcePacket=(input as TaxYearInput&{paResidencySources?:unknown}).paResidencySources;const income=calculatePAResidencySources(input,sourcePacket,unemployment);const residency=PAResidencySourcesSchema.parse(sourcePacket);
 const asOf=day(facts.timing.asOfDate),filingDate=day(facts.timing.date),timing=facts.timing;
 const today=y===2026?currentLocalCivilDate():asOf;
 const latestActualDate=today<asOf?today:asOf;
 if(y===2026){
  if(residency.wages.some(source=>source.payroll.some(row=>row.paidOn>latestActualDate))){
   return fail('actual payroll payment date cannot exceed the confirmed filing-source observation or current local date');
  }
  const ledgers = [['bank interest', residency.interest], ['cash dividend', residency.dividends ?? []]] as const;
  for (const [kind, sources] of ledgers) {
   if (sources.some(source => source.credits.some(credit => credit.creditedOn > asOf))) {
    return fail(`actual ${kind} credit date cannot exceed the confirmed observation date`);
   }
   if (sources.some(source => source.credits.some(credit => credit.creditedOn > today))) {
    return fail(`actual ${kind} credit date cannot be in the future`);
   }
  }
 }
 if(residency.employeeSources && day(residency.employeeSources.asOfDate)>asOf)return fail("actual employer/expense proof is later than confirmed filing source as-of");
 if(timing.kind===''||(timing.kind==='filed'?filingDate>asOf:filingDate<asOf))return fail('actual filed versus expected filing date contradicts as-of sources');
 if(timing.kind==='filed'&&filingDate>latestActualDate)return fail('actual filed return date is later than the current local observation');
 if(timing.returnKind!=='original'||timing.filingExtension!=='none'||timing.paymentExtension!=='none')return fail('amended/extension timing requires its actual dated successor method');
 if(filingDate<`${y}-01-01`)return fail('filing date predates its source tax year');
 if(y===2026&&timing.kind==='filed'&&filingDate<`${y+1}-01-01`){
  return fail('an original annual filing cannot predate the end of its actual tax year');
 }
 const receiptConfirmations=new Set<string>();
 // Every original is checked against the same owner, year and PA-40 account.
 const recordReceiptConfirmation=(confirmationNumber:string)=>{
  ref(confirmationNumber);
  const confirmation=confirmationNumber.trim().replace(/\s+/g,' ').toUpperCase();
  if(receiptConfirmations.has(confirmation))return fail('duplicate actual payment receipt identity');
  receiptConfirmations.add(confirmation);
 };
 const remaining=timing.remainingTaxPayment;ref(remaining.sourceReference);
 if(remaining.status==='actual_payment'||remaining.status==='expected_payment'){
  const paid=day(remaining.date);localMoney(remaining.amountAppliedToTax);if(paid!==`${y+1}-04-15`)return fail('remaining tax payment needs its actual dated successor method outside the first April15 endpoint');
  if(remaining.status==='actual_payment'){
   if(paid>latestActualDate||!remaining.original)return fail('actual payment receipt cannot be future or missing');owner(remaining.original,input);
   if(remaining.original.taxYear!==y||remaining.original.returnType!=='pa40'||remaining.original.kind!=='balance'||day(remaining.original.date)!==paid||!localMoney(remaining.original.amount).eq(localMoney(remaining.amountAppliedToTax)))return fail('actual original remaining payment identity/date/amount differs');
   recordReceiptConfirmation(remaining.original.confirmationNumber);
  }else if(paid<asOf||remaining.original)return fail('expected payment cannot be past or passed off as an actual receipt');
 }else if(remaining.status!=='no_remaining_tax'||remaining.original||remaining.amountAppliedToTax!==undefined||remaining.date!==undefined)return fail('remaining tax amount/date is unknown or contradicts no-remaining-tax source');
 const payments=facts.payments;if(payments.allPaymentsIncludedConfirmed!==true)return fail('complete actual payment sources are required');
 const quarterly:[Decimal,Decimal,Decimal,Decimal]=[new Money(0),new Money(0),new Money(0),new Money(0)];let estimates=new Money(0),extension=new Money(0);
 let hasNonendpointEstimatedPayment=false,hasEarlyExtensionPayment=false;
 const firstExtensionDate=`${y+1}-01-01`,extensionDueDate=`${y+1}-04-15`;
 const dates=[`${y}-04-15`,`${y}-06-${y===2025?'16':'15'}`,`${y}-09-15`,`${y+1}-01-15`];
 for(const row of payments.rows){ref(row.sourceReference);const o=row.original;owner(o,input);const paid=day(o.date),amount=localMoney(o.amount);if(o.taxYear!==y||o.returnType!=='pa40'||paid>latestActualDate)return fail('actual receipt year/return/date is invalid or future');
  recordReceiptConfirmation(o.confirmationNumber);
  if(o.kind==='estimated'){const installment=row.intendedInstallment;if(installment===null||installment<1||installment>4)return fail('actual installment period is missing');const endpoint=dates[installment-1],previous=installment===1?`${y}-01-01`:dates[installment-2];if(paid>endpoint||(installment===1?paid<previous:paid<=previous))return fail('actual installment date is outside its intended published period; dated successor method required');if(paid!==endpoint)hasNonendpointEstimatedPayment=true;quarterly[installment-1]=quarterly[installment-1].plus(amount);estimates=estimates.plus(amount);}
  else if(o.kind==='extension'){
   if(row.intendedInstallment!==null||paid<firstExtensionDate||paid>extensionDueDate)return fail('actual extension payment requires its separate original kind and a date from January 1 through April 15 after year end');
   extension=extension.plus(amount);
   if(paid<extensionDueDate&&amount.gt(0))hasEarlyExtensionPayment=true;
  }
  else return fail('actual receipt kind must be estimated or extension, not a balance payment');
 }
 let priorIncome:Decimal|undefined,priorForgiveness:Decimal|undefined,prior100=false;const prior=payments.priorReturn;ref(prior.sourceReference);
 if(prior.status==='return'){
  const o=prior.original;
  if(!o||prior.filedConfirmed!==true||prior.fullYearResidentConfirmed!==true)return fail('prior actual filed full-year resident original is required');
  owner(o,input);
  if(o.taxYear!==y-1||o.returnType!=='pa40'||o.residency!=='resident'||!['S','F'].includes(o.filingStatus))return fail('prior original owner/year/filing/residency source is invalid');
  const filedOn=day(o.filedOn);
  if(y===2026){
   if(filedOn<`${y}-01-01`||filedOn>latestActualDate)return fail('actual prior annual PA-40 filing date must follow the prior calendar year and cannot exceed the confirmed or current local observation');
  }else if(filedOn>asOf)return fail('prior original owner/year/filing/residency source is invalid');
  priorIncome=localWhole(o.taxableIncome);priorForgiveness=localWhole(o.taxForgivenessCredit);
  if(prior.completedSP){owner(prior.completedSP.original,input);const sp=replaySP(prior.completedSP,y-1);if(!sp.paTaxableIncome.eq(priorIncome)||!sp.taxForgivenessCredit.eq(priorForgiveness))return fail('prior PA40 and completed SP original amounts differ');prior100=sp.forgivenessPercentage.eq(100);}
 }else if(!['no_return','ineligible'].includes(prior.status)||prior.original||prior.completedSP)return fail('prior return history is unknown or contradictory');
 const carry=payments.priorCredit;ref(carry.sourceReference);let credit=new Money(0);
 if(carry.status==='available'){const p=carry.priorOriginalElection,c=carry.currentOriginalAccount;if(!p||!c||prior.status!=='return')return fail('prior elected credit requires actual prior return and current account originals');owner(p,input);owner(c,input);if(p.taxYear!==y-1||c.taxYear!==y||c.noOffsetsReversalsOrRefundsConfirmed!==true||!localMoney(p.creditElected).eq(localMoney(c.availableCredit)))return fail('actual prior credit election and available account credit must match');credit=localMoney(c.availableCredit);}
 else if(carry.status!=='none'||carry.priorOriginalElection||carry.currentOriginalAccount)return fail('actual carry credit is unknown or contradictory');
 let withholding=new Money(0);for(const [index,w] of input.w2s.entries()){
  const actualRows=actualW2Rows.get(index);
  if(actualRows!==undefined)for(const row of actualRows.stateRows){if(row.state==='PA')withholding=withholding.plus(row.withheld);}
  else{const n=localMoney(w.stateTaxWithheld);if(w.state==='PA')withholding=withholding.plus(n);}
 }for(const b of input.form1099Int){const n=localMoney(b.stateWithheld);if(b.state==='PA')withholding=withholding.plus(n);}for(const d of input.form1099Div){const n=localMoney(d.stateWithheld);if(d.state==='PA')withholding=withholding.plus(n);}
 withholding=withholding.plus(income.businessPAWithholding);
 if(income.oidSources)withholding=withholding.plus(income.oidSources.paWithholding);
 if(income.digitalSources)withholding=withholding.plus(income.digitalSources.paWithholding);
 if(income.retirementSources)withholding=withholding.plus(income.retirementSources.paWithholding);
 if(income.brokerageSources)withholding=withholding.plus(income.brokerageSources.paWithholding);
 const outside=roundDollar(new Money(income.excludedNonPACompensation).plus(income.excludedReciprocalCompensation).minus(income.excludedNonPAEmployeeExpenses).plus(income.excludedNonPAInterest).plus(income.excludedNonPADividends).plus(income.excludedNonPABusinessIncome).plus(Money.max(0,income.brokerageSources?.excludedNonPAGainOrLoss??0)).plus(income.retirementSources?.excludedNonPARetirement??0));let nontax=outside;const other:Record<string,Decimal>={};const spEntries=new Set<string>();
 if(facts.sp.allWorldwideSourcesCompleteConfirmed!==true)return fail('actual worldwide SP income sources are incomplete');
 for(const line of PA_SP_OTHER_LINES){const category=facts.sp.categories[line];ref(category.sourceReference);let exact=new Money(line==='2'?(income.oidSources?.worldwideExemptInterest??'0'):'0');
  if(category.status==='known_none'){if(category.entries.length)return fail('known-none SP category contradicts retained original entries');}
  else if(category.status==='entries'&&category.entries.length){
   for(const entry of category.entries){
    ref(entry.sourceReference);
    currentDay(entry.date,y);
    if(y===2026&&entry.date>latestActualDate)return fail('actual Schedule SP entry date cannot exceed the confirmed filing-source observation or current local date');
    if(entry.notElsewhereConfirmed!==true)return fail('actual SP entry needs no-double-count confirmation');
    const key=normalizedName(entry.sourceReference);
    if(spEntries.has(key))return fail('duplicate original SP source entry across categories');
    spEntries.add(key);
    exact=exact.plus(localMoney(entry.amount));
   }
  }
  else return fail('each actual SP category requires known-none or complete original entries');other[line]=roundDollar(exact);nontax=nontax.plus(other[line]);
 }
 const childIndices=new Set<number>(),childIdentities=new Set<string>();
 const relationships:Record<string,string[]>={natural_child:['CHILD','SON','DAUGHTER','NATURAL CHILD','SON OR DAUGHTER'],adopted_child:['CHILD','SON','DAUGHTER','ADOPTED CHILD','ADOPTED SON','ADOPTED DAUGHTER'],stepchild:['CHILD','STEPCHILD','STEP CHILD','STEPSON','STEPDAUGHTER'],grandchild:['GRANDCHILD','GRAND CHILD','GRANDSON','GRANDDAUGHTER'],foster_child:['FOSTER CHILD','ELIGIBLE FOSTER CHILD']};
 for(const child of f.dependentChildren){
  ref(child.sourceReference);
  const index=child.originalIndex;
  if(child.factsConfirmed!==true||child.federalReturnClaimConfirmed!==true||child.noOtherClaimByAgreementOrDecreeConfirmed!==true
    ||child.relationship===''||index===null||index<0||index>=input.taxpayer.dependents.length||childIndices.has(index)
    ||!child.originalFederalDependent||stable(child.originalFederalDependent)!==stable(input.taxpayer.dependents[index])){
   return fail('actual dependent child qualification and original source identity are required');
  }
  const original=input.taxpayer.dependents[index],childSsn=ssn(original.ssn);
  if(!(relationships[child.relationship]??[]).includes(normalizedName(original.relationship.replace(/[_-]/g,' ')))){
   return fail('PA child relationship contradicts the retained federal original');
  }
  const birthDate=day(original.dateOfBirth);
  if(birthDate>`${y}-12-31`)return fail('actual child birth date is after the tax year');
  if(y===2026&&birthDate>latestActualDate)return fail('actual Schedule SP child birth date cannot exceed the confirmed filing-source observation or current local date');
  if(!/^\d{9}$/.test(childSsn)||childSsn===ssn(actual.ssn)||childIdentities.has(childSsn))return fail('duplicate or invalid actual child identity');
  childIdentities.add(childSsn);
  childIndices.add(index);
 }
 // A federal dependent count alone supplies neither a PA-child qualification nor
 // an exclusion. Every retained original must have one actual relationship source.
 const reviewedIndices=new Set(childIndices),reviewedIdentities=new Set(childIdentities);
 const nonchildRelationships:Record<string,string[]>={parent:['PARENT','MOTHER','FATHER'],grandparent:['GRANDPARENT','GRAND PARENT','GRANDMOTHER','GRANDFATHER'],sibling:['SIBLING','BROTHER','SISTER','HALF BROTHER','HALF SISTER','STEPBROTHER','STEPSISTER','STEP BROTHER','STEP SISTER'],aunt_uncle:['AUNT','UNCLE'],niece_nephew:['NIECE','NEPHEW'],cousin:['COUSIN'],unrelated:['UNRELATED','UNRELATED PERSON'],other_nonchild_relative:['OTHER RELATIVE','OTHER NONCHILD RELATIVE']};
 for(const other of f.otherFederalDependents??[]){
  ref(other.sourceReference);const index=other.originalIndex;
  if(other.factsConfirmed!==true||other.federalReturnClaimConfirmed!==true||other.notAChildOfClaimantConfirmed!==true||other.relationship===''||!other.actualRelationshipDescription.trim()||index===null||index<0||index>=input.taxpayer.dependents.length||reviewedIndices.has(index)||!other.originalFederalDependent||stable(other.originalFederalDependent)!==stable(input.taxpayer.dependents[index]))return fail('actual nonchild relationship qualification and current original source identity are required');
  const original=input.taxpayer.dependents[index],identity=ssn(original.ssn),relationship=normalizedName(original.relationship.replace(/[_-]/g,' '));
  if(!(nonchildRelationships[other.relationship]??[]).includes(relationship))return fail('actual nonchild relationship contradicts the retained federal original');
  if(day(original.dateOfBirth)>`${y}-12-31`)return fail('actual nonchild birth date is after the tax year');
  if(!/^\d{9}$/.test(identity)||identity===ssn(actual.ssn)||reviewedIdentities.has(identity))return fail('duplicate or invalid actual dependent identity');
  reviewedIndices.add(index);reviewedIdentities.add(identity);
 }
 if(input.taxpayer.dependents.length!==reviewedIndices.size)return fail('review every actual federal dependent through its qualified PA child or documented nonchild source method');
 let claimingHouseholdQualifies:boolean|undefined;if(f.claimedAsDependentOnAnotherReturn){if(!f.claimingHouseholdSP)return fail('dependent claimant needs actual completed claiming-household SP');const household=f.claimingHouseholdSP;if(ssn(household.original.accountSsn)===ssn(actual.ssn))return fail('claiming household taxpayer must be another actual taxpayer, not the dependent claimant');if(!household.original.claimedDependentSsns.some(s=>ssn(s)===ssn(actual.ssn)))return fail('actual household SP does not claim this dependent');claimingHouseholdQualifies=replaySP(household,y).forgivenessPercentage.gt(0);}else if(f.claimingHouseholdSP)return fail('claiming-household SP contradicts nondependent source');
 let use = new Money(0);
 const u = facts.useTax;
 ref(u.sourceReference);
 const perPurchaseLocality = u.purchases?.some(purchase => purchase.locality !== undefined || purchase.original.locality !== undefined);
 if (u.status === 'none') {
  if (u.purchases?.length || u.locality || u.classificationConfirmed === true) return fail('no taxable purchases contradicts retained itemized use-tax sources');
 } else if (u.status === 'itemized' && u.classificationConfirmed === true && u.purchases?.length) {
  if (perPurchaseLocality && (y !== 2026 || u.locality !== undefined)) return fail('original locality for each 2026 purchase cannot be combined with a legacy locality');
  if (!perPurchaseLocality && !u.locality) return fail('each purchase requires its actual original locality');
  const seen = new Set<string>();
  let exactUseTax = new Money(0), goods = new Money(0), services = new Money(0), paid = new Money(0);
  const entries = [];
  for (const purchase of u.purchases) {
   ref(purchase.sourceReference);
   ref(purchase.original.receiptNumber);
   currentDay(purchase.date, y);
   const base = localMoney(purchase.taxableAmount), tax = localMoney(purchase.allowableTaxPaid);
   const originalTax = localMoney(purchase.original.taxPaid);
   if (purchase.kind === '' || purchase.date !== purchase.original.date || !base.eq(localMoney(purchase.original.amount))) {
    return fail('actual classified purchase and original date/amount differ');
   }
   if (y === 2026 && purchase.date > latestActualDate) return fail('actual use-tax purchase date cannot be later than the confirmed filing-source as-of date or the current local date');
   const key = normalizedName(purchase.original.receiptNumber);
   if (seen.has(key)) return fail('duplicate original purchase receipt');
   seen.add(key);
   if (perPurchaseLocality) {
    if (!purchase.locality || purchase.locality !== purchase.original.locality) return fail('each purchase requires matching original delivery or use locality');
    const components = purchase.original.taxComponents ?? [];
    if (!originalTax.isZero() && !components.length) return fail('positive original tax requires its verified receipt tax breakdown');
    const seenComponents = new Set<string>();
    let receiptTotal = new Money(0), eligibleTax = new Money(0);
    for (const component of components) {
     const jurisdiction = normalizedName(component.jurisdiction);
     const amount = localMoney(component.amount);
     if (!jurisdiction || !amount.gt(0) || component.kind === '' || component.sourceFactsConfirmed !== true) {
      return fail('verify each original receipt tax component, its jurisdiction, amount and treatment');
     }
     const componentKey = `${component.kind}:${jurisdiction}`;
     if (seenComponents.has(componentKey)) {
      return fail('combine original receipt lines with the same jurisdiction and tax treatment into one total');
     }
     seenComponents.add(componentKey);
     receiptTotal = receiptTotal.plus(amount);
     if (component.kind === 'noncreditable') continue;
     if (component.kind === 'pa_sales_or_use' ? jurisdiction !== 'PA' : !reciprocalUseTaxStates.has(jurisdiction)) {
      return fail('eligible receipt tax requires its matching Pennsylvania or reciprocal state jurisdiction');
     }
     eligibleTax = eligibleTax.plus(amount);
    }
    if (!receiptTotal.eq(originalTax)) return fail('receipt tax breakdown does not match the original total');
    if (!tax.eq(eligibleTax)) return fail('allowable use tax paid does not match the eligible components');
    const liability = base.times(getPAUseTaxRate(y, purchase.locality));
    exactUseTax = exactUseTax.plus(Money.max(0, liability.minus(tax)));
   } else {
    if (y === 2026 && (!originalTax.isZero() || purchase.original.taxComponents !== undefined)) {
     return fail('positive original receipt tax requires its breakdown and actual 2026 per-purchase locality');
    }
    if (purchase.original.taxComponents !== undefined || !tax.eq(originalTax)) {
     return fail('actual classified purchase and original date/amount/tax differ');
    }
    if (purchase.kind === 'goods') goods = goods.plus(base);
    else services = services.plus(base);
    paid = paid.plus(tax);
    entries.push({ taxablePurchaseAmount: base, salesTaxPaid: tax });
   }
  }
  if (u.locality) {
   use = calculatePAUseTax({ taxYear: y, paTaxableIncome: income.totalOrdinaryPATaxableIncome, locality: u.locality,
    taxableItemPurchases: goods, taxableServicePurchases: services, electEstimatedTable: false,
    salesTaxAlreadyPaid: paid, salesTaxAlreadyPaidEntries: entries }).totalUseTaxLiability;
  } else use = roundDollar(exactUseTax);
 } else return fail('actual use-tax purchase classification, locality and originals are required');
 const disposition=facts.disposition;ref(disposition.sourceReference);const refund=localWhole(disposition.refundRequested),next=localWhole(disposition.nextYearCreditRequested);const codes=new Set<string>();
 const donations=disposition.donations.map(d=>{if(d.code==='H')return fail('donation H requires its actual Schedule P successor');if(!['A','B','C','D','E','F','G','I','J'].includes(d.code)||codes.has(d.code))return fail('actual donation code is unsupported or duplicate');codes.add(d.code);const amount=localWhole(d.amount);if(!amount.gt(0))return fail('actual donation must be positive');return {code:d.code,amount};});
 if(donations.length>5||disposition.kind===''||(disposition.kind==='no_overpayment'&&(!refund.eq(0)||!next.eq(0)||donations.length)))return fail('actual overpayment allocation is unknown or contradictory');
 const service=income.actualPAServiceCompensation??residency.wages.reduce((total,row)=>row.payroll.reduce((sum,p)=>sum.plus(localMoney(p.paServicesCompensation)),total),new Money(0));
 const commitment=bytesToHex(sha256(new TextEncoder().encode(stable({version:'pa-ordinary-return-facts-v1',input:snapshotPAOrdinaryReturnOriginals(input),paResidencySources:sourcePacket,paReciprocitySources:(input as TaxYearInput&{paReciprocitySources?:unknown}).paReciprocitySources,facts}))));const audit=new AuditTrail();
 audit.record('PA-Ordinary-Return-Sources','source','Original source commitment',new Money(0),'SHA256 binds current private originals, replayed PA income packets and complete source facts',{sourceCommitment:commitment});
 for(const [line,value] of Object.entries({...other,'6':outside}))audit.record('PA-Ordinary-Return-Sources','SP-'+line,'Reported source eligibility income',value,'Aggregate actual source category once, then report whole dollars');
 audit.record('PA-Ordinary-Return-Sources','estimated-payments','Actual estimated receipts',estimates,'Sum exact current-owner actual receipts with unique semantic identities');audit.record('PA-Ordinary-Return-Sources','use-tax','Actual itemized use tax',use,perPurchaseLocality?'Sum original purchase balances at their verified localities; no inferred locality or scalar override':'Replay actual single-locality worksheet; no inferred locality or scalar override');
 return {facts,sourceCommitment:commitment,methodVersion:'pa-ordinary-return-facts-v1',taxYear:y,paFilingChoice:f.choice as 'S'|'F',paTaxableIncome:income.totalOrdinaryPATaxableIncome,paWithholding:publicOrdinaryMoney(withholding),estimatedPayments:publicOrdinaryMoney(estimates),extensionPayment:publicOrdinaryMoney(extension),priorCreditCarryforward:publicOrdinaryMoney(credit),quarterlyEstimatedPayments:[publicOrdinaryMoney(quarterly[0]),publicOrdinaryMoney(quarterly[1]),publicOrdinaryMoney(quarterly[2]),publicOrdinaryMoney(quarterly[3])],hasNonendpointEstimatedPayment,hasEarlyExtensionPayment,priorYearPATaxableIncome:priorIncome===undefined?undefined:publicOrdinaryMoney(priorIncome),priorYearTaxForgivenessCredit:priorForgiveness===undefined?undefined:publicOrdinaryMoney(priorForgiveness),priorYear100PercentForgiveness:prior100,spOutsidePAIncome:publicOrdinaryMoney(outside),spOtherIncomeByLine:Object.fromEntries(Object.entries(other).map(([line,value])=>[line,publicOrdinaryMoney(value)])),spNontaxableIncome:publicOrdinaryMoney(nontax),spDependentChildren:childIndices.size,claimedAsDependent:f.claimedAsDependentOnAnotherReturn,claimingHouseholdQualifies,actualPAServiceCompensation:publicOrdinaryMoney(service),useTax:publicOrdinaryMoney(use),timing,refundRequested:publicOrdinaryMoney(refund),nextYearCreditRequested:publicOrdinaryMoney(next),donations:donations.map(row=>({...row,amount:publicOrdinaryMoney(row.amount)})),lines:publicOrdinaryLines(audit.getLines())};
}
export function reconcilePAOrdinaryReturnDisposition(projection:PAOrdinaryReturnProjection,reportedOverpayment:Decimal):void{const Money=Decimal.clone({precision:ordinarySourcePrecision(projection.refundRequested,projection.nextYearCreditRequested,projection.donations,reportedOverpayment),rounding:Decimal.ROUND_HALF_UP});const total=projection.donations.reduce((sum,d)=>sum.plus(d.amount),new Money(projection.refundRequested).plus(projection.nextYearCreditRequested));if(!reportedOverpayment.isFinite()||reportedOverpayment.lt(0)||!reportedOverpayment.eq(roundDollar(reportedOverpayment))||!total.eq(reportedOverpayment))fail('actual allocation must reconcile exactly with fresh reported overpayment');}
