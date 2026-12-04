/** Finite employer plan sources: eligible exclusion, Code 1/2 cost recovery, nonresident and part-year sourcing; spec/state/pa-retirement-sources.yaml. */
import Decimal from 'decimal.js';
import {sha256}from '@noble/hashes/sha2.js';import {bytesToHex}from '@noble/hashes/utils.js';
import {Form1099RSchema,type TaxYearInput}from '@/models/inputs.js';
import {PARetirementSourcesSchema}from '@/models/pa-retirement-sources.js';
import type {PAResidencyStatus}from '@/models/pa-residency.js';import type {CalculatedLine}from '@/models/outputs.js';
import {AuditTrail}from '@/utils/audit.js';
import {ordinarySourcePrecision,publicOrdinaryMoney,publicOrdinaryLines}from './pa-ordinary-source-precision.js';
const fail=(message:string):never=>{throw Error('PA actual eligible retirement sources: '+message);};
const ref=(value:string)=>{if(!value.trim())fail('actual source reference is required');};
function stable(value:unknown):string{if(Array.isArray(value))return '['+value.map(stable).join(',')+']';if(value&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';return JSON.stringify(value)??'null';}
function day(value:string):string{if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return fail('actual calendar date is required');const n=Date.parse(value+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value)return fail('impossible actual calendar date');return value;}
const normalized=(value:string)=>value.trim().replace(/\s+/g,' ').toUpperCase();
export interface PARetirementSourcesResult{
 excludedEligibleRetirement:Decimal;paTaxableCompensation:Decimal;spEligibilityIncome:Decimal;paWithholding:Decimal;
 /** Nonresident-period cost-recovery amounts excluded as non-PA-source income (Schedule SP line 6). */
 excludedNonPARetirement:Decimal;
 actualWithholdingSources:Array<{originalIndex:number;taxYear:number;payer:string;payerTin:string;accountReference:string;owner:'primary';state:string;amount:Decimal}>;
 sourceCommitment:string;lines:CalculatedLine[];
}
const planTypes=new Set(['employer_401a_defined_contribution','employer_401a_defined_benefit']);
// Plan-eligibility answers that do not change a Code 1/2 cost-recovery amount once the exclusion is answered away.
const eligibilityOnlyAnswers=new Set(['eligiblePlanConfirmed','writtenPlanConfirmed','separationOldAgeLongServiceBenefitsConfirmed','recurringOrLumpSumRetirementBenefitConfirmed','recurringLifetimePaymentsAvailableConfirmed','noPreretirementDistributionsExceptPermittedContributionsOrDisabilityConfirmed','retirementAgeAndServiceConditionsMetConfirmed','noReturnToServiceWithSponsoringEmployerConfirmed']);
type RetirementResidency = { status: PAResidencyStatus; residentPeriods?: ReadonlyArray<{ from: number; through: number }> };

export function calculatePARetirementSources(input: TaxYearInput, raw: unknown, residency: RetirementResidency): PARetirementSourcesResult {
 return calculateRetirementSources(input, raw, residency, 2025);
}

/** Only eligibility for the independently scoped 2026 estimate. No PA-40 lines or settlement. */
export function calculatePA2026ExcludedPensionForEstimate(input: TaxYearInput, raw: unknown): PARetirementSourcesResult {
 const original = input.form1099R?.[0];
 if (input.taxpayer.taxYear !== 2026 || input.taxpayer.filingStatus !== 'single' || input.taxpayer.stateResidency !== 'full-year' ||
     input.taxpayer.dependents.length || input.w2s.length || input.form1099R?.length !== 1 || !original ||
     original.distributionCode !== '7' || original.state !== undefined || [original.stateWithheld, original.stateTaxWithheld,
       original.stateDistribution, original.localTaxWithheld].some(amount => !/^0+(?:\.0+)?$/u.test(amount ?? ''))) {
  return fail('the 2026 estimate requires one actual full-year resident Code 7 employer pension with no state or local original amounts');
 }
 const result = calculateRetirementSources(input, raw, { status: 'resident' }, 2026);
 if (!result.excludedEligibleRetirement.gt(0)) return fail('the 2026 estimate requires positive actual excluded retirement benefits');
 return result;
}

function calculateRetirementSources(input: TaxYearInput, raw: unknown, residency: RetirementResidency, supportedYear: 2025 | 2026): PARetirementSourcesResult {
 const Money=Decimal.clone({precision:ordinarySourcePrecision(input.form1099R,raw),rounding:Decimal.ROUND_HALF_UP});
 const amount=(value:unknown):Decimal=>{if(typeof value!=='string'||!/^\d+(\.\d+)?$/.test(value))return fail('actual nonnegative amount is required; unknown is not zero');const n=new Money(value);if(!n.isFinite())return fail('nonfinite actual source amount');return n;};
 const zero=()=>new Decimal(0),originals=input.form1099R??[];
 if(raw===undefined&&!originals.length)return {excludedEligibleRetirement:zero(),paTaxableCompensation:zero(),spEligibilityIncome:zero(),paWithholding:zero(),excludedNonPARetirement:zero(),actualWithholdingSources:[],sourceCommitment:'',lines:[]};
 const source=PARetirementSourcesSchema.parse(raw),year=input.taxpayer.taxYear,person=input.taxpayer.primary;
 if(year!==supportedYear||source.sourceTaxYear!==year||source.sourceFactsConfirmed!==true||source.allOriginalRetirementStatementsIncludedConfirmed!==true)return fail('complete actual'+supportedYear+' source confirmations required');ref(source.sourceReference);
 if(input.taxpayer.spouse||['married_filing_jointly','married_filing_separately'].includes(input.taxpayer.filingStatus))return fail('actual primary unmarried method required');
 // PA-40 IN 2025 p.42: resident-period receipts are taxed from all sources, nonresident-period receipts only from PA sources.
 const periods=residency.residentPeriods??[];
 if(residency.status==='part_year'&&!periods.length)return fail('actual part-year resident periods required');
 const residentOn=(date:string)=>{if(residency.status==='resident')return true;if(residency.status==='nonresident')return false;const n=Date.parse(date+'T00:00:00Z')/86400000;return periods.some(p=>p.from<=n&&n<=p.through);};
 const identity={firstName:person.firstName,lastName:person.lastName,ssn:person.ssn,dateOfBirth:person.dateOfBirth};
 if(source.owner.accountHolder!=='primary'||!source.owner.originalTaxpayer||stable(source.owner.originalTaxpayer)!==stable(identity)||!/^\d{9}$/.test(person.ssn.replace(/\D/g,''))||!person.dateOfBirth)return fail('actual taxpayer identity and birth date differ');
 // March1 is certainly after the plan-age birthday for a leap-day birth; February28 stays outside this finite method.
 const birth=day(person.dateOfBirth),planAgeDate=(age:number)=>day(String(Number(birth.slice(0,4))+age)+(birth.endsWith('-02-29')?'-03-01':birth.slice(4)));
 if(source.statements.length!==originals.length)return fail('every current actual original must be covered exactly once');
 let excluded=new Money(0),withheld=new Money(0),compensation=new Money(0),nonPA=new Money(0),earlyRows=0;const used=new Set<number>(),accounts=new Set<string>(),actualWithholdingSources:PARetirementSourcesResult['actualWithholdingSources']=[];
 for(const row of source.statements){
  ref(row.sourceReference);const index=row.originalIndex;
  if(index===null||index<0||index>=originals.length||used.has(index)||row.sourceTaxYear!==year||row.sourceFactsConfirmed!==true||stable(row.owner)!==stable(identity))return fail('current unique source index/year/owner confirmation required');used.add(index);
  const original=originals[index],parsed=Form1099RSchema.safeParse(original);
  if(!parsed.success||stable(parsed.data)!==stable(original)||stable(row.original)!==stable(original)||original.taxYear!==year||original.accountHolder!=='primary'||!original.payer.trim()||!/^\d{9}$/.test(original.payerTin?.replace(/-/g,'')??'')||!original.accountReference?.trim())return fail('current complete original differs from retained source snapshot');
  const account=(original.payerTin??'').replace(/-/g,'')+'|'+normalized(original.accountReference);if(accounts.has(account))return fail('duplicate or corrected current retirement account must be reconciled');accounts.add(account);
  const q=row.qualification,code=original.distributionCode??'',answeredAway=q.retirementAgeAndServiceConditionsMetConfirmed===false||q.eligiblePlanConfirmed===false;
  if(!['1','2','7'].includes(code))return fail('actual nonordinary/basis/local original requires its separate method');
  if(code==='7'&&answeredAway)return fail('actual Code 7 cost recovery requires its separate method');
  // PA-40 IN 2025 p.12-13 Code 1 & 2: taxable by cost recovery unless an eligible plan AND retirement after its age/service conditions.
  const early=code!=='7'&&answeredAway;
  for(const [key,value]of Object.entries(q))if(key.endsWith('Confirmed')&&value!==true&&!(early&&eligibilityOnlyAnswers.has(key)))return fail('actual eligible retirement qualification incomplete: '+key);
  if(code!=='7'&&!early)return fail('actual eligible Code 1 or 2 exclusion requires its separate method');
  const age=q.normalRetirementAge,ageKnown=age!==null&&Number.isInteger(age)&&age>0&&age<=120;
  if(!planTypes.has(q.planType)||(!ageKnown&&!(early&&q.eligiblePlanConfirmed===false)))return fail('other actual plan or age/service method required');
  ref(q.planSource.sourceReference);ref(q.administrator.sourceReference);ref(q.formerEmployer.sourceReference);
  if(!q.formerEmployer.name.trim()||!/^\d{9}$/.test(q.formerEmployer.ein.replace(/-/g,'')))return fail('actual sponsoring former employer required');
  if(input.w2s.some(w=>w.accountHolder!=='spouse'&&(normalized(w.employer.name)===normalized(q.formerEmployer.name)||w.employer.ein.replace(/-/g,'')===q.formerEmployer.ein.replace(/-/g,''))))return fail('current sponsoring-employer service requires its actual successor');
  const retired=day(q.actualRetirementDate),distributed=day(q.distributionDate);
  if((!early&&retired<planAgeDate(age??0))||distributed<retired||!distributed.startsWith(year+'-')||(original.distributionDate!==undefined&&day(original.distributionDate)!==distributed))return fail('actual distribution and retirement chronology contradict eligible age/service');
  if(early&&q.retirementAgeAndServiceConditionsMetConfirmed===false&&ageKnown&&retired>=planAgeDate(age))return fail('actual separation on or after the plan retirement age contradicts the unmet age/service answer');
  const ordinaryKeys=new Set(['taxYear','payer','payerTin','accountReference','accountHolder','grossDistribution','taxableAmount','federalWithheld','stateWithheld','stateTaxWithheld','state','stateDistribution','localTaxWithheld','locality','employeeContributions','distributionCode','distributionDate']);
  for(const [key,value]of Object.entries(original)){
   if(ordinaryKeys.has(key)||value===undefined||value===false)continue;
   if(value===true||typeof value!=='string'||!/^0+(\.0+)?$/.test(value))return fail('retained special original field needs its actual method: '+key);
  }
  if(!amount(original.employeeContributions).isZero()||(!early&&(!amount(q.paEmployeeContributions).isZero()||!amount(q.priorRecoveredContributions).isZero()))||!amount(original.localTaxWithheld).isZero()||original.locality?.trim())return fail('actual nonordinary/basis/local original requires its separate method');
  const gross=amount(original.grossDistribution);if(!amount(original.taxableAmount).eq(gross))return fail('actual federal pension taxability/basis needs its separate method');amount(original.federalWithheld);
  const first=amount(original.stateWithheld),alias=amount(original.stateTaxWithheld);if(first.gt(0)&&alias.gt(0)&&!first.eq(alias))return fail('actual withholding aliases conflict');const actual=first.gt(0)?first:alias,w=row.withholding;ref(w.sourceReference);
  if(!amount(w.amount).eq(actual)||w.state!==(original.state??''))return fail('actual original withholding amount or jurisdiction differs');
  if(original.state!==undefined&&original.state!=='PA')return fail('other state retirement withholding requires its source successor');
  if(original.state==='PA'){if(!amount(original.stateDistribution).eq(gross))return fail('actual state distribution requires its source successor');}
  else if(!actual.isZero()||!amount(original.stateDistribution).isZero())return fail('positive original state amount lacks actual jurisdiction');
  if(actual.gt(0)&&(w.actuallyWithheldConfirmed!==true||w.notRefundedTransferredOrCreditedElsewhereConfirmed!==true))return fail('actual positive PA remittance and no refund/offset proof required');
  if(!early)excluded=excluded.plus(gross);
  else{
   // PA-40 IN 2025 p.13 Tip 1: adjusted basis = contributions less previous distributions and unrepaid loans; Box 1 less basis is compensation.
   earlyRows++;const basis=Money.max(0,amount(q.paEmployeeContributions).minus(amount(q.priorRecoveredContributions))),taxable=Money.max(0,gross.minus(basis));
   if(residentOn(distributed))compensation=compensation.plus(taxable);
   else{
    // TRC 301(k) and the PA PIT Guide "Retirement Income": no PA services or PA-resident contributions, or 4 U.S.C. 114 periodic payments.
    const s=row.nonresidentSourcing;if(!s)return fail('nonresident-period early distribution requires its PA-source allocation method');ref(s.sourceReference);
    if(!((s.noPAServicesForSponsoringEmployerConfirmed===true&&s.noContributionsWhilePAResidentConfirmed===true)||s.substantiallyEqualPeriodicPaymentsConfirmed===true))return fail('nonresident-period early distribution requires its PA-source allocation method');
    nonPA=nonPA.plus(taxable);
   }
  }
  withheld=withheld.plus(actual);actualWithholdingSources.push({originalIndex:index,taxYear:year,payer:original.payer,payerTin:original.payerTin??'',accountReference:original.accountReference,owner:'primary',state:original.state??'',amount:publicOrdinaryMoney(actual)});
 }
 const sourceCommitment=bytesToHex(sha256(new TextEncoder().encode(stable({version:'pa-eligible-retirement-v1',year,identity,originals,raw})))),audit=new AuditTrail();
 audit.record('PA-Eligible-Retirement','excluded','Actual eligible retirement benefits',publicOrdinaryMoney(excluded),'Written eligible employer plan plus actual retirement after plan age/service; excluded PA compensation and SP eligibility');
 if(earlyRows){
  audit.record('PA-Eligible-Retirement','cost-recovery-compensation','Code 1/2 cost-recovery PA compensation',publicOrdinaryMoney(compensation),'Resident-period Box1 less max(0, contributions less previous distributions and unrepaid loans), floor0; PA-40 line1a');
  audit.record('PA-Eligible-Retirement','nonresident-excluded','Nonresident-period cost-recovery amount excluded',publicOrdinaryMoney(nonPA),'No PA services or PA-resident contributions, or 4 U.S.C. 114 periodic payments; non-PA-source, Schedule SP line6');
 }
 audit.record('PA-Eligible-Retirement','withholding','Actual PA original retirement withholding',publicOrdinaryMoney(withheld),'Exact current original Box14 counted once after remittance/no refund proof',{sourceCommitment});
 return {excludedEligibleRetirement:publicOrdinaryMoney(excluded),paTaxableCompensation:publicOrdinaryMoney(compensation),spEligibilityIncome:zero(),paWithholding:publicOrdinaryMoney(withheld),excludedNonPARetirement:publicOrdinaryMoney(nonPA),actualWithholdingSources,sourceCommitment,lines:publicOrdinaryLines(audit.getLines())};
}
