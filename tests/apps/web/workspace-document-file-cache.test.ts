import { afterEach, describe, expect, it, vi } from "vitest";
import { toHostedDocumentId } from "../../../apps/web/src/lib/hosted-document-identity";
import {
  cacheWorkspaceDocumentFiles,
  getCachedWorkspaceDocumentFile,
  hasCachedWorkspaceDocumentFile,
  deleteCachedWorkspaceDocumentFiles,
  pensionCopyBDocumentId,
  storePensionCopyB,
  storeNewWorkspaceDocumentFiles,
} from "../../../apps/web/src/lib/workspace-document-file-cache";
import { memoryIndexedDb } from "../../fixtures/memory-indexeddb";

describe("workspace document file cache", () => {
  it("holds a private pension original when durable storage is unavailable", async () => {
    const file = new File(["fictional pension source"], "pension.pdf", { type: "application/pdf" });
    const digest = "b".repeat(64);
    await expect(storePensionCopyB("pension-durable-test", digest, file)).rejects.toThrow(/could not save.*Copy B/i);
    await expect(getCachedWorkspaceDocumentFile("pension-durable-test", pensionCopyBDocumentId(digest))).resolves.toBeNull();
  });

  it("stores and retrieves cached files by workspace and document id", async () => {
    const file = new File(["hello world"], "invoice.pdf", { type: "application/pdf" });

    await cacheWorkspaceDocumentFiles("workspace-1", [
      {
        documentId: "doc-1",
        uploadedAt: "2026-04-04T05:00:00.000Z",
        file,
      },
    ]);

    const restoredFile = await getCachedWorkspaceDocumentFile("workspace-1", "doc-1");

    expect(restoredFile).not.toBeNull();
    expect(restoredFile?.name).toBe("invoice.pdf");
    expect(restoredFile?.type).toBe("application/pdf");
    await expect(restoredFile?.text()).resolves.toBe("hello world");
  });

  it("reports whether a cached file is available", async () => {
    const file = new File(["cached"], "paystub.pdf", { type: "application/pdf" });

    await cacheWorkspaceDocumentFiles("workspace-2", [
      {
        documentId: "doc-2",
        uploadedAt: "2026-04-04T05:00:00.000Z",
        file,
      },
    ]);

    await expect(hasCachedWorkspaceDocumentFile("workspace-2", "doc-2")).resolves.toBe(true);
    await expect(hasCachedWorkspaceDocumentFile("workspace-2", "missing-doc")).resolves.toBe(false);
  });

  it("deletes only the selected workspace and document originals", async () => {
    const file = new File(["source"], "source.pdf", { lastModified: 123 });
    await cacheWorkspaceDocumentFiles("delete-a", [{ documentId: "one", file }, { documentId: "two", file }]);
    await cacheWorkspaceDocumentFiles("delete-b", [{ documentId: "one", file }]);
    await deleteCachedWorkspaceDocumentFiles("delete-a", ["one"]);
    expect(await getCachedWorkspaceDocumentFile("delete-a", "one")).toBeNull();
    expect((await getCachedWorkspaceDocumentFile("delete-a", "two"))?.lastModified).toBe(123);
    expect(await hasCachedWorkspaceDocumentFile("delete-b", "one")).toBe(true);
    await deleteCachedWorkspaceDocumentFiles("delete-a");
    expect(await hasCachedWorkspaceDocumentFile("delete-a", "two")).toBe(false);
    expect(await hasCachedWorkspaceDocumentFile("delete-b", "one")).toBe(true);
  });

  it("does not alias workspace/document IDs containing delimiters", async () => {
    await cacheWorkspaceDocumentFiles("a:b", [{ documentId: "c", file: new File(["first"], "first.pdf") }]);
    await cacheWorkspaceDocumentFiles("a", [{ documentId: "b:c", file: new File(["second"], "second.pdf") }]);
    expect(await (await getCachedWorkspaceDocumentFile("a:b", "c"))?.text()).toBe("first");
    expect(await (await getCachedWorkspaceDocumentFile("a", "b:c"))?.text()).toBe("second");
  });
});

describe("durable original rows", () => {
  afterEach(() => vi.unstubAllGlobals());

  const uploadedAt = "2026-06-02T12:30:45.678Z";
  // Chromium's native file picker can return this for a file with an epoch mtime.
  const nativeEpochFileTime = -11644473600000;

  function setup() {
    const cache = memoryIndexedDb();
    vi.stubGlobal("indexedDB", cache.indexedDB);
    vi.stubGlobal("IDBKeyRange", cache.IDBKeyRange);
    return cache.rows;
  }

  function original(key: string, workspaceId: string, documentId: string, lastModified: number) {
    return { key, workspaceId, documentId, lastModified, uploadedAt, fileName: `${documentId}.pdf`,
      mediaType: "application/pdf", file: new Blob([`original ${documentId}`]) };
  }

  it("deletes exactly owned durable rows with unreadable payloads", async () => {
    const rows = setup();
    const workspace = "remove-cache";
    const document = "selected";
    const current = JSON.stringify([workspace, document]);
    const legacy = `${workspace}:${document}`;
    const unrelated = JSON.stringify([workspace, "unrelated"]);
    const foreign = JSON.stringify(["another-workspace", document]);
    const mismatched = JSON.stringify([workspace, "wrong-key"]);
    rows.set(current, { ...original(current, workspace, document, 1), file: "broken payload" });
    rows.set(legacy, original(legacy, workspace, document, nativeEpochFileTime));
    rows.set(unrelated, original(unrelated, workspace, "unrelated", 1));
    rows.set(foreign, original(foreign, "another-workspace", document, 1));
    rows.set(mismatched, original(mismatched, workspace, document, 1));

    expect(await getCachedWorkspaceDocumentFile(workspace, document)).toBeNull();
    const writeMetadata = vi.fn(() => vi.fn());
    await deleteCachedWorkspaceDocumentFiles(workspace, [document], writeMetadata);
    expect(writeMetadata).toHaveBeenCalledOnce();
    expect([...rows.keys()]).toEqual([unrelated, foreign, mismatched]);
  });

  it("rejects ambiguous hosted aliases even when one durable row is unreadable", async () => {
    const rows = setup();
    const workspace = "hosted-cache";
    const document = "selected";
    const current = JSON.stringify([workspace, document]);
    const legacy = `${workspace}:${document}`;
    rows.set(current, original(current, workspace, document, 50));
    rows.set(legacy, { ...original(legacy, workspace, document, 50), file: null });

    const alias = toHostedDocumentId(workspace, document);
    const restored = await getCachedWorkspaceDocumentFile(workspace, alias);
    const writeMetadata = vi.fn(() => vi.fn());
    await expect(deleteCachedWorkspaceDocumentFiles(workspace, [alias], writeMetadata)).rejects.toThrow(/uniquely identify/i);
    expect(restored).toBeNull();
    expect(writeMetadata).not.toHaveBeenCalled();
    expect([...rows.keys()]).toEqual([current, legacy]);
  });

  it("reopens durable original bytes with legacy fractional and negative timestamps", async () => {
    const rows = setup();
    const workspace = "old-timestamp-cache";
    const fractional = `${workspace}:fractional`;
    const negative = JSON.stringify([workspace, "negative"]);
    rows.set(fractional, original(fractional, workspace, "fractional", 12.75));
    rows.set(negative, original(negative, workspace, "negative", nativeEpochFileTime));

    const wholeFile = await getCachedWorkspaceDocumentFile(workspace, "fractional");
    const fallbackFile = await getCachedWorkspaceDocumentFile(workspace, toHostedDocumentId(workspace, "negative"));
    expect(wholeFile?.lastModified).toBe(12);
    expect(await wholeFile?.text()).toBe("original fractional");
    expect(fallbackFile?.lastModified).toBe(Date.parse(uploadedAt));
    expect(await fallbackFile?.text()).toBe("original negative");
  });

  it("writes archive-compatible modification times to the durable cache", async () => {
    const rows = setup();
    const workspace = "new-timestamp-cache";
    const fractional = new File(["fractional"], "one.pdf", { lastModified: 1 });
    Object.defineProperty(fractional, "lastModified", { value: 13.25 });
    await storeNewWorkspaceDocumentFiles(workspace, [
      { documentId: "one", file: fractional, uploadedAt },
      { documentId: "two", file: new File(["negative"], "two.pdf", { lastModified: nativeEpochFileTime }), uploadedAt },
      { documentId: "three", file: new File(["epoch"], "three.pdf", { lastModified: 0 }), uploadedAt },
    ]);
    await cacheWorkspaceDocumentFiles(workspace, [{
      documentId: "four", file: new File(["invalid"], "four.pdf", { lastModified: -1 }), uploadedAt: "invalid time",
    }]);

    expect([...rows.values()].map(row => row.lastModified)).toEqual([13, Date.parse(uploadedAt), 0, 0]);
  });
});
