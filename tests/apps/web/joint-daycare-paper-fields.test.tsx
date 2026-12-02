// @vitest-environment jsdom
// Spec: spec/federal/ordinary-joint-daycare-paper.yaml.
import React, { useState } from "react";
import { expect, it } from "vitest";
import { JointWagePaperFields } from "@/components/guided-interview/joint-wage-paper-fields";
import type { JointWageDraft } from "@/lib/guided-joint-wage-paper";
import { mountGuidedPanel } from "./guided-panel-dom";

it("requires fresh care answers and clears the conflicting child-only claim", async () => {
  const workQuestion = "Did this licensed center provide daytime care so both spouses could work or look for work, and did you enter each spouse’s actual W-2 earnings in Credits without using deemed income for student status or disability?";
  let latest: JointWageDraft = {spouseMiddleInitial: "", spouseOccupation: "Clerk", child: {ordinaryWagesAndChildCreditOnly: true}};
  function Harness() {
    const [data, setData] = useState(latest);
    return <JointWagePaperFields year={2026} value={data} childrenNames={["Avery"]} onChange={next => { latest = next; setData(next); }} />;
  }
  const panel = await mountGuidedPanel(<Harness />);
  try {
    await panel.click("Add daycare payment records");
    expect(latest.child?.ordinaryWagesAndChildCreditOnly).toBeUndefined();
    expect(panel.container.textContent).not.toContain("These W-2s are all our income");
    expect(panel.container.textContent).not.toContain("FSA reimbursement");
    expect(panel.control(workQuestion).value).toBe("");
    await panel.change(workQuestion, "true");
    expect(latest.daycare?.eligibleCenterAndWorkConfirmed).toBe(true);
    await panel.click("Remove daycare payment records");
    expect(latest.daycare).toBeUndefined();
    expect(latest.child?.ordinaryWagesAndChildCreditOnly).toBeUndefined();
    expect(panel.container.textContent).toContain("These W-2s are all our income");
  } finally { await panel.dispose(); }
});
