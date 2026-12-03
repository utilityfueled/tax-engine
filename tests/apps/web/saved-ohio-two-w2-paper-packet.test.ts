/** Spec: spec/state/oh-w2-paper-extensions.yaml#saved-two-employers. Expected amounts hand-derived before the run. */
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { ohioPrivateTwoW2Guided } from "../../fixtures/oh-private-two-w2-guided";
import { prepareSavedTwoEmployerPaperPacket } from "@/lib/saved-two-employer-paper-packet";
import { printed1040Amount, printedRows } from "../../pdf/printed-page-text";

const paper = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000621",
    ohioEmployerID: "07100421", wages: "20000", federalWithheld: "1200", stateWages: "20000", stateWithheld: "350",
    street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "6145550174", confirmed: true,
    additionalCopies: [{ employerEin: "90-7000622", ohioEmployerID: "07100422", wages: "15000", federalWithheld: "800", stateWages: "15000", stateWithheld: "250" }] };

it("prints the identified Ohio return for two employers from a saved, reopened interview", async () => {
  // Box 1 20,000 + 15,000 = 35,000; exemption 2,400; taxable 32,600; tax 342 + 2.75% x 6,550 = 522.13 -> 522;
  // Ohio withholding 350 + 250 = 600; refund 78. Schedule of Withholding part B rows 1 and 2.
  const reopened = required(parseGuidedFlowState(JSON.stringify(ohioPrivateTwoW2Guided())));
  const workspace = createWorkspaceRecord("ohio-two-employers");
  workspace.returnSummary.targetTaxYear = 2025;
  const args = { state: reopened, workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), paper };
  const result = await prepareSavedOhioW2PaperPacket(args);
  expect([result.refund, result.amountDue, result.pageCount]).toEqual(["78", "0", 4]);
  const [, back, withholding] = await printedRows(result.packet, [1, 2, 3]);
  const text = (rows: typeof back) => rows.map(item => item.str.trim()).filter(Boolean);
  expect(text(back)).toEqual(expect.arrayContaining(["522", "600", "78"]));
  expect(text(withholding)).toEqual(expect.arrayContaining(["907000621", "907000622", "07100421", "07100422", "20000", "15000", "350", "250", "600"]));
  // Without the second Copy 2 the packet holds; the interview itself keeps no address or telephone.
  await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...paper, additionalCopies: [] } })).rejects.toThrow();
  expect(JSON.stringify(reopened)).not.toContain("6145550174");
});


it("reconciles both Ohio employers and bank interest to the filed federal AGI", async () => {
  const workspace = createWorkspaceRecord("oh-wages-bank");
  workspace.returnSummary.targetTaxYear = 2025;
  const template = await readFile("forms/blank/2025/oh-it1040-bundle.pdf");
  const state = ohioPrivateTwoW2Guided({ interest: "1500.01", observedThrough: "2026-12-03" });
  const reopened = required(parseGuidedFlowState(JSON.stringify(state)));
  for (const current of [state, reopened]) {
    const args = { state: current, workspace, cacheWorkspaceId: null, observedThrough: "2026-12-03", paper, template };
    const ohio = await prepareSavedOhioW2PaperPacket(args);
    expect([ohio.refund, ohio.amountDue, ohio.pageCount]).toEqual(["37", "0", 4]);
    const [front, back, withholding] = await printedRows(ohio.packet, [1, 2, 3]);
    const text = (rows: typeof front) => rows.map(i => i.str.trim()).filter(Boolean);
    expect(text(front)).toEqual(expect.arrayContaining(["36500", "34100", "2503"]));
    expect(text(back)).toEqual(expect.arrayContaining(["563", "600", "37"]));
    expect(text(withholding)).toEqual(expect.arrayContaining(["907000621", "907000622", "07100421", "07100422", "350", "250", "600"]));
    const federal = await prepareSavedTwoEmployerPaperPacket({ ...args, template: await readFile("forms/blank/2025/f1040.pdf"), scheduleBTemplate: await readFile("forms/blank/2025/f1040sb.pdf") });
    const [first, second] = await printedRows(federal.form1040, [1, 2]);
    expect(printed1040Amount(first,"1a")).toBe("35000");
    expect(printed1040Amount(first,"2b")).toBe("1500");
    expect(printed1040Amount(first,"11a")).toBe("36500");
    expect(printed1040Amount(second,"16")).toBe("2255");
    expect(printed1040Amount(second,"37")).toBe("255");
    const [schedule] = await printedRows(required(federal.scheduleB),[1]);
    expect(text(schedule)).toContain("Actual bank");
    await expect(prepareSavedOhioW2PaperPacket({ ...args, paper: { ...paper, additionalCopies: [] } })).rejects.toThrow();
  }
  const bank = required(reopened.sectionData["income-investments"]?.interestEntries[0]);
  bank.interestIncome = "1750.01";
  await expect(prepareSavedOhioW2PaperPacket({ state: reopened, workspace, cacheWorkspaceId:null, template, paper, observedThrough:"2026-12-03" })).rejects.toThrow();
});
