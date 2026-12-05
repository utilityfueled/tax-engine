// Spec: spec/federal/ordinary-joint-student-aotc.yaml.
import { createHash } from "node:crypto";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { emptyCreditsData, jumpToSection } from "../src/lib/guided-interview-flow";
import { jointWageInterview } from "../../../tests/fixtures/ordinary-joint-wages";
import { ordinaryW2CopyB } from "../../../tests/fixtures/ordinary-w2-copy-b";
import { create2026TuitionCopyB } from "../../../tests/fixtures/tuition-copy-b-2026";
import { distribution, savedGuidedState, seedGuidedState, startGuidedReturn } from "./helpers/journey-distribution";

const year = 2026;
const returnDate = new Date("2027-01-20T12:00:00Z");
const tuitionName = "fictional-2026-student-copy-b-1098-t.pdf";
const school = { name: "Example College", address: "10 College St, Austin TX 78701", ein: "12-3456789" };
const schoolStudent = { name: "Casey River", studentTaxId: "234-56-7888" };
const payroll = [
  { wages: "50000", federalWithheld: "3000", socialSecurityWages: "50000", socialSecurityWithheld: "3100",
    medicareWages: "50000", medicareWithheld: "725" },
  { wages: "20000", federalWithheld: "1000", socialSecurityWages: "20000", socialSecurityWithheld: "1240",
    medicareWages: "20000", medicareWithheld: "290" },
] as const;

function jointTuitionInterview() {
  const { state, draft } = jointWageInterview(year);
  const person = state.sectionData["personal-info"];
  const wages = state.sectionData["income-w2"]?.entries;
  if (!person?.spouse || !wages || wages.length !== 2) throw new Error("Expected the fictional wage-earning couple");
  Object.assign(person.spouse, { dateOfBirth: "2004-05-04", tinIssuedByDueDate: true });
  payroll.forEach((amounts, index) => Object.assign(wages[index], amounts));
  state.sectionData.credits = { ...emptyCreditsData, education: {
    llcExpenses: "", llcStudents: [], claimedAsDependent: false, canBeClaimedAsDependent: false, nonresidentAlien: false,
    primaryTinEligible: true, spouseSsnEligible: true, primarySsnEligible: true, possessionIncomeExclusion: "0",
    aocBanInEffect: false, form8862Required: false, aotcClaimantFactsTaxYear: year,
    aocStudents: [{ ...schoolStudent, studentRole: "spouse", studentSsnEligible: true, studentTinEligible: true,
      qualifiedExpenses: "4000", priorYearsClaimed: "1", completedFirstFourYearsBeforeYear: false,
      enrolledAtLeastHalfTime: true, pursuingDegreeOrCredential: true, felonyDrugConviction: false, institutionEligible: true,
      expensesEligibilityConfirmed: true, form1098TRequirementMet: true, institutionEin: school.ein,
      institutions: [{ ...school, receivedCurrentYear1098T: true, receivedPriorYear1098TWithBox7: false }] }],
  } };
  state.federalOrdinaryPaperDraft = {
    ...draft, ordinaryReturnConfirmed: null, copyBConfirmed: null,
    secondW2: { ...draft.secondW2, copyBConfirmed: null },
    jointWages: { ...draft.jointWages, onlyWagesConfirmed: null, onlyWagesAndAotcConfirmed: true },
    tuition: { kind: "american-opportunity", schoolStatementReference: "Fictional student Copy B", paymentLedgerReference: "Fictional fall ledger",
      statementYear: String(year), studentLastFour: "7888", statementSchoolEin: school.ein, ledgerPayments: "4500", annualPayments: "4500",
      scholarships: "500", otherAssistance: "0", refunds: "0", otherBenefitExpenses: "0", paymentDate: "2026-09-02", termStart: "2026-09-10",
      priorAotcFourYears: false, halfTimeCredentialProgram: true, recordsConfirmed: true },
  };
  return jumpToSection(state, "review");
}

const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const federalDetails = (page: Page) => page.getByRole("region", { name: "Federal estimate details", exact: true });
const confirmed = (page: Page) => federalDetails(page).getByText("Federal estimate details confirmed.", { exact: true });
const tuitionOriginal = (page: Page) => federalDetails(page).getByRole("combobox", { name: "Original Form 1098-T PDF", exact: true });

async function isolateBrowser(context: BrowserContext, baseURL: string) {
  const origin = new URL(baseURL).origin;
  await context.route(url => url.origin !== origin && !["about:", "blob:", "data:"].includes(url.protocol), route => route.abort());
}

async function verifyEstimateAndClosedOutput(page: Page) {
  const estimate = page.getByRole("region", { name: "Federal Form 1040 estimate", exact: true });
  for (const [line, amount] of [
    ["Wages · line 1a", "$70000"], ["Taxable income · line 15", "$37800"], ["Income tax · line 16", "$4043"],
    ["Nonrefundable American Opportunity Credit · line 20", "$1500"], ["Total tax · line 24a", "$2543"],
    ["W-2 withholding · line 25a", "$4000"], ["Refundable American Opportunity Credit · line 29", "$1000"],
    ["Overpayment · line 34", "$2457"],
  ]) {
    const row = estimate.locator("dl > div").filter({ has: page.getByText(line, { exact: true }) });
    await expect(row.locator("dd")).toHaveText(amount);
  }
  await expect(estimate).toContainText("Viva La Tax does not provide a filing copy for this 2026 estimate.");
  const bundle = page.getByRole("region", { name: "Draft Return Bundle", exact: true });
  await expect(bundle).toContainText("Filled tax forms and filing copies are unavailable for 2026.");
  for (const role of ["button", "link"] as const) {
    await expect(bundle.getByRole(role, { name: /download.*(?:pdf|filing copy)|file return/i })).toHaveCount(0);
  }
  const blank = await page.request.get("/api/workspace/paper-rehearsal-blank?year=2026&form=f1040");
  expect(blank.status()).toBe(404);
  await blank.dispose();
}

test("holds a mismatched 1098-T and recovers the joint 2026 American Opportunity estimate", async ({ page, browser, baseURL }, testInfo) => {
  if (!baseURL) throw new Error("The stock browser needs an app base URL");
  await isolateBrowser(page.context(), baseURL);
  await page.clock.setFixedTime(returnDate);
  const sourceFiles = await Promise.all([
    ordinaryW2CopyB(year, payroll[0]),
    ordinaryW2CopyB(year, { ...payroll[1], employerEin: "23-4567800", employeeSsn: schoolStudent.studentTaxId,
      firstNameAndInitial: "Casey J", lastName: "River" }),
    create2026TuitionCopyB({ institutionName: school.name, institutionEin: school.ein, studentName: schoolStudent.name,
      studentTin: "***-**-7888", box1: "4,500.00", box5: "500.00" }),
  ]);
  const fileNames = ["fictional-jordan-payroll-copy-b.pdf", "fictional-casey-payroll-copy-b.pdf", tuitionName];
  const uploads = sourceFiles.map((bytes, index) => ({ name: fileNames[index], mimeType: "application/pdf", buffer: Buffer.from(bytes) }));
  const id = await startGuidedReturn(page);
  await page.getByLabel("Tax year for this interview").selectOption(String(year));
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"), page.getByRole("button", { name: "Upload documents", exact: true }).click(),
  ]);
  await chooser.setFiles(uploads);
  await expect(page.getByText(/^3 documents already stored/)).toBeVisible();
  await page.getByRole("button", { name: "Switch to advanced mode", exact: true }).click();
  const documents = page.getByRole("region", { name: "Your Documents", exact: true });
  await expect(documents).toBeVisible();
  const expand = documents.getByRole("button", { name: "Expand", exact: true });
  if (await expand.isVisible()) await expand.click();
  for (const name of fileNames) {
    const card = documents.getByRole("listitem").filter({ has: page.getByText(name, { exact: true }) });
    const printedYear = card.getByLabel("Tax year shown on this document");
    const confirmYear = card.getByRole("button", { name: "Confirm document year", exact: true });
    await printedYear.fill(String(year));
    if (await confirmYear.isEnabled()) await confirmYear.click();
    await expect(confirmYear).toBeDisabled();
    await expect(printedYear).toHaveValue(String(year));
  }

  await seedGuidedState(page, id, jointTuitionInterview());
  const details = federalDetails(page);
  const wageIds: string[] = [];
  for (const [index, fileName] of fileNames.slice(0, 2).entries()) {
    const original = details.getByRole("group", { name: new RegExp(`^W-2 original ${index + 1} ·`) });
    await original.getByRole("combobox", { name: "Original W-2 Copy B format", exact: true }).selectOption("uploaded-original");
    const [wageId] = await original.getByRole("combobox", { name: "Original W-2 Copy B PDF", exact: true }).selectOption({ label: fileName });
    wageIds.push(wageId);
    await original.getByRole("combobox", { name: "I checked the original Copy B against the W-2 information entered above.", exact: true }).selectOption("true");
  }
  const [tuitionId] = await tuitionOriginal(page).selectOption({ label: tuitionName });
  const grossBox5 = details.getByRole("textbox", { name: "Gross scholarships or grants printed on Form 1098-T Box 5", exact: true });
  const confirm = details.getByRole("button", { name: "Confirm federal estimate details", exact: true });
  await grossBox5.fill("501");
  await confirm.click();
  await expect(details.getByRole("alert")).toContainText(/reconcile the full remaining Box 5 amount/i);
  await expect(confirmed(page)).toHaveCount(0);
  const remainder = details.getByRole("group", { name: "Box 5 aid outside this credit", exact: true });
  await remainder.getByRole("textbox", { name: "Tax-free Box 5 aid used for other qualified expenses", exact: true }).fill("1");
  await remainder.getByRole("textbox", { name: "Reference for the grant terms and other paid expenses", exact: true }).fill("Fictional grant terms and required supplies receipt");
  await remainder.getByRole("combobox", { name: /^Did the grant terms and your paid receipts/ }).selectOption("true");
  await remainder.getByRole("combobox", { name: "Did any Box 5 aid have to be reported as taxable income?", exact: true }).selectOption("false");
  await confirm.click();
  await expect(details.getByRole("alert")).toContainText(/original 2026 Form 1098-T/i);
  await expect(confirmed(page)).toHaveCount(0);
  expect((await savedGuidedState(page, id)).federalOrdinaryPaperDraft?.tuitionAttachment).toBeUndefined();
  await grossBox5.fill("500");
  await confirm.click();
  await expect(confirmed(page)).toBeVisible();

  await page.reload();
  await expect(confirmed(page)).toBeVisible();
  await expect(tuitionOriginal(page)).toHaveValue(tuitionId);
  const saved = (await savedGuidedState(page, id)).federalOrdinaryPaperDraft;
  const documentIds = [...wageIds, tuitionId];
  expect(new Set(documentIds).size).toBe(3);
  const attachments = sourceFiles.map((bytes, index) => ({ documentId: documentIds[index], sha256: digest(bytes) }));
  expect(saved).toMatchObject({ attachment: attachments[0], secondW2: { attachment: attachments[1] }, tuitionAttachment: attachments[2] });
  await page.getByRole("button", { name: "Switch to advanced mode", exact: true }).click();
  await verifyEstimateAndClosedOutput(page);
  if (distribution === "hosted") return;

  await page.goto("/");
  const originalCard = page.getByRole("listitem").filter({ hasText: `Tax Return ${id}` });
  await originalCard.getByText("Back up this return", { exact: true }).click();
  const password = "fictional-joint-tuition-recovery";
  await originalCard.getByLabel("Backup password (at least 12 characters)").fill(password);
  const [download] = await Promise.all([
    page.waitForEvent("download"), originalCard.getByRole("button", { name: "Download encrypted backup", exact: true }).click(),
  ]);
  const archive = testInfo.outputPath("fictional-joint-tuition.recovery.json");
  await download.saveAs(archive);
  await originalCard.getByRole("button", { name: `Delete tax return ${id}`, exact: true }).click();
  await expect(originalCard).toHaveCount(0);

  const context = await browser.newContext({ baseURL });
  try {
    await isolateBrowser(context, baseURL);
    const fresh = await context.newPage();
    await fresh.clock.setFixedTime(returnDate);
    await fresh.goto("/");
    await expect(fresh.getByRole("button", { name: /^Delete tax return / })).toHaveCount(0);
    const restore = fresh.locator("details.workspace-recovery").filter({ hasText: "Restore an encrypted backup" });
    await restore.getByText("Restore an encrypted backup", { exact: true }).click();
    await restore.getByLabel("Encrypted recovery file").setInputFiles(archive);
    const unlock = restore.getByLabel("Backup password (at least 12 characters)");
    const restoreButton = restore.getByRole("button", { name: "Restore as new local return", exact: true });
    await unlock.fill("wrong-fictional-recovery-password");
    await restoreButton.click();
    await expect(restore.getByRole("status")).toContainText("incorrect");
    await expect(fresh.getByRole("button", { name: /^Delete tax return / })).toHaveCount(0);
    expect(await fresh.evaluate(async () => (await indexedDB.databases()).some(db => db.name === "tax-engine-workspace-document-cache"))).toBe(false);
    await unlock.fill(password);
    await restoreButton.click();
    await expect(restore.getByRole("status")).toContainText("Restored 3 original document(s)");
    await restore.getByRole("link", { name: "Open restored return", exact: true }).click();
    await expect(fresh).toHaveURL(/\/returns\/[a-z0-9-]+\?local=1$/i);
    const restoredId = new URL(fresh.url()).pathname.split("/").at(-1);
    expect(restoredId).not.toBe(id);
    await fresh.reload();
    await verifyEstimateAndClosedOutput(fresh);
    const restoredHashes = await fresh.evaluate(async ({ restoredId, documentIds }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open("tax-engine-workspace-document-cache", 1);
        request.onupgradeneeded = () => request.transaction?.abort();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await Promise.all(documentIds.map(async documentId => {
          const file = await new Promise<Blob>((resolve, reject) => {
            const request = db.transaction("workspace-document-files").objectStore("workspace-document-files").get(JSON.stringify([restoredId, documentId]));
            request.onsuccess = () => request.result?.file ? resolve(request.result.file) : reject(new Error("Restored original is missing"));
            request.onerror = () => reject(request.error);
          });
          const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()));
          return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
        }));
      } finally { db.close(); }
    }, { restoredId, documentIds });
    expect(restoredHashes).toEqual(sourceFiles.map(digest));
  } finally {
    await context.close();
  }
});
