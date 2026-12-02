/** Spec: spec/federal/ordinary-joint-daycare-paper.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmJointWagePaperDraft } from "@/lib/guided-joint-wage-paper";
import { prepareSavedJointWagePacket } from "@/lib/saved-joint-wage-paper";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { jointDaycareInterview } from "../fixtures/ordinary-joint-daycare";
import { printed1040Amount, printedRows, type PrintedItem } from "./printed-page-text";

function amountInCareCell(page: PrintedItem[], bottom: number) {
  return page.filter(({ str, transform: [,,,, x, y] }) =>
    /^\d+$/.test(str) && x >= 482 && x < 576 && y >= bottom && y < bottom + 12).map(item => item.str);
}

for (const year of [2025, 2026] as const) {
  it(`prints both working parents' separate earnings and their daycare credit after reopening ${year}`, async () => {
    const { state, draft } = jointDaycareInterview(year);
    state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, draft);
    const reopened = parseGuidedFlowState(JSON.stringify(state));
    assert.ok(reopened);
    const workspace = createWorkspaceRecord("joint-daycare");
    workspace.returnSummary.targetTaxYear = year;
    const blank = (form: string) => readFile(`forms/blank/${year}/${form}.pdf`);
    const final = year === 2025;
    const [template, schedule8812Template, form2441Template, schedule3Template] = await Promise.all([
      blank("f1040"), blank("f1040s8"), blank(final ? "f2441" : "f2441-draft"), blank("f1040s3"),
    ]);
    const args = { state: reopened, workspace, cacheWorkspaceId: null, template, schedule8812Template, observedThrough: "2026-12-02" };
    await expect(prepareSavedJointWagePacket(args)).rejects.toThrow(/2441/);
    const packet = await prepareSavedJointWagePacket({ ...args, form2441Template, schedule3Template });
    assert.ok("form2441" in packet && packet.form2441 && "schedule3" in packet && packet.schedule3);
    assert.ok("schedule8812" in packet && packet.schedule8812);
    expect(packet.employeeCopyBs).toEqual([undefined, undefined]);
    const [[care], [schedule3], [schedule8812], [front, back]] = await Promise.all([
      printedRows(packet.form2441, [final ? 1 : 2]), printedRows(packet.schedule3, [1]),
      printedRows(packet.schedule8812, [1]), printedRows(packet.form1040, [1, 2]),
    ]);
    for (const [label, attachment] of [["2441", care], ["Schedule 3", schedule3], ["8812", schedule8812]] as const) {
      expect(attachment.map(item => item.str).filter(value => value.includes("Jordan")), label)
        .toEqual(["Jordan A Example & Casey J River"]);
      expect(attachment.some(item => item.str === "111223333"), label).toBe(true);
    }
    const credit = final ? "400" : "700";
    const bottoms = final ? [294, 282, 258, 246, 36] : [228, 216, 192, 180, 48];
    expect(bottoms.map(y => amountInCareCell(care, y))).toEqual([["3000"], ["78000"], ["2000"], ["2000"], [credit]]);
    expect(schedule3.filter(item => item.str === credit)).toHaveLength(2);
    expect(printed1040Amount(front, "1a")).toBe("80000");
    expect(printed1040Amount(back, "19")).toBe("2200");
    expect(printed1040Amount(back, "20")).toBe(credit);
    expect(printed1040Amount(back, final ? "24" : "24c")).toBe(final ? "2746" : "2343");
    expect(printed1040Amount(back, "25d")).toBe("2200");
    expect(printed1040Amount(back, "37")).toBe(final ? "546" : "143");
  });
}
