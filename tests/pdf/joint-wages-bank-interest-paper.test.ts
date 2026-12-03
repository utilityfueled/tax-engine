import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { prepareJointWagesWithInterestPaperPacket } from "@/pdf/ordinary-w2-paper-1040";
import { prepareSavedJointWagePacket } from "@/lib/saved-joint-wage-paper";
import { confirmJointWagePaperDraft } from "@/lib/guided-joint-wage-paper";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { jointBankInterestInterview, ordinaryJointBankInterest } from "../fixtures/ordinary-joint-bank-interest";
import { printed1040Amount, printedRows } from "./printed-page-text";

it("prints both spouses and the primary SSN on the annual savings schedule", async () => {
  for (const year of [2025, 2026] as const) {
    const input = ordinaryJointBankInterest(year);
    const template = await readFile(`forms/blank/${year}/f1040.pdf`);
    const scheduleBTemplate = await readFile(`forms/blank/${year}/f1040sb.pdf`);
    const args = { ...input, template, copyBs: [undefined, undefined], observedThrough: "2026-12-02" };
    await expect(prepareJointWagesWithInterestPaperPacket(args)).rejects.toThrow(/Schedule B/);
    const packet = await prepareJointWagesWithInterestPaperPacket({ ...args, scheduleBTemplate });
    expect(packet.employeeCopyBs).toEqual([undefined, undefined]);
    if (!packet.scheduleB) throw new Error("Expected Schedule B for interest over $1,500");
    const [schedule] = await printedRows(packet.scheduleB, [1]);
    const {primary, spouse} = input.sources.taxpayer;
    if (!spouse) throw new Error("Expected the joint filer");
    const names = `${primary.firstName} ${primary.lastName} & ${spouse.firstName} ${spouse.lastName}`;
    expect(schedule.some(item => item.str === names)).toBe(true);
    expect(schedule.some(item => item.str === primary.ssn.replaceAll("-", "") && item.transform[4] >= 468)).toBe(true);
    expect(schedule.some(item => item.str === input.sources.bankInterest.payer)).toBe(true);
    expect(schedule.filter(item => item.str === "1701")).toHaveLength(3);
    const [front, back] = await printedRows(packet.form1040, [1, 2]);
    expect(printed1040Amount(front, "2b")).toBe("1701");
    expect(printed1040Amount(front, "11a")).toBe("71701");
    expect(printed1040Amount(back, "25d")).toBe("4000");
    expect(printed1040Amount(back, "37")).toBe(year === 2025 ? "350" : "247");
  }
});

it("reopens the primary filer's $1,500 savings return with both separate W-2s", async () => {
  const { state, draft } = jointBankInterestInterview(2025, { owner: "primary", interest: "1500.00" });
  state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft);
  const restored = parseGuidedFlowState(JSON.stringify(state));
  if (!restored) throw new Error("Expected the saved married filing jointly interview");
  const workspace = createWorkspaceRecord("joint-bank-reopened");
  workspace.returnSummary.targetTaxYear = 2025;
  const packet = await prepareSavedJointWagePacket({ state: restored, workspace, cacheWorkspaceId: null,
    template: await readFile("forms/blank/2025/f1040.pdf"), observedThrough: "2026-12-02" });
  expect(packet.employeeCopyBs).toEqual([undefined, undefined]);
  expect("scheduleB" in packet && packet.scheduleB !== undefined).toBe(false);
  const [front] = await printedRows(packet.form1040, [1]);
  expect(printed1040Amount(front, "2b")).toBe("1500");
});

it("reopens one wage earner and either spouse's domestic savings interest", async () => {
  for (const year of [2025, 2026] as const) for (const earner of ["primary", "spouse"] as const) {
    for (const owner of ["primary", "spouse"] as const) {
      const { state, draft } = jointBankInterestInterview(year, { owner });
      const other = earner === "primary" ? "spouse" : "primary";
      state.sectionData["income-w2"]!.entries.splice(earner === "primary" ? 1 : 0, 1);
      const first = earner === "primary" ? draft : { ...draft, ...draft.secondW2 };
      const bank = { ...draft.jointWages, spouseWithoutWages: other,
        spouseWithoutWagesIncome: owner === other ? "savings-interest" : "none" } as const;
      const one = { ...first, secondW2: undefined, jointWages: bank };
      for (const change of [{ spouseWithoutWages: undefined }, { spouseWithoutWages: earner },
        { spouseWithoutWagesIncome: undefined }, { spouseWithoutWagesIncome: owner === other ? "none" as const : "savings-interest" as const },
        { noIncomeSpouse: other }]) {
        expect(() => confirmJointWagePaperDraft(state, { ...one, jointWages: { ...bank, ...change } })).toThrow();
      }
      state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, one);
      const reopened = parseGuidedFlowState(JSON.stringify(state));
      if (!reopened) throw new Error("Missing saved joint return");
      const workspace = createWorkspaceRecord("joint-one-w2-savings");
      workspace.returnSummary.targetTaxYear = year;
      const refund = year === 2026 ? "1547" : "1477";
      const packet = await prepareSavedJointWagePacket({ state: reopened, workspace, cacheWorkspaceId: null,
        observedThrough: "2026-12-03", template: await readFile(`forms/blank/${year}/f1040.pdf`),
        scheduleBTemplate: await readFile(`forms/blank/${year}/f1040sb.pdf`),
        refundElection: { taxYear: year, refundAmount: refund, routingNumber: "021000021", accountNumber: "01344987", accountType: "checking", confirmed: true } });
      expect(packet.employeeCopyBs).toEqual([undefined]);
      const [front, back] = await printedRows(packet.form1040, [1, 2]);
      for (const [line, value] of [["1a","35000"],["2b","1701"],["11a","36701"]]) expect(printed1040Amount(front,line)).toBe(value);
      for (const [line, value] of [["15",year===2025?"5201":"4501"],["16",year===2025?"523":"453"],["25d","2000"],["35a",refund]]) expect(printed1040Amount(back,line)).toBe(value);
      if (!("scheduleB" in packet) || !packet.scheduleB) throw new Error("Missing Schedule B");
      const [schedule] = await printedRows(packet.scheduleB, [1]);
      expect(schedule.filter(cell => cell.str==="1701")).toHaveLength(3);
      reopened.sectionData["income-investments"]!.interestEntries![0].accountHolder = owner === "primary" ? "spouse" : "primary";
      await expect(prepareSavedJointWagePacket({ state: reopened, workspace, cacheWorkspaceId: null,
        template: await readFile(`forms/blank/${year}/f1040.pdf`), observedThrough: "2026-12-03" })).rejects.toThrow();
    }
  }
}, 30000);
