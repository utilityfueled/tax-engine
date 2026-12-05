// @vitest-environment jsdom
/**
 * Spec: state/oh-guided-currency-blur.yaml. CurrencyField groups a confirmed amount such as 60000.25 as 60,000.25 when focus
 * leaves it. Tabbing through without typing is not an edit: each Ohio guided panel with a currency input behind a
 * confirmation must keep the saved draft and its confirmation, and write nothing (the PA lane's audit, 38738140, applied to
 * the Ohio panels). Fictional data only.
 */
import React, { act, useState, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OhioInterestDetails } from "@/components/guided-interview/ohio-interest-details";
import { OhioBusinessDetails } from "@/components/guided-interview/ohio-business-details";
import { OhioResidencyDetails } from "@/components/guided-interview/ohio-residency-details";
import { OhioResidentCreditDetails } from "@/components/guided-interview/ohio-resident-credit-details";
import { Ohio2026OrdinaryEmploymentDetails } from "@/components/guided-interview/ohio-2026-ordinary-employment-details";
import { OhioReciprocalWagesDetails } from "@/components/guided-interview/ohio-reciprocal-wages-details";
import { OhioSchoolDistrictDetails } from "@/components/guided-interview/ohio-school-district-details";
import { Ohio2026SchoolSourceDetails } from "@/components/guided-interview/ohio-2026-school-source-details";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import type { StateReturnData } from "@/lib/guided-interview-flow";
import { emptyOhioInterestAllocation, type OhioInterestAllocation } from "@/lib/guided-ohio-interest-facts";
import { emptyOhio2026OrdinaryEmploymentDraft, emptyOhioEmploymentOriginal, emptyOhioPaRefundOriginal, emptyOhio2026PaWithholdingRefundDraft,
  type Ohio2026OrdinaryEmploymentDraft } from "@/lib/guided-ohio-2026-ordinary-employment";
import { captureGuidedOhio2026SchoolOriginals, confirmGuidedOhio2026SchoolSource } from "@/lib/guided-ohio-2026-school-sources";
import { TaxYearInputSchema } from "@/models/inputs";
import { guidedResidentCreditFixture, required } from "../../fixtures/guided-oh-resident-credit-complete";
import { guidedReciprocalWageFixture } from "../../fixtures/guided-oh-reciprocal-wages-complete";
import { guidedSchoolDistrictFixture } from "../../fixtures/guided-oh-school-district-complete";
import { julyNativeFixture } from "../../fixtures/oh-business-part-year-header";
import { ohioPrivateMoverGuided, paperMoverIntoOhio } from "../../fixtures/oh-private-mover-guided";
import { enteredOhio2026SchoolDraft, ohio2026NativeOriginalFixture } from "../../fixtures/guided-oh-2026-school-native";
import { mountGuidedPanel } from "./guided-panel-dom";
import { OhioCurrencyField } from "@/components/guided-interview/ohio-currency-field";

const scrollTo = HTMLElement.prototype.scrollTo;
beforeEach(() => { HTMLElement.prototype.scrollTo = () => {}; });
afterEach(() => { HTMLElement.prototype.scrollTo = scrollTo; vi.useRealTimers(); });

/** A stateful parent that records every write the panel makes. */
function harness<T>(initial: T, render: (data: T, onChange: (next: T) => void) => ReactNode) {
  const log = { latest: initial, writes: 0 };
  function Harness() {
    const [data, setData] = useState(initial);
    return <>{render(data, next => { log.latest = next; log.writes++; setData(next); })}</>;
  }
  return { log, element: <Harness /> };
}

/** Focus and leave every currency input without typing; the panel must write nothing. */
async function tabThroughAmounts<T>(initial: T, render: (data: T, onChange: (next: T) => void) => ReactNode) {
  const { log, element } = harness(structuredClone(initial), render);
  const panel = await mountGuidedPanel(element);
  try {
    const inputs = [...panel.container.querySelectorAll<HTMLInputElement>("input.guided-input-currency")];
    // At least one confirmed amount of 1,000 or more is saved ungrouped, so the field regroups it on blur.
    expect(inputs.some(input => /^-?\d{4,}(?:\.\d+)?$/u.test(input.value)), "an ungrouped amount of 1,000 or more").toBe(true);
    for (const input of inputs) {
      await act(async () => { input.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
      await act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    }
    expect(log.writes).toBe(0);
    expect(log.latest).toEqual(initial);
    return inputs.length;
  } finally {
    await panel.dispose();
  }
}

it("OH interest panel keeps a confirmed issuer allocation and its confirmation when tabbed through", async () => {
  const confirmed: OhioInterestAllocation = { ...emptyOhioInterestAllocation, taxYear: "2025", sourceReference: "FICTIONAL-ISSUER-STATEMENT",
    federalTaxExemptInterest: "1500.25", nonOhioStateLocalInterest: "1000.25", ohioStateLocalInterest: "500", otherInterestExemptFromOhio: "0",
    federalInterestTaxableByOhio: "0", sourceFactsConfirmed: true };
  await tabThroughAmounts(confirmed, (data, onChange) => <OhioInterestDetails data={data} onChange={next => { if (next) onChange(next); }} />);
});

it("OH business panel keeps confirmed property, payroll and receipt amounts and its confirmation when tabbed through", async () => {
  const f = julyNativeFixture();
  const confirmed = { ...structuredClone(f.entered), sourceFactsConfirmed: true as const };
  await tabThroughAmounts(confirmed, (data, onChange) =>
    <OhioBusinessDetails data={data} residency={f.residency} originalInput={f.input} onChange={onChange} />);
});

/** Before confirmation the regroup is saved as before (Codex's oh-business-native journey pins the grouped text). */
async function blurAll<T>(initial: T, render: (data: T, onChange: (next: T) => void) => ReactNode) {
  const { log, element } = harness(structuredClone(initial), render);
  const panel = await mountGuidedPanel(element);
  try {
    for (const input of panel.container.querySelectorAll<HTMLInputElement>("input.guided-input-currency")) {
      await act(async () => { input.dispatchEvent(new FocusEvent("focusin", { bubbles: true })); });
      await act(async () => { input.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); });
    }
    return log;
  } finally {
    await panel.dispose();
  }
}

it("OH business and interest panels save the grouped text on blur before confirmation, as before", async () => {
  const f = julyNativeFixture();
  const entered = { ...structuredClone(f.entered), sourceFactsConfirmed: null };
  const property = required(entered.facts.businesses[0]).property;
  property.ownedBeginning = { ohio: "10000", everywhere: "20000" };
  const business = await blurAll(entered, (data, onChange) =>
    <OhioBusinessDetails data={data} residency={f.residency} originalInput={f.input} onChange={onChange} />);
  expect(required(business.latest.facts.businesses[0]).property.ownedBeginning).toEqual({ ohio: "10,000", everywhere: "20,000" });
  expect(business.latest.sourceFactsConfirmed).toBeNull();
  const interest = await blurAll<OhioInterestAllocation>({ ...emptyOhioInterestAllocation, taxYear: "2025", federalTaxExemptInterest: "1500.25" },
    (data, onChange) => <OhioInterestDetails data={data} onChange={next => { if (next) onChange(next); }} />);
  expect(interest.latest.federalTaxExemptInterest).toBe("1,500.25");
});

it("OH residency panel keeps confirmed owner amounts and its confirmation when tabbed through", async () => {
  const state = ohioPrivateMoverGuided(paperMoverIntoOhio);
  const input = TaxYearInputSchema.parse(required(buildTaxInputFromGuidedData(state)));
  const confirmed = required(state.sectionData["state-return"]?.ohioResidency);
  expect(confirmed.sourceFactsConfirmed).toBe(true);
  await tabThroughAmounts(confirmed, (data, onChange) =>
    <OhioResidencyDetails data={data} filingStatus="single" taxYear={2025} originalInput={input} onChange={next => { if (next) onChange(next); }} />);
});

it("OH resident credit panel keeps the confirmed other-state amounts and its confirmation when tabbed through", async () => {
  const f = guidedResidentCreditFixture("distinct");
  const confirmed = structuredClone(f.draft) as unknown as NonNullable<React.ComponentProps<typeof OhioResidentCreditDetails>["data"]>;
  await tabThroughAmounts(confirmed, (data, onChange) =>
    <OhioResidentCreditDetails data={data} residency={f.residency} payments={f.payments} originalInput={f.input} onChange={onChange} />);
});

it("OH resident credit payment edit updates only the edited path", async () => {
  const fixture = guidedResidentCreditFixture("distinct");
  const draft = fixture.draft as unknown as NonNullable<React.ComponentProps<typeof OhioResidentCreditDetails>["data"]>;
  const previous = structuredClone(draft);
  const { log, element } = harness(draft, (data, onChange) =>
    <OhioResidentCreditDetails data={data} residency={fixture.residency} payments={fixture.payments}
      originalInput={fixture.input} onChange={onChange} />);
  const panel = await mountGuidedPanel(element);
  try {
    await panel.change("Virginia completed account payment 2 source reference", "FICTIONAL-EDITED-PAYMENT");
    const payments = required(log.latest.completedAccount.payments);
    const originalPayments = required(draft.completedAccount.payments);
    expect(log.writes).toBe(1);
    expect(log.latest.sourceFactsConfirmed).toBeNull();
    expect(required(payments[1]).sourceReference).toBe("FICTIONAL-EDITED-PAYMENT");
    expect(required(payments[1]).transactionOriginals).toBe(required(originalPayments[1]).transactionOriginals);
    expect(payments[0]).toBe(originalPayments[0]);
    expect(log.latest.completedAccount.refunds).toBe(draft.completedAccount.refunds);
    expect(log.latest.filedReturn).toBe(draft.filedReturn);
    expect(log.latest.originalFederalSources).toBe(draft.originalFederalSources);
    expect(draft).toEqual(previous);
  } finally {
    await panel.dispose();
  }
});

it("OH 2026 employment panel keeps confirmed payroll and PA refund amounts and its confirmation when tabbed through", async () => {
  // The panel's own edit clears `confirmation`; a stand-in confirmation string is enough to see whether a write happens.
  const employer = { ...emptyOhioEmploymentOriginal(), w2Index: 0, sourceReference: "FICTIONAL-2026-EMPLOYER", sourceTaxYear: "2026", accountHolder: "primary",
    employerTin: "90-7000901", employerName: "Fictional Corporation 1", entityType: "c_corporation", ordinaryEmployeeCompensationConfirmed: true,
    allServiceAndPaymentPeriodsIncludedConfirmed: true,
    serviceRows: [{ sourceId: "FICTIONAL-2026-PAYROLL", sourceReference: "FICTIONAL-2026-PAYROLL-ORIGINAL", from: "2026-01-01", to: "2026-12-31",
      paymentDate: "2026-12-31", serviceState: "OH", wages: "50000.25" }] } as Ohio2026OrdinaryEmploymentDraft["employmentOriginals"][number];
  const refund = emptyOhio2026PaWithholdingRefundDraft();
  refund.originals = [{ ...emptyOhioPaRefundOriginal(), w2Index: 0, sourceReference: "FICTIONAL-PA-ROW", paWithheld: "1535.01",
    employeeCompensationOnlyConfirmed: true, paServicesWhileOhioResidentConfirmed: true }];
  refund.claim = { ...refund.claim, sourceTaxYear: "2026", sourceReference: "FICTIONAL-PA-40", residency: "nonresident", status: "will_file",
    refundRequested: "1535.01" };
  const confirmed: Ohio2026OrdinaryEmploymentDraft = { ...emptyOhio2026OrdinaryEmploymentDraft(), sourceReference: "FICTIONAL-2026-INVENTORY",
    employmentOriginals: [employer], paWithholdingRefund: refund, confirmation: "FICTIONAL-CONFIRMATION-DIGEST" };
  const count = await tabThroughAmounts(confirmed, (draft, onChange) => {
    const data: StateReturnData = { stateEstimatedPayments: [], additionalStateWithholding: "", ohio2026OrdinaryEmployment: draft };
    return <Ohio2026OrdinaryEmploymentDetails originalInput={null} data={data} onChange={next => { if (next) onChange(next); }} />;
  });
  expect(count).toBe(3);
});

it("OH reciprocal wages panel keeps the confirmed payroll amounts and its confirmation when tabbed through", async () => {
  const f = guidedReciprocalWageFixture();
  expect(f.draft.sourceFactsConfirmed).toBe(true);
  await tabThroughAmounts(f.draft, (data, onChange) =>
    <OhioReciprocalWagesDetails originalInput={f.original} ohioResidency={f.residency} ohioPayments={f.payments} data={data} taxYear={2025}
      onChange={next => { if (next) onChange(next); }} />);
});

it("OH school district panel keeps the confirmed SD 100 amounts and its confirmation when tabbed through", async () => {
  // The estimated-payment cohort carries receipts of 1,000 or more.
  // Its saved amounts are under 1,000 (400 and four receipts of 100), so the saved draft scales them to 4,000 and 1,000:
  // the panel renders the stored draft as saved and does not recalculate on render.
  const f = guidedSchoolDistrictFixture("estimates");
  const confirmed = structuredClone(f.draft);
  confirmed.payments.account.estimatedPaymentsCredited = "4000";
  for (const row of confirmed.payments.paymentRows) { row.amount = "1000"; row.original.amount = "1000"; }
  expect(confirmed.sourceFactsConfirmed).toBe(true);
  await tabThroughAmounts(confirmed, (data, onChange) =>
    <OhioSchoolDistrictDetails originalInput={f.original} ohioResidency={f.data.ohioResidency} ohioPayments={f.data.ohioPayments} data={data} taxYear={2025}
      onChange={next => { if (next) onChange(next); }} />);
});

it("OH 2026 school source panel keeps the confirmed settlement amounts and its confirmation when tabbed through", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 2, 2, 12));
  const f = ohio2026NativeOriginalFixture();
  const confirmed = confirmGuidedOhio2026SchoolSource(f.baseInput, captureGuidedOhio2026SchoolOriginals(f.baseInput, enteredOhio2026SchoolDraft()));
  await tabThroughAmounts(confirmed, (data, onChange) =>
    <Ohio2026SchoolSourceDetails originalInput={f.baseInput} data={data} onChange={next => { if (next) onChange(next); }} />);
});

// Independent reviewer D2 (applied by the PA lane): once confirmed, only a change between two valid groupings of the same
// amount is dropped. A pasted invalid "1,0000" is corrected by typing "10000"; before confirmation every change is saved.
it("OH currency field saves a correction of an invalid grouping and drops only a regroup of a valid confirmed amount", async () => {
  const writes: string[] = [];
  function Field({ initial, confirmed }: { initial: string; confirmed: boolean }) {
    const [value, setValue] = useState(initial);
    return <OhioCurrencyField label="Amount" confirmed={confirmed} value={value} onChange={next => { writes.push(next); setValue(next); }} />;
  }
  for (const [confirmed, initial, typed, expected] of [
    [true, "1,0000", "10000", ["10000"]],
    [true, "60000.25", "60,000.25", []],
    [true, "1,000", "1,000,", ["1,000,"]],
    [false, "60000.25", "60,000.25", ["60,000.25"]],
  ] as const) {
    writes.length = 0;
    const panel = await mountGuidedPanel(<Field initial={initial} confirmed={confirmed} />);
    try {
      await panel.change("Amount", typed);
      expect(writes, `${String(confirmed)} ${initial} -> ${typed}`).toEqual(expected);
    } finally {
      await panel.dispose();
    }
  }
});
