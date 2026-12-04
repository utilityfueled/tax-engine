/** Spec: spec/federal/form-1040-ordinary-bank-interest.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { calculateOrdinaryW2Form1040, calculateOrdinaryW2WithBankInterest } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { confirmGuidedFederalOrdinaryPaperDraft, prepareGuidedFederalBankInterestReturn, prepareGuidedFederalOrdinaryPaperReturn } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedBankInterestPaperPacket } from "@/lib/saved-bank-interest-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { completeInterestSource } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";
import { printed1040Amount, printedRows, type PrintedItem } from "../../pdf/printed-page-text";

function interestCase(year: 2025 | 2026, amount = "250.49") {
  const state = ordinaryW2Interview(year);
  if (year === 2026) state.sectionData.review = { qof2026Disclosure: false };
  state.segmentation.incomeTypes.push("investments");
  const record = { ...completeInterestSource, sourceTaxYear: String(year), interestIncome: amount };
  state.sectionData["income-investments"] = { interestEntries: [record], brokerageEntries: [], dividendEntries: [] };
  const draft = {
    ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null, bankInterestReturnConfirmed: true,
    bankStatementReference: "Example Bank 1099-INT", noScheduleBTriggersConfirmed: true,
  };
  return { state, record, draft };
}

describe.each([2025, 2026] as const)("Taxable U.S. obligation interest for %i", year => {
  describe.each([
    ["0.00", "1500.00", "1500", false],
    ["1000.49", "499.52", "1500", true],
    ["1000.49", "500.49", "1501", true],
  ] as const)("Box 1 %s and Box 3 %s", (box1, box3, printedAmount, needsSchedule) => {
    it("reports fully taxable Box 3 interest once and checks the combined Schedule B threshold", async () => {
      const { state, record, draft } = interestCase(year, box1);
      record.usSavingsBondInterest = box3;
      const reporting = { reportingHistoryReference: "Annual interest statements and prior return", recipientTinLastFour: "3333",
        noPreviouslyReportedInterest: true, entireBox3TaxableThisYear: true };
      state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: {
        [year]: { hasForeignAccounts: false, hasForeignTrust: false },
      } };
      for (const [invalid, guidance] of [[undefined, /Box 3 recipient/],
        [{ ...reporting, recipientTinLastFour: "3334" }, /Match the recipient/],
        [{ ...reporting, noPreviouslyReportedInterest: false }, /reported on an earlier return/],
        [{ ...reporting, entireBox3TaxableThisYear: false }, /education savings bond exclusion/]] as const) {
        expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, treasuryInterest: invalid }))
          .toThrow(guidance);
      }
      state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, treasuryInterest: reporting });
      const restored = parseGuidedFlowState(JSON.stringify(state));
      assert.ok(restored);
      const confirmed = prepareGuidedFederalBankInterestReturn(restored);
      assert.ok(confirmed);
      expect(() => calculateOrdinaryW2WithBankInterest(confirmed.sources,
        { ...confirmed.workpaper, treasuryInterest: undefined }, "2026-12-02")).toThrow(/Box 3/);
      expect(() => calculateOrdinaryW2WithBankInterest(confirmed.sources, { ...confirmed.workpaper,
        treasuryInterest: { ...reporting, recipientTinLastFour: "4444" } }, "2026-12-02")).toThrow(/Box 3/);
      const workspace = createWorkspaceRecord("us-obligation-interest");
      workspace.returnSummary.targetTaxYear = year;
      const args = { state: restored, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
        template: await readFile(`forms/blank/${year}/f1040.pdf`) };
      if (needsSchedule) await expect(prepareSavedBankInterestPaperPacket(args)).rejects.toThrow(/Schedule B/);
      const packet = await prepareSavedBankInterestPaperPacket({ ...args,
        scheduleBTemplate: needsSchedule ? await readFile(`forms/blank/${year}/f1040sb.pdf`) : undefined });
      const [form] = await printedRows(packet.form1040, [1]);
      expect(cell(form, 504, 210)).toBe(printedAmount);
      expect(Boolean(packet.scheduleB)).toBe(needsSchedule);
      if (packet.scheduleB) {
        const [schedule] = await printedRows(packet.scheduleB, [1]);
        expect(schedule.filter(item => item.str === record.payer)).toHaveLength(1);
        expect(schedule.filter(item => item.str === printedAmount)).toHaveLength(3);
      }
      const original = restored.sectionData["income-investments"]?.interestEntries[0];
      assert.ok(original);
      original.usSavingsBondInterest = "";
      expect(prepareGuidedFederalBankInterestReturn(restored)).toBeNull();
    });
  });
});

it("binds bank statement facts and holds every unsupported source", () => {
  const { state, record, draft } = interestCase(2025, "1500.00");
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const prepared = prepareGuidedFederalBankInterestReturn(state);
  assert.ok(prepared);
  const observed = "2026-12-01";
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
  expect(() => calculateOrdinaryW2Form1040(prepared.sources, prepared.workpaper, observed)).toThrow();
  expect(calculateOrdinaryW2WithBankInterest(prepared.sources, prepared.workpaper, observed).lines["2b"]).toBe("1500");
  const revisedSources = { ...prepared.sources, bankInterest: { ...prepared.sources.bankInterest, interestIncome: "1499" } };
  expect(() => calculateOrdinaryW2WithBankInterest(revisedSources, prepared.workpaper, observed)).toThrow();
  for (const change of [
    { interestIncome: "1500.01" }, { interestIncome: "0" }, { interestIncome: "251.001" }, { federalWithheld: "1" },
    { earlyWithdrawalPenalty: "1" }, { marketDiscount: "0.01" }, { accountHolder: "spouse" },
    { sourceTaxYear: "2026" }, { foreignCountry: "Canada" }, { foreignTaxPaid: "" }, { stateWithheld: "20" },
  ]) {
    const changed = structuredClone(state);
    const investments = changed.sectionData["income-investments"];
    assert.ok(investments);
    Object.assign(investments.interestEntries[0], change);
    expect(prepareGuidedFederalBankInterestReturn(changed)).toBeNull();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(changed, draft)).toThrow();
  }
  const changed = structuredClone(state);
  changed.sectionData.review = { scheduleBPartThreeByYear: { 2025: { hasForeignAccounts: true, hasForeignTrust: false } } };
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(changed, draft)).toThrow();
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, noScheduleBTriggersConfirmed: null })).toThrow();
  const investments = state.sectionData["income-investments"];
  assert.ok(investments);
  investments.interestEntries.push({ ...record });
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
});

function cell(rows: PrintedItem[], left: number, bottom: number) {
  return rows.filter(({ transform: [,,,, x, y] }) => x >= left && x < 576 && y >= bottom && y < bottom + 11.5)
    .map(item => item.str.trim()).join("");
}

it("prints bank interest on the annual identified Form 1040", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = interestCase(year);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("bank-interest");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedBankInterestPaperPacket({
      state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-01",
    });
    const final = year === 2025;
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(cell(front, 504, 330)).toBe("35000");
    expect(cell(front, 504, 210)).toBe("250");
    expect(cell(front, 504, 54)).toBe("35250");
    expect(cell(front, 504, 30)).toBe("35250");
    expect(cell(back, 504, final ? 636 : 624)).toBe(final ? "19500" : "19150");
    expect(cell(back, 504, final ? 624 : 612)).toBe(final ? "2105" : "2053");
    expect(cell(back, 504, final ? 312 : 270)).toBe("2000");
    expect(cell(back, 504, final ? 228 : 198)).toBe(final ? "105" : "53");
    expect(packet.authority.annualInstructions).toBe(final ? "final" : "awaiting-final");
  }
});

it("prints bank withholding separately and reconciles the balance after reopening", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft, record } = interestCase(year);
    record.federalWithheld = "60.12";
    const matched = { ...draft, bankWithholdingRecipientLastFour: "3333" };
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...matched, bankWithholdingRecipientLastFour: "9999" })).toThrow();
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, matched);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("bank-backup-withholding");
    workspace.returnSummary.targetTaxYear = year;
    const html = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {state: reopened, workspace}));
    expect(html).toContain("Form 1099-INT withholding · line 25b</dt><dd>$60");
    const packet = await prepareSavedBankInterestPaperPacket({state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-03",
      ...(year === 2026 && {refundElection: {taxYear: year, refundAmount: "7", accountType: "checking" as const,
        routingNumber: "021000021", accountNumber: "000000001", confirmed: true as const}})});
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(front, "2b")).toBe("250");
    const stub = (bottom: number) => back.filter(({transform:[,,,,x,y]}) => x >= 410 && x < 482 && y >= bottom && y < bottom + 12)
      .map(item => item.str.trim()).join("");
    expect(stub(year === 2025 ? 504 : 468)).toBe("2000");
    expect(stub(year === 2025 ? 492 : 456)).toBe("60");
    expect(printed1040Amount(back, "25d")).toBe("2060");
    expect(printed1040Amount(back, "33")).toBe("2060");
    expect(printed1040Amount(back, year === 2025 ? "37" : "35a")).toBe(year === 2025 ? "45" : "7");
    const bank = reopened.sectionData["income-investments"]!.interestEntries[0];
    bank.federalWithheld = "60.13";
    expect(prepareGuidedFederalBankInterestReturn(reopened)).toBeNull();
  }
});

it("rounds wages and interest separately and requests the full reconciled refund", async () => {
  const { state, draft } = interestCase(2025, "250.50");
  const wages = state.sectionData["income-w2"];
  assert.ok(wages);
  Object.assign(wages.entries[0], {
    wages: "35000.50", socialSecurityWages: "35000.50", medicareWages: "35000.50", federalWithheld: "2500",
  });
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  const workspace = createWorkspaceRecord("bank-interest-refund");
  workspace.returnSummary.targetTaxYear = 2025;
  const input = {
    state, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-01",
    template: await readFile("forms/blank/2025/f1040.pdf"),
  };
  await expect(prepareSavedBankInterestPaperPacket(input)).rejects.toThrow(/refund/);
  const packet = await prepareSavedBankInterestPaperPacket({
    ...input, refundElection: { taxYear: 2025, refundAmount: "395", accountType: "checking", routingNumber: "021000021",
      accountNumber: "000000001", confirmed: true },
  });
  const [front, back] = await printedRows(packet.form1040, [1, 2]);
  expect(cell(front, 504, 330)).toBe("35001");
  expect(cell(front, 504, 210)).toBe("251");
  expect(cell(front, 504, 54)).toBe("35252");
  expect(cell(back, 504, 300)).toBe("395");
  expect(cell(back, 504, 288)).toBe("395");
});

it("attaches the identified Schedule B only above the exact threshold", async () => {
  for (const [year,amount,expected] of [[2025,"1500.00","1500"],[2025,"1500.01","1500"],[2025,"2000.49","2000"],[2026,"2000.49","2000"]] as const) {
    const { state, draft } = interestCase(year, amount);
    state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: { [year]: {hasForeignAccounts:false,hasForeignTrust:false} } };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    const restored = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(restored);
    const workspace = createWorkspaceRecord("saved-bank-statement");
    workspace.returnSummary.targetTaxYear = year;
    const args = { state: restored, workspace, cacheWorkspaceId: null, template: await readFile(`forms/blank/${year}/f1040.pdf`),
      observedThrough: "2026-12-02" };
    const scheduleBInstructions = "Attach the printed Schedule B behind Form 1040.";
    const estimate = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, { state: restored, workspace }));
    expect(estimate.includes(scheduleBInstructions)).toBe(year === 2025 && amount !== "1500.00");
    if (year === 2026) {
      expect(estimate).toContain("Viva La Tax does not provide a filing copy for this 2026 estimate.");
      expect(estimate).not.toContain("Paper assembly after approval");
      const rehearsal = renderToStaticMarkup(createElement(OrdinaryW2FilingSummary, {
        state: restored, workspace, privatePaperRehearsal: true,
      }));
      expect(rehearsal).toContain("Paper assembly after approval");
      expect(rehearsal).toContain(scheduleBInstructions);
    }
    if (amount === "1500.00") {
      const low = await prepareSavedBankInterestPaperPacket(args);
      expect(low.scheduleB).toBeUndefined();
      continue;
    }
    await expect(prepareSavedBankInterestPaperPacket(args)).rejects.toThrow(/Schedule B/i);
    const result = await prepareSavedBankInterestPaperPacket({...args, scheduleBTemplate: await readFile(`forms/blank/${year}/f1040sb.pdf`)});
    assert.ok(result.scheduleB);
    const [form] = await printedRows(result.form1040,[1]);
    const [schedule] = await printedRows(result.scheduleB,[1]);
    expect(cell(form,504,210)).toBe(expected);
    expect(schedule.some(row => row.str === state.sectionData["income-investments"]!.interestEntries[0].payer)).toBe(true);
    for (const y of [636,468,432]) expect(cell(schedule,490,y)).toBe(expected);
    expect(cell(schedule,468,684)).toBe(prepareGuidedFederalBankInterestReturn(restored)?.paper.ssn);
    expect(result.authority.annualInstructions).toBe(year === 2025 ? "final" : "awaiting-final");
  }
});

it("requires actual annual foreign account and trust answers above the threshold", () => {
  for (const answers of [{},{hasForeignAccounts:false},{hasForeignTrust:false},{hasForeignAccounts:true,hasForeignTrust:false},{hasForeignAccounts:false,hasForeignTrust:true}]) {
    const { state,draft } = interestCase(2025,"1500.01");
    state.sectionData.review={scheduleBPartThreeByYear:{2025:answers}};
    expect(()=>confirmGuidedFederalOrdinaryPaperDraft(state,draft)).toThrow();
  }
});

describe.each([2025, 2026] as const)("Bank time deposit for %i", year => {
  it("prints a verified CD penalty with zero current-year interest after reopening", async () => {
    const { state, record, draft } = interestCase(year, "0.00");
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow();
    record.earlyWithdrawalPenalty = "20.50";
    const cdPenalty = { recipientTinLastFour: "3333", bankTimeDepositConfirmed: true };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, cdPenalty });
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("penalty-only-bank-statement");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedBankInterestPaperPacket({
      state: reopened, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`),
      schedule1Template: await readFile(`forms/blank/${year}/f1040s1.pdf`),
    });
    assert.ok(packet.schedule1);
    expect(packet.scheduleB).toBeUndefined();
    const [, adjustments] = await printedRows(packet.schedule1, [1, 2]);
    for (const line of ["18", "26"]) {
      const marker = adjustments.find(item => item.str.trim() === line && item.transform[4] >= 480 && item.transform[4] < 500);
      assert.ok(marker);
      expect(cell(adjustments, 500, marker.transform[5] - 3)).toBe("21");
    }
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(cell(front, 504, 210)).toBe("0");
    expect(cell(front, 504, 54)).toBe("35000");
    expect(cell(front, 504, 42)).toBe("21");
    expect(cell(front, 504, 30)).toBe("34979");
    expect(cell(back, 504, 744)).toBe("34979");
    expect(cell(back, 504, year === 2025 ? 624 : 612)).toBe(year === 2025 ? "2069" : "2017");
    expect(cell(back, 504, year === 2025 ? 228 : 198)).toBe(year === 2025 ? "69" : "17");
  });

  it("preserves a negative AGI and never applies the penalty to gross bank interest", async () => {
    const { state, record, draft } = interestCase(year, "1000");
    record.earlyWithdrawalPenalty = "36500";
    const cdPenalty = { recipientTinLastFour: "3333", bankTimeDepositConfirmed: true };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, cdPenalty });
    const workspace = createWorkspaceRecord("negative-cd-agi");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedBankInterestPaperPacket({
      state, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
      template: await readFile(`forms/blank/${year}/f1040.pdf`),
      schedule1Template: await readFile(`forms/blank/${year}/f1040s1.pdf`),
      refundElection: { taxYear: year, refundAmount: "2000", accountType: "checking",
        routingNumber: "021000021", accountNumber: "000000001", confirmed: true },
    });
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(cell(front, 504, 210)).toBe("1000");
    expect(cell(front, 504, 30)).toBe("(500)");
    expect(cell(back, 504, 744)).toBe("(500)");
    expect(cell(back, 504, year === 2025 ? 636 : 624)).toBe("0");
    expect(cell(back, 504, year === 2025 ? 288 : 246)).toBe("2000");
    expect(packet.scheduleB).toBeUndefined();
  });

  it("prints the full CD penalty on Schedule 1 and preserves gross interest", async () => {
    for (const [box1, box2, deduction, needsB] of [
      ["1500.01", "1520.50", "1521", true], ["1500.00", "300.49", "300", false],
      ["1500.00", "0.49", "0", false],
    ] as const) {
      const { state, record, draft } = interestCase(year, box1);
      record.earlyWithdrawalPenalty = box2;
      record.accountReference = "CD-271";
      state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: {
        [year]: { hasForeignAccounts: false, hasForeignTrust: false },
      } };
      const cdPenalty = { recipientTinLastFour: "3333", bankTimeDepositConfirmed: true };
      for (const invalid of [undefined, { ...cdPenalty, recipientTinLastFour: "0000" },
        { ...cdPenalty, bankTimeDepositConfirmed: false }]) {
        expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, cdPenalty: invalid })).toThrow(/Box 2/);
      }
      state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, cdPenalty });
      const restored = parseGuidedFlowState(JSON.stringify(state));
      assert.ok(restored);
      const prepared = prepareGuidedFederalBankInterestReturn(restored);
      assert.ok(prepared);
      expect(() => calculateOrdinaryW2WithBankInterest(prepared.sources,
        { ...prepared.workpaper, cdPenalty: undefined }, "2026-12-02")).toThrow(/Box 2/);
      const workspace = createWorkspaceRecord("cd-penalty");
      workspace.returnSummary.targetTaxYear = year;
      const args = { state: restored, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-02",
        template: await readFile(`forms/blank/${year}/f1040.pdf`),
        scheduleBTemplate: needsB ? await readFile(`forms/blank/${year}/f1040sb.pdf`) : undefined };
      await expect(prepareSavedBankInterestPaperPacket(args)).rejects.toThrow(/Schedule 1/);
      const packet = await prepareSavedBankInterestPaperPacket({ ...args,
        schedule1Template: await readFile(`forms/blank/${year}/f1040s1.pdf`) });
      assert.ok(packet.schedule1);
      const [front, back] = await printedRows(packet.form1040, [1, 2]);
      const [identification, adjustments] = await printedRows(packet.schedule1, [1, 2]);
      expect(identification.some(item => item.str === prepared.paper.ssn)).toBe(true);
      for (const line of ["18", "26"]) {
        const marker = adjustments.find(item => item.str.trim() === line && item.transform[4] >= 480 && item.transform[4] < 500);
        assert.ok(marker);
        expect(cell(adjustments, 500, marker.transform[5] - 3)).toBe(deduction);
      }
      expect(cell(front, 504, 210)).toBe("1500");
      expect(cell(front, 504, 54)).toBe("36500");
      expect(cell(front, 504, 42)).toBe(deduction);
      expect(Boolean(packet.scheduleB)).toBe(needsB);
      if (needsB) {
        expect(cell(front, 504, 30)).toBe("34979");
        expect(cell(back, 504, year === 2025 ? 636 : 624)).toBe(year === 2025 ? "19229" : "18879");
        expect(cell(back, 504, year === 2025 ? 624 : 612)).toBe(year === 2025 ? "2069" : "2017");
        expect(cell(back, 504, year === 2025 ? 228 : 198)).toBe(year === 2025 ? "69" : "17");
      }
      const original = restored.sectionData["income-investments"]?.interestEntries[0];
      assert.ok(original);
      original.earlyWithdrawalPenalty = "0";
      expect(prepareGuidedFederalBankInterestReturn(restored)).toBeNull();
    }
  });
});

it("reopens the employee's plan statement and savings interest as one return", async () => {
  for (const year of [2025, 2026] as const) {
    const { state, draft } = interestCase(year, "250.00");
    const w2 = state.sectionData["income-w2"]?.entries[0];
    assert.ok(w2);
    Object.assign(w2, { wages: "55000", federalWithheld: "4400", box12CodeD: "3000",
      socialSecurityWages: "58000", socialSecurityWithheld: "3596", medicareWages: "58000", medicareWithheld: "841" });
    const plan = { plan: "traditional-non-simple-401k" as const, planSourceReference: "Annual employer plan record",
      totalElectiveDeferrals: "3000", onlyPlanConfirmed: true, noExcessOrCorrectiveDistributionsConfirmed: true };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: plan });
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const inputs = prepareGuidedFederalBankInterestReturn(reopened);
    assert.ok(inputs);
    expect(prepareGuidedFederalOrdinaryPaperReturn(reopened)).toBeNull();
    const result = calculateOrdinaryW2WithBankInterest(inputs.sources, inputs.workpaper, "2026-12-03");
    expect(result.lines).toMatchObject({ "1a": "55000", "2b": "250", "11b": "55250", "16": year === 2025 ? "4505" : "4453", "25a": "4400", "37": year === 2025 ? "105" : "53" });
    const workspace = createWorkspaceRecord("employee-with-bank-interest");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedBankInterestPaperPacket({ state: reopened, workspace, cacheWorkspaceId: null,
      observedThrough: "2026-12-03", template: await readFile(`forms/blank/${year}/f1040.pdf`) });
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect([cell(front, 504, 330), cell(front, 504, 210), cell(front, 504, 30)]).toEqual(["55000", "250", "55250"]);
    const previousYear = year === 2025;
    expect([cell(back, 504, previousYear ? 636 : 624), cell(back, 504, previousYear ? 624 : 612),
      cell(back, 504, previousYear ? 312 : 270), cell(back, 504, previousYear ? 228 : 198)])
      .toEqual(previousYear ? ["39500", "4505", "4400", "105"] : ["39150", "4453", "4400", "53"]);
    expect(() => calculateOrdinaryW2WithBankInterest(inputs.sources, { ...inputs.workpaper, traditional401k: undefined }, "2026-12-03")).toThrow();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: { ...plan, planSourceReference: draft.bankStatementReference } })).toThrow();
    Object.assign(w2, { wages: "35000", federalWithheld: "2000", socialSecurityWages: "38000", socialSecurityWithheld: "2356",
      medicareWages: "38000", medicareWithheld: "551" });
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, traditional401k: plan })).toThrow(/retirement savings|Form 8880/i);
    const bank = state.sectionData["income-investments"]?.interestEntries[0];
    assert.ok(bank);
    const thresholdInterest = year === 2025 ? "4500" : "5250";
    state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: {
      [year]: { hasForeignAccounts: false, hasForeignTrust: false },
    } };
    const scheduled = { ...draft, traditional401k: plan };
    bank.interestIncome = thresholdInterest + ".49";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, scheduled)).toThrow(/Form 8880/);
    bank.interestIncome = thresholdInterest + ".50";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, scheduled)).not.toThrow();
  }
});

describe.each([2025, 2026] as const)("Two domestic banks in %i", year => {
  it.each([
    ["800.49", "699.49", "1500", false],
    ["800.49", "699.52", "1500", true],
    ["800.49", "700.49", "1501", true],
  ] as const)("reopens both domestic bank statements and prints their combined interest (%s + %s)", async (first, second, total, scheduleRequired) => {
    const { state, record, draft } = interestCase(year, first);
    record.accountReference = "Savings 2187";
    const investments = state.sectionData["income-investments"];
    assert.ok(investments);
    investments.interestEntries.push({ ...record, payer: "Second Bank",
      payerTin: "98-7654321", accountReference: "Checking 1234", interestIncome: second });
    state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: {
      [year]: { hasForeignAccounts: false, hasForeignTrust: false },
    } };
    const checked = { ...draft, secondBankStatementReference: "Annual Second Bank interest", twoBankStatementsConfirmed: true };
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, checked);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("two-banks");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedBankInterestPaperPacket({ state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`),
      scheduleBTemplate: await readFile(`forms/blank/${year}/f1040sb.pdf`), observedThrough: "2026-12-03" });
    const [form] = await printedRows(packet.form1040, [1]);
    expect(cell(form, 504, 210)).toBe(total);
    expect(Boolean(packet.scheduleB)).toBe(scheduleRequired);
    if (packet.scheduleB) {
      const [rows] = await printedRows(packet.scheduleB,[1]);
      const printed = (left: number, right: number, bottom: number) => rows.filter(({transform: [,,,, x, y]}) =>
        x >= left && x < right && y >= bottom && y < bottom + 12).map(row => row.str).join("").trim();
      expect(printed(129, 461, 636)).toBe(record.payer);
      expect(printed(489, 576, 636)).toBe("800");
      expect(printed(129, 461, 624)).toBe("Second Bank");
      expect(printed(489, 576, 624)).toBe("700");
      expect(printed(489, 576, 468)).toBe(total);
      expect(printed(489, 576, 432)).toBe(total);
    }
    const saved = reopened.sectionData["income-investments"];
    assert.ok(saved);
    const entries = saved.interestEntries;
    entries[1].payerTin = "9-87654321";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(reopened, checked)).toThrow(/bank|payer/i);
    entries[1].payerTin = "987654321";
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(reopened, checked)).not.toThrow();
    entries[1].payerTin = "98-7654321";
    entries[1].interestIncome = "999";
    expect(prepareGuidedFederalBankInterestReturn(reopened)).toBeNull();
    entries[1].payerTin = record.payerTin;
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(reopened, checked)).toThrow();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...checked, secondBankStatementReference: draft.bankStatementReference })).toThrow();
  });
});

describe.each([2025, 2026] as const)("Two accounts at one bank in %i", year => {
  it("reports two separately identified accounts under one Schedule B payer", async () => {
    const {state, record, draft} = interestCase(year, "800.49");
    const investments = state.sectionData["income-investments"];
    assert.ok(investments);
    record.accountReference = "Savings ending 2187";
    const checking = {...record, payerTin: record.payerTin.replace("-", ""),
      accountReference: "Checking ending 1234", interestIncome: "700.49"};
    investments.interestEntries.push(checking);
    state.sectionData.review = {...state.sectionData.review, scheduleBPartThreeByYear: {
      [year]: {hasForeignAccounts: false, hasForeignTrust: false},
    }};
    const checked = {...draft, secondBankStatementReference: "Bank checking year-end 1099-INT", twoBankStatementsConfirmed: true};
    for (const ambiguous of ["Checking ending 2187", "Checking"]) {
      checking.accountReference = ambiguous;
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, checked)).toThrow();
    }
    checking.accountReference = "Checking ending 1234";
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, checked);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const confirmed = prepareGuidedFederalBankInterestReturn(reopened);
    assert.ok(confirmed?.sources.secondBankInterest);
    const {renderOrdinaryBankInterestScheduleB} = await import("@/pdf/ordinary-bank-interest-schedule-b");
    const blank = await readFile(`forms/blank/${year}/f1040sb.pdf`);
    const raw = confirmed.sources;
    for (const override of [
      {secondBankInterest: {...raw.secondBankInterest, taxYear: year === 2025 ? 2026 : 2025}},
      {bankInterest: {...raw.bankInterest, accountHolder: "spouse"}},
      {bankInterest: {...raw.bankInterest, interestIncome: "799.49", usSavingsBondInterest: "1"}},
    ]) {
      await expect(renderOrdinaryBankInterestScheduleB({...raw, ...override}, "Example Employee", "111223333", "1501", blank))
        .rejects.toThrow();
    }
    const workspace = createWorkspaceRecord("one-bank-two-accounts");
    workspace.returnSummary.targetTaxYear = year;
    const packet = await prepareSavedBankInterestPaperPacket({state: reopened, workspace, cacheWorkspaceId: null,
      template: await readFile(`forms/blank/${year}/f1040.pdf`), scheduleBTemplate: await readFile(`forms/blank/${year}/f1040sb.pdf`),
      observedThrough: "2026-12-03"});
    assert.ok(packet.scheduleB);
    const [schedule] = await printedRows(packet.scheduleB, [1]);
    const [income] = await printedRows(packet.form1040, [1]);
    expect(schedule.filter(item => item.str === record.payer)).toHaveLength(1);
    for (const baseline of [636, 468, 432]) {
      expect(schedule.filter(({str,transform}) => str === "1501" && transform[4] >= 489 &&
        transform[5] >= baseline && transform[5] < baseline + 12)).toHaveLength(1);
    }
    expect(cell(income, 504, 210)).toBe("1501");
    const saved = reopened.sectionData["income-investments"];
    assert.ok(saved);
    saved.interestEntries[1].accountReference = "Checking ending 4567";
    expect(prepareGuidedFederalBankInterestReturn(reopened)).toBeNull();
  });
});

it("requires actual printed account endings even on previously confirmed same-bank returns", async () => {
  const { state, record, draft } = interestCase(2025, "800.49");
  const investments = state.sectionData["income-investments"];
  assert.ok(investments);
  record.accountReference = "Account ending 2187, statement reference 1101";
  const second = { ...record, accountReference: "Account ending 2187, statement reference 1102", interestIncome: "700.49" };
  investments.interestEntries.push(second);
  state.sectionData.review = { ...state.sectionData.review, scheduleBPartThreeByYear: {
    2025: { hasForeignAccounts: false, hasForeignTrust: false },
  } };
  const checked = { ...draft, secondBankStatementReference: "Second statement 1102", twoBankStatementsConfirmed: true };
  // This synthetic return was confirmed by aa85fa11a using statement numbers as account endings.
  state.federalOrdinaryPaperDraft = { ...checked, confirmation: "4b41ac79155544f2a39740d04947bb9f851b5480240af90442f09188a7b618a8" };
  const reopened = parseGuidedFlowState(JSON.stringify(state));
  assert.ok(reopened);
  expect(prepareGuidedFederalBankInterestReturn(reopened)).toBeNull();
  expect(reopened.sectionData["income-investments"]?.interestEntries[1].accountReference).toBe(second.accountReference);

  for (const [firstReference, otherReference] of [
    ["Account ending 2187, statement reference 1101", "Account ending 2187, statement reference 1102"],
    ["Statement year 2024", "Statement year 2025"], ["12", "1234"],
    ["Savings ending 2187", "Checking 002187"],
  ]) {
    record.accountReference = firstReference;
    second.accountReference = otherReference;
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, checked)).toThrow(/account/i);
  }
  for (const [firstReference, otherReference] of [
    ["Savings ending 2187", "Checking 1234"], ["002187", "1234"], ["0010", "0002"],
    ["Savings account ending in 2187", "****1234"],
  ]) {
    record.accountReference = firstReference;
    second.accountReference = otherReference;
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, checked);
    const corrected = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(corrected);
    expect(prepareGuidedFederalBankInterestReturn(corrected)).toBeTruthy();
  }
  second.payer = "Different Bank";
  second.payerTin = "98-7654321";
  record.accountReference = "Original savings statement";
  second.accountReference = "Original checking statement";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, checked)).not.toThrow();
});
