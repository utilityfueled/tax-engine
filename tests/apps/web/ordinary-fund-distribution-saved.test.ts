import {expect, it} from "vitest";
import {confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalQualifiedDividendReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {parseGuidedFlowState} from "@/lib/guided-interview-flow";
import {ordinaryW2Interview, ordinaryW2PaperFacts} from "../../guided-interview/ordinary-w2-paper";
import {completeDividendEntry} from "../../guided-interview/complete-facts";

it("reopens the verified single-fund case and rejects changed fund or capital facts", () => {
  for (const year of [2025,2026] as const) {
    const state = ordinaryW2Interview(year);
    state.segmentation.incomeTypes.push("investments");
    state.sectionData.review = year === 2026 ? {qof2026Disclosure: false} : {};
    const entry = {...completeDividendEntry, sourceTaxYear:String(year), payer:"Domestic fund", accountReference:"Fund account ending 1234", ordinaryDividends:"0",
      qualifiedDividends:"0", capitalGainDistributions:"35000.50"};
    state.sectionData["income-investments"] = {interestEntries:[], dividendEntries:[entry], brokerageEntries:[]};
    const proof = {capitalRecordsReference:"Annual account and prior return", statementRecipientLastFour:"3333",
      onlyGainFromThisDomesticFundConfirmed:true, noCapitalLossOrCarryoverConfirmed:true, noQofDeferralConfirmed:true};
    const draft = {...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed:null, dividendReturnConfirmed:true,
      dividendStatementReference:"Annual original fund Form 1099-DIV", capitalDistributionException: proof};
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, {...draft,capitalDistributionException: undefined})).toThrow();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, {...draft,capitalDistributionException: {...proof,statementRecipientLastFour:"4444"}})).toThrow();
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const restored = parseGuidedFlowState(JSON.stringify(state));
    if (!restored) throw new Error("Missing saved annual interview");
    expect(prepareGuidedFederalQualifiedDividendReturn(restored)?.workpaper).toMatchObject({
      capitalDistributionException:proof, originalDividend:{record:{totalCapitalGainDistributions:"35000.50"}},
    });
    for (const patch of [{capitalGainDistributions:"34999.50"}, {section1250Gain:"0.01"}, {section897CapitalGain:"0.01"}]) {
      restored.sectionData["income-investments"] = {...state.sectionData["income-investments"], dividendEntries:[{...entry,...patch}]};
      expect(prepareGuidedFederalQualifiedDividendReturn(restored)).toBeNull();
    }
    if (year === 2026) {
      state.sectionData.review = {qof2026Disclosure: true};
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
      state.sectionData.review = {qof2026Disclosure: false};
    }
    state.sectionData["income-investments"].dividendEntries[0] = {...entry, ordinaryDividends:"1500.01"};
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
    state.sectionData.review = {...state.sectionData.review,scheduleBPartThreeByYear:{[year]:{hasForeignAccounts:false,hasForeignTrust:false}}};
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).not.toThrow();
    state.sectionData["income-investments"].dividendEntries[0] = {...entry, capitalGainDistributions:""};
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
});
