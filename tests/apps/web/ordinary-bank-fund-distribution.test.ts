import { separateDividendPaperSourceDigest } from "@/lib/guided-qualified-dividend-paper";
import {readFile} from "node:fs/promises";
import {printed1040Amount, printedRows} from "../../pdf/printed-page-text";
import {createWorkspaceRecord} from "@/lib/workspace-storage";
import {prepareSavedQualifiedDividendPaperPacket} from "@/lib/saved-qualified-dividend-paper-packet";
import {expect, it} from "vitest";
import {confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalQualifiedDividendReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {calculateOrdinaryW2WithQualifiedDividends} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {parseGuidedFlowState} from "@/lib/guided-interview-flow";
import {ordinaryW2Interview,ordinaryW2PaperFacts} from "../../guided-interview/ordinary-w2-paper";
import {completeInterestSource,completeDividendEntry} from "../../guided-interview/complete-facts";

function bankAndFund(year:2025|2026, bank="1700.25", ordinary="1600.51") {
  const state = ordinaryW2Interview(year);
  const wages = state.sectionData["income-w2"]?.entries[0];
  if (!wages) throw new Error("Missing original W-2");
  wages.federalWithheld="3250.00";
  state.segmentation.incomeTypes.push("investments");
  state.sectionData.review = {qof2026Disclosure:false,scheduleBPartThreeByYear:{[year]:{hasForeignAccounts:false,hasForeignTrust:false}}};
  const interest = {...completeInterestSource,sourceTaxYear:String(year),payer:"Synthetic savings bank",payerTin:"81-1112222",
    accountReference:"Savings account 1001",interestIncome:bank};
  const fund = {...completeDividendEntry,sourceTaxYear:String(year),payer:"Synthetic U.S. fund",payerTin:"81-1113333",
    accountReference:"Fund account 2002",ordinaryDividends:ordinary,qualifiedDividends:"0",capitalGainDistributions:"35000.50"};
  state.sectionData["income-investments"]={interestEntries:[interest],dividendEntries:[fund],brokerageEntries:[]};
  const draft = {...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,combinedInvestmentReturnConfirmed:true,
    dividendStatementReference:"Annual fund 1099-DIV",bankStatementReference:"Annual bank 1099-INT",
    noScheduleBTriggersConfirmed:true, combinedFundBankRecipientLastFour:"3333",
    capitalDistributionException:{statementRecipientLastFour:"3333", capitalRecordsReference:"Capital records and prior return",
      onlyGainFromThisDomesticFundConfirmed:true, noCapitalLossOrCarryoverConfirmed:true, noQofDeferralConfirmed:true}};
  return {state,draft};
}

it("reopens all three verified originals and reports fund capital gains apart from both Schedule B amounts",()=>{
  for (const year of [2025,2026] as const) {
    const {state,draft}=bankAndFund(year);
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const saved=parseGuidedFlowState(JSON.stringify(state));
    if (!saved) throw new Error("Missing saved interview");
    const candidate=prepareGuidedFederalQualifiedDividendReturn(saved);
    if (!candidate) throw new Error("Missing saved bank and fund sources");
    const result=calculateOrdinaryW2WithQualifiedDividends(candidate.sources,candidate.workpaper,"2026-12-02");
    expect(result).toMatchObject({scheduleDNotRequired:true,lines:{"1a":"35000","2b":"1700","3a":"0","3b":"1601","7a":"35001",
      "9":"73302","11b":"73302","15":year===2025?"57552":"57202","16":year===2025?"3851":"3582",
      "25a":"3250","37":year===2025?"601":"332"}});
    expect(candidate.sources.scheduleBPartThree).toEqual({hasForeignAccounts:false,hasForeignTrust:false});
    for (const changed of [{combinedFundBankRecipientLastFour:"2233"}, {capitalDistributionException:undefined},
      {originalInterest:{...candidate.workpaper.originalInterest,sourceReference:draft.dividendStatementReference}}]) {
      expect(()=>calculateOrdinaryW2WithQualifiedDividends(candidate.sources,{...candidate.workpaper,...changed},"2026-12-02")).toThrow();
    }
    const inputs=saved.sectionData["income-investments"];
    if (!inputs) throw new Error("Missing saved investment statements");
    inputs.interestEntries[0].interestIncome="1799.00";
    expect(prepareGuidedFederalQualifiedDividendReturn(saved)).toBeNull();
  }
});

it("requires separate bank and fund evidence and checks the thresholds before rounding",()=>{
  for (const [bank,dividend,required] of [["1500","1500",false],["1500.01","0",true],["125","1500.01",true]] as const) {
    const {state,draft}=bankAndFund(2025,bank,dividend);
    state.sectionData.review={};
    if (required) expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
    state.sectionData.review={scheduleBPartThreeByYear:{2025:{hasForeignAccounts:false,hasForeignTrust:false}}};
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const candidate=prepareGuidedFederalQualifiedDividendReturn(state);
    expect(candidate).toBeTruthy();
    expect(Boolean(candidate?.sources.scheduleBPartThree)).toBe(required);
    for (const changes of [{combinedFundBankRecipientLastFour:""}, {combinedFundBankRecipientLastFour:"2233"},
      {capitalDistributionException:undefined},{combinedInvestmentReturnConfirmed:false},
      {bankStatementReference:draft.dividendStatementReference}]) {
      expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,...changes})).toThrow();
    }
  }
});

it("holds the saved paper return when underpayment remains unresolved", async () => {
  const {state,draft} = bankAndFund(2025);
  const wage = state.sectionData["income-w2"]?.entries[0];
  if (!wage) throw new Error("Missing wage statement");
  wage.federalWithheld = "2000.00";
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  const workspace = createWorkspaceRecord("combined-underpayment");
  workspace.returnSummary.targetTaxYear = 2025;
  await expect(prepareSavedQualifiedDividendPaperPacket({
    state, workspace, cacheWorkspaceId:null, observedThrough:"2026-12-02",
    template:await readFile("forms/blank/2025/f1040.pdf"), scheduleBTemplate:await readFile("forms/blank/2025/f1040sb.pdf"),
  })).rejects.toThrow(/estimated-payment/);
});

it("combines both matched 1099 withholding amounts before reporting line 25b", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = bankAndFund(year);
    const investments = state.sectionData["income-investments"]!;
    investments.interestEntries[0].federalWithheld = "60.49";
    investments.dividendEntries[0].federalWithheld = "120.49";
    const matched = { ...draft, combinedFundBankRecipientLastFour: "3333", dividendWithholdingRecipientLastFour: "3333" };
    const confirmed = { ...matched, dividendSeparatePaper: { confirmed: true, sourceSha256: separateDividendPaperSourceDigest(state, matched) } };
    for (const change of [{combinedFundBankRecipientLastFour: undefined}, {dividendWithholdingRecipientLastFour: "9999"}]) {
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, {...confirmed, ...change})).toThrow();
    }
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, confirmed);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    if (!reopened) throw new Error("Missing saved fund and bank records");
    const inputs = prepareGuidedFederalQualifiedDividendReturn(reopened);
    if (!inputs) throw new Error("Missing confirmed withholding");
    const result = calculateOrdinaryW2WithQualifiedDividends(inputs.sources,inputs.workpaper,"2026-12-03");
    expect(result.lines).toMatchObject({"25a":"3250", "25b":"181", "25d":"3431", "33":"3431", "37":year === 2025 ? "420" : "151"});
    const workspace = createWorkspaceRecord("both-statements-withholding");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedQualifiedDividendPaperPacket({workspace, state:reopened, cacheWorkspaceId:null,
      template:await readFile(`forms/blank/${year}/f1040.pdf`), scheduleBTemplate:await readFile(`forms/blank/${year}/f1040sb.pdf`),observedThrough:"2026-12-03"});
    const [back] = await printedRows(packet.form1040,[2]);
    expect(printed1040Amount(back,"25d")).toBe("3431");
    expect(printed1040Amount(back,"37")).toBe(year === 2025 ? "420" : "151");
  }
});

it("matches both payers when regular dividends and bank interest are the only investment income", () => {
  const { state, draft } = bankAndFund(2026);
  const {capitalDistributionException: _fundException, ...incomeOnly} = draft;
  const investments = state.sectionData["income-investments"]!;
  investments.dividendEntries[0].capitalGainDistributions = "0";
  investments.dividendEntries[0].federalWithheld = "0.49";
  investments.interestEntries[0].federalWithheld = "0.49";
  const matched = { ...incomeOnly, dividendWithholdingRecipientLastFour: "3333" };
  const sources = { ...matched, dividendSeparatePaper: { confirmed: true, sourceSha256: separateDividendPaperSourceDigest(state, matched) } };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, sources);
  const prepared = prepareGuidedFederalQualifiedDividendReturn(state);
  if (!prepared) throw new Error("Missing confirmed bank and dividend records");
  expect(calculateOrdinaryW2WithQualifiedDividends(prepared.sources,prepared.workpaper,"2026-12-03").lines["25b"]).toBe("1");
  expect(() => calculateOrdinaryW2WithQualifiedDividends(prepared.sources,
    {...prepared.workpaper,combinedFundBankRecipientLastFour:"9999"},"2026-12-03")).toThrow(/recipient/);
  investments.dividendEntries[0].federalWithheld = "0.01";
  expect(prepareGuidedFederalQualifiedDividendReturn(state)).toBeNull();
});
