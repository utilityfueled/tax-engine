// Spec: spec/federal/schedule-a-medical-receipt-2026.yaml
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateForm172ItemizedSources } from "@/engine/forms/form-172-itemized-sources.js";
import { calculateScheduleA } from "@/engine/schedules/schedule-a.js";
import { getConstants } from "@/models/constants.js";
import { FEDERAL_2026_CONSTANTS } from "@/models/federal-2026-indexed.js";
import { TaxYearInputSchema } from "@/models/inputs.js";
import { d } from "@/utils/decimal.js";
import { medicalReceipt2026 } from "../../fixtures/medical-receipt-2026.js";
import { simpleW2Fixture } from "../../fixtures/simple-w2.js";

vi.mock("@/models/constants.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/models/constants.js")>();
  const { FEDERAL_2026_CONSTANTS } = await import("@/models/federal-2026-indexed.js");
  return { ...original, getConstants: (year: number) => year === 2026 ? FEDERAL_2026_CONSTANTS : original.getConstants(year) };
});

const scheduleA = { medicalExpenses: "20000", personalPropertyTaxes: "16500" };
function fixture(source: object | undefined = medicalReceipt2026, retained: { medicalExpenses?: string; personalPropertyTaxes: string } = scheduleA, year = 2026) {
  return TaxYearInputSchema.parse({ ...simpleW2Fixture, taxpayer: { ...simpleW2Fixture.taxpayer, taxYear: year },
    deductionElection: "itemized", scheduleA: { ...retained, medicalReceipt: source },
  });
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 29, 12));
});
afterEach(() => vi.useRealTimers());

it("uses the actual net medical payment in the 2026 federal computation", () => {
  const result = calculateFederalTax(fixture(), { asOfDate: "2026-11-29" });
  expect.soft(result.itemizedDeductions?.toFixed()).toBe("16500");
  expect.soft(result.taxableIncome.toFixed()).toBe("68500");
  expect.soft(result.totalTax.toFixed()).toBe("9788");
  const worksheet = calculateScheduleA(fixture(), d("85000"), "single", FEDERAL_2026_CONSTANTS);
  const line1 = worksheet.lines.find(line => line.form === "Sched A" && line.line === "1");
  expect.soft(line1?.value.toFixed()).toBe("5000");
  expect.soft(line1?.inputs["Same-year insurance reimbursement"]?.toString()).toBe("15000");
  expect.soft(worksheet.medicalDeduction.toFixed()).toBe("0");
  expect(JSON.stringify(worksheet.lines)).not.toContain(medicalReceipt2026.receiptReference);
});

it("holds unconfirmed or unobserved 2026 amounts and preserves the 2025 aggregate", () => {
  const missing = TaxYearInputSchema.parse({ ...fixture(), scheduleA });
  expect.soft(() => calculateFederalTax(missing)).toThrow(/medical receipt/i);
  expect.soft(() => calculateScheduleA(missing, d("85000"), "single", FEDERAL_2026_CONSTANTS)).toThrow(/medical receipt/i);
  expect.soft(() => calculateFederalTax(fixture(), { asOfDate: "2026-11-28" })).toThrow(/medical receipt.*as-of date/i);
  expect.soft(() => calculateFederalTax(fixture(), { asOfDate: "2026-11-30" })).toThrow(/medical receipt.*valid.*as-of date/i);
  expect.soft(() => calculateFederalTax(fixture(), { asOfDate: "2026-11-31" })).toThrow(/medical receipt.*valid.*as-of date/i);
  expect.soft(() => calculateFederalTax(fixture({ ...medicalReceipt2026, paidOn: "2026-11-30", reimbursement: { received: false } }))).toThrow(/medical receipt.*as-of date/i);
  expect.soft(() => calculateFederalTax(fixture({ ...medicalReceipt2026, paidOn: "2026-11-29", reimbursement: { ...medicalReceipt2026.reimbursement, receivedOn: "2026-11-28" } }))).toThrow(/medical receipt.*on or after/i);
  expect.soft(() => calculateFederalTax(fixture(medicalReceipt2026, { ...scheduleA, medicalExpenses: "4999.99" }))).toThrow(/medical receipt.*reconcile/i);
  expect.soft(() => calculateFederalTax(fixture({ ...medicalReceipt2026, reimbursement: { ...medicalReceipt2026.reimbursement, amount: "20000.01" } }))).toThrow(/medical receipt.*exceed/i);
  for (const bad of [
    { paidOn: "2026-02-29" }, { paidOn: "2025-12-31" }, { receiptReference: "" },
    { ownCarePaidAfterTaxConfirmed: false }, { completeNonoverlappingExpenseConfirmed: undefined },
    { reimbursement: undefined }, { reimbursement: { received: false, amount: "10" } },
    { reimbursement: { ...medicalReceipt2026.reimbursement, insurerPaidTaxpayerForReceiptConfirmed: false } },
    { reimbursement: { ...medicalReceipt2026.reimbursement, receivedOn: "2027-01-01" } },
  ]) expect.soft(() => fixture({ ...medicalReceipt2026, ...bad })).toThrow();
  const old = TaxYearInputSchema.parse({ ...simpleW2Fixture, scheduleA });
  expect(calculateScheduleA(old, d("85000"), "single", getConstants(2025), { medicalExpenses: d("20000") }).medicalDeduction.toFixed()).toBe("13625");
});

it("holds unobserved receipts in the direct worksheet and Form 172 replay", () => {
  const agi = d("20000");
  const input = fixture(medicalReceipt2026, { personalPropertyTaxes: "0" });
  const worksheet = calculateScheduleA(input, agi, "single", FEDERAL_2026_CONSTANTS);
  expect(() => calculateScheduleA(input, agi, "single", FEDERAL_2026_CONSTANTS, { medicalReceiptAsOfDate: "2026-11-28" })).toThrow(/medical receipt.*as-of date/i);
  const replay = { agi, scheduleA: worksheet, deductionAmount: d("3500"), investmentIncome: d("0"), alternativeTaxPrivateActivityInterest: d("0") };
  expect(calculateForm172ItemizedSources(input, replay).regular.toFixed()).toBe("3500");
  expect(() => calculateForm172ItemizedSources(fixture(medicalReceipt2026, { medicalExpenses: "0", personalPropertyTaxes: "0" }), replay)).toThrow(/medical receipt.*reconcile/i);
  vi.setSystemTime(new Date(2026, 10, 28, 12));
  expect(() => calculateForm172ItemizedSources(input, replay)).toThrow(/medical receipt.*as-of date/i);
});

it("distinguishes a missing saved total from an explicit zero", () => {
  const blank = fixture(medicalReceipt2026, { personalPropertyTaxes: "16500" });
  expect.soft(blank.scheduleA?.medicalExpenses).toBeUndefined();
  expect.soft(calculateFederalTax(blank).totalTax.toFixed()).toBe("9788");
  const recordedZero = fixture(medicalReceipt2026, { ...scheduleA, medicalExpenses: "0.00" });
  expect.soft(recordedZero.scheduleA?.medicalExpenses).toBe("0.00");
  expect.soft(() => calculateFederalTax(recordedZero)).toThrow(/medical receipt.*reconcile/i);
  const fullyReimbursed = { ...medicalReceipt2026, reimbursement: { ...medicalReceipt2026.reimbursement, amount: medicalReceipt2026.grossPaid } };
  expect(calculateFederalTax(fixture(fullyReimbursed, { ...scheduleA, medicalExpenses: "0" })).totalTax.toFixed()).toBe("9788");
});

it("uses exact cents and keeps known zero and full reimbursement distinct", () => {
  for (const [reimbursement, net] of [
    [{ received: false }, "20000.1"],
    [{ ...medicalReceipt2026.reimbursement, amount: "20000.10" }, "0"],
    [{ ...medicalReceipt2026.reimbursement, amount: "15000.03" }, "5000.07"],
  ] as const) {
    const source = { ...medicalReceipt2026, grossPaid: "20000.10", reimbursement };
    const result = calculateScheduleA(fixture(source, { ...scheduleA, medicalExpenses: net }), d("0"), "single", FEDERAL_2026_CONSTANTS);
    expect.soft(result.medicalDeduction.toFixed()).toBe(net);
  }
});
