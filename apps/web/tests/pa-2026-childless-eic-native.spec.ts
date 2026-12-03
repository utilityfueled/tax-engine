// Spec: spec/state/pa-2026-childless-eic-native-browser.yaml. Prospective actual browser source lifecycle only.
import {mock} from 'node:test';
import {expect,test,type Page} from '@playwright/test';
import {guidedPAOrdinaryPanelFixture} from '../../../tests/fixtures/guided-pa-ordinary-panels';
import {pa2026OrdinaryDraftFixture} from '../../../tests/fixtures/pa-2026-ordinary-draft';
import {TaxYearInputSchema} from '../../../src/models/inputs';
import {snapshotPAOrdinaryReturnOriginals} from '../../../src/engine/state/pa-ordinary-return-facts';
import {calculateFederalTax} from '../../../src/engine/federal';
import {assertPdfExportAllowed,PDF_MAPPING_PACKS} from '../../../src/pdf/export-policy';
import {buildSectionRoute,type GuidedFlowState} from '../src/lib/guided-interview-flow';
import {buildTaxInputFromGuidedData} from '../src/lib/guided-interview-bridge';
import {confirmGuidedPAResidencySources} from '../src/lib/guided-pa-residency-facts';
import {confirmGuidedPAOrdinaryReturnFacts} from '../src/lib/guided-pa-ordinary-return-facts';
import {confirmGuidedPAOrdinaryReturnCompletionSources,buildGuidedPA2026EicChildInventory} from '../src/lib/guided-pa-ordinary-return-completion';
const sourceReference='Actual private2026 complete EIC child original review',editedReference='Actual private2026 edited complete EIC child original review',password='Never-send-childless-original-password';
const observationTime = new Date('2027-01-02T12:00:00Z');
const scopes=[['filledReturn',/^\/api\/workspace\/filled-return\/?$/u],['provider',/^\/api\/provider(?:\/.*)?$/u],['businessExpenseAnalysis',/^\/api\/business-expense-analysis\/?$/u],['selfEmploymentIncomeAnalysis',/^\/api\/self-employment-income-analysis\/?$/u]]as const;
function required<T>(v:T|null|undefined):T{if(v==null)throw Error('Actual saved original absent');return v;}
function control(page:Page,label:string){return page.getByRole('textbox',{name:label,exact:true}).or(page.getByRole('combobox',{name:label,exact:true})).or(page.getByRole('spinbutton',{name:label,exact:true}));}
async function enter(page:Page,label:string,value:string){const field=control(page,label);await expect(field).toHaveCount(1);if(await field.evaluate(n=>n.tagName)==='SELECT')await field.selectOption(value);else{await field.fill(value);await field.press('Tab');}}
async function saved(page:Page,id:string):Promise<GuidedFlowState>{return page.evaluate(id=>JSON.parse(localStorage.getItem(`tax-engine.guided-flow-state.v1:${id}`)??'null')as GuidedFlowState,id);}
function completion(s:GuidedFlowState){return required(s.sectionData['state-return']?.paOrdinaryReturnCompletionSources);}
function child(s:GuidedFlowState){return required(completion(s).eitcChildInventory);}
function originals(s:GuidedFlowState){return TaxYearInputSchema.parse(buildTaxInputFromGuidedData(s));}
function sourceInput(s:GuidedFlowState){return {...originals(s),paResidencySources:required(s.sectionData['state-return']?.paResidencySources)};}
function setup(){
 const g=guidedPAOrdinaryPanelFixture(),f=pa2026OrdinaryDraftFixture();g.state.taxYear=2026;g.state.segmentation.incomeTypes=['w2-wages'];delete g.state.sectionData['income-investments'];g.state.sectionData['state-return']={stateEstimatedPayments:[],additionalStateWithholding:''};
 // The household's explicit zero dependents is distinct from the EIC inventory entered below.
 Object.assign(required(g.state.sectionData['personal-info']),{dependentCount:'0',dependents:[],dependentCountConfirmedForYear:2026});
 Object.assign(required(g.state.sectionData['income-w2']).entries[0],{sourceTaxYear:'2026',wages:'50000',socialSecurityWages:'50000',socialSecurityWithheld:'3100',medicareWages:'50000',medicareWithheld:'725',stateWages:'50000',stateWithheld:'1535'});
 const input=originals(g.state);f.input.paResidencySources.wages[0].original=structuredClone(input.w2s[0]);Object.assign(f.input.paResidencySources.wages[0].payroll[0],{grossCompensation:'50000',outsidePAServicesCompensation:'50000'});
 const residency=confirmGuidedPAResidencySources(input,f.input.paResidencySources),current={...input,paResidencySources:residency},facts=confirmGuidedPAOrdinaryReturnFacts(current,f.facts),sources=confirmGuidedPAOrdinaryReturnCompletionSources(current,f.sources,facts);
 expect(sources.eitcChildInventory).toBeUndefined();g.state.sectionData['state-return']={stateEstimatedPayments:[],additionalStateWithholding:'',paResidencySources:residency,paOrdinaryReturnFacts:facts,paOrdinaryReturnCompletionSources:sources};
 const route=buildSectionRoute(g.state.segmentation),index=route.findIndex(s=>s.id==='state-return');expect(index).toBeGreaterThanOrEqual(0);g.state.phase='interview';g.state.currentSectionIndex=index;g.state.completedSections=route.slice(0,index).map(s=>s.id);return g.state;
}
function privateMarkers(state:GuidedFlowState){const set=new Set([sourceReference,editedReference,password,JSON.stringify(snapshotPAOrdinaryReturnOriginals(sourceInput(state)))]);function visit(value:unknown,key=''){if(typeof value==='string'&&value.length>=4&&/reference|ssn|ein|tin|name|address|city|zip/iu.test(key)){set.add(value);if(/ssn|ein|tin/iu.test(key))set.add(value.replace(/\D/gu,''));}else if(Array.isArray(value))value.forEach(v=>visit(v,key));else if(value&&typeof value==='object')Object.entries(value).forEach(([k,v])=>visit(v,k));}visit(state.sectionData);return [...set].filter(Boolean);}
function containsPrivate(surface:string,markers:string[]){let s=surface;for(let layer=0;layer<=3;layer++){if(markers.some(m=>s.includes(m)))return true;if(!/%[0-9a-f]{2}/iu.test(s))return false;if(layer===3)return true;try{s=decodeURIComponent(s.replace(/\+/gu,' '));}catch{return true;}}return true;}
for(const width of[1280,390])test.describe(`Actual2026 PA child inventory at ${width}px`,()=>{
 test('captures confirms edits and reopens actual child sources while2026 output stays gated',async({page},info)=>{
  await page.setViewportSize({width,height:900});const errors:string[]=[],downloads:string[]=[],requests:Array<{url:string;body:string;method:string}>=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});page.on('request',r=>requests.push({url:r.url(),body:r.postData()??'',method:r.method()}));page.on('download',d=>downloads.push(d.suggestedFilename()));
  await page.goto('/returns/new');await expect(page).toHaveURL(/\/returns\/(?!new(?:[/?#]|$))[a-z0-9-]+/iu);const id=required(new URL(page.url()).pathname.split('/').at(-1));await expect.poll(()=>page.evaluate(id=>Boolean(JSON.parse(localStorage.getItem('tax-engine.return-workspaces.v1')??'{}').workspaces?.[id]),id)).toBe(true);
  await page.clock.setFixedTime(observationTime);
  // Node fixture confirmation and browser replay observe the same fictional year-end originals.
  mock.timers.enable({apis: ['Date'], now: observationTime});
  let initial: GuidedFlowState;
  try {
   initial = setup();
  } finally {
   mock.timers.reset();
  }
  const markers=privateMarkers(initial);expect(completion(initial).eitcChildInventory).toBeUndefined();
  // Sole setup write: unrelated factual2026 originals only; no target child draft, capture, snapshot or confirmation.
  await page.evaluate(({id,state})=>{localStorage.setItem(`tax-engine:guided-mode:${id}`,'true');localStorage.setItem(`tax-engine.guided-flow-state.v1:${id}`,JSON.stringify(state));},{id,state:initial});await page.reload();
  await expect(page.getByText('You can save 2026 facts. The 2026 rules and filing forms are not yet qualified.',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Add actual EIC child inventory',exact:true}).click();
  const unknown=await saved(page,id);expect(child(unknown).sourceTaxYear).toBeNull();expect(child(unknown).noQualifyingEitcChildrenConfirmed).toBeNull();expect(child(unknown).allPotentialQualifyingChildrenReviewedConfirmed).toBeNull();expect(child(unknown).originalFederalSources).toEqual({});expect(completion(unknown).sourceFactsConfirmed).toBeNull();
  await expect(control(page,'EIC child inventory actual tax year')).toHaveValue('');await expect(control(page,'EIC child inventory original review reference')).toHaveValue('');
  await page.getByRole('button',{name:'Capture current originals for EIC child inventory',exact:true}).click();await page.getByRole('button',{name:'Confirm actual EIC child inventory after capture',exact:true}).click();expect(child(await saved(page,id)).sourceFactsConfirmed).toBeNull();
  for(const[label,value]of[['EIC child inventory actual tax year','2026'],['EIC child inventory original review reference',sourceReference],['All possible EIC children reviewed, including unclaimed children','true'],['Actual complete EIC child inventory has no qualifying children','true']])await enter(page,label,value);
  await page.getByRole('button',{name:'Confirm actual EIC child inventory after capture',exact:true}).click();expect(child(await saved(page,id)).sourceFactsConfirmed).toBeNull();
  await page.getByRole('button',{name:'Capture current originals for EIC child inventory',exact:true}).click();const captured=await saved(page,id),capturedChild=child(captured);expect(capturedChild.sourceFactsConfirmed).toBeNull();expect(capturedChild.originalFederalSources).toEqual(snapshotPAOrdinaryReturnOriginals(sourceInput(captured)));expect(capturedChild.originalPAResidencySources).toEqual(captured.sectionData['state-return']?.paResidencySources);expect(capturedChild.owner).toEqual({firstName:originals(captured).taxpayer.primary.firstName,lastName:originals(captured).taxpayer.primary.lastName,ssn:originals(captured).taxpayer.primary.ssn});
  expect(capturedChild.capturedReview).toEqual({sourceTaxYear:2026,sourceReference,allPotentialQualifyingChildrenReviewedConfirmed:true,noQualifyingEitcChildrenConfirmed:true,candidateChildren:[]});
  await page.getByRole('button',{name:'Confirm actual EIC child inventory after capture',exact:true}).click();const confirmed=await saved(page,id);expect(child(confirmed).sourceFactsConfirmed).toBe(true);expect(completion(confirmed).sourceFactsConfirmed).toBeNull();expect(buildGuidedPA2026EicChildInventory(sourceInput(confirmed),child(confirmed))).toEqual(child(confirmed));
  await page.getByRole('button',{name:'Confirm actual PA completion sources after the last edit',exact:true}).click();await expect.poll(async()=>completion(await saved(page,id)).sourceFactsConfirmed).toBe(true);const first=await saved(page,id);await expect(page.getByText('Actual EIC child inventory is current and confirmed.',{exact:true})).toBeVisible();
  const reference=control(page,'EIC child inventory original review reference');await reference.focus();await reference.press('Tab');expect(child(await saved(page,id))).toEqual(child(first));await page.reload();expect(child(await saved(page,id))).toEqual(child(first));
  await enter(page,'EIC child inventory original review reference',editedReference);const stale=await saved(page,id);expect(child(stale).sourceFactsConfirmed).toBeNull();expect(completion(stale).sourceFactsConfirmed).toBeNull();expect(child(stale).originalFederalSources).toEqual(capturedChild.originalFederalSources);expect(child(stale).originalPAResidencySources).toEqual(capturedChild.originalPAResidencySources);expect(()=>buildGuidedPA2026EicChildInventory(sourceInput(stale),child(stale))).toThrow();
  await page.getByRole('button',{name:'Confirm actual EIC child inventory after capture',exact:true}).click();expect(child(await saved(page,id)).sourceFactsConfirmed).toBeNull();await page.getByRole('button',{name:'Capture current originals for EIC child inventory',exact:true}).click();await page.getByRole('button',{name:'Confirm actual EIC child inventory after capture',exact:true}).click();await page.getByRole('button',{name:'Confirm actual PA completion sources after the last edit',exact:true}).click();
  const final=await saved(page,id);expect(completion(final).sourceFactsConfirmed).toBe(true);expect(child(final).sourceReference).toBe(editedReference);expect(child(final).capturedReview).toEqual({...capturedChild.capturedReview,sourceReference:editedReference});expect(child(final).originalFederalSources).toEqual(capturedChild.originalFederalSources);expect(child(final).originalPAResidencySources).toEqual(capturedChild.originalPAResidencySources);expect(buildGuidedPA2026EicChildInventory(sourceInput(final),child(final))).toEqual(child(final));
  await page.goto('/');await page.goto(`/returns/${id}`);await expect(page.getByText('Actual EIC child inventory is current and confirmed.',{exact:true})).toBeVisible();expect(completion(await saved(page,id))).toEqual(completion(final));await expect(reference).toHaveValue(editedReference);await reference.scrollIntoViewIfNeeded();
  const panel=reference.locator('xpath=ancestor::fieldset[1]'),geometry=await panel.evaluate(root=>({documentWidth:document.documentElement.scrollWidth,issues:[root,...root.querySelectorAll('label,input,select,button')].flatMap(node=>{const r=node.getBoundingClientRect();return!r.width||!r.height||getComputedStyle(node).visibility==='hidden'||r.left>=-1&&r.right<=innerWidth+1?[]:[{tag:node.tagName,left:r.left,right:r.right}];})}));expect(geometry.documentWidth).toBeLessThanOrEqual(width);expect(geometry.issues).toEqual([]);await page.screenshot({path:info.outputPath('actual-child-source-controls.png')});
  expect(()=>calculateFederalTax(sourceInput(final))).toThrow(/incomplete/u);expect(PDF_MAPPING_PACKS[2026]).toMatchObject({reviewAvailable:false,filingQualified:false});expect(()=>assertPdfExportAllowed(2026,2026,'review')).toThrow();expect(()=>assertPdfExportAllowed(2026,2026,'filing')).toThrow();await page.getByRole('button',{name:'Switch to advanced mode',exact:true}).click();await expect(page.getByText('2026 (limited federal calculations)',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'Download Review PDF',exact:true})).toHaveCount(0);await expect(page.getByRole('button',{name:'Download Draft Filled Return PDF',exact:true})).toHaveCount(0);
  const counts=Object.fromEntries(scopes.map(([name,pattern])=>[name,requests.filter(r=>pattern.test(new URL(r.url).pathname)).length]));expect(counts).toEqual({filledReturn:0,provider:0,businessExpenseAnalysis:0,selfEmploymentIncomeAnalysis:0});for(const request of requests){expect(containsPrivate(request.url,markers)).toBe(false);expect(containsPrivate(request.body,markers)).toBe(false);}expect(downloads).toEqual([]);expect(errors).toEqual([]);
  await info.attach('child-source-safe-evidence.json',{body:JSON.stringify({width,counts,geometry,year:2026,sourceLifecycleOnly:true,combinedFederalCalculated:false,targetFieldsSeeded:false,childConfirmed:true,parentConfirmed:true,editInvalidated:true,reopenedExact:true}),contentType:'application/json'});
 });
});
