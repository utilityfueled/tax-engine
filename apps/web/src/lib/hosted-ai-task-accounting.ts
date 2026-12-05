import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { maximumAiRequestCost } from "@tax-engine/engine/src/ai-pricing";
import { AI_PROFILES, AI_TASKS } from "@tax-engine/engine/src/ai-task-registry";
import type { AiTaskExecution } from "./ai-task-adapter";
import { createHostedAiLedger } from "./hosted-ai-ledger";
import { ensureHostedAppSchema, getHostedServerDatabase } from "./hosted-server-db";
import { configuredStripeBillingMode } from "./hosted-ai-storage-mode";

export class HostedAiRequestReplayError extends Error {
  readonly code = "ai_request_replay";

  constructor() {
    super("This AI request already has a reservation. This retry did not create a new charge.");
  }
}

const transientSettlementCodes = new Set([
  "40001", "40003", "40P01", "55P03", // serialization, uncertain completion, deadlock, lock timeout
  "08001", "08003", "08006", "08007", "57P01", "57P02", "57P03", // database connection or restart
  "ECONNREFUSED", "ECONNRESET", "EPIPE", "ETIMEDOUT",
]);

// pg and pg-pool can report connection failures and deadlines without a SQLSTATE.
const transientSettlementMessages = new Set([
  "Connection terminated unexpectedly",
  "Query read timeout",
  "Hosted AI database connection was lost.",
  "timeout exceeded when trying to connect",
  "Connection terminated due to connection timeout",
]);

function retryableSettlementFailure(error: unknown) {
  if (!(error instanceof Error)) return false;
  if ("code" in error && typeof error.code === "string") return transientSettlementCodes.has(error.code);
  return transientSettlementMessages.has(error.message);
}

/** Bind billing to a server-authenticated owner. No input/response text is stored in the ledger. */
export function hostedAiTaskAccounting(input: {
  ownerId: string; requestId: string; cycleKey: string; includedBudgetCents: number; requestPayload: unknown;
  /** Explicit server-side decision; never inferred from a model refusal or HTTP retry. */
  escalationApprovalReference?: string;
}, env: Record<string, string | undefined>): Required<Pick<AiTaskExecution,
  "beforeAttempt" | "recordAttempt" | "recordUnknownAttempt" | "recordUndispatchedAttempt">> {
  const identity = { ownerId: input.ownerId, requestId: input.requestId };
  async function ledger() {
    await ensureHostedAppSchema(env);
    return createHostedAiLedger((await getHostedServerDatabase(env)).pool, configuredStripeBillingMode(env));
  }
  return {
    async beforeAttempt(attempt) {
      const db = await ledger();
      if (attempt.attempt === 2 && !input.escalationApprovalReference?.trim()) throw new Error("A second attempt requires explicit escalation authorization.");
      const escalationBudget = input.escalationApprovalReference?.trim() && attempt.attempt === 1
        ? maximumAiRequestCost(AI_PROFILES["sol-high"].model, attempt.startedAt,
          AI_TASKS["complex-reconciliation"].maxInputTokens, AI_TASKS["complex-reconciliation"].maxOutputTokens).retailChargeCents : 0;
      const result = await db.reserve({ ...identity, cycleKey: input.cycleKey, includedBudgetCents: input.includedBudgetCents,
        payloadDigest: createHash("sha256").update(JSON.stringify(input.requestPayload)).digest("hex"),
        maximumChargeCents: new Decimal(attempt.maximumChargeCents).plus(escalationBudget).toNumber() });
      if (!result.accepted) throw new Error("AI credits are exhausted.");
      if (!result.created && attempt.attempt === 1) throw new HostedAiRequestReplayError();
      try {
        const started = await db.start({ ...identity, ...attempt });
        if (started === "insufficient-hold") return "use-fallback";
        if (!started) throw new Error("AI attempt already started.");
      } catch (error) {
        if (result.created) await db.cancel(identity);
        throw error;
      }
    },
    async recordAttempt(attempt, outcome) {
      const settlement = { ...identity, attempt: attempt.attempt, ...outcome, usage: { ...outcome.usage },
        final: outcome.accepted || attempt.attempt === 2 || !input.escalationApprovalReference?.trim() };
      const db = await ledger();
      try {
        await db.settle(settlement);
      } catch (error) {
        if (!retryableSettlementFailure(error)) throw error;
        // The ledger verifies the same receipt and usage even if the first commit succeeded.
        await db.settle(settlement);
      }
    },
    async recordUndispatchedAttempt(attempt) {
      await (await ledger()).cancelUndispatched({ ...identity, attempt: attempt.attempt });
    },
    async recordUnknownAttempt(attempt, outcome) {
      await (await ledger()).unknown({ ...identity, attempt: attempt.attempt, ...outcome });
    },
  };
}
