/** Spec: state/oh-ordinary-senior-retiree-settlement.yaml. */
import { execFileSync } from "../../helpers/file-stdin-exec";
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
const worksheetPath = "forms/blank/2025/oh-unreimbursed-medical-worksheet.pdf";

function results(medicarePremiums: string, federalPension = "31000", federalAgi = "40600") {
  const income = calculateOhioOrdinarySeniorRetiree({ taxYear: 2025, dateOfBirth: "1956-01-15", federalPension,
    federalTaxableSocialSecurity: "9600", federalAgi, medicarePremiums, pensionOnAccountOfRetirement: true,
    priorLumpSumRetirementCredit: false, priorLumpSumDistributionCredit: false, otherOhioAdjustmentsOrCredits: false,
    onlyUnreimbursedSsaMedicare: true });
  const it1040 = calculateOhioOrdinarySeniorRetireeSettlement(income, account, true, "2026-12-03");
  return { income: income.lines, it1040, worksheet: income.medicalWorksheet };
}

it("prints both identified Ohio pages and the official adjustment and credit schedules", async () => {
  const packet = await renderOhioOrdinarySeniorRetireePaper({ template: await readFile(templatePath), ...results("2220"), identity });
  execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", [
    "tests/pdf/verify-oh-private-w2-cells.py", templatePath, "--senior-retiree",
  ], { input: packet });
});

it("prints physical line 44 and the nine cells on the required final 2025 medical worksheet", async () => {
  const { worksheet, ...state } = results("4000");
  expect(state.income.medicalDeduction.toFixed()).toBe("955");
  expect(state.it1040.line10_taxAfterCredits.toFixed()).toBe("116");
  const packet = await renderOhioOrdinarySeniorRetireePaper({
    template: await readFile(templatePath), ...state, identity,
    medicalWorksheet: { template: await readFile(worksheetPath), amounts: worksheet },
  });
  execFileSync(process.env.TAX_ENGINE_PDF_TEST_PYTHON ?? "python3", [
    "tests/pdf/verify-oh-private-w2-cells.py", templatePath, "--senior-retiree", "--medicare-worksheet", worksheetPath,
  ], { input: packet });
});

it("holds missing or mismatched worksheet evidence and changed paper details", async () => {
  const template = await readFile(templatePath);
  await expect(renderOhioOrdinarySeniorRetireePaper({ template, ...results("4000"), identity })).rejects.toThrow(/worksheet/);
  const worksheetTemplate = await readFile(worksheetPath);
  const { worksheet, ...state } = results("4000");
  await expect(renderOhioOrdinarySeniorRetireePaper({ template, ...state, identity,
    medicalWorksheet: { template: worksheetTemplate.subarray(20), amounts: worksheet },
  })).rejects.toThrow(/worksheet/);
  await expect(renderOhioOrdinarySeniorRetireePaper({ template, ...state, identity,
    medicalWorksheet: { template: worksheetTemplate, amounts: results("5500").worksheet },
  })).rejects.toThrow(/worksheet/);
  await expect(renderOhioOrdinarySeniorRetireePaper({ template, ...results("2220"),
    identity: { ...identity, telephone: "" } })).rejects.toThrow(/telephone/);
  await expect(renderOhioOrdinarySeniorRetireePaper({ template: template.subarray(20), ...results("2220"), identity })).rejects.toThrow(/revision/);
});

it("holds paper when independently rounded medical figures do not reconcile", async () => {
  const { worksheet, ...state } = results("4000", "31020", "40620");
  expect(state.income.medicalDeduction.toFixed()).toBe("954");
  await expect(renderOhioOrdinarySeniorRetireePaper({
    template: await readFile(templatePath), ...state, identity,
    medicalWorksheet: { template: await readFile(worksheetPath), amounts: worksheet },
  })).rejects.toThrow(/worksheet.*whole-dollar/i);
});
