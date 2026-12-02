/** Spec: spec/federal/ordinary-w2-combined-interest-dividend.yaml. */
import {readFile} from "node:fs/promises";
import {expect, it} from "vitest";
import {ordinaryW2Interview, ordinaryW2PaperFacts} from "../../guided-interview/ordinary-w2-paper";
import {completeInterestSource, completeDividendEntry} from "../../guided-interview/complete-facts";
import {confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalBankInterestReturn, prepareGuidedFederalQualifiedDividendReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {calculateOrdinaryW2WithQualifiedDividends} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {parseGuidedFlowState} from "@/lib/guided-interview-flow";
import {prepareSavedQualifiedDividendPaperPacket} from "@/lib/saved-qualified-dividend-paper-packet";
import {createWorkspaceRecord} from "@/lib/workspace-storage";
import {printedRows} from "../../pdf/printed-page-text";

function investmentReturn(year:2025|2026, interest:string, dividends:string) {
  const state = ordinaryW2Interview(year);
  state.segmentation.incomeTypes.push("investments");
  state.sectionData.review = {qof2026Disclosure:false,scheduleBPartThreeByYear:{[year]:{hasForeignAccounts:false,hasForeignTrust:false}}};
  const interestEntry = {...completeInterestSource,sourceTaxYear:String(year),payer:"Domestic Savings",payerTin:"12-3456711",accountReference:"Savings 7812",interestIncome:interest};
  const dividendEntry = {...completeDividendEntry,sourceTaxYear:String(year),payer:"Domestic Investment Co",payerTin:"12-3456722",accountReference:"Shares 5097",ordinaryDividends:dividends,qualifiedDividends:"0"};
  state.sectionData["income-investments"]={interestEntries:[interestEntry],dividendEntries:[dividendEntry],brokerageEntries:[]};
  const draft = {...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,combinedInvestmentReturnConfirmed:true,bankStatementReference:"Original savings 1099-INT",dividendStatementReference:"Original stock 1099-DIV",noScheduleBTriggersConfirmed:true};
  return {state,draft};
}

it("prints both income categories once and applies their separate thresholds",async()=>{
  for(const year of [2025,2026] as const) {
    for(const [interest,dividends,needsSchedule] of [
      ["1500","1500",false],["1500.01","1499",true],["1400","1650",true],["1700","1650",true],
    ] as const) {
      const {state,draft}=investmentReturn(year,interest,dividends);
      state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
      const reopened = parseGuidedFlowState(JSON.stringify(state))!;
      expect(prepareGuidedFederalBankInterestReturn(reopened)).toBeNull();
      const workspace=createWorkspaceRecord("combined-return");workspace.returnSummary.targetTaxYear=year;
      const packet=await prepareSavedQualifiedDividendPaperPacket({state:reopened,workspace,cacheWorkspaceId:null,observedThrough:"2026-12-02",
        template:await readFile(`forms/blank/${year}/f1040.pdf`),scheduleBTemplate:await readFile(`forms/blank/${year}/f1040sb.pdf`)});
      expect(packet.lines).toMatchObject({"1a":"35000","2b":interest.split(".")[0],"3a":"0","3b":dividends,"25a":"2000"});
      if(interest==="1700") expect(packet.lines).toMatchObject({"9":"38350","11b":"38350","15":year===2025?"22600":"22250","16":year===2025?"2477":"2425","37":year===2025?"477":"425"});
      expect(Boolean(packet.scheduleB)).toBe(needsSchedule);
      if(packet.scheduleB){
        const [page]=await printedRows(packet.scheduleB,[1]);
        const values=page.map(i=>i.str);
        expect(values).toContain("Domestic Savings");expect(values).toContain("Domestic Investment Co");
        expect(values.filter(i=>i===interest.split(".")[0])).toHaveLength(3);
        expect(values.filter(i=>i===dividends)).toHaveLength(2);
      }
    }
  }
});


it("holds unconfirmed, changed, foreign, nominee and mismatched-owner originals", () => {
  const {state,draft} = investmentReturn(2025,"1700","1650");
  for (const changes of [
    {combinedInvestmentReturnConfirmed:false, dividendReturnConfirmed:true, bankInterestReturnConfirmed:true},
    {noScheduleBTriggersConfirmed:false}, {bankStatementReference:draft.dividendStatementReference},
    {dividendStatementReference:draft.sourceReference},
  ]) expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,...changes})).toThrow();
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  const saved = prepareGuidedFederalQualifiedDividendReturn(state)!;
  for (const changes of [
    {originalInterest:undefined}, {originalInterest:{...saved.workpaper.originalInterest, taxpayerSsn:"333440001"}},
    {originalDividend:{...saved.workpaper.originalDividend,taxpayerSsn:"333440001"}},
  ]) expect(() => calculateOrdinaryW2WithQualifiedDividends(saved.sources,{...saved.workpaper,...changes},"2026-12-02")).toThrow();
  for (const yearAnswers of [undefined,{hasForeignAccounts:true,hasForeignTrust:false},{hasForeignAccounts:false,hasForeignTrust:true}]) {
    const changed = structuredClone(state);
    changed.sectionData.review = {scheduleBPartThreeByYear:{2025:yearAnswers}};
    expect(prepareGuidedFederalQualifiedDividendReturn(changed)).toBeNull();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(changed,draft)).toThrow();
  }
  for(const patch of [{accountHolder:"spouse"},{interestIncome:"1750"},{taxExemptInterest:"5"},{stateTaxReporting:"single"}]){
    const changed = structuredClone(state);
    Object.assign(changed.sectionData["income-investments"]!.interestEntries[0],patch);
    expect(prepareGuidedFederalQualifiedDividendReturn(changed)).toBeNull();
  }
  state.sectionData["income-investments"]!.dividendEntries[0].qualifiedDividends="600";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,dividendHoldingConfirmed:true});
  const current=prepareGuidedFederalQualifiedDividendReturn(state)!;
  const result=calculateOrdinaryW2WithQualifiedDividends(current.sources,current.workpaper,"2026-12-02");
  expect(result.lines).toMatchObject({"2b":"1700","3a":"600","3b":"1650","9":"38350","15":"22600","16":"2405","37":"405"});
  expect(result.dividendWorksheet?.length).toBeGreaterThan(0);
});
