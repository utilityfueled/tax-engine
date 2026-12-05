import { isCanonicalHostedDocumentId, toHostedDocumentId } from "./hosted-document-identity";

interface WorkspaceDocumentFileIdentity {
  key: string;
  workspaceId: string;
  documentId: string;
}

interface CachedWorkspaceDocumentFileRecord extends WorkspaceDocumentFileIdentity {
  fileName: string;
  mediaType: string;
  uploadedAt: string;
  lastModified?: unknown;
  file: Blob;
}

export interface WorkspaceDocumentFileUpload {
  documentId: string;
  uploadedAt?: string;
  file: File;
}

export const FILED_DELAWARE_RETURN_PREFIX = "pa-filed-delaware:";

export function isFiledDelawareReturnDocumentId(id: string) {
  return id.startsWith(FILED_DELAWARE_RETURN_PREFIX);
}

const DB_NAME = "tax-engine-workspace-document-cache";
const STORE_NAME = "workspace-document-files";
// Only keep files that could not be committed. A durable file must be read
// from IndexedDB so deletion from another tab takes effect here as well.
const memoryCache = new Map<string, CachedWorkspaceDocumentFileRecord>();

function buildCacheKey(workspaceId: string, documentId: string) {
  return JSON.stringify([workspaceId, documentId]);
}

function getIndexedDbFactory() {
  if (typeof indexedDB === "undefined") {
    return null;
  }

  return indexedDB;
}

function openCacheDatabase(): Promise<IDBDatabase | null> {
  const factory = getIndexedDbFactory();
  if (!factory) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let request: IDBOpenDBRequest;
    try { request = factory.open(DB_NAME, 1); }
    catch { resolve(null); return; }

    request.onerror = () => resolve(null);
    let blocked = false;
    request.onblocked = () => { blocked = true; resolve(null); };
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "key" });
      }
    };
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
  });
}

async function putRecord(record: CachedWorkspaceDocumentFileRecord) {
  const database = await openCacheDatabase();
  if (!database) {
    memoryCache.set(record.key, record);
    return;
  }

  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error);
      try {
        transaction.objectStore(STORE_NAME).put(record);
      } catch {
        transaction.abort();
      }
    });
    memoryCache.delete(record.key);
  } catch {
    memoryCache.set(record.key, record);
  } finally {
    database.close();
  }
}

async function getRecord(key: string): Promise<CachedWorkspaceDocumentFileRecord | null> {
  const fallback = () => memoryCache.get(key) ?? null;
  const database = await openCacheDatabase();
  if (!database) {
    return fallback();
  }

  try {
    const record = await new Promise<CachedWorkspaceDocumentFileRecord | undefined>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(key);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error);
    });
    return record ?? fallback();
  } catch {
    return fallback();
  } finally {
    database.close();
  }
}

function isOwnedRecord(value: unknown, workspaceId: string, storedKey: unknown): value is WorkspaceDocumentFileIdentity {
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof storedKey !== "string") return false;
  const record = value as Partial<WorkspaceDocumentFileIdentity>;
  return record.workspaceId === workspaceId && typeof record.documentId === "string"
    && record.documentId.length > 0 && record.key === storedKey
    && (storedKey === buildCacheKey(workspaceId, record.documentId) || storedKey === `${workspaceId}:${record.documentId}`);
}

function isReadableRecord(value: WorkspaceDocumentFileIdentity): value is CachedWorkspaceDocumentFileRecord {
  const record = value as Partial<CachedWorkspaceDocumentFileRecord>;
  return typeof record.fileName === "string" && typeof record.mediaType === "string" && typeof record.uploadedAt === "string"
    && record.file instanceof Blob;
}

function normalizeModificationTime(lastModified: unknown, uploadedAt: string) {
  if (typeof lastModified === "number" && lastModified >= 0) {
    const wholeMilliseconds = Math.trunc(lastModified);
    if (Number.isSafeInteger(wholeMilliseconds)) return wholeMilliseconds;
  }
  const uploaded = Date.parse(uploadedAt);
  return Number.isSafeInteger(uploaded) && uploaded >= 0 ? uploaded : 0;
}

function ownedMemoryRecords(workspaceId: string) {
  const records = new Map<string, WorkspaceDocumentFileIdentity>();
  for (const [key, value] of memoryCache) if (isOwnedRecord(value, workspaceId, key)) records.set(key, value);
  return records;
}

async function readOwnedPrefix(workspaceId: string, prefix: string) {
  if (typeof IDBKeyRange === "undefined") return null;
  const database = await openCacheDatabase();
  if (!database) return null;
  return new Promise<WorkspaceDocumentFileIdentity[] | null>((resolve) => {
    const records: WorkspaceDocumentFileIdentity[] = [];
    const transaction = database.transaction(STORE_NAME, "readonly");
    const cursor = transaction.objectStore(STORE_NAME).openCursor(IDBKeyRange.bound(prefix, `${prefix}\uffff`));
    let failed = false;
    cursor.onsuccess = () => {
      const item = cursor.result;
      if (!item) return;
      if (isOwnedRecord(item.value, workspaceId, item.primaryKey)) records.push(item.value);
      item.continue();
    };
    cursor.onerror = () => { failed = true; };
    transaction.oncomplete = () => { database.close(); resolve(failed ? null : records); };
    transaction.onerror = () => { database.close(); resolve(null); };
    transaction.onabort = () => { database.close(); resolve(null); };
  });
}

function aliasMatches(records: ReadonlyMap<string, WorkspaceDocumentFileIdentity>, workspaceId: string, documentId: string) {
  return [...records.values()].filter(record => toHostedDocumentId(workspaceId, record.documentId) === documentId);
}

async function getAliasedRecord(workspaceId: string, documentId: string) {
  const records = ownedMemoryRecords(workspaceId);
  const tuplePrefix = `${JSON.stringify([workspaceId]).slice(0, -1)},`;
  // Retain both historical key formats. Bounds limit reads to this workspace's
  // key prefixes, and exact stored ownership/key checks still apply to each row.
  if (getIndexedDbFactory()) {
    for (const prefix of [tuplePrefix, `${workspaceId}:`]) {
      const durableRecords = await readOwnedPrefix(workspaceId, prefix);
      // An unavailable/aborted inventory cannot prove the memory match unique.
      if (durableRecords === null) return null;
      for (const record of durableRecords) records.set(record.key, record);
    }
  }
  const matches = aliasMatches(records, workspaceId, documentId);
  const match = matches.length === 1 ? matches[0] : undefined;
  return match && isReadableRecord(match) ? match : null;
}

const PENSION_COPY_B_PREFIX = "pension-copy-b:";

export function pensionCopyBDocumentId(sha256: string) {
  return PENSION_COPY_B_PREFIX + sha256;
}

function isPrivateFilingAttachmentId(documentId: string) {
  const prefix = isFiledDelawareReturnDocumentId(documentId) ? FILED_DELAWARE_RETURN_PREFIX : PENSION_COPY_B_PREFIX;
  return documentId.startsWith(prefix) && /^[a-f0-9]{64}$/u.test(documentId.slice(prefix.length));
}

export const MAX_PENSION_COPY_B_BYTES = 10_000_000;

export async function cacheWorkspaceDocumentFiles(
  workspaceId: string,
  uploads: WorkspaceDocumentFileUpload[],
) {
  await Promise.all(uploads.map(async (upload) => {
    const key = buildCacheKey(workspaceId, upload.documentId);
    const uploadedAt = upload.uploadedAt ?? new Date().toISOString();
    await putRecord({
      key,
      workspaceId,
      documentId: upload.documentId,
      fileName: upload.file.name,
      mediaType: upload.file.type?.trim() || "application/pdf",
      uploadedAt,
      lastModified: normalizeModificationTime(upload.file.lastModified, uploadedAt),
      file: upload.file,
    });
  }));
}

export async function getCachedWorkspaceDocumentFile(
  workspaceId: string,
  documentId: string,
): Promise<File | null> {
  // Canonical shell aliases must resolve uniquely, including any existing
  // current/legacy cache rows; a direct alias key is not an ambiguity bypass.
  let record: CachedWorkspaceDocumentFileRecord | null;
  if (isCanonicalHostedDocumentId(documentId)) {
    record = await getAliasedRecord(workspaceId, documentId);
  } else {
    let key = buildCacheKey(workspaceId, documentId);
    let direct = await getRecord(key);
    if (!direct) { key = `${workspaceId}:${documentId}`; direct = await getRecord(key); }
    record = isOwnedRecord(direct, workspaceId, key) && direct.documentId === documentId && isReadableRecord(direct) ? direct : null;
  }
  if (!record) return null;

  return new File([record.file], record.fileName, {
    type: record.mediaType,
    lastModified: normalizeModificationTime(record.lastModified, record.uploadedAt),
  });
}

export async function hasCachedWorkspaceDocumentFile(
  workspaceId: string,
  documentId: string,
): Promise<boolean> {
  return (await getCachedWorkspaceDocumentFile(workspaceId, documentId)) !== null;
}

async function writeDurableWorkspaceDocumentFiles(
  workspaceId: string,
  uploads: WorkspaceDocumentFileUpload[],
  mode: "restore" | "upload",
  replaceFileName?: string,
) {
  if (uploads.length === 0) return;
  const database = await openCacheDatabase();
  const uploadFailure = "Could not save the original documents in this browser. Keep your files and try again.";
  if (!database) throw new Error(mode === "upload" ? uploadFailure : "Durable document storage is unavailable. Recovery was not saved.");
  const records = uploads.map((upload): CachedWorkspaceDocumentFileRecord => {
    const uploadedAt = upload.uploadedAt ?? new Date().toISOString();
    return {
      key: buildCacheKey(workspaceId, upload.documentId), workspaceId,
      documentId: upload.documentId, fileName: upload.file.name,
      mediaType: mode === "upload" ? (upload.file.type.trim() || "application/pdf") : upload.file.type,
      uploadedAt,
      lastModified: normalizeModificationTime(upload.file.lastModified, uploadedAt),
      file: upload.file,
    };
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      let superseded = false;
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(superseded
        ? new Error("A newer selection replaced this document. Use the current file or select it again.")
        : new Error(transaction.error ? "Document recovery failed. Your existing returns were not changed."
          : "Document recovery was interrupted."));
      try {
        const store = transaction.objectStore(STORE_NAME);
        for (const record of records) {
          if (mode === "upload") store.add(record);
          else if (replaceFileName === undefined) store.put(record);
          else {
            const read = store.get(record.key);
            read.onsuccess = () => {
              const prior = read.result as CachedWorkspaceDocumentFileRecord | undefined;
              if (isOwnedRecord(prior, workspaceId, record.key) && prior.documentId === record.documentId && isReadableRecord(prior)
                && prior.fileName === replaceFileName) store.put(record);
              else {
                superseded = true;
                transaction.abort();
              }
            };
          }
        }
      } catch {
        transaction.abort();
      }
    });
  } catch (error) {
    if (mode === "upload") throw new Error(uploadFailure, { cause: error });
    throw error;
  } finally {
    database.close();
  }
  for (const record of records) memoryCache.delete(record.key);
}

/** Add a new batch atomically, without replacing an original another tab saved. */
export function storeNewWorkspaceDocumentFiles(workspaceId: string, uploads: WorkspaceDocumentFileUpload[]) {
  return writeDurableWorkspaceDocumentFiles(workspaceId, uploads, "upload");
}

/** Recovery must not report success after falling back to an in-memory cache. */
export function restoreWorkspaceDocumentFiles(workspaceId: string, uploads: WorkspaceDocumentFileUpload[]) {
  return writeDurableWorkspaceDocumentFiles(workspaceId, uploads, "restore");
}

/** Replace exactly one pending original after it has finished validation, including across browser tabs. */
export function restoreCurrentWorkspaceDocumentFile(workspaceId: string, upload: WorkspaceDocumentFileUpload, expectedFileName: string) {
  return writeDurableWorkspaceDocumentFiles(workspaceId, [upload], "restore", expectedFileName);
}

/** Keep a matched Copy B at its content-derived key, including on reattachment. */
export async function storePensionCopyB(workspaceId: string, digest: string, file: File) {
  try {
    await writeDurableWorkspaceDocumentFiles(workspaceId, [{ documentId: pensionCopyBDocumentId(digest), file }], "restore");
  } catch (error) {
    throw new Error("Could not save the original pension Copy B in this browser. Keep your file and try again.", { cause: error });
  }
}

function selectedCacheKeys(
  records: ReadonlyMap<string, WorkspaceDocumentFileIdentity>, workspaceId: string, documentIds?: string[],
  includePrivateFilingAttachments = false,
) {
  if (documentIds === undefined) return [...records.keys()];
  const selected = new Set<string>();
  if (includePrivateFilingAttachments) {
    for (const record of records.values()) {
      if (isPrivateFilingAttachmentId(record.documentId)) selected.add(record.key);
    }
  }
  for (const documentId of documentIds) {
    if (isCanonicalHostedDocumentId(documentId)) {
      const matches = aliasMatches(records, workspaceId, documentId);
      if (matches.length > 1) throw new Error("Could not uniquely identify stored documents. No documents were deleted.");
      const match = matches[0];
      if (match) selected.add(match.key);
    } else {
      for (const record of records.values()) if (record.documentId === documentId) selected.add(record.key);
    }
  }
  return [...selected];
}

/** Delete original documents as well as metadata, scoped by stored ownership.
 * Resolve every selected alias before the first delete, within the same IDB
 * write transaction. Ambiguous identities leave both durable and memory data intact.
 */
export async function deleteCachedWorkspaceDocumentFiles(
  workspaceId: string,
  documentIds?: string[],
  writeMetadata?: () => () => void,
  options?: { includePrivateFilingAttachments: boolean },
) {
  const records = ownedMemoryRecords(workspaceId);
  const database = await openCacheDatabase();
  let selected: string[];
  if (database) {
    try {
      selected = await new Promise<string[]>((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, "readwrite");
        const store = transaction.objectStore(STORE_NAME);
        let keys: string[] = [];
        let failure: unknown;
        let undoMetadata: (() => void) | undefined;
        transaction.oncomplete = () => resolve(keys);
        transaction.onabort = () => {
          try { undoMetadata?.(); }
          catch (cause) {
            reject(new Error("Could not restore document metadata. Reopen the return before retrying deletion.", { cause }));
            return;
          }
          reject(failure ?? new Error("Document deletion was interrupted. Please retry."));
        };
        const cursor = store.openCursor();
        cursor.onsuccess = () => {
          const item = cursor.result;
          if (item) {
            if (isOwnedRecord(item.value, workspaceId, item.primaryKey) && !records.has(item.value.key)) {
              records.set(item.value.key, item.value);
            }
            item.continue();
            return;
          }
          try {
            keys = selectedCacheKeys(records, workspaceId, documentIds, options?.includePrivateFilingAttachments);
            for (const key of keys) store.delete(key);
            // The synchronous storage write can still abort this transaction.
            undoMetadata = writeMetadata?.();
          } catch (error) {
            failure = error;
            transaction.abort();
          }
        };
      });
    } finally {
      database.close();
    }
  } else {
    if (getIndexedDbFactory()) throw new Error("Document storage could not be opened. Please retry deletion.");
    selected = selectedCacheKeys(records, workspaceId, documentIds, options?.includePrivateFilingAttachments);
    writeMetadata?.();
  }
  // A failed/ambiguous durable transaction must not partially remove memory data.
  for (const key of selected) memoryCache.delete(key);
}
