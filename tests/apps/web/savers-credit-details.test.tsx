// @vitest-environment jsdom
// Spec: spec/federal/guided-savers-credit-2026.yaml, IRA payment record collection
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { SaversCreditDetails } from "@/components/guided-interview/savers-credit-details";
import { emptyGuidedSaversCredit, type GuidedSaversCreditData } from "@/lib/guided-savers-credit";

it.each([2024, 2025] as const)("collects %i historical records without prefilling the original year", async taxYear => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  const initial: GuidedSaversCreditData = {
    ...emptyGuidedSaversCredit,
    testingPeriod: {
      ...emptyGuidedSaversCredit.testingPeriod,
      distributions: [{ sourceReference: "Issuer payment receipt", accountHolder: "primary", receivedDate: `${taxYear}-12-31`, amount: "500" }],
    },
  };
  const proofButton = () => [...container.querySelectorAll("button")].find(button => button.textContent === `Add ${taxYear} Form 1099-R and payment receipt details`);
  function Interview() {
    const [data, setData] = useState<GuidedSaversCreditData | undefined>(initial);
    return <SaversCreditDetails data={data} taxYear={2026} filingStatus="single" onChange={setData} />;
  }
  try {
    await act(async () => root.render(<Interview />));
    expect(proofButton()).toBeDefined();
    await act(async () => proofButton()?.click());
    expect([...container.querySelectorAll("legend")].map(legend => legend.textContent)).toContain("Historical traditional IRA payment records");
    const yearField = [...container.querySelectorAll("label")].find(label => label.textContent === "Year printed on Form 1099-R")?.querySelector("input");
    expect(yearField?.value).toBe("");
  } finally {
    await act(async () => root.unmount());
  }
});

it("offers and retains separate proof controls for both historical receipts", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  const initial: GuidedSaversCreditData = {
    ...emptyGuidedSaversCredit,
    testingPeriod: {
      ...emptyGuidedSaversCredit.testingPeriod,
      distributions: [2024, 2025].map(year => ({ sourceReference: `${year} issuer receipt`, accountHolder: "primary", receivedDate: `${year}-12-31`, amount: "500" })),
    },
  };
  function Interview() {
    const [data, setData] = useState<GuidedSaversCreditData | undefined>(initial);
    return <SaversCreditDetails data={data} taxYear={2026} filingStatus="single" onChange={setData} />;
  }
  try {
    await act(async () => root.render(<Interview />));
    for (const year of [2024, 2025]) {
      const button = [...container.querySelectorAll("button")].find(button => button.textContent === `Add ${year} Form 1099-R and payment receipt details`);
      expect(button).toBeDefined();
      await act(async () => button?.click());
    }
    const years = [...container.querySelectorAll("label")].filter(label => label.textContent === "Year printed on Form 1099-R");
    expect(years.map(label => label.querySelector("input")?.value)).toEqual(["", ""]);
  } finally {
    await act(async () => root.unmount());
  }
});

it("collects current receipt facts alongside the entered retirement original", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const initial: GuidedSaversCreditData = {
    ...emptyGuidedSaversCredit,
    testingPeriod: {
      ...emptyGuidedSaversCredit.testingPeriod,
      distributions: [{ sourceReference: "Issuer payment receipt", accountHolder: "primary", receivedDate: "2026-06-30", amount: "500.25" }],
    },
  };
  let saved = initial;
  function Interview() {
    const [data, setData] = useState<GuidedSaversCreditData | undefined>(initial);
    return <SaversCreditDetails data={data} taxYear={2026} filingStatus="single" onChange={next => {
      if (next) saved = next;
      setData(next);
    }} />;
  }
  try {
    await act(async () => root.render(<Interview />));
    const link = [...container.querySelectorAll("button")].find(button => button.textContent === "Link 2026 issuer receipt to Form 1099-R");
    expect(link).toBeDefined();
    await act(async () => link?.click());
    const record = [...container.querySelectorAll("fieldset")].find(fieldset => fieldset.querySelector("legend")?.textContent === "Current traditional IRA payment record");
    expect(record?.textContent).toContain("Retirement income");
    const recordField = (labelText: string) => [...(record?.querySelectorAll("label") ?? [])].find(label => label.textContent === labelText)?.querySelector("input");
    const ein = recordField("Issuer EIN on the current payment receipt");
    const account = recordField("Masked account reference on the current payment receipt");
    const confirmation = record?.querySelector<HTMLInputElement>("input[type=checkbox]");
    if (!ein || !account || !confirmation) throw new Error("Missing issuer receipt controls");
    expect(ein.value).toBe("");
    expect(account.value).toBe("");
    expect(confirmation.checked).toBe(false);
    expect(confirmation.disabled).toBe(true);
    expect(saved.testingPeriod.distributions[0]?.currentProof).toEqual({ receiptIssuerEin: "", receiptAccountReference: "", sourceFactsConfirmed: null });

    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    const enter = async (input: HTMLInputElement, value: string) => act(async () => {
      setValue?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await enter(ein, "12-3456789");
    await enter(account, "0042");
    expect(confirmation.disabled).toBe(false);
    await act(async () => confirmation.click());
    expect(saved.testingPeriod.distributions[0]?.currentProof).toEqual({
      receiptIssuerEin: "12-3456789", receiptAccountReference: "0042", sourceFactsConfirmed: true,
    });
    await enter(account, "0043");
    expect(confirmation.checked).toBe(false);
    expect(saved.testingPeriod.distributions[0]?.currentProof?.sourceFactsConfirmed).toBeNull();
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
