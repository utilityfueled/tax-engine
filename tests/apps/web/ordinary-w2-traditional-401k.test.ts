/** Spec: spec/federal/guided-ordinary-w2-traditional-401k.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import Decimal from "decimal.js";
import { confirmGuidedFederalOrdinaryPaperDraft, guidedFlowForReviewPdfRequest, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOrdinaryW2PaperSpecimen } from "@/lib/saved-ordinary-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printedRows } from "../../pdf/printed-page-text";

function employee(year: 2025 | 2026) {
  const state = ordinaryW2Interview(year);
  const entry = state.sectionData["income-w2"]?.entries[0];
  assert.ok(entry);
  Object.assign(entry, { box12CodeD: "3000.00", wages: "55000", federalWithheld: "4400", socialSecurityWages: "58000",
    socialSecurityWithheld: "3596", medicareWages: "58000", medicareWithheld: "841" });
  const traditional401k = { plan: "traditional-non-simple-401k" as const, planSourceReference: "Example annual employer payroll statement",
    totalElectiveDeferrals: "3,000.00", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
  const draft = { ...ordinaryW2PaperFacts(year), traditional401k };
  return { state, draft, entry };
}

it("reopens the one-plan W-2 and prints its taxable wages without a second deduction", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = employee(year);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    expect(guidedFlowForReviewPdfRequest(state)).not.toHaveProperty("federalOrdinaryPaperDraft");
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const inputs = prepareGuidedFederalOrdinaryPaperReturn(reopened);
    expect(inputs?.workpaper).toMatchObject({ traditional401k: { plan: "traditional-non-simple-401k", totalElectiveDeferrals: "3000.00" } });
    const workspace = createWorkspaceRecord("ordinary-traditional-401k");
    workspace.returnSummary.targetTaxYear = year;
    const result = await prepareSavedOrdinaryW2PaperSpecimen({ state: reopened, workspace, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`) });
    const [front, back] = await printedRows(result.form1040, [1, 2]);
    const final = year === 2025;
    for (const [page, value, left, bottom] of [[front, "55000", 504, 330], [front, "55000", 504, 30],
      [back, final ? "39250" : "38900", 504, final ? 636 : 624], [back, final ? "4475" : "4423", 504, final ? 624 : 612],
      [back, "4400", 410, final ? 504 : 468], [back, final ? "75" : "23", 504, final ? 228 : 198]] as const) {
      expect(page.filter(({ str, transform: [,,,, x, y] }) => str === value && x >= left && x < left + 72 && y >= bottom && y < bottom + 12)).toHaveLength(1);
    }
  }
});

it("holds incomplete plan records and taxpayers who need a different retirement worksheet", () => {
  const { state, draft, entry } = employee(2025);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  for (const change of [{ onlyPlanConfirmed: false }, { plan: "" as const }, { totalElectiveDeferrals: "2999.99" },
    { totalElectiveDeferrals: "3000.001" }, { noExcessOrCorrectiveDistributionsConfirmed: false }, { planSourceReference: "" }]) {
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: { ...draft.traditional401k, ...change } })).toThrow();
  }
  entry.box12CodeAA = "50";
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
  entry.box12CodeAA = "0";
  Object.assign(entry, { wages: "39500", socialSecurityWages: "42500", socialSecurityWithheld: "2635", medicareWages: "42500", medicareWithheld: "616.25" });
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
});

it("reopens designated Roth wages and reconciles both kinds of elective deferrals", async () => {
  for (const year of [2025, 2026] as const) {
    for (const [pretax, roth] of [["0", "3000.00"], ["1000.49", "1999.51"]]) {
      const { state, draft, entry } = employee(year);
      const fica = new Decimal("55000").plus(pretax);
      Object.assign(entry, { box12CodeD: pretax, box12CodeAA: roth, socialSecurityWages: fica.toFixed(2),
        socialSecurityWithheld: fica.times("0.062").toFixed(2), medicareWages: fica.toFixed(2), medicareWithheld: fica.times("0.0145").toFixed(2) });
      const withRoth = { ...draft, traditional401k: { ...draft.traditional401k, plan: "non-simple-401k-with-designated-roth" as const } };
      state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, withRoth);
      const reopened = parseGuidedFlowState(JSON.stringify(state));
      assert.ok(reopened);
      const inputs = prepareGuidedFederalOrdinaryPaperReturn(reopened);
      assert.ok(inputs);
      expect(new Decimal(inputs.sources.w2.box12CodeAA).eq(roth)).toBe(true);
      const workspace = createWorkspaceRecord("synthetic-single-roth-wages");
      workspace.returnSummary.targetTaxYear = year;
      const result = await prepareSavedOrdinaryW2PaperSpecimen({ state: reopened, workspace, observedThrough: "2026-12-02",
        template: await readFile(`forms/blank/${year}/f1040.pdf`) });
      expect(result.lines).toMatchObject({ "1a": "55000", "10": "0", "16": year === 2025 ? "4475" : "4423", "37": year === 2025 ? "75" : "23" });
      entry.box12CodeD = year === 2025 ? "22500.01" : "23500.01";
      entry.box12CodeAA = "1000";
      const excess = new Decimal(entry.box12CodeD).plus(entry.box12CodeAA).toFixed(2);
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...withRoth, traditional401k: { ...withRoth.traditional401k, totalElectiveDeferrals: excess } })).toThrow();
      entry.box12CodeD = pretax;
      entry.box12CodeAA = "3000.01";
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, withRoth)).toThrow();
    }
  }
});

it("reopens a 403(b) employee's wages and verifies the plan's annual limits", async () => {
  for (const year of [2025, 2026] as const) {
    for (const [pretax, roth] of [["3000", "0"], ["1000.49", "1999.51"], ["0", "3000"]] as const) {
      const { state, entry, draft } = employee(year);
      const fica = new Decimal("55000").plus(pretax);
      Object.assign(entry, { box12CodeD: "", box12CodeE: pretax, box12CodeBB: roth, socialSecurityWages: fica.toFixed(2),
        socialSecurityWithheld: fica.times("0.062").toFixed(2), medicareWages: fica.toFixed(2), medicareWithheld: fica.times("0.0145").toFixed(2) });
      const plan = { ...draft.traditional401k, plan: roth === "0" ? "traditional-403b" as const : "403b-with-designated-roth" as const,
        annualAdditionsWithinLimitConfirmed: true };
      const confirm = () => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: plan });
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: { ...plan, annualAdditionsWithinLimitConfirmed: false } })).toThrow();
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
      state.federalOrdinaryPaperDraft = confirm();
      const reopened = parseGuidedFlowState(JSON.stringify(state));
      assert.ok(reopened);
      expect(prepareGuidedFederalOrdinaryPaperReturn(reopened)?.workpaper.traditional401k).toMatchObject({ plan: plan.plan, totalElectiveDeferrals: "3000.00" });
      const workspace = createWorkspaceRecord("single-403b-employee");
      workspace.returnSummary.targetTaxYear = year;
      const packet = await prepareSavedOrdinaryW2PaperSpecimen({ state: reopened, workspace, observedThrough: "2026-12-03", template: await readFile(`forms/blank/${year}/f1040.pdf`) });
      expect(packet.lines).toMatchObject({ "1a": "55000", "16": year === 2025 ? "4475" : "4423", "25a": "4400", "37": year === 2025 ? "75" : "23" });
      entry.box12CodeD = "1.00";
      expect(confirm).toThrow();
      expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
    }
  }
});

it("holds a 403(b) employee above the combined annual base limit by one cent", () => {
  for (const year of [2025, 2026] as const) {
    const { state, entry, draft } = employee(year);
    const limit = new Decimal(year === 2025 ? "23500" : "24500");
    Object.assign(entry, { box12CodeD: "", box12CodeE: "3000", box12CodeBB: limit.minus("3000").toFixed(2) });
    const plan = { ...draft.traditional401k, plan: "403b-with-designated-roth" as const,
      annualAdditionsWithinLimitConfirmed: true, totalElectiveDeferrals: limit.toFixed(2) };
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: plan })).not.toThrow();
    entry.box12CodeBB = limit.minus("3000").plus("0.01").toFixed(2);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: {
      ...plan, totalElectiveDeferrals: limit.plus("0.01").toFixed(2),
    } })).toThrow(/annual elective deferral/);
  }
});

it("reopens governmental Roth-only 457(b) wages after checking separate plan records", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, entry, draft } = employee(year);
    Object.assign(entry, { box12CodeD: "", box12CodeEE: "3000", socialSecurityWages: "55000",
      socialSecurityWithheld: "3410", medicareWages: "55000", medicareWithheld: "797.50" });
    const plan = { ...draft.traditional401k, plan: "governmental-457b-roth-only" as const, ordinaryRoth457ContributionsConfirmed: true };
    const confirm = () => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: plan });
    state.federalOrdinaryPaperDraft = confirm();
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const prepared = prepareGuidedFederalOrdinaryPaperReturn(reopened);
    expect(prepared?.workpaper.traditional401k).toMatchObject({ plan: plan.plan, totalElectiveDeferrals: "3000.00" });
    expect(prepared?.sources.w2.wages).toBe("55000");
    const workspace = createWorkspaceRecord("municipal-employee");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedOrdinaryW2PaperSpecimen({ state: reopened, workspace, observedThrough: "2026-12-03",
      template: await readFile(`forms/blank/${year}/f1040.pdf`) });
    expect(packet.lines).toMatchObject({ "1a": "55000", "16": year === 2025 ? "4475" : "4423", "25a": "4400", "37": year === 2025 ? "75" : "23" });
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: { ...plan, ordinaryRoth457ContributionsConfirmed: false } })).toThrow();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
    entry.box12CodeG = "0.01";
    expect(confirm).toThrow();
    entry.box12CodeG = "";
    const limit = year === 2025 ? "23500" : "24500";
    entry.box12CodeEE = plan.totalElectiveDeferrals = limit;
    expect(confirm()).toBeDefined();
    entry.box12CodeEE = plan.totalElectiveDeferrals = new Decimal(limit).plus("0.01").toString();
    expect(confirm).toThrow();
  }
});
