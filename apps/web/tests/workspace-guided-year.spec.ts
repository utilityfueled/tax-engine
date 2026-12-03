import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { PDFDocument, PDFTextField } from "pdf-lib";
import { readFile } from "node:fs/promises";
import { taxpayerFacts2025 } from "./guided-fixtures";

function workspaceGuidedYearAt(viewport: { width: number; height: number }) {
  return async ({ page }: { page: Page }, testInfo: TestInfo) => {
    await page.setViewportSize(viewport);
    const requests: { url: string; body: string }[] = [];
    page.on("request", request => requests.push({ url: request.url(), body: request.postData() ?? "" }));
    await page.goto("/");
    await page.evaluate(() => localStorage.setItem("tax-engine:guided-mode", "false"));
    await page.getByRole("button", { name: /start your tax return/i }).click();
    await expect(page).toHaveURL(/\/returns\/(?!new)[a-z0-9-]+/i);
    const id = new URL(page.url()).pathname.split("/").at(-1);
    if (!id) throw new Error("Synthetic workspace ID is missing.");
    await expect.poll(() => page.evaluate(id => {
      const stored = JSON.parse(localStorage.getItem("tax-engine.return-workspaces.v1") ?? "{}");
      return Boolean(stored.workspaces?.[id]);
    }, id)).toBe(true);
    await page.evaluate(({ id, facts }) => {
      localStorage.setItem(`tax-engine.guided-flow-state.v1:${id}`, JSON.stringify({
        phase: "complete", taxYear: 2025,
        segmentation: { filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null },
        currentSectionIndex: 5, completedSections: ["personal-info", "deductions", "credits", "payments", "review", "final-review"],
        sectionData: { "personal-info": facts },
      }));
      localStorage.setItem(`tax-engine:guided-mode:${id}`, "false");
      // Do not edit the workspace year or insert document records. The saved
      // actual interview is the sole source for this guided-only return year.
    }, { id, facts: taxpayerFacts2025 });
    await page.reload();
    const summary = page.getByRole("region", { name: "Return Summary", exact: true });
    const year = summary.locator("article").filter({ has: page.getByText("target tax year", { exact: true }) });
    const checklist = page.getByRole("region", { name: "Checklist", exact: true });
    await expect(year.locator("strong")).toHaveText("2025");
    await expect(checklist).toContainText("Guided facts saved");
    await expect(checklist).toContainText("Complete guided questions");
    await expect(summary).not.toContainText("not yet determined");
    const saved = await page.evaluate(id => JSON.parse(localStorage.getItem("tax-engine.return-workspaces.v1") ?? "{}").workspaces[id], id);
    expect(saved.documents).toEqual([]);
    expect(saved.structuredFacts).toEqual([]);
    const bundle = page.getByRole("region", { name: "Return Bundle", exact: true });
    await expect(bundle).not.toContainText("Upload at least one document");
    await expect(bundle).toContainText("Filing exports are not yet qualified");
    const jsonDownload = page.waitForEvent("download");
    await bundle.getByRole("button", { name: "Download Return Bundle (.json)", exact: true }).click();
    const json = await jsonDownload;
    const jsonPath = await json.path();
    if (!jsonPath) throw new Error("JSON review summary was not downloaded.");
    const downloaded = JSON.parse(await readFile(jsonPath, "utf8"));
    expect(downloaded.manifest).toMatchObject({ targetTaxYear: 2025, localOnly: true, returnStatus: "ready-to-recompute" });
    expect(JSON.stringify(downloaded)).not.toContain("900-70-0001");
    expect(requests.some(request => request.body.includes("900-70-0001"))).toBe(false);
    const pdfDownload = page.waitForEvent("download");
    const pdfResponse = page.waitForResponse(response => response.url().endsWith("/api/workspace/filled-return"));
    await bundle.getByRole("button", { name: "Download Review PDF", exact: true }).click();
    expect((await pdfResponse).status()).toBe(200);
    const pdf = await pdfDownload;
    const pdfPath = await pdf.path();
    if (!pdfPath) throw new Error("Actual guided review PDF was not downloaded.");
    expect(pdf.suggestedFilename()).toContain("review-return");
    const document = await PDFDocument.load(await readFile(pdfPath));
    expect(document.getPageCount()).toBeGreaterThan(1);
    const formValues = document.getForm().getFields().filter(field => field instanceof PDFTextField).map(field => field.getText());
    expect(JSON.stringify(formValues)).not.toContain("900-70-0001");
    await page.screenshot({ path: testInfo.outputPath(`guided-year-${viewport.width}.png`), fullPage: true });

    for (const taxYear of [null, 2026]) {
      await page.evaluate(({ id, taxYear }) => {
        const key = `tax-engine.guided-flow-state.v1:${id}`;
        const flow = JSON.parse(localStorage.getItem(key)!);
        flow.taxYear = taxYear;
        localStorage.setItem(key, JSON.stringify(flow));
      }, { id, taxYear });
      await page.reload();
      await expect(year.locator("strong")).toHaveText(taxYear === null ? "not set yet" : "2026 (limited federal calculations)");
      await expect(checklist.locator("li").filter({ hasText: "Check tax year and source facts" })).toContainText("blocked");
      await expect(checklist.locator("li").filter({ hasText: "Review summary and completed return" })).toContainText("blocked");
      const draftBundle = page.getByRole("region", { name: "Draft Return Bundle", exact: true });
      await expect(draftBundle).toBeVisible();
      if (taxYear === 2026) {
        await expect(draftBundle).toContainText("Download the 2026 workspace summary, checklist and review notes as JSON.");
        await expect(draftBundle).toContainText("Filled tax forms and filing copies are unavailable for 2026.");
        await expect(draftBundle).toContainText("Use the encrypted recovery backup to save and restore those answers and original files.");
        await expect(draftBundle).not.toContainText("current forms data");
        await expect(draftBundle.getByText("Supporting-form index", { exact: true })).toBeVisible();
        await expect(draftBundle.getByText("Filing availability notes", { exact: true })).toBeVisible();
        const draftDownload = page.waitForEvent("download");
        await draftBundle.getByRole("button", { name: "Download Draft Return Bundle (.json)", exact: true }).click();
        const draft = await draftDownload;
        const draftPath = await draft.path();
        if (!draftPath) throw new Error("2026 JSON draft summary was not downloaded.");
        expect(draft.suggestedFilename()).toMatch(/-2026-tax-return\.json$/u);
        const draftContents = await readFile(draftPath, "utf8");
        const draftSummary = JSON.parse(draftContents) as { manifest: unknown; files: Array<{ path: string; contents: string }> };
        expect(draftSummary.manifest).toMatchObject({ targetTaxYear: 2026, returnStatus: "needs-review", localOnly: true });
        const supportingForms = draftSummary.files.find(file => file.path === "02-supporting-forms.json");
        if (!supportingForms) throw new Error("2026 JSON draft summary omitted its supporting forms index.");
        expect(JSON.parse(supportingForms.contents).highlightedLines).toEqual([]);
        expect(draftContents).not.toContain("900-70-0001");
        await draftBundle.screenshot({ path: testInfo.outputPath(`draft-2026-bundle-${viewport.width}.png`) });
      } else {
        await expect(draftBundle).toContainText("current forms data");
      }
      await expect(page.getByText("Your return bundle is ready.", { exact: false })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Download Review PDF", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Download Draft Filled Return PDF", exact: true })).toHaveCount(0);
    }
    expect(requests.filter(request => !request.url.endsWith("/api/workspace/filled-return")).some(request => request.body.includes("900-70-0001"))).toBe(false);
  };
}

test("restores a guided-only year and blocks unknown or unsupported years at 1280px", workspaceGuidedYearAt({ width: 1280, height: 900 }));
test("restores a guided-only year and blocks unknown or unsupported years at 390px", workspaceGuidedYearAt({ width: 390, height: 844 }));
