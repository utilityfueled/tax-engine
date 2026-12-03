// Spec: spec/federal/form-1040-ordinary-reported-wages.yaml
import { expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { reportedOrdinaryWageResult } from "@/engine/forms/form-1040-ordinary-reported-wages.js";
import { fillForm1040, FORM_1040_FIELDS } from "@/pdf/mappings/2025/fill-form-1040.js";
import { simpleW2Fixture } from "../fixtures/simple-w2";
import { printed1040Amount, printedRows } from "./printed-page-text";

it.each([
  ["35000.49", "249.49", "2000.49", "60.49", "35249.98", "35249", "19499", "2099", "2060", "39", ""],
  ["35000.51", "248.51", "2105.51", "60.51", "35249.02", "35250", "19500", "2105", "2167", "", "62"],
])("prints the ordinary 1040 for wages %s and interest %s", async (wages, interestIncome, withheld, bankWithheld, exact, agi, taxable, tax, payments, due, refund) => {
  const input = structuredClone(simpleW2Fixture);
  Object.assign(input.w2s[0], { wages, medicareWages: wages, socialSecurityWages: wages, socialSecurityWithheld: "2170.03", medicareWithheld: "507.51", federalWithheld: withheld });
  input.form1099Int = [{ taxYear: 2025, accountHolder: "primary", payer: "Fictional Bank", interestIncome, federalWithheld: bankWithheld, earlyWithdrawalPenalty: "0", usSavingsBondInterest: "0", foreignTaxPaid: "0", taxExemptInterest: "0", privateActivityBondInterest: "0", stateWithheld: "0" }];
  const source = calculateFederalTax(input);
  expect(source.agi.toFixed()).toBe(exact);
  const doc = await fillForm1040(input, source, "forms/blank/2025/f1040.pdf");
  const form = doc.getForm();
  const down = wages.endsWith(".49");
  expect([FORM_1040_FIELDS.line25a, FORM_1040_FIELDS.line25b].map(field => form.getTextField(field).getText())).toEqual(down ? ["2000", "60"] : ["2106", "61"]);
  form.flatten();
  const [front, back] = await printedRows(await doc.save(), [1, 2]);
  expect(["1z", "2b", "9", "11a"].map(line => printed1040Amount(front, line))).toEqual([down ? "35000" : "35001", "249", agi, agi]);
  expect(["15", "16", "18", "22", "24", "25d", "33", "34", "35a", "37"].map(line => printed1040Amount(back, line))).toEqual([taxable, tax, tax, tax, tax, payments, payments, refund, refund, due]);
  expect(source.agi.toFixed()).toBe(exact);
});

it("adds both employers' cents within the same line and balances the reported settlement", () => {
  const input = structuredClone(simpleW2Fixture);
  const first = { ...input.w2s[0], wages: "20000.49", socialSecurityWages: "20000.49", medicareWages: "20000.49", socialSecurityWithheld: "1240.03", medicareWithheld: "290.01", federalWithheld: "1000.49" };
  const second = { ...first, employer: { name: "Other employer", ein: "44-5555555" }, wages: "15248.49", medicareWages: "15248.49", socialSecurityWages: "15248.49", medicareWithheld: "221.10", socialSecurityWithheld: "945.41", federalWithheld: "1098.49" };
  input.w2s = [first, second];
  const exact = calculateFederalTax(input);
  const paper = reportedOrdinaryWageResult(input, exact);
  expect([paper.agi, paper.totalWithholding, paper.totalTax, paper.refund, paper.amountOwed].map(value => value.toFixed())).toEqual(["35249","2099","2099","0","0"]);
  expect(exact.agi.toFixed()).toBe("35248.98");
  expect(reportedOrdinaryWageResult(input, paper)).toBe(paper);
});

it("retains source cents for Schedule B attachment eligibility above $1,500", () => {
  const input = structuredClone(simpleW2Fixture);
  input.w2s[0].federalWithheld = "10000.49";
  input.form1099Int = [{ payer: "Fictional Bank", interestIncome: "1500.01", taxExemptInterest: "0", privateActivityBondInterest: "0" }];
  input.scheduleBPartThree = { hasForeignAccounts: false, hasForeignTrust: false };
  const exact = calculateFederalTax(input);
  const paper = reportedOrdinaryWageResult(input, exact);
  expect(paper.totalInterest.toFixed()).toBe("1500");
  expect(paper.scheduleB).toBe(exact.scheduleB);
  expect(paper.scheduleB?.isRequired).toBe(true);
  expect(paper.scheduleB?.taxableInterest.toFixed()).toBe("1500.01");
});

it("leaves settled years, other filing statuses, special original boxes, and other federal income outside the projection", () => {
  const source = structuredClone(simpleW2Fixture);
  source.w2s[0].wages = "85000.49";
  const other = { payer: "Fictional Bank", interestIncome: "1.49", foreignCountry: "Fictional country", taxExemptInterest: "0", privateActivityBondInterest: "0" };
  const archived = { ...calculateFederalTax(source), taxYear: 2024 };
  expect(reportedOrdinaryWageResult({ ...source, taxpayer: { ...source.taxpayer, taxYear: 2024 } }, archived)).toBe(archived);
  for (const input of [
    { ...source, w2s: [{ ...source.w2s[0], box12CodeD: "100" }] },
    { ...source, form1099Int: [other] },
    { ...source, scheduleBPartThree: { hasForeignTrust: true } },
    { ...source, form1099Div: [{ payer: "Fictional Fund", ordinaryDividends: "0", qualifiedDividends: "0", exemptInterestDividends: "0", specifiedPrivateActivityBondInterest: "0" }] },
    { ...source, taxpayer: { ...source.taxpayer, filingStatus: "married_filing_separately" as const } },
  ]) {
    const exact = calculateFederalTax(input);
    expect(reportedOrdinaryWageResult(input, exact)).toBe(exact);
  }
});


it("changes a source-cent refund to the reported balance when the printed taxable income crosses a tax-table row", () => {
  const input = structuredClone(simpleW2Fixture);
  Object.assign(input.w2s[0], { wages: "35000.51", socialSecurityWages: "35000.51", medicareWages: "35000.51", federalWithheld: "2100.49", socialSecurityWithheld: "2170.03", medicareWithheld: "507.51" });
  input.form1099Int = [{ payer: "Fictional Bank", interestIncome: "248.51", federalWithheld: "0.49", taxExemptInterest: "0", privateActivityBondInterest: "0" }];
  const source = calculateFederalTax(input);
  const paper = reportedOrdinaryWageResult(input, source);
  expect(source.refund.toFixed()).toBe("1.98");
  expect([paper.refund.toFixed(), paper.amountOwed.toFixed()]).toEqual(["0", "5"]);
});

it("rejects an invalid audited line or source proof before rendering the ordinary 1040", async () => {
  const input = structuredClone(simpleW2Fixture);
  Object.assign(input.w2s[0], { wages: "35000.49", socialSecurityWages: "35000.49", medicareWages: "35000.49", federalWithheld: "2000.49", socialSecurityWithheld: "2170.03", medicareWithheld: "507.51" });
  input.form1099Int = [{ payer: "Fictional Bank", interestIncome: "249.49", federalWithheld: "60.49", taxExemptInterest: "0", privateActivityBondInterest: "0" }];
  const source = calculateFederalTax(input);
  const reported = reportedOrdinaryWageResult(input, source);
  const isLine16 = (row: (typeof source.allLines)[number]) => row.form === "1040" && row.line === "16";
  const cases: Array<[string, typeof input, typeof source, RegExp]> = [];
  for (const r of [source, reported]) {
    const tax = r.allLines.find(isLine16)!;
    cases.push(
      ["incorrect summary with intact audited lines", input, { ...r, amountOwed: r.amountOwed.plus(1) }, /differs from.*sources/i],
      ["payroll and bank withholding changed in opposite directions", { ...input,
        w2s: [{ ...input.w2s[0], federalWithheld: "2000.48" }],
        form1099Int: [{ ...input.form1099Int[0], federalWithheld: "60.50" }],
      }, r, /stale audited Form 1040/i],
      ["removed", input, { ...r, allLines: r.allLines.filter(row => !isLine16(row)) }, /missing audited Form 1040 line 16/i],
      ["duplicated", input, { ...r, allLines: [...r.allLines, { ...tax }] }, /ambiguous audited Form 1040 line 16/i],
      ["stale", input, { ...r, allLines: r.allLines.map(row => isLine16(row) ? { ...row, value: row.value.plus(1) } : row) }, /stale audited Form 1040 line 16/i],
      ["current source changed within the same printed dollar", { ...input, form1099Int: [{ ...input.form1099Int[0], interestIncome: "249.48" }] }, r, /ordinary .*sources|stale audited Form 1040/i],
    );
  }
  cases.push(["wrong original source cents behind the right reported tax", input, { ...reported, allLines: reported.allLines.map(row => isLine16(row) ? { ...row, inputs: { ...row.inputs, sourceCentsResult: row.value.plus("0.01") } } : row) }, /stale audited Form 1040 line 16/i]);
  cases.push(["wrong reported withholding in the audit proof", input, { ...reported, allLines: reported.allLines.map(row => isLine16(row) ? { ...row, inputs: { ...row.inputs, line25a: row.value } } : row) }, /stale audited Form 1040 line 16/i]);
  for (const [reason, original, result, message] of cases) {
    const observed = await fillForm1040(original, result, "forms/blank/2025/f1040.pdf").then(() => "rendered PDF", error => (error as Error).message);
    expect.soft(observed, reason).toMatch(message);
  }
});
