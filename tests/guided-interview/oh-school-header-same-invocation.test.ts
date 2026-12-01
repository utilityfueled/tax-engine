/** Spec: state/oh-school-header-same-invocation.yaml. */
import {test,expect,vi}from 'vitest';
import Decimal from 'decimal.js';
import *as federal from '@/engine/federal';
import * as w2StateLocal from '@/engine/forms/w2-state-local';
import *as school from '@/engine/state/oh-sd-100-sources';
import * as reviewIdentifiers from '@/pdf/redact-review-identifiers';
import * as ohioAdapter from '@/engine/state/oh-input-adapter';
import * as ohioNrc from '@/engine/state/oh-it-nrc';
import * as ohioPaymentSource from '@/engine/state/oh-payment-source';
import * as ohioHeader from '@/engine/state/oh-return-header-source';
import {consumeOhioStandaloneSchoolPreviewAdapter,readOhioSchoolAdapterMethod,verifyOhioSchoolScheduleAPayments,withConfirmedOhioSchoolHeaderAdapter,withOhioSchoolAdapterInvocation,withOhioStandaloneSchoolPreviewAdapter,withPendingOhioSchoolAdapterInvocation,ownsOhioPendingFederalResult,type OhioSourceAdapterInvocation} from '@/engine/state/oh-source-adapter-invocation';
import {evaluateGuidedRender}from '@/lib/guided-render-evaluation';
import {computeGuidedPreviewOutcome} from '@/lib/guided-preview-compute';
import { buildSectionRoute, validateSection } from '@/lib/guided-interview-flow';
import *as bridge from '@/lib/guided-interview-bridge';
import {TaxYearInputSchema}from '@/models/inputs';
import { OhioReturnHeaderSourcesSchema } from '@/models/ohio-return-header-sources';
import { OhioResidencyFactsSchema } from '@/models/ohio-residency';
import {schoolPyHeaderPacket,schoolPyPaperCases}from '../fixtures/oh-school-district-part-year-official-review';
import {guidedSchoolDistrictFixture,enteredSchoolDraft}from '../fixtures/guided-oh-school-district-complete';
import {confirmGuidedW2StateLocalSources}from '@/lib/guided-w2-state-local-facts';
import {confirmGuidedOhioResidencyFacts}from '@/lib/guided-ohio-residency-facts';
import {confirmGuidedOhioPaymentFacts}from '@/lib/guided-ohio-payment-facts';
import * as residencyFacts from '@/lib/guided-ohio-residency-facts';
import * as paymentFacts from '@/lib/guided-ohio-payment-facts';
import {confirmGuidedOhioSchoolDistrictFacts}from '@/lib/guided-ohio-school-district-facts';
import {buildGuidedOhioReturnHeaderOriginals,confirmGuidedOhioReturnHeaderSources,emptyOhioReturnHeaderDraft}from '@/lib/guided-ohio-return-header-sources';
function required<T,>(v:T|null|undefined):T{if(v==null)throw Error('Actual diagnostic fixture missing');return v;}

function ohio(which:0|1=0){
 const packet=schoolPyHeaderPacket(required(schoolPyPaperCases[which])),state=guidedSchoolDistrictFixture().state,w=required(packet.canonical.w2s[0]),person=packet.original.taxpayer.primary,address=packet.original.taxpayer.address;
 Object.assign(required(state.sectionData['personal-info']),{firstName:person.firstName,lastName:person.lastName,ssn:person.ssn,dateOfBirth:person.dateOfBirth,stateResidency:'part-year',addressLine1:address.street,addressLine2:address.apt??'',city:address.city,state:address.state,zip:address.zip});
 const entry=required(required(state.sectionData['income-w2']).entries[0]);Object.assign(entry,{employerName:w.employer.name,employerEin:w.employer.ein,wages:w.wages,federalWithheld:w.federalWithheld,socialSecurityWages:w.socialSecurityWages,socialSecurityWithheld:w.socialSecurityWithheld,medicareWages:w.medicareWages,medicareWithheld:w.medicareWithheld,stateTaxReporting:'multiple',state:'OH',stateWages:'40000',stateWithheld:'2000',localWages:'40000',localTaxWithheld:w.localTaxWithheld,localityName:w.localityName,stateLocalSources:structuredClone(required(w.stateLocalSources))});
 state.sectionData['state-return']={stateEstimatedPayments:[],additionalStateWithholding:''};entry.stateLocalSources=confirmGuidedW2StateLocalSources(required(bridge.buildGuidedW2SourceContext(state)),0,required(entry.stateLocalSources));
 const original=TaxYearInputSchema.parse(required(bridge.buildTaxInputFromGuidedData(state))),actual=packet.canonical;
 const residency=confirmGuidedOhioResidencyFacts(original,{...structuredClone(actual.ohioResidency),taxYear:'2025',sourceFactsConfirmed:null,owners:actual.ohioResidency.owners.map(o=>({...structuredClone(o),stateAdditions:[],stateDeductions:[]}))});
 const payments=confirmGuidedOhioPaymentFacts(original,{...structuredClone(actual.ohioPayments),taxYear:'2025',sourceFactsConfirmed:null,specialFacts:{farmingFishingIncome:'known_none',militaryDisasterRelief:'known_none'}});
 const school=confirmGuidedOhioSchoolDistrictFacts(original,{...enteredSchoolDraft(actual.ohioSchoolDistrict),partYearWageSources:{...structuredClone(required(actual.ohioSchoolDistrict.partYearWageSources)),payrollOriginals:required(actual.ohioSchoolDistrict.partYearWageSources).payrollOriginals.map(row=>({...structuredClone(row),taxYear:String(row.taxYear)}))}},residency,payments);
 const h=structuredClone(packet.header),header=confirmGuidedOhioReturnHeaderSources(original,{...h,taxYear:'2025',sourceFactsConfirmed:null,originalFederalSources:undefined,originalOhioResidencySources:undefined,originalOhioPaymentSources:undefined,confirmedHeaderSources:undefined,finderOriginal:{...h.finderOriginal,taxYear:'2025'},countyOriginal:{...h.countyOriginal,taxYear:'2025'},officialInventoryOriginal:{...h.officialInventoryOriginal,taxYear:'2025',printedPage:'51'}},residency,payments,school);
 state.sectionData['state-return']={stateEstimatedPayments:[],additionalStateWithholding:'',ohioResidency:residency,ohioPayments:payments,ohioSchoolDistrict:school,ohioReturnHeaderSources:header};return state;
}

// Spec: state/guided-ohio-source-navigation.yaml#accepted-header-school-replay
test('Ohio navigation reuses the accepted header school replay', () => {
 const state = ohio();
 const originals = structuredClone(state);
 const adapter = vi.spyOn(school, 'buildOhioSchoolDistrictSource');
 try {
  const validation = validateSection(state, 'state-return');
  expect(validation.status).toBe('complete');
  expect(validation.fieldErrors).toEqual({});
  expect(adapter).toHaveBeenCalledTimes(1);
  expect(state).toEqual(originals);
 } finally {
  adapter.mockRestore();
 }

 const data = required(state.sectionData['state-return']);
 required(data.ohioReturnHeaderSources).sourceFactsConfirmed = false;
 const rejectedHeader = validateSection(state, 'state-return');
 expect(rejectedHeader.status).toBe('partial');
 expect(rejectedHeader.fieldErrors?.ohioReturnHeader).toEqual(expect.any(String));
 expect(rejectedHeader.fieldErrors?.ohioSchoolDistrict).toBeUndefined();

 required(data.ohioSchoolDistrict).sourceFactsConfirmed = false;
 const rejectedSchool = validateSection(state, 'state-return');
 expect(rejectedSchool.status).toBe('partial');
 expect(rejectedSchool.fieldErrors?.ohioSchoolDistrict).toEqual(expect.any(String));
});


test.each([0, 1] as const)('complete current school header replay %s', (which) => {
 const state = ohio(which);
 const before = structuredClone(state);
 const calculate = vi.spyOn(federal, 'calculateFederalTax');
 const schoolSource = vi.spyOn(school, 'buildOhioSchoolDistrictSource');
 const headerSource = vi.spyOn(ohioHeader, 'calculateOhioReturnHeaderWithSchoolAdapter');
 const contexts = () => calculate.mock.calls.map(([input]) => input.ohioReturnHeaderSources ? 'header added'
  : input.ohioSchoolDistrict ? 'school before header' : 'base federal');
 try {
  const standalone = computeGuidedPreviewOutcome(state);
  expect(standalone.metrics?.state).toMatchObject({stateTax: '811', stateRefund: '1189',
   schoolDistrict: {tax: '500', refund: which === 0 ? '100' : '0'}});
  expect(schoolSource).toHaveBeenCalledTimes(2);
  expect(headerSource).toHaveBeenCalledTimes(1);
  expect(contexts()).toEqual(['base federal', 'school before header', 'school before header', 'school before header',
   'school before header', 'header added', 'header added']);
  const originalHeader = headerSource.mock.results[0]?.value;
  expect(originalHeader).toMatchObject({sourceCommitment: expect.stringMatching(/^[0-9a-f]{64}$/)});
  calculate.mockClear();
  schoolSource.mockClear();
  headerSource.mockClear();

  const result = evaluateGuidedRender(state);
  expect(result.preview).toEqual(standalone);
  expect(state).toEqual(before);
  expect(schoolSource).toHaveBeenCalledTimes(2);
  expect(headerSource).toHaveBeenCalledTimes(1);
  expect(headerSource.mock.results[0]?.value).toEqual(originalHeader);
  expect(contexts()).toEqual(['base federal', 'school before header', 'school before header', 'school before header',
   'header added', 'header added']);
 } finally {
  calculate.mockRestore();
  schoolSource.mockRestore();
  headerSource.mockRestore();
 }
});

test.each([0, 1] as const)('reuses completed payments for the matching owned confirmed school header %s', which => {
 const {canonical, header} = schoolPyHeaderPacket(required(schoolPyPaperCases[which]));
 const expected = ohioHeader.calculateOhioReturnHeaderSource(canonical, header);
 const payments = vi.spyOn(ohioPaymentSource, 'buildOhioPaymentSource');
 try {
  withConfirmedOhioSchoolHeaderAdapter(canonical, proof => {
   expect(payments).toHaveBeenCalledTimes(2);
   payments.mockClear();
   const current = structuredClone(canonical);
   expect(ohioHeader.calculateOhioReturnHeaderWithSchoolAdapter(current, header, proof)).toEqual(expected);
   expect(payments).not.toHaveBeenCalled();
  });
 } finally { payments.mockRestore(); }
});

test('replays confirmed header payments without matching live ownership', () => {
 const {canonical, header} = schoolPyHeaderPacket();
 const changed = structuredClone(canonical);
 required(changed.ohioPayments).sourceReference += '-source-reconfirmed';
 const changedHeader = {...header, originalOhioPaymentSources: structuredClone(required(changed.ohioPayments))};
 const expected = ohioHeader.calculateOhioReturnHeaderSource(canonical, header);
 const changedExpected = ohioHeader.calculateOhioReturnHeaderSource(changed, changedHeader);
 expect(changedExpected.sourceCommitment).not.toBe(expected.sourceCommitment);
 const payments = vi.spyOn(ohioPaymentSource, 'buildOhioPaymentSource');
 try {
  const expired = withConfirmedOhioSchoolHeaderAdapter(canonical, proof => {
   payments.mockClear();
   expect(ohioHeader.calculateOhioReturnHeaderWithSchoolAdapter(changed, changedHeader, proof)).toEqual(changedExpected);
   expect(payments).toHaveBeenCalledTimes(3);
   return proof;
  });
  for (const proof of [undefined, expired]) {
   payments.mockClear();
   expect(ohioHeader.calculateOhioReturnHeaderWithSchoolAdapter(canonical, header, proof)).toEqual(expected);
   expect(payments).toHaveBeenCalledTimes(3);
  }
 } finally { payments.mockRestore(); }
});

test('rejects changed invalid payments before any confirmed header reuse', () => {
 const {canonical, header} = schoolPyHeaderPacket();
 const changed = structuredClone(canonical);
 required(changed.ohioPayments).currentTiming = {kind: 'expected', asOfDate: '2026-04-10', expectedDate: '2026-04-09'};
 const changedHeader = {...header, originalOhioPaymentSources: structuredClone(required(changed.ohioPayments))};
 const payments = vi.spyOn(ohioPaymentSource, 'buildOhioPaymentSource');
 const rejected = /filed\/expected timing contradicts its as-of date/;
 try {
  withConfirmedOhioSchoolHeaderAdapter(canonical, proof => {
   payments.mockClear();
   expect(() => ohioHeader.calculateOhioReturnHeaderWithSchoolAdapter(changed, changedHeader, proof)).toThrow(rejected);
   expect(payments).toHaveBeenCalledTimes(1);
  });
  payments.mockClear();
  const use = vi.fn();
  expect(() => withConfirmedOhioSchoolHeaderAdapter(changed, use)).toThrow(rejected);
  expect(use).not.toHaveBeenCalled();
  expect(payments).toHaveBeenCalledTimes(1);
 } finally { payments.mockRestore(); }
});

test.each([0, 1] as const)('replays each current parent once during incomplete entry and confirmation %s', (which) => {
 const state = ohio(which);
 const route = buildSectionRoute(state.segmentation);
 state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
 state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
 const data = required(state.sectionData['state-return']);
 const confirmedHeader = required(data.ohioReturnHeaderSources);
 data.ohioReturnHeaderSources = { ...emptyOhioReturnHeaderDraft(), taxYear: '2025', sourceReference: 'FICTIONAL-HEADER-EDIT' };
 const before = structuredClone(state);
 const residency = vi.spyOn(residencyFacts, 'buildGuidedOhioResidencyFacts');
 const payments = vi.spyOn(paymentFacts, 'buildGuidedOhioPaymentFacts');
 try {
  const render = evaluateGuidedRender(state);
  expect(render.analysis?.progress.currentSection?.id).toBe('state-return');
  expect(render.preview.metrics).toMatchObject({ agi: '60000', state: null });
  expect(render.preview.blockedBy).toBeNull();
  expect(render.schoolDisplayObservation).toBeDefined();
  expect(state).toEqual(before);
  expect.soft(residency).toHaveBeenCalledTimes(1);
  expect.soft(payments).toHaveBeenCalledTimes(1);

  residency.mockClear();
  payments.mockClear();
  const draft = { ...confirmedHeader, sourceFactsConfirmed: null, confirmedHeaderSources: undefined };
  const reconfirmed = confirmGuidedOhioReturnHeaderSources(required(render.originalInput), draft,
   data.ohioResidency, data.ohioPayments, data.ohioSchoolDistrict);
  expect(reconfirmed).toEqual(confirmedHeader);
  expect(draft.sourceFactsConfirmed).toBeNull();
  expect.soft(residency).toHaveBeenCalledTimes(1);
  expect.soft(payments).toHaveBeenCalledTimes(1);
 } finally {
  residency.mockRestore();
  payments.mockRestore();
 }
});

test('reuses the owned school payment replay for a pending header', () => {
 for (const which of [0, 1] as const) {
  const state = ohio(which);
  required(state.sectionData['state-return']).ohioReturnHeaderSources = emptyOhioReturnHeaderDraft();
  const payments = vi.spyOn(ohioPaymentSource, 'buildOhioPaymentSource');
  try {
   const render = evaluateGuidedRender(state);
   expect(render.preview.metrics).toMatchObject({ agi: '60000', state: null });
   expect(render.schoolDisplayObservation).toBeDefined();
   expect(payments).toHaveBeenCalledTimes(2);
  } finally { payments.mockRestore(); }
 }
});

test.each([0, 1] as const)('preserves complete school adapter output and standalone validation %s', which => {
 const { canonical } = schoolPyHeaderPacket(required(schoolPyPaperCases[which]));
 const before = structuredClone(canonical);
 const original = ohioAdapter.buildOhioResidentReturnInput;
 let owned: { args: Parameters<typeof original>; result: ReturnType<typeof original> } | undefined;
 const adapter = vi.spyOn(ohioAdapter, 'buildOhioResidentReturnInput').mockImplementation((...args) => {
  const result = original(...args);
  if (ownsOhioPendingFederalResult(args[0], args[1], args[3])) owned = { args, result };
  return result;
 });
 const payments = vi.spyOn(ohioPaymentSource, 'buildOhioPaymentSource');
 const w2Rows = vi.spyOn(w2StateLocal, 'calculateW2StateLocalSources');
 const residencyParse = vi.spyOn(OhioResidencyFactsSchema, 'safeParse');
 const originalSchool = school.buildOhioSchoolDistrictSource;
 const snapshotWrites: number[] = [];
 const schoolBuild = vi.spyOn(school, 'buildOhioSchoolDistrictSource').mockImplementation((...args) => {
  let comparableSnapshots = 0;
  const stringify = JSON.stringify;
  const capture = vi.spyOn(JSON, 'stringify').mockImplementation((...params) => {
   const value = params[0];
   if (value && typeof value === 'object' && Object.hasOwn(value, 'taxpayer') && Object.hasOwn(value, 'w2s')
     && !Object.hasOwn(value, 'ohioSchoolDistrict') && !Object.hasOwn(value, 'ohioResidency')) {
    comparableSnapshots += 1;
   }
   return Reflect.apply(stringify, JSON, params);
  });
  try {
   return originalSchool(...args);
  } finally {
   capture.mockRestore();
   snapshotWrites.push(comparableSnapshots);
  }
 });
 try {
  try {
   withPendingOhioSchoolAdapterInvocation(canonical, () => undefined);
  } finally { adapter.mockRestore(); }
  const captured = required(owned);
  expect(payments).toHaveBeenCalledTimes(1);
  expect(residencyParse.mock.calls.filter(([raw]) => raw === captured.args[0].ohioResidency)).toHaveLength(1);
  // Includes the federal calculation in addition to the Ohio adapter.
  expect.soft(w2Rows).toHaveBeenCalledTimes(2);

  payments.mockClear();
  w2Rows.mockClear();
  residencyParse.mockClear();
  const standalone = original(captured.args[0], captured.args[1], captured.args[2]);
  expect(payments).toHaveBeenCalledTimes(2);
  expect(residencyParse.mock.calls.filter(([raw]) => raw === captured.args[0].ohioResidency)).toHaveLength(2);
  expect.soft(w2Rows).toHaveBeenCalledTimes(4);
  expect(JSON.stringify(captured.result)).toBe(JSON.stringify(standalone));
  expect(captured.result.paymentSourceDigest).toBe(standalone.paymentSourceDigest);
  expect(captured.result.residencySourceDigest).toBe(standalone.residencySourceDigest);
  expect(captured.result.schoolDistrictSource?.sourceDigest).toBe(standalone.schoolDistrictSource?.sourceDigest);
  payments.mockClear();
  w2Rows.mockClear();
  original(captured.args[0], captured.args[1], captured.args[2], {} as NonNullable<Parameters<typeof original>[3]>);
  expect(payments).toHaveBeenCalledTimes(2);
  expect.soft(w2Rows).toHaveBeenCalledTimes(4);
  // Fresh producer calls repeat validation; nothing is retained across invocations.
  payments.mockClear();
  w2Rows.mockClear();
  withPendingOhioSchoolAdapterInvocation(canonical, () => undefined);
  expect(payments).toHaveBeenCalledTimes(1);
  expect.soft(w2Rows).toHaveBeenCalledTimes(2);
  payments.mockClear();
  w2Rows.mockClear();
  const unsupported = Object.defineProperty({ ...canonical }, 'extraMetadata', { value: 'synthetic', enumerable: false });
  withPendingOhioSchoolAdapterInvocation(unsupported, () => undefined);
  expect(payments).toHaveBeenCalledTimes(2);
  expect.soft(w2Rows).toHaveBeenCalledTimes(5);
  expect(canonical).toEqual(before);
  expect(snapshotWrites).toEqual([4, 6, 6, 4, 6]);
 } finally {
  schoolBuild.mockRestore();
  payments.mockRestore();
  w2Rows.mockRestore();
  residencyParse.mockRestore();
 }
});

test('preserves first source errors without publishing a payment handoff', () => {
 const errors: string[] = [];
 for (const key of ['ohioPayments', 'ohioSchoolDistrict', 'ohioResidency'] as const) {
  const { canonical } = schoolPyHeaderPacket();
  required(canonical[key]).sourceFactsConfirmed = false;
  const before = structuredClone(canonical);
  const failure = (run: () => unknown) => {
   try { run(); throw Error('Expected the actual source guard to reject'); }
   catch (error) { return error instanceof Error ? error.message : String(error); }
  };
  const standalone = () => ohioAdapter.buildOhioResidentReturnInput(canonical, federal.calculateFederalTax(canonical));
  const expected = failure(standalone);
  expect(expected).not.toBe('Expected the actual source guard to reject');
  expect(failure(() => withPendingOhioSchoolAdapterInvocation(canonical, () => undefined))).toBe(expected);
  expect(canonical).toEqual(before);
  errors.push(expected);
 }
 expect(new Set(errors).size).toBe(3);
});

test('keeps school W-2 coverage rejection ahead of payment validation', () => {
 const { canonical } = schoolPyHeaderPacket();
 required(required(canonical.ohioSchoolDistrict).w2Sources[0]).box14SchoolDistrictReporting.status = 'unknown';
 required(canonical.ohioPayments).sourceFactsConfirmed = false;
 const fresh = federal.calculateFederalTax(canonical);
 const payments = vi.spyOn(ohioPaymentSource, 'buildOhioPaymentSource');
 try {
  const firstError = 'Ohio actual school district sources: actual box14 school reporting is unknown or requires its separate method';
  expect(() => ohioAdapter.buildOhioResidentReturnInput(canonical, fresh)).toThrow(firstError);
  expect(() => withPendingOhioSchoolAdapterInvocation(canonical, () => undefined)).toThrow(firstError);
  expect(payments).not.toHaveBeenCalled();
 } finally { payments.mockRestore(); }
});

test('validates the part-year NRC once for a pending school header', () => {
 const state = ohio(0);
 const data = required(state.sectionData['state-return']);
 data.ohioReturnHeaderSources = emptyOhioReturnHeaderDraft();
 const worksheet = vi.spyOn(ohioNrc, 'calculateOhioITNRC');
 try {
  const render = evaluateGuidedRender(state);
  expect(render.preview.metrics).toMatchObject({ agi: '60000', state: null });
  expect(render.schoolDisplayObservation).toBeDefined();
  const validationCalls = worksheet.mock.calls.filter(([input]) =>
   input.taxRemainingBeforeResidencyCredits === '0' && Object.hasOwn(input, 'businessSource'));
  expect(validationCalls).toEqual([[expect.objectContaining({
   expectedFederalCategories: expect.objectContaining({ wages: new Decimal(60000) }),
  })]]);
 } finally {
  worksheet.mockRestore();
 }
});

test.each([0, 1] as const)('calculates federal tax once for the same pending school and residency input %s', (which) => {
 const state = ohio(which);
 const route = buildSectionRoute(state.segmentation);
 state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
 state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
 const data = required(state.sectionData['state-return']);
 const header = { ...emptyOhioReturnHeaderDraft(), taxYear: '2025', sourceReference: 'FICTIONAL-HEADER-ENTRY' };
 data.ohioReturnHeaderSources = header;
 const before = structuredClone(state);
 const calculate = vi.spyOn(federal, 'calculateFederalTax');
 const schoolSource = vi.spyOn(school, 'buildOhioSchoolDistrictSource');
 const redact = vi.spyOn(reviewIdentifiers, 'redactReviewIdentifiers');
 try {
  const first = evaluateGuidedRender(state);
  expect(first.preview.metrics).toMatchObject({ agi: '60000', state: null });
  expect(first.preview.blockedBy).toBeNull();
  expect(first.schoolDisplayObservation).toBeDefined();
  expect(schoolSource).toHaveBeenCalledTimes(1);
  const schoolInput = required(schoolSource.mock.calls[0]?.[0]);
  const ownedFederalResult = required(schoolSource.mock.calls[0]?.[1]);
  expect(redact.mock.calls.filter(([value]) => value === ownedFederalResult)).toHaveLength(1);
  expect(schoolInput).toBe(calculate.mock.calls.find(([input]) => input.ohioSchoolDistrict)?.[0]);
  expect(calculate.mock.calls.filter(([input]) => input.ohioSchoolDistrict)).toHaveLength(1);
  expect(calculate.mock.calls.filter(([input]) => !input.ohioSchoolDistrict)).toHaveLength(1);
  expect(Object.isFrozen(schoolInput.taxpayer.primary)).toBe(true);
  expect(Object.isFrozen(schoolInput.ohioPayments?.paymentRows)).toBe(true);
  expect(state).toEqual(before);

  const changed = structuredClone(state);
  required(changed.sectionData['state-return']).ohioReturnHeaderSources = { ...header, sourceReference: 'FICTIONAL-HEADER-CHANGED' };
  const second = evaluateGuidedRender(changed);
  expect(second.preview).toEqual(first.preview);
  expect(second.schoolDisplayObservation).not.toBe(first.schoolDisplayObservation);
  expect(calculate.mock.calls.filter(([input]) => input.ohioSchoolDistrict)).toHaveLength(2);
  const nextOwnedResult = required(schoolSource.mock.calls[1]?.[1]);
  expect(nextOwnedResult).not.toBe(ownedFederalResult);
  expect(redact.mock.calls.filter(([value]) => value === nextOwnedResult)).toHaveLength(1);
 } finally {
  redact.mockRestore();
  schoolSource.mockRestore();
  calculate.mockRestore();
 }
});

test('keeps header proof binding and independent replay for unsupported canonical material', () => {
 const { canonical } = schoolPyHeaderPacket();
 const federalResult = federal.calculateFederalTax(canonical);
 const method = withOhioSchoolAdapterInvocation(canonical, federalResult, proof => readOhioSchoolAdapterMethod(canonical, federalResult, proof));
 expect(method).toBeDefined();
 const calculate = vi.spyOn(federal, 'calculateFederalTax');
 try {
  expect(withPendingOhioSchoolAdapterInvocation(canonical, proof => readOhioSchoolAdapterMethod(canonical, federalResult, proof))).toEqual(method);
  expect(calculate).toHaveBeenCalledTimes(1);
  expect(Object.isFrozen(canonical)).toBe(false);
  const unsupported = Object.defineProperty({ ...canonical }, 'extraMetadata', { value: 'synthetic', enumerable: false });
  calculate.mockClear();
  expect(withPendingOhioSchoolAdapterInvocation(unsupported, proof => readOhioSchoolAdapterMethod(unsupported, federalResult, proof))).toBeUndefined();
  expect(calculate).toHaveBeenCalledTimes(3);
  expect(calculate.mock.calls.every(([input]) => input === unsupported)).toBe(true);
 } finally { calculate.mockRestore(); }
});

test.each([0, 1] as const)('captures owned pending proof material only when read %s', which => {
 const state = ohio(which);
 const route = buildSectionRoute(state.segmentation);
 state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
 state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
 required(state.sectionData['state-return']).ohioReturnHeaderSources = emptyOhioReturnHeaderDraft();
 const { canonical } = schoolPyHeaderPacket(required(schoolPyPaperCases[which]));
 const fresh = federal.calculateFederalTax(canonical);
 const method = withOhioSchoolAdapterInvocation(canonical, fresh, proof => readOhioSchoolAdapterMethod(canonical, fresh, proof));
 const changed = structuredClone(canonical);
 changed.taxpayer.primary.firstName += ' changed';
 const stale = { ...fresh, agi: fresh.agi.plus(1) };
 const writes: string[] = [];
 const stringify = JSON.stringify;
 const capture = vi.spyOn(JSON, 'stringify').mockImplementation((...args) => {
  const value = args[0];
  if (Array.isArray(value) && value[0] === 'object' && Array.isArray(value[1])) {
   const keys = value[1].map(([key]: [string, unknown]) => key);
   if (keys.includes('taxpayer') && keys.includes('ohioSchoolDistrict')) writes.push('input');
   if (keys.includes('filingStatus') && keys.includes('agi')) writes.push('federal');
  }
  return Reflect.apply(stringify, JSON, args);
 });
 try {
  const pending = evaluateGuidedRender(state);
  expect(pending.preview.metrics).toMatchObject({ agi: '60000', state: null });
  expect(pending.schoolDisplayObservation).toBeDefined();
  expect.soft(writes).toEqual([]);
  writes.length = 0;

  const expired = withPendingOhioSchoolAdapterInvocation(canonical, proof => {
   expect.soft(writes).toEqual([]);
   expect(readOhioSchoolAdapterMethod(canonical, fresh, {} as OhioSourceAdapterInvocation)).toBeUndefined();
   expect(readOhioSchoolAdapterMethod(canonical, fresh, proof)).toEqual(method);
   expect(writes).toEqual(['federal', 'input', 'federal', 'input']);
   expect(readOhioSchoolAdapterMethod(changed, fresh, proof)).toBeUndefined();
   expect(readOhioSchoolAdapterMethod(canonical, stale, proof)).toBeUndefined();
   expect(readOhioSchoolAdapterMethod(canonical, fresh, proof)).toEqual(method);
   expect(writes).toHaveLength(10);
   return proof;
  });
  expect(method).toEqual({ method: 'oh-2025-sd100-part-year-payroll-sources-v1' });
  expect(readOhioSchoolAdapterMethod(canonical, fresh, expired)).toBeUndefined();
  expect(writes).toHaveLength(10);
 } finally {
  capture.mockRestore();
 }
});

test('rejects a changing Schedule A preliminary result even with the same object identity', () => {
 const { canonical } = schoolPyHeaderPacket();
 let reads = 0;
 expect(() => verifyOhioSchoolScheduleAPayments(canonical, current =>
  Object.defineProperty(federal.calculateFederalTax(current), 'syntheticResultRevision', {
   enumerable: true,
   get: () => ++reads,
  }),
 )).toThrow('saved federal result is stale');
 expect(reads).toBe(2);
});

test('keeps pending header rejection and the earlier invalid school guard in order', () => {
 const state = ohio();
 const original = required(evaluateGuidedRender(state).originalInput);
 const data = required(state.sectionData['state-return']);
 const header = emptyOhioReturnHeaderDraft();
 const schoolDraft = required(data.ohioSchoolDistrict);
 for (const sourceFactsConfirmed of [null, false]) {
  const pending = { ...header, sourceFactsConfirmed };
  const observed = vi.fn();
  expect(() => buildGuidedOhioReturnHeaderOriginals(original, pending, data.ohioResidency, data.ohioPayments, schoolDraft, observed))
   .toThrow('complete every actual header field and retain its explicit source confirmation');
  expect(observed).toHaveBeenCalledTimes(1);
  observed.mockClear();
  const invalid = { ...schoolDraft, sourceFactsConfirmed: null };
  expect(() => buildGuidedOhioReturnHeaderOriginals(original, pending, data.ohioResidency, data.ohioPayments, invalid, observed))
   .toThrow('complete and explicitly confirm the actual school district records after the last edit');
  expect(observed).not.toHaveBeenCalled();
 }
});

test('skips only pending header parsing after verifying the current school', () => {
 const state = ohio();
 const original = required(evaluateGuidedRender(state).originalInput);
 const data = required(state.sectionData['state-return']);
 const confirmed = required(data.ohioReturnHeaderSources);
 const pending = { ...confirmed, sourceFactsConfirmed: null };
 const schoolDraft = required(data.ohioSchoolDistrict);
 const schoolCheck = vi.spyOn(school, 'buildOhioSchoolDistrictSource');
 const parse = vi.spyOn(OhioReturnHeaderSourcesSchema, 'safeParse');
 const observed = vi.fn();
 const replay = (header: typeof confirmed, district = schoolDraft, observe?: () => void) =>
  buildGuidedOhioReturnHeaderOriginals(original, header, data.ohioResidency, data.ohioPayments, district, observe);
 const headerError = 'complete every actual header field and retain its explicit source confirmation';
 try {
  expect(() => replay(pending, schoolDraft, observed)).toThrow(headerError);
  expect(schoolCheck).toHaveBeenCalledTimes(1);
  expect(observed).toHaveBeenCalledTimes(1);
  expect(required(schoolCheck.mock.invocationCallOrder[0])).toBeLessThan(required(observed.mock.invocationCallOrder[0]));
  expect(parse).not.toHaveBeenCalled();

  observed.mockClear();
  const invalidSchoolDraft = { ...schoolDraft, sourceFactsConfirmed: null };
  expect(() => replay(pending, invalidSchoolDraft, observed)).toThrow('complete and explicitly confirm the actual school district records after the last edit');
  expect(observed).not.toHaveBeenCalled();
  expect(parse).not.toHaveBeenCalled();

  expect(() => replay(pending)).toThrow(headerError);
  expect(parse).toHaveBeenCalledTimes(1);
  const legacy = { ...pending };
  Reflect.deleteProperty(legacy, 'sourceFactsConfirmed');
  expect(() => replay(legacy, schoolDraft, observed)).toThrow(headerError);
  expect(() => replay({ ...pending, sourceFactsConfirmed: false }, schoolDraft, observed)).toThrow(headerError);
  expect(parse).toHaveBeenCalledTimes(3);

  expect(replay(confirmed, schoolDraft, observed).ohioReturnHeaderSources).toEqual(confirmed.confirmedHeaderSources);
  expect(parse.mock.calls.length).toBeGreaterThan(3);
  parse.mockClear();
  const changedDuringObservation: typeof confirmed = { ...pending };
  expect(replay(changedDuringObservation, schoolDraft, () => {
   changedDuringObservation.sourceFactsConfirmed = true;
  }).ohioReturnHeaderSources).toEqual(confirmed.confirmedHeaderSources);
  expect(parse).toHaveBeenCalled();
 } finally {
  parse.mockRestore();
  schoolCheck.mockRestore();
 }
});

test.each([0, 1] as const)('reuses one current standalone adapter only during guided rendering %s', (which) => {
 const state = ohio(which);
 const route = buildSectionRoute(state.segmentation);
 state.currentSectionIndex = route.findIndex(section => section.id === 'state-return');
 state.completedSections = route.slice(0, state.currentSectionIndex).map(section => section.id);
 delete required(state.sectionData['state-return']).ohioReturnHeaderSources;
 const before = structuredClone(state);
 const adapter = vi.spyOn(ohioAdapter, 'buildOhioResidentReturnInput');
 try {
  const outcome = computeGuidedPreviewOutcome(state);
  expect(outcome.metrics?.state).toMatchObject({stateTax: '811', schoolDistrict: {tax: '500', refund: which === 0 ? '100' : '0'}});
  expect(adapter).toHaveBeenCalledTimes(2);

  const override = structuredClone(state);
  required(override.sectionData['state-return']).ohioInterestAllocation = {
   taxYear: '2025', sourceReference: 'FICTIONAL-ZERO-ALLOCATION', sourceFactsConfirmed: true,
   federalTaxExemptInterest: '0', nonOhioStateLocalInterest: '0', ohioStateLocalInterest: '0',
   otherInterestExemptFromOhio: '0', federalInterestTaxableByOhio: '0',
  };
  adapter.mockClear();
  expect(evaluateGuidedRender(override).preview.metrics?.state).toBeNull();
  expect(adapter).toHaveBeenCalledTimes(2);
  expect(adapter.mock.calls[1]?.[2]).toEqual({nonOhioStateLocalInterest: '0', otherAdditions: '0'});
  expect(adapter.mock.results[1]?.type).toBe('throw');

  const changed = structuredClone(state);
  required(required(changed.sectionData['state-return']).ohioSchoolDistrict).originalFederalSources = {};
  adapter.mockClear();
  expect(evaluateGuidedRender(changed).preview.metrics?.state).toBeNull();
  expect(adapter).not.toHaveBeenCalled();

  adapter.mockClear();
  const current = evaluateGuidedRender(state);
  expect(current.preview).toEqual(outcome);
  expect(current.originalInput).toEqual(TaxYearInputSchema.parse(required(bridge.buildTaxInputFromGuidedData(state))));
  expect(current.schoolDisplayObservation).toBeUndefined();
  expect(state).toEqual(before);
  expect(adapter).toHaveBeenCalledTimes(1);
  expect(Object.isFrozen(required(adapter.mock.calls[0]?.[0]).taxpayer.primary)).toBe(true);
 } finally {
  adapter.mockRestore();
 }
});

test('consumes an exact standalone adapter result once and expires unused authority', () => {
 const {ohioReturnHeaderSources: _header, ...input} = structuredClone(schoolPyHeaderPacket().canonical);
 const currentFederal = federal.calculateFederalTax(input);
 const competingInput = structuredClone(input);
 required(competingInput.ohioSchoolDistrict).sourceReference += '-CHANGED';
 const competingFederal = {...currentFederal, agi: currentFederal.agi.plus(1)};
 expect(() => ohioAdapter.buildOhioResidentReturnInput(input, competingFederal)).toThrow(/saved federal result is stale/);

 let retained: OhioSourceAdapterInvocation | undefined;
 withOhioStandaloneSchoolPreviewAdapter(input, proof => {
  retained = proof;
  expect(consumeOhioStandaloneSchoolPreviewAdapter(competingInput, currentFederal, proof)).toBeUndefined();
  expect(consumeOhioStandaloneSchoolPreviewAdapter(input, competingFederal, proof)).toBeUndefined();
  let reads = 0;
  const unsupported = Object.defineProperty({...input}, 'syntheticMetadata', {enumerable: true, get() {reads++; return 'changed';}});
  expect(consumeOhioStandaloneSchoolPreviewAdapter(unsupported, currentFederal, proof)).toBeUndefined();
  expect(reads).toBe(0);
  const adapted = required(consumeOhioStandaloneSchoolPreviewAdapter(structuredClone(input), currentFederal, proof));
  expect(adapted).toEqual(ohioAdapter.buildOhioResidentReturnInput(input, currentFederal));
  adapted.exemptions = 999;
  expect(consumeOhioStandaloneSchoolPreviewAdapter(input, currentFederal, proof)).toBeUndefined();
 });
 expect(consumeOhioStandaloneSchoolPreviewAdapter(input, currentFederal, retained)).toBeUndefined();
 expect(consumeOhioStandaloneSchoolPreviewAdapter(input, currentFederal, {} as OhioSourceAdapterInvocation)).toBeUndefined();

 withOhioSchoolAdapterInvocation(input, currentFederal, proof => {
  expect(consumeOhioStandaloneSchoolPreviewAdapter(input, currentFederal, proof)).toBeUndefined();
 });
 withOhioStandaloneSchoolPreviewAdapter(input, proof => {retained = proof;});
 expect(consumeOhioStandaloneSchoolPreviewAdapter(input, currentFederal, retained)).toBeUndefined();
 expect(() => withOhioStandaloneSchoolPreviewAdapter(input, proof => {
  retained = proof;
  throw Error('fictional exceptional exit');
 })).toThrow('fictional exceptional exit');
 expect(consumeOhioStandaloneSchoolPreviewAdapter(input, currentFederal, retained)).toBeUndefined();
});

test('keeps distinct Decimal zero signs outside the same adapter proof', () => {
 const {ohioReturnHeaderSources: _header, ...input} = structuredClone(schoolPyHeaderPacket().canonical);
 const current = federal.calculateFederalTax(input);
 expect(current.taxExemptInterest.valueOf()).toBe('0');
 const changed = {...current, taxExemptInterest: new Decimal('-0')};
 expect(changed.taxExemptInterest.valueOf()).toBe('-0');
 withOhioStandaloneSchoolPreviewAdapter(input, proof => {
  expect(consumeOhioStandaloneSchoolPreviewAdapter(input, changed, proof)).toBeUndefined();
  expect(consumeOhioStandaloneSchoolPreviewAdapter(input, current, proof)).toBeDefined();
 });
});

test('allows one successful standalone adapter read across nested comparison', () => {
 const {ohioReturnHeaderSources: _header, ...input} = structuredClone(schoolPyHeaderPacket().canonical);
 const current = federal.calculateFederalTax(input);
 withOhioStandaloneSchoolPreviewAdapter(input, proof => {
  const originalValue = Decimal.prototype.valueOf;
  let nested: ReturnType<typeof consumeOhioStandaloneSchoolPreviewAdapter>;
  let started = false;
  const comparison = vi.spyOn(Decimal.prototype, 'valueOf').mockImplementation(function(this: Decimal) {
   if (!started) {
    started = true;
    nested = consumeOhioStandaloneSchoolPreviewAdapter(input, current, proof);
   }
   return originalValue.call(this);
  });
  try {
   const outer = consumeOhioStandaloneSchoolPreviewAdapter(input, current, proof);
   expect(nested !== undefined).toBe(true);
   expect(outer === undefined).toBe(true);
   expect(consumeOhioStandaloneSchoolPreviewAdapter(input, current, proof)).toBeUndefined();
  } finally {
   comparison.mockRestore();
  }
 });
});
