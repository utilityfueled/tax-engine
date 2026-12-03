// @vitest-environment jsdom
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { W2StateLocalDetails } from "@/components/guided-interview/w2-state-local-details";
import { calculateW2StateLocalSources } from "@/engine/forms/w2-state-local.js";
import type { W2StateLocalSources } from "@/models/w2-state-local.js";
import { w2StateLocalFixture } from "../../fixtures/w2-state-local.js";
import { mountGuidedPanel } from "./guided-panel-dom";
// Spec: spec/federal/w2-state-local.yaml guide-controls.
it("W2 state local UI - retains unknown source facts and invalidates actual edits", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const f = w2StateLocalFixture(), element = document.createElement("div"); document.body.appendChild(element); const root = createRoot(element);
  let latest: W2StateLocalSources | undefined;
  function Harness() { const [data, setData] = useState<W2StateLocalSources>(); return <W2StateLocalDetails originalInput={f.input} originalIndex={0} data={data} onChange={next => { latest = next; setData(next); }} />; }
  try {
    await act(async () => root.render(<Harness />));
    const add = [...element.querySelectorAll("button")].find(b => b.textContent === "Add actual W-2 state and local sources"); if (!add) throw new Error("Missing actual Add control");
    await act(async () => add.click()); expect(latest?.sourceTaxYear).toBeNull(); expect(latest?.sourceFactsConfirmed).toBeNull(); expect(latest?.stateRows).toEqual([]);
    await act(async () => root.render(<W2StateLocalDetails originalInput={f.input} originalIndex={0} data={f.sources} onChange={next => { latest = next; }} />));
    const label = [...element.querySelectorAll("label")].find(l => l.querySelector(".guided-field-label")?.textContent === "W-2 state and local original reference"), input = label?.querySelector("input");
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set; if (!input || !setter) throw new Error("Missing actual original source field");
    await act(async () => { setter.call(input, "edited-actual-source-reference"); input.dispatchEvent(new Event("input", { bubbles: true })); });
    expect(latest?.sourceFactsConfirmed).toBeNull(); expect(latest?.stateRows).toEqual(f.sources.stateRows); expect(latest?.localRows).toEqual(f.sources.localRows);
    expect(element.textContent).toContain("State wages may overlap");
  } finally { await act(async () => root.unmount()); element.remove(); }
});

it("reconciles changed printed state and local W-2 rows without changing federal withholding", async () => {
  const { input, sources } = w2StateLocalFixture();
  const originalW2s = structuredClone(input.w2s);
  let latest: W2StateLocalSources | undefined = sources;
  function Harness() {
    const [data, setData] = useState(latest);
    return <W2StateLocalDetails originalInput={input} originalIndex={0} data={data}
      onChange={next => { latest = next; setData(next); }} />;
  }
  const panel = await mountGuidedPanel(<Harness />);
  const confirm = () => panel.click("Confirm actual W-2 rows after the last edit");
  const status = () => panel.container.querySelector('[role="status"]')?.textContent;
  const result = () => calculateW2StateLocalSources(input, 0, latest);
  try {
    await panel.change("Actual state row reporting", "single");
    await panel.change("Actual local row reporting", "single");
    expect(latest?.stateRows).toEqual(sources.stateRows);
    expect(latest?.localRows).toEqual(sources.localRows);
    await confirm();
    expect(status()).toMatch(/reporting must match complete zero\/one\/two printed rows/);
    expect(latest?.sourceFactsConfirmed).toBeNull();

    await panel.click("Remove state original row 2");
    await panel.click("Remove local original row 2");
    await confirm();
    expect(status()).toBe("Actual original rows confirmed after the last edit.");
    expect(result().totalStateWithheld.toFixed(2)).toBe("1535.00");
    expect(result().totalLocalWithheld.toFixed(2)).toBe("1875.00");

    await panel.change("Actual state row reporting", "multiple");
    await panel.change("Actual local row reporting", "multiple");
    await panel.click("Add actual state row");
    await panel.click("Add actual local row");
    expect(latest?.stateRows[1]?.withheld).toBe("");
    expect(latest?.localRows[1]?.withheld).toBe("");
    for (const [label, value] of [
      ["State 2 actual printed row position", "2"],
      ["State 2 original row reference", "Fictional printed Ohio row"],
      ["State 2 actual Box 15 state", "OH"],
      ["State 2 employer state ID original status", "reported"],
      ["State 2 actual employer state ID", "OH-actual-employer-ID"],
      ["State 2 actual Box 16 wages", "50,000.00"],
      ["State 2 actual Box 17 withholding", "1,000.01"],
      ["Local 2 actual printed row position", "2"],
      ["Local 2 original row reference", "Fictional printed Columbus row"],
      ["Local 2 Box 20 original locality status", "reported"],
      ["Local 2 actual Box 20 locality name", "Columbus"],
      ["Local 2 actual Box 18 wages", "50,000.00"],
    ] as const) await panel.change(label, value);
    await confirm();
    expect(status()).toMatch(/actual nonnegative amount required/);
    expect(latest?.sourceFactsConfirmed).toBeNull();

    await panel.change("Local 2 actual Box 19 withholding", "0.00");
    await confirm();
    expect(latest?.sourceFactsConfirmed).toBe(true);
    expect(result().totalLocalWithheld.toFixed(2)).toBe("1875.00");

    await panel.change("Local 2 actual Box 19 withholding", "1,250.01");
    expect(latest?.sourceFactsConfirmed).toBeNull();
    expect(() => result()).toThrow(/confirm actual selected owner, original index and supported source year/);
    await confirm();
    expect(status()).toBe("Actual original rows confirmed after the last edit.");

    const confirmed = result();
    expect(confirmed.stateRows.map(row => [row.state, row.wages.toFixed(2), row.withheld.toFixed(2)]))
      .toEqual([["PA", "50000.00", "1535.00"], ["OH", "50000.00", "1000.01"]]);
    expect(confirmed.totalStateWithheld.toFixed(2)).toBe("2535.01");
    expect(confirmed.totalLocalWithheld.toFixed(2)).toBe("3125.01");
    expect(confirmed.federalWages.toFixed(2)).toBe("50000.00");
    expect(confirmed.federalWithheld.toFixed(2)).toBe("5000.00");
    expect(input.w2s).toHaveLength(1);
    expect(input.w2s).toEqual(originalW2s);
  } finally {
    await panel.dispose();
  }
});
