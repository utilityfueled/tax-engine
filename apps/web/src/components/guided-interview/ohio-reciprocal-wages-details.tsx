'use client';
import {useEffect,useMemo,useRef,useState} from 'react';
import type { WorkspaceDocumentRecord } from '@tax-engine/contracts';
import type {TaxYearInput} from '@/models/inputs';
import type {OhioResidencyDraft} from '@/lib/guided-ohio-residency-facts';
import type {OhioPaymentDraft} from '@/lib/guided-ohio-payment-facts';
import {emptyGuidedOhioReciprocalWages,emptyOhioReciprocalPayroll,copySelectedGuidedOhioReciprocalW2,confirmGuidedOhioReciprocalWages,buildGuidedOhioReciprocalWages,type OhioReciprocalWagesDraft} from '@/lib/guided-oh-reciprocal-wages';
import { confirmGuidedOhio2026ReciprocalWages, ohioReciprocal2026Questions, reviewGuidedOhio2026ReciprocalEstimate } from '@/lib/guided-oh-reciprocal-wages';
import {TextFact,BooleanFact} from './fact-fields';
import {CurrencyField,parseCurrencyInput} from './currency-field';
import {matchesGuidedOhioReciprocalDisplayObservation, type StateReturnData} from '@/lib/guided-interview-flow';
import { formatGuidedCurrency } from '@/lib/guided-currency';
type Path=Array<string|number>;
function read(value:unknown,path:Path):unknown{let current=value;for(const key of path){if(!current||typeof current!=='object')return undefined;current=Reflect.get(current,key);}return current;}
function write(value:OhioReciprocalWagesDraft,path:Path,next:unknown){let current:object=value;for(const key of path.slice(0,-1)){const child:unknown=Reflect.get(current,key);if(!child||typeof child!=='object')throw Error('Actual source record is unavailable.');current=child;}const key=path.at(-1);if(key===undefined)throw Error('An actual source field is required.');Reflect.set(current,key,next);}
const owners=[['primary','Primary taxpayer'],['spouse','Spouse — separate method']]as const;
export function OhioReciprocalWagesDetails({data,onChange,originalInput,ohioResidency,ohioPayments,taxYear,reciprocalDisplayObservation,state2026,documents,cacheWorkspaceId,originalVerified}:{data:OhioReciprocalWagesDraft|undefined;onChange:(draft:OhioReciprocalWagesDraft|undefined)=>void;originalInput:TaxYearInput|null;ohioResidency:OhioResidencyDraft|undefined;ohioPayments:OhioPaymentDraft|undefined;taxYear:number|null|undefined;reciprocalDisplayObservation?:unknown;state2026?:StateReturnData;documents?:readonly WorkspaceDocumentRecord[];cacheWorkspaceId?:string|null;originalVerified?:boolean}){
 const[error,setError]=useState<string|null>(null),d=data??emptyGuidedOhioReciprocalWages();
 const [isConfirming, setIsConfirming] = useState(false);
 const confirmationContext = useMemo(() => ({ originalInput, data, state2026, documents, cacheWorkspaceId }),
  [originalInput, data, state2026, documents, cacheWorkspaceId]);
 const pendingConfirmation = useRef<typeof confirmationContext | null>(null);
 useEffect(() => () => { pendingConfirmation.current = null; }, [confirmationContext]);
 const stock2026 = taxYear === 2026 && state2026 !== undefined;
 function edit(path:Path,next:unknown){const copy=structuredClone(d);write(copy,path,next);copy.sourceFactsConfirmed=null;setError(null);onChange(copy);}
 function text(label:string,path:Path,type:'text'|'date'='text'){const v=read(d,path);return <TextFact key={path.join('.')} label={label} type={type} value={typeof v==='string'?v:''} onChange={next=>edit(path,next)}/>;}
 function secret(label:string,path:Path){const v=read(d,path);return <label key={path.join('.')} className="guided-field"><span className="guided-field-label">{label}</span><input className="guided-input" type="password" autoComplete="off" value={typeof v==='string'?v:''} onChange={event=>edit(path,event.target.value)}/></label>;}
 function year(label:string,path:Path){const v=read(d,path);return <TextFact key={path.join('.')} label={label} value={typeof v==='number'?String(v):''} onChange={next=>edit(path,/^\d+$/.test(next)?Number(next):null)}/>;}
 function bool(label:string,path:Path){const v=read(d,path);return <BooleanFact key={path.join('.')} label={label} value={typeof v==='boolean'?v:null} onChange={next=>edit(path,next)}/>;}
 function amount(label: string, path: Path) {
  const stored = read(d, path);
  return <CurrencyField key={path.join('.')} label={label} value={typeof stored === 'string' ? stored : ''} onChange={next => {
   const normalized = parseCurrencyInput(next);
   if (normalized !== stored) edit(path, normalized);
  }}/>;
 }
 function choice(label:string,path:Path,options:ReadonlyArray<readonly[string,string]>){const v=read(d,path);return <label key={path.join('.')} className="guided-field"><span className="guided-field-label">{label}</span><select className="guided-input" value={typeof v==='string'?v:''} onChange={event=>edit(path,event.target.value)}><option value="">Choose from actual records</option>{options.map(([value,title])=><option key={value} value={value}>{title}</option>)}</select></label>;}
 function period(prefix:string,path:Path){return <>{text(`${prefix} period begins`,[...path,'from'],'date')}{text(`${prefix} period ends`,[...path,'to'],'date')}{text(`${prefix} document date`,[...path,'documentDate'],'date')}</>;}
 let confirmed=false;
 let replayError: string | undefined;
 let estimate: ReturnType<typeof reviewGuidedOhio2026ReciprocalEstimate> | undefined;
 if(data?.sourceFactsConfirmed===true&&originalInput){
  if (stock2026 && documents) {
   if (!data.completed2026Original || originalVerified !== undefined) {
    try { estimate = reviewGuidedOhio2026ReciprocalEstimate(originalInput, state2026, documents, originalVerified === true); confirmed = true; }
    catch (cause) {
     if (data.completed2026DocumentId && cause instanceof Error) replayError = cause.message;
    }
   }
  } else if (taxYear !== 2026) {
   confirmed=matchesGuidedOhioReciprocalDisplayObservation(reciprocalDisplayObservation,originalInput,data,ohioResidency,ohioPayments);
   if(!confirmed)try{buildGuidedOhioReciprocalWages(originalInput,data,ohioResidency,ohioPayments);confirmed=true;}catch{/* Retained confirmation cannot stand in for current source replay. */}
  }
 }
 async function confirm() {
  if (!originalInput || pendingConfirmation.current) return;
  let asynchronous = false;
  try {
   if (taxYear === 2026 && (!stock2026 || !documents)) throw new Error('Open the current return to review the uploaded tax documents.');
   if (stock2026 && documents) {
    asynchronous = true;
    pendingConfirmation.current = confirmationContext;
    setIsConfirming(true);
    const candidate = await confirmGuidedOhio2026ReciprocalWages(originalInput, state2026, d, documents, cacheWorkspaceId ?? null);
    if (pendingConfirmation.current !== confirmationContext) return;
    setError(null);
    onChange(candidate);
   } else {
    const candidate = confirmGuidedOhioReciprocalWages(originalInput, d, ohioResidency, ohioPayments);
    setError(null);
    onChange(candidate);
   }
  } catch (cause) {
   if (!asynchronous || pendingConfirmation.current === confirmationContext) {
    setError(cause instanceof Error ? cause.message : 'Complete and review the actual reciprocal originals.');
   }
  } finally {
   if (pendingConfirmation.current === confirmationContext) pendingConfirmation.current = null;
   if (asynchronous) setIsConfirming(false);
  }
 }
 return <section className="guided-card space-y-4" aria-label="Actual Ohio reciprocal employee originals"><h3 className="guided-card-title">Pennsylvania employee reciprocity</h3>
 <p>Use this section if your actual Pennsylvania domicile and ordinary employee originals support an Ohio reciprocal wage deduction. Your mailing address alone does not establish domicile. Enter documentary identities, service periods and payroll records from the originals.</p>
 <p>{stock2026 ? 'For a completed 2026 Ohio estimate, use one ordinary employee W-2, full-year Pennsylvania domicile and complete Ohio payroll and account records. Begin after the year ends.' : 'This method currently supports 2025, a single primary taxpayer domiciled in Pennsylvania all year, and one ordinary corporate employee W2 with complete Ohio payroll and separate Ohio income tax account records. Other income, pass-through owners and special compensation need their separate method.' + (taxYear!==2025?' The selected year is not qualified for this source method.':'')}</p>
 {!data?<button type="button" className="utility-button" onClick={()=>onChange(emptyGuidedOhioReciprocalWages())}>Add actual Pennsylvania employee reciprocity sources</button>:<>
 <fieldset><legend>Current original and source coverage</legend><div className="grid gap-3 md:grid-cols-2">{year('Ohio reciprocal source year',['sourceTaxYear'])}{text('Ohio reciprocal source reference',['sourceReference'])}{choice('Ohio reciprocal actual owner',['accountHolder'],owners)}{text('Ohio reciprocal original first name',['originalTaxpayer','firstName'])}{text('Ohio reciprocal original last name',['originalTaxpayer','lastName'])}{secret('Ohio reciprocal original SSN',['originalTaxpayer','ssn'])}
 <label className="guided-field"><span className="guided-field-label">Ohio reciprocal selected W2 original</span><select className="guided-input" value={d.w2Index===null?'':String(d.w2Index)} onChange={event=>edit(['w2Index'],/^\d+$/.test(event.target.value)?Number(event.target.value):null)}><option value="">Select the actual current original</option>{originalInput?.w2s.map((w,i)=><option key={i} value={String(i)}>W2 {i+1}: {w.employer.name}</option>)}</select></label>
 {bool('Ohio reciprocal current W2 originals checked',['w2OriginalsCheckedConfirmed'])}</div><button type="button" disabled={!originalInput} onClick={()=>{if(!originalInput)return;try{const copy=copySelectedGuidedOhioReciprocalW2(originalInput,d);setError(null);onChange(copy);}catch(e){setError(e instanceof Error?e.message:'Select and check the actual W2 original.');}}}>Copy explicitly checked current W2 original</button>
 <p>Copy only after comparing the complete current W2 with your actual original. Copying does not change the documentary name, domicile, employer or payroll records below.</p>
 {bool('All actual reciprocal income originals included',['allIncomeOriginalsIncludedConfirmed'])}{bool('No other actual income or adjustments',['noOtherIncomeOrAdjustmentsConfirmed'])}{bool('No special compensation or services',['noSpecialCompensationConfirmed'])}</fieldset>
 <fieldset><legend>Actual full-year domicile original</legend><div className="grid gap-3 md:grid-cols-2">{text('Reciprocal domicile original ID',['domicileOriginal','sourceId'])}{year('Reciprocal domicile actual year',['domicileOriginal','sourceTaxYear'])}{choice('Reciprocal domicile actual owner',['domicileOriginal','accountHolder'],owners)}{text('Reciprocal domicile original name',['domicileOriginal','name'])}{secret('Reciprocal domicile original SSN',['domicileOriginal','ssn'])}{text('Reciprocal domicile actual state',['domicileOriginal','domicileState'])}{period('Reciprocal domicile',['domicileOriginal'])}</div>{bool('Reciprocal domicile complete year reviewed',['domicileOriginal','completeYearDomicileConfirmed'])}</fieldset>
 <fieldset><legend>Actual employer entity original</legend><div className="grid gap-3 md:grid-cols-2">{text('Reciprocal employer original ID',['employerEntityOriginal','sourceId'])}{year('Reciprocal employer actual year',['employerEntityOriginal','sourceTaxYear'])}{text('Reciprocal employer original TIN',['employerEntityOriginal','employerTin'])}{text('Reciprocal employer original name',['employerEntityOriginal','employerName'])}{choice('Reciprocal employer actual entity type',['employerEntityOriginal','entityType'],[['c_corporation','Corporate employee'],['pass_through_20_percent_owner','Pass-through twenty percent owner — separate method']])}{period('Reciprocal employer',['employerEntityOriginal'])}</div>{bool('Reciprocal employer actual corporate employee classification reviewed',['employerEntityOriginal','notPassThroughOrPEOConfirmed'])}</fieldset>
 <fieldset><legend>Actual employee service original</legend><div className="grid gap-3 md:grid-cols-2">{text('Reciprocal services original ID',['serviceOriginal','sourceId'])}{year('Reciprocal services actual year',['serviceOriginal','sourceTaxYear'])}{choice('Reciprocal services actual owner',['serviceOriginal','accountHolder'],owners)}{text('Reciprocal services original employer TIN',['serviceOriginal','employerTin'])}{period('Reciprocal services',['serviceOriginal'])}{amount('Reciprocal services actual total compensation',['serviceOriginal','totalCompensation'])}</div>{bool('Reciprocal services all ordinary Ohio employee services reviewed',['serviceOriginal','allCompensationOrdinaryOhioEmployeeServicesConfirmed'])}</fieldset>
 <fieldset><legend>Actual payroll originals and service periods</legend><p>Enter the complete actual service period and paid date for each original. Ohio income tax withheld is separate from Pennsylvania, city and school district tax. Leave unknown amounts blank; enter zero only when your actual records establish zero.</p>
 {d.payrollRows.map((_,i)=><fieldset key={i}><legend>Reciprocal payroll original {i+1}</legend><div className="grid gap-3 md:grid-cols-2">{text(`Reciprocal payroll ${i+1} original ID`,['payrollRows',i,'sourceId'])}{text(`Reciprocal payroll ${i+1} original reference`,['payrollRows',i,'sourceReference'])}{choice(`Reciprocal payroll ${i+1} actual owner`,['payrollRows',i,'accountHolder'],owners)}{year(`Reciprocal payroll ${i+1} actual year`,['payrollRows',i,'sourceTaxYear'])}{text(`Reciprocal payroll ${i+1} original employer TIN`,['payrollRows',i,'employerTin'])}{text(`Reciprocal payroll ${i+1} service period begins`,['payrollRows',i,'servicePeriodFrom'],'date')}{text(`Reciprocal payroll ${i+1} service period ends`,['payrollRows',i,'servicePeriodTo'],'date')}{text(`Reciprocal payroll ${i+1} actual paid date`,['payrollRows',i,'paymentDate'],'date')}{text(`Reciprocal payroll ${i+1} actual service state`,['payrollRows',i,'serviceState'])}{amount(`Reciprocal payroll ${i+1} actual wages`,['payrollRows',i,'wages'])}{amount(`Reciprocal payroll ${i+1} actual Ohio withheld`,['payrollRows',i,'ohioWithheld'])}</div><button type="button" onClick={()=>edit(['payrollRows'],d.payrollRows.filter((_,n)=>n!==i))}>Remove reciprocal payroll original {i+1}</button></fieldset>)}
 <button type="button" onClick={()=>edit(['payrollRows'],[...d.payrollRows,emptyOhioReciprocalPayroll()])}>Add actual reciprocal payroll original</button></fieldset>
 {stock2026 && <fieldset><legend>Ohio credits and payments</legend>
  {(Object.keys(ohioReciprocal2026Questions) as Array<keyof typeof ohioReciprocal2026Questions>).map(key =>
   <BooleanFact key={key} label={ohioReciprocal2026Questions[key]} value={d.completed2026?.[key] ?? null} onChange={answer => {
    setError(null);
    onChange({ ...d, completed2026: { ...d.completed2026, [key]: answer }, sourceFactsConfirmed: null });
   }} />)}
 </fieldset>}
 <p role="status">{confirmed?'Actual reciprocal wage sources explicitly confirmed.':'Reciprocal wage sources require current explicit confirmation.'}</p><button type="button" className="utility-button" disabled={isConfirming||!originalInput||!ohioResidency||!ohioPayments} onClick={confirm}>Confirm actual Ohio reciprocal wage originals after the last edit</button>{(error||replayError)&&<p role="alert">{error??replayError}</p>}
 {estimate && <section aria-label="2026 Ohio reciprocal wage estimate">
  <h4>2026 Ohio reciprocal wage estimate</h4>
  <dl>
   <dt>Ohio reciprocal wages excluded</dt><dd>{formatGuidedCurrency(estimate.reciprocalWageExclusion)}</dd>
   <dt>Estimated Ohio income tax</dt><dd>{formatGuidedCurrency(estimate.incomeTax)}</dd>
   <dt>Ohio withholding</dt><dd>{formatGuidedCurrency(estimate.withholding)}</dd>
   <dt>Estimated Ohio overpayment</dt><dd>{formatGuidedCurrency(estimate.refund)}</dd>
  </dl>
  <p>Ohio account records reviewed as of {estimate.recordsAsOf}.</p>
  <p>The 2026 Ohio return requires final state forms.</p>
 </section>}
 <button type="button" onClick={()=>onChange(undefined)}>Remove Ohio reciprocal wage sources</button></>}
 </section>;
}
