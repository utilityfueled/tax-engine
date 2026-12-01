// @vitest-environment jsdom
/** Spec: browser/ohio-strict-known-native-control.yaml. No application/browser timing claim. */
import {it,expect} from 'vitest';
import fs from 'node:fs';import path from 'node:path';import ts from 'typescript';
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {OhioResidencyDetails} from '@/components/guided-interview/ohio-residency-details';
import {OhioPaymentDetails} from '@/components/guided-interview/ohio-payment-details';
import {OhioReturnHeaderDetails} from '@/components/guided-interview/ohio-return-header-details';
import {OhioResidentCreditDetails} from '@/components/guided-interview/ohio-resident-credit-details';
import {schoolPyHeaderPacket,schoolPyPaperCases} from '../../fixtures/oh-school-district-part-year-official-review';
import {guidedResidentCreditFixture,residentCreditNativeFields} from '../../fixtures/guided-oh-resident-credit-complete';
const R=process.cwd(),S=process.env.TAX_ENGINE_BROWSER_KIND_SOURCE_ROOT??R;
const school='apps/web/tests/oh-school-district-part-year-native.spec.ts',resident='apps/web/tests/helpers/oh-resident-credit-browser.ts';
type Action={kind:string;label:string;value?:string};
const schoolAdapter="\n const enter=(page:Page,label:string,value:string)=>enterKnownNativeControl(page,label,value,schoolParentHeaderNativeKind(label),undefined,{preferFocusedTab:true});\n const fields=async(page:Page,rows:readonly(readonly[string,string])[])=>{for(const[label,value]of rows)await enter(page,label,value);};\n";
const residentOriginal="for (const [label, , value] of residentCreditNativeFields(facts)) await enter(page, label, value === '100000' ? '100,000' : value === '2500' ? '2,500' : value);";
const residentCandidate="for (const [label, , value] of residentCreditNativeFields(facts)) {\n    const entered = value === '100000' ? '100,000' : value === '2500' ? '2,500' : value;\n    if (knownKinds) await enterKnownNativeControl(page, label, entered, residentCreditOriginalNativeKind(label));\n    else await enter(page, label, entered);\n  }";
function read(which:string,rel:string){const s=fs.readFileSync(path.join(S,rel),'utf8');if(which!=='baseline')return s;if(rel===school){expect(s.split(schoolAdapter)).toHaveLength(3);return s.replaceAll(schoolAdapter,'').replace("import {schoolParentHeaderNativeKind} from './helpers/ohio-strict-native-kinds';\n",'');}if(rel===resident){expect(s).toContain(residentCandidate);return s.replace(residentCandidate,residentOriginal).replace(', knownKinds = false','').replace("import {enterKnownNativeControl} from './known-native-control';\nimport {residentCreditOriginalNativeKind} from './ohio-strict-native-kinds';\n",'');}return s.replace('await typeOriginals(page, facts, viewport.width === 1280);','await typeOriginals(page, facts);');}
function need<T>(v:T|null|undefined):T{if(v==null)throw Error('Fixture required');return v;}
function selected(source:string,names:string[]){const ast=ts.createSourceFile('entry.ts',source,ts.ScriptTarget.ES2022,true);return ast.statements.filter(s=>ts.isFunctionDeclaration(s)?!!s.name&&names.includes(s.name.text):ts.isVariableStatement(s)&&s.declarationList.declarations.some(d=>ts.isIdentifier(d.name)&&names.includes(d.name.text))).map(s=>s.getText(ast)).join('\n');}
function load(which:string,rel:string,names:string[],env:Record<string,unknown>){const source=selected(read(which,rel),names),js=ts.transpileModule(source.replaceAll('export ',''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;return Function(...Object.keys(env),js+';return {'+names.join(',')+'};')(...Object.values(env)) as Record<string,(...args:unknown[])=>Promise<void>>;}
function fixtureKinds(){const p=path.join(S,'apps/web/tests/helpers/ohio-strict-native-kinds.ts'),m={exports:{}};Function('module','exports',ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText)(m,m.exports);return m.exports as {schoolParentHeaderNativeKind:(label:string)=>'input'|'select';residentCreditOriginalNativeKind:(label:string)=>'input'|'select'};}
function harness(schoolFocus = false) {
 const actions:Action[]=[];
 const rec=(kind:string,label:string,value?:string)=>actions.push({kind,label,...(value===undefined?{}:{value})});
 const enter=async(_p:unknown,label:string,value:string)=>{rec('entry',label,value);};
 const known=async(_p:unknown,label:string,value:string,kind:string,run?:unknown,options?:unknown)=>{
  expect(run, label).toBeUndefined();
  expect(options, label).toEqual(schoolFocus ? {preferFocusedTab:true} : undefined);
  rec('entry',label,value);
  rec('known',label,kind);
 };
 const page={getByRole(role:string,o:{name:string;exact:boolean}){expect(role).toBe('button');expect(o.exact).toBe(true);return{async click(){rec('click',o.name);}};}};
 const fields=async(p:unknown,rows:Array<[string,string]>)=>{for(const[l,v]of rows)await enter(p,l,v);};
 const pw=Object.assign((_value:unknown)=>({async toHaveValue(value:string){rec('assert-value','original',value);}}),{poll(_fn:unknown){return{async toBe(value:unknown){rec('assert-confirmed','original',String(value));}};}});
 return{actions,page,enter,known,fields,pw};
}
async function schoolActions(which:string,packet:ReturnType<typeof schoolPyHeaderPacket>,kind:(l:string)=>'input'|'select'){
 const h=harness(true),env={required:need,enter:h.enter,fields:h.fields,expect:h.pw,control:()=>null,stateData:async()=>({}),parentConfirm:'Confirm actual Ohio residency sources',paymentConfirm:'Confirm actual Ohio payment sources',enterKnownNativeControl:h.known,schoolParentHeaderNativeKind:kind};
 const f=load(which,school,['categories','enterParents','enterHeader'],env);await f.enterParents(h.page,packet,'fictional-id');await f.enterHeader(h.page,packet.header);return h.actions;
}
async function residentActions(which:string,cohort:'distinct'|'cents',known:boolean,kind:(l:string)=>'input'|'select'){
 const h=harness(),f=load(which,resident,['typeOriginals'],{enter:h.enter,residentCreditNativeFields,enterKnownNativeControl:h.known,residentCreditOriginalNativeKind:kind});await f.typeOriginals(h.page,guidedResidentCreditFixture(cohort),known);return h.actions;
}
function componentKinds(html:string,rows:Action[]){const root=document.createElement('div');root.innerHTML=html;const kinds:Record<string,'input'|'select'>={};for(const r of rows.filter(a=>a.kind==='entry')){const spans=[...root.querySelectorAll('label span')].filter(s=>s.textContent===r.label);expect(spans,r.label).toHaveLength(1);const nodes=need(spans[0]?.parentElement).querySelectorAll('input,select');expect(nodes,r.label).toHaveLength(1);const n=need(nodes[0]);expect(['INPUT','SELECT']).toContain(n.tagName);const kind=n.tagName==='SELECT'?'select':'input';if(kind==='select')expect([...n.querySelectorAll('option')].some(o=>o.value===r.value),r.label).toBe(true);kinds[r.label]=kind;}return kinds;}
function observeSchool(packet:ReturnType<typeof schoolPyHeaderPacket>){return renderToStaticMarkup(<><OhioResidencyDetails data={packet.canonical.ohioResidency as unknown as React.ComponentProps<typeof OhioResidencyDetails>['data']} filingStatus="single" taxYear={2025} originalInput={packet.original} onChange={()=>{}}/><OhioPaymentDetails data={packet.canonical.ohioPayments as unknown as React.ComponentProps<typeof OhioPaymentDetails>['data']} taxYear={2025} originalInput={packet.original} onChange={()=>{}}/><OhioReturnHeaderDetails data={packet.header} originalInput={packet.original} ohioResidency={packet.canonical.ohioResidency as unknown as React.ComponentProps<typeof OhioReturnHeaderDetails>['ohioResidency']} ohioPayments={packet.canonical.ohioPayments as unknown as React.ComponentProps<typeof OhioReturnHeaderDetails>['ohioPayments']} taxYear={2025} onChange={()=>{}}/></>);}
function observeResident(cohort:'distinct'|'cents'){const f=guidedResidentCreditFixture(cohort);return renderToStaticMarkup(<OhioResidentCreditDetails data={f.draft as unknown as React.ComponentProps<typeof OhioResidentCreditDetails>['data']} residency={f.residency} payments={f.payments} originalInput={f.input} onChange={()=>{}}/>);}
it('matches complete actual component entry inventories',async()=>{
 const schoolMap:Record<string,string>={},residentMap:Record<string,string>={},observations:Array<{scope:'school'|'resident';kinds:Record<string,string>}>=[];
 for(const c of schoolPyPaperCases){const p=schoolPyHeaderPacket(c),rows=await schoolActions('baseline',p,()=>{throw Error('No kind mapping in original');});const kinds=componentKinds(observeSchool(p),rows);observations.push({scope:'school',kinds});Object.assign(schoolMap,kinds);}
 for(const c of ['distinct','cents'] as const){const kinds=componentKinds(observeResident(c),await residentActions('baseline',c,false,()=>{throw Error('No kind mapping in original');}));observations.push({scope:'resident',kinds});Object.assign(residentMap,kinds);}
 const k=fixtureKinds();for(const o of observations)for(const[l,v]of Object.entries(o.kinds))expect(o.scope==='school'?k.schoolParentHeaderNativeKind(l):k.residentCreditOriginalNativeKind(l),l).toBe(v);for(const[l,v]of Object.entries(schoolMap))expect(k.schoolParentHeaderNativeKind(l),l).toBe(v);for(const[l,v]of Object.entries(residentMap))expect(k.residentCreditOriginalNativeKind(l),l).toBe(v);
 expect(Object.keys(schoolMap).length).toBeGreaterThan(100);expect(Object.keys(residentMap).length).toBe(181);
});
it('preserves scoped full entry actions and excludes all other phases',async()=>{
 const k=fixtureKinds();for(const c of schoolPyPaperCases){const p=schoolPyHeaderPacket(c),before=await schoolActions('baseline',p,k.schoolParentHeaderNativeKind),after=await schoolActions('candidate',p,k.schoolParentHeaderNativeKind);expect(after.filter(a=>a.kind!=='known')).toEqual(before);expect(after.filter(a=>a.kind==='known')).toHaveLength(before.filter(a=>a.kind==='entry').length);}
 for(const c of ['distinct','cents']as const){const before=await residentActions('baseline',c,false,k.residentCreditOriginalNativeKind),after=await residentActions('candidate',c,true,k.residentCreditOriginalNativeKind);expect(after.filter(a=>a.kind!=='known')).toEqual(before);expect(after.filter(a=>a.kind==='known')).toHaveLength(181);expect(await residentActions('candidate',c,false,k.residentCreditOriginalNativeKind)).toEqual(before);}
});
it('limits opt-in to six existing cases',()=>{
 const source=read('candidate','apps/web/tests/oh-resident-credit-native.spec.ts');
 expect(source).toContain('await typeOriginals(page, facts, viewport.width === 1280);');
 expect(source.replace('await typeOriginals(page, facts, viewport.width === 1280);','await typeOriginals(page, facts);'))
  .toBe(read('baseline','apps/web/tests/oh-resident-credit-native.spec.ts'));
 const b=read('baseline',school),c=read('candidate',school);
 for(const name of ['enter','fields','enterSchool','strictCombined','results']) {
  expect(selected(c,[name]),name).toBe(selected(b,[name]));
 }
 const schoolFocusOption='{preferFocusedTab:true}';
 expect(c.split(schoolFocusOption)).toHaveLength(5);
 for(const name of ['enter','enterSchool','enterParents','enterHeader']) {
  expect(selected(c,[name]).split(schoolFocusOption),name).toHaveLength(2);
 }
 const rb=read('baseline',resident),rc=read('candidate',resident);
 expect(rc.replace(selected(rc,['typeOriginals']),selected(rb,['typeOriginals']))
  .replace("import {enterKnownNativeControl} from './known-native-control';\nimport {residentCreditOriginalNativeKind} from './ohio-strict-native-kinds';\n",'')).toBe(rb);
 expect(rc).not.toContain('preferFocusedTab');
});
it('rejects unknown labels and prototype names before actions',()=>{const k=fixtureKinds();for(const fn of Object.values(k))for(const l of['','unknown','__proto__','constructor','Header source tax year '])expect(()=>fn(l)).toThrow('Unknown');});
