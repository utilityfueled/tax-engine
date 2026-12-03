/** Spec: state/oh-ordinary-senior-retiree-settlement.yaml. */
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { calculateOhioOrdinarySeniorRetiree } from "@/engine/state/oh-ordinary-senior-retiree-calculation";
import { calculateOhioOrdinarySeniorRetireeSettlement } from "@/engine/state/oh-ordinary-senior-retiree-settlement";
import { renderOhioOrdinarySeniorRetireePaper } from "@/pdf/ordinary-senior-retiree-paper-oh1040";

const identity = {
  firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111223333",
  street: "456 Main St", city: "Amanda", state: "OH", zip: "43102", telephone: "7405550174",
  districtCode: "2301", county: "Fairfield",
};
const account = { taxYear: 2025, sourceReference: "Fictional annual account history", observationDate: "2026-12-03",
  estimatedPayments: "0", extensionPayments: "0", appliedPriorOverpayment: "0",
  originalReturnAndNoOtherActivityConfirmed: true, payElectronicallyWithReturn: true };
const templatePath = "forms/blank/2025/oh-it1040-bundle.pdf";

function results(medicarePremiums: string) {
  const income = calculateOhioOrdinarySeniorRetiree({ taxYear: 2025, dateOfBirth: "1956-01-15", federalPension: "31000",
    federalTaxableSocialSecurity: "9600", federalAgi: "40600", medicarePremiums, pensionOnAccountOfRetirement: true,
    priorLumpSumRetirementCredit: false, priorLumpSumDistributionCredit: false, otherOhioAdjustmentsOrCredits: false,
    onlyUnreimbursedSsaMedicare: true });
  const it1040 = calculateOhioOrdinarySeniorRetireeSettlement(income, account, true, "2026-12-03");
  return { income: income.lines, it1040 };
}

it("prints both identified Ohio pages and the official adjustment and credit schedules", async () => {
  const packet = await renderOhioOrdinarySeniorRetireePaper({ template: await readFile(templatePath), ...results("2220"), identity });
  execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", [
    "tests/pdf/verify-oh-private-w2-cells.py", templatePath, "--senior-retiree",
  ], { input: packet });
});

it("holds a required medical worksheet and changed or inapplicable paper details", async () => {
  const template = await readFile(templatePath);
  await expect(renderOhioOrdinarySeniorRetireePaper({ template, ...results("4000"), identity })).rejects.toThrow(/worksheet/);
  await expect(renderOhioOrdinarySeniorRetireePaper({ template, ...results("2220"),
    identity: { ...identity, telephone: "" } })).rejects.toThrow(/telephone/);
  await expect(renderOhioOrdinarySeniorRetireePaper({ template: template.subarray(20), ...results("2220"), identity })).rejects.toThrow(/revision/);
});
