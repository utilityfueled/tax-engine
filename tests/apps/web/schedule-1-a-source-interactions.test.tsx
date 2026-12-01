// @vitest-environment jsdom
// Spec: spec/federal/guided-schedule-1-a.yaml.
import React, { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { Schedule1ASourceDetails } from "@/components/guided-interview/schedule-1-a-source-details";
import {
  emptyBusinessTipDeduction, emptyEmployeeTipDeduction, emptySchedule1AData, emptyVehicleInterest, emptyVehicleInterestStatement, type Schedule1AData,
} from "@/lib/guided-schedule-1-a-facts";
import { mountGuidedPanel } from "./guided-panel-dom";

it("saves and reopens separate mixed W-2 tip records", async () => {
  const sources = [{ sourceId: "formW2:0", kind: "w2" as const, accountHolder: "primary", name: "Actual restaurant", mixedW2OriginalCommitment: "a".repeat(64) }];
  let latest: Schedule1AData = { ...emptySchedule1AData, sourceTaxYear: "2026", sourceFactsConfirmed: true,
    employeeTips: [{ ...emptyEmployeeTipDeduction, owner: "primary", reportingMethod: "w2", w2SourceIds: ["formW2:0"] }],
  };
  function Harness({ initial }: { initial: Schedule1AData }) {
    const [data, setData] = useState(initial);
    return <Schedule1ASourceDetails data={data} compensationSources={sources} onChange={next => { if (next) { latest = next; setData(next); } }} />;
  }
  const prefix = "Employee tips 1: Mixed W-2 1";
  const first = await mountGuidedPanel(<Harness initial={latest} />);
  try {
    expect(first.control(`${prefix} qualifying tips`).value).toBe("");
    expect(first.control(`${prefix} nonqualifying tips`).value).toBe("");
    await first.change(`${prefix} records reference`, "Original 2026 pay and tip ledger");
    await first.change(`${prefix} qualifying tips`, "299.25");
    await first.change(`${prefix} nonqualifying tips`, "200.75");
    expect(latest.sourceFactsConfirmed).toBeNull();
  } finally {
    await first.dispose();
  }
  const reopened = await mountGuidedPanel(<Harness initial={JSON.parse(JSON.stringify(latest))} />);
  try {
    expect(reopened.control(`${prefix} records reference`).value).toBe("Original 2026 pay and tip ledger");
    expect(reopened.control(`${prefix} qualifying tips`).value).toBe("299.25");
    expect(reopened.control(`${prefix} nonqualifying tips`).value).toBe("200.75");
    await reopened.click(`${prefix}: Remove allocation`);
    expect(reopened.control(`${prefix} qualifying tips`).value).toBe("");
  } finally {
    await reopened.dispose();
  }
});

it("saves and reopens separate mixed NEC tip records", async () => {
  const sources = [{ sourceId: "form1099Nec:0", kind: "nec" as const, accountHolder: "primary", name: "Actual client", mixedNecOriginalCommitment: "a".repeat(64) }];
  let latest: Schedule1AData = { ...emptySchedule1AData, sourceTaxYear: "2026", sourceFactsConfirmed: true,
    businessTips: [{ ...emptyBusinessTipDeduction, owner: "primary", reportedTipSources: [{ sourceId: "form1099Nec:0", qualifiedTips: "149.25" }] }],
  };
  function Harness({ initial }: { initial: Schedule1AData }) {
    const [data, setData] = useState(initial);
    return <Schedule1ASourceDetails data={data} compensationSources={sources} onChange={next => { if (next) { latest = next; setData(next); } }} />;
  }
  const prefix = "Business tips 1: Mixed Form 1099-NEC 1";
  const first = await mountGuidedPanel(<Harness initial={latest} />);
  try {
    expect(first.control(`${prefix} qualifying tips`).value).toBe("");
    await first.change(`${prefix} records reference`, "Original 2026 customer tip ledger");
    await first.change(`${prefix} qualifying tips`, "149.25");
    await first.change(`${prefix} nonqualifying tips`, "50.75");
    expect(latest.sourceFactsConfirmed).toBeNull();
  } finally {
    await first.dispose();
  }
  const reopened = await mountGuidedPanel(<Harness initial={JSON.parse(JSON.stringify(latest))} />);
  try {
    expect(reopened.control(`${prefix} records reference`).value).toBe("Original 2026 customer tip ledger");
    expect(reopened.control(`${prefix} qualifying tips`).value).toBe("149.25");
    expect(reopened.control(`${prefix} nonqualifying tips`).value).toBe("50.75");
    await reopened.click(`${prefix}: Remove allocation`);
    expect(reopened.control(`${prefix} qualifying tips`).value).toBe("");
  } finally {
    await reopened.dispose();
  }
});

it("collects actual additional deduction records and preserves unknown answers", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div"); document.body.appendChild(container); const root = createRoot(container);
  let latest: Schedule1AData | undefined;
  function Harness() { const [data, setData] = useState<Schedule1AData>(); return <Schedule1ASourceDetails data={data} compensationSources={[{ sourceId: "formW2:0", kind: "w2", accountHolder: "primary", name: "Actual restaurant" }, { sourceId: "form1099Nec:0", kind: "nec", accountHolder: "primary", name: "Actual client" }]} businessOwner="primary" businessName="Actual service" onChange={next => { latest = next; setData(next); }} />; }
  async function change(label: string, value: string) {
    const control = [...container.querySelectorAll("label")].find(entry => entry.querySelector(".guided-field-label")?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>("input,select");
    if (!control) throw new Error(`Missing ${label}`);
    await act(async () => { Object.getOwnPropertyDescriptor(control.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")!.set!.call(control, value); control.dispatchEvent(new Event(control.tagName === "SELECT" ? "change" : "input", { bubbles: true })); });
  }
  async function click(label: string) { const button = [...container.querySelectorAll("button")].find(entry => entry.textContent === label); if (!button) throw new Error(`Missing ${label}`); await act(async () => button.click()); }
  try {
    await act(async () => root.render(<Harness />)); await click("Add additional deduction worksheet");
    expect(latest?.sourceTaxYear).toBe(""); expect(latest?.allSourcesIncluded).toBeNull();
    for (const [label, value] of [["Source tax year", "2025"], ["Source reference", "Actual records"], ["Excluded Puerto Rico income", "0"], ["Form 4563 exclusion", "0"], ["All claimed sources are included", "true"]]) await change(`Additional deductions: ${label}`, value!);
    await click("Add employee tip deduction"); await change("Employee tips 1: Owner", "primary"); await change("Employee tips 1: Employer", "Actual restaurant"); await change("Employee tips 1: Occupation code", "102"); await change("Employee tips 1: Listed tipped occupation", "true"); await change("Employee tips 1: Voluntary cash or charge tips", "true"); await change("Employee tips 1: Lawful activity", "true"); await change("Employee tips 1: Service-business rule or current-year transition met", "false");
    await click("Employee tips 1: Add W-2 source"); await change("Employee tips 1: W-2 source 1", "formW2:0"); await change("Employee tips 1: Reporting method", "form4070"); await change("Employee tips 1: Reporting reference", "Actual monthly reports"); await change("Employee tips 1: Employer-reported total on statement", "7000.10"); await change("Employee tips 1: Qualified employer-reported tips", "7000.10"); await change("Employee tips 1: Form 4137 employer source label", "restaurant"); await change("Employee tips 1: Qualified total Form 4137 column 1(c)", "7018.10");
    expect(latest?.employeeTips[0]?.meetsSstbRuleOrTransition).toBe(false);
    await change("Employee tips 1: Reporting method", "form4137"); expect(latest?.employeeTips[0]?.reportingMethod).toBe("form4137");
    expect(container.textContent).not.toContain("Employee tips 1: Employer-reported total on statement");
    await click("Add business tip deduction"); await change("Business tips 1: Owner", "primary"); await change("Business tips 1: Business", "scheduleC"); await click("Business tips 1: Add reported tip source"); await change("Business tips 1: Reported source 1", "form1099Nec:0"); await change("Business tips 1: Qualified tips in source 1", "200.01");
    await click("Add overtime deduction"); await change("Overtime 1: Owner", "primary"); await change("Overtime 1: Compensation source", "formW2:0"); await change("Overtime 1: Qualified FLSA premium", "1000.10"); await change("Overtime 1: Payroll compensation excluded from Box 1", "0"); await change("Overtime 1: Premium required by FLSA", "false"); await change("Overtime 1: Reporting reference", "Actual premium statement");
    await click("Add vehicle loan interest"); await change("Vehicle loan 1: Owner", "primary");
    for (const [label, value] of [["Lender", "Actual lender"], ["Loan account reference", "loan-1"], ["Source tax year", "2025"], ["Source reference", "Actual loan statement"], ["VIN", "1HGCM82633A004352"], ["Acquired date", "2025-01-01"], ["Loan origination date", "2025-01-01"], ["Interest paid", "9007199254740993.01"], ["Interest already deducted elsewhere", "0"], ["Nonqualifying interest", "0"], ["Vehicle type", "car"], ["Gross vehicle weight rating in pounds", "4000"]]) await change(`Vehicle loan 1: ${label}`, value!);
    for (const label of ["Borrower qualification confirmed", "First lien", "Original use begins with borrower", "Final assembly in the United States", "Purchased for personal use"]) await change(`Vehicle loan 1: ${label}`, "true");
    for (const label of ["Related-party loan", "Lease", "Fleet purchase", "Salvage or scrap", "Refinanced loan"]) await change(`Vehicle loan 1: ${label}`, "false");
    await click("Add senior deduction owner"); await change("Senior deduction 1: Owner", "primary");
    await change("Additional deductions: Sources checked after the last edit", "true"); expect(latest?.sourceFactsConfirmed).toBe(true); expect(latest?.vehicleLoans[0]?.interestPaid).toBe("9007199254740993.01");
    await change("Vehicle loan 1: Interest already deducted elsewhere", ""); expect(latest?.vehicleLoans[0]?.businessInterestDeducted).toBe(""); expect(latest?.sourceFactsConfirmed).toBeNull();
    await change("Overtime 1: Premium required by FLSA", ""); expect(latest?.overtime[0]?.requiredByFlsa).toBeNull();
    await click("Employee tips 1: Remove W-2 source 1"); await click("Employee tips 1: Remove employee tips"); await click("Business tips 1: Remove reported source 1"); await click("Business tips 1: Remove business tips"); await click("Overtime 1: Remove overtime"); await click("Vehicle loan 1: Remove vehicle loan"); await click("Senior deduction 1: Remove owner");
    expect(latest).toMatchObject({ employeeTips: [], businessTips: [], overtime: [], vehicleLoans: [], seniorOwners: [] });
    await click("Remove additional deduction worksheet"); expect(latest).toBeUndefined();
  } finally { await act(async () => root.unmount()); container.remove(); }
});

function vehicleRefundHarness() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const initial: Schedule1AData = { ...emptySchedule1AData, sourceTaxYear: "2026", vehicleLoans: [{
    ...emptyVehicleInterest, form1098Vli: { ...emptyVehicleInterestStatement, priorYearInterestRefund: "0" },
  }] };
  let latest = initial;
  function Harness({ draft }: { draft: Schedule1AData }) {
    const [data, setData] = useState(draft);
    return <Schedule1ASourceDetails data={data} onChange={next => { if (next) { latest = next; setData(next); } }} />;
  }
  function field(label: string) {
    return [...container.querySelectorAll("label")].find(entry => entry.querySelector(".guided-field-label")?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>("input,select");
  }
  async function change(label: string, value: string) {
    const control = field(label);
    if (!control) throw new Error(`Missing ${label}`);
    const select = control instanceof HTMLSelectElement;
    const setter = Object.getOwnPropertyDescriptor(select ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")?.set;
    if (!setter) throw new Error(`Missing value setter for ${label}`);
    await act(async () => {
      setter.call(control, value);
      control.dispatchEvent(new Event(select ? "change" : "input", { bubbles: true }));
    });
  }
  return { initial, root, field, change, Harness, saved: () => structuredClone(latest),
    dispose: async () => { await act(async () => root.unmount()); container.remove(); } };
}

it("keeps saved assignment records and revokes proof confirmation after an edit", async () => {
  const { initial, root, field, change, Harness, saved, dispose } = vehicleRefundHarness();
  const statement = initial.vehicleLoans[0]?.form1098Vli;
  if (!statement) throw new Error("Missing original synthetic Copy B");
  statement.lenderAcquisitionDateBlank = false;
  statement.lenderAcquisitionDate = "2026-02-01";
  const prefix = "Vehicle loan 1: Form 1098-VLI assignment";
  try {
    await act(async () => root.render(<Harness draft={initial} />));
    expect(field(`${prefix} original note reference`)?.value).toBe("");
    await change(`${prefix} original note reference`, "Synthetic note");
    const add = [...document.querySelectorAll("button")].find(button => button.textContent === `${prefix}: Add payment`);
    if (!add) throw new Error("Missing assigned interest payment control");
    await act(async () => add.click());
    await change(`${prefix} payment 1 reference`, "Synthetic payment");
    await change(`${prefix} payment 1 date`, "2026-02-02");
    await change(`${prefix} payment 1 interest`, "500.28");
    await change(`${prefix} checked after the last edit`, "true");
    await change(`${prefix} assigned on`, "2026-02-02");
    await act(async () => root.render(<Harness key="replay" draft={saved()} />));
    expect(field(`${prefix} original note reference`)?.value).toBe("Synthetic note");
    expect(field(`${prefix} assigned on`)?.value).toBe("2026-02-02");
    expect(field(`${prefix} payment 1 reference`)?.value).toBe("Synthetic payment");
    expect(field(`${prefix} payment 1 date`)?.value).toBe("2026-02-02");
    expect(field(`${prefix} payment 1 interest`)?.value).toBe("500.28");
    expect(field(`${prefix} checked after the last edit`)?.value).toBe("");
  } finally { await dispose(); }
});

it("collects mixed-use records without changing the original Copy B proof", async () => {
  const { initial, root, field, change, Harness, saved, dispose } = vehicleRefundHarness();
  const original = initial.vehicleLoans[0]?.form1098Vli;
  if (!original) throw new Error("Missing original synthetic Copy B");
  original.sourceFactsConfirmed = true;
  const prefix = "Vehicle loan 1: Schedule C allocation";
  try {
    await act(async () => root.render(<Harness draft={initial} />));
    const add = [...document.querySelectorAll("button")].find(button => button.textContent === "Vehicle loan 1: Add Schedule C allocation records");
    if (!add) throw new Error("Missing vehicle allocation control");
    await act(async () => add.click());
    expect(field(`${prefix} borrower`)?.value).toBe("");
    expect(field(`${prefix} mileage record tax year`)?.value).toBe("");
    expect(field(`${prefix} business miles`)?.value).toBe("");
    await change(`${prefix} interest worksheet reference`, "Actual Schedule C worksheet");
    await change(`${prefix} mileage record tax year`, "2026");
    await change(`${prefix} business miles`, "4000");
    await change(`${prefix} checked after the last edit`, "true");
    await change(`${prefix} business miles`, "4001");
    await act(async () => root.render(<Harness key="replay" draft={saved()} />));
    expect(field(`${prefix} interest worksheet reference`)?.value).toBe("Actual Schedule C worksheet");
    expect(field(`${prefix} mileage record tax year`)?.value).toBe("2026");
    expect(field(`${prefix} business miles`)?.value).toBe("4001");
    expect(field(`${prefix} checked after the last edit`)?.value).toBe("");
    expect(saved().vehicleLoans[0]?.form1098Vli?.sourceFactsConfirmed).toBe(true);
  } finally { await dispose(); }
});

it("retains positive Box 5 evidence and requires reconfirmation after edits", async () => {
  const { initial, root, field, change, Harness, saved, dispose } = vehicleRefundHarness();
  const prefix = "Vehicle loan 1: Form 1098-VLI Box 5";
  try {
    await act(async () => root.render(<Harness draft={initial} />));
    expect(field(`${prefix} refund method`)).toBeUndefined();
    await change(`${prefix} refund or credit`, "123.45");
    expect(field(`${prefix} refund method`)?.value).toBe("");
    await change(`${prefix} refund method`, "cash_refund");
    expect(field(`${prefix} original tax year of recovered interest`)?.value).toBe("");
    await change(`${prefix} cash refund received`, "123.45");
    await change(`${prefix} prior payment source reference`, "2025 lender annual interest statement");
    await change(`${prefix} prior Schedule 1-A deduction`, "0.00");
    await change(`${prefix} loan and payment records match`, "true");
    await change(`${prefix} borrower paid the recovered interest and received the refund`, "true");
    await change(`${prefix} checked after the last edit`, "true");
    await change(`${prefix} refund or credit`, "123.46");
    await act(async () => root.render(<Harness key="replay" draft={saved()} />));
    expect(field(`${prefix} cash refund received`)?.value).toBe("123.45");
    expect(field(`${prefix} prior payment source reference`)?.value).toBe("2025 lender annual interest statement");
    expect(field(`${prefix} prior Schedule 1-A deduction`)?.value).toBe("0.00");
    expect(field(`${prefix} borrower paid the recovered interest and received the refund`)?.value).toBe("");
    expect(field(`${prefix} checked after the last edit`)?.value).toBe("");
    await change(`${prefix} refund method`, "loan_credit");
    expect(field(`${prefix} cash refund received`)).toBeUndefined();
    await change(`${prefix} refund method`, "cash_refund");
    expect(field(`${prefix} cash refund received`)?.value).toBe("123.45");
  } finally {
    await dispose();
  }
});

it("keeps cash and loan credit evidence separate through method switches", async () => {
  const { initial, root, field, change, Harness, saved, dispose } = vehicleRefundHarness();
  const form = "Vehicle loan 1: Form 1098-VLI";
  const prefix = `${form} Box 5`;
  const prior = () => saved().vehicleLoans[0].form1098Vli?.priorYearRefundProof;
  try {
    await act(async () => root.render(<Harness draft={initial} />));
    await change(`${prefix} refund or credit`, "123.45");
    await change(`${prefix} refund method`, "cash_refund");
    await change(`${prefix} cash receipt tax year`, "2026");
    await change(`${prefix} cash refund received`, "123.45");
    await change(`${prefix} cash refund source reference`, "2026 cash deposit record");
    await change(`${prefix} refund method`, "loan_credit");
    expect(field(`${prefix} credit application tax year`)?.value).toBe("");
    expect(field(`${prefix} cash received alongside the loan credit`)?.value).toBe("");
    expect(field(`${prefix} loan credit source reference`)?.value).toBe("");
    await change(`${prefix} credit application tax year`, "2026");
    await change(`${prefix} cash received alongside the loan credit`, "0.00");
    await change(`${prefix} loan credit source reference`, "2026 lender credit record");
    await change(`${prefix} credit applied to 2026 interest on the same loan`, "123.45");
    await change(`${prefix} borrower 2026 interest excluding the credit`, "676.80");
    await change(`${prefix} filed return history is complete`, "true");
    await change(`${prefix} loan and payment records match`, "true");
    await change(`${prefix} credit satisfied accrued 2026 interest and is included once in Box 1`, "true");
    await change(`${prefix} checked after the last edit`, "true");
    await change(`${form} checked after the last edit`, "true");
    await change(`${prefix} borrower 2026 interest excluding the credit`, "676.81");
    expect(prior()).toMatchObject({ method: "loan_credit", cashRefundReceived: "123.45", creditCashRefundReceived: "0.00",
      creditSourceReference: "2026 lender credit record", currentYearInterestCreditApplied: "123.45", borrowerInterestExcludingCredit: "676.81",
      currentYearInterestCreditIncludedInBox1Confirmed: null, sourceFactsConfirmed: null, filedReturnHistoryCompleteConfirmed: true });
    expect(saved().vehicleLoans[0].form1098Vli?.sourceFactsConfirmed).toBeNull();
    await change(`${prefix} credit satisfied accrued 2026 interest and is included once in Box 1`, "true");
    await change(`${prefix} refund method`, "cash_refund");
    expect(field(`${prefix} cash refund received`)?.value).toBe("123.45");
    expect(field(`${prefix} cash refund source reference`)?.value).toBe("2026 cash deposit record");
    await change(`${prefix} refund method`, "loan_credit");
    expect(field(`${prefix} credit applied to 2026 interest on the same loan`)?.value).toBe("123.45");
    expect(prior()).toMatchObject({ currentYearInterestCreditIncludedInBox1Confirmed: null, loanSourcesMatchConfirmed: null,
      borrowerBoreRecoveredPaymentConfirmed: null, filedReturnHistoryCompleteConfirmed: null, sourceFactsConfirmed: null });
    await change(`${prefix} credit satisfied accrued 2026 interest and is included once in Box 1`, "true");
    await change("Vehicle loan 1: Interest paid", "800.26");
    expect(prior()).toMatchObject({ currentYearInterestCreditIncludedInBox1Confirmed: null, borrowerInterestExcludingCredit: "676.81" });
    await change(`${prefix} filed return history is complete`, "true");
    await change("Vehicle loan 1: Lender", "Different lender");
    expect(prior()?.filedReturnHistoryCompleteConfirmed).toBeNull();
    await change("Vehicle loan 1: Owner", "primary");
    await change("Vehicle loan 1: Borrower qualification confirmed", "true");
    await change("Vehicle loan 1: Owner", "spouse");
    expect(saved().vehicleLoans[0].borrowerQualificationConfirmed).toBeNull();
  } finally {
    await dispose();
  }
});

it("collects and reconfirms actual 2026 Copy B without overwriting loan records", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  let latest: Schedule1AData | undefined;
  function Harness({ initial }: { initial?: Schedule1AData }) {
    const [data, setData] = useState(initial);
    return <Schedule1ASourceDetails data={data} onChange={next => { latest = next; setData(next); }} />;
  }
  function field(label: string) {
    const control = [...container.querySelectorAll("label")].find(entry => entry.querySelector(".guided-field-label")?.textContent === label)?.querySelector<HTMLInputElement | HTMLSelectElement>("input,select");
    if (!control) throw new Error(`Missing ${label}`);
    return control;
  }
  async function change(label: string, value: string) {
    const control = field(label);
    const select = control instanceof HTMLSelectElement;
    const setter = Object.getOwnPropertyDescriptor(select ? HTMLSelectElement.prototype : HTMLInputElement.prototype, "value")?.set;
    if (!setter) throw new Error(`Missing value setter for ${label}`);
    await act(async () => {
      setter.call(control, value);
      control.dispatchEvent(new Event(select ? "change" : "input", { bubbles: true }));
    });
  }
  async function click(label: string) {
    const button = [...container.querySelectorAll("button")].find(entry => entry.textContent === label);
    if (!button) throw new Error(`Missing ${label}`);
    await act(async () => button.click());
  }
  const prefix = "Vehicle loan 1: Form 1098-VLI";
  const confirmation = `${prefix} checked after the last edit`;
  try {
    await act(async () => root.render(<Harness />));
    await click("Add additional deduction worksheet");
    await click("Add vehicle loan interest");
    await change("Vehicle loan 1: Owner", "primary");
    await change("Vehicle loan 1: Interest paid", "400.25");
    expect(container.textContent).not.toContain("Add 2026 Form 1098-VLI");
    await change("Additional deductions: Source tax year", "2026");
    await click("Vehicle loan 1: Add 2026 Form 1098-VLI");
    expect(field(`${prefix} payer of record`).value).toBe("");
    expect(field(`${prefix} calendar year`).value).toBe("");
    expect(field(`${prefix} Box 3b is blank`).value).toBe("");
    await change(`${prefix} payer of record`, "primary");
    await change(`${prefix} calendar year`, "2026");
    await change(`${prefix} Box 1 interest`, "900.25");
    await change(`${prefix} direct interest payments by others`, "400.00");
    await change(`${prefix} borrower-paid interest reimbursed by others`, "100.00");
    await change(`${prefix} Box 5 refund or credit`, "0.00");
    await change(`${prefix} Box 3b is blank`, "false");
    await change(`${prefix} Box 3b lender acquisition date`, "2026-02-01");
    await change("Additional deductions: Sources checked after the last edit", "true");
    await change(confirmation, "true");
    expect(latest?.sourceFactsConfirmed).toBe(true);
    expect(latest?.vehicleLoans[0]).toMatchObject({ interestPaid: "400.25", form1098Vli: { lenderAcquisitionDate: "2026-02-01", lenderAcquisitionDateBlank: false, priorYearInterestRefund: "0.00", sourceFactsConfirmed: true } });
    await change("Vehicle loan 1: VIN", "1HGCM82633A004352");
    expect(latest?.sourceFactsConfirmed).toBeNull();
    expect(latest?.vehicleLoans[0]?.form1098Vli?.sourceFactsConfirmed).toBeNull();
    await change(confirmation, "true");
    await change(`${prefix} Box 1 interest`, "900.26");
    expect(field(confirmation).value).toBe("");
    const saved = structuredClone(latest);
    await act(async () => root.render(<Harness key="replay" initial={saved} />));
    expect(field(`${prefix} Box 1 interest`).value).toBe("900.26");
    expect(field(`${prefix} Box 3b lender acquisition date`).value).toBe("2026-02-01");
    expect(field(`${prefix} Box 5 refund or credit`).value).toBe("0.00");
    expect(field("Vehicle loan 1: Interest paid").value).toBe("400.25");
    await click("Vehicle loan 1: Remove Form 1098-VLI");
    expect(latest?.vehicleLoans[0]?.form1098Vli).toBeUndefined();
    expect(latest?.vehicleLoans[0]?.interestPaid).toBe("400.25");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
