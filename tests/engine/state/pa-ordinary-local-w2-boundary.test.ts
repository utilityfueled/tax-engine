/** Spec: spec/state/pa-ordinary-local-w2-boundary.yaml. Literal independent tax invariants. */
import { afterEach, expect, it, vi } from 'vitest';
import {calculatePAOrdinaryReturn} from '@/engine/state/pa-ordinary-return.js';
import Decimal from 'decimal.js';
import {paOrdinaryLocalW2Fixture,refreshPAOrdinaryLocalW2} from '../../fixtures/pa-ordinary-local-w2.js';
import {paOrdinaryReturnFixture} from '../../fixtures/pa-ordinary-return.js';
import {preparePAOrdinaryReturnReview,assertPAOrdinaryReturnReview} from '@/pdf/pa-ordinary-return-review-context.js';
import {calculateFederalTax} from '@/engine/federal.js';
import {redactReviewIdentifiers} from '@/pdf/redact-review-identifiers.js';

afterEach(() => vi.useRealTimers());
const calculate=(f:ReturnType<typeof paOrdinaryLocalW2Fixture>)=>calculatePAOrdinaryReturn(f.input,f.facts,f.sources);
function reported(value:ReturnType<typeof calculatePAOrdinaryReturn>){return value.localBoundary.reportedW2LocalRows;}
it('single PA actual local W2 rows preserve all three residency return calculations',()=>{
 for(const [status,compensation,interest,tax,withheld] of [['resident','50000','120','1539','1539'],['part_year','26000','40','799','799'],['nonresident','6000','0','184','184']] as const){
  const f=paOrdinaryLocalW2Fixture(status),before=structuredClone(f),r=calculate(f),baseline=paOrdinaryReturnFixture(status),old=calculatePAOrdinaryReturn(baseline.input,baseline.facts,baseline.sources);
  expect(r.pa40.compensation.toFixed()).toBe(compensation);expect(r.pa40.interest.toFixed()).toBe(interest);expect(r.pa40.taxLiability.toFixed()).toBe(tax);expect(r.pa40.stateWithholding.toFixed()).toBe(withheld);expect(r.pa40.taxDue.toFixed()).toBe('0');expect(r.pa40.netOverpayment.toFixed()).toBe('0');expect(r.pa40).toEqual(old.pa40);expect(r.workingCredit).toEqual(old.workingCredit);expect(r.scheduleSP).toEqual(old.scheduleSP);
  expect(reported(r)).toMatchObject([{accountHolder:'primary',originalIndex:0,printedRow:1,jurisdictionIndex:0,localityNameStatus:'reported'}]);expect(JSON.stringify(reported(r))).toContain('500.25');expect(f).toEqual(before);
  const canonical=Object.assign(structuredClone(f.input),{paOrdinaryReturnFacts:f.facts,paOrdinaryReturnCompletionSources:f.sources});expect(()=>preparePAOrdinaryReturnReview(canonical)).not.toThrow();
 }
});
it('single PA local W2 handoff preserves multiple rows explicit blank zero and unused scalars',()=>{
 const f=paOrdinaryLocalW2Fixture('resident',{multiple:true}),r=calculate(f);expect(reported(r)).toMatchObject([{originalIndex:0,printedRow:1,jurisdictionIndex:0},{originalIndex:0,printedRow:2,jurisdictionIndex:1}]);const rows=reported(r);if(!rows)throw new Error('Actual local source rows required');
 expect(rows.map(row=>[row.wages.toFixed(),row.withheld.toFixed()])).toEqual([['50000','500.25'],['50000','125.75']]);expect(r.pa40.stateWithholding.toFixed()).toBe('1539');expect(r.pa40.compensation.toFixed()).toBe('50000');
 const blank=calculate(paOrdinaryLocalW2Fixture('resident',{blank:true}));expect(reported(blank)).toMatchObject([{localityNameStatus:'blank_original',jurisdictionIndex:null}]);const legacy=paOrdinaryReturnFixture();expect(calculatePAOrdinaryReturn(legacy.input,legacy.facts,legacy.sources).localBoundary).not.toHaveProperty('reportedW2LocalRows');
 const unused=calculate(paOrdinaryLocalW2Fixture('resident',{multiple:true,unused:true}));expect(unused.pa40.stateWithholding.toFixed()).toBe('1539');expect(reported(unused)).toMatchObject([{printedRow:1},{printedRow:2}]);
});
it.each(['legacyPositive','legacyWages','unconfirmed','staleOriginal','wrongOwner','wrongYear','unknownProjection','scalarMismatch','missingJurisdiction','unknownObligation','duplicateJurisdiction','positiveBlank','duplicateRow','otherState','unknownLocal','unknownAmount','negativeAmount','unknownName','unknownSource','continuation','otherStateCash'] as const)('single PA local W2 handoff rejects incomplete actual source proofs %s',kind=>{
 const f=paOrdinaryLocalW2Fixture(),s=f.rows,w=f.input.w2s[0];
 if(kind==='legacyPositive')delete w.stateLocalSources;if(kind==='legacyWages'){delete w.stateLocalSources;w.localTaxWithheld='0';}
 if(kind==='unconfirmed')s.sourceFactsConfirmed=null;if(kind==='staleOriginal')w.localityName='Different actual original';if(kind==='wrongOwner')s.owner.accountHolder='spouse';if(kind==='wrongYear')s.sourceTaxYear=2024;if(kind==='unknownProjection')s.legacyScalarProjection='';if(kind==='scalarMismatch')w.localTaxWithheld='1';
 if(kind==='missingJurisdiction')f.sources.local.jurisdictions[0].name='Different unrelated jurisdiction';if(kind==='unknownObligation')Object.assign(f.sources.local.jurisdictions[0],{returnRequired:null});if(kind==='duplicateJurisdiction')f.sources.local.jurisdictions.push(structuredClone(f.sources.local.jurisdictions[0]));
 if(kind==='positiveBlank'){s.localRows[0].localityNameStatus='blank_original';s.localRows[0].localityName='';w.localityName='';if(s.originalW2)s.originalW2.localityName='';}
 if(kind==='duplicateRow'){s.localReporting='multiple';s.localRows.push({...structuredClone(s.localRows[0]),printedRow:2,sourceReference:'Different label only'});}
 if(kind==='otherState')s.stateRows[0].state='NY';if(kind==='unknownLocal')f.sources.local.status='unknown';if(kind==='unknownAmount')s.localRows[0].withheld='';if(kind==='negativeAmount')s.localRows[0].withheld='-1';if(kind==='unknownName')s.localRows[0].localityNameStatus='';if(kind==='unknownSource')s.localRows[0].sourceReference='';if(kind==='continuation')s.singleOriginalWithoutContinuationConfirmed=false;if(kind==='otherStateCash'){w.state='NY';w.stateTaxWithheld='1';s.stateRows[0].state='NY';s.stateRows[0].withheld='1';if(s.originalW2){s.originalW2.state='NY';s.originalW2.stateTaxWithheld='1';}}
 refreshPAOrdinaryLocalW2(f);expect(()=>calculate(f)).toThrow(/local|row|original|source|owner|year|state|jurisdiction|scalar/i);
});
it('single PA local W2 handoff binds originals without private audit leakage or input mutation',()=>{
 const settings={precision:Decimal.precision,rounding:Decimal.rounding},f=paOrdinaryLocalW2Fixture(),before=structuredClone(f),first=calculate(f),audit=JSON.stringify(first.lines);expect(f).toEqual(before);expect({precision:Decimal.precision,rounding:Decimal.rounding}).toEqual(settings);for(const marker of ['900-70','Avery','Private original','Fictional Reported'])expect(audit).not.toContain(marker);
 const w=f.input.w2s[0];w.localTaxWithheld='501.25';expect(()=>calculate(f)).toThrow(/original|snapshot|source/i);f.rows.localRows[0].withheld='501.25';if(!f.rows.originalW2)throw new Error('Fictional original required');f.rows.originalW2.localTaxWithheld='501.25';refreshPAOrdinaryLocalW2(f);const next=calculate(f);expect(next.sourceCommitment).not.toBe(first.sourceCommitment);expect(next.pa40).toEqual(first.pa40);expect(reported(next)).not.toEqual(reported(first));
 const canonical=Object.assign(structuredClone(f.input),{paOrdinaryReturnFacts:f.facts,paOrdinaryReturnCompletionSources:f.sources});const token=preparePAOrdinaryReturnReview(canonical),result={...calculateFederalTax(canonical),stateReturns:{pennsylvania:next}};expect(()=>assertPAOrdinaryReturnReview(redactReviewIdentifiers(canonical),result,token)).not.toThrow();const nextRows=reported(next);if(!nextRows)throw new Error('Actual original-bound rows required');const changed={...next,localBoundary:{...next.localBoundary,reportedW2LocalRows:nextRows.map((row,i)=>i===0?{...row,withheld:new Decimal('999')}:row)}};expect(()=>assertPAOrdinaryReturnReview(redactReviewIdentifiers(canonical),{...result,stateReturns:{pennsylvania:changed}},token)).toThrow(/result.*reconcile|original source/i);
});
it('single PA local W2 handoff preserves actual zero withholding with positive original local wages',()=>{const f=paOrdinaryLocalW2Fixture(),w=f.input.w2s[0];w.localTaxWithheld='0';f.rows.localRows[0].withheld='0';if(!f.rows.originalW2)throw new Error('Fictional original required');f.rows.originalW2.localTaxWithheld='0';refreshPAOrdinaryLocalW2(f);const r=calculate(f);expect(r.pa40.stateWithholding.toFixed()).toBe('1539');expect(reported(r)?.[0].wages.toFixed()).toBe('50000');expect(reported(r)?.[0].withheld.toFixed()).toBe('0');});
it('single PA local W2 handoff retains a distinct explicitly zero second original',()=>{
 const f=paOrdinaryLocalW2Fixture(),w=structuredClone(f.input.w2s[0]);delete w.stateLocalSources;Object.assign(w,{employer:{name:'Fictional Distinct Zero Original Employer',ein:'91-0000999'},wages:'0',federalWithheld:'0',socialSecurityWages:'0',socialSecurityWithheld:'0',medicareWages:'0',medicareWithheld:'0',stateWages:'0',stateTaxWithheld:'0',localWages:'0',localTaxWithheld:'0',localityName:''});
 const source=structuredClone(f.rows);source.sourceReference='Private distinct actual zero W2 original';source.originalW2=structuredClone(w);source.stateRows[0].wages='0';source.stateRows[0].withheld='0';source.localRows[0]={printedRow:1,sourceReference:'Private explicit blank zero printed row',localityNameStatus:'blank_original',localityName:'',wages:'0',withheld:'0'};w.stateLocalSources=source;f.input.w2s.push(w);
 const wage=structuredClone(f.input.paResidencySources.wages[0]);wage.originalIndex=1;wage.sourceReference='Private distinct actual zero payroll original';wage.original=structuredClone(w);wage.payroll=wage.payroll.map(row=>({...row,grossCompensation:'0',paServicesCompensation:'0',outsidePAServicesCompensation:'0'}));f.input.paResidencySources.wages.push(wage);refreshPAOrdinaryLocalW2(f);
 const r=calculate(f);expect(r.pa40.compensation.toFixed()).toBe('50000');expect(r.pa40.stateWithholding.toFixed()).toBe('1539');expect(reported(r)).toMatchObject([{originalIndex:0,printedRow:1,jurisdictionIndex:0},{originalIndex:1,printedRow:1,jurisdictionIndex:null}]);expect(reported(r)?.[1].withheld.toFixed()).toBe('0');
});
it('single PA local W2 handoff preserves separate obligations year and source gates',()=>{
  vi.setSystemTime(new Date(2027, 0, 2, 12));
 const f=paOrdinaryLocalW2Fixture(),r=calculate(f);expect(r.localBoundary.status).toBe('separate_return_required');expect(r.readiness.filingEligible).toBe(false);expect(r.readiness.blockers).toContain('separate-local-return-required');for(const field of ['taxDue','rate','refund','settledPayment'])expect(r.localBoundary).not.toHaveProperty(field);
 const next=paOrdinaryLocalW2Fixture('resident',{year:2026});expect(()=>calculate(next)).toThrow(/2026.*rule pack.*incomplete/i);
});
