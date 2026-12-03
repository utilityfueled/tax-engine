// Spec: spec/federal/form-1040-ordinary-reported-wages.yaml
import { expect, it } from "vitest";
import { calculateFederalTax } from "@/engine/federal.js";
import { reportedOrdinaryWageResult } from "@/engine/forms/form-1040-ordinary-reported-wages.js";
import { fillForm1040, FORM_1040_FIELDS } from "@/pdf/mappings/2025/fill-form-1040.js";
import { renderQualifiedDividendWorksheet } from "@/pdf/ordinary-qualified-dividend-worksheet.js";
import { simpleW2Fixture } from "../fixtures/simple-w2";
import { printed1040Amount, printedRows } from "./printed-page-text";

function originals(qualified = "600.49", gain = "0") {
  const input = structuredClone(simpleW2Fixture);
  Object.assign(input.w2s[0], { wages: "35000.49", socialSecurityWages: "35000.49", medicareWages: "35000.49",
    socialSecurityWithheld: "2170.03", medicareWithheld: "507.51", federalWithheld: "2000.19" });
  input.form1099Div = [{ taxYear: 2025, accountHolder: "primary", payer:"Fictional Corporation",
    ordinaryDividends:"999.49", qualifiedDividends:qualified, totalCapitalGainDistributions:gain, federalWithheld:"120.49",
    exemptInterestDividends:"0", specifiedPrivateActivityBondInterest:"0" }];
  return input;
}

it("reconciles dividend income, withholding and tax with the printed 1040", async () => {
  const input = originals();
  const exact = calculateFederalTax(input);
  expect([exact.agi, exact.totalPayments, exact.totalTax].map(v => v.toFixed())).toEqual(["35999.98","2120.68","2123"]);
  const reported = reportedOrdinaryWageResult(input, exact);
  const pdf = await fillForm1040(input, reported, "forms/blank/2025/f1040.pdf");
  const form = pdf.getForm();
  expect([FORM_1040_FIELDS.line25a,FORM_1040_FIELDS.line25b].map(f => form.getTextField(f).getText())).toEqual(["2000","120"]);
  form.flatten();
  const [front,back] = await printedRows(await pdf.save(), [1,2]);
  expect(["1z","3b","11a"].map(line => printed1040Amount(front,line))).toEqual(["35000","999","35999"]);
  expect(["15","16","25d","33","35a"].map(line => printed1040Amount(back,line))).toEqual(["20249","2117","2120","2120","3"]);
  const worksheet = reported.allLines.filter(row => row.form === "QDCG WS");
  const [page] = await printedRows(await renderQualifiedDividendWorksheet(2025,"Fictional Taxpayer",worksheet),[1]);
  expect(["20249","600","19649","2117"].every(value => page.some(item => item.str.replaceAll(",","") === value))).toBe(true);
  expect(reportedOrdinaryWageResult(input,reported)).toBe(reported);
  expect(exact.totalPayments.toFixed()).toBe("2120.68");
});

it("uses the reported tax table for ordinary dividends and the worksheet for eligible fund gains", () => {
  for (const gain of ["0","100.49"]) {
    const input = originals("0", gain);
    const exact = calculateFederalTax(input);
    const paper = reportedOrdinaryWageResult(input,exact);
    expect(paper.agi.toFixed()).toBe(gain === "0" ? "35999" : "36099");
    expect(paper.capitalGainLoss.toFixed()).toBe(gain === "0" ? "0" : "100");
    expect(paper.allLines.filter(row => row.form === "QDCG WS")).toHaveLength(gain === "0" ? 0 : 25);
    expect(paper.totalPayments.toFixed()).toBe("2120");
  }
});

it("rejects stale dividend and worksheet lines in the raw or previously reported result", () => {
  const input = originals();
  const exact = calculateFederalTax(input);
  for (const result of [exact,reportedOrdinaryWageResult(input,exact)]) {
    const changed = originals("600.48");
    expect(() => reportedOrdinaryWageResult(changed,result)).toThrow(/stale|differs/i);
    const line = result.allLines.find(row => row.form === "QDCG WS" && row.line === "25")!;
    const dividendRow = result.allLines.find(row => row.form === "1040" && row.line === "3b")!;
    expect(() => reportedOrdinaryWageResult(input,{...result,allLines:result.allLines.filter(row => row !== dividendRow)})).toThrow(/missing/i);
    expect(() => reportedOrdinaryWageResult(input,{...result,allLines:[...result.allLines,dividendRow]})).toThrow(/ambiguous/i);
    if (line.inputs.sourceCentsResult !== undefined) {
      const edited = result.allLines.map(row => row === line ? {...row,inputs:{...row.inputs,sourceCentsResult:row.value.plus(1)}} : row);
      expect(() => reportedOrdinaryWageResult(input,{...result,allLines:edited})).toThrow(/stale/i);
    }
    expect(() => reportedOrdinaryWageResult(input,{...result,allLines:result.allLines.filter(row => row !== line)})).toThrow(/missing/i);
    expect(() => reportedOrdinaryWageResult(input,{...result,allLines:[...result.allLines,line]})).toThrow(/ambiguous|duplicate/i);
    expect(() => reportedOrdinaryWageResult(input,{...result,allLines:result.allLines.map(row => row === line ? {...row,value:row.value.plus(1)} : row)})).toThrow(/stale|differs/i);
  }
});

it("adds bank and dividend Box 4 within line 25b and rejects a transfer between originals", () => {
  const input = originals();
  input.form1099Int = [{ taxYear: 2025, payer: "Fictional Bank", interestIncome: "10.49", federalWithheld: "2.49", taxExemptInterest: "0", privateActivityBondInterest: "0" }];
  const exact = calculateFederalTax(input);
  const reported = reportedOrdinaryWageResult(input,exact);
  expect(reported.allLines.find(row => row.form === "1040" && row.line === "25b")?.value.toFixed()).toBe("123");
  expect(reported.totalPayments.toFixed()).toBe("2123");
  const swapped = structuredClone(input);
  swapped.form1099Int[0].federalWithheld = "2.48";
  swapped.form1099Div[0].federalWithheld = "120.50";
  for (const result of [exact,reported]) {
    expect(() => reportedOrdinaryWageResult(swapped,result)).toThrow(/withholding|stale/i);
  }
  const outOfScope = structuredClone(input);
  outOfScope.form1099Div[0].section199ADividends = "40";
  expect(() => reportedOrdinaryWageResult(outOfScope,reported)).toThrow(/current|scope/i);
  expect(reportedOrdinaryWageResult(outOfScope,calculateFederalTax(outOfScope)).deductionUsed).toBe("standard");
});

it.each([["0.49","0"],["0","0.49"]])("prints the ordinary tax when Box 1b %s and Box 2a %s report zero", async (qualified,gain) => {
  const input = originals(qualified,gain);
  const exact = calculateFederalTax(input);
  const paper = reportedOrdinaryWageResult(input,exact);
  for (const result of [exact,paper]) {
    expect(result.allLines.filter(row => row.form === "QDCG WS")).toHaveLength(0);
    const document = await fillForm1040(input,result,"forms/blank/2025/f1040.pdf");
    document.getForm().flatten();
    const [,back] = await printedRows(await document.save(),[1,2]);
    expect(["15","16","25d","37"].map(line => printed1040Amount(back,line))).toEqual(["20249","2189","2120","69"]);
  }
  expect(reportedOrdinaryWageResult(input,paper)).toBe(paper);
});

it("keeps the worksheet when its reported line 25 selects tax on all the income", async () => {
  const input = originals("4.49");
  Object.assign(input.w2s[0], {wages:"66700.49", socialSecurityWages:"66700.49", medicareWages:"66700.49",
    socialSecurityWithheld:"4135.43", medicareWithheld:"967.16", federalWithheld:"6139.19"});
  Object.assign(input.form1099Div[0], {ordinaryDividends:"99.49",federalWithheld:"2.49"});
  const exact = calculateFederalTax(input);
  const paper = reportedOrdinaryWageResult(input,exact);
  const lastLines = (result: typeof exact) => result.allLines.filter(row => row.form === "QDCG WS").slice(-3).map(row => row.value.toFixed());
  expect(lastLines(exact)).toEqual(["6141","6151","6141"]);
  expect(lastLines(paper)).toEqual(["6141","6140","6140"]);
  const worksheet = paper.allLines.filter(row => row.form === "QDCG WS");
  const [work] = await printedRows(await renderQualifiedDividendWorksheet(2025,"Fictional Taxpayer",worksheet),[1]);
  const valueAt = (n: number) => work.find(item => item.transform[4] > 510 && Math.abs(item.transform[5]-(662-(n-1)*23)) < 1)?.str;
  expect([23,24,25].map(valueAt)).toEqual(["6141","6140","6140"]);
  for (const result of [exact,paper]) {
    const document = await fillForm1040(input,result,"forms/blank/2025/f1040.pdf");
    document.getForm().flatten();
    const [,back] = await printedRows(await document.save(),[1,2]);
    expect(["15","16","25d","35a"].map(line => printed1040Amount(back,line))).toEqual(["51049","6140","6141","1"]);
  }
});
