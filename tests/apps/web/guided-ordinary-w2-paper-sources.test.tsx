// @vitest-environment jsdom
import React, { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { calculateOrdinaryW2Form1040 } from "@/engine/forms/form-1040-ordinary-w2-candidate";
import { buildTaxInputFromGuidedData } from "@/lib/guided-interview-bridge";
import {
  clearGuidedFlowState, loadGuidedFlowState, saveGuidedFlowState, updateSectionData,
} from "@/lib/guided-interview-flow";
import {
  confirmGuidedFederalOrdinaryPaperDraft,
  guidedFlowForReviewPdfRequest, prepareGuidedFederalOrdinaryPaperReturn, readGuidedFederalOrdinaryPaperSources,
} from "@/lib/guided-federal-ordinary-paper-sources";
import { advanceHostedGuidedDraft, clearHostedWorkspaceBrowserState, hostedGuidedDraftId } from "@/lib/hosted-workspace-browser-state";
import { exportWorkspaceRecovery, importWorkspaceRecovery } from "@/lib/workspace-recovery";
import { ensureWorkspace } from "@/lib/workspace-storage";
import { buildProviderInterviewAssistRequest } from "@/lib/provider-interview-request";
import { GuidedInterviewShell } from "@/components/guided-interview/guided-interview-shell";
import { PrivateFederalPaperCopy } from "@/components/private-federal-paper-copy";
import { ReturnWorkspaceScreen } from "@/components/return-workspace-screen";
import { ordinaryW2Interview as fixture, ordinaryW2PaperFacts as paperFacts } from "../../guided-interview/ordinary-w2-paper";
import { mountGuidedPanel } from "./guided-panel-dom";

it("checks the statutory employee box on the separate paper original before confirming or reopening", () => {
  for (const year of [2025, 2026] as const) {
    const state = fixture(year);
    const draft = { ...paperFacts(year), paperStatutoryEmployee: false };
    const confirmed = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
    for (const paperStatutoryEmployee of [true, null, undefined]) {
      state.federalOrdinaryPaperDraft = { ...confirmed, paperStatutoryEmployee };
      expect.soft(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
      expect.soft(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, paperStatutoryEmployee }))
        .toThrow(/statutory employee/i);
    }
    state.federalOrdinaryPaperDraft = confirmed;
    expect(prepareGuidedFederalOrdinaryPaperReturn(state)?.paper.originalW2).toMatchObject({ paperStatutoryEmployee: false });
  }
});

it("requires checked Box 8 on a separately held 2026 Copy B", () => {
  const state = fixture(2026);
  const draft = paperFacts(2026);
  const original = needed(state.sectionData["income-w2"]?.entries[0]);
  for (const allocatedTips of [undefined, ""]) {
    original.allocatedTips = allocatedTips;
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow(/check.*Box 8/i);
  }

  original.allocatedTips = "0";
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, draft);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).not.toBeNull();

  original.allocatedTips = undefined;
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();

  original.allocatedTips = "75.25";
  expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow(/Form 4137/i);
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
});

vi.mock("next/link", () => ({ default: (props: ComponentProps<"a">) => <a {...props} /> }));

function needed<T>(value: T | null | undefined): T {
  if (value == null) throw new Error("Missing synthetic source fixture");
  return value;
}

const originalElementScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTo");

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  if (originalElementScroll) Object.defineProperty(HTMLElement.prototype, "scrollTo", originalElementScroll);
  else Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
  localStorage.clear();
});

it("uses ordinary identity address and exact current Copy B amounts for both paper years", () => {
  for (const year of [2025, 2026] as const) {
    const state = fixture(year);
    const before = buildTaxInputFromGuidedData(state);
    expect(readGuidedFederalOrdinaryPaperSources(state)).toBeNull();
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, paperFacts(year));
    expect(readGuidedFederalOrdinaryPaperSources(state)).toMatchObject({
      taxYear: year, firstName: "Jordan", middleInitial: "A", lastName: "Example", ssn: "111223333",
      street: "42 Example Road", apt: "12B", city: "Columbus", state: "OH", zip: "43215",
      occupation: "Private synthetic job", usMainHomeMoreThanHalfYear: true, digitalAssetAnswer: false,
      presidentialElectionFund: true, thirdPartyDesignee: false, ipPinAssigned: false, selfPrepared: true,
      ...(year === 2026 ? { workAuthorizedAtFiling: true } : {}),
      originalW2: { sourceTaxYear: year, copyBDelivery: "separate-paper", sourceReference: "Private synthetic Copy B",
        originalEmployee: { firstName: "Jordan A", lastName: "Example", ssn: "111223333" },
        employerEin: "123456789", box1Wages: "35000.22", box2FederalWithholding: "2000.19",
        record: { taxYear: year, accountHolder: "primary", wages: "35000.22", federalWithheld: "2000.19" } },
    });
    expect(buildTaxInputFromGuidedData(state)).toEqual(before);
    const prepared = prepareGuidedFederalOrdinaryPaperReturn(state);
    expect(prepared).not.toBeNull();
    const result = calculateOrdinaryW2Form1040(prepared?.sources, prepared?.workpaper, "2026-12-01");
    expect(result.lines).toMatchObject({ "1a": "35000", "25a": "2000" });
    expect(result.authority.annualInstructions).toBe(year === 2025 ? "final" : "awaiting-final");
    expect(result.lines["34"]).toBeUndefined();
    expect(result.lines["37"]).toBeDefined();
  }
});

it("holds conflicting incomplete changed and unsupported originals", () => {
  const state = fixture(2026);
  const answers = paperFacts(2026);
  for (const patch of [
    { employeeSsn: "222-33-4444" }, { employeeMiddleInitial: "X" }, { copyBConfirmed: false },
    { copyBDelivery: "uploaded-original", copyBDocumentId: "missing" } as const,
    { workAuthorizedAtFiling: null }, { digitalAssetAnswer: true }, { thirdPartyDesignee: true },
    { ipPinAssigned: true }, { selfPrepared: false }, { ordinaryReturnConfirmed: null },
  ]) expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, { ...answers, ...patch })).toThrow();
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, answers);
  const person = needed(state.sectionData["personal-info"]);
  for (const patch of [{ dependentCountConfirmedForYear: undefined }, { addressLine1: "" }, { city: "" }, { dateOfBirth: "1962-01-01" }, { addressLine2: "12C" }]) {
    const edited = updateSectionData(state, "personal-info", { ...person, ...patch });
    expect(readGuidedFederalOrdinaryPaperSources(edited)).toBeNull();
    expect(edited.federalOrdinaryPaperDraft?.occupation).toBe(answers.occupation);
  }
  const row = needed(state.sectionData["income-w2"]).entries[0];
  for (const patch of [
    { wages: "35000.23" }, { federalWithheld: "" }, { sourceTaxYear: "2025" }, { sourceTaxYear: "" },
    { employerName: "A different employer" }, { allocatedTips: "9" },
    { aiSuggestedFields: { wages: { sourceLabel: "Synthetic upload", sourceType: "parsed-upload", status: "pending-confirmation" } } } as const,
  ]) expect(readGuidedFederalOrdinaryPaperSources(updateSectionData(state, "income-w2", { entries: [{ ...row, ...patch }] }))).toBeNull();
  expect(readGuidedFederalOrdinaryPaperSources(updateSectionData(state, "income-w2", { entries: [row, structuredClone(row)] }))).toBeNull();
  const otherIncome = { ...state, segmentation: { ...state.segmentation, incomeTypes: ["w2-wages", "investments"] as typeof state.segmentation.incomeTypes } };
  expect(readGuidedFederalOrdinaryPaperSources(otherIncome)).toBeNull();
  const edit = updateSectionData(state, "personal-info", { ...person, addressLine2: "12C" });
  expect(readGuidedFederalOrdinaryPaperSources(updateSectionData(edit, "personal-info", person))).toBeNull();
});

it("collects and restores federal estimate facts without directing the taxpayer to file", async () => {
  const draftKey = "paper-ui-synthetic";
  const workspace = ensureWorkspace(localStorage, draftKey);
  expect(saveGuidedFlowState(localStorage, draftKey, fixture(2026))).toBe(true);
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { value: vi.fn(), configurable: true });
  const mount = () => mountGuidedPanel(<GuidedInterviewShell workspace={workspace} resumeSectionId="review" onExitGuided={() => {}} />);
  let panel = await mount();
  const current = () => loadGuidedFlowState(localStorage, draftKey);
  try {
    const reviewPanel = needed(panel.container.querySelector(".guided-section-transition > .panel"));
    expect([...reviewPanel.querySelectorAll("button")].some(button => button.textContent?.trim() === "Add federal estimate details")).toBe(true);
    await panel.click("Add federal estimate details");
    const sourcePanel = needed(reviewPanel.querySelector('[aria-label="Federal estimate details"]'));
    expect(sourcePanel.textContent).toContain("Keep your W-2 Copy B with your records.");
    expect(sourcePanel.textContent).not.toContain("attach to the signed Form 1040");
    expect(sourcePanel.textContent).not.toContain("Choose how you will attach Copy B");
    expect(readGuidedFederalOrdinaryPaperSources(current())).toBeNull();
    for (const [label, value] of [
      ["Original W-2 Copy B format", "separate-paper"], ["Reference for this W-2 original", "Private Copy B holder"],
      ["Employee first name on W-2 (Box e)", "Jordan"], ["Employee middle initial on W-2 (Box e)", "A"],
      ["Employee last name on W-2 (Box e)", "Example"], ["Employee SSN on W-2 (Box a)", "111-22-3333"],
      ["Your occupation", "Private synthetic job"], ["Was your main home in the United States for more than half of 2026?", "true"],
      ["At filing, are you a U.S. citizen, U.S. national, or an alien lawfully authorized to work in the United States?", "true"],
      ["Do you need to answer Yes to the Form 1040 digital asset question?", "false"],
      ["Do you want $3 to go to the Presidential Election Campaign Fund?", "true"],
      ["Do you want to name a third-party designee?", "false"], ["Did the IRS assign you an IP PIN to use for this return?", "false"],
      ["Are you preparing this return yourself?", "true"],
      ["Is the statutory employee box marked in Box 13 of this W-2?", "false"],
      ["I checked the original Copy B against the W-2 information entered above.", "true"],
      ["Do you have a qualifying child for the earned income credit, including a child the other parent claims as a dependent?", "false"],
      ["I reviewed my federal records and confirm I have no dependents, other income, adjustments, credits, additional taxes or other federal payments.", "true"],
    ]) await panel.change(label, value);
    await panel.click("Confirm federal estimate details");
    expect(sourcePanel.textContent).toContain("Federal estimate details confirmed.");
    expect(sourcePanel.textContent).not.toContain("Sign and date the printed return");
    await panel.dispose();
    panel = await mount();
    expect(panel.control("Your occupation").value).toBe("Private synthetic job");
    expect(readGuidedFederalOrdinaryPaperSources(current())?.occupation).toBe("Private synthetic job");
    await panel.change("Your occupation", "Updated synthetic job");
    expect(readGuidedFederalOrdinaryPaperSources(current())).toBeNull();
    await panel.change("Reference for this W-2 original", "Replacement W-2");
    expect(panel.control("Is the statutory employee box marked in Box 13 of this W-2?").value).toBe("");
    expect(panel.control("I checked the original Copy B against the W-2 information entered above.").value).toBe("");
  } finally {
    await panel.dispose();
  }
});

it("keeps an assigned PIN in the private print panel and invalidates pending and reopened copies", async () => {
  const state = fixture(2025);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, {
    ...paperFacts(2025), ipPinAssigned: true, ipPinAtPrint: true,
  });
  const workspace = ensureWorkspace(localStorage, "private-pin-ui");
  workspace.returnSummary.targetTaxYear = 2025;
  workspace.documents = [];
  expect(readGuidedFederalOrdinaryPaperSources(state)).toBeNull(); // Existing state paper routes
  expect(prepareGuidedFederalOrdinaryPaperReturn(state)?.paper).toMatchObject({ ipPinAssigned: true, ipPinAtPrint: true });
  const { readFile } = await import("node:fs/promises");
  const template = await readFile("forms/blank/2025/f1040.pdf");
  let releaseBlank: (() => void) | undefined;
  const fetchBlank = vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
    await new Promise<void>(resolve => { releaseBlank = resolve; });
    return new Response(template);
  });
  const render = () => <PrivateFederalPaperCopy state={state} workspace={workspace} cacheWorkspaceId={null} />;
  const panel = await mountGuidedPanel(render());
  try {
    const pin = needed(panel.container.querySelector<HTMLInputElement>('input[type="password"]'));
    const confirm = needed(panel.container.querySelector<HTMLInputElement>('input[type="checkbox"]'));
    const input = async (value: string) => act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(pin, value);
      pin.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await input("047832");
    await panel.click("Prepare federal paper copies");
    expect(fetchBlank).not.toHaveBeenCalled();
    await act(async () => { confirm.click(); });
    await panel.click("Prepare federal paper copies");
    expect(fetchBlank).toHaveBeenCalledTimes(1);
    await input("046931");
    expect(confirm.checked).toBe(false);
    await act(async () => {
      needed(releaseBlank)();
      // Await completion of the real template rendering before inspecting its stale result.
      await vi.dynamicImportSettled();
    });
    await vi.waitFor(() => expect([...panel.container.querySelectorAll("button")].find(button => button.textContent === "Prepare federal paper copies")?.disabled).toBe(false));
    expect(panel.container.querySelector("a[download]")).toBeNull();
    expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    const password = "synthetic-pin-backup";
    const archive = await exportWorkspaceRecovery(localStorage, workspace.id, password);
    const restored = await importWorkspaceRecovery(localStorage, archive, password);
    const reopened = needed(loadGuidedFlowState(localStorage, restored.workspaceId));
    expect(reopened.federalOrdinaryPaperDraft?.ipPinAtPrint).toBe(true);
    for (const projection of [reopened, guidedFlowForReviewPdfRequest(reopened), buildProviderInterviewAssistRequest(workspace)]) {
      expect(JSON.stringify(projection)).not.toMatch(/047832|046931/);
    }
    await panel.render(<PrivateFederalPaperCopy state={reopened} workspace={{ ...workspace, id: restored.workspaceId }} cacheWorkspaceId={null} />);
    expect(needed(panel.container.querySelector<HTMLInputElement>('input[type="password"]')).value).toBe("");
    expect(needed(panel.container.querySelector<HTMLInputElement>('input[type="checkbox"]')).checked).toBe(false);
  } finally {
    await panel.dispose();
    fetchBlank.mockRestore();
  }
});

it("keeps private paper facts in revision-scoped browser recovery and out of review and AI payloads", async () => {
  const state = fixture(2025);
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, paperFacts(2025));
  const workspace = ensureWorkspace(localStorage, "paper-recovery-synthetic");
  const hostedDraft = hostedGuidedDraftId("owner-one", workspace.id, "revision-one");
  expect(saveGuidedFlowState(localStorage, hostedDraft, state)).toBe(true);
  advanceHostedGuidedDraft(localStorage, "owner-one", workspace.id, "revision-one", "revision-two");
  const promoted = hostedGuidedDraftId("owner-one", workspace.id, "revision-two");
  expect(loadGuidedFlowState(localStorage, hostedDraft)).toBeNull();
  expect(loadGuidedFlowState(localStorage, hostedGuidedDraftId("owner-two", workspace.id, "revision-two"))).toBeNull();
  const reopened = needed(loadGuidedFlowState(localStorage, promoted));
  expect(readGuidedFederalOrdinaryPaperSources(reopened)).toEqual(readGuidedFederalOrdinaryPaperSources(state));

  expect(saveGuidedFlowState(localStorage, workspace.id, reopened)).toBe(true);
  const password = "only-synthetic-paper-recovery";
  const archive = await exportWorkspaceRecovery(localStorage, workspace.id, password);
  expect(await archive.text()).not.toContain("Private synthetic Copy B");
  const restored = await importWorkspaceRecovery(localStorage, archive, password);
  const restoredState = needed(loadGuidedFlowState(localStorage, restored.workspaceId));
  expect(readGuidedFederalOrdinaryPaperSources(restoredState)).toEqual(readGuidedFederalOrdinaryPaperSources(state));

  const standards = needed(restoredState.sectionData["personal-info"]?.standardDeductionFacts);
  standards.shortAccountingPeriod = { startsOn: "", endsOn: "", sourceReference: "Private period", sourceFactsConfirmed: null };
  const reviewState = guidedFlowForReviewPdfRequest(restoredState);
  expect(reviewState).not.toHaveProperty("federalOrdinaryPaperDraft");
  expect(reviewState?.sectionData["personal-info"]?.standardDeductionFacts).not.toHaveProperty("shortAccountingPeriod");
  expect(JSON.stringify(buildProviderInterviewAssistRequest(workspace))).not.toContain("Private synthetic");
  expect(JSON.stringify(buildTaxInputFromGuidedData(state))).not.toContain("Private synthetic");
  expect(restoredState.federalOrdinaryPaperDraft?.sourceReference).toBe("Private synthetic Copy B");
  expect(clearGuidedFlowState(localStorage, restored.workspaceId)).toBe(true);
  clearHostedWorkspaceBrowserState(localStorage, "owner-one", workspace.id, "revision-two");
  expect(loadGuidedFlowState(localStorage, restored.workspaceId)).toBeNull();
  expect(loadGuidedFlowState(localStorage, promoted)).toBeNull();
});

it("keeps private paper details out of the actual conventional review download request", async () => {
  const workspaceId = "paper-review-request-synthetic";
  ensureWorkspace(localStorage, workspaceId);
  const state = fixture(2025);
  state.phase = "complete";
  state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, paperFacts(2025));
  const standards = needed(state.sectionData["personal-info"]?.standardDeductionFacts);
  standards.shortAccountingPeriod = { startsOn: "", endsOn: "", sourceReference: "Private period", sourceFactsConfirmed: null };
  expect(saveGuidedFlowState(localStorage, workspaceId, state)).toBe(true);
  localStorage.setItem(`tax-engine:guided-mode:${workspaceId}`, "false");
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ error: "Synthetic review response" }, { status: 400 }));
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={workspaceId} deploymentMode="self-host" />);
  try {
    const matches = ["Download Review PDF", "Download Draft Filled Return PDF"];
    const label = [...panel.container.querySelectorAll("button")].map(button => button.textContent?.trim() ?? "").find(text => matches.includes(text));
    await panel.click(needed(label));
    const [, request] = needed(fetch.mock.calls.find(([path]) => path === "/api/workspace/filled-return"));
    const body = JSON.parse(String(request.body));
    expect(body.guidedFlowState.taxYear).toBe(2025);
    expect(body.guidedFlowState).not.toHaveProperty("federalOrdinaryPaperDraft");
    expect(body.guidedFlowState.sectionData["personal-info"].standardDeductionFacts).not.toHaveProperty("shortAccountingPeriod");
    expect(JSON.stringify(body)).not.toContain("Private synthetic");
  } finally {
    await panel.dispose();
  }
});

it("requires the actual EIC child answer on a single wage-only return", () => {
  for (const year of [2025, 2026] as const) {
    const state = fixture(year);
    const draft = paperFacts(year);
    for (const hasQualifyingEicChild of [true, null, undefined]) {
      const changed = { ...draft, hasQualifyingEicChild };
      expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, changed)).toThrow(/qualifying child/i);
    }
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, hasQualifyingEicChild: false });
    expect(prepareGuidedFederalOrdinaryPaperReturn(state)).not.toBeNull();
    const changed = { ...state.federalOrdinaryPaperDraft, hasQualifyingEicChild: true };
    expect(prepareGuidedFederalOrdinaryPaperReturn({ ...state, federalOrdinaryPaperDraft: changed })).toBeNull();
  }
});

it("reconciles the blind worker's actual eligibility and tax before preparing paper", () => {
  for (const [year, deductionField, deduction, tax] of [[2025, "12e", "17750", "1835"], [2026, "12e", "18150", "1777"]] as const) {
    const state = fixture(year);
    needed(needed(state.sectionData["personal-info"]).standardDeductionFacts).primaryBlind = true;
    const draft = paperFacts(year);
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(state, draft)).toThrow(/statement|blindness/i);
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, { ...draft, blindnessEvidence: "statement-kept" });
    expect(readGuidedFederalOrdinaryPaperSources(state)).toBeNull();
    const prepared = needed(prepareGuidedFederalOrdinaryPaperReturn(state));
    const result = calculateOrdinaryW2Form1040(prepared.sources, prepared.workpaper, "2027-02-01");
    expect(result).toMatchObject({ primaryBlind: true, lines: { [deductionField]: deduction, "16": tax } });
    expect(() => calculateOrdinaryW2Form1040(prepared.sources, { ...prepared.workpaper, blindnessEvidence: undefined }, "2027-02-01")).toThrow();

    const standard = needed(needed(state.sectionData["personal-info"]).standardDeductionFacts);
    standard.primaryBlind = false;
    expect(prepareGuidedFederalOrdinaryPaperReturn(state)).toBeNull();
    state.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(state, state.federalOrdinaryPaperDraft);
    expect(state.federalOrdinaryPaperDraft.blindnessEvidence).toBeUndefined();
    const corrected = needed(prepareGuidedFederalOrdinaryPaperReturn(state));
    const revised = calculateOrdinaryW2Form1040(corrected.sources, corrected.workpaper, "2027-02-01");
    expect(revised.primaryBlind).toBeUndefined();
    expect(revised.lines[deductionField]).toBe(year === 2025 ? "15750" : "16100");

    const personal = needed(state.sectionData["personal-info"]);
    const withBlindness = updateSectionData(state, "personal-info", {
      ...personal, standardDeductionFacts: { ...standard, primaryBlind: true },
    });
    withBlindness.federalOrdinaryPaperDraft = confirmGuidedFederalOrdinaryPaperDraft(withBlindness, { ...draft, blindnessEvidence: "total" });
    const reverted = updateSectionData(withBlindness, "personal-info", { ...personal });
    const changedBack = updateSectionData(reverted, "personal-info", needed(withBlindness.sectionData["personal-info"]));
    expect(changedBack.federalOrdinaryPaperDraft?.blindnessEvidence).toBeUndefined();
    expect(() => confirmGuidedFederalOrdinaryPaperDraft(changedBack, needed(changedBack.federalOrdinaryPaperDraft))).toThrow(/statement|blindness/i);
  }
});
