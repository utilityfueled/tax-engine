/**
 * Spec: state/pa-ordinary-return.yaml (part-year-outside-period-account).
 * PA Schedule G-L (03-24) page 3 credits only tax on income "also subject to PA personal income tax"; a part-year
 * resident's other-state account for wages earned and paid wholly outside the PA residency period is no credit.
 */
import Decimal from 'decimal.js';
import type {TaxYearInput} from '@/models/inputs.js';

export interface PAOtherStateAccountOutsideResidency {state:string;taxPaid:Decimal;withheld:Decimal}

const amount=(value:string)=>/^\d+(\.\d+)?$/.test(value)?new Decimal(value):new Decimal(NaN);
const positive=(value:string)=>{const n=amount(value);return !n.isFinite()||n.gt(0);};

/**
 * True when every W-2 reporting `state` has only that state's row, none of its payroll is for PA services and, when
 * `periods` is given, all of it was earned and paid inside one of those domicile periods; and no business or
 * nonemployee income is sourced to `state`.
 */
function wagesOnlyOutsidePA(input:TaxYearInput,state:string,periods?:ReadonlyArray<{from:string;through:string}>):boolean{
 const r=input.paResidencySources;if(!r||state==='PA'||(periods&&!periods.length))return false;
 const rowsFor=(index:number)=>{const w=input.w2s[index];return w?.stateLocalSources?.stateRows.map(row=>row.state)??(w?.state?[w.state]:[]);};
 const indices=input.w2s.flatMap((_w,index)=>rowsFor(index).includes(state)?[index]:[]);
 if(!indices.length||indices.some(index=>rowsFor(index).some(s=>s!==state)))return false;
 for(const index of indices){
  const payroll=r.wages.find(row=>row.originalIndex===index)?.payroll??[];
  if(!payroll.length||payroll.some(p=>positive(p.paServicesCompensation)||(periods!==undefined&&!periods.some(period=>period.from<=p.serviceFrom&&p.serviceThrough<=period.through&&period.from<=p.paidOn&&p.paidOn<=period.through))))return false;
 }
 if(input.form1099Nec.some(b=>b.state===state)||input.form1099Misc.some(b=>b.state===state)||(r.businesses??[]).some(b=>b.allocation.locations.some(location=>location.state===state)))return false;
 return true;
}

/** A part-year return whose every positive other-state account covers only wages earned and paid outside the PA residency period. */
export function paOtherStateAccountsOutsideResidencyOnly(input:TaxYearInput,jurisdictions:ReadonlyArray<{state:string;taxPaid:string;incomeTaxWithheld:string}>):boolean{
 const residency=input.paResidencySources?.residency;
 if(residency?.status!=='part_year')return false;
 const accounts=jurisdictions.filter(row=>positive(row.taxPaid)||positive(row.incomeTaxWithheld));
 return accounts.length>0&&accounts.every(row=>wagesOnlyOutsidePA(input,row.state,residency.domicilePeriods.filter(period=>period.state===row.state)));
}

/**
 * A full-year nonresident's account for a state that was not the domicile: PA allows nonresidents no Schedule G-L credit,
 * and these wages were not for PA services, so PA taxes none of them. The account is carried with no credit.
 */
export function paNonresidentThirdStateWagesOnly(input:TaxYearInput,state:string):boolean{
 return input.paResidencySources?.residency.status==='nonresident'&&wagesOnlyOutsidePA(input,state);
}
