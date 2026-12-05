import {readFile} from "node:fs/promises";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {printed1040Amount, printedRows} from "../../pdf/printed-page-text";
import {PDFDocument} from "pdf-lib";
import {OrdinaryW2FilingSummary} from "@/components/ordinary-w2-filing-summary";
import {ensureWorkspace} from "@/lib/workspace-storage";
import {calculateOrdinaryW2WithSideBusiness, digestOrdinarySideBusinessSources} from "@/engine/forms/form-1040-ordinary-w2-candidate";
import {prepareSavedOrdinarySideBusinessPacket} from "@/lib/saved-ordinary-side-business-paper";
// Spec: spec/federal/ordinary-w2-side-business.yaml
import { expect, it } from "vitest";
import { emptyNecEntry, emptyScheduleCExpenses, parseGuidedFlowState, type SelfEmploymentSectionData } from "@/lib/guided-interview-flow";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalSideBusinessReturn, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

function interview(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  state.segmentation.incomeTypes.push("self-employment");
  state.sectionData["income-w2"]!.entries[0].federalWithheld = "3000";
  state.sectionData["income-self-employment"] = {
    necEntries: [{ ...emptyNecEntry, sourceTaxYear: String(year), payerName: "Example design client", payerTin: "98-7623100",
      accountHolder: "primary", nonemployeeCompensation: "6000", federalWithheld: "0", stateTaxReporting: "none",
      ...(year === 2026 ? {cashTips:"0", qualifiedOvertimeCompensation:"0", treasuryTippedOccupationCodes:[]} : {}) }],
    manualGrossReceipts: "0", expenses: { ...Object.fromEntries(Object.keys(emptyScheduleCExpenses).map(k=>[k,"0"])), supplies:"1000" },
    businessFacts: {accountHolder:"primary", activityDescription:"Graphic design", businessCode:"541430", accountingMethod:"cash", singleBusinessConfirmed:true,
      incomeReconciled:true, expensesReconciled:true, returnsAndAllowances:"0", costOfGoodsSold:"0", otherIncome:"0", contractLabor:"0", depreciation:"0",
      legalAndProfessional:"0", w2WagesPaid:"0", ubiaQualifiedProperty:"0", isSST:false, allInvestmentAtRisk:true, priorYearUnallowedLoss:"0", additionalWorksheetRequired:false},
    qbiMateriallyParticipated:true,
  } as SelfEmploymentSectionData;
  return state;
}
function entered(year:2025|2026, grossReceipts="6000", withholding="3000") {
  const state = interview(year);
  state.sectionData["income-self-employment"]!.necEntries[0].nonemployeeCompensation = grossReceipts;
  state.sectionData["income-w2"]!.entries[0].federalWithheld = withholding;
  expect(buildTaxInputFromGuidedData(state)?.scheduleC?.grossReceipts).toBe(grossReceipts);
  const draft = {...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed:null, sideBusiness: {
    necReference:"Original design client 1099-NEC",recipientSsn:"111-22-3333",ledgerReference:"Business receipts and expense ledger",
    supplyDate:year+"-02-12",suppliesReference:"Paper and ink receipt",suppliesPaid:"1000",receiptsReconciled:true,otherItemsExcluded:true,
    businessAtHomeAddress:true,existingBusiness:true,no1099Payments:true,noTradeNameOrEin:true,qualifiedDomesticBusiness:true}};
  state.federalOrdinaryPaperDraft=confirmGuidedFederalOrdinaryPaperDraft(state,draft);
  return parseGuidedFlowState(JSON.stringify(state))!;
}

it("shows the complete 2026 side-business estimate after reopening", () => {
  const state = entered(2026);
  const workspace = ensureWorkspace({getItem:()=>null,setItem(){},removeItem(){}} as unknown as Storage, "side-business-estimate");
  workspace.returnSummary.targetTaxYear = 2026;
  workspace.documents = [];
  const render = () => renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state, workspace}));
  const amounts = {
    "Business profit · Schedule C line 31": "5000",
    "Deductible part of self-employment tax · Schedule SE line 13": "354",
    "Adjusted gross income · line 11b": "39646",
    "Qualified business income deduction": "929",
    "Taxable income · line 15": "22617",
    "Income tax · line 16": "2467",
    "Self-employment tax · Schedule SE line 12": "707",
    "Total tax · line 24a": "3174",
    "W-2 withholding · line 25a": "3000",
    "Amount due · line 37": "174",
  };
  const estimate = render();
  expect(estimate).toContain('aria-label="Federal Form 1040 estimate"');
  for (const [label, amount] of Object.entries(amounts)) {
    expect(estimate).toContain(`<dt>${label}</dt><dd>$${amount}</dd>`);
  }
  expect(estimate).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
  const business = state.sectionData["income-self-employment"];
  if (!business) throw new Error("Expected the reopened business interview.");
  business.expenses.supplies = "1001";
  const held = render();
  expect(held).toContain("Confirm the original W-2, 1099-NEC and business ledger");
  expect(held).not.toContain("Total tax · line 24a");
  expect(held).not.toContain("Amount due · line 37");
});

it("prepares both annual side business packets and checks the actual Form 8995 income categories",async ()=>{
 for(const year of [2025,2026] as const){
  const state=entered(year);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  const candidate=prepareGuidedFederalSideBusinessReturn(state)!;
  const workspace=ensureWorkspace({getItem:()=>null,setItem(){},removeItem(){}} as unknown as Storage,"side-"+year);
  workspace.returnSummary.targetTaxYear=year;workspace.documents=[];
  const blank=(name:string)=>readFile("forms/blank/"+year+"/"+name+".pdf");
  const [template,schedule1,schedule2,scheduleC,scheduleSE,form8995]=await Promise.all(["f1040","f1040s1","f1040s2","f1040sc","f1040sse",year===2025?"f8995":"f8995-draft"].map(blank));
  const observedThrough="2026-12-02";
  const packet=await prepareSavedOrdinarySideBusinessPacket({state,workspace,cacheWorkspaceId:null,observedThrough,template,businessTemplates:{schedule1,schedule2,scheduleC,scheduleSE,form8995}});
  expect(packet.lines).toMatchObject({"8":"5000","9":"40000","10":"354","11b":"39646",[year===2025?"13a":"13b"]:"929",
    "15":year===2025?"22967":"22617","16":year===2025?"2519":"2467","23":"707","25a":"3000","37":year===2025?"226":"174"});
  for(const bytes of [packet.form1040,packet.schedule1,packet.schedule2,packet.scheduleC,packet.scheduleSE,packet.form8995]){
    const doc=await PDFDocument.load(bytes);expect(doc.getForm().getFields()).toHaveLength(0);
  }
  if(year===2025) {
    const [items]=await printedRows(packet.form8995,[1]);
    const positions=[[410,372,"0"],[413,348,"0"],[410,324,"0"]];
    for(const [x,y,value] of positions) expect(items.filter(item=>item.transform[4]>=Number(x) && item.transform[4]<481 && /^\d+$/.test(item.str.trim()) &&
      item.transform[5]>=Number(y) && item.transform[5]<Number(y)+12).map(i=>i.str.trim()).join("")).toBe(value);
  }
  for(const diff of [{recipientSsn:"111223399"},{suppliesPaid:"999.99"},{supplyDate:"2027-01-02"},{ledgerReference:candidate.workpaper.sideBusiness.necReference}]) {
    expect(()=>calculateOrdinaryW2WithSideBusiness(candidate.sources,{...candidate.workpaper,sideBusiness:{...candidate.workpaper.sideBusiness,...diff}},observedThrough)).toThrow();
  }
  state.sectionData["income-self-employment"]!.expenses.supplies="1001";
  expect(prepareGuidedFederalSideBusinessReturn(state)).toBeNull();
 }
});

it("holds a current business loss and prior losses outside the profitable single-business packet", () => {
  for (const year of [2025, 2026] as const) {
    const state = entered(year);
    const {sources, workpaper} = prepareGuidedFederalSideBusinessReturn(state)!;
    const records = sources.sideBusiness;
    const loss = {
      ...sources,
      sideBusiness: {
        business: {...records.business, grossReceipts: "800"},
        nec: {...records.nec, nonemployeeCompensation: "800"},
      },
    };
    const lossProof = {...workpaper, canonicalInputSha256: digestOrdinarySideBusinessSources(loss)};
    expect(() => calculateOrdinaryW2WithSideBusiness(loss, lossProof, "2026-12-02")).toThrow(/profit.*Schedule SE/);

    for (const carryover of ["priorYearQBILoss", "priorYearActiveQBILoss", "priorYearReitPtpLoss"]) {
      expect(() => digestOrdinarySideBusinessSources({...sources, [carryover]: "-100"})).toThrow();
    }
    state.sectionData["income-self-employment"]!.businessFacts!.priorYearUnallowedLoss = "100";
    expect(buildTaxInputFromGuidedData(state)?.scheduleC).toBeUndefined();
    expect(prepareGuidedFederalSideBusinessReturn(state)).toBeNull();
  }
});


it("reconciles the printed QBI floor and zero carryovers on either side of the active income threshold", async () => {
  for (const year of [2025, 2026] as const) {
    const annual = async (id: string) => readFile(`forms/blank/${year}/${id}.pdf`);
    const [template, schedule1, schedule2, scheduleC, scheduleSE, form8995] = await Promise.all(
      ["f1040", "f1040s1", "f1040s2", "f1040sc", "f1040sse", year === 2025 ? "f8995" : "f8995-draft"].map(annual));
    for (const [receipts, qbi] of [["2075", "999"], ["2076", "1000"]]) {
      const state = entered(year, receipts, "2000");
      const candidate = prepareGuidedFederalSideBusinessReturn(state)!;
      const result = calculateOrdinaryW2WithSideBusiness(candidate.sources, candidate.workpaper, "2026-12-02");
      const expected = year === 2026 && qbi === "1000" ? "400" : "200";
      expect(result.form8995.qbiAmounts.map(v => v.toFixed())).toEqual([qbi]);
      expect(result.form8995.qbiDeduction.toFixed()).toBe(expected);
      expect(result.form8995.qbiLossCarryforward.toFixed()).toBe("0");
      expect(result.form8995.reitPtpLossCarryforward.toFixed()).toBe("0");
      const workspace = ensureWorkspace({getItem:() => null,setItem(){},removeItem(){}} as unknown as Storage, "threshold-"+year);
      workspace.returnSummary.targetTaxYear = year;
      workspace.documents = [];
      const packet = await prepareSavedOrdinarySideBusinessPacket({state,workspace,cacheWorkspaceId:null,observedThrough:"2026-12-02",
        template,businessTemplates:{schedule1,schedule2,scheduleC,scheduleSE,form8995}});
      const [sheet] = await printedRows(packet.form8995, [year === 2025 ? 1 : 2]);
      const sheetCell = (left: number, bottom: number) => sheet.filter(i => /^\d+$/.test(i.str.trim()) && i.transform[4] >= left
        && i.transform[4] < 576 && i.transform[5] >= bottom && i.transform[5] < bottom+12).map(i=>i.str.trim()).join("");
      expect(sheetCell(482,552)).toBe(qbi);
      expect(sheetCell(504,year===2025?216:240.5)).toBe(expected);
      expect(sheetCell(506,year===2025?204:228.5)).toBe("0");
      expect(sheetCell(506,year===2025?180:204.5)).toBe("0");
      if (year===2026) expect(sheetCell(504,264.5)).toBe(qbi==="1000"?"400":"0");
      const [page] = await printedRows(packet.form1040,[2]);
      expect(printed1040Amount(page,year===2025?"13a":"13b")).toBe(expected);
      if (year===2026) {
        expect(printed1040Amount(page,"12f")).toBe("");
        expect(printed1040Amount(page,"13a")).toBe("");
      }
    }
  }
});
