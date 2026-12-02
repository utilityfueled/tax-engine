// @vitest-environment jsdom
/** Spec: spec/federal/ordinary-w2-homeowner.yaml */
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { OrdinaryHomeownerFields } from "@/components/guided-interview/ordinary-homeowner-fields";
import type { GuidedHomeownerEvidence } from "@/lib/guided-homeowner-paper";

it.each([2025, 2026] as const)("asks for the filer's ownership, funding and actual %i W-2 box", async year => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  let saved: GuidedHomeownerEvidence = { eligiblePropertyTaxConfirmed: true };
  function Interview() {
    const [proof, setProof] = useState(saved);
    return <OrdinaryHomeownerFields year={year} value={proof} onChange={next => { saved = next; setProof(next); }} />;
  }
  try {
    await act(async () => root.render(<Interview />));
    const questions = [...container.querySelectorAll("label")];
    for (const [pattern, key] of [
      [/sole owner.*tax was assessed solely to me/i, "soleOwnerAndAssessmentConfirmed"],
      [/paid the entire amount.*own funds/i, "paidFromOwnFundsConfirmed"],
      [new RegExp("Box " + (year === 2025 ? "14" : "14a") + " on my W-2"), "allPayrollWithholdingReconciled"],
    ] as const) {
      const answer = questions.find(q => pattern.test(q.textContent ?? ""))?.querySelector("select");
      expect(answer?.value).toBe("");
      await act(async () => { answer!.value = "true"; answer!.dispatchEvent(new Event("change", { bubbles: true })); });
      expect(saved[key]).toBe(true);
    }
  } finally {
    await act(async () => root.unmount());
  }
});
