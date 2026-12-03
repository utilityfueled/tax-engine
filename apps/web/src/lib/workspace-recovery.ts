import { z } from "zod";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import { emptyDeductionData, getGuidedFlowStorageKey, parseGuidedFlowState, type GuidedFlowStorageTarget } from "./guided-interview-flow";
import { guidedSourceValuesChanged } from "./guided-source-confirmation";
import { WORKSPACE_STORAGE_KEY, hydrateWorkspaceRecord, invalidateWorkspaceStorageCache } from "./workspace-storage";
import { getLocalRecoveryStorageKey } from "./workspace-local-recovery";
import {
  deleteCachedWorkspaceDocumentFiles, getCachedWorkspaceDocumentFile, isFiledDelawareReturnDocumentId,
  MAX_PENSION_COPY_B_BYTES, pensionCopyBDocumentId, restoreWorkspaceDocumentFiles, type WorkspaceDocumentFileUpload,
} from "./workspace-document-file-cache";

const FORMAT = "tax-engine-encrypted-recovery";
const ITERATIONS = 600_000;
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 96 * 1024 * 1024;
const MAX_WORKSPACE_DOCUMENTS = 500;
const utf8 = new TextEncoder();
const identifier = z.string().min(1).max(512).refine((v) => !["__proto__", "constructor", "prototype"].includes(v));
const object = z.record(z.string(), z.unknown());
const digestSchema = z.string().regex(/^[a-f0-9]{64}$/u);
const archiveVersion = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const MAX_PRIVATE_FILES = { 1: 0, 2: 2, 3: 3 };
const documentSchema = z.object({
  id: identifier, name: z.string().min(1).max(1024), size: z.number().int().nonnegative(),
  uploadedAt: z.string(), kind: z.string(),
}).passthrough();
const workspaceSchema = z.object({
  id: identifier, documents: z.array(documentSchema).max(MAX_WORKSPACE_DOCUMENTS),
  seededReturn: object, returnSummary: object, auditTrail: z.array(object),
  structuredFacts: z.array(object), checklist: z.array(object), summary: object,
}).passthrough();
const localWorkspaceSchema = workspaceSchema.partial({ returnSummary: true, auditTrail: true, structuredFacts: true });
const payloadSchema = z.object({
  schemaVersion: archiveVersion, createdAt: z.iso.datetime(),
  workspace: workspaceSchema,
  guidedFlowRaw: z.string().max(8 * 1024 * 1024).nullable(),
  guidedMode: z.enum(["true", "false"]).nullable(),
  files: z.array(z.object({
    documentId: identifier, name: z.string().min(1).max(1024), type: z.string().max(200),
    lastModified: z.number().int().nonnegative(), size: z.number().int().nonnegative().max(MAX_BYTES),
    sha256: digestSchema, base64: z.string().max(MAX_ARCHIVE_BYTES),
  }).strict()).max(MAX_WORKSPACE_DOCUMENTS + MAX_PRIVATE_FILES[3]),
}).strict().refine(payload => payload.files.length <= MAX_WORKSPACE_DOCUMENTS + MAX_PRIVATE_FILES[payload.schemaVersion],
  { path: ["files"], message: "Recovery contains too many source files for its version." });
const envelopeSchema = z.object({
  format: z.literal(FORMAT), version: archiveVersion,
  cipher: z.literal("AES-256-GCM"), kdf: z.literal("PBKDF2-SHA256"),
  iterations: z.literal(ITERATIONS), salt: z.string().length(24), iv: z.string().length(16),
  ciphertext: z.string().min(24).max(MAX_ARCHIVE_BYTES),
}).strict();

/** Injectable storage I/O for failure tests; production uses the durable browser cache. */
export interface RecoveryDocumentStore {
  read: typeof getCachedWorkspaceDocumentFile;
  write: typeof restoreWorkspaceDocumentFiles;
  remove: typeof deleteCachedWorkspaceDocumentFiles;
}
const browserDocuments: RecoveryDocumentStore = {
  read: getCachedWorkspaceDocumentFile, write: restoreWorkspaceDocumentFiles,
  remove: deleteCachedWorkspaceDocumentFiles,
};
type RecoveryOptions = { signal?: AbortSignal; documents?: RecoveryDocumentStore };
type HostedRecoverySnapshot = {
  workspace: ReturnWorkspaceRecord;
  draftId: GuidedFlowStorageTarget;
  guidedMode: string | null;
  documentCacheWorkspaceId: string;
};

function aborted(signal?: AbortSignal) { signal?.throwIfAborted(); }
function assertPassword(password: string) {
  if (password.length < 12 || password.length > 1024) {
    throw new Error("Use a recovery password between 12 and 1024 characters. Keep it separately from the backup.");
  }
}
function encode(bytes: Uint8Array) {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(binary);
}
function decode(value: string): Uint8Array<ArrayBuffer> {
  if (value.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/u.test(value)) {
    throw new Error("Invalid recovery file encoding.");
  }
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}
async function hash(bytes: Uint8Array<ArrayBuffer>) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest, (value) => value.toString(16).padStart(2, "0")).join("");
}
async function key(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey("raw", utf8.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITERATIONS, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
function readStorage(storage: Storage) {
  const raw = storage.getItem(WORKSPACE_STORAGE_KEY);
  return raw === null ? { workspaces: {} } : z.object({ workspaces: z.record(z.string(), z.unknown()) })
    .passthrough().parse(JSON.parse(raw));
}
function backfillLegacyWorkspaceFields(saved: z.infer<typeof localWorkspaceSchema>) {
  if (saved.returnSummary !== undefined && saved.auditTrail !== undefined && saved.structuredFacts !== undefined) return saved;

  const hydrated = hydrateWorkspaceRecord(saved.id, saved);
  return workspaceSchema.parse({
    ...saved,
    returnSummary: saved.returnSummary ?? hydrated.returnSummary,
    auditTrail: saved.auditTrail ?? hydrated.auditTrail,
    structuredFacts: saved.structuredFacts ?? hydrated.structuredFacts,
  });
}
function parseGuided(raw: string | null) {
  if (raw === null) return null;
  // Preserve unknown fields and the original year, including a legacy missing year.
  return z.object({ phase: z.enum(["segmentation", "interview", "complete"]),
    segmentation: z.object({ filingStatus: z.enum(["single", "mfj", "mfs", "hoh", "qss"]).nullable(),
      incomeTypes: z.array(z.string()), lifeEvents: z.array(z.string()), stateCode: z.string().nullable(),
    }).passthrough(), sectionData: object, completedSections: z.array(z.string()),
    currentSectionIndex: z.number().int().nonnegative(), taxYear: z.number().int().nullable().optional(),
  }).passthrough().parse(JSON.parse(raw));
}
function pensionCopies(guided: ReturnType<typeof parseGuided>) {
  const draft = object.safeParse(guided?.federalOrdinaryPaperDraft).data;
  const seniorRetiree = object.safeParse(draft?.seniorRetiree).data;
  const copies = new Map<string, string>();
  for (const source of [draft?.pension, seniorRetiree?.pension]) {
    const pension = object.safeParse(source).data;
    if (pension?.copyBDelivery !== "local-copy-b") continue;
    const digest = digestSchema.safeParse(pension.copyBSha256).data;
    if (!digest) throw new Error("The original pension Copy B is missing a verified file. Attach it before making or restoring a complete backup.");
    copies.set(pensionCopyBDocumentId(digest), digest);
  }
  return copies;
}
async function delawareCopy(raw: string | null, targetTaxYear: unknown) {
  if (targetTaxYear !== 2025 || !raw) return undefined;
  const state = parseGuidedFlowState(raw);
  if (state?.taxYear !== 2025 || state.segmentation.stateCode !== "PA") return undefined;
  const { filedDelawareRecoveryAttachment, MAX_FILED_DELAWARE_RETURN_BYTES } = await import("./saved-pennsylvania-delaware-return");
  const proof = await filedDelawareRecoveryAttachment(state);
  return proof && { ...proof, maxBytes: MAX_FILED_DELAWARE_RETURN_BYTES };
}

function guidedModeKey(id: string) { return `tax-engine:guided-mode:${id}`; }

export async function exportWorkspaceRecovery(
  storage: Storage, workspaceId: string, password: string,
  options: RecoveryOptions & { hostedSnapshot?: HostedRecoverySnapshot } = {},
): Promise<Blob> {
  assertPassword(password);
  aborted(options.signal);
  const hosted = options.hostedSnapshot;
  const saved = hosted
    ? workspaceSchema.parse(hosted.workspace)
    : localWorkspaceSchema.parse(readStorage(storage).workspaces[workspaceId]);
  if (saved.id !== workspaceId) throw new Error("The stored return identity does not match.");
  const workspace = backfillLegacyWorkspaceFields(saved);
  const guidedFlowRaw = storage.getItem(getGuidedFlowStorageKey(hosted ? hosted.draftId : workspaceId));
  const guided = parseGuided(guidedFlowRaw);
  if (hosted && [...hosted.workspace.seededReturn.interviewQuestions, ...hosted.workspace.seededReturn.facts]
    .some(item => item.status === "answered" && !item.answerText?.trim())) {
    throw new Error("The private interview answers are missing on this browser. Use the device where you entered them to make a complete backup.");
  }
  if (!hosted && guidedFlowRaw === null && storage.getItem("tax-engine.guided-flow-state.v1") !== null) {
    throw new Error("Legacy guided answers are not linked to this return. Resolve them before creating a complete backup.");
  }
  const hasGuidedOutput = workspace.guidedCompletion != null || workspace.documents.some(document => document.id.startsWith("guided:"));
  // Starting an interview populates the default deductions before any answers are saved.
  const hasGuidedAnswers = Object.entries(guided?.sectionData ?? {}).some(([section, data]) =>
    section !== "deductions" || guidedSourceValuesChanged(emptyDeductionData, data));
  if (hasGuidedOutput && !hasGuidedAnswers) {
    throw new Error("The private guided answers are missing on this browser. Use the device where you entered them or save the restarted interview before making a complete backup.");
  }
  const guidedMode = z.enum(["true", "false"]).nullable().parse(hosted ? hosted.guidedMode : storage.getItem(guidedModeKey(workspaceId)));
  const documents = options.documents ?? browserDocuments;
  const files: z.infer<typeof payloadSchema>["files"] = [];
  const seen = new Set<string>();
  const privateCopies = pensionCopies(guided);
  const delaware = await delawareCopy(guidedFlowRaw, workspace.returnSummary?.targetTaxYear);
  const cacheWorkspaceId = hosted?.documentCacheWorkspaceId ?? workspaceId;
  const retainedDelaware = delaware ? await documents.read(cacheWorkspaceId, delaware.documentId) : null;
  // The authenticated version declares whether this backup promises the Delaware original.
  const version = retainedDelaware ? 3 : privateCopies.size > 0 ? 2 : 1;
  let total = 0;
  async function addFile(documentId: string, name: string, size?: number, copyDigest?: string) {
    const verifyDelaware = delaware?.documentId === documentId ? delaware : undefined;
    const file = verifyDelaware ? retainedDelaware : await documents.read(cacheWorkspaceId, documentId);
    aborted(options.signal);
    if (verifyDelaware && !file?.size) {
      throw new Error("The original filed Delaware PIT-NON is missing. Attach your filed Delaware return before making a complete backup.");
    }
    if (!file) {
      if (copyDigest) throw new Error("The original pension Copy B is missing. Reattach it before making a complete backup.");
      throw new Error(`Original file is missing: ${name}. Reattach it before making a complete backup.`);
    }
    if (size !== undefined && file.size !== size) throw new Error(`Original file size does not match: ${name}.`);
    if (copyDigest && (!file.size || file.size > MAX_PENSION_COPY_B_BYTES)) throw new Error("The original pension Copy B exceeds the allowed file size or is empty.");
    if (verifyDelaware && file.size > verifyDelaware.maxBytes) throw new Error("The filed Delaware return exceeds the allowed file size.");
    total += file.size;
    if (total > MAX_BYTES) throw new Error("This return exceeds the 64 MiB recovery limit.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sha256 = await hash(bytes);
    if (copyDigest && sha256 !== copyDigest) throw new Error("The original pension Copy B does not match the saved source. Reattach it before making a complete backup.");
    await verifyDelaware?.verify(bytes, sha256, file.name, file.type);
    files.push({ documentId, name: file.name, type: file.type, lastModified: file.lastModified,
      size: file.size, sha256, base64: encode(bytes) });
  }
  for (const document of workspace.documents) {
    if (seen.has(document.id) || privateCopies.has(document.id) || isFiledDelawareReturnDocumentId(document.id)) throw new Error("Duplicate document identity prevents a complete backup.");
    seen.add(document.id);
    // Guided records describe answers. They are not uploaded original files.
    if (document.id.startsWith("guided:")) continue;
    await addFile(document.id, document.name, document.size);
  }
  for (const [documentId, copyDigest] of privateCopies) await addFile(documentId, "pension Copy B", undefined, copyDigest);
  if (delaware && retainedDelaware) await addFile(delaware.documentId, "filed Delaware PIT-NON");
  const payload = payloadSchema.parse({ schemaVersion: version, createdAt: new Date().toISOString(),
    workspace, guidedFlowRaw, guidedMode, files });
  const plaintext = utf8.encode(JSON.stringify(payload));
  if (plaintext.byteLength > MAX_BYTES) throw new Error("This return exceeds the 64 MiB recovery limit.");
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cryptoKey = await key(password, salt);
  aborted(options.signal);
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv,
    additionalData: utf8.encode(`${FORMAT}:${version}`) }, cryptoKey, plaintext);
  aborted(options.signal);
  return new Blob([JSON.stringify({ format: FORMAT, version, cipher: "AES-256-GCM",
    kdf: "PBKDF2-SHA256", iterations: ITERATIONS, salt: encode(salt), iv: encode(iv),
    ciphertext: encode(new Uint8Array(ciphertext)) })], { type: "application/json" });
}

/** Import as a fresh local return. No server call, provider, or overwrite path. */
export async function importWorkspaceRecovery(
  storage: Storage, archive: Blob, password: string, options: RecoveryOptions = {},
): Promise<{ workspaceId: string; documentCount: number }> {
  assertPassword(password);
  aborted(options.signal);
  if (archive.size > MAX_ARCHIVE_BYTES) throw new Error("Recovery file exceeds the 96 MiB import limit.");
  const envelope = envelopeSchema.parse(JSON.parse(await archive.text()));
  const salt = decode(envelope.salt), iv = decode(envelope.iv);
  if (salt.length !== 16 || iv.length !== 12) throw new Error("Invalid recovery encryption parameters.");
  const cryptoKey = await key(password, salt);
  aborted(options.signal);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv,
      additionalData: utf8.encode(`${FORMAT}:${envelope.version}`) }, cryptoKey, decode(envelope.ciphertext));
  } catch {
    throw new Error("The backup password is incorrect or the recovery file has been damaged.");
  }
  if (plaintext.byteLength > MAX_BYTES) throw new Error("Recovery contents exceed the 64 MiB limit.");
  const payload = payloadSchema.parse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(plaintext)));
  if (payload.schemaVersion !== envelope.version) throw new Error("Recovery file versions do not match.");
  const guided = parseGuided(payload.guidedFlowRaw);
  const privateCopies = envelope.version === 1 ? new Map<string, string>() : pensionCopies(guided);
  // Earlier v2 pension backups can legitimately carry an unfulfilled Delaware draft.
  // A v2 archive without a pension original must identify and contain the exact Delaware original.
  const expectsDelaware = envelope.version === 3 || (envelope.version === 2
    && (privateCopies.size === 0 || payload.files.some(file => isFiledDelawareReturnDocumentId(file.documentId))));
  let delaware = expectsDelaware
    ? await delawareCopy(payload.guidedFlowRaw, payload.workspace.returnSummary.targetTaxYear) : undefined;
  if (expectsDelaware && !delaware) throw new Error("Recovery does not identify a verified private original.");
  const expected = new Map(payload.workspace.documents.filter((document) => !document.id.startsWith("guided:"))
    .map((document) => [document.id, document]));
  if (new Set(payload.workspace.documents.map((document) => document.id)).size !== payload.workspace.documents.length ||
      payload.workspace.documents.some(document => privateCopies.has(document.id) || isFiledDelawareReturnDocumentId(document.id))) {
    throw new Error("Recovery contains duplicate document identities.");
  }
  const uploads: WorkspaceDocumentFileUpload[] = [];
  for (const saved of payload.files) {
    const document = expected.get(saved.documentId);
    const copyDigest = privateCopies.get(saved.documentId);
    const verifyDelaware = delaware?.documentId === saved.documentId ? delaware : undefined;
    if (!document && !copyDigest && !verifyDelaware) throw new Error("Recovery has unexpected or duplicate source files.");
    if (copyDigest && (!saved.size || saved.size > MAX_PENSION_COPY_B_BYTES)) throw new Error("Recovery contains an invalid pension Copy B file size.");
    if (verifyDelaware && (!saved.size || saved.size > verifyDelaware.maxBytes)) {
      throw new Error("Recovery contains an empty or oversized filed Delaware return.");
    }
    const bytes = decode(saved.base64);
    if (bytes.byteLength !== saved.size || (document && document.size !== saved.size) ||
        (copyDigest && copyDigest !== saved.sha256) || await hash(bytes) !== saved.sha256) {
      throw new Error("Recovery source-file integrity check failed.");
    }
    if (verifyDelaware) {
      await verifyDelaware.verify(bytes, saved.sha256, saved.name, saved.type);
      delaware = undefined;
    }
    uploads.push({ documentId: saved.documentId, uploadedAt: document?.uploadedAt ?? payload.createdAt,
      file: new File([bytes], saved.name, { type: saved.type, lastModified: saved.lastModified }) });
    expected.delete(saved.documentId);
    privateCopies.delete(saved.documentId);
    aborted(options.signal);
  }
  if (expected.size > 0 || privateCopies.size > 0 || delaware) throw new Error("Recovery is missing original source files.");
  const documents = options.documents ?? browserDocuments;
  const workspaceId = crypto.randomUUID();
  const flowKey = getGuidedFlowStorageKey(workspaceId), modeKey = guidedModeKey(workspaceId);
  const recoveryKey = getLocalRecoveryStorageKey(workspaceId);
  if (Object.hasOwn(readStorage(storage).workspaces, workspaceId) || storage.getItem(flowKey) !== null || storage.getItem(modeKey) !== null || storage.getItem(recoveryKey) !== null) {
    throw new Error("Recovery identity already exists. Retry to create a new return.");
  }
  let filesWritten = false;
  let flowWritten = false, modeWritten = false, recoveryWritten = false;
  try {
    aborted(options.signal);
    await documents.write(workspaceId, uploads);
    filesWritten = true;
    aborted(options.signal);
    // Read after asynchronous file work so another saved return is not replaced.
    const data = readStorage(storage);
    if (Object.hasOwn(data.workspaces, workspaceId) || storage.getItem(flowKey) !== null || storage.getItem(modeKey) !== null || storage.getItem(recoveryKey) !== null) {
      throw new Error("Recovery identity already exists. Retry to create a new return.");
    }
    if (payload.guidedFlowRaw !== null) { storage.setItem(flowKey, payload.guidedFlowRaw); flowWritten = true; }
    if (payload.guidedMode !== null) { storage.setItem(modeKey, payload.guidedMode); modeWritten = true; }
    storage.setItem(recoveryKey, "local-only"); recoveryWritten = true;
    // Derived previews are untrusted/stale after recovery; facts and year remain intact.
    const workspace = { ...payload.workspace, id: workspaceId, storageMode: "local-browser",
      enginePreview: null, documents: payload.workspace.documents.map((document) => ({ ...document, blobStorageKey: null })) };
    storage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ ...data,
      workspaces: { ...data.workspaces, [workspaceId]: workspace } }));
    invalidateWorkspaceStorageCache(storage);
  } catch (error) {
    // Attempt every cleanup even if one storage API has become unavailable.
    for (const key of [flowWritten ? flowKey : null, modeWritten ? modeKey : null, recoveryWritten ? recoveryKey : null]) {
      if (key) { try { storage.removeItem(key); } catch { /* Preserve the original failure and continue cleanup. */ } }
    }
    if (filesWritten) await documents.remove(workspaceId);
    throw error;
  }
  return { workspaceId, documentCount: uploads.length };
}
