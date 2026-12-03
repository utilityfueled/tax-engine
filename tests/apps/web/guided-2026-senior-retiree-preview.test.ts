// @vitest-environment jsdom
/** Spec: spec/federal/ordinary-single-senior-retiree-paper.yaml#provisional_guided_2026 */
import assert from "node:assert/strict";
import { createElement, type ComponentProps } from "react";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { expect, it, vi } from "vitest";
import { ReturnWorkspaceScreen } from "@/components/return-workspace-screen";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import { emptyDeductionData, loadGuidedFlowState, resumeInterviewAtSection, saveGuidedFlowState, updateSectionData, validateSection } from "@/lib/guided-interview-flow";
import { computeGuidedPreviewEvaluation, computeGuidedPreviewOutcome } from "@/lib/guided-preview-compute";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { confirmWorkspaceDocumentTaxYear, createWorkspaceRecord, getWorkspace, ingestFilesIntoWorkspace, saveWorkspaceSnapshot } from "@/lib/workspace-storage";
import { emptySchedule1AData } from "@/lib/guided-schedule-1-a-facts";
import { hasGuidedSingleSeniorRetiree } from "@/lib/guided-single-senior-retiree";
import { calculateFederalTax } from "@/engine/federal";
import { TaxYearInputSchema } from "@/models/inputs";
import { assertPdfExportAllowed } from "@/pdf/export-policy";
import { completeInterestSource, completeRetirementSource, completeSocialSecuritySource, completeSocialSecurityTreatment, startCompleteInterview } from "../../guided-interview/complete-facts";
import { mountGuidedPanel } from "./guided-panel-dom";

vi.mock("next/link", () => ({ default: (props: ComponentProps<"a">) => createElement("a", props) }));

function guided(year: 2025 | 2026, pension = "31000", benefits = "18000") {
  const state = startCompleteInterview({ filingStatus: "single", lifeEvents: ["additional-deductions"], stateCode: null,
    incomeTypes: ["retirement", "social-security"] }, year);
  const personal = state.sectionData["personal-info"];
  assert.ok(personal);
  personal.dateOfBirth = "1958-01-01";
  state.sectionData.deductions = { ...emptyDeductionData };
  state.sectionData["income-retirement"] = { entries: [{ ...completeRetirementSource, sourceTaxYear: String(year),
    grossDistribution: pension, taxableAmount: pension, federalWithheld: "1500" }] };
  state.sectionData["income-social-security"] = { ...completeSocialSecurityTreatment, netBenefits: "", federalWithheld: "",
    ordinary2026ObservedThrough: "2026-01-15", entries: [{ ...completeSocialSecuritySource, sourceTaxYear: String(year), benefitsPaid: benefits,
      netBenefits: benefits, federalWithheld: "300" }] };
  state.sectionData["additional-deductions"] = { schedule1A: {
    ...emptySchedule1AData, sourceTaxYear: String(year), sourceReference: "Synthetic senior evidence", sourceFactsConfirmed: true,
    allSourcesIncluded: true, excludedPuertoRicoIncome: "0", form4563Exclusion: "0", seniorOwners: ["primary"],
  } };
  return state;
}

it("previews confirmed 2026 pension and Social Security after saving and reopening", () => {
  const state = guided(2026);
  const map = new Map<string, string>();
  const storage = { setItem: (key: string, value: string) => { map.set(key, value); }, getItem: (key: string) => map.get(key) ?? null } as Storage;
  for (const section of ["income-retirement", "income-social-security", "additional-deductions"] as const) {
    expect(validateSection(state, section).status, JSON.stringify(validateSection(state, section))).toBe("complete");
  }
  expect(saveGuidedFlowState(storage, "retiree-audit", state)).toBe(true);
  const reopened = loadGuidedFlowState(storage, "retiree-audit");
  assert.ok(reopened);
  const input = TaxYearInputSchema.parse(buildTaxInputFromGuidedData(reopened));
  expect(input).toEqual(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(state)));
  expect(input).toMatchObject({ deductionElection: "standard", taxpayer: { taxYear: 2026 }, w2s: [],
    form1099R: [{ taxableAmount: "31000", federalWithheld: "1500" }],
    formSSA1099: [{ netBenefits: "18000", federalWithheld: "300" }],
    schedule1A: { seniorOwners: ["primary"] },
  });
  expect(hasGuidedSingleSeniorRetiree(reopened)).toBe(false);
  expect(computeGuidedPreviewOutcome(reopened)).toMatchObject({
    metrics: { provisionalFederal: { observedThrough: "2026-01-15" }, totalIncome: "40600", agi: "40600", taxableIncome: "16450",
      totalTax: "1729", totalPayments: "1800", refund: "71", amountOwed: "0", state: null },
    blockedBy: null,
  });
  expect(computeGuidedPreviewEvaluation(reopened)).toMatchObject({ sourceReplaySucceeded: false, schoolReplaySucceeded: false });
  expect(() => calculateFederalTax(input)).toThrow(/Tax year 2026 rule pack .* incomplete/);
  expect(() => assertPdfExportAllowed(2026, 2026, "review")).toThrow(/No qualified review PDF mapping/);
  expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/Filing exports are unavailable/);
});

it("uses reported whole dollars at the 2026 $35,700 tax table boundary", () => {
  expect(computeGuidedPreviewOutcome(guided(2026, "40000.49", "24116.49"))).toMatchObject({
    metrics: { agi: "59849", taxableIncome: "35699", totalTax: "4033", amountOwed: "2233" }, blockedBy: null,
  });
});

it("applies the 2026 senior deduction phaseout to AGI with taxable Social Security", () => {
  expect(computeGuidedPreviewOutcome(guided(2026, "52100", "30000"))).toMatchObject({
    metrics: { agi: "77600", taxableIncome: "53606", totalTax: "6510", amountOwed: "4710" }, blockedBy: null,
  });
});

it("holds an unsupported distribution or unconfirmed original", () => {
  const unsupported = guided(2026);
  const pension = unsupported.sectionData["income-retirement"]?.entries[0];
  assert.ok(pension);
  pension.distributionCode = "1";
  expect(computeGuidedPreviewOutcome(unsupported).metrics).toBeNull();

  const unconfirmed = guided(2026);
  const benefit = unconfirmed.sectionData["income-social-security"]?.entries?.[0];
  assert.ok(benefit);
  benefit.sourceFactsConfirmed = false;
  expect(computeGuidedPreviewOutcome(unconfirmed).metrics).toBeNull();
});

it("requires a current observation date and holds other income or deductions", () => {
  const noDate = guided(2026);
  const unobserved = noDate.sectionData["income-social-security"];
  assert.ok(unobserved);
  delete unobserved.ordinary2026ObservedThrough;
  expect(computeGuidedPreviewOutcome(noDate)).toMatchObject({ metrics: null, blockedBy: expect.stringContaining("actual retirement records") });

  const futureDate = guided(2026);
  const futureBenefits = futureDate.sectionData["income-social-security"];
  assert.ok(futureBenefits);
  futureBenefits.ordinary2026ObservedThrough = "2099-05-01";
  expect(computeGuidedPreviewOutcome(futureDate).metrics).toBeNull();

  const itemizes = guided(2026);
  itemizes.sectionData.deductions = { ...emptyDeductionData, method: "itemized" };
  expect(computeGuidedPreviewOutcome(itemizes).metrics).toBeNull();

  const otherIncome = guided(2026);
  otherIncome.segmentation.incomeTypes.push("w2-wages");
  expect(computeGuidedPreviewOutcome(otherIncome).metrics).toBeNull();

  const retainedInterest = guided(2026);
  retainedInterest.sectionData.review = { qof2026Disclosure: false };
  retainedInterest.sectionData["income-investments"] = {
    interestEntries: [{ ...completeInterestSource, sourceTaxYear: "2026", interestIncome: "1" }],
    dividendEntries: [], brokerageEntries: [],
  };
  expect(TaxYearInputSchema.parse(buildTaxInputFromGuidedData(retainedInterest)).form1099Int).toHaveLength(1);
  expect(computeGuidedPreviewOutcome(retainedInterest).metrics).toBeNull();
});

it("requires a new observation date after either actual statement changes", () => {
  const state = guided(2026);
  const pension = state.sectionData["income-retirement"]?.entries[0];
  const benefits = state.sectionData["income-social-security"];
  const benefit = benefits?.entries?.[0];
  assert.ok(pension && benefits && benefit);
  const editedPension = updateSectionData(state, "income-retirement", { entries: [{ ...pension, federalWithheld: "1501" }] });
  const editedBenefits = updateSectionData(state, "income-social-security", { ...benefits, entries: [{ ...benefit, federalWithheld: "301" }] });
  for (const edited of [editedPension, editedBenefits]) {
    expect(edited.sectionData["income-social-security"]?.ordinary2026ObservedThrough).toBeUndefined();
    expect(computeGuidedPreviewOutcome(edited).metrics).toBeNull();
  }
  const dated = updateSectionData(editedPension, "income-social-security", { ...benefits, ordinary2026ObservedThrough: "2026-01-16" });
  expect(computeGuidedPreviewOutcome(dated).metrics?.refund).toBe("72");
});

it("holds an eligible governmental 457(b) distribution", () => {
  const state = guided(2026);
  const pension = state.sectionData["income-retirement"]?.entries[0];
  assert.ok(pension);
  Object.assign(pension, { eligibleGovernmental457bPlan: true, governmental457bTransferredTaxableAmount: "1200" });
  expect(validateSection(state, "income-retirement").status).toBe("complete");
  expect(computeGuidedPreviewOutcome(state).metrics).toBeNull();
});

const unrelatedW2: WorkspaceDocumentRecord = {
  id: "test-actual-w2", name: "additional-w2.pdf", taxYear: 2026, uploadedAt: "2026-11-01T12:00:00.000Z", size: 1200,
  kind: "w2", coverage: "supported", label: "Form W-2", notes: "Fictional original", matchedFixtureId: null, seededFactIds: [],
};

const ssaOriginal: WorkspaceDocumentRecord = { ...unrelatedW2, id: "test-actual-ssa", name: "benefits.pdf", kind: "ssa-1099", label: "SSA-1099" };

async function unclassifiedImageUpload(year: 2025 | 2026 | null) {
  const png = Uint8Array.from(Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+iO1sAAAAASUVORK5CYII=", "base64",
  ));
  const image = new File([png], "statement-scan.png", { type: "image/png" });
  const prepared = await prepareUploadableFiles([image]);
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("unclassified-retirement-upload"), prepared, "self-host");
  const document = workspace.documents[0];
  expect(document).toMatchObject({ kind: "unknown", taxYear: null, matchedFixtureId: null });
  const selected = year === null ? workspace : confirmWorkspaceDocumentTaxYear(workspace, document.id, year);
  return selected.documents[0];
}

async function withWorkspace(documents: WorkspaceDocumentRecord[], check: (panel: Awaited<ReturnType<typeof mountGuidedPanel>>) => Promise<void>) {
  const workspace = { ...createWorkspaceRecord("test-2026-retiree-ticker"), documents };
  const state = resumeInterviewAtSection(guided(2026), "review");
  expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
  saveWorkspaceSnapshot(localStorage, workspace);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  const scroll = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  const elementScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTo");
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { value: vi.fn(), configurable: true });
  try {
    const panel = await mountGuidedPanel(createElement(ReturnWorkspaceScreen, { workspaceId: workspace.id, deploymentMode: "self-host" }));
    try {
      await check(panel);
      expect(getWorkspace(localStorage, workspace.id)?.returnSummary.status).toBe("needs-review");
    } finally { await panel.dispose(); }
  } finally {
    scroll.mockRestore();
    if (elementScroll) Object.defineProperty(HTMLElement.prototype, "scrollTo", elementScroll);
    else Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
    vi.unstubAllGlobals();
    localStorage.clear();
  }
}

function expectDatedActualEstimate(hero: Element | null | undefined) {
  expect.soft(hero?.querySelector(".guided-ticker-label")?.textContent).toBe("Provisional Federal Refund");
  expect.soft(hero?.querySelector(".guided-ticker-value-hero")?.textContent).toContain("$71");
  expect.soft(hero?.textContent).toMatch(/Actual income and withholding through 2026-01-15\./u);
  expect.soft(hero?.querySelector("time")?.dateTime).toBe("2026-01-15");
}

it("shows dated actual amounts on the guided ticker, review, and advanced ticker", async () => {
  const priorYearScan = await unclassifiedImageUpload(2025);
  const synthetic = { ...priorYearScan, id: "guided:retiree-placeholder", taxYear: null };
  const training = { ...priorYearScan, id: "training-upload", taxYear: 2026, kind: "training-scenario" as const };
  const blankFixture = { ...unrelatedW2, id: "blank-w2", matchedFixtureId: "irs-w2-2026" };
  await withWorkspace([{ ...unrelatedW2, taxYear: 2025 }, ssaOriginal, priorYearScan, synthetic, training, blankFixture], async panel => {
    expectDatedActualEstimate(panel.container.querySelector(".guided-refund-ticker-sticky .guided-ticker-item-hero"));
    expectDatedActualEstimate(panel.container.querySelector(".guided-review-result-banner .guided-ticker-item-hero"));
    expect(panel.container.textContent).toContain("Filing is unavailable");
    await panel.click("Switch to advanced mode");
    expectDatedActualEstimate(panel.container.querySelector(".guided-refund-ticker-sticky .guided-ticker-item-hero"));
  });
});

async function expectUploadHold(documents: WorkspaceDocumentRecord[]) {
  await withWorkspace(documents, async panel => {
    const hold = "Review the uploaded tax documents before viewing this provisional estimate.";
    expect.soft(panel.container.textContent?.includes(hold)).toBe(true);
    expect.soft(panel.container.textContent?.includes("Provisional Federal Refund")).toBe(false);
    expect.soft(panel.container.querySelector(".guided-review-result-banner")).toBeNull();
    await panel.click("Switch to advanced mode");
    expect.soft(panel.container.textContent?.includes(hold)).toBe(true);
    expect.soft(panel.container.textContent?.includes("Provisional Federal Refund")).toBe(false);
  });
}

it("holds a recognized additional W-2 of year 2026 in both modes", async () => expectUploadHold([unrelatedW2]));
it("holds a recognized additional W-2 of year unknown in both modes", async () => expectUploadHold([{ ...unrelatedW2, taxYear: null }]));
it("holds two recognized current SSA originals in both modes", async () =>
  expectUploadHold([ssaOriginal, { ...ssaOriginal, id: "test-actual-second-ssa", name: "other-benefits.pdf" }]));

it("holds an unclassified image upload without a known tax year in both modes", async () =>
  expectUploadHold([await unclassifiedImageUpload(null)]));

it("holds an unclassified image upload confirmed as 2026 in both modes", async () =>
  expectUploadHold([await unclassifiedImageUpload(2026)]));
