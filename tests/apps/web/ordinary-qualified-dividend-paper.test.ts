/** Spec: federal/ordinary-w2-qualified-dividend-paper.yaml. */
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import {expect,it} from "vitest";
import {createWorkspaceRecord} from "@/lib/workspace-storage";
import { parseGuidedFlowState, setInterviewTaxYear, updateSectionData } from "@/lib/guided-interview-flow";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalQualifiedDividendReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { separateDividendPaperSourceDigest } from "@/lib/guided-qualified-dividend-paper";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { inspectSelectedDividendOriginal } from "@/lib/guided-federal-ordinary-paper-sources";
import { originalDividendStatement } from "../../fixtures/ordinary-dividend-original";
import {prepareSavedQualifiedDividendPaperPacket} from "@/lib/saved-qualified-dividend-paper-packet";
import {ordinaryW2Interview,ordinaryW2PaperFacts} from "../../guided-interview/ordinary-w2-paper";
import {completeDividendEntry} from "../../guided-interview/complete-facts";
import {confirmedQualifiedDividend2026} from "../../fixtures/qualified-dividend-2026";
import {printed1040Amount, printedRows, type PrintedItem} from "../../pdf/printed-page-text";

function fixture(year:2025|2026, qualified = "600") {
  const state=ordinaryW2Interview(year);
  state.segmentation.incomeTypes.push("investments");
  if(year===2026)state.sectionData.review={qof2026Disclosure:false};
  const lot=confirmedQualifiedDividend2026(qualified);
  const entry={...completeDividendEntry,sourceTaxYear:String(year),payer:"Synthetic Domestic Corporation",
    ordinaryDividends:"1000",qualifiedDividends:qualified,accountReference:lot.accountReference,
    ...(year===2026?{originalStatementReference:lot.originalStatementReference,directQualifiedDividendFacts2026:{...lot.directQualifiedDividendFacts2026,sourceTaxYear:"2026",positionEnded:false}}:{})};
  state.sectionData["income-investments"]={interestEntries:[],dividendEntries:[entry],brokerageEntries:[]};
  const draft={...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,dividendStatementReference:lot.originalStatementReference,
    dividendHoldingConfirmed:true,dividendReturnConfirmed:true};
  return {state,draft,entry};
}
function cell(page:PrintedItem[],left:number,bottom:number,width:number) {
  return page.filter(({transform:[,,,,x,y]})=>x>=left && x<left+width && y>=bottom && y<bottom+12).map(i=>i.str).join("").trim();
}
it("prints the source-confirmed ordinary and qualified portions and worksheet tax",async()=>{
  for(const year of [2025,2026] as const){
    const {state,draft}=fixture(year);
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const restored=parseGuidedFlowState(JSON.stringify(state));assert.ok(restored);
    const workspace=createWorkspaceRecord("domestic-dividends");workspace.returnSummary.targetTaxYear=year;
    const summary = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state: restored, workspace}));
    expect(summary).toContain("Line 16 uses the Qualified Dividends and Capital Gain Tax Worksheet.");
    expect(summary).not.toContain(`using the final ${year} IRS tax table`);
    const packet=await prepareSavedQualifiedDividendPaperPacket({state:restored,workspace,cacheWorkspaceId:null,
      template:await readFile(`forms/blank/${year}/f1040.pdf`),observedThrough:"2026-12-02"});
    const [front,back]=await printedRows(packet.form1040,[1,2]);
    expect(cell(front,252,198,72)).toBe("600");expect(cell(front,504,198,72)).toBe("1000");
    expect(cell(front,504,30,72)).toBe("36000");
    expect(cell(back,504,year===2025?624:612,72)).toBe(year===2025?"2123":"2071");
    expect(cell(back,504,year===2025?228:198,72)).toBe(year===2025?"123":"71");
    assert.ok(packet.dividendWorksheet);
    const [sheet] = await printedRows(packet.dividendWorksheet,[1]);
    for (const [row,expected] of [[1, year===2025?"20250":"19900"], [2,"600"], [5,year===2025?"19650":"19300"], [22,year===2025?"2123":"2071"], [25,year===2025?"2123":"2071"]] as const) {
      expect(cell(sheet,513,662-(row-1)*23,62)).toBe(expected);
    }
    expect(sheet.map(item=>item.str).join(" ")).toContain("Keep for your records");
  }
});
it("holds unsupported dividends and unconfirmed source records",()=>{
 const {state,draft,entry}=fixture(2025);
 for (const change of [{dividendHoldingConfirmed:false},{dividendReturnConfirmed:null},{dividendStatementReference:draft.sourceReference}]) {
   expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,...change})).toThrow();
 }
 for(const patch of [{ordinaryDividends:"0",qualifiedDividends:"0"},{qualifiedDividends:""},{qualifiedDividends:"1001"},{ordinaryDividends:"1500.01"},{foreignTaxPaid:"1"},{capitalGainDistributions:"1"}]){
  state.sectionData["income-investments"]!.dividendEntries=[{...entry,...patch}];
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
 }
});

it("requires the unsold common stock lot to support the entire 2026 qualified amount", () => {
  const {state, draft, entry}=fixture(2026);
  for (const change of [{positionEnded:true},{sourceFactsConfirmed:false},{heldThrough:"2026-03-03"}]) {
    state.sectionData["income-investments"]!.dividendEntries=[{...entry,directQualifiedDividendFacts2026:{...entry.directQualifiedDividendFacts2026,...change}}];
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
});

it("prints Schedule B for ordinary dividends over the threshold and keeps the qualified portion separate", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft, entry } = fixture(year);
    entry.ordinaryDividends = "1500.01";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
    state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: {
      [year]: {hasForeignAccounts:false, hasForeignTrust:false},
    } };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const restored = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(restored);
    const workspace = createWorkspaceRecord("ordinary-dividends-schedule-b");
    workspace.returnSummary.targetTaxYear = year;
    const scheduleBInstructions = "Attach the printed Schedule B behind Form 1040.";
    const summary = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state: restored, workspace}));
    expect(summary.includes(scheduleBInstructions)).toBe(year === 2025);
    if (year === 2026) {
      expect(summary).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
      const rehearsal = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {
        state: restored, workspace, privatePaperRehearsal: true,
      }));
      expect(rehearsal).toContain(scheduleBInstructions);
    }
    const request = {state:restored, workspace, cacheWorkspaceId:null, template:await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough:"2026-12-02"};
    await expect(prepareSavedQualifiedDividendPaperPacket(request)).rejects.toThrow(/Schedule B/);
    const packet = await prepareSavedQualifiedDividendPaperPacket({...request, scheduleBTemplate:await readFile(`forms/blank/${year}/f1040sb.pdf`)});
    assert.ok(packet.scheduleB);
    const [schedule] = await printedRows(packet.scheduleB,[1]);
    expect(schedule.some(({str})=>str === "Synthetic Domestic Corporation")).toBe(true);
    expect(schedule.filter(({str})=>str === "1500")).toHaveLength(2);
    expect(packet.lines).toMatchObject({"3a":"600", "3b":"1500"});
    entry.ordinaryDividends = "1500";
    delete state.sectionData.review.scheduleBPartThreeByYear;
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state,draft)).not.toThrow();
  }
});

it("uses ordinary tax when source-confirmed qualified dividends round to zero", async () => {
  for (const year of [2025, 2026] as const) {
    const {state, draft, entry} = fixture(year, "0.49");
    entry.ordinaryDividends = "1500.01";
    state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: {[year]:{hasForeignAccounts:false, hasForeignTrust:false}} };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("small-qualified-dividend");
    workspace.returnSummary.targetTaxYear=year;
    const summary = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state: reopened, workspace}));
    expect(summary).toContain(`using the final ${year} IRS tax table`);
    expect(summary).not.toContain("Qualified Dividends and Capital Gain Tax Worksheet");
    const packet = await prepareSavedQualifiedDividendPaperPacket({state:reopened, workspace, cacheWorkspaceId:null,
      template:await readFile(`forms/blank/${year}/f1040.pdf`), scheduleBTemplate:await readFile(`forms/blank/${year}/f1040sb.pdf`),
      observedThrough:"2026-12-02"});
    expect(packet.lines).toMatchObject({"3a":"0","3b":"1500","15": year === 2025 ? "20750" : "20400",
      "16": year === 2025 ? "2255" : "2203", "37": year === 2025 ? "255" : "203"});
    expect(packet.scheduleB).toBeDefined();
    expect(packet.dividendWorksheet).toBeUndefined();
  }
});

it("prints ordinary-only dividends without requiring a stock holding period", async () => {
  for (const year of [2025, 2026] as const) {
    const {state, draft, entry} = fixture(year, "0.00");
    delete entry.directQualifiedDividendFacts2026;
    delete entry.originalStatementReference;
    entry.ordinaryDividends = "1500.01";
    state.sectionData.review = {...state.sectionData.review, scheduleBPartThreeByYear: {
      [year]: {hasForeignAccounts:false, hasForeignTrust:false},
    }};
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {...draft, dividendHoldingConfirmed:null});
    const restored = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(restored);
    const workspace = createWorkspaceRecord("domestic-ordinary-only");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedQualifiedDividendPaperPacket({state:restored, workspace, cacheWorkspaceId:null,
      template:await readFile(`forms/blank/${year}/f1040.pdf`), scheduleBTemplate:await readFile(`forms/blank/${year}/f1040sb.pdf`),
      observedThrough:"2026-12-02"});
    const [front, back] = await printedRows(packet.form1040,[1,2]);
    expect(cell(front,504,198,72)).toBe("1500");
    expect(cell(front,504,30,72)).toBe("36500");
    expect(packet.lines["25a"]).toBe("2000");
    expect(cell(back,504,year === 2025 ? 624 : 612,72)).toBe(year === 2025 ? "2255" : "2203");
    expect(cell(back,504,year === 2025 ? 228 : 198,72)).toBe(year === 2025 ? "255" : "203");
    expect(packet.dividendWorksheet).toBeUndefined();
    assert.ok(packet.scheduleB);
    const [schedule] = await printedRows(packet.scheduleB,[1]);
    expect(schedule.filter(item => item.str === "1500")).toHaveLength(2);
  }
});

it("reopens dividend withholding from the matched original on the actual return", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft, entry } = fixture(year);
    entry.federalWithheld = "120.50";
    const withholding = { ...draft, dividendWithholdingRecipientLastFour: "3333" };
    const matched = { ...withholding, dividendSeparatePaper: { confirmed: true, sourceSha256: separateDividendPaperSourceDigest(state, withholding) } };
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...matched, dividendWithholdingRecipientLastFour: "9999" })).toThrow();
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, matched);
    const saved = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(saved);
    const workspace = createWorkspaceRecord("dividend-backup-withholding");
    workspace.returnSummary.targetTaxYear = year;
    const html = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state: saved, workspace}));
    expect(html).toContain("Form 1099-DIV withholding · line 25b</dt><dd>$121");
    const dividendInstructions = "Attach the original Form 1099-DIV Copy B you confirmed separately";
    expect(html.includes(dividendInstructions)).toBe(year === 2025);
    if (year === 2026) {
      expect(html).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
      const rehearsal = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {
        state: saved, workspace, privatePaperRehearsal: true,
      }));
      expect(rehearsal).toContain(dividendInstructions);
    }
    const packet = await prepareSavedQualifiedDividendPaperPacket({state: saved, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-03",
      ...(year === 2026 && {refundElection: {taxYear: year, refundAmount: "50", accountType: "checking" as const,
        routingNumber: "021000021", accountNumber: "000000001", confirmed: true as const}})});
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(front, "3b")).toBe("1000");
    expect(cell(back, 410, year === 2025 ? 504 : 468, 72)).toBe("2000");
    expect(cell(back, 410, year === 2025 ? 492 : 456, 72)).toBe("121");
    expect(printed1040Amount(back, "16")).toBe(year === 2025 ? "2123" : "2071");
    expect(printed1040Amount(back, "25d")).toBe("2121");
    expect(printed1040Amount(back, "33")).toBe("2121");
    expect(printed1040Amount(back, year === 2025 ? "37" : "35a")).toBe(year === 2025 ? "2" : "50");
    saved.sectionData["income-investments"]!.dividendEntries[0].federalWithheld = "";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(saved, matched)).toThrow();
  }
});

it("binds the dividend original to this taxpayer's federal packet after reopening", async () => {
  const {state,draft}=fixture(2025);
  const workspace=createWorkspaceRecord("dividend-document");
  workspace.returnSummary.targetTaxYear=2025;
  const doc={id:"dividend-original",kind:"1099-div" as const,taxYear:2025,name:"1099-DIV.pdf",
    coverage:"needs-review" as const,label:"Dividend statement",notes:"",size:2000,
    matchedFixtureId:null,uploadedAt:"2026-02-01",seededFactIds:[]};
  workspace.documents=[doc];
  const selected={...draft,dividendCopyDocumentId:doc.id,dividendAttachment:{documentId:doc.id,sha256:"a".repeat(64)}};
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,selected,undefined,workspace);
  const restored=parseGuidedFlowState(JSON.stringify(state));assert.ok(restored);
  const {prepareGuidedFederalQualifiedDividendReturn}=await import("@/lib/guided-federal-ordinary-paper-sources");
  const {workspaceMatchesOrdinaryW2Original}=await import("@/lib/ordinary-w2-workspace-original");
  const valid=prepareGuidedFederalQualifiedDividendReturn(restored);assert.ok(valid);
  expect(valid.paper.originalDividendCopy).toEqual(selected.dividendAttachment);
  expect(workspaceMatchesOrdinaryW2Original(workspace,valid.paper)).toBe(false);
  expect(workspaceMatchesOrdinaryW2Original(workspace,valid.paper,true)).toBe(true);
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,selected,undefined,{...workspace,documents:[doc,{...doc,id:"other"}]})).toThrow(/original/i);
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,selected,undefined,{...workspace,documents:[doc,doc]})).toThrow(/original/i);
  expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...selected,dividendCopyDocumentId:"other"},undefined,workspace)).toThrow(/original/i);
  await expect(prepareSavedQualifiedDividendPaperPacket({state:restored,workspace,cacheWorkspaceId:null,
    template:new Uint8Array(),observedThrough:"2026-12-03"})).rejects.toThrow(/restore.*1099-DIV/i);
});

it("uses exact Box 4 to distinguish the filing attachment from taxpayer records", async () => {
  for (const year of [2025, 2026] as const) {
    for (const withheld of ["0", "0.01"]) {
      const { state, draft, entry } = fixture(year);
      entry.federalWithheld = withheld;
      const workspace = createWorkspaceRecord("dividend-source-" + year + "-" + withheld);
      workspace.returnSummary.targetTaxYear = year;
      const file = await originalDividendStatement({
        year: String(year), name: "Jordan A Example", payer: entry.payer, account: entry.accountReference, "4": withheld,
      });
      const documentId = "dividend-recipient-copy";
      workspace.documents = [{ id: documentId, kind: "1099-div", taxYear: year, name: file.name,
        coverage: "needs-review", label: "Dividend statement", notes: "", size: file.size,
        matchedFixtureId: null, uploadedAt: "2026-12-03", seededFactIds: [] }];
      await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
      try {
        const choice = { ...draft, dividendCopyDocumentId: documentId,
          ...(withheld !== "0" ? { dividendWithholdingRecipientLastFour: "3333" } : {}) };
        const dividendAttachment = await inspectSelectedDividendOriginal(state, workspace, workspace.id, choice);
        assert.ok(dividendAttachment);
        state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...choice, dividendAttachment }, undefined, workspace);
        const reopened = parseGuidedFlowState(JSON.stringify(state));
        assert.ok(reopened);
        const packet = await prepareSavedQualifiedDividendPaperPacket({ state: reopened, workspace, cacheWorkspaceId: workspace.id,
          template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-03" });
        const expected = withheld === "0" ? "dividendRecordCopy" : "dividendCopy";
        const excluded = withheld === "0" ? "dividendCopy" : "dividendRecordCopy";
        expect(packet).toHaveProperty(expected, new Uint8Array(await file.arrayBuffer()));
        expect(packet).not.toHaveProperty(excluded);
        expect(packet.lines["25b"]).toBe("0");
      } finally {
        await deleteCachedWorkspaceDocumentFiles(workspace.id, [documentId]);
      }
    }
  }
});

it("holds partial or positive annual Schedule B answers below the threshold", () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = fixture(year);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).not.toThrow();
    for (const answers of [{ hasForeignAccounts: false }, { hasForeignAccounts: true, hasForeignTrust: false },
      { hasForeignAccounts: false, hasForeignTrust: true }]) {
      state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: { [year]: answers } };
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow(/foreign|Schedule B|domestic/i);
    }
  }
});

it("requires fresh separate-copy confirmation when the issuer or withholding changes", () => {
  const { state, draft, entry } = fixture(2025);
  entry.federalWithheld = "120.50";
  const withholding = { ...draft, dividendWithholdingRecipientLastFour: "3333" };
  const checked = { ...withholding, dividendSeparatePaper: { confirmed: true, sourceSha256: separateDividendPaperSourceDigest(state, withholding) } };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, checked);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened?.federalOrdinaryPaperDraft);

  const unrelated = updateSectionData(reopened, "review", {
    scheduleBPartThreeByYear: { 2025: { hasForeignAccounts: false, hasForeignTrust: false } },
  });
  assert.ok(unrelated.federalOrdinaryPaperDraft);
  expect(separateDividendPaperSourceDigest(unrelated, unrelated.federalOrdinaryPaperDraft)).toBe(checked.dividendSeparatePaper.sourceSha256);
  unrelated.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(unrelated, unrelated.federalOrdinaryPaperDraft);
  expect(prepareGuidedFederalQualifiedDividendReturn(unrelated)).not.toBeNull();

  const changed = updateSectionData(unrelated, "income-investments", {
    interestEntries: [], brokerageEntries: [],
    dividendEntries: [{ ...entry, payer: "Different Domestic Corporation", federalWithheld: "100.50" }],
  });
  assert.ok(changed.federalOrdinaryPaperDraft);
  expect(changed.federalOrdinaryPaperDraft.dividendStatementReference).toBe(checked.dividendStatementReference);
  const updatedDraft = changed.federalOrdinaryPaperDraft;
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(changed, updatedDraft)).toThrow(/original Form 1099-DIV/i);
  const reconfirm = { ...updatedDraft, dividendSeparatePaper: {
    confirmed: true, sourceSha256: separateDividendPaperSourceDigest(changed, updatedDraft),
  } };
  changed.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(changed, reconfirm);
  expect(prepareGuidedFederalQualifiedDividendReturn(changed)).not.toBeNull();
});

it("does not reuse separate-copy confirmation for a different recipient, owner or year", () => {
  const { state, draft, entry } = fixture(2025);
  entry.federalWithheld = "120.50";
  const withholding = { ...draft, dividendWithholdingRecipientLastFour: "3333" };
  const sourceSha256 = separateDividendPaperSourceDigest(state, withholding);
  const checked = { ...withholding, dividendSeparatePaper: { confirmed: true, sourceSha256 } };
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, checked);

  const personal = state.sectionData["personal-info"];
  assert.ok(personal);
  const renamed = updateSectionData(state, "personal-info", { ...personal, firstName: "Taylor" });
  expect(separateDividendPaperSourceDigest(renamed, checked)).not.toBe(sourceSha256);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(renamed, { ...checked, employeeFirstName: "Taylor" }))
    .toThrow(/original Form 1099-DIV/i);

  const transferred = updateSectionData(state, "income-investments", {
    interestEntries: [], brokerageEntries: [], dividendEntries: [{ ...entry, accountHolder: "spouse" }],
  });
  expect(separateDividendPaperSourceDigest(transferred, checked)).not.toBe(sourceSha256);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(transferred, checked)).toThrow();

  const next = fixture(2026);
  next.entry.federalWithheld = "120.50";
  const changedYear = setInterviewTaxYear(state, 2026);
  expect(separateDividendPaperSourceDigest(changedYear, checked)).not.toBe(sourceSha256);
  const returned = { ...changedYear, sectionData: next.state.sectionData };
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(returned, {
    ...next.draft, dividendWithholdingRecipientLastFour: "3333", dividendSeparatePaper: checked.dividendSeparatePaper,
  })).toThrow(/original Form 1099-DIV/i);
});
