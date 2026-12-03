/** Spec: spec/state/pa-ordinary-local-w2-boundary.yaml. Reported originals only. */
import Decimal from 'decimal.js';
import type {TaxYearInput} from '@/models/inputs.js';
import type {PAOrdinaryReturnCompletionSources} from '@/models/pa-ordinary-return-completion.js';
import type {W2StateLocalSources} from '@/models/w2-state-local.js';
import type {W2StateLocalSourcesResult} from '@/engine/forms/w2-state-local.js';
import {mapPAMarriedLocalW2Boundary,type PAMarriedReportedLocalW2Row} from './pa-married-local-w2-boundary.js';
export type PAOrdinaryReportedLocalW2Row=Omit<PAMarriedReportedLocalW2Row,'accountHolder'>&{accountHolder:'primary'};

export function allowsPA2025RetireeNoLocalReturn(input: TaxYearInput | null) {
 const pension = input?.form1099R?.[0];
 return input?.taxpayer.taxYear === 2025 && input.taxpayer.filingStatus === 'single' &&
  input.paResidencySources?.residency.status === 'resident' && !input.w2s.length &&
  input.formSSA1099?.length === 1 && input.form1099R?.length === 1 &&
  pension?.distributionCode === '7' && pension.iraSepSimple === false;
}

/** Reconcile actual local filing decisions without deriving a local rate or liability. */
export function reconcilePAOrdinaryLocalObligations(input: TaxYearInput, local: PAOrdinaryReturnCompletionSources['local']) {
 const actual = local.jurisdictions;
 if (!local.sourceReference.trim() || local.allResidentAndWorkJurisdictionsReviewedConfirmed !== true || !actual.length) {
  throw new Error('Confirm the actual local obligations for all residence and work jurisdictions.');
 }
 const names = new Set<string>();
 const jurisdictions = actual.map(row => {
  const name = row.name.trim().replace(/\s+/gu, ' ').toUpperCase();
  if (!name || !row.sourceReference.trim() || row.returnRequired === null || names.has(name)) {
   throw new Error('Reconcile the unknown or duplicate actual local jurisdiction obligation.');
  }
  names.add(name);
  return { ...row, returnRequired: row.returnRequired };
 });
 const separateReturn = jurisdictions.some(row => row.returnRequired);
 if (local.status === 'separate_return_required' && separateReturn) return { status: local.status, jurisdictions };
 if (local.status === 'no_return_required' && !separateReturn && allowsPA2025RetireeNoLocalReturn(input)) {
  return { status: local.status, jurisdictions };
 }
 throw new Error('Reconcile the local filing status with the actual local obligation records.');
}
/** Caller first validates current whole originals and all source snapshots. Reuse
 * the unchanged reported-row contract; never derive a local tax rate/liability. */
export function mapPAOrdinaryLocalW2Boundary(input:TaxYearInput,checked:Array<W2StateLocalSourcesResult|undefined>,jurisdictions:Array<{name:string;returnRequired:boolean|null}>):PAOrdinaryReportedLocalW2Row[]{
 const obligations=jurisdictions.map(row=>({name:row.name,separateReturnRequired:row.returnRequired}));
 return input.w2s.flatMap((w,index)=>{
  const source=w.stateLocalSources as W2StateLocalSources|undefined;
  if(source===undefined){
   for(const amount of [w.localWages,w.localTaxWithheld])if(amount!==undefined&&new Decimal(amount).gt(0))throw new Error('PA ordinary local W2 boundary: positive legacy local wages/withholding require complete actual original row sources');
   return [];
  }
  const actual=checked[index];if(!actual||source.owner.accountHolder!=='primary')throw new Error('PA ordinary local W2 boundary: freshly checked actual primary-owner original required');
  return mapPAMarriedLocalW2Boundary(index,'primary',source,actual,obligations).map(row=>({...row,accountHolder:'primary' as const}));
 });
}
