/** Spec: federal/ordinary-w2-health-coverage.yaml. */
import {expect,it} from "vitest";
import {W2Schema} from "@/models/inputs";
import {w2FederalEconomicIdentity} from "@/engine/forms/w2-state-local";
import {calculateOrdinaryW2Form1040} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {confirmGuidedFederalOrdinaryPaperDraft,prepareGuidedFederalOrdinaryPaperReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {parseGuidedFlowState} from "@/lib/guided-interview-flow";
import {w2FactErrors} from "@/lib/guided-w2-facts";
import {ordinaryW2Interview,ordinaryW2PaperFacts} from "./ordinary-w2-paper";

function packet(year:2025|2026,dd?:string) {
  const state=ordinaryW2Interview(year);
  const source=state.sectionData["income-w2"]!.entries[0];
  if(dd!==undefined)source.box12CodeDD=dd;
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,ordinaryW2PaperFacts(year));
  const reopened=parseGuidedFlowState(JSON.stringify(state));
  const result=prepareGuidedFederalOrdinaryPaperReturn(reopened);
  if(!result)throw Error("Expected confirmed original after reopening");
  return result;
}
it("keeps the reported DD amount across reopening without changing federal lines",()=>{
  for(const year of [2025,2026] as const) {
    const baseline=packet(year);
    const calculate=(p:typeof baseline)=>calculateOrdinaryW2Form1040(p.sources,p.workpaper,"2026-12-02").lines;
    for(const value of [undefined,"0","8123.45"]) {
      const p=packet(year,value);
      expect(p.sources.w2.box12CodeDD).toBe(value);
      expect(p.workpaper.originalW2.record.box12CodeDD).toBe(value);
      expect(calculate(p)).toEqual(calculate(baseline));
    }
  }
});
it("holds duplicate wages and other unqualified Box 12 codes when DD is present",()=>{
  const {sources}=packet(2026,"8123.45");
  const confirmed=packet(2026,"0");
  const {box12CodeDD:_dd,...omitted}=confirmed.workpaper.originalW2.record;
  expect(()=>calculateOrdinaryW2Form1040(confirmed.sources,{...confirmed.workpaper,originalW2:{...confirmed.workpaper.originalW2,record:omitted}},"2026-12-02")).toThrow(/match/);
  const duplicate={...sources.w2,box12CodeDD:"100.75"};
  expect(w2FederalEconomicIdentity(duplicate,2026)).toBe(w2FederalEconomicIdentity(sources.w2,2026));
  const state=ordinaryW2Interview(2026), entry=state.sectionData["income-w2"]!.entries[0];
  expect(Object.values(w2FactErrors([{...entry,box12CodeDD:"8123.45"},{...entry,box12CodeDD:"0"}],"single",2026)).some(v=>v.includes("same federal W-2"))).toBe(true);
  Object.assign(entry,{box12CodeDD:"8123.45",box12CodeE:"100"});
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,ordinaryW2PaperFacts(2026))).toThrow();
  for (const value of ["-1","20.404","none"]) {
    expect(W2Schema.safeParse({...sources.w2,box12CodeDD:value}).success).toBe(false);
  }
});
