// @vitest-environment jsdom
/** Spec: spec/federal/form-1040-ordinary-family-child.yaml. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import type { WorkspaceDocumentRecord } from "@tax-engine/contracts";
import React from "react";
import { expect, it, vi } from "vitest";
import { FederalOrdinaryPaperSourceDetails } from "@/components/guided-interview/federal-ordinary-paper-source-details";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import type { GuidedW2OriginalDraft } from "@/lib/guided-federal-ordinary-paper-sources";
import { loadGuidedFlowState, saveGuidedFlowState } from "@/lib/guided-interview-flow";
import { confirmJointWagePaperDraft } from "@/lib/guided-joint-wage-paper";
import { getCachedWorkspaceDocumentFile } from "@/lib/workspace-document-file-cache";
import { ensureWorkspace } from "@/lib/workspace-storage";
import { refundableJointInterview } from "../../fixtures/ordinary-joint-refundable";
import { jointWageInterview } from "../../fixtures/ordinary-joint-wages";
import { mountGuidedPanel } from "./guided-panel-dom";

vi.mock("@/lib/workspace-document-file-cache", async load => ({
  ...await load<typeof import("@/lib/workspace-document-file-cache")>(),
  getCachedWorkspaceDocumentFile: vi.fn(),
}));

const confirmed = "Federal estimate details confirmed.";
const hold = "Restore the confirmed original W-2 Copy B in this browser";
const oneEarnerAmounts = {
  "Wages · line 1a": "$55000", "W-2 withholding · line 25a": "$1000", "Tax · line 16": "$2283",
  "Nonrefundable child tax credit · Schedule 8812 and line 19": "$2200",
  "Earned income credit (refundable) · line 27a": "$613", "Overpayment · line 34": "$1530",
};
const twoEarnerAmounts = {
  "Wages · line 1a": "$35000", "W-2 withholding · line 25a": "$2000", "Tax · line 16": "$281",
  "Child tax credit · Schedule 8812 and line 19": "$281", "Additional child tax credit · line 28": "$1700",
  "Earned income credit · line 27a": "$3809", "Overpayment · line 34": "$7509",
};

function uploadedW2(index: number, paper: GuidedW2OriginalDraft) {
  const document: WorkspaceDocumentRecord = {
    id: `joint-child-w2-${index}`, taxYear: 2026, name: `joint-child-w2-${index}.pdf`, size: 50, uploadedAt: "2027-02-28",
    kind: "w2", coverage: "supported", label: "W-2", notes: "", matchedFixtureId: null, seededFactIds: [],
  };
  const file = (content: string) => {
    const bytes = new TextEncoder().encode(content);
    return Object.assign(new File([bytes], document.name, { type: "application/pdf" }), { arrayBuffer: async () => bytes.buffer });
  };
  const content = `previously verified fictional Copy B ${index}`;
  const original: GuidedW2OriginalDraft = {
    ...paper, copyBDelivery: "uploaded-original", copyBDocumentId: document.id, sourceReference: document.name,
    attachment: { documentId: document.id, sha256: createHash("sha256").update(content).digest("hex") },
  };
  return { document, paper, original, file: file(content), replacement: file(`same-ID replacement for Copy B ${index}`) };
}

async function exerciseReopen(earners: 1 | 2, earner: "primary" | "spouse" = "primary") {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-03-02T17:00:00Z"));
  const cached = vi.mocked(getCachedWorkspaceDocumentFile);
  try {
    const { state, family } = refundableJointInterview(2026, earner);
    const wageEntries = state.sectionData["income-w2"]?.entries;
    assert.ok(wageEntries);
    const other = jointWageInterview(2026);
    const secondPaper = earners === 2 ? other.draft.secondW2 : undefined;
    if (secondPaper) {
      const otherWages = other.state.sectionData["income-w2"]?.entries;
      assert.ok(otherWages);
      wageEntries.push({ ...otherWages[1], wages: "14999.76", federalWithheld: "1000.25", socialSecurityWages: "14999.76",
        socialSecurityWithheld: "929.99", medicareWages: "14999.76", medicareWithheld: "217.50" });
      Object.assign(wageEntries[0], { wages: "20000.24", federalWithheld: "999.75", socialSecurityWages: "20000.24",
        socialSecurityWithheld: "1240.01", medicareWages: "20000.24", medicareWithheld: "290.00" });
    } else {
      Object.assign(wageEntries[0], { wages: "55000", federalWithheld: "1000", socialSecurityWages: "55000",
        socialSecurityWithheld: "3410", medicareWages: "55000", medicareWithheld: "797.50" });
    }

    const workspace = ensureWorkspace(localStorage, `joint-family-${earners}-earner-${earner}`);
    workspace.returnSummary.targetTaxYear = 2026;
    const cacheId = `${workspace.id}-file-cache`;
    const originals = [uploadedW2(0, family), ...(secondPaper ? [uploadedW2(1, secondPaper)] : [])];
    const savedFiles = new Map<string, File>(originals.map(source => [source.document.id, source.file]));
    cached.mockImplementation(async (workspaceId, documentId) => workspaceId === cacheId ? savedFiles.get(documentId) ?? null : null);

    function save(uploaded: boolean[]) {
      const [first, second] = originals.map((source, index) => uploaded[index] ? source.original : source.paper);
      workspace.documents = originals.filter((_, index) => uploaded[index]).map(source => source.document);
      state.federalOrdinaryPaperDraft = confirmJointWagePaperDraft(state, {
        ...family, ...first, secondW2: second,
        jointWages: { ...family.jointWages, ...(second ? { noIncomeSpouse: undefined } : {}) },
      }, workspace, "estimate");
      expect(saveGuidedFlowState(localStorage, workspace.id, state)).toBe(true);
    }

    async function reopen(scenario: string, matched: boolean) {
      for (const screen of ["review", "advanced"] as const) {
        const reopened = loadGuidedFlowState(localStorage, workspace.id);
        assert.ok(reopened);
        const panel = await mountGuidedPanel(screen === "review" ? (
          <FederalOrdinaryPaperSourceDetails state={reopened} workspace={workspace}
            documentCacheWorkspaceId={cacheId} onStateChange={() => {}} />
        ) : <OrdinaryW2FilingSummary state={reopened} workspace={workspace} cacheWorkspaceId={cacheId} />);
        try {
          const label = `${screen}, ${scenario}`;
          const text = panel.container.textContent ?? "";
          if (screen === "review") {
            if (matched) expect(text, label).toContain(confirmed);
            else expect.soft(text, label).not.toContain(confirmed);
          } else {
            const values = Object.fromEntries([...panel.container.querySelectorAll("dt")].map(
              term => [term.textContent, term.nextElementSibling?.textContent],
            ));
            if (matched) {
              expect(values, label).toMatchObject(earners === 1 ? oneEarnerAmounts : twoEarnerAmounts);
              expect(panel.container.querySelector("details"), label).toBeNull();
            } else {
              expect.soft(values, label).not.toHaveProperty("Overpayment · line 34");
            }
          }
          if (!matched) expect.soft(text, label).toContain(hold);
        } finally { await panel.dispose(); }
      }
    }

    save(originals.map(() => true));
    await reopen("originals before changes", true);
    for (const { document, file, replacement } of originals) {
      savedFiles.delete(document.id);
      await reopen(`missing ${document.id}`, false);
      savedFiles.set(document.id, replacement);
      await reopen(`same ID, changed bytes for ${document.id}`, false);
      savedFiles.set(document.id, file);
      await reopen(`restored ${document.id}`, true);
    }
    if (earners === 2) {
      save([false, true]);
      const spouse = originals[1];
      await reopen("first spouse has confirmed paper Copy B", true);
      savedFiles.delete(spouse.document.id);
      await reopen("first spouse has paper Copy B, second spouse upload missing", false);
    }
    save(originals.map(() => false));
    cached.mockClear();
    await reopen("confirmed separate-paper originals", true);
    expect(cached).not.toHaveBeenCalled();
  } finally {
    cached.mockReset();
    vi.useRealTimers();
  }
}

it("holds a one-earner estimate until the original W-2 is restored in both views", async () => {
  await exerciseReopen(1, "primary");
  await exerciseReopen(1, "spouse");
});

it("holds a two-earner estimate until each original W-2 is restored in both views", async () => {
  await exerciseReopen(2);
});
