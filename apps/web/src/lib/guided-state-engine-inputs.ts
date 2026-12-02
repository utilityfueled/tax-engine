import {buildGuidedOhioReturnHeaderSources,buildGuidedOhioReturnHeaderOriginals} from './guided-ohio-return-header-sources';
import { buildGuidedPALocalEITSources } from './guided-pa-local-eit-sources';
import {buildGuidedOhioReciprocalWages} from './guided-oh-reciprocal-wages';
import {buildGuidedOhioResidentCreditSources} from './guided-ohio-resident-credit-sources';
import {buildGuidedOhioSchoolDistrictFacts,withGuidedOhioStandaloneSchoolPreview} from './guided-ohio-school-district-facts';
import {buildGuidedPAMarriedOrdinarySources,assertMarriedPASavedLedger} from './guided-pa-married-ordinary-sources';
import {reconcileGuidedZeroIncomeMiscWithholding}from './guided-zero-income-misc-withholding-reconciliation';
import {ordinarySourcePrecision}from '@/engine/state/pa-ordinary-source-precision';
import {reconcileGuidedRetirementWithholding,type RetirementWithholdingOriginal}from "./guided-retirement-withholding-reconciliation";
import { buildGuidedOhioResidencyFacts } from "./guided-ohio-residency-facts";
import { buildGuidedOhioPaymentFacts } from "./guided-ohio-payment-facts";
import { buildGuidedOhioRetirementIncome } from "./guided-ohio-retirement-credit";
import { buildGuidedPAResidencySources } from "./guided-pa-residency-facts";
import { buildGuidedPAReciprocitySources } from "./guided-pa-reciprocity-facts";
import {assertGuidedPAPaperName,buildGuidedPAOrdinaryReturnFacts} from "./guided-pa-ordinary-return-facts";
import {buildGuidedPAOrdinaryReturnCompletionSources} from "./guided-pa-ordinary-return-completion";
import Decimal from "decimal.js";
import {consumeOhioStandaloneSchoolPreviewAdapter,type OhioSourceAdapterInvocation} from '@/engine/state/oh-source-adapter-invocation';
import type { TaxYearInput } from "@/models/inputs";
import type { TaxReturnResult } from "@/models/outputs";
import { buildOhioResidentReturnInput, extractOhioWithholding, type OhioOverlayInput } from "@/engine/state/oh-input-adapter";
import type { PAOrchestratorOverrides } from "@/engine/state/pa-orchestrator";
import type { GuidedFlowState, StateReturnData } from "./guided-interview-flow";
import { parseGuidedCurrency } from "./guided-currency";
import { assertKnownFacts } from "./guided-required-facts";
import { assertSavedStateEstimatesMatchReceipts, confirmedStateEstimatedPaymentYear, statePaymentFactErrors, sumAdditionalStateWithholding } from "./guided-state-facts";
import { ohioInterestFactErrors, requiresOhioInterestAllocation } from "./guided-ohio-interest-facts";

function actualStatePayments(state: GuidedFlowState, code: string): StateReturnData | undefined {
  const data = state.sectionData["state-return"];
  assertKnownFacts(statePaymentFactErrors(data, state.taxYear, code));
  return data;
}
function estimatedPayments(data: StateReturnData, appliedYear?: number): string {
  const rows = appliedYear === undefined ? data.stateEstimatedPayments
    : data.stateEstimatedPayments.filter(entry => (confirmedStateEstimatedPaymentYear(entry) ?? appliedYear) === appliedYear);
  return rows.reduce((sum, entry) => sum.plus(parseGuidedCurrency(entry.amount)), new Decimal(0)).toFixed();
}

/** Saved generic rows are retained evidence, never a second source of credit. */
function reconcileSavedStateLedger(data:StateReturnData|undefined,year:number,code:string,receipts:ReadonlyArray<{kind:string;date:string;amount:string}>,retirementOriginals?:ReadonlyArray<RetirementWithholdingOriginal>,sourceContext?:{input:TaxYearInput;state:GuidedFlowState}):void{
  if(!data)return;
  assertKnownFacts(statePaymentFactErrors(data,year,code));
  if(sumAdditionalStateWithholding(data).gt(0)){
    const rows=data.additionalStateWithholdingEntries??[],misc=rows.filter(row=>row.documentType==='1099-MISC'),retirement=rows.filter(row=>row.documentType==='1099-R');
    if(rows.some(row=>row.documentType!=='1099-MISC'&&row.documentType!=='1099-R'))throw new Error("Actual canonical source forms must reconcile saved additional state withholding; a generic amount cannot override originals.");
    if(misc.length){
      if(!sourceContext)throw new Error("Actual current finite MISC source context is required.");
      reconcileGuidedZeroIncomeMiscWithholding(sourceContext.input,sourceContext.state,code,misc);
    }
    if(retirement.length){
      if(code!=='PA'||retirementOriginals===undefined)throw new Error("Actual canonical retirement source forms must reconcile saved additional state withholding.");
      const Money=Decimal.clone({precision:ordinarySourcePrecision(data,sourceContext?.input,retirementOriginals),rounding:Decimal.ROUND_HALF_UP});
      const savedRetirement={...data,additionalStateWithholdingEntries:retirement,additionalStateWithholding:retirement.reduce((sum,row)=>sum.plus(parseGuidedCurrency(row.amount)),new Money(0)).toFixed()};
      reconcileGuidedRetirementWithholding(retirementOriginals,savedRetirement,year);
    }
  }
  assertSavedStateEstimatesMatchReceipts(data.stateEstimatedPayments, receipts, code === "OH" && year === 2025 ? year : undefined);
}

/** The same actual payment overlay is used for the preview and saved review PDF. */
export function buildGuidedOhioOverlay(taxInput: TaxYearInput, state: GuidedFlowState | null | undefined, federalTaxExemptInterest: Decimal): OhioOverlayInput {
  if (!state || state.segmentation.stateCode !== "OH") return {};
  const data = actualStatePayments(state, "OH");
  const allocation = data?.ohioInterestAllocation;
  assertKnownFacts(ohioInterestFactErrors(allocation, state.taxYear,
    requiresOhioInterestAllocation(state.sectionData["income-investments"]), federalTaxExemptInterest));
  const result: OhioOverlayInput = {};
  const retirementIncome = buildGuidedOhioRetirementIncome(taxInput, data?.ohioRetirementCredit);
  if (retirementIncome !== undefined) result.retirementIncomeOverride = retirementIncome;
  if (allocation) {
    result.nonOhioStateLocalInterest = parseGuidedCurrency(allocation.nonOhioStateLocalInterest).toFixed();
    result.otherAdditions = parseGuidedCurrency(allocation.federalInterestTaxableByOhio).toFixed();
  }
  if(taxInput.ohioPayments!==undefined||data?.ohioPayments!==undefined){
    if(!taxInput.ohioPayments)throw new Error("Actual canonical Ohio payment sources are required before payment reconciliation.");
    reconcileSavedStateLedger(data,taxInput.taxpayer.taxYear,"OH",taxInput.ohioPayments.paymentRows,undefined,{input:taxInput,state});
    return result;
  }
  if (data?.additionalStateWithholdingEntries?.length) {
    const sourceWithholding = extractOhioWithholding(taxInput.w2s, taxInput.formW2G, taxInput.form1099G,
      taxInput.form1099K, taxInput.form1099R, taxInput.form1099Nec, taxInput.form1099Misc,
      taxInput.form1099Int, taxInput.form1099Div, taxInput.form1099B, taxInput.form1099OID);
    result.ohioWithholdingOverride = sourceWithholding.plus(sumAdditionalStateWithholding(data)).toFixed();
  }
  if (data?.stateEstimatedPayments.length) result.estimatedPayments = estimatedPayments(data, state.taxYear === 2025 ? state.taxYear : undefined);
  return result;
}

export function buildGuidedPennsylvaniaOverrides(state?: GuidedFlowState | null): PAOrchestratorOverrides {
  if (!state || state.segmentation.stateCode !== "PA") return {};
  const data = actualStatePayments(state, "PA");
  if (!data) return {};
  return {
    ...(data.additionalStateWithholdingEntries?.length ? { additionalStateWithholding: sumAdditionalStateWithholding(data) } : {}),
    ...(data.stateEstimatedPayments.length ? { estimatedPayments: new Decimal(estimatedPayments(data)) } : {}),
  };
}

/** Select the pending draft and reconcile the saved ledger before source validation. */
export function readGuidedPAMarriedDraft(input: TaxYearInput, data: StateReturnData | undefined) {
  if (data?.paMarriedOrdinarySources === undefined && input.paMarriedOrdinarySources === undefined) return undefined;
  if (!data?.paMarriedOrdinarySources) throw Error('Actual retained married PA household packet must reconcile with the current guide.');
  assertMarriedPASavedLedger(data);
  return data.paMarriedOrdinarySources;
}

/** Bind current private originals before state calculation and before redaction.
 * This does not turn a source packet into a complete return or filing approval. */
export function buildGuidedStateOriginals(input: TaxYearInput, state?: GuidedFlowState | null, onSchoolReplay?: () => void): TaxYearInput {
  return replayGuidedStateOriginals(input, state, onSchoolReplay, current => current, false);
}

export function tryBuildGuidedOhioStandaloneSchoolPreviewInput(input: TaxYearInput, state: GuidedFlowState, federal: TaxReturnResult) {
  const data = state.sectionData['state-return'];
  if (state.segmentation.stateCode !== 'OH' || input.taxpayer.taxYear !== 2025 || input.taxpayer.filingStatus !== 'single'
    || input.ohioResidency !== undefined || input.ohioPayments !== undefined || input.ohioSchoolDistrict !== undefined || input.ohioReturnHeaderSources !== undefined
    || data?.ohioSchoolDistrict?.sourceFactsConfirmed !== true || data.ohioReturnHeaderSources || data.ohioReciprocalWages || data.ohioRetirementCredit
    || data.ohioResidency?.businessSources || data.ohioResidency?.residentCreditSources) return undefined;

  return replayGuidedStateOriginals(input, state, undefined, (current, proof) => {
    // This overlay is constructed here. The reader never accepts an overlay from a caller.
    const overlay = buildGuidedOhioOverlay(current, state, federal.taxExemptInterest);
    const replayed = proof && Object.getPrototypeOf(overlay) === Object.prototype && Reflect.ownKeys(overlay).length === 0
      ? consumeOhioStandaloneSchoolPreviewAdapter(current, federal, proof) : undefined;
    return { current, adapted: replayed ?? buildOhioResidentReturnInput(current, federal, overlay) };
  }, true);
}

function replayGuidedStateOriginals<T>(input:TaxYearInput,state:GuidedFlowState|null|undefined,onSchoolReplay:(()=>void)|undefined,use:(current:TaxYearInput,proof?:OhioSourceAdapterInvocation)=>T,preview:boolean):T {
  if (!state) return use(input);
  const data = state.sectionData["state-return"];
  if (state.segmentation.stateCode === "OH") {
    buildGuidedOhioRetirementIncome(input, data?.ohioRetirementCredit);
    if(input.ohioReturnHeaderSources&&!data?.ohioReturnHeaderSources)throw Error('Retained actual Ohio header originals require the native packet and reconfirmation.');
    if(input.ohioResidency?.residentCreditSources&&!data?.ohioResidency?.residentCreditSources)throw Error('Retained actual Ohio resident-credit originals require the native packet and reconfirmation.');
    if(input.ohioResidency?.businessSources&&!data?.ohioResidency?.businessSources)throw Error('Retained actual Ohio business source records require the current native packet and reconfirmation.');
    if(input.ohioResidency?.reciprocalWageSources&&!data?.ohioReciprocalWages)throw new Error('Reconcile the retained canonical reciprocal sources with actual native originals before replacing them.');
    // The header needs the same validated current parent/payment/credit/district originals.
    // Keep unsupported reciprocal and missing retained child composition on the existing path.
    if(data?.ohioReturnHeaderSources&&!input.ohioReturnHeaderSources&&!data.ohioReciprocalWages&&!(input.ohioSchoolDistrict&&!data.ohioSchoolDistrict)){
      return use(buildGuidedOhioReturnHeaderOriginals(input,data.ohioReturnHeaderSources,data.ohioResidency,data.ohioPayments,data.ohioSchoolDistrict,onSchoolReplay));
    }
    let ohioResidency = data?.ohioReciprocalWages
      ?buildGuidedOhioReciprocalWages(input,data.ohioReciprocalWages,data.ohioResidency,data.ohioPayments)
      :buildGuidedOhioResidencyFacts(data?.ohioResidency, input);
    const ohioPayments = buildGuidedOhioPaymentFacts(data?.ohioPayments, input);
    if(data?.ohioResidency?.residentCreditSources)ohioResidency=buildGuidedOhioResidentCreditSources(input,data.ohioResidency.residentCreditSources,ohioResidency,ohioPayments);
    if(preview && data?.ohioSchoolDistrict){
      return withGuidedOhioStandaloneSchoolPreview(input,data.ohioSchoolDistrict,data.ohioResidency,data.ohioPayments,
        (ohioSchoolDistrict,proof)=>use({...input,ohioResidency,ohioPayments,ohioSchoolDistrict},proof));
    }
    const ohioSchoolDistrict=ohioResidency.schoolDistrictStatus==='actual_district_sources_required'||data?.ohioSchoolDistrict||input.ohioSchoolDistrict
      ?buildGuidedOhioSchoolDistrictFacts(input,data?.ohioSchoolDistrict,data?.ohioResidency,data?.ohioPayments):undefined;
    const ohioReturnHeaderSources=data?.ohioReturnHeaderSources?buildGuidedOhioReturnHeaderSources(input,data.ohioReturnHeaderSources,data.ohioResidency,data.ohioPayments,data.ohioSchoolDistrict):undefined;
    return use({...input, ohioResidency, ohioPayments,...(ohioSchoolDistrict?{ohioSchoolDistrict}: {}),...(ohioReturnHeaderSources?{ohioReturnHeaderSources}:{})});
  }
  if (state.segmentation.stateCode === "PA") {
    const draft = readGuidedPAMarriedDraft(input, data);
    if (draft) {
      return use({ ...input, paMarriedOrdinarySources: buildGuidedPAMarriedOrdinarySources(input, draft) });
    }
    if (!data?.paResidencySources) throw new Error("Actual Pennsylvania residency sources are required.");
    const bound = data.paReciprocitySources
      ? buildGuidedPAReciprocitySources(input, data.paResidencySources, data.paReciprocitySources)
      : {residencySources:buildGuidedPAResidencySources(input, data.paResidencySources)};
    const current = {...input, paResidencySources:bound.residencySources,
      ...("reciprocitySources" in bound ? {paReciprocitySources:bound.reciprocitySources} : {})};
    // Replays only: no confirmation action and no refreshed snapshot on read.
    const paOrdinaryReturnFacts=buildGuidedPAOrdinaryReturnFacts(current,data.paOrdinaryReturnFacts);
    assertGuidedPAPaperName(current,paOrdinaryReturnFacts,state.sectionData['personal-info']);
    reconcileSavedStateLedger(data,input.taxpayer.taxYear,"PA",paOrdinaryReturnFacts.payments.rows.map(row=>row.original),input.form1099R??[],{input:current,state});
    const paOrdinaryReturnCompletionSources=buildGuidedPAOrdinaryReturnCompletionSources(current,data.paOrdinaryReturnCompletionSources,paOrdinaryReturnFacts);
    // Spec: state/pa-local-eit-final-return.yaml#guided-interview. A retained local draft is replayed or held, never dropped.
    const paLocalEITSources=data.paLocalEITSources?buildGuidedPALocalEITSources(current,data.paLocalEITSources):undefined;
    return use({...current,paOrdinaryReturnFacts,paOrdinaryReturnCompletionSources,...(paLocalEITSources?{paLocalEITSources}:{})});
  }
  return use(input);
}
