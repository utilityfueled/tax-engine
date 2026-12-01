// @vitest-environment jsdom
// Spec: spec/federal/guided-form-2441-surviving-spouse.yaml
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { SectionCredits } from "@/components/guided-interview/section-credits";
import {
  emptyCreditsData, loadGuidedFlowState, saveGuidedFlowState, startInterview, updateSectionData, validateSection,
  type GuidedFlowState,
} from "@/lib/guided-interview-flow";
import { completePersonalInfo } from "../../guided-interview/complete-facts";
import { completeCareSource } from "../../guided-interview/care-source-fixture";

const choiceLabel = "Do you choose to use your deceased spouse's earned income for the care credit?";
const amountLabel = "Spouse's earned income for Form 2441 line 5";

it("collects both Part II answers and reopens them in the Credits section", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 4, 30, 12));
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const scope = { storageKey: "guided-2441-surviving-spouse" };
  const personal = structuredClone(completePersonalInfo);
  personal.standardDeductionFacts = { ...personal.standardDeductionFacts, spouseDeceased: true, spouseDeathDate: "2026-05-30" };
  const draft = updateSectionData(startInterview({ filingStatus: "mfj", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: null }, 2026),
    "personal-info", personal);
  let latest = updateSectionData(draft, "credits", { ...emptyCreditsData, dependentCare: completeCareSource() });
  let session = 0;

  function Harness({ initial }: { initial: GuidedFlowState }) {
    const [state, setState] = useState(initial);
    return <SectionCredits data={state.sectionData.credits} personalData={state.sectionData["personal-info"]}
      filingStatus={state.segmentation.filingStatus} taxYear={state.taxYear} hasDependents
      onDataChange={credits => { latest = updateSectionData(state, "credits", credits); setState(latest); }} />;
  }

  const findLabel = (label: string) => [...container.querySelectorAll("label")].find(item =>
    item.querySelector(".guided-field-label")?.textContent === label);
  const chooser = () => findLabel(choiceLabel)?.querySelector("select");
  async function typeAmount(value: string) {
    const input = findLabel(amountLabel)?.querySelector("input");
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    if (!input || !setValue) throw new Error("The spouse worksheet field is missing from Credits");
    await act(async () => { setValue.call(input, value); input.dispatchEvent(new Event("input", { bubbles: true })); });
  }
  async function choose(value: string) {
    const input = chooser();
    if (!input) throw new Error("The Part II surviving spouse choice is missing from Credits");
    await act(async () => { input.value = value; input.dispatchEvent(new Event("change", { bubbles: true })); });
  }

  async function reopen() {
    expect(saveGuidedFlowState(window.localStorage, scope, latest)).toBe(true);
    const restored = loadGuidedFlowState(window.localStorage, scope);
    if (!restored) throw new Error("Expected the care draft to reopen");
    await act(async () => root.render(<Harness key={++session} initial={restored} />));
  }

  try {
    await reopen();
    expect(chooser()?.value).toBe("");
    await choose("false");
    expect(latest.sectionData.credits?.dependentCare).toMatchObject({ useDeceasedSpouseEarnedIncome: false,
      spouseEarnedIncome: "0", sourceFactsConfirmed: false });
    await reopen();
    expect(chooser()?.value).toBe("false");
    expect(findLabel(amountLabel)).toBeUndefined();
    await choose("true");
    await reopen();
    expect(chooser()?.value).toBe("true");
    expect(findLabel(amountLabel)?.querySelector("input")?.value).toBe("0");
    await choose("");
    await reopen();
    expect(chooser()?.value).toBe("");
    expect(latest.sectionData.credits?.dependentCare.useDeceasedSpouseEarnedIncome).toBeNull();

    await typeAmount("-");
    await choose("false");
    await reopen();
    expect(latest.sectionData.credits?.dependentCare.spouseEarnedIncome).toBe("-");
    expect(findLabel(amountLabel)).toBeUndefined();
    expect.soft(validateSection(latest, "credits").fieldErrors).not.toHaveProperty("care-spouseEarnedIncome");
    await choose("true");
    await reopen();
    expect(findLabel(amountLabel)?.querySelector("input")?.value).toBe("-");
    expect(validateSection(latest, "credits").fieldErrors).toHaveProperty("care-spouseEarnedIncome");

    vi.setSystemTime(new Date(2026, 4, 29, 12));
    await reopen();
    expect(chooser()).toBeUndefined();
  } finally {
    await act(async () => root.unmount());
    container.remove();
    window.localStorage.removeItem(scope.storageKey);
    vi.useRealTimers();
  }
});
