/** Spec: spec/state/oh-w2-paper-extensions.yaml#saved-two-employers. Expected amounts hand-derived before the run. */
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { ohioPrivateTwoW2Guided } from "../../fixtures/oh-private-two-w2-guided";
import { printedRows } from "../../pdf/printed-page-text";

it("prints the identified Ohio return for two employers from a saved, reopened interview", async () => {
  // Box 1 20,000 + 15,000 = 35,000; exemption 2,400; taxable 32,600; tax 342 + 2.75% x 6,550 = 522.13 -> 522;
  // Ohio withholding 350 + 250 = 600; refund 78. Schedule of Withholding part B rows 1 and 2.
  const reopened = required(parseGuidedFlowState(JSON.stringify(ohioPrivateTwoW2Guided())));
  const workspace = createWorkspaceRecord("ohio-two-employers");
  workspace.returnSummary.targetTaxYear = 2025;
  const paper = { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000621",
    ohioEmployerID: "07100421", wages: "20000", federalWithheld: "1200", stateWages: "20000", stateWithheld: "350",
    street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "6145550174", confirmed: true,
    additionalCopies: [{ employerEin: "90-7000622", ohioEmployerID: "07100422", wages: "15000", federalWithheld: "800", stateWages: "15000", stateWithheld: "250" }] };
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
