// @vitest-environment node
// Spec: spec/federal/form-1040-ordinary-reported-wages.yaml
import { expect, it, vi } from "vitest";
import { PDFDocument } from "pdf-lib";
import { computeGuidedPreview } from "@/lib/guided-preview-compute";
import { buildWorkspaceFilledReturnDownload } from "@/lib/workspace-filled-return";
import { loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { stateOriginalsReviewWorkspace } from "../../fixtures/guided-state-originals";
import { completeDividendEntry, completeInterestSource } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";
vi.mock("server-only", () => ({}));

const cases = [
  { wages: "35000.49", interest: "249.49", withheld: "2000.49", bankWithheld: "60.49", agi: "35249", tax: "2099", total: "2060", settlement: "balance due of $39", line: "37", amount: "39" },
  { wages: "35000.51", interest: "248.51", withheld: "2105.51", bankWithheld: "60.51", agi: "35250", tax: "2105", total: "2167", settlement: "refund of $62", line: "35a", amount: "62" },
];
const journeys = cases.flatMap(c => ["fresh", "reopened"].map(phase => ({ ...c, phase })));

it.each(journeys)("prints the $phase guided cover and actual 1040 for $wages", async c => {
  const guided = ordinaryW2Interview(2025);
  Object.assign(guided.sectionData["income-w2"]!.entries[0], { wages: c.wages, socialSecurityWages: c.wages, medicareWages: c.wages, socialSecurityWithheld: "2170.03", medicareWithheld: "507.51", federalWithheld: c.withheld });
  guided.segmentation.incomeTypes.push("investments");
  guided.sectionData["income-investments"] = { interestEntries: [{ ...completeInterestSource, sourceTaxYear: "2025", interestIncome: c.interest, federalWithheld: c.bankWithheld }], brokerageEntries: [], dividendEntries: [] };
  const workspace = stateOriginalsReviewWorkspace();
  const values = new Map<string,string>();
  const storage: Storage = { getItem: key => values.get(key) ?? null, setItem: (key,value) => { values.set(key,value); }, removeItem: key => { values.delete(key); }, clear: () => values.clear(), key: i => [...values.keys()][i] ?? null, get length() { return values.size; } };
  expect(saveGuidedFlowState(storage, workspace.id, guided)).toBe(true);
  const state = c.phase === "fresh" ? guided : loadGuidedFlowState(storage, workspace.id)!;
  expect(state).toEqual(guided);
  const preview = computeGuidedPreview(state);
  expect([preview?.agi, preview?.totalTax, c.line === "37" ? preview?.amountOwed : preview?.refund]).toEqual([c.agi, c.tax, c.amount]);
  const packet = await buildWorkspaceFilledReturnDownload(workspace, state);
  const doc = await PDFDocument.load(packet.contents);
  const rows = await printedRows(packet.contents, doc.getPageIndices().map(i => i + 1));
  const formFront = rows.findIndex(page => page.some(item => item.str.trim() === "1z"));
  expect(formFront).toBeGreaterThan(0);
  const cover = rows.slice(0, formFront).flat().map(item => item.str.trim()).join(" ").replace(/\s+/gu, " ");
  const front = rows[formFront], back = rows[formFront + 1];
  expect(printed1040Amount(front,"11a")).toBe(c.agi);
  expect(["16","25d","33",c.line].map(line => printed1040Amount(back,line))).toEqual([c.tax,c.total,c.total,c.amount]);
  expect(cover).toContain(c.settlement);
});

it.each(["fresh","reopened"])("reconciles the %s dividend preview, cover and printed tax settlement", async phase => {
  const guided = ordinaryW2Interview(2025);
  Object.assign(guided.sectionData["income-w2"]!.entries[0], {
    wages: "35000.49", socialSecurityWages: "35000.49", medicareWages: "35000.49",
    socialSecurityWithheld: "2170.03", medicareWithheld: "507.51", federalWithheld: "2000.19",
  });
  guided.segmentation.incomeTypes.push("investments");
  guided.sectionData["income-investments"] = { interestEntries: [], brokerageEntries: [], dividendEntries: [
    { ...completeDividendEntry, payer: "Fictional Corporation", sourceTaxYear: "2025",
      ordinaryDividends: "999.49", qualifiedDividends: "600.49", federalWithheld: "120.49" },
  ] };
  const workspace = stateOriginalsReviewWorkspace();
  const values = new Map<string,string>();
  const storage: Storage = { getItem: key => values.get(key) ?? null, setItem: (key,value) => { values.set(key,value); },
    removeItem: key => { values.delete(key); }, clear: () => values.clear(),
    key: i => [...values.keys()][i] ?? null, get length() { return values.size; } };
  expect(saveGuidedFlowState(storage,workspace.id,guided)).toBe(true);
  const state = phase === "fresh" ? guided : loadGuidedFlowState(storage,workspace.id)!;
  const preview = computeGuidedPreview(state);
  expect([preview?.agi,preview?.totalTax,preview?.refund]).toEqual(["35999","2117","3"]);
  const packet = await buildWorkspaceFilledReturnDownload(workspace,state);
  const document = await PDFDocument.load(packet.contents);
  const pages = await printedRows(packet.contents,document.getPageIndices().map(i => i+1));
  const first = pages.findIndex(page => page.some(item => item.str.trim() === "1z"));
  expect(first).toBeGreaterThan(0);
  expect(pages.slice(0,first).flat().map(item => item.str).join(" ")).toContain("refund of $3");
  expect(printed1040Amount(pages[first],"11a")).toBe("35999");
  expect(["16","25d","33","35a"].map(line => printed1040Amount(pages[first+1],line))).toEqual(["2117","2120","2120","3"]);
});
