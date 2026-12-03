/** Spec: state/oh-ordinary-senior-retiree-settlement.yaml. */
import { expect, it } from "vitest";
import { calculateOhioOrdinarySeniorRetiree } from "@/engine/state/oh-ordinary-senior-retiree-calculation.js";
import { calculateOhioOrdinarySeniorRetireeSettlement } from "@/engine/state/oh-ordinary-senior-retiree-settlement.js";

function income(pension = 31000) {
  return calculateOhioOrdinarySeniorRetiree({
    taxYear: 2025, dateOfBirth: "1956-01-15", federalPension: String(pension), federalTaxableSocialSecurity: "9600",
    federalAgi: String(pension + 9600), medicarePremiums: "2220", pensionOnAccountOfRetirement: true,
    priorLumpSumRetirementCredit: false, priorLumpSumDistributionCredit: false, otherOhioAdjustmentsOrCredits: false,
    onlyUnreimbursedSsaMedicare: true,
  });
}
const date = "2026-12-03";
const account = {
  sourceReference: "Fictional Ohio IT account activity and notices", observationDate: date, taxYear: 2025,
  estimatedPayments: "0", extensionPayments: "0", appliedPriorOverpayment: "0",
  originalReturnAndNoOtherActivityConfirmed: true, payElectronicallyWithReturn: true,
};
it("fills annual IT 1040 lines for a same-day electronic payment", () => {
  const it1040 = calculateOhioOrdinarySeniorRetireeSettlement(income(), account, true, date);
  expect([it1040.line10_taxAfterCredits, it1040.line11_underpaymentPenalty, it1040.line14_ohioWithholding,
    it1040.line15_estimatedPayments, it1040.line20_taxDue, it1040.line21_latePaymentInterest, it1040.line22_totalAmountDue,
    it1040.line26_refund].map(value => value.toFixed()))
    .toEqual(["142", "0", "0", "0", "142", "6", "148", "0"]);
});

it("holds missing account records, payments and other penalties or dates", () => {
  for (const edit of [
    { sourceReference: "" }, { observationDate: "2026-12-02" }, { taxYear: 2026 }, { estimatedPayments: "" },
    { estimatedPayments: "1" }, { extensionPayments: "0.01" }, { appliedPriorOverpayment: "8" },
    { originalReturnAndNoOtherActivityConfirmed: null }, { payElectronicallyWithReturn: false },
  ]) expect(() => calculateOhioOrdinarySeniorRetireeSettlement(income(), { ...account, ...edit }, true, date)).toThrow();
  expect(() => calculateOhioOrdinarySeniorRetireeSettlement(income(), account, false, date)).toThrow(/withholding/);
  expect(() => calculateOhioOrdinarySeniorRetireeSettlement(income(), { ...account, observationDate: "2027-01-01" }, true, "2027-01-01")).toThrow();
});

it("uses the $500 principal cutoff independently of late interest", () => {
  expect(calculateOhioOrdinarySeniorRetireeSettlement(income(43054), account, true, date).line22_totalAmountDue.toFixed()).toBe("522");
  expect(() => calculateOhioOrdinarySeniorRetireeSettlement(income(43055), account, true, date)).toThrow(/500/);
  const timely = "2026-04-15";
  expect(calculateOhioOrdinarySeniorRetireeSettlement(income(), { ...account, observationDate: timely }, true, timely)
    .line22_totalAmountDue.toFixed()).toBe("142");
  expect(calculateOhioOrdinarySeniorRetireeSettlement(income(27000), { ...account, payElectronicallyWithReturn: false }, true, date)
    .line22_totalAmountDue.toFixed()).toBe("0");
});
