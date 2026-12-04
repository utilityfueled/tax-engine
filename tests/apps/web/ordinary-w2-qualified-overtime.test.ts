/** Spec: spec/federal/ordinary-w2-qualified-overtime.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalOrdinaryPaperReturn, prepareGuidedFederalOvertimeReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2WithOvertime, digestOrdinaryOvertimeSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { prepareSavedOvertimePaperPacket } from "@/lib/saved-overtime-paper-packet";
import { emptySchedule1AData } from "@/lib/guided-schedule-1-a-facts";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
import { currentLocalCivilDate } from "@/utils/civil-date";

function worker(year: 2025 | 2026) {
  const state=ordinaryW2Interview(year);
  state.segmentation.lifeEvents=["additional-deductions"];
  state.sectionData["personal-info"]!.employmentValidSsnIssuedByDueDate=true;
  const w2=state.sectionData["income-w2"]!.entries[0];
  Object.assign(w2,{wages:"35000",federalWithheld:"2000",socialSecurityWages:"35000",socialSecurityWithheld:"2170",medicareWages:"35000",medicareWithheld:"507.50",
    box12CodeTT:year===2026?"1000":undefined});
  const row={owner:"primary" as const,compensationSourceId:"formW2:0",qualifiedPremium:"1000",compensationExcludedFromWages:"0",requiredByFlsa:true,reportingSourceReference:"Employer qualified premium ledger"};
  state.sectionData["additional-deductions"]={schedule1A:{...emptySchedule1AData,sourceTaxYear:String(year),sourceFactsConfirmed:true,allSourcesIncluded:true,
    sourceReference:"Annual employee deduction records",excludedPuertoRicoIncome:"0",form4563Exclusion:"0",employeeTips:[],businessTips:[],overtime:[row],vehicleLoans:[],seniorOwners:[]}};
  const draft={...ordinaryW2PaperFacts(year),ordinaryReturnConfirmed:null,overtimePayroll:{
    sourceTaxYear:String(year),statementDate:`${year}-11-30`,employerEin:w2.employerEin,employeeSsn:"111-22-3333",
    qualifiedPremium:"1000",employerItemizedPremiumConfirmed:true,noOtherItemsExceptOvertimeConfirmed:true}};
  return {state,w2,row,draft};
}

it("reconciles qualified premium to the employer, dated annual evidence and W-2",()=>{
  for(const year of [2025,2026] as const) {
    const {state,w2,row,draft}=worker(year);
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
    expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
    const inputs=prepareGuidedFederalOvertimeReturn(state);assert.ok(inputs);
    const r=calculateOrdinaryW2WithOvertime(inputs.sources,inputs.workpaper,currentLocalCivilDate());
    expect(r.form1040.lines).toMatchObject({"1a":"35000","11b":"35000", [year===2025?"13b":"13a"]:"1000","14":year===2025?"16750":"17100"});
    for(const change of [{employerEin:"99-9999910"},{employeeSsn:"888-01-2345"},{qualifiedPremium:"3000"},{statementDate:"2030-01-01"},{employerItemizedPremiumConfirmed:false},{sourceTaxYear:String(year-1)}]) {
      expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,overtimePayroll:{...draft.overtimePayroll,...change}})).toThrow();
    }
    row.requiredByFlsa=false;expect(prepareGuidedFederalOvertimeReturn(state)).toBeNull();expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();row.requiredByFlsa=true;
    w2.box12CodeTT=year===2025?"1000":"1100";expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
});

it("reconciles only the annual 2026 W-2 Code TT without a separate employer statement", () => {
  const { state, w2, row, draft } = worker(2026);
  const annualW2 = { ...draft, overtimePayroll: {
    sourceTaxYear: "2026", uncorrectedCodeTTMatchesActualPaid: true, noOtherItemsExceptOvertimeConfirmed: true,
  } };
  row.reportingSourceReference = "2026 Form W-2 Box 12 Code TT";
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, annualW2);
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  const inputs = prepareGuidedFederalOvertimeReturn(reopened);
  assert.ok(inputs);
  expect(inputs.workpaper.overtimePayroll).toEqual(annualW2.overtimePayroll);
  expect(inputs.sources.overtimeWorksheet.overtime[0].reportingSourceReference).toBe(draft.sourceReference);
  const result = calculateOrdinaryW2WithOvertime(inputs.sources, inputs.workpaper, currentLocalCivilDate());
  expect(result.form1040.lines).toMatchObject({ "1a": "35000", "13a": "1000", "15": "17900", "16": "1903", "25a": "2000", "34": "97" });
  expect(result.form1040.authority).toMatchObject({ annualInstructions: "awaiting-final", taxTable: "final-year-tax-table" });

  const alteredWorksheet = {
    ...inputs.sources.overtimeWorksheet,
    overtime: [{ ...inputs.sources.overtimeWorksheet.overtime[0], reportingSourceReference: "Different source" }],
  };
  const alteredSources = { ...inputs.sources, overtimeWorksheet: alteredWorksheet };
  expect(() => calculateOrdinaryW2WithOvertime(alteredSources, {
    ...inputs.workpaper, canonicalInputSha256: digestOrdinaryOvertimeSources(alteredSources),
  }, currentLocalCivilDate())).toThrow(/original 2026 W-2 as the source/i);
  expect(() => calculateOrdinaryW2WithOvertime(inputs.sources, {
    ...inputs.workpaper, originalW2: { ...inputs.workpaper.originalW2,
      record: { ...inputs.workpaper.originalW2.record, box12CodeTT: "999.99" } },
  }, currentLocalCivilDate())).toThrow(/federal boxes to match/i);

  for (const overtimePayroll of [
    { ...annualW2.overtimePayroll, sourceTaxYear: "2025" },
    { ...annualW2.overtimePayroll, uncorrectedCodeTTMatchesActualPaid: false },
    { ...annualW2.overtimePayroll, noOtherItemsExceptOvertimeConfirmed: false },
  ]) {
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...annualW2, overtimePayroll })).toThrow();
  }
  for (const differentTT of [undefined, "0", "999.99", "1000.01"]) {
    w2.box12CodeTT = differentTT;
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, annualW2)).toThrow();
    expect(prepareGuidedFederalOvertimeReturn(state)).toBeNull();
  }

  const historical = worker(2025);
  historical.row.reportingSourceReference = historical.draft.sourceReference;
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(historical.state, historical.draft)).toThrow(/separate FLSA premium/i);
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(historical.state, {
    ...historical.draft, overtimePayroll: annualW2.overtimePayroll,
  })).toThrow();
});

it("holds known incorrect Code TT even when it matches the 2026 worksheet", () => {
  const { state, w2, row, draft } = worker(2026);
  Object.assign(w2, { box12CodeTT: "10000" });
  Object.assign(row, { qualifiedPremium: "10000", reportingSourceReference: "Annual Form W-2 Code TT" });
  const worksheetMatchOnly = { sourceTaxYear: "2026", w2CodeTTConfirmed: true, noOtherItemsExceptOvertimeConfirmed: true };
  // Only $5,000 of this $10,000 Code TT entry is known to be qualified pay.
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, overtimePayroll: worksheetMatchOnly }))
    .toThrow(/qualified overtime/i);
  const incorrectCodeTT = { sourceTaxYear: "2026", uncorrectedCodeTTMatchesActualPaid: false, noOtherItemsExceptOvertimeConfirmed: true };
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, overtimePayroll: incorrectCodeTT }))
    .toThrow(/request Form W-2c/i);
});

it("limits the qualified premium to $12,500 and rejects an amount above wages or an ineligible SSN", () => {
  const { state, w2, row, draft } = worker(2025);
  Object.assign(w2, { wages: "48000", socialSecurityWages: "48000", socialSecurityWithheld: "2976", medicareWages: "48000", medicareWithheld: "696" });
  for (const [premium, allowed] of [["12499.49", "12499"], ["12499.50", "12500"], ["12500.51", "12500"]]) {
    row.qualifiedPremium = premium;
    draft.overtimePayroll.qualifiedPremium = premium;
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const current = prepareGuidedFederalOvertimeReturn(state);
    assert.ok(current);
    expect(calculateOrdinaryW2WithOvertime(current.sources, current.workpaper, currentLocalCivilDate()).form1040.lines["13b"]).toBe(allowed);
  }
  state.sectionData["personal-info"]!.employmentValidSsnIssuedByDueDate = false;
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
  state.sectionData["personal-info"]!.employmentValidSsnIssuedByDueDate = true;
  row.qualifiedPremium = draft.overtimePayroll.qualifiedPremium = "48000.01";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
});

it("prints the annual overtime schedule, taxable income, tax and refund after reopening",async()=>{
  for(const year of [2025,2026] as const) {
    const {state,draft}=worker(year);
    const annualProof = year === 2026
      ? { sourceTaxYear: "2026", uncorrectedCodeTTMatchesActualPaid: true, noOtherItemsExceptOvertimeConfirmed: true }
      : draft.overtimePayroll;
    state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,{...draft,overtimePayroll:annualProof});
    const reopened=parseGuidedFlowState(JSON.stringify(state));assert.ok(reopened);
    const workspace=createWorkspaceRecord("overtime");workspace.returnSummary.targetTaxYear=year;
    const refund=year===2025?"45":"97";
    const packet=await prepareSavedOvertimePaperPacket({state:reopened,workspace,cacheWorkspaceId:null,observedThrough:currentLocalCivilDate(),
      template:await readFile(`forms/blank/${year}/f1040.pdf`),schedule1ATemplate:await readFile(`forms/blank/${year}/f1040s1a.pdf`),
      refundElection:{taxYear:year,refundAmount:refund,accountType:"checking",routingNumber:"021000021",accountNumber:"0001234500",confirmed:true}});
    expect(packet.lines).toMatchObject({"15":year===2025?"18250":"17900","16":year===2025?"1955":"1903","35a":refund});
    const rows=await printedRows(packet.schedule1A,year===2025?[1,2]:[1,2,3]);
    function cell(items: typeof rows[number], x: number, y: number, width = 70) {
      return items.filter(item => item.transform[4] >= x && item.transform[4] < x + width
        && item.transform[5] >= y && item.transform[5] < y + 12).map(item => item.str).join("").replaceAll(/\s/gu, "");
    }
    const historical = year === 2025;
    const [pageTwo] = await printedRows(packet.form1040, [2]);
    expect(printed1040Amount(pageTwo,historical?"13b":"13a")).toBe("1000");
    if (!historical) expect(printed1040Amount(pageTwo,"12f")).toBe("");
    expect(cell(pageTwo, 504, historical ? 648 : 636)).toBe(historical ? "16750" : "17100");
    expect(cell(pageTwo, 504, historical ? 624 : 612)).toBe(historical ? "1955" : "1903");
    expect(cell(pageTwo, 504, historical ? 288 : 246)).toBe(refund);
    expect(cell(rows[0], 504, 660)).toBe("35000");
    expect(cell(rows[historical ? 0 : 1], 504, historical ? 36 : 324)).toBe("1000");
    expect(cell(rows.at(-1)!, 504, historical ? 288 : 174)).toBe("1000");
    if (!historical) {
      expect(cell(rows[1], 64, 630, 350)).toBe("SyntheticEmployer");
      expect(cell(rows[1], 432, 630, 70)).toBe("123456789");
    }
  }
});
