"use client";
import {isSeparateStatePreview} from '@/lib/guided-interview-bridge';

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type {
  ProviderFacingPayloadRedaction,
  ReturnWorkspaceRecord,
  WorkspaceDeploymentMode
} from "@tax-engine/contracts";
import { buildWorkspaceUnsupportedRoutes } from "@tax-engine/engine";
import { StateReturnPanel } from "@/components/confidence-tier";
import { DeploymentModePanel } from "@/components/deployment-mode-panel";
import { GuidedInterviewShell } from "@/components/guided-interview/guided-interview-shell";
import { ReturnHelpDock } from "@/components/return-help-dock";
import { OrdinaryW2FilingSummary } from "@/components/ordinary-w2-filing-summary";
import { RefundTicker } from "@/components/refund-ticker";
import type { RefundTickerPreviewData } from "@/components/refund-ticker";
import { RetroShell } from "@/components/retro-shell";
import { WorkspaceRecoveryControls } from "@/components/workspace-recovery-controls";
import { buildDeploymentModeViewModel } from "@/lib/deployment-mode";
import {
  formatFixtureDocumentCount,
  formatMatchedDocumentStatus,
  formatStructuredFactSourceType,
} from "@/lib/document-fixture-copy";
import { formatStructuredFactConfidence } from "@/lib/structured-fact-copy";
import {
  canPresentCompletedReturnDownload,
  countGuidedSyntheticDocuments,
  countUploadedDocuments,
  countUploadedSupportedDocuments,
  formatDocumentCoverageLabel,
  formatDocumentCoverageNote,
  formatBlockedYearLabel,
  formatUnsupportedTaxYearNotice,
  formatWorkspaceCalculationStatus,
  formatWorkspaceTaxYearSummary,
  hasBlockingWorkspaceActions,
  hasUnsupportedTaxYear,
  summarizePendingInterviewQuestions,
  summarizeWorkspaceGuidedCompletion,
  summarizeGuidedSetupProgress
} from "@/lib/workspace-status-copy";
import {
  collectGuidedReviewIssues,
  loadGuidedFlowState,
  type InterviewSectionId,
} from "@/lib/guided-interview-flow";
import { TaxYearInputSchema } from "@/models/inputs";
import { buildTaxInputFromGuidedData, mapFilingStatus } from "@/lib/guided-interview-bridge";
import { guidedFlowForReviewPdfRequest } from "@/lib/guided-federal-ordinary-paper-sources";
import { createLocalWorkspaceDraftRead, reconcileWorkspaceGuidedState } from "@/lib/workspace-guided-state";
import { hasConflictingProvisionalRetirementDocuments, hasGuided2026SeniorRetireeIncome, provisionalRetirementDocumentHold } from "@/lib/guided-2026-senior-retiree-preview";
import { hasGuided2026SocialSecurityOnlyIncome, socialSecurityOnlyDocumentHold } from "@/lib/guided-2026-social-security-only-preview";
import { useSocialSecurityOnlyOriginalVerified } from "@/lib/use-social-security-only-original";
import { useJointWageDividendOriginalReady } from "@/lib/use-joint-wage-dividend-original";
import { hasConflicting2026JointWageDividendDocuments, hasGuided2026JointWageDividendIncome, provisionalJointDividendDocumentHold } from "@/lib/guided-2026-joint-wage-dividend-preview";
import { computeGuidedPreview } from "@/lib/guided-preview-compute";
import { getInterviewQuestionUiHint } from "@/lib/interview-question-ui";
import {
  ProviderWorkspaceRequestError,
  requestProviderWorkspace,
  type ProviderWorkspaceResponse
} from "@/lib/provider-workspace-request";
import { prepareUploadableFiles } from "@/lib/uploaded-document-detection";
import { DocumentTaxYearField } from "./document-tax-year-field";
import { deleteCachedWorkspaceDocumentFiles } from "@/lib/workspace-document-file-cache";
import {
  answerInterviewQuestion,
  answerWorkspaceInterviewQuestion,
  clearWorkspaceRecord,
  confirmLocalDocumentTaxYear,
  confirmWorkspaceDocumentTaxYear,
  ingestHostedDocumentFiles,
  ingestLocalDocumentFiles,
  removeDocumentFromWorkspace,
  removeLocalDocumentFile,
  reopenWorkspaceInterviewQuestion,
  reopenInterviewQuestion,
  requireCurrentLocalWorkspace,
  resetLocalWorkspaceFiles,
  seededFactLabels,
  syncGuidedFlowToWorkspace,
  syncLocalGuidedFlowToWorkspace,
} from "@/lib/workspace-storage";
import { buildWorkspaceFilingPackDownload } from "@/lib/workspace-filing-pack";
import { buildProviderPartnerReviewRequestDownload } from "@/lib/partner-review-request";
import {
  loadPersistedWorkspace,
  savePersistedWorkspace,
} from "@/lib/workspace-persistence";
import { getBrowserStorage, requireBrowserStorage } from "@/lib/browser-storage";
import { isLoopbackHostname } from "@/lib/hosted-runtime-safety";
import {
  advanceHostedGuidedDraft, clearHostedWorkspaceBrowserState, hostedDocumentCacheId, hostedGuidedDraftId, hostedGuidedModeKey,
} from "@/lib/hosted-workspace-browser-state";

function formatDocumentTrace(
  documentIds: string[],
  documentsById: Map<string, ReturnWorkspaceRecord["documents"][number]>
) {
  return documentIds.map((documentId) => {
    const document = documentsById.get(documentId);

    if (!document) {
      return {
        id: documentId,
        displayLabel: documentId
      };
    }

    return {
      id: documentId,
      displayLabel: `${document.label} · ${document.name}`
    };
  });
}

function formatStructuredFactTrace(
  factIds: string[],
  structuredFactsById: Map<string, ReturnWorkspaceRecord["structuredFacts"][number]>
) {
  return factIds.map((factId) => {
    const fact = structuredFactsById.get(factId);

    if (!fact) {
      return {
        id: factId,
        displayLabel: factId
      };
    }

    return {
      id: factId,
      displayLabel: `${fact.label} · ${formatDocumentKind(fact.kind)}`
    };
  });
}

function formatCurrencyString(value: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(Number(value));
}

const documentKindLabels: Record<string, string> = {
  "w2": "W-2",
  "1099-int": "1099-INT",
  "1099-g": "1099-G",
  "1099-oid": "1099-OID",
  "1099-div": "1099-DIV",
  "1099-b": "1099-B",
  "1095-a": "1095-A",
  "1098-e": "1098-E",
  "1099-r": "1099-R",
  "ssa-1099": "SSA-1099",
  "1099-sa": "1099-SA",
  "1099-nec": "1099-NEC",
  "1099-da": "1099-DA",
  "schedule-c-support": "Schedule C",
  "training-scenario": "Training Scenario"
};

function formatDocumentKind(kind: string) {
  return documentKindLabels[kind] ?? kind.replace(/-/g, " ").toUpperCase();
}

const legacyGuidedModeStorageKey = "tax-engine:guided-mode";

function getWorkspaceGuidedModeStorageKey(workspaceId: string) {
  return `tax-engine:guided-mode:${workspaceId}`;
}

function readGuidedModePreference(
  storage: Storage,
  workspaceId: string
) {
  const workspacePreference = storage.getItem(getWorkspaceGuidedModeStorageKey(workspaceId));

  if (workspacePreference === "true") {
    return true;
  }

  if (workspacePreference === "false") {
    return false;
  }

  const legacyPreference = storage.getItem(legacyGuidedModeStorageKey);

  if (legacyPreference === "true" || legacyPreference === "false") {
    storage.setItem(getWorkspaceGuidedModeStorageKey(workspaceId), legacyPreference);
    storage.removeItem(legacyGuidedModeStorageKey);
    return legacyPreference !== "false";
  }

  return true;
}

function formatSourceType(sourceType: string) {
  return formatStructuredFactSourceType(sourceType);
}

interface ProviderSummaryRun {
  requestId: string;
  response: ProviderWorkspaceResponse;
  redactions: ProviderFacingPayloadRedaction[];
}

interface PartnerReviewConsentDraft {
  shareRedactedDataWithPartner: boolean;
  acknowledgeSoftwareOnlyService: boolean;
  acknowledgeSeparateProfessionalEngagement: boolean;
}

interface PartnerReviewDownloadRun {
  requestId: string;
  requestedAt: string;
  fileName: string;
  replacementCount: number;
  redactions: ProviderFacingPayloadRedaction[];
}

const protectedDetailKindLabels: Record<ProviderFacingPayloadRedaction["kind"], string> = {
  "person-name": "Name",
  "ssn": "SSN",
  "email": "Email",
  "phone": "Phone number",
  "street-address": "Street address",
  "postal-code": "Postal code",
  "date-of-birth": "Date of birth",
  "other": "Other identifier"
};

function summarizeProtectedDetails(redactions: ProviderFacingPayloadRedaction[]) {
  const countsByKind = new Map<ProviderFacingPayloadRedaction["kind"], number>();

  for (const redaction of redactions) {
    countsByKind.set(redaction.kind, (countsByKind.get(redaction.kind) ?? 0) + 1);
  }

  return [
    "person-name",
    "ssn",
    "email",
    "phone",
    "street-address",
    "postal-code",
    "date-of-birth",
    "other"
  ].flatMap((kind) => {
    const count = countsByKind.get(kind as ProviderFacingPayloadRedaction["kind"]) ?? 0;

    if (count === 0) {
      return [];
    }

    const label = protectedDetailKindLabels[kind as ProviderFacingPayloadRedaction["kind"]];
    return [`${label}${count === 1 ? "" : "s"} (${count})`];
  });
}

const auditEventKindLabels: Record<string, string> = {
  "workspace-created": "Return started",
  "documents-ingested": "Documents uploaded",
  "document-removed": "Document removed",
  "workspace-cleared": "Return reset",
  "interview-answered": "Question answered",
  "interview-reopened": "Question reopened"
};

function formatAuditEventKindLabel(kind: string) {
  return auditEventKindLabels[kind] ?? kind;
}

const returnStatusLabels: Record<string, string> = {
  "empty": "Empty",
  "ready-for-interview": "Ready to continue",
  "needs-review": "Needs review",
  "awaiting-interview": "Questions remaining",
  "ready-to-recompute": "Ready to review"
};

function formatStatusLabel(status: string) {
  return returnStatusLabels[status] ?? formatPillLabel(status);
}

function formatPillLabel(value: string) {
  return value.replace(/-/g, " ");
}

function formatUploadedDocumentHeadline(uploadedDocumentCount: number, guidedDocumentCount: number) {
  if (guidedDocumentCount === 0) {
    return `${uploadedDocumentCount} document${uploadedDocumentCount === 1 ? "" : "s"} uploaded`;
  }

  if (uploadedDocumentCount === 0) {
    return "Guided answers synced";
  }

  return `${uploadedDocumentCount} upload${uploadedDocumentCount === 1 ? "" : "s"} + guided answers synced`;
}

function formatStoredDocumentSummary(
  uploadedDocumentCount: number,
  storageMode: ReturnWorkspaceRecord["storageMode"]
) {
  return `${uploadedDocumentCount} uploaded document${uploadedDocumentCount === 1 ? "" : "s"} ${
    storageMode === "hosted-postgres"
      ? "processed for this device and reduced to a hosted workspace shell"
      : "stored locally"
  }`;
}

function formatDocumentStatusMessage(
  uploadedDocumentCount: number,
  guidedDocumentCount: number,
  storageMode: ReturnWorkspaceRecord["storageMode"]
) {
  if (uploadedDocumentCount > 0) {
    return formatStoredDocumentSummary(uploadedDocumentCount, storageMode);
  }

  if (guidedDocumentCount > 0) {
    return "Guided answers synced from the interview.";
  }

  return "No uploads yet.";
}

const defaultPartnerReviewConsent: PartnerReviewConsentDraft = {
  shareRedactedDataWithPartner: false,
  acknowledgeSoftwareOnlyService: false,
  acknowledgeSeparateProfessionalEngagement: false
};

function jumpToPanel(panelId: string) {
  document.getElementById(panelId)?.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });
}

function resolveUiErrorMessage(error: unknown, fallbackMessage: string) {
  return error instanceof Error && error.message.trim().length > 0
    ? error.message
    : fallbackMessage;
}

function resolveProviderSummaryErrorMessage(error: unknown) {
  if (error instanceof ProviderWorkspaceRequestError) {
    if (error.code === "auth_required") {
      return "Sign in and choose a paid plan to use the AI summary.";
    }

    if (error.code === "paid_plan_required") {
      return "The AI summary is available on paid hosted plans only.";
    }

    if (error.code === "ai_budget_exhausted") {
      return "Your included AI helper budget is exhausted. Buy more AI credits in Billing to continue.";
    }

    if (error.code === "ai_provider_unavailable") {
      return "The AI summary provider is not configured right now.";
    }
  }

  return resolveUiErrorMessage(error, "Could not generate the AI summary. Please try again.");
}

const filingPackFileLabels: Record<string, string> = {
  "00-manifest.json": "Download manifest",
  "01-return-summary.json": "Return summary",
  "02-supporting-forms.json": "Supporting forms data",
  "03-checklist.json": "Completion checklist",
  "04-filing-instructions.txt": "Filing instructions",
  "05-missing-items-memo.txt": "Items needing attention",
  "06-unsupported-situations.txt": "Situations to review outside this product",
  "07-audit-trail.json": "Activity log"
};
const draft2026FileLabels: Record<string, string> = {
  "02-supporting-forms.json": "Supporting-form index",
  "04-filing-instructions.txt": "Filing availability notes"
};

function formatFilingPackFileName(path: string, is2026DraftBundle: boolean) {
  const yearLabel = is2026DraftBundle ? draft2026FileLabels[path] : undefined;
  return yearLabel ?? filingPackFileLabels[path] ?? path;
}

function triggerBrowserDownload(fileName: string, contents: BlobPart | readonly BlobPart[], mediaType: string) {
  const blobParts = Array.isArray(contents) ? contents : [contents];
  const objectUrl = window.URL.createObjectURL(new Blob(blobParts, {
    type: mediaType
  }));
  const link = document.createElement("a");

  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    window.URL.revokeObjectURL(objectUrl);
  }, 0);
}

function resolveDownloadFileName(
  headers: Headers,
  fallbackFileName: string
) {
  const contentDisposition = headers.get("content-disposition");
  const fileNameMatch = contentDisposition?.match(/filename="?([^"]+)"?/i);

  return fileNameMatch?.[1] ?? fallbackFileName;
}

const PrivateOhioSeniorRetireePaperCopy = dynamic(() => import("./private-ohio-senior-retiree-paper-copy").then(module => module.PrivateOhioSeniorRetireePaperCopy));
const PrivateSocialSecurityOnlyPaperCopy = dynamic(() => import("./private-social-security-only-paper-copy")
  .then(module => module.PrivateSocialSecurityOnlyPaperCopy));
const PrivateSeniorRetireePaperCopy = dynamic(() => import("./private-senior-retiree-paper-copy").then(module => module.PrivateSeniorRetireePaperCopy));
const PrivateFederalPaperCopy = dynamic(() => import("./private-federal-paper-copy").then(module => module.PrivateFederalPaperCopy));
const OhioW2PaperCopy = dynamic(() => import("./ohio-w2-paper-copy").then(module => module.OhioW2PaperCopy));
const PennsylvaniaW2PaperCopy = dynamic(() => import("./pennsylvania-w2-paper-copy").then(module => module.PennsylvaniaW2PaperCopy));

export function ReturnWorkspaceScreen({
  workspaceId,
  createIfMissing = false,
  deploymentMode,
  privatePaperRehearsal = false
}: {
  workspaceId: string;
  createIfMissing?: boolean;
  deploymentMode: WorkspaceDeploymentMode;
  privatePaperRehearsal?: boolean;
}) {
  const [{ workspace, workspaceRevision, ownerScopeKey, hasPrivateSnapshot }, setWorkspaceSnapshot] = useState<{
    workspace: ReturnWorkspaceRecord | null;
    workspaceRevision: string | null;
    ownerScopeKey: string | null;
    hasPrivateSnapshot: boolean;
  }>({ workspace: null, workspaceRevision: null, ownerScopeKey: null, hasPrivateSnapshot: false });
  const [workspaceLookupComplete, setWorkspaceLookupComplete] = useState(false);
  const [workspaceAvailability, setWorkspaceAvailability] = useState<"ready" | "owner-required">("ready");
  const [effectiveDeploymentMode, setEffectiveDeploymentMode] = useState<WorkspaceDeploymentMode>(deploymentMode);
  const [storageMessage, setStorageMessage] = useState<string | null>(null);
  const [hostedLocalSaveFailed, setHostedLocalSaveFailed] = useState(false);
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [providerSummaryRun, setProviderSummaryRun] = useState<ProviderSummaryRun | null>(null);
  const [providerSummaryPending, setProviderSummaryPending] = useState(false);
  const [providerSummaryError, setProviderSummaryError] = useState<string | null>(null);
  const [filledReturnPending, setFilledReturnPending] = useState(false);
  const [partnerReviewConsent, setPartnerReviewConsent] = useState<PartnerReviewConsentDraft>(
    defaultPartnerReviewConsent
  );
  const [partnerReviewDownloadRun, setPartnerReviewDownloadRun] = useState<PartnerReviewDownloadRun | null>(null);
  const [guidedResumeSectionId, setGuidedResumeSectionId] = useState<InterviewSectionId | null>(null);
  const [guidedMode, setGuidedModeRaw] = useState(() => {
    const browserStorage = getBrowserStorage();
    return deploymentMode === "self-host" && browserStorage ? readGuidedModePreference(browserStorage, workspaceId) : true;
  });
  function setGuidedMode(value: boolean) {
    const browserStorage = getBrowserStorage();

    if (browserStorage) {
      if (localWorkspaceEditingEnabled && workspace) {
        try {
          requireCurrentLocalWorkspace(browserStorage, workspace);
        } catch (error) {
          setStorageMessage(resolveUiErrorMessage(error, "Could not change guided mode."));
          return;
        }
      }
      if (localWorkspaceEditingEnabled) browserStorage.setItem(getWorkspaceGuidedModeStorageKey(workspaceId), String(value));
      else if (ownerScopeKey) browserStorage.setItem(hostedGuidedModeKey(ownerScopeKey, workspaceId), String(value));
    }
    setGuidedModeRaw(value);
  }
  const localWorkspaceEditingEnabled = effectiveDeploymentMode === "self-host";
  const documentCacheWorkspaceId = localWorkspaceEditingEnabled ? workspaceId
    : ownerScopeKey ? hostedDocumentCacheId(ownerScopeKey, workspaceId) : null;
  const guidedDraft = useMemo(() => localWorkspaceEditingEnabled ? workspaceId
    : ownerScopeKey && workspaceRevision ? hostedGuidedDraftId(ownerScopeKey, workspaceId, workspaceRevision) : null,
  [localWorkspaceEditingEnabled, ownerScopeKey, workspaceId, workspaceRevision]);

  const nextGuidedFlowState = useMemo(() => {
    if (guidedMode || !workspace || workspace.id !== workspaceId || !guidedDraft) return null;
    const browserStorage = getBrowserStorage();
    return browserStorage ? loadGuidedFlowState(browserStorage, guidedDraft) : null;
  }, [guidedDraft, guidedMode, workspace, workspaceId]);
  const jointDividendOriginalReady = useJointWageDividendOriginalReady(
    nextGuidedFlowState?.sectionData.review?.ordinary2026JointWageDividend, documentCacheWorkspaceId,
  );
  const socialSecurityOriginalVerified = useSocialSecurityOnlyOriginalVerified(nextGuidedFlowState, documentCacheWorkspaceId);

  const advancedGuidedReview = useMemo(() => {
    if (!workspace || !nextGuidedFlowState) return null;

    const issues = collectGuidedReviewIssues(nextGuidedFlowState);
    const { filingStatus } = nextGuidedFlowState.segmentation;
    let fallbackPreview: RefundTickerPreviewData | null = null;
    let provisionalDocumentConflict: string | null = null;
    const allowsGuidedFallback = workspace.returnSummary.status === "ready-to-recompute" || workspace.returnSummary.status === "awaiting-interview";
    if (!workspace.enginePreview
      && (allowsGuidedFallback || hasGuided2026SeniorRetireeIncome(nextGuidedFlowState) ||
        hasGuided2026SocialSecurityOnlyIncome(nextGuidedFlowState) || hasGuided2026JointWageDividendIncome(nextGuidedFlowState))
      && workspace.returnSummary.targetTaxYear !== null
      && nextGuidedFlowState.taxYear === workspace.returnSummary.targetTaxYear
      && filingStatus !== null
    ) {
      const guidedPreview = computeGuidedPreview(nextGuidedFlowState);
      const provisional = guidedPreview?.provisionalFederal;
      if (provisional?.jointWageDividend) {
        if (!jointDividendOriginalReady || hasConflicting2026JointWageDividendDocuments(nextGuidedFlowState, workspace.documents)) {
          provisionalDocumentConflict = provisionalJointDividendDocumentHold;
        }
      } else if (provisional?.socialSecurityOnly) {
        provisionalDocumentConflict = socialSecurityOnlyDocumentHold(nextGuidedFlowState, workspace.documents, socialSecurityOriginalVerified);
      } else if (provisional && hasConflictingProvisionalRetirementDocuments(workspace.documents)) {
        provisionalDocumentConflict = provisionalRetirementDocumentHold;
      }
      if (guidedPreview && !provisionalDocumentConflict && (allowsGuidedFallback || guidedPreview.provisionalFederal)) fallbackPreview = {
        filingStatus: mapFilingStatus(filingStatus),
        taxYear: workspace.returnSummary.targetTaxYear,
        filingState: nextGuidedFlowState.segmentation.stateCode ?? undefined,
        ...(guidedPreview.provisionalFederal && { provisionalFederal: guidedPreview.provisionalFederal }),
        metrics: {
          totalIncome: guidedPreview.totalIncome,
          agi: guidedPreview.agi,
          taxableIncome: guidedPreview.taxableIncome,
          totalTax: guidedPreview.totalTax,
          totalPayments: guidedPreview.totalPayments,
          refund: guidedPreview.refund,
          amountOwed: guidedPreview.amountOwed
        },
        separateStateReturns:isSeparateStatePreview(guidedPreview.state)?guidedPreview.state:undefined,
        paNonpayableRefund: isSeparateStatePreview(guidedPreview.state) ? undefined : guidedPreview.state?.paNonpayableRefund,
        stateMetrics: guidedPreview.state&&!isSeparateStatePreview(guidedPreview.state)
          ? {
              stateCode: guidedPreview.state.stateCode,
              stateTax: guidedPreview.state.stateTax,
              totalPayments: guidedPreview.state.stateWithholding,
              refund: guidedPreview.state.stateRefund,
              amountOwed: guidedPreview.state.stateAmountOwed
            }
          : undefined
      };
    }
    return { state: nextGuidedFlowState, issues, fallbackPreview, provisionalDocumentConflict };
  }, [jointDividendOriginalReady, nextGuidedFlowState, socialSecurityOriginalVerified, workspace]);
  const persistedGuidedFlowState = advancedGuidedReview?.state ?? null;
  const guidedFallbackPreview = advancedGuidedReview?.fallbackPreview ?? null;
  const guidedReviewIssues = advancedGuidedReview?.issues ?? [];
  const getTaxExplanationInput = useCallback(() => {
    if (persistedGuidedFlowState?.phase !== "complete" || persistedGuidedFlowState.taxYear !== 2025) return null;
    try {
      const parsed = TaxYearInputSchema.safeParse(buildTaxInputFromGuidedData(persistedGuidedFlowState));
      return parsed.success ? parsed.data : null;
    } catch { return null; }
  }, [persistedGuidedFlowState]);

  function setWorkspace(localWorkspace: ReturnWorkspaceRecord) {
    setWorkspaceSnapshot({ workspace: localWorkspace, workspaceRevision: null, ownerScopeKey: null, hasPrivateSnapshot: false });
  }

  useEffect(() => {
    setEffectiveDeploymentMode(deploymentMode);
  }, [deploymentMode]);

  useEffect(() => {
    const browserStorage = getBrowserStorage();
    if (!browserStorage) return;
    if (localWorkspaceEditingEnabled) setGuidedModeRaw(readGuidedModePreference(browserStorage, workspaceId));
    else if (ownerScopeKey) setGuidedModeRaw(browserStorage.getItem(hostedGuidedModeKey(ownerScopeKey, workspaceId)) !== "false");
  }, [localWorkspaceEditingEnabled, ownerScopeKey, workspaceId]);


  async function persistHostedWorkspace(nextWorkspace: ReturnWorkspaceRecord, resetGuided = false) {
    const browserStorage = requireBrowserStorage();
    const { adapter, workspace: savedWorkspace, workspaceRevision: savedRevision, localMirrorSaved } = await savePersistedWorkspace({
      deploymentMode: effectiveDeploymentMode,
      workspace: nextWorkspace,
      workspaceRevision,
      ownerScopeKey,
      browserStorage
    });

    let draftSaved = true;
    if (ownerScopeKey && workspaceRevision && savedRevision) {
      try {
        if (resetGuided) {
          clearHostedWorkspaceBrowserState(browserStorage, ownerScopeKey, workspaceId, workspaceRevision);
        } else {
          advanceHostedGuidedDraft(browserStorage, ownerScopeKey, workspaceId, workspaceRevision, savedRevision);
        }
      } catch {
        draftSaved = false;
      }
    }
    setWorkspaceAvailability(adapter.availability);
    setWorkspaceSnapshot({ workspace: savedWorkspace, workspaceRevision: savedRevision,
      ownerScopeKey: adapter.ownerScope?.scopeKey ?? null, hasPrivateSnapshot: true });
    setHostedLocalSaveFailed(!localMirrorSaved || !draftSaved);
    return savedWorkspace;
  }

  useEffect(() => {
    void (async () => {
      try {
        const browserStorage = requireBrowserStorage();

        if (
          deploymentMode === "hosted"
          && process.env.NODE_ENV !== "production"
          && isLoopbackHostname(window.location.hostname)
        ) {
          const { getWorkspace: getLocalWorkspace } = await import("@/lib/workspace-storage");
          const localWorkspace = getLocalWorkspace(browserStorage, workspaceId);

          if (localWorkspace) {
            setEffectiveDeploymentMode("self-host");
            setWorkspaceAvailability("ready");
            setWorkspace(reconcileWorkspaceGuidedState(localWorkspace, loadGuidedFlowState(browserStorage, workspaceId)));
            setWorkspaceLookupComplete(true);
            setStorageMessage(null);

            if (createIfMissing) {
              window.history.replaceState(null, "", `/returns/${workspaceId}`);
            }

            return;
          }
        }

        const localDraftRead = deploymentMode === "self-host" ? createLocalWorkspaceDraftRead(browserStorage, workspaceId) : undefined;
        const { adapter, workspace: nextWorkspace, workspaceRevision: nextRevision, localMirrorMatched } = await loadPersistedWorkspace({
          deploymentMode,
          browserStorage,
          workspaceId,
          createIfMissing
        }, localDraftRead);

        setEffectiveDeploymentMode(deploymentMode);
        setWorkspaceAvailability(adapter.availability);
        const nextOwnerScopeKey = adapter.ownerScope?.scopeKey ?? null;
        const draft = deploymentMode === "self-host" ? workspaceId : nextOwnerScopeKey && nextRevision
          ? hostedGuidedDraftId(nextOwnerScopeKey, workspaceId, nextRevision) : null;
        const workspaceWithDraft = nextWorkspace ? (localDraftRead
          ? localDraftRead.reconcileLatest(nextWorkspace)
          : reconcileWorkspaceGuidedState(nextWorkspace, draft ? loadGuidedFlowState(browserStorage, draft) : null)) : null;
        setWorkspaceSnapshot({
          workspace: workspaceWithDraft,
          workspaceRevision: nextRevision,
          ownerScopeKey: nextOwnerScopeKey,
          hasPrivateSnapshot: localMirrorMatched,
        });
        setWorkspaceLookupComplete(true);
        setStorageMessage(
          adapter.availability === "owner-required"
            ? "Sign in to load your saved return."
            : null
        );

        if (nextWorkspace && createIfMissing) {
          window.history.replaceState(null, "", `/returns/${workspaceId}`);
        }
      } catch (error) {
        setWorkspaceLookupComplete(true);
        setStorageMessage(
          deploymentMode === "hosted"
            ? resolveUiErrorMessage(
                error,
                "Could not connect to the server. Please try again later."
              )
            : "Browser storage is unavailable in this environment."
        );
      }
    })();
  }, [createIfMissing, deploymentMode, workspaceId]);

  useEffect(() => {
    if (!workspace) {
      return;
    }

    setAnswerDrafts(
      Object.fromEntries(
        workspace.seededReturn.interviewQuestions.map((question) => [
          question.id,
          question.answerText ?? ""
        ])
      )
    );
  }, [workspace]);

  useEffect(() => {
    setProviderSummaryRun(null);
    setProviderSummaryPending(false);
    setProviderSummaryError(null);
    setPartnerReviewConsent(defaultPartnerReviewConsent);
    setPartnerReviewDownloadRun(null);
  }, [workspace?.updatedAt]);

  async function uploadFiles(files: File[], guidedTaxYear?: number | null) {
    if (files.length === 0) {
      return "";
    }

    try {
      if (!workspace) throw new Error(localWorkspaceEditingEnabled ? "Reopen this return to upload documents." : "Sign in to upload documents.");
      const browserStorage = localWorkspaceEditingEnabled ? requireBrowserStorage() : null;
      if (browserStorage) requireCurrentLocalWorkspace(browserStorage, workspace);
      const preparedFiles = await prepareUploadableFiles(files);

      if (!browserStorage) {
        if (!documentCacheWorkspaceId || !workspaceRevision) throw new Error("Reopen your saved return before uploading documents.");
        const savedWorkspace = await ingestHostedDocumentFiles(workspace, preparedFiles, files, documentCacheWorkspaceId, persistHostedWorkspace, guidedTaxYear);
        const message = `${savedWorkspace.summary.totalDocuments} documents processed. Raw files stay local and are not stored in durable hosted storage.`;

        setStorageMessage(message);
        return message;
      }

      const nextWorkspace = await ingestLocalDocumentFiles(browserStorage, workspace, preparedFiles, files, guidedTaxYear);
      const message = `${nextWorkspace.summary.totalDocuments} docs stored locally.`;

      setWorkspace(nextWorkspace);
      setStorageMessage(message);
      return message;
    } catch (error) {
      const message = resolveUiErrorMessage(error, "Could not save the uploaded document. Please try again.");
      setStorageMessage(message);
      throw new Error(message, { cause: error });
    }
  }

  function syncUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);

    if (files.length === 0) {
      return;
    }

    void uploadFiles(files).catch(() => {
      // `uploadFiles` already records a user-facing message for the failure path.
    }).finally(() => {
      event.target.value = "";
    });
  }

  function resetWorkspaceUi() {
    setAnswerDrafts({}); setProviderSummaryRun(null); setProviderSummaryError(null);
    setGuidedResumeSectionId(null); setGuidedModeRaw(false);
    setPartnerReviewConsent(defaultPartnerReviewConsent); setPartnerReviewDownloadRun(null);
  }

  function resetWorkspace() {
    if (!localWorkspaceEditingEnabled) {
      if (!workspace) {
        setStorageMessage("Sign in to manage your return.");
        return;
      }

      void (async () => {
        try {
          if (!documentCacheWorkspaceId || !workspaceRevision) throw new Error("Reopen your saved return before resetting it.");
          await persistHostedWorkspace(clearWorkspaceRecord(workspace), true);
          await deleteCachedWorkspaceDocumentFiles(documentCacheWorkspaceId, workspace.documents.map(document => document.id),
            undefined, { includePrivateFilingAttachments: true });
          resetWorkspaceUi();
          setStorageMessage("Return reset.");
        } catch (error) {
          setStorageMessage(resolveUiErrorMessage(error, "Could not reset the return. Please try again."));
        }
      })();
      return;
    }

    void (async () => {
      try {
        const nextWorkspace = await resetLocalWorkspaceFiles(requireBrowserStorage(), workspaceId);
        resetWorkspaceUi();
        setWorkspace(nextWorkspace);
        setStorageMessage("Return reset.");
      } catch {
        setStorageMessage("Could not reset the return. Please try again.");
      }
    })();
  }

  function removeWorkspaceDocument(documentId: string, documentLabel: string) {
    const draft = persistedGuidedFlowState?.federalOrdinaryPaperDraft;
    const removedConfirmedMarketplaceStatement = persistedGuidedFlowState?.taxYear === 2026
      && Boolean(draft?.confirmation) && draft?.marketplaceAttachment?.documentId === documentId;
    const removedMessage = removedConfirmedMarketplaceStatement
      ? "Removed the confirmed Form 1095-A. Upload the original statement and confirm it again in the guided interview to restore the Marketplace estimate."
      : `Removed ${documentLabel}.`;
    if (!localWorkspaceEditingEnabled) {
      if (!workspace) {
        setStorageMessage("Sign in to manage your documents.");
        return;
      }

      void (async () => {
        try {
          if (!documentCacheWorkspaceId || !workspaceRevision) throw new Error("Reopen your saved return before removing documents.");
          await persistHostedWorkspace(removeDocumentFromWorkspace(workspace, documentId));
          await deleteCachedWorkspaceDocumentFiles(documentCacheWorkspaceId, [documentId]);
          setStorageMessage(removedMessage);
        } catch (error) {
          setStorageMessage(resolveUiErrorMessage(error, "Could not remove the document. Please try again."));
        }
      })();
      return;
    }

    void (async () => {
      try {
        const nextWorkspace = await removeLocalDocumentFile(requireBrowserStorage(), workspaceId, documentId);
        setWorkspace(nextWorkspace);
        setStorageMessage(removedMessage);
      } catch {
        setStorageMessage("Could not remove the document. Please try again.");
      }
    })();
  }

  async function confirmDocumentYear(documentId: string, year: number | null) {
    if (!workspace) throw new Error("The return is not available.");
    if (localWorkspaceEditingEnabled) {
      setWorkspace(confirmLocalDocumentTaxYear(requireBrowserStorage(), workspaceId, documentId, year));
    } else {
      await persistHostedWorkspace(confirmWorkspaceDocumentTaxYear(workspace, documentId, year));
    }
    setStorageMessage("Document year saved. Review the related answers again.");
  }

  function markInterviewQuestionAnswered(
    questionId: ReturnWorkspaceRecord["seededReturn"]["interviewQuestions"][number]["id"],
    prompt: string,
    answerText: string
  ) {
    const normalizedAnswer = answerText.trim();

    if (normalizedAnswer.length === 0) {
      setStorageMessage(`Please enter your answer before saving: ${prompt}`);
      return;
    }

    if (!localWorkspaceEditingEnabled) {
      if (!workspace) {
        setStorageMessage("Sign in to save your answers.");
        return;
      }

      void (async () => {
        try {
          await persistHostedWorkspace(
            answerWorkspaceInterviewQuestion(workspace, questionId, normalizedAnswer)
          );
          setStorageMessage(`Answer saved: ${prompt}`);
        } catch (error) {
          setStorageMessage(resolveUiErrorMessage(error, "Could not save your answer. Please try again."));
        }
      })();
      return;
    }

    try {
      if (!workspace) throw new Error("Open the return before saving your answer.");
      const nextWorkspace = answerInterviewQuestion(
        requireBrowserStorage(),
        workspace,
        questionId,
        normalizedAnswer
      );
      setWorkspace(nextWorkspace);
      setStorageMessage(`Answer saved: ${prompt}`);
    } catch (error) {
      setStorageMessage(resolveUiErrorMessage(error, "Could not save your answer. Please try again."));
    }
  }

  function reopenInterviewPrompt(
    questionId: ReturnWorkspaceRecord["seededReturn"]["interviewQuestions"][number]["id"],
    prompt: string
  ) {
    if (!localWorkspaceEditingEnabled) {
      if (!workspace) {
        setStorageMessage("Sign in to edit your answers.");
        return;
      }

      void (async () => {
        try {
          await persistHostedWorkspace(reopenWorkspaceInterviewQuestion(workspace, questionId));
          setStorageMessage(`Reopened question: ${prompt}`);
        } catch (error) {
          setStorageMessage(resolveUiErrorMessage(error, "Could not save your answer. Please try again."));
        }
      })();
      return;
    }

    try {
      if (!workspace) throw new Error("Open the return before editing your answers.");
      const nextWorkspace = reopenInterviewQuestion(requireBrowserStorage(), workspace, questionId);
      setWorkspace(nextWorkspace);
      setStorageMessage(`Reopened question: ${prompt}`);
    } catch (error) {
      setStorageMessage(resolveUiErrorMessage(error, "Could not update the question. Please try again."));
    }
  }

  async function runProviderSummary() {
    if (!workspace) {
      return;
    }

    setProviderSummaryPending(true);
    setProviderSummaryError(null);

    try {
      const result = await requestProviderWorkspace(workspace, localWorkspaceEditingEnabled
        ? { workspaceStorageModeOverride: "local-browser" }
        : { expectedHostedOwnerScopeKey: ownerScopeKey });
      setProviderSummaryRun({
        requestId: result.request.requestId,
        response: result.response,
        redactions: result.request.redactions
      });
    } catch (error) {
      setProviderSummaryError(resolveProviderSummaryErrorMessage(error));
    } finally {
      setProviderSummaryPending(false);
    }
  }

  function downloadFilingPack() {
    if (!workspace) {
      return;
    }

    try {
      const filingPackDownload = buildWorkspaceFilingPackDownload(workspace);
      triggerBrowserDownload(
        filingPackDownload.fileName,
        filingPackDownload.contents,
        "application/json"
      );
      setStorageMessage(`Downloaded ${filingPackDownload.fileName} to your local device.`);
    } catch {
      setStorageMessage("Could not generate your completed return. Please try again.");
    }
  }

  async function downloadFilledReturnPdf() {
    if (!workspace) {
      return;
    }

    setFilledReturnPending(true);

    try {
      const guidedFlowState = guidedFlowForReviewPdfRequest(persistedGuidedFlowState);
      const response = await fetch("/api/workspace/filled-return", {
        method: "POST",
        headers: {
          "content-type": "application/json"
        },
        body: JSON.stringify({ workspace, guidedFlowState })
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => null) as { error?: unknown } | null;
        throw new Error(
          typeof payload?.error === "string"
            ? payload.error
            : "Could not generate your filled return PDF."
        );
      }

      const fileName = resolveDownloadFileName(
        response.headers,
        `${workspace.id}-review-return.pdf`
      );
      const includedForms = response.headers
        .get("X-Tax-Engine-Included-Forms")
        ?.split(",")
        .filter(Boolean) ?? [];
      const contents = new Uint8Array(await response.arrayBuffer());

      triggerBrowserDownload(fileName, contents, "application/pdf");
      setStorageMessage(
        includedForms.length > 0
          ? `Downloaded ${fileName} as an experimental reference packet with ${includedForms.length} filled tax form${includedForms.length === 1 ? "" : "s"}. Review the cover page warnings before relying on it.`
          : `Downloaded ${fileName} as an experimental reference packet. Review the cover page warnings before relying on it.`
      );
    } catch (error) {
      setStorageMessage(
        resolveUiErrorMessage(
          error,
          "Could not generate your filled return PDF. Please try again."
        )
      );
    } finally {
      setFilledReturnPending(false);
    }
  }

  function setPartnerReviewConsentField(
    field: keyof PartnerReviewConsentDraft,
    value: boolean
  ) {
    setPartnerReviewConsent((current) => ({
      ...current,
      [field]: value
    }));
  }

  function downloadPartnerReviewBundle() {
    if (!workspace) {
      return;
    }

    if (
      !partnerReviewConsent.shareRedactedDataWithPartner
      || !partnerReviewConsent.acknowledgeSoftwareOnlyService
      || !partnerReviewConsent.acknowledgeSeparateProfessionalEngagement
    ) {
      setStorageMessage("Please check all acknowledgment boxes before downloading the review bundle.");
      return;
    }

    try {
      const requestDownload = buildProviderPartnerReviewRequestDownload(workspace, {
        consent: {
          ...partnerReviewConsent,
          capturedAt: new Date().toISOString()
        }
      });

      triggerBrowserDownload(
        requestDownload.fileName,
        requestDownload.contents,
        "application/json"
      );
      setPartnerReviewDownloadRun({
        requestId: requestDownload.bundle.requestId,
        requestedAt: requestDownload.bundle.requestedAt,
        fileName: requestDownload.fileName,
        replacementCount: requestDownload.bundle.replacementCount,
        redactions: requestDownload.bundle.redactions
      });
      setStorageMessage(`Downloaded ${requestDownload.fileName} to your local device.`);
    } catch (error) {
      setStorageMessage(
        resolveUiErrorMessage(
          error,
          "Could not generate the review bundle. Please try again."
        )
      );
    }
  }

  if (!workspace && !workspaceLookupComplete) {
    return (
      <div className="workspace-grid">
        <section className="hero">
          <p className="hero-kicker">TAX RETURN</p>
          <h1>Loading your return...</h1>
          <p className="hero-copy">{storageMessage ?? "One moment while we load your tax return."}</p>
        </section>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="workspace-grid">
      <section className="hero">
        <p className="hero-kicker">TAX RETURN</p>
        <h1>
          {effectiveDeploymentMode === "hosted" && workspaceAvailability === "owner-required"
            ? "Sign in to access this return."
              : `Return ${workspaceId} is not saved locally.`}
          </h1>
          <p className="hero-copy">
            {effectiveDeploymentMode === "hosted" && workspaceAvailability === "owner-required"
              ? "Sign in to your account to load your saved returns."
              : "Start a new return from the home page, or create this one now and continue here."}
          </p>
          <div className="hero-actions">
            {effectiveDeploymentMode === "self-host" ? (
              <Link className="utility-button workspace-link" href={`/returns/${workspaceId}?create=1`}>
                Create this return
              </Link>
            ) : (
              <Link className="utility-button workspace-link" href="/returns/new">
                Sign In
              </Link>
            )}
            <Link className="utility-button workspace-link" href="/">
              Back to My Returns
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const hostedLocalSaveWarning = hostedLocalSaveFailed ? (
    <p role="alert">The account copy was saved. This browser could not save the private local copy. Keep this page open until you have backed up your work.</p>
  ) : null;
  let hostedRecovery = null;
  if (ownerScopeKey && workspaceRevision) {
    if (hasPrivateSnapshot) {
      hostedRecovery = <WorkspaceRecoveryControls workspaceId={workspaceId} hosted={{ ownerScopeKey, current: { workspace, revision: workspaceRevision } }} />;
    } else if (!createIfMissing) {
      hostedRecovery = (
        <section className="panel" aria-label="Restore private return details">
          <p className="answer-note">This browser could not load the private copy of this hosted return.</p>
          <WorkspaceRecoveryControls />
        </section>
      );
    }
  }

  if (guidedMode) {
    return (
      <div className="workspace-grid">
        {hostedLocalSaveWarning}
        {hostedRecovery}
        <GuidedInterviewShell
          workspace={workspace}
          guidedDraft={guidedDraft}
          privatePaperRehearsal={privatePaperRehearsal}
          documentCacheWorkspaceId={documentCacheWorkspaceId}
          documentAnalysisOwnerScopeKey={localWorkspaceEditingEnabled ? undefined : ownerScopeKey}
          beforeGuidedWrite={localWorkspaceEditingEnabled ? () => {
            requireCurrentLocalWorkspace(requireBrowserStorage(), workspace);
          } : undefined}
          onExitGuided={() => {
            setGuidedMode(false);
            setGuidedResumeSectionId(null);
          }}
          onUploadDocuments={uploadFiles}
          resumeSectionId={guidedResumeSectionId}
          onSyncToWorkspace={async (syntheticDocuments, factAnswers, guidedFlowState) => {
            if (localWorkspaceEditingEnabled) {
              setWorkspace(syncLocalGuidedFlowToWorkspace(requireBrowserStorage(), workspace, syntheticDocuments, factAnswers, guidedFlowState));
            } else {
              const synced = syncGuidedFlowToWorkspace(workspace, syntheticDocuments, factAnswers, guidedFlowState);
              await persistHostedWorkspace(synced);
            }
            setGuidedMode(false);
            setGuidedResumeSectionId(null);
          }}
        />
      </div>
    );
  }

  const auditTrailEntries = [...workspace.auditTrail].reverse();
  const documentsById = new Map(workspace.documents.map((document) => [document.id, document]));
  const structuredFactsById = new Map(workspace.structuredFacts.map((fact) => [fact.id, fact]));
  const pendingInterviewQuestionCount = workspace.seededReturn.interviewQuestions.filter(
    (question) => question.status === "pending"
  ).length;
  const pendingInterviewQuestions = workspace.seededReturn.interviewQuestions.filter(
    (question) => question.status === "pending"
  );
  const answeredInterviewCount = workspace.seededReturn.interviewQuestions.length
    - pendingInterviewQuestionCount;
  const pendingInterviewSummary = summarizePendingInterviewQuestions(workspace.seededReturn.interviewQuestions);
  const guidedCompletionStatus = summarizeWorkspaceGuidedCompletion(workspace.guidedCompletion);
  const unsupportedRoutes = buildWorkspaceUnsupportedRoutes(workspace);
  const partnerReviewRoute = unsupportedRoutes.find((route) => route.id === "partner-review-later") ?? null;
  const unsupportedTaxYear = hasUnsupportedTaxYear(workspace.returnSummary);
  const unsupportedTaxYearNotice = formatUnsupportedTaxYearNotice(workspace.returnSummary);
  const filingPackDownload = workspace.documents.length > 0 || persistedGuidedFlowState !== null
    ? buildWorkspaceFilingPackDownload(workspace)
    : null;
  const canPresentCompletedBundle = canPresentCompletedReturnDownload({
    returnSummary: workspace.returnSummary,
    guidedFlowState: persistedGuidedFlowState,
    pendingInterviewQuestionCount,
    guidedReviewIssueCount: guidedReviewIssues.length,
    hasEnginePreview: workspace.enginePreview !== null
  });
  const hasBlockingActions = hasBlockingWorkspaceActions(unsupportedRoutes, {
    pendingInterviewQuestionCount,
    guidedReviewIssueCount: guidedReviewIssues.length
  });
  const canDownloadFilledReturnPdf = persistedGuidedFlowState?.taxYear === 2025
    && workspace.returnSummary.targetTaxYear === 2025
    && workspace.returnSummary.taxYearState === "single";
  const filingPackPanelTitle = canPresentCompletedBundle ? "Return Bundle" : "Draft Return Bundle";
  const filingPackJumpLabel = canPresentCompletedBundle ? "Go to Return Bundle" : "Go to Draft Return Bundle";
  const is2026DraftBundle = workspace.returnSummary.targetTaxYear === 2026;
  const filingPackIntroCopy = is2026DraftBundle
    ? "Download the 2026 workspace summary, checklist and review notes as JSON. Filled tax forms and filing copies are unavailable for 2026."
    : canPresentCompletedBundle
      ? "Download a review PDF with taxpayer IDs removed, or save the workspace summary and audit notes as JSON. Filing exports are not yet qualified."
      : canDownloadFilledReturnPdf
        ? "You can download a review PDF after completing the required taxpayer facts. It is not a filing copy. Save the workspace summary and audit notes as JSON."
        : "Your return is not filing-ready yet. Download a local draft return bundle with the current forms data, checklist, and review notes.";
  const filingPackButtonLabel = canPresentCompletedBundle ? "Download Return Bundle (.json)" : "Download Draft Return Bundle (.json)";
  const missingItemsMemoIncluded = filingPackDownload?.filingPack.files.some(
    (file) => file.path === "05-missing-items-memo.txt"
  ) ?? false;
  const unsupportedNotesIncluded = filingPackDownload?.filingPack.files.some(
    (file) => file.path === "06-unsupported-situations.txt"
  ) ?? false;
  const modeState = buildDeploymentModeViewModel(effectiveDeploymentMode);
  const canGenerateProviderSummary = workspace.summary.totalDocuments > 0;
  const guidedSyntheticDocumentCount = countGuidedSyntheticDocuments(workspace.documents);
  const uploadedDocumentCount = countUploadedDocuments(workspace.documents);
  const uploadedSupportedDocumentCount = countUploadedSupportedDocuments(workspace.documents);
  const guidedSetupProgress = workspace.summary.totalDocuments === 0
    && workspace.seededReturn.status === "empty"
    ? summarizeGuidedSetupProgress(persistedGuidedFlowState)
    : null;
  const advancedStatusLabel = unsupportedTaxYear
    ? formatBlockedYearLabel(workspace.returnSummary)
    : canPresentCompletedBundle && !hasBlockingActions
      ? "Ready to review"
    : guidedCompletionStatus?.statusLabel
      ?? guidedSetupProgress?.statusLabel
      ?? formatStatusLabel(workspace.returnSummary.status);
  const advancedProgressLabel = guidedCompletionStatus?.progressLabel
    ?? guidedSetupProgress?.progressLabel
    ?? `${answeredInterviewCount}/${workspace.seededReturn.interviewQuestions.length} answered`;
  const heroProgressLabel = guidedCompletionStatus?.progressLabel
    ?? guidedSetupProgress?.progressLabel
    ?? pendingInterviewSummary?.progressLabel
    ?? "All current document questions answered";
  const uploadedDocumentHeadline = formatUploadedDocumentHeadline(
    uploadedDocumentCount,
    guidedSyntheticDocumentCount
  );
  const documentStatusMessage = formatDocumentStatusMessage(
    uploadedDocumentCount,
    guidedSyntheticDocumentCount,
    workspace.storageMode
  );
  const isReviewFocusedWorkspace = workspace.summary.totalDocuments > 0
    && pendingInterviewQuestionCount === 0
    && guidedReviewIssues.length === 0;
  const documentUploadTray = (
    <label className="upload-tray" htmlFor="upload-documents">
      <span className="upload-title">Upload your tax documents (W-2s, 1099s, etc.)</span>
      <span className="upload-copy">
        Supported formats: W-2, 1099-INT, 1099-DIV, 1099-B, 1099-R, 1099-SA,
        1099-NEC, and IRS training guides. Upload as PDF.
      </span>
      <input
        id="upload-documents"
        className="upload-input"
        type="file"
        accept="application/pdf"
        multiple
        onChange={syncUpload}
      />
    </label>
  );

  const checklistPanel = (
    <RetroShell title="Checklist" eyebrow="PROGRESS">
      <ul className="stack-list">
        {workspace.checklist.map((item) => {
          const itemLabel = item.id === "interview"
            && guidedCompletionStatus
            && pendingInterviewQuestionCount === 0
            ? "Review guided sections"
            : item.label;

          return (
            <li key={item.id}>
              <strong>[{formatPillLabel(item.status)}]</strong> {itemLabel}
            </li>
          );
        })}
      </ul>
    </RetroShell>
  );

  const actionNeededPanel = unsupportedRoutes.length > 0 ? (
    <RetroShell
      title={hasBlockingActions ? "Action Needed" : "Optional Follow-Ups"}
      eyebrow={hasBlockingActions ? "ATTENTION" : "NOTES"}
      panelId="workspace-next-action-router"
    >
      <p className="panel-text">
        {hasBlockingActions
          ? "Some items need your attention before your return can be finalized. Please review them in order."
          : "Review these advisory follow-ups and any uploaded documents that still need attention."}
      </p>
      <div className="route-grid section-heading">
        {unsupportedRoutes.map((route) => {
          const isGuidedReviewRoute = route.id === "continue-interview"
            && guidedCompletionStatus
            && pendingInterviewQuestionCount === 0;
          const routeTitle = isGuidedReviewRoute
            ? "Review guided sections"
            : route.id === "review-filing-pack" && canPresentCompletedBundle
              ? "Download your return bundle"
              : route.title;
          const routeDescription = isGuidedReviewRoute
            ? "Return to the guided interview and revisit the sections you skipped before relying on this return."
            : route.id === "review-filing-pack" && canPresentCompletedBundle
              ? "Download your return bundle. Advisory notes about uploaded documents are included in the export."
            : route.description;

          return (
            <article className="route-card" key={route.id}>
              <div className="document-card-top">
                <div>
                  <p className="summary-label">action</p>
                  <strong>{routeTitle}</strong>
                </div>
                <span className={`status-pill status-${route.urgency}`}>{route.urgency}</span>
              </div>
              <p className="route-summary">{routeDescription}</p>
              {route.reasons.length > 0 ? (
                <div className="trace-block section-heading">
                  <p className="trace-caption">Why this needs attention</p>
                  <ul className="stack-list route-reasons">
                    {route.reasons.map((reason) => (
                      <li key={`${route.id}:${reason}`}>{reason}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {route.relatedFactIds.length > 0 ? (
                <div className="trace-block section-heading">
                  <p className="trace-caption">Related items</p>
                  <ul className="trace-list" aria-label={`${routeTitle} related items`}>
                    {route.relatedFactIds.map((factId) => (
                      <li className="trace-chip" key={`${route.id}:${factId}`}>
                        {seededFactLabels[factId]}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {route.sourceDocumentIds.length > 0 ? (
                <div className="trace-block section-heading">
                  <p className="trace-caption">Related documents</p>
                  <ul className="trace-list" aria-label={`${routeTitle} related documents`}>
                    {formatDocumentTrace(route.sourceDocumentIds, documentsById).map((document) => (
                      <li className="trace-chip" key={`${route.id}:${document.id}`}>
                        {document.displayLabel}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {route.id === "continue-interview" ? (
                <div className="inline-actions">
                  <button
                    className="utility-button utility-button-small"
                    type="button"
                    onClick={() => {
                      jumpToPanel("workspace-interview-loop");
                    }}
                  >
                    {isGuidedReviewRoute ? "Review guided sections" : "Go to Questions"}
                  </button>
                </div>
              ) : null}
              {route.id === "review-filing-pack" ? (
                <div className="inline-actions">
                  <button
                    className="utility-button utility-button-small"
                    type="button"
                    onClick={() => {
                      jumpToPanel("workspace-filing-pack");
                    }}
                  >
                    {filingPackJumpLabel}
                  </button>
                </div>
              ) : null}
              {route.id === "partner-review-later" ? (
                <div className="inline-actions">
                  <button
                    className="utility-button utility-button-small"
                    type="button"
                    onClick={() => {
                      jumpToPanel("workspace-partner-review");
                    }}
                  >
                    Go to Outside Review Bundle
                  </button>
                </div>
              ) : null}
            </article>
          );
        })}
      </div>
    </RetroShell>
  ) : null;

  const filingPackPanel = (
    <RetroShell title={filingPackPanelTitle} eyebrow="DOWNLOAD" panelId="workspace-filing-pack">
      {filingPackDownload ? (
        <>
          <p className="panel-text">
            {filingPackIntroCopy}
          </p>
          <div className="summary-grid section-heading">
            <article className="summary-stat">
              <p className="summary-label">return status</p>
              <strong>{canPresentCompletedBundle ? "Ready to review" : formatStatusLabel(filingPackDownload.filingPack.manifest.returnStatus)}</strong>
            </article>
            <article className="summary-stat">
              <p className="summary-label">target tax year</p>
              <strong>{filingPackDownload.filingPack.manifest.targetTaxYear ?? "draft"}</strong>
            </article>
            <article className="summary-stat">
              <p className="summary-label">files included</p>
              <strong>{filingPackDownload.filingPack.files.length}</strong>
            </article>
            <article className="summary-stat">
              <p className="summary-label">stored on device</p>
              <strong>{filingPackDownload.filingPack.manifest.localOnly ? "yes" : "no"}</strong>
            </article>
          </div>
          {persistedGuidedFlowState && persistedGuidedFlowState.taxYear === workspace.returnSummary.targetTaxYear
            ? <OrdinaryW2FilingSummary state={persistedGuidedFlowState} workspace={workspace} cacheWorkspaceId={documentCacheWorkspaceId}
                privatePaperRehearsal={privatePaperRehearsal} /> : null}
          {privatePaperRehearsal && persistedGuidedFlowState && persistedGuidedFlowState.taxYear === workspace.returnSummary.targetTaxYear && <>
            {persistedGuidedFlowState.federalOrdinaryPaperDraft?.socialSecurityOnly?.confirmation && <PrivateSocialSecurityOnlyPaperCopy
              state={persistedGuidedFlowState} workspace={workspace} cacheWorkspaceId={documentCacheWorkspaceId} />}
            <PrivateSeniorRetireePaperCopy state={persistedGuidedFlowState} workspace={workspace} cacheWorkspaceId={documentCacheWorkspaceId} />
            <PrivateFederalPaperCopy state={persistedGuidedFlowState} workspace={workspace} cacheWorkspaceId={documentCacheWorkspaceId} />
            {persistedGuidedFlowState.taxYear === 2025 && persistedGuidedFlowState.segmentation.stateCode === "OH" && <>
              {persistedGuidedFlowState.sectionData["state-return"]?.ohioSeniorRetireeDistrict?.settlement?.confirmation
                ? <PrivateOhioSeniorRetireePaperCopy state={persistedGuidedFlowState} workspace={workspace} cacheWorkspaceId={documentCacheWorkspaceId} />
                : <OhioW2PaperCopy state={persistedGuidedFlowState} workspace={workspace} cacheWorkspaceId={documentCacheWorkspaceId} />}
            </>}
            {persistedGuidedFlowState.taxYear === 2025 && <PennsylvaniaW2PaperCopy state={persistedGuidedFlowState} workspace={workspace}
              cacheWorkspaceId={documentCacheWorkspaceId} templateURL="/api/workspace/paper-rehearsal-blank?year=2025&form=pa-40" />}
          </>}
          {persistedGuidedFlowState ? (
            <p className="answer-note">The JSON summary does not include your private guided answers. Use the encrypted recovery backup to save and restore those answers and original files.</p>
          ) : null}
          <div className="inline-actions">
            {canDownloadFilledReturnPdf ? (
              <button
                className="utility-button"
                type="button"
                onClick={() => {
                  void downloadFilledReturnPdf();
                }}
                disabled={filledReturnPending}
              >
                {filledReturnPending
                  ? "Generating Filled Return PDF..."
                  : canPresentCompletedBundle
                    ? "Download Review PDF"
                    : "Download Draft Filled Return PDF"}
              </button>
            ) : null}
            <button className="utility-button" type="button" onClick={downloadFilingPack}>
              {filingPackButtonLabel}
            </button>
          </div>
          {canDownloadFilledReturnPdf ? (
          <p className="answer-note">
            {canPresentCompletedBundle
                ? "Download an experimental reference PDF for the forms and reference summaries we currently generate. It is not filing-ready, may omit supporting schedules or e-file checks, and Social Security numbers are redacted by design."
                : "The filled PDF is an experimental draft based on your guided answers. Unsupported uploads, still-reviewed items, and some state output may appear only as reference summaries rather than official filled forms."}
          </p>
          ) : !is2026DraftBundle ? (
            <p className="answer-note">
              This download is a local JSON return bundle with supporting notes while the return is still in draft.
            </p>
          ) : null}
          {!canPresentCompletedBundle ? (
            <p className="answer-note">
              Review the unanswered items and checklist notes in this draft bundle before relying on it.
            </p>
          ) : null}
          <p className="document-meta section-heading">
            Included in your download:
          </p>
          <ul className="stack-list">
            {filingPackDownload.filingPack.files.map((file) => (
              <li key={file.path}>{formatFilingPackFileName(file.path, is2026DraftBundle)}</li>
            ))}
          </ul>
          {missingItemsMemoIncluded ? (
            <p className="answer-note">
              This download includes a note about items to review before you file.
            </p>
          ) : null}
          {unsupportedNotesIncluded ? (
            <p className="answer-note">
              Some parts of your return may need outside review. See the included notes.
            </p>
          ) : null}
        </>
      ) : (
        <p className="panel-text">
          Enter guided return facts or upload a document to generate your return bundle.
        </p>
      )}
    </RetroShell>
  );

  const partnerReviewPanel = partnerReviewRoute ? (
    <RetroShell
      title="Outside Review Bundle"
      eyebrow="OPTIONAL"
      panelId="workspace-partner-review"
    >
      <p className="panel-text">
        Download a summary bundle to share with a tax professional or other
        advisor you engage separately. Viva La Tax does not contact, assign,
        or supervise any reviewer for you.
      </p>
      <div className="summary-grid section-heading">
        <article className="summary-stat">
          <p className="summary-label">priority</p>
          <strong>{partnerReviewRoute.urgency}</strong>
        </article>
        <article className="summary-stat">
          <p className="summary-label">related documents</p>
          <strong>{partnerReviewRoute.sourceDocumentIds.length}</strong>
        </article>
        <article className="summary-stat">
          <p className="summary-label">reasons</p>
          <strong>{partnerReviewRoute.reasons.length}</strong>
        </article>
        <article className="summary-stat">
          <p className="summary-label">status</p>
          <strong>{partnerReviewDownloadRun ? "downloaded" : "awaiting consent"}</strong>
        </article>
      </div>
      <ul className="stack-list section-heading">
        <li>The review bundle is downloaded to your device only.</li>
        <li>Finding and contacting a reviewer is your responsibility.</li>
        <li>Sensitive information is redacted before anything leaves your device.</li>
      </ul>
      <div className="trace-block section-heading">
        <p className="trace-caption">Why outside review is recommended</p>
        <ul className="stack-list route-reasons">
          {partnerReviewRoute.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>
      <div className="trace-block section-heading">
        <p className="trace-caption">Consent acknowledgments</p>
        <ul className="stack-list consent-list">
          <li className="document-card">
            <label className="consent-toggle">
              <input
                type="checkbox"
                checked={partnerReviewConsent.shareRedactedDataWithPartner}
                onChange={(event) => {
                  setPartnerReviewConsentField(
                    "shareRedactedDataWithPartner",
                    event.target.checked
                  );
                }}
              />
              <span>I consent to share a redacted summary of my return with a tax professional for review.</span>
            </label>
          </li>
          <li className="document-card">
            <label className="consent-toggle">
              <input
                type="checkbox"
                checked={partnerReviewConsent.acknowledgeSoftwareOnlyService}
                onChange={(event) => {
                  setPartnerReviewConsentField(
                    "acknowledgeSoftwareOnlyService",
                    event.target.checked
                  );
                }}
              />
              <span>I understand this is a software tool and not a professional tax preparation service.</span>
            </label>
          </li>
          <li className="document-card">
            <label className="consent-toggle">
              <input
                type="checkbox"
                checked={partnerReviewConsent.acknowledgeSeparateProfessionalEngagement}
                onChange={(event) => {
                  setPartnerReviewConsentField(
                    "acknowledgeSeparateProfessionalEngagement",
                    event.target.checked
                  );
                }}
              />
              <span>I understand any professional review happens separately from this product after download.</span>
            </label>
          </li>
        </ul>
      </div>
      <div className="inline-actions">
        <button
          className="utility-button"
          type="button"
          onClick={downloadPartnerReviewBundle}
          disabled={
            !partnerReviewConsent.shareRedactedDataWithPartner
            || !partnerReviewConsent.acknowledgeSoftwareOnlyService
            || !partnerReviewConsent.acknowledgeSeparateProfessionalEngagement
          }
        >
          Download Review Bundle
        </button>
      </div>
      <p className="document-meta section-heading">
        Consent timestamp is captured when the download is generated.
      </p>
      {partnerReviewDownloadRun ? (
        <>
          <p className="answer-note">
            Downloaded {partnerReviewDownloadRun.fileName}. {partnerReviewDownloadRun.replacementCount} identifying details were automatically protected.
          </p>
          <p className="document-meta section-heading">
            request id: {partnerReviewDownloadRun.requestId}
          </p>
          <p className="document-meta">
            requested at: {partnerReviewDownloadRun.requestedAt}
          </p>
          <p className="panel-text section-heading">Protected detail types</p>
          {summarizeProtectedDetails(partnerReviewDownloadRun.redactions).length > 0 ? (
            <ul className="trace-list" aria-label="Protected identifying details">
              {summarizeProtectedDetails(partnerReviewDownloadRun.redactions).map((label) => (
                <li className="trace-chip" key={label}>
                  {label}
                </li>
              ))}
            </ul>
          ) : (
            <p className="document-meta">No identifying details were detected in your return bundle.</p>
          )}
        </>
      ) : null}
    </RetroShell>
  ) : null;

  return (
    <div className="workspace-grid">
      {hostedLocalSaveWarning}
      {hostedRecovery}
      <div className="guided-mode-toggle" style={{ justifyContent: "flex-start" }}>
        <button
          className="utility-button utility-button-small"
          type="button"
          onClick={() => setGuidedMode(true)}
        >
          Start guided interview
        </button>
      </div>

      <ReturnHelpDock
        workspace={workspace}
        mode="workspace"
        onUploadDocuments={uploadFiles}
        deploymentMode={effectiveDeploymentMode}
        expectedHostedOwnerScopeKey={localWorkspaceEditingEnabled ? undefined : ownerScopeKey}
        getTaxExplanationInput={persistedGuidedFlowState?.phase === "complete" && persistedGuidedFlowState.taxYear === 2025 ? getTaxExplanationInput : undefined}
        onOpenGuided={() => setGuidedMode(true)}
      />

      <section className="hero">
        <p className="hero-kicker">RETURN DETAILS</p>
        <h1>Tax Return {workspace.id}</h1>
        <p className="hero-copy">
          Upload forms, answer remaining questions, and review everything in one place.
        </p>
        <p className="hero-copy">
          Prefer step-by-step help? The guided interview walks your uploaded documents with you
          and keeps AI-suggested values highlighted until you confirm them.
        </p>
        <div className="hero-bar">
          <span>{uploadedDocumentHeadline}</span>
          <span>{heroProgressLabel}</span>
          <span>status: {advancedStatusLabel}</span>
        </div>
        <div className="hero-actions">
          <button
            className="launch-button"
            type="button"
            onClick={() => {
              setGuidedResumeSectionId(guidedReviewIssues[0]?.sectionId ?? null);
              setGuidedMode(true);
            }}
          >
            Get step-by-step help
          </button>
          <Link className="utility-button workspace-link" href="/">
            Back to My Returns
          </Link>
          <span
            className="status-inline"
            role="status"
            aria-live="polite"
            aria-label="Return status"
          >
            {storageMessage ?? documentStatusMessage}
          </span>
        </div>
        {unsupportedTaxYearNotice ? (
          <p className="document-meta">{unsupportedTaxYearNotice}</p>
        ) : guidedCompletionStatus ? (
          <p className="document-meta">{guidedCompletionStatus.helperText}</p>
        ) : guidedSetupProgress ? (
          <p className="document-meta">{guidedSetupProgress.helperText}</p>
        ) : null}
      </section>

      {guidedReviewIssues.length > 0 ? (
        <RetroShell title="Needs Review" eyebrow="NEXT STEP">
          <p className="panel-text">
            Open the flagged sections below and resolve the missing or unconfirmed answers before continuing.
          </p>
          <ul className="stack-list summary-list">
            {guidedReviewIssues.map((issue) => (
              <li key={issue.sectionId}>
                <strong>{issue.sectionLabel}:</strong> {issue.message}
              </li>
            ))}
          </ul>
          <div className="inline-actions">
            {guidedReviewIssues.map((issue) => (
              <button
                key={issue.sectionId}
                className="utility-button utility-button-small"
                type="button"
                onClick={() => {
                  setGuidedResumeSectionId(issue.sectionId);
                  setGuidedMode(true);
                }}
              >
                {issue.actionLabel}
              </button>
            ))}
          </div>
        </RetroShell>
      ) : null}

      {pendingInterviewQuestionCount > 0 ? (
        <RetroShell title="Next Steps" eyebrow="ANSWER THESE">
          <p className="panel-text">
            {pendingInterviewSummary?.helperText
              ?? "Answer the remaining return questions before generating the final return."}
          </p>
          <ul className="stack-list summary-list">
            {pendingInterviewQuestions.map((question) => (
              <li key={question.id}>
                <strong>{seededFactLabels[question.factId]}:</strong> {question.prompt}
              </li>
            ))}
          </ul>
          <div className="inline-actions">
            <button
              className="utility-button utility-button-small"
              type="button"
              onClick={() => {
                jumpToPanel("workspace-interview-loop");
              }}
            >
              Go to Questions
            </button>
          </div>
        </RetroShell>
      ) : null}

      {isReviewFocusedWorkspace ? (
        <div className="two-up">
          <div className="panel-stack">
            {filingPackPanel}
            {partnerReviewPanel}
          </div>
          <div className="panel-stack">
            {actionNeededPanel}
            {checklistPanel}
          </div>
        </div>
      ) : null}

      {advancedGuidedReview?.provisionalDocumentConflict && <p role="status" className="guided-hint">{advancedGuidedReview.provisionalDocumentConflict}</p>}
      <RefundTicker
        enginePreview={workspace.enginePreview}
        fallbackPreview={guidedFallbackPreview}
        workspaceStatus={workspace.returnSummary.status}
      />

      {(() => {
        const summaryPanels = (
        <div className="panel-stack">
          <RetroShell title="Return Summary" eyebrow="OVERVIEW" panelId="workspace-return-summary">
            <div className="summary-grid">
              <article className="summary-stat">
                <p className="summary-label">documents</p>
                <strong>{formatStatusLabel(workspace.seededReturn.status)}</strong>
              </article>
              <article className="summary-stat">
                <p className="summary-label">return status</p>
                <strong>{advancedStatusLabel}</strong>
              </article>
              <article className="summary-stat">
                <p className="summary-label">questions</p>
                <strong>{advancedProgressLabel}</strong>
              </article>
              <article className="summary-stat">
                <p className="summary-label">target tax year</p>
                <strong>{formatWorkspaceTaxYearSummary(workspace.returnSummary)}</strong>
              </article>
            </div>
            <ul className="stack-list summary-list">
              <li>
                {formatStoredDocumentSummary(uploadedDocumentCount, workspace.storageMode)}
              </li>
              {guidedSyntheticDocumentCount > 0 ? (
                <li>Guided answers synced from the interview</li>
              ) : null}
              {workspace.summary.officialFixtureMatches > 0 ? (
                <li>{formatFixtureDocumentCount(workspace.summary.officialFixtureMatches)} loaded</li>
              ) : null}
              <li>{formatWorkspaceCalculationStatus(uploadedSupportedDocumentCount, workspace.returnSummary)}</li>
              <li>{workspace.summary.pendingReviewDocuments} documents need review</li>
              {uploadedDocumentCount > 0 ? <li>
                source document tax years: {workspace.seededReturn.taxYearHints.length > 0
                  ? workspace.seededReturn.taxYearHints.join(", ")
                  : "not yet determined"}
              </li> : null}
            </ul>
            {unsupportedTaxYearNotice ? (
              <p className="panel-text">{unsupportedTaxYearNotice}</p>
            ) : guidedCompletionStatus ? (
              <p className="panel-text">{guidedCompletionStatus.helperText}</p>
            ) : guidedSetupProgress && workspace.returnSummary.items.length > 0 ? (
              <p className="panel-text">{guidedSetupProgress.helperText}</p>
            ) : null}
            {workspace.returnSummary.items.length > 0 ? (
              <>
                <p className="panel-text section-heading">Return items</p>
                <ul className="stack-list interview-list">
                  {workspace.returnSummary.items.map((item) => (
                    <li className="interview-card" key={item.id}>
                      <div className="document-card-top">
                        <strong>{item.label}</strong>
                        <span className={`status-pill status-${item.status}`}>
                          {formatPillLabel(item.status)}
                        </span>
                      </div>
                      <p className="document-meta">
                        facts confirmed: {item.answeredFactCount}/{item.factCount}
                      </p>
                      <div className="trace-block">
                        <p className="trace-caption">Applicable forms</p>
                        <ul className="trace-list" aria-label={`${item.label} applicable forms`}>
                          {item.engineTargets.map((target) => (
                            <li className="trace-chip" key={target}>
                              {target}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="trace-block">
                        <p className="trace-caption">Related documents</p>
                        <ul className="trace-list" aria-label={`${item.label} related documents`}>
                          {formatDocumentTrace(item.sourceDocumentIds, documentsById).map((document) => (
                            <li className="trace-chip" key={document.id}>
                              {document.displayLabel}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="panel-text section-heading">
                {guidedSetupProgress?.helperText ?? "Upload a tax document to begin building your return."}
              </p>
            )}
            {workspace.returnSummary.blockers.length > 0 ? (
              <>
                <p className="panel-text section-heading">Issues to resolve</p>
                <ul className="stack-list">
                  {workspace.returnSummary.blockers.map((blocker) => (
                    <li key={blocker.id}>{blocker.id === "unsupported-tax-year" ? unsupportedTaxYearNotice : blocker.message}</li>
                  ))}
                </ul>
              </>
            ) : null}
            {workspace.documents.length > 0 && !workspace.enginePreview && !guidedFallbackPreview ? (
              <p className="panel-text">
                A calculation requires complete taxpayer facts for the selected year. Open the guided interview to confirm your filing status, birth dates, residency and eligibility details. Answering document questions alone does not establish those facts.
              </p>
            ) : null}
          </RetroShell>

          <StateReturnPanel
            stateCodes={workspace.enginePreview?.filingState ? [workspace.enginePreview.filingState] : []}
          />

          <RetroShell title="Questions" eyebrow="REVIEW" panelId="workspace-interview-loop">
            {workspace.seededReturn.interviewQuestions.length > 0 ? (
              <>
                <p className="panel-text">
                  Questions to answer
                  {workspace.seededReturn.nextQuestionId
                    ? ` · next: ${seededFactLabels[workspace.seededReturn.nextQuestionId]}`
                    : guidedCompletionStatus
                      ? " · all current document questions answered"
                      : " · all answered"}
                </p>
                <p className="panel-text">
                  Answer these in plain English. Use a short confirmation sentence. Do not enter 0 unless the prompt is specifically asking for a dollar amount.
                </p>
                {guidedCompletionStatus && pendingInterviewQuestionCount === 0 ? (
                  <p className="panel-text">{guidedCompletionStatus.helperText}</p>
                ) : null}
                <ul className="stack-list interview-list">
                  {workspace.seededReturn.interviewQuestions.map((question) => (
                    <li className="interview-card" key={question.id}>
                      {(() => {
                        const questionUiHint = getInterviewQuestionUiHint(question.factId);

                        return (
                          <>
                      <div className="document-card-top">
                        <strong>{seededFactLabels[question.factId]}</strong>
                        <span className={`status-pill status-${question.status}`}>
                          {formatPillLabel(question.status)}
                        </span>
                      </div>
                      <p className="document-meta">{question.prompt}</p>
                      <p className="document-meta">
                        related documents: {question.sourceDocumentIds.length}
                      </p>
                      <div className="trace-block">
                        <p className="trace-caption">Related documents</p>
                        <ul
                          className="trace-list"
                          aria-label={`${seededFactLabels[question.factId]} related documents`}
                        >
                          {formatDocumentTrace(question.sourceDocumentIds, documentsById).map((document) => (
                            <li className="trace-chip" key={document.id}>
                              {document.displayLabel}
                            </li>
                          ))}
                        </ul>
                      </div>
                      {question.answeredAt ? (
                        <p className="document-meta">
                          answered locally at {new Date(question.answeredAt).toLocaleString("en-US")}
                        </p>
                      ) : null}
                      {question.answerText ? (
                        <p className="answer-note">{question.answerText}</p>
                      ) : null}
                      <div className="inline-actions">
                        {question.status === "pending" ? (
                          <>
                            <label className="answer-note-label" htmlFor={`answer-${question.id}`}>
                              Your answer
                            </label>
                            <p className="document-meta">{questionUiHint.helperText}</p>
                            <textarea
                              id={`answer-${question.id}`}
                              className="answer-note-input"
                              value={answerDrafts[question.id] ?? ""}
                              placeholder={questionUiHint.placeholder}
                              onChange={(event) => {
                                const nextValue = event.target.value;
                                setAnswerDrafts((current) => ({
                                  ...current,
                                  [question.id]: nextValue
                                }));
                              }}
                            />
                            <div className="inline-actions">
                              {questionUiHint.quickAnswers.map((quickAnswer) => (
                                <button
                                  key={`${question.id}:${quickAnswer.label}`}
                                  className="utility-button utility-button-small"
                                  type="button"
                                  onClick={() => {
                                    setAnswerDrafts((current) => ({
                                      ...current,
                                      [question.id]: quickAnswer.value
                                    }));
                                  }}
                                >
                                  {quickAnswer.label}
                                </button>
                              ))}
                            </div>
                            <button
                              className="utility-button utility-button-small"
                              type="button"
                              onClick={() => {
                                markInterviewQuestionAnswered(
                                  question.id,
                                  question.prompt,
                                  answerDrafts[question.id] ?? ""
                                );
                              }}
                            >
                              Save answer
                            </button>
                          </>
                        ) : (
                          <button
                            className="utility-button utility-button-small"
                            type="button"
                            onClick={() => {
                              reopenInterviewPrompt(question.id, question.prompt);
                            }}
                          >
                            Reopen question
                          </button>
                        )}
                      </div>
                          </>
                        );
                      })()}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="panel-text">
                {guidedSetupProgress?.helperText ?? "Upload tax documents to see relevant questions."}
              </p>
            )}
            {workspace.seededReturn.reviewNotes.length > 0 ? (
              <>
                <p className="panel-text section-heading">Review notes</p>
                <ul className="stack-list">
                  {workspace.seededReturn.reviewNotes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              </>
            ) : null}
          </RetroShell>
        </div>
        );

        if (isReviewFocusedWorkspace) {
          return summaryPanels;
        }

        return (
          <div className="two-up">
            <RetroShell title="Upload Documents" eyebrow="DOCUMENTS">
              {documentUploadTray}
              <p className="document-meta">{storageMessage === `${workspace.summary.totalDocuments} docs stored locally.` ? storageMessage : documentStatusMessage}</p>
              <div className="inline-actions">
                <button className="utility-button" type="button" onClick={resetWorkspace}>
                  Reset Return
                </button>
              </div>
            </RetroShell>

            {summaryPanels}
          </div>
        );
      })()}

      <div className="two-up">
        <RetroShell
          title="Show Your Work"
          eyebrow="DETAILS"
          collapsible
          defaultCollapsed={isReviewFocusedWorkspace}
        >
          {workspace.seededReturn.facts.length > 0 ? (
            <>
              <p className="panel-text">Confirmed details</p>
              <ul className="stack-list interview-list">
                {workspace.seededReturn.facts.map((fact) => (
                  <li className="interview-card" key={fact.id}>
                    <div className="document-card-top">
                      <strong>{fact.label}</strong>
                      <span className={`status-pill status-${fact.status}`}>
                        {formatPillLabel(fact.status)}
                      </span>
                    </div>
                    <p className="document-meta">
                      related documents: {fact.sourceDocumentIds.length}
                    </p>
                    <div className="trace-block">
                      <p className="trace-caption">Related documents</p>
                      <ul className="trace-list" aria-label={`${fact.label} related documents`}>
                        {formatDocumentTrace(fact.sourceDocumentIds, documentsById).map((document) => (
                          <li className="trace-chip" key={document.id}>
                            {document.displayLabel}
                          </li>
                        ))}
                      </ul>
                    </div>
                    {fact.answerText ? (
                      <p className="answer-note">{fact.answerText}</p>
                    ) : (
                      <p className="document-meta">Waiting for your answer.</p>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="panel-text">Details will appear here after you upload your first tax document.</p>
          )}
          {workspace.structuredFacts.length > 0 ? (
            <>
              <p className="panel-text section-heading">Extracted tax data</p>
              <ul className="stack-list interview-list">
                {workspace.structuredFacts.map((fact) => (
                  <li className="interview-card" key={fact.id}>
                    <div className="document-card-top">
                      <strong>{fact.label}</strong>
                      <span className="document-meta">{formatDocumentKind(fact.kind)}</span>
                    </div>
                    <p className="document-meta">
                      {formatSourceType(fact.sourceType)} · {formatStructuredFactConfidence(fact, workspace.seededReturn.facts)}
                    </p>
                    {fact.updatedAt ? (
                      <p className="document-meta">
                        updated at {new Date(fact.updatedAt).toLocaleString("en-US")}
                      </p>
                    ) : null}
                    <p className="answer-note">{fact.value}</p>
                    <div className="trace-block">
                      <p className="trace-caption">Related documents</p>
                      <ul className="trace-list" aria-label={`${fact.label} related documents`}>
                        {formatDocumentTrace(fact.sourceDocumentIds, documentsById).map((document) => (
                          <li className="trace-chip" key={document.id}>
                            {document.displayLabel}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {workspace.enginePreview ? (
            <>
              <p className="panel-text section-heading">{workspace.enginePreview.title}</p>
              <div className="summary-grid">
                <article className="summary-stat">
                  <p className="summary-label">filing method</p>
                  <strong>{workspace.enginePreview.mode}</strong>
                </article>
                <article className="summary-stat">
                  <p className="summary-label">filing status</p>
                  <strong>{workspace.enginePreview.filingStatus}</strong>
                </article>
                <article className="summary-stat">
                  <p className="summary-label">tax year</p>
                  <strong>{workspace.enginePreview.taxYear}</strong>
                </article>
                <article className="summary-stat">
                  <p className="summary-label">based on</p>
                  <strong>{workspace.enginePreview.sourceFixtureIds.length} document{workspace.enginePreview.sourceFixtureIds.length === 1 ? "" : "s"}</strong>
                </article>
              </div>
              <ul className="stack-list interview-list">
                {Object.entries(workspace.enginePreview.metrics).map(([metricId, value]) => (
                  <li className="interview-card" key={metricId}>
                    <div className="document-card-top">
                      <strong>{metricId.replace(/([A-Z])/g, " $1").toLowerCase()}</strong>
                      <span className="status-pill status-ready">{formatCurrencyString(value)}</span>
                    </div>
                  </li>
                ))}
              </ul>
              <p className="panel-text section-heading">Assumptions used</p>
              <ul className="stack-list">
                {workspace.enginePreview.assumptions.map((assumption) => (
                  <li key={assumption}>{assumption}</li>
                ))}
              </ul>
              <p className="panel-text section-heading">Key calculations</p>
              <ul className="stack-list interview-list">
                {workspace.enginePreview.highlightedLines.map((line) => (
                  <li className="interview-card" key={line.id}>
                    <div className="document-card-top">
                      <strong>{line.form} Line {line.line}</strong>
                      <span className="status-pill status-ready">{formatCurrencyString(line.value)}</span>
                    </div>
                    <p className="document-meta">{line.label}</p>
                    <p className="answer-note">{line.formula}</p>
                    {line.sourceFactIds.length > 0 ? (
                      <div className="trace-block">
                        <p className="trace-caption">Based on</p>
                        <ul className="trace-list" aria-label={`${line.form} line ${line.line} source data`}>
                          {formatStructuredFactTrace(line.sourceFactIds, structuredFactsById).map((fact) => (
                            <li className="trace-chip" key={fact.id}>
                              {fact.displayLabel}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              <div className="trace-block section-heading">
                <p className="trace-caption">Calculated from</p>
                <ul className="trace-list" aria-label="Calculation source documents">
                  {formatDocumentTrace(workspace.enginePreview.sourceDocumentIds, documentsById).map((document) => (
                    <li className="trace-chip" key={document.id}>
                      {document.displayLabel}
                    </li>
                  ))}
                </ul>
              </div>
            </>
          ) : null}
        </RetroShell>

        <div className="panel-stack">
          <RetroShell
            title="Your Documents"
            eyebrow="UPLOADED"
            collapsible
            defaultCollapsed={isReviewFocusedWorkspace}
          >
            {isReviewFocusedWorkspace ? documentUploadTray : null}
            {workspace.documents.length === 0 ? (
              <p className="panel-text">
                Upload your tax documents (W-2s, 1099s, etc.) to populate your return.
              </p>
            ) : (
              <ul className="document-list">
                {workspace.documents.map((document) => (
                  <li className="document-card" key={document.id}>
                    <div className="document-card-top">
                      <strong>{document.label}</strong>
                      <div className="document-card-actions">
                        <span className={`status-pill status-${document.coverage}`}>
                          {formatDocumentCoverageLabel(document.coverage, workspace.returnSummary)}
                        </span>
                        <button
                          className="utility-button utility-button-small"
                          type="button"
                          onClick={() => {
                            removeWorkspaceDocument(document.id, document.label);
                          }}
                        >
                          Remove {document.label}
                        </button>
                      </div>
                    </div>
                    <p className="document-meta">{document.name}</p>
                    <p className="document-meta">{document.notes}</p>
                    <DocumentTaxYearField
                      key={`${document.id}:${document.taxYear ?? "unknown"}`}
                      taxYear={document.taxYear}
                      fixture={Boolean(document.matchedFixtureId)}
                      onConfirm={(year) => confirmDocumentYear(document.id, year)}
                    />
                    {formatDocumentCoverageNote(document.coverage, workspace.returnSummary) ? (
                      <p className="document-meta">
                        {formatDocumentCoverageNote(document.coverage, workspace.returnSummary)}
                      </p>
                    ) : null}
                    <p className="document-meta">
                      {formatMatchedDocumentStatus(document)}
                    </p>
                    <p className="document-meta">
                      {document.seededFactIds.length > 0
                        ? `Data found: ${document.seededFactIds.map((factId) => seededFactLabels[factId]).join(", ")}`
                        : "No data found yet"}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </RetroShell>

          <RetroShell
            title="Activity Log"
            eyebrow="HISTORY"
            collapsible
            defaultCollapsed={isReviewFocusedWorkspace}
          >
            {auditTrailEntries.length === 0 ? (
              <p className="panel-text">No activity recorded yet.</p>
            ) : (
              <ul className="stack-list interview-list">
                {auditTrailEntries.map((event) => (
                  <li className="interview-card" key={event.id}>
                    <div className="document-card-top">
                      <strong>{event.message}</strong>
                      <span className={`status-pill status-${event.kind}`}>
                        {formatAuditEventKindLabel(event.kind)}
                      </span>
                    </div>
                    <p className="document-meta">
                      {new Date(event.occurredAt).toLocaleString("en-US")}
                    </p>
                    {event.questionId ? (
                      <p className="document-meta">
                        topic: {seededFactLabels[event.questionId]}
                      </p>
                    ) : null}
                    {event.documentIds.length > 0 ? (
                      <div className="trace-block">
                        <p className="trace-caption">
                          Related docs: {event.documentIds.length}
                        </p>
                        <ul className="trace-list" aria-label={`${event.message} related documents`}>
                          {formatDocumentTrace(event.documentIds, documentsById).map((document) => (
                            <li className="trace-chip" key={document.id}>
                              {document.displayLabel}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {event.answerText ? (
                      <p className="answer-note">{event.answerText}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </RetroShell>

          {!isReviewFocusedWorkspace ? checklistPanel : null}

          <DeploymentModePanel
            modeState={modeState}
            title={effectiveDeploymentMode === "hosted" ? "Account & Plan" : "Local Mode"}
            eyebrow="SETTINGS"
          />

          {!isReviewFocusedWorkspace ? actionNeededPanel : null}

          {!isReviewFocusedWorkspace ? filingPackPanel : null}

          {!isReviewFocusedWorkspace ? partnerReviewPanel : null}

          <RetroShell
            title="AI Summary"
            eyebrow="PRIVACY-SAFE"
            collapsible
            defaultCollapsed={isReviewFocusedWorkspace}
          >
            <p className="panel-text">
              Get an AI-generated summary of your return. Your personal information is
              automatically removed before anything leaves your device.
            </p>
            {!canGenerateProviderSummary ? (
              <p className="document-meta section-heading">
                Upload at least one tax document before generating an AI summary.
              </p>
            ) : null}
            <div className="inline-actions">
              <button
                className="utility-button"
                type="button"
                onClick={() => {
                  void runProviderSummary();
                }}
                disabled={providerSummaryPending || !canGenerateProviderSummary}
              >
                {providerSummaryPending ? "Generating summary..." : "Get AI Summary"}
              </button>
            </div>
            {providerSummaryError ? (
              <div className="inline-alert inline-alert-warning" role="alert">
                <p className="inline-alert-title">AI summary unavailable</p>
                <p className="inline-alert-body">{providerSummaryError}</p>
              </div>
            ) : null}
            {providerSummaryRun ? (
              <>
                <div className="summary-grid section-heading">
                  <article className="summary-stat">
                    <p className="summary-label">powered by</p>
                    <strong>{providerSummaryRun.response.provider}</strong>
                  </article>
                  <article className="summary-stat">
                    <p className="summary-label">details protected</p>
                    <strong>{providerSummaryRun.response.redactionCount}</strong>
                  </article>
                  <article className="summary-stat">
                    <p className="summary-label">questions left</p>
                    <strong>{providerSummaryRun.response.pendingQuestionCount}</strong>
                  </article>
                  <article className="summary-stat">
                    <p className="summary-label">return bundle ready</p>
                    <strong>{canPresentCompletedBundle ? "yes" : "no"}</strong>
                  </article>
                </div>
                <p className="answer-note">{providerSummaryRun.response.summary}</p>
                <p className="document-meta">request id: {providerSummaryRun.requestId}</p>
                <p className="panel-text section-heading">Protected detail types</p>
                {summarizeProtectedDetails(providerSummaryRun.redactions).length > 0 ? (
                  <ul className="trace-list" aria-label="Protected identifying detail types">
                    {summarizeProtectedDetails(providerSummaryRun.redactions).map((label) => (
                      <li className="trace-chip" key={label}>
                        {label}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="document-meta">No identifying details were detected in the shared summary payload.</p>
                )}
              </>
            ) : null}
          </RetroShell>
        </div>
      </div>

    </div>
  );
}
