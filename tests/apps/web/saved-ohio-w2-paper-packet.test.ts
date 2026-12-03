/** Spec: spec/state/oh-ordinary-w2-private-paper.yaml. Fictional 2025 Copy 2. */
import { readFile } from "node:fs/promises";
import { ohioPrivateW2Guided } from "../../fixtures/oh-private-w2-guided";
import { expect, it } from "vitest";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { printedRows } from "../../pdf/printed-page-text";

const copy2 = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000612",
  ohioEmployerID: "071004129", wages: "35000.00", federalWithheld: "2000.00", stateWages: "35000.00", stateWithheld: "600.00",
  street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "6145550174", confirmed: true };

it("prints the Ohio refund from a reopened interview with separate physical Copy 2", async () => {
  const state = ohioPrivateW2Guided();
  const reopened = required(parseGuidedFlowState(JSON.stringify(state)));
  const workspace = createWorkspaceRecord("ohio-reopened");
  workspace.returnSummary.targetTaxYear = 2025;
  const args = { state: reopened, workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"),
    paper: copy2 };
  await expect(prepareSavedOhioW2PaperPacket({ ...args, observedThrough: "2026-12-02" })).rejects.toThrow(/filing date/i);
  const result = await prepareSavedOhioW2PaperPacket(args);
  expect(result.refund).toBe("78");
  const pages = await printedRows(result.packet, [1, 2, 3, 4]);
  for (const page of pages) expect(page.map(item => item.str).join("").replaceAll(/\s/gu, "")).toContain("111223333");
  expect(pages[0].map(item => item.str).join("")).toContain("JORDAN");
  expect(JSON.stringify(reopened)).not.toContain("PO Box 761");
  expect(JSON.stringify(reopened)).not.toContain("6145550174");
  for (const withholding of ["521", "522", "523"]) {
    const reopenedResident = required(parseGuidedFlowState(JSON.stringify(ohioPrivateW2Guided(undefined, withholding))));
    const settled = await prepareSavedOhioW2PaperPacket({ ...args, state: reopenedResident,
      paper: { ...args.paper, stateWithheld: withholding } });
    expect([settled.amountDue, settled.refund, settled.pageCount]).toEqual(["0", "0", 4]);
  }
  const december = "2026-12-02";
  const late = required(parseGuidedFlowState(JSON.stringify(ohioPrivateW2Guided({ asOfDate: december, expectedDate: december }))));
  const latePacket = await prepareSavedOhioW2PaperPacket({ ...args, state: late, observedThrough: december });
  expect(latePacket.refund).toBe("78");
  expect((await printedRows(latePacket.packet, [2]))[0].some(item => item.str === "78")).toBe(true);
  delete reopened.sectionData["state-return"]?.ohioReturnHeaderSources;
  await expect(prepareSavedOhioW2PaperPacket(args)).rejects.toThrow(/Ohio|source/iu);
});

it("uses the full federal AGI for an Ohio worker with qualified overtime", async () => {
  const state = required(parseGuidedFlowState(JSON.stringify(ohioPrivateW2Guided(undefined, "600", "1000"))));
  const workspace = createWorkspaceRecord("oh-overtime");
  workspace.returnSummary.targetTaxYear = 2025;
  const args = { state, workspace, observedThrough: "2026-04-01", cacheWorkspaceId: null,
    template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"),
    paper: copy2 };
  const packet = await prepareSavedOhioW2PaperPacket(args);
  expect([packet.pageCount, packet.refund]).toEqual([4, "78"]);
  const [first, second] = await printedRows(packet.packet, [1, 2]);
  expect(first.some(item => item.str.replaceAll(",", "") === "35000")).toBe(true);
  expect(second.some(item => item.str === "522")).toBe(true);
  expect(second.some(item => item.str === "78")).toBe(true);
  state.federalOrdinaryPaperDraft!.overtimePayroll!.qualifiedPremium = "1200";
  await expect(prepareSavedOhioW2PaperPacket(args)).rejects.toThrow(/confirm/i);
});

it("checks the preceding payroll records when an overtime worker claims a late Ohio refund", async () => {
  const day = "2026-12-03";
  const state = ohioPrivateW2Guided({ asOfDate: day, expectedDate: day }, "600", "1000");
  const workspace = createWorkspaceRecord("oh-late-overtime");
  workspace.returnSummary.targetTaxYear = 2025;
  const args = { state, workspace, observedThrough: day, cacheWorkspaceId: null,
    template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"), paper: copy2 };
  expect((await prepareSavedOhioW2PaperPacket(args)).refund).toBe("78");
  state.sectionData["additional-deductions"]!.schedule1A!.overtime![0]!.qualifiedPremium = "1000.01";
  await expect(prepareSavedOhioW2PaperPacket(args)).rejects.toThrow(/confirm/iu);
});
