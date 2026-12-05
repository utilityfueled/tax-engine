"use client";
import dynamic from "next/dynamic";
import { hasConflictingProvisionalRetirementDocuments, provisionalRetirementDocumentHold } from "@/lib/guided-2026-senior-retiree-preview";
import { hasGuided2026SocialSecurityOnlyIncome, socialSecurityOnlyDocumentHold } from "@/lib/guided-2026-social-security-only-preview";
import { useSocialSecurityOnlyOriginalVerified } from "@/lib/use-social-security-only-original";
import {isSeparateStatePreview} from '@/lib/guided-interview-bridge';
import {PASeparateReturnPreview} from '@/components/pa-separate-return-preview';
import {PAMinimumRefundNotice} from '@/components/pa-minimum-refund-notice';
import { buildGuidedW2SourceContext } from "@/lib/guided-interview-bridge";

import { SectionRoyaltyIncome } from "./section-royalty-income";
import { foreignIncomeSourceOptions } from "@/lib/guided-foreign-income";
import { marketplacePolicyOptions } from "@/lib/guided-marketplace-health-facts";

import { healthInsuranceSourceOptions } from "@/lib/guided-health-insurance-facts";
import { guidedCareBenefitSources } from "@/lib/guided-dependent-care-benefits";
import Decimal from "decimal.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReturnWorkspaceRecord } from "@tax-engine/contracts";
import {
  formatTickerCurrency,
  formatAnimatedCurrency,
  computeBreakdownRows,
  computeHeroAmount,
  computeCombinedTickerLabel,
  provisionalFederalTickerLabel,
  ProvisionalFederalEstimateBasis,
  computeCombinedTickerClass,
  useAnimatedValue,
  usePulse,
  type CombinedTickerInput,
} from "@/components/refund-ticker";
import { RetroShell } from "@/components/retro-shell";
import {
  type GuidedPreviewMetrics,
  mapFilingStatus,
  buildGuidedFactAnswers,
  buildGuidedSyntheticDocuments,
} from "@/lib/guided-interview-bridge";
import { evaluateGuidedRender } from "@/lib/guided-render-evaluation";
import { collectW2Suggestions } from "@/lib/workspace-assistant";
import {
  type AdjustmentData,
  type BrokerageEntryData,
  type CreditsData,
  type DeductionData,
  type DividendEntryData,
  type GuidedFlowState,
  type InterestEntryData,
  type InterviewSectionId,
  type OtherTaxesData,
  type PaymentData,
  type PersonalInfoData,
  type FlowCompletionSummary,
  type RentalPropertyEntryData,
  type RetirementEntryData,
  type SegmentationAnswers,
  type SocialSecurityData,
  type StateReturnData,
  type SupportedStateCode,
  type UnemploymentData,
  type W2EntryData,
  canGoBack,
  canGoForward,
  clearGuidedFlowState,
  type GuidedRenderAnalysis,
  type GuidedFlowStorageTarget,
  type FlowProgress,
  shouldPromptBeforeAdvance,
  emptyBrokerageEntry,
  emptyCreditsData,
  emptyDeductionData,
  emptyDividendEntry,
  emptyInterestEntry,
  emptyNecEntry,
  emptyRentalPropertyEntry,
  emptyRetirementEntry,
  emptyScheduleCExpenses,
  emptyStateReturnData,
  emptyW2Entry,
  getGuidedFlowStorageKey,
  clearGuidedReitPtpLossSelection,
  getSectionData,
  getVisitedSectionStatus,
  goToNextSection,
  goToPreviousSection,
  initialFlowState,
  jumpToSection,
  parseGuidedFlowState,
  resumeInterviewAtSection,
  saveGuidedFlowState,
  setInterviewTaxYear,
  startInterview,
  updateSectionData,
} from "@/lib/guided-interview-flow";
import { updateGuidedScheduleBPartThree } from "@/lib/guided-schedule-b-part-three";
import { guidedQofDiscovery, type QofDispositionData } from "@/lib/guided-qof-facts";
import { getBrowserStorage, requireBrowserStorage } from "@/lib/browser-storage";
import { SegmentationScreen } from "./segmentation-screen";
import { SectionPersonalInfo } from "./section-personal-info";
import { SectionW2Income } from "./section-w2-income";
import { SectionSelfEmployment } from "./section-self-employment";
import { SectionInvestmentIncome } from "./section-investment-income";
import { useJointWageDividendOriginalReady } from "@/lib/use-joint-wage-dividend-original";
import { JointWageDividend2026EstimateDetails } from "./joint-wage-dividend-2026-estimate-details";
import { hasConflicting2026JointWageDividendDocuments, provisionalJointDividendDocumentHold } from "@/lib/guided-2026-joint-wage-dividend-preview";
import { BooleanFact } from "./fact-fields";
import { QofDispositionDetails } from "./qof-disposition-details";
import { SectionRentalIncome } from "./section-rental-income";
import { SectionRetirementIncome } from "./section-retirement-income";
import { guidedIraEducationOwnerFingerprint } from "@/lib/guided-retirement-education";
import { SectionSocialSecurity } from "./section-social-security";
import { SectionUnemployment } from "./section-unemployment";
import { SectionAdditionalDeductions } from "./section-additional-deductions";
import { SectionDeductions } from "./section-deductions";
import { SectionAdjustments } from "./section-adjustments";
import { hasMovingW2Source } from "@/lib/guided-moving-expenses";
import { K1CharitableSourceDetails } from "./k1-charitable-source-details";
import { guidedCommercialScheduleCContext } from "@/lib/guided-commercial-vehicle-schedule-c";
import { SectionCredits } from "./section-credits";
import { PremiumTaxCreditSourceDetails } from "./premium-tax-credit-source-details";
import { SectionOtherTaxes } from "./section-other-taxes";
import { SectionPayments } from "./section-payments";
import { SectionReview } from "./section-review";
import { SeniorRetireePaperSourceDetails } from "./senior-retiree-paper-source-details";
import { OhioSeniorRetireeDistrictDetails } from "./ohio-senior-retiree-district-details";
import { PA2026RetirementEstimate } from "./pa-2026-retirement-estimate";
import { hasGuidedPA2026Retirement } from "@/lib/guided-pa-2026-retirement";
import { Ohio2026RetireeEstimate } from "./ohio-2026-retiree-estimate";
import { verifyGuidedOhioReciprocalOriginal } from "@/lib/guided-oh-reciprocal-wages";
import { hasGuidedOhio2026Retirement } from "@/lib/guided-ohio-2026-retirement";
import { hasGuidedSingleSeniorRetiree } from "@/lib/guided-single-senior-retiree";
import { FederalOrdinaryPaperSourceDetails } from "./federal-ordinary-paper-source-details";
import { PACommuterEstimate } from "./pa-commuter-estimate";
import { SectionStateReturn } from "./section-state-return";
import { ReturnHelpDock } from "../return-help-dock";

const SocialSecurityOnlyPaperSourceDetails = dynamic(() => import("./social-security-only-paper-source-details")
  .then(module => module.SocialSecurityOnlyPaperSourceDetails));

function SectionProgressBar({
  state,
  analysis,
  onJump,
}: {
  state: GuidedFlowState;
  analysis: GuidedRenderAnalysis;
  onJump: (sectionId: InterviewSectionId) => void;
}) {
  const progress = analysis.progress;
  const activeSectionId = progress.currentSection?.id;
  // The route is rebuilt on every edit. Recenter only when navigation changes.
  const sectionOrder = progress.sections.map(section => section.id).join(",");
  const stepsRef = useRef<HTMLDivElement | null>(null);
  const stepRefs = useRef<Record<InterviewSectionId, HTMLButtonElement | null>>({} as Record<
    InterviewSectionId,
    HTMLButtonElement | null
  >);
  const [overflowState, setOverflowState] = useState({
    hasOverflow: false,
    canScrollLeft: false,
    canScrollRight: false,
  });

  const syncOverflowState = useCallback(() => {
    const stepsNode = stepsRef.current;
    if (!stepsNode) return;

    const maxScrollLeft = Math.max(stepsNode.scrollWidth - stepsNode.clientWidth, 0);
    const hasOverflow = maxScrollLeft > 4;

    setOverflowState({
      hasOverflow,
      canScrollLeft: stepsNode.scrollLeft > 4,
      canScrollRight: stepsNode.scrollLeft < maxScrollLeft - 4,
    });
  }, []);

  useEffect(() => {
    syncOverflowState();

    const stepsNode = stepsRef.current;
    if (!stepsNode) return;

    const resizeObserver =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(syncOverflowState);
    resizeObserver?.observe(stepsNode);
    window.addEventListener("resize", syncOverflowState);

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", syncOverflowState);
    };
  }, [progress.sections.length, syncOverflowState]);

  useEffect(() => {
    const stepsNode = stepsRef.current;
    const currentStep = activeSectionId ? stepRefs.current[activeSectionId] : null;
    if (!stepsNode || !currentStep) return;

    const prefersReducedMotion =
      typeof window !== "undefined"
      && typeof window.matchMedia === "function"
      && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const targetLeft = Math.max(
      currentStep.offsetLeft - (stepsNode.clientWidth - currentStep.offsetWidth) / 2,
      0
    );

    stepsNode.scrollTo({
      left: targetLeft,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });

    const frame = window.requestAnimationFrame(syncOverflowState);
    return () => window.cancelAnimationFrame(frame);
  }, [activeSectionId, sectionOrder, syncOverflowState]);

  return (
    <div
      className="guided-progress-bar"
      role="progressbar"
      aria-valuenow={progress.percentComplete}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="guided-progress-track">
        <div
          className="guided-progress-fill"
          style={{ width: `${progress.percentComplete}%` }}
        />
      </div>
      <div
        className={`guided-progress-steps-shell${overflowState.canScrollLeft ? " guided-progress-steps-shell-left" : ""}${overflowState.canScrollRight ? " guided-progress-steps-shell-right" : ""}`}
      >
        <div
          ref={stepsRef}
          className="guided-progress-steps"
          onScroll={syncOverflowState}
        >
          {progress.sections.map((section, index) => {
            const sectionStatus = analysis.sectionStatuses.get(section.id) ?? getVisitedSectionStatus(state, section.id);
            const isDone = sectionStatus === "complete";
            const isSkipped = sectionStatus === "skipped";
            const needsReview = sectionStatus === "needs-review";
            const isCurrent = index === progress.currentSectionIndex;
            const isReachable = state.completedSections.includes(section.id) || isCurrent;
            const sectionTitle = needsReview
              ? `${section.label} — needs review`
              : isSkipped
                ? `${section.label} — skipped`
                : section.label;

            return (
              <button
                key={section.id}
                ref={(node) => {
                  stepRefs.current[section.id] = node;
                }}
                type="button"
                className={`guided-progress-step ${isCurrent ? "guided-progress-step-active" : ""} ${isDone ? "guided-progress-step-done" : ""} ${isSkipped ? "guided-progress-step-skipped" : ""} ${needsReview ? "guided-progress-step-needs-review" : ""}`}
                onClick={() => {
                  if (isReachable) onJump(section.id);
                }}
                disabled={!isReachable}
                title={sectionTitle}
                aria-current={isCurrent ? "step" : undefined}
              >
                {section.label}
              </button>
            );
          })}
        </div>
      </div>
      {overflowState.hasOverflow ? (
        <p className="guided-progress-scroll-hint">Swipe to see every section.</p>
      ) : null}
    </div>
  );
}

function SectionPlaceholder({
  section,
}: {
  section: { id: string; label: string; eyebrow: string; description: string };
}) {
  return (
    <RetroShell title={section.label} eyebrow={section.eyebrow}>
      <div className="guided-question">
        <p className="guided-prompt">{section.description}</p>
        <p className="guided-hint">
          This section is coming soon. Click Continue to move to the next section,
          or switch to advanced mode for direct data entry.
        </p>
      </div>
    </RetroShell>
  );
}

function RefundTicker({
  guidedPreview,
  workspace: _workspace,
  progress,
}: {
  guidedPreview: GuidedPreviewMetrics | null;
  workspace: ReturnWorkspaceRecord;
  progress: FlowProgress;
}) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(true);

  // A missing guided preview can mean missing facts, an unsupported year or a
  // workspace-year mismatch. An older workspace estimate cannot satisfy that gate.
  const metrics = guidedPreview;
  const hasMetrics = metrics !== null;
  const refund = new Decimal(hasMetrics ? metrics.refund : "0");
  const owed = new Decimal(hasMetrics ? metrics.amountOwed : "0");

  // State metrics — only available from the guided preview, not the workspace engine preview
  const separateMetrics=isSeparateStatePreview(guidedPreview?.state)?guidedPreview?.state:null;
  const stateMetrics = isSeparateStatePreview(guidedPreview?.state)?null:(guidedPreview?.state??null);
  const stateRefund = new Decimal(stateMetrics ? stateMetrics.stateRefund : "0");
  const stateOwed = new Decimal(stateMetrics ? stateMetrics.stateAmountOwed : "0");
  const stateRawAmount = stateRefund.gt(0) ? stateRefund : stateOwed.gt(0) ? stateOwed : 0;

  const hasBothFederalAndState = hasMetrics && stateMetrics !== null;

  const combinedInput: CombinedTickerInput = {
    federalRefund: refund,
    federalOwed: owed,
    stateRefund: hasBothFederalAndState ? stateRefund : null,
    stateOwed: hasBothFederalAndState ? stateOwed : null,
  };

  const heroAmount = computeHeroAmount(combinedInput);
  const animatedAmount = useAnimatedValue(heroAmount);
  const animatedStateAmount = useAnimatedValue(stateRawAmount);
  const pulsing = usePulse(heroAmount);

  const tickerLabel = metrics?.provisionalFederal
    ? provisionalFederalTickerLabel(refund, owed)
    : !hasMetrics
      ? "Estimated Result"
      : computeCombinedTickerLabel(combinedInput);

  const tickerClass = computeCombinedTickerClass(combinedInput);
  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      if (next) {
        setBreakdownOpen(false);
      }
      return next;
    });
  };

  return (
    <div className={`guided-refund-ticker-sticky${separateMetrics ? " guided-refund-ticker-separate" : ""}`}>
      <RetroShell title="Live Ticker" eyebrow="ESTIMATE">
        <div className="guided-ticker-toolbar">
          <p className="guided-ticker-toolbar-copy">
            Keep the estimate nearby without letting it take over the page.
          </p>
          <button
            type="button"
            className="utility-button utility-button-small guided-ticker-toggle"
            aria-expanded={!collapsed}
            onClick={toggleCollapsed}
          >
            {collapsed ? "Expand Ticker" : "Minimize Ticker"}
          </button>
        </div>
        {separateMetrics&&<PASeparateReturnPreview metrics={separateMetrics}/>}
        <div className={`guided-ticker-grid${collapsed ? " guided-ticker-grid-collapsed" : ""}`}>
          <div
            className={`guided-ticker-item guided-ticker-item-hero ${tickerClass}${collapsed ? "" : " guided-ticker-clickable"}${pulsing ? " ticker-pulse" : ""}`}
            onClick={!collapsed && hasMetrics ? () => setBreakdownOpen(!breakdownOpen) : undefined}
            role={!collapsed && hasMetrics ? "button" : undefined}
            tabIndex={!collapsed && hasMetrics ? 0 : undefined}
            onKeyDown={(e) => {
              if (!collapsed && hasMetrics && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                setBreakdownOpen(!breakdownOpen);
              }
              if (e.key === "Escape" && breakdownOpen) {
                e.preventDefault();
                setBreakdownOpen(false);
              }
            }}
            aria-expanded={!collapsed && hasMetrics ? breakdownOpen : undefined}
          >
            <span className="guided-ticker-label">{tickerLabel}</span>
            <strong className="guided-ticker-value guided-ticker-value-hero">
              {hasMetrics
                ? formatAnimatedCurrency(metrics.provisionalFederal ? heroAmount : animatedAmount)
                : "Enter more info for an estimate"}
            </strong>
            {metrics?.provisionalFederal && <ProvisionalFederalEstimateBasis {...metrics.provisionalFederal} />}
            {hasMetrics && !collapsed && (
              <span className="guided-ticker-expand-hint">
                {breakdownOpen ? "Hide details" : "Show details"}
              </span>
            )}
          </div>
          {collapsed ? (
            <>
              <div className="guided-ticker-item guided-ticker-item-compact">
                <span className="guided-ticker-label">Section</span>
                <strong className="guided-ticker-value">
                  {progress.currentSectionIndex + 1} / {progress.totalSections}
                </strong>
              </div>
              <div className="guided-ticker-item guided-ticker-item-compact">
                <span className="guided-ticker-label">Progress</span>
                <strong className="guided-ticker-value">{progress.percentComplete}%</strong>
              </div>
              <div className="guided-ticker-item guided-ticker-item-compact">
                <span className="guided-ticker-label">
                  {hasMetrics ? "Total Income" : "Estimate"}
                </span>
                <strong className="guided-ticker-value">
                  {hasMetrics ? formatTickerCurrency(metrics.totalIncome) : "Updates as you answer"}
                </strong>
              </div>
            </>
          ) : (
            <>
              {hasBothFederalAndState && (
                <div className={`guided-ticker-item guided-ticker-sub ${refund.gt(0) ? "guided-ticker-positive" : owed.gt(0) ? "guided-ticker-negative" : ""}`}>
                  <span className="guided-ticker-label">Federal</span>
                  <strong className="guided-ticker-value">
                    {refund.gt(0) ? "+" : owed.gt(0) ? "-" : ""}{formatTickerCurrency(refund.gt(0) ? metrics.refund : metrics.amountOwed)}
                  </strong>
                </div>
              )}
              {hasBothFederalAndState && stateMetrics && (
                <div className={`guided-ticker-item guided-ticker-sub ${stateRefund.gt(0) ? "guided-ticker-positive" : stateOwed.gt(0) ? "guided-ticker-negative" : ""}`}>
                  <span className="guided-ticker-label">{stateMetrics.stateCode}</span>
                  <strong className="guided-ticker-value">
                    {stateRefund.gt(0) ? "+" : stateOwed.gt(0) ? "-" : ""}{formatAnimatedCurrency(animatedStateAmount)}
                  </strong>
                </div>
              )}
              <div className="guided-ticker-item">
                <span className="guided-ticker-label">Section</span>
                <strong className="guided-ticker-value">
                  {progress.currentSectionIndex + 1} / {progress.totalSections}
                </strong>
              </div>
              <div className="guided-ticker-item">
                <span className="guided-ticker-label">Progress</span>
                <strong className="guided-ticker-value">{progress.percentComplete}%</strong>
              </div>
              {hasMetrics && (
                <div className="guided-ticker-item">
                  <span className="guided-ticker-label">Total Income</span>
                  <strong className="guided-ticker-value">
                    {formatTickerCurrency(metrics.totalIncome)}
                  </strong>
                </div>
              )}
            </>
          )}
        </div>

        {!collapsed && <PAMinimumRefundNotice requestedRefund={stateMetrics?.paNonpayableRefund} />}
        {hasMetrics && !collapsed && breakdownOpen && (
          <div className="guided-ticker-breakdown">
            {computeBreakdownRows(metrics).map((row, i, arr) => {
              const isResultRow = i === arr.length - 1;
              const label = isResultRow && hasBothFederalAndState
                ? `Federal ${row.label}`
                : row.label;
              return (
                <div
                  key={row.label}
                  className={`guided-ticker-breakdown-row ${row.className ?? ""}`}
                >
                  <span className="guided-ticker-breakdown-label">{label}</span>
                  <span className="guided-ticker-breakdown-value">{row.value}</span>
                </div>
              );
            })}
            {stateMetrics && (
              <>
                <div className="guided-ticker-breakdown-row guided-ticker-breakdown-separator guided-ticker-breakdown-state-header">
                  <span className="guided-ticker-breakdown-label">{stateMetrics.stateName} ({stateMetrics.stateCode})</span>
                  <span className="guided-ticker-breakdown-value" />
                </div>
                <div className="guided-ticker-breakdown-row">
                  <span className="guided-ticker-breakdown-label">State Tax</span>
                  <span className="guided-ticker-breakdown-value">{formatTickerCurrency(stateMetrics.stateTax)}</span>
                </div>
                <div className="guided-ticker-breakdown-row">
                  <span className="guided-ticker-breakdown-label">State Payments</span>
                  <span className="guided-ticker-breakdown-value">{formatTickerCurrency(stateMetrics.stateWithholding)}</span>
                </div>
                {stateMetrics.paNonpayableRefund === undefined && <div className={`guided-ticker-breakdown-row guided-ticker-breakdown-result ${stateRefund.gt(0) ? "guided-ticker-breakdown-refund" : stateOwed.gt(0) ? "guided-ticker-breakdown-owed" : ""}`}>
                  <span className="guided-ticker-breakdown-label">
                    State {stateRefund.gt(0) ? "Refund" : stateOwed.gt(0) ? "Balance Due" : "Result"}
                  </span>
                  <span className="guided-ticker-breakdown-value">
                    {stateRefund.gt(0) ? formatTickerCurrency(stateMetrics.stateRefund) : stateOwed.gt(0) ? formatTickerCurrency(stateMetrics.stateAmountOwed) : "—"}
                  </span>
                </div>}
              </>
            )}
          </div>
        )}
      </RetroShell>
    </div>
  );
}

function SectionContent({
  sectionId,
  analysis,
  stateProjection,
  state,
  workspace,
  documentCacheWorkspaceId,
  reciprocalOriginalVerified,
  documentAnalysisOwnerScopeKey,
  privatePaperRehearsal,
  onUploadDocuments,
  onStateChange,
  guidedPreview,
  onJumpToSection,
  section,
}: {
  sectionId: InterviewSectionId;
  analysis: GuidedRenderAnalysis;
  stateProjection: Pick<ReturnType<typeof evaluateGuidedRender>, "originalInput" | "ordinaryOriginalInput" | "schoolDisplayObservation" | "reciprocalDisplayObservation">;
  state: GuidedFlowState;
  workspace: ReturnWorkspaceRecord;
  documentCacheWorkspaceId?: string | null;
  reciprocalOriginalVerified?: boolean;
  documentAnalysisOwnerScopeKey?: string | null;
  privatePaperRehearsal?: boolean;
  onUploadDocuments?: (files: File[]) => Promise<string>;
  onStateChange: (next: GuidedFlowState) => void;
  guidedPreview: GuidedPreviewMetrics | null;
  onJumpToSection: (sectionId: InterviewSectionId) => void;
  section: { id: string; label: string; eyebrow: string; description: string };
}) {
  switch (sectionId) {
    case "personal-info":
      return (
        <>
          {state.taxYear === 2026 && state.segmentation.filingStatus === "single" && state.segmentation.stateCode === "PA"
            && state.sectionData["personal-info"]?.stateResidency === "nonresident" && state.sectionData["personal-info"]?.state?.toUpperCase() === "NY"
            && state.sectionData["personal-info"]?.dependentCountConfirmedForYear === 2026 && !workspace.documents.length && <button className="utility-button" type="button" onClick={() => onJumpToSection("state-return")}>
              Estimate Pennsylvania tax from pay statements
            </button>}
          <SectionPersonalInfo
            data={getSectionData(state, "personal-info")}
            filingStatus={state.segmentation.filingStatus}
            taxYear={state.taxYear}
            onDataChange={(data: PersonalInfoData) =>
              onStateChange(updateSectionData(state, "personal-info", data))
            }
          />
          {state.taxYear === 2026 && <BooleanFact
            label="Did you dispose of a Qualified Opportunity Fund investment in 2026 or hold deferred gain on December 31, 2026?"
            value={guidedQofDiscovery(state).answer}
            onChange={qof2026Disclosure => onStateChange(updateSectionData(state, "review", { ...state.sectionData.review, qof2026Disclosure }))}
          />}
        </>
      );
    case "income-w2": {
      const w2Data = getSectionData(state, "income-w2");
      const entries = w2Data?.entries ?? [emptyW2Entry];
      return (
        <SectionW2Income
          originalInput={buildGuidedW2SourceContext(state)}
          taxYear={state.taxYear}
          entries={entries}
          workspace={workspace}
          documentCacheWorkspaceId={documentCacheWorkspaceId}
          onUploadDocuments={onUploadDocuments}
          combatPayElection={w2Data?.combatPayElection}
          onCombatPayElectionChange={combatPayElection =>
            onStateChange(updateSectionData(state, "income-w2", { entries, combatPayElection }))
          }
          onEntriesChange={(next: W2EntryData[]) =>
            onStateChange(updateSectionData(state, "income-w2", { ...w2Data, entries: next }))
          }
        />
      );
    }
    case "income-self-employment": {
      const seData = getSectionData(state, "income-self-employment");
      const necEntries = seData?.necEntries ?? [emptyNecEntry];
      const manualGrossReceipts = seData?.manualGrossReceipts ?? "";
      const expenses = seData?.expenses ?? emptyScheduleCExpenses;
      const bankStatementAnalyses = seData?.bankStatementAnalyses ?? [];
      const incomeDocumentAnalyses = seData?.incomeDocumentAnalyses ?? [];
      return (
        <SectionSelfEmployment
          workspace={workspace}
          documentCacheWorkspaceId={documentCacheWorkspaceId}
          documentAnalysisOwnerScopeKey={documentAnalysisOwnerScopeKey}
          flowState={state}
          necEntries={necEntries}
          cardTipSource={seData?.cardTipSource}
          manualGrossReceipts={manualGrossReceipts}
          expenses={expenses}
          bankStatementAnalyses={bankStatementAnalyses}
          incomeDocumentAnalyses={incomeDocumentAnalyses}
          qbiMateriallyParticipated={seData?.qbiMateriallyParticipated}
          businessFacts={seData?.businessFacts}
          onSectionChange={(next) =>
            onStateChange(updateSectionData(state, "income-self-employment", next))
          }
        />
      );
    }
    case "income-investments": {
      const investData = getSectionData(state, "income-investments");
      const savedSources = investData ?? { interestEntries: [], dividendEntries: [], brokerageEntries: [] };
      const discovery = guidedQofDiscovery(state);
      const onQofDispositionFactsChange = (qofDispositionFacts: QofDispositionData | undefined) => {
        onStateChange(updateSectionData(state, "income-investments", { ...savedSources, qofDispositionFacts }));
      };
      if (discovery.needsDetails && !state.segmentation.incomeTypes.includes("investments")) {
        return <QofDispositionDetails data={investData?.qofDispositionFacts} onChange={onQofDispositionFactsChange} />;
      }
      const interestEntries = investData?.interestEntries ?? [emptyInterestEntry];
      const dividendEntries = investData?.dividendEntries ?? [emptyDividendEntry];
      const brokerageEntries = investData?.brokerageEntries ?? [emptyBrokerageEntry];
      return (
        <SectionInvestmentIncome
          interestEntries={interestEntries}
          dividendEntries={dividendEntries}
          brokerageEntries={brokerageEntries}
          oidEntries={investData?.oidEntries}
          filingStatus={state.segmentation.filingStatus}
          taxYear={state.taxYear}
          marketDiscountContext={{ interestEntries: investData?.interestEntries, oidEntries: investData?.oidEntries, filingStatus: state.segmentation.filingStatus, taxYear: state.taxYear, stateCode: state.segmentation.stateCode }}
          digitalAssetEntries={investData?.digitalAssetEntries}
          onDigitalAssetEntriesChange={digitalAssetEntries => onStateChange(updateSectionData(state, "income-investments", { ...savedSources, digitalAssetEntries }))}
          childElections={investData?.childElections}
          qofDispositionFacts={investData?.qofDispositionFacts}
          scheduleDSources={investData?.scheduleDSources}
          section1202Sources={investData?.section1202Sources}
          onSection1202SourcesChange={section1202Sources => onStateChange(updateSectionData(state, "income-investments", { ...savedSources, section1202Sources }))}
          onScheduleDSourcesChange={scheduleDSources => onStateChange(updateSectionData(state, "income-investments", { ...savedSources, scheduleDSources }))}
          onQofDispositionFactsChange={discovery.answer === false && !investData?.qofDispositionFacts ? undefined : onQofDispositionFactsChange}
          onChildElectionsChange={childElections => onStateChange(updateSectionData(state, "income-investments", { ...savedSources, childElections }))}
          stateCode={state.segmentation.stateCode}
          onOidEntriesChange={next => onStateChange(updateSectionData(state, "income-investments", { ...savedSources, oidEntries: next }))}
          onInterestEntriesChange={(next: InterestEntryData[]) =>
            onStateChange(updateSectionData(state, "income-investments", { ...savedSources, interestEntries: next }))
          }
          onDividendEntriesChange={(next: DividendEntryData[]) =>
            onStateChange(updateSectionData(state, "income-investments", { ...savedSources, dividendEntries: next }))
          }
          onBrokerageEntriesChange={(next: BrokerageEntryData[]) =>
            onStateChange(updateSectionData(state, "income-investments", { ...savedSources, brokerageEntries: next }))
          }
        />
      );
    }
    case "income-retirement": {
      const retData = getSectionData(state, "income-retirement");
      const personal = getSectionData(state, "personal-info");
      const entries = retData?.entries ?? [emptyRetirementEntry];
      return (
        <SectionRetirementIncome
          entries={entries}
          filingStatus={state.segmentation.filingStatus}
          taxYear={state.taxYear}
          primaryDateOfBirth={personal?.dateOfBirth}
          primaryOwnerFingerprint={state.taxYear === 2026 ? guidedIraEducationOwnerFingerprint(personal) : undefined}
          basisSources={retData?.basisSources}
          onBasisSourcesChange={basisSources => onStateChange(updateSectionData(state, "income-retirement", { ...retData, entries, basisSources }))}
          onEntriesChange={(next: RetirementEntryData[]) =>
            onStateChange(updateSectionData(state, "income-retirement", { ...retData, entries: next }))
          }
        />
      );
    }
    case "income-royalties":
      return <SectionRoyaltyIncome data={getSectionData(state, "income-royalties")} taxYear={state.taxYear} stateCode={state.segmentation.stateCode} onDataChange={data => onStateChange(updateSectionData(state, "income-royalties", data))} />;
    case "income-rental": {
      const rentalData = getSectionData(state, "income-rental");
      const rentalEntries = rentalData?.entries ?? [emptyRentalPropertyEntry];
      return (
        <SectionRentalIncome
          entries={rentalEntries}
          stateCode={state.segmentation.stateCode}
          taxYear={state.taxYear}
          onEntriesChange={(next: RentalPropertyEntryData[]) =>
            onStateChange(updateSectionData(state, "income-rental", { entries: next }))
          }
        />
      );
    }
    case "income-social-security":
      return (
        <SectionSocialSecurity
          data={getSectionData(state, "income-social-security")}
          taxYear={state.taxYear ?? null}
          filingStatus={state.segmentation.filingStatus}
          hasPensionIncome={state.segmentation.incomeTypes.length === 2 && state.segmentation.incomeTypes.includes("retirement")}
          socialSecurityOnly={hasGuided2026SocialSecurityOnlyIncome(state)}
          workspaceDocuments={workspace.documents}
          documentCacheWorkspaceId={documentCacheWorkspaceId ?? null}
          taxpayerSsn={state.sectionData["personal-info"]?.ssn}
          onDataChange={(data: SocialSecurityData) =>
            onStateChange(updateSectionData(state, "income-social-security", data))
          }
        />
      );
    case "income-unemployment":
      return (
        <SectionUnemployment
          state={state}
          data={getSectionData(state, "income-unemployment")}
          onDataChange={(data: UnemploymentData) =>
            onStateChange(updateSectionData(state, "income-unemployment", data))
          }
        />
      );
    case "additional-deductions":
      return <SectionAdditionalDeductions state={state} data={getSectionData(state, "additional-deductions")} w2Entries={getSectionData(state, "income-w2")?.entries} onChange={data => onStateChange(updateSectionData(state, "additional-deductions", data))} />;
    case "deductions":
      return (
        <SectionDeductions
          taxYear={state.taxYear}
          data={getSectionData(state, "deductions")}
          hasSpouse={!!getSectionData(state, "personal-info")?.spouse}
          childEntries={getSectionData(state, "income-investments")?.childElections}
          k1Activities={getSectionData(state, "adjustments")?.k1LossSources?.activities}
          filingStatus={state.segmentation.filingStatus}
          onDataChange={(data: DeductionData) =>
            onStateChange(updateSectionData(state, "deductions", data))
          }
        />
      );
    case "adjustments":
      return (
        <div className="panel-stack">
        <SectionAdjustments
          taxYear={state.taxYear}
          data={getSectionData(state, "adjustments")}
          investments={getSectionData(state, "income-investments")}
          hasSelfEmployment={state.segmentation.incomeTypes.includes("self-employment")}
          hasStudentLoans={state.segmentation.lifeEvents.includes("student-loans")}
          hasHsa={state.segmentation.lifeEvents.includes("hsa-contributions")}
          hasHealthInsurance={state.segmentation.lifeEvents.includes("self-employed-health-insurance")}
          hasMovingExpenses={state.segmentation.lifeEvents.includes('moving-expenses') || hasMovingW2Source(state)}
          hasK1LossSources={state.segmentation.lifeEvents.includes('k1-loss-sources')}
          hasSpouse={!!getSectionData(state, 'personal-info')?.spouse}
          filingStatus={state.segmentation.filingStatus}
          onClearReitPtpLossSelection={state.segmentation.lifeEvents.includes("reit-ptp-loss-carryforward")
            ? () => onStateChange(clearGuidedReitPtpLossSelection(state)) : undefined}
          educationDistributions={getSectionData(state, "credits")?.educationDistributions}
          foreignIncomeSources={foreignIncomeSourceOptions(state)}
          healthInsuranceSources={healthInsuranceSourceOptions(getSectionData(state, "income-self-employment"), getSectionData(state, "income-w2")?.entries, getSectionData(state, "adjustments")?.k1LossSources)}
          marketplacePolicies={marketplacePolicyOptions(getSectionData(state, "credits")?.premiumTaxCredit?.policies)}
          onDataChange={(data: AdjustmentData) =>
            onStateChange(updateSectionData(state, "adjustments", data))
          }
        />
        {getSectionData(state, "adjustments")?.healthInsuranceFacts?.plans.some(plan => plan.marketplaceCoverage === true) && (
          <PremiumTaxCreditSourceDetails
            healthInsurance={getSectionData(state, "adjustments")?.healthInsuranceFacts}
            data={getSectionData(state, "credits")?.premiumTaxCredit}
            personal={getSectionData(state, "personal-info")}
            filingStatus={state.segmentation.filingStatus}
            taxYear={state.taxYear}
            onChange={premiumTaxCredit => onStateChange(updateSectionData(state, "credits", {
              ...emptyCreditsData,
              ...getSectionData(state, "credits"),
              premiumTaxCredit,
            }))}
          />
        )}
        {(state.segmentation.lifeEvents.includes("k1-loss-sources") || getSectionData(state, "adjustments")?.k1LossSources) && (
          <K1CharitableSourceDetails
            data={getSectionData(state, "deductions")?.k1CharitableSources}
            activities={getSectionData(state, "adjustments")?.k1LossSources?.activities}
            onChange={(k1CharitableSources) => onStateChange(updateSectionData(state, "deductions", {
              ...emptyDeductionData,
              ...getSectionData(state, "deductions"),
              k1CharitableSources,
            }))}
          />
        )}
        </div>
      );
    case "credits": {
      const personalData = getSectionData(state, "personal-info");
      const depCount = Number(personalData?.dependentCount ?? "0");
      return (
        <SectionCredits
          commercialScheduleCContext={guidedCommercialScheduleCContext(state)}
          interestEntries={getSectionData(state, "income-investments")?.interestEntries}
          healthInsurance={getSectionData(state, "adjustments")?.healthInsuranceFacts}
          personalData={personalData}
          careBenefitSources={guidedCareBenefitSources(getSectionData(state, "income-w2")?.entries, getSectionData(state, "income-self-employment")?.businessFacts, getSectionData(state, "income-self-employment")?.expenses)}
          taxYear={state.taxYear}
          data={getSectionData(state, "credits")}
          hasDependents={depCount > 0}
          filingStatus={state.segmentation.filingStatus}
          onDataChange={(data: CreditsData) =>
            onStateChange(updateSectionData(state, "credits", data))
          }
        />
      );
    }
    case "other-taxes":
      return (
        <SectionOtherTaxes
          data={getSectionData(state, "other-taxes")}
          taxYear={state.taxYear}
          hasSelfEmployment={state.segmentation.incomeTypes.includes("self-employment")}
          hasInvestments={state.segmentation.incomeTypes.some(type => ["investments", "retirement", "rental", "royalties"].includes(type))}
          retirementEntries={getSectionData(state, "income-retirement")?.entries}
          investment={getSectionData(state, "income-investments")}
          guidedPreview={guidedPreview}
          onDataChange={(data: OtherTaxesData) =>
            onStateChange(updateSectionData(state, "other-taxes", data))
          }
        />
      );
    case "payments":
      return (
        <SectionPayments
          taxYear={state.taxYear}
          data={getSectionData(state, "payments")}
          onDataChange={(data: PaymentData) =>
            onStateChange(updateSectionData(state, "payments", data))
          }
        />
      );
    case "review":
      return (
        <SectionReview
          analysis={analysis}
          state={state}
          preview={guidedPreview}
          onJumpToSection={onJumpToSection}
          onScheduleBPartThreeChange={draft => onStateChange(updateGuidedScheduleBPartThree(state, draft))}
        >
          {privatePaperRehearsal && state.taxYear === 2025 && state.segmentation.incomeTypes.length === 1 &&
            state.segmentation.incomeTypes[0] === "social-security" && <SocialSecurityOnlyPaperSourceDetails state={state} workspace={workspace}
              documentCacheWorkspaceId={documentCacheWorkspaceId ?? null} onStateChange={onStateChange} />}
          <SeniorRetireePaperSourceDetails state={state} workspace={workspace}
            documentCacheWorkspaceId={documentCacheWorkspaceId ?? null} onStateChange={onStateChange} />
          <JointWageDividend2026EstimateDetails state={state} documents={workspace.documents}
            cacheWorkspaceId={documentCacheWorkspaceId} onChange={onStateChange} />
          <FederalOrdinaryPaperSourceDetails state={state} workspace={workspace}
            documentCacheWorkspaceId={documentCacheWorkspaceId} onStateChange={onStateChange}
            privatePaperRehearsal={privatePaperRehearsal} />
        </SectionReview>
      );
    case "state-return": {
      const originalInput = stateProjection.originalInput;
      const stateData = getSectionData(state, "state-return");
      return (
        <SectionStateReturn
          currentWorkspaceId={workspace.storageMode === "local-browser" ? workspace.id : undefined}
          commuterEstimate={state.segmentation.stateCode === "PA" && state.taxYear === 2026 && state.segmentation.filingStatus === "single" ?
            <PACommuterEstimate state={state} hasAnnualDocuments={workspace.documents.length > 0} onChange={data => onStateChange(updateSectionData(state, "state-return", data))} /> : undefined}
          paRetirementEstimate={hasGuidedPA2026Retirement(state) &&
            (workspace.returnSummary.targetTaxYear == null || workspace.returnSummary.targetTaxYear === 2026) ?
            <PA2026RetirementEstimate state={state} documents={workspace.documents} cacheId={documentCacheWorkspaceId ?? null}
              onChange={pa2026RetirementEstimate => onStateChange(updateSectionData(state, "state-return",
                { ...emptyStateReturnData, ...stateData, pa2026RetirementEstimate }))} /> : undefined}
          retireeEstimate={hasGuidedOhio2026Retirement(state) &&
            (workspace.returnSummary.targetTaxYear == null || workspace.returnSummary.targetTaxYear === 2026) ?
            <Ohio2026RetireeEstimate state={state} documents={workspace.documents} cacheId={documentCacheWorkspaceId ?? null}
              onChange={ohio2026Retirement => onStateChange(updateSectionData(state, "state-return",
                { ...emptyStateReturnData, ...stateData, ohio2026Retirement }))} /> : undefined}
          retireeSchoolDistrict={state.segmentation.stateCode === "OH" && hasGuidedSingleSeniorRetiree(state) ?
            <OhioSeniorRetireeDistrictDetails state={state} workspace={workspace} cacheWorkspaceId={documentCacheWorkspaceId ?? null}
              onChange={ohioSeniorRetireeDistrict => onStateChange(updateSectionData(state, "state-return",
                { ...emptyStateReturnData, ...stateData, ohioSeniorRetireeDistrict }))} /> : undefined}
          stateCode={state.segmentation.stateCode as SupportedStateCode}
          originalInput={originalInput}
          ordinaryOriginalInput={stateProjection.ordinaryOriginalInput}
          primaryName={state.sectionData['personal-info']}
          schoolDisplayObservation={stateProjection.schoolDisplayObservation}
          reciprocalDisplayObservation={stateProjection.reciprocalDisplayObservation}
          documentCacheWorkspaceId={documentCacheWorkspaceId ?? null}
          reciprocalOriginalVerified={reciprocalOriginalVerified}
          workspaceDocuments={workspace.documents}
          taxYear={state.taxYear}
          filingStatus={state.segmentation.filingStatus ? mapFilingStatus(state.segmentation.filingStatus) : null}
          data={stateData}
          guidedPreview={guidedPreview}
          onDataChange={(data: StateReturnData) =>
            onStateChange(updateSectionData(state, "state-return", data))
          }
        />
      );
    }
    case "final-review": {
      const completion = analysis.completion;
      const followUpSections = completion.skippedSections + completion.needsReviewSections;
      const requiresFollowUp = followUpSections > 0;

      return (
        <CompletionSummaryContent
          guidedPreview={guidedPreview}
          workspace={workspace}
          completion={completion}
          requiresFollowUp={requiresFollowUp}
          followUpSections={followUpSections}
        />
      );
    }
    default:
      return <SectionPlaceholder section={section} />;
  }
}

function InterviewPhase({
  state,
  analysis,
  stateProjection,
  guidedPreview,
  guidedPreviewBlockedBy,
  onStateChange,
  workspace,
  documentCacheWorkspaceId,
  documentAnalysisOwnerScopeKey,
  privatePaperRehearsal,
  onUploadDocuments,
  onFinish,
}: {
  state: GuidedFlowState;
  analysis: GuidedRenderAnalysis;
  stateProjection: Pick<ReturnType<typeof evaluateGuidedRender>, "originalInput" | "ordinaryOriginalInput" | "schoolDisplayObservation" | "reciprocalDisplayObservation">;
  guidedPreview: GuidedPreviewMetrics | null;
  guidedPreviewBlockedBy: string | null;
  onStateChange: (next: GuidedFlowState) => void;
  workspace: ReturnWorkspaceRecord;
  documentCacheWorkspaceId?: string | null;
  documentAnalysisOwnerScopeKey?: string | null;
  privatePaperRehearsal?: boolean;
  onUploadDocuments?: (files: File[]) => Promise<string>;
  onFinish: () => void;
}) {
  const progress = analysis.progress;
  const currentSection = progress.currentSection;
  const sectionRef = useRef<HTMLDivElement>(null);
  const prevSectionIndex = useRef(state.currentSectionIndex);
  const [skipPromptOpen, setSkipPromptOpen] = useState(false);
  const reciprocalProof = currentSection?.id === "state-return" && state.taxYear === 2026
    ? state.sectionData["state-return"]?.ohioReciprocalWages?.completed2026Original : undefined;
  const reciprocalRequest = useMemo(() => reciprocalProof ? { proof: reciprocalProof, cache: documentCacheWorkspaceId ?? null } : null,
    [reciprocalProof, documentCacheWorkspaceId]);
  const [reciprocalVerification, setReciprocalVerification] = useState<{ request: typeof reciprocalRequest; matches: boolean }>();
  const reciprocalOriginalVerified = reciprocalVerification?.request === reciprocalRequest ? reciprocalVerification?.matches : undefined;
  useEffect(() => {
    if (!reciprocalRequest) return;
    let check = 0;
    const verify = async () => {
      const current = ++check;
      const matches = await verifyGuidedOhioReciprocalOriginal(reciprocalRequest.cache, reciprocalRequest.proof);
      if (current === check) setReciprocalVerification({ request: reciprocalRequest, matches });
    };
    void verify();
    window.addEventListener("focus", verify);
    return () => {
      check++;
      window.removeEventListener("focus", verify);
    };
  }, [reciprocalRequest]);

  const advanceContext = useMemo(() => ({ state, documents: workspace.documents, reciprocalRequest }), [state, workspace.documents, reciprocalRequest]);
  const advancing = useRef<typeof advanceContext | null>(null);
  useEffect(() => () => { advancing.current = null; }, [advanceContext]);
  const skipPrompt = skipPromptOpen ? shouldPromptBeforeAdvance(state, workspace.documents) : null;
  const skipPromptDisplay = useMemo(() => {
    if (!skipPrompt) {
      return null;
    }

    const defaultPrimaryActionLabel =
      skipPrompt.allowSkip === false ? "Review highlighted values" : "Go back and fill it in";

    if (
      currentSection?.id !== "income-w2"
      || skipPrompt.allowSkip === false
      || skipPrompt.status !== "empty"
    ) {
      return {
        prompt: skipPrompt,
        primaryActionLabel: defaultPrimaryActionLabel,
      };
    }

    const suggestions = collectW2Suggestions(workspace.documents, workspace.structuredFacts);
    if (suggestions.length === 0) {
      return {
        prompt: skipPrompt,
        primaryActionLabel: defaultPrimaryActionLabel,
      };
    }

    const detailMessage = suggestions.length === 1
      ? `${suggestions[0].documentLabel} already has detected values on this return. Use the W-2 suggestion card to copy those boxes into W-2 #1, or type the amounts manually instead.`
      : `${suggestions.length} W-2 documents already have detected values on this return. Use the W-2 suggestion cards to copy any boxes you want to keep, or type the amounts manually instead.`;

    return {
      prompt: {
        ...skipPrompt,
        message: "Detected W-2 values are ready to review before this section will count toward your return.",
        fieldErrors: {
          ...skipPrompt.fieldErrors,
          pendingDetectedW2Values: detailMessage,
        },
      },
      primaryActionLabel: "Review detected W-2 values",
    };
  }, [currentSection?.id, skipPrompt, workspace.documents, workspace.structuredFacts]);

  // Scroll to top and trigger fade-in animation on section change
  useEffect(() => {
    if (prevSectionIndex.current !== state.currentSectionIndex) {
      prevSectionIndex.current = state.currentSectionIndex;
      setSkipPromptOpen(false);
      // Start the new section at a stable viewport before its controls are used.
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [state.currentSectionIndex]);

  useEffect(() => {
    if (skipPromptOpen && !skipPrompt) {
      setSkipPromptOpen(false);
    }
  }, [skipPromptOpen, skipPrompt]);

  async function handleAdvance() {
    if (currentSection?.id === "final-review") {
      setSkipPromptOpen(false);
      onFinish();
      return;
    }

    const validation = shouldPromptBeforeAdvance(state, workspace.documents);
    if (validation) {
      setSkipPromptOpen(true);
      return;
    }
    if (reciprocalRequest) {
      if (advancing.current === advanceContext) return;
      advancing.current = advanceContext;
      const matches = await verifyGuidedOhioReciprocalOriginal(reciprocalRequest.cache, reciprocalRequest.proof);
      if (advancing.current !== advanceContext) return;
      advancing.current = null;
      setReciprocalVerification({ request: reciprocalRequest, matches });
      if (!matches) return;
    }
    setSkipPromptOpen(false);
    onStateChange(goToNextSection(state));
  }

  // Keyboard shortcuts: Enter = continue, Escape = back / dismiss skip prompt
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      // A focused control may already have handled this key (for example the ticker).
      if (e.defaultPrevented) return;
      // Don't intercept when user is typing in an input/textarea/select
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "Enter" && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
        // Let interactive elements receive their own native Enter activation.
        if (e.target instanceof Element && e.target.closest('button, summary, a[href], [role="button"], [contenteditable="true"]')) return;
        e.preventDefault();
        handleAdvance();
      } else if (e.key === "Escape") {
        if (skipPrompt) {
          e.preventDefault();
          setSkipPromptOpen(false);
        } else if (canGoBack(state)) {
          e.preventDefault();
          onStateChange(goToPreviousSection(state));
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [state, onStateChange, skipPrompt, workspace.documents, advanceContext, reciprocalRequest]);

  function handleJump(sectionId: InterviewSectionId) {
    setSkipPromptOpen(false);
    onStateChange(jumpToSection(state, sectionId));
  }

  return (
    <div className="guided-interview-phase" ref={sectionRef}>
      <SectionProgressBar state={state} analysis={analysis} onJump={handleJump} />

      <RefundTicker guidedPreview={guidedPreview} workspace={workspace} progress={progress} />
      {guidedPreviewBlockedBy && <p role="status" className="guided-hint">This return cannot be figured yet: {guidedPreviewBlockedBy}</p>}

      <div key={currentSection?.id} className="guided-section-transition">
        {currentSection ? (
          <SectionContent
            stateProjection={stateProjection}
            analysis={analysis}
            sectionId={currentSection.id as InterviewSectionId}
            state={state}
            workspace={workspace}
            documentCacheWorkspaceId={documentCacheWorkspaceId}
            reciprocalOriginalVerified={reciprocalOriginalVerified}
            documentAnalysisOwnerScopeKey={documentAnalysisOwnerScopeKey}
            privatePaperRehearsal={privatePaperRehearsal}
            onUploadDocuments={onUploadDocuments}
            onStateChange={onStateChange}
            guidedPreview={guidedPreview}
            onJumpToSection={handleJump}
            section={currentSection}
          />
        ) : (
          <RetroShell title="No Section" eyebrow="ERROR">
            <p className="guided-prompt">Something went wrong — no current section found.</p>
          </RetroShell>
        )}
      </div>

      {skipPromptDisplay && (
        <div className="guided-skip-prompt" role="alert">
          <p className="guided-skip-prompt-message">{skipPromptDisplay.prompt.message}</p>
          {Object.keys(skipPromptDisplay.prompt.fieldErrors).length > 0 && (
            <ul className="guided-skip-prompt-errors">
              {Object.entries(skipPromptDisplay.prompt.fieldErrors).map(([fieldKey, error]) => (
                <li key={fieldKey}>{error}</li>
              ))}
            </ul>
          )}
          <div className="guided-skip-prompt-actions">
            <button
              className="utility-button utility-button-small"
              type="button"
              onClick={() => setSkipPromptOpen(false)}
            >
              {skipPromptDisplay.primaryActionLabel}
            </button>
            {skipPromptDisplay.prompt.allowSkip === false ? null : (
              <button
                className="utility-button utility-button-small"
                type="button"
                onClick={() => {
                  setSkipPromptOpen(false);
                  onStateChange(goToNextSection(state));
                }}
              >
                Skip this section
              </button>
            )}
          </div>
        </div>
      )}

      <div className="guided-nav">
        <button
          className="utility-button"
          type="button"
          onClick={() => {
            setSkipPromptOpen(false);
            onStateChange(goToPreviousSection(state));
          }}
          disabled={!canGoBack(state)}
        >
          Back
        </button>
        <button
          className="launch-button"
          type="button"
          onClick={handleAdvance}
        >
          {currentSection?.id === "final-review"
            ? "Open Full Return"
            : canGoForward(state)
              ? "Continue"
              : "Finish Review"}
        </button>
        <span className="guided-nav-hint">
          {currentSection?.id === "final-review"
            ? "Enter to open full return · Esc to go back"
            : "Enter to continue · Esc to go back"}
        </span>
      </div>
    </div>
  );
}

function CompletionScreen({
  analysis,
  guidedPreview,
  guidedPreviewBlockedBy,
  workspace,
  state,
  onBack,
  onResumeSection,
  onRestart,
  onContinueToWorkspace,
}: {
  guidedPreview: GuidedPreviewMetrics | null;
  guidedPreviewBlockedBy: string | null;
  workspace: ReturnWorkspaceRecord;
  state: GuidedFlowState;
  onBack: () => void;
  onResumeSection: (sectionId: InterviewSectionId) => void;
  onRestart: () => void;
  onContinueToWorkspace: () => void;
  analysis: GuidedRenderAnalysis;
}) {
  const completion = analysis.completion;
  const requiresFollowUp = completion.skippedSections > 0 || completion.needsReviewSections > 0;
  const followUpSections = completion.skippedSections + completion.needsReviewSections;
  const progress = analysis.progress;

  return (
    <div className="guided-completion">
      <SectionProgressBar state={state} analysis={analysis} onJump={onResumeSection} />

      <RefundTicker guidedPreview={guidedPreview} workspace={workspace} progress={progress} />
      {guidedPreviewBlockedBy && <p role="status" className="guided-hint">This return cannot be figured yet: {guidedPreviewBlockedBy}</p>}

      <CompletionSummaryContent
        guidedPreview={guidedPreview}
        workspace={workspace}
        requiresFollowUp={requiresFollowUp}
        followUpSections={followUpSections}
        completion={completion}
      />

      <div className="guided-nav">
        <button className="utility-button" type="button" onClick={onBack}>
          Back
        </button>
        <button className="utility-button" type="button" onClick={onRestart}>
          Start Again
        </button>
        <button className="launch-button" type="button" onClick={onContinueToWorkspace}>
          Open Full Return
        </button>
        <span className="guided-nav-hint">
          Jump to any completed section above, or go back to revise the previous step.
        </span>
      </div>
    </div>
  );
}

function CompletionSummaryContent({
  guidedPreview,
  workspace: _workspace,
  requiresFollowUp,
  followUpSections,
  completion,
}: {
  guidedPreview: GuidedPreviewMetrics | null;
  workspace: ReturnWorkspaceRecord;
  requiresFollowUp: boolean;
  followUpSections: number;
  completion: FlowCompletionSummary;
}) {
  const metrics = guidedPreview;
  const hasMetrics = metrics !== null;
  const refund = new Decimal(hasMetrics ? metrics.refund : "0");
  const owed = new Decimal(hasMetrics ? metrics.amountOwed : "0");
  const separateMetrics=isSeparateStatePreview(guidedPreview?.state)?guidedPreview?.state:null;
  const stateMetrics = isSeparateStatePreview(guidedPreview?.state)?null:(guidedPreview?.state??null);
  const stateRefund = new Decimal(stateMetrics ? stateMetrics.stateRefund : "0");
  const stateOwed = new Decimal(stateMetrics ? stateMetrics.stateAmountOwed : "0");
  const netResult = refund.minus(owed).plus(stateRefund).minus(stateOwed);

  return (
    <>
      <section className="hero">
        <p className="hero-kicker">{requiresFollowUp ? "REVIEW MISSING ANSWERS" : "REVIEW"}</p>
        <h1>{requiresFollowUp ? "Some guided sections still need review." : "Your return is ready to review."}</h1>
        <p className="hero-copy">
          {requiresFollowUp
            ? `You finished the guided questions, but ${describeCompletionState(completion, followUpSections)}. Double-check the summary below before you open the full return.`
            : "You've finished the guided questions. Review the summary below, then open your full return."}
        </p>
      </section>

      <RetroShell title="Summary" eyebrow="REVIEW">
        {separateMetrics&&<PASeparateReturnPreview metrics={separateMetrics}/>}
        <PAMinimumRefundNotice requestedRefund={stateMetrics?.paNonpayableRefund} />
        <div className="guided-ticker-grid">
          {hasMetrics && (
            <div className={`guided-ticker-item guided-ticker-item-hero ${stateMetrics ? (netResult.gt(0) ? "guided-ticker-positive" : netResult.lt(0) ? "guided-ticker-negative" : "") : (refund.gt(0) ? "guided-ticker-positive" : owed.gt(0) ? "guided-ticker-negative" : "")}`}>
              <span className="guided-ticker-label">
                {stateMetrics
                  ? netResult.gt(0) ? "Total Refund" : netResult.lt(0) ? "Total Balance Due" : "Result"
                  : refund.gt(0) ? "Your Refund" : owed.gt(0) ? "Balance Due" : "Result"}
              </span>
              <strong className="guided-ticker-value guided-ticker-value-hero">
                {stateMetrics
                  ? formatTickerCurrency(netResult.abs().toFixed())
                  : refund.gt(0)
                    ? formatTickerCurrency(metrics.refund)
                    : owed.gt(0)
                      ? formatTickerCurrency(metrics.amountOwed)
                      : "—"}
              </strong>
            </div>
          )}
          {hasMetrics && stateMetrics && (
            <div className={`guided-ticker-item guided-ticker-sub ${refund.gt(0) ? "guided-ticker-positive" : owed.gt(0) ? "guided-ticker-negative" : ""}`}>
              <span className="guided-ticker-label">Federal</span>
              <strong className="guided-ticker-value">
                {refund.gt(0) ? formatTickerCurrency(metrics.refund) : owed.gt(0) ? formatTickerCurrency(metrics.amountOwed) : "—"}
              </strong>
            </div>
          )}
          {hasMetrics && stateMetrics && (
            <div className={`guided-ticker-item guided-ticker-sub ${stateRefund.gt(0) ? "guided-ticker-positive" : stateOwed.gt(0) ? "guided-ticker-negative" : ""}`}>
              <span className="guided-ticker-label">{stateMetrics.stateCode}</span>
              <strong className="guided-ticker-value">
                {stateRefund.gt(0) ? formatTickerCurrency(stateMetrics.stateRefund) : stateOwed.gt(0) ? formatTickerCurrency(stateMetrics.stateAmountOwed) : "—"}
              </strong>
            </div>
          )}
          {hasMetrics && (
            <div className="guided-ticker-item">
              <span className="guided-ticker-label">Total Income</span>
              <strong className="guided-ticker-value">
                {formatTickerCurrency(metrics.totalIncome)}
              </strong>
            </div>
          )}
          {hasMetrics && (
            <div className="guided-ticker-item">
              <span className="guided-ticker-label">Total Tax</span>
              <strong className="guided-ticker-value">
                {formatTickerCurrency(metrics.totalTax)}
              </strong>
            </div>
          )}
          <div className="guided-ticker-item">
            <span className="guided-ticker-label">Sections Complete</span>
            <strong className="guided-ticker-value">
              {completion.completedSections}
            </strong>
          </div>
          {completion.skippedSections > 0 && (
            <div className="guided-ticker-item">
              <span className="guided-ticker-label">Sections Skipped</span>
              <strong className="guided-ticker-value">
                {completion.skippedSections}
              </strong>
            </div>
          )}
          {completion.needsReviewSections > 0 && (
            <div className="guided-ticker-item">
              <span className="guided-ticker-label">Needs Review</span>
              <strong className="guided-ticker-value">
                {completion.needsReviewSections}
              </strong>
            </div>
          )}
        </div>
      </RetroShell>
    </>
  );
}

function describeCompletionState(completion: FlowCompletionSummary, followUpSections: number): string {
  if (completion.skippedSections > 0 && completion.needsReviewSections > 0) {
    return `${followUpSections} section${followUpSections === 1 ? "" : "s"} were skipped or still need review`;
  }

  if (completion.skippedSections > 0) {
    return `${followUpSections} section${followUpSections === 1 ? " was" : "s were"} skipped`;
  }

  return `${followUpSections} section${followUpSections === 1 ? " still needs" : "s still need"} review`;
}

function readSavedGuidedDraft(target: GuidedFlowStorageTarget | null) {
  const storage = getBrowserStorage();
  try {
    const key = target ? getGuidedFlowStorageKey(target) : null;
    return { storage, key, raw: storage && key !== null ? storage.getItem(key) : null };
  } catch {
    return { storage, key: null, raw: undefined };
  }
}

export function GuidedInterviewShell({
  workspace,
  onExitGuided,
  onUploadDocuments,
  onSyncToWorkspace,
  beforeGuidedWrite,
  resumeSectionId,
  guidedDraft,
  documentCacheWorkspaceId,
  documentAnalysisOwnerScopeKey,
  privatePaperRehearsal,
}: {
  workspace: ReturnWorkspaceRecord;
  onExitGuided: () => void;
  onUploadDocuments?: (files: File[], taxYear: number | null) => Promise<string>;
  /** Called when the user wants to sync guided data into the workspace and switch to advanced mode */
  onSyncToWorkspace?: (
    syntheticDocuments: ReturnType<typeof buildGuidedSyntheticDocuments>,
    factAnswers: ReturnType<typeof buildGuidedFactAnswers>,
    flowState: GuidedFlowState
  ) => void | Promise<void>;
  beforeGuidedWrite?: () => void;
  resumeSectionId?: InterviewSectionId | null;
  guidedDraft?: GuidedFlowStorageTarget | null;
  documentCacheWorkspaceId?: string | null;
  documentAnalysisOwnerScopeKey?: string | null;
  privatePaperRehearsal?: boolean;
}) {
  const [saveError, setSaveError] = useState<string | null>(null);
  const draftTarget = guidedDraft === undefined ? workspace.id : guidedDraft;
  const taxYear = workspace.returnSummary.targetTaxYear;
  const pendingLocalDraft = useRef<{ target: string; savedRaw: string | null } | null>(null);
  const [draft, setDraft] = useState<{
    state: GuidedFlowState;
    loadedFrom?: ReturnType<typeof readSavedGuidedDraft> & { taxYear: GuidedFlowState["taxYear"] };
  }>(() => {
    const source = readSavedGuidedDraft(draftTarget);
    const state = parseGuidedFlowState(source.raw ?? null) ?? { ...initialFlowState, taxYear };
    return { state, loadedFrom: { ...source, taxYear } };
  });
  const flowState = draft.state;

  useEffect(() => {
    if (pendingLocalDraft.current?.target === draftTarget) return;
    pendingLocalDraft.current = null;
    setSaveError(null);
    const { storage, key, raw } = readSavedGuidedDraft(draftTarget);
    setDraft((current) => {
      const loaded = current.loadedFrom;
      if (loaded && raw !== undefined && storage === loaded.storage && key === loaded.key
        && taxYear === loaded.taxYear && raw === loaded.raw) return current;
      const state = parseGuidedFlowState(raw ?? null) ?? { ...initialFlowState, taxYear };
      return { state };
    });
  }, [draftTarget, taxYear]);

  useEffect(() => {
    if (!resumeSectionId) {
      return;
    }

    setDraft((current) => {
      const state = resumeInterviewAtSection(current.state, resumeSectionId);
      return state === current.state ? current : { state };
    });
  }, [resumeSectionId]);

  const handleFlowStateChange = useCallback((next: GuidedFlowState, operation: "save" | "restart" = "save") => {
    const restart = operation === "restart";
    try {
      beforeGuidedWrite?.();
      const local = typeof draftTarget === "string";
      const storage = local ? requireBrowserStorage() : getBrowserStorage();
      if (storage && draftTarget) {
        const savedRaw = local ? storage.getItem(getGuidedFlowStorageKey(draftTarget)) : null;
        const pending = pendingLocalDraft.current;
        if (pending?.target === draftTarget && pending.savedRaw !== savedRaw) {
          setSaveError("The saved interview changed in another tab. Reload before continuing.");
          return false;
        }
        const saved = restart ? clearGuidedFlowState(storage, draftTarget) : saveGuidedFlowState(storage, draftTarget, next);
        // The hosted draft cache is best effort. Its workspace sync runs separately.
        if (local && !saved) {
          if (restart) {
            setSaveError("Could not reset guided answers in browser storage. Try again.");
            return false;
          }
          pendingLocalDraft.current = { target: draftTarget, savedRaw };
          setDraft({ state: next });
          setSaveError("Could not save guided answers to browser storage. The changes are still open here. Try again before leaving.");
          return false;
        }
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : restart ? "Could not reset guided answers." : "Could not save guided answers.");
      return false;
    }
    pendingLocalDraft.current = null;
    setSaveError(null);
    setDraft({ state: next });
    return true;
  }, [beforeGuidedWrite, draftTarget]);

  // Fresh whole-state evaluation for this render; never retain a prepared source context.
  const currentEvaluation = evaluateGuidedRender(flowState, workspace.documents);
  const previewMatchesYear = workspace.returnSummary.targetTaxYear == null || flowState.taxYear === workspace.returnSummary.targetTaxYear;
  const preview = previewMatchesYear ? currentEvaluation.preview : { metrics: null, blockedBy: null };
  const provisional = preview.metrics?.provisionalFederal;
  const jointDividendOriginalReady = useJointWageDividendOriginalReady(
    flowState.sectionData.review?.ordinary2026JointWageDividend, documentCacheWorkspaceId ?? null,
  );
  const socialSecurityOriginalVerified = useSocialSecurityOnlyOriginalVerified(flowState, documentCacheWorkspaceId ?? null);
  const documentHold = provisional && (provisional.jointWageDividend
    ? (!jointDividendOriginalReady || hasConflicting2026JointWageDividendDocuments(flowState, workspace.documents)) && provisionalJointDividendDocumentHold
    : provisional.socialSecurityOnly
      ? socialSecurityOnlyDocumentHold(flowState, workspace.documents, socialSecurityOriginalVerified)
      : hasConflictingProvisionalRetirementDocuments(workspace.documents) && provisionalRetirementDocumentHold);
  const { metrics: guidedPreview, blockedBy: guidedPreviewBlockedBy } = documentHold
    ? { metrics: null, blockedBy: documentHold }
    : preview;
  const renderAnalysis = flowState.phase === "segmentation" ? null : currentEvaluation.analysis;
  const currentSection = flowState.phase === "interview"
    ? renderAnalysis?.progress.currentSection ?? null
    : null;

  function handleSegmentationComplete(answers: SegmentationAnswers) {
    handleFlowStateChange(startInterview(answers, flowState.taxYear ?? null));
  }

  function handleRestart() {
    const resetFlowState = { ...initialFlowState, taxYear: workspace.returnSummary.targetTaxYear };
    handleFlowStateChange(resetFlowState, "restart");
  }

  const syncAndExit = useCallback(async (nextFlowState: GuidedFlowState) => {
    const pending = pendingLocalDraft.current?.target === draftTarget;
    if ((nextFlowState !== flowState || pending) && !handleFlowStateChange(nextFlowState)) return;
    try {
      if (onSyncToWorkspace) {
        const syntheticDocs = buildGuidedSyntheticDocuments(nextFlowState);
        const factAnswers = buildGuidedFactAnswers(nextFlowState);
        await onSyncToWorkspace(syntheticDocs, factAnswers, nextFlowState);
      } else {
        onExitGuided();
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save guided answers.");
    }
  }, [draftTarget, flowState, handleFlowStateChange, onSyncToWorkspace, onExitGuided]);

  const handleSyncAndExit = () => syncAndExit(flowState);
  const handleFinishReview = () => syncAndExit(currentSection?.id === "final-review" ? goToNextSection(flowState) : flowState);
  const uploadGuidedDocuments = onUploadDocuments
    ? (files: File[]) => onUploadDocuments(files, flowState.taxYear ?? null)
    : undefined;

  return (
    <div className="guided-interview-shell">
      {saveError && <p role="alert">{saveError}</p>}
      <div className="guided-mode-toggle">
        <button className="utility-button utility-button-small" type="button" onClick={handleSyncAndExit}>
          Switch to advanced mode
        </button>
      </div>

      <label className="guided-field">
        <span className="guided-field-label">Tax year for this interview</span>
        <select className="guided-input" value={flowState.taxYear ?? ""}
          onChange={event => handleFlowStateChange(setInterviewTaxYear(flowState, event.target.value ? Number(event.target.value) : null))}>
          <option value="">Confirm the tax year</option>
          <option value="2025">2025 — filed in 2026</option>
          <option value="2026">2026 — limited federal calculations</option>
        </select>
      </label>
      {flowState.taxYear == null && <p role="status">This saved interview has no confirmed year. Confirm it before calculating.</p>}
      {workspace.returnSummary.targetTaxYear != null && flowState.taxYear != null && flowState.taxYear !== workspace.returnSummary.targetTaxYear && (
        <p role="alert">The interview year differs from this workspace's {workspace.returnSummary.targetTaxYear} return. Calculation and PDF download are unavailable until the years agree.</p>
      )}
      {flowState.taxYear === 2026 && <p role="status">You can save 2026 facts. The 2026 rules and filing forms are not yet qualified.</p>}

      <ReturnHelpDock
        workspace={workspace}
        mode="guided"
        deploymentMode={workspace.storageMode === "hosted-postgres" ? "hosted" : "self-host"}
        expectedHostedOwnerScopeKey={documentAnalysisOwnerScopeKey}
        currentSectionId={currentSection?.id ?? null}
        currentSectionLabel={currentSection?.label ?? (flowState.phase === "segmentation" ? "guided setup" : null)}
        onUploadDocuments={uploadGuidedDocuments}
      />

      {flowState.phase === "segmentation" && (
        <SegmentationScreen
          onComplete={handleSegmentationComplete}
          workspace={workspace}
          taxYear={flowState.taxYear}
          onUploadDocuments={uploadGuidedDocuments}
        />
      )}

      {flowState.phase === "interview" && renderAnalysis && (
        <InterviewPhase
          stateProjection={currentEvaluation}
          analysis={renderAnalysis}
          state={flowState}
          guidedPreview={guidedPreview}
          guidedPreviewBlockedBy={guidedPreviewBlockedBy}
          onStateChange={handleFlowStateChange}
          workspace={workspace}
          documentCacheWorkspaceId={documentCacheWorkspaceId}
          documentAnalysisOwnerScopeKey={documentAnalysisOwnerScopeKey}
          privatePaperRehearsal={privatePaperRehearsal}
          onUploadDocuments={uploadGuidedDocuments}
          onFinish={handleFinishReview}
        />
      )}

      {flowState.phase === "complete" && renderAnalysis && (
        <CompletionScreen
          analysis={renderAnalysis}
          guidedPreview={guidedPreview}
          guidedPreviewBlockedBy={guidedPreviewBlockedBy}
          workspace={workspace}
          state={flowState}
          onBack={() => {
            handleFlowStateChange({
              ...goToPreviousSection(flowState),
              phase: "interview",
            });
          }}
          onResumeSection={(sectionId) => {
            handleFlowStateChange(resumeInterviewAtSection(flowState, sectionId));
          }}
          onRestart={handleRestart}
          onContinueToWorkspace={handleSyncAndExit}
        />
      )}
    </div>
  );
}
