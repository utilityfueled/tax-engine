/** Private actual household source draft; confirmation is the only snapshot action. */
import type {TaxYearInput} from '@/models/inputs';
import {PAMarriedOrdinarySourcesSchema,type PAMarriedOrdinarySources} from '@/models/pa-married-ordinary-sources';
import {calculatePA2026MarriedWageEstimate,calculatePAMarriedOrdinaryReturn,snapshotPAMarriedOrdinaryOriginals} from '@/engine/state/pa-married-ordinary-return';
import {currentLocalCivilDate} from '@/utils/civil-date';
import type {StateReturnData} from './guided-interview-flow';
export function emptyGuidedPAMarriedOrdinarySources():PAMarriedOrdinarySources{return{sourceTaxYear:null,sourceReference:'',sourceFactsConfirmed:null,originalFederalSources:{},filingMode:'',owners:[],wages:[],coverage:{sourceReference:'',allOtherIncomeClassesKnownNoneConfirmed:null,allEmployeeExpensesAndOtherDeductionsKnownNoneConfirmed:null,allOtherStateTaxesKnownNoneConfirmed:null,allRestrictedCreditsKnownNoneConfirmed:null,allCareExpensesAndEmployerBenefitsKnownNoneConfirmed:null,allNrkStatementsKnownNoneConfirmed:null,allUseTaxPurchasesKnownNoneConfirmed:null,allAgencyReliefKnownNoneConfirmed:null,allDependentSourcesKnownNoneConfirmed:null,localJurisdictions:[]},timing:{sourceReference:'',kind:'',filingDate:'',asOfDate:'',returnKind:'',filingExtension:'',paymentExtension:''},dispositions:[]};}
export function updateGuidedPAMarriedOrdinarySources(data:PAMarriedOrdinarySources,patch:Partial<PAMarriedOrdinarySources>):PAMarriedOrdinarySources{const next={...data,...patch};return{...next,sourceFactsConfirmed:null,...(next.residencySources?{residencySources:{...next.residencySources,sourceFactsConfirmed:null}}:{}),...(next.priorYearHistory?{priorYearHistory:{...next.priorYearHistory,sourceFactsConfirmed:null}}:{}),...(next.paymentSources?{paymentSources:{...next.paymentSources,sourceFactsConfirmed:null}}:{})};}
export function confirmGuidedPAMarriedOrdinarySources(input:TaxYearInput,draft:unknown):PAMarriedOrdinarySources{
 const data=PAMarriedOrdinarySourcesSchema.parse(draft);
 const candidate:PAMarriedOrdinarySources={...data,...(data.dependentChildren!==undefined?{dependentChildren:data.dependentChildren.map(row=>{const actual=row.originalIndex===null?undefined:input.taxpayer.dependents[row.originalIndex];if(!actual)throw Error('Select the actual current original child before confirmation');return{...row,originalFederalDependent:structuredClone(actual)};})}:{}),sourceFactsConfirmed:true,originalFederalSources:snapshotPAMarriedOrdinaryOriginals(input),owners:data.owners.map(row=>{const actual=row.accountHolder==='primary'?input.taxpayer.primary:row.accountHolder==='spouse'?input.taxpayer.spouse:undefined;if(!actual)throw Error('Select both actual original PA owners before confirmation');return{...row,originalTaxpayer:{firstName:actual.firstName,lastName:actual.lastName,ssn:actual.ssn}};}),wages:data.wages.map(row=>{const actual=row.originalIndex===null?undefined:input.w2s[row.originalIndex],person=row.accountHolder==='primary'?input.taxpayer.primary:row.accountHolder==='spouse'?input.taxpayer.spouse:undefined;if(!actual||!person)throw Error('Select the actual current original wage index and owner');return{...row,original:structuredClone(actual),originalRecipientSsn:person.ssn};})};
 // Attached canonical proof cannot be replaced by an alternate unbound argument.
 if (supportsGuidedPA2026MarriedWageDraft(input, candidate)) calculateGuidedPA2026MarriedWageEstimate(input, candidate);
 else calculatePAMarriedOrdinaryReturn(input, candidate);
 return candidate;
}
export function buildGuidedPAMarriedOrdinarySources(input:TaxYearInput,draft:unknown):PAMarriedOrdinarySources{const data=PAMarriedOrdinarySourcesSchema.parse(draft);calculatePAMarriedOrdinaryReturn(input,data);return data;}

export function supportsGuidedPA2026MarriedWageDraft(
  input: TaxYearInput | null, packet: PAMarriedOrdinarySources | undefined,
): boolean {
  return input?.taxpayer.taxYear === 2026 && input.taxpayer.filingStatus === 'married_filing_jointly'
    && input.taxpayer.stateResidency === 'full-year' && !!input.taxpayer.spouse
    && input.w2s.length === 2 && input.w2s.every(w2 => w2.taxYear === 2026)
    && input.w2s.some(w2 => w2.accountHolder === 'primary') && input.w2s.some(w2 => w2.accountHolder === 'spouse')
    && packet?.filingMode === 'J' && packet.residencySources === undefined
    && packet.paymentSources === undefined && packet.priorYearHistory === undefined
    && input.dependentCare === undefined && packet.care?.status !== 'actual_expenses';
}

function calculateGuidedPA2026MarriedWageEstimate(input: TaxYearInput, packet: PAMarriedOrdinarySources) {
  const today = currentLocalCivilDate();
  const observedOn = packet.timing.asOfDate;
  if (today < '2027-01-01' || observedOn < '2026-12-31' || observedOn > today) {
    throw new Error('Use an actual observation covering the end of 2026 and dated no later than today.');
  }
  return { observedOn, result: calculatePA2026MarriedWageEstimate(input, packet) };
}

export function reviewGuidedPA2026MarriedWageDraft(input: TaxYearInput | null, data: StateReturnData) {
  assertMarriedPASavedLedger(data);
  const packet = data.paMarriedOrdinarySources;
  if (!input || packet?.sourceFactsConfirmed !== true || !supportsGuidedPA2026MarriedWageDraft(input, packet)) {
    throw new Error('Confirm the current Pennsylvania joint household, W-2s and payroll sources.');
  }
  return calculateGuidedPA2026MarriedWageEstimate(input, packet);
}

/** Generic saved claims cannot be assigned, split or silently omitted across spouses. */
export function assertMarriedPASavedLedger(data:{stateEstimatedPayments:unknown[];additionalStateWithholding:string;additionalStateWithholdingEntries?:unknown[];zeroIncomeMiscSources?:unknown[];paResidencySources?:unknown;paReciprocitySources?:unknown;paOrdinaryReturnFacts?:unknown;paOrdinaryReturnCompletionSources?:unknown}):void{
 if(data.stateEstimatedPayments.length||data.additionalStateWithholdingEntries?.length||data.additionalStateWithholding.trim()!==''&&data.additionalStateWithholding.trim()!=='0'||data.zeroIncomeMiscSources?.length)throw Error('Reconcile or explicitly remove each retained generic payment source before separately owned PA review; no spouse allocation is inferred.');
 for(const key of ['paResidencySources','paReciprocitySources','paOrdinaryReturnFacts','paOrdinaryReturnCompletionSources']as const)if(data[key]!==undefined)throw Error('Retained single PA source roots conflict with the actual married household packet; reconcile them explicitly.');
}
