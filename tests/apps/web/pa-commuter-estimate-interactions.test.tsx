// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { PACommuterEstimate } from "@/components/guided-interview/pa-commuter-estimate";
import { emptyPersonalInfo, startInterview, updateSectionData } from "@/lib/guided-interview-flow";

function enter(control: HTMLInputElement | HTMLSelectElement, value: string) {
  const isSelect = control instanceof HTMLSelectElement;
  const prototype = isSelect ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  if (!set) throw new Error("The payroll control has no native value setter");
  set.call(control, value);
  control.dispatchEvent(new Event(isSelect ? "change" : "input", { bubbles: true }));
}

function field(scope: ParentNode, label: string) {
  const wrapper = Array.from(scope.querySelectorAll("label")).find(el => el.firstElementChild?.textContent === label);
  const input = wrapper?.querySelector("input");
  if (!input) throw new Error(`Missing payroll field: ${label}`);
  return input;
}

// spec/state/pa-2026-commuter-wage-estimate.yaml
it("recomputes a NY commuter's PA estimate when payroll changes and reconciles the draft when annual documents arrive", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-04T12:00:00Z"));
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const initial = startInterview({ stateCode: "PA", filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [] }, 2026);
  let state = updateSectionData(initial, "personal-info", {
    ...emptyPersonalInfo, firstName: "Jordan", lastName: "Quinn", state: "NY",
    stateResidency: "nonresident", dependentCountConfirmedForYear: 2026,
  });
  let hasAnnualDocuments = false;
  function render() {
    root.render(<PACommuterEstimate state={state} hasAnnualDocuments={hasAnnualDocuments} onChange={next => {
      state = updateSectionData(state, "state-return", next);
      render();
    }} />);
  }
  function amounts() {
    return Object.fromEntries(Array.from(container.querySelectorAll("dt"), term =>
      [term.textContent, term.nextElementSibling?.textContent]));
  }
  try {
    await act(render);
    const add = container.querySelector("button");
    if (!add) throw new Error("Missing payroll entry button");
    expect(add.textContent).toBe("Enter payroll statements");
    await act(() => add.click());
    expect(container.querySelector('[role="status"]')?.textContent).toContain("both pay statements");
    await act(() => enter(field(container, "Payroll review date"), "2026-12-03"));

    const employers = Array.from(container.querySelectorAll("fieldset"));
    expect(employers.map(el => el.querySelector("legend")?.textContent)).toEqual(["New York employer", "Pennsylvania employer"]);
    for (const [index, values] of [
      ["Elmira", "NY-11", "25000", "900", "0", "0"],
      ["Troy", "PA-11", "24000", "750", "3000", "90"],
    ].entries()) {
      const [name, reference, wages, withheld, futureWages, futureWithholding] = values;
      for (const [label, value] of Object.entries({
        "Employee first and last name": "Jordan Quinn", "Employer name": name, "Payroll statement reference": reference,
        "Most recent pay date": "2026-11-30", "Taxable wages paid to date": wages, "State income tax withheld to date": withheld,
        "Additional wages expected through December 31": futureWages, "Additional state withholding expected through December 31": futureWithholding,
      })) await act(() => enter(field(employers[index], label), value));
    }
    expect(amounts()).toEqual({});
    const confirmations = container.querySelectorAll("select");
    expect(confirmations).toHaveLength(5);
    for (const select of confirmations) await act(() => enter(select, "true"));
    expect(amounts()).toEqual({
      "Projected Pennsylvania wages": "$27,000", "Projected New York wages": "$25,000",
      "Estimated Pennsylvania income tax": "$829", "Projected Pennsylvania withholding": "$840",
      "Estimated excess withholding": "$11",
    });
    await act(() => enter(field(employers[1], "Additional state withholding expected through December 31"), "40"));
    expect(amounts()["Estimated withholding shortfall"]).toBe("$39");
    expect(amounts()).not.toHaveProperty("Estimated excess withholding");

    hasAnnualDocuments = true;
    await act(render);
    expect(container.textContent).toContain("Reconcile the saved payroll forecast");
    expect(container.querySelector("input, select, button")).toBeNull();
    hasAnnualDocuments = false;
    await act(render);
    const remove = container.querySelector("button");
    if (!remove) throw new Error("Missing payroll removal button");
    expect(remove.textContent).toBe("Remove payroll estimate");
    await act(() => remove.click());
    expect(state.sectionData["state-return"]).not.toHaveProperty("pa2026CommuterWages");
    hasAnnualDocuments = true;
    await act(render);
    expect(container.textContent).toBe("");
  } finally {
    await act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  }
});
