/** Spec: state/pa-married-ordinary-return.yaml. Literal originals pinned e8b95b60 before product. */
import {it,expect} from 'vitest';
import {calculatePAMarriedOrdinaryReturn} from '@/engine/state/pa-married-ordinary-return.js';
import {calculatePAOrdinaryReturn} from '@/engine/state/pa-ordinary-return.js';
import {snapshotPAOrdinaryReturnOriginals} from '@/engine/state/pa-ordinary-return-facts.js';
import {paMarriedOrdinaryFixture,marriedOriginals} from '../../fixtures/pa-married-ordinary-return.js';
import {paOrdinaryReturnFixture} from '../../fixtures/pa-ordinary-return.js';
function fixture(mode:'J'|'M'='J'){return paMarriedOrdinaryFixture(mode);}
function refresh(f:ReturnType<typeof fixture>){f.sources.originalFederalSources=marriedOriginals(f.input);}
it.each(['J', 'M'] as const)('PA2025 married %s full-year composition requires matched school districts', mode => {
 const {input, sources} = fixture(mode);
 for (const {residency} of sources.owners) residency.dec31SchoolDistrictName = 'Reading';
 expect.soft(() => calculatePAMarriedOrdinaryReturn(input, sources)).toThrow(/December 31 school district.*published/i);

 Object.assign(sources.owners[0].residency, {dec31SchoolDistrictCode: '46730', dec31SchoolDistrictName: 'Spring - Ford Area'});
 Object.assign(sources.owners[1].residency, {dec31SchoolDistrictCode: '46730', dec31SchoolDistrictName: 'spring–ford area school district'});
 const result = calculatePAMarriedOrdinaryReturn(input, sources);
 expect(result.returns.map(row => row.schoolDistrictCode)).toEqual(mode === 'J' ? ['46730'] : ['46730', '46730']);
 expect(result.returns[0].schoolDistrictName).toBe('Spring - Ford Area');

 Object.assign(sources.owners[1].residency, {dec31SchoolDistrictCode: '06700', dec31SchoolDistrictName: 'Reading'});
 if (mode === 'J') {
  expect(() => calculatePAMarriedOrdinaryReturn(input, sources)).toThrow(/joint household school sources disagree/i);
 } else {
  expect(calculatePAMarriedOrdinaryReturn(input, sources).returns.map(row => row.schoolDistrictCode)).toEqual(['46730', '06700']);
 }
});

it('PA married ordinary derives joint and actual separate owner returns',()=>{
 const j=fixture();const joint=calculatePAMarriedOrdinaryReturn(j.input,j.sources);expect(joint.filingMode).toBe('J');expect(joint.returns.map(r=>r.accountHolder)).toEqual(['joint']);expect(joint.returns[0].pa40.taxLiability.toString()).toBe('2456');expect(joint.returns[0].pa40.stateWithholding.toString()).toBe('2456');expect(joint.returns[0].pa40.netOverpayment.toString()).toBe('0');expect(joint.returns[0].scheduleSP.filingCategory).toBe('married');
 const m=fixture('M');const separate=calculatePAMarriedOrdinaryReturn(m.input,m.sources);expect(separate.returns.map(r=>r.accountHolder)).toEqual(['primary','spouse']);expect(separate.returns.map(r=>r.pa40.taxLiability.toString())).toEqual(['1535','921']);expect(separate.returns.map(r=>r.pa40.compensation.toString())).toEqual(['50000','30000']);expect(separate.returns.map(r=>r.scheduleSP.eligibilityIncome.toString())).toEqual(['80000','80000']);expect(separate.returns.map(r=>r.pa40.taxDue.toString())).toEqual(['0','0']);expect(separate.readiness.filingEligible).toBe(false);
});
it('PA married ordinary preserves exact cents before actual printed return lines',()=>{
 for(const mode of ['J','M'] as const){const f=paMarriedOrdinaryFixture(mode,['50000.25','30000.25'],['1535.25','921.25']);if(mode==='J')f.sources.dispositions[0].refundRequested='1';const r=calculatePAMarriedOrdinaryReturn(f.input,f.sources);expect(r.returns.map(v=>v.pa40.compensation.toString())).toEqual(mode==='J'?['80001']:['50000','30000']);expect(r.returns.map(v=>v.pa40.stateWithholding.toString())).toEqual(mode==='J'?['2457']:['1535','921']);expect(r.returns.map(v=>v.pa40.netOverpayment.toString())).toEqual(mode==='J'?['1']:['0','0']);}
});
it('PA married ordinary preserves eight independently pinned worksheet cases',()=>{
 const cases=[{w:['50000','30000'],wh:['1535','921'],gift:'0',ei:'80000',pct:'0',j:'0',m:['0','0'],jr:'0',mr:['0','0']},{w:['50000.25','30000.25'],wh:['1535.25','921.25'],gift:'0',ei:'80001',pct:'0',j:'0',m:['0','0'],jr:'1',mr:['0','0']},{w:['10000','3000'],wh:['307','92'],gift:'0',ei:'13000',pct:'100',j:'399',m:['307','92'],jr:'399',mr:['307','92']},{w:['10000','3001'],wh:['307','92'],gift:'0',ei:'13001',pct:'90',j:'359',m:['276','83'],jr:'359',mr:['276','83']},{w:['8000','5000'],wh:['246','154'],gift:'250',ei:'13250',pct:'90',j:'359',m:['221','139'],jr:'360',mr:['221','139']},{w:['8000','5000'],wh:['246','154'],gift:'250.50',ei:'13251',pct:'80',j:'319',m:['197','123'],jr:'320',mr:['197','123']},{w:['8000','5000'],wh:['246','154'],gift:'2250',ei:'15250',pct:'10',j:'40',m:['25','15'],jr:'41',mr:['25','15']},{w:['8000','5000'],wh:['246','154'],gift:'2251',ei:'15251',pct:'0',j:'0',m:['0','0'],jr:'1',mr:['0','0']}];
 for(const c of cases)for(const mode of ['J','M'] as const){const f=paMarriedOrdinaryFixture(mode,c.w,c.wh,c.gift);f.sources.dispositions.forEach((d,i)=>{d.refundRequested=mode==='J'?c.jr:c.mr[i];});const r=calculatePAMarriedOrdinaryReturn(f.input,f.sources);expect(r.returns.map(v=>v.scheduleSP.taxForgivenessCredit.toString())).toEqual(mode==='J'?[c.j]:c.m);expect(r.returns.map(v=>v.scheduleSP.forgivenessPercentage.toString())).toEqual(r.returns.map(()=>c.pct));if(mode==='J')expect(r.returns[0].scheduleSP.eligibilityIncome.toString()).toBe(c.ei);else if(c.w[0]!=='50000.25')expect(r.returns.map(v=>v.scheduleSP.eligibilityIncome.toString())).toEqual([c.ei,c.ei]);expect(r.federal.earnedIncomeCredit.toString()).toBe('0');}
});
it.each(['missingSpouse','duplicateOwner','unknownMarital','mixedResidency','unknownDayCount','unknownSupport','positiveSupport','differentYear','notAlive','unknownCoverage','retainedIncome','retainedExpense','dependent','duplicateOwnerRow','contradictoryMarital','contradictoryResidency','retainedBusiness','retainedAdjustment'] as const)('PA married ordinary rejects unsupported or unknown household facts %s',kind=>{
 const f=fixture();if(kind==='missingSpouse')delete f.input.taxpayer.spouse;if(kind==='duplicateOwner'&&f.input.taxpayer.spouse)f.input.taxpayer.spouse.ssn=f.input.taxpayer.primary.ssn;if(kind==='unknownMarital')Object.assign(f.sources.owners[0],{marriedAndLivedTogetherEntireYearConfirmed:null});if(kind==='mixedResidency')f.sources.owners[1].residency.domicileState='OH';if(kind==='unknownDayCount')Object.assign(f.sources.owners[1].residency,{actualDaysInPA:null});if(kind==='unknownSupport')Object.assign(f.sources.owners[1],{individualSupportDhsLiability:null});if(kind==='positiveSupport')f.sources.owners[1].individualSupportDhsLiability=true;if(kind==='differentYear')f.sources.owners[0].taxYearThrough='2025-11-30';if(kind==='notAlive')f.sources.owners[1].aliveEntireYear=false;if(kind==='unknownCoverage')Object.assign(f.sources.coverage,{allOtherIncomeClassesKnownNoneConfirmed:null});if(kind==='retainedIncome')f.input.form1099Int=[{payer:'Actual other source',interestIncome:'1',stateWithheld:'0'}];if(kind==='retainedExpense')Object.assign(f.input,{dependentCare:{}});if(kind==='dependent')f.sources.owners[1].claimedAsDependentOnAnotherReturn=true;if(kind==='duplicateOwnerRow')f.sources.owners[1]=structuredClone(f.sources.owners[0]);if(kind==='contradictoryMarital')f.input.taxpayer.livedWithSpouseAtAnyTimeDuringYear=false;if(kind==='contradictoryResidency')f.input.taxpayer.stateResidency='nonresident';if(kind==='retainedBusiness')Object.assign(f.input,{scheduleC:{grossReceipts:'0'}});if(kind==='retainedAdjustment')Object.assign(f.input,{adjustments:{iraDeduction:'1'}});refresh(f);expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/PA married ordinary|2026/i);
});
it.each(['missingOwner','wrongOwner','wrongYear','missingOriginal','staleName','missingWithholding','negativeAmount','payrollMismatch','payrollUnknownPA','missingZero','duplicate','reordered','corrected','nonordinary'] as const)('PA married ordinary rejects incomplete or contradictory wage sources %s',kind=>{
 const f=fixture();if(kind==='missingOwner')delete f.input.w2s[1].accountHolder;if(kind==='wrongOwner')f.sources.wages[1].accountHolder='primary';if(kind==='wrongYear')f.input.w2s[0].taxYear=2024;if(kind==='missingOriginal')Object.assign(f.sources.wages[0],{original:undefined});if(kind==='staleName')f.input.w2s[0].employer.name='Edited equal-dollar original';if(kind==='missingWithholding')Reflect.deleteProperty(f.input.w2s[0],'stateTaxWithheld');if(kind==='negativeAmount')f.input.w2s[0].stateTaxWithheld='-1';if(kind==='payrollMismatch')f.sources.wages[0].payroll[0].grossCompensation='50000.01';if(kind==='payrollUnknownPA')f.sources.wages[0].payroll[0].paServicesCompensation='';if(kind==='missingZero'){f.input.w2s.push({...structuredClone(f.input.w2s[0]),wages:'0'});}if(kind==='duplicate'){f.input.w2s.push(structuredClone(f.input.w2s[0]));f.sources.wages.push({...structuredClone(f.sources.wages[0]),originalIndex:2,sourceReference:'Changed only index/reference'});}if(kind==='reordered')f.input.w2s.reverse();if(kind==='corrected')f.sources.wages[0].currentUncorrectedNonvoidOriginalConfirmed=false;if(kind==='nonordinary')f.input.w2s[0].box12CodeD='100';refresh(f);expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/PA married ordinary/i);
});
it.each(['unknownCategory','householdGift','wrongRecipient','staleAmount','wrongYear','unsupportedBenefits','duplicateGift','unknownWorldwide'] as const)('PA married ordinary rejects unknown or misclassified worldwide income %s',kind=>{
 const f=paMarriedOrdinaryFixture('J',['8000','5000'],['246','154'],'250');const c=f.sources.owners[0].sp.categories['5'];if(kind==='unknownCategory')c.status='';if(kind==='householdGift')c.entries[0].original.donorInHousehold=true;if(kind==='wrongRecipient')c.entries[0].original.recipientSsn='900-70-9999';if(kind==='staleAmount')c.entries[0].original.amount='249';if(kind==='wrongYear')c.entries[0].date='2024-05-01';if(kind==='unsupportedBenefits')c.entries[0].original.kind='social_security';if(kind==='duplicateGift')c.entries.push(structuredClone(c.entries[0]));if(kind==='unknownWorldwide')Object.assign(f.sources.owners[1].sp,{allWorldwideSourcesCompleteConfirmed:null});expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/PA married ordinary/i);
});
it('PA married ordinary uses actual unchanged federal household and preserves 2026 denial',()=>{
 const f=fixture();const before=JSON.stringify(f.input);const r=calculatePAMarriedOrdinaryReturn(f.input,f.sources);expect(r.federal.adjustedGrossIncome.toString()).toBe('80000');expect(r.federal.earnedIncomeCredit.toString()).toBe('0');expect(JSON.stringify(f.input)).toBe(before);const next=paMarriedOrdinaryFixture('J',undefined,undefined,undefined,2026);expect(()=>calculatePAMarriedOrdinaryReturn(next.input,next.sources)).toThrow(/2026.*rule pack.*incomplete/i);
});
it.each(['unknownPayments','retainedReceipt','unknownPrior','unknownRefund','wrongRefund','wrongReturnCount','duplicateReturn','hiddenScalar','lateFiling','unknownTiming'] as const)('PA married ordinary rejects unqualified payment histories and disposition %s',kind=>{
 const f=fixture();if(kind==='unknownPayments')f.sources.owners[0].payments.estimatedPaymentsStatus='';if(kind==='retainedReceipt')Object.assign(f.sources.owners[0].payments,{originalReceipts:[{amount:'10'}]});if(kind==='unknownPrior')f.sources.owners[1].payments.priorReturnStatus='';if(kind==='unknownRefund')f.sources.dispositions[0].refundRequested='';if(kind==='wrongRefund')f.sources.dispositions[0].refundRequested='1';if(kind==='wrongReturnCount')f.sources.dispositions.push(structuredClone(f.sources.dispositions[0]));if(kind==='duplicateReturn'){f.sources.filingMode='M';f.sources.dispositions=[{...f.sources.dispositions[0],accountHolder:'primary'},{...f.sources.dispositions[0],accountHolder:'primary'}];}if(kind==='hiddenScalar')Object.assign(f.input,{paResidentReturn:{estimatedPayments:'10'}});if(kind==='lateFiling')f.sources.timing.filingDate='2026-04-16';if(kind==='unknownTiming')f.sources.timing.kind='';refresh(f);expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/PA married ordinary/i);
});
it('PA married ordinary binds exact raw sources without side effects or private audit leakage',()=>{
 const f=fixture();const before=JSON.stringify(f);const first=calculatePAMarriedOrdinaryReturn(f.input,f.sources);expect(JSON.stringify(f)).toBe(before);expect(first.sourceCommitment).toMatch(/^[0-9a-f]{64}$/u);const audit=JSON.stringify(first.lines);for(const privateValue of ['900-70-0311','900-70-0312','Avery','Morgan','Fictional actual','10 Fictional'])expect(audit).not.toContain(privateValue);f.sources.wages[0].sourceReference='Different equal-value original reference';expect(calculatePAMarriedOrdinaryReturn(f.input,f.sources).sourceCommitment).not.toBe(first.sourceCommitment);f.input.w2s[0].employer.name='Different actual employer';expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/original|snapshot/i);f.sources.wages[0].original=structuredClone(f.input.w2s[0]);refresh(f);expect(calculatePAMarriedOrdinaryReturn(f.input,f.sources).sourceCommitment).not.toBe(first.sourceCommitment);
});
it('PA married ordinary never weakens legacy single admission or accepts missing packet',()=>{
 const f=fixture();expect(()=>calculatePAMarriedOrdinaryReturn(f.input,undefined)).toThrow(/source|packet|shape/i);const old=paOrdinaryReturnFixture();old.input.taxpayer.filingStatus='married_filing_jointly';old.input.taxpayer.spouse=structuredClone(f.input.taxpayer.spouse);old.facts.originalFederalSources=snapshotPAOrdinaryReturnOriginals(old.input);old.sources.originalFederalSources=snapshotPAOrdinaryReturnOriginals(old.input);expect(()=>calculatePAOrdinaryReturn(old.input,old.facts,old.sources)).toThrow(/spouse|household/i);
});

it('PA married ordinary rounds exact joint categories once and rejects reference-only duplicate gifts',()=>{
 for(const mode of ['J','M'] as const){
  const f=paMarriedOrdinaryFixture(mode,['8000','5000'],['246','154'],'0.25');const c=f.sources.owners[1].sp.categories['5'];const entry=structuredClone(f.sources.owners[0].sp.categories['5'].entries[0]);entry.sourceReference='Fictional independently documented spouse gift';entry.original.recipientSsn=f.input.taxpayer.spouse?.ssn??'';c.status='entries';c.entries=[entry];f.sources.dispositions.forEach((d,i)=>{d.refundRequested=mode==='J'?'360':['246','154'][i];});
  const r=calculatePAMarriedOrdinaryReturn(f.input,f.sources);expect(r.returns.map(v=>v.scheduleSP.eligibilityIncome.toString())).toEqual(mode==='J'?['13001']:['13000','13000']);expect(r.returns.map(v=>v.scheduleSP.taxForgivenessCredit.toString())).toEqual(mode==='J'?['359']:['246','154']);
 }
 const f=paMarriedOrdinaryFixture('J',['8000','5000'],['246','154'],'250');const entries=f.sources.owners[0].sp.categories['5'].entries;entries.push({...structuredClone(entries[0]),sourceReference:'Different reference only'});expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/duplicate actual gift/i);
});

it.each(['actual_return','not_used'] as const)('PA married ordinary requires actual prior exemption facts when penalty could apply %s',status=>{
 const f=paMarriedOrdinaryFixture('J',['50000','30000'],['0','0']);f.sources.owners[0].payments.priorReturnStatus=status;Object.assign(f.sources.dispositions[0].remainingPayment,{status:'expected_payment',date:'2026-04-15',amountAppliedToTax:'2456'});expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/prior.*(?:exemption|forgiveness|source)/i);
});

it('PA married ordinary binds an attached canonical source packet without raw override',()=>{
 const f=fixture();const before=calculatePAMarriedOrdinaryReturn(f.input,f.sources);Object.assign(f.input,{paMarriedOrdinarySources:structuredClone(f.sources)});expect(calculatePAMarriedOrdinaryReturn(f.input,f.sources).sourceCommitment).toBe(before.sourceCommitment);const conflicting=structuredClone(f.sources);conflicting.filingMode='M';Object.assign(f.input,{paMarriedOrdinarySources:conflicting});expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/attached|canonical.*packet/i);
});

it('PA married ordinary does not infer priorSP ineligibility from actual no return history',()=>{
 const f=paMarriedOrdinaryFixture('J',['50000','30000'],['0','0']);
 Object.assign(f.sources.dispositions[0].remainingPayment,{status:'expected_payment',date:'2026-04-15',amountAppliedToTax:'2456'});
 expect(f.sources.owners.map(owner=>owner.payments.priorReturnStatus)).toEqual(['no_return','no_return']);
 const before=JSON.stringify(f);expect(()=>calculatePAMarriedOrdinaryReturn(f.input,f.sources)).toThrow(/prior.*(?:exemption|forgiveness|eligibility)/i);expect(JSON.stringify(f)).toBe(before);
 const fullyWithheld=paMarriedOrdinaryFixture();const r=calculatePAMarriedOrdinaryReturn(fullyWithheld.input,fullyWithheld.sources);expect(r.returns[0].rev1630.penaltyRequired).toBe(false);expect(r.returns[0].pa40.penaltiesAndInterest.toString()).toBe('0');expect(r.returns[0].pa40.taxLiability.toString()).toBe('2456');
});

it('requires the separate PA married method for reported combat pay', () => {
  for (const mode of ['J', 'M'] as const) {
    const f = fixture(mode), w = f.input.w2s[1];
    for (const codeQ of ['0.00', '0.01']) {
      w.box12CodeQ = codeQ;
      f.sources.wages[1].original = structuredClone(w);
      refresh(f);
      if (codeQ === '0.00') expect(calculatePAMarriedOrdinaryReturn(f.input, f.sources).filingMode).toBe(mode);
      else expect(() => calculatePAMarriedOrdinaryReturn(f.input, f.sources)).toThrow(/military.*successor/i);
    }
  }
});
