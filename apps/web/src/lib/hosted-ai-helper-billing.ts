import type { HostedPlanId } from "@tax-engine/contracts";
import Decimal from "decimal.js";
import { calculateAiCost } from "@tax-engine/engine/src/ai-pricing";
import { AI_TASKS } from "@tax-engine/engine/src/ai-task-registry";

type HostedAiBillingEnvironment = Record<string, string | undefined>;

export interface HostedAiUsageEstimate {
  inputTokens: number;
  outputTokens: number;
  estimatedCostCents: number;
  providerCostUsd: string;
  usageKind: "reported" | "estimated";
  pricingEffectiveFrom: string;
}

const DEFAULT_INCLUDED_AI_BUDGET_CENTS = 1_000;
const DEFAULT_AI_TOP_UP_CREDIT_CENTS = 1_000;
const DEFAULT_AI_TOP_UP_PRICE_CENTS = 1_500;
const DEFAULT_MAX_OUTPUT_TOKENS = AI_TASKS["workspace-summary"].maxOutputTokens;
const HOSTED_AI_PERIOD_PREFIX = "period:";

export function isPositiveHostedCreditCents(value: unknown): value is number {
  // Both paid and granted cents are stored in PostgreSQL INTEGER columns.
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 2_147_483_647;
}

export function hasValidHostedAiTopUpTerms(env: HostedAiBillingEnvironment): boolean {
  return [env.TAX_ENGINE_AI_HELPER_TOP_UP_CREDIT_CENTS, env.TAX_ENGINE_AI_HELPER_TOP_UP_PRICE_CENTS]
    .every(value => !value?.trim() || isPositiveHostedCreditCents(readConfiguredNumber(value)));
}

function readConfiguredNumber(
  rawValue: string | undefined
) {
  if (typeof rawValue !== "string") {
    return null;
  }

  const trimmed = rawValue.trim();

  if (trimmed.length === 0) {
    return null;
  }

  try {
    const parsed = new Decimal(trimmed);
    return parsed.isFinite() && parsed.isInteger() && parsed.abs().lte(Number.MAX_SAFE_INTEGER) ? parsed.toNumber() : null;
  } catch {
    return null;
  }
}

function approximateTokenCount(value: unknown) {
  const serialized = typeof value === "string" ? value : JSON.stringify(value);
  return Math.max(1, new TextEncoder().encode(serialized).byteLength + 1024);
}

export function resolveHostedAiIncludedBudgetCents(
  planId: HostedPlanId | null | undefined,
  env: HostedAiBillingEnvironment = process.env
) {
  if (planId !== "starter" && planId !== "plus") {
    return 0;
  }

  const configured = readConfiguredNumber(env.TAX_ENGINE_AI_HELPER_INCLUDED_BUDGET_CENTS);
  return configured !== null && configured >= 0
    ? configured
    : DEFAULT_INCLUDED_AI_BUDGET_CENTS;
}

export function resolveHostedAiTopUpCreditCents(
  env: HostedAiBillingEnvironment = process.env
) {
  const configured = readConfiguredNumber(env.TAX_ENGINE_AI_HELPER_TOP_UP_CREDIT_CENTS);
  return configured !== null && configured > 0
    ? configured
    : DEFAULT_AI_TOP_UP_CREDIT_CENTS;
}

export function resolveHostedAiTopUpPriceCents(
  env: HostedAiBillingEnvironment = process.env
) {
  const configured = readConfiguredNumber(env.TAX_ENGINE_AI_HELPER_TOP_UP_PRICE_CENTS);
  return configured !== null && configured > 0
    ? configured
    : DEFAULT_AI_TOP_UP_PRICE_CENTS;
}

export function resolveHostedAiBudgetCycle(
  subscription: {
    currentPeriodEnd?: string | null;
    planId?: HostedPlanId | null;
  } | null | undefined,
  env: HostedAiBillingEnvironment = process.env
) {
  if (!subscription?.planId || !subscription.currentPeriodEnd) {
    return { cycleKey: "self-host", includedBudgetCents: 0 };
  }

  return {
    cycleKey: `${HOSTED_AI_PERIOD_PREFIX}${subscription.currentPeriodEnd}`,
    includedBudgetCents: resolveHostedAiIncludedBudgetCents(subscription.planId, env)
  };
}

export function hostedAiIncludedCycleKeys(cycleKey: string): string[] {
  if (!cycleKey.startsWith(HOSTED_AI_PERIOD_PREFIX)) return [cycleKey];
  const periodEnd = cycleKey.slice(HOSTED_AI_PERIOD_PREFIX.length);
  // Count historical plan-prefixed rows without changing their reservation identity.
  return [cycleKey, `starter:${periodEnd}`, `plus:${periodEnd}`];
}

export function estimateHostedAiUsageCost(
  {
    requestPayload,
    responseText,
    modelId,
    inputTokens,
    outputTokens,
    cachedInputTokens = 0,
    at = new Date().toISOString()
  }: {
    requestPayload: unknown;
    responseText?: string | null;
    modelId: string;
    inputTokens?: number | null;
    outputTokens?: number | null;
    cachedInputTokens?: number;
    at?: string;
  },
  env: HostedAiBillingEnvironment = process.env
): HostedAiUsageEstimate {
  const resolvedInputTokens = inputTokens ?? approximateTokenCount(requestPayload);
  const resolvedOutputTokens = outputTokens
    ?? approximateTokenCount(responseText ?? "") ;
  if ([resolvedInputTokens, resolvedOutputTokens, cachedInputTokens].some(count => !Number.isSafeInteger(count) || count < 0)
    || cachedInputTokens > resolvedInputTokens) throw new Error("Invalid AI token usage.");
  if (env.TAX_ENGINE_AI_HELPER_INPUT_USD_PER_MILLION?.trim() || env.TAX_ENGINE_AI_HELPER_OUTPUT_USD_PER_MILLION?.trim()) {
    throw new Error("Unreviewed custom AI prices are not supported. Add a sourced effective-dated price entry.");
  }
  const cost = calculateAiCost(modelId, at, { inputTokens: resolvedInputTokens, outputTokens: resolvedOutputTokens, cachedInputTokens });

  return {
    inputTokens: resolvedInputTokens,
    outputTokens: resolvedOutputTokens,
    estimatedCostCents: cost.retailChargeCents,
    providerCostUsd: cost.providerCostUsd,
    pricingEffectiveFrom: cost.pricingEffectiveFrom,
    usageKind: inputTokens != null && outputTokens != null ? "reported" : "estimated",
  };
}

export function estimateHostedAiReserveCostCents(
  {
    requestPayload,
    modelId,
    maxOutputTokens
  }: {
    requestPayload: unknown;
    modelId: string;
    maxOutputTokens?: number;
  },
  env: HostedAiBillingEnvironment = process.env
) {
  return estimateHostedAiUsageCost({
    requestPayload,
    modelId,
    inputTokens: approximateTokenCount(requestPayload),
    outputTokens: maxOutputTokens ?? resolveHostedAiMaxOutputTokens(env)
  }, env).estimatedCostCents;
}

export function resolveHostedAiMaxOutputTokens(
  env: HostedAiBillingEnvironment = process.env
) {
  const configured = readConfiguredNumber(env.TAX_ENGINE_AI_HELPER_MAX_OUTPUT_TOKENS);
  return configured !== null && configured > 0 && configured <= 16384
    ? Math.floor(configured)
    : DEFAULT_MAX_OUTPUT_TOKENS;
}
