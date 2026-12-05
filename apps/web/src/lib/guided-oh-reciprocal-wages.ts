/** Spec: state/oh-reciprocal-wages-guided.yaml. Source collection only; core arithmetic is unchanged. */
import type {TaxYearInput} from '@/models/inputs';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import {OhioReciprocalWageSourcesSchema,type OhioReciprocalWageSources} from '@/models/ohio-reciprocal-wage-sources';
import type {OhioResidencyFacts} from '@/models/ohio-residency';
import type {OhioPaymentFacts} from '@/models/ohio-payments';
import {calculateFederalTax} from '@/engine/federal';
import {calculateOhioResidentReturnFromFederal} from '@/engine/state/oh-engine';
import { calculateOhio2026PaReciprocalEmployeeSource } from '@/engine/state/oh-2026-ordinary-source';
import { calculateOhio2026ReturnDraft } from '@/engine/state/oh-2026-return-draft';
import { currentLocalCivilDate } from '@/utils/civil-date';
import { d } from '@/utils/decimal';
import {buildGuidedOhioResidencyFacts,assertGuidedOhioOriginals,snapshotGuidedOhioOriginals,type OhioResidencyDraft} from './guided-ohio-residency-facts';
import {assertGuidedOhioOrdinaryPaymentDraft,buildGuidedOhioPaymentFacts,type OhioPaymentDraft} from './guided-ohio-payment-facts';
import { ohio2026EmployeeEngineOriginals } from './guided-ohio-2026-ordinary-employment';
import type { StateReturnData } from './guided-interview-flow';
import { isGuidedSyntheticDocument } from './workspace-status-copy';
import { matchesCachedOrdinaryStatementOriginal, readCachedOrdinaryStatementOriginal } from './ordinary-statement-original-bytes';
type Entered<T>={[K in keyof T]:T[K] extends boolean?boolean|null:T[K] extends number?number|null:T[K] extends string?string:T[K]};
export interface OhioReciprocalWagesDraft {
 sourceTaxYear:number|null;sourceReference:string;sourceFactsConfirmed:boolean|null;
 allIncomeOriginalsIncludedConfirmed:boolean|null;noOtherIncomeOrAdjustmentsConfirmed:boolean|null;noSpecialCompensationConfirmed:boolean|null;
 accountHolder:string;originalTaxpayer:OhioReciprocalWageSources['originalTaxpayer'];w2Index:number|null;originalW2?:Record<string,unknown>;w2OriginalsCheckedConfirmed:boolean|null;
 domicileOriginal:Entered<OhioReciprocalWageSources['domicileOriginal']>;
 employerEntityOriginal:Entered<OhioReciprocalWageSources['employerEntityOriginal']>;
 serviceOriginal:Entered<OhioReciprocalWageSources['serviceOriginal']>;
 payrollRows:Array<Entered<OhioReciprocalWageSources['payrollRows'][number]>>;
 originalFederalSources?:Record<string,unknown>;originalResidencySources?:OhioResidencyFacts;originalPaymentSources?:OhioPaymentFacts;
 completed2026?: Partial<Record<OhioReciprocal2026Answer, boolean | null>>;
 completed2026Confirmation?: string;
 completed2026DocumentId?: string | null;
 completed2026Original?: { documentId: string; sha256: string };
}
export const ohioReciprocal2026Questions = {
 noQualifyingEitcChildrenConfirmed: 'No qualifying children for the earned income credit',
 noOtherOhioCreditSourcesConfirmed: 'No other Ohio nonrefundable credit sources',
 noOtherStateTaxOnOhioResidentIncomeConfirmed: 'No other state tax on Ohio resident income',
 noOtherPaymentOrRefundableCreditSourcesConfirmed: 'No other payments or refundable credits',
} as const;
type OhioReciprocal2026Answer = keyof typeof ohioReciprocal2026Questions;
export function emptyGuidedOhioReciprocalWages():OhioReciprocalWagesDraft{return{
 sourceTaxYear:null,sourceReference:'',sourceFactsConfirmed:null,allIncomeOriginalsIncludedConfirmed:null,noOtherIncomeOrAdjustmentsConfirmed:null,noSpecialCompensationConfirmed:null,
 accountHolder:'',originalTaxpayer:{firstName:'',lastName:'',ssn:''},w2Index:null,w2OriginalsCheckedConfirmed:null,
 domicileOriginal:{sourceId:'',sourceTaxYear:null,accountHolder:'',name:'',ssn:'',from:'',to:'',documentDate:'',domicileState:'',completeYearDomicileConfirmed:null},
 employerEntityOriginal:{sourceId:'',sourceTaxYear:null,employerTin:'',employerName:'',entityType:'',from:'',to:'',documentDate:'',notPassThroughOrPEOConfirmed:null},
 serviceOriginal:{sourceId:'',sourceTaxYear:null,accountHolder:'',employerTin:'',from:'',to:'',documentDate:'',allCompensationOrdinaryOhioEmployeeServicesConfirmed:null,totalCompensation:''},payrollRows:[],
};}
export function emptyOhioReciprocalPayroll():OhioReciprocalWagesDraft['payrollRows'][number]{return{sourceId:'',sourceReference:'',accountHolder:'',sourceTaxYear:null,employerTin:'',servicePeriodFrom:'',servicePeriodTo:'',paymentDate:'',serviceState:'',wages:'',ohioWithheld:''};}
export function updateGuidedOhioReciprocalWages(draft:OhioReciprocalWagesDraft,patch:Partial<OhioReciprocalWagesDraft>):OhioReciprocalWagesDraft{return{...structuredClone(draft),...structuredClone(patch),sourceFactsConfirmed:null};}
/** Copy is an explicit original-selection action; independently entered documentary facts remain untouched. */
export function copySelectedGuidedOhioReciprocalW2(input:TaxYearInput,draft:OhioReciprocalWagesDraft):OhioReciprocalWagesDraft{
 if(draft.w2OriginalsCheckedConfirmed!==true||draft.w2Index===null||!Number.isInteger(draft.w2Index))throw Error('Explicitly select and check the actual current W2 original first.');
 const w2=input.w2s[draft.w2Index];if(!w2)throw Error('The selected current W2 original is unavailable.');
 return updateGuidedOhioReciprocalWages(draft,{originalW2:structuredClone(w2)});
}
function stable(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(stable).join(',')+']';
 if(value&&typeof value==='object')return '{'+Object.entries(value).filter(([,v])=>v!==undefined).sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';
 return JSON.stringify(value)??'null';
}
function currentParents(input:TaxYearInput,residency:OhioResidencyDraft|undefined,payments:OhioPaymentDraft|undefined){return{residency:buildGuidedOhioResidencyFacts(residency,input),payments:buildGuidedOhioPaymentFacts(payments,input)};}
function canonical(draft:OhioReciprocalWagesDraft, completed2026 = false):OhioReciprocalWageSources{
 if(draft.w2OriginalsCheckedConfirmed!==true)throw Error('Explicitly check the actual current W2 original before confirming reciprocal sources.');
 // Exclude exactly the native binding metadata. Unexpected scalar/other keys must reach strict parsing.
 const{w2OriginalsCheckedConfirmed:_checked,originalFederalSources:_federal,originalResidencySources:_residency,originalPaymentSources:_payments,...source}=draft;
 if (completed2026) {
  delete source.completed2026;
  delete source.completed2026Confirmation;
  delete source.completed2026DocumentId;
  delete source.completed2026Original;
 }
 return OhioReciprocalWageSourcesSchema.parse(source);
}
function boundResidency(input:TaxYearInput,source:OhioReciprocalWageSources,parents:ReturnType<typeof currentParents>):OhioResidencyFacts{
 if(parents.residency.reciprocalWageSources!==undefined&&stable(parents.residency.reciprocalWageSources)!==stable(source))throw Error('Reconcile reciprocal sources already retained within the actual residency originals.');
 const residency={...parents.residency,reciprocalWageSources:source};
 if(input.ohioResidency!==undefined&&stable(input.ohioResidency)!==stable(residency))throw Error('Reconcile the retained canonical Ohio residency originals before attaching different reciprocal sources.');
 if(input.ohioPayments!==undefined&&stable(input.ohioPayments)!==stable(parents.payments))throw Error('Reconcile the retained canonical Ohio payment originals before attaching different sources.');
 return residency;
}
function validateFinite(input:TaxYearInput,source:OhioReciprocalWageSources,parents:ReturnType<typeof currentParents>):OhioResidencyFacts{
 const residency = boundResidency(input, source, parents);
 const bound={...input,ohioResidency:residency,ohioPayments:parents.payments};
 calculateOhioResidentReturnFromFederal({taxInput:bound,federalResult:calculateFederalTax(bound)});
 return residency;
}
/** Pure saved-source replay. Neither current originals nor the retained documentary record is rewritten. */
function replayParents(input:TaxYearInput,draft:OhioReciprocalWagesDraft|undefined,residency:OhioResidencyDraft|undefined,payments:OhioPaymentDraft|undefined){
 if(!draft)throw Error('Enter and explicitly confirm the actual reciprocal wage originals.');
 assertGuidedOhioOriginals(input,draft.originalFederalSources);const parents=currentParents(input,residency,payments);
 if(!draft.originalResidencySources||stable(draft.originalResidencySources)!==stable(parents.residency)||!draft.originalPaymentSources||stable(draft.originalPaymentSources)!==stable(parents.payments))throw Error('Actual reciprocal domicile or Ohio account sources are missing or stale; explicitly review the current originals.');
 return { draft, parents };
}
export function buildGuidedOhioReciprocalWages(input:TaxYearInput,draft:OhioReciprocalWagesDraft|undefined,residency:OhioResidencyDraft|undefined,payments:OhioPaymentDraft|undefined):OhioResidencyFacts{
 const current = replayParents(input, draft, residency, payments);
 return validateFinite(input,canonical(current.draft),current.parents);
}
/** Only this explicit review action may capture the currently reviewed parent/federal commitments. */
function captureParents(input:TaxYearInput,draft:OhioReciprocalWagesDraft,residency:OhioResidencyDraft|undefined,payments:OhioPaymentDraft|undefined){
 const parents=currentParents(input,residency,payments),candidate={...structuredClone(draft),sourceFactsConfirmed:true,originalFederalSources:snapshotGuidedOhioOriginals(input),originalResidencySources:structuredClone(parents.residency),originalPaymentSources:structuredClone(parents.payments)};
 return { candidate, parents };
}
export function confirmGuidedOhioReciprocalWages(input:TaxYearInput,draft:OhioReciprocalWagesDraft,residency:OhioResidencyDraft|undefined,payments:OhioPaymentDraft|undefined):OhioReciprocalWagesDraft{
 const { candidate, parents } = captureParents(input, draft, residency, payments);
 validateFinite(input,canonical(candidate),parents);return candidate;
}

/** Spec: state/oh-2026-return-draft.yaml#guided-completed-pa-reciprocal-estimate. */
function calculateCompletedReciprocal(input: TaxYearInput, data: StateReturnData, draft: OhioReciprocalWagesDraft, parents: ReturnType<typeof currentParents>) {
 const { completed2026 } = draft;
 if (input.taxpayer.taxYear !== 2026 || input.taxpayer.filingStatus !== 'single' || input.taxpayer.dependents.length || input.w2s.length !== 1) {
  throw new Error('Use one current Ohio W-2 for the single Pennsylvania employee with no dependents.');
 }
 if (data.ohio2026OrdinaryEmployment || data.ohioReturnHeaderSources || data.ohioSchoolDistrict || data.ohio2026SchoolSources ||
     data.ohioRetirementCredit || data.ohioSeniorRetireeDistrict || data.ohio2026Retirement || data.ohioInterestAllocation ||
     data.stateEstimatedPayments.length || data.additionalStateWithholdingEntries?.length || data.zeroIncomeMiscSources?.length ||
     (data.additionalStateWithholding.trim() && !/^0+(?:\.0+)?$/.test(data.additionalStateWithholding.trim()))) {
  throw new Error('Reconcile other Ohio methods and payments before estimating the reciprocal wage overpayment.');
 }
 const { noQualifyingEitcChildrenConfirmed, noOtherOhioCreditSourcesConfirmed, noOtherStateTaxOnOhioResidentIncomeConfirmed,
  noOtherPaymentOrRefundableCreditSourcesConfirmed } = completed2026 ?? {};
 if (noQualifyingEitcChildrenConfirmed !== true || noOtherOhioCreditSourcesConfirmed !== true ||
     noOtherStateTaxOnOhioResidentIncomeConfirmed !== true || noOtherPaymentOrRefundableCreditSourcesConfirmed !== true) {
  throw new Error('Confirm the current Ohio credit and payment inventory.');
 }
 assertGuidedOhioOrdinaryPaymentDraft(data.ohioPayments);
 const recordsAsOf = parents.payments.currentTiming.asOfDate;
 if (recordsAsOf < '2027-01-01' || recordsAsOf > currentLocalCivilDate()) {
  throw new Error('Use completed 2026 payroll and Ohio account records reviewed after the year ended and no later than today.');
 }

 const source = canonical(draft, true);
 const originalFederalSources = ohio2026EmployeeEngineOriginals(input);
 const residency = boundResidency(input, source, parents);
 const taxInput = { ...originalFederalSources, ohioResidency: { ...residency, originalFederalSources },
  ohioPayments: { ...parents.payments, originalFederalSources } };
 const entity = source.employerEntityOriginal;
 const sources = {
  taxYear: source.sourceTaxYear, sourceReference: source.sourceReference, sourceFactsConfirmed: source.sourceFactsConfirmed,
  originalFederalSources, methodId: 'oh-2026-pa-reciprocal-employee-draft-v1', reciprocalWageSources: source,
  allIncomeAndAdjustmentOriginalsIncludedConfirmed: source.allIncomeOriginalsIncludedConfirmed,
  noOtherIncomeOrAdjustmentSourcesConfirmed: source.noOtherIncomeOrAdjustmentsConfirmed,
  noTaxingSchoolDistrictResidencyConfirmed: residency.schoolDistrictStatus === 'no_ohio_taxing_district_residency',
  noQualifyingEitcChildrenConfirmed, noOtherOhioCreditSourcesConfirmed, noOtherStateTaxOnOhioResidentIncomeConfirmed,
  noOtherPaymentOrRefundableCreditSourcesConfirmed,
  employmentOriginals: [{ w2Index: source.w2Index, sourceReference: entity.sourceId, sourceTaxYear: entity.sourceTaxYear,
   accountHolder: source.accountHolder, employerTin: entity.employerTin, employerName: entity.employerName, entityType: entity.entityType,
   ordinaryEmployeeCompensationConfirmed: source.serviceOriginal.allCompensationOrdinaryOhioEmployeeServicesConfirmed,
   allServiceAndPaymentPeriodsIncludedConfirmed: source.allIncomeOriginalsIncludedConfirmed,
   serviceRows: source.payrollRows.map(row => ({ sourceId: row.sourceId, sourceReference: row.sourceReference,
    from: row.servicePeriodFrom, to: row.servicePeriodTo, paymentDate: row.paymentDate, serviceState: row.serviceState, wages: row.wages })),
  }],
 };
 const context = calculateOhio2026PaReciprocalEmployeeSource(taxInput, sources);
 const confirmation = bytesToHex(sha256(new TextEncoder().encode(stable({ sources, rawPayments: data.ohioPayments }))));
 return { result: { ...calculateOhio2026ReturnDraft(taxInput, sources, context), recordsAsOf }, confirmation };
}

const reciprocalDocumentHold = 'This estimate requires one matching current-year W-2 and no other current-year tax documents. Review the uploaded originals and entered wages.';

export const ohioReciprocalOriginalUnavailable = 'The confirmed original W-2 is missing or changed on this device. Restore the same PDF or upload the correct original again.';

const normalizeName = (name: string) => name.normalize('NFKC').trim().replace(/\s+/gu, ' ').toUpperCase();

function uploadedReciprocalW2(input: TaxYearInput, documents: readonly WorkspaceDocumentRecord[]): WorkspaceDocumentRecord | null {
 const actual = documents.filter(document => !isGuidedSyntheticDocument(document) && document.matchedFixtureId == null &&
   document.kind !== 'training-scenario' && (document.taxYear == null || document.taxYear === 2026));
 if (actual.length === 0) return null; // A manually checked W-2 remains eligible.
 const [document] = actual;
 const [w2] = input.w2s;
 if (actual.length !== 1 || document.kind !== 'w2' || document.taxYear !== 2026 || !w2) throw new Error(reciprocalDocumentHold);

 const detected = document.detectedFacts?.flatMap(fact => fact.machineValue?.entryKind === 'w2-summary' ? [fact.machineValue] : []) ?? [];
 const moneyMatches = (amount: string | undefined, expected: string | undefined) => amount != null && expected != null &&
   /^\d+(?:\.\d{1,2})?$/u.test(amount) && d(amount).eq(d(expected));
 if (!detected.length || !detected.every(summary => {
  const state = summary.state?.trim().toUpperCase();
  const stateRow = w2.stateLocalSources?.stateRows.find(row => row.state === state);
  return moneyMatches(summary.wages, w2.wages) && moneyMatches(summary.federalWithheld, w2.federalWithheld) &&
   (!summary.employerName.trim() || normalizeName(summary.employerName) === normalizeName(w2.employer.name)) &&
   (!summary.employerEin.trim() || summary.employerEin.replace(/\D/gu, '') === w2.employer.ein.replace(/\D/gu, '')) &&
   (!summary.accountHolder || summary.accountHolder === 'primary') &&
   (!state || (stateRow && (summary.stateWages === undefined || moneyMatches(summary.stateWages, stateRow.wages)) &&
     (summary.stateWithheld === undefined || moneyMatches(summary.stateWithheld, stateRow.withheld))));
 })) throw new Error(reciprocalDocumentHold);
 return document;
}

async function verifyPrintedOhioReciprocalW2(file: File, input: TaxYearInput) {
 const { inspectOhio2026ReciprocalW2Original } = await import('./uploaded-document-detection');
 const printed = await inspectOhio2026ReciprocalW2Original(file).catch(() => null);
 const employee = input.taxpayer.primary;
 const [w2] = input.w2s;
 if (!printed || !w2 || printed.employeeSsn !== employee.ssn.replaceAll('-', '') ||
   printed.firstNameAndInitial !== normalizeName(employee.firstName) || printed.lastName !== normalizeName(employee.lastName)) {
  throw new Error('Check the printed employee identity on the 2026 W-2 Copy B against the current taxpayer.');
 }
 if (printed.employerEin !== w2.employer.ein.replaceAll('-', '') || !d(printed.wages).eq(w2.wages) ||
   !d(printed.federalWithheld).eq(w2.federalWithheld)) {
  throw new Error('Match the printed employer EIN and Boxes 1–2 to the current W-2 values.');
 }
 const expected = w2.stateLocalSources?.stateRows;
 if (!printed.rows || !expected || printed.rows.length !== expected.length || !printed.rows.every(row => {
  const entered = expected.find(candidate => candidate.printedRow === row.printedRow && candidate.state === row.state);
  return entered && (row.employerStateId === undefined
    ? entered.employerStateIDStatus === 'blank_original'
    : entered.employerStateIDStatus === 'reported' && row.employerStateId === normalizeName(entered.employerStateID)) &&
    d(row.wages).eq(entered.wages) && d(row.withheld).eq(entered.withheld);
 })) {
  throw new Error('Match the complete printed Ohio and any Pennsylvania Boxes 15–17 to the current W-2. Confirm any zero as printed.');
 }
}

export async function confirmGuidedOhio2026ReciprocalWages(input: TaxYearInput, data: StateReturnData, draft: OhioReciprocalWagesDraft,
 documents: readonly WorkspaceDocumentRecord[], cacheWorkspaceId: string | null) {
 const uploaded = uploadedReciprocalW2(input, documents);
 const { candidate, parents } = captureParents(input, draft, data.ohioResidency, data.ohioPayments);
 const { confirmation } = calculateCompletedReciprocal(input, data, candidate, parents);
 let original: OhioReciprocalWagesDraft['completed2026Original'];
 if (uploaded) {
  const cached = await readCachedOrdinaryStatementOriginal(cacheWorkspaceId, uploaded.id);
  if (!cached || (draft.completed2026Original?.documentId === uploaded.id && draft.completed2026Original.sha256 !== cached.digest)) {
   throw new Error(ohioReciprocalOriginalUnavailable);
  }
  await verifyPrintedOhioReciprocalW2(cached.file, input);
  original = { documentId: uploaded.id, sha256: cached.digest };
 }
 return { ...candidate, completed2026Confirmation: confirmation, completed2026DocumentId: uploaded?.id ?? null, completed2026Original: original };
}

export function verifyGuidedOhioReciprocalOriginal(cacheWorkspaceId: string | null,
 proof: NonNullable<OhioReciprocalWagesDraft['completed2026Original']>): Promise<boolean> {
 return cacheWorkspaceId ? matchesCachedOrdinaryStatementOriginal(cacheWorkspaceId, proof).catch(() => false) : Promise.resolve(false);
}

export function clearGuidedOhio2026ReciprocalConfirmation(draft: OhioReciprocalWagesDraft): OhioReciprocalWagesDraft {
 const { completed2026Confirmation: _confirmation, completed2026DocumentId: _document, completed2026Original: _proof, ...facts } = draft;
 return { ...facts, sourceFactsConfirmed: null };
}

function replayGuidedOhio2026ReciprocalEstimate(input: TaxYearInput, data: StateReturnData, documents?: readonly WorkspaceDocumentRecord[]) {
 const savedId = data.ohioReciprocalWages?.completed2026DocumentId;
 if (documents && savedId !== (uploadedReciprocalW2(input, documents)?.id ?? null)) {
  throw new Error('The uploaded W-2 changed. Confirm the current Ohio reciprocal wage originals again.');
 }
 const { draft, parents } = replayParents(input, data.ohioReciprocalWages, data.ohioResidency, data.ohioPayments);
 const { result, confirmation } = calculateCompletedReciprocal(input, data, draft, parents);
 if (draft.completed2026Confirmation !== confirmation || savedId === undefined) {
  throw new Error('The saved reciprocal wage or Ohio account records changed. Confirm the current originals again.');
 }
 if (savedId !== null && (draft.completed2026Original?.documentId !== savedId || !/^[0-9a-f]{64}$/u.test(draft.completed2026Original.sha256))) {
  throw new Error('Confirm the current original W-2 again on this device to review the saved Ohio estimate.');
 }
 return result;
}

export function validateGuidedOhio2026ReciprocalSourceFacts(input: TaxYearInput, data: StateReturnData,
 documents?: readonly WorkspaceDocumentRecord[]) {
 replayGuidedOhio2026ReciprocalEstimate(input, data, documents);
}

export function reviewGuidedOhio2026ReciprocalEstimate(input: TaxYearInput, data: StateReturnData,
 documents: readonly WorkspaceDocumentRecord[], originalVerified: boolean) {
 const result = replayGuidedOhio2026ReciprocalEstimate(input, data, documents);
 if (data.ohioReciprocalWages?.completed2026DocumentId && !originalVerified) throw new Error(ohioReciprocalOriginalUnavailable);
 return result;
}
