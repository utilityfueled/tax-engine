/** Spec: state/oh-ordinary-senior-retiree-calculation.yaml. */
import { expect, it } from "vitest";
import { calculateOhioOrdinarySeniorRetiree } from "@/engine/state/oh-ordinary-senior-retiree-calculation.js";

const source = {
  taxYear: 2025,
  dateOfBirth: "1956-01-15",
  federalPension: "31000",
  federalTaxableSocialSecurity: "9600",
  federalAgi: "40600",
  medicarePremiums: "2220",
  pensionOnAccountOfRetirement: true,
  priorLumpSumRetirementCredit: false,
  priorLumpSumDistributionCredit: false,
  otherOhioAdjustmentsOrCredits: false,
  onlyUnreimbursedSsaMedicare: true,
};

it("transfers the reported federal lines and computes Ohio tax through line 10", () => {
  const result = calculateOhioOrdinarySeniorRetiree(source);
  expect(Object.fromEntries(Object.entries(result.lines).map(([line, amount]) => [line, amount.toFixed()]))).toEqual({
    federalAgi: "40600", socialSecurityDeduction: "9600", medicalDeduction: "0", deductions: "9600",
    ohioAgi: "31000", exemption: "2400", ohioTaxableIncome: "28600", taxBeforeCredits: "412",
    retirementCredit: "200", seniorCredit: "50", exemptionCredit: "20",
    nonrefundableCredits: "270", taxAfterCredits: "142",
  });
  expect(result.audit.find(line => line.form === "OH-IT-1040" && line.line === "10")?.value.toFixed()).toBe("142");
  expect(result.audit.find(line => line.form === "OH-SCHEDULE-ADJ" && line.line === "16")?.value.toFixed()).toBe("9600");
});

it("uses the unreimbursed Medicare threshold on federal AGI", () => {
  const atThreshold = calculateOhioOrdinarySeniorRetiree({ ...source, medicarePremiums: "3045" });
  expect(atThreshold.lines.medicalDeduction.toFixed()).toBe("0");
  expect(calculateOhioOrdinarySeniorRetiree({ ...source, medicarePremiums: "3045.49" }).lines.medicalDeduction.toFixed()).toBe("0");
  expect(calculateOhioOrdinarySeniorRetiree({ ...source, medicarePremiums: "3045.50" }).lines.medicalDeduction.toFixed()).toBe("1");
  const result = calculateOhioOrdinarySeniorRetiree({ ...source, medicarePremiums: "4000" });
  expect([result.lines.medicalDeduction, result.lines.deductions, result.lines.ohioAgi, result.lines.taxBeforeCredits,
    result.lines.taxAfterCredits].map(value => value.toFixed())).toEqual(["955", "10555", "30045", "386", "116"]);
  const worksheet = result.medicalWorksheet;
  expect([worksheet.premiumsDuringEligibility, worksheet.thresholdBaseAgi, worksheet.threshold,
    worksheet.thresholdedExpenses, worksheet.deduction].map(value => value.toFixed())).toEqual(["4000", "40600", "3045", "955", "955"]);
});

it("uses the whole-dollar bracket boundary and never turns unused credits into a refund", () => {
  const boundary = (pension: string) => calculateOhioOrdinarySeniorRetiree({
    ...source, federalAgi: pension, federalPension: pension, federalTaxableSocialSecurity: "0", medicarePremiums: "0",
  });
  expect(boundary("28450").lines.taxAfterCredits.toFixed()).toBe("0");
  expect(boundary("28450").lines.nonrefundableCredits.toFixed()).toBe("270");
  expect(boundary("28451").lines.taxAfterCredits.toFixed()).toBe("72");
  expect(boundary("32399").lines.exemptionCredit.toFixed()).toBe("20");
  expect(boundary("32400").lines.exemptionCredit.toFixed()).toBe("0");
});

it("holds unknown or incompatible current source facts", () => {
  for (const changed of [
    { taxYear: 2026 }, { dateOfBirth: "1961-01-01" }, { dateOfBirth: "1956-02-30" },
    { priorLumpSumRetirementCredit: true }, { priorLumpSumDistributionCredit: true },
    { priorLumpSumDistributionCredit: null }, { otherOhioAdjustmentsOrCredits: true },
    { onlyUnreimbursedSsaMedicare: false }, { medicarePremiums: "" },
    { pensionOnAccountOfRetirement: false }, { federalAgi: "40601" },
    { federalTaxableSocialSecurity: "9600.25" },
  ]) expect(() => calculateOhioOrdinarySeniorRetiree({ ...source, ...changed })).toThrow();
});
