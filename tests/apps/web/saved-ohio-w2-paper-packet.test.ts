/** Spec: spec/state/oh-ordinary-w2-private-paper.yaml. Fictional 2025 Copy 2. */
import { readFile } from "node:fs/promises";
import { ohioPrivateW2Guided } from "../../fixtures/oh-private-w2-guided";
import { expect, it } from "vitest";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOhioW2PaperPacket } from "@/lib/saved-ohio-w2-paper-packet";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { required } from "../../fixtures/guided-oh-resident-credit-complete";
import { printedRows } from "../../pdf/printed-page-text";

it("prints the Ohio refund from a reopened interview with separate physical Copy 2", async () => {
  const state = ohioPrivateW2Guided();
  const reopened = required(parseGuidedFlowState(JSON.stringify(state)));
  const workspace = createWorkspaceRecord("ohio-reopened");
  workspace.returnSummary.targetTaxYear = 2025;
  const args = { state: reopened, workspace, cacheWorkspaceId: null, template: await readFile("forms/blank/2025/oh-it1040-bundle.pdf"),
    paper: { firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111-22-3333", employerEin: "90-7000612",
      ohioEmployerID: "071004129", wages: "35000.00", federalWithheld: "2000.00", stateWages: "35000.00", stateWithheld: "600.00",
      street: "PO Box 761", apartment: "", city: "Columbus", state: "OH", zip: "43216", telephone: "6145550174", confirmed: true } };
  const result = await prepareSavedOhioW2PaperPacket(args);
  expect(result.refund).toBe("78");
  const pages = await printedRows(result.packet, [1, 2, 3, 4]);
  for (const page of pages) expect(page.map(item => item.str).join("").replaceAll(/\s/gu, "")).toContain("111223333");
  expect(pages[0].map(item => item.str).join("")).toContain("JORDAN");
  expect(JSON.stringify(reopened)).not.toContain("PO Box 761");
  expect(JSON.stringify(reopened)).not.toContain("6145550174");
  delete reopened.sectionData["state-return"]?.ohioReturnHeaderSources;
  await expect(prepareSavedOhioW2PaperPacket(args)).rejects.toThrow(/Ohio|source/iu);
});
