import {
  defaultChecklist,
  latestEngineTargetYear,
  officialSampleDocumentFixtures,
  seededFactDefinitions,
  supportMatrix,
  type InterviewQuestionRecord,
  type ReturnWorkspaceRecord,
  type SeededFactId,
  type SeededReturnFactRecord,
  type SeededReturnSummary,
  type SupportedDocumentKind,
  type WorkspaceAuditEventKind,
  type WorkspaceAuditEventRecord,
  type WorkspaceChecklistItem,
  type WorkspaceDocumentDetectedFactRecord,
  type WorkspaceDocumentRecord,
  type WorkspaceDocumentKind,
  type WorkspaceStructuredFactMachineValue,
  type WorkspaceGuidedCompletion,
  type WorkspaceReturnSummary
} from "@tax-engine/contracts";
import {
  buildWorkspaceEnginePreview,
  buildWorkspaceReturnSummary,
  buildWorkspaceStructuredFacts
} from "@tax-engine/engine";
import {
  clearGuidedFlowState,
  getGuidedFlowStorageKey,
  LEGACY_GUIDED_FLOW_STORAGE_KEY,
  loadGuidedFlowState,
  summarizeFlowCompletion,
  type GuidedFlowState
} from "./guided-interview-flow";
import { toHostedDocumentId } from "./hosted-document-identity";
import { HostedWorkspaceWriteRejectedError } from "./hosted-workspace-revision";
import { reconcileWorkspaceGuidedState, type LocalWorkspaceDraftRead } from "./workspace-guided-state";
import { getLocalRecoveryStorageKey } from "./workspace-local-recovery";
import { deleteCachedWorkspaceDocumentFiles, storeNewWorkspaceDocumentFiles } from "./workspace-document-file-cache";
import { isGuidedSyntheticDocument } from "./workspace-status-copy";

// The preview helper is cached so refresh calls can avoid repeating the
// dynamic import work when a caller explicitly asks for a recomputed preview.
let cachedBuildPreview: typeof import("@tax-engine/engine/src/workspace-engine-preview").buildWorkspaceEnginePreview | null = null;
async function lazyBuildWorkspaceEnginePreview(
  ...args: Parameters<typeof import("@tax-engine/engine/src/workspace-engine-preview").buildWorkspaceEnginePreview>
) {
  if (!cachedBuildPreview) {
    const mod = await import("@tax-engine/engine/src/workspace-engine-preview");
    cachedBuildPreview = mod.buildWorkspaceEnginePreview;
  }

  return cachedBuildPreview(...args);
}

interface StorageShape {
  workspaces: Record<string, ReturnWorkspaceRecord>;
}

interface FixtureMatch {
  id: string;
  label: string;
  kind: SupportedDocumentKind;
  aliases: string[];
  taxYearHint: number | null;
}

interface UploadableFile {
  name: string;
  size: number;
  verifiedSampleId?: "irs-w2-2025";
  detectedDocument?: {
    taxYear?: number | null;
    kind: WorkspaceDocumentRecord["kind"];
    coverage: WorkspaceDocumentRecord["coverage"];
    label: string;
    notes: string;
    seededFactIds: SeededFactId[];
    detectedFacts?: WorkspaceDocumentRecord["detectedFacts"];
  } | null;
}

interface FutureYearSampleUpload {
  fileName: string;
  fixture: FixtureMatch;
}

interface StoredInterviewQuestionLike {
  id?: unknown;
  factId?: unknown;
  prompt?: unknown;
  status?: unknown;
  answeredAt?: unknown;
  answerText?: unknown;
  sourceDocumentIds?: unknown;
}

interface StoredSeededReturnFactLike {
  id?: unknown;
  label?: unknown;
  status?: unknown;
  answeredAt?: unknown;
  answerText?: unknown;
  sourceDocumentIds?: unknown;
}

interface StoredAuditTrailEventLike {
  id?: unknown;
  occurredAt?: unknown;
  kind?: unknown;
  message?: unknown;
  documentIds?: unknown;
  questionId?: unknown;
  answerText?: unknown;
}

interface StoredGuidedCompletionLike {
  completedSectionCount?: unknown;
  totalSectionCount?: unknown;
  skippedSectionCount?: unknown;
  needsReviewSectionCount?: unknown;
}

export const WORKSPACE_STORAGE_KEY = "tax-engine.return-workspaces.v1";
const STORAGE_KEY = WORKSPACE_STORAGE_KEY;

/** Invalidate derived records after a recovery import or another storage writer. */
export function invalidateWorkspaceStorageCache(storage: Storage) {
  storageCache.delete(storage);
}

// A different tab can change the underlying data without changing this tab's
// Storage object. Cache hydrated workspaces only while the stored string agrees.
const storageCache = new WeakMap<Storage, { raw: string | null; data: StorageShape }>();

export const seededFactLabels: Record<SeededFactId, string> = {
  ...Object.fromEntries(
    seededFactDefinitions.map((definition) => [definition.id, definition.label])
  ) as Record<SeededFactId, string>
};

const seededFactOrder = seededFactDefinitions.map((definition) => definition.id);

const interviewPromptByFact: Record<SeededFactId, string> = {
  ...Object.fromEntries(
    seededFactDefinitions.map((definition) => [definition.id, definition.prompt])
  ) as Record<SeededFactId, string>
};

const officialFixtureCatalog: FixtureMatch[] = officialSampleDocumentFixtures.map((fixture) => ({
  id: fixture.id,
  label: fixture.title,
  kind: fixture.kind,
  aliases: fixture.aliases,
  taxYearHint: fixture.taxYearHint
}));

const supportByKind = new Map(supportMatrix.map((entry) => [entry.kind, entry]));
const supportedDocumentKinds = new Set<WorkspaceDocumentKind>([
  ...supportMatrix.map((entry) => entry.kind),
  "1099-lps",
  "unknown"
]);
const workspaceCoverageStatuses = new Set<WorkspaceDocumentRecord["coverage"]>([
  "supported",
  "reviewed",
  "partially-supported",
  "needs-review",
  "planned",
  "unsupported"
]);
const supportedFixtureIds = new Set(["irs-1099-nec-2025"]);

const workspaceAuditEventKinds: WorkspaceAuditEventKind[] = [
  "workspace-created",
  "documents-ingested",
  "document-removed",
  "document-year-confirmed",
  "workspace-cleared",
  "interview-answered",
  "interview-reopened"
];

function isPendingReviewCoverage(coverage: WorkspaceDocumentRecord["coverage"]) {
  return coverage === "partially-supported"
    || coverage === "planned"
    || coverage === "needs-review"
    || coverage === "unsupported";
}

function normalizeFixtureValue(value: string) {
  return value.toLowerCase().replace(/\.[^.]+$/, "").replace(/[^a-z0-9]+/g, " ").trim();
}

function tokensContainAlias(nameTokens: string[], alias: string) {
  const aliasTokens = normalizeFixtureValue(alias).split(" ").filter(Boolean);

  if (aliasTokens.length === 0 || aliasTokens.length > nameTokens.length) {
    return false;
  }

  for (let start = 0; start <= nameTokens.length - aliasTokens.length; start += 1) {
    let matches = true;

    for (let index = 0; index < aliasTokens.length; index += 1) {
      if (nameTokens[start + index] !== aliasTokens[index]) {
        matches = false;
        break;
      }
    }

    if (matches) {
      return true;
    }
  }

  return false;
}

function parseStorage(raw: string | null): StorageShape & Record<string, unknown> {
  if (!raw) return { workspaces: {} };

  try {
    const parsed = JSON.parse(raw) as (StorageShape & Record<string, unknown>) | null;
    if (parsed?.workspaces && typeof parsed.workspaces === "object" && !Array.isArray(parsed.workspaces)) {
      return parsed;
    }
  } catch { /* Treat an unreadable record as empty, as before. */ }

  return { workspaces: {} };
}

function loadStorage(storage: Storage): StorageShape {
  const raw = storage.getItem(STORAGE_KEY);
  const cached = storageCache.get(storage);
  if (cached && cached.raw === raw) return cached.data;

  let data: StorageShape;
  try {
    const workspaces = Object.fromEntries(
      Object.entries(parseStorage(raw).workspaces).map(([workspaceId, workspace]) => [
        workspaceId,
        hydrateWorkspaceRecord(workspaceId, workspace)
      ])
    );
    data = { workspaces };
  } catch {
    data = { workspaces: {} };
  }
  storageCache.set(storage, { raw, data });
  return data;
}

function saveWorkspaceRecord(storage: Storage, workspaceId: string, workspace: ReturnWorkspaceRecord | null) {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    const cached = storageCache.get(storage);
    // Save only this return. Other entries may contain fields that hydration
    // doesn't recognize, or changes made while this return was being built.
    const stored = parseStorage(raw);
    if (workspace === null) delete stored.workspaces[workspaceId];
    else stored.workspaces = { ...stored.workspaces, [workspaceId]: workspace };
    const nextRaw = JSON.stringify(stored);
    storage.setItem(STORAGE_KEY, nextRaw);
    if (cached && cached.raw === raw) {
      if (workspace === null) delete cached.data.workspaces[workspaceId];
      else cached.data.workspaces = { ...cached.data.workspaces, [workspaceId]: workspace };
      storageCache.set(storage, { raw: nextRaw, data: cached.data });
    } else {
      storageCache.delete(storage);
    }
  } catch (error) {
    storageCache.delete(storage);
    throw error;
  }
}

function writeLocalRemoval(
  storage: Storage, workspaceId: string, next: ReturnWorkspaceRecord | null, scopedKeys: string[] = [],
) {
  const prior = parseStorage(storage.getItem(STORAGE_KEY)).workspaces[workspaceId];
  const savedKeys = scopedKeys.map(key => ({ key, value: storage.getItem(key) }));
  const clearedKeys: typeof savedKeys = [];
  const changed = next !== null || prior !== undefined;
  const undo = () => {
    const stored = parseStorage(storage.getItem(STORAGE_KEY));
    const attempted = next ?? undefined;
    // A later edit or deletion of this return owns the new state. Preserve
    // other returns by changing only this entry in the latest saved object.
    if (JSON.stringify(stored.workspaces[workspaceId]) !== JSON.stringify(attempted)) return;
    if (changed) {
      if (prior === undefined) delete stored.workspaces[workspaceId];
      else stored.workspaces[workspaceId] = prior;
      try { storage.setItem(STORAGE_KEY, JSON.stringify(stored)); }
      finally { invalidateWorkspaceStorageCache(storage); }
    }
    for (const { key, value } of clearedKeys) {
      if (value !== null && storage.getItem(key) === null) storage.setItem(key, value);
    }
  };
  if (changed) saveWorkspaceRecord(storage, workspaceId, next);
  try {
    for (const saved of savedKeys) {
      storage.removeItem(saved.key);
      clearedKeys.push(saved);
    }
  } catch (error) {
    undo();
    throw error;
  }
  return undo;
}

function createChecklist(
  totalDocuments: number,
  pendingReviewDocuments: number,
  interviewQuestionsRemaining: number
) {
  return defaultChecklist.map((item) => {
    if (item.id === "documents") {
      return { ...item, status: totalDocuments > 0 ? "ready" : "needs-input" } as const;
    }

    if (item.id === "coverage") {
      return {
        ...item,
        status: totalDocuments === 0 ? "needs-input" : pendingReviewDocuments === 0 ? "ready" : "blocked"
      } as const;
    }

    if (item.id === "interview") {
      return {
        ...item,
        status: totalDocuments === 0
          ? "blocked"
          : interviewQuestionsRemaining > 0
            ? "needs-input"
            : pendingReviewDocuments > 0
              ? "blocked"
              : "ready"
      } as const;
    }

    if (item.id === "review") {
      return {
        ...item,
        status: totalDocuments > 0
          && pendingReviewDocuments === 0
          && interviewQuestionsRemaining === 0
          ? "ready"
          : "blocked"
      } as const;
    }

    return item;
  });
}

function normalizeGuidedCompletion(value: unknown): WorkspaceGuidedCompletion | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const guidedCompletion = value as StoredGuidedCompletionLike;
  const completedSectionCount = guidedCompletion.completedSectionCount;
  const totalSectionCount = guidedCompletion.totalSectionCount;
  const skippedSectionCount = guidedCompletion.skippedSectionCount;
  const needsReviewSectionCount = guidedCompletion.needsReviewSectionCount;

  if (
    typeof completedSectionCount !== "number"
    || typeof totalSectionCount !== "number"
    || typeof skippedSectionCount !== "number"
    || typeof needsReviewSectionCount !== "number"
    || !Number.isInteger(completedSectionCount)
    || !Number.isInteger(totalSectionCount)
    || !Number.isInteger(skippedSectionCount)
    || !Number.isInteger(needsReviewSectionCount)
    || completedSectionCount < 0
    || totalSectionCount < 0
    || skippedSectionCount < 0
    || needsReviewSectionCount < 0
  ) {
    return null;
  }

  const pendingSectionCount = skippedSectionCount + needsReviewSectionCount;

  if (pendingSectionCount === 0) {
    return null;
  }

  return {
    completedSectionCount,
    totalSectionCount,
    skippedSectionCount,
    needsReviewSectionCount
  };
}

function normalizeDetectedFacts(value: unknown): WorkspaceDocumentDetectedFactRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    if (!item || typeof item !== "object") {
      return [];
    }

    const fact = item as WorkspaceDocumentDetectedFactRecord;

    if (
      typeof fact.idSuffix !== "string"
      || !seededFactOrder.includes(fact.factId)
      || typeof fact.label !== "string"
      || typeof fact.value !== "string"
      || (fact.confidence !== "low" && fact.confidence !== "high")
    ) {
      return [];
    }

    return [{
      idSuffix: fact.idSuffix,
      factId: fact.factId,
      label: fact.label,
      value: fact.value,
      confidence: fact.confidence,
      ...(fact.machineValue ? { machineValue: fact.machineValue } : {})
    }];
  });
}

function buildGuidedCompletion(flowState: GuidedFlowState | null | undefined): WorkspaceGuidedCompletion | null {
  if (!flowState || flowState.phase !== "complete") {
    return null;
  }

  const completion = summarizeFlowCompletion(flowState);
  const pendingSectionCount = completion.skippedSections + completion.needsReviewSections;

  if (pendingSectionCount === 0) {
    return null;
  }

  return {
    completedSectionCount: completion.completedSections,
    totalSectionCount: completion.totalSections,
    skippedSectionCount: completion.skippedSections,
    needsReviewSectionCount: completion.needsReviewSections
  };
}

function buildGuidedCompletionBlocker(
  guidedCompletion: WorkspaceGuidedCompletion,
  documents: WorkspaceDocumentRecord[]
) {
  const pendingSectionCount = guidedCompletion.skippedSectionCount + guidedCompletion.needsReviewSectionCount;

  if (pendingSectionCount === 0) {
    return null;
  }

  return {
    id: "needs-answer:guided-follow-up",
    message: pendingSectionCount === 1
      ? "1 guided section was skipped or still needs review before this return is ready."
      : `${pendingSectionCount} guided sections were skipped or still need review before this return is ready.`,
    relatedFactIds: [],
    sourceDocumentIds: documents
      .filter((document) => document.id.startsWith("guided:"))
      .map((document) => document.id)
  } satisfies WorkspaceReturnSummary["blockers"][number];
}

function applyGuidedCompletionStatus(
  documents: WorkspaceDocumentRecord[],
  summary: ReturnWorkspaceRecord["summary"],
  checklist: WorkspaceChecklistItem[],
  returnSummary: WorkspaceReturnSummary,
  guidedCompletion: WorkspaceGuidedCompletion | null
) {
  const guidedCompletionBlocker = guidedCompletion
    ? buildGuidedCompletionBlocker(guidedCompletion, documents)
    : null;

  if (!guidedCompletionBlocker || !guidedCompletion) {
    return {
      summary,
      checklist,
      returnSummary
    };
  }

  const pendingSectionCount = guidedCompletion.skippedSectionCount + guidedCompletion.needsReviewSectionCount;
  const blockers = [
    ...returnSummary.blockers.filter((blocker) => blocker.id !== guidedCompletionBlocker.id),
    guidedCompletionBlocker
  ];

  return {
    summary: {
      ...summary,
      interviewQuestionsRemaining: Math.max(summary.interviewQuestionsRemaining, pendingSectionCount)
    },
    checklist: checklist.map((item) => {
      if (item.id === "interview") {
        return {
          ...item,
          status: "needs-input" as const
        };
      }

      if (item.id === "review") {
        return {
          ...item,
          status: "blocked" as const
        };
      }

      return item;
    }),
    returnSummary: {
      ...returnSummary,
      status: returnSummary.status === "ready-to-recompute" ? "awaiting-interview" : returnSummary.status,
      blockers
    }
  };
}

function computeSummary(documents: WorkspaceDocumentRecord[], seededReturn: SeededReturnSummary) {
  const totalDocuments = documents.length;
  const officialFixtureMatches = documents.filter((document) => document.matchedFixtureId).length;
  const supportedDocuments = documents.filter((document) => document.coverage === "supported").length;
  const pendingReviewDocuments = documents.filter((document) => isPendingReviewCoverage(document.coverage)).length;
  const interviewQuestionsRemaining = seededReturn.interviewQueue.length;

  return {
    totalDocuments,
    officialFixtureMatches,
    supportedDocuments,
    pendingReviewDocuments,
    interviewQuestionsRemaining
  };
}

function extractTaxYearHints(document: WorkspaceDocumentRecord) {
  if (document.taxYear !== undefined) {
    return Number.isInteger(document.taxYear) && document.taxYear !== null
      && document.taxYear >= 1900 && document.taxYear <= 2100 ? [document.taxYear] : [];
  }
  const matchedFixture = document.matchedFixtureId
    ? officialFixtureCatalog.find((fixture) => fixture.id === document.matchedFixtureId) ?? null
    : null;

  if (matchedFixture?.taxYearHint !== null && matchedFixture?.taxYearHint !== undefined) {
    return [matchedFixture.taxYearHint];
  }

  // A legacy filename is not evidence of the form's tax year. Keep it unknown
  // until source text or the taxpayer establishes it explicitly.
  return [];
}

function normalizeDocumentIdentityValue(value: string | null | undefined) {
  return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function buildDocumentDeduplicationKey(document: WorkspaceDocumentRecord) {
  if (document.matchedFixtureId) {
    return `fixture:${document.id}`;
  }

  return [
    "upload",
    document.kind,
    normalizeDocumentIdentityValue(document.name),
    String(document.size),
  ].join(":");
}

function scoreDocumentQuality(document: WorkspaceDocumentRecord) {
  const coverageScore = document.coverage === "supported"
    ? 100
    : document.coverage === "reviewed"
      ? 60
    : document.coverage === "partially-supported"
      ? 75
      : document.coverage === "needs-review"
        ? 50
        : document.coverage === "planned"
          ? 25
          : 0;
  const detectedFactsScore = (document.detectedFacts ?? []).reduce((score, fact) => {
    const machineValueScore = fact.machineValue && typeof fact.machineValue === "object"
      ? Object.keys(fact.machineValue).length
      : 0;

    return score + 10 + machineValueScore;
  }, 0);

  return coverageScore + detectedFactsScore;
}

function preferDocument(candidate: WorkspaceDocumentRecord, current: WorkspaceDocumentRecord) {
  const candidateScore = scoreDocumentQuality(candidate);
  const currentScore = scoreDocumentQuality(current);

  if (candidateScore !== currentScore) {
    return candidateScore > currentScore ? candidate : current;
  }

  return candidate.uploadedAt >= current.uploadedAt ? candidate : current;
}

function deduplicateDocuments(documents: WorkspaceDocumentRecord[]) {
  const documentsByKey = new Map<string, WorkspaceDocumentRecord>();
  const keyOrder: string[] = [];

  for (const document of documents) {
    const key = buildDocumentDeduplicationKey(document);
    const existing = documentsByKey.get(key);

    if (!existing) {
      keyOrder.push(key);
      documentsByKey.set(key, document);
      continue;
    }

    documentsByKey.set(key, preferDocument(document, existing));
  }

  return keyOrder
    .map((key) => documentsByKey.get(key))
    .filter((document): document is WorkspaceDocumentRecord => Boolean(document));
}

function summarizeSeededReturn(
  documents: WorkspaceDocumentRecord[],
  previousQuestions: InterviewQuestionRecord[] = []
): SeededReturnSummary {
  if (documents.length === 0) {
    return {
      status: "empty",
      taxYearHints: [],
      facts: [],
      interviewQuestions: [],
      interviewQueue: [],
      nextQuestionId: null,
      reviewNotes: []
    };
  }

  const factSourceMap = new Map<SeededFactId, Set<string>>();
  const previousQuestionsById = new Map(
    previousQuestions.map((question) => [question.id, question])
  );
  const taxYearHints = new Set<number>();
  const reviewNotes = new Set<string>();

  for (const document of documents) {
    for (const factId of document.seededFactIds) {
      const sources = factSourceMap.get(factId) ?? new Set<string>();
      sources.add(document.id);
      factSourceMap.set(factId, sources);
    }

    for (const taxYear of extractTaxYearHints(document)) {
      taxYearHints.add(taxYear);
    }

    if (isPendingReviewCoverage(document.coverage)) {
      reviewNotes.add(`${document.label} still needs manual review before facts can be trusted.`);
    }

    if (document.kind === "unknown" && isPendingReviewCoverage(document.coverage)) {
      reviewNotes.add("Unknown uploads stay metadata-only until a parser or manual mapping is added.");
    }
  }

  const facts = Array.from(factSourceMap.entries())
    .map(([id, sourceDocumentIds]) => {
      const previousQuestion = previousQuestionsById.get(id);

      return {
        id,
        label: seededFactLabels[id],
        status: previousQuestion?.status === "answered" ? "answered" : "pending",
        answeredAt: previousQuestion?.status === "answered"
          ? previousQuestion.answeredAt ?? null
          : null,
        answerText: previousQuestion?.status === "answered"
          ? previousQuestion.answerText ?? null
          : null,
        sourceDocumentIds: Array.from(sourceDocumentIds).sort()
      } satisfies SeededReturnFactRecord;
    })
    .sort((left, right) => seededFactOrder.indexOf(left.id) - seededFactOrder.indexOf(right.id));

  const interviewQuestions = createInterviewQuestions(facts);
  const interviewQueue = interviewQuestions
    .filter((question) => question.status === "pending")
    .map((question) => question.prompt);

  return {
    status: reviewNotes.size > 0 ? "needs-review" : "ready-for-interview",
    taxYearHints: Array.from(taxYearHints).sort((left, right) => right - left),
    facts,
    interviewQuestions,
    interviewQueue,
    nextQuestionId: interviewQuestions.find((question) => question.status === "pending")?.id ?? null,
    reviewNotes: Array.from(reviewNotes)
  };
}

export function createWorkspaceRecord(
  id: string,
  {
    now = new Date().toISOString(),
    storageMode = "local-browser",
    createdMessage = "Return created."
  }: {
    now?: string;
    storageMode?: ReturnWorkspaceRecord["storageMode"];
    createdMessage?: string;
  } = {}
): ReturnWorkspaceRecord {
  const seededReturn = summarizeSeededReturn([]);
  const structuredFacts = buildWorkspaceStructuredFacts([], seededReturn);
  const returnSummary = buildWorkspaceReturnSummary([], seededReturn);
  // Empty workspace always yields a null engine preview — skip the heavy import.
  const enginePreview = null;
  const summary = computeSummary([], seededReturn);
  const auditTrail = appendAuditTrailEvent([], {
    occurredAt: now,
    kind: "workspace-created",
    message: createdMessage,
    documentIds: [],
    questionId: null,
    answerText: null
  });

  return {
    id,
    createdAt: now,
    updatedAt: now,
    storageMode,
    documents: [],
    summary,
    seededReturn,
    structuredFacts,
    returnSummary,
    enginePreview,
    guidedCompletion: null,
    checklist: createChecklist(
      summary.totalDocuments,
      summary.pendingReviewDocuments,
      summary.interviewQuestionsRemaining
    ),
    auditTrail
  };
}

function createWorkspace(id: string, now = new Date().toISOString()): ReturnWorkspaceRecord {
  return createWorkspaceRecord(id, {
    now
  });
}

function createInterviewQuestions(
  facts: SeededReturnFactRecord[],
  previousQuestions: InterviewQuestionRecord[] = []
) {
  const previousQuestionsById = new Map(
    previousQuestions.map((question) => [question.id, question])
  );

  return facts.map((fact) => {
    const previousQuestion = previousQuestionsById.get(fact.id);

    return {
      id: fact.id,
      factId: fact.id,
      prompt: interviewPromptByFact[fact.id],
      status: previousQuestion?.status === "answered" ? "answered" : "pending",
      answeredAt: previousQuestion?.status === "answered" ? previousQuestion.answeredAt ?? null : null,
      answerText: previousQuestion?.status === "answered" ? previousQuestion.answerText ?? null : null,
      sourceDocumentIds: fact.sourceDocumentIds
    } satisfies InterviewQuestionRecord;
  });
}

function normalizeInterviewQuestions(value: unknown): InterviewQuestionRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    const question = item as StoredInterviewQuestionLike;
    const id = question.id;
    const factId = question.factId;
    const prompt = question.prompt;
    const status = question.status;
    const answeredAt = question.answeredAt;
    const answerText = question.answerText;
    const sourceDocumentIds = question.sourceDocumentIds;

    if (
      !seededFactOrder.includes(id as SeededFactId)
      || !seededFactOrder.includes(factId as SeededFactId)
      || typeof prompt !== "string"
      || (status !== "pending" && status !== "answered")
      || (answeredAt !== null && typeof answeredAt !== "string")
      || (answerText !== undefined && answerText !== null && typeof answerText !== "string")
      || !Array.isArray(sourceDocumentIds)
      || sourceDocumentIds.some((entry) => typeof entry !== "string")
    ) {
      return [];
    }

    return [{
      id: id as SeededFactId,
      factId: factId as SeededFactId,
      prompt,
      status,
      answeredAt,
      answerText: typeof answerText === "string" ? answerText : null,
      sourceDocumentIds: sourceDocumentIds as string[]
    }];
  });
}

function normalizeSeededReturnFacts(value: unknown): SeededReturnFactRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    const fact = item as StoredSeededReturnFactLike;
    const id = fact.id;
    const label = fact.label;
    const status = fact.status;
    const answeredAt = fact.answeredAt;
    const answerText = fact.answerText;
    const sourceDocumentIds = fact.sourceDocumentIds;

    if (
      !seededFactOrder.includes(id as SeededFactId)
      || typeof label !== "string"
      || (status !== "pending" && status !== "answered")
      || (answeredAt !== null && answeredAt !== undefined && typeof answeredAt !== "string")
      || (answerText !== null && answerText !== undefined && typeof answerText !== "string")
      || !Array.isArray(sourceDocumentIds)
      || sourceDocumentIds.some((entry) => typeof entry !== "string")
    ) {
      return [];
    }

    return [{
      id: id as SeededFactId,
      label,
      status,
      answeredAt: status === "answered" ? answeredAt ?? null : null,
      answerText: status === "answered" && typeof answerText === "string" ? answerText : null,
      sourceDocumentIds: sourceDocumentIds as string[]
    }];
  });
}

function getHydrationPreviousQuestions(
  seededReturn: { interviewQuestions?: unknown; facts?: unknown } | undefined
): InterviewQuestionRecord[] {
  const storedQuestionsById = new Map(
    normalizeInterviewQuestions(seededReturn?.interviewQuestions).map((question) => [question.id, question])
  );
  const storedFactsById = new Map(
    normalizeSeededReturnFacts(seededReturn?.facts).map((fact) => [fact.id, fact])
  );

  return seededFactOrder.flatMap((factId) => {
    const question = storedQuestionsById.get(factId);

    if (question) {
      return [question];
    }

    const fact = storedFactsById.get(factId);

    if (!fact) {
      return [];
    }

    return [{
      id: fact.id,
      factId: fact.id,
      prompt: interviewPromptByFact[fact.id],
      status: fact.status,
      answeredAt: fact.status === "answered" ? fact.answeredAt : null,
      answerText: fact.status === "answered" ? fact.answerText : null,
      sourceDocumentIds: fact.sourceDocumentIds
    }];
  });
}

function buildUniqueDocumentId(baseId: string, usedIds: Set<string>) {
  if (!usedIds.has(baseId)) {
    usedIds.add(baseId);
    return baseId;
  }

  let duplicateIndex = 2;

  while (usedIds.has(`${baseId}#${duplicateIndex}`)) {
    duplicateIndex += 1;
  }

  const uniqueId = `${baseId}#${duplicateIndex}`;
  usedIds.add(uniqueId);
  return uniqueId;
}

function ensureUniqueDocumentIds(documents: WorkspaceDocumentRecord[]) {
  const usedIds = new Set<string>();

  return documents.map((document) => {
    const nextId = buildUniqueDocumentId(document.id, usedIds);

    return nextId === document.id ? document : { ...document, id: nextId };
  });
}

function normalizeStoredDocument(document: WorkspaceDocumentRecord): WorkspaceDocumentRecord {
  if (document.kind === "1099-oid" && document.matchedFixtureId === "irs-1099-oid-2025"
    && !document.seededFactIds.includes("taxable-interest")) {
    return { ...document, seededFactIds: [...document.seededFactIds, "taxable-interest"] };
  }

  if (document.coverage === "unsupported" && document.notes.includes("Next step:")) {
    return {
      ...document,
      coverage: "reviewed"
    };
  }

  return document;
}

function appendAuditTrailEvent(
  auditTrail: WorkspaceAuditEventRecord[],
  event: Omit<WorkspaceAuditEventRecord, "id">
) {
  return [
    ...auditTrail,
    {
      id: `${event.kind}:${auditTrail.length + 1}`,
      ...event
    }
  ];
}

function normalizeAuditTrail(value: unknown): WorkspaceAuditEventRecord[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.flatMap((item) => {
    const event = item as StoredAuditTrailEventLike;
    const id = event.id;
    const occurredAt = event.occurredAt;
    const kind = event.kind;
    const message = event.message;
    const documentIds = event.documentIds;
    const questionId = event.questionId;
    const answerText = event.answerText;

    if (
      typeof id !== "string"
      || typeof occurredAt !== "string"
      || !workspaceAuditEventKinds.includes(kind as WorkspaceAuditEventKind)
      || typeof message !== "string"
      || !Array.isArray(documentIds)
      || documentIds.some((entry) => typeof entry !== "string")
      || (questionId !== null && questionId !== undefined && !seededFactOrder.includes(questionId as SeededFactId))
      || (answerText !== null && answerText !== undefined && typeof answerText !== "string")
    ) {
      return [];
    }

    return [{
      id,
      occurredAt,
      kind: kind as WorkspaceAuditEventKind,
      message,
      documentIds: documentIds as string[],
      questionId: questionId === null || questionId === undefined ? null : questionId as SeededFactId,
      answerText: typeof answerText === "string" ? answerText : null
    }];
  });
}

function buildSeededReturn(
  documents: WorkspaceDocumentRecord[],
  previousQuestions: InterviewQuestionRecord[] = []
): SeededReturnSummary {
  const baseSummary = summarizeSeededReturn(documents, previousQuestions);
  const interviewQuestions = createInterviewQuestions(baseSummary.facts, previousQuestions);
  const interviewQueue = interviewQuestions
    .filter((question) => question.status === "pending")
    .map((question) => question.prompt);

  return {
    ...baseSummary,
    facts: baseSummary.facts.map((fact) => {
      const question = interviewQuestions.find((entry) => entry.id === fact.id);

      return {
        ...fact,
        status: question?.status ?? fact.status,
        answeredAt: question?.status === "answered" ? question.answeredAt : null,
        answerText: question?.status === "answered" ? question.answerText : null
      } satisfies SeededReturnFactRecord;
    }),
    interviewQuestions,
    interviewQueue,
    nextQuestionId: interviewQuestions.find((question) => question.status === "pending")?.id ?? null
  };
}

function buildWorkspace(
  id: string,
  documents: WorkspaceDocumentRecord[],
  createdAt: string,
  previousQuestions: InterviewQuestionRecord[] = [],
  updatedAt = new Date().toISOString(),
  auditTrail: WorkspaceAuditEventRecord[] = [],
  storageMode: ReturnWorkspaceRecord["storageMode"] = "local-browser",
  guidedCompletion: WorkspaceGuidedCompletion | null = null
): ReturnWorkspaceRecord {
  const normalizedDocuments = deduplicateDocuments(documents.map(normalizeStoredDocument));
  const seededReturn = buildSeededReturn(normalizedDocuments, previousQuestions);
  const structuredFacts = buildWorkspaceStructuredFacts(normalizedDocuments, seededReturn);
  const rawReturnSummary = buildWorkspaceReturnSummary(normalizedDocuments, seededReturn);
  const enginePreview = buildWorkspaceEnginePreview(normalizedDocuments, rawReturnSummary, structuredFacts);
  const rawSummary = computeSummary(normalizedDocuments, seededReturn);
  const rawChecklist = createChecklist(
    rawSummary.totalDocuments,
    rawSummary.pendingReviewDocuments,
    rawSummary.interviewQuestionsRemaining
  );
  const {
    summary,
    checklist,
    returnSummary
  } = applyGuidedCompletionStatus(
    normalizedDocuments,
    rawSummary,
    rawChecklist,
    rawReturnSummary,
    guidedCompletion
  );

  return {
    id,
    createdAt,
    updatedAt,
    storageMode,
    documents: normalizedDocuments,
    summary,
    seededReturn,
    structuredFacts,
    returnSummary,
    enginePreview,
    guidedCompletion,
    checklist,
    auditTrail
  };
}

/** Rebuild the local display record from a saved workspace, including older fields. */
export function hydrateWorkspaceRecord(workspaceId: string, workspace: {
  documents?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
  seededReturn?: { interviewQuestions?: unknown; facts?: unknown };
  auditTrail?: unknown;
  storageMode?: unknown;
  guidedCompletion?: unknown;
  returnSummary?: { targetTaxYear?: unknown };
}): ReturnWorkspaceRecord {
  const documents = ensureUniqueDocumentIds(
    Array.isArray(workspace.documents)
      ? workspace.documents.flatMap((document) => {
          if (!document || typeof document !== "object") {
            return [];
          }

          const normalized = document as WorkspaceDocumentRecord;

          if (
            typeof normalized.id !== "string"
            || typeof normalized.name !== "string"
            || typeof normalized.size !== "number"
            || typeof normalized.uploadedAt !== "string"
            || !supportedDocumentKinds.has(normalized.kind)
            || !workspaceCoverageStatuses.has(normalized.coverage)
            || typeof normalized.label !== "string"
            || typeof normalized.notes !== "string"
            || (normalized.matchedFixtureId !== null && typeof normalized.matchedFixtureId !== "string")
            || !Array.isArray(normalized.seededFactIds)
          ) {
            return [];
          }

          return [{
            ...normalized,
            ...(normalized.taxYear === undefined ? {} : {
              taxYear: typeof normalized.taxYear === "number" && Number.isInteger(normalized.taxYear)
                && normalized.taxYear >= 1900 && normalized.taxYear <= 2100 ? normalized.taxYear : null,
            }),
            blobStorageKey: typeof normalized.blobStorageKey === "string" ? normalized.blobStorageKey : null,
            seededFactIds: normalized.seededFactIds.filter((factId): factId is SeededFactId => seededFactOrder.includes(factId)),
            detectedFacts: normalizeDetectedFacts(normalized.detectedFacts)
          }];
        })
      : []
  );
  const createdAt = typeof workspace.createdAt === "string"
    ? workspace.createdAt
    : typeof workspace.updatedAt === "string"
      ? workspace.updatedAt
      : new Date(0).toISOString();
  const updatedAt = typeof workspace.updatedAt === "string" ? workspace.updatedAt : createdAt;
  const previousQuestions = getHydrationPreviousQuestions(workspace.seededReturn);
  const auditTrail = normalizeAuditTrail(workspace.auditTrail);
  const storageMode = workspace.storageMode === "hosted-postgres"
    ? "hosted-postgres"
    : "local-browser";
  const guidedCompletion = normalizeGuidedCompletion(workspace.guidedCompletion);

  const hydrated = buildWorkspace(
    workspaceId,
    documents,
    createdAt,
    previousQuestions,
    updatedAt,
    auditTrail,
    storageMode,
    guidedCompletion
  );
  const savedYear = workspace.returnSummary?.targetTaxYear;
  if (hydrated.returnSummary.targetTaxYear === null && typeof savedYear === "number" && Number.isInteger(savedYear)
    && savedYear >= 1900 && savedYear <= 2100
    && documents.some((document) => document.taxYear === undefined)) {
    // Preserve the saved return selection separately from unknown source facts.
    // taxYearState remains unknown, so this does not authorize calculation.
    return { ...hydrated, returnSummary: { ...hydrated.returnSummary, targetTaxYear: savedYear } };
  }
  return hydrated;
}

function matchFixture(fileName: string): FixtureMatch | null {
  const nameTokens = normalizeFixtureValue(fileName).split(" ").filter(Boolean);

  return officialFixtureCatalog.find((entry) => entry.aliases.some((alias) => tokensContainAlias(nameTokens, alias))) ?? null;
}

function hasWageOrNecOriginal(file: UploadableFile, fixture: FixtureMatch | null): boolean {
  return Boolean(file.detectedDocument && (
    file.detectedDocument.kind === "w2" || file.detectedDocument.kind === "1099-nec"
    || fixture?.kind === "w2" || fixture?.kind === "1099-nec"
  ));
}

function isDetectedReviewStatement(file: UploadableFile): boolean {
  const original = file.detectedDocument;
  return original?.coverage === "needs-review" && (original.kind === "1098-e" || original.kind === "1099-r");
}

function isSupportedGuided2026Original(file: UploadableFile) {
  const original = file.detectedDocument;
  return original?.taxYear === 2026 && (
    isDetectedReviewStatement(file) || original.detectedFacts?.some(({ machineValue }) =>
      (original.kind === "w2" && machineValue?.entryKind === "w2-summary")
      || (original.kind === "1099-nec" && machineValue?.entryKind === "1099-nec-summary")
    )
  );
}

function isRecognizedAdvanced2026W2(file: UploadableFile) {
  const original = file.detectedDocument;
  const sourceAmount = /^\d+(?:\.\d{1,2})?$/u;
  return original?.kind === "w2" && original.taxYear === 2026 && original.detectedFacts?.some(({ machineValue }) =>
    machineValue?.entryKind === "w2-summary" && sourceAmount.test(machineValue.wages) && sourceAmount.test(machineValue.federalWithheld)
  );
}

function getFutureYearSampleUploads(files: UploadableFile[], allowGuided2026Originals: boolean): FutureYearSampleUpload[] {
  return files.flatMap((file) => {
    if (isDetectedReviewStatement(file)) return [];
    const detected = file.detectedDocument;
    const matched = matchFixture(file.verifiedSampleId ?? file.name);
    const original = detected && (detected.kind === "1099-lps" || detected.kind === "training-scenario"
      || hasWageOrNecOriginal(file, matched)) ? detected : null;
    const originalKind = original?.kind;
    if (originalKind === "unknown" || originalKind === "1099-lps") return [];
    if (allowGuided2026Originals && isSupportedGuided2026Original(file)) return [];
    // Actual cover metadata overrides a historical filename, including unknown.
    const fixture = original && originalKind ? {
      id: matched?.id ?? (originalKind === "training-scenario" ? "uploaded-training-guide" : "uploaded-original"), label: original.label,
      kind: originalKind, aliases: [], taxYearHint: original.taxYear ?? null,
    } : matched;

    if (!fixture || fixture.taxYearHint === null || fixture.taxYearHint <= latestEngineTargetYear) {
      return [];
    }

    return [{
      fileName: file.name,
      fixture
    }];
  });
}

export function getFutureYearSampleUploadMessage(files: UploadableFile[], allowGuided2026Originals = false) {
  if (!allowGuided2026Originals && files.some(file => isDetectedReviewStatement(file) && file.detectedDocument?.taxYear === 2026)) {
    return "Select tax year 2026 in the guided interview to save this original for review.";
  }
  const futureYearSampleUploads = getFutureYearSampleUploads(files, allowGuided2026Originals);

  if (futureYearSampleUploads.length === 0) {
    return null;
  }

  if (futureYearSampleUploads.length === 1) {
    const blockedUpload = futureYearSampleUploads[0];

    return `${blockedUpload.fixture.label} is an official sample document for tax year ${blockedUpload.fixture.taxYearHint}, so it can't drive a ${latestEngineTargetYear} return yet. Upload a ${latestEngineTargetYear} tax document instead.`;
  }

  return `${futureYearSampleUploads.length} official sample documents are for tax years after ${latestEngineTargetYear}, so they can't drive this return yet. Remove them and upload ${latestEngineTargetYear} tax documents instead.`;
}

function hasDifferentOriginalYear(source: Pick<WorkspaceDocumentRecord, "kind" | "taxYear"> | null | undefined, guidedTaxYear: number) {
  return source?.taxYear != null && source.taxYear !== guidedTaxYear
    && source.kind !== "training-scenario" && source.kind !== "unknown";
}

function assertWorkspaceUploadAllowed(workspace: ReturnWorkspaceRecord, files: UploadableFile[], guidedTaxYear: number | null | undefined,
  advancedTaxYear: number | null) {
  const allowGuided2026Originals = guidedTaxYear === 2026 && files.some(isSupportedGuided2026Original);
  const advancedW2s = guidedTaxYear === undefined && advancedTaxYear === 2026 ? files.filter(isRecognizedAdvanced2026W2) : [];
  if ((allowGuided2026Originals || advancedW2s.length > 0) && (
    workspace.documents.some(document => !isGuidedSyntheticDocument(document)
      && (document.matchedFixtureId == null || advancedW2s.length > 0) && hasDifferentOriginalYear(document, 2026))
    || files.some(file => hasDifferentOriginalYear(file.detectedDocument, 2026))
  )) {
    const returnType = allowGuided2026Originals ? "guided interview" : "return";
    throw new Error(`An original is for a different tax year than this 2026 ${returnType}. Upload originals for different tax years in separate returns.`);
  }
  const message = getFutureYearSampleUploadMessage(files.filter(file => !advancedW2s.includes(file)), allowGuided2026Originals);
  if (message) throw new Error(message);
}

const financialSampleKinds = new Set<SupportedDocumentKind>([
  "1099-int", "1099-b", "1099-div", "1099-g", "1099-oid", "1099-sa"
]);
const detectedFinancialEntryKinds = new Set<WorkspaceStructuredFactMachineValue["entryKind"]>([
  "1099-int-summary", "1099-b-transaction", "1099-div-summary", "1099-g-summary",
  "1099-oid-summary", "1099-sa-summary"
]);

function classifyUploadedDocument(file: UploadableFile, usedIds: Set<string>): WorkspaceDocumentRecord {
  const filenameFixture = matchFixture(file.verifiedSampleId ?? file.name);
  const detectedFinancialSource = filenameFixture && financialSampleKinds.has(filenameFixture.kind)
    && file.detectedDocument?.detectedFacts?.some(fact => fact.machineValue
      && detectedFinancialEntryKinds.has(fact.machineValue.entryKind));
  // Actual Marketplace metadata must not acquire a historical sample's year or
  // seeded facts merely because the original upload is named f1095a.pdf.
  // A real guide cover cannot become a taxpayer form through its filename.
  // Recognized W-2/NEC source facts also take precedence over sample aliases.
  // A premium statement in the PDF requires review even under a sample alias.
  const detectedRecipientStatement = (file.detectedDocument?.kind === "ssa-1099" || file.detectedDocument?.kind === "1099-div" || file.detectedDocument?.kind === "1099-g")
    && file.detectedDocument.coverage === "needs-review";
  const matchedFixture = hasWageOrNecOriginal(file, filenameFixture) || isDetectedReviewStatement(file) || detectedRecipientStatement || detectedFinancialSource
    || file.detectedDocument?.kind === "1099-lps"
    || (file.detectedDocument?.kind === "1095-a"
    && (filenameFixture?.kind !== "1095-a" || file.detectedDocument.taxYear == null
      || file.detectedDocument.taxYear !== filenameFixture.taxYearHint))
    || (file.detectedDocument?.kind === "training-scenario" && filenameFixture?.kind !== "training-scenario")
    ? null : filenameFixture;

  if (matchedFixture) {
    const supportEntry = supportByKind.get(matchedFixture.kind);
    const seededFactIds = getSeededFactIds(matchedFixture.kind);
    const baseId = `${matchedFixture.id}:${file.name}:${file.size}`;
    const coverage = supportedFixtureIds.has(matchedFixture.id)
      ? "supported"
      : supportEntry?.coverage ?? "planned";

    return {
      id: buildUniqueDocumentId(baseId, usedIds),
      taxYear: matchedFixture.kind === "training-scenario" && file.detectedDocument?.kind === "training-scenario"
        ? file.detectedDocument.taxYear ?? null : matchedFixture.taxYearHint,
      name: file.name,
      size: file.size,
      uploadedAt: new Date().toISOString(),
      kind: matchedFixture.kind,
      coverage,
      label: matchedFixture.label,
      notes: supportEntry?.notes ?? "Official IRS training material loaded into your tax return.",
      matchedFixtureId: matchedFixture.id,
      seededFactIds,
      detectedFacts: []
    };
  }

  if (file.detectedDocument) {
    const baseId = `${file.detectedDocument.kind}:${file.name}:${file.size}`;

    return {
      id: buildUniqueDocumentId(baseId, usedIds),
      taxYear: file.detectedDocument.taxYear ?? null,
      name: file.name,
      size: file.size,
      uploadedAt: new Date().toISOString(),
      kind: file.detectedDocument.kind,
      coverage: file.detectedDocument.coverage,
      label: file.detectedDocument.label,
      notes: file.detectedDocument.notes,
      matchedFixtureId: null,
      seededFactIds: file.detectedDocument.seededFactIds,
      detectedFacts: normalizeDetectedFacts(file.detectedDocument.detectedFacts)
    };
  }

  const baseId = `unknown:${file.name}:${file.size}`;

  return {
    id: buildUniqueDocumentId(baseId, usedIds),
    taxYear: null,
    name: file.name,
    size: file.size,
    uploadedAt: new Date().toISOString(),
    kind: "unknown",
    coverage: "unsupported",
    label: "Unclassified upload",
    notes: "This document type is not yet supported. We currently handle a small set of official IRS forms.",
    matchedFixtureId: null,
    seededFactIds: [],
    detectedFacts: []
  };
}

function getSeededFactIds(kind: WorkspaceDocumentKind): SeededFactId[] {
  switch (kind) {
    case "w2":
      return ["wages", "withholding"];
    case "1099-int":
    case "1099-oid":
      return ["taxable-interest"];
    case "1099-g":
      return ["government-payments-review"];
    case "1099-div":
      return ["ordinary-dividends", "qualified-dividends", "capital-gain-distributions"];
    case "1098-e":
      return ["student-loan-interest-review"];
    case "1095-a":
      return ["premium-tax-credit-review"];
    case "1099-r":
      return ["retirement-distribution-review"];
    case "ssa-1099":
      return ["social-security-benefits-review"];
    case "1099-sa":
      return ["hsa-distribution-review"];
    case "1099-nec":
      return ["nonemployee-compensation", "schedule-c-expense-review"];
    case "1099-b":
      return ["broker-proceeds", "cost-basis-review"];
    default:
      return [];
  }
}

function reconcileStoredWorkspaceDraft(storage: Storage, id: string, workspace: ReturnWorkspaceRecord, draftRead?: LocalWorkspaceDraftRead) {
  return draftRead ? draftRead.reconcileInitial(storage, id, workspace)
    : reconcileWorkspaceGuidedState(workspace, loadGuidedFlowState(storage, id));
}

export function ensureWorkspace(storage: Storage, workspaceId: string, draftRead?: LocalWorkspaceDraftRead) {
  const data = loadStorage(storage);
  const existing = data.workspaces[workspaceId];

  if (existing) {
    return reconcileStoredWorkspaceDraft(storage, workspaceId, existing, draftRead);
  }

  const workspace = createWorkspace(workspaceId);
  saveWorkspaceRecord(storage, workspaceId, workspace);
  return workspace;
}

export function getWorkspace(storage: Storage, workspaceId: string, draftRead?: LocalWorkspaceDraftRead) {
  const data = loadStorage(storage);

  const workspace = data.workspaces[workspaceId];
  return workspace ? reconcileStoredWorkspaceDraft(storage, workspaceId, workspace, draftRead) : null;
}

/** Require the same local return and reset generation before an open editor writes. */
export function requireCurrentLocalWorkspace(storage: Storage, expected: ReturnWorkspaceRecord): ReturnWorkspaceRecord {
  const current = loadStorage(storage).workspaces[expected.id];
  const lastReset = (record: ReturnWorkspaceRecord) => record.auditTrail.filter(event => event.kind === "workspace-cleared").at(-1);
  const previousReset = lastReset(expected);
  const currentReset = current && lastReset(current);
  if (!current || current.createdAt !== expected.createdAt || previousReset?.id !== currentReset?.id
    || previousReset?.occurredAt !== currentReset?.occurredAt) {
    throw new Error("This return changed in another tab. Reload before continuing.");
  }
  return current;
}

export function listWorkspaces(storage: Storage) {
  const data = loadStorage(storage);

  return Object.values(data.workspaces).map(workspace => reconcileWorkspaceGuidedState(workspace, loadGuidedFlowState(storage, workspace.id))).sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt)
  );
}

export function ingestFilesIntoWorkspace(
  workspace: ReturnWorkspaceRecord,
  files: UploadableFile[],
  originalMode?: "self-host" | "hosted",
) {
  const usedIds = new Set(workspace.documents.map((document) => document.id));
  const appendedDocuments = files.map((file) => {
    const document = classifyUploadedDocument(file, usedIds);
    // A new upload needs an identity independent of the file's name/size and
    // any uncommitted batch in another tab. Preserve older source identities.
    if (!originalMode) return document;
    const randomId = crypto.randomUUID();
    return { ...document, id: originalMode === "hosted" ? toHostedDocumentId(workspace.id, randomId) : randomId };
  });
  const nextDocuments = [
    ...workspace.documents,
    ...appendedDocuments
  ];
  const occurredAt = new Date().toISOString();
  const persistenceLabel = workspace.storageMode === "hosted-postgres"
    ? "your account"
    : "local browser storage";
  const auditTrail = appendAuditTrailEvent(workspace.auditTrail, {
    occurredAt,
    kind: "documents-ingested",
    message: `Stored ${appendedDocuments.length} document(s) in ${persistenceLabel}.`,
    documentIds: appendedDocuments.map((document) => document.id),
    questionId: null,
    answerText: null
  });
  return buildWorkspace(
    workspace.id,
    nextDocuments,
    workspace.createdAt,
    workspace.seededReturn.interviewQuestions,
    occurredAt,
    auditTrail,
    workspace.storageMode,
    workspace.guidedCompletion ?? null
  );
}

export function ingestFiles(storage: Storage, workspaceId: string, files: UploadableFile[]) {
  const data = loadStorage(storage);
  const current = data.workspaces[workspaceId] ?? createWorkspace(workspaceId);
  const nextWorkspace = ingestFilesIntoWorkspace(current, files);

  saveWorkspaceRecord(storage, workspaceId, nextWorkspace);
  return nextWorkspace;
}

async function storeWorkspaceUploadOriginals(workspace: ReturnWorkspaceRecord, prepared: UploadableFile[], files: File[],
  originalMode: "self-host" | "hosted", cacheWorkspaceId: string, guidedTaxYear?: number | null,
  advancedTaxYear = workspace.returnSummary.targetTaxYear) {
  const failure = "Could not save the uploaded document. Please try again.";
  if (prepared.length !== files.length || files.length === 0 || files.some((file, index) => (
    file.name !== prepared[index]?.name || file.size !== prepared[index]?.size
  ))) throw new Error(failure);
  assertWorkspaceUploadAllowed(workspace, prepared, guidedTaxYear, advancedTaxYear);
  const nextWorkspace = ingestFilesIntoWorkspace(workspace, prepared, originalMode);
  const uploads = nextWorkspace.documents.slice(-files.length).map((document, index) => {
    const file = files[index];
    if (!file) throw new Error(failure);
    return { documentId: document.id, uploadedAt: document.uploadedAt, file };
  });
  await storeNewWorkspaceDocumentFiles(cacheWorkspaceId, uploads);
  return { nextWorkspace, newDocumentIds: uploads.map(({ documentId }) => documentId) };
}

/** Hosted shells reference browser-owned originals. Wait for the durable transaction before publishing the shell. */
export async function ingestHostedDocumentFiles(workspace: ReturnWorkspaceRecord, prepared: UploadableFile[], files: File[],
  cacheWorkspaceId: string, persist: (workspace: ReturnWorkspaceRecord) => Promise<ReturnWorkspaceRecord>, guidedTaxYear?: number | null) {
  const { nextWorkspace, newDocumentIds } = await storeWorkspaceUploadOriginals(workspace, prepared, files, "hosted", cacheWorkspaceId, guidedTaxYear);
  try {
    return await persist(nextWorkspace);
  } catch (error) {
    // A lost response may follow a committed shell. Delete the batch only after a confirmed no-write response.
    if (error instanceof HostedWorkspaceWriteRejectedError) {
      try { await deleteCachedWorkspaceDocumentFiles(cacheWorkspaceId, newDocumentIds); }
      catch {
        throw new Error("Could not clean up the rejected upload in this browser. Reopen the return before retrying.", { cause: error });
      }
    }
    throw error;
  }
}

/** Save originals before adding metadata to an existing local return. */
export async function ingestLocalDocumentFiles(storage: Storage, expected: ReturnWorkspaceRecord, prepared: UploadableFile[], files: File[], guidedTaxYear?: number | null) {
  const failure = "Could not save the uploaded document. Please try again.";
  const changed = "This return changed during the upload. Reopen it and try again.";
  const workspaceId = expected.id;
  const initial = parseStorage(storage.getItem(STORAGE_KEY)).workspaces[workspaceId];
  if (!initial) throw new Error(changed);
  const current = requireCurrentLocalWorkspace(storage, expected);
  // Before the first original, the selected local year lives in the saved interview draft.
  const advancedW2Upload = guidedTaxYear === undefined && prepared.some(isRecognizedAdvanced2026W2);
  const readSelectedYear = () => loadGuidedFlowState(storage, workspaceId)?.taxYear ?? current.returnSummary.targetTaxYear;
  const yearAtUpload = advancedW2Upload ? readSelectedYear() : current.returnSummary.targetTaxYear;
  const { nextWorkspace, newDocumentIds } = await storeWorkspaceUploadOriginals(
    current, prepared, files, "self-host", workspaceId, guidedTaxYear, yearAtUpload
  );

  let failureMessage = failure;
  try {
    const latest = parseStorage(storage.getItem(STORAGE_KEY)).workspaces[workspaceId];
    if (JSON.stringify(initial) !== JSON.stringify(latest) || (advancedW2Upload && yearAtUpload !== readSelectedYear())) {
      failureMessage = changed;
      throw new Error(changed);
    }
    saveWorkspaceRecord(storage, workspaceId, nextWorkspace);
  } catch (error) {
    try { await deleteCachedWorkspaceDocumentFiles(workspaceId, newDocumentIds); }
    catch {
      throw new Error("Could not finish saving or clean up the uploaded originals. Reopen this return before retrying.", { cause: error });
    }
    throw new Error(failureMessage, { cause: error });
  }
  return nextWorkspace;
}

export function removeDocumentFromWorkspace(
  workspace: ReturnWorkspaceRecord,
  documentId: string
) {
  const removedDocument = workspace.documents.find((document) => document.id === documentId);
  const nextDocuments = workspace.documents.filter((document) => document.id !== documentId);

  if (!removedDocument || nextDocuments.length === workspace.documents.length) {
    return workspace;
  }

  const occurredAt = new Date().toISOString();
  const workspaceLabel = workspace.storageMode === "hosted-postgres"
    ? "your account"
    : "your device";
  const auditTrail = appendAuditTrailEvent(workspace.auditTrail, {
    occurredAt,
    kind: "document-removed",
    message: `Removed ${removedDocument.label} from the ${workspaceLabel}.`,
    documentIds: [removedDocument.id],
    questionId: null,
    answerText: null
  });

  return buildWorkspace(
    workspace.id,
    nextDocuments,
    workspace.createdAt,
    workspace.seededReturn.interviewQuestions,
    occurredAt,
    auditTrail,
    workspace.storageMode,
    workspace.guidedCompletion ?? null
  );
}

export function removeDocument(storage: Storage, workspaceId: string, documentId: string) {
  const data = loadStorage(storage);
  const current = data.workspaces[workspaceId] ?? createWorkspace(workspaceId);
  const nextWorkspace = removeDocumentFromWorkspace(current, documentId);

  saveWorkspaceRecord(storage, workspaceId, nextWorkspace);
  return nextWorkspace;
}

/** Keep an original recoverable until its local return metadata has been saved. */
export async function removeLocalDocumentFile(storage: Storage, workspaceId: string, documentId: string) {
  let result: ReturnWorkspaceRecord | undefined;
  await deleteCachedWorkspaceDocumentFiles(workspaceId, [documentId], () => {
    const current = loadStorage(storage).workspaces[workspaceId];
    if (!current) throw new Error("This return is no longer available.");
    result = removeDocumentFromWorkspace(current, documentId);
    return result === current ? () => {} : writeLocalRemoval(storage, workspaceId, result);
  });
  if (!result) throw new Error("Could not save the document removal.");
  return result;
}

export function confirmWorkspaceDocumentTaxYear(
  workspace: ReturnWorkspaceRecord,
  documentId: string,
  taxYear: number | null
): ReturnWorkspaceRecord {
  if (taxYear !== null && (!Number.isInteger(taxYear) || taxYear < 1900 || taxYear > 2100)) {
    throw new Error("Enter the actual four-digit document year.");
  }
  const document = workspace.documents.find((entry) => entry.id === documentId);
  if (!document) throw new Error("The source document is no longer available.");
  const fixtureYear = officialFixtureCatalog.find((entry) => entry.id === document.matchedFixtureId)?.taxYearHint;
  if (fixtureYear != null && taxYear !== fixtureYear) throw new Error("An official sample's year cannot be changed.");
  if (document.taxYear === taxYear) return workspace;
  const occurredAt = new Date().toISOString();
  const questions = workspace.seededReturn.interviewQuestions.map((question) =>
    question.sourceDocumentIds.includes(documentId)
      ? { ...question, status: "pending" as const, answerText: null, answeredAt: null }
      : question
  );
  const auditTrail = appendAuditTrailEvent(workspace.auditTrail, {
    occurredAt,
    kind: "document-year-confirmed",
    message: taxYear === null ? `Marked ${document.label} tax year as unknown.` : `Confirmed ${document.label} tax year as ${taxYear}.`,
    documentIds: [documentId], questionId: null, answerText: null,
  });
  return buildWorkspace(workspace.id,
    workspace.documents.map((entry) => entry.id === documentId ? { ...entry, taxYear } : entry),
    workspace.createdAt, questions, occurredAt, auditTrail, workspace.storageMode,
    workspace.guidedCompletion ?? null);
}

export function confirmLocalDocumentTaxYear(storage: Storage, workspaceId: string, documentId: string, taxYear: number | null) {
  const current = loadStorage(storage).workspaces[workspaceId];
  if (!current) throw new Error("This return is no longer available.");
  const next = confirmWorkspaceDocumentTaxYear(current, documentId, taxYear);
  if (next !== current) saveWorkspaceRecord(storage, workspaceId, next);
  return next;
}

export function clearWorkspaceRecord(workspace: ReturnWorkspaceRecord) {
  const occurredAt = new Date().toISOString();
  const resetLabel = workspace.storageMode === "hosted-postgres"
    ? "Reset return on server"
    : "Reset local return";
  const history = workspace.auditTrail.map((event) => ({ ...event,
    message: "Prior return activity (details cleared on reset).", documentIds: [], answerText: null,
  }));
  const auditTrail = appendAuditTrailEvent(history, {
    occurredAt,
    kind: "workspace-cleared",
    message: `${resetLabel} and removed ${workspace.documents.length} document(s).`,
    documentIds: [],
    questionId: null,
    answerText: null
  });
  return buildWorkspace(
    workspace.id,
    [],
    workspace.createdAt,
    [],
    occurredAt,
    auditTrail,
    workspace.storageMode,
    null
  );
}

export function clearWorkspace(storage: Storage, workspaceId: string) {
  const data = loadStorage(storage);
  const current = data.workspaces[workspaceId] ?? createWorkspace(workspaceId);
  const nextWorkspace = clearWorkspaceRecord(current);
  clearWorkspaceGuidedData(storage, workspaceId);

  saveWorkspaceRecord(storage, workspaceId, nextWorkspace);
  return nextWorkspace;
}

export function clearWorkspaceGuidedData(storage: Storage, workspaceId: string) {
  clearGuidedFlowState(storage, workspaceId);
  storage.removeItem(`tax-engine:guided-mode:${workspaceId}`);
}

function localGuidedRemovalKeys(workspaceId: string) {
  return [getGuidedFlowStorageKey(workspaceId), `tax-engine:guided-mode:${workspaceId}`, LEGACY_GUIDED_FLOW_STORAGE_KEY];
}

export async function resetLocalWorkspaceFiles(storage: Storage, workspaceId: string) {
  let result: ReturnWorkspaceRecord | undefined;
  await deleteCachedWorkspaceDocumentFiles(workspaceId, undefined, () => {
    const current = loadStorage(storage).workspaces[workspaceId];
    if (!current) throw new Error("This return is no longer available.");
    result = clearWorkspaceRecord(current);
    return writeLocalRemoval(storage, workspaceId, result, localGuidedRemovalKeys(workspaceId));
  });
  if (!result) throw new Error("Could not save the cleared return.");
  return result;
}

export async function deleteLocalWorkspaceFiles(storage: Storage, workspaceId: string) {
  const keys = [...localGuidedRemovalKeys(workspaceId), getLocalRecoveryStorageKey(workspaceId)];
  await deleteCachedWorkspaceDocumentFiles(workspaceId, undefined, () => writeLocalRemoval(storage, workspaceId, null, keys));
  return listWorkspaces(storage);
}

function updateInterviewQuestionStateInWorkspace(
  workspace: ReturnWorkspaceRecord,
  questionId: SeededFactId,
  status: InterviewQuestionRecord["status"],
  answerText?: string
) {
  if (!workspace.seededReturn.interviewQuestions.some((question) => question.id === questionId)) {
    return workspace;
  }

  const normalizedAnswerText = typeof answerText === "string" ? answerText.trim() : null;

  if (status === "answered" && !normalizedAnswerText) {
    return workspace;
  }

  const targetQuestion = workspace.seededReturn.interviewQuestions.find((question) => question.id === questionId);

  if (!targetQuestion) {
    return workspace;
  }

  const nextQuestions = workspace.seededReturn.interviewQuestions.map((question) => {
    if (question.id !== questionId) {
      return question;
    }

    return {
      ...question,
      status,
      answeredAt: status === "answered" ? new Date().toISOString() : null,
      answerText: status === "answered" ? normalizedAnswerText : null
    };
  });
  const occurredAt = new Date().toISOString();
  const auditTrail = appendAuditTrailEvent(workspace.auditTrail, {
    occurredAt,
    kind: status === "answered" ? "interview-answered" : "interview-reopened",
    message: `${status === "answered" ? "Saved answer" : "Reopened question"} for ${seededFactLabels[questionId]}.`,
    documentIds: targetQuestion.sourceDocumentIds,
    questionId,
    answerText: status === "answered" ? normalizedAnswerText : null
  });
  return buildWorkspace(
    workspace.id,
    workspace.documents,
    workspace.createdAt,
    nextQuestions,
    occurredAt,
    auditTrail,
    workspace.storageMode,
    workspace.guidedCompletion ?? null
  );
}

function updateInterviewQuestionState(
  storage: Storage,
  workspace: string | ReturnWorkspaceRecord,
  questionId: SeededFactId,
  status: InterviewQuestionRecord["status"],
  answerText?: string
) {
  const current = typeof workspace === "string"
    ? loadStorage(storage).workspaces[workspace]
    : requireCurrentLocalWorkspace(storage, workspace);
  if (!current) {
    throw new Error("This return changed in another tab. Reload before continuing.");
  }
  if (typeof workspace !== "string" && !current.seededReturn.interviewQuestions.some(question => question.id === questionId)) {
    throw new Error("This question changed in another tab. Reload before continuing.");
  }
  const nextWorkspace = updateInterviewQuestionStateInWorkspace(
    current,
    questionId,
    status,
    answerText
  );

  if (nextWorkspace !== current) saveWorkspaceRecord(storage, current.id, nextWorkspace);
  return nextWorkspace;
}

export function answerWorkspaceInterviewQuestion(
  workspace: ReturnWorkspaceRecord,
  questionId: SeededFactId,
  answerText: string
) {
  return updateInterviewQuestionStateInWorkspace(workspace, questionId, "answered", answerText);
}

export function answerInterviewQuestion(
  storage: Storage,
  workspace: string | ReturnWorkspaceRecord,
  questionId: SeededFactId,
  answerText: string
) {
  return updateInterviewQuestionState(storage, workspace, questionId, "answered", answerText);
}

export function reopenWorkspaceInterviewQuestion(
  workspace: ReturnWorkspaceRecord,
  questionId: SeededFactId
) {
  return updateInterviewQuestionStateInWorkspace(workspace, questionId, "pending");
}

export function reopenInterviewQuestion(storage: Storage, workspace: string | ReturnWorkspaceRecord, questionId: SeededFactId) {
  return updateInterviewQuestionState(storage, workspace, questionId, "pending");
}

export function saveWorkspaceSnapshot(storage: Storage, workspace: ReturnWorkspaceRecord) {
  const nextWorkspace = reconcileWorkspaceGuidedState(hydrateWorkspaceRecord(workspace.id, {
    ...workspace,
    storageMode: "local-browser"
  }), loadGuidedFlowState(storage, workspace.id));

  saveWorkspaceRecord(storage, nextWorkspace.id, nextWorkspace);
  return nextWorkspace;
}

/**
 * Sync guided interview data into a workspace by injecting synthetic documents
 * and auto-answering the corresponding seeded facts. This bridges the guided
 * interview's section data model into the workspace's document/fact model so
 * that switching to power-user mode shows the guided data.
 *
 * Guided documents replace any prior guided-prefixed documents but preserve
 * documents uploaded through the normal file ingestion path.
 */
export function syncGuidedFlowToWorkspace(
  workspace: ReturnWorkspaceRecord,
  syntheticDocuments: WorkspaceDocumentRecord[],
  factAnswers: { factId: string; answerText: string }[],
  guidedFlowState?: GuidedFlowState | null
): ReturnWorkspaceRecord {
  // Remove prior guided synthetic documents, keep user-uploaded ones
  const userDocuments = workspace.documents.filter(
    (document) => !document.id.startsWith("guided:")
  );
  const nextDocuments = [...userDocuments, ...syntheticDocuments];

  // Build previous questions: keep any already-answered non-guided questions,
  // then add guided fact answers on top
  const guidedFactIds = new Set(factAnswers.map((a) => a.factId));
  const previousQuestions = workspace.seededReturn.interviewQuestions
    .filter((question) => !guidedFactIds.has(question.id));

  // Build the workspace with the merged documents + previous answers
  const occurredAt = new Date().toISOString();
  const guidedCompletion = guidedFlowState === undefined
    ? workspace.guidedCompletion ?? null
    : buildGuidedCompletion(guidedFlowState);
  const interimWorkspace = buildWorkspace(
    workspace.id,
    nextDocuments,
    workspace.createdAt,
    previousQuestions,
    occurredAt,
    workspace.auditTrail,
    workspace.storageMode,
    guidedCompletion
  );

  // Now apply guided fact answers as interview answers
  let result = interimWorkspace;
  for (const { factId, answerText } of factAnswers) {
    if (result.seededReturn.interviewQuestions.some((q) => q.id === factId)) {
      result = answerWorkspaceInterviewQuestion(
        result,
        factId as SeededFactId,
        answerText
      );
    }
  }

  return reconcileWorkspaceGuidedState(result, guidedFlowState);
}

export function syncLocalGuidedFlowToWorkspace(
  storage: Storage,
  expected: ReturnWorkspaceRecord,
  syntheticDocuments: WorkspaceDocumentRecord[],
  factAnswers: { factId: string; answerText: string }[],
  guidedFlowState: GuidedFlowState,
) {
  const current = requireCurrentLocalWorkspace(storage, expected);
  const result = syncGuidedFlowToWorkspace(current, syntheticDocuments, factAnswers, guidedFlowState);
  saveWorkspaceRecord(storage, current.id, result);
  return result;
}

export function deleteWorkspace(storage: Storage, workspaceId: string) {
  const data = loadStorage(storage);
  clearWorkspaceGuidedData(storage, workspaceId);
  storage.removeItem(getLocalRecoveryStorageKey(workspaceId));

  if (!data.workspaces[workspaceId]) {
    return listWorkspaces(storage);
  }

  saveWorkspaceRecord(storage, workspaceId, null);
  return listWorkspaces(storage);
}

/**
 * Lazily compute the engine preview for a workspace. The tax engine is loaded
 * on-demand via dynamic import so it doesn't bloat the initial client bundle.
 * Returns a new workspace record with the engine preview filled in, or the
 * original workspace unchanged if the preview is not applicable.
 */
export async function refreshWorkspaceEnginePreview(
  workspace: ReturnWorkspaceRecord,
  taxpayer?: import("@/models/inputs").Taxpayer,
  context?: import("@tax-engine/engine").WorkspaceEngineCalculationContext
): Promise<ReturnWorkspaceRecord> {
  const enginePreview = await lazyBuildWorkspaceEnginePreview(
    workspace.documents,
    workspace.returnSummary,
    workspace.structuredFacts,
    taxpayer,
    context
  );
  if (enginePreview === workspace.enginePreview) return workspace;
  return { ...workspace, enginePreview };
}
