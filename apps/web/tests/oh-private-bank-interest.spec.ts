// Spec: state/oh-ordinary-interest-retirement-official-review.yaml#identified-resident-bank-interest.
import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { checkPrivatePaperResponse } from "./helpers/private-paper-response";
import { getGuidedSectionRoute, jumpToSection } from "../src/lib/guided-interview-flow";
import { ohioBankCopy2, ohioPrivateBankGuided } from "../../../tests/fixtures/oh-private-bank-interest-guided";
import { printedRows } from "../../../tests/pdf/printed-page-text";
import { savedGuidedState, seedGuidedState, startGuidedReturn } from "./helpers/journey-distribution";

for (const scenario of [
  { name: "April balance due", date: "2026-04-01", due: "67", withheld: "600", result: "Balance due: $67", amount: "67" },
  { name: "December refund", date: "2026-12-03", due: null, withheld: "1000", result: "Requested refund: $333", amount: "333" },
]) {
  test(`confirms bank interest, reopens and verifies access to the identified Ohio return for the ${scenario.name}`, async ({ page }) => {
    const privatePaper = await checkPrivatePaperResponse(
      await page.request.get("/api/workspace/paper-rehearsal-blank?year=2025&form=oh-it1040-bundle"));
    await page.clock.setFixedTime(new Date(`${scenario.date}T12:00:00`));
    const state = ohioPrivateBankGuided("5001", scenario.due, "35000", scenario.withheld);
    delete state.federalOrdinaryPaperDraft!.confirmation;
    state.completedSections = getGuidedSectionRoute(state).map(section => section.id);
    const id = await startGuidedReturn(page);
    await seedGuidedState(page, id, jumpToSection(state, "review"));
    const federal = page.getByRole("region", { name: "Federal paper return details" });
    await federal.getByRole("button", { name: "Confirm federal paper sources" }).click();
    await expect(federal.getByText(/^Federal paper sources confirmed/)).toBeVisible();
    await page.reload();
    expect((await savedGuidedState(page, id)).federalOrdinaryPaperDraft?.confirmation).toBeTruthy();
    await page.getByRole("button", { name: "Switch to advanced mode" }).click();
    const ohio = page.getByRole("region", { name: "Private Ohio paper return" });
    if (!privatePaper) {
      await expect(page.getByRole("button", { name: "Start guided interview", exact: true })).toBeVisible();
      await expect(ohio).toHaveCount(0);
      return;
    }
    await expect(ohio.getByText(/Box 1 interest from one domestic bank statement/)).toBeVisible();
    for (const [label, value] of [
      ["Employee first name", ohioBankCopy2.firstName], ["Middle initial, if any", ohioBankCopy2.middleInitial],
      ["Employee last name", ohioBankCopy2.lastName], ["Box a · Employee SSN", ohioBankCopy2.ssn],
      ["Box b · Employer EIN", ohioBankCopy2.employerEin], ["Box 1 · Wages", ohioBankCopy2.wages],
      ["Box 2 · Federal income tax withheld", ohioBankCopy2.federalWithheld],
      ["Box 15 · Employer Ohio ID, including every digit", ohioBankCopy2.ohioEmployerID],
      ["Box 16 · Ohio wages", ohioBankCopy2.stateWages], ["Box 17 · Ohio income tax withheld", scenario.withheld],
      ["Current mailing street or P.O. box", ohioBankCopy2.street], ["Mailing city", ohioBankCopy2.city],
      ["Mailing state abbreviation", ohioBankCopy2.state], ["Five-digit mailing ZIP", ohioBankCopy2.zip],
      ["Daytime telephone", ohioBankCopy2.telephone],
    ] as const) await ohio.getByLabel(label, { exact: true }).fill(value);
    await ohio.getByRole("checkbox").check();
    await ohio.getByRole("button", { name: "Prepare Ohio IT 1040 and Schedule of Withholding" }).click();
    await expect(ohio.getByText(scenario.result)).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent("download"), ohio.getByRole("link", { name: "Download Ohio IT 1040 and Schedule of Withholding" }).click()]);
    const saved = JSON.stringify(await savedGuidedState(page, id));
    expect(saved).not.toContain(ohioBankCopy2.telephone);
    expect(saved).not.toContain(ohioBankCopy2.street);
    expect(download.suggestedFilename()).toBe("2025-Ohio-IT1040-and-Withholding.pdf");
    const pages = await printedRows(await readFile(await download.path()), [1, 2, 3, 4]);
    for (const [i, values] of [
      ["JORDAN", "111223333", "40001", "2150", "37851"], ["667", scenario.withheld, scenario.amount], ["907000612", "35000", "2000", scenario.withheld], ["111223333"],
    ].entries()) for (const value of values) expect(pages[i]?.some(item => item.str.trim() === value)).toBe(true);
  });
}
