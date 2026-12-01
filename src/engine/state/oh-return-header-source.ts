/** Spec: state/oh-return-header-sources.yaml. Factual cells only; no tax arithmetic or filing promotion. */
import {sha256} from '@noble/hashes/sha2.js';
import {bytesToHex} from '@noble/hashes/utils.js';
import type {TaxYearInput} from '@/models/inputs.js';
import {OhioReturnHeaderSourcesSchema,OHIO_HEADER_2025_BOOKLET_SHA256} from '@/models/ohio-return-header-sources.js';
import {OhioResidencyFactsSchema} from '@/models/ohio-residency.js';
import {OhioPaymentFactsSchema} from '@/models/ohio-payments.js';
import {calculateFederalTax} from '@/engine/federal.js';
import {buildOhioResidentReturnInput} from './oh-input-adapter.js';
import {readConfirmedOhioSchoolHeaderMethod,readOhioSchoolAdapterMethod,type OhioSourceAdapterInvocation} from './oh-source-adapter-invocation.js';
import {buildOhioPaymentSource} from './oh-payment-source.js';
import {buildOhioResidentCreditSource} from './oh-resident-credit-source.js';
import {calculateOhioCanonicalBusinessSource} from './oh-business-source.js';
import {lookupOhioSchoolDistrictMetadata,lookupOhioSchoolDistrictNumberByName} from './oh-school-district-lookup.js';
const columbusHeaderRow={county:'FRANKLIN',district:'2503',printedPage:50};
const akronHeaderRow={county:'SUMMIT',district:'7701',printedPage:49};
const hillsdaleHeaderRow={county:'ASHLAND',district:'0302',printedPage:51};
function fail(message:string):never{throw Error(`Ohio actual return header sources: ${message}`);}
/** Same defined-field semantics as canonical Ohio validators, after native lossless original replay. */
function stable(value:unknown):unknown{
 if(Array.isArray(value))return value.map(stable);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([,child])=>child!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([key,child])=>[key,stable(child)]));
 return value;
}
const encoded=(value:unknown)=>JSON.stringify(stable(value));
function same(a:unknown,b:unknown){return encoded(a)===encoded(b);}
function date(value:string):number{const n=Date.parse(value+'T00:00:00Z');if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value)return fail('valid actual document and residence dates are required');return n;}
export interface OhioReturnHeaderSourceResult{
 readonly methodVersion:'oh-2025-resident-header-v1'|'oh-2025-py-business-header-212-v1'|'oh-2025-py-school-header-212-v1';
 readonly header:{readonly schoolDistrictNumber:string;readonly ohioCounty:string;readonly residency:'resident'|'part_year_resident'};
 readonly residentDays:number;
 /** Private binding; never include in public review/audit/provider payloads. */
 readonly sourceCommitment:string;
 readonly audit:ReadonlyArray<{readonly rule:string;readonly description:string;readonly status:'validated'}>;
}
export function calculateOhioReturnHeaderSource(input:TaxYearInput,raw:unknown):OhioReturnHeaderSourceResult{return calculateHeader(input,raw);}
/** Internal producer proof only; standalone public entry always performs full fresh validation. */
export function calculateOhioReturnHeaderWithSchoolAdapter(input:TaxYearInput,raw:unknown,proof:OhioSourceAdapterInvocation|undefined):OhioReturnHeaderSourceResult{return calculateHeader(input,raw,proof);}
function calculateHeader(input:TaxYearInput,raw:unknown,proof?:OhioSourceAdapterInvocation):OhioReturnHeaderSourceResult{
 const parsed=OhioReturnHeaderSourcesSchema.safeParse(raw);if(!parsed.success)return fail('complete confirmed actual header originals are required');const source=parsed.data;
 const context=structuredClone(input);Reflect.deleteProperty(context,'ohioReturnHeaderSources');
 const currentFederal=Object.fromEntries(Object.entries(context).filter(([key])=>!['ohioResidency','ohioPayments','ohioSchoolDistrict','scheduleBPartThree'].includes(key)));
 const residency=OhioResidencyFactsSchema.safeParse(context.ohioResidency),payments=OhioPaymentFactsSchema.safeParse(context.ohioPayments);
 if(!residency.success||!payments.success)return fail('complete current independently confirmed domicile and payment sources are required');
 const facts=residency.data,paid=payments.data,person=context.taxpayer.primary,owner=facts.owners[0];
 const partYearBusiness=owner?.status==='part_year_resident'&&facts.businessSources!==undefined;
 const partYearSchool=owner?.status==='part_year_resident'&&context.ohioSchoolDistrict?.partYearWageSources!==undefined;
 const partYear=partYearBusiness||partYearSchool;
 if(context.taxpayer.taxYear!==2025||context.taxpayer.filingStatus!=='single'||context.taxpayer.spouse||facts.taxYear!==2025||paid.taxYear!==2025||facts.owners.length!==1||owner?.accountHolder!=='primary'||(!partYear&&owner.status!=='full_year_resident')||source.owner.accountHolder!=='primary')return fail('this finite header method requires the actual 2025 single primary full-year Ohio resident');
 if(!person.dateOfBirth||!same(source.owner.originalTaxpayer,{firstName:person.firstName,lastName:person.lastName,ssn:person.ssn,dateOfBirth:person.dateOfBirth})||!/^\d{9}$/.test(person.ssn.replace(/[\s-]/g,'')))return fail('actual current owner identity and date of birth must match');
 if(date(person.dateOfBirth)>=date('2025-01-01'))return fail('actual current owner date of birth is inconsistent');
 if(!same(source.originalFederalSources,currentFederal)||!same(facts.originalFederalSources,currentFederal)||!same(paid.originalFederalSources,currentFederal)||!same(source.originalOhioResidencySources,facts)||!same(source.originalOhioPaymentSources,paid))return fail('retained complete federal, domicile or payment originals are stale');
 if((partYearSchool?facts.schoolDistrictStatus!=='actual_district_sources_required':facts.schoolDistrictStatus!=='no_ohio_taxing_district_residency'||context.ohioSchoolDistrict!==undefined)||facts.reciprocalWageSources||facts.allFederalSourcesIncludedConfirmed!==true)return fail('separate actual district or income method composition is required');
 let residentDays:number;
 if(partYear){
  // This distinct documentary family avoids interpreting the earlier181-day county case.
  if(context.taxpayer.dependents.length||facts.noBusinessIncomeConfirmed!==(partYearBusiness?false:true)||facts.residentCreditSources||partYearSchool&&facts.businessSources)return fail('this finite part-year header requires only the separately supported primary ordinary sources');
  const periods=[...owner.periods].sort((a,b)=>a.from.localeCompare(b.from)),ohio=periods[0],other=periods[1];
  if(periods.length!==2||ohio?.from!=='2025-01-01'||ohio.to!=='2025-07-31'||ohio.domicileState!=='OH'||other?.from!=='2025-08-01'||other.to!=='2025-12-31'||other.domicileState!=='VA')return fail('complete actual212-day Ohio and153-day Virginia domicile originals are required');
  const residence=source.residence.periods[0];
  if(source.residence.periods.length!==1||residence?.from!==ohio.from||residence.through!==ohio.to)return fail('actual majority-year residential originals must match the complete Ohio domicile period');
  residentDays=(date(residence.through)-date(residence.from))/86400000+1;
  if(residentDays!==212)return fail('the actual supported majority-year residential calendar must cover212days');
  // Existing canonical/current source validators retain every income, invoice and deduction guard.
  if(partYearBusiness)calculateOhioCanonicalBusinessSource({taxInput:context,residencyFacts:facts,federalResult:calculateFederalTax(context)});
  const completedSchool = partYearSchool ? readConfirmedOhioSchoolHeaderMethod(context,proof) : undefined;
  if(partYearSchool){
   // The existing complete payroll/domicile/payment validator owns every monetary and source guard.
   let prior=completedSchool;
   if(!prior){
    const freshFederal=calculateFederalTax(context);
    prior=readOhioSchoolAdapterMethod(context,freshFederal,proof)
      ?? {method:buildOhioResidentReturnInput(context,freshFederal).schoolDistrictSource?.methodVersion};
   }
   const {method}=prior;
   if(method!=='oh-2025-sd100-part-year-payroll-sources-v1'||!same(context.ohioSchoolDistrict?.residence.originalAddress,source.residence.originalAddress))return fail('actual school district home and complete current payroll sources must match the header');
  }
  // The matching producer-owned school adapter already validated these payments.
  if(!completedSchool) buildOhioPaymentSource(context,paid);
 }else{
  if(facts.businessSources||facts.noBusinessIncomeConfirmed!==true)return fail('separate actual district or income method composition is required');
  if(context.w2s.length!==1||context.w2s[0]?.accountHolder!=='primary')return fail('this finite header method requires one actual primary ordinary W2');
  if(owner.periods.length!==1||owner.periods[0]?.from!=='2025-01-01'||owner.periods[0]?.to!=='2025-12-31'||owner.periods[0]?.domicileState!=='OH')return fail('complete actual full-year Ohio domicile originals are required');
  try{buildOhioPaymentSource(context,paid);if(facts.residentCreditSources)buildOhioResidentCreditSource(context,calculateFederalTax(context),facts);}catch{return fail('current complete payment and resident-credit source replay must be valid');}
  const periods=source.residence.periods,period=periods[0];
  if(periods.length!==1||!period||period.from!=='2025-01-01'||period.through!=='2025-12-31')return fail('this method requires one actual complete residential location for the full year');
  residentDays=(date(period.through)-date(period.from))/86400000+1;if(residentDays!==365)return fail('the actual complete residential calendar must cover2025');
 }
 const address=source.residence.originalAddress,finder=source.finderOriginal,county=source.countyOriginal,list=source.officialInventoryOriginal;
 if(address.state!=='OH'||!same(address,finder.originalAddress)||!same(address,county.originalAddress))return fail('actual residential, queried Finder and county original addresses must agree');
 const asOf=date(source.asOfDate),lookupDate=date(finder.lookupDate);
 if(asOf<date('2025-12-31')||lookupDate>asOf||date(county.recordDate)>asOf)return fail('actual header source dates exceed the stated review endpoint');
 if(lookupDate<date(`${finder.taxYear}-01-01`))return fail('the actual Finder lookup cannot predate its tax year');
 const normalizeReference=(reference:string)=>reference.trim().replace(/\s+/g,' ').toLowerCase();
 if(normalizeReference(finder.sourceReference)===normalizeReference(county.sourceReference))return fail('supply separate Finder and county original references');
 let expectedRow=columbusHeaderRow;
 if(partYearSchool)expectedRow=hillsdaleHeaderRow;
 else if(!partYear&&finder.districtCode===akronHeaderRow.district)expectedRow=akronHeaderRow;
 // The supported pair checks compatibility. Both independent county originals still determine the county.
 const {county:expectedCounty,district:expectedDistrict,printedPage}=expectedRow;
 if(finder.countyName.trim().toUpperCase()!==expectedCounty||county.countyName.trim().toUpperCase()!==expectedCounty)return fail('actual county originals require the separately supported county method');
 // Explicit official row evidence is required in addition to the taxing-rate index; null alone proves nothing.
 const metadata=lookupOhioSchoolDistrictMetadata(2025,finder.districtCode);
 if(finder.districtCode!==expectedDistrict||lookupOhioSchoolDistrictNumberByName(finder.districtName)!==expectedDistrict||(partYearSchool?finder.schoolIncomeTax!=='reported'||metadata?.taxType!=='earned_income'||!metadata.rate.eq('0.0125'):finder.schoolIncomeTax!=='none'||metadata!==null))return fail('actual district originals require their separately supported official row');
 if(list.publication!=='ohio_2025_it1040_booklet'||list.publicationSha256!==OHIO_HEADER_2025_BOOKLET_SHA256||list.printedPage!==printedPage||list.districtCode!==expectedDistrict||lookupOhioSchoolDistrictNumberByName(list.districtName)!==expectedDistrict||list.rateDisplay!==(partYearSchool?'.0125':'-')||list.taxBaseDisplay!==(partYearSchool?'E':'-'))return fail('review the exact official 2025 district-list row matching the actual Finder original');
 const {scheduleBPartThree:_scheduleB,...stateContext}=context;
 return{methodVersion:partYearSchool?'oh-2025-py-school-header-212-v1':partYearBusiness?'oh-2025-py-business-header-212-v1':'oh-2025-resident-header-v1',header:{schoolDistrictNumber:finder.districtCode,ohioCounty:county.countyName.trim().slice(0,4).toUpperCase(),residency:partYear?'part_year_resident':'resident'},residentDays,
 sourceCommitment:bytesToHex(sha256(new TextEncoder().encode(encoded({context:stateContext,source})))),
 audit:[{rule:'actual-resident-header',description:partYear?'Current owner and complete212-day majority-year residential originals match the supported official district and county sources.':'Current owner and complete full-year residential originals match the supported official district and county sources.',status:'validated'}]};
}
