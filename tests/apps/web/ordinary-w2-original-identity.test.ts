/** Spec: spec/federal/guided-ordinary-w2-paper-sources.yaml. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { confirmGuidedFederalOrdinaryPaperDraft, inspectGuidedFederalOrdinaryW2Attachment } from "@/lib/guided-federal-ordinary-paper-sources";
import { parseGuidedFlowState } from "@/lib/guided-interview-flow";
import { prepareSavedOrdinaryW2PaperPacket } from "@/lib/saved-ordinary-w2-paper-packet";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { printedRows } from "../../pdf/printed-page-text";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { ordinaryW2Interview, ordinaryW2PaperFacts } from "../../guided-interview/ordinary-w2-paper";

async function withOriginal(year: 2025 | 2026, overrides: Parameters<typeof ordinaryW2CopyB>[1]) {
  const state = ordinaryW2Interview(year);
  const bytes = await ordinaryW2CopyB(year, overrides);
  const file = new File([bytes], "employee-copy-b.pdf", {type: "application/pdf"});
  const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("identity-" + year), await prepareUploadableFiles([file]));
  workspace.returnSummary.targetTaxYear = year;
  const [document] = workspace.documents;
  const documentId = document.id;
  expect(document).toMatchObject({kind: "w2", taxYear: year, matchedFixtureId: null});
  await cacheWorkspaceDocumentFiles(workspace.id, [{documentId, file}]);
  const answers = { ...ordinaryW2PaperFacts(year), sourceReference: "workspace-copy-b:" + documentId,
    copyBDelivery: "uploaded-original" as const, copyBDocumentId: documentId };
  state.federalOrdinaryPaperDraft = answers;
  async function firstConfirmation() {
    const attachment = await inspectGuidedFederalOrdinaryW2Attachment(state, workspace, workspace.id, documentId);
    return confirmGuidedFederalOrdinaryPaperDraft(state, answers, attachment);
  }
  async function reopen(confirmation: ReturnType<typeof confirmGuidedFederalOrdinaryPaperDraft>) {
    const saved = parseGuidedFlowState(JSON.stringify({...state, federalOrdinaryPaperDraft: confirmation}));
    if (!saved) throw new Error("Expected the confirmed return to reopen");
    return prepareSavedOrdinaryW2PaperPacket({state: saved, workspace, cacheWorkspaceId: workspace.id,
      observedThrough: "2026-12-02", template: await readFile(`forms/blank/${year}/f1040.pdf`)});
  }
  const attachment = {documentId, sha256: createHash("sha256").update(bytes).digest("hex")};
  return { state, answers, workspace, bytes, firstConfirmation, reopen,
    legacyConfirmation: () => confirmGuidedFederalOrdinaryPaperDraft(state, answers, attachment) };
}

describe.each([2025, 2026] as const)("annual %i Copy B", year => {
  describe.each([
    ["different employer", {employerEin: "98-7654321"}],
    ["different employee SSN", {employeeSsn: "222-33-4444"}],
    ["different employee given name", {firstNameAndInitial: "Alex A"}],
    ["different employee middle initial", {firstNameAndInitial: "Jordan B"}],
    ["different employee surname", {lastName: "Different"}],
    ["missing employer EIN", {employerEin: ""}],
  ] as const)("%s", (_case, change) => {
    it("rejects same-money Copy B identity conflicts at confirmation and after reopening", async () => {
      const source = await withOriginal(year, change);
      try {
        const decision = (job: Promise<unknown>) => job.then(() => "accepted", (error: Error) => error.message);
        expect.soft(await decision(source.firstConfirmation()), "first confirmation").toMatch(/identity|employee|employer|SSN|EIN/i);
        // The old version stored a valid hash of the mismatched file alongside the taxpayer's confirmed answers.
        expect.soft(await decision(source.reopen(source.legacyConfirmation())), "reopened return").toMatch(/identity|employee|employer|SSN|EIN/i);
      } finally {
        await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
      }
    });
  });

  describe.each([["K", "Schedule 2"], ["Z", "Schedule 2"], ["T", "Form 8839"]])("Box 12 Code %s", (code, form) => {
    it("identifies the additional federal form required by the original W-2", async () => {
      const source = await withOriginal(year, { box12: [["DD", "6000.00"], [code, "100.00"]] });
      try {
        const required = new RegExp(`Code ${code}.*${form}`);
        await expect(source.firstConfirmation()).rejects.toThrow(required);
        await expect(source.reopen(source.legacyConfirmation())).rejects.toThrow(required);
      } finally {
        await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
      }
    });
  });

  it("checks printed Box 8 before accepting or reopening a wage-only return", async () => {
    const source = await withOriginal(year, { allocatedTips: "1000.00" });
    try {
      await expect.soft(source.firstConfirmation()).rejects.toThrow(/Box 8.*Form 4137/);
      await expect.soft(source.reopen(source.legacyConfirmation())).rejects.toThrow(/Box 8.*Form 4137/);
    } finally {
      await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
    }
  });

  it.each([
    ["socialSecurityWages", "35000.23", 3], ["socialSecurityWithheld", "11439.01", 4],
    ["medicareWages", "205000.00", 5], ["medicareWithheld", "552.50", 6],
  ] as const)("checks %s on the original before confirmation and after reopening", async (field, value, box) => {
    const source = await withOriginal(year, { [field]: value });
    try {
      const message = new RegExp("Box " + box + "\\b");
      const decision = (job: Promise<unknown>) => job.then(() => "accepted", (error: Error) => error.message);
      expect.soft(await decision(source.firstConfirmation())).toMatch(message);
      expect.soft(await decision(source.reopen(source.legacyConfirmation()))).toMatch(message);
    } finally {
      await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
    }
  });

  it("retains the matching identified Copy B after confirmation and reopening", async () => {
    const source = await withOriginal(year, {});
    try {
      const packet = await source.reopen(await source.firstConfirmation());
      assert.ok(packet.employeeCopyB, "Expected the employee’s original Copy B");
      expect(Buffer.compare(packet.employeeCopyB, source.bytes)).toBe(0);
      expect(packet.lines).toMatchObject({"1a": "35000", "25a": "2000", "16": year === 2025 ? "2075" : "2023"});
    } finally {
      await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
    }
  });
});

it.each([2025, 2026] as const)("requires dependent-care benefits review for the single W-2 worker in %i", async year => {
  const source = await withOriginal(year, {dependentCareBenefits: "1200.00"});
  try {
    await expect(source.firstConfirmation()).rejects.toThrow(/Box 10|dependent care benefits/i);
    await expect(source.reopen(source.legacyConfirmation())).rejects.toThrow(/Box 10|dependent care benefits/i);
  } finally { await deleteCachedWorkspaceDocumentFiles(source.workspace.id); }
});

describe.each(["E", "F", "G", "H", "S", "BB", "EE"])("Box 12 retirement code %s", code => {
  it("rechecks retirement contributions on the actual Copy B after reopening", async () => {
    const source = await withOriginal(2026, { box12: [["DD", "100.00"], [code, "600.01"]] });
    try {
      const mismatch = new RegExp(`Box 12 Code ${code}\\b`);
      await expect.soft(source.firstConfirmation()).rejects.toThrow(mismatch);
      await expect.soft(source.reopen(source.legacyConfirmation())).rejects.toThrow(mismatch);
    } finally {
      await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
    }
  });
});

describe.each([2025, 2026] as const)("Box 13 on the %i employee copy", year => {
  it("holds a statutory employee's W-2 before printing ordinary wages", async () => {
    const source = await withOriginal(year, { box13: "statutory" });
    try {
      await expect.soft(source.firstConfirmation()).rejects.toThrow(/statutory employee.*Schedule C/i);
      await expect.soft(source.reopen(source.legacyConfirmation())).rejects.toThrow(/statutory employee.*Schedule C/i);
    } finally {
      await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
    }
  });
  it("accepts ordinary wages when only the neighboring retirement plan box is marked", async () => {
    const source = await withOriginal(year, { box13: "retirement" });
    try {
      await expect(source.reopen(await source.firstConfirmation())).resolves.toMatchObject({ lines: { "1a": "35000" } });
    } finally {
      await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
    }
  });
});

describe.each(["P", "Q", "TP"])("Box 12 compensation code %s", code => {
  it("rechecks cash tips, combat pay and moving reimbursements on the original", async () => {
    const source = await withOriginal(2026, { box12: [["DD", "100.00"], [code, "600.01"]] });
    try {
      const mismatch = new RegExp(`Box 12 Code ${code}\\b`);
      await expect.soft(source.firstConfirmation()).rejects.toThrow(mismatch);
      await expect.soft(source.reopen(source.legacyConfirmation())).rejects.toThrow(mismatch);
    } finally {
      await deleteCachedWorkspaceDocumentFiles(source.workspace.id);
    }
  });
});

describe.each([2025, 2026] as const)("accented middle initial on a %i return", (year) => {
  async function withAccentedOriginal() {
    const original = await withOriginal(year, { firstNameAndInitial: "Jordan É" });
    const person = original.state.sectionData["personal-info"];
    assert.ok(person);
    person.middleName = year === 2025 ? "Élodie" : "E\u0301lodie";
    return original;
  }

  it.each(["E", "L"])("rejects incorrect middle initial %s on a W-2 with an accented initial", async (incorrect) => {
    const original = await withAccentedOriginal();
    try {
      original.answers.employeeMiddleInitial = incorrect;
      await expect(original.firstConfirmation()).rejects.toThrow();
    } finally {
      await deleteCachedWorkspaceDocumentFiles(original.workspace.id);
    }
  });

  it("prints the confirmed accented middle initial after reopening", async () => {
    const original = await withAccentedOriginal();
    try {
      original.answers.employeeMiddleInitial = year === 2025 ? "E\u0301" : "É";
      const packet = await original.reopen(await original.firstConfirmation());
      expect(Buffer.from(packet.employeeCopyB).equals(original.bytes)).toBe(true);
      const [page] = await printedRows(packet.form1040, [1]);
      expect(page.some(item => item.str === "Jordan É")).toBe(true);
    } finally {
      await deleteCachedWorkspaceDocumentFiles(original.workspace.id);
    }
  });
});

it("holds a return when the printed W-2 omits an accent from the taxpayer's initial", async () => {
  for (const [middle, initial, printed] of [["Élodie", "É", "E"], ["J\u0301ana", "J", "J"]]) {
    const original = await withOriginal(2025, { firstNameAndInitial: "Jordan " + printed });
    try {
      const person = original.state.sectionData["personal-info"];
      assert.ok(person);
      person.middleName = middle;
      original.answers.employeeMiddleInitial = initial;
      await expect(original.firstConfirmation()).rejects.toThrow();
    } finally {
      await deleteCachedWorkspaceDocumentFiles(original.workspace.id);
    }
  }
});
