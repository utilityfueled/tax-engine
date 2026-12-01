/** Spec: spec/state/oh-2026-school-native-browser.yaml. Fictional source originals only. */
import {startInterview,type W2EntryData} from '../../apps/web/src/lib/guided-interview-flow';
import {buildTaxInputFromGuidedData,buildGuidedW2SourceContext} from '../../apps/web/src/lib/guided-interview-bridge';
import {confirmGuidedW2StateLocalSources} from '../../apps/web/src/lib/guided-w2-state-local-facts';
import {TaxYearInputSchema} from '@/models/inputs';
import {ohio2026NativeOriginalFixture,enteredOhio2026SchoolDraft} from './guided-oh-2026-school-native';
export const ohioSchoolBrowserReference='OH2026-SCHOOL-BROWSER-PRIVATE-same-cash-replacement-payroll';
export const ohioSchoolBrowserPrivateMarkers=['PRIVATE-','OH2026-SCHOOL-BROWSER-PRIVATE-','900-70-0901','900700901','90-7000901','907000901','101 Fictional School Road','originalTaxInput','originalFederalSources'] as const;
function need<T>(v:T|null|undefined):T{if(v==null)throw Error('Explicit fictional original required');return v;}
/** Sole setup seed: ordinary current household/W2 only; no Ohio source roots or results. */
export function ohioSchoolBrowserFixture(printedSchoolLocality?:string){
 const f=ohio2026NativeOriginalFixture(),w=need(f.baseInput.w2s[0]),person=f.baseInput.taxpayer.primary,home=f.baseInput.taxpayer.address;
 const state=startInterview({filingStatus:'single',incomeTypes:['w2-wages'],lifeEvents:[],stateCode:'OH'},2026);
 state.sectionData['personal-info']={firstName:person.firstName,middleName:'',lastName:person.lastName,ssn:person.ssn,dateOfBirth:person.dateOfBirth,usResidencyMonths:'12',stateResidency:'full-year',addressLine1:home.street,addressLine2:'',city:home.city,state:home.state,zip:home.zip,dependentCount:'0',dependentCountConfirmedForYear:2026,dependents:[],livedWithSpouseAtAnyTimeDuringYear:false,employmentValidSsnIssuedByDueDate:true,tinIssuedByDueDate:true,standardDeductionFacts:{primaryBlind:false,spouseBlind:false,primaryCanBeClaimedAsDependent:false,spouseCanBeClaimedAsDependent:false,primaryDeceased:false,spouseDeceased:false,dualStatusAlien:false,nonresidentAlien:false,shortTaxYear:false,spouseItemizes:false,claimSpouseAdditionalDeduction:false}};
 const entry:W2EntryData={employerName:w.employer.name,employerEin:w.employer.ein,sourceTaxYear:'2026',accountHolder:'primary',wages:w.wages,federalWithheld:w.federalWithheld,socialSecurityWages:need(w.socialSecurityWages),socialSecurityTips:need(w.socialSecurityTips),allocatedTips:need(w.allocatedTips),socialSecurityWithheld:need(w.socialSecurityWithheld),medicareWages:need(w.medicareWages),medicareWithheld:need(w.medicareWithheld),stateTaxReporting:'single',state:'OH',stateWages:need(w.stateWages),stateWithheld:need(w.stateTaxWithheld),localWages:need(w.localWages),localTaxWithheld:need(w.localTaxWithheld),localityName:need(w.localityName),stateLocalSources:structuredClone(need(w.stateLocalSources)),aiSuggestedFields:{}};
 if(printedSchoolLocality!==undefined){
  entry.localityName=printedSchoolLocality;
  need(need(entry.stateLocalSources).localRows[0]).localityName=printedSchoolLocality;
 }
 for(const key of ['box10DependentCareBenefits','box12CodeW','box12CodeD','box12CodeE','box12CodeF','box12CodeG','box12CodeH','box12CodeS','box12CodeAA','box12CodeBB','box12CodeEE','box12CodeT']as const)entry[key]=need(w[key]);
 state.sectionData['income-w2']={entries:[entry]};
 const context=need(buildGuidedW2SourceContext(state));entry.stateLocalSources=confirmGuidedW2StateLocalSources(context,0,entry.stateLocalSources);
 const original=TaxYearInputSchema.parse(need(buildTaxInputFromGuidedData(state)));
 for(const key of ['ohioResidency','ohioPayments','ohioSchoolDistrict','ohioReturnHeaderSources']as const)if(original[key]!==undefined)throw Error('Setup may not contain target Ohio originals');
 if(state.sectionData['state-return']!==undefined)throw Error('Setup may not contain the target native state section');
 return{state,original};
}
export function ohioTraditionalSchoolGuidedFixture() {
 const {state,original}=ohioSchoolBrowserFixture('0909 Talawanda CSD'), draft=enteredOhio2026SchoolDraft();
 draft.residence.districtCode='0909';
 Object.assign(draft.residence.finder,{districtCode:'0909',districtName:'Talawanda CSD',taxBase:'traditional',rate:'0.0100'});
 need(need(draft.w2Sources[0]).localRows[0]).districtCode='0909';
 return {state,original,draft};
}
/** Literal source answers, never setup state, a calculated result or an imported target packet. */
export function ohioSchoolBrowserAnswers():ReadonlyArray<readonly[string,string]>{
 const d=enteredOhio2026SchoolDraft(),owner=need(d.residency.owners[0]),employment=need(d.employmentOriginals[0]),payroll=need(employment.serviceRows[0]),w2=need(d.w2Sources[0]),local=need(w2.localRows[0]);
 const rows:Array<[string,string]>=[['2026 school actual source year','2026'],['2026 school source reference',d.sourceReference],['2026 school actual owner','primary'],['2026 school residence reference',d.residence.sourceReference],['2026 school residence begins','2026-01-01'],['2026 school residence ends','2026-12-31'],['2026 residence district code','0302'],['2026 Finder reference',d.residence.finder.sourceReference],['2026 Finder actual year','2026'],['2026 Finder lookup date','2026-11-05'],['2026 Finder district code','0302'],['2026 Finder district name','Hillsdale LSD'],['2026 Finder tax base','earned'],['2026 Finder decimal rate','0.0125'],['2026 actual Finder address and year matched','true'],['2026 domicile actual year','2026'],['2026 domicile source reference',d.residency.sourceReference],['2026 domicile originals reviewed','true'],['2026 all federal source originals included','true'],['2026 actual records contain no business income','true'],['2026 actual taxing-school residence','actual_district_sources_required'],['2026 actual state adjustment inventory is empty','true'],['2026 domicile owner 1 reference',owner.sourceReference],['2026 domicile owner 1 status','full_year_resident'],['2026 domicile owner 1 period 1 begins','2026-01-01'],['2026 domicile owner 1 period 1 ends','2026-12-31'],['2026 domicile owner 1 period 1 state','OH'],['2026 all income originals included','true'],['2026 no other income or adjustments','true'],['2026 no self-employment','true'],['2026 no special compensation','true'],['2026 employer 1 current W2','0'],['2026 employer 1 source reference',employment.sourceReference],['2026 employer 1 actual year','2026'],['2026 employer 1 owner','primary'],['2026 employer 1 original name',employment.employerName],['2026 employer 1 original EIN',employment.employerTin],['2026 employer 1 actual entity','c_corporation'],['2026 employer 1 ordinary compensation','true'],['2026 employer 1 all periods included','true'],['2026 payroll 1.1 original ID',payroll.sourceId],['2026 payroll 1.1 reference',payroll.sourceReference],['2026 payroll 1.1 begins','2026-01-01'],['2026 payroll 1.1 ends','2026-12-31'],['2026 payroll 1.1 paid on','2026-12-31'],['2026 payroll 1.1 service state','OH'],['2026 payroll 1.1 wages','50000'],['2026 local W2 1 current original','0'],['2026 local W2 1 reference',w2.sourceReference],['2026 local W2 1 actual Box14','none'],['2026 local W2 1 row 1 printed position','1'],['2026 local W2 1 row 1 reference',local.sourceReference],['2026 local W2 1 row 1 classification','school_district'],['2026 local W2 1 row 1 district code','0302']];
 for(const key of ['street','city','state','zip']as const)rows.push([`2026 Finder original address ${key}`,d.residence.finder.originalAddress[key]]);
 for(const category of ['wages','capitalGains','rentsRoyalties','gambling','interestDividends','pensions','unemployment','otherIncome','federalAdjustments']as const){const cash=need(owner.amounts?.[category]);for(const key of ['federalAmount','residentAmount','nonresidentOhioAmount']as const)rows.push([`2026 ${category} ${key}`,need(cash[key])]);rows.push([`2026 ${category} source reference`,need(cash.sourceReference)]);}
 return rows;
}

/** Inspect local request surfaces only; never transmit or log originals. */
export function ohioSchoolBrowserContainsPrivateOriginal(value:string):boolean {
 const surfaces=[value];try{surfaces.push(decodeURIComponent(value));}catch{/* Malformed encoding remains inspected literally. */}
 return surfaces.some(surface=>ohioSchoolBrowserPrivateMarkers.some(marker=>surface.includes(marker)));
}
