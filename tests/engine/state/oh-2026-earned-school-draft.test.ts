// Spec: spec/state/oh-2026-earned-school-draft.yaml
import Decimal from 'decimal.js';
import {afterEach,beforeEach,it,expect,vi} from 'vitest';
import {calculateFederalTax} from '@/engine/federal.js';
import {TaxYearInputSchema} from '@/models/inputs.js';
import {calculateOhio2026OrdinarySource,calculateOhio2026EarnedSchoolEmployeeSource,readOhio2026OrdinarySource} from '@/engine/state/oh-2026-ordinary-source.js';
import {calculateOhio2026SchoolSource,readOhio2026SchoolSource} from '@/engine/state/oh-2026-school-source.js';
import {ohio2026OrdinaryFixture} from '../../fixtures/oh-2026-ordinary-return.js';
import {calculateOhio2026ReturnDraftFromSources} from '@/engine/state/oh-engine.js';
import {ohio2026EarnedSchoolDraftFixture,rebindOhio2026EarnedSchoolDraft} from '../../fixtures/ohio-2026-earned-school-draft.js';

// Completed annual payroll in these fixtures is observed during the 2027 filing season.
beforeEach(() => vi.setSystemTime(new Date(2027, 2, 1, 12)));
afterEach(() => vi.useRealTimers());

it('composes independent literal school and state drafts',()=>{const p=ohio2026EarnedSchoolDraftFixture();const before=JSON.stringify(p);const r=calculateOhio2026ReturnDraftFromSources({taxInput:p.input,sources:p.sources}) as unknown as {state:{incomeTax:{toString():string};withholding:{toString():string};refund:{toString():string}};school:{incomeTax:{toString():string};withholding:{toString():string};refund:{toString():string}}};expect(r.state.incomeTax.toString()).toBe('932');expect(r.state.withholding.toString()).toBe('1000');expect(r.state.refund.toString()).toBe('68');expect(r.school.incomeTax.toString()).toBe('625');expect(r.school.withholding.toString()).toBe('625');expect(r.school.refund.toString()).toBe('0');expect(JSON.stringify(p)).toBe(before);});

const run=(p:ReturnType<typeof ohio2026EarnedSchoolDraftFixture>)=>calculateOhio2026ReturnDraftFromSources({taxInput:p.input,sources:p.sources});

it('holds unobserved accounts and actual Ohio filing in the earned-school state companion', () => {
  const p = ohio2026EarnedSchoolDraftFixture();
  const payments = p.input.ohioPayments;
  if (!payments) throw new Error('Complete Ohio payment originals required');
  try {
    vi.setSystemTime(new Date(2026, 11, 31, 12));
    expect.soft(() => run(p)).toThrow(/actual Ohio payment observation dated no later than today/);
    vi.setSystemTime(new Date(2027, 2, 1, 12));
    expect(run(p).state.withholding.toFixed()).toBe('1000');
    payments.currentTiming = { kind: 'filed', filedDate: '2027-03-01', asOfDate: '2027-03-01' };
    rebindOhio2026EarnedSchoolDraft(p);
    vi.setSystemTime(new Date(2027, 1, 28, 12));
    expect.soft(() => run(p)).toThrow(/actual filed return date.*observation/i);
    vi.setSystemTime(new Date(2027, 2, 1, 12));
    expect(run(p)).toMatchObject({ calculationStatus: 'incomplete', filingQualified: false });
  } finally {
    vi.useRealTimers();
  }
});

it('holds unobserved filed SD100 while retaining a planned school filing date', () => {
  const p = ohio2026EarnedSchoolDraftFixture();
  present(p.input.ohioPayments).currentTiming.asOfDate = '2027-02-28';
  rebindOhio2026EarnedSchoolDraft(p);
  const proof = p.sources.schoolPaymentSources;
  const sources = {
    ...p.sources,
    schoolPaymentSources: {
      ...proof,
      payments: {
        ...proof.payments,
        currentTiming: { kind: 'filed' as const, filedDate: '2027-03-01', asOfDate: '2027-03-01' },
      },
    },
  };
  const draft = () => calculateOhio2026ReturnDraftFromSources({ taxInput: p.input, sources });
  try {
    vi.setSystemTime(new Date(2027, 1, 28, 12));
    expect(run(p).school.incomeTax.toFixed()).toBe('625');
    expect(() => draft()).toThrow(/actual filed school return date.*observation/i);
    vi.setSystemTime(new Date(2027, 2, 1, 12));
    expect(draft().school.incomeTax.toFixed()).toBe('625');
  } finally {
    vi.useRealTimers();
  }
});

it('checks the Finder lookup against the supplied school observation date', () => {
  const p = ohio2026EarnedSchoolDraftFixture();
  const timing = p.sources.schoolPaymentSources.payments.currentTiming;
  p.sources.schoolSources.residence.finder.lookupDate = timing.asOfDate;
  rebindOhio2026EarnedSchoolDraft(p);
  expect(run(p).school.incomeTax.toFixed()).toBe('625');

  p.sources.schoolSources.residence.finder.lookupDate = '2027-03-02';
  rebindOhio2026EarnedSchoolDraft(p);
  const unobserved = /Finder lookup date.*observation date/i;
  expect.soft(() => calculateOhio2026EarnedSchoolEmployeeSource(p.input, p.sources)).toThrow(unobserved);
  expect.soft(() => run(p)).toThrow(unobserved);
});

function withSeniorSchoolOwner(wages: string, schoolWithholding: string, birthDate = '1961-12-31') {
  const p = ohio2026EarnedSchoolDraftFixture(wages, schoolWithholding, '10000');
  p.input.taxpayer.primary.dateOfBirth = birthDate;
  p.sources.schoolSources.owner.originalTaxpayer.dateOfBirth = birthDate;
  p.sources.schoolPaymentSources.owner.originalTaxpayer.dateOfBirth = birthDate;
  const sources = { ...p.sources, seniorCreditHistory: [{
    accountHolder: 'primary' as const, dateOfBirth: birthDate, sourceReference: 'PRIVATE-SENIOR-HISTORY',
    completeOhioCreditHistoryConfirmed: true as const, noPriorSeniorLumpSumElectionConfirmed: true as const,
    noRetirementCreditCarryforwardConfirmed: true as const,
  }] };
  const packet = { input: p.input, sources };
  rebindOhio2026EarnedSchoolDraft(packet);
  return packet;
}

it('applies school and state senior credits separately', () => {
  const result = run(withSeniorSchoolOwner('50000', '575'));
  expect(result.state.seniorCitizenCredit?.toFixed()).toBe('50');
  expect(result.state.incomeTax.toFixed()).toBe('882');
  expect(result.school.taxBeforeCredits.toFixed()).toBe('625');
  expect(result.school.seniorCredit.toFixed()).toBe('50');
  expect(result.school.incomeTax.toFixed()).toBe('575');
  expect(result.school.refund.toFixed()).toBe('0');

  const overStateLimit = run(withSeniorSchoolOwner('101900', '1224'));
  expect(overStateLimit.state.seniorCitizenCredit?.toFixed()).toBe('0');
  expect(overStateLimit.school.taxBeforeCredits.toFixed()).toBe('1274');
  expect(overStateLimit.school.seniorCredit.toFixed()).toBe('50');
  expect(overStateLimit.school.incomeTax.toFixed()).toBe('1224');
  expect(overStateLimit.school.refund.toFixed()).toBe('0');
});

it('caps the school senior credit at the district liability', () => {
  const p = withSeniorSchoolOwner('19540', '0');
  const w2 = p.input.w2s[0];
  const row = w2?.stateLocalSources?.localRows[0];
  const classifiedRow = p.sources.schoolSources.w2Sources[0]?.localRows[0];
  if (!w2 || !row || !classifiedRow) throw Error('Fictional actual school withholding sources required');
  const { residence } = p.sources.schoolSources;
  residence.districtCode = '1704';
  Object.assign(residence.finder, { districtCode: '1704', districtName: 'Crestline EVSD', rate: '0.0025' });
  p.sources.schoolPaymentSources.districtCode = '1704';
  w2.localityName = '1704 Crestline EVSD';
  row.localityName = w2.localityName;
  classifiedRow.districtCode = '1704';
  rebindOhio2026EarnedSchoolDraft(p);
  const result = run(p);
  expect(result.school.rawTaxLevy.toFixed()).toBe('48.85');
  expect(result.school.taxBeforeCredits.toFixed()).toBe('49');
  expect(result.school.seniorCredit.toFixed()).toBe('49');
  expect(result.school.incomeTax.toFixed()).toBe('0');
  expect(result.school.refund.toFixed()).toBe('0');
});

it('requires exact separate withholding and complete senior source history', () => {
  expect(() => run(withSeniorSchoolOwner('50000.01', '575'))).toThrow(/raw and reported/);
  const p = withSeniorSchoolOwner('50000', '625.25');
  const { seniorCreditHistory: _history, ...sources } = p.sources;
  expect(() => run({ ...p, sources })).toThrow(/senior credit history/);
  expect(() => run(withSeniorSchoolOwner('50000', '625.25', '1962-01-01'))).toThrow(/age|under65/);
  expect(() => calculateOhio2026SchoolSource(p.input, p.sources.schoolSources)).toThrow(/under65/);
});

it.each([{"wages": "19540", "schoolWithholding": "245", "rawLevy": "244.2500", "reportedBase": "19540", "schoolTax": "244", "schoolReportedWithholding": "245", "schoolRefund": "1", "stateTax": "0", "stateWithholding": "10000", "stateRefund": "10000"}, {"wages": "40000", "schoolWithholding": "501", "rawLevy": "500.0000", "reportedBase": "40000", "schoolTax": "500", "schoolReportedWithholding": "501", "schoolRefund": "1", "stateTax": "650", "stateWithholding": "10000", "stateRefund": "9350"}, {"wages": "50000.49", "schoolWithholding": "626", "rawLevy": "625.006125", "reportedBase": "50000", "schoolTax": "625", "schoolReportedWithholding": "626", "schoolRefund": "1", "stateTax": "932", "stateWithholding": "10000", "stateRefund": "9068"}, {"wages": "50000.50", "schoolWithholding": "625.50", "rawLevy": "625.006250", "reportedBase": "50001", "schoolTax": "625", "schoolReportedWithholding": "626", "schoolRefund": "1", "stateTax": "932", "stateWithholding": "10000", "stateRefund": "9068"}, {"wages": "50039.49", "schoolWithholding": "626", "rawLevy": "625.493625", "reportedBase": "50039", "schoolTax": "625", "schoolReportedWithholding": "626", "schoolRefund": "1", "stateTax": "933", "stateWithholding": "10000", "stateRefund": "9067"}, {"wages": "50039.50", "schoolWithholding": "626", "rawLevy": "625.493750", "reportedBase": "50040", "schoolTax": "626", "schoolReportedWithholding": "626", "schoolRefund": "0", "stateTax": "933", "stateWithholding": "10000", "stateRefund": "9067"}, {"wages": "80000", "schoolWithholding": "1000", "rawLevy": "1000.0000", "reportedBase": "80000", "schoolTax": "1000", "schoolReportedWithholding": "1000", "schoolRefund": "0", "stateTax": "1757", "stateWithholding": "10000", "stateRefund": "8243"}, {"wages": "80000.50", "schoolWithholding": "1001", "rawLevy": "1000.006250", "reportedBase": "80001", "schoolTax": "1000", "schoolReportedWithholding": "1001", "schoolRefund": "1", "stateTax": "1763", "stateWithholding": "10000", "stateRefund": "8237"}])('uses literal independent base and rounding boundaries %s',row=>{const p=ohio2026EarnedSchoolDraftFixture(row.wages,row.schoolWithholding,row.stateWithholding),r=run(p);expect(r.school.rawTaxLevy.toString()).toBe(new Decimal(row.rawLevy).toString());expect(r.school.reportedTaxBase.toString()).toBe(row.reportedBase);expect(r.school.incomeTax.toString()).toBe(row.schoolTax);expect(r.school.withholding.toString()).toBe(row.schoolReportedWithholding);expect(r.school.refund.toString()).toBe(row.schoolRefund);expect(r.state.incomeTax.toString()).toBe(row.stateTax);expect(r.state.refund.toString()).toBe(row.stateRefund);expect(r.school.underpaymentPenalty.toString()).toBe('0');expect(r.school.latePaymentInterest.toString()).toBe('0');expect(r.school.externalAccountSettlement).toBeNull();});
function present<T>(v:T|null|undefined):T{if(v===undefined||v===null)throw Error('complete actual fixture required');return v;}
type Packet=ReturnType<typeof ohio2026EarnedSchoolDraftFixture>;
type Loose=Record<string,unknown>;
const unsafe=(v:unknown)=>v as Loose;
const paymentMutations:Array<[string,(p:Packet)=>void]>=[
 ['unknown amount',p=>{p.sources.schoolPaymentSources.payments.account.estimatedPaymentsCredited='';}],
 ['nonzero school estimated credit',p=>{p.sources.schoolPaymentSources.payments.account.estimatedPaymentsCredited='1';}],
 ['nonzero prior credit',p=>{p.sources.schoolPaymentSources.payments.account.priorCreditApplied='1';}],
 ['outgoing election',p=>{p.sources.schoolPaymentSources.payments.refundDisposition.outgoingCarryforward='1';}],
 ['wrong owner',p=>{p.sources.schoolPaymentSources.payments.account.accountSsn='900-70-9999';}],
 ['wrong account name',p=>{p.sources.schoolPaymentSources.payments.account.accountName='Other Owner';}],
 ['wrong account year',p=>{p.sources.schoolPaymentSources.payments.account.taxYear=2025;}],
 ['state account type',p=>{unsafe(p.sources.schoolPaymentSources.payments.account).returnType='it1040';}],
 ['unknown account completeness',p=>{delete unsafe(p.sources.schoolPaymentSources.payments.account).completeAccountConfirmed;}],
 ['wrong district',p=>{p.sources.schoolPaymentSources.districtCode='2301';}],
 ['missing rounding election',p=>{delete unsafe(p.sources.schoolPaymentSources).roundingElection;}],
 ['unknown rounding confirmation',p=>{delete unsafe(p.sources.schoolPaymentSources).roundingElectionConfirmed;}],
 ['unknown school payments',p=>{delete unsafe(p.sources.schoolPaymentSources.payments).allCurrentAndPriorPaymentsIncludedConfirmed;}],
 ['late school filing',p=>{p.sources.schoolPaymentSources.payments.currentTiming.expectedDate='2027-04-16';}],
 ['invalid calendar',p=>{p.sources.schoolPaymentSources.payments.currentTiming.asOfDate='2027-02-30';p.sources.schoolPaymentSources.payments.account.asOfDate='2027-02-30';}],
 ['future account observation',p=>{p.sources.schoolPaymentSources.payments.account.asOfDate='2027-04-16';}],
 ['stale account chronology',p=>{p.sources.schoolPaymentSources.payments.account.asOfDate='2027-02-28';}],
 ['filing predates expected valuation',p=>{p.sources.schoolPaymentSources.payments.currentTiming.expectedDate='2027-02-28';}],
 ['prior return unknown',p=>{unsafe(p.sources.schoolPaymentSources.payments).priorReturn={status:'unknown'};}],
 ['unknown prior carry',p=>{unsafe(p.sources.schoolPaymentSources.payments).priorCreditCarryforward={status:'unknown'};}],
 ['future payment',p=>{unsafe(p.sources.schoolPaymentSources.payments).remainingTaxPayment={status:'expected_payment',date:'2027-04-15',amount:'0'};}],
 ['state payment original stale',p=>{if(!p.input.ohioPayments)throw Error('actual fixture');p.input.ohioPayments.originalFederalSources={};}],
 ['state credit cannot be school credit',p=>{if(!p.input.ohioPayments)throw Error('actual fixture');p.input.ohioPayments.priorCreditCarryforward={status:'actual_credit',sourceReference:'PRIVATE-NOT-SD',electedAmount:'1',availableForThisReturn:'1',accountHolder:'primary',accountSsn:p.input.taxpayer.primary.ssn,appliedToThisReturnConfirmed:true};}],
];
it.each(paymentMutations)('rejects incomplete contradictory school payment originals %s',(_n,edit)=>{const p=ohio2026EarnedSchoolDraftFixture();edit(p);expect(()=>run(p)).toThrow();});
it('keeps school withholding separate from state tax and rejects cross netting',()=>{const stateLow=ohio2026EarnedSchoolDraftFixture('50000','5000','0');expect(()=>run(stateLow)).toThrow();const schoolLow=ohio2026EarnedSchoolDraftFixture('50000','0','5000');expect(()=>run(schoolLow)).toThrow(/school withholding/);const roundedOnly=ohio2026EarnedSchoolDraftFixture('50000.01','625','1000');expect(()=>run(roundedOnly)).toThrow(/raw and reported/);const p=ohio2026EarnedSchoolDraftFixture('50000','1000','1000'),r=run(p);expect(r.school.refund.toString()).toBe('375');expect(r.state.refund.toString()).toBe('68');});
it('rejects same cash stale originals and protects private source identities',()=>{const p=ohio2026EarnedSchoolDraftFixture(),before=JSON.stringify(p),r=run(p);const out=JSON.stringify(r);for(const secret of ['900-70-0901','907000901','PRIVATE-','101 Fictional','Fictional Corporation'])expect(out).not.toContain(secret);expect(JSON.stringify(p)).toBe(before);const c=calculateOhio2026EarnedSchoolEmployeeSource(p.input,p.sources);present(present(p.sources.employmentOriginals[0]).serviceRows[0]).wages='50000.00';expect(()=>readOhio2026OrdinarySource(c,p.input,p.sources)).toThrow(/current/);expect(()=>run(p)).toThrow(/employment/);const q=ohio2026EarnedSchoolDraftFixture();q.sources.schoolSources.sourceReference+='-CHANGED';expect(()=>run(q)).toThrow(/original/);});
it('preserves original ordinary and school source-only gates', ({onTestFinished}) => {
 onTestFinished(() => vi.useRealTimers());
 vi.setSystemTime(new Date(2027, 2, 1, 12));
 const p = ohio2026EarnedSchoolDraftFixture();
 expect(() => calculateOhio2026ReturnDraftFromSources({taxInput:p.input,sources:p.sources.schoolSources})).toThrow();
 expect(() => calculateOhio2026OrdinarySource(p.input,p.sources)).toThrow();
 const schoolContext = calculateOhio2026SchoolSource(p.input,p.sources.schoolSources);
 expect(readOhio2026SchoolSource(schoolContext,p.input,p.sources.schoolSources).taxLiability).toBeNull();
 const ordinary = ohio2026OrdinaryFixture();
 const r = calculateOhio2026ReturnDraftFromSources({taxInput:ordinary.input,sources:ordinary.sources});
 expect(r.incomeTax.toString()).toBe('932');
 expect(r.refund.toString()).toBe('68');
 expect(() => calculateFederalTax(p.input)).toThrow();
 p.input.taxpayer.taxYear = 2025;
 expect(() => run(p)).toThrow();
});
it('denies changed original owner year Finder payroll and unsupported full input',()=>{const changes:Array<(p:Packet)=>void>=[p=>{p.sources.schoolSources.owner.originalTaxpayer.ssn='900-70-9999';},p=>{p.sources.schoolSources.residence.finder.lookupDate='2025-12-31';},p=>{p.sources.schoolSources.residence.finder.rate='0.0100';},p=>{present(present(p.sources.employmentOriginals[0]).serviceRows[0]).sourceReference+='-OTHER';},p=>{unsafe(p.input).interestIncome=[{amount:'0'}];},p=>{p.sources.noOtherOhioCreditSourcesConfirmed=false as true;},p=>{p.sources.schoolPaymentSources.owner.originalTaxpayer.dateOfBirth='1961-01-01';}];for(const edit of changes){const p=ohio2026EarnedSchoolDraftFixture();edit(p);expect(()=>run(p)).toThrow();}});
it('requires fresh complete lexical payment and source snapshots after actual recapture',()=>{const p=ohio2026EarnedSchoolDraftFixture();present(p.input.w2s[0]).localTaxWithheld='625.250';expect(()=>run(p)).toThrow();const q=ohio2026EarnedSchoolDraftFixture();present(q.input.w2s[0]).stateTaxWithheld='1000.00';expect(()=>run(q)).toThrow();if(!q.input.w2s[0]?.stateLocalSources?.stateRows[0])throw Error('fixture');q.input.w2s[0].stateLocalSources.stateRows[0].withheld='1000.00';rebindOhio2026EarnedSchoolDraft(q);expect(run(q).state.withholding.toString()).toBe('1000');});

it('aggregates independent original W2 amounts before each whole dollar report',()=>{const p=ohio2026EarnedSchoolDraftFixture('50000.25','625.25','1000.25'),q=ohio2026EarnedSchoolDraftFixture('10000.25','125.25','1000.25');
 const w=q.input.w2s[0];if(!w?.stateLocalSources)throw Error('actual original');w.employer={name:'Distinct Fictional Second Employer',ein:'90-7000999'};w.stateLocalSources.sourceReference+='-SECOND';
 p.input.w2s.push(w);const e=structuredClone(q.sources.employmentOriginals[0]);if(!e)throw Error('actual payroll');e.w2Index=1;e.employerName=w.employer.name;e.employerTin=w.employer.ein;e.sourceReference+='-SECOND';for(const row of e.serviceRows){row.sourceId+='-SECOND';row.sourceReference+='-SECOND';}p.sources.employmentOriginals.push(e);p.sources.schoolSources.employmentOriginals.push(structuredClone(e));
 const cls=structuredClone(q.sources.schoolSources.w2Sources[0]);if(!cls)throw Error('actual local original');cls.w2Index=1;cls.sourceReference+='-SECOND';p.sources.schoolSources.w2Sources.push(cls);
 const a=p.input.ohioResidency?.owners[0]?.amounts;if(!a)throw Error('actual categories');a.wages.federalAmount='60000.50';a.wages.residentAmount='60000.50';rebindOhio2026EarnedSchoolDraft(p);
 const r=run(p);expect(r.school.rawCompensation.toString()).toBe('60000.5');expect(r.school.rawWithholding.toString()).toBe('750.5');expect(r.school.reportedTaxBase.toString()).toBe('60001');expect(r.school.incomeTax.toString()).toBe('750');expect(r.school.withholding.toString()).toBe('751');expect(r.school.refund.toString()).toBe('1');expect(r.state.withholding.toString()).toBe('2001');expect(r.state.incomeTax.toString()).toBe('1207');expect(r.state.refund.toString()).toBe('794');});
it('keeps every canonical schema default in current captured originals',()=>{const p=ohio2026EarnedSchoolDraftFixture();p.input=TaxYearInputSchema.parse(p.input);rebindOhio2026EarnedSchoolDraft(p);const before=JSON.stringify(p);expect(run(p).school.incomeTax.toString()).toBe('625');expect(JSON.stringify(p)).toBe(before);});
