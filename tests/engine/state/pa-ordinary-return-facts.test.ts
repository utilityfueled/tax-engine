import {paReciprocityFixture} from '../../fixtures/pa-reciprocity.js';
import {afterEach,it,expect,vi} from 'vitest';import Decimal from 'decimal.js';
import {calculatePAOrdinaryReturnFacts,reconcilePAOrdinaryReturnDisposition,snapshotPAOrdinaryReturnOriginals} from '@/engine/state/pa-ordinary-return-facts.js';
import {paOrdinaryReturnFactsFixture} from '../../fixtures/pa-ordinary-return-facts.js';
afterEach(() => vi.useRealTimers());
it('PA ordinary facts bind current originals and reject stale identity',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();const p=calculatePAOrdinaryReturnFacts(input,facts);expect(JSON.stringify(p.lines)).not.toContain(input.taxpayer.primary.ssn);input.taxpayer.primary.firstName='Different';expect(()=>calculatePAOrdinaryReturnFacts(input,facts)).toThrow(/original|snapshot|identity/i);});
it('PA ordinary facts retain exact receipt sums and reject duplicate identities',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();const row={sourceReference:'Private actual receipt',intendedInstallment:1,original:{accountName:'Avery Pennsylvania',accountSsn:input.taxpayer.primary.ssn,taxYear:2025,returnType:'pa40',kind:'estimated',date:'2025-04-15',amount:'100.25',confirmationNumber:'Actual-A'}};facts.payments.rows=[row,{...structuredClone(row),original:{...row.original,confirmationNumber:'Actual-B'}}];expect(calculatePAOrdinaryReturnFacts(input,facts).estimatedPayments.toString()).toBe('200.5');facts.payments.rows[1].original.confirmationNumber='Actual-A';expect(()=>calculatePAOrdinaryReturnFacts(input,facts)).toThrow(/duplicate/i);});
it('PA ordinary facts derive worldwide SP without losing nonresident income',()=>{for(const [status,line6] of [['resident','0'],['part_year','24080'],['nonresident','44120']] as const){const {input,facts}=paOrdinaryReturnFactsFixture(status);const p=calculatePAOrdinaryReturnFacts(input,facts);expect(p.spOutsidePAIncome.toString()).toBe(line6);expect(p.spNontaxableIncome.plus(p.paTaxableIncome).toString()).toBe('50120');}});
it('PA ordinary facts retain resident Final Return source choice',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();facts.filing.choice='F';facts.filing.finalReturnReason='Permanently retiring abroad with no future PA taxable income';facts.filing.noPATaxableIncomeNextYearConfirmed=true;expect(calculatePAOrdinaryReturnFacts(input,facts).paFilingChoice).toBe('F');facts.filing.finalReturnReason='';expect(()=>calculatePAOrdinaryReturnFacts(input,facts)).toThrow(/Final|reason/i);});
it('PA ordinary facts calculate actual itemized use tax',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();const raw={...facts,useTax:{status:'itemized',sourceReference:'Actual itemized source',locality:'remainder_of_pa',classificationConfirmed:true,purchases:[{sourceReference:'Actual purchase1',date:'2025-05-01',kind:'goods',taxableAmount:'100',allowableTaxPaid:'2',original:{date:'2025-05-01',amount:'100',taxPaid:'2',receiptNumber:'PURCHASE-1'}}]}};expect(calculatePAOrdinaryReturnFacts(input,raw).useTax.toString()).toBe('4');});

function purchase(receiptNumber: string, locality: string, amount: string, taxPaid: string) {
 const date = '2026-05-01';
 return { sourceReference: `Synthetic delivery evidence ${receiptNumber}`, date, kind: 'goods', locality,
  taxableAmount: amount, allowableTaxPaid: taxPaid, original: { receiptNumber, date, amount, taxPaid, locality } };
}

it('PA ordinary facts calculate 2026 use tax at each verified purchase locality', () => {
 vi.setSystemTime(new Date(2027, 0, 2, 12));
 const { input, facts } = paOrdinaryReturnFactsFixture('resident', 2026);
 const partiallyCreditable = purchase('E', 'remainder_of_pa', '100', '1.75');
 const excessTax = purchase('F', 'remainder_of_pa', '100', '8.88');
 const raw = { ...facts, useTax: { status: 'itemized', sourceReference: 'Synthetic 2026 delivery receipts', classificationConfirmed: true,
  purchases: [purchase('A', 'philadelphia', '10000', '0'), purchase('B', 'allegheny_county', '10000', '0'),
   purchase('C', 'philadelphia', '5', '0'), purchase('D', 'allegheny_county', '5', '0'),
   { ...partiallyCreditable, original: { ...partiallyCreditable.original, taxPaid: '4.75', taxComponents: [
    { kind: 'pa_sales_or_use', jurisdiction: 'PA', amount: '1.75', sourceFactsConfirmed: true },
    { kind: 'noncreditable', jurisdiction: 'U.S. Customs', amount: '3', sourceFactsConfirmed: true },
   ] } },
   { ...excessTax, original: { ...excessTax.original, taxComponents: [
    { kind: 'reciprocal_state_sales_or_use', jurisdiction: 'NY', amount: '4', sourceFactsConfirmed: true },
    { kind: 'reciprocal_state_collected_local', jurisdiction: 'NY', amount: '4.88', sourceFactsConfirmed: true },
   ] } }] } };
 const result = calculatePAOrdinaryReturnFacts(input, raw);
 // 800 + 700 + 0.40 + 0.35 + 4.25, with the last purchase's excess tax applied only to itself.
 expect(result.useTax.toFixed()).toBe('1505');
 expect(result.facts.useTax.purchases?.map(row => row.original)).toEqual(raw.useTax.purchases.map(row => row.original));
});

it('PA ordinary facts reject unresolved 2026 purchase localities', () => {
 vi.setSystemTime(new Date(2027, 0, 2, 12));
 const { input, facts } = paOrdinaryReturnFactsFixture('resident', 2026);
 const philadelphia = purchase('A', 'philadelphia', '10000', '0');
 const allegheny = purchase('B', 'allegheny_county', '10000', '0');
 const legacyOnly = { ...allegheny, locality: undefined, original: { ...allegheny.original, locality: undefined } };
 const useTax = { status: 'itemized', sourceReference: 'Synthetic 2026 delivery receipts', classificationConfirmed: true };
 for (const badUseTax of [
  { ...useTax, purchases: [philadelphia, legacyOnly] },
  { ...useTax, purchases: [philadelphia, { ...allegheny, original: { ...allegheny.original, locality: '' } }] },
  { ...useTax, purchases: [philadelphia, { ...allegheny, original: { ...allegheny.original, locality: 'philadelphia' } }] },
  { ...useTax, locality: 'philadelphia', purchases: [philadelphia, allegheny] },
  { ...useTax, purchases: [legacyOnly] },
 ]) expect(() => calculatePAOrdinaryReturnFacts(input, { ...facts, useTax: badUseTax })).toThrow(/locality/i);
});
it('PA ordinary facts reconcile actual elections to fresh overpayment',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();facts.disposition={kind:'allocation',sourceReference:'Actual elected31',refundRequested:'10',nextYearCreditRequested:'20',donations:[{code:'A',amount:'1'}]};const p=calculatePAOrdinaryReturnFacts(input,facts);expect(()=>reconcilePAOrdinaryReturnDisposition(p,new Decimal(31))).not.toThrow();expect(()=>reconcilePAOrdinaryReturnDisposition(p,new Decimal(32))).toThrow(/allocation|overpayment/i);});
it.each(['unknownCategory','futureReceipt','unknownWithholding','wrongOwner','unknownPrior','unknownRefund','scalarPenalty','missingPaymentDate'])('PA ordinary facts reject missing or contradictory %s',kind=>{const {input,facts}=paOrdinaryReturnFactsFixture();const raw:Record<string,unknown>=structuredClone(facts);if(kind==='unknownCategory')delete facts.sp.categories['2'];if(kind==='futureReceipt'){facts.timing.kind='filed';facts.timing.asOfDate='2024-01-01';}if(kind==='unknownWithholding')delete input.w2s[0].stateTaxWithheld;if(kind==='wrongOwner')facts.owner.originalTaxpayer.ssn='999-99-9999';if(kind==='unknownPrior')Object.assign(facts.payments.priorReturn,{status:'unknown'});if(kind==='unknownRefund')Object.assign(facts.disposition,{refundRequested:undefined});if(kind==='scalarPenalty')raw.penalty='0';if(kind==='missingPaymentDate')Object.assign(facts.timing.remainingTaxPayment,{date:undefined});expect(()=>calculatePAOrdinaryReturnFacts(input,kind==='scalarPenalty'?raw:facts)).toThrow();});
it('PA ordinary facts retain actual service wages apart from taxable residency income',()=>{const {input,facts}=paOrdinaryReturnFactsFixture('part_year');expect(calculatePAOrdinaryReturnFacts(input,facts).actualPAServiceCompensation.toString()).toBe('6000');});

it.each(['estimated', 'extension'] as const)('PA ordinary facts hold a future 2026 actual %s receipt until observed', kind => {
 const {input, facts} = paOrdinaryReturnFactsFixture('resident', 2026);
 const date = '2027-01-15';
 facts.timing.asOfDate = date;
 const raw = {...facts, payments: {...facts.payments, rows: [{
  sourceReference: 'Synthetic actual PA payment confirmation',
  intendedInstallment: kind === 'estimated' ? 4 : null,
  original: {accountName: 'Avery Pennsylvania', accountSsn: input.taxpayer.primary.ssn, taxYear: 2026,
   returnType: 'pa40', kind, date, amount: '50.25', confirmationNumber: 'PA-JAN15'},
 }]}};
 const run = () => calculatePAOrdinaryReturnFacts(input, raw);
 vi.useFakeTimers({toFake: ['Date']});
 try {
  vi.setSystemTime(new Date(2027, 0, 14, 12));
  expect(run).toThrow(/actual receipt.*future/i);
  vi.setSystemTime(new Date(2027, 0, 15, 12));
  raw.timing.asOfDate = '2027-01-14';
  expect(run).toThrow(/actual receipt.*future/i);
  raw.timing.asOfDate = date;
  const result = run();
  const total = kind === 'estimated' ? result.quarterlyEstimatedPayments[3] : result.extensionPayment;
  expect(total.toFixed()).toBe('50.25');
  expect(result.timing.remainingTaxPayment.status).toBe('expected_payment');
 } finally {
  vi.useRealTimers();
 }
});

it('PA ordinary facts preserve the 2025 observation rules', () => {
 const {input, facts} = paOrdinaryReturnFactsFixture('resident', 2025);
 facts.timing.asOfDate = '2025-06-01';
 vi.useFakeTimers({toFake: ['Date']});
 try {
  vi.setSystemTime(new Date(2025, 5, 1, 12));
  expect(calculatePAOrdinaryReturnFacts(input, facts).paTaxableIncome.toFixed()).toBe('50120');
 } finally {
  vi.useRealTimers();
 }
});

it('PA ordinary facts use actual 2026 second installment June15', () => {
 const {input, facts} = paOrdinaryReturnFactsFixture('resident', 2026);
 Object.assign(input.paResidencySources.wages[0].payroll[0], {paidOn: '2026-06-14', serviceThrough: '2026-06-14'});
 input.paResidencySources.interest[0].credits[0].creditedOn = '2026-06-14';
 vi.setSystemTime(new Date(2026, 5, 16, 12));
 facts.timing.asOfDate = '2026-06-15';
 facts.payments.rows = [{sourceReference: 'Actual June15', intendedInstallment: 2, original: {
  accountName: 'Avery Pennsylvania', accountSsn: input.taxpayer.primary.ssn, taxYear: 2026,
  returnType: 'pa40', kind: 'estimated', date: '2026-06-15', amount: '50', confirmationNumber: 'JUNE15',
 }}];
 expect(calculatePAOrdinaryReturnFacts(input, facts).quarterlyEstimatedPayments.map(x => x.toString())).toEqual(['0', '50', '0', '0']);
 facts.timing.asOfDate = '2026-06-16';
 facts.payments.rows[0].original.date = '2026-06-16';
 expect(() => calculatePAOrdinaryReturnFacts(input, facts)).toThrow(/dated|endpoint|installment/i);
});
it('PA ordinary facts preserve actual additional SP source amount',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();facts.sp.categories['5']={status:'entries',sourceReference:'Actual gift source',entries:[{sourceReference:'Actual private gift receipt',date:'2025-08-01',amount:'250.25',notElsewhereConfirmed:true}]};expect(calculatePAOrdinaryReturnFacts(input,facts).spOtherIncomeByLine['5'].toString()).toBe('250');});
it.each(['actualFutureReceipt','wrongReceiptYear','wrongReceiptKind','wrongReceiptOwner','wrongInstallmentDate','unknownAmount'])('PA ordinary facts reject actual payment %s',kind=>{const {input,facts}=paOrdinaryReturnFactsFixture();const original={accountName:'Avery Pennsylvania',accountSsn:input.taxpayer.primary.ssn,taxYear:2025,returnType:'pa40',kind:'estimated',date:'2025-04-15',amount:'50',confirmationNumber:'CONFIRM'};facts.timing.asOfDate='2025-04-15';if(kind==='actualFutureReceipt')facts.timing.asOfDate='2025-04-14';if(kind==='wrongReceiptYear')original.taxYear=2024;if(kind==='wrongReceiptKind')original.kind='balance';if(kind==='wrongReceiptOwner')original.accountName='Someone Else';if(kind==='wrongInstallmentDate'){original.date='2025-04-16';facts.timing.asOfDate='2025-04-17';}if(kind==='unknownAmount')original.amount='';facts.payments.rows=[{sourceReference:'Actual payment source',intendedInstallment:1,original}];expect(()=>calculatePAOrdinaryReturnFacts(input,facts)).toThrow();});
it.each(['J','M'])('PA ordinary facts retain but guard household filing %s',choice=>{const {input,facts}=paOrdinaryReturnFactsFixture();facts.filing.choice=choice;expect(()=>calculatePAOrdinaryReturnFacts(input,facts)).toThrow(/household|spouse|successor/i);});
it('PA ordinary facts never infer dependent claimant household eligibility',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();facts.filing.claimedAsDependentOnAnotherReturn=true;expect(()=>calculatePAOrdinaryReturnFacts(input,facts)).toThrow(/household|dependent/i);});
it('PA ordinary facts require source dependent qualification',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();const raw={...facts,filing:{...facts.filing,dependentChildren:[{firstName:'Child',lastName:'Pennsylvania'}]}};expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/dependent|source|shape/i);});
it.each(['H','Z'])('PA ordinary facts reject unsupported donation %s',code=>{const {input,facts}=paOrdinaryReturnFactsFixture();facts.disposition={kind:'allocation',sourceReference:'Actual election',refundRequested:'0',nextYearCreditRequested:'0',donations:[{code,amount:'10'}]};expect(()=>calculatePAOrdinaryReturnFacts(input,facts)).toThrow(/donation|Schedule P|code/i);});
it('PA ordinary facts reject unknown original purchase amount',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();const raw={...facts,useTax:{status:'itemized',sourceReference:'Actual purchase source',locality:'remainder_of_pa',classificationConfirmed:true,purchases:[{sourceReference:'Actual receipt',date:'2025-01-01',kind:'goods',taxableAmount:'100',allowableTaxPaid:'0',original:{date:'2025-01-01',amount:'',taxPaid:'0',receiptNumber:'ACTUAL'}}]}};expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/purchase|original|amount/i);});
it('PA ordinary facts distinguish actual prior zero and available elected credit',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();expect(calculatePAOrdinaryReturnFacts(input,facts).priorYearPATaxableIncome).toBeUndefined();const account={accountName:'Avery Pennsylvania',accountSsn:input.taxpayer.primary.ssn};const raw={...facts,payments:{...facts.payments,priorReturn:{status:'return',sourceReference:'Actual filed prior',filedConfirmed:true,fullYearResidentConfirmed:true,original:{...account,taxYear:2024,returnType:'pa40',residency:'resident',filingStatus:'S',filedOn:'2025-03-01',taxableIncome:'0',taxForgivenessCredit:'0'}},priorCredit:{status:'available',sourceReference:'Actual current account and prior election',priorOriginalElection:{...account,taxYear:2024,creditElected:'25'},currentOriginalAccount:{...account,taxYear:2025,availableCredit:'25',noOffsetsReversalsOrRefundsConfirmed:true}}}};const p=calculatePAOrdinaryReturnFacts(input,raw);expect(p.priorYearPATaxableIncome?.toString()).toBe('0');expect(p.priorYear100PercentForgiveness).toBe(false);expect(p.priorCreditCarryforward.toString()).toBe('25');raw.payments.priorCredit.currentOriginalAccount.availableCredit='24';expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/credit|account|original/i);});
it('PA ordinary facts require completed prior SP before 100percent forgiveness',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();const account={accountName:'Avery Pennsylvania',accountSsn:input.taxpayer.primary.ssn};const priorReturn={status:'return',sourceReference:'Actual filed prior',filedConfirmed:true,fullYearResidentConfirmed:true,original:{...account,taxYear:2024,returnType:'pa40',residency:'resident',filingStatus:'S',filedOn:'2025-03-01',taxableIncome:'2500',taxForgivenessCredit:'77'}};const raw={...facts,payments:{...facts.payments,priorReturn:{...priorReturn,completedSP:{sourceReference:'Actual completed prior SP',factsConfirmed:true,original:{...account,taxYear:2024,filingCategory:'unmarried',dependents:0,paTaxableIncome:'2500',nontaxableIncome:'0',taxLiability:'77',residentCredit:'0',reportedForgivenessPercentage:'100',reportedCredit:'77',allWorldwideSourcesCompleteConfirmed:true,claimedDependentSsns:[]}}}}};expect(calculatePAOrdinaryReturnFacts(input,{...facts,payments:{...facts.payments,priorReturn}}).priorYear100PercentForgiveness).toBe(false);expect(calculatePAOrdinaryReturnFacts(input,raw).priorYear100PercentForgiveness).toBe(true);raw.payments.priorReturn.completedSP.original.reportedCredit='76';expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/SP|forgiveness|reported/i);});

function withActualChildRelationship(relationship:string){const {input,facts}=paOrdinaryReturnFactsFixture();input.taxpayer.dependents=[{firstName:'Taylor',lastName:'Pennsylvania',ssn:'900-70-0322',relationship,dateOfBirth:'2000-01-01',monthsLivedWithYou:12,qualifiesForCTC:false,qualifiesForODC:true,qualifiesForEIC:false}];const raw={...facts,originalFederalSources:snapshotPAOrdinaryReturnOriginals(input),filing:{...facts.filing,dependentChildren:[{sourceReference:'Actual dependent relation and federal claim',factsConfirmed:true,originalIndex:0,originalFederalDependent:structuredClone(input.taxpayer.dependents[0]),relationship:'natural_child',federalReturnClaimConfirmed:true,noOtherClaimByAgreementOrDecreeConfirmed:true}]}};return {input,raw};}
it('PA ordinary facts bind child classification to actual federal relationship',()=>{const {input,raw}=withActualChildRelationship('Brother');expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/relationship|child|original/i);});
it('PA ordinary facts retain an actual qualifying adult child',()=>{const {input,raw}=withActualChildRelationship('Son');expect(calculatePAOrdinaryReturnFacts(input,raw).spDependentChildren).toBe(1);});
it('PA ordinary facts reject a future-born source dependent',()=>{const {input,raw}=withActualChildRelationship('Son');input.taxpayer.dependents[0].dateOfBirth='2027-01-01';raw.filing.dependentChildren[0].originalFederalDependent=structuredClone(input.taxpayer.dependents[0]);raw.originalFederalSources=snapshotPAOrdinaryReturnOriginals(input);expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/child|birth|date/i);});
it('PA ordinary facts reject duplicate actual child identities',()=>{const {input,raw}=withActualChildRelationship('Son');input.taxpayer.dependents.push(structuredClone(input.taxpayer.dependents[0]));raw.filing.dependentChildren.push({...structuredClone(raw.filing.dependentChildren[0]),originalIndex:1,sourceReference:'Different label same actual child'});raw.originalFederalSources=snapshotPAOrdinaryReturnOriginals(input);expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/duplicate|child|identity/i);});
it('PA ordinary facts normalize complete actual multistate W2 withholding',()=>{
 const {input,facts}=paOrdinaryReturnFactsFixture();const w=input.w2s[0];Object.assign(w,{state:'OH',stateTaxWithheld:'1000',stateWages:'50000'});
 const packet={sourceTaxYear:2025,sourceReference:'Actual confirmed two-state W2 original',sourceFactsConfirmed:true,owner:{accountHolder:'primary',originalTaxpayer:structuredClone(facts.owner.originalTaxpayer)},originalW2:structuredClone(w),currentUncorrectedNonvoidOriginalConfirmed:true,allOriginalBoxesKnownConfirmed:true,singleOriginalWithoutContinuationConfirmed:true,allOriginalPagesAndCopiesCheckedConfirmed:true,stateReporting:'multiple',localReporting:'none',legacyScalarProjection:'first_entered_rows',stateRows:[{printedRow:1,sourceReference:'Actual Ohio row1',state:'OH',employerStateIDStatus:'reported',employerStateID:'OH-actual-employer-ID',wages:'50000',withheld:'1000'},{printedRow:2,sourceReference:'Actual Pennsylvania row2',state:'PA',employerStateIDStatus:'reported',employerStateID:'PA-actual-employer-ID',wages:'50000',withheld:'1535'}],localRows:[]};Object.assign(w,{stateLocalSources:packet});input.paResidencySources.wages[0].original=structuredClone(w);const raw={...facts,originalFederalSources:snapshotPAOrdinaryReturnOriginals(input)};
 const projected=calculatePAOrdinaryReturnFacts(input,raw);expect(projected.paWithholding.toString()).toBe('1535');expect(w.stateTaxWithheld).toBe('1000');expect(raw.originalFederalSources).toMatchObject({w2s:[{stateLocalSources:{stateRows:[{state:'OH',withheld:'1000'},{state:'PA',withheld:'1535'}]}}]});
 const before=projected.sourceCommitment;packet.stateRows[0].employerStateID='Different current actual OH employer ID';input.paResidencySources.wages[0].original=structuredClone(w);raw.originalFederalSources=snapshotPAOrdinaryReturnOriginals(input);expect(calculatePAOrdinaryReturnFacts(input,raw).sourceCommitment).not.toBe(before);
 packet.stateRows[1].withheld='';input.paResidencySources.wages[0].original=structuredClone(w);raw.originalFederalSources=snapshotPAOrdinaryReturnOriginals(input);expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/actual|source|amount/i);
});

// Spec: state/pa-ordinary-return-facts.yaml claiming-household-other-taxpayer.
it('PA ordinary facts reject self as the claiming household taxpayer',()=>{
 const {input,facts}=paOrdinaryReturnFactsFixture();
 const household={sourceReference:'Actual completed other-household SP',factsConfirmed:true,original:{accountName:'Casey Parent',accountSsn:'900-70-0399',taxYear:2025,filingCategory:'unmarried',dependents:1,paTaxableIncome:'1000',nontaxableIncome:'0',taxLiability:'31',residentCredit:'0',reportedForgivenessPercentage:'100',reportedCredit:'31',allWorldwideSourcesCompleteConfirmed:true,claimedDependentSsns:[input.taxpayer.primary.ssn]}};
 const raw={...facts,filing:{...facts.filing,claimedAsDependentOnAnotherReturn:true,claimingHouseholdSP:household}};
 expect(calculatePAOrdinaryReturnFacts(input,raw).claimingHouseholdQualifies).toBe(true);
 household.original.accountName='Avery Pennsylvania';household.original.accountSsn=input.taxpayer.primary.ssn;
 expect(()=>calculatePAOrdinaryReturnFacts(input,raw)).toThrow(/household|another|identity/i);
});
// Spec: state/pa-ordinary-return-facts.yaml replayed-income-source-commitment.
it('PA ordinary facts bind replayed bank timing to the source commitment',()=>{
 const {input,facts}=paOrdinaryReturnFactsFixture('part_year');const before=calculatePAOrdinaryReturnFacts(input,facts);
 expect(before.paTaxableIncome.toString()).toBe('26040');expect(before.spOutsidePAIncome.toString()).toBe('24080');
 input.paResidencySources.interest[0].credits[0].creditedOn='2025-08-31';const after=calculatePAOrdinaryReturnFacts(input,facts);
 expect(after.paTaxableIncome.toString()).toBe('26120');expect(after.spOutsidePAIncome.toString()).toBe('24000');
 expect(after.sourceCommitment).not.toBe(before.sourceCommitment);
 // Attaching the ordinary packet itself must not create a self-root hash change.
 Object.assign(input,{paOrdinaryReturnFacts:structuredClone(facts)});
 expect(calculatePAOrdinaryReturnFacts(input,facts).sourceCommitment).toBe(after.sourceCommitment);
});
// Spec: state/pa-ordinary-return-facts.yaml replayed-reciprocity-source-commitment.
it('PA ordinary facts bind replayed reciprocity originals to the source commitment',()=>{
 const ordinary=paOrdinaryReturnFactsFixture();const f=paReciprocityFixture();const input=Object.assign(f.input,{paResidencySources:f.residencySources,paReciprocitySources:f.reciprocalSources});
 const facts={...ordinary.facts,originalFederalSources:snapshotPAOrdinaryReturnOriginals(input)};const before=calculatePAOrdinaryReturnFacts(input,facts);
 expect(before.paTaxableIncome.toString()).toBe('0');expect(before.spOutsidePAIncome.toString()).toBe('50000');
 Object.assign(input.paReciprocitySources.segments[0],{employerIsPASCorporation:true,shareholderEmployee:true,actualOwnershipPercent:'20'});
 const after=calculatePAOrdinaryReturnFacts(input,facts);expect(after.paTaxableIncome.toString()).toBe('50000');expect(after.spOutsidePAIncome.toString()).toBe('0');expect(after.sourceCommitment).not.toBe(before.sourceCommitment);
});

it('PA ordinary facts retain the predecessor actual April14 payment50 before the first due date',()=>{const {input,facts}=paOrdinaryReturnFactsFixture();facts.timing.asOfDate='2025-04-15';facts.payments.rows=[{sourceReference:'Actual payment source',intendedInstallment:1,original:{accountName:'Avery Pennsylvania',accountSsn:input.taxpayer.primary.ssn,taxYear:2025,returnType:'pa40',kind:'estimated',date:'2025-04-14',amount:'50',confirmationNumber:'CONFIRM'}}];const p=calculatePAOrdinaryReturnFacts(input,facts);expect(p.estimatedPayments.toFixed()).toBe('50');expect(p.quarterlyEstimatedPayments.map(value=>value.toFixed())).toEqual(['50','0','0','0']);expect(p.hasNonendpointEstimatedPayment).toBe(true);expect(p.facts.payments.rows[0].original.date).toBe('2025-04-14');});
