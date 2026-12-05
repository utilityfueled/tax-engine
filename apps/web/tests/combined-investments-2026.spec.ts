// Spec: spec/federal/ordinary-w2-combined-interest-dividend.yaml.
import { createHash } from "node:crypto";
import { expect, test } from "@playwright/test";
import { jumpToSection } from "../src/lib/guided-interview-flow";
import { printedBank } from "../../../tests/fixtures/ordinary-bank-copy-b";
import { originalDividendStatement } from "../../../tests/fixtures/ordinary-dividend-original";
import { confirmedQualifiedDividend2026 } from "../../../tests/fixtures/qualified-dividend-2026";
import { completeDividendEntry, completeInterestSource } from "../../../tests/guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../../tests/guided-interview/ordinary-w2-paper";
import { savedGuidedState, seedGuidedState, startGuidedReturn } from "./helpers/journey-distribution";

const year = 2026;
const bank = { payer: "Domestic Savings Bank", payerTin: "34-5678901", accountReference: "Savings 9876", interestIncome: "1700.41" };
const dividend = { payer: "Domestic Corporation", payerTin: "12-3456722", ordinaryDividends: "1650.26", qualifiedDividends: "600.13" };

test("confirms and reopens both uploaded originals in the 2026 combined investment estimate", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-20T12:00:00Z"));
  const lot = confirmedQualifiedDividend2026(dividend.qualifiedDividends);
  const originals = await Promise.all([
    printedBank(bank.interestIncome, bank.payer, bank.payerTin, bank.accountReference, "", {
      year: String(year), name: "Jordan A Example", ssn: "111-22-3333",
    }),
    originalDividendStatement({
      year: String(year), payer: dividend.payer, ein: dividend.payerTin, name: "Jordan A Example",
      account: lot.accountReference, "1a": dividend.ordinaryDividends, "1b": dividend.qualifiedDividends, "4": "",
    }),
  ]);
  const uploads = await Promise.all(originals.map(async file => ({
    name: file.name, mimeType: file.type, buffer: Buffer.from(await file.arrayBuffer()),
  })));

  const id = await startGuidedReturn(page);
  await page.getByRole("button", { name: "Switch to advanced mode", exact: true }).click();
  await page.locator("#upload-documents").setInputFiles(uploads);
  const documents = page.getByRole("region", { name: "Your Documents", exact: true });
  await expect(documents).toBeVisible();
  const expand = documents.getByRole("button", { name: "Expand", exact: true });
  if (await expand.isVisible()) await expand.click();
  for (const original of uploads) {
    const card = documents.getByRole("listitem").filter({ has: page.getByText(original.name, { exact: true }) });
    const printedYear = card.getByLabel("Tax year shown on this document");
    const confirmYear = card.getByRole("button", { name: "Confirm document year", exact: true });
    await printedYear.fill(String(year));
    if (await confirmYear.isEnabled()) await confirmYear.click();
    await expect(confirmYear).toBeDisabled();
    await expect(printedYear).toHaveValue(String(year));
  }

  const state = ordinaryW2Interview(year);
  state.segmentation.incomeTypes.push("investments");
  state.sectionData.review = { qof2026Disclosure: false, scheduleBPartThreeByYear: { [year]: { hasForeignAccounts: false, hasForeignTrust: false } } };
  state.sectionData["income-investments"] = {
    interestEntries: [{ ...completeInterestSource, ...bank, sourceTaxYear: String(year) }],
    dividendEntries: [{ ...completeDividendEntry, ...dividend, sourceTaxYear: String(year),
      accountReference: lot.accountReference, originalStatementReference: lot.originalStatementReference,
      directQualifiedDividendFacts2026: { ...lot.directQualifiedDividendFacts2026, sourceTaxYear: String(year), positionEnded: false },
    }],
    brokerageEntries: [],
  };
  state.federalOrdinaryPaperDraft = {
    ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null, combinedInvestmentReturnConfirmed: null,
    bankStatementReference: "2026 savings original", dividendStatementReference: lot.originalStatementReference,
    noScheduleBTriggersConfirmed: true, dividendHoldingConfirmed: true,
  };
  await seedGuidedState(page, id, jumpToSection(state, "review"));

  const details = page.getByRole("region", { name: "Federal estimate details", exact: true });
  const bankOriginal = details.getByRole("combobox", { name: "Original bank Form 1099-INT PDF", exact: true });
  const dividendOriginal = details.getByRole("combobox", { name: "Original Form 1099-DIV PDF", exact: true });
  const [bankId] = await bankOriginal.selectOption({ label: uploads[0].name });
  const [dividendId] = await dividendOriginal.selectOption({ label: uploads[1].name });
  expect(bankId).not.toBe(dividendId);
  await details.getByRole("combobox", { name: /^I matched the recipient, payer and amounts on both original statements to my records\./ }).selectOption("true");
  await details.getByRole("button", { name: "Confirm federal estimate details", exact: true }).click();
  const confirmed = details.getByText("Federal estimate details confirmed.", { exact: true });
  await expect(confirmed).toBeVisible();

  await page.reload();
  await expect(confirmed).toBeVisible();
  await expect(bankOriginal).toHaveValue(bankId);
  await expect(dividendOriginal).toHaveValue(dividendId);
  const reopened = await savedGuidedState(page, id);
  expect(reopened.sectionData["income-investments"]).toMatchObject({
    interestEntries: [{ interestIncome: bank.interestIncome }],
    dividendEntries: [{ ordinaryDividends: dividend.ordinaryDividends, qualifiedDividends: dividend.qualifiedDividends }],
  });
  expect(reopened.federalOrdinaryPaperDraft).toMatchObject({
    bankAttachment: { documentId: bankId, sha256: createHash("sha256").update(uploads[0].buffer).digest("hex") },
    dividendAttachment: { documentId: dividendId, sha256: createHash("sha256").update(uploads[1].buffer).digest("hex") },
  });

  await page.getByRole("button", { name: "Switch to advanced mode", exact: true }).click();
  const estimate = page.getByRole("region", { name: "Federal Form 1040 estimate", exact: true });
  for (const [line, amount] of [
    ["Wages · line 1a", "$35000"], ["Taxable interest · line 2b", "$1700"],
    ["Qualified dividends · line 3a", "$600"], ["Ordinary dividends · line 3b", "$1650"],
    ["Tax · line 16", "$2353"], ["W-2 withholding · line 25a", "$2000"], ["Amount due · line 37", "$353"],
  ]) {
    const row = estimate.locator("dl > div").filter({ has: page.getByText(line, { exact: true }) });
    await expect(row.locator("dd")).toHaveText(amount);
  }
  await expect(estimate.getByText("Viva La Tax does not provide a filing copy for this 2026 estimate.")).toBeVisible();
  const bundle = page.getByRole("region", { name: "Draft Return Bundle", exact: true });
  await expect(bundle).toContainText("Filled tax forms and filing copies are unavailable for 2026.");
  await expect(bundle.getByRole("button", { name: /download.*(?:pdf|filing copy)|file return/i })).toHaveCount(0);
  await expect(bundle.getByRole("link", { name: /download.*(?:pdf|filing copy)|file return/i })).toHaveCount(0);
});
