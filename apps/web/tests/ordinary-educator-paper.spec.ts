import { expect, test } from "@playwright/test";
import { getGuidedSectionRoute, jumpToSection, type GuidedFlowState } from "../src/lib/guided-interview-flow";
import { prepareGuidedFederalEducatorPaperReturn } from "../src/lib/guided-federal-ordinary-paper-sources";
import { calculateOrdinaryW2Form1040WithEducatorExpense } from "../../../src/engine/forms/form-1040-ordinary-w2-candidate";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../../tests/guided-interview/ordinary-w2-paper";
import { confirmTeacherPaperSources, enterClassroomReceipt } from "./helpers/ordinary-educator-paper";

for (const year of [2025, 2026] as const) test.describe(String(year), () => {
  test("collects a teacher's school and receipts through the interview and reopens the confirmed return", async ({ page }) => {
    const protectedRequests: string[] = [];
    page.on("request", request => {
      const path = new URL(request.url()).pathname;
      if (/^\/api\/(?:workspace\/filled-return|provider(?:\/.*)?|business-expense-analysis|self-employment-income-analysis)\/?$/.test(path)) {
        protectedRequests.push(path);
      }
    });
    await page.goto("/returns/new");
    await page.waitForURL(/\/returns\/(?!new)[a-z0-9-]+/, { waitUntil: "commit" });
    const id = new URL(page.url()).pathname.split("/").at(-1);
    if (!id) throw new Error("Expected the created workspace ID");
    await expect.poll(() => page.evaluate(id => Boolean(JSON.parse(localStorage.getItem("tax-engine.return-workspaces.v1") ?? "{}").workspaces?.[id]), id)).toBe(true);
    // Enter at the existing wage-only checkpoint. Every teacher field and both confirmations are entered in the browser.
    const wage = ordinaryW2Interview(year);
    wage.segmentation.lifeEvents = ["educator-expenses"];
    const payroll = wage.sectionData["income-w2"]?.entries[0];
    if (!payroll) throw new Error("Expected the entered W-2 checkpoint");
    payroll.federalWithheld = "1900.49";
    wage.federalOrdinaryPaperDraft = { ...ordinaryW2PaperFacts(year), ordinaryReturnConfirmed: null };
    wage.completedSections = getGuidedSectionRoute(wage).map(section => section.id);
    const state = jumpToSection(wage, "adjustments");
    await page.evaluate(({ id, state }) => {
      localStorage.setItem("tax-engine:guided-mode:" + id, "true");
      localStorage.setItem("tax-engine.guided-flow-state.v1:" + id, JSON.stringify(state));
    }, { id, state });
    await page.reload();
    await enterClassroomReceipt(page, year);
    await page.getByRole("button", { name: "Review & Summary", exact: true }).click();
    await confirmTeacherPaperSources(page, year);
    await page.reload();
    await expect(page.getByText(year === 2026 ? /Federal estimate details confirmed/ : /Federal paper sources confirmed/)).toBeVisible();
    const reopened: GuidedFlowState = await page.evaluate(id => JSON.parse(localStorage.getItem("tax-engine.guided-flow-state.v1:" + id) ?? "null"), id);
    const inputs = prepareGuidedFederalEducatorPaperReturn(reopened);
    if (!inputs) throw new Error("The reopened teacher originals could not be reconciled");
    const amounts = calculateOrdinaryW2Form1040WithEducatorExpense(inputs.sources, inputs.workpaper, "2026-12-01");
    expect(amounts.form1040.lines).toMatchObject({ "10": year === 2025 ? "300" : "350", "16": year === 2025 ? "2039" : "1981", "25a": "1900", "37": year === 2025 ? "139" : "81" });
    expect(protectedRequests).toEqual([]);
  });
});
