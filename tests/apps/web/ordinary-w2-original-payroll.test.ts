/** Spec: spec/federal/guided-ordinary-w2-paper-sources.yaml. */
import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import { inspectGuidedFederalOrdinaryW2Attachment } from "@/lib/guided-federal-ordinary-paper-sources";
import { cacheWorkspaceDocumentFiles, deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import { createWorkspaceRecord, ingestFilesIntoWorkspace } from "@/lib/workspace-storage";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { ordinaryW2CopyB } from "../../fixtures/ordinary-w2-copy-b";
import { ordinaryW2Interview } from "../../guided-interview/ordinary-w2-paper";

for (const year of [2025, 2026] as const) {
  it("reconciles each payroll code independently against the printed annual Copy B", async () => {
    const box12: [string, string][] = [["DD", "6000.00"], ["AA", "749.51"], ["D", "250.49"]];
    if (year === 2026) box12.push(["TT", "510.75"]);
    const bytes = await ordinaryW2CopyB(year, {box12});
    const file = new File([bytes], "employee-w2.pdf", {type: "application/pdf"});
    const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord("payroll-" + year), await prepareUploadableFiles([file]));
    const documentId = workspace.documents[0].id;
    await cacheWorkspaceDocumentFiles(workspace.id, [{documentId, file}]);
    try {
      const state = ordinaryW2Interview(year);
      const wage = state.sectionData["income-w2"]?.entries[0];
      assert.ok(wage);
      Object.assign(wage, {box12CodeD: "250.49", box12CodeAA: "749.51", box12CodeTT: year === 2026 ? "510.75" : ""});
      const confirm = () => inspectGuidedFederalOrdinaryW2Attachment(state, workspace, workspace.id, documentId);
      await expect(confirm()).resolves.toHaveProperty("documentId", documentId);
      for (const field of ["box12CodeD", "box12CodeAA", ...(year === 2026 ? ["box12CodeTT" as const] : [])] as const) {
        const original = wage[field];
        wage[field] = "0";
        await expect.soft(confirm()).rejects.toThrow(/Box 12/);
        wage[field] = original;
      }
      Object.assign(wage, {box12CodeAA: "250.49", box12CodeD: "749.51"});
      await expect(confirm()).rejects.toThrow(/Box 12/);
    } finally {
      await deleteCachedWorkspaceDocumentFiles(workspace.id);
    }
  });
}

for (const year of [2025, 2026] as const) {
  describe.each(["A", "B", "M", "N"])(`${year} Copy B code %s`, code => {
    it("holds a wage-only return when the original reports uncollected employment tax", async () => {
      const state = ordinaryW2Interview(year);
      const bytes = await ordinaryW2CopyB(year, { box12: [["DD", "6000.00"], [code, "23.01"]] });
      const file = new File([bytes], "employee-w2.pdf", { type: "application/pdf" });
      const workspace = ingestFilesIntoWorkspace(createWorkspaceRecord(`tax-${year}-${code}`), await prepareUploadableFiles([file]));
      const documentId = workspace.documents[0].id;
      await cacheWorkspaceDocumentFiles(workspace.id, [{ documentId, file }]);
      try {
        await expect(inspectGuidedFederalOrdinaryW2Attachment(state, workspace, workspace.id, documentId))
          .rejects.toThrow(new RegExp(`Code ${code}.*Schedule 2`));
      } finally {
        await deleteCachedWorkspaceDocumentFiles(workspace.id);
      }
    });
  });
}
