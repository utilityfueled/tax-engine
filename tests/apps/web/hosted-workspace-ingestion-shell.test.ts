import { seededFactDefinitions } from "@tax-engine/contracts";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initialFlowState } from "../../../apps/web/src/lib/guided-interview-flow";
import { sanitizeWorkspaceForHostedStorage } from "../../../apps/web/src/lib/hosted-privacy";
import { HostedWorkspaceWriteRejectedError } from "../../../apps/web/src/lib/hosted-workspace-revision";
import { parseUploadedDocumentText } from "../../../apps/web/src/lib/uploaded-document-detection";
import { savePersistedWorkspace } from "../../../apps/web/src/lib/workspace-persistence";
import { reconcileWorkspaceGuidedState } from "../../../apps/web/src/lib/workspace-guided-state";
import { createWorkspaceRecord, getFutureYearSampleUploadMessage, ingestFilesIntoWorkspace, ingestHostedDocumentFiles } from "../../../apps/web/src/lib/workspace-storage";

// spec: spec/federal/hosted-workspace-ingestion-shell.yaml
const wagesPrompt = "Confirm whether every W-2 is final and whether any boxes require follow-up questions.";
const withholdingPrompt = "Confirm federal and state withholding amounts from each wage statement.";
const privateText = "PRIVATE Casey Sample SSN 123-45-6789 wages98765.43";
const browserCacheScope = "fictional-browser-cache-scope";
function first<T>(items: T[]): T {
  const item = items[0];
  if (item === undefined) throw new Error("Expected fixture entry");
  return item;
}
function empty() {
  return createWorkspaceRecord("hosted-ingestion-42", { now: "2026-11-04T12:00:00.000Z", storageMode: "hosted-postgres" });
}
function ingested(workspace = empty()) {
  const selected = reconcileWorkspaceGuidedState(workspace, { ...initialFlowState, taxYear: 2025 });
  // Exact metadata of the retained official sample; ingestion does not consume bytes.
  return ingestFilesIntoWorkspace(selected, [{ name: "irs-w2-2025.pdf", size: 1_343_180 }]);
}
function fetchShell() {
  return vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
    const payload = JSON.parse(String(init?.body)) as { workspace: ReturnWorkspaceRecord };
    return Response.json({ availability: "ready", ownerScope: { ownerId: "synthetic-owner-42", ownerLabel: null, scopeKey: "hosted-owner:synthetic-owner-42" }, workspace: payload.workspace, workspaces: [] }, {
      headers: { ETag: '"e25a0128-e053-426a-9df4-05587acc61d3"' },
    });
  });
}

afterEach(() => vi.unstubAllGlobals());

function stubDurableOriginals() {
  const durable: { key: string; documentId: string; file: File }[] = [];
  const open = { onsuccess: () => {}, result: { close() {}, transaction() {
    let cursorStarted = false;
    const pending = { oncomplete: () => {}, objectStore: () => ({
      add(record: (typeof durable)[number]) { durable.push(record); },
      delete(key: string) { durable.splice(durable.findIndex(record => record.key === key), 1); },
      openCursor() {
        cursorStarted = true;
        const records = [...durable];
        const request = { result: null as { value: (typeof durable)[number]; primaryKey: string; continue(): void } | null, onsuccess: () => {} };
        function advance() {
          const value = records.shift();
          request.result = value ? { value, primaryKey: value.key, continue: () => queueMicrotask(advance) } : null;
          request.onsuccess();
          if (!value) pending.oncomplete();
        }
        queueMicrotask(advance);
        return request;
      },
    }) };
    queueMicrotask(() => { if (!cursorStarted) pending.oncomplete(); });
    return pending;
  } } };
  vi.stubGlobal("indexedDB", { open() { queueMicrotask(() => open.onsuccess()); return open; } });
  return durable;
}

describe("actual hosted ingestion shell compatibility", () => {
  it("preserves a newly created empty hosted shell", () => {
    const workspace = empty();
    expect(sanitizeWorkspaceForHostedStorage(workspace).seededReturn.interviewQueue).toEqual([]);
    expect(workspace.returnSummary.targetTaxYear).toBeNull();
  });

  it("persists the actual sample W2 pipeline after explicit 2026 to 2025 selection", () => {
    const gated = reconcileWorkspaceGuidedState(empty(), { ...initialFlowState, taxYear: 2026 });
    expect(gated.returnSummary.targetTaxYear).toBe(2026);
    expect(gated.returnSummary.blockers.some(b => b.id === "unsupported-tax-year")).toBe(true);
    expect(getFutureYearSampleUploadMessage([{ name: "irs-w2-2026.pdf", size: 1 }])).toMatch(/can't drive a 2025 return/);
    const workspace = ingested(gated);
    expect(workspace.returnSummary.targetTaxYear).toBe(2025);
    expect(workspace.seededReturn.interviewQueue).toEqual([wagesPrompt, withholdingPrompt]);
    expect(workspace.seededReturn.nextQuestionId).toBe("wages");
    const shell = sanitizeWorkspaceForHostedStorage(workspace);
    expect(shell.seededReturn.interviewQueue).toEqual([wagesPrompt, withholdingPrompt]);
    expect(first(shell.documents)).toMatchObject({ kind: "w2", taxYear: 2025, matchedFixtureId: "irs-w2-2025", seededFactIds: ["wages", "withholding"] });
    expect(shell.enginePreview).toBeNull();
  });

  // Spec: spec/federal/workspace-guided-year.yaml#advanced-2026-w2-original.
  it("stores a recognized 2026 W-2 locally before saving the hosted Advanced shell", async () => {
    const durable = stubDurableOriginals();
    const file = new File(["synthetic original bytes"], "actual-2026-advanced.pdf", { type: "application/pdf" });
    const detectedDocument = parseUploadedDocumentText(
      "2026 W-2\n1 Wages, tips, other comp. 2 Federal income tax withheld\n129800.00 12000.00", file.name,
    );
    expect(detectedDocument).toMatchObject({ kind: "w2", taxYear: 2026 });
    const prepared = [{ name: file.name, size: file.size, detectedDocument }];
    const fetchFn = fetchShell();
    const persist = vi.fn(async (next: ReturnWorkspaceRecord) => {
      expect(durable).toHaveLength(1);
      return (await savePersistedWorkspace({ deploymentMode: "hosted", workspace: next, fetchFn })).workspace;
    });
    await expect(ingestHostedDocumentFiles(empty(), prepared, [file], browserCacheScope, persist))
      .rejects.toThrow(/can't drive a 2025 return/u);
    expect(durable).toEqual([]);
    expect(persist).not.toHaveBeenCalled();

    const selected = reconcileWorkspaceGuidedState(empty(), { ...initialFlowState, taxYear: 2026 });
    const saved = await ingestHostedDocumentFiles(selected, prepared, [file], browserCacheScope, persist);
    expect(saved.documents).toMatchObject([{ kind: "w2", taxYear: 2026, matchedFixtureId: null }]);
    expect(first(durable).documentId).toBe(first(saved.documents).id);
    expect(await first(durable).file.text()).toBe("synthetic original bytes");
    expect(saved.enginePreview).toBeNull();
    expect(saved.returnSummary.blockers.map(({ id }) => id)).toContain("unsupported-tax-year");
    const body = String(first(fetchFn.mock.calls)[1]?.body);
    expect(body).not.toMatch(/actual-2026-advanced|synthetic original bytes|129800\.00|12000\.00/u);
    expect((JSON.parse(body) as { workspace: ReturnWorkspaceRecord }).workspace.documents)
      .toMatchObject([{ id: first(durable).documentId, kind: "w2", taxYear: 2026, detectedFacts: null }]);
  });

  it("sends the real ingested shell and returns the unchanged local record", async () => {
    const workspace = ingested();
    first(workspace.seededReturn.facts).answerText = privateText;
    first(workspace.seededReturn.interviewQuestions).answerText = privateText;
    workspace.seededReturn.reviewNotes.push(privateText);
    const before = JSON.stringify(workspace);
    const fetchFn = fetchShell();
    const result = await savePersistedWorkspace({ deploymentMode: "hosted", workspace, fetchFn });
    expect(fetchFn).toHaveBeenCalledOnce();
    const call = first(fetchFn.mock.calls);
    const body = String(call[1]?.body);
    for (const value of [privateText, "Casey Sample", "123-45-6789", "98765.43"]) expect(body).not.toContain(value);
    const sent = JSON.parse(body) as { workspace: ReturnWorkspaceRecord };
    expect(sent.workspace.seededReturn.interviewQueue).toEqual([wagesPrompt, withholdingPrompt]);
    expect(first(sent.workspace.seededReturn.facts).answerText).toBeNull();
    expect(first(sent.workspace.seededReturn.interviewQuestions).sourceDocumentIds).toEqual([]);
    expect(result.workspace).toBe(workspace);
    expect(JSON.stringify(workspace)).toBe(before);
  });

  it("does not publish hosted metadata when browser original storage is unavailable", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const workspace = empty();
    const file = new File(["synthetic original bytes"], "Local IRS Form.pdf", { type: "application/pdf" });
    const persist = vi.fn(async (next: ReturnWorkspaceRecord) => next);
    await expect(ingestHostedDocumentFiles(workspace, [file], [file], browserCacheScope, persist)).rejects.toThrow(/save the original documents/u);
    expect(persist).not.toHaveBeenCalled();
    expect(workspace.documents).toEqual([]);
  });

  it("keeps committed originals when the hosted shell response is lost", async () => {
    const durable = stubDurableOriginals();
    const workspace = empty();
    const file = new File(["synthetic original bytes"], "Local IRS Form.pdf", { type: "application/pdf", lastModified: 321 });
    let sent: ReturnWorkspaceRecord | undefined;
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      sent = (JSON.parse(String(init?.body)) as { workspace: ReturnWorkspaceRecord }).workspace;
      expect(durable).toHaveLength(1);
      throw new Error("Synthetic response lost after save");
    });
    await expect(ingestHostedDocumentFiles(workspace, [file], [file], browserCacheScope, async next => (
      await savePersistedWorkspace({ deploymentMode: "hosted", workspace: next, fetchFn })
    ).workspace)).rejects.toThrow(/response lost/u);
    const persisted = first(durable);
    expect(persisted.documentId).toMatch(/^hdoc:v1:/u);
    expect(await persisted.file.text()).toBe("synthetic original bytes");
    expect(persisted.file.lastModified).toBe(321);
    expect(JSON.stringify(sent)).not.toMatch(/Local IRS Form|synthetic original bytes/u);
    expect(sent?.documents).toHaveLength(1);
    expect(first(sent?.documents ?? []).id).toBe(persisted.documentId);
    expect(workspace.documents).toEqual([]);
  });

  it("removes only new originals on a confirmed hosted write conflict", async () => {
    const durable = stubDurableOriginals();
    const workspace = empty();
    const initialFile = new File(["previous synthetic original"], "previous.pdf");
    const nextFile = new File(["new synthetic original"], "new.pdf");
    const initial = await ingestHostedDocumentFiles(workspace, [initialFile], [initialFile], browserCacheScope, async record => record);
    const priorId = first(initial.documents).id;
    const conflict = new HostedWorkspaceWriteRejectedError();
    await expect(ingestHostedDocumentFiles(initial, [nextFile], [nextFile], browserCacheScope, async () => {
      expect(durable).toHaveLength(2);
      throw conflict;
    })).rejects.toBe(conflict);
    expect(durable.map(record => record.documentId)).toEqual([priorId]);
    expect(await first(durable).file.text()).toBe("previous synthetic original");
  });

  it("keeps the same safe hosted identity when a random ID resembles a direct identifier", async () => {
    const durable = stubDurableOriginals();
    const randomId = "e171bcbf-898a-49d2-a5a5-abc123456789";
    vi.stubGlobal("crypto", { randomUUID: () => randomId });
    const workspace = empty();
    const file = new File(["synthetic original bytes"], "Local IRS Form.pdf", { type: "application/pdf" });
    const persisted = await ingestHostedDocumentFiles(workspace, [file], [file], browserCacheScope, async (next) => {
      return (await savePersistedWorkspace({ deploymentMode: "hosted", workspace: next, fetchFn: fetchShell() })).workspace;
    });
    const documentId = first(persisted.documents).id;
    expect(documentId).toMatch(/^hdoc:v1:(?:[0-9a-f]{2}:){31}[0-9a-f]{2}$/u);
    expect(documentId).toBe(first(durable).documentId);
    expect(JSON.stringify(persisted)).not.toContain(randomId);
  });

  it("accepts every fixed canonical prompt without accepting supplied private text", () => {
    const workspace = empty();
    workspace.seededReturn.interviewQueue = seededFactDefinitions.map(fact => fact.prompt);
    const before = JSON.stringify(workspace);
    expect(sanitizeWorkspaceForHostedStorage(workspace).seededReturn.interviewQueue).toEqual(seededFactDefinitions.map(fact => fact.prompt));
    expect(JSON.stringify(workspace)).toBe(before);
  });

  it("preserves existing fact ID shell queue values exactly", () => {
    const workspace = empty();
    workspace.seededReturn.interviewQueue = seededFactDefinitions.map(fact => fact.id);
    expect(sanitizeWorkspaceForHostedStorage(workspace).seededReturn.interviewQueue).toEqual(workspace.seededReturn.interviewQueue);
  });

  it.each([privateText, `${wagesPrompt} ${privateText}`, wagesPrompt.toLowerCase(), "unknown-question-id"])("rejects private or modified queue content before fetch: %s", async value => {
    const workspace = empty();
    workspace.seededReturn.interviewQueue = [value];
    const fetchFn = fetchShell();
    await expect(savePersistedWorkspace({ deploymentMode: "hosted", workspace, fetchFn })).rejects.toThrow("Server configuration error: hosted persistence rejected invalid workspace shell metadata.");
    expect(fetchFn).not.toHaveBeenCalled();
    expect(workspace.seededReturn.interviewQueue).toEqual([value]);
  });

  it.each(["fact", "question", "next"] as const)("rejects an unknown fact identity in %s", position => {
    const workspace = ingested();
    workspace.seededReturn.interviewQueue = [];
    if (position === "fact") Object.assign(first(workspace.seededReturn.facts), { id: "unknown-private-fact" });
    if (position === "question") Object.assign(first(workspace.seededReturn.interviewQuestions), { factId: "unknown-private-fact" });
    if (position === "next") Object.assign(workspace.seededReturn, { nextQuestionId: "unknown-private-fact" });
    expect(() => sanitizeWorkspaceForHostedStorage(workspace)).toThrow(/invalid workspace shell metadata/);
  });

  it("preserves unknown source year and absent detected facts without guessing", () => {
    const workspace = ingestFilesIntoWorkspace(empty(), [{ name: "unclassified-upload.pdf", size: 7 }]);
    expect(first(workspace.documents).taxYear).toBeNull();
    expect(workspace.seededReturn.facts).toEqual([]);
    const shell = sanitizeWorkspaceForHostedStorage(workspace);
    expect(first(shell.documents).taxYear).toBeNull();
    expect(shell.seededReturn.facts).toEqual([]);
    expect(shell.seededReturn.interviewQueue).toEqual([]);
  });

  it("retains queue bounds and opaque document ID restrictions", () => {
    const excessive = empty();
    excessive.seededReturn.interviewQueue = Array.from({ length: 101 }, () => "wages");
    expect(() => sanitizeWorkspaceForHostedStorage(excessive)).toThrow(/invalid workspace shell metadata/);
    const workspace = ingested();
    workspace.seededReturn.interviewQueue = [];
    first(workspace.documents).id = "Casey private W2.pdf";
    expect(() => sanitizeWorkspaceForHostedStorage(workspace)).toThrow(/invalid workspace shell metadata/);
  });
});
