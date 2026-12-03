"use client";
import type {ProvisionalFederalEstimate, SeparateStatePreviewMetrics} from "@/lib/guided-interview-bridge";
import {PASeparateReturnPreview} from "@/components/pa-separate-return-preview";
import {PAMinimumRefundNotice} from "@/components/pa-minimum-refund-notice";

import { useEffect, useRef, useState } from "react";
import Decimal from "decimal.js";
import type { WorkspaceEnginePreview } from "@tax-engine/contracts";
import { RetroShell } from "@/components/retro-shell";

export interface RefundTickerPreviewData {
  filingStatus: string;
  taxYear: number;
  filingState?: string;
  provisionalFederal?: ProvisionalFederalEstimate;
  metrics: WorkspaceEnginePreview["metrics"];
  stateMetrics?: WorkspaceEnginePreview["stateMetrics"];
  paNonpayableRefund?: string;
  separateStateReturns?:SeparateStatePreviewMetrics;
}

const FILING_STATUS_LABELS: Record<string, string> = {
  single: "Single",
  married_filing_jointly: "Married Filing Jointly",
  married_filing_separately: "Married Filing Separately",
  head_of_household: "Head of Household",
  qualifying_surviving_spouse: "Qualifying Surviving Spouse",
};

export function formatFilingStatus(status: string): string {
  return FILING_STATUS_LABELS[status] ?? status;
}

export function formatTickerCurrency(value: Decimal.Value | undefined): string {
  if (value === undefined) return "—";
  try {
    const amount = new Decimal(value);
    if (!amount.isFinite()) return "—";
    const rounded = amount.abs().toFixed(0, Decimal.ROUND_HALF_UP).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return `${amount.isNegative() && !amount.isZero() ? "-" : ""}$${rounded}`;
  } catch { return "—"; }
}

export function computeRawTarget(
  preview: RefundTickerPreviewData | null
): string {
  if (!preview) return "0";
  const refund = new Decimal(preview.metrics.refund);
  if (refund.gt(0)) return refund.toFixed();
  const owed = new Decimal(preview.metrics.amountOwed);
  return owed.gt(0) ? owed.negated().toFixed() : "0";
}

export function computeTickerLabel(
  preview: RefundTickerPreviewData
): string {
  const refund = new Decimal(preview.metrics.refund);
  const owed = new Decimal(preview.metrics.amountOwed);
  if (refund.gt(0)) return "Estimated Refund";
  if (owed.gt(0)) return "Estimated Balance Due";
  return "Estimated Result";
}

export function provisionalFederalTickerLabel(refund: Decimal, owed: Decimal): string {
  if (refund.gt(0)) return "Provisional Federal Refund";
  if (owed.gt(0)) return "Provisional Federal Balance Due";
  return "Provisional Federal Estimate";
}

export function ProvisionalFederalEstimateBasis({ observedThrough, socialSecurityOnly }: ProvisionalFederalEstimate) {
  return <>
    <p className="guided-hint">Actual income and withholding through <time dateTime={observedThrough}>{observedThrough}</time>.
      {socialSecurityOnly?.scope === "complete-year" ? " Complete 2026 calendar year." : " Later payments are excluded."}</p>
    {socialSecurityOnly && <p className="guided-hint">
      {new Decimal(socialSecurityOnly.exactWithholding).gt(0) && <>Federal withholding reported on your SSA-1099 records is ${socialSecurityOnly.exactWithholding}. </>}
      {socialSecurityOnly.filingReview === "incomplete-year" && "Review federal filing requirements once you have complete-year records."}
      {socialSecurityOnly.filingReview === "review-income-threshold" && "Review the federal filing requirements for your household’s taxable benefits."}
      {socialSecurityOnly.filingReview === "review-withholding-refund" && "Review whether to file to claim your federal withholding."}
      {socialSecurityOnly.filingReview === "below-general-income-threshold" && "Taxable benefits are below the general federal income threshold. Other filing requirements may apply."}
    </p>}
  </>;
}

export function computeTickerClass(animatedValue: Decimal.Value): string {
  if (new Decimal(animatedValue).gt(0)) return "guided-ticker-positive";
  if (new Decimal(animatedValue).lt(0)) return "guided-ticker-negative";
  return "";
}

export function computeTickerDisplayValue(
  animatedValue: Decimal.Value,
  refund: Decimal.Value,
  owed: Decimal.Value
): string {
  const displayAbsolute = new Decimal(animatedValue).abs();
  if (displayAbsolute.isZero() && new Decimal(refund).isZero() && new Decimal(owed).isZero()) return "$0";
  return formatTickerCurrency(displayAbsolute);
}

export interface FederalTickerInfo {
  label: string;
  value: string;
  className: string;
}

export function computeFederalTickerInfo(
  metrics: RefundTickerPreviewData["metrics"]
): FederalTickerInfo {
  const refund = new Decimal(metrics.refund);
  const owed = new Decimal(metrics.amountOwed);

  if (refund.gt(0)) {
    return {
      label: "Federal Refund",
      value: formatTickerCurrency(refund),
      className: "guided-ticker-sub guided-ticker-positive",
    };
  }
  if (owed.gt(0)) {
    return {
      label: "Federal Balance Due",
      value: formatTickerCurrency(owed),
      className: "guided-ticker-sub guided-ticker-negative",
    };
  }
  return {
    label: "Federal Result",
    value: "$0",
    className: "guided-ticker-sub",
  };
}

export interface StateTickerInfo {
  stateCode: string;
  label: string;
  value: string;
  className: string;
  rawTarget: string;
}

export function computeStateTickerInfo(
  stateMetrics: NonNullable<RefundTickerPreviewData["stateMetrics"]>
): StateTickerInfo {
  const refund = new Decimal(stateMetrics.refund);
  const owed = new Decimal(stateMetrics.amountOwed);
  const code = stateMetrics.stateCode.toUpperCase();

  if (refund.gt(0)) {
    return {
      stateCode: code,
      label: `${code} Refund`,
      value: formatTickerCurrency(refund),
      className: "guided-ticker-sub guided-ticker-positive",
      rawTarget: refund.toFixed(),
    };
  }
  if (owed.gt(0)) {
    return {
      stateCode: code,
      label: `${code} Balance Due`,
      value: formatTickerCurrency(owed),
      className: "guided-ticker-sub guided-ticker-negative",
      rawTarget: owed.negated().toFixed(),
    };
  }
  return {
    stateCode: code,
    label: `${code} Result`,
    value: "$0",
    className: "guided-ticker-sub",
    rawTarget: "0",
  };
}

// ── Combined federal + state ticker helpers ──────────────────────────────────

export interface CombinedTickerInput {
  /** Federal refund amount (>= 0) */
  federalRefund: Decimal.Value;
  /** Federal amount owed (>= 0) */
  federalOwed: Decimal.Value;
  /** State refund amount (>= 0), or null if no state */
  stateRefund: Decimal.Value | null;
  /** State amount owed (>= 0), or null if no state */
  stateOwed: Decimal.Value | null;
}

/**
 * Compute the net result across federal and (optionally) state returns.
 * Positive = net refund, negative = net owed.
 */
export function computeNetResult(input: CombinedTickerInput): string {
  const fed = new Decimal(input.federalRefund).minus(input.federalOwed);
  const state =
    input.stateRefund !== null && input.stateOwed !== null
      ? new Decimal(input.stateRefund).minus(input.stateOwed)
      : new Decimal(0);
  return fed.plus(state).toFixed();
}

/**
 * Compute the hero amount displayed in the ticker.
 * When a state return is present, shows the combined absolute value;
 * otherwise shows the federal-only amount.
 */
export function computeHeroAmount(input: CombinedTickerInput): string {
  const hasState = input.stateRefund !== null && input.stateOwed !== null;
  if (hasState) {
    return new Decimal(computeNetResult(input)).abs().toFixed();
  }
  return new Decimal(input.federalRefund).gt(0)
    ? new Decimal(input.federalRefund).toFixed()
    : new Decimal(input.federalOwed).gt(0)
      ? new Decimal(input.federalOwed).toFixed()
      : "0";
}

/**
 * Compute the ticker label when both federal and state may be present.
 */
export function computeCombinedTickerLabel(input: CombinedTickerInput): string {
  const hasState = input.stateRefund !== null && input.stateOwed !== null;
  if (hasState) {
    const net = new Decimal(computeNetResult(input));
    if (net.gt(0)) return "Total Estimated Refund";
    if (net.lt(0)) return "Total Estimated Balance Due";
    return "Estimated Result";
  }
  if (new Decimal(input.federalRefund).gt(0)) return "Estimated Refund";
  if (new Decimal(input.federalOwed).gt(0)) return "Estimated Balance Due";
  return "Estimated Result";
}

/**
 * Compute the ticker CSS class when both federal and state may be present.
 */
export function computeCombinedTickerClass(input: CombinedTickerInput): string {
  const hasState = input.stateRefund !== null && input.stateOwed !== null;
  if (hasState) {
    const net = new Decimal(computeNetResult(input));
    if (net.gt(0)) return "guided-ticker-positive";
    if (net.lt(0)) return "guided-ticker-negative";
    return "";
  }
  if (new Decimal(input.federalRefund).gt(0)) return "guided-ticker-positive";
  if (new Decimal(input.federalOwed).gt(0)) return "guided-ticker-negative";
  return "";
}

export interface TickerBreakdownRow {
  label: string;
  value: string;
  className?: string;
}

export function computeBreakdownRows(
  metrics: RefundTickerPreviewData["metrics"]
): TickerBreakdownRow[] {
  const refund = new Decimal(metrics.refund);
  const owed = new Decimal(metrics.amountOwed);

  const resultLabel = refund.gt(0) ? "Refund" : owed.gt(0) ? "Balance Due" : "Result";
  const resultValue = refund.gt(0)
    ? formatTickerCurrency(metrics.refund)
    : owed.gt(0)
      ? formatTickerCurrency(metrics.amountOwed)
      : "—";
  const resultClass = refund.gt(0)
    ? "guided-ticker-breakdown-refund"
    : owed.gt(0)
      ? "guided-ticker-breakdown-owed"
      : "";

  return [
    { label: "Total Income", value: formatTickerCurrency(metrics.totalIncome) },
    { label: "Adjusted Gross Income", value: formatTickerCurrency(metrics.agi) },
    { label: "Taxable Income", value: formatTickerCurrency(metrics.taxableIncome) },
    { label: "Total Tax", value: formatTickerCurrency(metrics.totalTax), className: "guided-ticker-breakdown-separator" },
    { label: "Total Payments / Withholding", value: formatTickerCurrency(metrics.totalPayments) },
    { label: resultLabel, value: resultValue, className: `guided-ticker-breakdown-result ${resultClass}`.trim() },
  ];
}

export function computeStateBreakdownRows(
  stateMetrics: NonNullable<RefundTickerPreviewData["stateMetrics"]>
): TickerBreakdownRow[] {
  const code = stateMetrics.stateCode.toUpperCase();
  const refund = new Decimal(stateMetrics.refund);
  const owed = new Decimal(stateMetrics.amountOwed);

  const resultLabel = refund.gt(0) ? "Refund" : owed.gt(0) ? "Balance Due" : "Result";
  const resultValue = refund.gt(0)
    ? formatTickerCurrency(stateMetrics.refund)
    : owed.gt(0)
      ? formatTickerCurrency(stateMetrics.amountOwed)
      : "—";
  const resultClass = refund.gt(0)
    ? "guided-ticker-breakdown-refund"
    : owed.gt(0)
      ? "guided-ticker-breakdown-owed"
      : "";

  return [
    { label: `${code} State Return`, value: "", className: "guided-ticker-breakdown-state-header guided-ticker-breakdown-separator" },
    { label: "State Tax", value: formatTickerCurrency(stateMetrics.stateTax) },
    { label: "State Payments / Withholding", value: formatTickerCurrency(stateMetrics.totalPayments) },
    { label: resultLabel, value: resultValue, className: `guided-ticker-breakdown-result ${resultClass}`.trim() },
  ];
}

/**
 * Returns a boolean that flips to true for one animation cycle when the
 * watched value changes, driving the CSS ticker-pulse animation.
 */
export function usePulse(value: string | number): boolean {
  const [pulsing, setPulsing] = useState(false);
  const prevValue = useRef(value);

  useEffect(() => {
    if (prevValue.current !== value) {
      prevValue.current = value;
      setPulsing(true);
      const timer = setTimeout(() => setPulsing(false), 650);
      return () => clearTimeout(timer);
    }
  }, [value]);

  return pulsing;
}

const DEFAULT_ANIMATION_DURATION_MS = 600;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function formatAnimatedCurrency(value: Decimal.Value): string {
  return formatTickerCurrency(value);
}

/**
 * Animates a numeric value from its previous value to the target,
 * returning the current display value on each frame.
 * Respects prefers-reduced-motion: jumps instantly when enabled.
 */
export function useAnimatedValue(targetValue: Decimal.Value, duration = DEFAULT_ANIMATION_DURATION_MS): string {
  const target = new Decimal(targetValue).toFixed();
  const [display, setDisplay] = useState(target);
  const prevTarget = useRef(target);
  const rafId = useRef<number>(0);

  useEffect(() => {
    const from = prevTarget.current;
    prevTarget.current = target;

    if (from === target) return;

    // Skip animation when user prefers reduced motion
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(target);
      return;
    }

    const start = performance.now();
    const delta = new Decimal(target).minus(from);

    function tick(now: number) {
      const elapsed = now - start;
      // A frame's timestamp can precede this effect's start within the same frame.
      const progress = Math.max(0, Math.min(elapsed / duration, 1));
      const eased = easeOutCubic(progress);
      setDisplay(progress === 1 ? target : new Decimal(from).plus(delta.times(String(eased))).toFixed(0, Decimal.ROUND_HALF_UP));

      if (progress < 1) {
        rafId.current = requestAnimationFrame(tick);
      }
    }

    cancelAnimationFrame(rafId.current);
    rafId.current = requestAnimationFrame(tick);

    return () => cancelAnimationFrame(rafId.current);
  }, [target, duration]);

  return display;
}

export function buildCombinedInputFromPreview(
  preview: RefundTickerPreviewData
): CombinedTickerInput {
  const fedRefund = preview.metrics.refund;
  const fedOwed = preview.metrics.amountOwed;
  if (preview.separateStateReturns || !preview.stateMetrics) {
    return { federalRefund: fedRefund, federalOwed: fedOwed, stateRefund: null, stateOwed: null };
  }
  return {
    federalRefund: fedRefund,
    federalOwed: fedOwed,
    stateRefund: preview.stateMetrics.refund,
    stateOwed: preview.stateMetrics.amountOwed,
  };
}

export type TickerHeroState = "empty" | "computing" | "ready";

export function computeTickerHeroState(
  enginePreview: RefundTickerPreviewData | null,
  computing: boolean
): TickerHeroState {
  if (computing) return "computing";
  if (!enginePreview) return "empty";
  return "ready";
}

export type WorkspaceStatusHint =
  | "empty"
  | "awaiting-interview"
  | "needs-review"
  | "ready-to-recompute"
  | null;

export function computeTickerHeroText(
  state: TickerHeroState,
  workspaceStatus?: WorkspaceStatusHint
): string | null {
  if (state === "computing") return "Calculating…";
  if (state !== "empty") return null;

  switch (workspaceStatus) {
    case "awaiting-interview":
      return "Answer interview questions to see your estimate";
    case "needs-review":
      return "Review flagged items to see your estimate";
    case "ready-to-recompute":
      return "Complete taxpayer facts in the guided interview";
    default:
      return "Upload tax documents to get an estimate";
  }
}

export function RefundTicker({
  enginePreview,
  fallbackPreview = null,
  computing = false,
  workspaceStatus,
}: {
  enginePreview: WorkspaceEnginePreview | null;
  fallbackPreview?: RefundTickerPreviewData | null;
  computing?: boolean;
  workspaceStatus?: WorkspaceStatusHint;
}) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(true);

  const preview = fallbackPreview?.separateStateReturns ? fallbackPreview : enginePreview ?? fallbackPreview;
  const separateMetrics=preview&&"separateStateReturns"in preview?preview.separateStateReturns:undefined;
  const combinedInput = preview ? buildCombinedInputFromPreview(preview) : null;
  const hasState = combinedInput !== null && combinedInput.stateRefund !== null;
  const rawTarget = hasState
    ? computeNetResult(combinedInput)
    : computeRawTarget(preview);
  const animatedValue = useAnimatedValue(rawTarget);
  const pulsing = usePulse(rawTarget);

  const heroState = computeTickerHeroState(preview, computing);
  const heroText = computeTickerHeroText(heroState, workspaceStatus);
  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      if (next) {
        setBreakdownOpen(false);
      }
      return next;
    });
  };

  if (heroText !== null) {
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
              className={`guided-ticker-item guided-ticker-item-hero${heroState === "computing" ? " guided-ticker-computing" : ""}`}
              role="status"
              aria-live="polite"
            >
              <span className="guided-ticker-label">Estimated Result</span>
              <strong className="guided-ticker-value guided-ticker-value-hero">
                {heroState === "computing" && (
                  <span className="guided-ticker-spinner" aria-hidden="true" />
                )}
                {heroText}
              </strong>
            </div>
            {collapsed ? (
              <>
                <div className="guided-ticker-item guided-ticker-item-compact">
                  <span className="guided-ticker-label">Return</span>
                  <strong className="guided-ticker-value">Waiting on data</strong>
                </div>
                <div className="guided-ticker-item guided-ticker-item-compact">
                  <span className="guided-ticker-label">Next Step</span>
                  <strong className="guided-ticker-value">Upload or answer</strong>
                </div>
              </>
            ) : null}
          </div>
        </RetroShell>
      </div>
    );
  }

  // After the early return above, preview is guaranteed non-null
  // (computeTickerHeroState returns "empty" when preview is null, which
  // produces a non-null heroText that triggers the early return).
  const activePreview = preview as RefundTickerPreviewData;
  const { metrics } = activePreview;

  const tickerLabel = activePreview.provisionalFederal
    ? provisionalFederalTickerLabel(new Decimal(metrics.refund), new Decimal(metrics.amountOwed))
    : separateMetrics
      ? computeFederalTickerInfo(activePreview.metrics).label
      : hasState
        ? computeCombinedTickerLabel(combinedInput as CombinedTickerInput)
        : computeTickerLabel(activePreview);
  const displayedAmount = activePreview.provisionalFederal ? rawTarget : animatedValue;
  const tickerValue = formatTickerCurrency(new Decimal(displayedAmount).abs());
  const tickerClass = hasState
    ? computeCombinedTickerClass(combinedInput as CombinedTickerInput)
    : computeTickerClass(animatedValue);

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
            onClick={!collapsed ? () => setBreakdownOpen((open) => !open) : undefined}
            role={!collapsed ? "button" : undefined}
            tabIndex={!collapsed ? 0 : undefined}
            aria-expanded={!collapsed ? breakdownOpen : undefined}
            aria-controls={!collapsed ? "standalone-ticker-breakdown" : undefined}
            onKeyDown={(e) => {
              if (!collapsed && (e.key === "Enter" || e.key === " ")) {
                e.preventDefault();
                setBreakdownOpen((open) => !open);
              }
              if (e.key === "Escape" && breakdownOpen) {
                e.preventDefault();
                setBreakdownOpen(false);
              }
            }}
          >
            <span className="guided-ticker-label">{tickerLabel}</span>
            <strong className="guided-ticker-value guided-ticker-value-hero" aria-live="polite">
              {tickerValue}
            </strong>
            {activePreview.provisionalFederal && <ProvisionalFederalEstimateBasis {...activePreview.provisionalFederal} />}
            {!collapsed ? (
              <span className="guided-ticker-expand-hint">
                {breakdownOpen ? "Collapse" : "View breakdown"}
              </span>
            ) : null}
          </div>
          {collapsed ? (
            <>
              <div className="guided-ticker-item guided-ticker-item-compact">
                <span className="guided-ticker-label">Filing Status</span>
                <strong className="guided-ticker-value">{formatFilingStatus(activePreview.filingStatus)}</strong>
              </div>
              <div className="guided-ticker-item guided-ticker-item-compact">
                <span className="guided-ticker-label">Tax Year</span>
                <strong className="guided-ticker-value">{activePreview.taxYear}</strong>
              </div>
              <div className="guided-ticker-item guided-ticker-item-compact">
                <span className="guided-ticker-label">{activePreview.filingState ? "State" : "Total Income"}</span>
                <strong className="guided-ticker-value">
                  {activePreview.filingState ? activePreview.filingState : formatTickerCurrency(metrics.totalIncome)}
                </strong>
              </div>
            </>
          ) : (
            <>
              <div className="guided-ticker-item">
                <span className="guided-ticker-label">Filing Status</span>
                <strong className="guided-ticker-value">{formatFilingStatus(activePreview.filingStatus)}</strong>
              </div>
              <div className="guided-ticker-item">
                <span className="guided-ticker-label">Tax Year</span>
                <strong className="guided-ticker-value">{activePreview.taxYear}</strong>
              </div>
              {activePreview.filingState ? (
                <div className="guided-ticker-item">
                  <span className="guided-ticker-label">State</span>
                  <strong className="guided-ticker-value">{activePreview.filingState}</strong>
                </div>
              ) : null}
              <div className="guided-ticker-item">
                <span className="guided-ticker-label">Total Income</span>
                <strong className="guided-ticker-value">
                  {formatTickerCurrency(metrics.totalIncome)}
                </strong>
              </div>
              {hasState ? (() => {
                const fedInfo = computeFederalTickerInfo(metrics);
                return (
                  <div className={`guided-ticker-item ${fedInfo.className}`}>
                    <span className="guided-ticker-label">{fedInfo.label}</span>
                    <strong className="guided-ticker-value">{fedInfo.value}</strong>
                  </div>
                );
              })() : null}
              {activePreview.stateMetrics ? (() => {
                const stateInfo = computeStateTickerInfo(activePreview.stateMetrics);
                return (
                  <div className={`guided-ticker-item ${stateInfo.className}`}>
                    <span className="guided-ticker-label">{stateInfo.label}</span>
                    <strong className="guided-ticker-value">{stateInfo.value}</strong>
                  </div>
                );
              })() : null}
            </>
          )}
        </div>
        {!collapsed && <PAMinimumRefundNotice requestedRefund={activePreview.paNonpayableRefund} />}
        {!collapsed && breakdownOpen ? (
          <div id="standalone-ticker-breakdown" className="guided-ticker-breakdown" role="region" aria-label="Tax breakdown details" aria-live="polite">
            {activePreview.stateMetrics ? (
              <div className="guided-ticker-breakdown-row guided-ticker-breakdown-state-header">
                <span className="guided-ticker-breakdown-label">Federal</span>
                <span className="guided-ticker-breakdown-value"></span>
              </div>
            ) : null}
            {computeBreakdownRows(metrics).map((row) => (
              <div
                key={row.label}
                className={`guided-ticker-breakdown-row ${row.className ?? ""}`}
              >
                <span className="guided-ticker-breakdown-label">{row.label}</span>
                <span className="guided-ticker-breakdown-value">{row.value}</span>
              </div>
            ))}
            {activePreview.stateMetrics
              ? computeStateBreakdownRows(activePreview.stateMetrics).map((row) => (
                  <div
                    key={row.label}
                    className={`guided-ticker-breakdown-row ${row.className ?? ""}`}
                  >
                    <span className="guided-ticker-breakdown-label">{row.label}</span>
                    <span className="guided-ticker-breakdown-value">{row.value}</span>
                  </div>
                ))
              : null}
          </div>
        ) : null}
      </RetroShell>
    </div>
  );
}
