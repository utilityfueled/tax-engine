import { createHash, randomUUID } from "node:crypto";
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

const transientTransactionCodes = new Set([
  "40001", "40003", "40P01", "55P03", // serialization, uncertain completion, deadlock, lock timeout
  "08001", "08003", "08006", "08007", "57P01", "57P02", "57P03", // database connection or restart
  "ECONNREFUSED", "ECONNRESET", "EPIPE", "ETIMEDOUT",
]);

// pg and pg-pool can report connection failures and deadlines without a SQLSTATE.
const transientTransactionMessages = new Set([
  "Connection terminated unexpectedly",
  "Query read timeout",
  "Hosted AI database connection was lost.",
  "timeout exceeded when trying to connect",
  "Connection terminated due to connection timeout",
]);

function retryableTransactionFailure(error: unknown) {
  if (!(error instanceof Error)) return false;
  if ("code" in error && typeof error.code === "string") return transientTransactionCodes.has(error.code);
  return transientTransactionMessages.has(error.message);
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
      const admission = { ...identity, cycleKey: input.cycleKey, includedBudgetCents: input.includedBudgetCents,
        attempt: attempt.attempt, task: attempt.task, profileId: attempt.profileId, startedAt: attempt.startedAt,
        admissionId: randomUUID(),
        payloadDigest: createHash("sha256").update(JSON.stringify(input.requestPayload)).digest("hex"),
        maximumChargeCents: new Decimal(attempt.maximumChargeCents).plus(escalationBudget).toNumber() };
      let result: Awaited<ReturnType<typeof db.admit>>;
      try {
        result = await db.admit(admission);
      } catch (error) {
        if (!retryableTransactionFailure(error)) throw error;
        try {
          result = await db.admit(admission);
        } catch (retryError) {
          // No provider call has run. Release only the exact attempt this invocation committed.
          try {
            await db.cancelUndispatched({ ...identity, attempt: attempt.attempt, admissionId: admission.admissionId });
          } catch {
            // A failed cleanup leaves the hold for reconciliation.
          }
          throw retryError;
        }
      }
      if (result === "insufficient-credits") throw new Error("AI credits are exhausted.");
      if (result === "replay") throw new HostedAiRequestReplayError();
      if (result === "insufficient-hold") return "use-fallback";
    },
    async recordAttempt(attempt, outcome) {
      const settlement = { ...identity, attempt: attempt.attempt, ...outcome, usage: { ...outcome.usage },
        final: outcome.accepted || attempt.attempt === 2 || !input.escalationApprovalReference?.trim() };
      const db = await ledger();
      try {
        await db.settle(settlement);
      } catch (error) {
        if (!retryableTransactionFailure(error)) throw error;
        // The ledger verifies the same receipt and usage even if the first commit succeeded.
        await db.settle(settlement);
      }
    },
    async recordUndispatchedAttempt(attempt) {
      const db = await ledger();
      const cancellation = { ...identity, attempt: attempt.attempt };
      try {
        await db.cancelUndispatched(cancellation);
      } catch (error) {
        if (!retryableTransactionFailure(error)) throw error;
        // Replaying a committed cancellation verifies the same finalized ledger state.
        await db.cancelUndispatched(cancellation);
      }
    },
    async recordUnknownAttempt(attempt, outcome) {
      await (await ledger()).unknown({ ...identity, attempt: attempt.attempt, ...outcome });
    },
  };
}
