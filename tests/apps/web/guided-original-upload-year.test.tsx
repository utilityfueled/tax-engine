// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import React, { act, type ComponentProps } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ReturnWorkspaceScreen } from "@/components/return-workspace-screen";
import { buildSectionRoute, collectGuidedReviewIssues, initialFlowState, loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { computeGuidedPreview } from "@/lib/guided-preview-compute";
import { parseUploadedDocumentText, prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { deleteCachedWorkspaceDocumentFiles, storeNewWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { buildWorkspaceFilingPackDownload } from "@/lib/workspace-filing-pack";
import { ensureWorkspace, getWorkspace, ingestFiles } from "@/lib/workspace-storage";
import { mountGuidedPanel } from "./guided-panel-dom";
import { completePersonalInfo, completeW2Entry, startCompleteInterview } from "../../guided-interview/complete-facts";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

vi.mock("next/link", () => ({ default: (props: ComponentProps<"a">) => <a {...props} /> }));
vi.mock("@/lib/guided-interview-flow", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/guided-interview-flow")>();
  return { ...original, collectGuidedReviewIssues: vi.fn(original.collectGuidedReviewIssues) };
});
vi.mock("@/lib/guided-preview-compute", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/guided-preview-compute")>();
  return { ...original, computeGuidedPreview: vi.fn(original.computeGuidedPreview) };
});
vi.mock("@/lib/workspace-filing-pack", async importOriginal => {
  const original = await importOriginal<typeof import("@/lib/workspace-filing-pack")>();
  return { ...original, buildWorkspaceFilingPackDownload: vi.fn(original.buildWorkspaceFilingPackDownload) };
});
vi.mock("@/lib/uploaded-document-detection", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/uploaded-document-detection")>(),
  prepareUploadableFiles: vi.fn(),
}));
vi.mock("@/lib/workspace-document-file-cache", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/workspace-document-file-cache")>(),
  deleteCachedWorkspaceDocumentFiles: vi.fn(async () => {}),
  storeNewWorkspaceDocumentFiles: vi.fn(async () => {}),
}));

const nec = "2026 Form 1099-NEC\nPayer's name: Fictional Client\n1 Nonemployee compensation\n3210.00\n4 Federal income tax withheld\n12.00";
const marketplace = "Form 1095-A\nHealth Insurance Marketplace Statement\nMarketplace identifier WA\nMarketplace-assigned policy number FICTIONAL\nCat. No. 60703Q Form 1095-A (2026)";
const wages = "2026 W-2\nEmployer's name, address, and ZIP code\nFICTIONAL EMPLOYER\nEmployer's FED ID number\n04-3097449\n1 Wages, tips, other comp.\n42000.00\n2 Federal income tax withheld\n3100.00";
// Source amounts from the synthetic recipient PDF on the final 2026 IRS Copy B layout.
const recognized2026Wages = "2026 W-2\n1 Wages, tips, other comp. 2 Federal income tax withheld\n129800.00 12000.00";
const priorWagesName = "prior-wages.pdf";
const priorWages = wages.replace("2026", "2025");
const elementScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollTo");
const pdfText = new Map([
  ["client-nec.pdf", nec],
  ["employer-wages.pdf", wages],
  ["marketplace.pdf", marketplace],
  [priorWagesName, priorWages],
  ["actual-2026-w2.pdf", recognized2026Wages],
  ["zero-withholding-2026-w2.pdf", recognized2026Wages.replace("12000.00", "0.00")],
  ["missing-withholding-2026-w2.pdf", "2026 W-2\n1 Wages, tips, other comp.\n129800.00\n2 Federal income tax withheld"],
  ["irs-w2-2026.pdf", ""],
  ["training-guide.pdf", "Publication 4491\nVITA/TCE Training Guide\n2026 RETURNS\n" + nec],
  ["conflicting-years.pdf", nec + "\nTax year 2025"],
  ["blank-nec.pdf", "2026 Form 1099-NEC\n1 Nonemployee compensation\n4 Federal income tax withheld"],
]);

function prepareFiles(files: File[]) {
  return files.map(({ name, size }) => ({ name, size, detectedDocument: parseUploadedDocumentText(pdfText.get(name) ?? "", name) }));
}

function savePriorWages(id: string) {
  ingestFiles(localStorage, id, prepareFiles([new File([priorWages], priorWagesName)]));
}

it("builds advanced review only when the workspace is in advanced mode", async () => {
  const id = "synthetic-guided-active-workspace";
  savePriorWages(id);
  const draft = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null });
  saveGuidedFlowState(localStorage, id, draft);
  const reviewWork = [collectGuidedReviewIssues, computeGuidedPreview, buildWorkspaceFilingPackDownload];
  const clear = () => reviewWork.forEach(work => vi.mocked(work).mockClear());
  const expectNoAdvancedReview = () => reviewWork.forEach(work => expect(work).not.toHaveBeenCalled());
  clear();
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    expect(panel.control("Tax year for this interview").value).toBe("2025");
    expectNoAdvancedReview();

    await panel.click("Switch to advanced mode");
    expect(panel.container.textContent).toContain("Start guided interview");
    expect(collectGuidedReviewIssues).toHaveBeenCalledWith(expect.objectContaining({ taxYear: 2025 }));
    expect(buildWorkspaceFilingPackDownload).toHaveBeenCalled();

    clear();
    await panel.click("Start guided interview");
    expect(panel.control("Tax year for this interview").value).toBe("2025");
    expectNoAdvancedReview();
  } finally {
    await panel.dispose();
  }
});

it.each([true, false])("guides Marketplace estimate recovery only after removing the confirmed statement (%s)", async confirmed => {
  vi.mocked(deleteCachedWorkspaceDocumentFiles).mockImplementationOnce(async (_workspaceId, _documentIds, commit) => {
    commit?.();
  });
  const id = "synthetic-marketplace-document-removal";
  const workspace = ingestFiles(localStorage, id, prepareFiles([new File([marketplace], "marketplace.pdf")]));
  const original = workspace.documents[0];
  expect(original).toMatchObject({ kind: "1095-a", taxYear: 2026 });
  const state = ordinaryW2Interview(2026);
  state.federalOrdinaryPaperDraft = {
    ...ordinaryW2PaperFacts(2026),
    ...(confirmed && { confirmation: "verified", marketplaceAttachment: { documentId: original.id, sha256: "a".repeat(64) } }),
  };
  saveGuidedFlowState(localStorage, id, state);
  localStorage.setItem(`tax-engine:guided-mode:${id}`, "false");
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    await panel.click("Remove Form 1095-A needs source review");
    const status = panel.container.querySelector('[role="status"][aria-label="Return status"]');
    expect(status?.textContent).toBe(confirmed
      ? "Removed the confirmed Form 1095-A. Upload the original statement and confirm it again in the guided interview to restore the Marketplace estimate."
      : "Removed Form 1095-A needs source review.");
    expect(getWorkspace(localStorage, id)?.documents).toHaveLength(0);
  } finally {
    await panel.dispose();
  }
});

it("restores the current guided fallback estimate in an advanced workspace", async () => {
  const id = "synthetic-guided-fallback-estimate";
  ensureWorkspace(localStorage, id);
  const draft = startCompleteInterview({ filingStatus: "single", incomeTypes: ["w2-wages"], lifeEvents: [], stateCode: null });
  draft.sectionData["income-w2"] = { entries: [{ ...completeW2Entry, wages: "50000", federalWithheld: "6000", socialSecurityWages: "50000", socialSecurityWithheld: "3100", medicareWages: "50000", medicareWithheld: "725" }] };
  draft.phase = "complete";
  draft.completedSections = buildSectionRoute(draft.segmentation).map(section => section.id);
  draft.currentSectionIndex = draft.completedSections.length - 1;
  saveGuidedFlowState(localStorage, id, draft);
  localStorage.setItem(`tax-engine:guided-mode:${id}`, "false");
  vi.mocked(computeGuidedPreview).mockClear();
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    expect(panel.container.textContent).toContain("Start guided interview");
    expect(computeGuidedPreview).toHaveBeenCalledWith(expect.objectContaining({ taxYear: 2025 }));
    expect(vi.mocked(computeGuidedPreview).mock.results.at(-1)?.value).toMatchObject({ agi: "50000" });
  } finally {
    await panel.dispose();
  }
});

it("omits private short-period facts from the actual filled-return request and retains the hold flag", async () => {
  const id = "synthetic-short-period-pdf";
  savePriorWages(id);
  const draft = startCompleteInterview({ filingStatus: "single", incomeTypes: [], lifeEvents: [], stateCode: null });
  const packet = { startsOn: "2025-11-01", endsOn: "2026-03-31", sourceReference: "Private PDF transport reference", sourceFactsConfirmed: true };
  draft.sectionData["personal-info"] = { ...completePersonalInfo, standardDeductionFacts: { ...completePersonalInfo.standardDeductionFacts, shortTaxYear: true, shortAccountingPeriod: packet } };
  saveGuidedFlowState(localStorage, id, draft);
  localStorage.setItem(`tax-engine:guided-mode:${id}`, "false");
  const fetchRequest = vi.fn<(url: string, init: RequestInit) => Promise<Response>>().mockResolvedValue(
    Response.json({ error: "Annualized tax calculation is unavailable" }, { status: 422 })
  );
  vi.stubGlobal("fetch", fetchRequest);
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    await panel.click("Download Draft Filled Return PDF");
    const request = fetchRequest.mock.calls.find(([url]) => url === "/api/workspace/filled-return")?.[1];
    if (typeof request?.body !== "string") throw new Error("Missing filled-return JSON body");
    expect(request.body).not.toContain("shortAccountingPeriod");
    expect(request.body).not.toContain(packet.sourceReference);
    expect(request.body).not.toContain(packet.startsOn);
    expect(request.body).not.toContain(packet.endsOn);
    expect(JSON.parse(request.body).guidedFlowState.sectionData["personal-info"].standardDeductionFacts.shortTaxYear).toBe(true);
    expect(loadGuidedFlowState(localStorage, id)?.sectionData["personal-info"]?.standardDeductionFacts?.shortAccountingPeriod).toEqual(packet);
  } finally {
    await panel.dispose();
  }
});

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  Object.defineProperty(HTMLElement.prototype, "scrollTo", { value: vi.fn(), configurable: true });
  vi.mocked(deleteCachedWorkspaceDocumentFiles).mockClear();
  vi.mocked(storeNewWorkspaceDocumentFiles).mockClear();
  vi.mocked(prepareUploadableFiles).mockImplementation(async files => prepareFiles(files));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (elementScroll) Object.defineProperty(HTMLElement.prototype, "scrollTo", elementScroll);
  else Reflect.deleteProperty(HTMLElement.prototype, "scrollTo");
  localStorage.clear();
});

async function upload(container: HTMLElement, selector: string, ...names: string[]) {
  const input = container.querySelector<HTMLInputElement>(selector);
  if (!input) throw new Error("Upload input is missing");
  const files = names.map(name => new File(["synthetic PDF"], name, { type: "application/pdf" }));
  Object.defineProperty(input, "files", { value: files, configurable: true });
  await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
  return files;
}

// Spec: spec/federal/workspace-guided-year.yaml#guided-2026-original-uploads.
it("saves a matching original only for the selected guided facts-only year", async () => {
  const id = "synthetic-guided-originals";
  ensureWorkspace(localStorage, id);
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    const uploadOriginals = (...names: string[]) => upload(panel.container, ".guided-doc-upload-input", ...names);
    const status = () => panel.container.querySelector(".guided-doc-helper-status")?.textContent;
    await panel.change("Tax year for this interview", "2025");
    await uploadOriginals("client-nec.pdf");
    expect(status()).toContain("can't drive a 2025 return");
    expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();

    await panel.change("Tax year for this interview", "2026");
    for (const name of ["fw2--2026.pdf", "training-guide.pdf", "blank-nec.pdf"]) {
      await uploadOriginals(name);
      expect(status()).toContain("can't drive a 2025 return");
    }
    expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();
    expect(getWorkspace(localStorage, id)?.documents).toEqual([]);

    const originals = await uploadOriginals("client-nec.pdf", "employer-wages.pdf");
    expect(status()).toContain("2 docs stored locally");
    expect(vi.mocked(storeNewWorkspaceDocumentFiles).mock.calls[0]).toEqual([
      id, originals.map(file => expect.objectContaining({ file })),
    ]);
    const saved = getWorkspace(localStorage, id);
    if (!saved) throw new Error("Saved workspace is missing");
    expect(saved.documents).toMatchObject([
      { kind: "1099-nec", taxYear: 2026, matchedFixtureId: null },
      { kind: "w2", taxYear: 2026, matchedFixtureId: null },
    ]);
    expect(saved.enginePreview).toBeNull();
    expect(saved.returnSummary.blockers.map(({ id }) => id)).toContain("unsupported-tax-year");
    expect(panel.container.textContent).toContain("The 2026 rules and filing forms are not yet qualified.");

    await uploadOriginals("conflicting-years.pdf");
    expect(getWorkspace(localStorage, id)?.documents.at(-1)).toMatchObject({ kind: "1099-nec", taxYear: null, matchedFixtureId: null });
  } finally {
    await panel.dispose();
  }
});

it.each([
  ["1098-e", "f1098e.pdf", "Box 1: $1,800.25"],
  ["1099-r", "f1099r.pdf", "Box 2a: $0.00"],
] as const)("keeps a %s original in the selected 2026 guided review only", async (kind, name, notes) => {
  const id = `synthetic-${kind}-review`;
  ensureWorkspace(localStorage, id);
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  vi.mocked(prepareUploadableFiles).mockImplementation(async files => prepareFiles(files).map(file => file.name === name ? ({
    ...file,
    detectedDocument: { kind, coverage: "needs-review", taxYear: 2026, label: `Form ${kind.toUpperCase()} Copy B`, notes, seededFactIds: [], detectedFacts: [] },
  }) : file));
  try {
    const uploadOriginals = (...names: string[]) => upload(panel.container, ".guided-doc-upload-input", ...names);
    const uploadMessage = () => panel.container.querySelector(".guided-doc-helper-status")?.textContent;
    await panel.change("Tax year for this interview", "2025");
    await uploadOriginals(name);
    expect(uploadMessage()).toContain("Select tax year 2026");
    expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();
    expect(getWorkspace(localStorage, id)?.documents).toEqual([]);

    await panel.change("Tax year for this interview", "2026");
    await uploadOriginals(name, priorWagesName);
    expect(uploadMessage()).toContain("An original is for a different tax year");
    expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();

    const originals = await uploadOriginals(name);
    expect(vi.mocked(storeNewWorkspaceDocumentFiles).mock.calls[0]).toEqual([
      id, [expect.objectContaining({ file: originals[0] })],
    ]);
    const saved = getWorkspace(localStorage, id);
    expect(saved?.documents).toMatchObject([{ kind, taxYear: 2026, matchedFixtureId: null, notes, seededFactIds: [] }]);
    expect(panel.container.querySelector(".guided-doc-helper-result")?.textContent).toContain(notes);
    expect(saved?.enginePreview).toBeNull();
    expect(saved?.returnSummary.blockers.map(({ id }) => id)).toContain("unsupported-tax-year");
  } finally {
    await panel.dispose();
  }
});

// Spec: spec/federal/workspace-guided-year.yaml#advanced-2026-w2-original.
it("stores the recognized 2026 W-2 from the Advanced tray after reopening the selected return", async () => {
  const id = "synthetic-advanced-2026-w2";
  const selected = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" createIfMissing />);
  try {
    await selected.change("Tax year for this interview", "2026");
    await selected.click("Switch to advanced mode");
  } finally {
    await selected.dispose();
  }

  const reopened = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    const [original] = await upload(reopened.container, "#upload-documents", "actual-2026-w2.pdf");
    const saved = getWorkspace(localStorage, id);
    expect(saved?.documents).toMatchObject([{ kind: "w2", taxYear: 2026, matchedFixtureId: null,
      detectedFacts: expect.arrayContaining([expect.objectContaining({ machineValue: {
        entryKind: "w2-summary", sourceFactsVersion: 2, employerName: "", employerEin: "",
        wages: "129800.00", federalWithheld: "12000.00",
      } })]),
    }]);
    expect(storeNewWorkspaceDocumentFiles).toHaveBeenCalledWith(id, [expect.objectContaining({
      file: original, documentId: saved?.documents[0]?.id,
    })]);
    expect(saved?.enginePreview).toBeNull();
    expect(saved?.returnSummary.blockers.map(({ id }) => id)).toContain("unsupported-tax-year");
  } finally {
    await reopened.dispose();
  }
});

it("keeps the Advanced 2026 W-2 exception scoped to the active return and recognized original", async () => {
  const id = "synthetic-advanced-upload-boundaries";
  ensureWorkspace(localStorage, id);
  localStorage.setItem(`tax-engine:guided-mode:${id}`, "false");
  saveGuidedFlowState(localStorage, id, { ...initialFlowState, taxYear: 2025 });
  const prior = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    await upload(prior.container, "#upload-documents", "actual-2026-w2.pdf");
    expect(getWorkspace(localStorage, id)?.documents).toEqual([]);
    expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();
  } finally {
    await prior.dispose();
  }

  saveGuidedFlowState(localStorage, id, { ...initialFlowState, taxYear: 2026 });
  const current = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    for (const names of [
      ["actual-2026-w2.pdf", priorWagesName],
      ["actual-2026-w2.pdf", "client-nec.pdf"],
      ["missing-withholding-2026-w2.pdf"],
      ["irs-w2-2026.pdf"],
    ]) {
      await upload(current.container, "#upload-documents", ...names);
      expect(getWorkspace(localStorage, id)?.documents).toEqual([]);
      expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();
    }
    const [original] = await upload(current.container, "#upload-documents", "zero-withholding-2026-w2.pdf");
    expect(storeNewWorkspaceDocumentFiles).toHaveBeenCalledWith(id, [expect.objectContaining({ file: original })]);
    expect(getWorkspace(localStorage, id)?.documents).toMatchObject([{ kind: "w2", taxYear: 2026,
      detectedFacts: expect.arrayContaining([expect.objectContaining({ machineValue: expect.objectContaining({ federalWithheld: "0.00" }) })]),
    }]);
  } finally {
    await current.dispose();
  }
});

it("cleans up a newly stored Advanced W-2 if the selected year changes during the write", async () => {
  const id = "synthetic-advanced-upload-year-race";
  ensureWorkspace(localStorage, id);
  localStorage.setItem(`tax-engine:guided-mode:${id}`, "false");
  saveGuidedFlowState(localStorage, id, { ...initialFlowState, taxYear: 2026 });
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    vi.mocked(storeNewWorkspaceDocumentFiles).mockImplementationOnce(async () => {
      saveGuidedFlowState(localStorage, id, { ...initialFlowState, taxYear: 2025 });
    });
    await upload(panel.container, "#upload-documents", "actual-2026-w2.pdf");
    const cached = vi.mocked(storeNewWorkspaceDocumentFiles).mock.calls[0]?.[1][0];
    expect(cached?.documentId).toBeDefined();
    expect(deleteCachedWorkspaceDocumentFiles).toHaveBeenCalledWith(id, [cached?.documentId]);
    expect(getWorkspace(localStorage, id)?.returnSummary.targetTaxYear).toBe(2025);
    expect(getWorkspace(localStorage, id)?.documents).toEqual([]);
  } finally {
    await panel.dispose();
  }
});

it("keeps a 2026 original gated in the advanced help dock and conflicting 2025 workspace", async () => {
  const id = "synthetic-prior-year-original";
  savePriorWages(id);
  saveGuidedFlowState(localStorage, id, { ...initialFlowState, taxYear: 2026 });
  localStorage.setItem(`tax-engine:guided-mode:${id}`, "false");
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    await panel.click("Need help?");
    await upload(panel.container, ".return-help-panel .guided-doc-upload-input", "client-nec.pdf");
    expect(panel.container.querySelector(".return-help-document-status")?.textContent).toContain("can't drive a 2025 return");
    await panel.click("Hide help");

    await panel.click("Start guided interview");
    expect(panel.control("Tax year for this interview").value).toBe("2026");
    await upload(panel.container, ".guided-doc-upload-input", "client-nec.pdf");
    expect(panel.container.querySelector(".guided-doc-helper-status")?.textContent).toContain("An original is for a different tax year");
    expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();
    expect(getWorkspace(localStorage, id)?.documents.map(({ taxYear }) => taxYear)).toEqual([2025]);
  } finally {
    await panel.dispose();
  }
});

it("uses the live 2026 selection after reopening a 2025 draft with no originals", async () => {
  const id = "synthetic-year-selection";
  ensureWorkspace(localStorage, id);
  saveGuidedFlowState(localStorage, id, { ...initialFlowState, taxYear: 2025 });
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    expect(panel.control("Tax year for this interview").value).toBe("2025");
    await panel.change("Tax year for this interview", "2026");
    await upload(panel.container, ".guided-doc-upload-input", "client-nec.pdf");
    expect(getWorkspace(localStorage, id)?.documents.map(({ taxYear }) => taxYear)).toEqual([2026]);
    expect(storeNewWorkspaceDocumentFiles).toHaveBeenCalledTimes(1);
  } finally {
    await panel.dispose();
  }
});

it.each(["before parsing", "during parsing", "during original byte storage"])(
  "does not merge a 2026 guided upload with a new 2025 original (%s)", async timing => {
    const id = "synthetic-year-race";
    ensureWorkspace(localStorage, id);
    const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
    try {
      await panel.change("Tax year for this interview", "2026");
      if (timing === "before parsing") savePriorWages(id);
      if (timing === "during parsing") {
        vi.mocked(prepareUploadableFiles).mockImplementationOnce(async files => {
          await Promise.resolve();
          savePriorWages(id);
          return prepareFiles(files);
        });
      }
      if (timing === "during original byte storage") {
        vi.mocked(storeNewWorkspaceDocumentFiles).mockImplementationOnce(async () => savePriorWages(id));
      }
      await upload(panel.container, ".guided-doc-upload-input", "client-nec.pdf");
      expect(getWorkspace(localStorage, id)?.documents.map(({ taxYear }) => taxYear)).toEqual([2025]);
      if (timing === "during original byte storage") {
        const newDocument = vi.mocked(storeNewWorkspaceDocumentFiles).mock.calls[0]?.[1][0];
        expect(newDocument?.documentId).toBeDefined();
        expect(deleteCachedWorkspaceDocumentFiles).toHaveBeenCalledWith(id, [newDocument?.documentId]);
      } else {
        expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();
      }
    } finally {
      await panel.dispose();
    }
  },
);

it("rejects a conflicting original in the same guided upload batch before writes", async () => {
  const id = "synthetic-mixed-batch";
  ensureWorkspace(localStorage, id);
  const panel = await mountGuidedPanel(<ReturnWorkspaceScreen workspaceId={id} deploymentMode="self-host" />);
  try {
    await panel.change("Tax year for this interview", "2026");
    await upload(panel.container, ".guided-doc-upload-input", "client-nec.pdf", priorWagesName);
    expect(getWorkspace(localStorage, id)?.documents).toEqual([]);
    expect(storeNewWorkspaceDocumentFiles).not.toHaveBeenCalled();
  } finally {
    await panel.dispose();
  }
});
