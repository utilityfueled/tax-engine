/** Spec: spec/state/oh-late-ordinary-w2-refund.yaml. */
import { expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { calculateOhioResidentReturnFromFederal } from "@/engine/state/oh-engine.js";
import { buildOhioResidentReturnInput } from "@/engine/state/oh-input-adapter.js";
import { calculateOhioResidentReturn } from "@/engine/state/oh-return.js";
import { buildOhioPaymentSource } from "@/engine/state/oh-payment-source.js";
import { lateW2RefundAccount } from "@/engine/state/oh-late-ordinary-w2-refund.js";
import type { TaxYearInput } from "@/models/inputs.js";
import { ohioOrdinaryResidentOneW2Fixture } from "../../fixtures/oh-ordinary-official-review.js";
import { actualOhioPayment } from "../../fixtures/oh-payments.js";

function late(when = "2026-12-02") {
  const input = ohioOrdinaryResidentOneW2Fixture();
  input.ohioPayments.currentTiming = { kind: "expected", expectedDate: when, asOfDate: when };
  input.ohioReturnHeaderSources.originalOhioPaymentSources = structuredClone(input.ohioPayments);
  return input;
}
function run(input: ReturnType<typeof late>) {
  return calculateOhioResidentReturnFromFederal({ taxInput: input, federalResult: calculateFederalTax(input) });
}

it("holds additional original sources even when federal AGI equals wages", () => {
  const originals: Partial<TaxYearInput>[] = [
    { childTaxCredit: { bonaFidePuertoRicoResident: true, puertoRicoExcludedIncome: "250" } },
    { donations: [{ organization: "Fictional food bank", qualifiedOrganization: true, type: "cash", recipientCategory: "fifty-percent",
      dateOfDonation: "2025-11-03", amount: "250" }] },
    { scheduleBPartThree: { hasForeignAccounts: true, fbarRequired: false, hasForeignTrust: false } },
  ];
  for (const additional of originals) {
    const input = { ...late(), ...additional };
    const { scheduleBPartThree: _foreignQuestions, ...paymentSnapshot } = additional;
    Object.assign(input.ohioPayments.originalFederalSources, paymentSnapshot);
    expect(calculateFederalTax(input).agi.toFixed()).toBe("35000");
    expect(() => buildOhioPaymentSource(input, input.ohioPayments)).toThrow(/late|refund/i);
  }
});

it("uses the actual late original filing date for a withholding-only resident refund", () => {
  for (const when of ["2026-04-16", "2026-12-02", "2030-04-15"]) {
    const input = late(when);
    const payment = buildOhioPaymentSource(input, input.ohioPayments);
    expect(payment.valuationDate).toBe(when);
    expect(payment.asOfDate).toBe(when);
    const { it1040 } = run(input);
    expect(it1040.line13_totalLiability.toFixed()).toBe("522");
    expect(it1040.line14_ohioWithholding.toFixed()).toBe("600");
    expect(it1040.line21_latePaymentInterest.toFixed()).toBe("0");
    expect(it1040.line26_refund.toFixed()).toBe("78");
  }
});

it("holds late dates and settlements outside the wage refund case", () => {
  expect(() => run(late("2030-04-16"))).toThrow(/payment|refund/i);
  for (const change of [{ outgoingCarryforward: "1" }, { donations: "1" }, { useTax: "1" }]) {
    const input = late();
    Object.assign(input.ohioPayments.balanceFacts, change);
    expect(() => buildOhioPaymentSource(input, input.ohioPayments)).toThrow(/payment|refund/i);
  }
  const input = late();
  const ledger = buildOhioResidentReturnInput(input, calculateFederalTax(input));
  for (const withholding of ["522", "521", "523"]) {
    expect(() => calculateOhioResidentReturn({ ...ledger, ohioWithholding: withholding })).toThrow(/payment|refund|remaining/i);
  }
  expect(() => calculateOhioResidentReturn({ ...ledger, residency: undefined })).toThrow(/resident|payment|refund|source/i);
  Object.assign(input.ohioPayments, { paymentRows: [actualOhioPayment(input)] });
  expect(() => buildOhioPaymentSource(input, input.ohioPayments)).toThrow(/payment|refund/i);
});

it("keeps unsupported schedules and unreconciled overtime out of the late wage refund", () => {
  const input = late();
  const wages = input.w2s[0].wages;
  const overtime = { owner: "primary" as const, compensationSourceId: "formW2:0", qualifiedPremium: "1000", reportedCompensation: wages,
    compensationExcludedFromWages: "0", requiredByFlsa: true, reportingSourceReference: "2025 employer overtime statement" };
  const worksheet = { sourceTaxYear: 2025, allSourcesIncluded: true, sourceFactsConfirmed: true, sourceReference: "2025 payroll records",
    primarySsnEligible: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0",
    overtime: [overtime], employeeTips: [], businessTips: [], vehicleLoans: [], seniorOwners: [] };
  expect(lateW2RefundAccount({ ...input, schedule1A: worksheet }, input.ohioPayments)).toBe(true);
  for (const change of [{ sourceTaxYear: 2026 }, { overtime: [overtime, overtime] }, { overtime: [{ ...overtime, reportedCompensation: "34999.99" }] },
    { overtime: [{ ...overtime, compensationExcludedFromWages: "1" }] }, { overtime: [{ ...overtime, compensationSourceId: "formW2:1" }] },
    { overtime: [{ ...overtime, requiredByFlsa: false }] }]) {
    expect(lateW2RefundAccount({ ...input, schedule1A: { ...worksheet, ...change } }, input.ohioPayments)).toBe(false);
  }
});

it("uses the resident refund method for a late Ohio return with Pennsylvania withholding", () => {
  const input = late("2026-12-03");
  const source = input.w2s[0]!.stateLocalSources!;
  source.stateReporting = "multiple";
  source.stateRows.push({ ...source.stateRows[0]!, state: "PA", printedRow: 2,
    employerStateID: "00000001", withheld: "1074.50", sourceReference: "Pennsylvania row of the same W-2" });
  const { ohioResidency, ohioPayments, ohioReturnHeaderSources, ...federal } = input;
  ohioResidency.originalFederalSources = structuredClone(federal);
  ohioPayments.originalFederalSources = structuredClone(federal);
  ohioReturnHeaderSources.originalFederalSources = structuredClone(federal);
  ohioReturnHeaderSources.originalOhioResidencySources = structuredClone(ohioResidency);
  ohioReturnHeaderSources.originalOhioPaymentSources = structuredClone(ohioPayments);

  expect(buildOhioPaymentSource(input, ohioPayments).methodVersion).toBe("ohio-2025-late-original-w2-refund");
  const { it1040 } = run(input);
  expect(it1040.line13_totalLiability.toFixed()).toBe("522");
  expect(it1040.line14_ohioWithholding.toFixed()).toBe("600");
  expect(it1040.line21_latePaymentInterest.toFixed()).toBe("0");
  expect(it1040.line26_refund.toFixed()).toBe("78");
});
