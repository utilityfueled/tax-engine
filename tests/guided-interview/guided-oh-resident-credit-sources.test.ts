/** Spec: spec/state/oh-resident-credit-native.yaml. Existing APIs only, no new-module imports. */
import {expect,it,vi} from 'vitest';
import * as federal from '@/engine/federal';
import {calculateOhioResidentReturnFromFederal} from '@/engine/state/oh-engine';
import {buildOhioResidentCreditSource,readOhioResidentCreditSource} from '@/engine/state/oh-resident-credit-source';
import {buildGuidedStateOriginals} from '@/lib/guided-state-engine-inputs';
import {updateSectionData,validateSection} from '@/lib/guided-interview-flow';
import {confirmGuidedOhioResidentCreditSources} from '@/lib/guided-ohio-resident-credit-sources';
import {ohioResidentCreditFixture} from '../fixtures/oh-resident-credit-sources';
import {guidedResidentCreditFixture,recordAt,required} from '../fixtures/guided-oh-resident-credit-complete';
function run(f:ReturnType<typeof guidedResidentCreditFixture>){const input=buildGuidedStateOriginals(f.input,f.state);return{input,result:calculateOhioResidentReturnFromFederal({taxInput:input,federalResult:federal.calculateFederalTax(input)})};}
it('preserves canonical source original before native origination',()=>{const f=ohioResidentCreditFixture();const result=calculateOhioResidentReturnFromFederal({taxInput:f.input,federalResult:federal.calculateFederalTax(f.input)});expect(result.residentCredit?.totalResidentCredit.toString()).toBe('1000');expect(result.it1040.line26_refund.toString()).toBe('677');});
it.each(['ordinary','distinct','cents','cap','zero']as const)('originates actual resident credit through existing guide API %s',kind=>{const f=guidedResidentCreditFixture(kind);expect(f.input.ohioResidency).toBeUndefined();expect(f.input.ohioPayments).toBeUndefined();const{input,result}=run(f);expect(input.ohioResidency?.residentCreditSources).toBeDefined();expect(result.it1040.line3_ohioAgi.toString()).toBe('100000');expect(result.it1040.line8c_totalTax.toString()).toBe('2323');expect(result.residentCredit?.line6_ohioTaxOnOtherStateIncome.toString()).toBe(kind==='zero'?'0':'1394');expect(result.residentCredit?.totalResidentCredit.toString()).toBe(f.expected.credit);expect(result.it1040.line10_taxAfterCredits.toString()).toBe(f.expected.tax);expect(result.it1040.line26_refund.toString()).toBe(f.expected.refund);expect(result.nonresidentCreditResult?.line20.toString()).toBe('0');});
it.each(['ordinary','distinct']as const)('replays retained native originals without refreshing or mutating them %s',kind=>{const f=guidedResidentCreditFixture(kind),before=structuredClone(f.state),inputBefore=structuredClone(f.input);const a=run(f);f.state=JSON.parse(JSON.stringify(f.state));const b=run(f);expect(b.input).toEqual(a.input);expect(b.result.it1040.line26_refund.toString()).toBe('677');expect(f.input).toEqual(inputBefore);expect(JSON.stringify(f.state)).toBe(JSON.stringify(before));expect(JSON.stringify(b.result.lines)).not.toMatch(/900-71-0412|PRIVATE-|09100001100000/);});

it.each(['distinct', 'cents'] as const)('calculates current federal originals once per guided confirmation or replay %s', kind => {
  const f = guidedResidentCreditFixture(kind);
  const before = structuredClone({ input: f.input, state: f.state });
  const calculate = vi.spyOn(federal, 'calculateFederalTax');
  try {
    const confirmed = confirmGuidedOhioResidentCreditSources(f.input, required(f.residency.residentCreditSources), f.residency, f.payments);
    expect(confirmed.sourceFactsConfirmed).toBe(true);
    expect.soft(calculate).toHaveBeenCalledTimes(1);
    calculate.mockClear();

    const reopened = JSON.parse(JSON.stringify(f.state)) as typeof f.state;
    const canonical = buildGuidedStateOriginals(f.input, reopened);
    expect.soft(calculate).toHaveBeenCalledTimes(1);
    expect({ input: f.input, state: f.state }).toEqual(before);

    const result = calculateOhioResidentReturnFromFederal({ taxInput: canonical, federalResult: federal.calculateFederalTax(canonical) });
    expect(result.residentCredit?.totalResidentCredit.toString()).toBe(f.expected.credit);
    expect(result.it1040.line10_taxAfterCredits.toString()).toBe(f.expected.tax);
    expect(result.it1040.line26_refund.toString()).toBe(f.expected.refund);
  } finally {
    calculate.mockRestore();
  }
});

it('independently verifies the complete result supplied to the public adapter', () => {
  const f = ohioResidentCreditFixture();
  const current = federal.calculateFederalTax(f.input);
  const facts = required(f.input.ohioResidency);
  const before = structuredClone(f.input);
  const calculate = vi.spyOn(federal, 'calculateFederalTax');
  try {
    const context = buildOhioResidentCreditSource(f.input, current, facts);
    expect(calculate).toHaveBeenCalledExactlyOnceWith(f.input);
    expect(readOhioResidentCreditSource(context, facts).otherStateTaxes).toEqual([
      { stateCode: 'VA', incomeType: 'compensation', doubleTaxedIncome: '60000', taxPaid: '1000' },
    ]);
    calculate.mockClear();

    const stale = { ...current, refund: current.refund.plus('0.01') };
    expect(() => buildOhioResidentCreditSource(f.input, stale, facts)).toThrow('fresh canonical federal calculation required');
    expect(calculate).toHaveBeenCalledExactlyOnceWith(f.input);
    expect(f.input).toEqual(before);
  } finally {
    calculate.mockRestore();
  }
});

type Fixture=ReturnType<typeof guidedResidentCreditFixture>;
const negatives:Array<[string,(f:Fixture)=>void]>=[
 ['unknown-child',f=>{f.draft.sourceFactsConfirmed=null;}],['missing-child',f=>{Reflect.deleteProperty(f.residency,'residentCreditSources');f.input.ohioResidency=ohioResidentCreditFixture().input.ohioResidency;} ],
 ['missing-W2-capture',f=>{Reflect.deleteProperty(f.draft,'originalW2');}],['missing-original-inventory',f=>{Reflect.deleteProperty(f.draft,'originalFederalSources');}],['missing-packet-commitment',f=>{Reflect.deleteProperty(f.draft,'originalResidentCreditSourcePacket');}],['missing-lossless-metadata',f=>{Reflect.deleteProperty(f.draft,'originalW2UndefinedPaths');}],
 ['unknown-payments-list',f=>{recordAt(f.draft,'completedAccount').payments=null;}],['unknown-refunds-list',f=>{recordAt(f.draft,'completedAccount').refunds=null;}],['unreviewed-payments-list',f=>{f.draft.paymentsReviewed=null;}],['unreviewed-refunds-list',f=>{f.draft.refundsReviewed=null;}],
 ['blank-source-year',f=>{f.draft.sourceTaxYear='';}],['wrong-source-year',f=>{f.draft.sourceTaxYear='2024';}],['other-owner',f=>{f.draft.accountHolder='spouse';}],['no-complete-income-facts',f=>{f.draft.noOtherIncomeOrAdjustmentsConfirmed=null;}],['source-reference-only-change',f=>{f.draft.sourceReference='PRIVATE-EQUAL-DOLLAR-CHANGED-ORIGINAL';}],
 ['same-cash-account-reference',f=>{recordAt(f.draft,'completedAccount').sourceReference='PRIVATE-EQUAL-ACCOUNT-REPLACEMENT';}],['same-cash-refund-identity',f=>{recordAt(f.draft,'completedAccount','refunds',0).sourceReference='PRIVATE-EQUAL-REFUND-REPLACEMENT';}],['statement-owner-change',f=>{recordAt(f.draft,'completedAccount','originalTaxpayer').ssn='900-71-0999';}],
 ['unknown-actual-withholding',f=>{recordAt(f.draft,'filedReturn').withholding='';}],['negative-tax',f=>{recordAt(f.draft,'completedAccount').netIncomeTax='-1';}],['overprecision',f=>{recordAt(f.draft,'filedReturn').netIncomeTax='1000.001';}],['unpaid-account',f=>{recordAt(f.draft,'completedAccount').unpaidTax='1';}],['pending-refund-claim',f=>{recordAt(f.draft,'completedAccount').noPendingChangesOrRefundClaimsConfirmed=false;}],
 ['missing-service-period',f=>{const rows=Reflect.get(f.draft,'serviceRows');if(!Array.isArray(rows))throw Error('Actual service originals required');rows.pop();}],['same-cash-current-W2-identity',f=>{required(f.input.w2s[0]).employer.name='Different actual ordinary employer';}],['unknown-Ohio-payment',f=>{f.payments.sourceFactsConfirmed=null;}],['unknown-domicile',f=>{f.residency.sourceFactsConfirmed=null;}],
 ['duplicate-transaction-bank-trace',f=>{recordAt(f.draft,'completedAccount','payments',2,'transactionOriginals','bankTransferOriginal').achTraceNumber='091000011000001';recordAt(f.draft,'completedAccount','payments',2,'transactionOriginals','agencyPostingOriginal').achTraceNumber='091000011000001';}],['duplicate-transaction-agency-posting',f=>{recordAt(f.draft,'completedAccount','payments',2,'transactionOriginals','agencyPostingOriginal').postingId='VA-2026-POST-70001';}],['renamed-duplicate-without-transaction-proof',f=>{Reflect.deleteProperty(recordAt(f.draft,'completedAccount','payments',1),'transactionOriginals');}],['wrong-transaction-account',f=>{recordAt(f.draft,'completedAccount','payments',1,'transactionOriginals','agencyPostingOriginal').accountSourceReference='PRIVATE-OTHER-ACCOUNT';}],
 ['unsafe-undefined-path',f=>{f.draft.originalW2UndefinedPaths=[['__proto__','polluted']];}],['overwriting-undefined-path',f=>{f.draft.originalW2UndefinedPaths=[['wages']];}],['out-of-bounds-undefined-path',f=>{f.draft.originalW2UndefinedPaths=[['stateLocalSources','stateRows',99,'wages']];}],
];
it.each(negatives)('rejects missing stale or unsupported native resident credit %s',(_name,change)=>{const f=guidedResidentCreditFixture('distinct');change(f);expect(()=>run(f)).toThrow();});
it.each(['owner','residency','Ohio-payment','VA-account','VA-receipt']as const)('revokes linked resident credit after actual %s edit',kind=>{const f=guidedResidentCreditFixture();let next;if(kind==='owner'){const p=required(f.state.sectionData['personal-info']);next=updateSectionData(f.state,'personal-info',{...p,lastName:'Different current owner'});}else{const data=structuredClone(required(f.state.sectionData['state-return']));const residency=required(data.ohioResidency),draft=recordAt(residency,'residentCreditSources');if(kind==='residency')residency.sourceReference='Different domicile original';else if(kind==='Ohio-payment')required(data.ohioPayments).sourceReference='Different current Ohio payment account';else if(kind==='VA-account')recordAt(draft,'completedAccount').sourceReference='Different actual same-cash account';else recordAt(draft,'completedAccount','refunds',0).sourceReference='Different actual same-cash receipt';next=updateSectionData(f.state,'state-return',data);}const actual=required(next.sectionData['state-return']?.ohioResidency);expect(actual.sourceFactsConfirmed).not.toBe(true);expect(recordAt(actual,'residentCreditSources').sourceFactsConfirmed).not.toBe(true);expect(validateSection(next,'state-return').status).not.toBe('complete');});
