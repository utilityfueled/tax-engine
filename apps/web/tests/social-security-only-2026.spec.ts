// Spec: spec/federal/ordinary-social-security-only-2026-preview.yaml.
import { createHash } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { completeSocialSecuritySource, completeSocialSecurityTreatment, startCompleteInterview } from "../../../tests/guided-interview/complete-facts";
import { emptyDeductionData, jumpToSection } from "../src/lib/guided-interview-flow";
import { distribution, savedGuidedState, seedGuidedState, startGuidedReturn } from "./helpers/journey-distribution";

const year = 2026;
const name = "Synthetic-SSA-1099.pdf";
const password = "fictional-ssa-backup-browser-test";
const asOf = new Date("2027-01-20T12:00:00Z");

async function statement() {
  const pdf = await PDFDocument.create();
  pdf.setCreationDate(asOf);
  pdf.setModificationDate(asOf);
  const page = pdf.addPage([612, 792]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [x, y, text] of [
    [52, 706, "FORM SSA-1099 - SOCIAL SECURITY BENEFIT STATEMENT"],
    [51, 652, "Box 1. Name"], [383, 652, "Box 2. Beneficiary's Social Security Number"],
    [51, 617, `Box 3. Benefits Paid in ${year}`], [219, 617, `Box 4. Benefits Repaid to SSA in ${year}`],
    [383, 617, `Box 5. Net Benefits for ${year}`], [305, 452, "Box 6. Voluntary Federal Income Tax Withheld"],
    [305, 400, "Box 7. Address"], [305, 298, "Box 8. Claim Number"],
    [55, 630, "Jordan Example"], [390, 630, "***-**-3333"],
    [55, 595, "18,000.00"], [223, 595, "0.00"], [388, 595, "18,000.00"], [307, 430, "300.49"],
    [53, 530, "Medicare Part B premiums"], [223, 530, "2,100.00"],
  ] as const) page.drawText(text, { x, y, font, size: 8 });
  return Buffer.from(await pdf.save());
}

async function expectRefundEstimate(page: Page) {
  const ticker = page.locator(".guided-refund-ticker-sticky");
  await expect(ticker.getByText("Provisional Federal Refund", { exact: true })).toBeVisible();
  await expect(ticker.getByText("$300", { exact: true }).first()).toBeVisible();
  await expect(ticker).toContainText("$300.49");
}

test("confirms the uploaded 2026 SSA-1099 before showing the estimate after reopen and recovery", async ({ page, browser, baseURL }, testInfo) => {
  await page.clock.setFixedTime(asOf);
  const bytes = await statement();
  const originalDigest = createHash("sha256").update(bytes).digest("hex");
  await testInfo.attach(name, { body: bytes, contentType: "application/pdf" });
  const id = await startGuidedReturn(page);
  await page.getByRole("button", { name: "Switch to advanced mode", exact: true }).click();
  await page.locator("#upload-documents").setInputFiles({ name, mimeType: "application/pdf", buffer: bytes });
  const documents = page.getByRole("region", { name: "Your Documents", exact: true });
  await expect(documents).toBeVisible();
  const expand = documents.getByRole("button", { name: "Expand", exact: true });
  if (await expand.isVisible()) await expand.click();
  const card = documents.getByRole("listitem").filter({ hasText: name });
  const printedYear = card.getByLabel("Tax year shown on this document");
  const confirmYear = card.getByRole("button", { name: "Confirm document year", exact: true });
  await printedYear.fill(String(year));
  if (await confirmYear.isEnabled()) await confirmYear.click();
  await expect(confirmYear).toBeDisabled();

  const state = startCompleteInterview({ filingStatus: "single", incomeTypes: ["social-security"], lifeEvents: [], stateCode: null }, year);
  const taxpayer = state.sectionData["personal-info"];
  if (!taxpayer) throw new Error("Expected fictional taxpayer facts");
  taxpayer.dateOfBirth = "1958-01-01";
  state.sectionData.deductions = { ...emptyDeductionData };
  state.sectionData["income-social-security"] = {
    ...completeSocialSecurityTreatment, netBenefits: "", federalWithheld: "",
    entries: [{ ...completeSocialSecuritySource, accountReference: "Annual benefit statement", sourceTaxYear: String(year),
      benefitsPaid: "18000", netBenefits: "18000", federalWithheld: "300.48" }],
    ssaOnly2026: { scope: "complete-year", observedThrough: "2026-12-31", onlySocialSecurityConfirmed: true },
  };
  await seedGuidedState(page, id, jumpToSection(state, "income-social-security"));

  const selector = page.getByRole("combobox", { name: "Original 2026 SSA-1099 PDF", exact: true });
  const [originalId] = await selector.selectOption({ label: name });
  const confirm = page.getByRole("button", { name: "Confirm uploaded SSA-1099", exact: true });
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: "Match the readable year, beneficiary, Boxes 3–6" })).toBeVisible();
  await expect(page.getByText("Provisional Federal Refund", { exact: true })).toHaveCount(0);

  await page.getByRole("textbox", { name: "Federal withholding (SSA-1099 Box 6)", exact: true }).fill("300.49");
  await page.getByRole("combobox", { name: "Have you checked this benefit source after the last edit?", exact: true }).selectOption("true");
  await page.getByRole("combobox", { name: "Have you checked current-year benefit treatment and exclusion facts after the last edit?", exact: true }).selectOption("true");
  await page.getByRole("combobox", { name: "Period covered by your Social Security records", exact: true }).selectOption("complete-year");
  await page.getByLabel("Date through which you checked your Social Security records", { exact: true }).fill("2026-12-31");
  await page.getByRole("combobox", { name: /^Can you confirm Social Security was your household/ }).selectOption("true");
  await confirm.click();
  await expectRefundEstimate(page);
  await page.reload();
  await expectRefundEstimate(page);
  const reopened = await savedGuidedState(page, id);
  expect(reopened.sectionData["income-social-security"]?.ssaOnly2026?.original).toEqual({ documentId: originalId, sha256: originalDigest });
  await page.getByRole("button", { name: "Switch to advanced mode", exact: true }).click();
  await expectRefundEstimate(page);
  await expect(page.getByRole("region", { name: "Draft Return Bundle", exact: true }))
    .toContainText("Filled tax forms and filing copies are unavailable for 2026.");

  if (distribution === "self-host") await page.goto("/");
  const backup = page.locator("details.workspace-recovery").filter({ hasText: "Back up this return" });
  await backup.getByText("Back up this return", { exact: true }).click();
  await backup.getByLabel("Backup password (at least 12 characters)").fill(password);
  const downloadEvent = page.waitForEvent("download");
  await backup.getByRole("button", { name: "Download encrypted backup", exact: true }).click();
  const archive = testInfo.outputPath("synthetic-ssa-recovery.json");
  await (await downloadEvent).saveAs(archive);

  const fresh = await browser.newContext({ baseURL });
  try {
    const recovery = await fresh.newPage();
    await recovery.clock.setFixedTime(asOf);
    await recovery.goto("/");
    const restore = recovery.locator("details.workspace-recovery").filter({ hasText: "Restore an encrypted backup" });
    await restore.getByText("Restore an encrypted backup", { exact: true }).click();
    await restore.getByLabel("Encrypted recovery file").setInputFiles(archive);
    await restore.getByLabel("Backup password (at least 12 characters)").fill(password);
    await restore.getByRole("button", { name: "Restore as new local return", exact: true }).click();
    await expect(restore.getByRole("status")).toContainText("Restored 1 original document(s)");
    await restore.getByRole("link", { name: "Open restored return", exact: true }).click();
    await expectRefundEstimate(recovery);
    await recovery.reload();
    await expectRefundEstimate(recovery);
  } finally {
    await fresh.close();
  }
});
