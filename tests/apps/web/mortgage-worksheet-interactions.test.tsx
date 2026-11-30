// @vitest-environment jsdom
// Spec: spec/federal/guided-mortgage-worksheet.yaml
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DeductionSourceDetails } from "@/components/guided-interview/deduction-source-details";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyDeductionData, emptyMortgageEntry, updateSectionData, validateSection, type DeductionData } from "@/lib/guided-interview-flow";
import { startCompleteInterview } from "../../guided-interview/complete-facts";

it("collects unreported mortgage records separately and clears confirmation after edits", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 2, 31, 12));
  const interview = { ...startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: ["bought-home"], stateCode: null }), taxYear: 2026 };
  let latest = updateSectionData(interview, "deductions", { ...emptyDeductionData, method: "itemized", mortgageEntries: [emptyMortgageEntry] });
  function Harness({ draft }: { draft: typeof latest }) {
    const [state, setState] = useState(draft);
    const deductions = state.sectionData.deductions;
    if (!deductions) throw new Error("Expected the synthetic deduction draft");
    return <DeductionSourceDetails data={deductions} taxYear={2026} filingStatus="single"
      onChange={next => { latest = updateSectionData(state, "deductions", next); setState(latest); }} />;
  }
  async function change(label: string, value: string) {
    const control = [...container.querySelectorAll("label")].find(entry => entry.querySelector(".guided-field-label")?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>("input,select");
    if (!control) throw new Error(`Missing ${label}`);
    const select = control instanceof HTMLSelectElement;
    const setter = Object.getOwnPropertyDescriptor(select ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")?.set;
    await act(async () => { setter?.call(control, value); control.dispatchEvent(new Event(select ? "change" : "input", { bubbles: true })); });
  }
  const button = (label: string) => [...container.querySelectorAll("button")].find(control => control.textContent === label);
  try {
    const restoredAggregate = updateSectionData(interview, "deductions", { ...emptyDeductionData, method: "itemized", mortgageEntries: [], mortgageInterest: "4000" });
    await act(async () => root.render(<Harness key="restored" draft={restoredAggregate} />));
    expect(button("Add mortgage without Form 1098")).toBeUndefined();
    expect(button("Remove mortgage #1")).toBeDefined();
    await act(async () => root.render(<Harness key="blank" draft={latest} />));
    const add = button("Add mortgage without Form 1098");
    expect(add).toBeDefined();
    await act(async () => add?.click());
    expect(latest.sectionData.deductions?.unreportedMortgage?.noForm1098Confirmed).toBeNull();
    expect(latest.sectionData.deductions?.mortgageEntries).toEqual([emptyMortgageEntry]);
    expect(buildTaxInputFromGuidedData(latest)).toBeNull();

    for (const [label, value] of [
      ["Actual mortgage lender", "Actual Lender"], ["Loan reference from your records", "Loan 01"],
      ["Address of the main home securing the loan", "100 Main St"], ["Actual loan origination date", "2020-01-01"],
      ["Date through which your payment and balance records are complete", "2026-03-31"],
      ["Loan, lender and payment record reference", "Actual note and payment ledger"],
      ["Highest balance record reference", "Actual balance ledger"], ["Actual highest mortgage balance through the record date", "100000"],
      ["Do actual lender records confirm that no Form 1098 was issued, received or expected for this loan?", "true"],
      ["Do your records confirm the loan and main-home requirements below?", "true"],
      ["Do your records confirm the payment requirements below?", "true"],
    ]) await change(label, value);
    await change("Actual mortgage interest paid", "4000.10");
    await change("Have you checked these unreported mortgage records?", "true");
    expect(latest.sectionData.deductions?.unreportedMortgage?.sourceFactsConfirmed).toBe(true);
    expect(validateSection(latest, "deductions").status).toBe("complete");
    expect(buildTaxInputFromGuidedData(latest)).toMatchObject({ form1098: [], mortgageInterestWorksheet: { loans: [{ interestPaid: "4000.1" }] } });
    await change("Actual mortgage interest paid", "4000.20");
    expect(latest.sectionData.deductions?.unreportedMortgage).toMatchObject({ actualInterestPaid: "4000.20", sourceFactsConfirmed: null });
    expect(latest.sectionData.deductions?.mortgageInterest).toBe("");
    expect(validateSection(latest, "deductions").status).toBe("partial");
    expect(buildTaxInputFromGuidedData(latest)).toBeNull();
    const deductions = latest.sectionData.deductions;
    if (!deductions) throw new Error("Expected the edited deduction draft");
    const standard = updateSectionData(latest, "deductions", { ...deductions, method: "standard" });
    await act(async () => root.render(<Harness key="standard" draft={standard} />));
    expect(button("Add mortgage without Form 1098")).toBeUndefined();
    expect(button("Remove mortgage without Form 1098")).toBeUndefined();
    expect(button("Add mortgage")).toBeDefined();
    expect(standard.sectionData.deductions?.unreportedMortgage?.actualInterestPaid).toBe("4000.20");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.useRealTimers();
  }
});

it("collects a distinct joint borrower confirmation", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  let latest: DeductionData = { ...emptyDeductionData, method: "itemized" };
  function Harness() {
    const [data, setData] = useState(latest);
    return <DeductionSourceDetails data={data} taxYear={2026} filingStatus="mfj"
      onChange={next => { latest = next; setData(next); }} />;
  }
  const choose = async (label: RegExp) => {
    const field = [...container.querySelectorAll("label")].find(entry => label.test(entry.textContent ?? ""));
    const control = field?.querySelector("select");
    if (!control) throw new Error(`Missing confirmation: ${String(label)}`);
    await act(async () => { control.value = "true"; control.dispatchEvent(new Event("change", { bubbles: true })); });
  };
  try {
    await act(async () => root.render(<Harness />));
    const add = [...container.querySelectorAll("button")].find(control => control.textContent === "Add mortgage without Form 1098");
    expect(add).toBeDefined();
    await act(async () => add?.click());
    expect(latest.unreportedMortgage?.jointBorrowersConfirmed).not.toBe(true);
    await choose(/both spouses.*only borrowers/i);
    expect(latest.unreportedMortgage?.jointBorrowersConfirmed).toBe(true);
    expect(latest.unreportedMortgage?.sourceFactsConfirmed).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("asks for separate funds on a separate married return", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  let latest: DeductionData = { ...emptyDeductionData, method: "itemized" };
  function Harness() {
    const [data, setData] = useState(latest);
    return <DeductionSourceDetails data={data} taxYear={2026} filingStatus="mfs"
      onChange={next => { latest = next; setData(next); }} />;
  }
  try {
    await act(async () => root.render(<Harness />));
    const add = [...container.querySelectorAll("button")].find(control => control.textContent === "Add mortgage without Form 1098");
    expect(add).toBeDefined();
    await act(async () => add?.click());
    const field = [...container.querySelectorAll("label")].find(label => /separate funds.*community.property/i.test(label.textContent ?? ""));
    const control = field?.querySelector("select");
    if (!control) throw new Error("Missing separate-funds confirmation");
    expect(latest.unreportedMortgage?.separateFundsConfirmed).not.toBe(true);
    await act(async () => { control.value = "true"; control.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(latest.unreportedMortgage?.separateFundsConfirmed).toBe(true);
    expect(latest.unreportedMortgage?.sourceFactsConfirmed).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it("collects actual mortgage worksheet facts and invalidates changed sources", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div"); document.body.appendChild(container); const root = createRoot(container);
  let latest: DeductionData = { ...emptyDeductionData, method: "itemized" };
  function Harness() { const [data, setData] = useState(latest); return <DeductionSourceDetails data={data} onChange={next => { latest = next; setData(next); }} />; }
  async function change(label: string, value: string) {
    const control = [...container.querySelectorAll("label")].find(entry => entry.querySelector(".guided-field-label")?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>("input,select");
    if (!control) throw new Error(`Missing ${label}`);
    await act(async () => { Object.getOwnPropertyDescriptor(control.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(control, value); control.dispatchEvent(new Event(control.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
  }
  async function click(label: string) { const button = [...container.querySelectorAll("button")].find(entry => entry.textContent === label); if (!button) throw new Error(`Missing ${label}`); await act(async () => button.click()); }
  try {
    await act(async () => root.render(<Harness />)); await click("Add mortgage");
    expect(latest.mortgageEntries?.[0]?.balanceMethod).toBeUndefined();
    expect(latest.mortgageWorksheet?.allHomeDebtIncluded).toBeUndefined();
    await change("Home-debt worksheet tax year", "2025");
    await change("Annual home-debt record reference", "Actual annual loan statements");
    await change("Are all debts on the main and selected second home included?", "true");
    await change("Did you receive a refund or recovery of mortgage interest deducted in an earlier year?", "false");
    await change("Have you confirmed the complete annual home-debt worksheet after the last change?", "true");
    await change("Balance method for the home-debt worksheet", "highest_balance");
    expect(latest.mortgageWorksheet?.sourceFactsConfirmed).toBeNull();
    await change("Maximum actual loan balance at any time during the tax year", "9007199254740993.01");
    await change("Annual balance history or lender-average source reference", "Actual complete balance history");
    await change("Actual Box 1 interest paid by taxpayers on this return", "0");
    await change("Actual Box 1 interest paid by other returns", "0");
    await change("Box 6 points allocable to this return, including qualifying seller-paid points", "0");
    expect(latest.mortgageEntries?.[0]).toMatchObject({ maximumBalanceDuringYear: "9007199254740993.01", interestPaidByReturnAmount: "0", interestPaidByOthers: "0", pointsPaidByReturnAmount: "0" });
    expect(latest.mortgageEntries?.[0]?.sameYearInterestRefund).toBeUndefined();
    await change("Have you confirmed the complete annual home-debt worksheet after the last change?", "true");
    await change("Have you checked all mortgage source and qualification facts after the last edit?", "true");
    expect(latest.mortgageWorksheet?.sourceFactsConfirmed).toBe(true);
    await change("Balance method for the home-debt worksheet", "lender_average");
    await change("Actual lender-provided annual average loan balance", "600000.10");
    expect(latest.mortgageEntries?.[0]).toMatchObject({ sourceFactsConfirmed: null, lenderAverageBalance: "600000.10" });
    await change("Mortgage origination date (Box 3)", "2017-12-16");
    await change("Does the actual pre-December 15, 2017 binding-contract transition apply?", "false");
    expect(latest.mortgageEntries?.[0]?.bindingContractApplies).toBe(false);
    await click("Remove mortgage #1"); expect(latest.mortgageEntries).toEqual([]); expect(latest.mortgageWorksheet?.sourceFactsConfirmed).toBeNull();
  } finally { await act(async () => root.unmount()); container.remove(); }
});
