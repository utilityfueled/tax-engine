/** Spec: spec/federal/ordinary-w2-combined-interest-dividend.yaml. */
import assert from "node:assert/strict";
import {confirmedQualifiedDividend2026} from "../../fixtures/qualified-dividend-2026";
import {readFile} from "node:fs/promises";
import {expect, it} from "vitest";
import {ordinaryW2Interview, ordinaryW2PaperFacts} from "../../guided-interview/ordinary-w2-paper";
import {completeInterestSource, completeDividendEntry} from "../../guided-interview/complete-facts";
import {confirmGuidedFederalOrdinaryPaperDraft, dividendOriginalFacts, prepareGuidedFederalBankInterestReturn, prepareGuidedFederalQualifiedDividendReturn} from "@/lib/guided-federal-ordinary-paper-sources";
import {calculateOrdinaryW2WithQualifiedDividends} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {parseGuidedFlowState} from "@/lib/guided-interview-flow";
import {prepareSavedQualifiedDividendPaperPacket} from "@/lib/saved-qualified-dividend-paper-packet";
import { separateDividendPaperSourceDigest } from "@/lib/guided-qualified-dividend-paper";
import {createWorkspaceRecord} from "@/lib/workspace-storage";
import {workspaceMatchesOrdinaryW2Original} from "@/lib/ordinary-w2-workspace-original";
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

it("matches both uploaded originals in the 2026 combined estimate", async () => {
  const {state, draft} = investmentReturn(2026, "1700", "1650");
  const workspace = createWorkspaceRecord("combined-investment-originals");
  workspace.returnSummary.targetTaxYear = 2026;
  const uploaded = {
    taxYear: 2026, name: "statement.pdf", coverage: "needs-review" as const, label: "Statement",
    notes: "", size: 1000, matchedFixtureId: null, uploadedAt: "2026-12-05", seededFactIds: [],
  };
  const bank = { ...uploaded, id: "bank-original", kind: "1099-int" as const };
  const dividend = { ...uploaded, id: "dividend-original", kind: "1099-div" as const };
  workspace.documents = [bank, dividend];
  const selection = {
    ...draft,
    bankCopyDocumentId: bank.id, bankAttachment: { documentId: bank.id, sha256: "a".repeat(64) },
    dividendCopyDocumentId: dividend.id, dividendAttachment: { documentId: dividend.id, sha256: "b".repeat(64) },
  };

  for (const documents of [[bank], [dividend], [bank, bank], [bank, { ...dividend, kind: "1099-int" as const }]]) {
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, selection, undefined, { ...workspace, documents })).toThrow(/uploaded/i);
  }
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...selection, dividendCopyDocumentId: bank.id, dividendAttachment: { ...selection.dividendAttachment, documentId: bank.id },
  }, undefined, workspace)).toThrow(/uploaded/i);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...selection, bankAttachment: { ...selection.bankAttachment, sha256: "invalid" },
  }, undefined, workspace)).toThrow(/1099-INT/);
  expect(confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...selection, bankCopyDocumentId: undefined, bankAttachment: undefined,
  }, undefined, { ...workspace, documents: [dividend] }).dividendAttachment).toEqual(selection.dividendAttachment);
  expect(confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...selection, dividendCopyDocumentId: undefined, dividendAttachment: undefined,
  }, undefined, { ...workspace, documents: [bank] }).bankAttachment).toEqual(selection.bankAttachment);

  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, selection, undefined, workspace);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const prepared = prepareGuidedFederalQualifiedDividendReturn(reopened);
  assert.ok(prepared);
  expect(prepared.paper.originalBank).toEqual(selection.bankAttachment);
  expect(prepared.paper.originalDividendCopy).toEqual(selection.dividendAttachment);
  expect(dividendOriginalFacts(prepared.paper)).toMatchObject({ taxYear: 2026, dividend: { ordinaryDividends: "1650" } });
  expect(workspaceMatchesOrdinaryW2Original(workspace, prepared.paper, true)).toBe(true);
  expect(workspaceMatchesOrdinaryW2Original({ ...workspace, documents: [bank] }, prepared.paper, true)).toBe(false);
  const estimate = calculateOrdinaryW2WithQualifiedDividends(prepared.sources, prepared.workpaper, "2026-12-05");
  expect(estimate.lines).toMatchObject({ "2b": "1700", "3b": "1650", "11b": "38350" });

  await expect(prepareSavedQualifiedDividendPaperPacket({
    state: reopened, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-05", template: new Uint8Array(),
  })).rejects.toThrow(/experimental estimate/i);
});

it("prints both income categories once and applies their separate thresholds",async()=>{
  for(const year of [2025,2026] as const) {
    for(const [interest,dividends,needsSchedule] of [
      ["1500","1500",false],["1500.01","1499",true],["1400","1650",true],["1700","1650",true],
    ] as const) {
      const {state,draft}=investmentReturn(year,interest,dividends);
      state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
      const reopened = parseGuidedFlowState(JSON.stringify(state));
      assert.ok(reopened);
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
  const saved = prepareGuidedFederalQualifiedDividendReturn(state);
  assert.ok(saved);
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
    const investments = changed.sectionData["income-investments"];
    assert.ok(investments);
    Object.assign(investments.interestEntries[0], patch);
    expect(prepareGuidedFederalQualifiedDividendReturn(changed)).toBeNull();
  }
  const investments = state.sectionData["income-investments"];
  assert.ok(investments);
  investments.dividendEntries[0].qualifiedDividends = "600";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,dividendHoldingConfirmed:true});
  const current = prepareGuidedFederalQualifiedDividendReturn(state);
  assert.ok(current);
  const result=calculateOrdinaryW2WithQualifiedDividends(current.sources,current.workpaper,"2026-12-02");
  expect(result.lines).toMatchObject({"2b":"1700","3a":"600","3b":"1650","9":"38350","15":"22600","16":"2405","37":"405"});
  expect(result.dividendWorksheet?.length).toBeGreaterThan(0);
});

it("prints the qualified-dividend worksheet for the entire combined income", async () => {
  for (const year of [2025, 2026] as const) {
    const {state, draft} = investmentReturn(year, "1700", "1650");
    const entries = state.sectionData["income-investments"];
    assert.ok(entries);
    const lot = confirmedQualifiedDividend2026("600");
    const entry = entries.dividendEntries[0];
    entry.qualifiedDividends = "600";
    if (year === 2026) {
      entry.accountReference = lot.accountReference;
      entry.originalStatementReference = lot.originalStatementReference;
      entry.directQualifiedDividendFacts2026 = {...lot.directQualifiedDividendFacts2026, sourceTaxYear:"2026", positionEnded:false};
    }
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
      ...draft, dividendStatementReference:lot.originalStatementReference, dividendHoldingConfirmed:true,
    });
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("combined-qualified");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedQualifiedDividendPaperPacket({
      state:reopened, workspace, cacheWorkspaceId:null, observedThrough:"2026-12-02",
      template:await readFile(`forms/blank/${year}/f1040.pdf`),
      scheduleBTemplate:await readFile(`forms/blank/${year}/f1040sb.pdf`),
    });
    const expectedTax = year === 2025 ? "2405" : "2353";
    expect(packet.lines).toMatchObject({"2b":"1700", "3a":"600", "3b":"1650", "11b":"38350", "16":expectedTax});
    assert.ok(packet.dividendWorksheet && packet.scheduleB);
    const [worksheet] = await printedRows(packet.dividendWorksheet,[1]);
    for (const [line, value] of [[1, year===2025?"22600":"22250"], [2,"600"], [5,year===2025?"22000":"21650"], [25,expectedTax]] as const) {
      const bottom = 662-(line-1)*23;
      expect(worksheet.filter(({transform:[,,,,x,y]}) => x>=513 && x<575 && y>=bottom && y<bottom+12)
        .map(item=>item.str.trim()).join("")).toBe(value);
    }
    const [schedule] = await printedRows(packet.scheduleB,[1]);
    expect(schedule.map(item=>item.str)).not.toContain("600");
  }
});

it("requires the separately held dividend copy when Box 4 is positive", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = investmentReturn(year, "1000", "1000");
    state.sectionData["income-investments"]!.dividendEntries[0].federalWithheld = "0.01";
    const matched = { ...draft, dividendWithholdingRecipientLastFour: "3333" };
    const sourceSha256 = separateDividendPaperSourceDigest(state, matched);
    for (const answer of [undefined, { confirmed: false, sourceSha256 }]) {
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...matched, dividendSeparatePaper: answer }))
        .toThrow(/original Form 1099-DIV/i);
    }
    const separate = { ...matched, dividendSeparatePaper: { confirmed: true, sourceSha256 } };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, separate);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("combined-separate-dividend");
    workspace.returnSummary.targetTaxYear = year;
    const unexpectedUpload = { ...workspace, documents: [{ id: "unexpected-dividend", kind: "1099-div" as const,
      taxYear: year, name: "1099-DIV.pdf", coverage: "needs-review" as const, label: "Dividend statement",
      notes: "", size: 1500, matchedFixtureId: null, uploadedAt: "2026-12-03", seededFactIds: [] }] };
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, separate, undefined, unexpectedUpload)).not.toThrow();
    const input = { state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-03" };
    for (const unreadyWorkspace of [unexpectedUpload, { ...workspace,
      returnSummary: { ...workspace.returnSummary, targetTaxYear: year === 2025 ? 2026 : 2025 } }]) {
      await expect(prepareSavedQualifiedDividendPaperPacket({ ...input, workspace: unreadyWorkspace }))
        .rejects.toThrow(/Confirm the current W-2 and dividend statement/i);
    }
    const packet = await prepareSavedQualifiedDividendPaperPacket(input);
    expect(packet).toHaveProperty("dividendCopyBDelivery", "separate-paper");
    expect(packet).not.toHaveProperty("dividendCopy");
    expect(packet.scheduleB).toBeUndefined();
    expect(packet.lines["25b"]).toBe("0");
  }
});
