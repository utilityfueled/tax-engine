import { expect, type Page } from "@playwright/test";

async function answer(page: Page, label: string, value: string) {
  const field = page.getByText(label, { exact: true }).locator("xpath=ancestor::label").locator("input,select");
  if (await field.evaluate(node => node.tagName) === "SELECT") {
    await field.selectOption(value);
  } else {
    await field.fill(value);
    await field.press("Tab");
  }
}

/** Start in Adjustments with an empty educator worksheet. All school and receipt facts use visible controls. */
export async function enterClassroomReceipt(page: Page, year: 2025 | 2026) {
  await page.getByRole("button", { name: "Add educator worksheet", exact: true }).click();
  const educator = "Educator 1";
  await answer(page, educator + ": Actual educator", "primary");
  await answer(page, educator + ": Tax year of paid expenses", String(year));
  await answer(page, educator + ": Actual school year (YYYY-YYYY)", `${year - 1}-${year}`);
  await page.getByRole("button", { name: educator + ": Add school", exact: true }).click();
  for (const [label, value] of [
    ["School name", "Example Grade School"], ["Actual school level", "k12"], ["Actual role", "teacher"],
    ["The school provides K-12 education under state law", "true"], ["Actual nonoverlapping hours in this school year", "1000"],
  ]) await answer(page, educator + ", school 1: " + label, value);
  await page.getByRole("button", { name: educator + ": Add paid expense", exact: true }).click();
  const expense = educator + ", expense 1: ";
  for (const [label, value] of [
    ["Receipt or source reference", "School supply receipt 1"], ["Actual payment date", year + "-02-11"],
    ["Expense description", "Classroom teaching supplies"], ["Expense category", "classroom"], ["Actual paid cost", "410.25"],
    ["Ordinary and necessary for this educator's work", "true"], ["The expense meets the stated qualifying use", "true"],
    ["These are supplies for health or physical education", "false"], ["This cost was deducted or used for another tax benefit", "false"],
  ]) await answer(page, expense + label, value);
  if (year === 2026) await answer(page, expense + "Used as part of instructional activity including outside the classroom", "true");
  const funding = year === 2026 ? "this receipt's itemized expense" : "this receipt";
  await answer(page, expense + "Reimbursements for " + funding, "0");
  await answer(page, expense + "Tax-free funding for " + funding, "0");
  for (const label of [
    "Reimbursements outside W-2 wages for these expenses", "Excludable savings-bond interest from Form 8815",
    "Nontaxable QTP amount from the educator worksheet", "Nontaxable Coverdell earnings",
  ]) await answer(page, educator + ": " + label, "0");
  await answer(page, educator + ": Sources checked after the last edit", "true");
}

/** On Review, after entering the W-2 paper details, confirm how the receipts relate to the claimed W-2. */
export async function confirmTeacherPaperSources(page: Page, year: 2025 | 2026) {
  await answer(page, "Reference for your educator worksheet and receipts", "School employment log and supply receipts");
  await answer(page, "I checked that this W-2 covers my work at the school on my worksheet, and I checked the receipts. My classroom expenses are my only adjustment, and I have no dependents, other income, credits, additional taxes or other federal payments.", "true");
  await page.getByRole("button", { name: year === 2026 ? "Confirm federal estimate details" : "Confirm federal paper sources", exact: true }).click();
  await expect(page.getByText(year === 2026 ? /Federal estimate details confirmed/ : /Federal paper sources confirmed/)).toBeVisible();
}
