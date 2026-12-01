// @vitest-environment jsdom
// Spec: spec/federal/guided-education-credit-recapture-2026.yaml.
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { SectionCredits } from "@/components/guided-interview/section-credits";
import { getGuidedFlowStorageKey, loadGuidedFlowState, saveGuidedFlowState, updateSectionData, type GuidedFlowState } from "@/lib/guided-interview-flow";
import { startCompleteInterview } from "../../guided-interview/complete-facts";

it("opens the Credits worksheet and reopens its actual source entries", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const target = "fictional-education-recapture-draft";
  const base = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: "OH" });
  let latest = base;
  function Harness({ initial }: { initial: GuidedFlowState }) {
    const [state, setState] = useState(initial);
    return <SectionCredits data={state.sectionData.credits} filingStatus={state.segmentation.filingStatus} taxYear={state.taxYear}
      hasDependents={false} onDataChange={data => { latest = updateSectionData(state, "credits", data); setState(latest); }} />;
  }
  const control = (label: string) => {
    const field = [...container.querySelectorAll("label")].find(row => row.querySelector(".guided-field-label")?.textContent === label)
      ?.querySelector<HTMLInputElement | HTMLSelectElement>("input,select");
    if (!field) throw new Error(`Missing ${label}`);
    return field;
  };
  const button = (label: string) => [...container.querySelectorAll("button")].find(row => row.textContent === label);
  async function click(label: string) {
    const targetButton = button(label);
    if (!targetButton) throw new Error(`Missing ${label}`);
    await act(async () => targetButton.click());
  }
  async function change(label: string, value: string) {
    const field = control(label);
    const isSelect = field instanceof HTMLSelectElement;
    const setter = Object.getOwnPropertyDescriptor(isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")?.set;
    if (!setter) throw new Error("Missing value setter");
    await act(async () => {
      setter.call(field, value);
      field.dispatchEvent(new Event(isSelect ? "change" : "input", { bubbles: true }));
    });
  }
  const opener = "Add prior education credit refund";
  const line32 = "2025 Form 1040 line 32";
  const paidOn = "2025 tuition payment date";
  const receivedOn = "2026 refund posting date";
  const matched = "Confirmed this was the sole actual refund from the institution for the original payment";
  try {
    await act(async () => root.render(<Harness key="2025" initial={base} />));
    expect(button(opener)).toBeUndefined();
    await act(async () => root.render(<Harness key="2026" initial={{ ...base, taxYear: 2026 }} />));
    await click(opener);
    expect(control(line32).value).toBe("");
    expect(control(matched).value).toBe("");
    await change(line32, "0");
    await change(paidOn, "2025-11-30");
    await change(receivedOn, "2026-05-01");
    await change(matched, "true");
    expect(saveGuidedFlowState(localStorage, target, latest)).toBe(true);
    const reopened = loadGuidedFlowState(localStorage, target);
    if (!reopened) throw new Error("Synthetic draft did not reopen");
    await act(async () => root.render(<Harness key="reopened" initial={reopened} />));
    expect(control(line32).value).toBe("0");
    expect(control(paidOn).value).toBe("2025-11-30");
    expect(control(receivedOn).value).toBe("2026-05-01");
    expect(control(matched).value).toBe("true");
    await change(paidOn, "2025-12-01");
    expect(control(matched).value).toBe("");
    expect(control(receivedOn).value).toBe("2026-05-01");
    const inactive = { ...latest, taxYear: 2025 };
    await act(async () => root.render(<Harness key="stale" initial={inactive} />));
    await click("Remove prior education credit refund");
    expect(latest.sectionData.credits?.educationRecapture).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    localStorage.removeItem(getGuidedFlowStorageKey(target));
    container.remove();
  }
});
