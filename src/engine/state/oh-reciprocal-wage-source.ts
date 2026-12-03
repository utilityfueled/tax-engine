/** Spec: state/oh-reciprocal-wage-sources.yaml. Actual sources, never a deduction override. */
import Decimal from 'decimal.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { TaxYearInput } from '@/models/inputs.js';
import type { TaxReturnResult } from '@/models/outputs.js';
import type { OhioResidentReturnInput } from './oh-return.js';
import type { OhioResidencyFacts } from '@/models/ohio-residency.js';
import { ohioNrcCategories } from '@/models/ohio-residency.js';
import { Ohio2025ReciprocalWageSourcesSchema } from '@/models/ohio-reciprocal-wage-sources.js';
import { latePACommuterRefundAccount, OHIO_LATE_W2_REFUND, OHIO_LATE_PA_COMMUTER_REFUND } from './oh-late-ordinary-w2-refund.js';
import { calculateW2StateLocalSources } from '@/engine/forms/w2-state-local.js';
import { calculateOhioITNRC } from './oh-it-nrc.js';
import { buildOhioPaymentSource } from './oh-payment-source.js';
function stable(value: unknown): unknown {
  if (Decimal.isDecimal(value)) return value.toString();
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>[k,stable(v)]));
  return value;
}
const digest = (v:unknown) => bytesToHex(sha256(new TextEncoder().encode(JSON.stringify(stable(v)))));
const identity = (v:string) => v.replace(/\s+/g,'').toUpperCase();
const tin = (v:string) => v.replace(/\D/g,'');
function fail(message:string):never {throw new Error(`Ohio actual reciprocal wage sources: ${message}`);}
function day(value:string):number {
  const n=Date.parse(value+'T00:00:00Z');
  if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value)fail('actual valid source date required');
  return n;
}
/** Unforgeable local context; private originals stay in a WeakMap, not audit output. */
export interface OhioReciprocalWageContext {readonly methodId:'ohio-2025-pa-employee-reciprocity-v1';readonly sourceCommitment:string}
const paymentProjectionKeys = ['paymentSourceDigest','residencySourceDigest','paymentMethodVersion','paymentTiming','paymentTaxCoverage','paymentDatedSource','priorYearTaxLiability','priorYearTimelyFiled','estimatedPaymentSchedule','computeUnderpaymentPenalty'] as const;
const zeroCashKeys = ['useTax','refundableCredits','donations','creditCarryforward','latePaymentInterest','amendedPriorOverpayment','underpaymentPenalty','refundableHistoricPreservationCredit','refundableJobCreationCredit','passThroughEntityCredit','refundableMotionPictureCredit','filmTheaterCapitalImprovementCredit','ventureCapitalCredit','estimatedPayments'] as const;
interface Stored {factsDigest:string;federalAgi:string;deduction:string;withholding:string;derivedFacts:OhioResidencyFacts;paymentProjectionDigest:string}
const contexts=new WeakMap<OhioReciprocalWageContext,Stored>();
export function readOhioReciprocalWageSource(context:OhioReciprocalWageContext,facts:OhioResidencyFacts,federalAgi:Decimal|string|number,projection?:OhioResidentReturnInput){
  const stored=contexts.get(context);
  if(!stored||stored.factsDigest!==digest(facts)||!new Decimal(stored.federalAgi).eq(federalAgi))fail('actual original context is missing stale or mismatched');
  if(projection){
    const actual=Object.fromEntries(paymentProjectionKeys.map(key=>[key,projection[key]]));
    if(digest(actual)!==stored.paymentProjectionDigest)fail('actual finite payment identity chronology or method projection changed');
    for(const key of zeroCashKeys){
      const value=projection[key];
      // Absence is allowed only because this actual finite cohort independently
      // establishes zero/no claim; a supplied different cash amount never binds.
      if(value===undefined)continue;
      if(value===null||(!Decimal.isDecimal(value)&&typeof value!=='string'&&typeof value!=='number'))fail('actual known-zero finite cash projection required');
      let amount:Decimal;try{amount=new Decimal(value);}catch{return fail('actual known-zero finite cash projection required');}
      if(!amount.isFinite()||!amount.isZero())fail('actual finite cash projection differs from current original zero/no-claim facts');
    }
  }
  return {federalAgi:new Decimal(stored.federalAgi),deduction:new Decimal(stored.deduction),withholding:new Decimal(stored.withholding),nrcFacts:structuredClone(stored.derivedFacts)};
}
/** Finite primary single full-year PA employee method. Other cohorts remain guarded. */
export function calculateOhioReciprocalWageSource(input:TaxYearInput,result:TaxReturnResult,facts:OhioResidencyFacts):OhioReciprocalWageContext {
  return calculateOhioReciprocalWageSourceWithPayment(input, result, facts).context;
}

/** Spec: state/pa-oh-reciprocal-pairs.yaml#employer-entity-2025. Line 14 (2025 IT 1040 booklet p.20) excludes only a
 * 20%-or-more owner of a pass-through employer; an ordinary employee of any employer form qualifies. */
function admitReciprocalEmployerEntity2025(entity:{entityType:string;notPassThroughOrPEOConfirmed?:true;notPEOConfirmed?:true;employeeOwnership?:string}){
  const passThrough=entity.entityType==='pass_through_entity'||entity.entityType==='pass_through_20_percent_owner';
  if(entity.entityType==='pass_through_20_percent_owner'||(passThrough&&entity.employeeOwnership==='owner_20_percent_or_more'))fail('compensation of a 20 percent or more owner of a pass-through employer is not reciprocity compensation on Schedule of Adjustments line 14 and needs the pass-through owner method');
  if(entity.entityType==='c_corporation'){if(entity.notPassThroughOrPEOConfirmed!==true&&entity.notPEOConfirmed!==true)fail('confirm that the C corporation W2 employer is not a PEO');return;}
  if(entity.notPassThroughOrPEOConfirmed!==undefined||entity.notPEOConfirmed!==true||!entity.employeeOwnership)fail('confirm the employee ownership of the employer and that the W2 employer is not a PEO');
  if(!passThrough&&entity.employeeOwnership!=='not_owner')fail('a government or tax-exempt employer has no owners; the employee ownership must be not_owner');
}

/** Return the freshly validated payment projection for the current Ohio adapter invocation. */
export function calculateOhioReciprocalWageSourceWithPayment(taxInput:TaxYearInput,result:TaxReturnResult,facts:OhioResidencyFacts) {
  const {scheduleBPartThree:_disclosure,...input}=taxInput;
  const parsed=Ohio2025ReciprocalWageSourcesSchema.safeParse(facts.reciprocalWageSources);
  if(!parsed.success)fail('complete confirmed current ordinary employee originals required');
  const source=parsed.data,person=input.taxpayer.primary,owner=facts.owners[0];
  // Spec: state/pa-oh-reciprocal-pairs.yaml#pair-two-ohio-employers-2025. Every current W-2 is one employer with its own
  // originals, including an employer that withheld no Ohio tax: its Ohio compensation is still reciprocity wages.
  const employers=[{w2Index:0,originalW2:source.originalW2,employerEntityOriginal:source.employerEntityOriginal,serviceOriginal:source.serviceOriginal,payrollRows:source.payrollRows},...(source.additionalEmployers??[])];
  // Spec: state/oh-pa-reciprocal-outside-w2.yaml (was pa-oh-reciprocal-pairs.yaml#non-ohio-w2-2025). Line 14 deducts
  // Ohio-earned compensation only (booklet p.20); a W2 for work outside Ohio stays in Ohio AGI and the IT NRC credits it.
  // Each such W2 is listed once in outsideOhioW2s; the Ohio W2s come first, in order, each with its employer originals.
  const outside=source.outsideOhioW2s??[];
  const hasOhioRow=(w2:TaxYearInput['w2s'][number])=>(w2.stateLocalSources?.stateRows.map(row=>row.state)??[w2.state]).includes('OH');
  if(input.w2s.some((w2,index)=>!hasOhioRow(w2)&&!outside.some(listed=>listed.w2Index===index)))fail('a W2 with no Ohio row (pay for work outside Ohio) must be listed with its work state and the confirmation that all its services were outside Ohio (outsideOhioW2s)');
  if(input.taxpayer.taxYear!==2025||result.taxYear!==2025||facts.taxYear!==2025||input.taxpayer.filingStatus!=='single'||input.taxpayer.spouse||facts.owners.length!==1||owner?.accountHolder!=='primary'||owner.status!=='nonresident'||input.w2s.length!==employers.length+outside.length||employers.some((employer,index)=>employer.w2Index!==index)||outside.some((listed,index)=>listed.w2Index!==employers.length+index))fail('only current2025 single primary full-year PA employee admitted, with one employer original per current W2 in order (the Ohio W2s first), then each W2 for work outside Ohio');
  if(facts.businessSources||facts.allFederalSourcesIncludedConfirmed!==true||facts.noBusinessIncomeConfirmed!==true)fail('complete nonbusiness income inventory required');
  if(source.sourceTaxYear!==2025||source.accountHolder!=='primary')fail('current2025 primary employee source required');
  if(digest(source.originalTaxpayer)!==digest({firstName:person.firstName,lastName:person.lastName,ssn:person.ssn}))fail('current actual full W2 owner year or identity differs');
  // Spec state/oh-pa-reciprocal-bank-interest.yaml#reciprocal-2025-bank-interest: ordinary bank interest (Form 1099-INT box 1
  // only) of a PA domiciliary stays in Ohio AGI after line 14 (which takes compensation only, booklet p.20) and is not
  // allocable to Ohio (R.C. 5747.20(B)(6)), so the IT NRC credits all of it.
  const interestForms=input.form1099Int??[];
  for(const form of interestForms){
    if(form.taxYear!==2025||form.accountHolder!=='primary'||!new Decimal(form.interestIncome).isFinite()||new Decimal(form.interestIncome).isNegative()
      ||(['earlyWithdrawalPenalty','usSavingsBondInterest','federalWithheld','foreignTaxPaid','taxExemptInterest','privateActivityBondInterest','stateWithheld'] as const).some(key=>!new Decimal(form[key]??'0').isZero()))
      fail('a 1099-INT on the 2025 PA reciprocal claim admits Box 1 bank interest only (savings bond, tax-exempt and other boxes need their own Ohio methods)');
  }
  const interest=interestForms.reduce((sum,form)=>sum.plus(form.interestIncome),new Decimal(0));
  const nonwageArrays=['form1099Div','form1099B','form1099DA','form1099Nec','form1099Misc','form1099G','form1099OID','formW2G','form1099K','form1099C','form1099Q','form1099R','form1099SA','formSSA1099','formRRB1099','scheduleK1','scheduleK1Form1041','rentalProperties','homeSales','form6252','form8814','form8824','savingsBondRedemptions'] as const;
  if(nonwageArrays.some(key=>(input[key]?.length??0)>0)||input.scheduleC||input.scheduleF||input.netOperatingLoss||input.form172||input.cryptoIncome||input.form4797||input.form6781||input.form4137||input.form8919||input.socialSecurityLumpSumElection||input.royaltyPropertySources||input.adjustments)fail('retained other income originals need their separate source composition even when zero or cancelling');
  if(Object.entries(input).some(([key,value])=>/^(?:form|schedule)/.test(key)&&key!=='form1099Int'&&value!==undefined&&value!==null&&(!Array.isArray(value)||value.length>0)))fail('other retained form or schedule originals require separate composition');
  const domicile=source.domicileOriginal;
  const periods=owner.periods;
  if(domicile.sourceTaxYear!==2025||domicile.accountHolder!=='primary'||domicile.domicileState!=='PA')fail('actual primary ordinary corporation and reciprocal domicile proof required');
  if(periods.length!==1||periods[0]?.from!=='2025-01-01'||periods[0]?.to!=='2025-12-31'||periods[0]?.domicileState!=='PA'||domicile.from!=='2025-01-01'||domicile.to!=='2025-12-31'||identity(domicile.name)!==identity(person.firstName+' '+person.lastName)||tin(domicile.ssn)!==tin(person.ssn))fail('complete actual current PA domicile originals differ');
  const paymentOriginal = input.ohioPayments;
  const payments = buildOhioPaymentSource(input, paymentOriginal);
  if ((payments.methodVersion === OHIO_LATE_W2_REFUND || payments.methodVersion === OHIO_LATE_PA_COMMUTER_REFUND)
    && !latePACommuterRefundAccount(input, payments.facts)) fail('late reciprocal refund requires one ordinary W-2 and no other income sources');
  if(payments.facts.remainingTaxPayment.status!=='no_remaining_tax'||payments.facts.paymentRows.length||!payments.estimatedPayments.isZero()||!payments.useTax.isZero()||!payments.creditCarryforward.isZero()||!payments.donations.isZero()||!payments.latePaymentInterest.isZero())fail('actual zero remaining-tax and complete account/refund elections required');
  if(day(domicile.documentDate)>day(payments.asOfDate)||day(domicile.documentDate)<day('2025-01-01'))fail('actual documentary evidence must exist by current as-of');
  const values=employers.flatMap(employer=>[employer.serviceOriginal.totalCompensation,...employer.payrollRows.flatMap(row=>[row.wages,row.ohioWithheld])]).concat(input.w2s.map(w2=>w2.wages));
  const integerDigits=Math.max(...values.map(v=>v.split('.')[0]?.length??1)),scale=Math.max(...values.map(v=>v.split('.')[1]?.length??0));
  const D=Decimal.clone({precision:Math.max(100,integerDigits+scale+String(employers.reduce((n,employer)=>n+employer.payrollRows.length,0)).length+32)});
  let wages=new D(0),withheld=new D(0),boxOne=new D(0);const ids=new Set<string>(),documents=new Set<string>(),employerTins=new Set<string>();
  for(const employer of employers){
    const w2=input.w2s[employer.w2Index];
    if(!w2||digest(employer.originalW2)!==digest(w2)||w2.accountHolder!=='primary'||w2.taxYear!==2025)fail('current actual full W2 owner year or identity differs');
    const actual=calculateW2StateLocalSources(input,employer.w2Index,w2.stateLocalSources);
    const ohio=actual.stateRows.find(row=>row.state==='OH'),pa=actual.stateRows.find(row=>row.state==='PA');
    // The original-row validator already requires finite nonnegative source strings.
    // PA cash remains separate; this finite method admits at most two significant decimal places.
    // Spec: state/pa-oh-reciprocal-pairs.yaml#ohio-row-only-2025. The Ohio row carries Box 1; a PA row is optional (an
    // employer that withheld Ohio in error often has none) and, when printed, is PA compensation: Box 1 plus the elective
    // deferrals of Box 12 D, E, G and S (PA-40 IN, Line 1a; F is refused below).
    const deferrals=(['box12CodeD','box12CodeE','box12CodeG','box12CodeS'] as const).reduce((sum,key)=>sum.plus(w2[key]??'0'),new D(0));
    if(actual.stateRows.length!==(pa?2:1)||!ohio||actual.localRows.length||!ohio.wages.eq(w2.wages)||(pa&&(pa.withheld.decimalPlaces()>2||!pa.wages.eq(new D(w2.wages).plus(deferrals)))))fail('complete actual PA/OH wage rows and no local reporting required: one OH row equal to Box 1 and at most one PA row equal to Box 1 plus Box 12 elective deferrals');
    if(w2.militaryService||!/^\d{9}$/.test(tin(w2.employer.ein)))fail('actual ordinary employer TIN and nonspecial services required');
    if(employerTins.has(tin(w2.employer.ein)))fail('each current W2 must be a distinct actual employer');employerTins.add(tin(w2.employer.ein));
    for(const key of ['federalWithheld','socialSecurityWages','socialSecurityWithheld','medicareWages','medicareWithheld'] as const){
      const value=w2[key];if(value===undefined||!new Decimal(value).isFinite()||new Decimal(value).isNegative())fail('actual modeled original W2 boxes including known zero are required');
    }
    // Spec state/oh-w2-box12-retirement-codes.yaml#reciprocal-2025: elective deferrals (D, E, G, S) are already outside box 1
    // and designated Roth amounts (AA, BB) already inside it, so line 1 and line 14 stay box 1; they only need known amounts.
    for(const key of ['box12CodeD','box12CodeE','box12CodeG','box12CodeS','box12CodeAA','box12CodeBB'] as const){
      const value=w2[key];if(value===undefined||!new Decimal(value).isFinite()||new Decimal(value).isNegative())fail('actual known nonnegative W2 box 12 deferral amounts required');
    }
    for(const key of ['socialSecurityTips','allocatedTips','box10DependentCareBenefits','box12CodeW','box12CodeF','box12CodeH','box12CodeEE','box12CodeT'] as const){
      const value=w2[key];if(value===undefined||!new Decimal(value).isZero())fail('actual all-box known zero and ordinary compensation classification required');
    }
    if(w2.box12CodeQ!==undefined&&new Decimal(w2.box12CodeQ).gt(0))fail('reported combat pay requires its separate military compensation method');
    if((w2.box12CodeP!==undefined&&!new Decimal(w2.box12CodeP).isZero())||w2.box12CodeTP!==undefined||w2.box12CodeTT!==undefined||(w2.treasuryTippedOccupationCodes?.length??0)>0)fail('special compensation needs its separate source method');
    const entity=employer.employerEntityOriginal,services=employer.serviceOriginal;
    if(services.sourceTaxYear!==2025||services.accountHolder!=='primary'||entity.sourceTaxYear!==2025)fail('actual primary ordinary corporation and reciprocal domicile proof required');
    admitReciprocalEmployerEntity2025(entity);
    for(const original of [entity,services])if(original.from!=='2025-01-01'||original.to!=='2025-12-31'||tin(original.employerTin)!==tin(w2.employer.ein))fail('complete full-year employer identity and ordinary services required');
    if(identity(entity.employerName)!==identity(w2.employer.name))fail('current actual employer entity differs');
    for(const original of [entity,services])if(day(original.documentDate)>day(payments.asOfDate)||day(original.documentDate)<day('2025-01-01'))fail('actual documentary evidence must exist by current as-of');
    let employerWages=new D(0),employerWithheld=new D(0),next=day('2025-01-01');
    for(const row of [...employer.payrollRows].sort((a,b)=>a.servicePeriodFrom.localeCompare(b.servicePeriodFrom))){
      const id=identity(row.sourceId),document=identity(row.sourceReference);
      if(ids.has(id)||documents.has(document))fail('duplicated actual payroll identity');ids.add(id);documents.add(document);
      const from=day(row.servicePeriodFrom),to=day(row.servicePeriodTo),paid=day(row.paymentDate);
      if(row.sourceTaxYear!==2025||row.accountHolder!=='primary'||row.serviceState!=='OH')fail('actual payroll owner year and Ohio services required');
      if(from!==next||to<from||row.servicePeriodTo>'2025-12-31'||row.paymentDate<'2025-01-01'||row.paymentDate>'2025-12-31'||paid<from||paid<to||tin(row.employerTin)!==tin(w2.employer.ein))fail('actual unique payroll periods dates and employer must reconcile');
      next=to+86400000;employerWages=employerWages.plus(row.wages);employerWithheld=employerWithheld.plus(row.ohioWithheld);
    }
    if(next!==day('2026-01-01')||!employerWages.eq(w2.wages)||!employerWages.eq(services.totalCompensation)||!employerWithheld.eq(ohio.withheld.toFixed()))fail('complete actual payroll wages and withholding do not reconcile original W2');
    wages=wages.plus(employerWages);withheld=withheld.plus(employerWithheld);boxOne=boxOne.plus(w2.wages);
  }
  let outsideWages=new D(0);
  for(const listed of outside){
    const w2=input.w2s[listed.w2Index];
    if(!w2||hasOhioRow(w2)||digest(listed.originalW2)!==digest(w2)||w2.accountHolder!=='primary'||w2.taxYear!==2025)fail('a W2 listed for work outside Ohio must be the current primary W2 with no Ohio row');
    const actual=calculateW2StateLocalSources(input,listed.w2Index,w2.stateLocalSources);
    const deferrals=(['box12CodeD','box12CodeE','box12CodeG','box12CodeS'] as const).reduce((sum,key)=>sum.plus(w2[key]??'0'),new D(0));
    const [row]=actual.stateRows;
    // The work state is the one printed row; a PA row is PA compensation (Box 1 plus elective deferrals, PA-40 IN line 1a).
    if(listed.workState==='OH'||actual.localRows.length||actual.stateRows.length!==1||row?.state!==listed.workState||(row.state==='PA'&&!row.wages.eq(new D(w2.wages).plus(deferrals))))
      fail('a W2 for work outside Ohio needs exactly one printed state row, for its work state, and no local rows');
    if(w2.militaryService||!/^\d{9}$/.test(tin(w2.employer.ein)))fail('actual ordinary employer TIN and nonspecial services required');
    if(employerTins.has(tin(w2.employer.ein)))fail('each current W2 must be a distinct actual employer');employerTins.add(tin(w2.employer.ein));
    for(const key of ['federalWithheld','socialSecurityWages','socialSecurityWithheld','medicareWages','medicareWithheld','box12CodeD','box12CodeE','box12CodeG','box12CodeS','box12CodeAA','box12CodeBB'] as const){
      const value=w2[key];if(value===undefined||!new Decimal(value).isFinite()||new Decimal(value).isNegative())fail('actual modeled original W2 boxes including known zero are required');
    }
    for(const key of ['socialSecurityTips','allocatedTips','box10DependentCareBenefits','box12CodeW','box12CodeF','box12CodeH','box12CodeEE','box12CodeT'] as const){
      const value=w2[key];if(value===undefined||!new Decimal(value).isZero())fail('actual all-box known zero and ordinary compensation classification required');
    }
    if((w2.box12CodeQ!==undefined&&new Decimal(w2.box12CodeQ).gt(0))||(w2.box12CodeP!==undefined&&!new Decimal(w2.box12CodeP).isZero())||w2.box12CodeTP!==undefined||w2.box12CodeTT!==undefined||(w2.treasuryTippedOccupationCodes?.length??0)>0)fail('special compensation needs its separate source method');
    outsideWages=outsideWages.plus(w2.wages);boxOne=boxOne.plus(w2.wages);
  }
  if(!result.totalIncome.eq(boxOne.plus(interest))||!result.totalWages.eq(boxOne)||!result.agi.eq(boxOne.plus(interest))||!result.adjustmentsToIncome.isZero())fail('actual complete federal wage and adjustment totals differ');
  if(!new D(owner.amounts?.interestDividends.federalAmount??'0').eq(interest))fail('bank interest (1099-INT) on the 2025 PA reciprocal claim must be listed in the owner interest and dividend category (federal amount Box 1, no Ohio amount)');
  for(const category of ohioNrcCategories){const amount=owner.amounts?.[category];if(!amount||!new D(amount.federalAmount).eq(category==='wages'?wages.plus(outsideWages):category==='interestDividends'?interest:0)||!new D(amount.residentAmount).isZero()||!new D(amount.nonresidentOhioAmount).eq(category==='wages'?wages:0))fail('actual raw owner income and Ohio services allocation differs');}
  if((owner.stateAdditions?.length??0)||(owner.stateDeductions?.length??0))fail('other actual state adjustment originals require separate classification');
  // IT 1040 line 1 is federal AGI rounded once; line 14 is the Ohio compensation rounded to the dollar.
  const reported=new D(result.agi.toString()).toDecimalPlaces(0,D.ROUND_HALF_UP).toFixed(0),deduction=wages.toDecimalPlaces(0,D.ROUND_HALF_UP).toFixed(0);
  const reportedWithholding=withheld.toDecimalPlaces(0,D.ROUND_HALF_UP).toFixed(0);
  // Check raw source allocations first. Only the local NRC view excludes the
  // compensation already deducted on official2025 ScheduleAdjustments line14.
  calculateOhioITNRC({taxYear:2025,filingStatus:'single',federalAgi:reported,ohioAgi:reported,taxRemainingBeforeResidencyCredits:'0',residencyFacts:facts});
  const derived=structuredClone(facts),derivedOwner=derived.owners[0];if(!derivedOwner?.amounts)fail('actual owner allocation required');
  derivedOwner.amounts.wages.nonresidentOhioAmount='0';
  calculateOhioITNRC({taxYear:2025,filingStatus:'single',federalAgi:reported,ohioAgi:new D(reported).minus(deduction).toFixed(0),taxRemainingBeforeResidencyCredits:'0',residencyFacts:derived});
  const context:OhioReciprocalWageContext=Object.freeze({methodId:'ohio-2025-pa-employee-reciprocity-v1',sourceCommitment:digest({input,facts})});
  // Derive the accepted projection exclusively from already validated originals.
  // No caller-provided projection can bind/rebind or authorize a context.
  const {ohioResidency:_residency,ohioPayments:_payments,...federalOriginals}=input;
  const paymentProjection={
    paymentSourceDigest:payments.sourceDigest,residencySourceDigest:digest({input:federalOriginals,facts}),
    paymentMethodVersion:payments.methodVersion,
    paymentTiming:{kind:payments.timingKind,valuationDate:payments.valuationDate,asOfDate:payments.asOfDate},
    paymentTaxCoverage:payments.facts.remainingTaxPayment,paymentDatedSource:undefined,
    priorYearTaxLiability:payments.priorYearTaxLiability,priorYearTimelyFiled:payments.priorYearTimelyFiled,
    estimatedPaymentSchedule:payments.estimatedPaymentSchedule,computeUnderpaymentPenalty:true,
  };
  contexts.set(context,{factsDigest:digest(facts),federalAgi:reported,deduction,withholding:reportedWithholding,derivedFacts:derived,paymentProjectionDigest:digest(paymentProjection)});
  return { context, paymentSource: { original: paymentOriginal, projection: payments } };
}
