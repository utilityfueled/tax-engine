/** Independent literal synthetic 2026 married household originals; never production defaults. */
import {PAMarriedOrdinarySourcesSchema} from '@/models/pa-married-ordinary-sources.js';
import {paMarriedOrdinaryFixture,marriedOriginals} from './pa-married-ordinary-return.js';

/** Two fictional children: born 2018-03-11 (age 8 at the end of 2026) and 2021-09-02 (age 5). */
const children=[
 {firstName:'Rowan',lastName:'Pennsylvania',ssn:'900-70-0321',dateOfBirth:'2018-03-11'},
 {firstName:'Sage',lastName:'Pennsylvania',ssn:'900-70-0322',dateOfBirth:'2021-09-02'},
];

/**
 * Full-year PA resident J household in Reading (school code 06700) with two dependent children.
 * `wages`/`withholding` list one W-2 per spouse (primary first); a single entry means the spouse has no W-2.
 */
export function pa2026MarriedOrdinaryDraftFixture(options:{wages:string[];withholding:string[];children?:number}){
 const base=paMarriedOrdinaryFixture('J',options.wages,options.withholding,'0',2026),{input}=base;
 delete input.eic;
 input.taxpayer.address={street:'12 Fictional Row',city:'Reading',state:'PA',zip:'19601'};
 input.taxpayer.dependents=children.slice(0,options.children??2).map(child=>({...child,relationship:'child',monthsLivedWithYou:12,qualifiesForCTC:true,ctcSsnEligible:true,qualifiesForODC:false,qualifiesForEIC:true}));
 const sources=PAMarriedOrdinarySourcesSchema.parse(base.sources);
 for(const owner of sources.owners)Object.assign(owner.residency,{dec31SchoolDistrictCode:'06700',dec31SchoolDistrictName:'Reading'});
 sources.coverage.localJurisdictions=[{name:'Fictional Reading local residence and work jurisdiction',sourceReference:'Fictional actual separate local obligation',separateReturnRequired:true}];
 if(input.taxpayer.dependents.length){
  sources.dependentChildren=input.taxpayer.dependents.map((child,originalIndex)=>({sourceReference:`Fictional child ${originalIndex+1} birth custody and federal claim records`,factsConfirmed:true,originalIndex,originalFederalDependent:structuredClone(child),relationship:'natural_child',federalReturnClaimConfirmed:true,noOtherClaimByAgreementOrDecreeConfirmed:true}));
  sources.allDependentSourcesReviewedConfirmed=true;sources.coverage.allDependentSourcesKnownNoneConfirmed=false;
 }
 rebindPA2026MarriedDraft({input,sources});
 return {input,sources};
}
/** Synthetic fixture authoring only: deliberately reviewed changed fictional originals. */
export function rebindPA2026MarriedDraft(f:{input:ReturnType<typeof paMarriedOrdinaryFixture>['input'];sources:ReturnType<typeof PAMarriedOrdinarySourcesSchema.parse>}){
 f.sources.wages.forEach(row=>{if(row.originalIndex!==null)row.original=structuredClone(f.input.w2s[row.originalIndex]);});
 f.sources.dependentChildren?.forEach(row=>{if(row.originalIndex!==null&&f.input.taxpayer.dependents[row.originalIndex])row.originalFederalDependent=structuredClone(f.input.taxpayer.dependents[row.originalIndex]);});
 f.sources.originalFederalSources=marriedOriginals(f.input);
}
/** Explicit per-return election matching the hand-derived printed overpayment or balance. */
export function electPA2026MarriedDisposition(f:ReturnType<typeof pa2026MarriedOrdinaryDraftFixture>,refund:string,balance:string){
 const [d]=f.sources.dispositions;
 d.refundRequested=refund;
 if(balance!=='0')d.remainingPayment={status:'expected_payment',date:'2027-04-15',amountAppliedToTax:balance,sourceReference:'Fictional explicit planned April 15 joint balance payment'};
}
