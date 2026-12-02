/** Spec: spec/federal/ordinary-daycare-benefits-filing-copy.yaml. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { calculateHeadOfHouseholdChildForm1040, digestDaycareHouseholdSources } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { renderDaycareAttachments } from "@/pdf/ordinary-family-daycare";
import { employeeDaycare } from "../fixtures/ordinary-daycare-employee-benefits";
import { printedRows, type PrintedItem } from "./printed-page-text";

function amountInCell(rows: PrintedItem[], left: number, bottom: number, right = 576) {
  return rows.filter(({str, transform: [,,,, x, y]}) => /^\d+$/.test(str) && x >= left && x < right && y >= bottom && y < bottom + 12)
    .map(({str}) => str);
}

for (const year of [2025, 2026] as const) {
  it("prints the employee benefit reconciliation and the net care credit on the annual official pages", async () => {
    const { sources, workpaper } = employeeDaycare(year);
    const { daycare } = calculateHeadOfHouseholdChildForm1040(sources,
      {...workpaper, canonicalInputSha256: digestDaycareHouseholdSources(sources)}, "2026-12-02");
    assert.ok(daycare);
    const final = year === 2025;
    const [form, schedule] = await Promise.all([final ? "f2441" : "f2441-draft", "f1040s3"]
      .map(name => readFile(`forms/blank/${year}/${name}.pdf`)));
    const packet = await renderDaycareAttachments(year, "Fictional Parent", "345678910", daycare, form, schedule);
    const [expensePage, benefitPage] = await printedRows(packet.form2441, final ? [1, 2] : [2, 3]);
    expect(amountInCell(expensePage, final ? 504 : 231, final ? 540 : 432, final ? 576 : 345)).toEqual(["3600"]);
    expect(amountInCell(expensePage, 482, final ? 342 : 276)).toEqual(["2400"]);
    expect(amountInCell(expensePage, 482, final ? 294 : 228)).toEqual(["1800"]);
    expect(amountInCell(expensePage, 482, final ? 36 : 48)).toEqual([final ? "360" : "630"]);
    // Independent physical cell locations from the printed IRS Part III pages, lines 12 through 31.
    const rows = [672,648,636,624,600,588,576,522,480,432,396,384,360,336,312,264,252,228,204,180];
    const values = ["1200","0","0","1200","3600","1200","70000","70000","1200",final ? "5000" : "7500",
      "0","1200","0","1200","0","3000","1200","1800","2400","1800"];
    for (const [index, bottom] of rows.entries()) {
      const middle = (index >= 4 && index <= 9) || index === 11;
      expect(amountInCell(benefitPage, middle ? 367 : 482, bottom, middle ? 460 : 576), `Part III line ${12 + index}`).toEqual([values[index]]);
    }
  });
}

it("stops at line 29 when the dependent care exclusion uses the full credit limit", async () => {
  const {sources, workpaper} = employeeDaycare(2025);
  const benefits = sources.dependentCareBenefits;
  benefits.employeeBenefits[0].benefitsReported = "3000";
  sources.w2s[0].box10DependentCareBenefits = "3000";
  workpaper.originalW2s[0].record.box10DependentCareBenefits = "3000";
  workpaper.daycareReceipt.reimbursedAmount = "3000";
  sources.dependentCare.excludedDependentCareBenefits = "3000";
  benefits.qualifiedExpensesPaidForCredit = "600";
  sources.dependentCare.qualifyingPersons[0].qualifiedExpenses = "600";
  const {daycare} = calculateHeadOfHouseholdChildForm1040(sources,
    {...workpaper, canonicalInputSha256: digestDaycareHouseholdSources(sources)}, "2026-12-02");
  assert.ok(daycare);
  const [form, schedule] = await Promise.all(["f2441", "f1040s3"].map(name => readFile(`forms/blank/2025/${name}.pdf`)));
  const packet = await renderDaycareAttachments(2025, "Fictional Parent", "345678910", daycare, form, schedule);
  const [expensePage, benefitPage] = await printedRows(packet.form2441, [1, 2]);
  expect(amountInCell(expensePage, 504, 540)).toEqual(["3600"]);
  expect(amountInCell(benefitPage, 482, 336)).toEqual(["3000"]);
  expect(amountInCell(benefitPage, 482, 228)).toEqual(["0"]);
  for (const row of [204, 180]) expect(amountInCell(benefitPage, 482, row)).toEqual([]);
  for (const row of [342, 294, 36]) expect(amountInCell(expensePage, 482, row)).toEqual([]);
  expect(packet.schedule3).toBeUndefined();
});
