// @vitest-environment jsdom
// Spec: spec/federal/ordinary-joint-student-aotc.yaml
import { useState } from "react";
import { expect, it } from "vitest";
import { FederalOrdinaryPaperSourceDetails } from "@/components/guided-interview/federal-ordinary-paper-source-details";
import { createWorkspaceRecord } from "@/lib/workspace-storage";
import { mountGuidedPanel } from "./guided-panel-dom";
import { twoWageCouple } from "./joint-student-aotc-fixture";

it("collects separate Box 5 facts only for an uploaded statement with unmatched aid", async () => {
  const { state, draft } = twoWageCouple(2026);
  const workspace = createWorkspaceRecord("joint-tuition-originals");
  workspace.documents = ["initial-tuition", "replacement-tuition"].map(id => ({ id, name: `${id}.pdf`, kind: "unknown",
    taxYear: 2026, uploadedAt: "2026-11-01T12:00:00.000Z", size: 1400, coverage: "needs-review",
    label: "Unclassified", notes: "Fictional tuition original", matchedFixtureId: null, seededFactIds: [] }));
  let latest: typeof state = { ...state, federalOrdinaryPaperDraft: { ...draft, tuitionCopyDocumentId: "initial-tuition", tuitionPrintedBox5: "500.00" } };
  function Interview() {
    const [current, setCurrent] = useState(latest);
    return <FederalOrdinaryPaperSourceDetails state={current} workspace={workspace} onStateChange={next => {
      latest = next;
      setCurrent(next);
    }} />;
  }

  const panel = await mountGuidedPanel(<Interview />);
  const gross = "Gross scholarships or grants printed on Form 1098-T Box 5";
  const allocated = "Tax-free grants or scholarships from Box 5 allocated to this tuition";
  const other = "Tax-free Box 5 aid used for other qualified expenses";
  const reference = "Reference for the grant terms and other paid expenses";
  const eligibility = "Did the grant terms and your paid receipts confirm that the remaining Box 5 aid was tax-free?";
  const taxable = "Did any Box 5 aid have to be reported as taxable income?";
  try {
    expect(panel.container.textContent).not.toContain(other);
    await panel.change(gross, "600.75");
    await panel.change(other, "100.75");
    await panel.change(reference, "Required-books receipt and award terms");
    await panel.change(eligibility, "true");
    await panel.change(taxable, "false");
    expect(latest.federalOrdinaryPaperDraft).toMatchObject({ tuitionPrintedBox5: "600.75", tuition: { scholarships: "500" },
      tuitionBox5Remainder: { amount: "100.75", sourceReference: "Required-books receipt and award terms", qualifyingUseConfirmed: true, taxableAid: false } });

    await panel.change(reference, "Updated paid receipts and award terms");
    expect(panel.control(other).value).toBe("100.75");
    expect(panel.control(eligibility).value).toBe("");
    expect(panel.control(taxable).value).toBe("");
    await panel.click("Confirm federal estimate details");
    expect(panel.container.querySelector('[role="alert"]')?.textContent).toMatch(/remaining Box 5/i);
    expect(latest.federalOrdinaryPaperDraft?.confirmation).toBeUndefined();
    await panel.change(eligibility, "true");
    await panel.change(taxable, "false");
    await panel.change(other, "100.74");
    expect(panel.control(reference).value).toBe("Updated paid receipts and award terms");
    expect(panel.control(eligibility).value).toBe("");
    expect(panel.control(taxable).value).toBe("");

    await panel.change(allocated, "501");
    expect(panel.control(other).value).toBe("");
    expect(latest.federalOrdinaryPaperDraft?.tuitionBox5Remainder).toBeUndefined();
    await panel.change(other, "99.75");
    await panel.change(gross, "600.76");
    expect(panel.control(other).value).toBe("");
    await panel.change(other, "99.76");
    await panel.change("Original Form 1098-T PDF", "replacement-tuition");
    expect(panel.container.textContent).not.toContain(other);
    expect(latest.federalOrdinaryPaperDraft?.tuitionBox5Remainder).toBeUndefined();
    expect(latest.federalOrdinaryPaperDraft?.tuitionPrintedBox5).toBeUndefined();
  } finally {
    await panel.dispose();
  }
});
