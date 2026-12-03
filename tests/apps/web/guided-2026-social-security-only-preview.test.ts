// @vitest-environment jsdom
/** Spec: spec/federal/ordinary-social-security-only-2026-preview.yaml */
import assert from "node:assert/strict";
import { createElement, type ComponentProps } from "react";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReturnWorkspaceScreen } from "@/components/return-workspace-screen";
import { hasConflictingSocialSecurityOnlyDocuments } from "@/lib/guided-2026-social-security-only-preview";
import { emptyDeductionData, loadGuidedFlowState, resumeInterviewAtSection, saveGuidedFlowState, updateSectionData } from "@/lib/guided-interview-flow";
import { computeGuidedPreviewEvaluation, computeGuidedPreviewOutcome } from "@/lib/guided-preview-compute";
import { createWorkspaceRecord, getWorkspace, saveWorkspaceSnapshot } from "@/lib/workspace-storage";
import { assertPdfExportAllowed } from "@/pdf/export-policy";
import { completeSocialSecuritySource, completeSocialSecurityTreatment, startCompleteInterview } from "../../guided-interview/complete-facts";
import { mountGuidedPanel } from "./guided-panel-dom";

vi.mock("next/link", () => ({ default: (props: ComponentProps<"a">) => createElement("a", props) }));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2027, 0, 19, 12));
});
afterEach(() => vi.useRealTimers());

function guided(filingStatus: "single" | "mfj" = "single") {
  const state = startCompleteInterview({ filingStatus, lifeEvents: [], stateCode: null, incomeTypes: ["social-security"] }, 2026);
  const personal = state.sectionData["personal-info"];
  assert.ok(personal);
  personal.dateOfBirth = "1958-01-01";
  state.sectionData.deductions = { ...emptyDeductionData };
  state.sectionData["income-social-security"] = {
    ...completeSocialSecurityTreatment, netBenefits: "", federalWithheld: "",
    entries: [{ ...completeSocialSecuritySource, accountReference: "actual-ssa.pdf", sourceTaxYear: "2026",
      benefitsPaid: "60000", netBenefits: "60000", federalWithheld: "300.49" }],
    ssaOnly2026: { scope: "complete-year", observedThrough: "2026-12-31", onlySocialSecurityConfirmed: true },
  };
  return state;
}

const unknown: WorkspaceDocumentRecord = {
  id: "test-actual-unknown", name: "retirement-scan.pdf", uploadedAt: "2026-11-01T12:00:00.000Z", size: 1200,
  taxYear: null, kind: "unknown", coverage: "needs-review", label: "Unclassified", notes: "Fictional original",
  matchedFixtureId: null, seededFactIds: [],
};
const original: WorkspaceDocumentRecord = { ...unknown, id: "test-actual-ssa", name: "Actual-SSA.pdf",
  kind: "ssa-1099", taxYear: 2026, coverage: "supported", label: "SSA-1099" };

async function withWorkspace(documents: WorkspaceDocumentRecord[], check: (panel: Awaited<ReturnType<typeof mountGuidedPanel>>) => Promise<void>) {
  const workspace = { ...createWorkspaceRecord("test-2026-ssa-only-ticker"), documents };
  const state = resumeInterviewAtSection(guided(), "review");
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

it("shows saved provisional amounts in Guided and Advanced", async () => {
  await withWorkspace([original, { ...unknown, taxYear: 2025 }], async panel => {
    const reopened = loadGuidedFlowState(localStorage, "test-2026-ssa-only-ticker");
    assert.ok(reopened);
    expect(computeGuidedPreviewEvaluation(reopened)).toMatchObject({ sourceReplaySucceeded: false, schoolReplaySucceeded: false });
    expect(computeGuidedPreviewOutcome(reopened)).toMatchObject({ blockedBy: null, metrics: {
      agi: "2500", taxableIncome: "0", totalTax: "0", totalPayments: "300", refund: "300", amountOwed: "0", state: null,
      provisionalFederal: { observedThrough: "2026-12-31", socialSecurityOnly: {
        exactWithholding: "300.49", scope: "complete-year", filingReview: "review-withholding-refund",
      } },
    } });
    function expectEstimate(selector: string) {
      const hero = panel.container.querySelector(selector);
      expect(hero?.textContent).toContain("Provisional Federal Refund");
      expect(hero?.textContent).toContain("$300.49");
      expect(hero?.textContent).toMatch(/complete 2026 calendar year/iu);
      expect(hero?.textContent).toMatch(/claim/iu);
      expect(hero?.querySelector("time")?.dateTime).toBe("2026-12-31");
    }
    expectEstimate(".guided-refund-ticker-sticky .guided-ticker-item-hero");
    expectEstimate(".guided-review-result-banner .guided-ticker-item-hero");
    await panel.click("Switch to advanced mode");
    expectEstimate(".guided-refund-ticker-sticky .guided-ticker-item-hero");
    expect(() => assertPdfExportAllowed(2026, 2026, "review")).toThrow(/No qualified review PDF mapping/);
    expect(() => assertPdfExportAllowed(2026, 2026, "filing")).toThrow(/Filing exports are unavailable/);
  });
});

it("holds an unclassified current or unresolved original in both modes", async () => {
  for (const document of [unknown, { ...unknown, taxYear: 2026 }]) {
    await withWorkspace([document], async panel => {
      function expectHold() {
        expect(panel.container.textContent).toContain("Review the uploaded tax documents before viewing this provisional estimate.");
        expect(panel.container.textContent).not.toContain("Provisional Federal Refund");
      }
      expectHold();
      await panel.click("Switch to advanced mode");
      expectHold();
    });
  }
  const state = guided();
  expect(hasConflictingSocialSecurityOnlyDocuments(state, [{ ...unknown, taxYear: 2025 }])).toBe(false);
  expect(hasConflictingSocialSecurityOnlyDocuments(state, [{ ...unknown, kind: "training-scenario" }])).toBe(false);
  expect(hasConflictingSocialSecurityOnlyDocuments(state, [{ ...unknown, kind: "w2", taxYear: 2026 }])).toBe(true);
  expect(hasConflictingSocialSecurityOnlyDocuments(state, [original, { ...original, id: "another-document" }])).toBe(true);
  expect(hasConflictingSocialSecurityOnlyDocuments(state, [{ ...original, name: "unconfirmed-record.pdf" }])).toBe(true);
});

it("holds a joint estimate until both taxpayers are accounted for", () => {
  const state = guided("mfj");
  expect(computeGuidedPreviewOutcome(state).metrics).toBeNull();
  const data = state.sectionData["income-social-security"];
  assert.ok(data?.ssaOnly2026 && data.entries);
  data.ssaOnly2026.noBenefits = { spouse: true };
  expect(computeGuidedPreviewOutcome(state).metrics).toMatchObject({ refund: "300" });
  const [entry] = data.entries;
  assert.ok(entry);
  data.entries[0] = { ...entry, recipient: "Taylor Example" };
  expect(computeGuidedPreviewOutcome(state).metrics).toBeNull();
});

it("requires new household coverage after a source or observation date changes", () => {
  const state = guided();
  const data = state.sectionData["income-social-security"];
  assert.ok(data?.entries && data.ssaOnly2026);
  const [entry] = data.entries;
  assert.ok(entry);
  const changedSource = updateSectionData(state, "income-social-security", { ...data, entries: [{ ...entry, federalWithheld: "301" }] });
  expect(changedSource.sectionData["income-social-security"]?.ssaOnly2026).toBeUndefined();
  expect(computeGuidedPreviewOutcome(changedSource).metrics).toBeNull();
  const changedDate = updateSectionData(state, "income-social-security", { ...data, ssaOnly2026: {
    ...data.ssaOnly2026, scope: "observed-to-date", observedThrough: "2026-12-01",
  } });
  expect(changedDate.sectionData["income-social-security"]?.ssaOnly2026?.onlySocialSecurityConfirmed).toBeUndefined();
  expect(computeGuidedPreviewOutcome(changedDate).metrics).toBeNull();
});
